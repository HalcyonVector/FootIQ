// Pitch maps, bars, histograms, trends, direction roses and blooms.
(() => {
  const {
    HALF,
    FULL,
    fullMarks,
    halfMarks,
    guideSVG,
    layerSVG,
    esc,
    swatch,
    head,
    empty,
    isNarrow,
    ticks,
    fmtNum,
    r1,
    pctColor,
    ord,
  } = FootIQChartParts;

  let seq = 0;

  function pitchChart(host, spec) {
    const uid = ++seq,
      G = spec.view === "half" ? HALF : FULL;
    const layers = (spec.layers || []).slice();
    const drawn = layers
      .map((L, i) => ({ L, z: L.z ?? i }))
      .sort((a, b) => a.z - b.z)
      .map((o) => o.L);
    const svg = `<svg viewBox="${G.vb}" class="ov-svg ov-pitch fc-pitch" role="img" aria-label="Pitch chart">
      <rect x="${G.vb.split(" ")[0]}" y="${G.vb.split(" ")[1]}" width="${G.vb.split(" ")[2]}" height="${G.vb.split(" ")[3]}" class="ov-grass"/>
      ${G === FULL ? fullMarks() : halfMarks()}
      ${(spec.guides || []).map((g) => guideSVG(g, G)).join("")}
      ${drawn.map((L) => layerSVG(L, G, uid)).join("")}
    </svg>`;
    const legend = `<div class="fc-legend">${layers
      .map(
        (L) =>
          `<button type="button" class="fc-leg${L.count ? "" : " zero"}" data-layer="${esc(L.id)}" title="Click to show/hide">${swatch(L)}<span>${esc(L.label)}</span><b>${L.count}</b></button>`,
      )
      .join("")}</div>`;
    host.innerHTML = head(spec) + svg + legend;
    host.querySelectorAll(".fc-leg").forEach((b) =>
      b.addEventListener("click", () => {
        const off = b.classList.toggle("off");
        host.querySelectorAll("g[data-layer]").forEach((g) => {
          if (g.dataset.layer === b.dataset.layer) g.style.display = off ? "none" : "";
        });
      }),
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Bars (HTML — crisp text at any width)
  // ═════════════════════════════════════════════════════════════════════════
  function barsChart(host, spec) {
    if (!spec.items || !spec.items.length) {
      host.innerHTML = empty("No data");
      return;
    }
    host.innerHTML =
      head(spec) +
      `<div class="fc-bars">${spec.items
        .map(
          (it) => `
      <div class="fc-bar-row"><span class="fc-bar-lbl" title="${esc(it.label)}">${esc(it.label)}</span>
        <span class="fc-bar-track"><i style="background:${it.color}" data-w="${it.value}"></i></span>
        <span class="fc-bar-val">${esc(it.text)}</span></div>`,
        )
        .join("")}</div>`;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        host.querySelectorAll(".fc-bar-track i").forEach((i) => {
          i.style.width = i.dataset.w + "%";
        }),
      ),
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Histogram
  // ═════════════════════════════════════════════════════════════════════════
  function histChart(host, spec) {
    if (!spec.counts || !spec.counts.length) {
      host.innerHTML = head(spec) + empty("No data");
      return;
    }
    const narrow = isNarrow(host);
    const W = narrow ? 340 : 520,
      H = narrow ? 260 : 290,
      L = narrow ? 38 : 42,
      R = 14,
      T = narrow ? 30 : 24,
      B = narrow ? 52 : 46;
    const e = spec.edges,
      mk = spec.marker;
    let lo = e[0],
      hi = e[e.length - 1];
    if (mk) {
      lo = Math.min(lo, mk.value);
      hi = Math.max(hi, mk.value);
    }
    const span = hi - lo || 1;
    lo -= span * 0.02;
    hi += span * 0.02;
    const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const yMaxT = ticks(0, Math.max(...spec.counts), 4),
      yMax = yMaxT[yMaxT.length - 1] || 1;
    const y = (c) => T + (1 - c / Math.max(yMax, Math.max(...spec.counts))) * (H - T - B);
    const unit = spec.unit || "";
    let g = "";
    yMaxT.forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="fc-grid"/><text x="${L - 7}" y="${y(v) + 4}" class="fc-t" text-anchor="end">${v}</text>`;
    });
    ticks(lo, hi, narrow ? 4 : 6).forEach((v) => {
      g += `<text x="${x(v)}" y="${H - B + (narrow ? 22 : 17)}" class="fc-t" text-anchor="middle">${fmtNum(v)}</text>`;
    });
    spec.counts.forEach((c, i) => {
      if (!c) return;
      const x0 = x(e[i]) + 1,
        x1 = x(e[i + 1]) - 1;
      g += `<rect x="${r1(x0)}" y="${r1(y(c))}" width="${r1(Math.max(1, x1 - x0))}" height="${r1(H - B - y(c))}" rx="3" fill="${spec.color}" fill-opacity=".85" class="fc-hbar" data-tip="${esc(`${fmtNum(e[i])}–${fmtNum(e[i + 1])}${unit}\n${c} ${c === 1 ? "event" : "events"}`)}"/>`;
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="fc-axisline"/>`;
    const lbl = (v, text, row, cls) => {
      const right = x(v) > W - (narrow ? 130 : 150);
      return `<text x="${r1(x(v) + (right ? -6 : 6))}" y="${T + 4 + row * (narrow ? 19 : 15)}" class="fc-t ${cls}" text-anchor="${right ? "end" : "start"}">${esc(text)}</text>`;
    };
    if (spec.median !== undefined)
      g +=
        `<line x1="${x(spec.median)}" x2="${x(spec.median)}" y1="${T - 6}" y2="${H - B}" class="fc-median"/>` +
        lbl(spec.median, `median ${fmtNum(spec.median)}${unit}`, 0, "fc-t-strong");
    if (mk)
      g +=
        `<line x1="${x(mk.value)}" x2="${x(mk.value)}" y1="${T - 6}" y2="${H - B}" class="fc-marker"/>` +
        lbl(mk.value, mk.label, 1, "fc-t-accent");
    const axisName = unit === "s" ? "seconds" : unit === "m" ? "metres" : "";
    if (axisName)
      g += `<text x="${(L + W - R) / 2}" y="${H - 6}" class="fc-t" text-anchor="middle">${axisName}</text>`;
    g += `<text transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" class="fc-t" text-anchor="middle">Count</text>`;
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg${narrow ? " fc-narrow" : ""}" role="img" aria-label="Distribution">${g}</svg>`;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Season trend (percentile by season)
  // ═════════════════════════════════════════════════════════════════════════
  function trendChart(host, spec) {
    const vals = spec.values || [],
      have = vals.filter((v) => v !== null && v !== undefined);
    if (have.length < 2) {
      host.innerHTML = empty("Not enough season history yet");
      return;
    }
    const narrow = isNarrow(host);
    const W = narrow ? 340 : 520,
      H = narrow ? 260 : 290,
      L = narrow ? 38 : 42,
      R = 22,
      T = 30,
      B = narrow ? 48 : 44,
      n = vals.length;
    const x = (i) => L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / 100) * (H - T - B);
    let g = "";
    [0, 25, 50, 75, 100].forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="fc-grid"${v === 50 ? ' style="stroke-dasharray:4 4"' : ""}/><text x="${L - 7}" y="${y(v) + 4}" class="fc-t" text-anchor="end">${v}</text>`;
    });
    let seg = [];
    const flush = () => {
      if (seg.length >= 2)
        g += `<polyline points="${seg.join(" ")}" fill="none" class="fc-trendline"/>`;
      seg = [];
    };
    vals.forEach((v, i) => {
      if (v === null || v === undefined) flush();
      else seg.push(`${r1(x(i))},${r1(y(v))}`);
    });
    flush();
    // a phone has ~45px per season: "2024-25" becomes "24-25", and a very long career labels every other one
    const step = narrow && n > 7 ? 2 : 1;
    const seasonLabel = (s) => (narrow ? String(s).replace(/^20(\d\d-)/, "$1") : s);
    vals.forEach((v, i) => {
      if ((n - 1 - i) % step === 0)
        g += `<text x="${x(i)}" y="${H - B + 18}" class="fc-t" text-anchor="middle">${esc(seasonLabel(spec.seasons[i]))}</text>`;
      if (v === null || v === undefined) return;
      g += `<circle cx="${r1(x(i))}" cy="${r1(y(v))}" r="7.5" fill="${pctColor(v)}" stroke="var(--bg)" stroke-width="2" data-tip="${esc(`${spec.seasons[i]}\n${ord(v)} percentile`)}"/>
            <text x="${r1(x(i))}" y="${r1(y(v) - 13)}" class="fc-t fc-t-strong" text-anchor="middle">${Math.round(v)}</text>`;
    });
    g += `<text transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" class="fc-t" text-anchor="middle">Percentile vs. cohort</text>`;
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg${narrow ? " fc-narrow" : ""}" role="img" aria-label="Season trend">${g}</svg>`;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Compass rose (carry direction)
  // ═════════════════════════════════════════════════════════════════════════
  function roseChart(host, spec) {
    const S = 400,
      c = S / 2,
      R = 138;
    const P = (r, a) => [r1(c + r * Math.cos(a)), r1(c - r * Math.sin(a))];
    let g = [0.34, 0.67, 1]
      .map((f) => `<circle cx="${c}" cy="${c}" r="${r1(R * f)}" class="fc-grid" fill="none"/>`)
      .join("");
    g += `<line x1="${c - R}" x2="${c + R}" y1="${c}" y2="${c}" class="fc-grid"/><line x1="${c}" x2="${c}" y1="${c - R}" y2="${c + R}" class="fc-grid"/>`;
    if (spec.angle !== null && spec.angle !== undefined) {
      const a0 = spec.angle - spec.spread,
        a1 = spec.angle + spec.spread,
        p0 = P(R, a0),
        p1 = P(R, a1),
        tip = P(R * 0.96, spec.angle);
      g += `<defs><marker id="rose-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#4fb286"/></marker></defs>
        <path d="M${c} ${c}L${p0[0]} ${p0[1]}A${R} ${R} 0 0 0 ${p1[0]} ${p1[1]}Z" fill="#4fb286" fill-opacity=".28" stroke="#4fb286" stroke-opacity=".6" stroke-width="1.5" data-tip="Typical carry direction (±1 SD)"/>
        <line x1="${c}" y1="${c}" x2="${tip[0]}" y2="${tip[1]}" stroke="#4fb286" stroke-width="4" stroke-linecap="round" marker-end="url(#rose-arrow)"/>`;
    }
    g += `<text x="${c + R + 12}" y="${c + 5}" class="fc-t fc-t-lg">Forward</text>
      <text x="${c}" y="${c - R - 12}" class="fc-t fc-t-lg" text-anchor="middle">Infield</text>
      <text x="${c - R - 12}" y="${c + 5}" class="fc-t fc-t-lg" text-anchor="end">Back</text>
      <text x="${c}" y="${c + R + 24}" class="fc-t fc-t-lg" text-anchor="middle">Outfield</text>`;
    const narrow = isNarrow(host);
    host.innerHTML =
      head(spec) +
      `<svg viewBox="${narrow ? `-84 -12 568 ${S + 24}` : `-26 4 452 ${S - 4}`}" class="ov-svg fc-svg fc-round${narrow ? " fc-narrow" : ""}" role="img" aria-label="Carry angle rose">${g}</svg>`;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Bloom (radial percentile bars)
  // ═════════════════════════════════════════════════════════════════════════
  function bloomChart(host, spec) {
    const items = spec.items || [];
    if (!items.length) {
      host.innerHTML = empty("No data");
      return;
    }
    if (isNarrow(host)) {
      // the ring labels cannot be read at phone size: the same numbers as bars
      barsChart(host, {
        sub: spec.sub,
        stats: spec.stats,
        items: items.map((it) => ({
          label: it.label,
          value: it.value,
          color: it.color,
          text: ord(it.value),
        })),
      });
      return;
    }
    const W = 560,
      H = 470,
      cx = W / 2,
      cy = H / 2,
      r0 = 44,
      r1_ = 140,
      n = items.length,
      slice = (2 * Math.PI) / n;
    const P = (r, a) => [r1(cx + r * Math.sin(a)), r1(cy - r * Math.cos(a))];
    let g = [0.25, 0.5, 0.75, 1]
      .map(
        (f) =>
          `<circle cx="${cx}" cy="${cy}" r="${r1(r0 + (r1_ - r0) * f)}" class="fc-grid" fill="none"/>`,
      )
      .join("");
    items.forEach((it, i) => {
      const mid = i * slice,
        a0 = mid - slice * 0.39,
        a1 = mid + slice * 0.39,
        ro = r0 + (it.value / 100) * (r1_ - r0);
      const o0 = P(ro, a0),
        o1 = P(ro, a1),
        i0 = P(r0, a0),
        i1 = P(r0, a1);
      g += `<path d="M${o0[0]} ${o0[1]}A${r1(ro)} ${r1(ro)} 0 0 1 ${o1[0]} ${o1[1]}L${i1[0]} ${i1[1]}A${r0} ${r0} 0 0 0 ${i0[0]} ${i0[1]}Z" fill="${it.color}" fill-opacity=".92" stroke="var(--bg)" stroke-width="2" data-tip="${esc(`${it.label}\n${ord(it.value)} percentile`)}"/>`;
      if (it.value >= 12) {
        // too-short bars would put their number on top of the centre score
        const vp = P(Math.max(ro - 13, r0 + 12), mid);
        g += `<text x="${vp[0]}" y="${vp[1] + 4}" class="fc-bloom-v" text-anchor="middle">${Math.round(it.value)}</text>`;
      }
      const lp = P(r1_ + 18, mid),
        s = Math.sin(mid);
      const anchor = s > 0.3 ? "start" : s < -0.3 ? "end" : "middle";
      const words = it.label.toUpperCase().split(" ");
      let l1 = words[0],
        l2 = "";
      for (const w of words.slice(1)) {
        if ((l1 + " " + w).length <= 14 && !l2) l1 += " " + w;
        else l2 += (l2 ? " " : "") + w;
      }
      g += `<text x="${lp[0]}" y="${lp[1] + (l2 ? -2 : 4)}" class="fc-t fc-t-cap" text-anchor="${anchor}">${esc(l1)}${l2 ? `<tspan x="${lp[0]}" dy="12">${esc(l2)}</tspan>` : ""}</text>`;
    });
    g += `<text x="${cx}" y="${cy + 6}" class="fc-bloom-c" text-anchor="middle">${spec.center}</text>
          <text x="${cx}" y="${cy + 24}" class="fc-t fc-t-cap" text-anchor="middle">${esc(spec.center_label || "")}</text>`;
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg fc-round" role="img" aria-label="Percentile bloom">${g}</svg>`;
  }

  Object.assign(FootIQChartParts, {
    pitchChart,
    barsChart,
    histChart,
    trendChart,
    roseChart,
    bloomChart,
  });
})();
