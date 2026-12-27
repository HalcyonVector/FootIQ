/**
 * FootIQ — Event-level football analytics
 *
 * Flow: search → player header → Advanced Metrics tabs + Combination Play.
 * Everything is built from parsed match-event data (core/advanced/).
 */

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
let primaryPlayer = null; // {id, name, team, league, season, position, minutes}
let primaryLeague = "Premier League";
let primarySeason = window.DEFAULT_SEASON || (window.SEASONS && window.SEASONS[0]) || "2024-25";

// ─────────────────────────────────────────────────────────────────────────────
// DOM refs
// ─────────────────────────────────────────────────────────────────────────────
const toast = document.getElementById("toast");
const profileSection = document.getElementById("profile-section");
const chartsLoading = document.getElementById("charts-loading");
const advancedSection = document.getElementById("advanced-section");
const CHARTS_LOADING_HTML = chartsLoading ? chartsLoading.innerHTML : "";
const advTabs = document.getElementById("adv-tabs");
const advPanels = document.getElementById("adv-panels");

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────────────────────
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 4500);
}

function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

function percentileColor(pct) {
  const stops = [
    [0, [216, 99, 92]],
    [25, [217, 138, 84]],
    [50, [217, 174, 76]],
    [75, [79, 178, 134]],
    [100, [95, 152, 217]],
  ];
  pct = Math.max(0, Math.min(100, pct));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i],
      [t1, c1] = stops[i + 1];
    if (pct >= t0 && pct <= t1) {
      const a = (pct - t0) / (t1 - t0);
      const r = Math.round(c0[0] + a * (c1[0] - c0[0]));
      const g = Math.round(c0[1] + a * (c1[1] - c0[1]));
      const b = Math.round(c0[2] + a * (c1[2] - c0[2]));
      return `rgb(${r},${g},${b})`;
    }
  }
  return "#5f98d9";
}

// ─────────────────────────────────────────────────────────────────────────────
// Build & wire the main league dropdown
// ─────────────────────────────────────────────────────────────────────────────
function initMainDropdown() {
  const dd = document.getElementById("dd-main");
  const ddSel = document.getElementById("dd-sel-main");
  const ddMenu = document.getElementById("dd-menu-main");
  const lgInput = document.getElementById("main-league");

  ddMenu.innerHTML = window.LEAGUES.map(
    (lg) => `
    <div class="dd-item ${lg.id === "Premier League" ? "active" : ""}"
         data-value="${lg.id}" data-logo="${lg.logo}" data-name="${lg.name}">
      <img src="${lg.logo}" alt="" style="width:20px;height:20px;object-fit:contain;margin-right:8px;" />
      <span>${lg.name}</span>
    </div>
  `,
  ).join("");

  ddSel.addEventListener("click", (e) => {
    e.stopPropagation();
    dd.classList.toggle("open");
  });

  ddMenu.querySelectorAll(".dd-item").forEach((item) => {
    item.addEventListener("click", () => {
      primaryLeague = item.dataset.value;
      ddSel.innerHTML = `<img src="${item.dataset.logo}" alt="" style="width:20px;height:20px;object-fit:contain;margin-right:8px;" /><span class="dd-name">${item.dataset.name}</span><span class="dd-arrow">▾</span>`;
      dd.classList.remove("open");
      ddMenu.querySelectorAll(".dd-item").forEach((i) => i.classList.remove("active"));
      item.classList.add("active");
      lgInput.value = primaryLeague;
      if (primaryPlayer) resetPrimaryPlayer();
    });
  });

  wireMenuKeys(dd, ddSel, ddMenu, "League");

  document.getElementById("main-season")?.addEventListener("change", (e) => {
    primarySeason = e.target.value;
    if (primaryPlayer) resetPrimaryPlayer();
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Main search
// ─────────────────────────────────────────────────────────────────────────────
function initMainSearch() {
  const searchEl = document.getElementById("main-search");
  const resultsEl = document.getElementById("main-results");

  let searchSeq = 0; // answers can arrive out of order: only the newest query may fill the list
  const doSearch = debounce(async (isGlobal = false) => {
    const seq = ++searchSeq;
    const q = searchEl.value.trim();
    if (q.length < 2) {
      resultsEl.innerHTML = "";
      resultsEl.classList.remove("active");
      return;
    }
    try {
      const url = `/api/search?name=${encodeURIComponent(q)}&league=${primaryLeague}&season=${primarySeason}${isGlobal === true ? "&all_leagues=1" : ""}`;
      const res = await fetch(url);
      const data = await res.json();
      if (seq !== searchSeq) return;
      if (data.error) {
        showToast(data.error);
        return;
      }
      if (!data.length && !isGlobal) {
        return doSearch(true);
      } else if (!data.length) {
        resultsEl.innerHTML = `<div class="result-item" style="color:var(--muted);justify-content:center">No players found</div>`;
        resultsEl.classList.add("active");
        return;
      }
      resultsEl.innerHTML = data
        .map(
          (p) => `
        <div class="result-item" data-id="${p.id}" data-player='${JSON.stringify(p).replace(/'/g, "&#39;")}'>
          <div class="result-item-icon">${p.name.charAt(0).toUpperCase()}</div>
          <div>
            <div class="result-name">${p.name}</div>
            <div class="result-meta">${[p.team, p.league, p.position].filter(Boolean).join(", ")}</div>
          </div>
        </div>
      `,
        )
        .join("");
      resultsEl.classList.add("active");
    } catch {
      showToast("Search failed.");
    }
  }, 380);

  searchEl.addEventListener("input", doSearch);
  wireSearchKeys(searchEl, resultsEl);

  resultsEl.addEventListener("click", (e) => {
    const item = e.target.closest(".result-item[data-id]");
    if (!item) return;
    selectPrimaryPlayer(JSON.parse(item.dataset.player));
    resultsEl.classList.remove("active");
    searchEl.value = "";
  });
}

// A cross-league search (the "no results in the selected league, fall back
// to searching every league" path in doSearch above) can return a player
// whose real league/season differs from whatever the dropdowns still show —
// e.g. searching "Bellingham" while the League dropdown is stuck on
// "Premier League" finds him via the global fallback with league="La Liga".
// Every downstream fetch (advanced-stats, category-chart, linkup) queries
// using the primaryLeague/primarySeason globals, NOT the found player's own
// league/season, so leaving them stale meant those requests silently looked
// up the WRONG league and came back empty ("No advanced stats found") even
// though the player genuinely has data. Sync the globals AND the visible
// dropdowns to match whichever player was actually selected.
function _syncPrimaryFilters(player) {
  if (player.league && player.league !== primaryLeague) {
    primaryLeague = player.league;
    const lgItem = [...document.querySelectorAll("#dd-menu-main .dd-item")].find(
      (i) => i.dataset.value === player.league,
    );
    if (lgItem) {
      document.getElementById("dd-sel-main").innerHTML =
        `<img src="${lgItem.dataset.logo}" alt="" style="width:20px;height:20px;object-fit:contain;margin-right:8px;" /><span class="dd-name">${lgItem.dataset.name}</span><span class="dd-arrow">▾</span>`;
      document
        .querySelectorAll("#dd-menu-main .dd-item")
        .forEach((i) => i.classList.remove("active"));
      lgItem.classList.add("active");
    }
    const lgInput = document.getElementById("main-league");
    if (lgInput) lgInput.value = primaryLeague;
  }
  if (player.season && player.season !== primarySeason) {
    primarySeason = player.season;
    const seasonSel = document.getElementById("main-season");
    if (seasonSel) seasonSel.value = primarySeason;
  }
}

// Native `scrollTo({behavior:"smooth"})` has no controllable duration —
// browsers are free to implement it however fast they like, and in
// practice it can look almost like a snap/jump rather than a scroll,
// especially right after a tap when the user hasn't "followed" the motion
// yet the way they do with a scroll gesture they drove themselves. Rolling
// a manual rAF version so the pace is deliberate and explicit instead of
// whatever the browser happens to pick.
function smoothScrollTo(targetY, duration = 900) {
  const startY = window.scrollY;
  const diff = targetY - startY;
  if (Math.abs(diff) < 1) return;
  const startTime = performance.now();
  function step(now) {
    const t = Math.min((now - startTime) / duration, 1);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // easeInOutCubic
    window.scrollTo(0, startY + diff * eased);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ─────────────────────────────────────────────────────────────────────────────
// Select primary player → fetch Advanced Metrics + Combination Play
// ─────────────────────────────────────────────────────────────────────────────
// ── Links that open a tab, and the players you opened recently ──────────────
// /player?...&tab=passing opens that tab once the stats are in (the home page's example cards);
// tab=similar scrolls down to the similar players instead.
let _pendingTab = new URLSearchParams(location.search).get("tab");

function _openTabFromLink(want) {
  if (want === "similar") {
    advancedSection.scrollIntoView({ behavior: "smooth", block: "end" }); // the similar players load once this is in view
    let tries = 0;
    const wait = setInterval(() => {
      const sim = document.getElementById("similar-section");
      if (sim && sim.style.display === "block") {
        clearInterval(wait);
        sim.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (++tries > 60) clearInterval(wait);
    }, 250);
    return;
  }
  const btn = advTabs && advTabs.querySelector(`.adv-tab-btn[data-cat="${want}"]`);
  if (!btn) return;
  btn.click();
  advancedSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

const RECENT_KEY = "footiq.recent",
  RECENT_MAX = 6;

function _rememberPlayer(p) {
  // kept in this browser only (localStorage): nothing is sent anywhere
  try {
    const keep = { id: p.id, name: p.name, team: p.team, league: p.league, season: p.season };
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter(
      (x) => x.id !== keep.id,
    );
    localStorage.setItem(RECENT_KEY, JSON.stringify([keep, ...list].slice(0, RECENT_MAX)));
  } catch {
    /* storage blocked: no recent list */
  }
}

function _renderRecent() {
  const box = document.getElementById("search-hints");
  if (!box) return;
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return;
  }
  if (!list.length) return; // a first visit keeps the example names
  const esc = (t) =>
    String(t ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  box.innerHTML =
    `<span>Recent:</span>` +
    list
      .map(
        (p) =>
          `<a class="hint-btn hint-recent" title="${esc(p.team)} · ${esc(p.league)} ${esc(p.season)}"
        href="/player?player_id=${encodeURIComponent(p.id)}&league=${encodeURIComponent(p.league)}&season=${encodeURIComponent(p.season)}">${esc(p.name)}</a>`,
      )
      .join("");
}

async function selectPrimaryPlayer(player, { scroll = true } = {}) {
  primaryPlayer = player;
  _rememberPlayer(player);
  _syncPrimaryFilters(player);
  resetLinkupState();
  _writeShareUrl(player);

  profileSection.style.display = "block";
  showFinderHome(false);
  renderProfileHeader(player);
  loadSeasonSwitcher(player);

  chartsLoading.innerHTML = CHARTS_LOADING_HTML; // restore the spinner (a failed load may have swapped in an error card)
  chartsLoading.style.display = "flex";
  advancedSection.style.display = "none";

  // Scroll down to the profile section IMMEDIATELY — before advanced-stats
  // or any chart has loaded, not after. A click that doesn't visibly do
  // ANYTHING until a slow request resolves (this backend runs on a free
  // tier that can take several seconds, especially right after a period of
  // inactivity) reads as "the page is broken," not "it's loading." The
  // photo/name header (rendered just above) and the chartsLoading spinner
  // are both already on screen the instant this fires, so there's always
  // something real to scroll to and look at while the rest loads in.
  if (scroll)
    setTimeout(() => {
      const navH = document.querySelector(".navbar")?.offsetHeight || 70;
      const top = profileSection.getBoundingClientRect().top + window.scrollY - navH - 16;
      smoothScrollTo(top, 900);
    }, 50);

  // "passing" is always the first Advanced Metrics tab shown, for every
  // player regardless of position (CATEGORY_ORDER + GK gating both put/keep
  // it first) — start generating it now, in PARALLEL with advanced-stats,
  // instead of waiting for advanced-stats to resolve and only then finding
  // out (via activateTab, once the tab DOM exists) that a chart needs
  // fetching too. Same _chartCache the tab-switch prefetch already uses, so
  // by the time activateTab("passing") runs it's usually already warm.
  _prefetchCategoryChart("passing");

  // Overview (stat line, form, shot map, heatmaps, career) loads in parallel
  // and shows itself when ready; it hides silently if no overview data exists.
  const overviewSettled = FootIQOverview.load(player, primaryLeague, primarySeason);
  FootIQSimilar.load(player, primaryLeague, primarySeason); // lazy: fetches once the Advanced block scrolls into view

  // Stats are precomputed (fast parquet lookup) — reveal them immediately.
  // Charts (Combination Play now, per-category charts later) load lazily
  // per-tab from activateTab(), so a slow chart never blocks the page.
  if (await fetchAdvancedStats(player, overviewSettled)) chartsLoading.style.display = "none";
}

// Shareable link: the same ?player_id=&league=&season= params Explore's
// "View Profile" links already use, kept in the address bar so copying the
// URL reopens exactly this player-season.
function _shareUrl(player) {
  const p = new URLSearchParams({
    player_id: player.id,
    league: player.league || primaryLeague,
    season: player.season || primarySeason,
  });
  return `${location.origin}${location.pathname}?${p}`;
}
function _writeShareUrl(player) {
  try {
    history.replaceState(null, "", _shareUrl(player));
  } catch {
    /* non-fatal */
  }
}

// Season switcher: every league/season this player has data for. Picking one
// reloads the profile in place (no scroll jump, no need to re-search).
async function loadSeasonSwitcher(player) {
  const slot = document.getElementById("season-switch-slot");
  if (!slot) return;
  try {
    const res = await fetch(
      `/api/player?id=${player.id}&league=${encodeURIComponent(player.league)}&season=${encodeURIComponent(player.season)}`,
    );
    const data = await res.json();
    if (!res.ok || primaryPlayer !== player) return; // stale: user already moved on

    // "Limited sample" is decided server-side relative to the minutes the
    // team actually played in this competition (a flat minutes floor would
    // wrongly flag a regular in a short competition like the Europa League).
    const row = document.getElementById("season-stats-row");
    if (row && data.sample && data.sample.limited && !row.querySelector(".warn-chip")) {
      const chip = document.createElement("span");
      chip.className = "profile-stat-chip warn-chip";
      chip.textContent = "Limited sample";
      chip.title = data.sample.note;
      row.appendChild(chip);
    }

    if (row && data.sample && data.sample.missing_note && !row.querySelector(".missing-chip")) {
      const chip = document.createElement("span");
      chip.className = "profile-stat-chip warn-chip missing-chip";
      chip.textContent = "Missing matches";
      chip.title = data.sample.missing_note;
      row.appendChild(chip);
    }

    if (row && data.sample && data.sample.early_season && !row.querySelector(".early-chip")) {
      const chip = document.createElement("span");
      chip.className = "profile-stat-chip warn-chip early-chip";
      chip.textContent = "Early season";
      chip.title = data.sample.early_note;
      row.appendChild(chip);
    }

    const seasons = data.seasons || [];
    if (seasons.length < 2) {
      slot.innerHTML = "";
      return;
    }
    const cur = `${player.league}|${player.season}`;
    slot.innerHTML = `
      <label class="season-switch">
        <span>Season</span>
        <select id="season-switch-select" aria-label="Switch season">
          ${seasons
            .map((s) => {
              const v = `${s.league}|${s.season}`;
              return `<option value="${v}" ${v === cur ? "selected" : ""}>${s.season} · ${s.league} · ${s.team} (${s.minutes.toLocaleString()} min)</option>`;
            })
            .join("")}
        </select>
      </label>`;
    document.getElementById("season-switch-select").addEventListener("change", async (e) => {
      const want = e.target.value;
      const [league, season] = want.split("|");
      try {
        const r = await fetch(
          `/api/player?id=${player.id}&league=${encodeURIComponent(league)}&season=${encodeURIComponent(season)}`,
        );
        const d = await r.json();
        if (e.target.value !== want || primaryPlayer !== player) return; // a later choice, or another player, came first
        if (d.player) selectPrimaryPlayer(d.player, { scroll: false });
      } catch {
        showToast("Could not switch season.");
      }
    });
  } catch {
    slot.innerHTML = "";
  }
}

function resetPrimaryPlayer() {
  primaryPlayer = null;
  try {
    history.replaceState(null, "", location.pathname);
  } catch {
    /* non-fatal */
  }
  FootIQOverview.reset();
  FootIQSimilar.reset();
  profileSection.style.display = "none";
  showFinderHome(true);
}

function _initialsAvatar(name, size = 80) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const colors = ["#d0718a", "#e59bac", "#a8405a", "#d0718a", "#e59bac", "#a8405a"];
  const color = colors[name.charCodeAt(0) % colors.length];
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'><circle cx='${size / 2}' cy='${size / 2}' r='${size / 2}' fill='${color}22'/><circle cx='${size / 2}' cy='${size / 2}' r='${size / 2 - 1}' fill='none' stroke='${color}' stroke-width='1.5'/><text x='${size / 2}' y='${size / 2 + size * 0.15}' text-anchor='middle' font-family='system-ui,sans-serif' font-size='${size * 0.3}' font-weight='700' fill='${color}'>${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function renderProfileHeader(player) {
  const initialSrc = player.photo || _initialsAvatar(player.name);
  document.getElementById("profile-header").innerHTML = `
    <img class="profile-photo"
         src="${initialSrc}"
         onerror="this.src='${_initialsAvatar(player.name)}'"
         alt="${player.name}" />
    <div class="profile-info">
      <div class="profile-name">${player.name}</div>
      <div class="profile-sub">${player.position}</div>
      <div class="profile-team">
        ${
          player.team
            ? `<a class="team-link" href="/team?${new URLSearchParams({ league: player.league || primaryLeague, season: player.season || primarySeason, team: player.team })}" title="Results, squad and table position">${player.team}</a>`
            : "<span></span>"
        }
        ${player.league ? `<span style="color:var(--muted)">&middot; ${player.league}</span>` : ""}
      </div>
      <div class="profile-season-stats" id="season-stats-row">
        <span class="profile-stat-chip apps-chip">${player.minutes || "–"} min &middot; ${player.season || primarySeason}</span>
      </div>
      <div class="profile-actions">
        <span id="season-switch-slot"></span>
      </div>
    </div>
    <div class="score-placeholder-pulse" id="profile-score-slot"></div>
  `;
  applyWikiImage(player.name, player.team, document.querySelector(".profile-photo"));
}

// Composite Rating box on the right of the header (same number Compare
// shows) — arrives with /api/advanced-stats, so it replaces the pulsing
// placeholder renderProfileHeader() put there rather than blocking the
// header on it.
function renderProfileRadar(spec) {
  const box = document.getElementById("adv-profile"),
    host = document.getElementById("adv-profile-chart");
  if (!box || !host) return;
  if (!spec || typeof FootIQCharts === "undefined") {
    box.style.display = "none";
    return;
  }
  FootIQCharts.render(host, spec);
  box.style.display = "block";
}

function renderProfileScore(composite) {
  const slot = document.getElementById("profile-score-slot");
  if (!slot) return;
  const score =
    composite && composite.score !== null && composite.score !== undefined ? composite.score : null;
  if (score === null) {
    slot.remove();
    return;
  }
  slot.outerHTML = `
    <div class="profile-score" id="profile-score-slot" title="Composite rating: a position-weighted blend of this player's category percentiles. It measures style and involvement as much as quality, and tracks WhoScored's average match rating only moderately (rank correlation about 0.7 for attackers, 0.5 for midfielders and defenders, 0.4 for goalkeepers).">
      <div class="score-num">${score}</div>
      <div class="score-lbl">Rating</div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// Client-side Wikipedia image fetcher (async, non-blocking)
// ─────────────────────────────────────────────────────────────────────────────
const _wikiImgCache = {};

async function fetchWikiImage(name, team = "") {
  const cacheKey = `${name}_${team}`;
  if (_wikiImgCache[cacheKey] !== undefined) return _wikiImgCache[cacheKey];
  try {
    const url = `/api/player-image?name=${encodeURIComponent(name)}${team ? `&team=${encodeURIComponent(team)}` : ""}`;
    const r = await fetch(url);
    if (r.ok) {
      const d = await r.json();
      _wikiImgCache[cacheKey] = d.url || "";
      return _wikiImgCache[cacheKey];
    }
  } catch {}
  _wikiImgCache[cacheKey] = "";
  return "";
}

async function applyWikiImage(name, team, ...imgEls) {
  const url = await fetchWikiImage(name, team);
  if (url) {
    imgEls.forEach((el) => {
      if (el) el.src = url;
    });
  } else {
    const dataUrl = _initialsAvatar(name, 80);
    imgEls.forEach((el) => {
      if (el) el.src = dataUrl;
    });
  }
}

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

// ─────────────────────────────────────────────────────────────────────────────
// Combination Play (pairwise pass network) — now a normal tab. Left side is
// a "most-found teammates" table + dropdown selector; right side is the
// chart for whichever teammate is selected, loaded lazily per selection.
// ─────────────────────────────────────────────────────────────────────────────
let linkupTeammates = null; // null = not fetched yet; [] = fetched, no data
let linkupLoading = false;
let linkupPasserId = null;
let linkupActiveTeammateId = null;
let _linkupDetailCache = {}; // teammateId -> {stats, chart}

// Bumped on every player or season change, so a link-up response for the previous one is dropped
// instead of filling the new player's table and cache.
let _linkupGen = 0;

function resetLinkupState() {
  _linkupGen++;
  linkupTeammates = null;
  linkupLoading = false;
  linkupPasserId = null;
  linkupActiveTeammateId = null;
  _linkupDetailCache = {};
}

function renderLinkupStatCard(cat, containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = `
    <div class="adv-stat-card-title">${cat.label}</div>
    <div class="adv-stat-card-desc">${cat.desc || "Pick a teammate to see what they do with the ball after receiving it from this player."}</div>
    <div class="linkup-select-label" style="font-weight:700;color:var(--text);font-size:12px;margin-top:2px">Most-found teammates</div>
    <table class="linkup-table"><thead><tr><th>Receiver</th><th>Passes</th></tr></thead><tbody id="linkup-table-body"><tr><td colspan="2" style="color:var(--muted)">Loading…</td></tr></tbody></table>
    <div class="linkup-select-label">Show what a teammate does after receiving</div>
    <select class="linkup-select" id="linkup-select"></select>
  `;
  document
    .getElementById("linkup-select")
    .addEventListener("change", (e) => selectLinkupTeammate(e.target.value));
}

async function loadLinkupTab() {
  if (linkupTeammates !== null || linkupLoading || !primaryPlayer) return;
  linkupLoading = true;
  const gen = _linkupGen;
  const body = document.getElementById("linkup-table-body");
  try {
    const res = await fetch("/api/linkup-teammates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        player_id: primaryPlayer.id,
        league: primaryLeague,
        season: primarySeason,
      }),
    });
    const data = await res.json();
    if (gen !== _linkupGen) return;
    // A server error is not "no teammates": throw so the catch below shows "Could not load",
    // and leave linkupTeammates null so opening the tab again retries.
    if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    linkupTeammates = data.teammates || [];
    linkupPasserId = data.player_whoscored_id;

    if (!linkupTeammates.length) {
      if (body)
        body.innerHTML = `<tr><td colspan="2" style="color:var(--muted)">Not enough data</td></tr>`;
      return;
    }

    if (body) {
      body.innerHTML = linkupTeammates
        .map(
          (t, i) =>
            `<tr data-id="${t.teammate_id}" class="${i === 0 ? "active" : ""}"><td>${t.name}</td><td>${t.pass_count}</td></tr>`,
        )
        .join("");
      body
        .querySelectorAll("tr[data-id]")
        .forEach((tr) => tr.addEventListener("click", () => selectLinkupTeammate(tr.dataset.id)));
    }
    const select = document.getElementById("linkup-select");
    if (select)
      select.innerHTML = linkupTeammates
        .map((t) => `<option value="${t.teammate_id}">${t.name} (${t.pass_count} passes)</option>`)
        .join("");

    await selectLinkupTeammate(linkupTeammates[0].teammate_id);
  } catch {
    if (gen === _linkupGen && body)
      body.innerHTML = `<tr><td colspan="2" style="color:var(--muted)">Could not load. Switch tabs and come back to retry.</td></tr>`;
  } finally {
    if (gen === _linkupGen) linkupLoading = false;
  }
}

async function selectLinkupTeammate(teammateId) {
  teammateId = String(teammateId);
  linkupActiveTeammateId = teammateId;
  document
    .querySelectorAll("#linkup-table-body tr[data-id]")
    .forEach((tr) => tr.classList.toggle("active", tr.dataset.id === teammateId));
  const select = document.getElementById("linkup-select");
  if (select) select.value = teammateId;

  if (_linkupDetailCache[teammateId]) {
    renderLinkupDetail(_linkupDetailCache[teammateId]);
    return;
  }

  const spinner = document.getElementById("linkup-chart-spinner");
  const chartEl = document.getElementById("linkup-chart");
  if (spinner) spinner.style.display = "block";
  if (chartEl) chartEl.style.display = "none";
  const gen = _linkupGen;
  const current = () => gen === _linkupGen && linkupActiveTeammateId === teammateId;
  try {
    const res = await fetch("/api/linkup-detail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        passer_id: linkupPasserId,
        teammate_id: teammateId,
        league: primaryLeague,
        season: primarySeason,
      }),
    });
    const data = await res.json();
    if (gen !== _linkupGen || !res.ok || !data.spec) return;
    _linkupDetailCache[teammateId] = data;
    if (current()) renderLinkupDetail(data); // a quicker click on another teammate wins
  } catch {
    /* silent */
  } finally {
    if (spinner && current()) spinner.style.display = "none";
  }
}

function renderLinkupDetail(data) {
  const s = data.stats;
  const statsRow = document.getElementById("linkup-stats-row");
  if (statsRow)
    statsRow.innerHTML = `
    <span class="profile-stat-chip goal-chip">Prog. Passes: ${s.prog_passes}</span>
    <span class="profile-stat-chip card-y-chip">Prog. Carries: ${s.prog_carries}</span>
    <span class="profile-stat-chip assist-chip">Take-Ons: ${s.take_ons_won}</span>
    <span class="profile-stat-chip apps-chip">Shots: ${s.shots}</span>
  `;
  const chartEl = document.getElementById("linkup-chart");
  if (chartEl) {
    FootIQCharts.render(chartEl, data.spec);
    chartEl.style.display = "block";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Close any open dropdowns on outside click
// ─────────────────────────────────────────────────────────────────────────────
document.addEventListener("click", () => {
  document.querySelectorAll(".custom-dd.open").forEach((d) => d.classList.remove("open"));
  document.querySelectorAll(".search-results.active").forEach((r) => r.classList.remove("active"));
});

// Prevent search result closing when clicking inside the search card
document.querySelector(".search-card")?.addEventListener("click", (e) => e.stopPropagation());

// ─────────────────────────────────────────────────────────────────────────────
// Hint buttons (pre-fill search)
// ─────────────────────────────────────────────────────────────────────────────
document.querySelectorAll(".hint-btn:not(.hint-recent)").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const searchEl = document.getElementById("main-search");
    if (!searchEl) return;
    searchEl.value = btn.dataset.name;
    searchEl.dispatchEvent(new Event("input"));
    searchEl.focus();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Deep-link pre-fill (from Explore's "View Profile" links: ?player_id=&
// league=&season=)
// ─────────────────────────────────────────────────────────────────────────────
async function initFromQuery() {
  const params = new URLSearchParams(location.search);
  const pid = params.get("player_id");
  if (!pid) return;
  const league = params.get("league") || primaryLeague;
  const season = params.get("season") || primarySeason;
  const note = document.getElementById("player-missing");
  note.innerHTML = "";
  try {
    // /api/player falls back to the player's newest season if this exact
    // league/season has no row, so a stale link still lands somewhere real.
    const res = await fetch(
      `/api/player?id=${encodeURIComponent(pid)}&league=${encodeURIComponent(league)}&season=${encodeURIComponent(season)}`,
    );
    const data = await res.json();
    if (data.player) selectPrimaryPlayer(data.player);
    else if (res.status === 404 || res.status === 400)
      (showFinderHome(true),
        FootIQUI.empty(
          note,
          "That player is not in the data",
          "The link may be old or mistyped. Search for the player by name above.",
        ));
    else throw new Error(data.error || "no player");
  } catch {
    FootIQUI.error(note, "Could not load that player.", initFromQuery);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Init
// ─────────────────────────────────────────────────────────────────────────────
initMainDropdown();
initMainSearch();
initFromQuery();
_renderRecent();
