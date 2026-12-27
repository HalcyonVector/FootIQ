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
