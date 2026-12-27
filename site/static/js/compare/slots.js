/**
 * FootIQ — Compare page. Up to 4 independent (league, season, player) slots,
 * POSTed together to /api/compare-stats, rendered as a radar + a full
 * per-category stat-table breakdown (one column per player).
 */

const CATEGORY_ORDER = [
  "passing",
  "shooting",
  "carrying",
  "half_spaces",
  "tempo",
  "decision_making",
  "final_third",
  "aerial",
  "defending",
  "holdup",
  "post_recovery",
  "goalkeeping",
];
const CATEGORY_LABELS = {
  passing: "Passing Profile",
  shooting: "Shooting & Footedness",
  carrying: "Carrying Profile",
  half_spaces: "Half-Spaces",
  tempo: "Tempo Control",
  decision_making: "Decision Making",
  final_third: "Final Third",
  aerial: "Aerial Duels",
  defending: "Defending Profile",
  holdup: "Hold-Up Play",
  post_recovery: "Post-Recovery",
  goalkeeping: "Goalkeeping",
};
const SLOT_COLORS = ["#dd8299", "#5f98d9", "#dcae45", "#6accb4"];

let slots = [
  {
    league: "Premier League",
    season: window.DEFAULT_SEASON || (window.SEASONS && window.SEASONS[0]) || "2024-25",
    player: null,
  },
  {
    league: "Premier League",
    season: window.DEFAULT_SEASON || (window.SEASONS && window.SEASONS[0]) || "2024-25",
    player: null,
  },
];
let lastResult = null;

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
      return `rgb(${Math.round(c0[0] + a * (c1[0] - c0[0]))},${Math.round(c0[1] + a * (c1[1] - c0[1]))},${Math.round(c0[2] + a * (c1[2] - c0[2]))})`;
    }
  }
  return "#5f98d9";
}

function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

function _initialsAvatar(name, size = 38) {
  const initials = (name || "?")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'><circle cx='${size / 2}' cy='${size / 2}' r='${size / 2}' fill='#ec489922'/><text x='${size / 2}' y='${size / 2 + size * 0.15}' text-anchor='middle' font-family='system-ui,sans-serif' font-size='${size * 0.34}' font-weight='700' fill='#d0718a'>${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Cards render immediately with the initials placeholder above — the real
// Wikipedia photo is fetched in the background and swapped in once ready,
// same lazy pattern as player.html/scout.html (never block the card itself
// on a network round-trip to Wikipedia).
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
async function applyWikiImage(name, team, imgEl) {
  if (!imgEl) return;
  const url = await fetchWikiImage(name, team);
  if (url) imgEl.src = url;
}

// ─────────────────────────────────────────────────────────────────────────────
// Slot rendering
// ─────────────────────────────────────────────────────────────────────────────
function renderSlots() {
  const container = document.getElementById("compare-slots");
  const leagues = window.LEAGUES || [];
  const seasons = window.SEASONS || [];

  container.innerHTML = slots
    .map((slot, idx) => {
      const removable = idx > 1; // slots 0/1 are the required minimum and can only be cleared, not deleted
      return `
    <div class="compare-slot${idx === 0 ? " primary-slot" : ""}" data-idx="${idx}">
      ${removable ? `<button class="slot-remove-btn" data-remove="${idx}" type="button" title="Remove this player slot">✕</button>` : ""}
      <div class="slot-label">Player ${idx + 1}</div>
      ${
        slot.player
          ? `
        <div class="slot-player-card filled">
          <div class="slot-player-inner">
            <img class="slot-photo" src="${slot.player.photo || _initialsAvatar(slot.player.name)}"
                 onerror="this.src='${_initialsAvatar(slot.player.name)}'" alt="${slot.player.name}" />
            <div class="slot-info">
              <div class="slot-name">${slot.player.name}</div>
              <div class="slot-detail">${slot.player.team} · ${slot.league} · ${slot.season}</div>
            </div>
            ${!removable ? `<button class="slot-clear" data-clear="${idx}" type="button" title="Clear this player">✕</button>` : ""}
          </div>
        </div>
      `
          : `
        <div class="slot-filters">
          <select class="slot-season-sel" data-league-idx="${idx}">
            ${leagues.map((lg) => `<option value="${lg.id}" ${lg.id === slot.league ? "selected" : ""}>${lg.name}</option>`).join("")}
          </select>
          <select class="slot-season-sel" data-season-idx="${idx}">
            ${seasons.map((s) => `<option value="${s}" ${s === slot.season ? "selected" : ""}>${s}${(window.IN_PROGRESS || []).includes(s) ? " (in progress)" : ""}</option>`).join("")}
          </select>
        </div>
        <div class="slot-search-wrap">
          <span class="slot-search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></span>
          <input class="slot-search" data-search-idx="${idx}" aria-label="Player ${idx + 1} name" placeholder="Search player…" autocomplete="off" />
          <div class="search-results" data-results-idx="${idx}"></div>
        </div>
        <div class="slot-player-card"><span class="slot-placeholder">No player selected</span></div>
      `
      }
    </div>
  `;
    })
    .join("");

  container.querySelectorAll("[data-league-idx]").forEach((sel) =>
    sel.addEventListener("change", (e) => {
      slots[+e.target.dataset.leagueIdx].league = e.target.value;
    }),
  );
  container.querySelectorAll("[data-season-idx]").forEach((sel) =>
    sel.addEventListener("change", (e) => {
      slots[+e.target.dataset.seasonIdx].season = e.target.value;
    }),
  );
  container.querySelectorAll("[data-clear]").forEach((btn) =>
    btn.addEventListener("click", () => {
      slots[+btn.dataset.clear].player = null;
      renderSlots();
      updateGoButton();
    }),
  );
  container.querySelectorAll("[data-remove]").forEach((btn) =>
    btn.addEventListener("click", () => {
      slots.splice(+btn.dataset.remove, 1);
      renderSlots();
      updateGoButton();
      updateAddButton();
    }),
  );

  slots.forEach((slot, idx) => {
    if (!slot.player || slot.player.photo) return; // already has a real photo (e.g. deep-linked from Scout)
    const img = container.querySelector(`.compare-slot[data-idx="${idx}"] .slot-photo`);
    applyWikiImage(slot.player.name, slot.player.team, img).then(() => {
      // cache the resolved URL onto slot state so future re-renders (adding
      // another slot, changing a different slot's league) don't re-fetch it
      if (img && img.src && img.src.startsWith("http")) slot.player.photo = img.src;
    });
  });

  container.querySelectorAll("[data-search-idx]").forEach((input) => {
    const idx = +input.dataset.searchIdx;
    const resultsEl = container.querySelector(`[data-results-idx="${idx}"]`);
    let seq = 0; // answers can arrive out of order: only the newest query may fill the list
    const doSearch = debounce(async () => {
      const mine = ++seq;
      const q = input.value.trim();
      if (q.length < 2) {
        resultsEl.innerHTML = "";
        resultsEl.classList.remove("active");
        return;
      }
      try {
        const url = `/api/search?name=${encodeURIComponent(q)}&league=${slots[idx].league}&season=${slots[idx].season}`;
        const res = await fetch(url);
        const data = await res.json();
        if (mine !== seq) return;
        if (!Array.isArray(data) || !data.length) {
          resultsEl.innerHTML = `<div class="result-item" style="color:var(--muted);justify-content:center">No players found</div>`;
          resultsEl.classList.add("active");
          return;
        }
        resultsEl.innerHTML = data
          .map(
            (p) => `
          <div class="result-item" data-player='${JSON.stringify(p).replace(/'/g, "&#39;")}'>
            <div class="result-item-icon">${p.name.charAt(0).toUpperCase()}</div>
            <div><div class="result-name">${p.name}</div><div class="result-meta">${p.team} · ${p.position}</div></div>
          </div>
        `,
          )
          .join("");
        resultsEl.classList.add("active");
      } catch {
        /* silent */
      }
    }, 380);
    input.addEventListener("input", doSearch);
    wireSearchKeys(input, resultsEl);
    resultsEl.addEventListener("click", (e) => {
      const item = e.target.closest(".result-item[data-player]");
      if (!item) return;
      const p = JSON.parse(item.dataset.player);
      slots[idx].player = p;
      // the slot's league and season already match the search scope
      renderSlots();
      updateGoButton();
    });
  });

  if (typeof upgradeSelects === "function") upgradeSelects(container);
}

function updateGoButton() {
  const goBtn = document.getElementById("compare-go-btn");
  const filled = slots.filter((s) => s.player).length;
  goBtn.disabled = filled < 2;
}

function updateAddButton() {
  const btn = document.getElementById("add-slot-btn");
  const hint = document.getElementById("add-slot-hint");
  btn.disabled = slots.length >= 4;
  hint.textContent = slots.length >= 4 ? "Maximum 4 players" : `${slots.length}/4 players`;
}

document.getElementById("add-slot-btn").addEventListener("click", () => {
  if (slots.length >= 4) return;
  const seasons = window.SEASONS || [];
  slots.push({
    league: "Premier League",
    season: window.DEFAULT_SEASON || seasons[0] || "2024-25",
    player: null,
  });
  renderSlots();
  updateGoButton();
  updateAddButton();
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".slot-search-wrap")) {
    document
      .querySelectorAll(".compare-slot .search-results.active")
      .forEach((r) => r.classList.remove("active"));
  }
});
