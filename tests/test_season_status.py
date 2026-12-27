"""The season pickers open on the newest mostly-played season and mark newer ones in progress."""

import json

from core.advanced import extras


def _write(tmp_path, monkeypatch, rows):
    f = tmp_path / "extras.json"
    f.write_text(json.dumps({"coverage": rows}), encoding="utf-8")
    monkeypatch.setattr(extras, "EXTRAS_JSON", str(f))


def _rows(season, *progress):
    return [{"league": f"L{i}", "season": season, "progress": p} for i, p in enumerate(progress)]


def test_defaults_to_newest_season_that_is_mostly_played(tmp_path, monkeypatch):
    _write(tmp_path, monkeypatch, _rows("2026-27", 0.3, 0.26, 0.35) + _rows("2025-26", 1.0, 1.0, 0.97))
    assert extras.season_status(["2026-27", "2025-26", "2024-25"]) == ("2025-26", ["2026-27"])


def test_a_finished_current_season_is_the_default(tmp_path, monkeypatch):
    _write(tmp_path, monkeypatch, _rows("2026-27", 1.0, 0.98, 1.0) + _rows("2025-26", 1.0, 1.0))
    assert extras.season_status(["2026-27", "2025-26"]) == ("2026-27", [])


def test_one_slow_competition_does_not_hold_the_default_back(tmp_path, monkeypatch):
    _write(tmp_path, monkeypatch, _rows("2026-27", 0.95, 0.97, 0.4))  # the median decides, not the slowest
    assert extras.season_status(["2026-27", "2025-26"])[0] == "2026-27"


def test_missing_file_falls_back_to_the_first_season(tmp_path, monkeypatch):
    monkeypatch.setattr(extras, "EXTRAS_JSON", str(tmp_path / "nope.json"))
    assert extras.season_status(["2026-27", "2025-26"]) == ("2026-27", [])


def _table(*seasons):
    """A player-season table: (season, league, how much of it is played, player rows)."""
    import pandas as pd

    return pd.DataFrame(
        [
            {"season": s, "league": lg, "season_progress": p, "total_minutes": 900.0}
            for s, lg, p, n in seasons
            for _ in range(n)
        ]
    )


def test_matches_played_decide_a_finished_season_not_player_rows():
    # a half-played season has nearly every player already, so counting rows called it finished
    df = _table(
        ("2024-25", "A", 1.0, 100),
        ("2025-26", "A", 1.0, 100),
        ("2026-27", "A", 0.5, 97),
        ("2022", "World Cup", 1.0, 40),
    )
    assert extras.finished_seasons(df) == ["2024-25", "2025-26"]
    df.loc[df["season"] == "2026-27", "season_progress"] = 0.95
    assert extras.finished_seasons(df)[-1] == "2026-27"


def test_one_league_still_playing_does_not_hold_a_season_back():
    df = _table(("2025-26", "A", 1.0, 5), ("2025-26", "B", 1.0, 5), ("2025-26", "C", 0.6, 5))
    assert extras.finished_seasons(df) == ["2025-26"]


def test_the_landing_page_moves_to_a_new_season_a_third_of_the_way_in():
    from core.advanced.home_visuals import landing_season

    df = _table(("2025-26", "A", 1.0, 5), ("2026-27", "A", 0.2, 5), ("2025-26", "B", 1.0, 5), ("2026-27", "B", 0.4, 5))
    assert landing_season("A", df) == "2025-26" and landing_season("B", df) == "2026-27"  # each competition on its own
    assert landing_season("A", _table(("2026-27", "A", 0.1, 5))) == "2026-27"  # nothing older to show
