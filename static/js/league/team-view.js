// The team page: form, squad, results, style and pitch drawings.
(() => {
  const {
    $,
    RES_COL,
    esc,
    playerUrl,
    teamUrl,
    barScale,
    fmtStyle,
    rankWord,
    q,
    ordinal,
    signed,
    formDots,
  } = FootIQLeagueParts;

  // ── Team page ─────────────────────────────────────────────────────────────
  function tile(label, value, sub) {
    return `<div class="ov-tile"><div class="ov-tile-val">${value}</div><div class="ov-tile-lbl">${label}</div>${sub ? `<div class="ov-tile-sub">${sub}</div>` : ""}</div>`;
  }

  function renderForm(results) {
    const page = Math.min(window.innerWidth, 1440),
      room = $("tm-form").clientWidth || (window.innerWidth > 900 ? page / 2 - 90 : page - 70), // drawn while the page is still hidden
      narrow = room < 480; // phone: half-width canvas, readable text
    const W = narrow ? 380 : Math.round(room / 1.15),
      H = narrow ? 170 : 190,
      padB = 24,
      mid = (H - padB) / 2,
      slot = W / results.length;
    const letters = slot >= 12; // H/A under each bar only when there is room (the tooltip has it too)
    const bw = Math.min(slot * 0.68, 22);
    const maxGd = Math.max(3, ...results.map((r) => Math.abs(r.gf - r.ga)));
    let g = `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" class="ov-grid"/>`;
    results.forEach((r, i) => {
      const cx = slot * i + slot / 2,
        gd = r.gf - r.ga;
      const h = Math.max(3, (Math.abs(gd) / maxGd) * (mid - 6));
      const y = gd >= 0 ? mid - h : mid;
      const tip = `${r.date} · ${r.home ? "H" : "A"} vs ${r.opp} ${r.gf}–${r.ga}${r.xga === null ? "" : ` · xG ${r.xgf.toFixed(1)}–${r.xga.toFixed(1)}`}`;
      g += `<rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${h}" rx="3" fill="${RES_COL[r.result]}" class="ov-bar"><title>${esc(tip)}</title></rect>`;
      if (letters)
        g += `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="ov-axis">${r.home ? "H" : "A"}</text>`;
    });
    $("tm-form").innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" class="ov-svg${narrow ? " ov-narrow" : ""}" role="img" aria-label="Goal difference by match">${g}</svg>`;
  }

  function renderSquad(squad, league, season) {
    const cols = [
      ["Player", "name", false],
      ["Pos", "position", false],
      ["Apps", "apps", true],
      ["Starts", "starts", true],
      ["Mins", "minutes", true],
      ["G", "goals", true],
      ["A", "assists", true],
      ["xG", "xg", true],
      ["xA", "xa", true],
      ["Rating", "rating", true],
      ["Y/R", "yellow", true],
    ];
    let sortKey = "minutes",
      sortDir = -1;
    const draw = () => {
      const sorted = [...squad].sort((a, b) => {
        const x = a[sortKey],
          y = b[sortKey];
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (typeof x === "string" ? x.localeCompare(y) : x - y) * sortDir;
      });
      const head = cols
        .map(
          ([l, k]) =>
            `<th data-k="${k}" class="lg-sort${k === sortKey ? " active" : ""}">${l}${k === sortKey ? (sortDir < 0 ? " ▾" : " ▴") : ""}</th>`,
        )
        .join("");
      const body = sorted
        .map(
          (p) => `<tr>
        <td><a href="${playerUrl(p.player_id, league, season)}">${esc(p.name)}</a></td><td>${esc(p.position || "–")}</td>
        <td>${p.apps}</td><td>${p.starts}</td><td>${p.minutes.toLocaleString()}</td><td>${p.goals}</td><td>${p.assists}</td>
        <td>${p.xg.toFixed(1)}</td><td>${p.xa.toFixed(1)}</td>
        <td style="--pc:${FootIQOverview.draw.ratingColor(p.rating)}">${p.rating === null ? "–" : p.rating.toFixed(2)}</td>
        <td>${p.yellow}/${p.red}</td></tr>`,
        )
        .join("");
      $("tm-squad").innerHTML =
        `<table class="ov-table squad-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
      $("tm-squad")
        .querySelectorAll("th[data-k]")
        .forEach(
          (th) =>
            (th.onclick = () => {
              const k = th.dataset.k;
              sortDir = k === sortKey ? -sortDir : k === "name" || k === "position" ? 1 : -1;
              sortKey = k;
              draw();
            }),
        );
    };
    draw();
  }

  function renderResults(results, league, season) {
    const rows = [...results]
      .reverse()
      .map(
        (r) => `<tr>
      <td>${esc(r.date)}</td><td>${r.home ? "H" : "A"}</td>
      <td><a href="${teamUrl(league, season, r.opp)}">${esc(r.opp)}</a></td>
      <td><b style="--pc:${RES_COL[r.result]}">${r.result}</b></td><td>${r.gf}–${r.ga}</td>
      <td>${r.xgf.toFixed(2)}</td><td>${r.xga === null ? "–" : r.xga.toFixed(2)}</td></tr>`,
      )
      .join("");
    $("tm-results").innerHTML =
      `<table class="ov-table lg-results"><thead><tr><th>Date</th><th>Venue</th><th>Opponent</th><th>Res</th><th>Score</th><th>xG</th><th>xGA</th></tr></thead>
      <tbody>${rows}</tbody></table>`;
  }

  async function renderTeamStyle(league, season, team) {
    let d;
    try {
      d = await (await fetch(`/api/team-styles?${new URLSearchParams({ league, season })}`)).json();
    } catch {
      return;
    }
    const me = d && d.teams && d.teams.find((t) => t.team === team);
    if (!me) return;
    const n = d.teams.length;
    $("tm-style-sub").textContent =
      `ranked among the ${n} teams in this competition; a full bar is the highest value, the line marks the average`;
    const shown = d.metrics.filter(
      (m) => me.values[m.key] !== null && me.values[m.key] !== undefined,
    );
    const tile = (m) => {
      const rank = me.ranks[m.key];
      const all = d.teams.map((t) => t.values[m.key]).filter((v) => v !== null && v !== undefined);
      const bar = barScale(all),
        avg = all.reduce((a, v) => a + v, 0) / all.length;
      return `<div class="tm-style-tile" title="${esc(m.desc)}">
        <div class="tm-style-label">${esc(m.label)}</div>
        <div class="tm-style-val">${fmtStyle(m, me.values[m.key])}</div>
        <div class="tm-style-bar" title="Average ${esc(fmtStyle(m, avg))}, highest ${esc(fmtStyle(m, Math.max(...all)))}">${bar.fill(me.values[m.key])}<b style="left:${bar.pos(avg).toFixed(1)}%"></b></div>
        <div class="tm-style-foot"><span class="tm-style-rank">${rankWord(m, rank, n)}</span>
          <a class="tm-style-more" href="/league?${new URLSearchParams({ league, season, tab: "style" })}" aria-label="Compare ${esc(m.label)} across teams">compare →</a></div>
      </div>`;
    };
    const groups = [...new Set(shown.map((m) => m.group || "Other"))];
    $("tm-style").innerHTML = groups
      .map((g) => {
        const own = shown.filter((m) => (m.group || "Other") === g),
          cols = own.length > 7 ? Math.ceil(own.length / 2) : own.length; // one full row, or two
        return `<div class="tm-style-group" style="--n:${cols};--c:${cols}"><div class="tm-style-group-title">${esc(g)}</div>
      <div class="tm-style-grid">${own.map(tile).join("")}</div></div>`;
      })
      .join("");
    $("tm-style-card").style.display = "block";
    renderAttack(me, d.teams);
  }

  // ── Full pitch (attacking left to right; Opta y=100 is the attacking team's left, drawn at the top) ──
  const PW = 1050,
    PH = 680;
  const px = (x) => (x / 100) * PW,
    py = (y) => ((100 - y) / 100) * PH;
  function pitchSVG(inner, extraClass = "") {
    const box = (x0, w, h) =>
      `<rect x="${x0}" y="${(PH - h) / 2}" width="${w}" height="${h}" class="tm-pl"/>`;
    return `<svg viewBox="-12 -12 ${PW + 24} ${PH + 24}" class="ov-svg tm-pitch ${extraClass}">
      <rect x="0" y="0" width="${PW}" height="${PH}" class="tm-pitch-bg"/>
      <rect x="0" y="0" width="${PW}" height="${PH}" class="tm-pl"/><line x1="${PW / 2}" x2="${PW / 2}" y1="0" y2="${PH}" class="tm-pl"/>
      <circle cx="${PW / 2}" cy="${PH / 2}" r="91.5" class="tm-pl"/>
      ${box(0, 165, 403)}${box(PW - 165, 165, 403)}${box(0, 55, 183)}${box(PW - 55, 55, 183)}
      ${inner}</svg>`;
  }

  function renderAttack(me, all) {
    const a = me.attack;
    if (!a) return;
    const avg = (k) => {
      const v = all.map((t) => t.attack && t.attack[k]).filter((x) => x != null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const lane = (y0, y1, share, label, key) => {
      const op = 0.12 + 0.6 * (share / 100);
      const diff = avg(key) == null ? "" : ` (league ${avg(key).toFixed(0)}%)`;
      return `<rect x="${px(66.7)}" y="${py(y1)}" width="${px(100) - px(66.7)}" height="${py(y0) - py(y1)}" fill="#d0718a" fill-opacity="${op.toFixed(2)}"/>
        <text x="${px(83.3)}" y="${(py(y0) + py(y1)) / 2 + 4}" class="tm-lane-t" text-anchor="middle">${share.toFixed(0)}%</text>
        <text x="${px(83.3)}" y="${(py(y0) + py(y1)) / 2 + 40}" class="tm-lane-s" text-anchor="middle">${esc(label + diff)}</text>`;
    };
    const arrow = `<line x1="${px(20)}" x2="${px(55)}" y1="${PH / 2}" y2="${PH / 2}" class="tm-arrow" marker-end="url(#tm-arr)"/>
      <defs><marker id="tm-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#94a3b8"/></marker></defs>`;
    $("tm-attack").innerHTML = pitchSVG(
      lane(66.7, 100, a.left, "left", "left") +
        lane(33.3, 66.7, a.centre, "centre", "centre") +
        lane(0, 33.3, a.right, "right", "right") +
        `<line x1="${px(66.7)}" x2="${px(66.7)}" y1="0" y2="${PH}" class="tm-pl tm-pl-strong"/>` +
        arrow,
    );
    $("tm-attack-note").textContent =
      `${a.entries_per_match} completed passes into the final third and ${a.box_per_match} into the box per match. Left and right are from the team's point of view, attacking to the right.`;
    $("tm-attack-card").style.display = "block";
  }

  function renderHomeAway(results) {
    if (!results || !results.length) return;
    const split = (home) => {
      const r = results.filter((m) => !!m.home === home),
        n = r.length;
      if (!n) return null;
      const pts = r.reduce((s, m) => s + (m.result === "W" ? 3 : m.result === "D" ? 1 : 0), 0);
      const xg = r.reduce((s, m) => s + (m.xgf || 0), 0),
        xga = r.reduce((s, m) => s + (m.xga || 0), 0);
      const w = r.filter((m) => m.result === "W").length,
        d = r.filter((m) => m.result === "D").length;
      return {
        n,
        ppg: pts / n,
        rec: `${w}-${d}-${n - w - d}`,
        gf: r.reduce((s, m) => s + m.gf, 0),
        ga: r.reduce((s, m) => s + m.ga, 0),
        xg: xg / n,
        xga: xga / n,
      };
    };
    const h = split(true),
      a = split(false);
    if (!h || !a) return;
    const row = (label, fh, fa, better) => {
      const hv = fh(h),
        av = fa(a);
      return `<tr><td>${label}</td><td class="${better(h, a) > 0 ? "tm-ha-best" : ""}">${hv}</td><td class="${better(h, a) < 0 ? "tm-ha-best" : ""}">${av}</td></tr>`;
    };
    $("tm-ha").innerHTML =
      `<table class="ov-table tm-ha-table"><thead><tr><th></th><th>Home</th><th>Away</th></tr></thead><tbody>
      ${row(
        "Matches",
        (s) => s.n,
        (s) => s.n,
        () => 0,
      )}
      ${row(
        "Record (W-D-L)",
        (s) => s.rec,
        (s) => s.rec,
        () => 0,
      )}
      ${row(
        "Points per match",
        (s) => s.ppg.toFixed(2),
        (s) => s.ppg.toFixed(2),
        (x, y) => x.ppg - y.ppg,
      )}
      ${row(
        "Goals",
        (s) => `${s.gf}:${s.ga}`,
        (s) => `${s.gf}:${s.ga}`,
        (x, y) => (x.gf - x.ga) / x.n - (y.gf - y.ga) / y.n,
      )}
      ${row(
        "xG per match",
        (s) => s.xg.toFixed(2),
        (s) => s.xg.toFixed(2),
        (x, y) => x.xg - y.xg,
      )}
      ${row(
        "xG against per match",
        (s) => s.xga.toFixed(2),
        (s) => s.xga.toFixed(2),
        (x, y) => y.xga - x.xga,
      )}
      </tbody></table>`;
    $("tm-ha-card").style.display = "block";
  }

  async function renderNetwork(league, season, team) {
    let d;
    try {
      d = await (
        await fetch(`/api/team-network?${new URLSearchParams({ league, season, team })}`)
      ).json();
    } catch {
      return;
    }
    if (!d || !d.nodes || d.nodes.length < 3) return;
    const maxN = Math.max(1, ...d.edges.map((e) => e.n)),
      maxP = Math.max(1, ...d.nodes.map((n) => n.passes || 0));
    const byId = Object.fromEntries(d.nodes.map((n) => [n.id, n]));
    const last = (name) => {
      const parts = String(name).split(" ");
      return parts.length > 1 ? parts.slice(1).join(" ") : name;
    };
    const edges = d.edges
      .filter((e) => e.n >= maxN * 0.18)
      .slice(0, 30)
      .map((e) => {
        const a = byId[e.a],
          b = byId[e.b],
          f = e.n / maxN;
        return `<line x1="${px(a.x).toFixed(1)}" y1="${py(a.y).toFixed(1)}" x2="${px(b.x).toFixed(1)}" y2="${py(b.y).toFixed(1)}"
        stroke="#d0718a" stroke-opacity="${(0.2 + 0.65 * f).toFixed(2)}" stroke-width="${(1.5 + 11 * f).toFixed(1)}" stroke-linecap="round">
        <title>${esc(`${a.name} and ${b.name}: ${e.n} passes`)}</title></line>`;
      })
      .join("");
    const nodes = d.nodes
      .map((n) => {
        const r = 14 + 16 * Math.sqrt((n.passes || 0) / maxP);
        return `<g><circle cx="${px(n.x).toFixed(1)}" cy="${py(n.y).toFixed(1)}" r="${r.toFixed(1)}" class="tm-node">
          <title>${esc(`${n.name} (${n.position || ""}), ${n.minutes} minutes, ${n.passes} passes with these teammates`)}</title></circle>
        <text x="${px(n.x).toFixed(1)}" y="${(py(n.y) + r + 24).toFixed(1)}" class="tm-node-t" text-anchor="middle">${esc(last(n.name))}</text></g>`;
      })
      .join("");
    $("tm-net").innerHTML = pitchSVG(edges + nodes);
    $("tm-net-card").style.display = "block";
  }

  async function renderTeamShots(league, season, team) {
    let d;
    try {
      d = await (
        await fetch(`/api/team-shots?${new URLSearchParams({ league, season, team })}`)
      ).json();
    } catch {
      return;
    }
    const shots = (d && d.shots) || [];
    if (!shots.length || typeof FootIQOverview === "undefined") return;
    $("tm-shots").innerHTML = FootIQOverview.draw.shotMap(shots, "all", 0.75);
    const n = shots.length,
      xg = shots.reduce((s, x) => s + (x.xg || 0), 0),
      g = shots.filter((x) => x.outcome === "goal").length;
    const box = shots.filter((x) => x.x >= 83 && x.y >= 21 && x.y <= 79).length;
    $("tm-shot-sum").innerHTML =
      `<b>${n}</b> shots · <b>${g}</b> goals · <b>${xg.toFixed(1)}</b> xG · <b>${(xg / n).toFixed(2)}</b> xG/shot · <b>${Math.round((100 * box) / n)}%</b> from inside the box`;
    $("tm-shots-card").style.display = "block";
  }

  async function initTeam() {
    const league = q.get("league") || "Premier League",
      season = q.get("season") || window.DEFAULT_SEASON || window.SEASONS[0],
      team = q.get("team") || "";
    const fail = (msg) => {
      $("tm-error-msg").textContent = msg;
      $("tm-error").style.display = "block";
    };
    if (!team) return fail("No team selected.");
    let res, data;
    try {
      res = await fetch(`/api/team?${new URLSearchParams({ league, season, team })}`);
      data = await res.json();
    } catch {
      return fail("Could not load this team.");
    }
    if (!res.ok || data.error)
      return fail(
        data.error === "team not found"
          ? `No matches found for ${team} in ${season}.`
          : "Could not load this team.",
      );

    const name = (window.LEAGUES.find((l) => l.id === league) || {}).name || league;
    document.title = `${team} ${season} | FootIQ`;
    $("tm-title").textContent = team;
    $("tm-eyebrow").textContent = `${name} · ${season}`;
    const r = data.record;
    $("tm-sub").innerHTML =
      `${data.cup ? "" : `${ordinal(data.pos)} of ${data.teams}, `}${r.points} pts from ${r.played} matches, ` +
      `<a href="/league?${new URLSearchParams({ league, season })}">Full Table</a>`;
    $("tm-tiles").innerHTML = [
      tile("Record", `${r.won}-${r.drawn}-${r.lost}`, "W-D-L"),
      tile("Goals", `${r.gf}:${r.ga}`, `${signed(r.gd)} difference`),
      tile("Points", r.points, `${(r.points / r.played).toFixed(2)} per match`),
      tile("xG for", r.xgf.toFixed(1), `${signed(Math.round((r.gf - r.xgf) * 10) / 10)} vs goals`),
      tile(
        "xG against",
        r.xga.toFixed(1),
        `${signed(Math.round((r.xga - r.ga) * 10) / 10)} vs conceded`,
      ),
      tile("Form", formDots(r.form), "last 5"),
    ].join("");
    renderForm(data.results);
    renderTeamStyle(league, season, team);
    renderHomeAway(data.results);
    renderNetwork(league, season, team);
    renderTeamShots(league, season, team);
    renderSquad(data.squad, league, season);
    renderResults(data.results, league, season);
    $("tm-body").style.display = "block";
  }

  Object.assign(FootIQLeagueParts, { initTeam });
})();
