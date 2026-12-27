"""
FootIQ — Flask Application
REST API routes + Jinja2 page rendering.

Stats-first: search a player, see their event-derived Advanced Metrics
(12 tabs) and Combination Play. Everything is built from the scraped
WhoScored/Opta match data (core/advanced/) — the old FBref-CSV-backed
simple-stats/Compare/Scout system has been retired.
"""

from server import _ensure_warm_started, app  # first: it starts the boot clock

# Importing a routes module registers its pages and endpoints on the app.
from routes import advanced, charts, compare, explore, linkup, pages, teams  # noqa: F401
from routes.catalogue import LEAGUES
from routes.player import _hub_facts
from routes.scope import EXCLUDED_COMPETITIONS

__all__ = ["EXCLUDED_COMPETITIONS", "LEAGUES", "_hub_facts", "app"]


if __name__ == "__main__":
    import os

    # Render (and most hosts) set PORT and expect a bind on 0.0.0.0. Debug
    # mode stays local-only — the Werkzeug debugger it enables lets anyone
    # who can reach an unhandled-exception page execute arbitrary code,
    # which is fine on localhost but not something to expose publicly.
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    _ensure_warm_started()
    app.run(host="0.0.0.0", port=port, debug=debug, use_reloader=False, threaded=True)
