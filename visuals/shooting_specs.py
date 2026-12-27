"""Chart specs for shooting."""

from core.advanced import geometry as g
from visuals.spec_parts import AMBER, BLUE, GREEN, GREY, PURPLE, RED, _ok, _share, bars, count_bars, hist, layer, pitch

# ─────────────────────────────────────────────────────────────────────────────
# Shooting
# ─────────────────────────────────────────────────────────────────────────────
GOAL_C, ON_T, OFF_T, HEAD_C, RIGHT_C, LEFT_C = AMBER, BLUE, GREY, PURPLE, BLUE, GREEN


def shot_map(shots: list) -> dict:
    by = {"goal": [], "on_target": [], "off_target": []}
    for s in shots:
        if _ok(s["x"], s["y"]):
            by.setdefault(s["outcome"], by["off_target"]).append([s["x"], s["y"]])
    n = len(shots)
    goals = len(by["goal"])
    layers = [
        layer("goal", "Goals", GOAL_C, "star", by["goal"], z=3),
        layer("on", "On target", ON_T, "dot", by["on_target"], z=2),
        layer("off", "Off target / blocked", OFF_T, "ring", by["off_target"], z=1),
    ]
    return pitch(layers, view="half", stats=[["Shots", n], ["Goals", goals], ["Conversion", f"{_share(goals, n)}%"]])


def shot_distance(shots: list) -> dict:
    values = [g.units_to_meters(g.dist_to_goal(s["x"], s["y"])) for s in shots if _ok(s["x"], s["y"])]
    return hist(values, 12, "m", ON_T, sub=f"Sample: {len(values)} shots")


def shot_body_parts(shots: list) -> dict:
    counts = {"RightFoot": 0, "LeftFoot": 0, "Head": 0, "Other": 0}
    for s in shots:
        bp = s.get("body_part") or "Other"
        counts[bp if bp in ("RightFoot", "LeftFoot", "Head") else "Other"] += 1
    return count_bars(
        [
            ("Right Foot", counts["RightFoot"], RIGHT_C),
            ("Left Foot", counts["LeftFoot"], LEFT_C),
            ("Head", counts["Head"], HEAD_C),
            ("Other", counts["Other"], GREY),
        ],
        len(shots),
        sub=f"Total shots: {len(shots)}",
    )


def shot_funnel(shots: list) -> dict:
    n = len(shots)
    sot = sum(1 for s in shots if s["outcome"] in ("goal", "on_target"))
    goals = sum(1 for s in shots if s["outcome"] == "goal")
    return bars(
        [
            ("Shots", 100, OFF_T, str(n)),
            ("On Target", 100 * sot / n if n else 0, ON_T, f"{sot} ({_share(sot, n)}%)"),
            ("Goals", 100 * goals / n if n else 0, GOAL_C, f"{goals} ({_share(goals, n)}%)"),
        ]
    )


# ─────────────────────────────────────────────────────────────────────────────
# Carrying
# ─────────────────────────────────────────────────────────────────────────────
CARRY_C, FOLLOW_PASS, TAKEON_WON, TAKEON_LOST = RED, GREEN, BLUE, "#9ca3af"
