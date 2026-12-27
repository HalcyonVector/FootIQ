"""
Scout — whole-profile percentile-vector similarity search. Pools players
across ALL 5 leagues and all 3 seasons for the target's position group
(unlike the Advanced Metrics tab's own cohort in percentiles.py, which is
scoped to one league-season at a time) — a Ligue 1 full-back a season ago is
just as valid a "similar player" as one playing in the Premier League today.

Similarity is cosine distance between each player's percentile vector across
the same metric set build_all_categories would show for that position group,
comparing two players only on the metrics BOTH have data for (rather than
treating a missing metric as 0, which would penalize players for gaps in
event coverage rather than genuine statistical difference).
"""

import numpy as np
import pandas as pd

from core.advanced import stabilize
from core.advanced import config
from core.advanced.lookup import _clean_position, _clean_minutes, _clean_age
from core.advanced.metrics_master import CATEGORIES, CATEGORY_ORDER, INVERTED_METRICS
from core.advanced.percentiles import GK_VISIBLE_OUTFIELD_CATEGORIES
from core.position import pos_group

MIN_COMMON_METRICS = 8  # below this, two profiles don't overlap enough to compare meaningfully

# pos_group -> (cohort_df, percentile_df, source_len) — rebuilt whenever the
# underlying advanced_df's row count changes (i.e. after a rebuild + reload).
_PCT_CACHE: dict = {}


def _metric_columns_for(position_group: str) -> list[str]:
    """Same metric set build_all_categories() would show for this position
    group (GK-gated the same way), flattened to one column list."""
    is_gk = position_group == "goalkeeper"
    cols = []
    for cat_key in CATEGORY_ORDER:
        cat = CATEGORIES[cat_key]
        if cat["gk_only"] and not is_gk:
            continue
        if not cat["gk_only"] and is_gk and cat_key not in GK_VISIBLE_OUTFIELD_CATEGORIES:
            continue
        cols.extend(col for col, _label, _unit in cat["metrics"])
    return cols


def _cross_cohort(df: pd.DataFrame, position: str) -> pd.DataFrame:
    """Every league+season row for this position group with enough minutes —
    NOT filtered to one season/league, unlike percentiles._cohort()."""
    group = pos_group(position)
    subset = df[df["_pos_group"] == group]
    subset = subset[subset["total_minutes"] >= config.minutes_floor(subset)]
    return subset


def _percentile_matrix(cohort: pd.DataFrame, cols: list[str]) -> pd.DataFrame:
    """Vectorized cohort-wide percentile rank per metric column (0-100),
    inverted where a lower raw value is better (INVERTED_METRICS). NaN stays
    NaN so two players are only compared on metrics they both have."""
    out = {}
    for col in cols:
        if col not in cohort.columns:
            continue
        # minutes-adjusted first (stabilize.py), so a profile is matched on what the player
        # reliably does, not on rates from a handful of actions
        vals, centre = cohort[col], cohort[col].median()
        if centre == centre:
            vals = stabilize.adjusted(vals, cohort["total_minutes"], centre, stabilize.minutes_for_half_signal(col))
        ranked = vals.rank(pct=True, na_option="keep") * 100
        out[col] = (100 - ranked) if col in INVERTED_METRICS else ranked
    return pd.DataFrame(out, index=cohort.index)


# The cached cohort keeps only the columns a result card needs: the full-width copy (all ~180
# metric columns, for each of the four position groups) added up to most of a second copy of the
# player table in memory. The percentiles are float32, plenty for a 0-100 rank.
_COHORT_COLS = [
    "whoscored_player_id",
    "player_name",
    "team_name",
    "league",
    "season",
    "position",
    "total_minutes",
    "age",
]


def _get_percentiles(df: pd.DataFrame, position_group: str) -> tuple:
    cached = _PCT_CACHE.get(position_group)
    if cached is not None and cached[2] == len(df):
        return cached[0], cached[1]
    cohort = _cross_cohort(df, position_group)
    cols = _metric_columns_for(position_group)
    pct = _percentile_matrix(cohort, cols).astype("float32")
    slim = cohort[[c for c in _COHORT_COLS if c in cohort.columns]].copy()
    _PCT_CACHE[position_group] = (slim, pct, len(df))
    return slim, pct


def find_similar(
    df: pd.DataFrame,
    target_pid: int,
    target_league: str,
    target_season: str,
    limit: int = 20,
    max_age: int | None = None,
    leagues: list[str] | None = None,
    seasons: list[str] | None = None,
) -> tuple:
    """Up to `limit` most statistically-similar OTHER REAL PLAYERS (never the
    target — not just their exact league/season row, but every season of
    theirs, since the cohort pools across seasons and a player's own other
    years are trivially "similar" to themselves) ranked by cosine similarity
    of percentile vectors. Each real player contributes at most one result —
    their single best-matching season — rather than occupying several slots
    just because they have multiple qualifying seasons.
    `max_age`/`leagues`/`seasons` filter which CANDIDATES are eligible; they never
    affect the percentile computation itself, which always ranks against the
    full cross-league/season position cohort regardless of these filters.
    `seasons` keeps the list to players as they are now (recent seasons) instead of
    someone's best match from years ago.
    Returns (matches, widened): widened=True if the filters excluded every candidate and
    were loosened to show the best available matches. Age and league are loosened first;
    the season window is only dropped if nothing at all is left inside it."""
    target_rows = df[
        (df["whoscored_player_id"] == int(target_pid))
        & (df["league"] == target_league)
        & (df["season"] == target_season)
    ]
    if target_rows.empty:
        return [], False
    target_row = target_rows.iloc[0]
    target_pid_int = int(target_row["whoscored_player_id"])
    position_group = pos_group(target_row.get("position"))

    cohort, pct = _get_percentiles(df, position_group)
    if target_row.name not in pct.index:
        return [], False

    target_vec = pct.loc[target_row.name]
    if target_vec.dropna().empty:
        return [], False

    pid_by_idx = cohort["whoscored_player_id"]

    # Cosine similarity of the percentile vectors, restricted per candidate to
    # the metrics BOTH have (NaN = no data, never treated as 0). Vectorized over
    # the whole cohort: this runs on profile views, so it has to be fast.
    M = pct.to_numpy(dtype=float)
    t = target_vec.reindex(pct.columns).to_numpy(dtype=float)
    valid = ~np.isnan(M) & ~np.isnan(t)[None, :]
    a = np.where(valid, t[None, :], 0.0)
    b = np.where(valid, M, 0.0)
    norm = np.sqrt((a * a).sum(axis=1)) * np.sqrt((b * b).sum(axis=1))
    with np.errstate(divide="ignore", invalid="ignore"):
        sim = (a * b).sum(axis=1) / norm
    not_target = pid_by_idx.to_numpy().astype("int64") != target_pid_int  # excludes EVERY season of the target's own
    eligible = (valid.sum(axis=1) >= MIN_COMMON_METRICS) & (norm > 0) & not_target
    # Everything below works on row positions in `pct` with plain numpy arrays: the per-candidate
    # pandas lookups it replaced (~20k .loc calls per search) were most of the search's time.
    labels = pct.index
    pids = pid_by_idx.reindex(labels).to_numpy().astype("int64")
    season_arr = cohort["season"].reindex(labels).to_numpy()
    league_arr = cohort["league"].reindex(labels).to_numpy()
    order = np.flatnonzero(eligible)
    order = order[np.argsort(-sim[order], kind="stable")]  # most similar first

    def best_per_player(positions, season_ok=None):
        """First (= most similar) row of each player, optionally only rows whose season is allowed."""
        seen, keep = set(), []
        for i in positions:
            if season_ok is not None and season_arr[i] not in season_ok:
                continue
            pid = pids[i]
            if pid in seen:
                continue
            seen.add(pid)
            keep.append(i)
        return keep

    deduped = best_per_player(order)
    pool = best_per_player(order, set(seasons)) if seasons else deduped

    def _passes(i) -> bool:
        if max_age is not None:
            age = _clean_age(cohort.at[labels[i], "age"])
            if (
                age is None or age >= max_age
            ):  # "Under 23" leaves out 23-year-olds; unknown age treated as "doesn't qualify", not benefit-of-the-doubt
                return False
        if leagues and league_arr[i] not in leagues:
            return False
        return True

    filtered = [i for i in pool if _passes(i)] if (max_age is not None or leagues) else pool
    widened = False
    if not filtered and (max_age is not None or leagues) and pool:
        filtered = pool  # loosen age and league, keep the season window
        widened = True
    if not filtered and seasons and deduped:
        filtered = deduped  # nothing recent at all: fall back to every season
        widened = True

    out = []
    for i in filtered[:limit]:
        similarity = float(sim[i])
        r = cohort.loc[labels[i]]
        out.append(
            {
                "player_id": int(r["whoscored_player_id"]),
                "name": r["player_name"],
                "team": r["team_name"],
                "league": r["league"],
                "season": r["season"],
                "position": _clean_position(r["position"]),
                "minutes": _clean_minutes(r["total_minutes"]),
                "age": _clean_age(r.get("age")),
                "similarity": round(similarity * 100, 1),
            }
        )
    return out, widened
