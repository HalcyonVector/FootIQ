"""
Cohort-based percentile calculation, mirroring core/insights.py's pattern:
filter to same position-group + season + minutes >= ADV_MIN_MINUTES, then
rank the player's value within that cohort. True percentile-within-cohort
rather than a fixed max-val scale, since these ~70 metrics don't have
hand-tuned max values the way core/scorer.py's _MASTER_METRICS do.
"""

import statistics

import pandas as pd

from core.advanced import config
from core.advanced.categories.final_third import pillar_floor_scores, pillar_per_touch_scores
from core.advanced.metrics_master import CATEGORIES, CATEGORY_ORDER, INVERTED_METRICS
from core.advanced import stabilize
from core.position import pos_group

PILLAR_NAMES = ("shooting", "linkup", "carrying", "ballwinning")
PILLAR_LABELS = {"shooting": "Shooting", "linkup": "Link-Up", "carrying": "Carrying", "ballwinning": "Ball Winning"}

# final_third_pillar_percentiles() and build_final_third_scatter() both need
# every cohort member's derived pillar floor/per-touch scores (NOT a flat
# column, so it can't be a cheap df[col] lookup) — deriving them means
# converting the whole cohort to records and calling pillar_floor_scores()/
# pillar_per_touch_scores() per record. A single Final Third chart request
# calls final_third_pillar_percentiles() 4x (once directly, 3x via the
# season trend) for cohorts that repeat across those calls, so this cache
# turns that into at most 1 derivation per distinct (position group, season)
# actually seen in a request. Keyed by id(df) too so a store.reload() (which
# always produces a new DataFrame object) naturally invalidates every entry
# without this module needing to know about that reload.
_PILLAR_SCORE_CACHE: dict = {}


def _cohort_pillar_series(df: pd.DataFrame, cohort: pd.DataFrame, position: str, season: str) -> tuple[dict, dict]:
    # id(df) alone is not enough: a league-scoped subset can be freed and another DataFrame can
    # then reuse its id, so the cohort's size and total minutes are part of the key too.
    key = (id(df), pos_group(position), season, len(cohort), float(cohort["total_minutes"].sum()))
    cached = _PILLAR_SCORE_CACHE.get(key)
    if cached is not None:
        return cached
    records = cohort.to_dict("records")
    floor = {p: pd.Series([pillar_floor_scores(r)[p] for r in records]) for p in PILLAR_NAMES}
    per_touch = {p: pd.Series([pillar_per_touch_scores(r)[p] for r in records]) for p in PILLAR_NAMES}
    if len(_PILLAR_SCORE_CACHE) > 200:  # bounded -- this is a request-scoped speedup, not meant to grow forever
        _PILLAR_SCORE_CACHE.clear()
    _PILLAR_SCORE_CACHE[key] = (floor, per_touch)
    return floor, per_touch


def _cohort(df: pd.DataFrame, position: str, league_agnostic_season: str) -> pd.DataFrame:
    group = pos_group(position)
    subset = df[df["season"] == league_agnostic_season]
    subset = subset[subset["_pos_group"] == group]
    subset = subset[subset["total_minutes"] >= config.minutes_floor(subset)]
    return subset


def build_cohort(df: pd.DataFrame, position: str, season: str) -> pd.DataFrame:
    """Public entry point for callers outside this module (e.g. app.py's
    chart endpoints) that need the same same-position/same-season/min-minutes
    cohort `build_all_categories` uses internally."""
    return _cohort(df, position, season)


def _percentile_rank(value: float, series: pd.Series, invert: bool = False) -> int:
    """invert=True for "lower raw value is better" metrics (release times,
    fouls conceded, dangerous losses...) so a fast/clean player still lands
    at the high end of the 0-100 scale instead of the low end.

    Ties count half: the share of the cohort below the value plus half the
    share equal to it. Counting only the share strictly below gave every tied
    player the bottom of the tie, and after inverting the top of the scale, so
    a player with zero fouls in the box scored 100 even when half the cohort
    also had zero."""
    valid = series.dropna()
    if len(valid) < 5 or value is None:
        return 0
    pct = (int((valid < value).sum()) + 0.5 * int((valid == value).sum())) / len(valid) * 100
    return int(round(100 - pct if invert else pct))


def _percentile_rank_series(series: pd.Series, invert: bool = False) -> pd.Series:
    """Vectorized equivalent of calling _percentile_rank(x, series) for every
    x already IN series (self-ranking a cohort against itself) — same "share
    below plus half the share tied" semantics, computed once for
    the whole series with pandas' rank() instead of one O(n) scan per element.
    rank(method='average') is 1-indexed, so rank - 0.5 is the count below
    plus half the count tied (the value itself included), and it ignores NaNs from the ranking base by
    default (na_option='keep') the same way _percentile_rank's own dropna()
    does. Used by build_final_third_scatter, where the naive per-player loop
    measured at 6300+ individual scans over an ~800-player cross-league
    cohort — the single biggest cost in a Final Third chart request."""
    valid_n = series.notna().sum()
    if valid_n < 5:
        return pd.Series(0, index=series.index)
    pct = (series.rank(method="average") - 0.5) / valid_n * 100  # same arithmetic as _percentile_rank
    if invert:
        pct = 100 - pct
    return pct.round().fillna(0).astype(int)


def _completeness_impact(floor_pct: dict, per_touch_pct: dict, have_data: bool) -> tuple:
    """Completeness rewards the floor (geometric mean across all 4 pillar
    percentiles, penalized by how spread out they are) — Impact rewards the
    ceiling (mean per-touch percentile of the player's 2 strongest pillars)."""
    if not have_data:
        return None, None
    fracs = [max(floor_pct[p], 1) / 100 for p in PILLAR_NAMES]  # floor of 1 avoids a zero collapsing the geomean
    geomean = statistics.geometric_mean(fracs) * 100
    spread_penalty = 1 - (statistics.pstdev(list(floor_pct.values())) / 100)
    completeness = round(geomean * max(0, spread_penalty), 1)

    top2 = sorted(PILLAR_NAMES, key=lambda p: floor_pct[p], reverse=True)[:2]
    impact = round(statistics.mean(per_touch_pct[p] for p in top2), 1)
    return completeness, impact


def final_third_pillar_percentiles(
    row: dict, cohort: pd.DataFrame, df: pd.DataFrame = None, season: str = None
) -> tuple:
    """Percentile-rank a player's 4 pillar floor/per-touch scores against the
    cohort's own distribution of those same (derived, not flat-column) scores.
    Shared by the Completeness/Impact stat-card composite and the Final Third
    tab's pillar bar chart, so both read the exact same numbers.

    df/season are optional and only used as a cache key (_cohort_pillar_series)
    for cohorts that repeat within a request (the season trend + the direct
    stat-card call are frequently the exact same cohort) — pass them when
    available; omitting them just means no caching for that call, not wrong
    results, since cohort's own content is still what's actually ranked."""
    player_floor = pillar_floor_scores(row)
    player_per_touch = pillar_per_touch_scores(row)

    if df is not None and season is not None:
        cohort_floor, cohort_per_touch = _cohort_pillar_series(df, cohort, row.get("position", ""), season)
    else:
        cohort_records = cohort.to_dict("records")
        cohort_floor = {p: pd.Series([pillar_floor_scores(r)[p] for r in cohort_records]) for p in PILLAR_NAMES}
        cohort_per_touch = {p: pd.Series([pillar_per_touch_scores(r)[p] for r in cohort_records]) for p in PILLAR_NAMES}

    # ranked on minutes-adjusted scores, like every other stat (see stabilize.py)
    mins, k = cohort["total_minutes"], stabilize.PILLAR_K
    floor_pct, per_touch_pct = {}, {}
    for p in PILLAR_NAMES:
        ranked, centre = stabilize.adjust_series(cohort_floor[p], mins, k)
        floor_pct[p] = _percentile_rank(
            stabilize.adjusted(player_floor[p], row.get("total_minutes"), centre, k)
            if centre == centre
            else player_floor[p],
            ranked,
        )
        ranked, centre = stabilize.adjust_series(cohort_per_touch[p], mins, k)
        per_touch_pct[p] = _percentile_rank(
            stabilize.adjusted(player_per_touch[p], row.get("total_minutes"), centre, k)
            if centre == centre
            else player_per_touch[p],
            ranked,
        )
    return floor_pct, per_touch_pct, player_floor, player_per_touch


def _build_final_third_stats(
    row: dict, cohort: pd.DataFrame, df: pd.DataFrame = None, season: str = None
) -> list[dict]:
    """Completeness/Impact composites need the whole cohort's pillar-score
    DISTRIBUTIONS to percentile-rank against — this can't be a flat column
    lookup like every other category, so it's handled separately here."""
    floor_pct, per_touch_pct, player_floor, player_per_touch = final_third_pillar_percentiles(row, cohort, df, season)

    have_data = bool(row.get("ft_touches_p90") and len(cohort) >= 5)
    completeness, impact = _completeness_impact(floor_pct, per_touch_pct, have_data)

    stats = [
        {
            "label": "Completeness",
            "value": completeness if completeness is not None else 0,
            "percentile": int(completeness) if completeness is not None else 0,
            "unit": "",
            "no_data": completeness is None,
        },
        {
            "label": "Impact",
            "value": impact if impact is not None else 0,
            "percentile": int(impact) if impact is not None else 0,
            "unit": "",
            "no_data": impact is None,
        },
    ]
    for p in PILLAR_NAMES:
        stats.append(
            {
                "label": f"{PILLAR_LABELS[p]} (floor)",
                "value": round(player_floor[p], 2),
                "percentile": floor_pct[p],
                "unit": "",
            }
        )
    for p in PILLAR_NAMES:
        stats.append(
            {
                "label": f"{PILLAR_LABELS[p]} (per touch)",
                "value": round(player_per_touch[p], 3),
                "percentile": per_touch_pct[p],
                "unit": "",
            }
        )

    for col, label in (
        ("ft_touches_p90", "Final-third touches"),
        ("ft_shots_p90", "Final-third shots"),
        ("ft_passes_p90", "Final-third passes"),
        ("ft_carries_p90", "Final-third carries"),
    ):
        value = row.get(col)
        no_data = value is None or (isinstance(value, float) and pd.isna(value))
        stats.append(
            {
                "label": label,
                "value": round(float(value), 2) if not no_data else 0,
                "percentile": _percentile_rank(
                    *reversed(stabilize.cohort_and_player(col, float(value), row.get("total_minutes"), cohort))
                )
                if not no_data and col in cohort.columns
                else 0,
                "unit": "",
                "no_data": no_data,
            }
        )

    return stats


def build_final_third_scatter(position: str, season: str, df: pd.DataFrame, target_pid: int) -> list[dict]:
    """Completeness/Impact for every player in target_pid's cohort, for the
    Final Third scatter chart — a request-time computation (not precomputed)
    since cohorts are small (tens to low hundreds of players)."""
    cohort = _cohort(df, position, season)
    records = cohort.to_dict("records")
    cohort_floor, cohort_per_touch = _cohort_pillar_series(df, cohort, position, season)
    # Ranked once per pillar for the whole cohort (vectorized) instead of once
    # per player per pillar — see _percentile_rank_series's docstring.
    # minutes-adjusted, so the scatter agrees with the stat card (see stabilize.py)
    mins = cohort["total_minutes"]
    floor_pct_series = {
        p: _percentile_rank_series(stabilize.adjust_series(cohort_floor[p], mins, stabilize.PILLAR_K)[0])
        for p in PILLAR_NAMES
    }
    per_touch_pct_series = {
        p: _percentile_rank_series(stabilize.adjust_series(cohort_per_touch[p], mins, stabilize.PILLAR_K)[0])
        for p in PILLAR_NAMES
    }

    points = []
    for i, r in enumerate(records):
        if not r.get("ft_touches_p90"):
            continue
        floor_pct = {p: int(floor_pct_series[p].iloc[i]) for p in PILLAR_NAMES}
        per_touch_pct = {p: int(per_touch_pct_series[p].iloc[i]) for p in PILLAR_NAMES}
        completeness, impact = _completeness_impact(floor_pct, per_touch_pct, True)
        points.append(
            {
                "name": r.get("player_name"),
                "completeness": completeness,
                "impact": impact,
                "is_target": int(r.get("whoscored_player_id")) == int(target_pid),
            }
        )
    return points


# Keepers still pass the ball and link up with teammates, so these two stay
# visible alongside Goalkeeping — every other outfield category (Carrying,
# Aerial Duels, etc.) is hidden since it isn't a meaningful GK stat.
GK_VISIBLE_OUTFIELD_CATEGORIES = {"passing", "linkup"}


def _category_visible(cat_key: str, is_gk: bool) -> bool:
    cat = CATEGORIES[cat_key]
    if cat["gk_only"] and not is_gk:
        return False
    if not cat["gk_only"] and is_gk and cat_key not in GK_VISIBLE_OUTFIELD_CATEGORIES:
        return False
    return True


def _build_category_stats(
    cat_key: str, row: dict, cohort: pd.DataFrame, df: pd.DataFrame = None, season: str = None
) -> list[dict]:
    """The per-category stats list, factored out of build_all_categories so
    build_one_category() can compute a single category without also ranking
    the other 11 against the cohort — category_percentile_trend() only ever
    needs one category's number, and calling the full 12-category build once
    per trend season (build_all_categories originally did) meant a 3-season
    trend did roughly 36x the percentile-ranking work a single number needs."""
    if cat_key == "final_third":
        return _build_final_third_stats(row, cohort, df, season)
    if cat_key == "linkup":
        return []  # rendered by the frontend from the linkup endpoints, not this stat table

    cat = CATEGORIES[cat_key]
    stats = []
    for col, label, unit in cat["metrics"]:
        value = row.get(col)
        if value is None or (isinstance(value, float) and pd.isna(value)):
            stats.append({"label": label, "key": col, "value": 0, "percentile": 0, "unit": unit, "no_data": True})
            continue
        if col in cohort.columns:
            # ranked on minutes-adjusted values (see stabilize.py), so 46 minutes cannot top the scale
            ranked, mine = stabilize.cohort_and_player(col, float(value), row.get("total_minutes"), cohort)
            pct = _percentile_rank(mine, ranked, invert=col in INVERTED_METRICS)
        else:
            pct = 0
        # how much of this number is the player rather than luck, at their minutes (0 to 1); the
        # strengths list only uses stats where it is at least half
        signal = round(stabilize.weight(row.get("total_minutes"), stabilize.minutes_for_half_signal(col)), 2)
        stats.append(
            {
                "label": label,
                "key": col,
                "value": round(float(value), 2),
                "percentile": pct,
                "unit": unit,
                "signal": signal,
            }
        )
    return stats


def build_all_categories(row: dict, position: str, season: str, df: pd.DataFrame) -> list[dict]:
    """row: the player's own record from the advanced parquet (as a dict).
    Returns a list of {key, label, desc, rows: [{player_name, team, photo, stats}]}
    ready for the frontend's renderStatCard, one entry per category (GK-gated)."""
    is_gk = pos_group(position) == "goalkeeper"
    cohort = _cohort(df, position, season)

    out = []
    for cat_key in CATEGORY_ORDER:
        if not _category_visible(cat_key, is_gk):
            continue
        cat = CATEGORIES[cat_key]
        out.append(
            {
                "key": cat_key,
                "label": cat["label"],
                "desc": cat.get("desc", ""),
                "rows": [
                    {
                        "player_name": row.get("player_name"),
                        "team": row.get("team_name"),
                        "photo": "",
                        "stats": _build_category_stats(cat_key, row, cohort, df, season),
                    }
                ],
            }
        )

    return out


def build_one_category(row: dict, position: str, season: str, df: pd.DataFrame, cat_key: str) -> dict | None:
    """Same shape as one entry of build_all_categories(), but ranks only
    cat_key against the cohort instead of all 12 — the cheap path for
    callers (category_percentile_trend) that only need one category's
    number, not the full stat-card set."""
    is_gk = pos_group(position) == "goalkeeper"
    if not _category_visible(cat_key, is_gk):
        return None
    cohort = _cohort(df, position, season)
    cat = CATEGORIES[cat_key]
    return {
        "key": cat_key,
        "label": cat["label"],
        "desc": cat.get("desc", ""),
        "rows": [
            {
                "player_name": row.get("player_name"),
                "team": row.get("team_name"),
                "photo": "",
                "stats": _build_category_stats(cat_key, row, cohort, df, season),
            }
        ],
    }
