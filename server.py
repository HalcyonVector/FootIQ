"""The Flask app itself: JSON, compression, response cache, input errors and the background warm-up."""

import time

_BOOT_T0 = time.time()  # start of this process's imports (reported by /api/health)
import os
import threading
import traceback
from collections import OrderedDict as _OrderedDict
from functools import wraps as _wraps

from flask import Flask, jsonify, request
from flask.json.provider import DefaultJSONProvider as _DefaultJSONProvider
from flask_compress import Compress
from flask_cors import CORS


# pandas, pyarrow and the whole metrics engine are NOT imported here. They are the bulk of
# the start-up CPU (about three quarters of it), so importing them at module level meant a
# cold visitor saw nothing until they were done. The warm-up thread imports them in the
# background instead and the pages, which need none of it, are served straight away. These
# wrappers import lazily; every data route is gated until the warm-up has finished, so by
# the time one runs the modules are already loaded.
def search_players(*args, **kwargs):
    from core.advanced.lookup import search_players as f

    return f(*args, **kwargs)


def search_players_global(*args, **kwargs):
    from core.advanced.lookup import search_players_global as f

    return f(*args, **kwargs)


def get_player_stats(*args, **kwargs):
    from core.advanced.lookup import get_player_stats as f

    return f(*args, **kwargs)


app = Flask(__name__)
CORS(app)


# numpy numbers (the player table's metric columns are float32) go out as plain JSON numbers.
class _NumpyJSONProvider(_DefaultJSONProvider):
    @staticmethod
    def default(o):
        if hasattr(o, "item") and type(o).__module__ == "numpy":
            v = o.item()
            return None if isinstance(v, float) and v != v else v
        return _DefaultJSONProvider.default(o)

    def dumps(self, obj, **kwargs):
        # json.dumps writes a float NaN or infinity as a bare NaN / Infinity, which is not JSON: the
        # browser's JSON.parse rejects the whole answer and the page shows an error card (a 1-minute
        # player's NaN Link-Up score did this to the stats panel). The substring test is one fast
        # scan of the usual answer; only when it finds one is the data cleaned (NaN and infinities
        # to None) and written again, so text inside strings is never touched.
        out = super().dumps(obj, **kwargs)
        if "NaN" in out or "Infinity" in out:
            out = super().dumps(_finite(obj), **kwargs)
        return out


def _finite(o):
    """A copy of a JSON-ready structure with NaN and infinite floats (numpy ones too) as None."""
    if isinstance(o, dict):
        return {k: _finite(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_finite(v) for v in o]
    if hasattr(o, "item") and type(o).__module__ == "numpy":
        o = o.item()
    if isinstance(o, float) and (o != o or o in (float("inf"), float("-inf"))):
        return None
    return o


app.json = _NumpyJSONProvider(app)
# gzip/brotli for HTML, JSON, CSS and JS: the page shell is ~250 KB of text and
# the stats/overview JSON 15-40 KB each, all of which shrink 4-8x. Matters most
# on a slow free-tier link and a throttled CPU.
Compress(app)
app.config["COMPRESS_MIN_SIZE"] = 500
# Static files revalidate via ETag after 5 minutes rather than on every page
# view (Flask's default is "no-cache"). Short on purpose: the JS and the API
# shape change together on a deploy.
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 300

_GZIP_STATIC: dict = {}  # (ETag) -> gzipped body; the static files are small and change only on deploy


@app.after_request
def _gzip_static(resp):
    """flask-compress skips streamed responses, which is what static files are,
    so the 90 KB stylesheet and the JS went out raw. gzip them here, cached by
    ETag so each file is compressed once per deploy."""
    if request.endpoint != "static" or resp.status_code != 200 or resp.headers.get("Content-Encoding"):
        return resp
    if "gzip" not in request.headers.get("Accept-Encoding", "") or resp.mimetype not in (
        "text/css",
        "text/javascript",
        "application/javascript",
        "image/svg+xml",
    ):
        return resp
    etag = resp.headers.get("ETag")
    body = _GZIP_STATIC.get(etag) if etag else None
    if body is None:
        import gzip

        resp.direct_passthrough = False
        body = gzip.compress(resp.get_data(), compresslevel=6)
        if etag:
            _GZIP_STATIC[etag] = body
    resp.set_data(body)
    resp.headers["Content-Encoding"] = "gzip"
    resp.headers["Vary"] = "Accept-Encoding"
    return resp


# ── Response cache for the data endpoints ──────────────────────────────────────
# The data only changes with a deploy (a new process), so an answer computed once is right until
# then. The server is kept awake now, so repeat visits (the same popular players, the same Explore
# plots, the same league table) are common, and on the throttled free CPU a cached reply skips
# 0.3 to 3 seconds of pandas work plus the gzip pass. Bounded by bytes so it cannot crowd the
# 512 MB instance: least recently used entries go first.
_RESP_CACHE: "_OrderedDict[tuple, tuple[bytes, bytes]]" = _OrderedDict()
_RESP_CACHE_BYTES = 0
_RESP_CACHE_MAX_BYTES = 12 * 1024 * 1024  # the instance sits around 440 MB of 512 after a busy spell


def cached_json(view):
    """Cache a JSON endpoint's 200 responses by path, query string and request body. Stores the raw
    body and a gzipped copy, so a hit costs neither the computation nor the compression."""

    @_wraps(view)
    def wrapper(*args, **kwargs):
        global _RESP_CACHE_BYTES
        from flask import Response

        key = (request.path, request.query_string, request.get_data())
        hit = _RESP_CACHE.get(key)
        if hit is None:
            resp = app.make_response(view(*args, **kwargs))
            if resp.status_code != 200 or resp.mimetype != "application/json":
                return resp
            import gzip

            raw = resp.get_data()
            hit = (raw, gzip.compress(raw, compresslevel=6))
            _RESP_CACHE[key] = hit
            _RESP_CACHE_BYTES += len(raw) + len(hit[1])
            while _RESP_CACHE_BYTES > _RESP_CACHE_MAX_BYTES and _RESP_CACHE:
                _, (r, g) = _RESP_CACHE.popitem(last=False)
                _RESP_CACHE_BYTES -= len(r) + len(g)
        else:
            _RESP_CACHE.move_to_end(key)
        raw, gz = hit
        if "gzip" in request.headers.get("Accept-Encoding", ""):
            out = Response(gz, mimetype="application/json")
            out.headers["Content-Encoding"] = "gzip"
            out.headers["Vary"] = "Accept-Encoding"
            return out
        return Response(raw, mimetype="application/json")

    return wrapper


# In-memory chart cache: key = whatever the caller builds it as.
# Stores chart specs (small JSON, drawn client-side by static/js/charts/).


# ─────────────────────────────────────────────────────────────────────────────
# Request input: a request the client got wrong is answered 400 with a short reason, so a 500 in
# the logs always means a fault on the server. (Missing fields and text where a number belongs
# used to surface as 500s carrying raw Python error text.)
# ─────────────────────────────────────────────────────────────────────────────
class BadInput(ValueError):
    pass


def _body() -> dict:
    body = request.get_json(force=True, silent=True)
    if not isinstance(body, dict):
        raise BadInput("expected a JSON object")
    return body


def _need(d: dict, key: str):
    if not isinstance(d, dict) or d.get(key) in (None, ""):
        raise BadInput(f"missing {key}")
    return d[key]


def _int(v, name: str) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        raise BadInput(f"{name} must be a whole number") from None


def _opt_int(v, name: str):
    """None, "" or "none" mean no value; anything else must be a whole number."""
    return None if v in (None, "", "none") else _int(v, name)


def _fail(e: Exception):
    if isinstance(e, BadInput):
        return jsonify({"error": str(e)}), 400
    traceback.print_exc()
    return jsonify({"error": "Something went wrong on the server."}), 500


_chart_cache: dict = {}
_CACHE_MAX = 200  # evict oldest when this is exceeded

# Loads the parquet caches and builds all 12 chart Dataset objects once, so no
# visitor's request pays for it (measured live before this existed: a
# category-chart request on a cold worker took 40s). It runs in a BACKGROUND
# thread so gunicorn starts accepting connections immediately: the HTML pages,
# CSS and JS (which need no data) load at once on a cold start, and only the
# /api/ calls that read data wait here until the warm-up is done. Before this,
# the whole site was a blank screen for the entire warm-up on Render's 0.1 CPU.
# If warm-up itself fails the flag is still set, and requests fall back to
# the normal lazy-load path rather than hanging.
_WARM = threading.Event()
_WARM_STATE = {"step": "starting", "since": time.time()}
_NO_DATA_API = ("/api/leagues", "/api/player-image", "/api/health")  # never touch the parquet caches


# Everything the warm-up touches is imported by the warm-up thread itself, one module after
# another, and no request thread imports any of them before the gate opens (the data routes
# wait on it; the page routes need none of them). Importing the same modules from two
# threads at once can deadlock on Python's per-module import locks -- on Render that once
# left the warm-up frozen on its first import forever.


def _warm_up_in_background() -> None:
    done = _WARM
    try:

        def progress(name):
            took = time.time() - _WARM_STATE["since"]
            _WARM_STATE["step"] = name
            # [step, wall seconds since the warm-up began, CPU seconds the process has used]
            _WARM_STATE.setdefault("timeline", []).append([name, round(took, 1), round(time.process_time(), 1)])
            print(f"[warm-up] {took:6.1f}s  {name}", flush=True)

        _WARM_STATE["timeline"] = []
        progress("import data libraries")
        import core.media
        import core.position  # noqa: F401
        from core.advanced import lookup
        from core.advanced import store as _store_mod  # noqa: F401

        _WARM_STATE["heavy_import_s"] = round(time.time() - _WARM_STATE["since"], 1)
        # Open the gate as soon as what a request cannot do without is loaded...
        _store_mod.warm_essentials(progress)
        progress("search index")
        lookup.build_search_index()
        _WARM_STATE["warm_took_s"] = round(time.time() - _WARM_STATE["since"], 1)
        done.set()
        progress("ready")
        # ...then build the per-category dataset handles in the background.
        _store_mod.warm_datasets(progress)
        progress("done")
    except Exception:
        _WARM_STATE["step"] = "failed: " + traceback.format_exc().splitlines()[-1]
        traceback.print_exc()
    finally:
        done.set()


def _start_warm_up() -> None:
    """(Re)start the warm-up in THIS process. Threads do not survive fork(): on Render the
    app is imported before gunicorn forks its worker, so the thread started at import
    time only ever existed in the parent -- the worker inherited an unset flag and no
    thread, and every data request waited forever. So it also restarts itself in each
    forked child. The Event is replaced too, since a copied one can carry a lock that
    was held by a thread that no longer exists."""
    global _WARM
    _WARM = threading.Event()
    _WARM_STATE.update(step="starting", since=time.time(), pid=os.getpid(), warm_took_s=None, timeline=[])
    threading.Thread(target=_warm_up_in_background, name="warm-up", daemon=True).start()


_WARM_STATE["import_s"] = round(time.time() - _BOOT_T0, 1)  # how long importing Flask and the app took (no pandas)
_START_LOCK = threading.Lock()


def _ensure_warm_started() -> None:
    """Start the warm-up in this process if it has not been started here yet. Nothing starts
    at import time: gunicorn imports the app in its master process and then forks, and a
    thread running (mid-import) at the moment of the fork leaves the child with import locks
    nobody will ever release. A forked worker starts its own warm-up straight after the fork
    (below); anything else -- the dev server, a worker that imported the app itself --
    starts it on its first request."""
    if _WARM_STATE.get("pid") != os.getpid():
        with _START_LOCK:
            if _WARM_STATE.get("pid") != os.getpid():
                _start_warm_up()


if hasattr(os, "register_at_fork"):
    os.register_at_fork(after_in_child=_start_warm_up)


@app.before_request
def _start_warm_up_if_needed():
    _ensure_warm_started()


@app.before_request
def _wait_for_warm_up():
    if not _WARM.is_set() and request.path.startswith("/api/") and request.path not in _NO_DATA_API:
        if not _WARM.wait(timeout=90):
            # Don't fall through into the lazy loaders while the warm-up thread is
            # mid-load: that would build a second copy of the data in 512MB of RAM.
            return jsonify(
                {"error": "The server is still loading its data, try again in a moment.", "step": _WARM_STATE["step"]}
            ), 503


_API_HITS = {"n": 0}


@app.after_request
def _trim_memory_now_and_then(resp):
    """Every 20th data request, give freed memory back to the OS. Each request's
    parquet slice is decoded then dropped, but the allocators keep the pages, so RSS
    only ratchets up; on Render's 512 MB that ends in an out-of-memory restart."""
    if request.path.startswith("/api/") and request.path not in _NO_DATA_API:
        _API_HITS["n"] += 1
        if _API_HITS["n"] % 20 == 0:
            from core.advanced import store as _store_mod

            _store_mod.trim_memory()
    return resp


def _rss_mb():
    """Resident memory of this process in MB (Linux only; None elsewhere)."""
    try:
        with open("/proc/self/statm") as f:
            return round(int(f.read().split()[1]) * os.sysconf("SC_PAGE_SIZE") / 1e6)
    except Exception:
        return None


@app.route("/api/health")
def api_health():
    out = {
        "warm": _WARM.is_set(),
        "step": _WARM_STATE["step"],
        "seconds": round(time.time() - _WARM_STATE["since"], 1),
        "pid": os.getpid(),
        "warm_started_in_pid": _WARM_STATE.get("pid"),
        "rss_mb": _rss_mb(),
        "import_s": _WARM_STATE.get("import_s"),
        "heavy_import_s": _WARM_STATE.get("heavy_import_s"),
        "warm_took_s": _WARM_STATE.get("warm_took_s"),
    }
    if request.args.get("detail"):
        out["timeline"] = _WARM_STATE.get("timeline")
        out["cpu_s"] = round(time.process_time(), 1)
        try:  # is the container being CPU-throttled? (cgroup v2; Linux only)
            with open("/sys/fs/cgroup/cpu.stat") as f:
                out["cpu_stat"] = dict(line.split() for line in f.read().splitlines())
        except Exception:
            pass
    if request.args.get("stack"):  # where is each thread right now? (for diagnosing a slow boot)
        import sys

        frames = sys._current_frames()
        out["threads"] = {
            f"{t.name}#{t.ident}": traceback.format_stack(frames[t.ident])[-5:]
            for t in threading.enumerate()
            if t.ident in frames and t.name != threading.current_thread().name
        }
    return jsonify(out)
