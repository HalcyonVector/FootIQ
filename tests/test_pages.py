"""Every page renders (catches template mistakes before a deploy)."""

import pytest

import app as app_module
import server
from routes import pages

PAGES = {
    "/": 'id="land-canvas"',
    "/player": 'id="main-search"',
    "/compare": "Compare",
    "/league": "League",
    "/team": 'id="tm-title"',
    "/scout": 'id="scout-season-pool"',
    "/explore": 'id="explore-quad"',
    "/coverage": 'id="cov-table"',
}


@pytest.fixture(scope="module")
def client(monkeypatch_module):
    monkeypatch_module.setattr(server, "_ensure_warm_started", lambda: None)  # pages need no data
    return app_module.app.test_client()


@pytest.fixture(scope="module")
def monkeypatch_module():
    mp = pytest.MonkeyPatch()
    yield mp
    mp.undo()


@pytest.mark.parametrize("route,marker", PAGES.items())
def test_page_renders(client, route, marker):
    res = client.get(route)
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert marker in html
    assert "{{" not in html and "{%" not in html  # no unrendered template syntax
    assert "<footer" in html


def test_season_pickers_default_to_a_listed_season(client):
    html = client.get("/player").get_data(as_text=True)
    default = pages._season_pickers()["default_season"]
    assert f'<option value="{default}" selected>' in html


def test_colours_made_from_other_colours_are_set_again_for_the_light_theme():
    """`--glass: var(--surface)` on :root keeps the dark value unless the light block repeats it: dark cards, dark text."""
    import re
    from pathlib import Path

    folder = Path(__file__).parent.parent / "static/css/site"
    css = "\n".join((folder / f).read_text(encoding="utf-8") for f in ("base.css", "light-theme.css"))
    dark, light = (
        dict(re.findall(r"(--[\w-]+):([^;]+);", re.search(p, css, re.S).group(1)))
        for p in (r":root ?\{(.*?)\n\}", r'\[data-theme="light"\] \{(.*?)\n\}')
    )
    stale = [
        n for n, v in dark.items() if n not in light and any(u in light for u in re.findall(r"var\((--[\w-]+)\)", v))
    ]
    assert not stale, stale


def test_every_colour_variable_in_use_is_defined():
    """An undefined variable paints nothing: the charts' hover box lost its background that way."""
    import re
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    text = "\n".join(
        f.read_text(encoding="utf-8")
        for folder, ext in (("static/css", "*.css"), ("static/js", "*.js"), ("templates", "*.html"))
        for f in (root / folder).rglob(ext)
    )
    used = set(re.findall(r"var\((--[\w-]+)\s*\)", text))
    defined = set(re.findall(r"(--[\w-]+)\s*:", text)) | set(re.findall(r"setProperty\([\"'](--[\w-]+)", text))
    assert not used - defined


def test_the_logo_is_drawn_twice_and_the_icons_are_there():
    """The header and the footer carry the drawn Q, and every icon a page or the manifest names exists."""
    import json
    import pathlib
    import re

    import app as flask_app

    client = flask_app.app.test_client()
    html = client.get("/compare").get_data(as_text=True)
    assert html.count('class="logo-q"') == 2 and html.count('aria-label="FootIQ home"') == 2
    icons = re.findall(r'(?:href|content)="(?:https://[^"/]+)?(/static/[^"]+\.(?:svg|png|ico|webmanifest)[^"]*)"', html)
    manifest = json.loads(
        (pathlib.Path(flask_app.app.static_folder) / "manifest.webmanifest").read_text(encoding="utf-8")
    )
    icons += [i["src"] for i in manifest["icons"]]
    assert len(icons) >= 9 and all(client.get(u).status_code == 200 for u in icons)
