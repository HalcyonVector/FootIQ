"""League tables, team styles and team pages."""

from flask import jsonify, request

from routes.catalogue import LEAGUES
from server import _fail, app, cached_json

# ─────────────────────────────────────────────────────────────────────────────
# API — league tables and team pages (built from the per-match rows)
# ─────────────────────────────────────────────────────────────────────────────

_LEAGUE_IDS = {lg["id"] for lg in LEAGUES}
_CUP_COMPETITIONS = {lg["id"] for lg in LEAGUES if lg["country"] in ("Europe", "International")}


@app.route("/api/league-table")
@cached_json
def api_league_table():
    league = request.args.get("league", "Premier League")
    season = request.args.get("season", "")
    if league not in _LEAGUE_IDS:
        return jsonify({"error": "unknown league"}), 400
    try:
        from core.advanced import store, tables

        table = tables.league_table(store.get_season_matches(league, season))
        return jsonify({"league": league, "season": season, "table": table, "cup": league in _CUP_COMPETITIONS})
    except Exception as e:
        return _fail(e)


@app.route("/api/team-styles")
@cached_json
def api_team_styles():
    """How every team in one competition-season plays (core/advanced/teams.py), ranked within it."""
    league = request.args.get("league", "Premier League")
    season = request.args.get("season", "2025-26")
    try:
        from core.advanced import teams

        return jsonify(
            {"league": league, "season": season, "metrics": teams.META, "teams": teams.team_styles(league, season)}
        )
    except Exception as e:
        return _fail(e)


@app.route("/api/team-network")
@cached_json
def api_team_network():
    """A team's pass network: its most-used players at their average touch position, joined by passes."""
    league, season, team = request.args.get("league", ""), request.args.get("season", ""), request.args.get("team", "")
    try:
        from core.advanced import teams

        return jsonify(teams.pass_network(league, season, team))
    except Exception as e:
        return _fail(e)


@app.route("/api/team-shots")
@cached_json
def api_team_shots():
    """Every shot a team took in one competition-season."""
    league, season, team = request.args.get("league", ""), request.args.get("season", ""), request.args.get("team", "")
    try:
        from core.advanced import teams

        return jsonify({"shots": teams.team_shots(league, season, team)})
    except Exception as e:
        return _fail(e)


@app.route("/api/team")
@cached_json
def api_team():
    league = request.args.get("league", "Premier League")
    season = request.args.get("season", "")
    team = request.args.get("team", "").strip()
    if league not in _LEAGUE_IDS or not team:
        return jsonify({"error": "league and team required"}), 400
    try:
        from core.advanced import store, tables

        rows = store.get_season_matches(league, season)
        adv = store.get_advanced_df()
        names = {}
        if not adv.empty:
            cur = adv[(adv["league"] == league) & (adv["season"] == season)]
            names = dict(zip(cur["whoscored_player_id"].astype(int), cur["player_name"]))
        page = tables.team_page(rows, team, names)
        if page is None:
            return jsonify({"error": "team not found"}), 404
        return jsonify({"league": league, "season": season, "cup": league in _CUP_COMPETITIONS, **page})
    except Exception as e:
        return _fail(e)
