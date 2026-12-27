"""Radars, scatters and side by side comparison specs."""

from core.advanced.composite import category_percentile
from core.advanced.metrics_master import CATEGORY_ORDER
from visuals.spec_parts import _r, bars

PLAYER_COLORS = ["#dd8299", "#5f98d9", "#dcae45", "#6accb4"]
CATEGORY_LABELS_SHORT = {
    "passing": "Passing",
    "shooting": "Shooting",
    "carrying": "Carrying",
    "half_spaces": "Half-Spaces",
    "tempo": "Tempo",
    "decision_making": "Decisions",
    "final_third": "Final Third",
    "aerial": "Aerial",
    "defending": "Defending",
    "holdup": "Hold-Up",
    "post_recovery": "Post-Recovery",
    "goalkeeping": "Goalkeeping",
}
# (category key, stat label) per radar axis. A player missing that category (e.g. a keeper has no
# Aerial tab) plots 0 on the axis rather than erroring.
RADAR_METRICS = [
    ("passing", "Progressive passes"),
    ("carrying", "Progressive carries"),
    ("shooting", "Goals"),
    ("aerial", "Aerial duels"),
    ("defending", "Tackles"),
    ("final_third", "Completeness"),
]
RADAR_LABELS = ["Prog. Passes", "Prog. Carries", "Goals", "Aerial Duels", "Tackles", "Final Third"]


def _percentile_for(cats: list, cat_key: str, label: str) -> float:
    cat = next((c for c in cats if c["key"] == cat_key), None)
    if not cat:
        return 0.0
    stats = cat["rows"][0]["stats"] if cat.get("rows") else []
    s = next((s for s in stats if s["label"] == label), None)
    return 0.0 if not s or s.get("no_data") else float(s["percentile"])


def compare_radar(players: list) -> dict:
    series = [
        {
            "name": p["name"],
            "color": PLAYER_COLORS[i % 4],
            "values": [_r(_percentile_for(p["cats"], k, l)) for k, l in RADAR_METRICS],
        }
        for i, p in enumerate(players)
    ]
    return {"type": "radar", "axes": RADAR_LABELS, "series": series}


def profile_radar(cats: list, name: str, vs: str = "players in the same position group") -> dict | None:
    """One player's average percentile in every category, as a radar -- the whole profile at a
    glance. Categories with no usable stat are left off; under three axes it is not a shape."""
    axes, values = [], []
    for c in cats:
        if c.get("key") == "linkup":
            continue
        v = category_percentile(c)
        if v is None:
            continue
        axes.append(CATEGORY_LABELS_SHORT.get(c["key"], c.get("label", c["key"])))
        values.append(_r(v))
    if len(axes) < 3:
        return None
    return {
        "type": "radar",
        "sub": f"Average percentile in each category, against {vs}",
        "axes": axes,
        "series": [{"name": name, "color": PLAYER_COLORS[0], "values": values}],
    }


GROUP_COLORS = {"attacker": "#dd7489", "midfielder": "#6accb4", "defender": "#5f98d9", "goalkeeper": "#dcae45"}


def metric_scatter(
    points: list,
    x_label: str,
    y_label: str,
    x_unit: str = "",
    y_unit: str = "",
    x_invert: bool = False,
    y_invert: bool = False,
    sub: str = None,
) -> dict:
    """Every player-season as a dot on two chosen metrics. points: dicts with x, y, name, team,
    league, season, position, group, id, minutes. Kept small: one array per dot."""
    return {
        "type": "xy",
        "sub": sub,
        "xlabel": x_label,
        "ylabel": y_label,
        "xunit": x_unit,
        "yunit": y_unit,
        "xinvert": x_invert,
        "yinvert": y_invert,
        "colors": GROUP_COLORS,
        "points": [
            [
                _r(p["x"], 3),
                _r(p["y"], 3),
                p["name"],
                p["team"],
                p["id"],
                p["league"],
                p["season"],
                p["group"],
                p["minutes"],
            ]
            for p in points
        ],
    }


def quadrant_plot(result: dict, info: dict, sub: str = None) -> dict:
    """A quadrant plot (core/advanced/quadrants.py): the xy renderer on two 0-100 indexes, with the four
    corner names and the metrics behind each axis so a dot's tooltip can show why it landed there.
    info maps a column to its {label, unit}."""
    preset, pts = result["preset"], result["points"]
    part = lambda col: [info.get(col, {}).get("label", col), info.get(col, {}).get("unit", "")]
    return {
        "type": "xy",
        "sub": sub,
        "xlabel": preset["x"]["label"] + " index",
        "ylabel": preset["y"]["label"] + " index",
        "xunit": "",
        "yunit": "",
        "xinvert": False,
        "yinvert": False,
        "colors": GROUP_COLORS,
        "question": preset["question"],
        "quad": preset["quad"],
        "xparts": [part(c) for c in preset["x"]["cols"]],
        "yparts": [part(c) for c in preset["y"]["cols"]],
        "points": [
            [
                _r(p["x"], 1),
                _r(p["y"], 1),
                p["name"],
                p["team"],
                p["id"],
                p["league"],
                p["season"],
                p["group"],
                p["minutes"],
                [_r(v, 2) for v in p["raw"]],
            ]
            for p in pts
        ],
    }


def compare_composite(players: list) -> dict:
    items = []
    for i, p in enumerate(players):
        score = p["composite"]["score"]
        items.append(
            (
                p["name"],
                score if score is not None else 0,
                PLAYER_COLORS[i % 4],
                f"{score}" if score is not None else "-",
            )
        )
    return bars(items, sub="Position-weighted across every category")


def compare_categories(players: list) -> dict:
    present = [
        k for k in CATEGORY_ORDER if k != "linkup" and any(any(c["key"] == k for c in p["cats"]) for p in players)
    ] or ["passing"]
    series = []
    for i, p in enumerate(players):
        vals = []
        for key in present:
            cat = next((c for c in p["cats"] if c["key"] == key), None)
            pct = category_percentile(cat) if cat else None
            vals.append(_r(pct if pct is not None else 0))
        series.append({"name": p["name"], "color": PLAYER_COLORS[i % 4], "values": vals})
    return {"type": "grouped", "cats": [CATEGORY_LABELS_SHORT.get(k, k) for k in present], "series": series}
