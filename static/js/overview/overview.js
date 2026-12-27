/* ─────────────────────────────────────────────────────────────────────────────
   Player Overview: season stat line, strengths, form chart, shot map (+ goal
   placement), heatmaps and career table. Everything is drawn client-side as
   SVG from /api/player-overview JSON (no server-rendered images).

   Public API (called from player/):
     FootIQOverview.load(player, league, season)  fetch + render
     FootIQOverview.renderInsights(insights)       strengths / weaknesses chips
     FootIQOverview.reset()
     FootIQOverview.draw.{shotMap, heat, ratingColor}   pure SVG builders, reused by Compare
   ───────────────────────────────────────────────────────────────────────────── */
const FootIQOverview = (() => {
  const {
    esc,
    $,
    state,
    fmt,
    ratingColor,
    renderShots,
    renderTiles,
    renderForm,
    renderInsights,
    shotMap,
  } = FootIQOverviewParts;

  // ── Heatmap ───────────────────────────────────────────────────────────────
  const FP = { W: 1050, H: 680 };
  const fx = (x) => (x / 100) * FP.W;
  const fy = (y) => (1 - y / 100) * FP.H; // y=0 is the attacker's right touchline = bottom of the screen

  // Full pitch, attacking left → right. `uid` namespaces the SVG ids so several
  // pitches (Compare shows one per player) can share a page.
  function fullPitchSVG(inner, uid, defs = "", label = "Pitch") {
    const { W, H } = FP;
    return `<svg viewBox="0 0 ${W} ${H}" class="ov-svg ov-pitch" role="img" aria-label="${label}">
      <defs>${defs}<clipPath id="${uid}-clip"><rect width="${W}" height="${H}"/></clipPath></defs>
      <rect width="${W}" height="${H}" class="ov-grass"/>
      ${inner}
      <g class="ov-line" fill="none">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}"/><line x1="${W / 2}" x2="${W / 2}" y1="2" y2="${H - 2}"/>
        <circle cx="${W / 2}" cy="${H / 2}" r="91.5"/>
        <rect x="2" y="${(H - 403.2) / 2}" width="165" height="403.2"/><rect x="${W - 167}" y="${(H - 403.2) / 2}" width="165" height="403.2"/>
        <rect x="2" y="${(H - 183.2) / 2}" width="55" height="183.2"/><rect x="${W - 57}" y="${(H - 183.2) / 2}" width="55" height="183.2"/>
      </g>
      <path d="M 40 ${H - 26} H 150 M 134 ${H - 38} L 150 ${H - 26} L 134 ${H - 14}" class="ov-arrow" fill="none"/>
    </svg>`;
  }

  function heatSVG(cells, gx, gy, hue, uid = "ov-heat") {
    const { W, H } = FP,
      cw = W / gx,
      ch = H / gy;
    const max = Math.max(1, ...cells);
    let rects = "";
    for (let ix = 0; ix < gx; ix++) {
      for (let iy = 0; iy < gy; iy++) {
        const v = cells[ix * gy + iy];
        if (!v) continue;
        const a = Math.sqrt(v / max);
        // iy=0 is the attacker's right touchline = bottom of the screen
        rects += `<rect x="${(ix * cw).toFixed(1)}" y="${((gy - 1 - iy) * ch).toFixed(1)}" width="${cw + 0.5}" height="${ch + 0.5}" fill="${hue}" fill-opacity="${(a * 0.92).toFixed(3)}"/>`;
      }
    }
    return fullPitchSVG(
      `<g clip-path="url(#${uid}-clip)"><g filter="url(#${uid}-blur)">${rects}</g></g>`,
      uid,
      `<filter id="${uid}-blur" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="16"/></filter>`,
      "Heatmap",
    );
  }

  // ── Pass map: chances created / progressive / into the box / incomplete ───
  const PASS_MODES = {
    chances: { label: "Chances created" },
    progressive: { pick: (f) => f & 2 },
    box: { pick: (f) => f & 4 },
    failed: { pick: (f) => !(f & 1) },
  };
  const PASS_COL = { ok: "#7fb6d9", fail: "#de8c84", goal: "#4fb286", chance: "#e6c673" };

  function arrow(x1, y1, x2, y2, col, w, op, tip) {
    return `<line x1="${fx(x1).toFixed(1)}" y1="${fy(y1).toFixed(1)}" x2="${fx(x2).toFixed(1)}" y2="${fy(y2).toFixed(1)}"
      stroke="${col}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round" marker-end="url(#pm-${col.slice(1)})"><title>${esc(tip)}</title></line>`;
  }

  function passMapSVG(pm, mode) {
    let g = "";
    if (mode === "chances") {
      [...pm.chances]
        .sort((a, b) => a.xg - b.xg)
        .forEach((c) => {
          const col = c.outcome === "goal" ? PASS_COL.goal : PASS_COL.chance;
          g += arrow(
            c.ax,
            c.ay,
            c.aex,
            c.aey,
            col,
            c.outcome === "goal" ? 4 : 2.6,
            0.9,
            `${c.minute + 1}' · led to a ${c.outcome.replace("_", " ")} · ${c.xg.toFixed(2)} xG`,
          );
          g += `<circle cx="${fx(c.aex).toFixed(1)}" cy="${fy(c.aey).toFixed(1)}" r="${(3 + Math.sqrt(c.xg) * 9).toFixed(1)}" fill="${col}" fill-opacity=".35" stroke="${col}"/>`;
        });
    } else {
      const pick = PASS_MODES[mode].pick;
      pm.passes
        .filter((p) => pick(p[4]))
        .forEach((p) => {
          const ok = p[4] & 1;
          g += arrow(
            p[0],
            p[1],
            p[2],
            p[3],
            ok ? PASS_COL.ok : PASS_COL.fail,
            2,
            ok ? 0.55 : 0.6,
            `${ok ? "Completed" : "Incomplete"}${p[4] & 2 ? " · progressive" : ""}${p[4] & 4 ? " · into the box" : ""}`,
          );
        });
    }
    const marker = (col) =>
      `<marker id="pm-${col.slice(1)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${col}"/></marker>`;
    return fullPitchSVG(g, "pm", Object.values(PASS_COL).map(marker).join(""), "Pass map");
  }

  function renderPassMap() {
    const host = $("ov-pass"),
      pm = state.pass;
    if (!host || !pm) return;
    const mode = state.passMode,
      sum = $("ov-pass-sum");
    if (mode === "chances") {
      const n = pm.chances.length,
        goals = pm.chances.filter((c) => c.outcome === "goal").length;
      if (!n) {
        host.innerHTML = '<div class="ov-empty">No chances created recorded.</div>';
        sum.innerHTML = "";
        return;
      }
      const xa = pm.chances.reduce((a, c) => a + c.xg, 0);
      sum.innerHTML = `<b>${n}</b> chances created · <b>${goals}</b> assists · <b>${xa.toFixed(1)}</b> xA`;
    } else {
      const shown = pm.passes.filter((p) => PASS_MODES[mode].pick(p[4]));
      if (!shown.length) {
        host.innerHTML = '<div class="ov-empty">None recorded.</div>';
        sum.innerHTML = "";
        return;
      }
      const done = shown.filter((p) => p[4] & 1).length;
      sum.innerHTML = `<b>${shown.length}</b> passes · <b>${Math.round((100 * done) / shown.length)}%</b> completed`;
    }
    host.innerHTML = passMapSVG(pm, mode);
  }

  function renderHeat() {
    const { data, heatMode } = state;
    const host = $("ov-heat");
    if (!data.heat) {
      host.innerHTML = '<div class="ov-empty">No heatmap data.</div>';
      return;
    }
    const cells = heatMode === "touches" ? data.heat.touches : data.heat.defs;
    const total = cells.reduce((a, b) => a + b, 0);
    if (!total) {
      host.innerHTML = '<div class="ov-empty">No actions recorded.</div>';
      return;
    }
    host.innerHTML =
      heatSVG(
        cells,
        data.grid.x,
        data.grid.y,
        heatMode === "touches" ? "#5f98d9" : "#cc6072",
        "ov-heat",
      ) +
      `<div class="ov-legend"><span>${total.toLocaleString()} ${heatMode === "touches" ? "touches" : "defensive actions (tackles, interceptions, clearances, recoveries, blocks)"}</span>
         <span class="ov-legend-note">Attacking direction →</span></div>`;
  }

  // ── Career table ──────────────────────────────────────────────────────────
  function renderCareer(career) {
    const rows = career
      .map(
        (c) => `<tr>
      <td>${esc(c.season)}</td><td>${esc(c.league)}</td><td>${esc(c.team)}</td>
      <td>${c.apps}</td><td>${c.minutes.toLocaleString()}</td><td>${c.goals}</td><td>${c.assists}</td>
      <td>${fmt(c.xg, 1)}</td><td>${fmt(c.xa, 1)}</td>
      <td style="--pc:${ratingColor(c.avg_rating)}">${fmt(c.avg_rating, 2)}</td><td>${c.yellow}/${c.red}</td></tr>`,
      )
      .join("");
    $("ov-career").innerHTML =
      `<table class="ov-table"><thead><tr><th>Season</th><th>Competition</th><th>Team</th>
      <th>Apps</th><th>Mins</th><th>G</th><th>A</th><th>xG</th><th>xA</th><th>Rating</th><th>Y/R</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ── Wiring ────────────────────────────────────────────────────────────────
  function wireToggles() {
    document.querySelectorAll("#ov-shot-filters [data-f]").forEach(
      (b) =>
        (b.onclick = () => {
          state.shotFilter = b.dataset.f;
          document
            .querySelectorAll("#ov-shot-filters [data-f]")
            .forEach((x) => x.classList.toggle("active", x === b));
          renderShots();
        }),
    );
    document.querySelectorAll("#ov-pass-modes [data-p]").forEach(
      (b) =>
        (b.onclick = () => {
          state.passMode = b.dataset.p;
          document
            .querySelectorAll("#ov-pass-modes [data-p]")
            .forEach((x) => x.classList.toggle("active", x === b));
          renderPassMap();
        }),
    );
    document.querySelectorAll("#ov-heat-modes [data-m]").forEach(
      (b) =>
        (b.onclick = () => {
          state.heatMode = b.dataset.m;
          document
            .querySelectorAll("#ov-heat-modes [data-m]")
            .forEach((x) => x.classList.toggle("active", x === b));
          renderHeat();
        }),
    );
  }

  function reset() {
    state.token++;
    state.data = null;
    state.pass = null;
    const s = $("overview-section");
    if (s) {
      s.style.display = "none";
      s.classList.remove("ov-loading");
    }
    const e = $("ov-error");
    if (e) e.style.display = "none";
  }

  async function load(player, league, season) {
    const section = $("overview-section");
    if (!section) return;
    const token = ++state.token;
    // Reserve the block's place right away (content hidden, a quiet "loading" label in its
    // spot) so nothing above the Advanced Metrics panel appears later and shoves it down.
    $("ov-error").style.display = "none";
    section.style.display = "block";
    section.classList.add("ov-loading");
    section.dataset.loading = "Loading season overview…";
    $("ov-pass-card").style.display = "none";
    $("ov-insights").innerHTML = ""; // previous player's chips; the new ones arrive with /api/advanced-stats
    const giveUp = () => {
      if (token === state.token) {
        section.style.display = "none";
        section.classList.remove("ov-loading");
      }
    };
    let data;
    try {
      const res = await fetch("/api/player-overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player_id: player.id, league, season }),
      });
      data = await res.json();
    } catch {
      if (token !== state.token) return;
      giveUp();
      const box = $("ov-error"); // the request failed (not "no data"): say so, offer a retry
      box.style.display = "block";
      FootIQUI.error(box, "Could not load the season overview.", () =>
        load(player, league, season),
      );
      return;
    }
    if (token !== state.token) return; // stale response: a newer load owns the section
    if (!data || !data.available) {
      giveUp();
      return;
    } // no overview data built for this season

    state.data = data;
    state.isGK = /^GK/i.test(player.position || "");
    state.shotFilter = "all";
    state.heatMode = "touches";
    document
      .querySelectorAll("#ov-shot-filters [data-f]")
      .forEach((x) => x.classList.toggle("active", x.dataset.f === "all"));
    document
      .querySelectorAll("#ov-heat-modes [data-m]")
      .forEach((x) => x.classList.toggle("active", x.dataset.m === "touches"));

    $("ov-sub").textContent = `${data.season} · ${league}`;
    renderTiles(data.line, state.isGK);
    renderForm(data.form);
    $("ov-shot-card").style.display = state.isGK ? "none" : "";
    if (!state.isGK) renderShots();
    renderHeat();
    renderCareer(data.career);
    wireToggles();
    section.classList.remove("ov-loading");
    loadPassMap(player, league, data.season, token);
  }

  async function loadPassMap(player, league, season, token) {
    const card = $("ov-pass-card");
    if (!card) return;
    state.pass = null;
    card.style.display = ""; // hold its place while the pass map loads
    card.classList.add("ov-loading");
    card.dataset.loading = "Loading pass map…";
    const hide = () => {
      if (token === state.token) {
        card.style.display = "none";
        card.classList.remove("ov-loading");
      }
    };
    let pm;
    try {
      const res = await fetch("/api/pass-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player_id: player.id, league, season }),
      });
      pm = await res.json();
    } catch {
      hide();
      return;
    }
    if (token !== state.token) return;
    if (!pm || !pm.available) {
      hide();
      return;
    }
    state.pass = pm;
    // open on the most interesting layer this player actually has
    state.passMode = pm.chances.length ? "chances" : "progressive";
    document
      .querySelectorAll("#ov-pass-modes [data-p]")
      .forEach((x) => x.classList.toggle("active", x.dataset.p === state.passMode));
    renderPassMap();
    card.classList.remove("ov-loading");
  }

  return { load, reset, renderInsights, draw: { shotMap, heat: heatSVG, ratingColor } };
})();
