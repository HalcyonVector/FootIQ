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
      slots[idx].league = slots[idx].league; // league/season already match the search scope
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

// ─────────────────────────────────────────────────────────────────────────────
// Run comparison
// ─────────────────────────────────────────────────────────────────────────────
document.getElementById("compare-go-btn").addEventListener("click", runCompare);

async function runCompare() {
  const filled = slots.filter((s) => s.player);
  if (filled.length < 2) return;
  const goBtn = document.getElementById("compare-go-btn");
  goBtn.disabled = true;
  goBtn.textContent = "Comparing…";
  try {
    const res = await fetch("/api/compare-stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        players: filled.map((s) => ({
          player_id: s.player.id,
          league: s.league,
          season: s.season,
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      document.getElementById("toast").textContent = data.error || "Comparison failed.";
      document.getElementById("toast").classList.add("show");
      setTimeout(() => document.getElementById("toast").classList.remove("show"), 4000);
      return;
    }
    lastResult = data;
    renderResults(data);
    document.getElementById("compare-results").style.display = "block";
    document
      .getElementById("compare-results")
      .scrollIntoView({ behavior: "smooth", block: "start" });
  } finally {
    goBtn.disabled = false;
    goBtn.textContent = "Compare";
  }
}

function renderResults(data) {
  const players = data.players;

  document.getElementById("compare-players-header").innerHTML = players
    .map((p, i) => {
      const score = p.composite && p.composite.score !== null ? p.composite.score : "-";
      const breakdown = (p.composite && p.composite.breakdown) || {};
      const bdRows = CATEGORY_ORDER.filter((k) => breakdown[k] !== undefined)
        .map((k) => {
          const pct = breakdown[k];
          return `
        <div class="cph-bd-row">
          <span class="cph-bd-label">${CATEGORY_LABELS[k]}</span>
          <div class="cph-bd-bar-track"><div class="cph-bd-bar-fill" style="width:${pct}%;background:${percentileColor(pct)}"></div></div>
          <span class="cph-bd-val">${pct}</span>
        </div>
      `;
        })
        .join("");
      return `
      <div class="cph-card" data-idx="${i % 4}">
        <div class="cph-top">
          <img class="cph-photo" data-name="${p.name}" data-team="${p.team}" src="${_initialsAvatar(p.name, 46)}"
               onerror="this.src='${_initialsAvatar(p.name, 46)}'" alt="${p.name}" />
          <div class="cph-info">
            <div class="cph-name">${p.name}</div>
            <div class="cph-meta">${p.team} · ${p.position} · ${p.league} ${p.season}</div>
            ${p.sample && p.sample.limited ? `<span class="profile-stat-chip warn-chip cph-warn" title="${String(p.sample.note).replace(/"/g, "&quot;")}">Limited sample</span>` : ""}
          </div>
          <div class="cph-score">
            <div class="cph-score-val">${score}</div>
            <div class="cph-score-lbl">Rating</div>
          </div>
        </div>
        ${
          bdRows
            ? `
        <details class="cph-breakdown">
          <summary>How this rating breaks down</summary>
          <div class="cph-bd-list">${bdRows}</div>
        </details>`
            : ""
        }
      </div>
    `;
    })
    .join("");
  document.querySelectorAll("#compare-players-header .cph-photo[data-name]").forEach((img) => {
    applyWikiImage(img.dataset.name, img.dataset.team, img);
  });

  const chartGrid = document.getElementById("compare-chart-grid");
  FootIQCharts.renderTiles(chartGrid, data.charts);

  const presentCats = CATEGORY_ORDER.filter((key) =>
    players.some((p) => p.cats.some((c) => c.key === key)),
  );

  document.getElementById("compare-tabs").innerHTML = presentCats
    .map(
      (key, i) =>
        `<button class="adv-tab-btn${i === 0 ? " active" : ""}" data-cat="${key}">${CATEGORY_LABELS[key]}</button>`,
    )
    .join("");

  document.getElementById("compare-panels").innerHTML = presentCats
    .map(
      (key, i) => `
    <div class="adv-panel" data-cat="${key}" style="display:${i === 0 ? "block" : "none"}">
      ${renderCategoryTable(key, players)}
    </div>
  `,
    )
    .join("");

  document.querySelectorAll("#compare-tabs .adv-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("#compare-tabs .adv-tab-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      document
        .querySelectorAll("#compare-panels .adv-panel")
        .forEach((p) => (p.style.display = p.dataset.cat === btn.dataset.cat ? "block" : "none"));
    });
  });

  renderOverview(players);
}

// ─────────────────────────────────────────────────────────────────────────────
// Season overview: stat line + shot maps + heatmaps, one column per player
// (the same SVG builders the Player page uses, via FootIQOverview.draw)
// ─────────────────────────────────────────────────────────────────────────────
// [label, getter(line), decimals, "high" | "low" | null  (which side wins; null = just show)]
const OVERVIEW_ROWS = [
  ["Appearances", (l) => l.apps, 0, null],
  ["Minutes", (l) => l.minutes, 0, null],
  ["Average rating", (l) => l.avg_rating, 2, "high"],
  ["Goals", (l) => l.goals, 0, "high"],
  ["Assists", (l) => l.assists, 0, "high"],
  ["xG", (l) => l.xg, 1, "high"],
  ["Non-penalty xG", (l) => l.npxg, 1, "high"],
  ["xA", (l) => l.xa, 1, "high"],
  ["Goals / 90", (l) => l.per90 && l.per90.goals, 2, "high"],
  ["Assists / 90", (l) => l.per90 && l.per90.assists, 2, "high"],
  ["xG / 90", (l) => l.per90 && l.per90.xg, 2, "high"],
  ["xA / 90", (l) => l.per90 && l.per90.xa, 2, "high"],
  ["Shots / 90", (l) => l.per90 && l.per90.shots, 2, "high"],
  ["Key passes / 90", (l) => l.per90 && l.per90.key_passes, 2, "high"],
  ["Pass accuracy %", (l) => l.pass_pct, 1, "high"],
  ["Tackles won", (l) => l.tackles_won, 0, "high"],
  ["Interceptions / 90", (l) => l.per90 && l.per90.interceptions, 2, "high"],
  ["Aerials won", (l) => l.aerials_won, 0, "high"],
  ["Yellow cards", (l) => l.yellow, 0, "low"],
  ["Red cards", (l) => l.red, 0, "low"],
];
const OVERVIEW_GK_ROWS = [
  ["Saves", (l) => l.saves, 0, "high"],
  ["Clean sheets", (l) => l.clean_sheets, 0, "high"],
  ["Goals conceded", (l) => l.goals_conceded, 0, "low"],
];

function renderOverview(players) {
  const section = document.getElementById("compare-overview-section");
  const have = players.filter((p) => p.overview && p.overview.line && p.overview.line.apps);
  if (!section || !have.length || typeof FootIQOverview === "undefined") {
    if (section) section.style.display = "none";
    return;
  }

  const hasGK = players.some((p) => /^GK/i.test(p.position || ""));
  const rows = OVERVIEW_ROWS.concat(hasGK ? OVERVIEW_GK_ROWS : []);
  const body = rows
    .map(([label, get, dp, better]) => {
      const vals = players.map((p) => {
        const l = p.overview && p.overview.line;
        const v = l && l.apps ? get(l) : null;
        return v === null || v === undefined ? null : Number(v);
      });
      const real = vals.filter((v) => v !== null);
      const best =
        better && real.length > 1
          ? better === "high"
            ? Math.max(...real)
            : Math.min(...real)
          : null;
      const cells = vals
        .map((v, i) => {
          if (v === null) return `<td class="stat-lbl">-</td>`;
          const win = best !== null && v === best && real.filter((x) => x === best).length === 1;
          const txt = dp === 0 ? v.toLocaleString() : v.toFixed(dp);
          return `<td class="w-${i % 4}${win ? " winner-cell" : ""}">${txt}</td>`;
        })
        .join("");
      return `<tr><td class="stat-lbl">${label}</td>${cells}</tr>`;
    })
    .join("");
  const head = players
    .map((p, i) => `<th class="th-name" data-idx="${i % 4}">${p.name}</th>`)
    .join("");
  document.getElementById("cmp-line").innerHTML =
    `<div class="stat-table-wrapper"><div class="table-scroll">
    <table class="stat-table"><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div></div>`;

  // Shot maps (outfield players only; goalkeepers have no shot map)
  const shotCols = players.map((p) => {
    const shots = (p.overview && p.overview.shots) || [];
    if (!shots.length)
      return `<div class="cmp-col"><div class="cmp-col-title">${p.name}</div><div class="ov-empty">No shots recorded.</div></div>`;
    const xg = shots.reduce((a, s) => a + s.xg, 0),
      goals = shots.filter((s) => s.outcome === "goal").length;
    return `<div class="cmp-col"><div class="cmp-col-title" data-idx="${players.indexOf(p) % 4}">${p.name}</div>
      ${FootIQOverview.draw.shotMap(shots, "all", 0.8)}
      <div class="ov-shot-sum"><b>${shots.length}</b> shots · <b>${goals}</b> goals · <b>${xg.toFixed(1)}</b> xG</div></div>`;
  });
  document.getElementById("cmp-shots").innerHTML = shotCols.join("");
  document.getElementById("cmp-shots-card").style.display = players.every((p) =>
    /^GK/i.test(p.position || ""),
  )
    ? "none"
    : "";

  const drawHeat = (mode) => {
    document.getElementById("cmp-heat").innerHTML = players
      .map((p, i) => {
        const h = p.overview && p.overview.heat;
        const cells = h ? (mode === "touches" ? h.touches : h.defs) : null;
        const inner =
          cells && cells.some((v) => v)
            ? FootIQOverview.draw.heat(
                cells,
                p.overview.grid.x,
                p.overview.grid.y,
                mode === "touches" ? "#5f98d9" : "#cc6072",
                `cmp-heat-${i}`,
              )
            : '<div class="ov-empty">No data.</div>';
        return `<div class="cmp-col"><div class="cmp-col-title" data-idx="${i % 4}">${p.name}</div>${inner}</div>`;
      })
      .join("");
  };
  drawHeat("touches");
  document.querySelectorAll("#cmp-heat-modes [data-m]").forEach((b) => {
    b.classList.toggle("active", b.dataset.m === "touches");
    b.onclick = () => {
      document
        .querySelectorAll("#cmp-heat-modes [data-m]")
        .forEach((x) => x.classList.toggle("active", x === b));
      drawHeat(b.dataset.m);
    };
  });
  section.style.display = "block";
}

function renderCategoryTable(catKey, players) {
  // Row label order: the first player who actually has this category.
  const source = players.find((p) => p.cats.some((c) => c.key === catKey));
  const cat = source.cats.find((c) => c.key === catKey);
  const labels = (cat.rows[0].stats || []).map((s) => s.label);

  const perPlayerStats = players.map((p) => {
    const c = p.cats.find((c) => c.key === catKey);
    const stats = c ? c.rows[0].stats || [] : [];
    const byLabel = {};
    stats.forEach((s) => {
      byLabel[s.label] = s;
    });
    return byLabel;
  });

  const rowsHtml = labels
    .map((label) => {
      const cells = perPlayerStats.map((byLabel) => byLabel[label]);
      const validPct = cells.map((c) => (c && !c.no_data ? c.percentile : null));
      const maxPct = Math.max(...validPct.filter((v) => v !== null), -1);
      const cellsHtml = cells
        .map((s, i) => {
          if (!s || s.no_data) return `<td class="stat-lbl">-</td>`;
          const isWinner = s.percentile === maxPct && maxPct >= 0;
          return `<td class="w-${i % 4}${isWinner ? " winner-cell" : ""}">${s.value}${s.unit || ""}</td>`;
        })
        .join("");
      return `<tr><td class="stat-lbl">${label}</td>${cellsHtml}</tr>`;
    })
    .join("");

  const headerCells = players
    .map((p, i) => `<th class="th-name" data-idx="${i % 4}">${p.name}</th>`)
    .join("");

  return `
    <div class="stat-table-wrapper">
      <div class="table-scroll">
        <table class="stat-table">
          <thead><tr><th></th>${headerCells}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// Deep-link pre-fill (from Scout's "Compare →" links: ?p1_id=&p1_league=&
// p1_season=&p2_id=&p2_league=&p2_season=)
// ─────────────────────────────────────────────────────────────────────────────
async function hydratePlayer(id, league, season) {
  try {
    const res = await fetch("/api/advanced-stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ player_id: id, league, season }),
    });
    const data = await res.json();
    return data.player || null;
  } catch {
    return null;
  }
}

async function initFromQuery() {
  const params = new URLSearchParams(location.search);
  const p1id = params.get("p1_id"),
    p2id = params.get("p2_id");
  if (!p1id || !p2id) return;
  const p1league = params.get("p1_league") || "Premier League",
    p1season = params.get("p1_season") || slots[0].season;
  const p2league = params.get("p2_league") || "Premier League",
    p2season = params.get("p2_season") || slots[1].season;
  const [p1, p2] = await Promise.all([
    hydratePlayer(p1id, p1league, p1season),
    hydratePlayer(p2id, p2league, p2season),
  ]);
  if (p1) slots[0] = { league: p1league, season: p1season, player: p1 };
  if (p2) slots[1] = { league: p2league, season: p2season, player: p2 };
  renderSlots();
  updateGoButton();
  if (p1 && p2) runCompare();
}

// ─────────────────────────────────────────────────────────────────────────────
// Init
// ─────────────────────────────────────────────────────────────────────────────
renderSlots();
updateGoButton();
updateAddButton();
initFromQuery();
