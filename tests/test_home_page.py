"""The Player home page reads its counts and Breakout players straight from the extras file."""

import json

from core.advanced import extras


def test_previous_club_season():
    assert extras._previous_club_season("2025-26") == "2024-25"
    assert extras._previous_club_season("2000-01") == "1999-00"
    assert extras._previous_club_season("2022") is None


def test_page_info_reads_the_file_without_loading_data(tmp_path, monkeypatch):
    f = tmp_path / "extras.json"
    f.write_text(
        json.dumps(
            {
                "hub": {"facts": {"matches": 14073, "players": 14458, "metrics": 131}},
                "coverage": [
                    {"league": "Premier League", "season": "2025-26"},
                    {"league": "Premier League", "season": "2026-27"},
                    {"league": "World Cup", "season": "2022"},
                ],
                "breakouts": {"season": "2025-26", "players": [{"name": "A"}]},
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(extras, "EXTRAS_JSON", str(f))
    extras._loaded.pop("page_info", None)
    info = extras.page_info()
    assert info["matches"] == 14073 and info["club_seasons"] == ["2025-26", "2026-27"] and info["tournaments"] == 1
    assert info["latest_season"] == {"Premier League": "2026-27", "World Cup": "2022"}
    assert info["breakouts"]["players"][0]["name"] == "A"
    extras._loaded.pop("page_info", None)


def test_the_home_page_renders_with_counts_and_linked_seasons():
    import app as flask_app

    html = flask_app.app.test_client().get("/player").get_data(as_text=True)
    assert 'href="/league?league=Premier%20League&amp;season=2025-26"' in html
    assert (
        "How the Numbers Work" in html
        and "What a Player Page Shows" in html
        and "Built by <strong>Sagnik</strong>" in html
    )


def test_headlines_show_the_real_player_count(monkeypatch):
    import app as flask_app

    client = flask_app.app.test_client()
    real = extras.page_info()
    monkeypatch.setattr(extras, "page_info", lambda: {**real, "players": 14503})
    assert "<span>Stats for</span> <span>14,503 players</span>" in client.get("/").get_data(as_text=True)
    assert "14,503 players from 15 competitions" in client.get("/player").get_data(as_text=True)
    monkeypatch.setattr(extras, "page_info", lambda: {**real, "players": None})  # no data file yet
    assert "<span>Stats for</span> <span>14,000+ players</span>" in client.get("/").get_data(as_text=True)
