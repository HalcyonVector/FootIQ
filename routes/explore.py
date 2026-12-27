"""Explore lists, scatters and quadrant plots."""

from flask import jsonify

from server import _body, _fail, _need, _opt_int, app, cached_json

# ─────────────────────────────────────────────────────────────────────────────
# API — Explore (ranked stat browsing — discovery without a reference player)
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/explore", methods=["POST"])
@cached_json
def api_explore():
    try:
        body = _body()
        metric_col = _need(body, "metric")
        season = body.get("season", "2024-25")
        league = body.get("league", "all")
        position_group = body.get("position_group", "all")
        min_minutes = body.get("min_minutes")
        min_minutes = _opt_int(min_minutes, "min_minutes")

        from core.advanced.explore import rank_players
        from core.advanced.store import get_advanced_df

        df = get_advanced_df()
        if df.empty:
            return jsonify({"error": "No data"}), 404

        results = rank_players(
            df,
            metric_col,
            season,
            league=league,
            position_group=position_group,
            min_minutes=min_minutes,
            limit=25,
        )
        return jsonify({"results": results})
    except Exception as e:
        return _fail(e)


@app.route("/api/explore-scatter", methods=["POST"])
@cached_json
def api_explore_scatter():
    """Two metrics against each other for every player in the filtered cohort."""
    try:
        body = _body()
        x_col, y_col = _need(body, "x_metric"), _need(body, "y_metric")
        min_minutes = body.get("min_minutes")
        min_minutes = _opt_int(min_minutes, "min_minutes")

        from core.advanced.explore import explorable_metrics, scatter_points
        from core.advanced.metrics_master import INVERTED_METRICS
        from core.advanced.store import get_advanced_df
        from visuals import specs as sp

        df = get_advanced_df()
        if df.empty:
            return jsonify({"error": "No data"}), 404
        info = {m["col"]: m for c in explorable_metrics() for m in c["metrics"]}
        if x_col not in info or y_col not in info:
            return jsonify({"error": "Unknown metric"}), 400
        pts = scatter_points(
            df,
            x_col,
            y_col,
            body.get("season", "2024-25"),
            body.get("league", "all"),
            body.get("position_group", "all"),
            min_minutes,
        )
        spec = sp.metric_scatter(
            pts,
            info[x_col]["label"],
            info[y_col]["label"],
            info[x_col]["unit"],
            info[y_col]["unit"],
            x_col in INVERTED_METRICS,
            y_col in INVERTED_METRICS,
            sub=f"{len(pts)} players. Dashed lines are the medians. Click a dot for the profile.",
        )
        return jsonify({"spec": spec, "n": len(pts)})
    except Exception as e:
        return _fail(e)


@app.route("/api/explore-quadrant", methods=["POST"])
@cached_json
def api_explore_quadrant():
    """One of the curated quadrant plots (core/advanced/quadrants.py)."""
    try:
        body = _body()
        min_minutes = body.get("min_minutes")
        min_minutes = _opt_int(min_minutes, "min_minutes")

        from core.advanced import quadrants
        from core.advanced.explore import explorable_metrics
        from core.advanced.store import get_advanced_df
        from visuals import specs as sp

        if body.get("preset") not in quadrants.BY_ID:
            return jsonify({"error": "Unknown plot"}), 400
        df = get_advanced_df()
        if df.empty:
            return jsonify({"error": "No data"}), 404
        info = {**quadrants.EXTRA_LABELS, **{m["col"]: m for c in explorable_metrics() for m in c["metrics"]}}
        res = quadrants.quadrant_points(
            df,
            body["preset"],
            body.get("season", "2024-25"),
            body.get("league", "all"),
            body.get("position_group", "all"),
            min_minutes,
        )
        n = len(res["points"])
        spec = sp.quadrant_plot(
            res,
            info,
            sub=f"{n} players. Each axis is a 0-100 index: the average percentile of the "
            f"metrics behind it. Hover a dot to see them; click for the profile.",
        )
        return jsonify({"spec": spec, "n": n})
    except Exception as e:
        return _fail(e)
