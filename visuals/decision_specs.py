"""Chart specs for goalkeeping, decisions, the final third and link-up play."""

from visuals.defending_specs import CONCEDED_C, SAVED_C
from visuals.shooting_specs import TAKEON_LOST, TAKEON_WON
from visuals.spec_parts import (
    AMBER,
    BLUE,
    GREEN,
    GREY,
    PINK,
    RED,
    SLATE,
    _dots,
    _ok,
    _r,
    _share,
    bars,
    count_bars,
    hist,
    layer,
    ordinal,
    percentile_color,
    pitch,
    stat_bars,
)


def gk_map(shots: list) -> dict:
    saved = _dots([s for s in shots if s["outcome"] == "saved"])
    conceded = _dots([s for s in shots if s["outcome"] != "saved"])
    n = len(saved) + len(conceded)
    layers = [
        layer("saved", "Saved", SAVED_C, "dot", saved, z=1, r=8),
        layer("conc", "Conceded", CONCEDED_C, "star", conceded, z=2),
    ]
    return pitch(layers, stats=[["Shots faced", n], ["Save rate", f"{_share(len(saved), n)}%"]])


def gk_outcomes(shots: list) -> dict:
    saved = sum(1 for s in shots if s["outcome"] == "saved")
    return count_bars(
        [("Saved", saved, SAVED_C), ("Conceded", len(shots) - saved, CONCEDED_C)],
        len(shots),
        sub=f"Faced: {len(shots)}",
    )


def gk_distribution(stats: list) -> dict:
    return stat_bars(stats, ("Distribution accuracy", "Plays short", "Save rate"))


# ─────────────────────────────────────────────────────────────────────────────
# Decision making / Final third
# ─────────────────────────────────────────────────────────────────────────────


def decision_bloom(stats: list) -> dict:
    items = [
        {"label": s["label"], "value": max(2, s["percentile"]), "color": percentile_color(max(2, s["percentile"]))}
        for s in stats
    ]
    overall = round(sum(i["value"] for i in items) / len(items)) if items else 0
    return {"type": "bloom", "items": items, "center": overall, "center_label": "DECISION"}


def decision_bars(stats: list) -> dict:
    ordered = sorted(stats, key=lambda s: s["percentile"], reverse=True)
    return bars(
        [
            (s["label"], s["percentile"], percentile_color(s["percentile"]), ordinal(s["percentile"]) + " pct")
            for s in ordered
        ]
    )


TARGET_C = "#9a88cc"
PILLARS = {
    "shooting": ("Shooting", AMBER),
    "linkup": ("Link-Up", BLUE),
    "carrying": ("Carrying", RED),
    "ballwinning": ("Ball Winning", GREEN),
}


def final_third_scatter(player_name: str, points: list) -> dict:
    others = [[_r(p["completeness"]), _r(p["impact"])] for p in points if not p["is_target"]]
    target = next((p for p in points if p["is_target"]), None)
    return {
        "type": "scatter",
        "points": others,
        "target": {"x": _r(target["completeness"]), "y": _r(target["impact"]), "label": player_name}
        if target
        else None,
        "xlabel": "Completeness (floor: sustained all-round involvement)",
        "ylabel": "Impact (ceiling: damage per touch)",
        "quads": ["MOMENTS PLAYER", "COMPLETE & DECISIVE", "PERIPHERAL", "CONNECTOR"],
    }


def pillar_bars(floor_pct: dict, per_touch_pct: dict) -> dict:
    items = [(f"{PILLARS[p][0]} (floor)", floor_pct[p], PILLARS[p][1], ordinal(floor_pct[p]) + " pct") for p in PILLARS]
    items += [
        (f"{PILLARS[p][0]} (per touch)", per_touch_pct[p], PILLARS[p][1], ordinal(per_touch_pct[p]) + " pct")
        for p in PILLARS
    ]
    return bars(items)


def completeness_distribution(player_name: str, cohort_points: list, player_completeness) -> dict:
    values = [p["completeness"] for p in cohort_points if p.get("completeness") is not None]
    marker = (player_completeness, f"{player_name}: {player_completeness}") if player_completeness is not None else None
    return hist(values, 14, "", SLATE, marker, sub=f"Cohort size: {len(values)}")


# ─────────────────────────────────────────────────────────────────────────────
# Combination play (passer -> receiver)
# ─────────────────────────────────────────────────────────────────────────────
LINK_STYLE = {
    "prog_pass": (GREEN, "Prog. Passes", False),
    "pass": (BLUE, "Passes", False),
    "unsuccessful": (GREY, "Unsuccessful", False),
    "prog_carry": (RED, "Prog. Carries", True),
}


def linkup_map(passer_name: str, receptions: list) -> dict:
    counts = {k: 0 for k in (*LINK_STYLE, "takeon_won", "takeon_lost", "shot")}
    lines = {k: [] for k in LINK_STYLE}
    dots = {"takeon_won": [], "takeon_lost": [], "shot": []}
    for r in receptions:
        o = r["outcome"]
        counts[o] = counts.get(o, 0) + 1
        if o in LINK_STYLE and _ok(r.get("end_x"), r.get("end_y")):
            lines[o].append([r["reception_x"], r["reception_y"], r["end_x"], r["end_y"]])
        elif o in dots:
            dots[o].append([r["reception_x"], r["reception_y"]])
    layers = [
        layer(
            "rec",
            f"Pass from {passer_name}",
            AMBER,
            "dot",
            [[r["reception_x"], r["reception_y"]] for r in receptions],
            z=1,
            r=4,
            opacity=0.7,
        )
    ]
    for k, (col, lbl, dashed) in LINK_STYLE.items():
        layers.append(layer(k, lbl, col, "dash" if dashed else "line", lines[k], counts[k], z=3, width=2.8))
    layers += [
        layer("tw", "Take-Ons won", TAKEON_WON, "dot", dots["takeon_won"], z=4, r=8),
        layer("tl", "Take-Ons lost", TAKEON_LOST, "dot", dots["takeon_lost"], z=4, r=8),
        layer("shot", "Shots", PINK, "pent", dots["shot"], z=5),
    ]
    n = len(receptions)
    prog = _share(counts["prog_pass"] + counts["prog_carry"], n)
    return pitch(layers, stats=[["Receptions", n], ["Progresses", f"{prog}%"]])
