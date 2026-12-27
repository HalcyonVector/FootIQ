"""
Chart specs for every Advanced Metrics tab, Combination Play and Compare.

The app used to render these server-side with matplotlib/mplsoccer into base64
PNGs. They are now plain JSON "specs" that static/js/charts/ draws as SVG in
one consistent style (theme-aware, hover tooltips, clickable legends, sharp at
any size). Dropping matplotlib also removes ~150MB of imports and a slow first
render from the 512MB free-tier server.

Spec shapes (all have "type"; most have an optional "sub" caption and "stats"
= [[label, value], ...] chips):

  pitch    {view: "full"|"half", guides: [...], layers: [{id,label,color,shape,pts,count,...}]}
           shapes: line/dash take pts [x,y,ex,ey]; dot/ring/star/x/pent take [x,y]
  bars     {items: [{label, value 0-100, color, text}]}
  hist     {counts, edges, unit, color, median, marker?}
  trend    {seasons, values}      rose   {angle, spread}
  bloom    {items: [{label, value, color}], center, center_label}
  scatter  {points, target?, xlabel, ylabel, quads}
  radar    {axes, series: [{name, color, values}]}
  grouped  {cats, series: [{name, color, values}]}
"""

from visuals.compare_specs import (
    RADAR_LABELS,
    RADAR_METRICS,
    _percentile_for,
    compare_categories,
    compare_composite,
    compare_radar,
    metric_scatter,
    profile_radar,
    quadrant_plot,
)
from visuals.decision_specs import (
    completeness_distribution,
    decision_bars,
    decision_bloom,
    final_third_scatter,
    gk_distribution,
    gk_map,
    gk_outcomes,
    linkup_map,
    pillar_bars,
)
from visuals.defending_specs import (
    defending_map,
    defending_types,
    defending_zones,
    post_recovery_map,
    post_recovery_outcomes,
    post_recovery_zones,
)
from visuals.passing_specs import forward_attempts, pass_outcomes, pass_zones, passing_map, release_times
from visuals.possession_specs import (
    HS_OFF,
    aerial_map,
    aerial_outcomes,
    aerial_phases,
    carry_distance,
    carry_map,
    carry_rose,
    half_space_map,
    half_space_percentiles,
    half_space_sides,
    holdup_map,
    holdup_outcomes,
    holdup_zones,
    takeon_map,
    tempo_balance,
    tempo_map,
    tempo_release,
)
from visuals.shooting_specs import shot_body_parts, shot_distance, shot_funnel, shot_map
from visuals.spec_parts import count_bars, hist, percentile_color, trend

__all__ = [
    "HS_OFF",
    "RADAR_LABELS",
    "RADAR_METRICS",
    "_percentile_for",
    "aerial_map",
    "aerial_outcomes",
    "aerial_phases",
    "carry_distance",
    "carry_map",
    "carry_rose",
    "compare_categories",
    "compare_composite",
    "compare_radar",
    "completeness_distribution",
    "count_bars",
    "decision_bars",
    "decision_bloom",
    "defending_map",
    "defending_types",
    "defending_zones",
    "final_third_scatter",
    "forward_attempts",
    "gk_distribution",
    "gk_map",
    "gk_outcomes",
    "half_space_map",
    "half_space_percentiles",
    "half_space_sides",
    "hist",
    "holdup_map",
    "holdup_outcomes",
    "holdup_zones",
    "linkup_map",
    "metric_scatter",
    "pass_outcomes",
    "pass_zones",
    "passing_map",
    "percentile_color",
    "pillar_bars",
    "post_recovery_map",
    "post_recovery_outcomes",
    "post_recovery_zones",
    "profile_radar",
    "quadrant_plot",
    "release_times",
    "shot_body_parts",
    "shot_distance",
    "shot_funnel",
    "shot_map",
    "takeon_map",
    "tempo_balance",
    "tempo_map",
    "tempo_release",
    "trend",
]


# ─────────────────────────────────────────────────────────────────────────────
# Compare
# ─────────────────────────────────────────────────────────────────────────────
