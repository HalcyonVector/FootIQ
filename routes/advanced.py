"""Advanced metrics, player overview and pass map."""

from flask import jsonify

from routes.player import _sample_for
from routes.scope import _parse_scope, _scoped_df
from server import _body, _fail, _int, _need, app, cached_json, get_player_stats


@app.route("/api/advanced-stats", methods=["POST"])
@cached_json
def api_advanced_stats():
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")
        scope = _parse_scope(body, league)

        raw = get_player_stats(player_id, league, season)
        if not raw:
            return jsonify({"player": None, "categories": []})

        from core.advanced.composite import compute_composite
        from core.advanced.identity import match_to_advanced_row
        from core.advanced.percentiles import build_all_categories
        from core.advanced.store import get_advanced_df

        df = _scoped_df(get_advanced_df(), league, scope)
        if df.empty:
            return jsonify({"player": raw, "categories": []})

        row = match_to_advanced_row(player_id, league, season, df)
        if row is None:
            return jsonify({"player": raw, "categories": []})

        categories = build_all_categories(row, raw.get("position", ""), season, df)
        # Same composite Compare already shows per player — the single-player
        # header has styled-but-unused CSS for this (.profile-score/.score-num
        # in style.css) that was never wired up on this page.
        composite = compute_composite(categories, raw.get("position", ""))
        # How repeatable each metric is from one season to the next, so the page can flag
        # numbers that are mostly noise at a single season's sample.
        from core.advanced import extras
        from core.advanced.summary import insights

        stab = extras.stability()
        for cat in categories:
            for row_ in cat.get("rows") or []:
                for st in row_.get("stats") or []:
                    info = stab.get(st.get("key"))
                    if info:
                        st["reliability"] = {"tier": info["tier"], "r": info["r"]}
        from visuals import specs as _sp

        return jsonify(
            {
                "player": raw,
                "categories": categories,
                "composite": composite,
                "scope": scope,
                "insights": insights(categories, sample=_sample_for(raw)),
                "profile": _sp.profile_radar(
                    categories,
                    raw.get("name") or "",
                    f"{league} players in the same position group"
                    if scope == "league"
                    else "Top 5 league players in the same position group"
                    if scope == "top5"
                    else "players in the same position group, every league",
                ),
            }
        )
    except Exception as e:
        return _fail(e)


@app.route("/api/player-overview", methods=["POST"])
@cached_json
def api_player_overview():
    """Season stat line, form, career table, shot map (with xG) and
    heatmaps for one player-season -- the "paid-site" overview. Reads only
    this player's slice of the partitioned Overview tables."""
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")

        # Resolve the season the stats card actually shows (lookup falls
        # back to another season if this one has no row).
        raw = get_player_stats(player_id, league, season)
        if raw:
            season = raw["season"]

        from core.advanced import store, summary

        rows = store.get_player_matches(player_id, league, season)
        if not rows:
            return jsonify({"available": False})

        return jsonify(
            {
                "available": True,
                "season": season,
                "line": summary.season_line(rows),
                "form": summary.form(rows),
                "career": summary.career(store.get_player_matches(player_id)),
                **_overview_visuals(player_id, league, season),
            }
        )
    except Exception as e:
        return _fail(e)


def _overview_visuals(player_id: int, league: str, season: str) -> dict:
    """Shot map + heatmap payload shared by the profile Overview and Compare."""
    from core.advanced import store
    from core.advanced.overview import GRID_X, GRID_Y

    return {
        "shots": store.get_player_shots(player_id, league, season),
        "heat": store.get_player_heat(player_id, league, season),
        "grid": {"x": GRID_X, "y": GRID_Y},
    }


@app.route("/api/pass-map", methods=["POST"])
@cached_json
def api_pass_map():
    """Passes (with progressive / into-box flags) and the chances this player
    created, for the profile's pass map. Coordinates are compact arrays; the
    client filters by mode."""
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")

        from core.advanced import store

        events = store.get_chart_events("passing", player_id, league, season)
        chances = store.get_chances_created(player_id, league, season)
        if not events and not chances:
            return jsonify({"available": False})

        # [x, y, end_x, end_y, flags]  flags: 1 = completed, 2 = progressive, 4 = into box
        passes = []
        for e in events:
            if e.get("x") is None or e.get("end_x") is None:
                continue
            flags = (
                (1 if e.get("completed") else 0) | (2 if e.get("progressive") else 0) | (4 if e.get("into_box") else 0)
            )
            passes.append([round(e["x"], 1), round(e["y"], 1), round(e["end_x"], 1), round(e["end_y"], 1), flags])
        chances = [c for c in chances if c.get("ax") is not None and c.get("aex") is not None]
        return jsonify({"available": True, "passes": passes, "chances": chances})
    except Exception as e:
        return _fail(e)
