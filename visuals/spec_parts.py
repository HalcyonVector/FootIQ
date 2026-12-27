"""Pieces every chart spec is built from: bars, histograms, pitch layers and percentile colours."""

import statistics

import numpy as np

# ─────────────────────────────────────────────────────────────────────────────
# Shared palette (the JS renderer only ever sees these hex strings)
# ─────────────────────────────────────────────────────────────────────────────
BLUE, GREEN, RED, AMBER, PURPLE, PINK, SLATE, GREY = (
    "#5f98d9",
    "#4fb286",
    "#d8635c",
    "#d9c25f",
    "#a98ccb",
    "#d0718a",
    "#64748b",
    "#6b7280",
)

# Same red -> orange -> yellow -> green -> blue gradient as percentileColor() in static/js/player/,
# so a stat's bar colour and its chart colour always match.
_PCT_STOPS = [
    (0, (216, 99, 92)),
    (25, (217, 138, 84)),
    (50, (217, 174, 76)),
    (75, (79, 178, 134)),
    (100, (95, 152, 217)),
]


def ordinal(n) -> str:
    """1st, 2nd, 3rd, 11th, 21st... (a bare "th" gave "91th", "92th", "93th")."""
    n = int(round(n))
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def percentile_color(pct: float) -> str:
    pct = max(0, min(100, pct))
    for (t0, c0), (t1, c1) in zip(_PCT_STOPS, _PCT_STOPS[1:]):
        if t0 <= pct <= t1:
            a = (pct - t0) / (t1 - t0)
            return "#{:02x}{:02x}{:02x}".format(*(round(c0[i] + a * (c1[i] - c0[i])) for i in range(3)))
    return BLUE


def _share(n: int, total: int) -> int:
    return round(100 * n / total) if total else 0


def _r(v, d=1):
    return None if v is None or v != v else round(float(v), d)  # v != v: NaN -> null (NaN isn't valid JSON)


def _ok(*vals) -> bool:
    return all(v is not None and v == v for v in vals)


# ─────────────────────────────────────────────────────────────────────────────
# Generic builders
# ─────────────────────────────────────────────────────────────────────────────


def bars(items: list, sub: str = None) -> dict:
    """items: (label, bar_value_0_100, colour, display_text)."""
    return {
        "type": "bars",
        "sub": sub,
        "items": [
            {"label": l, "value": round(max(0.0, min(100.0, v)), 1), "color": c, "text": t} for l, v, c, t in items
        ],
    }


def count_bars(rows: list, total: int = None, sub: str = None) -> dict:
    """rows: (label, count, colour) -> 'count (pct%)' bars, length = share of total."""
    total = sum(r[1] for r in rows) if total is None else total
    return bars([(l, 100 * n / total if total else 0, c, f"{n} ({_share(n, total)}%)") for l, n, c in rows], sub)


def stat_bars(stats: list, labels, sub: str = None, with_pct: bool = False) -> dict:
    """Bars straight from the stat card's own percentile rows."""
    by_label = {s["label"]: s for s in stats}
    items = []
    for label in labels:
        s = by_label.get(label)
        if not s or s.get("no_data"):
            items.append((label, 0, "#374151", "-"))
            continue
        pct = s["percentile"]
        text = f"{s['value']}{s.get('unit', '')}" + (f" ({ordinal(pct)} pct)" if with_pct else "")
        items.append((label, pct, percentile_color(pct), text))
    return bars(items, sub)


def hist(values: list, bins: int, unit: str = "", color: str = BLUE, marker: tuple = None, sub: str = None) -> dict:
    values = [float(v) for v in values if v is not None]
    if not values:
        return {"type": "hist", "sub": sub, "counts": [], "edges": [], "unit": unit, "color": color}
    counts, edges = np.histogram(values, bins=bins)
    spec = {
        "type": "hist",
        "sub": sub,
        "counts": [int(c) for c in counts],
        "edges": [round(float(e), 2) for e in edges],
        "unit": unit,
        "color": color,
        "median": round(statistics.median(values), 2),
        "n": len(values),
    }
    if marker is not None:
        spec["marker"] = {"value": round(float(marker[0]), 2), "label": marker[1]}
    return spec


def layer(id, label, color, shape, pts, count=None, z=None, **kw) -> dict:
    out = {
        "id": id,
        "label": label,
        "color": color,
        "shape": shape,
        "pts": [[_r(v) for v in p] for p in pts],
        "count": len(pts) if count is None else count,
    }
    if z is not None:
        out["z"] = z
    out.update(kw)
    return out


def pitch(layers: list, view: str = "full", guides: list = None, stats: list = None, sub: str = None) -> dict:
    return {"type": "pitch", "view": view, "guides": guides or [], "layers": layers, "stats": stats or [], "sub": sub}


def _lines(rows, x="x", y="y", ex="end_x", ey="end_y"):
    return [[r[x], r[y], r[ex], r[ey]] for r in rows if _ok(r[x], r[y], r[ex], r[ey])]


def _dots(rows, x="x", y="y"):
    return [[r[x], r[y]] for r in rows if _ok(r[x], r[y])]


def trend(seasons: list, values: list, sub: str = None) -> dict:
    return {"type": "trend", "sub": sub, "seasons": seasons, "values": [None if v is None else _r(v) for v in values]}


# ─────────────────────────────────────────────────────────────────────────────
# Passing
# ─────────────────────────────────────────────────────────────────────────────
PASS_BOX, PASS_PROG, PASS_OK, PASS_BAD = BLUE, GREEN, SLATE, "#c4786f"
