/* ─────────────────────────────────────────────────────────────────────────────
   FootIQCharts — one SVG renderer for every chart on the Advanced Metrics tabs,
   Combination Play and Compare. The server (visuals/specs.py) sends small JSON
   specs; this file draws them in a single consistent, theme-aware style.

     FootIQCharts.render(hostElement, spec)

   Spec types: pitch, bars, hist, trend, rose, bloom, scatter, radar, grouped
   (shapes are documented at the top of visuals/specs.py).
   Pitch legends are clickable (toggle a layer), hovering a layer dims the rest,
   and every mark carries a tooltip.
   ───────────────────────────────────────────────────────────────────────────── */
const FootIQCharts = (() => {
  const {
    pitchChart,
    barsChart,
    histChart,
    trendChart,
    roseChart,
    bloomChart,
    scatterChart,
    xyChart,
    radarChart,
    groupedChart,
    empty,
    esc,
    pctColor,
  } = FootIQChartParts;

  // ═════════════════════════════════════════════════════════════════════════
  const RENDERERS = {
    pitch: pitchChart,
    bars: barsChart,
    hist: histChart,
    trend: trendChart,
    rose: roseChart,
    bloom: bloomChart,
    scatter: scatterChart,
    xy: xyChart,
    radar: radarChart,
    grouped: groupedChart,
  };

  function render(host, spec) {
    host.classList.add("fc-host");
    const fn = spec && RENDERERS[spec.type];
    if (!fn) {
      host.innerHTML = empty("No chart data");
      return;
    }
    try {
      fn(host, spec);
    } catch (err) {
      console.error("chart failed", spec && spec.type, err);
      host.innerHTML = empty("This chart could not be drawn");
    }
  }

  // Grid tiles that deserve the whole row (full pitches, the category comparison).
  const isWide = (spec) =>
    !!spec && ((spec.type === "pitch" && spec.view !== "half") || spec.type === "grouped");

  // Renders [{key,title,spec}] into a tile grid (used by the Player and Compare pages).
  function renderTiles(grid, charts) {
    grid.innerHTML = (charts || [])
      .map(
        (c) => `
      <div class="adv-chart-tile${isWide(c.spec) ? " adv-chart-tile-wide" : ""}">
        <div class="adv-chart-tile-title">${esc(c.title)}</div>
        <div class="adv-chart-tile-body"><div class="fc-host"></div></div>
      </div>`,
      )
      .join("");
    const hosts = grid.querySelectorAll(".fc-host");
    (charts || []).forEach((c, i) => render(hosts[i], c.spec));
  }

  return { render, renderTiles, pctColor };
})();
