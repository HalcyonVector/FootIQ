"""
Figures derived from the whole dataset that a request should not have to recompute.

* the home page's facts and the four featured players' radar numbers (the first visit used to
  spend about a CPU-second on them, which on the throttled free-tier host is ten seconds)
* how repeatable each metric is from one season to the next (the "reliability" shown next to
  a percentile)
* per competition-season coverage (the /coverage page)

`scraping/build_extras.py` writes them to data/advanced/extras.json, which ships inside the
data release. The app reads that file; if it is missing, or was built from a different
player-season table than the one loaded (a different row count), every accessor falls back to
computing the same thing on demand, so the file is a speed-up and never a source of truth.
"""

import json
import math
import os
import re

from core.advanced import config

EXTRAS_JSON = os.path.join(config.ADVANCED_DATA_DIR, "extras.json")
FEATURED_NAMES = ["Erling Haaland", "Mohamed Salah", "Bukayo Saka", "Virgil van Dijk"]

# Season-to-season correlation bands for the reliability label.
HIGH_R, MEDIUM_R = 0.70, 0.45
STABILITY_MIN_MINUTES = 900
STABILITY_MIN_PAIRS = 150

_loaded: dict = {}  # {"file": dict | None}


# ── home page ───────────────────────────────────────────────────────────────


def _finished(progress) -> bool:
    """Is a season over, given how far each of its competitions has got? The typical one (the median) decides."""
    vals = sorted(progress)
    return bool(vals) and vals[len(vals) // 2] >= config.FINISHED_FROM


def finished_seasons(df) -> list[str]:
    """The club seasons that are over, oldest first. Matches played decide, not how many players have a
    row: by December a new season already has 85% as many rows as a full one."""
    d = df[df["season"].astype(str).str.fullmatch(r"\d{4}-\d{2}")]
    share = d["season_progress"].fillna(1.0) if "season_progress" in d else d["total_minutes"] * 0 + 1.0
    by = share.groupby([d["season"], d["league"]]).first()
    return [s for s in sorted(by.index.unique("season")) if _finished(by[s])]


def compute_hub_facts(df) -> dict:
    from core.advanced import store
    from core.advanced.lookup import search_players_global
    from core.advanced.metrics_master import CATEGORIES

    full_season = finished_seasons(df)[-1]
    matches = 0
    try:
        ds = store._overview_dataset("matches", config.PLAYER_MATCHES_DIR)
        matches = len(set(ds.to_table(columns=["match_key"]).column("match_key").to_pylist()))
    except Exception:
        pass
    featured = []
    for name in FEATURED_NAMES:
        hit = search_players_global(name, full_season)
        if hit:
            featured.append({k: hit[0][k] for k in ("id", "name", "team", "league", "season")})
    return {
        "matches": matches,
        "players": int(df["whoscored_player_id"].nunique()),
        "metrics": sum(len(c["metrics"]) for c in CATEGORIES.values()),
        "season": full_season,
        "featured": featured,
    }


def compute_hub_player(p: dict, df) -> dict:
    """Real numbers for one featured player: the radar percentiles, goals and assists."""
    from core.advanced import store, summary
    from core.advanced.identity import match_to_advanced_row
    from core.advanced.percentiles import build_all_categories
    from visuals import specs as sp

    row = match_to_advanced_row(p["id"], p["league"], p["season"], df)
    cats = build_all_categories(row, row.get("position", ""), p["season"], df)
    axes = [
        {"label": lbl, "value": round(sp._percentile_for(cats, k, l))}
        for (k, l), lbl in zip(sp.RADAR_METRICS, sp.RADAR_LABELS)
    ]
    line = summary.season_line(store.get_player_matches(p["id"], p["league"], p["season"]))
    return {
        **p,
        "axes": axes,
        "goals": line["goals"],
        "assists": line["assists"],
        "final_third": next((a["value"] for a in axes if a["label"] == "Final Third"), None),
    }


# ── reliability of each metric ─────────────────────────────────────────────


def tier_for(r) -> str | None:
    if r is None:
        return None
    return "high" if r >= HIGH_R else "medium" if r >= MEDIUM_R else "low"


def compute_stability(df) -> dict:
    """{column: {"r": float, "n": int, "tier": "high"|"medium"|"low"}} -- the correlation of a
    player's value in one domestic season with the next, over players with at least 900 minutes
    in both (consecutive finished seasons pooled). High r means a single season already says
    something stable about the player; low r means the number is mostly noise at that sample."""
    import pandas as pd
    from core.advanced.metrics_master import CATEGORIES

    full = finished_seasons(df)
    # one row per player per season: the one with most minutes (their league, not a cup run)
    d = df[df["season"].isin(full) & (df["total_minutes"] >= STABILITY_MIN_MINUTES)]
    d = d.loc[d.groupby(["whoscored_player_id", "season"])["total_minutes"].idxmax()]
    cols = [m[0] for c in CATEGORIES.values() for m in c["metrics"] if m[0] in d.columns]
    pairs = []
    for a, b in zip(full, full[1:]):
        x = d[d["season"] == a].set_index("whoscored_player_id")
        y = d[d["season"] == b].set_index("whoscored_player_id")
        ix = x.index.intersection(y.index)
        pairs.append((x.loc[ix], y.loc[ix]))
    out = {}
    for col in dict.fromkeys(cols):
        xs, ys = [], []
        for x, y in pairs:
            xs.append(pd.to_numeric(x[col], errors="coerce"))
            ys.append(pd.to_numeric(y[col], errors="coerce"))
        if not xs:
            continue
        xa, ya = pd.concat(xs, ignore_index=True), pd.concat(ys, ignore_index=True)
        m = xa.notna() & ya.notna()
        if m.sum() < STABILITY_MIN_PAIRS or xa[m].nunique() < 3 or ya[m].nunique() < 3:
            continue
        r = float(xa[m].corr(ya[m]))
        if math.isnan(r):
            continue
        out[col] = {"r": round(r, 2), "n": int(m.sum()), "tier": tier_for(r)}
    return out


# ── coverage ────────────────────────────────────────────────────────────────


def compute_coverage(df) -> list[dict]:
    import pandas as pd
    from core.advanced import store

    matches = {}
    try:
        ds = store._overview_dataset("matches", config.PLAYER_MATCHES_DIR)
        t = ds.to_table(columns=["league", "season", "match_key"]).to_pandas().drop_duplicates()
        matches = t.groupby(["league", "season"])["match_key"].nunique().to_dict()
    except Exception:
        pass
    g = df.groupby(["league", "season"])
    rows = []
    for (league, season), part in g:
        prog = (
            float(part["season_progress"].dropna().iloc[0])
            if "season_progress" in part and part["season_progress"].notna().any()
            else 1.0
        )
        floor = config.minutes_floor(part)  # a number, or one per row while a season is in progress
        ranked = int((part["total_minutes"] >= floor).sum())
        rows.append(
            {
                "league": league,
                "season": season,
                "matches": int(matches.get((league, season), 0)),
                "players": int(len(part)),
                "ranked": ranked,
                "progress": round(prog, 2),
            }
        )
    rows.sort(key=lambda r: (-config.season_sort_key(r["season"]), r["league"]))
    return rows


# ── breakout players ────────────────────────────────────────────────────────

BREAKOUT_MIN_MINUTES = 900  # both seasons: a full-ish season each, so the change is not a small sample
BREAKOUT_COUNT = 8
_CONTINENTAL = {"Champions League", "Europa League"}


def _previous_club_season(season: str) -> str | None:
    m = re.fullmatch(r"(\d{4})-\d{2}", str(season))
    if not m:
        return None
    y = int(m.group(1)) - 1
    return f"{y}-{str(y + 1)[-2:]}"


def compute_breakouts(df, season: str, progress=None) -> dict:
    """The players whose rating rose most from the previous club season to `season`: the same
    minutes-adjusted, position-weighted rating the player page shows, for players with 900+ league
    minutes in both seasons (their main league row each season; continental cups are left out), plus
    the stat that moved most among those that are mostly signal at their minutes."""
    from core.advanced.composite import compute_composite
    from core.advanced.lookup import _clean_age, _clean_position
    from core.advanced.metrics_master import CATEGORIES
    from core.advanced.percentiles import build_all_categories
    from core.position import pos_group

    prev = _previous_club_season(season)
    if not prev:
        return {"season": season, "previous": None, "players": []}

    def main_rows(s):
        d = df[(df["season"] == s) & ~df["league"].isin(_CONTINENTAL) & (df["total_minutes"] >= BREAKOUT_MIN_MINUTES)]
        return d.loc[d.groupby("whoscored_player_id")["total_minutes"].idxmax()].set_index("whoscored_player_id")

    now, before = main_rows(season), main_rows(prev)
    ids = now.index.intersection(before.index)
    # Same league both seasons: percentiles compare across competitions, so a club that drops a level
    # (Southampton from the Premier League to the Championship) makes its players look improved.
    ids = [i for i in ids if now.loc[i, "league"] == before.loc[i, "league"]]

    def rate(row):
        r = row.to_dict()
        cats = build_all_categories(r, r.get("position", ""), r["season"], df)
        comp = compute_composite(cats, r.get("position", ""))
        return comp.get("score"), comp.get("breakdown") or {}

    out = []
    for pid in ids:
        a, b = now.loc[pid], before.loc[pid]
        if progress:
            progress(len(out))
        score_now, cats_now = rate(a)
        score_before, cats_before = rate(b)
        if score_now is None or score_before is None:
            out.append(None)
            continue
        # the category of the rating that rose most (a category, not a single stat: one stat can move
        # with a change of role, such as headed shots, rather than with how well a player plays)
        moved = [(cats_now[k] - cats_before[k], k) for k in cats_now if k in cats_before]
        top = max(moved, default=None)
        out.append(
            {
                "id": int(pid),
                "name": a["player_name"],
                "team": a["team_name"],
                "league": a["league"],
                "season": season,
                "previous_team": b["team_name"],
                "position": _clean_position(a.get("position")),
                "age": _clean_age(a.get("age")),
                "rating": score_now,
                "previous_rating": score_before,
                "change": round(score_now - score_before, 1),
                "stat": (
                    {
                        "label": CATEGORIES[top[1]]["label"],
                        "from": round(cats_before[top[1]]),
                        "to": round(cats_now[top[1]]),
                    }
                    if top and top[0] > 0
                    else None
                ),
            }
        )
    # Two per position group: a goalkeeper's rating swings with the defence in front of them, so
    # without a cap the list fills with keepers.
    per_group, risers = {}, []
    for r in sorted((r for r in out if r), key=lambda r: -r["change"]):
        g = pos_group(now.loc[r["id"], "position"])
        if per_group.get(g, 0) < BREAKOUT_COUNT // 4:
            per_group[g] = per_group.get(g, 0) + 1
            risers.append(r)
        if len(risers) == BREAKOUT_COUNT:
            break
    risers.sort(key=lambda r: -r["change"])
    return {"season": season, "previous": prev, "eligible": int(len(ids)), "players": risers}


# ── build / load ────────────────────────────────────────────────────────────


def build(df=None) -> dict:
    from core.advanced import store

    df = store.get_advanced_df() if df is None else df
    facts = compute_hub_facts(df)
    out = {
        "rows": int(len(df)),
        "hub": {"facts": facts, "players": [compute_hub_player(p, df) for p in facts["featured"]]},
        "stability": compute_stability(df),
        "coverage": compute_coverage(df),
        "breakouts": compute_breakouts(df, facts["season"]),
    }
    with open(EXTRAS_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    return out


def _file() -> dict | None:
    """The built file, if it exists and matches the player-season table in memory."""
    if "file" not in _loaded:
        data = None
        try:
            with open(EXTRAS_JSON, encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            pass
        _loaded["file"] = data
    data = _loaded["file"]
    if data is None:
        return None
    from core.advanced import store

    return data if data.get("rows") == len(store.get_advanced_df()) else None


def reset() -> None:
    _loaded.clear()


def hub_facts() -> dict:
    f = _file()
    if f:
        return f["hub"]["facts"]
    if "hub_facts" not in _loaded:
        from core.advanced import store

        _loaded["hub_facts"] = compute_hub_facts(store.get_advanced_df())
    return _loaded["hub_facts"]


def hub_player(i: int) -> dict:
    f = _file()
    if f and i < len(f["hub"]["players"]):
        return f["hub"]["players"][i]
    key = ("hub_player", i)
    if key not in _loaded:
        from core.advanced import store

        _loaded[key] = compute_hub_player(hub_facts()["featured"][i], store.get_advanced_df())
    return _loaded[key]


def stability() -> dict:
    f = _file()
    if f:
        return f["stability"]
    if "stability" not in _loaded:
        from core.advanced import store

        _loaded["stability"] = compute_stability(store.get_advanced_df())
    return _loaded["stability"]


# The two stats the "How the Numbers Work" chart compares: one that repeats from season to season and one that barely does.
TRUST_EXAMPLES = [("shoot_shots_count_p90", "Shots per 90"), ("def_tackle_success_pct", "Tackle success")]
TRUST_MINUTES = 3000


def _trust_lines(stability_rows: dict) -> list[dict]:
    """How much of a player's own number counts after m minutes, m / (m + K), for the two example
    stats (the weight core/advanced/stabilize.py applies before anyone is ranked)."""
    from core.advanced import stabilize

    out = []
    for col, label in TRUST_EXAMPLES:
        r = (stability_rows.get(col) or {}).get("r")
        if r is None:
            continue
        r = min(max(r, stabilize.R_FLOOR), stabilize.R_CEIL)
        k = stabilize.TYPICAL_MINUTES * (1 - r) / r
        out.append(
            {
                "label": label,
                "points": [[m, round(100 * stabilize.weight(m, k), 1)] for m in range(0, TRUST_MINUTES + 1, 100)],
            }
        )
    return out


def page_info() -> dict:
    """What the Player home page shows, read straight from the extras file with no data load (the
    static build renders pages without loading the dataset): the headline counts, the Breakout
    players, and each competition's newest season so its tile can open that season's table."""
    try:
        mtime = os.path.getmtime(EXTRAS_JSON)
    except OSError:
        mtime = None
    cached = _loaded.get("page_info")
    if cached and cached[0] == mtime:
        return cached[1]
    try:
        with open(EXTRAS_JSON, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {}
    facts = (data.get("hub") or {}).get("facts") or {}
    rows = data.get("coverage") or []
    club = sorted(
        {r["season"] for r in rows if re.fullmatch(r"\d{4}-\d{2}", str(r["season"]))}, key=config.season_sort_key
    )
    latest: dict = {}
    for r in rows:
        if r["league"] not in latest or config.season_sort_key(r["season"]) > config.season_sort_key(
            latest[r["league"]]
        ):
            latest[r["league"]] = r["season"]
    played: dict = {}
    for r in rows:
        played.setdefault(r["league"], {})[r["season"]] = {
            "matches": r.get("matches", 0),
            "done": r.get("progress", 1.0) >= config.FINISHED_FROM,
        }
    info = {
        "matches": facts.get("matches"),
        "players": facts.get("players"),
        "metrics": facts.get("metrics"),
        "club_seasons": club,
        "tournaments": len({r["league"] for r in rows if not re.fullmatch(r"\d{4}-\d{2}", str(r["season"]))}),
        "latest_season": latest,
        "breakouts": data.get("breakouts") or {},
        "season": facts.get("season"),
        "played": played,
        "trust": _trust_lines(data.get("stability") or {}),
    }
    _loaded["page_info"] = (mtime, info)
    return info


def season_status(seasons: list[str]) -> tuple[str, list[str]]:
    """(default season, seasons still in progress) for the season pickers.

    The default is the newest season that is at least 90% played in a typical competition (the median
    across competitions), so a visitor lands on full-sample numbers instead of a season three matches
    old; the newer, part-played seasons stay in the list, marked in progress. Reads the extras file
    directly (no data load), and falls back to the first listed season if the file is missing."""
    try:
        with open(EXTRAS_JSON, encoding="utf-8") as fh:
            rows = json.load(fh)["coverage"]
    except (OSError, ValueError, KeyError):
        return seasons[0], []
    by_season: dict[str, list[float]] = {}
    for r in rows:
        by_season.setdefault(r["season"], []).append(r.get("progress", 1.0))
    for i, s in enumerate(seasons):
        if _finished(by_season.get(s, [])):
            return s, [x for x in seasons[:i] if x in by_season]
    return seasons[0], []


def teams_file() -> dict | None:
    """{"league|season": team style rows} from the built file, if it has them (core/advanced/teams.py)."""
    f = _file()
    return f.get("teams") if f else None


def coverage() -> list[dict]:
    f = _file()
    if f:
        return f["coverage"]
    if "coverage" not in _loaded:
        from core.advanced import store

        _loaded["coverage"] = compute_coverage(store.get_advanced_df())
    return _loaded["coverage"]
