// Scatter plots, with names placed so they do not overlap.
(() => {
  const { isNarrow, esc, r1, head, empty } = FootIQChartParts;

  // ═════════════════════════════════════════════════════════════════════════
  // Scatter (cohort cloud with the target highlighted)
  // ═════════════════════════════════════════════════════════════════════════
  function scatterChart(host, spec) {
    const narrow = isNarrow(host);
    const W = narrow ? 360 : 520,
      H = narrow ? 400 : 470,
      L = 46,
      R = 14,
      T = 14,
      B = narrow ? 56 : 50;
    const x = (v) => L + (v / 100) * (W - L - R),
      y = (v) => T + (1 - v / 100) * (H - T - B);
    let g = "";
    [0, 25, 50, 75, 100].forEach((v) => {
      g += `<line x1="${x(v)}" x2="${x(v)}" y1="${T}" y2="${H - B}" class="fc-grid"${v === 50 ? ' style="stroke-dasharray:5 4;stroke:var(--dim)"' : ""}/>
            <line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="fc-grid"${v === 50 ? ' style="stroke-dasharray:5 4;stroke:var(--dim)"' : ""}/>
            <text x="${x(v)}" y="${H - B + 16}" class="fc-t" text-anchor="middle">${v}</text><text x="${L - 7}" y="${y(v) + 4}" class="fc-t" text-anchor="end">${v}</text>`;
    });
    const q = spec.quads || [];
    if (q.length === 4) {
      g += `<text x="${L + 8}" y="${T + 16}" class="fc-t fc-t-cap">${esc(q[0])}</text><text x="${W - R - 8}" y="${T + 16}" class="fc-t fc-t-cap" text-anchor="end">${esc(q[1])}</text>
            <text x="${L + 8}" y="${H - B - 8}" class="fc-t fc-t-cap">${esc(q[2])}</text><text x="${W - R - 8}" y="${H - B - 8}" class="fc-t fc-t-cap" text-anchor="end">${esc(q[3])}</text>`;
    }
    g += `<g fill="#7f918a" fill-opacity=".55">${(spec.points || []).map((p) => `<circle cx="${r1(x(p[0]))}" cy="${r1(y(p[1]))}" r="3.4"/>`).join("")}</g>`;
    const t = spec.target;
    if (t) {
      const right = x(t.x) > W - 150;
      g += `<circle cx="${r1(x(t.x))}" cy="${r1(y(t.y))}" r="9" fill="#9a88cc" stroke="#fff" stroke-width="2.4" data-tip="${esc(`${t.label}\nCompleteness ${t.x} · Impact ${t.y}`)}"/>
            <text x="${r1(x(t.x) + (right ? -14 : 14))}" y="${r1(y(t.y) - 12)}" class="fc-t fc-t-strong fc-halo" text-anchor="${right ? "end" : "start"}">${esc(t.label)}</text>`;
    }
    g += `<text x="${(L + W - R) / 2}" y="${H - 6}" class="fc-t" text-anchor="middle">${esc(spec.xlabel || "")}</text>
          <text transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" class="fc-t" text-anchor="middle">${esc(spec.ylabel || "")}</text>`;
    host.innerHTML =
      head(spec) +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg${narrow ? " fc-narrow" : ""}" role="img" aria-label="Cohort scatter">${g}</svg>`;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // XY: every player on two chosen metrics (Explore)
  // ═════════════════════════════════════════════════════════════════════════
  function niceTicks(lo, hi, n = 5) {
    const span = hi - lo || 1,
      raw = span / n,
      mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
      out.push(Math.round(v / step) * step);
    return out;
  }
  const fmtVal = (v, unit) =>
    `${Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100}${unit === "%" || unit === "m" || unit === "s" ? unit : ""}`;

  const normName = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  function xyChart(host, spec) {
    const pts = spec.points || [];
    if (!pts.length) {
      host.innerHTML = empty("No players match these filters");
      return;
    }
    const ui = (host._xy = host._xy || { size: true, find: "" }); // size by minutes stays on across plots
    if (host._xySpec !== spec) ui.find = ""; // a new plot starts with an empty search
    host._xySpec = spec;
    const maxMin = Math.max(1, ...pts.map((p) => p[8] || 0));
    const teamMode = !!spec.team; // teams: ~20 dots, every one named, links to team pages
    const radius = (p) =>
      teamMode ? 6.5 : ui.size ? 2.2 + 4.8 * Math.sqrt(Math.max(0, p[8] || 0) / maxMin) : 3.6;
    // On a phone the chart is drawn on a narrower canvas so its text is not shrunk to a few pixels.
    const narrow = (host.clientWidth || 720) < 560;
    const W = narrow ? 400 : Math.max(720, Math.round(host.clientWidth / 1.25)),
      H = narrow ? 560 : W > 900 ? 480 : 520,
      L = narrow ? 48 : 60,
      R = 14,
      T = 14,
      B = narrow ? 60 : 56;
    const sorted = (a) => [...a].sort((p, q) => p - q);
    const qnt = (s, p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
    const xs = sorted(pts.map((p) => p[0])),
      ys = sorted(pts.map((p) => p[1]));
    // Scale on the 0.5-99.5 percentile range so one extreme value cannot squash everyone else.
    let x0 = qnt(xs, 0.005),
      x1 = qnt(xs, 0.995),
      y0 = qnt(ys, 0.005),
      y1 = qnt(ys, 0.995);
    if (x1 === x0) {
      x0 -= 1;
      x1 += 1;
    }
    if (y1 === y0) {
      y0 -= 1;
      y1 += 1;
    }
    const px = (x1 - x0) * 0.04,
      py = (y1 - y0) * 0.04;
    x0 -= px;
    x1 += px;
    y0 -= py;
    y1 += py;
    const quad = spec.quad || null; // quadrant plot: both axes are 0-100 indexes, split at 50
    if (quad) {
      x0 = y0 = -3;
      x1 = y1 = 103;
    }
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // Axes run so that "better" is always up and to the right, even for lower-is-better metrics.
    const sx = (v) => {
      const f = (clamp(v, x0, x1) - x0) / (x1 - x0);
      return L + (spec.xinvert ? 1 - f : f) * (W - L - R);
    };
    const sy = (v) => {
      const f = (clamp(v, y0, y1) - y0) / (y1 - y0);
      return T + (spec.yinvert ? f : 1 - f) * (H - T - B);
    };
    let g = "";
    niceTicks(x0, x1).forEach((v) => {
      g += `<line x1="${r1(sx(v))}" x2="${r1(sx(v))}" y1="${T}" y2="${H - B}" class="fc-grid"/><text x="${r1(sx(v))}" y="${H - B + 17}" class="fc-t" text-anchor="middle">${fmtVal(v, "")}</text>`;
    });
    niceTicks(y0, y1).forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${r1(sy(v))}" y2="${r1(sy(v))}" class="fc-grid"/><text x="${L - 8}" y="${r1(sy(v) + 4)}" class="fc-t" text-anchor="end">${fmtVal(v, "")}</text>`;
    });
    const mx = quad ? 50 : qnt(xs, 0.5),
      my = quad ? 50 : qnt(ys, 0.5);
    g += `<line x1="${r1(sx(mx))}" x2="${r1(sx(mx))}" y1="${T}" y2="${H - B}" style="stroke:var(--dim);stroke-dasharray:5 4"/>
          <line x1="${L}" x2="${W - R}" y1="${r1(sy(my))}" y2="${r1(sy(my))}" style="stroke:var(--dim);stroke-dasharray:5 4"/>`;

    const corners = quad || spec.corners || null; // corner names: index plots and team plots
    if (corners) {
      const q = (txt, x, y, anchor) =>
        `<text x="${r1(x)}" y="${r1(y)}" class="fc-quad" text-anchor="${anchor}">${esc(txt)}</text>`;
      g +=
        q(corners.tl, L + 8, T + 16, "start") +
        q(corners.tr, W - R - 8, T + 16, "end") +
        q(corners.bl, L + 8, H - B - 9, "start") +
        q(corners.br, W - R - 8, H - B - 9, "end");
    }
    const url = (p) =>
      teamMode
        ? `/team?${new URLSearchParams({ league: p[5], season: p[6], team: p[2] })}`
        : `/player?${new URLSearchParams({ player_id: p[4], league: p[5], season: p[6] })}`;
    const partLines = (p) => {
      if (!quad || !p[9]) return "";
      const nx = spec.xparts.length,
        line = (part, v) => `\n  ${part[0]}: ${fmtVal(v, part[1])}`;
      return (
        `\n${spec.xlabel.replace(" index", "")}:` +
        spec.xparts.map((part, i) => line(part, p[9][i])).join("") +
        `\n${spec.ylabel.replace(" index", "")}:` +
        spec.yparts.map((part, i) => line(part, p[9][nx + i])).join("")
      );
    };
    const tip = (p) =>
      (teamMode
        ? `${p[2]}\n${spec.xlabel}: ${fmtVal(p[0], spec.xunit)}\n${spec.ylabel}: ${fmtVal(p[1], spec.yunit)}\n${p[8]} matches`
        : quad
          ? `${p[2]}\n${p[3]} · ${p[5]}\n${spec.xlabel}: ${Math.round(p[0])}   ${spec.ylabel}: ${Math.round(p[1])}${partLines(p)}\n${p[8]} min`
          : `${p[2]}\n${p[3]} · ${p[5]}\n${spec.xlabel}: ${fmtVal(p[0], spec.xunit)}\n${spec.ylabel}: ${fmtVal(p[1], spec.yunit)}\n${p[8]} min`
      ).replace(/\\n/g, "\n");
    g += pts
      .map((p) => {
        const out = p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1,
          c = spec.colors[p[7]] || "#7f918a";
        return `<a href="${esc(url(p))}"><circle cx="${r1(sx(p[0]))}" cy="${r1(sy(p[1]))}" r="${r1(radius(p))}" fill="${out ? "none" : c}" fill-opacity=".62" stroke="${c}" stroke-opacity="${out ? 0.9 : 0.25}" stroke-width="1.2" class="fc-xy-dot" data-n="${esc(normName(p[2]))}" data-tip="${esc(tip(p))}"/></a>`;
      })
      .join("");

    // Name the standouts: furthest from the medians in the "better" direction on both axes.
    const iqr = (s) => qnt(s, 0.75) - qnt(s, 0.25) || 1;
    const ix = iqr(xs),
      iy = iqr(ys);
    const score = (p) =>
      ((p[0] - mx) / ix) * (spec.xinvert ? -1 : 1) + ((p[1] - my) / iy) * (spec.yinvert ? -1 : 1);
    const placed = [];
    // Quadrant plots name the furthest players in EACH corner; ordinary plots name the overall best.
    const corner = (p) => (p[0] >= mx ? "r" : "l") + (p[1] >= my ? "t" : "b");
    const dist = (p) => Math.hypot(p[0] - mx, p[1] - my);
    const perCorner = narrow ? 1 : 2,
      used = {};
    const order = quad
      ? [...pts].sort((a, b) => dist(b) - dist(a))
      : [...pts].sort((a, b) => score(b) - score(a));
    if (teamMode) {
      // every team gets its name: above the dot, or below it when that spot is taken
      const taken = [];
      [...pts]
        .sort((a, b) => sy(a[1]) - sy(b[1]))
        .forEach((p) => {
          const cx = sx(p[0]),
            cy = sy(p[1]),
            right = cx > W - (narrow ? 120 : 150);
          const w = Math.min(160, 6.2 * String(p[2]).length);
          const spots = [cy - 10, cy + 20, cy - 24, cy + 34];
          const y =
            spots.find(
              (yy) =>
                yy > T + 8 &&
                yy < H - B - 4 &&
                !taken.some(
                  (t) => Math.abs(t.y - yy) < 14 && Math.abs(t.x - cx) < (t.w + w) / 2 + 6,
                ),
            ) ?? spots[0];
          taken.push({ x: cx, y, w });
          g += `<text x="${r1(cx + (right ? -6 : 6))}" y="${r1(y)}" class="fc-t fc-t-strong fc-halo" text-anchor="${right ? "end" : "start"}">${esc(p[2])}</text>`;
        });
    } else
      order.slice(0, quad ? 120 : 40).forEach((p) => {
        if (quad) {
          if ((used[corner(p)] || 0) >= perCorner) return;
        } else if (placed.length >= (narrow ? 5 : 8)) return;
        const cx = sx(p[0]),
          cy = sy(p[1]);
        // keep player names off the four corner titles
        if (quad && (cy < T + 30 || cy > H - B - 24) && (cx < L + 150 || cx > W - R - 170)) return;
        if (
          placed.some((q) => Math.abs(q[0] - cx) < (narrow ? 110 : 90) && Math.abs(q[1] - cy) < 17)
        )
          return;
        placed.push([cx, cy]);
        if (quad) used[corner(p)] = (used[corner(p)] || 0) + 1;
        const right = cx > W - (narrow ? 120 : 140);
        g += `<text x="${r1(cx + (right ? -8 : 8))}" y="${r1(Math.max(T + 12, cy - 7))}" class="fc-t fc-t-strong fc-halo" text-anchor="${right ? "end" : "start"}">${esc(p[2])}</text>`;
      });

    const dir = (inv, name) => (inv ? `${name} (lower is better, axis flipped)` : name);
    g += `<text x="${(L + W - R) / 2}" y="${H - 8}" class="fc-t" text-anchor="middle">${esc(dir(spec.xinvert, spec.xlabel))}</text>
          <text transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" class="fc-t" text-anchor="middle">${esc(dir(spec.yinvert, spec.ylabel))}</text>`;
    const groups = [...new Set(pts.map((p) => p[7]))];
    const legend = teamMode
      ? ""
      : `<div class="fc-legend">${groups.map((k) => `<span class="fc-leg static"><i class="fc-dot" style="background:${spec.colors[k] || "#7f918a"}"></i><span>${esc(k.charAt(0).toUpperCase() + k.slice(1))}s</span></span>`).join("")}</div>`;
    const tools = `<div class="fc-xy-tools">
        <input class="fc-xy-find" type="search" placeholder="Find a ${teamMode ? "team" : "player"} on the chart…" aria-label="Find on the chart" autocomplete="off" value="${esc(ui.find)}">
        ${teamMode ? "" : `<label class="fc-xy-size"><input type="checkbox" ${ui.size ? "checked" : ""}> Dot size = minutes played</label>`}
        <span class="fc-xy-count" aria-live="polite"></span></div>`;
    // How to read it: the question, and (for a quadrant plot) exactly what goes into each index.
    const parts = (label, list) =>
      `<b>${esc(label.replace(" index", ""))}</b> = average percentile of ${list.map((p) => esc(p[0])).join(", ")}`;
    const notes = quad
      ? `<div class="fc-xy-notes">${spec.question ? `<p>${esc(spec.question)}</p>` : ""}<p>${parts(spec.xlabel, spec.xparts)}.<br>${parts(spec.ylabel, spec.yparts)}.</p>
         <p>Bigger dots played more minutes, so they are the safer reads. Each player is a player-season; someone with a league and a European row appears twice.</p></div>`
      : spec.note
        ? `<div class="fc-xy-notes"><p>${esc(spec.note)}</p></div>`
        : "";
    host.innerHTML =
      head(spec) +
      tools +
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg fc-svg${narrow ? " fc-xy-narrow" : ""}" role="img" aria-label="${esc(spec.xlabel)} against ${esc(spec.ylabel)}">${g}<g class="fc-xy-hits"></g></svg>` +
      legend +
      notes;

    // Find-a-player: matching dots light up (and are named), everyone else fades.
    const hits = host.querySelector(".fc-xy-hits"),
      count = host.querySelector(".fc-xy-count");
    const dots = [...host.querySelectorAll(".fc-xy-dot")];
    const apply = () => {
      const q = normName(ui.find).trim();
      hits.innerHTML = "";
      if (q.length < 2) {
        dots.forEach((d) => d.classList.remove("fc-xy-dim", "fc-xy-hit"));
        count.textContent = "";
        return;
      }
      const hit = [];
      dots.forEach((d, i) => {
        const m = d.dataset.n.includes(q);
        d.classList.toggle("fc-xy-hit", m);
        d.classList.toggle("fc-xy-dim", !m);
        if (m) hit.push(i);
      });
      count.textContent = hit.length
        ? `${hit.length} match${hit.length === 1 ? "" : "es"}`
        : "no match";
      hit.slice(0, 8).forEach((i) => {
        const p = pts[i],
          cx = sx(p[0]),
          cy = sy(p[1]),
          right = cx > W - (narrow ? 120 : 140);
        hits.insertAdjacentHTML(
          "beforeend",
          `<text x="${r1(cx + (right ? -10 : 10))}" y="${r1(cy + 4)}" class="fc-t fc-t-strong fc-halo" text-anchor="${right ? "end" : "start"}">${esc(p[2])}</text>`,
        );
      });
    };
    host.querySelector(".fc-xy-find").addEventListener("input", (e) => {
      ui.find = e.target.value;
      apply();
    });
    host.querySelector(".fc-xy-size input")?.addEventListener("change", (e) => {
      ui.size = e.target.checked;
      dots.forEach((d, i) => d.setAttribute("r", r1(radius(pts[i]))));
    });
    apply();
  }

  Object.assign(FootIQChartParts, { scatterChart, xyChart });
})();
