"""Read the league, season and position filters of a request."""

from routes.catalogue import TOP5_LEAGUES

# Scraped but left out of the app, with the reason (shown on the coverage page).
EXCLUDED_COMPETITIONS = [
    {
        "name": "Europa Conference League",
        "reason": "The source returned no usable match events for any of its 447 matches.",
    }
]


_SCOPED: dict = {}


def _parse_scope(body, league) -> str:
    """The percentile scope a request asks for: "all", "league" or "top5". "top5" only applies to a player
    who plays in one of the five leagues (the cohort has to contain the player's own row), otherwise it
    is treated as "all"."""
    scope = body.get("scope")
    if scope == "league":
        return "league"
    if scope == "top5" and league in TOP5_LEAGUES:
        return "top5"
    return "all"


def _scoped_df(df, league, scope):
    """The table percentiles are ranked against. 'all' (default) is every competition that season;
    'league' is just the player's own competition, so a Premier League midfielder is ranked
    against Premier League midfielders only; 'top5' is the five biggest leagues together. Subsets
    are kept (a few at most) so the same object comes back for repeated requests."""
    if scope == "top5":
        key = (id(df), "top5")
    elif scope == "league" and league and league != "all":
        key = (id(df), league)
    else:
        return df
    sub = _SCOPED.get(key)
    if sub is None:
        if len(_SCOPED) >= 3:  # each is a slice of the player table; three keeps memory in check
            _SCOPED.pop(next(iter(_SCOPED)))
        sub = _SCOPED[key] = df[df["league"].isin(TOP5_LEAGUES)] if scope == "top5" else df[df["league"] == league]
    return sub
