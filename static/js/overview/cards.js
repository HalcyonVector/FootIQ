// Overview cards: headline tiles, insights and form.
const FootIQOverviewParts = {};

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const fmt = (v, d = 0) => (v === null || v === undefined ? "–" : Number(v).toFixed(d));

  let state = {
    data: null,
    pass: null,
    isGK: false,
    shotFilter: "all",
    heatMode: "touches",
    passMode: "chances",
    token: 0,
  };

  // ── Rating colours (same bands the big stat sites use) ──
  function ratingColor(r) {
    if (r === null || r === undefined) return "#7f918a";
    if (r >= 8.0) return "#7cc3cc";
    if (r >= 7.0) return "#4fb286";
    if (r >= 6.0) return "#d9ae4c";
    return "#d8635c";
  }

  // ── Stat tiles ────────────────────────────────────────────────────────────
  function tile(label, value, sub, accent) {
    return `<div class="ov-tile"><div class="ov-tile-val"${accent ? ` style="--pc:${accent}"` : ""}>${value}</div>
      <div class="ov-tile-lbl">${label}</div>${sub ? `<div class="ov-tile-sub">${sub}</div>` : ""}</div>`;
  }

  function renderTiles(line, isGK) {
    const p90 = line.per90 || {};
    const rating = line.avg_rating;
    const tiles = [
      tile("Appearances", line.apps, `${line.starts} starts`),
      tile("Minutes", line.minutes.toLocaleString()),
      tile(
        "Avg rating",
        fmt(rating, 2),
        line.motm ? `${line.motm}× man of the match` : "",
        ratingColor(rating),
      ),
    ];
    if (isGK) {
      tiles.push(
        tile("Clean sheets", line.clean_sheets),
        tile("Goals conceded", line.goals_conceded),
        tile("Saves", line.saves),
      );
    } else {
      tiles.push(
        tile(
          "Goals",
          line.goals,
          line.pens_scored
            ? `${line.npg} non-pen`
            : p90.goals !== undefined
              ? `${fmt(p90.goals, 2)} / 90`
              : "",
        ),
        tile(
          "Assists",
          line.assists,
          p90.assists !== undefined ? `${fmt(p90.assists, 2)} / 90` : "",
        ),
        tile(
          "xG",
          fmt(line.xg, 1),
          `${fmt(line.npxg, 1)} non-pen · ${line.goals - line.xg >= 0 ? "+" : ""}${fmt(line.goals - line.xg, 1)} vs goals`,
        ),
        tile("xA", fmt(line.xa, 1), p90.xa !== undefined ? `${fmt(p90.xa, 2)} / 90` : ""),
        tile("Shots", line.shots, `${line.sot} on target`),
        tile(
          "Key passes",
          line.key_passes,
          p90.key_passes !== undefined ? `${fmt(p90.key_passes, 2)} / 90` : "",
        ),
      );
    }
    tiles.push(
      tile(
        "Pass accuracy",
        line.pass_pct === null ? "–" : `${fmt(line.pass_pct, 1)}%`,
        `${line.passes.toLocaleString()} passes`,
      ),
      tile(
        "Tackles won",
        line.tackles_won,
        line.tackle_pct === null ? "" : `${fmt(line.tackle_pct, 0)}% success`,
      ),
      tile(
        "Aerials won",
        line.aerials_won,
        line.aerial_pct === null ? "" : `${fmt(line.aerial_pct, 0)}% success`,
      ),
      tile("Cards", `${line.yellow}<span class="ov-tile-sep">/</span>${line.red}`, "yellow / red"),
    );
    $("ov-tiles").innerHTML = tiles.join("");
  }

  // ── Strengths / weaknesses ───────────────────────────────────────────────
  function renderInsights(insights) {
    const el = $("ov-insights");
    if (!el) return;
    if (!insights) {
      el.innerHTML = "";
      return;
    }
    if (!insights.strengths.length && !insights.weaknesses.length) {
      // a short spell: say why there is nothing to list instead of leaving a gap
      el.innerHTML = insights.early
        ? `<div class="ov-ins-note">Not enough minutes yet to call anything a strength or an area to improve: at ${esc(String(insights.minutes || "these"))} minutes every stat is still mostly luck.</div>`
        : "";
      return;
    }
    const chip = (
      s,
      cls,
    ) => `<span class="ov-chip ${cls}" title="${esc(s.category)} · ${fmt(s.value, 2)}${esc(s.unit)}">
      ${esc(s.label)}<b>${Math.round(s.percentile)}</b></span>`;
    // A thin sample (the "Limited sample" chip) gets "early" headings and says why
    const early = !!insights.early;
    el.innerHTML = `
      ${
        insights.strengths.length
          ? `<div class="ov-ins-col"><div class="ov-ins-title ov-good">${early ? "Early strengths" : "Strengths"}</div>
        <div class="ov-chips">${insights.strengths.map((s) => chip(s, "ov-chip-good")).join("")}</div></div>`
          : ""
      }
      ${
        insights.weaknesses.length
          ? `<div class="ov-ins-col"><div class="ov-ins-title ov-bad">${early ? "Early areas to improve" : "Areas to improve"}</div>
        <div class="ov-chips">${insights.weaknesses.map((s) => chip(s, "ov-chip-bad")).join("")}</div></div>`
          : ""
      }
      <div class="ov-ins-note">Number = percentile vs same-position players this season, adjusted for minutes played. Only stats that are mostly the player rather than luck at these minutes are listed.${early && insights.early_note ? " " + esc(insights.early_note) : ""}</div>`;
  }

  // ── Form chart ────────────────────────────────────────────────────────────
  function renderForm(form) {
    const el = $("ov-form");
    // On a phone the box is ~270px: a 760-wide canvas would shrink the labels to 4px, so draw half as wide
    const narrow = (el.clientWidth || window.innerWidth) < 480;
    const W = narrow ? 380 : Math.max(760, Math.round(el.clientWidth / 1.25)),
      padL = narrow ? 30 : 28,
      padR = narrow ? 38 : 30,
      padB = 30,
      top = narrow ? 20 : 14,
      plotH = narrow ? 160 : 146;
    // Goal and assist marks stack above the bar: a busy game near 10 needs extra room, or its marks are cut off
    const marks = (m) =>
      m.rating === null
        ? 0
        : 8 * (Math.min(m.goals, 3) + Math.min(m.assists, 3)) +
          4 -
          (plotH * (10 - Math.min(m.rating, 10))) / 5;
    const padT = Math.max(top, ...form.map(marks)),
      H = padT + plotH + padB;
    const n = form.length;
    if (!n) {
      el.innerHTML = '<div class="ov-empty">No matches.</div>';
      return;
    }
    const slot = (W - padL - padR) / n;
    const bw = Math.min(slot * 0.68, 26);
    const lo = 5,
      hi = 10;
    const yOf = (r) => padT + plotH * (1 - (Math.min(Math.max(r, lo), hi) - lo) / (hi - lo));
    const rated = form.filter((m) => m.rating !== null);
    const avg = rated.length ? rated.reduce((a, m) => a + m.rating, 0) / rated.length : null;

    let g = "";
    for (const v of [6, 7, 8, 9]) {
      g += `<line x1="${padL}" x2="${W}" y1="${yOf(v)}" y2="${yOf(v)}" class="ov-grid"/>
            <text x="${padL - 6}" y="${yOf(v) + 3}" class="ov-axis" text-anchor="end">${v}</text>`;
    }
    form.forEach((m, i) => {
      const cx = padL + slot * i + slot / 2;
      const where = m.home ? "H" : "A";
      const score = m.gf === null ? "" : `${m.gf}–${m.ga}`;
      const tip =
        `${m.date || ""} · ${where} vs ${m.opp || "?"} ${score} ${m.result || ""}\n` +
        `Rating ${m.rating === null ? "–" : m.rating.toFixed(1)} · ${m.minutes}'${m.started ? "" : " (sub)"}` +
        `${m.goals ? ` · ${m.goals} goal${m.goals > 1 ? "s" : ""}` : ""}${m.assists ? ` · ${m.assists} assist${m.assists > 1 ? "s" : ""}` : ""}` +
        `${m.xg ? ` · ${m.xg} xG` : ""}`;
      if (m.rating !== null) {
        const y = yOf(m.rating);
        g += `<rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${padT + plotH - y}" rx="3" fill="${ratingColor(m.rating)}" class="ov-bar"><title>${esc(tip)}</title></rect>`;
        // goals = solid dot, assists = ring, above the bar
        let dotY = y - 7;
        for (let k = 0; k < Math.min(m.goals, 3); k++, dotY -= 8)
          g += `<circle cx="${cx}" cy="${dotY}" r="3.2" class="ov-dot-goal"/>`;
        for (let k = 0; k < Math.min(m.assists, 3); k++, dotY -= 8)
          g += `<circle cx="${cx}" cy="${dotY}" r="3" class="ov-dot-assist"/>`;
      } else {
        g += `<rect x="${cx - bw / 2}" y="${padT + plotH - 3}" width="${bw}" height="3" rx="1.5" fill="#7f918a"><title>${esc(tip)}</title></rect>`;
      }
      const rc = { W: "#4fb286", D: "#94a3b8", L: "#d8635c" }[m.result] || "transparent";
      g += `<circle cx="${cx}" cy="${H - 12}" r="${Math.min(bw / 2, 5)}" fill="${rc}"><title>${esc(tip)}</title></circle>`;
    });
    if (avg !== null) {
      g += `<line x1="${padL}" x2="${W}" y1="${yOf(avg)}" y2="${yOf(avg)}" class="ov-avg"/>
            <text x="${W}" y="${yOf(avg) - 5}" class="ov-avg-lbl" text-anchor="end">avg</text>
            <text x="${W}" y="${yOf(avg) + (narrow ? 16 : 13)}" class="ov-avg-lbl" text-anchor="end">${avg.toFixed(2)}</text>`;
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="ov-svg${narrow ? " ov-narrow" : ""}" role="img" aria-label="Match rating by game">${g}</svg>
      <div class="ov-legend">
        <span><i class="ov-sw" style="background:#7cc3cc"></i>8+</span><span><i class="ov-sw" style="background:#4fb286"></i>7–8</span>
        <span><i class="ov-sw" style="background:#d9ae4c"></i>6–7</span><span><i class="ov-sw" style="background:#d8635c"></i>&lt;6</span>
        <span><i class="ov-dot-goal-sw"></i>Goal</span><span><i class="ov-dot-assist-sw"></i>Assist</span>
        <span class="ov-legend-note">Bottom dots: W / D / L · oldest → newest</span>
      </div>`;
  }

  Object.assign(FootIQOverviewParts, {
    esc,
    state,
    $,
    fmt,
    ratingColor,
    renderTiles,
    renderForm,
    renderInsights,
  });
})();
