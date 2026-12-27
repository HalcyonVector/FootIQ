// ─────────────────────────────────────────────────────────────────────────────
// Stat card renderer — one compact vertical list of metric rows (label left,
// value+bar+percentile right), shared by every Advanced Metrics tab. Sits in
// the left column of .adv-panel-body next to that tab's chart card.
// ─────────────────────────────────────────────────────────────────────────────
const LEGEND_STOPS = [
  ["Elite 80+", 90],
  ["Above 60+", 70],
  ["Average 40+", 50],
  ["Below 20+", 30],
  ["Poor", 10],
];

function renderStatCard(cat, containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const stats = (cat.rows && cat.rows[0] && cat.rows[0].stats) || [];
  el.innerHTML = `
    <div class="adv-stat-card-title">${cat.label}</div>
    ${cat.desc ? `<div class="adv-stat-card-desc">${cat.desc}</div>` : ""}
    <div class="stat-card-rows">
      ${stats
        .map((s) => {
          const color = percentileColor(s.percentile);
          const noData = s.no_data || s.value === null;
          // How well this metric repeats from one season to the next (see core/advanced/extras.py):
          // a "noisy" flag where a single season says little, a quiet tooltip everywhere else.
          const rel = s.reliability;
          const relTip = rel
            ? rel.tier === "low"
              ? `Single-season values of this metric correlate only r = ${rel.r} with the same player's next season, so read this percentile loosely.`
              : `Repeats from season to season: ${rel.tier} (r = ${rel.r}).`
            : "";
          return `
          <div class="stat-card-row">
            <span class="scr-label"${relTip ? ` title="${relTip}"` : ""}>${s.label}${rel && rel.tier === "low" ? '<span class="scr-rel">noisy</span>' : ""}</span>
            <div class="scr-right">
              <span class="scr-val" style="--pc:${noData ? "var(--muted)" : color}">${noData ? "-" : s.value + (s.unit || "")}</span>
              <div class="scr-bar-bg"><div class="scr-bar-fill" style="width:${noData ? 0 : Math.min(s.percentile, 100)}%; background:${color}; box-shadow: 0 0 10px ${color}44;"></div></div>
            </div>
          </div>`;
        })
        .join("")}
    </div>
    <div class="stat-card-legend">
      ${LEGEND_STOPS.map(([lbl, pct]) => `<span><i class="scl-dot" style="background:${percentileColor(pct)}"></i>${lbl}</span>`).join("")}
    </div>
    ${stats.some((s) => s.reliability && s.reliability.tier === "low") ? '<div class="adv-stat-card-desc" style="margin-top:6px">"noisy": a metric that repeats only weakly from one season to the next, so one season of data gives a rough percentile only.</div>' : ""}
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// Advanced (Opta/WhoScored event-derived) stats
// ─────────────────────────────────────────────────────────────────────────────
// Who the percentiles are ranked against: every competition that season ("all", the default) or
// only the player's own competition ("league"), or the five biggest leagues together ("top5", offered to players
// who play in one of them). Changing it refetches the stats and charts.
let statScope = "all";

function syncScopeControl() {
  const box = document.getElementById("adv-scope");
  if (!box) return;
  const lg = (window.LEAGUES || []).find((l) => l.id === primaryLeague);
  const btn = document.getElementById("adv-scope-league");
  if (btn) btn.textContent = `${(lg && lg.name) || primaryLeague} only`;
  // A player outside those five leagues is not in the Top 5 pool, so there is nothing to rank them against: hide it
  const inTop5 = (window.TOP5_LEAGUES || []).includes(primaryLeague);
  const top5Btn = document.getElementById("adv-scope-top5");
  if (top5Btn) top5Btn.style.display = inTop5 ? "" : "none";
  if (statScope === "top5" && !inTop5) statScope = "all";
  box
    .querySelectorAll(".adv-scope-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.scope === statScope));
  box.style.display = "flex";
}

function wireScopeControl() {
  const box = document.getElementById("adv-scope");
  if (!box || box.dataset.wired) return;
  box.dataset.wired = "1";
  box.addEventListener("click", (e) => {
    const b = e.target.closest(".adv-scope-btn");
    if (!b || b.dataset.scope === statScope || !primaryPlayer) return;
    statScope = b.dataset.scope;
    Object.keys(_chartCache).forEach((k) => delete _chartCache[k]); // charts carry percentile stats too
    fetchAdvancedStats(primaryPlayer);
  });
}

// Returns true when the Advanced panel is showing. On a failure the spinner's place shows an error card with a
// retry (and for "no data" an empty-state note) instead of a toast that disappears.
// Each call takes a number; a response that is no longer the newest (the season, scope or player
// changed while it loaded) draws nothing and returns null, which leaves the spinner to the newer call.
let _advToken = 0;
async function fetchAdvancedStats(player, holdUntil) {
  if (!advancedSection) return true;
  const mine = ++_advToken;
  const settle = (card) => {
    chartsLoading.style.display = "block";
    card(chartsLoading);
    renderProfileScore(null);
    return false;
  };
  const retry = () => {
    chartsLoading.innerHTML = CHARTS_LOADING_HTML;
    chartsLoading.style.display = "flex";
    fetchAdvancedStats(player, holdUntil).then((ok) => {
      if (ok) chartsLoading.style.display = "none";
    });
  };
  const activeCat =
    advTabs && advTabs.querySelector(".adv-tab-btn.active")
      ? advTabs.querySelector(".adv-tab-btn.active").dataset.cat
      : null;
  try {
    const res = await fetch("/api/advanced-stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        player_id: player.id,
        league: primaryLeague,
        season: primarySeason,
        scope: statScope,
      }),
    });
    const data = await res.json();
    if (mine !== _advToken) return null;
    if (!res.ok || !data.categories || !data.categories.length) {
      if (res.status >= 500)
        return settle((h) => FootIQUI.error(h, "Could not load the advanced stats.", retry));
      return settle((h) =>
        FootIQUI.empty(
          h,
          "No advanced stats for this player-season",
          "Try another season from the Season menu above, or a player with more minutes.",
        ),
      );
    }
    renderAdvancedStats(data.categories);
    if (activeCat) {
      // a scope change keeps you on the tab you were reading
      const again = advTabs.querySelector(`.adv-tab-btn[data-cat="${activeCat}"]`);
      if (again) again.click();
    }
    wireScopeControl();
    syncScopeControl();
    renderProfileRadar(data.profile);
    renderProfileScore(data.composite);
    FootIQOverview.renderInsights(data.insights);
    if (holdUntil) await holdUntil; // reveal it after the overview has taken (or given up) its place above
    if (primaryPlayer !== player || mine !== _advToken) return null; // the user already moved on
    advancedSection.style.display = "block";
    if (_pendingTab) {
      const want = _pendingTab;
      _pendingTab = null;
      setTimeout(() => _openTabFromLink(want), 300);
    }
    return true;
  } catch {
    if (mine !== _advToken) return null;
    return settle((h) => FootIQUI.error(h, "Could not load the advanced stats.", retry));
  }
}
