"""Compare players and find similar ones."""

from flask import jsonify

from routes.advanced import _overview_visuals
from routes.catalogue import SEASONS, TOP5_LEAGUES
from routes.player import _sample_for
from server import _CACHE_MAX, _body, _chart_cache, _fail, _int, _need, _opt_int, app, cached_json

# ─────────────────────────────────────────────────────────────────────────────
# API — Compare (2-4 players side by side, built on the same event data)
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/compare-stats", methods=["POST"])
@cached_json
def api_compare_stats():
    try:
        body = _body()
        players_in = body.get("players", [])
        if not (2 <= len(players_in) <= 4):
            return jsonify({"error": "Provide 2-4 players"}), 400

        from core.advanced.composite import compute_composite
        from core.advanced.identity import match_to_advanced_row
        from core.advanced.lookup import _clean_minutes, _clean_position
        from core.advanced.percentiles import build_all_categories
        from core.advanced.store import get_advanced_df
        from visuals import specs as sp

        df = get_advanced_df()
        if df.empty:
            return jsonify({"error": "No data"}), 404

        players = []
        for p in players_in:
            pid = _int(_need(p, "player_id"), "player_id")
            league = p.get("league", "Premier League")
            season = p.get("season", "2024-25")
            row = match_to_advanced_row(pid, league, season, df)
            if row is None:
                return jsonify({"error": f"No data for player {pid} in {league} {season}"}), 404
            # Photo is intentionally NOT fetched here (that's a synchronous
            # network call to Wikipedia per player) — the frontend lazy-loads
            # it client-side after the card is already on screen, same as
            # the Player and Scout pages.
            position = _clean_position(row.get("position"))
            cats = build_all_categories(row, row.get("position", ""), season, df)
            from core.advanced import store as _store
            from core.advanced import summary as _summary

            mrows = _store.get_player_matches(pid, league, season)
            players.append(
                {
                    "player_id": pid,
                    "name": row.get("player_name"),
                    "team": row.get("team_name"),
                    "league": league,
                    "season": season,
                    "position": position,
                    "minutes": _clean_minutes(row.get("total_minutes")),
                    # same "Limited sample" rule as the player page, so a 300-minute player is flagged here too
                    "sample": _sample_for(
                        {
                            "id": pid,
                            "league": league,
                            "season": season,
                            "minutes": _clean_minutes(row.get("total_minutes")) or 0,
                        }
                    ),
                    "cats": cats,
                    "composite": compute_composite(cats, row.get("position", "")),
                    # season stat line + shot map + heatmap (None until the overview tables are built)
                    "overview": (
                        {"line": _summary.season_line(mrows), **_overview_visuals(pid, league, season)}
                        if mrows
                        else None
                    ),
                }
            )

        # In the order given, not sorted: each player's colour follows their position, so A-then-B
        # and B-then-A need different charts.
        cache_key = ("compare_charts", tuple((p["player_id"], p["league"], p["season"]) for p in players))
        if cache_key in _chart_cache:
            charts = _chart_cache[cache_key]
        else:
            charts = [
                {"key": "composite", "title": "Composite Rating", "spec": sp.compare_composite(players)},
                {"key": "radar", "title": "Headline Comparison", "spec": sp.compare_radar(players)},
                {
                    "key": "categories",
                    "title": "Category Percentile Comparison",
                    "spec": sp.compare_categories(players),
                },
            ]
            if len(_chart_cache) >= _CACHE_MAX:
                _chart_cache.pop(next(iter(_chart_cache)))
            _chart_cache[cache_key] = charts

        return jsonify({"players": players, "charts": charts})
    except Exception as e:
        return _fail(e)


# ─────────────────────────────────────────────────────────────────────────────
# API — Scout (whole-profile percentile-vector similarity search)
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/scout-similar", methods=["POST"])
@cached_json
def api_scout_similar():
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")
        limit = min(max(_int(body.get("limit", 20), "limit"), 1), 20)
        max_age = body.get("max_age")
        max_age = _opt_int(max_age, "max_age")
        # Which seasons the candidates may come from. "recent" (the default) is the two newest seasons,
        # so a scout sees players as they are now rather than someone's best match from years ago.
        season_pool = body.get("season_pool", "recent")
        seasons = {"recent": SEASONS[:2], "current": SEASONS[:1], "previous": SEASONS[1:2]}.get(season_pool)
        league_pool = body.get("league_pool", "all")
        if league_pool == "top5":
            leagues = TOP5_LEAGUES
        elif league_pool and league_pool != "all":
            leagues = [league_pool]
        else:
            leagues = None

        from core.advanced.identity import match_to_advanced_row
        from core.advanced.lookup import _clean_age, _clean_minutes, _clean_position
        from core.advanced.scout import find_similar
        from core.advanced.store import get_advanced_df

        df = get_advanced_df()
        if df.empty:
            return jsonify({"error": "No data"}), 404

        target_row = match_to_advanced_row(player_id, league, season, df)
        if target_row is None:
            return jsonify({"error": "No data for this player/season"}), 404
        # No photo fetch here — scout.js already rendered the target header
        # (with an initials placeholder) from the /api/search result before
        # this request even started, and lazy-loads the real photo itself.

        matches, widened = find_similar(
            df, player_id, league, season, limit=limit, max_age=max_age, leagues=leagues, seasons=seasons
        )
        return jsonify(
            {
                "target": {
                    "player_id": player_id,
                    "name": target_row.get("player_name"),
                    "team": target_row.get("team_name"),
                    "league": league,
                    "season": season,
                    "position": _clean_position(target_row.get("position")),
                    "age": _clean_age(target_row.get("age")),
                    "minutes": _clean_minutes(target_row.get("total_minutes")),
                },
                "matches": matches,
                "widened": widened,
            }
        )
    except Exception as e:
        return _fail(e)
