"""
Data for the two opening pages' drawings, read from the same tables the app pages use:

* the landing page: every goal of one competition-season (where it was struck, where it crossed the
  line, who scored and who set it up), then one drawing per app page: the top scorer's percentiles,
  the top two compared, the top-scoring team's pass network, everyone by likeness to the top scorer,
  and the scoring race week by week
* the player search page: the chances one example player created

The static site ships these as small JSON files (deploy/build_static.py); the Flask app answers the
same calls on demand.
"""

import re
import unicodedata
from collections import Counter

HEAD, PENALTY, OUTSIDE = 1, 2, 4  # bits of a goal's `kind`
EXAMPLE = {"id": 123761, "name": "Bruno Fernandes", "league": "Premier League", "season": "2025-26"}


def slug(name: str) -> str:
    """File name of a competition's goals (static/js/static-shim.js builds the same one)."""
    plain = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def outside_box(x: float, y: float) -> bool:
    return x < 83 or y < 21.1 or y > 78.9


def landing_season(league: str, df=None) -> str:
    """The season the landing page shows for a competition: the newest one that is at least a third played.
    Before that its top scorers have a handful of goals each, so the finished season stays up."""
    from core.advanced import config, store

    df = store.get_advanced_df() if df is None else df
    part = df[(df["league"] == league) & df["season"].astype(str).str.fullmatch(r"\d{4}-\d{2}")]
    progress = part["season_progress"].fillna(1.0).groupby(part["season"]).first()
    shown = [s for s, p in progress.items() if p >= config.SHOWN_FROM]
    return max(shown or progress.index, key=config.season_sort_key)


def season_goals(league: str, season: str, df=None) -> dict:
    """{"goals": [[x, y, goal_mouth_y, minute, scorer, assister, xg, kind, goal_mouth_z], ...],
    "players": [[id, name, team], ...], "crowd": players per position, and one entry per later scene}.
    "through" is the date of the last match counted while the season is being played, None once it is over.
    Goals are in match-minute order; scorer and assister are positions in `players` (-1: none).
    Coordinates are Opta's: the mouth's z runs to 38 at the crossbar. Own goals are not in the shot table."""
    from core.advanced import config, store

    df = store.get_advanced_df() if df is None else df
    rows = store.get_season_goals(league, season)
    part = df[(df["league"] == league) & (df["season"] == season)]
    who = {int(i): (n, t) for i, n, t in zip(part["whoscored_player_id"], part["player_name"], part["team_name"])}
    players, index, goals = [], {}, []

    def idx(pid):
        if pid is None or pid != pid or int(pid) not in who:
            return -1
        pid = int(pid)
        if pid not in index:
            index[pid] = len(players)
            players.append([pid, *who[pid]])
        return index[pid]

    def known(v, otherwise):
        return round(v, 1) if v is not None and v == v else otherwise

    for r in sorted(rows, key=lambda r: (r["minute"] or 0, r["whoscored_player_id"])):
        scorer = idx(r["whoscored_player_id"])
        if scorer < 0:
            continue
        pen = r["situation"] == "penalty"
        kind = (
            (HEAD if r["body"] == "head" else 0)
            | (PENALTY if pen else 0)
            | (OUTSIDE if not pen and outside_box(r["x"], r["y"]) else 0)
        )
        goals.append(
            [
                r["x"],
                r["y"],
                known(r["gm_y"], 50.0),
                int(r["minute"] or 0),
                scorer,
                idx(r["assist_pid"]),
                round(r["xg"] or 0, 2),
                kind,
                known(r["gm_z"], 8.0),
            ]
        )

    tally = Counter(g[4] for g in goals)
    teams = Counter(players[g[4]][2] for g in goals)
    # most goals first; a tie goes to the player with fewer penalties, then by name, so the order never flickers
    pens = Counter(g[4] for g in goals if g[7] & PENALTY)
    top = [players[i][0] for i in sorted(tally, key=lambda i: (-tally[i], pens[i], players[i][1]))[:2]]
    team = teams.most_common(1)[0][0] if teams else None
    group = df.drop_duplicates("whoscored_player_id")["position"].map(_group).value_counts()
    progress = part["season_progress"].dropna()
    playing = len(progress) and progress.iloc[0] < config.FINISHED_FROM
    return {
        "league": league,
        "season": season,
        "goals": goals,
        "players": players,
        "through": str(store.get_season_matches(league, season)["date"].max())[:10] if playing else None,
        "crowd": [int(group.get(g, 0)) for g in GROUPS],
        "profile": _profile(df, part, top[0], season) if top else None,
        "duel": _duel(df, part, top, season) if len(top) == 2 else None,
        "network": _network(league, season, team) if team else None,
        "alike": _alike(df, top[0], league, season, who) if top else None,
        "race": _race(league, season, who),
    }


GROUPS = ("goalkeeper", "defender", "midfielder", "attacker")


def _group(position):
    from core.position import pos_group

    return pos_group(position)


def _stats(df, part, pid: int, season: str) -> tuple:
    """(the player's row, their stat categories as the player page ranks them)."""
    from core.advanced.percentiles import build_all_categories

    row = part[part["whoscored_player_id"] == pid].iloc[0].to_dict()
    return row, build_all_categories(row, row["position"], season, df)


def _profile(df, part, pid: int, season: str) -> dict:
    """Every ranked stat of one player, category by category: [label, percentile].
    Final Third is left out: its entries are combined scores, not stats, so they are not in the page's stat count."""
    row, cats = _stats(df, part, pid, season)
    groups = [
        [c["label"], [[s["label"], s["percentile"]] for s in c["rows"][0]["stats"] if s.get("percentile") is not None]]
        for c in cats
        if c["label"] != "Final Third"
    ]
    return {
        "id": pid,
        "name": row["player_name"],
        "team": row["team_name"],
        "group": _group(row["position"]),
        "groups": [g for g in groups if g[1]],
    }


DUEL = (
    "Goals",
    "Shots",
    "Shots in box",
    "Take-ons attempted",
    "Progressive carries",
    "Key passes",
    "Aerial duels",
    "Recoveries",
)


def _duel(df, part, pids: list, season: str) -> dict:
    """The top two scorers on the same per-90 stats: {"players": [[id, name, team], ...], "rows": [[label, a, b], ...]}."""
    people, values = [], []
    for pid in pids:
        row, cats = _stats(df, part, pid, season)
        people.append([pid, row["player_name"], row["team_name"]])
        values.append({s["label"]: s["value"] for c in reversed(cats) for s in c["rows"][0]["stats"]})
    rows = [
        [label, round(values[0][label], 2), round(values[1][label], 2)]
        for label in DUEL
        if all(v.get(label) is not None and v[label] == v[label] for v in values)
        and values[0][label] + values[1][label] > 0
    ]
    return {"players": people, "rows": rows}


def _network(league: str, season: str, team: str) -> dict | None:
    """The team's most-used eleven where they touch the ball, and how often each pair passed."""
    from core.advanced.teams import pass_network

    net = pass_network(league, season, team)
    at = {n["id"]: i for i, n in enumerate(net.get("nodes", []))}
    if len(at) < 2:
        return None
    return {
        "team": team,
        "nodes": [[n["id"], n["name"], n["x"], n["y"]] for n in net["nodes"]],
        "edges": [[at[e["a"]], at[e["b"]], e["n"]] for e in net["edges"] if e["a"] in at and e["b"] in at],
    }


def _alike(df, pid: int, league: str, season: str, who: dict) -> dict | None:
    """Scout's answer for the top scorer among this season's players, closest first: [name, team, similarity, id, league]."""
    from core.advanced.scout import find_similar

    matches, widened = find_similar(df, pid, league, season, limit=5000, seasons=[season])
    if widened or len(matches) < 5:
        return None
    return {
        "name": who[pid][0],
        "matches": [[m["name"], m["team"], m["similarity"], int(m["player_id"]), m["league"]] for m in matches],
    }


def _race(league: str, season: str, who: dict, places: int = 8) -> dict | None:
    """Goals so far at the end of every week, for everyone who was ever in the first `places`:
    {"weeks": ["2025-08-17", ...], "players": [[id, name, team], ...], "totals": [[one number per week], ...]}."""
    import pandas as pd

    from core.advanced import store

    m = store.get_season_matches(league, season)
    m = m[m["goals"] > 0] if len(m) else m
    if not len(m):
        return None
    week = pd.to_datetime(m["date"]).dt.to_period("W-SUN").dt.end_time.dt.strftime("%Y-%m-%d")
    grid = (
        m.groupby(["whoscored_player_id", week])["goals"].sum().unstack(fill_value=0).sort_index(axis=1).cumsum(axis=1)
    )
    grid = grid[[int(i) in who for i in grid.index]]
    # level on goals: the one who got there first stays ahead, which is the order a reader expects
    ever = set()
    for w in grid.columns:
        ever.update(grid[w].nlargest(places).index)
    keep = sorted(ever, key=lambda i: (-grid.loc[i].iloc[-1], who[int(i)][0]))
    return {
        "weeks": list(grid.columns),
        "players": [[int(i), *who[int(i)]] for i in keep],
        "totals": [[int(v) for v in grid.loc[i]] for i in keep],
    }


def example_chances() -> dict:
    """Passes of the example player that led straight to a shot: [x, y, end_x, end_y, goal, xg]."""
    from core.advanced import store

    rows = [
        c
        for c in store.get_chances_created(EXAMPLE["id"], EXAMPLE["league"], EXAMPLE["season"])
        if c["ax"] is not None and c["aex"] is not None
    ]
    return {
        **EXAMPLE,
        "passes": [
            [c["ax"], c["ay"], c["aex"], c["aey"], int(c["outcome"] == "goal"), round(c["xg"] or 0, 2)] for c in rows
        ],
    }
