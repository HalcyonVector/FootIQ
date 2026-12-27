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
