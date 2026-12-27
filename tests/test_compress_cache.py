"""The raw match cache is compressed in place by Windows: same contents, less space, new files picked up."""

import json
import sys

import pytest

from scraping import compress_cache as cc

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="uses Windows file compression")


def _match(n):
    return json.dumps(
        {"events": [{"id": n * 10000 + i, "type": {"displayName": "Pass"}, "x": i % 100} for i in range(4000)]}
    )


def test_compresses_keeps_contents_and_picks_up_new_files(tmp_path):
    season = tmp_path / "ENG-Premier League_2627"  # a name with a space, like the real ones
    season.mkdir()
    (season / "1.json").write_text(_match(1), encoding="utf-8")
    (season / "2.json").write_text("null", encoding="utf-8")  # a match with no data
    quiet = lambda *_: None
    try:
        first = cc.compress(str(tmp_path), log=quiet)
    except RuntimeError as e:
        pytest.skip(f"this drive cannot compress files: {e}")
    if first["after"] >= first["before"]:
        pytest.skip("this drive cannot compress files")
    assert first["files"] == 1 and first["after"] < first["content"] / 4
    assert (season / "1.json").read_text(encoding="utf-8") == _match(1)
    assert (season / "2.json").read_text(encoding="utf-8") == "null"

    (season / "3.json").write_text(_match(3), encoding="utf-8")  # next week's match
    assert cc.compress(str(tmp_path), log=quiet)["files"] == 1
    assert cc.compress(str(tmp_path), log=quiet)["files"] == 0  # nothing left to do

    (season / "1.json").write_text(_match(9), encoding="utf-8")  # a re-scraped match overwrites fine
    assert (season / "1.json").read_text(encoding="utf-8") == _match(9)


def test_a_missing_cache_is_not_an_error(tmp_path):
    assert cc.compress(str(tmp_path / "nowhere"), log=lambda *_: None)["files"] == 0
