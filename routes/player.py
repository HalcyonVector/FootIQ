"""Player search, profile, photo and home page data."""

import os

from flask import jsonify, request

from core.advanced import config as advanced_config
from core.media import get_wikimedia_image
from routes.catalogue import LEAGUES
from routes.scope import EXCLUDED_COMPETITIONS
from routes.teams import _LEAGUE_IDS
from server import _fail, _int, app, cached_json, get_player_stats, search_players, search_players_global

# ─────────────────────────────────────────────────────────────────────────────
# API — misc
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/player-image")
def api_player_image():
    name = request.args.get("name", "").strip()
    team = request.args.get("team", "").strip()
    if not name:
        return jsonify({"url": ""})
    url = get_wikimedia_image(name, team=team)
    return jsonify({"url": url})


@app.route("/api/leagues")
def api_leagues():
    return jsonify(LEAGUES)


def _sample_for(player: dict) -> dict:
    """Is this player-season a thin sample (the "Limited sample" chip, and the strengths list's
    "early signs" label)? Judged against the minutes the player's team played in the competition."""
    from core.advanced import store
    from core.advanced.config import minutes_floor_for
    from core.advanced.lookup import get_season_progress
    from core.advanced.summary import sample_info

    progress = get_season_progress(player["league"], player["season"])
    floor = minutes_floor_for(progress)
    played_for = {r["team"] for r in store.get_player_matches(player["id"], player["league"], player["season"])}
    counts = store.get_team_match_counts(player["league"], player["season"])
    team_matches = max((counts.get(t, 0) for t in played_for), default=0)
    return sample_info(player["minutes"], team_matches, floor=floor, progress=progress)


@app.route("/api/player")
@cached_json
def api_player():
    """One player for a given league/season (same shape the search results
    use) plus every season they appear in. Backs shareable /player?id=...
    links and the profile's season switcher. Falls back to another season
    in the same league if the requested one has no row (see
    get_player_stats), so the caller should read `player.season`."""
    try:
        player_id = int(request.args["id"])
    except (KeyError, ValueError):
        return jsonify({"error": "id required"}), 400
    league = request.args.get("league", "Premier League")
    season = request.args.get("season", "")
    from core.advanced.lookup import get_player_seasons

    seasons = get_player_seasons(player_id)
    player = get_player_stats(player_id, league, season)
    if not player and seasons:
        # unknown league/season combo: land on the player's newest season instead
        player = get_player_stats(player_id, seasons[0]["league"], seasons[0]["season"])
    if not player:
        return jsonify({"player": None, "seasons": []}), 404

    sample = _sample_for(player)
    # Matches the source has no events for in this competition-season: a player's totals there are
    # likely a little low, so the profile says so when it is more than a few percent.
    from core.advanced import extras

    cov = next(
        (r for r in extras.coverage() if r["league"] == player["league"] and r["season"] == player["season"]), None
    )
    if cov and cov.get("scheduled") and cov.get("missing", 0) / cov["scheduled"] > 0.05:
        pct = round(100 * cov["missing"] / cov["scheduled"])
        sample["missing_note"] = (
            f"{cov['missing']} of {cov['scheduled']} matches in {player['league']} {player['season']} "
            f"({pct}%) have no event data at the source, so this player's totals may be a little low."
        )
    return jsonify({"player": player, "seasons": seasons, "sample": sample})


# ─────────────────────────────────────────────────────────────────────────────
# API — search
# ─────────────────────────────────────────────────────────────────────────────


@app.route("/api/search")
def api_search():
    name = request.args.get("name", "").strip()
    league = request.args.get("league", "Premier League")
    season = request.args.get("season", "2024-25")
    all_leagues = request.args.get("all_leagues", "0") == "1"

    if len(name) < 2:
        return jsonify([])

    try:
        if all_leagues:
            results = search_players_global(name, season)
        else:
            results = search_players(name, league, season)
            if not results:
                results = search_players_global(name, season)
        return jsonify(results[:15])
    except Exception as e:
        return _fail(e)


# ─────────────────────────────────────────────────────────────────────────────
# API — home page facts and featured players (all real, computed from the dataset)
# ─────────────────────────────────────────────────────────────────────────────
def _hub_facts() -> dict:
    """Home-page facts. The expensive parts come from data/advanced/extras.json (built with the
    data); only the 'updated' date is read here, from the release pointer."""
    import json as _json
    from datetime import date

    from core.advanced import extras

    facts = dict(extras.hub_facts())
    try:
        built = _json.load(open(os.path.join(advanced_config.ADVANCED_DATA_DIR, "..", "DATA_VERSION")))["built"]
        d = date.fromisoformat(built)
        facts["updated"] = f"{d.day} {d.strftime('%b %Y')}"
        facts["updated_iso"] = d.isoformat()
    except Exception:
        facts["updated"] = facts["updated_iso"] = ""
    return facts


@app.route("/api/hub")
def api_hub():
    try:
        return jsonify(_hub_facts())
    except Exception as e:
        return _fail(e)


@app.route("/api/hub-player")
def api_hub_player():
    """Real numbers for one featured player: the radar percentiles, the season goals line
    and the Final Third score -- the same figures the Player page shows."""
    try:
        from core.advanced import extras

        i = _int(request.args.get("i", 0), "i")
        if not (0 <= i < len(extras.hub_facts()["featured"])):
            return jsonify({"error": "no such player"}), 404
        return jsonify(extras.hub_player(i))
    except Exception as e:
        return _fail(e)


@app.route("/api/season-goals")
@cached_json
def api_season_goals():
    """Every goal of one competition, this season's once a third of it is played: the landing page's pitch."""
    league = request.args.get("league", "Premier League")
    if league not in _LEAGUE_IDS:
        return jsonify({"error": "unknown league"}), 400
    try:
        from core.advanced import home_visuals

        return jsonify(home_visuals.season_goals(league, home_visuals.landing_season(league)))
    except Exception as e:
        return _fail(e)


@app.route("/api/example-chances")
@cached_json
def api_example_chances():
    """The chances one example player created: the pitch on the player search page."""
    try:
        from core.advanced import home_visuals

        return jsonify(home_visuals.example_chances())
    except Exception as e:
        return _fail(e)


@app.route("/api/coverage")
def api_coverage():
    """Per competition-season: matches parsed, player-seasons, how many clear the minutes floor
    for percentile ranking, and how much of the season has been played."""
    try:
        from core.advanced import extras

        return jsonify({"rows": extras.coverage(), "excluded": EXCLUDED_COMPETITIONS})
    except Exception as e:
        return _fail(e)
