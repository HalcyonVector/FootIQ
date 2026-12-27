// Shared pieces of every FootIQ chart: scales, colours, the tooltip, marks and pitch guides.
const FootIQChartParts = {};

(() => {
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const r1 = (v) => Math.round(v * 10) / 10;
  // 1st, 2nd, 3rd, 11th, 21st... (a bare "th" gave "91th", "92th", "93th")
  const ord = (v) => {
    const n = Math.round(v),
      s = ["th", "st", "nd", "rd"],
      m = n % 100;
    return n + (s[(m - 20) % 10] || s[m] || s[0]);
  };
  const r2 = (v) => Math.round(v * 100) / 100;

  // Same red → orange → yellow → green → blue ramp as percentileColor() in player/.
  const PCT = [
    [0, [216, 99, 92]],
    [25, [217, 138, 84]],
    [50, [217, 174, 76]],
    [75, [79, 178, 134]],
    [100, [95, 152, 217]],
  ];
  function pctColor(p) {
    p = Math.max(0, Math.min(100, p));
    for (let i = 0; i < PCT.length - 1; i++) {
      const [t0, c0] = PCT[i],
        [t1, c1] = PCT[i + 1];
      if (p >= t0 && p <= t1) {
        const a = (p - t0) / (t1 - t0);
        return (
          "#" +
          [0, 1, 2]
            .map((k) =>
              Math.round(c0[k] + a * (c1[k] - c0[k]))
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")
        );
      }
    }
    return "#5f98d9";
  }

  // ── Tooltip (one shared element, driven by data-tip attributes) ───────────
  let tipEl = null;
  document.addEventListener("mousemove", (e) => {
    const t = e.target.closest ? e.target.closest(".fc-host [data-tip]") : null;
    if (!t) {
      if (tipEl) tipEl.style.display = "none";
      return;
    }
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.className = "fc-tip";
      document.body.appendChild(tipEl);
    }
    tipEl.textContent = t.getAttribute("data-tip");
    tipEl.style.display = "block";
    const pad = 14,
      w = tipEl.offsetWidth,
      h = tipEl.offsetHeight;
    let x = e.clientX + pad,
      y = e.clientY + pad;
    if (x + w > innerWidth - 8) x = e.clientX - w - pad;
    if (y + h > innerHeight - 8) y = e.clientY - h - pad;
    tipEl.style.left = x + "px";
    tipEl.style.top = y + "px";
  });

  // ── Small shared bits ─────────────────────────────────────────────────────
  const empty = (msg) => `<div class="fc-empty">${esc(msg)}</div>`;
  // On a phone a chart box is ~250px wide; drawn on the desktop canvas its text would shrink to 5px.
  // Narrow boxes get a smaller canvas and bigger text instead (a hidden box falls back to the window width).
  const isNarrow = (host) => (host.clientWidth || (window.innerWidth < 640 ? 300 : 600)) < 420;

  function head(spec) {
    let h = "";
    if (spec.sub) h += `<div class="fc-sub">${esc(spec.sub)}</div>`;
    if (spec.stats && spec.stats.length) {
      h += `<div class="fc-stats">${spec.stats.map(([l, v]) => `<span><b>${esc(v)}</b> ${esc(l)}</span>`).join("")}</div>`;
    }
    return h;
  }

  function niceStep(range, n) {
    const raw = range / n,
      p = Math.pow(10, Math.floor(Math.log10(raw))),
      f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }
  function ticks(lo, hi, n) {
    const st = niceStep(hi - lo || 1, n),
      out = [];
    for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10));
    return out;
  }
  const fmtNum = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : String(r1(v)));

  function polyPts(cx, cy, ro, ri, n, rot = -Math.PI / 2) {
    const pts = [];
    for (let i = 0; i < n * (ri ? 2 : 1); i++) {
      const r = ri ? (i % 2 ? ri : ro) : ro,
        a = rot + (i * Math.PI) / (ri ? n : n / 2);
      pts.push(`${r1(cx + r * Math.cos(a))},${r1(cy + r * Math.sin(a))}`);
    }
    return pts.join(" ");
  }

  // One mark. `shape` ∈ dot | ring | star | x | pent
  function mark(shape, cx, cy, r, color, extra = "") {
    switch (shape) {
      case "ring":
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${r1(Math.max(1.6, r * 0.3))}" ${extra}/>`;
      case "star":
        return `<polygon points="${polyPts(cx, cy, r * 1.6, r * 0.68, 5)}" fill="${color}" stroke="rgba(255,255,255,.85)" stroke-width="1" stroke-linejoin="round" ${extra}/>`;
      case "pent":
        return `<polygon points="${polyPts(cx, cy, r * 1.25, 0, 5)}" fill="${color}" stroke="rgba(255,255,255,.85)" stroke-width="1" ${extra}/>`;
      case "x": {
        const d = r * 0.85;
        return `<path d="M${r1(cx - d)} ${r1(cy - d)}L${r1(cx + d)} ${r1(cy + d)}M${r1(cx - d)} ${r1(cy + d)}L${r1(cx + d)} ${r1(cy - d)}" stroke="${color}" stroke-width="${r1(Math.max(2, r * 0.42))}" stroke-linecap="round" fill="none" ${extra}/>`;
      }
      default:
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="rgba(255,255,255,.75)" stroke-width="1" ${extra}/>`;
    }
  }

  function swatch(L) {
    const c = L.color;
    if (L.shape === "line" || L.shape === "dash") {
      return `<svg width="22" height="12" viewBox="0 0 22 12"><line x1="1" y1="6" x2="21" y2="6" stroke="${c}" stroke-width="2.6" stroke-linecap="round"${L.shape === "dash" ? ' stroke-dasharray="5 3.5"' : ""}/></svg>`;
    }
    return `<svg width="16" height="14" viewBox="0 0 16 14">${mark(L.shape, 8, 7, 4.4, c)}</svg>`;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // Pitch
  // ═════════════════════════════════════════════════════════════════════════
  // Opta coordinates: x 0-100 own goal → opponent goal, y 0-100 with y=0 on the
  // attacker's right-hand touchline. Full pitch is drawn attacking left → right
  // (y=0 at the bottom); the half pitch is drawn attacking up, like the shot map
  // on the Overview tab.
  const FULL = {
    W: 1050,
    H: 680,
    vb: "-24 -22 1098 724",
    s: 1.3,
    X: (x, y) => x * 10.5,
    Y: (x, y) => (100 - y) * 6.8,
  };
  // Cropped to x >= 58 (nearly every shot is inside that); anything further out is pinned to the bottom edge.
  const HALF = {
    W: 680,
    H: 441,
    vb: "-20 -34 720 508",
    s: 1.05,
    X: (x, y) => (100 - y) * 6.8,
    Y: (x, y) => Math.min((100 - x) * 10.5, 433),
  };

  function fullMarks() {
    const { W, H } = FULL,
      cy = H / 2,
      L = "ov-line";
    const arc = Math.sqrt(91.5 * 91.5 - 49.5 * 49.5);
    return `<g class="${L}" fill="none">
      <rect x="0" y="0" width="${W}" height="${H}"/><line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}"/>
      <circle cx="${W / 2}" cy="${cy}" r="91.5"/>
      <rect x="0" y="${cy - 201.6}" width="165" height="403.2"/><rect x="${W - 165}" y="${cy - 201.6}" width="165" height="403.2"/>
      <rect x="0" y="${cy - 91.6}" width="55" height="183.2"/><rect x="${W - 55}" y="${cy - 91.6}" width="55" height="183.2"/>
      <path d="M165 ${cy - arc} A91.5 91.5 0 0 1 165 ${cy + arc}"/><path d="M${W - 165} ${cy - arc} A91.5 91.5 0 0 0 ${W - 165} ${cy + arc}"/>
      <rect x="-12" y="${cy - 36.6}" width="12" height="73.2"/><rect x="${W}" y="${cy - 36.6}" width="12" height="73.2"/>
    </g>
    <circle cx="${W / 2}" cy="${cy}" r="3" class="ov-spot"/><circle cx="115.5" cy="${cy}" r="3" class="ov-spot"/><circle cx="${W - 115.5}" cy="${cy}" r="3" class="ov-spot"/>
    <path d="M44 ${H - 28} H150 M133 ${H - 40} L150 ${H - 28} L133 ${H - 16}" class="ov-arrow" fill="none"/>`;
  }

  function halfMarks() {
    const { W, H } = HALF,
      L = "ov-line";
    return `<g class="${L}" fill="none">
      <path d="M0 ${H}V0H${W}V${H}"/>
      <rect x="138.4" y="0" width="403.2" height="165"/><rect x="248.4" y="0" width="183.2" height="55"/>
      <rect x="303.4" y="-14" width="73.2" height="14"/>
      <path d="M266.9 165 A91.5 91.5 0 0 0 413.1 165"/>
    </g><circle cx="340" cy="110" r="2.5" class="ov-spot"/>`;
  }

  function guideSVG(gd, G) {
    const op = gd.opacity ?? 0.5;
    if (gd.kind === "rect") {
      const xs = [G.X(gd.x0, gd.y0), G.X(gd.x1, gd.y1)],
        ys = [G.Y(gd.x0, gd.y0), G.Y(gd.x1, gd.y1)];
      const attrs = gd.fill
        ? `fill="${gd.fill}" fill-opacity="${op}"`
        : `fill="none" stroke="${gd.stroke}" stroke-opacity="${op}" stroke-width="2.4"`;
      return `<rect x="${r1(Math.min(...xs))}" y="${r1(Math.min(...ys))}" width="${r1(Math.abs(xs[1] - xs[0]))}" height="${r1(Math.abs(ys[1] - ys[0]))}" ${attrs}/>`;
    }
    if (gd.kind === "vline") {
      return `<line x1="${G.X(gd.x, 0)}" y1="${G.Y(gd.x, 0)}" x2="${G.X(gd.x, 100)}" y2="${G.Y(gd.x, 100)}" stroke="${gd.stroke}" stroke-opacity="${op}" stroke-width="2.2"${gd.dash ? ' stroke-dasharray="3 9"' : ""} stroke-linecap="round"/>`;
    }
    return "";
  }

  function layerSVG(L, G, uid) {
    const pts = L.pts || [];
    const tip = `${L.label}: ${L.count}`;
    if (!pts.length) return `<g data-layer="${esc(L.id)}"></g>`;
    const s = G.s;
    let inner = "";

    if (L.shape === "line" || L.shape === "dash") {
      const w = r1((L.width || 2.4) * s),
        op = L.opacity ?? 0.8;
      const dash = L.shape === "dash" ? ` stroke-dasharray="${r1(9 * s)} ${r1(6 * s)}"` : "";
      if (pts.length <= 300) {
        const mid = `fcm${uid}-${L.id}`;
        inner += `<defs><marker id="${mid}" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="${r1(3.6 + (L.width || 2.4) * 0.15)}" markerHeight="${r1(3.6 + (L.width || 2.4) * 0.15)}" orient="auto"><path d="M0 0L10 5L0 10z" fill="${L.color}"/></marker></defs>`;
        inner +=
          `<g stroke="${L.color}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round"${dash}>` +
          pts
            .map(
              (p) =>
                `<line x1="${r1(G.X(p[0], p[1]))}" y1="${r1(G.Y(p[0], p[1]))}" x2="${r1(G.X(p[2], p[3]))}" y2="${r1(G.Y(p[2], p[3]))}" marker-end="url(#${mid})"/>`,
            )
            .join("") +
          `</g>`;
      } else {
        // dense layers: one path for every line + one for the origin dots (keeps the DOM small)
        const d = pts
          .map(
            (p) =>
              `M${r1(G.X(p[0], p[1]))} ${r1(G.Y(p[0], p[1]))}L${r1(G.X(p[2], p[3]))} ${r1(G.Y(p[2], p[3]))}`,
          )
          .join("");
        const o = pts.map((p) => `M${r1(G.X(p[0], p[1]))} ${r1(G.Y(p[0], p[1]))}h0`).join("");
        inner +=
          `<path d="${d}" fill="none" stroke="${L.color}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round"${dash}/>` +
          `<path d="${o}" fill="none" stroke="${L.color}" stroke-opacity="${r2(Math.min(1, op + 0.1))}" stroke-width="${r1(w * 2.2)}" stroke-linecap="round"/>`;
      }
    } else {
      const r = r1((L.r || 7) * s),
        op = L.opacity ?? 0.92;
      inner +=
        `<g opacity="${op}">` +
        pts
          .map((p) => mark(L.shape, r1(G.X(p[0], p[1])), r1(G.Y(p[0], p[1])), r, L.color))
          .join("") +
        `</g>`;
    }
    return `<g class="fc-layer" data-layer="${esc(L.id)}" data-tip="${esc(tip)}">${inner}</g>`;
  }

  Object.assign(FootIQChartParts, {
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
  });
})();
