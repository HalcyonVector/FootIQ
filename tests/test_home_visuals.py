"""The drawings on the two opening pages: every goal of a season, the example chances, the minutes curve."""

import pytest

from core.advanced import extras, store
from core.advanced import home_visuals as hv


def test_slug_matches_the_one_the_browser_builds():
    assert [hv.slug(n) for n in ("Süper Lig", "Premier League", "Ligue 1")] == [
        "super-lig",
        "premier-league",
        "ligue-1",
    ]


def test_outside_box_edges():
    assert hv.outside_box(82.9, 50) and not hv.outside_box(83.1, 50)
    assert hv.outside_box(95, 10) and not hv.outside_box(95, 50)


@pytest.fixture(scope="module")
def goals():
    if store.get_advanced_df() is None:
        pytest.skip("no data on this machine")
    return hv.season_goals("Premier League", "2025-26")


def test_season_goals_are_complete_and_in_minute_order(goals):
    rows, n = goals["goals"], len(goals["players"])
    assert len(rows) > 900
    assert [g[3] for g in rows] == sorted(g[3] for g in rows)
    assert all(
        0 <= g[0] <= 100 and 0 <= g[1] <= 100 and 45 <= g[2] <= 55 for g in rows
    )  # struck on the pitch, in at the goal
    assert all(0 <= g[4] < n and -1 <= g[5] < n for g in rows)
    assert all(bool(g[7] & hv.OUTSIDE) == hv.outside_box(g[0], g[1]) for g in rows if not g[7] & hv.PENALTY)


def test_each_scene_matches_the_goals_it_sits_beside(goals):
    tally = [sum(g[4] == i for g in goals["goals"]) for i in range(len(goals["players"]))]
    race = goals["race"]
    assert [t[-1] for t in race["totals"]][:2] == sorted(tally, reverse=True)[
        :2
    ]  # the race ends on the season's totals
    assert all(a <= b for t in race["totals"] for a, b in zip(t, t[1:])) and all(
        len(t) == len(race["weeks"]) for t in race["totals"]
    )
    assert goals["profile"]["name"] == goals["alike"]["name"] == goals["duel"]["players"][0][1] == race["players"][0][1]
    assert all(0 <= v <= 100 for _, stats in goals["profile"]["groups"] for _, v in stats)
    assert all(a >= 0 and b >= 0 and a + b > 0 for _, a, b in goals["duel"]["rows"])


def test_a_season_still_being_played_says_how_far_it_goes(goals):
    from core.advanced import config

    assert goals["through"] is None  # 2025-26 is over
    df = store.get_advanced_df()
    now = df[(df["league"] == "Premier League") & (df["season_progress"] < config.FINISHED_FROM)]
    if len(now):
        through = hv.season_goals("Premier League", now["season"].iloc[0], df)["through"]
        assert len(through) == 10 and through[:4] >= now["season"].iloc[0][:4]


def test_crowd_network_and_lookalikes(goals):
    assert sum(goals["crowd"]) == store.get_advanced_df()["whoscored_player_id"].nunique()  # one seat per player
    net = goals["network"]
    assert len(net["nodes"]) == 11 and all(a != b and n > 0 and max(a, b) < 11 for a, b, n in net["edges"])
    alike = [m[2] for m in goals["alike"]["matches"]]
    assert alike == sorted(alike, reverse=True) and len(alike) > 100


def test_endpoints():
    import app as flask_app

    client = flask_app.app.test_client()
    assert client.get("/api/season-goals?league=Nowhere").status_code in (400, 404)
    if store.get_advanced_df() is None:
        pytest.skip("no data on this machine")
    liga = client.get("/api/season-goals?league=La%20Liga").get_json()
    assert liga["league"] == "La Liga" and liga["season"] == hv.landing_season("La Liga")
    d = client.get("/api/example-chances").get_json()
    assert d["name"] == "Bruno Fernandes" and len(d["passes"]) > 50


def test_trust_lines_rise_with_minutes_and_reliability():
    lines = extras._trust_lines({c: {"r": r} for (c, _), r in zip(extras.TRUST_EXAMPLES, (0.89, 0.09))})
    steady, shaky = ([v for _, v in t["points"]] for t in lines)
    assert steady[0] == 0 and steady == sorted(steady) and all(a >= b for a, b in zip(steady, shaky))
