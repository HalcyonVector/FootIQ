"""Chart specs for passing."""

from core.advanced import geometry as g
from visuals.spec_parts import (
    AMBER,
    BLUE,
    GREEN,
    PASS_BAD,
    PASS_BOX,
    PASS_OK,
    PASS_PROG,
    _ok,
    count_bars,
    hist,
    layer,
    pitch,
)

THIRD_COLORS = {"def": BLUE, "mid": AMBER, "att": GREEN}
THIRD_LABELS = {"def": "Defensive Third", "mid": "Middle Third", "att": "Attacking Third"}


def _pass_bucket(p: dict) -> str:
    if p["into_box"]:
        return "box"
    if p["progressive"]:
        return "prog"
    return "ok" if p["completed"] else "bad"


def passing_map(passes: list, mode: str = "progressive") -> dict:
    buckets = {"box": [], "prog": [], "ok": [], "bad": []}
    counts = dict.fromkeys(buckets, 0)
    for p in passes:
        if not _ok(p["x"], p["y"], p["end_x"], p["end_y"]):
            continue
        b = _pass_bucket(p)
        counts[b] += 1
        if mode == "progressive" and not (p["progressive"] or p["into_box"]):
            continue
        buckets[b].append([p["x"], p["y"], p["end_x"], p["end_y"]])
    layers = [
        layer("box", "Into box", PASS_BOX, "line", buckets["box"], counts["box"], z=4, width=3.2),
        layer("prog", "Progressive", PASS_PROG, "line", buckets["prog"], counts["prog"], z=3, width=2.8),
        layer("ok", "Completed", PASS_OK, "line", buckets["ok"], counts["ok"], z=2, width=2),
        layer("bad", "Unsuccessful", PASS_BAD, "line", buckets["bad"], counts["bad"], z=1, width=1.6),
    ]
    return pitch(layers, stats=[["Passes", len(passes)], ["Progressive", counts["prog"]], ["Into box", counts["box"]]])


def _subset_note(n: int, of: int) -> str:
    return f"{n} completed progressive and into-box passes, out of {of} passes in all"


def forward_attempts(passes: list) -> list:
    """Every pass that was progressive or aimed into the box, missed ones included. The stored
    `progressive` / `into_box` flags are only ever set on completed passes, so a missed pass is
    classified here from where it started and ended. A missed cross that ends outside the box counts
    as progressive, because the stored events do not mark crosses; that is under 1% of the missed
    progressive passes in a league season."""
    out = []
    for p in passes:
        if p["progressive"] or p["into_box"]:
            out.append(p)
        elif not p["completed"] and _ok(p["x"], p["y"], p["end_x"], p["end_y"]):
            start, end = (p["x"], p["y"]), (p["end_x"], p["end_y"])
            if g.is_progressive_action(start, end):
                box = g.in_box(*end)
                out.append({**p, "into_box": box, "progressive": not box})
    return out


def pass_outcomes(passes: list, of: int | None = None) -> dict:
    """`of` is the player's total pass count when `passes` is only the progressive / into-box
    attempts (the default view, see forward_attempts). Every pass in that subset is one or the
    other, so splitting it into Completed / Unsuccessful 'other' passes would show two empty bars;
    instead each kind is split by how the pass ended."""
    n = len(passes)
    if of is not None:
        box = [p for p in passes if p["into_box"]]
        prog = [p for p in passes if p["progressive"] and not p["into_box"]]
        rows = [
            ("Into box, completed", sum(1 for p in box if p["completed"]), PASS_BOX),
            ("Into box, missed", sum(1 for p in box if not p["completed"]), PASS_BAD),
            ("Progressive, completed", sum(1 for p in prog if p["completed"]), PASS_PROG),
            ("Progressive, missed", sum(1 for p in prog if not p["completed"]), PASS_BAD),
        ]
        return count_bars(rows, n, sub=f"{n} progressive and into-box attempts, out of {of} passes in all")
    box = sum(1 for p in passes if p["into_box"])
    prog = sum(1 for p in passes if p["progressive"] and not p["into_box"])
    ok = sum(1 for p in passes if p["completed"] and not p["progressive"] and not p["into_box"])
    return count_bars(
        [
            ("Into box", box, PASS_BOX),
            ("Progressive", prog, PASS_PROG),
            ("Completed", ok, PASS_OK),
            ("Unsuccessful", n - box - prog - ok, PASS_BAD),
        ],
        n,
        sub=f"All {n} passes",
    )


def release_times(passes: list, of: int | None = None) -> dict:
    values = [p["release_s"] for p in passes if p.get("release_s") is not None]
    sub = (
        f"Sample: {len(values)} passes"
        if of is None
        else f"Sample: {len(values)} of the {len(passes)} completed progressive and into-box passes"
    )
    return hist(values, 14, "s", PASS_OK, sub=sub)


def _by_third(rows: list, sub_fmt: str) -> dict:
    counts = {"def": 0, "mid": 0, "att": 0}
    for r in rows:
        if r["x"] is not None:
            counts[g.zone_third(r["x"])] += 1
    n = sum(counts.values())
    return count_bars(
        [(THIRD_LABELS[z], counts[z], THIRD_COLORS[z]) for z in ("def", "mid", "att")], n, sub=sub_fmt.format(n=n)
    )


def pass_zones(passes: list, of: int | None = None) -> dict:
    return _by_third(passes, "Total: {n}" if of is None else _subset_note("{n}", of))
