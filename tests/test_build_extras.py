"""The weekly update builds the facts file and then the static site in one process, so the site must
see the finished file (with the missing-match counts), not the half-built copy read along the way."""

import json

from core.advanced import extras, store, teams
from scraping import build_extras


def test_site_build_in_the_same_run_sees_the_finished_file(tmp_path, monkeypatch):
    monkeypatch.setattr(extras, "EXTRAS_JSON", str(tmp_path / "extras.json"))
    monkeypatch.setattr(store, "get_advanced_df", lambda: [0, 0, 0])  # three player-seasons
    monkeypatch.setattr(build_extras.time, "time", lambda: 0.0)
    import core.advanced.lookup as lookup

    monkeypatch.setattr(lookup, "build_search_index", lambda: None)
    row = {"league": "Premier League", "season": "2025-26", "matches": 10}

    def fake_build(df):  # what extras.build writes first: no missing-match counts yet
        out = {
            "rows": 3,
            "hub": {"facts": {"matches": 10, "players": 3}, "players": []},
            "stability": [],
            "coverage": [dict(row)],
        }
        with open(extras.EXTRAS_JSON, "w", encoding="utf-8") as f:
            json.dump(out, f)
        return out

    monkeypatch.setattr(extras, "build", fake_build)

    def fake_teams(pairs):  # reads the file in between, as the real step can
        extras.coverage()
        return {}

    monkeypatch.setattr(teams, "build_all", fake_teams)
    monkeypatch.setattr(build_extras, "missing_matches", lambda: {("Premier League", "2025-26"): (2, 12)})
    extras.reset()
    build_extras.main()
    got = extras.coverage()[0]
    extras.reset()
    assert (got["missing"], got["scheduled"]) == (2, 12)
