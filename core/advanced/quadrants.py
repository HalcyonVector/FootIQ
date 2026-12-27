"""
Quadrant plots: two football questions on one chart, so the four corners are four player types
(for example "ball winning" against "carrying": who does both, who does one, who does neither).

Each axis is an INDEX from 0 to 100: the average percentile rank, within the players being
plotted, of a few related per-90 metrics (an axis can also be a single metric). Averaging
several metrics keeps one noisy number from deciding where a player lands, and the 50 line is
the median player on that axis, which is where the quadrant lines are drawn. A metric where
lower is better (fouls, conceding, release time) is flipped first, so up and right always mean better.

Adding a plot is adding one line to PRESETS below: two axes built from columns of the advanced
table (tests/test_quadrants.py checks that they exist and that each plot has enough players),
and the four corner names.
"""

import pandas as pd

from core.advanced import config, stabilize
from core.advanced.lookup import _clean_minutes
from core.advanced.metrics_master import INVERTED_METRICS
from core.advanced.quadrant_presets import BY_ID, EXTRA_LABELS, GROUP_WHO, GROUPS, PRESETS

__all__ = [
    "BY_ID",
    "EXTRA_LABELS",
    "GROUPS",
    "PRESETS",
    "ROLES",
    "public_presets",
    "quadrant_points",
    "who",
]

# Which players a plot shows by default. A position group, or a role matched on the position code.
# (Wingers and wing-backs sit in the "midfielder" group in this app, so roles are matched on the code.)
ROLES = {
    "attacking": (r"^(AM|FW|ML|MR)", "forwards, wingers and attacking midfielders"),
    "wide": (r"^(AML|AMR|ML|MR|DL|DR|DML|DMR)$", "wingers, wide midfielders, full-backs and wing-backs"),
    "fullback": (r"^(DL|DR|DML|DMR)$", "full-backs and wing-backs"),
    "winger": (r"^(AML|AMR|ML|MR)$", "wingers and wide midfielders"),
    "centreback": (r"^DC$", "centre-backs"),
    "forward": (r"^FW", "forwards"),
}


def who(positions: str) -> str:
    return ROLES[positions][1] if positions in ROLES else GROUP_WHO.get(positions, positions)


def public_presets() -> list[dict]:
    """What the page needs to build its picker (no columns)."""
    return [
        {
            "id": p["id"],
            "group": p["group"],
            "title": p["title"],
            "question": p["question"],
            "positions": p["positions"],
            "who": who(p["positions"]),
            "x": p["x"]["label"],
            "y": p["y"]["label"],
            "quad": p["quad"],
        }
        for p in PRESETS
    ]


def _index(subset: pd.DataFrame, axis: dict) -> pd.Series:
    """Mean percentile rank (0-100, higher is better) of the axis's metrics over the given players,
    each ranked on minutes-adjusted values (stabilize.py) so a short spell cannot sit in a corner on
    a lucky rate. Dot size still shows the real minutes."""
    ranks = []
    for col in axis["cols"]:
        lower_is_better = col in INVERTED_METRICS or col in axis["lower"]
        vals, centre = subset[col], subset[col].median()
        if centre == centre:
            vals = stabilize.adjusted(vals, subset["total_minutes"], centre, stabilize.minutes_for_half_signal(col))
        ranks.append(vals.rank(pct=True, ascending=not lower_is_better) * 100)
    return sum(ranks) / len(ranks)


def _select(subset: pd.DataFrame, group: str) -> pd.DataFrame:
    """Players in a position group (goalkeeper, defender, ...), 'outfield', or a role matched on the code."""
    if group in ROLES:
        return subset[subset["position"].astype(str).str.match(ROLES[group][0])]
    if group == "outfield":
        return subset[subset["_pos_group"] != "goalkeeper"]
    return subset[subset["_pos_group"] == group]


def quadrant_points(
    df: pd.DataFrame,
    preset_id: str,
    season: str,
    league: str | None = None,
    position_group: str | None = None,
    min_minutes: int | None = None,
    limit: int = 2500,
) -> dict:
    """{"preset": ..., "points": [...]} for one preset under the same filters as the other Explore views.
    Position 'all' means the preset's own players, so a goalkeeper never appears among outfielders."""
    preset = BY_ID[preset_id]
    cols = preset["x"]["cols"] + preset["y"]["cols"]
    subset = df[df["season"] == season]
    subset = subset[config.league_mask(subset, league)]
    subset = _select(subset, preset["positions"] if not position_group or position_group == "all" else position_group)
    floor = min_minutes if min_minutes is not None else config.minutes_floor(subset)
    subset = subset[subset["total_minutes"] >= floor]
    if any(c not in subset.columns for c in cols):
        return {"preset": preset, "points": []}
    subset = subset[subset[cols].notna().all(axis=1)]
    if subset.empty:
        return {"preset": preset, "points": []}
    subset = (
        subset.sort_values("total_minutes", ascending=False, kind="stable")
        .drop_duplicates("whoscored_player_id")
        .head(limit)
        .copy()
    )  # one dot per player: the competition they played most in
    subset["_x"] = _index(subset, preset["x"])
    subset["_y"] = _index(subset, preset["y"])
    # Column arrays zipped row by row: iterrows() built a pandas Series per player and was most of the time.
    raw = subset[cols].to_numpy(dtype=float).tolist()
    points = [
        {
            "x": float(x),
            "y": float(y),
            "name": name,
            "team": team,
            "league": lg,
            "season": season,
            "group": grp,
            "id": int(pid),
            "minutes": _clean_minutes(mins),
            "raw": r,
        }
        for x, y, name, team, lg, grp, pid, mins, r in zip(
            subset["_x"].to_numpy(),
            subset["_y"].to_numpy(),
            subset["player_name"].to_numpy(),
            subset["team_name"].to_numpy(),
            subset["league"].to_numpy(),
            subset["_pos_group"].to_numpy(),
            subset["whoscored_player_id"].to_numpy(),
            subset["total_minutes"].to_numpy(),
            raw,
        )
    ]
    return {"preset": preset, "points": points}
