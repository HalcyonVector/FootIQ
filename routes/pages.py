"""The HTML pages."""

from flask import render_template

from routes.catalogue import LEAGUES, SEASONS, TOP5_LEAGUES
from server import app

# ─────────────────────────────────────────────────────────────────────────────
# Pages
# ─────────────────────────────────────────────────────────────────────────────


def _season_pickers() -> dict:
    """Template context for every page with a season picker: the list, the default (newest mostly-played
    season) and which listed seasons are still in progress."""
    from core.advanced import extras

    default, in_progress = extras.season_status(SEASONS)
    return {"seasons": SEASONS, "default_season": default, "in_progress": in_progress, "top5": TOP5_LEAGUES}


@app.route("/")
def index():
    from core.advanced import extras
    from core.advanced.home_visuals import slug

    # the landing pitch shows club competitions; national tournaments have no goals in the season it draws
    leagues = [{**lg, "slug": slug(lg["id"])} for lg in LEAGUES if lg["country"] != "International"]
    return render_template("hub.html", home=extras.page_info(), goal_leagues=leagues)


@app.route("/player")
def player_page():
    from core.advanced import extras

    return render_template("player.html", leagues=LEAGUES, home=extras.page_info(), **_season_pickers())


@app.route("/compare")
def compare_page():
    return render_template("compare.html", leagues=LEAGUES, **_season_pickers())


@app.route("/scout")
def scout_page():
    return render_template("scout.html", leagues=LEAGUES, **_season_pickers())


@app.route("/league")
def league_page():
    return render_template("league.html", leagues=LEAGUES, **_season_pickers())


@app.route("/team")
def team_page():
    return render_template("team.html", leagues=LEAGUES, **_season_pickers())


@app.route("/favicon.ico")
def favicon():
    from flask import send_from_directory

    return send_from_directory(app.static_folder, "favicon.ico", mimetype="image/x-icon")


@app.route("/coverage")
def coverage_page():
    return render_template("coverage.html", leagues=LEAGUES)


@app.route("/explore")
def explore_page():
    from core.advanced.explore import explorable_metrics
    from core.advanced.quadrants import public_presets

    return render_template(
        "explore.html",
        leagues=LEAGUES,
        **_season_pickers(),
        categories=explorable_metrics(),
        quadrants=public_presets(),
    )
