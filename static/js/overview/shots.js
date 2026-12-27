// The shot map.
(() => {
  const { esc, state, $ } = FootIQOverviewParts;

  // ── Pitch drawing ─────────────────────────────────────────────────────────
  // Half pitch, attacking up. 10px per metre. Opta coords: x 0-100 (own goal →
  // opponent goal), y 0-100 with y=0 on the attacker's right-hand touchline,
  // so screen X = (100 - y) puts the attacker's right on the right.
  const HP = { W: 680, H: 580, ux: 6.8, uy: 10.5, top: -20 };
  const sx = (y) => (100 - y) * HP.ux;
  const sy = (x) => (100 - x) * HP.uy;

  function halfPitchSVG(inner) {
    const L = "ov-line";
    return `<svg viewBox="0 ${HP.top} ${HP.W} ${HP.H - HP.top}" class="ov-svg ov-pitch" role="img" aria-label="Shot map">
      <rect x="0" y="${HP.top}" width="${HP.W}" height="${HP.H - HP.top}" class="ov-grass"/>
      <rect x="1" y="0" width="${HP.W - 2}" height="${HP.H - 1}" class="${L}" fill="none"/>
      <rect x="138.4" y="0" width="403.2" height="165" class="${L}" fill="none"/>
      <rect x="248.4" y="0" width="183.2" height="55" class="${L}" fill="none"/>
      <rect x="303.4" y="-14" width="73.2" height="14" class="${L}" fill="none"/>
      <circle cx="340" cy="110" r="2.5" class="ov-spot"/>
      <path d="M 266.9 165 A 91.5 91.5 0 0 0 413.1 165" class="${L}" fill="none"/>
      ${inner}</svg>`;
  }

  const SHOT_COL = {
    goal: "#4fb286",
    saved: "#5f98d9",
    blocked: "#94a3b8",
    post: "#d9ae4c",
    off_target: "#d8635c",
  };
  const SHOT_LBL = {
    goal: "Goal",
    saved: "Saved",
    blocked: "Blocked",
    post: "Hit post",
    off_target: "Off target",
  };
  const SIT_LBL = {
    open_play: "Open play",
    penalty: "Penalty",
    free_kick: "Free kick",
    corner: "Corner",
    set_piece: "Set piece",
  };
  const BODY_LBL = { foot: "Foot", head: "Header", other: "Other" };

  function shotPasses(s, f) {
    if (f === "goals") return s.outcome === "goal";
    if (f === "open") return s.situation === "open_play";
    if (f === "setpiece") return s.situation !== "open_play";
    return true;
  }

  // Pure builders (no DOM access) so Compare can draw the same charts per player.
  function shotMarks(shots, scale = 1) {
    let marks = "";
    // biggest chances last so small circles stay clickable on top
    [...shots]
      .sort((a, b) => b.xg - a.xg)
      .forEach((s) => {
        const r = (5 + Math.sqrt(s.xg) * 24) * scale;
        const tip = `${s.minute + 1}' · ${SHOT_LBL[s.outcome]} · ${s.xg.toFixed(2)} xG\n${SIT_LBL[s.situation]} · ${BODY_LBL[s.body]}${s.big_chance ? " · big chance" : ""}`;
        const col = SHOT_COL[s.outcome];
        marks += `<circle cx="${sx(s.y).toFixed(1)}" cy="${Math.min(sy(s.x), HP.H - 8).toFixed(1)}" r="${r.toFixed(1)}" fill="${col}"
                 fill-opacity="${s.outcome === "goal" ? 0.85 : 0.45}" stroke="${col}" stroke-width="${s.outcome === "goal" ? 2.5 : 1.5}" class="ov-shot"><title>${esc(tip)}</title></circle>`;
      });
    return marks;
  }

  function shotMap(shots, filter = "all", scale = 1) {
    return halfPitchSVG(
      shotMarks(
        shots.filter((s) => shotPasses(s, filter)),
        scale,
      ),
    );
  }

  function renderShots() {
    const { data, shotFilter } = state;
    const shots = (data.shots || []).filter((s) => shotPasses(s, shotFilter));
    const host = $("ov-shots");
    if (!(data.shots || []).length) {
      host.innerHTML = '<div class="ov-empty">No shots recorded.</div>';
      $("ov-goal").innerHTML = "";
      return;
    }

    host.innerHTML = halfPitchSVG(shotMarks(shots));

    const n = shots.length,
      xg = shots.reduce((a, s) => a + s.xg, 0),
      g = shots.filter((s) => s.outcome === "goal").length;
    $("ov-shot-sum").innerHTML =
      `<b>${n}</b> shots · <b>${g}</b> goals · <b>${xg.toFixed(1)}</b> xG · <b>${n ? (xg / n).toFixed(2) : "–"}</b> xG/shot`;

    // Goal-mouth placement: only shots that reached the frame.
    const placed = shots.filter(
      (s) => s.gm_y !== null && s.gm_z !== null && ["goal", "saved"].includes(s.outcome),
    );
    const GW = 360,
      GH = 150,
      y0 = 45.2,
      y1 = 54.8,
      zMax = 36;
    let pm = "";
    placed.forEach((s) => {
      // viewed from the front: attacker's left (larger y) is on screen-left
      const cx =
        ((y1 - Math.min(Math.max(s.gm_y, y0 - 1.5), y1 + 1.5)) / (y1 - y0)) * (GW - 40) + 20;
      const cy = GH - 12 - (Math.min(s.gm_z, zMax + 4) / zMax) * (GH - 40);
      pm += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(5 + Math.sqrt(s.xg) * 10).toFixed(1)}" fill="${SHOT_COL[s.outcome]}"
              fill-opacity="${s.outcome === "goal" ? 0.85 : 0.4}" stroke="${SHOT_COL[s.outcome]}"><title>${esc(`${s.minute + 1}' · ${SHOT_LBL[s.outcome]} · ${s.xg.toFixed(2)} xG`)}</title></circle>`;
    });
    $("ov-goal").innerHTML = placed.length
      ? `
      <div class="ov-sub-title">Shot placement <span>(on target, keeper's view)</span></div>
      <svg viewBox="0 0 ${GW} ${GH}" class="ov-svg">
        <rect x="20" y="${GH - 12 - (GH - 40)}" width="${GW - 40}" height="${GH - 40}" class="ov-goalframe" fill="none"/>
        <line x1="0" x2="${GW}" y1="${GH - 12}" y2="${GH - 12}" class="ov-line"/>${pm}</svg>`
      : "";
  }

  Object.assign(FootIQOverviewParts, { renderShots, shotMap });
})();
