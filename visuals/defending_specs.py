"""Chart specs for defending and what follows a recovery."""

from core.advanced import geometry as g
from core.advanced.geometry import BOX_X_MIN, BOX_Y_MAX, BOX_Y_MIN
from visuals.passing_specs import _by_third
from visuals.spec_parts import (
    AMBER,
    BLUE,
    GREEN,
    GREY,
    PURPLE,
    RED,
    _dots,
    _lines,
    _ok,
    _share,
    count_bars,
    layer,
    pitch,
)

# ─────────────────────────────────────────────────────────────────────────────
# Defending
# ─────────────────────────────────────────────────────────────────────────────
DEF_STYLE = {
    "tackle_won": (GREEN, "Tackle Won"),
    "tackle_lost": (GREY, "Tackle Lost"),
    "interception": (BLUE, "Interception"),
    "block": (AMBER, "Block"),
    "recovery": (PURPLE, "Recovery"),
    "clearance": (RED, "Clearance"),
}
DEF_ZONES = {"box": RED, "channel": AMBER, "flank": BLUE, "other": GREY}


def _def_key(a: dict) -> str:
    if a["action"] == "tackle":
        return "tackle_won" if a["outcome"] == "won" else "tackle_lost"
    return a["action"]


def defending_map(actions: list) -> dict:
    guides = [
        {
            "kind": "rect",
            "x0": 0,
            "x1": 100 - BOX_X_MIN,
            "y0": BOX_Y_MIN,
            "y1": BOX_Y_MAX,
            "stroke": "#9a88cc",
            "opacity": 0.6,
        },
        {"kind": "vline", "x": 35, "stroke": "#9a88cc", "dash": True, "opacity": 0.55},
    ]
    by = {k: [] for k in DEF_STYLE}
    for a in actions:
        if _ok(a["x"], a["y"]):
            by.setdefault(_def_key(a), by["recovery"]).append([a["x"], a["y"]])
    layers = [layer(k, lbl, col, "dot", by[k]) for k, (col, lbl) in DEF_STYLE.items()]
    return pitch(layers, guides=guides, stats=[["Actions", sum(len(v) for v in by.values())]])


def defending_zones(actions: list) -> dict:
    zones = dict.fromkeys(DEF_ZONES, 0)
    for a in actions:
        if _ok(a["x"], a["y"]):
            zones[g.defensive_zone(a["x"], a["y"])] += 1
    n = sum(zones.values())
    names = {"box": "Box", "channel": "Channel", "flank": "Flank", "other": "Other"}
    return count_bars([(names[z], zones[z], DEF_ZONES[z]) for z in DEF_ZONES], n, sub=f"Total: {n}")


def defending_types(actions: list) -> dict:
    counts = dict.fromkeys(DEF_STYLE, 0)
    for a in actions:
        k = _def_key(a)
        counts[k] = counts.get(k, 0) + 1
    n = sum(counts.values())
    return count_bars([(lbl, counts[k], col) for k, (col, lbl) in DEF_STYLE.items()], n, sub=f"Total: {n}")


# ─────────────────────────────────────────────────────────────────────────────
# Post-recovery
# ─────────────────────────────────────────────────────────────────────────────
REC_C = AMBER
REC_STYLE = {
    "prog_pass": (GREEN, "Prog. Passes", False),
    "pass": (BLUE, "Passes", False),
    "prog_carry": (RED, "Prog. Carries", True),
    "unsuccessful": (GREY, "Unsuccessful", False),
}


def post_recovery_map(recoveries: list) -> dict:
    counts = dict.fromkeys(REC_STYLE, 0)
    for r in recoveries:
        if _ok(r["x"], r["y"]):
            counts[r["outcome"]] = counts.get(r["outcome"], 0) + 1
    layers = [layer("rec", "Recoveries", REC_C, "dot", _dots(recoveries), z=1, r=4, opacity=0.7)]
    for k, (col, lbl, dashed) in REC_STYLE.items():
        rows = [r for r in recoveries if r["outcome"] == k]
        layers.append(layer(k, lbl, col, "dash" if dashed else "line", _lines(rows), counts[k], z=2, width=2.4))
    n = len(recoveries)
    return pitch(layers, stats=[["Recoveries", n], ["Retention", f"{_share(n - counts['unsuccessful'], n)}%"]])


def post_recovery_outcomes(recoveries: list) -> dict:
    counts = dict.fromkeys(REC_STYLE, 0)
    for r in recoveries:
        counts[r["outcome"]] = counts.get(r["outcome"], 0) + 1
    return count_bars(
        [(lbl, counts[k], col) for k, (col, lbl, _d) in REC_STYLE.items()],
        len(recoveries),
        sub=f"Recoveries: {len(recoveries)}",
    )


def post_recovery_zones(recoveries: list) -> dict:
    return _by_third(recoveries, "Total: {n}")


# ─────────────────────────────────────────────────────────────────────────────
# Goalkeeping
# ─────────────────────────────────────────────────────────────────────────────
SAVED_C, CONCEDED_C = BLUE, RED
