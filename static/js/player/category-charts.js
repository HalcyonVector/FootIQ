// Categories whose chart grid is wired up and ready to lazy-load on tab
// activation via /api/category-chart. "linkup" has its own endpoints/flow,
// handled separately.
const CHART_CATEGORIES = new Set([
  "passing",
  "shooting",
  "carrying",
  "aerial",
  "holdup",
  "half_spaces",
  "tempo",
  "defending",
  "post_recovery",
  "goalkeeping",
  "decision_making",
  "final_third",
]);

// category -> filter control config (radio = pick one, checkbox = pick many).
// Omitted from this map = no filter row for that category.
const CHART_FILTERS = {
  passing: {
    type: "radio",
    default: "progressive",
    options: [
      ["progressive", "Progressive & into box"],
      ["all", "All passes"],
    ],
  },
  aerial: {
    type: "checkbox",
    default: ["open_play", "set_piece"],
    options: [
      ["open_play", "Open play"],
      ["set_piece", "Set piece"],
    ],
  },
  half_spaces: {
    type: "radio",
    default: "offensive",
    options: [
      ["offensive", "Offensive"],
      ["defensive", "Defensive"],
      ["both", "Both"],
    ],
  },
  carrying: {
    type: "checkbox",
    default: ["prog_pass", "takeon_won", "takeon_lost"],
    options: [
      ["prog_pass", "Prog. pass after"],
      ["takeon_won", "Take-on won after"],
      ["takeon_lost", "Take-on lost after"],
    ],
  },
  holdup: {
    type: "radio",
    default: "final",
    options: [
      ["final", "Final third"],
      ["middle", "Middle third"],
      ["whole", "Whole pitch"],
    ],
  },
};

const _chartCache = {}; // _chartKey(...) -> {charts:[...]}

// The cache key carries the player, competition, season and ranking scope, not just the tab and
// filter. With only "${catKey}:${filterStr}" a season switch or a new player reused the charts of
// whoever was opened before (a 4-pass map on a player with 1,037 passes), and a slow response for
// the previous player could land in the cache under the new one's key.
function _chartContext() {
  return primaryPlayer ? `${primaryPlayer.id}|${primaryLeague}|${primarySeason}|${statScope}` : "";
}
function _chartKey(catKey, filterStr, ctx = _chartContext()) {
  return `${ctx}|${catKey}:${filterStr}`;
}
const _chartFilterState = {}; // catKey -> current filter value (string for radio, array for checkbox)

// Tab-order prefetch: chart generation is real server-side work (matplotlib
// rendering, especially slow on Render's free-tier CPU), so switching to a
// tab you haven't opened yet always pays full cost once. After a tab has
// been sitting open for a couple seconds (a proxy for "the user is reading
// this one, not about to immediately click through"), quietly fetch the
// NEXT tab in order in the background so a click that follows a normal
// reading pause lands on a warm cache instead of waiting again. Only ever
// one prefetch in flight and only ever the very next tab — the backend here
// is a single worker (see render.yaml), so firing several requests at once
// would just queue behind each other and could make a real click wait
// BEHIND a prefetch instead of ahead of it.
let _categoryOrder = [];
let _prefetchTimer = null;
const PREFETCH_DELAY_MS = 2500;

function _cancelPrefetch() {
  if (_prefetchTimer) {
    clearTimeout(_prefetchTimer);
    _prefetchTimer = null;
  }
}

function _scheduleNextTabPrefetch(catKey) {
  _cancelPrefetch();
  const idx = _categoryOrder.indexOf(catKey);
  if (idx === -1) return;
  const next = _categoryOrder.slice(idx + 1).find((k) => k !== "linkup" && CHART_CATEGORIES.has(k));
  if (!next) return;
  _prefetchTimer = setTimeout(() => _prefetchCategoryChart(next), PREFETCH_DELAY_MS);
}

// Shared by loadCategoryChart() (renders on arrival) and _prefetchCategoryChart()
// (fills _chartCache silently) — routing BOTH through one in-flight registry
// closes a real race the first version of this prefetch had: firing the
// "passing" prefetch in parallel with advanced-stats meant loadCategoryChart
// could run before that prefetch's response landed, see an empty cache, and
// fire its OWN identical request — two concurrent requests for the same
// chart, which on a single-worker backend (render.yaml) makes the SECOND
// one queue behind the first instead of the two ever running usefully in
// parallel. Concurrent callers for the same (catKey, filterStr) now share
// one underlying fetch instead of duplicating it.
const _chartFetchesInFlight = {}; // cacheKey -> Promise<data|null>

function _fetchCategoryChartData(catKey, filterStr) {
  const cacheKey = _chartKey(catKey, filterStr);
  if (_chartCache[cacheKey]) return Promise.resolve(_chartCache[cacheKey]);
  if (_chartFetchesInFlight[cacheKey]) return _chartFetchesInFlight[cacheKey];

  const promise = (async () => {
    try {
      const res = await fetch("/api/category-chart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player_id: primaryPlayer.id,
          league: primaryLeague,
          season: primarySeason,
          category: catKey,
          filter: filterStr,
          scope: statScope,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.charts) return null;
      _chartCache[cacheKey] = data;
      return data;
    } catch {
      return null;
    } finally {
      delete _chartFetchesInFlight[cacheKey];
    }
  })();
  _chartFetchesInFlight[cacheKey] = promise;
  return promise;
}

async function _prefetchCategoryChart(catKey) {
  if (!primaryPlayer) return;
  const cfg = CHART_FILTERS[catKey];
  const filterVal =
    _chartFilterState[catKey] !== undefined ? _chartFilterState[catKey] : cfg ? cfg.default : null;
  const filterStr = Array.isArray(filterVal) ? filterVal.join(",") : filterVal || "";
  await _fetchCategoryChartData(catKey, filterStr); // result unused here — this call is only for its _chartCache side effect
}

function renderAdvancedStats(categories) {
  _categoryOrder = categories.map((c) => c.key);
  advTabs.innerHTML = categories
    .map(
      (cat, i) =>
        `<button class="adv-tab-btn${i === 0 ? " active" : ""}" data-cat="${cat.key}">${cat.label}</button>`,
    )
    .join("");
  // On a phone the 12 tabs do not fit in a row, so the same choice is offered as a native picker;
  // it just clicks the matching tab, so both stay in step.
  const tabSelect = document.getElementById("adv-tab-select");
  if (tabSelect) {
    tabSelect.innerHTML = categories
      .map((cat) => `<option value="${cat.key}">${cat.label}</option>`)
      .join("");
    tabSelect.onchange = () => {
      const b = advTabs.querySelector(`.adv-tab-btn[data-cat="${tabSelect.value}"]`);
      if (b) b.click();
    };
  }

  advPanels.innerHTML = categories
    .map(
      (cat, i) => `
    <div class="adv-panel" data-cat="${cat.key}" id="adv-panel-${cat.key}" style="display:${i === 0 ? "block" : "none"}">
      <div class="adv-panel-body">
        <div class="adv-stat-card" id="adv-stat-${cat.key}"></div>
        <div class="adv-chart-card" id="adv-chart-${cat.key}"></div>
      </div>
    </div>
  `,
    )
    .join("");

  categories.forEach((cat) => {
    if (cat.key === "linkup") {
      renderLinkupStatCard(cat, `adv-stat-${cat.key}`);
      document.getElementById(`adv-chart-${cat.key}`).innerHTML = `
        <div id="linkup-stats-row" class="profile-season-stats" style="margin-bottom:10px"></div>
        <div class="linkup-chart-wrap">
          <div class="mini-spinner" id="linkup-chart-spinner" style="display:none"></div>
          <div id="linkup-chart" class="linkup-chart"></div>
        </div>
      `;
    } else {
      renderStatCard(cat, `adv-stat-${cat.key}`);
      const chartEl = document.getElementById(`adv-chart-${cat.key}`);
      if (chartEl && CHART_CATEGORIES.has(cat.key)) {
        chartEl.innerHTML = renderChartCardShell(cat.key);
      }
    }
  });

  advTabs.querySelectorAll(".adv-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      _cancelPrefetch(); // a real click always wins over a queued background prefetch
      advTabs.querySelectorAll(".adv-tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (tabSelect) tabSelect.value = btn.dataset.cat;
      // The strip scrolls horizontally instead of wrapping now, so a tab
      // near either edge can be half-cut-off when clicked — bring it fully
      // into view within the strip itself (not the whole page).
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      advPanels.querySelectorAll(".adv-panel").forEach((p) => {
        p.style.display = p.dataset.cat === btn.dataset.cat ? "block" : "none";
      });
      activateTab(btn.dataset.cat);
    });
  });

  if (categories.length) activateTab(categories[0].key);
}

// Fires when a tab becomes active — lazily loads that category's chart
// (never blocks the stat card, which is already rendered by this point).
function activateTab(catKey) {
  if (catKey === "linkup") {
    loadLinkupTab();
  } else if (CHART_CATEGORIES.has(catKey)) {
    wireChartFilterControls(catKey);
    loadCategoryChart(catKey);
  }
  _scheduleNextTabPrefetch(catKey);
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-category charts (/api/category-chart) — lazy per-tab, spinner while
// pending, client-side cached per (category, filter) so revisits are instant.
// Each tab renders a GRID of 2-4 titled chart cards (an arbitrary-length
// [{key,title,image}] list from the backend), not a fixed 1-or-2 slot layout.
// ─────────────────────────────────────────────────────────────────────────────

// Categories whose /api/category-chart response includes a `stats` dict —
// rendered as an HTML chip row (stays legible at any width, unlike counts
// baked into a chart image that gets squeezed into a half-width slot).
const CHART_STATS_CATEGORIES = new Set(["carrying"]);

function _chartGridSpinner() {
  return `<div class="adv-chart-tile" style="grid-column:1/-1"><div class="adv-chart-tile-body"><div class="mini-spinner"></div></div></div>`;
}

function renderChartCardShell(catKey) {
  const cfg = CHART_FILTERS[catKey];
  const filterHtml = cfg
    ? `
    <div class="adv-chart-filter" id="adv-chart-filter-${catKey}">
      ${cfg.options
        .map(([val, label]) => {
          const active = cfg.type === "radio" ? val === cfg.default : cfg.default.includes(val);
          return `<button type="button" class="adv-chart-filter-btn${active ? " active" : ""}" data-val="${val}">${label}</button>`;
        })
        .join("")}
    </div>`
    : "";
  const statsRowHtml = CHART_STATS_CATEGORIES.has(catKey)
    ? `<div class="profile-season-stats" id="adv-chart-stats-${catKey}" style="margin-bottom:10px"></div>`
    : "";
  return `${filterHtml}${statsRowHtml}<div class="adv-chart-grid" id="adv-chart-grid-${catKey}">${_chartGridSpinner()}</div>`;
}

function wireChartFilterControls(catKey) {
  const el = document.getElementById(`adv-chart-filter-${catKey}`);
  if (!el || el.dataset.wired) return;
  el.dataset.wired = "1";
  const cfg = CHART_FILTERS[catKey];
  el.querySelectorAll(".adv-chart-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (cfg.type === "radio") {
        el.querySelectorAll(".adv-chart-filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _chartFilterState[catKey] = btn.dataset.val;
      } else {
        btn.classList.toggle("active");
        _chartFilterState[catKey] = [...el.querySelectorAll(".adv-chart-filter-btn.active")].map(
          (b) => b.dataset.val,
        );
      }
      loadCategoryChart(catKey, true);
    });
  });
}

async function loadCategoryChart(catKey, forceReload = false) {
  if (!primaryPlayer) return;
  const cfg = CHART_FILTERS[catKey];
  if (_chartFilterState[catKey] === undefined) {
    _chartFilterState[catKey] = cfg ? cfg.default : null;
  }
  const filterVal = _chartFilterState[catKey];
  const filterStr = Array.isArray(filterVal) ? filterVal.join(",") : filterVal || "";
  const ctx = _chartContext();
  const cacheKey = _chartKey(catKey, filterStr, ctx);

  if (!forceReload && _chartCache[cacheKey]) {
    renderChartImages(catKey, _chartCache[cacheKey]);
    return;
  }
  if (forceReload) delete _chartCache[cacheKey]; // a filter change revisiting an old value should still re-render, not silently reuse it

  const grid = document.getElementById(`adv-chart-grid-${catKey}`);
  if (grid) grid.innerHTML = _chartGridSpinner();

  const data = await _fetchCategoryChartData(catKey, filterStr);
  if (ctx !== _chartContext()) return; // the player, season or scope changed while this was loading
  if (!data) {
    renderChartError(catKey);
    return;
  }
  renderChartImages(catKey, data);
}

function renderChartImages(catKey, data) {
  const grid = document.getElementById(`adv-chart-grid-${catKey}`);
  if (grid) FootIQCharts.renderTiles(grid, data.charts);
  if (data.stats && catKey === "carrying") {
    const s = data.stats;
    const statsRow = document.getElementById(`adv-chart-stats-${catKey}`);
    if (statsRow)
      statsRow.innerHTML = `
      <span class="profile-stat-chip goal-chip">Prog. Carries: ${s.prog_carries}</span>
      <span class="profile-stat-chip card-y-chip">Prog. pass after: ${s.prog_pass_after}</span>
      <span class="profile-stat-chip assist-chip">Take-on won after: ${s.takeon_won_after}</span>
      <span class="profile-stat-chip apps-chip">Take-on lost after: ${s.takeon_lost_after}</span>
      <span class="profile-stat-chip">Angle Bias: ${s.abi >= 0 ? "+" : ""}${s.abi} (${s.abi_label})</span>
    `;
  }
}

function renderChartError(catKey) {
  const grid = document.getElementById(`adv-chart-grid-${catKey}`);
  if (grid)
    grid.innerHTML = `<div class="adv-chart-tile" style="grid-column:1/-1"><div class="adv-chart-tile-body" style="color:var(--muted);font-size:12px">No chart data for this player/season.</div></div>`;
}
