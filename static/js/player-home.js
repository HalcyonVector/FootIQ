/**
 * The player page before a player is picked: draws the example pitch (/api/example-chances) and the
 * minutes curve, and starts each drawing once when it comes into view. Everything is readable without
 * the motion: with reduced motion, or if this file fails, the finished picture is what shows.
 */
(() => {
  const home = document.getElementById("finder-home");
  if (!home) return;
  const svg = (w, h, label, body) =>
    `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;

  // ── chances created by the example player, on the attacking part of the pitch ────────────────────
  const pitchBox = document.getElementById("shows-pitch");
  async function drawChances() {
    let d;
    try {
      d = await (await fetch("/api/example-chances")).json();
    } catch {
      d = null;
    }
    if (!d || d.error || !d.passes || !d.passes.length) {
      pitchBox.closest("figure").hidden = true;
      return;
    }
    // portrait: the goal is at the top, 10 units to a metre, from 63 m out
    const K = 10,
      TOP = 25,
      X = (y) => (100 - y) * 0.68 * K,
      Y = (x) => TOP + (105 - x * 1.05) * K;
    const W = 680,
      H = TOP + 63 * K;
    const box = (x, y0, y1) => `M${X(y1)} ${Y(100)}V${Y(x)}H${X(y0)}V${Y(100)}`;
    const D = Math.sqrt(9.15 ** 2 - (Y(83) - Y(88.5)) ** 2 / K ** 2) * K;
    const stripes = [0, 2, 4, 6, 8, 10]
      .map((i) => `<rect x="0" y="${TOP + i * 52.5}" width="${W}" height="52.5"/>`)
      .join("");
    const lines =
      `<path d="M0 ${H}V${TOP}H${W}V${H}${box(83, 21.1, 78.9)}${box(94.2, 36.8, 63.2)}M${340 - D} ${Y(83)}A${9.15 * K} ${9.15 * K} 0 0 0 ${340 + D} ${Y(83)}"/>` +
      `<path class="goal" d="M${X(54.8)} ${TOP}V5H${X(45.2)}V${TOP}"/><path d="M0 ${Y(50)}H${W}"/>`;
    const goals = d.passes.filter((p) => p[4]).length;
    const pass = ([x, y, ex, ey, goal], i) => {
      const x0 = X(y).toFixed(1),
        y0 = Y(x).toFixed(1),
        x1 = X(ey).toFixed(1),
        y1 = Y(ex).toFixed(1);
      return `<g class="pass${goal ? " led" : ""}" style="transform-origin:${x0}px ${y0}px;--d:${(i * 9) % 900}ms"><path d="M${x0} ${y0}L${x1} ${y1}"/><circle cx="${x1}" cy="${y1}" r="${goal ? 7 : 4.5}"/></g>`;
    };
    const order = [...d.passes].sort((a, b) => a[4] - b[4]); // goals drawn last, on top
    pitchBox.innerHTML = svg(
      W,
      H,
      `Pitch map of the ${d.passes.length} chances ${d.name} created in ${d.season}; ${goals} led to a goal`,
      `<g class="turf">${stripes}</g><g class="chalk">${lines}</g>${order.map(pass).join("")}`,
    );
    document.getElementById("shows-cap").innerHTML =
      `The ${d.passes.length} passes by ${d.name} that led straight to a shot in the ${d.season} ${d.league}. <b>The ${goals} in yellow became goals.</b>`;
  }

  // ── how much a player's own number counts after m minutes ────────────────────────────────────────
  const trustBox = document.getElementById("trust-chart"),
    trust = window.TRUST || [];
  function drawTrust() {
    if (!trust.length) {
      trustBox.parentElement.hidden = true;
      return;
    }
    const W = Math.round(trustBox.clientWidth),
      H = 280,
      L = 42,
      R = 12,
      T = 14,
      B = 34,
      maxM = 3000;
    const x = (m) => L + ((W - L - R) * m) / maxM,
      y = (v) => T + (H - T - B) * (1 - v / 100);
    const grid = [0, 50, 100]
      .map(
        (v) =>
          `<path class="grid" d="M${L} ${y(v)}H${W - R}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`,
      )
      .join("");
    const ticks = [0, 1000, 2000, 3000]
      .map(
        (m) =>
          `<text x="${x(m)}" y="${H - 10}" text-anchor="${m === 0 ? "start" : m === maxM ? "end" : "middle"}">${m.toLocaleString("en-GB")}${m === maxM ? " min" : ""}</text>`,
      )
      .join("");
    const curves = trust
      .map((t, i) => {
        const at = t.points.find((p) => p[0] === 900) || t.points[9];
        return (
          `<g class="curve${i ? "" : " main"}"><path d="M${t.points.map(([m, v]) => `${x(m).toFixed(1)} ${y(v).toFixed(1)}`).join("L")}"/></g>` +
          `<circle class="mark${i ? "" : " main"}" cx="${x(at[0])}" cy="${y(at[1])}" r="5"/>` +
          `<text class="name" x="${x(at[0]) + 10}" y="${y(at[1]) + (i ? -20 : 26)}">${t.label}: ${Math.round(at[1])}%</text>`
        );
      })
      .join("");
    trustBox.innerHTML = svg(
      W,
      H,
      trust
        .map(
          (t) =>
            `${t.label}: ${Math.round(t.points[9][1])}% at 900 minutes, ${Math.round(t.points.at(-1)[1])}% at 3,000`,
        )
        .join(". "),
      grid + ticks + curves,
    );
  }

  // ── start each drawing when it is seen ───────────────────────────────────────────────────────────
  function watch() {
    const still =
      matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window);
    home.querySelectorAll("[data-draw]").forEach((el) => {
      if (still) return;
      el.classList.add("wait");
      const io = new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            if (e.isIntersecting) {
              io.disconnect();
              requestAnimationFrame(() => el.classList.remove("wait"));
            }
          }),
        { rootMargin: "0px 0px -18% 0px" },
      );
      io.observe(el);
    });
  }

  let started = false;
  function start() {
    if (started || home.hidden) return;
    started = true;
    watch();
    drawTrust();
    drawChances();
    let w = trustBox.clientWidth;
    new ResizeObserver(() => {
      if (trustBox.clientWidth && trustBox.clientWidth !== w) {
        w = trustBox.clientWidth;
        drawTrust();
      }
    }).observe(trustBox);
  }

  // The scripts in player/ call this whenever a profile opens or closes
  window.showFinderHome = (on) => {
    home.hidden = !on;
    start();
  };
  start();
})();
