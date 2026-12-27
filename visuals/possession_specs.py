"""Chart specs for carrying, aerials, hold-up play, half spaces and tempo."""

import math
import statistics

from core.advanced.geometry import HALF_SPACE_Y_LEFT, HALF_SPACE_Y_RIGHT
from visuals.shooting_specs import CARRY_C, FOLLOW_PASS, TAKEON_LOST, TAKEON_WON
from visuals.spec_parts import (
    AMBER,
    BLUE,
    GREEN,
    GREY,
    PINK,
    PURPLE,
    RED,
    _dots,
    _lines,
    _ok,
    _share,
    count_bars,
    hist,
    layer,
    pitch,
    stat_bars,
)


def carry_map(carries: list, show: tuple = ("prog_pass", "takeon_won", "takeon_lost")) -> tuple:
    lines, ends = [], {"prog_pass": [], "takeon_won": [], "takeon_lost": []}
    counts = dict.fromkeys(ends, 0)
    for c in carries:
        if not c["progressive"] or not _ok(c["start_x"], c["start_y"], c["end_x"], c["end_y"]):
            continue
        lines.append([c["start_x"], c["start_y"], c["end_x"], c["end_y"]])
        f = c.get("followup", "none")
        if f in counts:
            counts[f] += 1
            if f in show:
                ends[f].append([c["end_x"], c["end_y"]])
    layers = [
        layer("carry", "Progressive carries", CARRY_C, "dash", lines, z=1, width=2.6),
        layer("pp", "Prog. pass after", FOLLOW_PASS, "dot", ends["prog_pass"], counts["prog_pass"], z=3, r=8),
        layer("tw", "Take-on won after", TAKEON_WON, "dot", ends["takeon_won"], counts["takeon_won"], z=3, r=8),
        layer("tl", "Take-on lost after", TAKEON_LOST, "dot", ends["takeon_lost"], counts["takeon_lost"], z=3, r=8),
    ]
    stats = {
        "prog_carries": len(lines),
        "prog_pass_after": counts["prog_pass"],
        "takeon_won_after": counts["takeon_won"],
        "takeon_lost_after": counts["takeon_lost"],
    }
    return pitch(layers), stats


def carry_rose(carries: list) -> tuple:
    angles = []
    for c in carries:
        if not c["progressive"] or not _ok(c["start_x"], c["start_y"], c["end_x"], c["end_y"]):
            continue
        dx = c["end_x"] - c["start_x"]
        toward_center = 1 if c["start_y"] < 50 else -1
        dy = (c["end_y"] - c["start_y"]) * toward_center
        if dx == 0 and dy == 0:
            continue
        angles.append(math.atan2(dy, dx))
    spec = {"type": "rose", "angle": None, "spread": None}
    abi = 0.0
    if angles:
        spec["angle"] = round(math.atan2(sum(math.sin(a) for a in angles), sum(math.cos(a) for a in angles)), 3)
        spec["spread"] = round(max(0.25, min(statistics.pstdev(angles) if len(angles) > 1 else 0.4, 1.1)), 3)
        abi = round(sum(math.sin(a) for a in angles) / len(angles), 2)
    label = "infield" if abi > 0.05 else ("outfield" if abi < -0.05 else "neutral")
    return spec, {"abi": abi, "abi_label": label}


def carry_distance(carries: list) -> dict:
    values = []
    for c in carries:
        if _ok(c["start_x"], c["start_y"], c["end_x"], c["end_y"]):
            d = ((c["end_x"] - c["start_x"]) ** 2 + (c["end_y"] - c["start_y"]) ** 2) ** 0.5
            values.append(d / 100.0 * 105.0)  # pitch units -> metres, same as geometry.units_to_meters
    return hist(values, 12, "m", CARRY_C, sub=f"Sample: {len(values)} carries")


def takeon_map(takeons: list) -> dict:
    won = _dots([t for t in takeons if t["outcome"] == "won"])
    lost = _dots([t for t in takeons if t["outcome"] != "won"])
    n = len(won) + len(lost)
    layers = [
        layer("won", "Won", TAKEON_WON, "dot", won, z=2, r=8),
        layer("lost", "Lost", TAKEON_LOST, "ring", lost, z=1),
    ]
    return pitch(layers, stats=[["Won", len(won)], ["Lost", len(lost)], ["Success", f"{_share(len(won), n)}%"]])


# ─────────────────────────────────────────────────────────────────────────────
# Aerial
# ─────────────────────────────────────────────────────────────────────────────
WON_C, LOST_C = BLUE, RED


def aerial_map(duels: list, phases: tuple = ("open_play", "set_piece")) -> dict:
    won = _dots([d for d in duels if d["won"] and d["phase"] in phases])
    lost = _dots([d for d in duels if not d["won"] and d["phase"] in phases])
    n = len(won) + len(lost)
    layers = [layer("won", "Aerial won", WON_C, "x", won, z=2), layer("lost", "Aerial lost", LOST_C, "x", lost, z=1)]
    return pitch(layers, stats=[["Won", len(won)], ["Lost", len(lost)], ["Win rate", f"{_share(len(won), n)}%"]])


def aerial_outcomes(stats: list) -> dict:
    return stat_bars(stats, ("Retains & plays", "Falls to teammate", "Falls to opponent", "Cleared out of play"))


def aerial_phases(stats: list, phases: tuple = ("open_play", "set_piece")) -> dict:
    names = {"open_play": "Win rate, open play", "set_piece": "Win rate, set piece"}
    return stat_bars(stats, tuple(names[p] for p in ("open_play", "set_piece") if p in phases))


# ─────────────────────────────────────────────────────────────────────────────
# Hold-up
# ─────────────────────────────────────────────────────────────────────────────
HOLD_STYLE = {
    "prog_release": (GREEN, "Progressive release"),
    "retained": (BLUE, "Retained"),
    "shot_from_hold": (AMBER, "Shot from hold"),
    "dangerous_loss": (RED, "Dangerous loss"),
    "lost": (GREY, "Lost"),
}
HOLD_ZONES = {"final": GREEN, "middle": AMBER, "defensive": BLUE}


def holdup_map(episodes: list) -> dict:
    by = {k: [] for k in HOLD_STYLE}
    for ep in episodes:
        if _ok(ep["x"], ep["y"]):
            by.setdefault(ep["outcome"], by["lost"]).append([ep["x"], ep["y"]])
    n = len(episodes)
    kept = n - len(by["lost"]) - len(by["dangerous_loss"])
    layers = [layer(k, lbl, col, "dot", by[k]) for k, (col, lbl) in HOLD_STYLE.items()]
    return pitch(layers, stats=[["Episodes", n], ["Retention", f"{_share(kept, n)}%"]])


def holdup_outcomes(episodes: list) -> dict:
    counts = {k: 0 for k in HOLD_STYLE}
    for ep in episodes:
        counts[ep["outcome"]] = counts.get(ep["outcome"], 0) + 1
    return count_bars(
        [(lbl, counts[k], col) for k, (col, lbl) in HOLD_STYLE.items()], len(episodes), sub=f"Episodes: {len(episodes)}"
    )


def holdup_zones(all_episodes: list) -> dict:
    counts = {"final": 0, "middle": 0, "defensive": 0}
    for ep in all_episodes:
        counts[ep["zone"]] = counts.get(ep["zone"], 0) + 1
    labels = {"final": "Final Third", "middle": "Middle Third", "defensive": "Defensive Third"}
    n = sum(counts.values())
    return count_bars(
        [(labels[z], counts[z], HOLD_ZONES[z]) for z in ("final", "middle", "defensive")], n, sub=f"Total: {n}"
    )


# ─────────────────────────────────────────────────────────────────────────────
# Half-spaces
# ─────────────────────────────────────────────────────────────────────────────
HS_OFF = {
    "prog_pass": (GREEN, "Prog. Passes", False),
    "pass": (BLUE, "Passes", False),
    "unsuccessful": (GREY, "Unsuccessful", False),
    "prog_carry": (RED, "Prog. Carries", True),
    "carry": ("#d98a54", "Carries", True),
}
HS_DEF = {
    "tackle": (GREEN, "Tackles"),
    "interception": (AMBER, "Interceptions"),
    "recovery": (BLUE, "Recoveries"),
    "block": (PURPLE, "Blocks"),
    "aerial": (PINK, "Aerials won"),
}
HS_LEFT, HS_RIGHT = "#9a88cc", PINK


def half_space_map(offense: list, defense: list, mode: str = "offensive") -> dict:
    guides = [
        {"kind": "rect", "x0": 50, "x1": 100, "y0": y0, "y1": y1, "fill": "#9a88cc", "opacity": 0.14}
        for y0, y1 in (HALF_SPACE_Y_LEFT, HALF_SPACE_Y_RIGHT)
    ]
    layers, off_n = [], {}
    if mode in ("offensive", "both"):
        for k, (col, lbl, dashed) in HS_OFF.items():
            rows = [r for r in offense if r["kind"] == k]
            pts = _lines(rows)
            off_n[k] = len(pts)
            layers.append(layer(k, lbl, col, "dash" if dashed else "line", pts, z=1, width=2.4))
    def_n = 0
    if mode in ("defensive", "both"):
        for k, (col, lbl) in HS_DEF.items():
            pts = _dots([r for r in defense if r["kind"] == k])
            def_n += len(pts)
            if pts or mode == "defensive":
                layers.append(layer(k, lbl, col, "x", pts, z=3))
    if mode == "offensive":
        stats = [
            ["Passes", off_n.get("pass", 0) + off_n.get("prog_pass", 0)],
            ["Progressive", off_n.get("prog_pass", 0)],
        ]
    elif mode == "defensive":
        stats = [["Actions", def_n]]
    else:
        stats = []
    return pitch(layers, guides=guides, stats=stats)


def half_space_sides(offense: list, defense: list) -> dict:
    rows = offense + defense
    left = sum(1 for r in rows if r["y"] is not None and r["y"] < 50)
    right = sum(1 for r in rows if r["y"] is not None and r["y"] >= 50)
    return count_bars(
        [("Left half-space", left, HS_LEFT), ("Right half-space", right, HS_RIGHT)],
        left + right,
        sub=f"Total involvements: {left + right}",
    )


def half_space_percentiles(stats: list, mode: str = "offensive") -> dict:
    off, dfn = ("Progression rate", "Take-on success"), ("Tackle success", "Interceptions", "Recoveries")
    wanted = off if mode == "offensive" else dfn if mode == "defensive" else off + dfn
    return stat_bars(stats, wanted, with_pct=True)


# ─────────────────────────────────────────────────────────────────────────────
# Tempo
# ─────────────────────────────────────────────────────────────────────────────
TEMPO = {
    "injector_pass": (RED, "Injector Pass", False),
    "injector_carry": (GREEN, "Injector Carry", True),
    "reset_pass": (BLUE, "Reset Pass", False),
}


def tempo_map(actions: list) -> dict:
    layers = [
        layer(k, lbl, col, "dash" if dashed else "line", _lines([a for a in actions if a["kind"] == k]), width=2.3)
        for k, (col, lbl, dashed) in TEMPO.items()
    ]
    inj = layers[0]["count"] + layers[1]["count"]
    return pitch(layers, stats=[["Injectors", inj], ["Resets", layers[2]["count"]]])


def tempo_release(actions: list) -> dict:
    values = [a["release_s"] for a in actions if a.get("release_s") is not None]
    return hist(values, 14, "s", BLUE, sub=f"Sample: {len(values)} passes")


def tempo_balance(actions: list) -> dict:
    inj = sum(1 for a in actions if a["kind"] in ("injector_pass", "injector_carry"))
    reset = sum(1 for a in actions if a["kind"] == "reset_pass")
    return count_bars([("Injectors", inj, RED), ("Resets", reset, BLUE)], inj + reset, sub=f"Total: {inj + reset}")
