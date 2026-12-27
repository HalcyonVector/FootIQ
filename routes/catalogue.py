"""The leagues and seasons the site offers."""

from core.advanced import config as advanced_config

LEAGUES = [
    {
        "id": "Premier League",
        "name": "Premier League",
        "country": "England",
        "logo": "https://media.api-sports.io/football/leagues/39.png",
    },
    {
        "id": "La Liga",
        "name": "La Liga",
        "country": "Spain",
        "logo": "https://media.api-sports.io/football/leagues/140.png",
    },
    {
        "id": "Serie A",
        "name": "Serie A",
        "country": "Italy",
        "logo": "https://media.api-sports.io/football/leagues/135.png",
    },
    {
        "id": "Bundesliga",
        "name": "Bundesliga",
        "country": "Germany",
        "logo": "https://media.api-sports.io/football/leagues/78.png",
    },
    {
        "id": "Ligue 1",
        "name": "Ligue 1",
        "country": "France",
        "logo": "https://static.wikia.nocookie.net/logopedia/images/3/31/Ligue_1_2024.png",
    },
    # Newly-scraped leagues (core/advanced/config.py's LEAGUE_DIR_MAP has the
    # matching WhoScored cache-folder keys) — these ids MUST match that map
    # exactly, since the frontend just forwards whatever `id` is picked here
    # straight through as the `league` query/body param on every API call.
    {
        "id": "Championship",
        "name": "Championship (England)",
        "country": "England",
        "logo": "https://media.api-sports.io/football/leagues/40.png",
    },
    {
        "id": "Eredivisie",
        "name": "Eredivisie",
        "country": "Netherlands",
        "logo": "https://media.api-sports.io/football/leagues/88.png",
    },
    {
        "id": "Primeira Liga",
        "name": "Primeira Liga",
        "country": "Portugal",
        "logo": "https://media.api-sports.io/football/leagues/94.png",
    },
    {
        "id": "Belgian Pro League",
        "name": "Belgian Pro League",
        "country": "Belgium",
        "logo": "https://media.api-sports.io/football/leagues/144.png",
    },
    {
        "id": "Süper Lig",
        "name": "Süper Lig",
        "country": "Turkey",
        "logo": "https://media.api-sports.io/football/leagues/203.png",
    },
    {
        "id": "Scottish Premiership",
        "name": "Scottish Premiership",
        "country": "Scotland",
        "logo": "https://media.api-sports.io/football/leagues/179.png",
    },
    {
        "id": "Champions League",
        "name": "Champions League",
        "country": "Europe",
        "logo": "https://media.api-sports.io/football/leagues/2.png",
    },
    {
        "id": "Europa League",
        "name": "Europa League",
        "country": "Europe",
        "logo": "https://media.api-sports.io/football/leagues/3.png",
    },
    # Europa Conference League was scraped in full (447 matches, 3 seasons)
    # but WhoScored never returned usable match-event data for a single one
    # of them (confirmed via a full no-cache retry) — Champions/Europa League,
    # scraped in the same session, came back 100% clean, ruling out a
    # blocking/parallelism issue. This looks like a genuine coverage-tier gap
    # on WhoScored's side, not something scraping harder fixes, so it's
    # excluded here rather than shown as a league that always returns nothing.
    {
        "id": "World Cup",
        "name": "World Cup",
        "country": "International",
        "logo": "https://media.api-sports.io/football/leagues/1.png",
    },
    {
        "id": "European Championship",
        "name": "European Championship",
        "country": "International",
        "logo": "https://media.api-sports.io/football/leagues/4.png",
    },
]

# Domestic seasons computed from today's date (see core/advanced/config.py's
# all_domestic_seasons() docstring for why this used to be a hardcoded list
# and why that was a real bug), plus the two single-year competitions we
# have scraped data for (World Cup 2022, Euro 2024) — picking one of the
# top-3 rows with, say, "Champions League" just yields an honest "no data"
# until that season/league combo exists. World Cup 2026 already happened as
# of this writing but hasn't been scraped yet, so it's deliberately not
# listed here — an entry with no backing data is worse UX than no entry.
SEASONS = advanced_config.all_domestic_seasons() + ["2022", "2024"]

# The original 5-league scope, kept around for Scout's "top 5 only" pool
# option — narrowing to these avoids a smaller domestic league (e.g.
# Scottish Premiership) surfacing as someone's "most similar" player purely
# because the position cohort there is thinner, not because the profile
# actually matches better.
TOP5_LEAGUES = advanced_config.TOP5_LEAGUES
