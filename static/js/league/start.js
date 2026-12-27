/* ─────────────────────────────────────────────────────────────────────────────
   League table page (/league) and team page (/team). Both are drawn client-side
   from /api/league-table and /api/team (built from the per-match rows).
   ───────────────────────────────────────────────────────────────────────────── */
(() => {
  const { $, initLeague, initTeam } = FootIQLeagueParts;

  if ($("lg-section")) initLeague();
  else if ($("tm-body")) initTeam();
})();
