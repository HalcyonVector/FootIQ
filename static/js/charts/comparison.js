// Radars and grouped bars.
(() => {
  const { esc, r1, ord, head } = FootIQChartParts;

  // ═════════════════════════════════════════════════════════════════════════
  // Radar + grouped bars (Compare)
  // ═════════════════════════════════════════════════════════════════════════
  const seriesLegend = (series) =>
    `<div class="fc-legend">${series.map((s) => `<span class="fc-leg static"><i class="fc-dot" style="background:${s.color}"></i><span>${esc(s.name)}</span></span>`).join("")}</div>`;

  function radarChart(host, spec) {
    // On a phone the drawing is about 260px wide: a smaller web leaves room for names that stay readable, on two or three short lines
    const narrow = (host.clientWidth || window.innerWidth) < 400;
    const W = 480,
      H = 420,
      cx = W / 2,
      cy = 205,
      R = narrow ? 112 : 140,
      ax = spec.axes,
      n = ax.length;
    const lines = (name) =>
      !narrow
        ? [name]
        : name.split(" ").reduce((out, w) => {
            const k = out.length - 1;
            if (k >= 0 && (out[k] + " " + w).length <= 11) out[k] += " " + w;
            else out.push(w);
            return out;
          }, []);
    const P = (r, i) => {
      const a = (2 * Math.PI * i) / n;
      return [r1(cx + r * Math.sin(a)), r1(cy - r * Math.cos(a))];
    };
    let g = [25, 50, 75, 100]
      .map(
        (v) =>
          `<polygon points="${ax.map((_, i) => P((R * v) / 100, i).join(",")).join(" ")}" class="fc-grid" fill="none"/>`,
      )
      .join("");
    g += [25, 50, 75, 100]
      .map(
        (v) =>
          `<text x="${cx + 4}" y="${cy - (R * v) / 100 + 11}" class="fc-t fc-t-dim">${v}</text>`,
      )
      .join("");
    ax.forEach((name, i) => {
      const e = P(R, i),
        l = P(R + (narrow ? 16 : 22), i),
        a = (2 * Math.PI * i) / n,
        s = Math.sin(a),
        t = lines(name),
        lh = 20;
      const up = ((t.length - 1) * lh * (1 + Math.cos(a))) / 2; // a stack of lines grows away from the web
      g += `<line x1="${cx}" y1="${cy}" x2="${e[0]}" y2="${e[1]}" class="fc-grid"/>
            <text y="${r1(l[1] + 4 - up)}" class="fc-t fc-t-lg" text-anchor="${s > 0.3 ? "start" : s < -0.3 ? "end" : "middle"}">${t.map((w, k) => `<tspan x="${l[0]}"${k ? ` dy="${lh}"` : ""}>${esc(w)}</tspan>`).join("")}</text>`;
    });
    spec.series.forEach((s) => {
      const pts = s.values.map((v, i) => P((R * v) / 100, i));
      g += `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${s.color}" fill-opacity=".16" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round"/>`;
      pts.forEach((p, i) => {
        g += `<circle cx="${p[0]}" cy="${p[1]}" r="4.2" fill="${s.color}" stroke="var(--bg)" stroke-width="1.5" data-tip="${esc(`${s.name}\n${ax[i]}: ${ord(s.values[i])} pct`)}"/>`;
      });
    });
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg fc-round${narrow ? " fc-radar-narrow" : ""}" role="img" aria-label="Radar comparison">${g}</svg>` +
      (spec.series.length > 1 ? seriesLegend(spec.series) : "");
  }

  function groupedChart(host, spec) {
    const W = 680,
      H = 330,
      L = 40,
      R = 8,
      T = 14,
      B = 74,
      nc = spec.cats.length,
      np = spec.series.length;
    const y = (v) => T + (1 - v / 100) * (H - T - B),
      gw = (W - L - R) / nc,
      bw = (gw * 0.78) / np;
    let g = [0, 25, 50, 75, 100]
      .map(
        (v) =>
          `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="fc-grid"/><text x="${L - 7}" y="${y(v) + 4}" class="fc-t" text-anchor="end">${v}</text>`,
      )
      .join("");
    spec.cats.forEach((c, ci) => {
      const gx = L + ci * gw,
        start = gx + gw / 2 - (bw * np) / 2;
      spec.series.forEach((s, si) => {
        const v = s.values[ci] || 0,
          bx = start + si * bw;
        g += `<rect x="${r1(bx + 1)}" y="${r1(y(v))}" width="${r1(Math.max(1, bw - 2))}" height="${r1(H - B - y(v))}" rx="3" fill="${s.color}" class="fc-hbar" data-tip="${esc(`${s.name}\n${c}: ${ord(v)} pct`)}"/>`;
      });
      g += `<text transform="translate(${r1(gx + gw / 2 + 4)} ${H - B + 14}) rotate(-32)" class="fc-t" style="font-size:12px" text-anchor="end">${esc(c)}</text>`;
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="fc-axisline"/>`;
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg" role="img" aria-label="Category comparison">${g}</svg>` +
      seriesLegend(spec.series);
  }

  Object.assign(FootIQChartParts, { radarChart, groupedChart });
})();
