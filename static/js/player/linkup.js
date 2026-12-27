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
