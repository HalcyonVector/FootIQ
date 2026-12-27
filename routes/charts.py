"""The chart for each metric category."""

from flask import jsonify

from core.advanced import config as advanced_config
from routes.catalogue import SEASONS
from routes.scope import _parse_scope, _scoped_df
from server import _CACHE_MAX, _body, _chart_cache, _fail, _int, _need, app


@app.route("/api/category-chart", methods=["POST"])
def api_category_chart():
    """A titled GRID of charts (3-4 for most categories, fewer where a
    category genuinely has less raw variety to show) for a given Advanced
    Metrics tab, rendered lazily on tab activation — never bundled into
    /api/advanced-stats, which must stay fast. Each entry in the returned
    `charts` list is {key, title, image}. `filter` is an optional
    comma-separated string whose meaning depends on category (passing: mode;
    aerial: phases; half_spaces: mode; carrying: followups to show) — it
    only ever affects that category's primary pitch-map chart; the
    companion charts always reflect the full, unfiltered data."""
    try:
        body = _body()
        player_id = _int(_need(body, "player_id"), "player_id")
        league = body.get("league", "Premier League")
        season = body.get("season", "2024-25")
        category = _need(body, "category")
        filt = body.get("filter", "")
        scope = _parse_scope(body, league)

        cache_key = ("category_chart", player_id, league, season, category, filt, scope)
        if cache_key in _chart_cache:
            return jsonify(_chart_cache[cache_key])

        from core.advanced import percentiles as pct_mod
        from core.advanced.identity import match_to_advanced_row
        from core.advanced.store import get_advanced_df, get_chart_events

        df = _scoped_df(get_advanced_df(), league, scope)
        row = match_to_advanced_row(player_id, league, season, df)
        if row is None:
            return jsonify({"error": "No data for this player/season"}), 404
        player_name = row.get("player_name")

        def recs(prefix, fields=None):
            # Reads only this one category's league/season partition,
            # filtered to this one player — never the whole chart-events
            # dataset (see core/advanced/store.get_chart_events docstring).
            return get_chart_events(prefix, player_id, league, season)

        _stats_cache = {}

        def stats_for(cat_key):
            """Ranks only cat_key against the cohort (build_one_category),
            not all 12 categories — every call site in this endpoint only
            ever asks for the one category whose tab is actually being
            rendered, so there's nothing to gain from computing the other 11.
            Still memoized per cat_key in case a category ever calls this
            more than once in a single request."""
            if cat_key not in _stats_cache:
                cat = pct_mod.build_one_category(row, row.get("position", ""), season, df, cat_key)
                _stats_cache[cat_key] = cat["rows"][0]["stats"] if cat else []
            return _stats_cache[cat_key]

        from visuals import specs as sp

        chart_stats = None  # only Carrying returns this -- its counts render as HTML chips
        charts = []  # list of {key, title, spec}

        def chart(key, title, spec):
            charts.append({"key": key, "title": title, "spec": spec})

        if category == "passing":
            passes = recs("passing", ["x", "y", "end_x", "end_y", "completed", "progressive", "into_box", "release_s"])
            mode = filt or "progressive"
            # Every companion chart respects the same filter as the map --
            # "Progressive & into box" looks at just that subset, not the whole
            # season, so the tile grid never shows charts that look identical
            # regardless of which toggle is picked.
            subset = mode == "progressive"
            filtered_passes = [p for p in passes if p["progressive"] or p["into_box"]] if subset else passes
            of = len(passes) if subset else None  # tells the tiles they show a subset, and of how many
            chart("map", "Pass Map", sp.passing_map(passes, mode))
            chart(
                "outcome", "Outcome Breakdown", sp.pass_outcomes(sp.forward_attempts(passes) if subset else passes, of)
            )
            chart("release", "Release Times", sp.release_times(filtered_passes, of))
            chart("zone", "Pass Origin by Third", sp.pass_zones(filtered_passes, of))

        elif category == "shooting":
            shots = recs("shooting", ["x", "y", "outcome", "body_part"])
            chart("map", "Shot Map", sp.shot_map(shots))
            chart("distance", "Shot Distance", sp.shot_distance(shots))
            chart("body_part", "Body Part", sp.shot_body_parts(shots))
            chart("funnel", "Conversion Funnel", sp.shot_funnel(shots))

        elif category == "carrying":
            show = tuple(filt.split(",")) if filt else ("prog_pass", "takeon_won", "takeon_lost")
            carries = recs("carrying", ["start_x", "start_y", "end_x", "end_y", "progressive", "followup"])
            takeons = recs("takeons", ["x", "y", "outcome"])
            map_spec, map_stats = sp.carry_map(carries, show=show)
            rose_spec, rose_stats = sp.carry_rose(carries)
            chart_stats = {**map_stats, **rose_stats}
            chart("map", "Progressive Carries", map_spec)
            chart("rose", "Carry Angle Rose", rose_spec)
            chart("distance", "Carry Distance", sp.carry_distance(carries))
            chart("takeons", "Take-Ons", sp.takeon_map(takeons))

        elif category == "aerial":
            phases = tuple(filt.split(",")) if filt else ("open_play", "set_piece")
            duels = recs("aerial", ["x", "y", "won", "phase"])
            stats = stats_for("aerial")
            chart("map", "Duel Locations", sp.aerial_map(duels, phases))
            chart("outcome", "After Winning a Duel", sp.aerial_outcomes(stats))
            chart("phase", "Win Rate by Phase", sp.aerial_phases(stats, phases))

        elif category == "holdup":
            zone = filt or "final"
            all_episodes = recs("holdup", ["x", "y", "zone", "outcome"])
            episodes = all_episodes if zone == "whole" else [ep for ep in all_episodes if ep["zone"] == zone]
            chart("map", "Hold-Up Episodes", sp.holdup_map(episodes))
            chart("outcome", "Outcome Breakdown", sp.holdup_outcomes(episodes))
            chart("zone_volume", "Episodes by Zone", sp.holdup_zones(all_episodes))

        elif category == "half_spaces":
            hs_mode = filt or "offensive"
            offense = recs("half_space_off", ["x", "y", "end_x", "end_y", "kind"])
            defense = recs("half_space_def", ["x", "y", "kind"])
            stats = stats_for("half_spaces")
            # Side Split mixes both regardless of mode (deliberately), but
            # Percentiles switches with the map.
            chart("map", "Half-Space Play", sp.half_space_map(offense, defense, hs_mode))
            chart("side_split", "Side Split", sp.half_space_sides(offense, defense))
            chart("percentiles", "Percentiles", sp.half_space_percentiles(stats, hs_mode))

        elif category == "tempo":
            actions = recs("tempo", ["x", "y", "end_x", "end_y", "kind", "release_s"])
            chart("map", "Tempo Actions", sp.tempo_map(actions))
            chart("release", "Release Times", sp.tempo_release(actions))
            chart("balance", "Injector vs Reset", sp.tempo_balance(actions))

        elif category == "defending":
            actions = recs("defending", ["x", "y", "action", "outcome"])
            chart("map", "Defensive Actions", sp.defending_map(actions))
            chart("zone", "Actions by Zone", sp.defending_zones(actions))
            chart("type", "Action-Type Breakdown", sp.defending_types(actions))

        elif category == "post_recovery":
            recoveries = recs("post_recovery", ["x", "y", "end_x", "end_y", "outcome"])
            chart("map", "Post-Recovery Sequences", sp.post_recovery_map(recoveries))
            chart("outcome", "Outcome Breakdown", sp.post_recovery_outcomes(recoveries))
            chart("zone", "Recoveries by Third", sp.post_recovery_zones(recoveries))

        elif category == "goalkeeping":
            shots = recs("goalkeeping", ["x", "y", "outcome"])
            stats = stats_for("goalkeeping")
            chart("map", "Shots Faced", sp.gk_map(shots))
            chart("outcome", "Shot Outcome", sp.gk_outcomes(shots))
            chart("distribution", "Distribution Profile", sp.gk_distribution(stats))

        elif category == "decision_making":
            stats = stats_for("decision_making")
            chart("bloom", "Decision-Making Bloom", sp.decision_bloom(stats))
            chart("bar", "Percentile Ranking", sp.decision_bars(stats))

        elif category == "final_third":
            position = row.get("position", "")
            points = pct_mod.build_final_third_scatter(position, season, df, player_id)
            cohort = pct_mod.build_cohort(df, position, season)
            floor_pct, per_touch_pct, _, _ = pct_mod.final_third_pillar_percentiles(row, cohort, df, season)
            target = next((p for p in points if p["is_target"]), None)
            player_completeness = target["completeness"] if target else None
            chart("scatter", "Completeness vs Impact", sp.final_third_scatter(player_name, points))
            chart("pillars", "Four Pillars", sp.pillar_bars(floor_pct, per_touch_pct))
            chart(
                "distribution",
                "Cohort Distribution",
                sp.completeness_distribution(player_name, points, player_completeness),
            )

        else:
            return jsonify({"error": f"Unknown category '{category}'"}), 400

        # Shared across every category -- "is this player trending up or down
        # relative to their cohort", something multi-season data already
        # supports but nothing else in the app surfaces.
        from core.advanced.composite import category_percentile_trend
        from core.advanced.metrics_master import CATEGORIES

        # Chronological oldest -> newest for a left-to-right timeline. SEASONS
        # is dropdown-display order (newest domestic season first, tournament
        # one-offs tacked on the end), NOT a timeline -- sort by the real
        # calendar order instead (see season_sort_key's docstring).
        trend_seasons = sorted(SEASONS, key=advanced_config.season_sort_key)
        trend_values = category_percentile_trend(player_id, category, trend_seasons, df)
        chart(
            "trend",
            "Season Trend",
            sp.trend(trend_seasons, trend_values, sub=f"{CATEGORIES[category]['label']} · percentile by season"),
        )

        result = {"charts": charts}
        if chart_stats is not None:
            result["stats"] = chart_stats
        if len(_chart_cache) >= _CACHE_MAX:
            _chart_cache.pop(next(iter(_chart_cache)))
        _chart_cache[cache_key] = result
        return jsonify(result)
    except Exception as e:
        return _fail(e)
