// The league page: table, team styles and the team plots.
(() => {
  const { esc, $, barScale, teamUrl, fmtStyle, signed, formDots, q } = FootIQLeagueParts;

  // Team quadrant plots: every team in the competition on two style measures, median lines splitting
  // the four corners. y "low" measures (pressing, xG against) are flipped so up always means more of the good thing.
  const TEAM_PLOTS = [
    {
      id: "poss_press",
      title: "Possession vs pressing",
      x: "possession",
      y: "ppda",
      q: "Who keeps the ball, who hunts it down, and who does both?",
      c: {
        tr: "Control and press",
        tl: "Press and counter",
        br: "Patient possession",
        bl: "Sit deep",
      },
    },
    {
      id: "xg_xga",
      title: "Chances created vs chances conceded",
      x: "xg",
      y: "xga",
      q: "Who creates the most and gives away the least?",
      c: { tr: "Dominant", tl: "Solid but blunt", br: "Open and dangerous", bl: "Struggling" },
    },
    {
      id: "height_press",
      title: "Ball-winning height vs pressing",
      x: "def_height",
      y: "ppda",
      q: "Who presses high, and who waits in a low block?",
      c: {
        tr: "High press",
        tl: "Aggressive mid-block",
        br: "High line, passive",
        bl: "Deep block",
      },
    },
    {
      id: "poss_direct",
      title: "Possession vs directness",
      x: "possession",
      y: "directness",
      q: "Who has the ball and goes forward with it fast, and who keeps it patiently?",
      c: {
        tr: "Dominant and direct",
        tl: "Direct, little ball",
        br: "Patient build-up",
        bl: "Low tempo, little ball",
      },
    },
    {
      id: "volume_quality",
      title: "Shot volume vs shot quality",
      x: "shots",
      y: "xg_per_shot",
      q: "Who shoots a lot, and who waits for good chances?",
      c: {
        tr: "Many good chances",
        tl: "Few, high quality",
        br: "Shoot from anywhere",
        bl: "Little threat",
      },
    },
    {
      id: "territory_threat",
      title: "Territory vs threat",
      x: "final_third",
      y: "xg",
      q: "Who plays in the opponent's third, and who turns it into chances?",
      c: {
        tr: "Camp in and create",
        tl: "Efficient counter",
        br: "Territory without threat",
        bl: "Pinned back",
      },
    },
    {
      id: "length_aerial",
      title: "Pass length vs aerial duels won",
      x: "pass_length",
      y: "aerial_win",
      q: "Who plays long and wins the ball in the air?",
      c: {
        tr: "Long ball, won in the air",
        tl: "Short but strong in the air",
        br: "Long, loses the duels",
        bl: "Short, weak in the air",
      },
    },
    {
      id: "accuracy_takeons",
      title: "Pass accuracy vs take-ons",
      x: "pass_accuracy",
      y: "takeons",
      q: "Who keeps it tidy, and who takes players on?",
      c: { tr: "Tidy and daring", tl: "Dribbling sides", br: "Tidy passers", bl: "Neither" },
    },
    {
      id: "regains_xg",
      title: "Winning the ball high vs creating chances",
      x: "high_regains",
      y: "xg",
      q: "Does winning the ball in the final third turn into chances?",
      c: {
        tr: "Press into chances",
        tl: "Create without pressing",
        br: "Press, little end product",
        bl: "Neither",
      },
    },
    {
      id: "tackles_interceptions",
      title: "Tackling vs intercepting",
      x: "tackles",
      y: "interceptions",
      q: "Does a team win the ball by going in, or by reading the pass?",
      c: { tr: "Active ball-winners", tl: "Read the game", br: "Tackle-heavy", bl: "Passive" },
    },
    {
      id: "setpiece_aerial",
      title: "Set-piece threat vs aerial duels won",
      x: "setpiece_xg",
      y: "aerial_win",
      q: "Who gets its chances from set pieces, and does it win in the air?",
      c: {
        tr: "Set-piece specialists",
        tl: "Strong in the air, open-play chances",
        br: "Set pieces without the height",
        bl: "Open play, on the ground",
      },
    },
    {
      id: "box_volume",
      title: "Box entries vs shots from the box",
      x: "box_passes",
      y: "box_shots",
      q: "Who gets the ball into the box, and who shoots from there?",
      c: {
        tr: "Live in the box",
        tl: "Few entries, shoot close",
        br: "Enter often, shoot from range",
        bl: "Outside shooters",
      },
    },
    {
      id: "release_prog",
      title: "Speed of passing vs progression",
      x: "release",
      y: "prog_passes",
      q: "Who moves it quickly, and who moves it forward?",
      c: {
        tr: "Quick and forward",
        tl: "Forward, takes its time",
        br: "Quick, sideways",
        bl: "Slow and safe",
      },
    },
    {
      id: "xgd_ppm",
      title: "Performance vs results",
      x: "xgd",
      y: "ppm",
      q: "Are the results in line with how well a team plays? Top left: more points than its xG difference suggests; bottom right: fewer.",
      c: { tr: "Good and winning", tl: "Winning above its level", br: "Unlucky", bl: "Struggling" },
    },
  ];

  // Options grouped by theme (the dropdown shows a heading per group).
  const groupedOptions = (items, val, label, group) => {
    const groups = [...new Set(items.map(group))];
    return groups
      .map(
        (g) =>
          `<optgroup label="${esc(g)}">${items
            .filter((i) => group(i) === g)
            .map((i) => `<option value="${esc(val(i))}">${esc(label(i))}</option>`)
            .join("")}</optgroup>`,
      )
      .join("");
  };
  const PLOT_GROUP = (p) =>
    ({
      poss_press: "Style",
      height_press: "Style",
      poss_direct: "Style",
      release_prog: "Style",
      length_aerial: "Style",
      accuracy_takeons: "Style",
      tackles_interceptions: "Defending",
      regains_xg: "Attack and pressing",
      xg_xga: "Output",
      volume_quality: "Output",
      territory_threat: "Output",
      box_volume: "Output",
      setpiece_aerial: "Output",
      xgd_ppm: "Results",
    })[p.id] || "Other";

  function drawTeamPlot(league, season) {
    if (!styleData) return;
    const plot = TEAM_PLOTS.find((p) => p.id === $("lg-map").value) || TEAM_PLOTS[0];
    const mx = styleData.metrics.find((m) => m.key === plot.x),
      my = styleData.metrics.find((m) => m.key === plot.y);
    $("lg-map-desc").textContent = plot.q;
    const pts = styleData.teams
      .filter((t) => t.values[plot.x] != null && t.values[plot.y] != null)
      .map((t) => [
        t.values[plot.x],
        t.values[plot.y],
        t.team,
        "",
        0,
        league,
        season,
        "team",
        t.matches,
      ]);
    FootIQCharts.render($("lg-map-chart"), {
      type: "xy",
      team: true,
      sub: `${pts.length} teams. Dashed lines are the medians. Click a team for its page.`,
      xlabel: mx.label,
      ylabel: my.label,
      xunit: mx.unit,
      yunit: my.unit,
      xinvert: mx.order === "low",
      yinvert: my.order === "low",
      colors: { team: "#d0718a" },
      corners: plot.c,
      points: pts,
      note: `${mx.label}: ${mx.desc} ${my.label}: ${my.desc}`,
    });
  }

  // How every team in the competition plays, ranked on one chosen measure at a time.
  let styleData = null;
  let styleToken = 0,
    tableToken = 0; // a slow answer for the previous competition must not draw over the new one
  async function loadStyles(league, season) {
    const mine = ++styleToken;
    styleData = null;
    $("lg-style").innerHTML = '<div class="ov-empty">Loading…</div>';
    try {
      const d = await (
        await fetch(`/api/team-styles?${new URLSearchParams({ league, season })}`)
      ).json();
      if (mine !== styleToken) return;
      if (d.error || !d.teams) throw new Error(d.error || "no data");
      styleData = d;
    } catch {
      if (mine !== styleToken) return;
      if (typeof FootIQUI !== "undefined")
        FootIQUI.error($("lg-style"), "Could not load the team styles.", () =>
          loadStyles(league, season),
        );
      return;
    }
    const sel = $("lg-metric");
    if (!sel.options.length)
      sel.innerHTML = groupedOptions(
        styleData.metrics,
        (m) => m.key,
        (m) => m.label,
        (m) => m.group || "Other",
      );
    sel.onchange = () => drawStyles(league, season);
    const mp = $("lg-map");
    if (mp && !mp.options.length)
      mp.innerHTML = groupedOptions(
        TEAM_PLOTS,
        (p) => p.id,
        (p) => p.title,
        PLOT_GROUP,
      );
    if (mp) mp.onchange = () => drawTeamPlot(league, season);
    if (typeof upgradeSelects === "function") upgradeSelects(); // the site's own dropdown, with group headings
    drawStyles(league, season);
    if ($("lg-map-panel") && $("lg-map-panel").style.display === "block")
      drawTeamPlot(league, season);
  }

  function drawStyles(league, season) {
    if (!styleData) return;
    const m = styleData.metrics.find((x) => x.key === $("lg-metric").value) || styleData.metrics[0];
    $("lg-metric-desc").textContent = m.desc;
    const rows = styleData.teams
      .filter((t) => t.values[m.key] !== null && t.values[m.key] !== undefined)
      .sort((a, b) => a.ranks[m.key] - b.ranks[m.key]);
    if (!rows.length) {
      $("lg-style").innerHTML = '<div class="ov-empty">No data for this measure.</div>';
      return;
    }
    const bar = barScale(rows.map((r) => r.values[m.key]));
    $("lg-style").innerHTML = `<div class="lg-style-list">${rows
      .map(
        (r, i) => `
      <div class="lg-style-row" style="--i:${i}">
        <span class="lg-style-rank">${r.ranks[m.key]}</span>
        <a class="lg-style-team" href="${teamUrl(league, season, r.team)}">${esc(r.team)}</a>
        <span class="lg-style-bar">${bar.fill(r.values[m.key])}${bar.zero}</span>
        <span class="lg-style-val">${fmtStyle(m, r.values[m.key])}</span>
      </div>`,
      )
      .join("")}</div>`;
  }

  function showTab(tab) {
    document
      .querySelectorAll(".lg-tab")
      .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    $("lg-style-panel").style.display = tab === "style" ? "block" : "none";
    $("lg-map-panel").style.display = tab === "map" ? "block" : "none";
    $("lg-table-panel").style.display = tab === "table" ? "block" : "none";
    try {
      const u = new URL(location.href);
      u.searchParams.set("tab", tab);
      history.replaceState(null, "", u);
    } catch {
      /* non-fatal */
    }
    const league = $("lg-league").value,
      season = $("lg-season").value;
    if ((tab === "style" || tab === "map") && !styleData) loadStyles(league, season);
    else if (tab === "map") drawTeamPlot(league, season);
  }

  // ── League table ──────────────────────────────────────────────────────────
  async function loadTable() {
    const mine = ++tableToken;
    const league = $("lg-league").value,
      season = $("lg-season").value;
    try {
      const tab = new URLSearchParams(location.search).get("tab");
      history.replaceState(
        null,
        "",
        `/league?${new URLSearchParams({ league, season, ...(tab ? { tab } : {}) })}`,
      );
    } catch {
      /* non-fatal */
    }
    const section = $("lg-section");
    styleData = null;
    styleToken++; // styles still loading for the previous competition are dropped
    if (
      ($("lg-style-panel") && $("lg-style-panel").style.display === "block") ||
      ($("lg-map-panel") && $("lg-map-panel").style.display === "block")
    )
      loadStyles(league, season);
    let data;
    try {
      data = await (
        await fetch(`/api/league-table?${new URLSearchParams({ league, season })}`)
      ).json();
    } catch {
      return;
    }
    if (mine !== tableToken) return;
    section.style.display = "block";
    const name = (window.LEAGUES.find((l) => l.id === league) || {}).name || league;
    $("lg-title").textContent = `${name}, ${season}`;
    if (!data.table || !data.table.length) {
      $("lg-table").innerHTML =
        '<div class="ov-empty">No matches for this competition and season yet.</div>';
      $("lg-note").textContent = "";
      return;
    }
    $("lg-note").textContent = data.cup
      ? "Cup competition: this adds up every match each team played, so it is not the official group or knockout standing."
      : `Built from ${data.table.reduce((a, r) => a + r.played, 0) / 2} matches with event data; a match missing from the source is missing here too.`;
    const rows = data.table
      .map(
        (r) => `<tr>
      <td class="lg-pos">${r.pos}</td>
      <td class="lg-team"><a href="${teamUrl(league, season, r.team)}">${esc(r.team)}</a></td>
      <td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td>
      <td>${r.gf}</td><td>${r.ga}</td><td class="${r.gd > 0 ? "lg-pos-gd" : r.gd < 0 ? "lg-neg-gd" : ""}">${signed(r.gd)}</td>
      <td class="lg-pts">${r.points}</td>
      <td>${r.xgf.toFixed(1)}</td><td>${r.xga.toFixed(1)}</td>
      <td class="lg-form-cell">${formDots(r.form)}</td></tr>`,
      )
      .join("");
    $("lg-table").innerHTML = `<table class="ov-table lg-table"><thead><tr>
      <th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th>
      <th>xG</th><th>xGA</th><th>Form</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function initLeague() {
    const lg = $("lg-league"),
      se = $("lg-season");
    if (q.get("league") && [...lg.options].some((o) => o.value === q.get("league")))
      lg.value = q.get("league");
    if (q.get("season") && [...se.options].some((o) => o.value === q.get("season")))
      se.value = q.get("season");
    lg.addEventListener("change", loadTable);
    se.addEventListener("change", loadTable);
    document
      .querySelectorAll(".lg-tab")
      .forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    if (typeof upgradeSelects === "function") upgradeSelects();
    loadTable();
    showTab(["style", "map", "table"].includes(q.get("tab")) ? q.get("tab") : "style"); // opens on How they play
  }

  Object.assign(FootIQLeagueParts, { initLeague });
})();
