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
