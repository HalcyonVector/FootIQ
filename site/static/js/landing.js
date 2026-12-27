/* FootIQ landing page: one continuous shot over one season's goals.
   Every ball is a real goal. In the opening each lies where it was struck and flies, at its own minute,
   to where it crossed the line. Scrolling moves one camera and lets the same balls settle into what each
   page of the app does with them: one player's goals, two players, every club, look-alikes, a ranking.
   The drawing itself is in landing-gl.js. */
(() => {
  const $ = (id) => document.getElementById(id);
  const land = $("land"),
    stage = $("land-stage"),
    canvas = $("land-canvas");
  if (!land) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let gl = null;
  try {
    gl = window.landingGL(canvas);
  } catch (e) {
    console.warn("FootIQ: no 3D drawing", e);
  }

  const esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  const unit = (t) => Math.max(0, Math.min(1, t)),
    lerp = (a, b, t) => a + (b - a) * t,
    lerpC = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10),
    out = (t) => 1 - Math.pow(1 - t, 3);
  const css = getComputedStyle(document.documentElement),
    rgb = (name) => {
      const h = css.getPropertyValue(`--${name}`).trim();
      return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    };
  const IVORY = [0.95, 0.94, 0.9],
    GOLD = rgb("gold"),
    ROSE = rgb("rose"),
    DUSK = [0.36, 0.52, 0.45],
    DEEP = rgb("stage"),
    HAZE = rgb("stage-haze");
  const noise = (i) => {
    const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const playerUrl = (id, league, season) =>
    `/player?${new URLSearchParams({ player_id: id, league, season })}`;
  const TURN = Math.PI * (3 - Math.sqrt(5)); // golden angle: even spacing without rows

  // ── the goals ─────────────────────────────────────────────────────────────
  const HEAD = 1,
    PENALTY = 2,
    OUTSIDE = 4,
    R = 0.36; // a ball is drawn three times life size, or it could not be seen
  let data = null,
    balls = [],
    forms = [],
    labels = [],
    maxMin = 95,
    who = [];
  const minuteOf = (m) => (maxMin === 95 && m >= 90 ? `90+${m - 89}′` : `${m + 1}′`); // Opta counts minutes from 0

  // Where two balls would sit inside each other, nudge them apart until they touch.
  function settle(list) {
    const cell = R * 2.1,
      gap = R * 2;
    for (let round = 0; round < 14; round++) {
      const grid = new Map();
      let moved = 0;
      list.forEach((b, i) => {
        const k = `${Math.floor(b.x / cell)},${Math.floor(b.y / cell)}`;
        (grid.get(k) || grid.set(k, []).get(k)).push(i);
      });
      list.forEach((b, i) => {
        const cx = Math.floor(b.x / cell),
          cy = Math.floor(b.y / cell);
        for (let gx = cx - 1; gx <= cx + 1; gx++)
          for (let gy = cy - 1; gy <= cy + 1; gy++)
            for (const j of grid.get(`${gx},${gy}`) || []) {
              if (j <= i) continue;
              const o = list[j];
              let dx = o.x - b.x,
                dy = o.y - b.y,
                d = Math.hypot(dx, dy);
              if (d >= gap) continue;
              if (d < 1e-4) {
                dx = Math.cos(i * TURN) * 1e-3;
                dy = Math.sin(i * TURN) * 1e-3;
                d = 1e-3;
              }
              const s = (gap - d) / d / 2;
              b.x -= dx * s;
              b.y -= dy * s;
              o.x += dx * s;
              o.y += dy * s;
              moved++;
            }
      });
      if (!moved) break;
    }
  }

  // A form is a place, a size, a colour and a presence for every ball, plus the labels that go with it.
  const form = () => ({
    p: balls.map((b) => [b.x, b.y, R]),
    r: balls.map(() => R),
    c: balls.map(() => IVORY),
    a: balls.map(() => 1),
    order: balls.map((_, i) => noise(i)),
    labels: [],
    arcs: [],
  });
  // the k-th ball of a tower with `ring` balls to a layer, each layer turned into the gaps of the one below
  const tower = (k, r, ring) => {
    const layer = Math.floor(k / ring),
      ang = (((k % ring) + (layer % 2) * 0.5) * 2 * Math.PI) / ring,
      rad = r / Math.sin(Math.PI / ring);
    return [Math.cos(ang) * rad, Math.sin(ang) * rad, r + layer * r * (ring > 3 ? 1.74 : 1.66)];
  };

  function compose() {
    const by = new Map();
    balls.forEach((b, i) => {
      (by.get(b.who) || by.set(b.who, []).get(b.who)).push(i);
    });
    const top = [...by]
      .map(([k, mine]) => ({ id: who[k][0], name: who[k][1], team: who[k][2], k, mine }))
      .sort(
        (x, y) =>
          y.mine.length - x.mine.length ||
          (x.id === data.profile.id ? -1 : y.id === data.profile.id ? 1 : 0),
      );
    const [a, b] = top,
      far = (f) => {
        balls.forEach((_, i) => {
          f.c[i] = DUSK;
          f.r[i] = R * 0.86;
        });
      };
    forms = [form()];

    // Player Stats: the top scorer's goals stay lit, with the line each one took
    const solo = form();
    far(solo);
    a.mine.forEach((i, n) => {
      solo.c[i] = GOLD;
      solo.r[i] = 0.72;
      solo.p[i] = [balls[i].x, balls[i].y, 0.72];
      solo.order[i] = (n / a.mine.length) * 0.5;
      solo.arcs.push(i);
    });
    forms.push(solo);

    // Compare: two players' goals leave the grass and stack up beside each other
    const duo = form(),
      r2 = 0.94,
      at = [
        [62, 38.4],
        [62, 29.6],
      ];
    far(duo);
    [a, b].forEach((p, s) => {
      p.mine.forEach((i, n) => {
        const t = tower(n, r2, 3);
        duo.p[i] = [at[s][0] + t[0], at[s][1] + t[1], t[2]];
        duo.r[i] = r2;
        duo.c[i] = s ? IVORY : GOLD;
        duo.order[i] = n / p.mine.length;
      });
      duo.labels.push({
        at: [at[s][0], at[s][1], (Math.ceil(p.mine.length / 3) - 1) * r2 * 1.66 + r2 * 2 + 0.7],
        text: `<b>${p.mine.length}</b>${esc(p.name)}`,
        big: true,
      });
    });
    forms.push(duo);

    // Teams: every goal of the season, one column a club
    const clubs = new Map();
    balls.forEach((g, i) => {
      const t = who[g.who][2];
      (clubs.get(t) || clubs.set(t, []).get(t)).push(i);
    });
    const ranked = [...clubs].sort((x, y) => y[1].length - x[1].length),
      n = ranked.length,
      all = form(),
      r3 = 0.56 * Math.min(1, 20 / n),
      gap = 58 / n;
    ranked.forEach(([team, mine], c) => {
      const off = (c - (n - 1) / 2) * gap,
        cx = 47 - (off * off) / 90,
        cy = 34 - off;
      mine.forEach((i, k) => {
        const t = tower(k, r3, 3);
        all.p[i] = [cx + t[0], cy + t[1], t[2]];
        all.r[i] = r3;
        all.c[i] = c ? IVORY : GOLD;
        all.order[i] = (0.7 * k) / mine.length + (0.3 * c) / n;
      });
      all.labels.push({
        at: [cx, cy, (Math.ceil(mine.length / 3) + 0.4) * r3 * 1.66 + 0.5],
        text: c && c < n - 1 ? `<b>${mine.length}</b>` : `<b>${mine.length}</b>${esc(team)}`,
        minor: c > 0 && c < n - 1,
        stack: true,
      });
    });
    forms.push(all);

    // Scout: the top scorer in the middle, everyone else as near as their numbers are alike
    const near = form(),
      list = data.alike.matches.slice(0, balls.length - 1),
      best = list[0][2],
      worst = list[list.length - 1][2],
      mid = [50, 34],
      heart = a.mine[0];
    const after = list[Math.min(5, list.length - 1)][2];
    let used = 0;
    near.who = [];
    balls.forEach((_, i) => {
      if (i === heart) {
        near.p[i] = [...mid, 1.9];
        near.r[i] = 1.9;
        near.c[i] = GOLD;
        near.order[i] = 0;
        near.who[i] = [a.name, a.team];
        return;
      }
      const k = used++;
      if (k >= list.length) {
        near.a[i] = 0;
        near.r[i] = 0.05;
        return;
      }
      const m = list[k],
        close = k < 5,
        rad = close
          ? 8.4 + k * 0.3
          : 13.2 + 14.5 * Math.pow((after - m[2]) / Math.max(1, after - worst), 0.8),
        ang = close ? Math.PI * (1 + [0, 2, -2, 4, -4][k] / 5) : k * TURN,
        size = close ? 1.15 : 0.5;
      near.p[i] = [mid[0] + Math.cos(ang) * rad, mid[1] + Math.sin(ang) * rad, size];
      near.r[i] = size;
      near.c[i] = close ? IVORY : lerpC(IVORY, DUSK, unit(((best - m[2]) / (best - worst)) * 1.2));
      near.order[i] = k / list.length;
      near.who[i] = [m[0], m[1], `${Math.round(m[2])}% alike`, m[3], m[4]];
      if (close)
        near.labels.push({
          at: [
            near.p[i][0] - size * 1.5,
            near.p[i][1] + (k > 2 ? Math.sign(near.p[i][1] - 34) * size * 2 : 0),
            0,
          ],
          text: `${esc(m[0])} <b>${Math.round(m[2])}%</b>`,
          under: true,
          minor: k > 2,
        }); // the two behind the gold ball carry their names a little outward, clear of it
    });
    near.labels.push({ at: [...mid, 4.6], text: `<b>${esc(a.name)}</b>`, minor: true });
    forms.push(near);

    // Explore: the same goals as a ranking, one row a player
    const rank = form();
    balls.forEach((_, i) => {
      rank.a[i] = 0;
      rank.p[i] = [balls[i].x, balls[i].y, -0.6];
      rank.r[i] = 0.2;
    });
    const rows = top.slice(0, 8),
      r5 = 0.7,
      longest = rows[0].mine.length,
      left = 34 + longest * r5;
    rows.forEach((p, row) => {
      const x = 56 - row * 3.1;
      p.mine.forEach((i, k) => {
        rank.a[i] = 1;
        rank.p[i] = [x, left - (k + 0.5) * r5 * 2, r5];
        rank.r[i] = r5;
        rank.c[i] = row ? IVORY : GOLD;
        rank.order[i] = (k / longest) * 0.8 + row * 0.025;
      });
      rank.labels.push({
        at: [x, left - p.mine.length * r5 * 2 - 1.2, r5],
        text: `${esc(p.name)} <b>${p.mine.length}</b>`,
        side: true,
      });
    });
    forms.push(rank);

    // what the captions say
    const say = (k, html) => {
      const el = document.querySelector(`[data-say="${k}"]`);
      if (el)
        el.innerHTML = html.replace(
          /(?<![\w=-])(\d{4}-\d{2})(?![\w-])/g,
          '<span class="nb">$1</span>',
        );
    };
    const link = (p) =>
      `<a href="${esc(playerUrl(p.id, data.league, data.season))}">${esc(p.name)}</a>`;
    const stats = data.profile.groups.flatMap((g) => g[1]),
      tops = stats.filter((s) => s[1] >= 90).length;
    // a season still being played is always called "so far", with the date of its last match
    const going = !!data.through,
      so = `${data.season}${going ? " so far" : ""}`,
      has = going ? "has " : "";
    $("land-season").textContent = going
      ? `${so}, up to ${new Date(data.through + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`
      : `The ${data.season} season`;
    say(
      "player",
      `The gold balls are the ${a.mine.length} goals ${link(a)} ${has}scored in ${so}. Among ${data.profile.group}s, that season ranks in the top tenth for ${tops} of ${stats.length} stats.`,
    );
    say("compare", `${link(a)} and ${link(b)}, the two top scorers of ${so}, per 90 minutes:`);
    const same = data.duel.players[0][0] === a.id;
    say(
      "duel",
      data.duel.rows
        .slice(1, 6)
        .map(
          ([l, x, y]) =>
            `<div><dt>${esc(l)}</dt><dd>${(same ? x : y).toFixed(2)}</dd><dd>${(same ? y : x).toFixed(2)}</dd></div>`,
        )
        .join(""),
    );
    const lead = ranked[0][1].length - ranked[1][1].length;
    say(
      "team",
      `One column a club, one ball a goal. ${esc(ranked[0][0])} ${going ? "have " : ""}scored ${ranked[0][1].length} in ${so}, ${lead ? `${lead} more than` : "level with"} ${esc(ranked[1][0])}.`,
    );
    say(
      "scout",
      `${esc(a.name)} is the gold ball. The nearer another player lies, the more alike their numbers. Closest is ${esc(list[0][0])} of ${esc(list[0][1])}, ${Math.round(best)}% alike.`,
    );
    say(
      "rank",
      `Goals in ${so}, one ball each. ${esc(a.name)} ${going ? "is" : "finished"} on ${a.mine.length}, ${a.mine.length > b.mine.length ? `${a.mine.length - b.mine.length} ahead of` : "level with"} ${esc(b.name)}.`,
    );
    makeLabels();
  }

  // ── the opening replay: where a ball is at a given minute ─────────────────
  const SEC_PER_MIN = 0.72,
    REST = 1.5,
    BACK = 0.8; // a season's 95 minutes in about 70 seconds
  let clock = 0,
    playing = false;
  function flight(b, t) {
    // t: 0 at the boot, 1 at the line
    const k = t * (1 - b.drag * (t - 1)),
      bend = Math.sin(Math.PI * t) * b.curl;
    return [
      lerp(b.x, b.ex, k),
      lerp(b.y, b.ey, k) + bend,
      lerp(R, b.ez, k) + 4 * b.lift * k * (1 - k),
    ];
  }
  function live(b, o) {
    const s = (clock - b.at) * SEC_PER_MIN;
    o.a = 1;
    o.r = R;
    o.hit = -1;
    o.roll = 0;
    o.fly = false;
    if (s < 0 || s > b.time + REST + BACK) {
      o.x = b.x;
      o.y = b.y;
      o.z = R;
      return;
    }
    if (s < b.time) {
      const p = flight(b, s / b.time);
      o.x = p[0];
      o.y = p[1];
      o.z = p[2];
      o.fly = true;
      o.t = s / b.time;
      o.roll = s * 16;
      return;
    }
    const g = s - b.time;
    o.hit = g;
    if (g < REST) {
      // caught by the net, then down and a small bounce
      const fall = Math.sqrt(Math.max(0.01, b.ez - R) / 4.9),
        drop = g - 0.16,
        push = out(unit(g / 0.22)) * 0.8 - out(unit((g - 0.2) / 0.5)) * 0.35;
      const z =
        drop < 0
          ? b.ez
          : drop < fall
            ? b.ez - 4.9 * drop * drop
            : R + Math.max(0, Math.sin((drop - fall) * 9)) * 0.28 * Math.exp(-(drop - fall) * 5);
      o.x = b.ex + push;
      o.y = b.ey;
      o.z = Math.max(R, z);
      o.roll = b.time * 16 + g * 3;
      o.a = 1 - unit((g - REST + 0.45) / 0.45);
      return;
    }
    const k = out(unit((g - REST) / BACK));
    o.x = b.x;
    o.y = b.y;
    o.z = R * k;
    o.r = R * k;
    o.a = k; // and back on its spot
  }

  // ── the goal: posts, cords, and the bulge where a shot went in ────────────
  const net = (() => {
    const L = 30.34,
      RR = 37.66,
      T = 2.44,
      lines = [],
      N = 12;
    const back = (u, v) => {
      const y = lerp(L, RR, u);
      return v < 0.28
        ? [lerp(105, 106.1, v / 0.28), y, T]
        : [lerp(106.1, 107.3, (v - 0.28) / 0.72), y, lerp(T, 0.02, (v - 0.28) / 0.72)];
    };
    for (let i = 0; i <= 26; i++)
      lines.push(Array.from({ length: N + 1 }, (_, k) => back(i / 26, k / N)));
    for (let k = 0; k <= 15; k++)
      lines.push(Array.from({ length: N + 1 }, (_, i) => back(i / N, k / 15)));
    for (const y of [L, RR])
      for (let k = 1; k < 10; k++) {
        const z = (T * k) / 10,
          deep = lerp(2.3, 1.1, k / 10);
        lines.push([
          [105, y, z],
          [105 + deep, y, z],
        ]);
        if (k < 8) {
          const x = 105 + (2.3 * k) / 8;
          lines.push([
            [x, y, 0.02],
            [x, y, x > 106.1 ? (T * (107.3 - x)) / 1.2 : T],
          ]);
        }
      }
    return {
      lines,
      posts: [
        [
          [105, L, 0],
          [105, L, T],
        ],
        [
          [105, RR, 0],
          [105, RR, T],
        ],
        [
          [105, L - 0.06, T],
          [105, RR + 0.06, T],
        ],
      ],
    };
  })();
  const bulge = (p, hits) => {
    let x = p[0];
    for (const h of hits)
      x +=
        Math.exp(-((p[1] - h.y) ** 2) / 1.5 - (p[2] - h.z) ** 2 / 0.9) *
        h.k *
        unit((p[0] - 105) / 0.8);
    return x;
  };

  // ── the camera ────────────────────────────────────────────────────────────
  // where it looks, from which side (az), how high (el), and how much of the world must fit (w by h metres)
  const KEYS = [
    {
      t: [98.5, 34.4, 1.0],
      az: 0.42,
      el: 0.155,
      w: 20,
      h: 10,
      pool: [92, 34, 34],
      lines: 1,
      blur: 0.8,
      spin: 0.1,
      tall: { drop: -0.1, w: 17, blur: 0.3 },
    },
    {
      t: [92.0, 34, 0],
      az: 0.12,
      el: 1.12,
      w: 44,
      h: 33,
      pool: [93, 34, 27],
      lines: 0.8,
      blur: 0.35,
      spin: 0.16,
      tall: { drop: 0.1 },
    },
    {
      t: [62, 34, 8.0],
      az: -0.16,
      el: 0.14,
      w: 25,
      h: 21,
      pool: [63, 34, 24],
      lines: 0.3,
      blur: 1.5,
      spin: 0.42,
    },
    {
      t: [42, 34, 8.6],
      az: 0.1,
      el: 0.13,
      w: 78,
      h: 25,
      side: 0.11,
      pool: [40, 34, 42],
      lines: 0.12,
      blur: 1.0,
      spin: -0.34,
      tall: { w: 70, az: 0.02, drop: 0.12 },
    },
    {
      t: [50, 34, 0],
      az: -0.1,
      el: 0.66,
      w: 57,
      h: 33,
      pool: [50, 34, 34],
      lines: 0.0,
      blur: 0.8,
      spin: 0.5,
      side: 0.1,
      tall: { el: 0.95, w: 52, drop: 0.08 },
    },
    {
      t: [45.2, 31.0, 0],
      az: -0.05,
      el: 0.76,
      w: 55,
      h: 21,
      pool: [46, 34, 34],
      lines: 0.0,
      blur: 0.6,
      spin: -0.14,
      side: 0.14,
      tall: { t: [45, 25, 0], el: 1.1, w: 60, drop: 0.12 },
    },
  ];
  const LAST = KEYS.length - 1,
    hold = (u) => ease(unit((u - 0.16) / 0.68)); // rest, travel, rest
  let W = 0,
    H = 0,
    tall = false,
    cam = null,
    pointer = [0, 0],
    sway = [0, 0],
    began = 0;
  let swoop = document.documentElement.classList.contains("from-tab") ? 1 : 0; // coming from another tab: the shot opens high above the pitch the old page fell onto
  function aim(s, now) {
    const i = Math.min(LAST - 1, Math.floor(s)),
      u = s - i,
      on = (n) => (tall ? { ...KEYS[n], ...KEYS[n].tall } : KEYS[n]),
      A = on(i),
      Z = on(i + 1),
      t = hold(u),
      k = {};
    for (const n in { side: 0, drop: 0, ...A })
      if (n !== "tall")
        k[n] = Array.isArray(A[n]) ? lerpC(A[n], Z[n], t) : lerp(A[n] || 0, Z[n] || 0, t);
    const near = Math.round(s),
      drift = (s - near) * KEYS[near].spin * (1 - 2 * Math.abs(s - near)) * 2; // the shot never quite stops while the page moves
    const start = calm.matches
        ? 1
        : swoop
          ? ease(unit((now - began - 150) / 2350))
          : out(unit((now - began) / 2600)),
      opening = 1 - unit(s),
      idle = calm.matches || !playing ? 0 : 1;
    const az =
      k.az +
      drift +
      sway[0] * 0.05 +
      idle * Math.sin(now / 9000) * 0.035 +
      (1 - start) * (swoop ? -0.35 : 0.55) * opening;
    const el = Math.max(
      0.05,
      k.el +
        sway[1] * 0.02 +
        idle * Math.sin(now / 7300) * 0.008 +
        (1 - start) * (swoop ? 1.42 - k.el : 0.34) * opening,
    );
    const f = Math.min(W * 1.5, H * 1.55),
      far = unit(s),
      room = tall ? [W * 0.96, H * 0.5] : [W * lerp(0.56, 0.7, far), H * 0.8];
    const dist =
      f *
      Math.max((k.w / room[0]) * (tall ? 0.92 : 1), k.h / room[1]) *
      (1 + (1 - start) * (swoop ? 0.9 : 0.25) * opening + Math.sin(Math.PI * u) * 0.1);
    const ce = Math.cos(el),
      fwd = [Math.cos(az) * ce, Math.sin(az) * ce, -Math.sin(el)],
      eye = k.t.map((v, n) => v - fwd[n] * dist);
    eye[2] = Math.max(0.7, eye[2]);
    const right = [Math.sin(az), -Math.cos(az), 0],
      up = [
        right[1] * fwd[2] - right[2] * fwd[1],
        right[2] * fwd[0] - right[0] * fwd[2],
        right[0] * fwd[1] - right[1] * fwd[0],
      ];
    const shift = tall
      ? [0, 0.41 - k.drop]
      : [lerp(0.34, 0.27, far) + k.side, lerp(-0.19, 0.02, far)];
    cam = {
      eye,
      fwd,
      right,
      up,
      f,
      w: W,
      h: H,
      shift,
      deep: DEEP,
      haze: HAZE,
      pool: k.pool,
      lines: k.lines,
      focus: dist,
      aperture: k.blur * 0.42 * (1 + 0.8 * Math.sin(Math.PI * u)),
    };
  }
  const project = (p) => {
    const d = [p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]],
      dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2],
      z = dot(cam.fwd);
    if (z < 1) return null;
    return [
      W * (0.5 + cam.shift[0] / 2) + (dot(cam.right) * cam.f) / z,
      H * (0.5 - cam.shift[1] / 2) - (dot(cam.up) * cam.f) / z,
      z,
      cam.f / z,
    ];
  };

  // ── one frame ─────────────────────────────────────────────────────────────
  const CAP = 1700,
    CORDS = 3000,
    list = [],
    o = { x: 0, y: 0, z: 0, r: 0, a: 0 };
  let bd = null,
    cd = null;
  let s = 0,
    want = 0,
    last = 0,
    raf = 0,
    dpr = 1,
    slow = 0,
    hot = -1,
    onScreen = true;
  function draw() {
    const B = gl.BALL_STRIDE,
      C = gl.CORD_STRIDE,
      i = Math.min(forms.length - 2, Math.floor(s)),
      u = s - i,
      A = forms[i],
      Z = forms[i + 1],
      span = unit((u - 0.12) / 0.76),
      hits = [];
    let cords = 0;
    list.length = 0;
    const cord = (a, b, c, alpha, thick) => {
      if (cords < CORDS)
        cd.set([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], alpha, thick], cords++ * C);
    };
    for (let n = 0; n < balls.length; n++) {
      const b = balls[n],
        t = ease(unit((span - Z.order[n] * 0.52) / 0.48)),
        q = b.now;
      let from = A.p[n],
        fr = A.r[n],
        fa = A.a[n],
        roll = 0;
      q.fly = false;
      if (i === 0) {
        live(b, o);
        from = [o.x, o.y, o.z];
        fr = o.r;
        fa = o.a;
        roll = o.roll;
        q.fly = o.fly && t < 0.02;
        q.t = o.t;
        if (o.hit >= 0 && o.hit < 0.75)
          hits.push({
            y: b.ey,
            z: b.ez,
            k:
              Math.sin((Math.min(1, o.hit / 0.13) * Math.PI) / 2) *
              Math.exp(-o.hit * 5.5) *
              Math.cos(o.hit * 15) *
              0.85,
          });
      }
      const to = Z.p[n],
        gap = Math.hypot(to[0] - from[0], to[1] - from[1]),
        arc = Math.sin(Math.PI * t),
        side = (b.seed - 0.5) * gap * 0.34 * arc;
      q.x = lerp(from[0], to[0], t) + side * 0.5;
      q.y = lerp(from[1], to[1], t) + side;
      q.z =
        lerp(from[2], to[2], t) + (gap > 0.6 ? arc * Math.min(11, gap * (0.12 + 0.2 * b.seed)) : 0);
      q.r = lerp(fr, Z.r[n], t);
      q.a = lerp(fa, Z.a[n], t);
      q.c = t <= 0 ? A.c[n] : t >= 1 ? Z.c[n] : lerpC(A.c[n], Z.c[n], t);
      q.roll = b.seed * 40 + roll + t * gap * 0.35;
      if (q.a < 0.01 || q.r < 0.03) continue;
      q.d =
        (q.x - cam.eye[0]) * cam.fwd[0] +
        (q.y - cam.eye[1]) * cam.fwd[1] +
        (q.z - cam.eye[2]) * cam.fwd[2];
      list.push(q);
      // a shot in the air leaves a thin, fading line behind it; from outside the box it is rose
      if (q.fly)
        for (let m = 0; m < 9; m++) {
          const t1 = q.t - m * 0.035,
            t0 = t1 - 0.035;
          if (t0 < 0) break;
          cord(
            flight(b, t0),
            flight(b, t1),
            b.kind & OUTSIDE ? ROSE : IVORY,
            0.6 * (1 - m / 9),
            0.13 * (1 - m / 10),
          );
        }
    }
    // the lines the top scorer's goals took, drawn out as the camera rises
    const arcs = unit(1 - Math.abs(s - 1) * 2.2);
    if (arcs > 0)
      for (const n of forms[1].arcs) {
        const b = balls[n],
          grow = out(unit(arcs * 1.6 - forms[1].order[n]));
        for (let m = 0; m < 14; m++) {
          const t0 = m / 14;
          if (t0 >= grow) break;
          cord(flight(b, t0), flight(b, Math.min(grow, (m + 1) / 14)), GOLD, 0.62 * arcs, 0.11);
        }
      }
    if (hot >= 0 && balls[hot] && s < 0.5) {
      const b = balls[hot];
      for (let m = 0; m < 20; m++)
        cord(flight(b, m / 20), flight(b, (m + 1) / 20), GOLD, 0.95, 0.12);
    }
    const goal = unit(1.9 - s);
    if (goal > 0.01) {
      for (const line of net.lines)
        for (let m = 1; m < line.length; m++) {
          const a = line[m - 1],
            b = line[m];
          cord(
            [bulge(a, hits), a[1], a[2]],
            [bulge(b, hits), b[1], b[2]],
            [0.86, 0.92, 0.88],
            0.4 * goal,
            0.035,
          );
        }
      for (const [a, b] of net.posts) cord(a, b, [0.97, 0.97, 0.94], goal, 0.15);
    }
    list.sort((a, b) => b.d - a.d);
    const count = Math.min(CAP, list.length);
    for (let n = 0; n < count; n++) {
      const q = list[n];
      bd.set(
        [q.x, q.y, q.z, q.r, q.c[0], q.c[1], q.c[2], q.a, q.ax[0], q.ax[1], q.ax[2], q.roll],
        n * B,
      );
    }
    gl.draw(cam, bd, count, cd, cords);
  }

  // ── words over the picture ────────────────────────────────────────────────
  const copies = [...stage.querySelectorAll(".shot")],
    layer = $("land-labels"),
    bar = $("land-bar");
  function makeLabels() {
    layer.innerHTML = "";
    labels = [];
    forms.forEach((f, k) =>
      f.labels.forEach((l) => {
        const el = document.createElement("span");
        el.className = `land-label${["big", "side", "minor", "stack", "under"]
          .filter((c) => l[c])
          .map((c) => ` ${c}`)
          .join("")}`;
        el.innerHTML = l.text;
        layer.append(el);
        labels.push({ ...l, el, k });
      }),
    );
  }
  function words() {
    labels.forEach((l) => {
      const show = unit(1 - Math.max(0, Math.abs(s - l.k) - 0.1) / 0.12),
        q = show > 0.01 ? project(l.at) : null;
      l.el.style.opacity = q ? show.toFixed(3) : 0;
      l.el.style.visibility = q ? "visible" : "hidden";
      if (q)
        l.el.style.transform = `translate(${q[0].toFixed(1)}px,${(q[1] + (1 - show) * 8).toFixed(1)}px)`;
    });
    copies.forEach((el, k) => {
      // hidden ones stay in the tab order: focusing one brings its shot up
      const d = s - k,
        past = Math.max(0, Math.abs(d) - 0.17),
        show = unit(1 - past / 0.17);
      el.style.opacity = show.toFixed(3);
      el.style.transform = `translate3d(0,${(-Math.sign(d) * past * 240).toFixed(1)}px,0)`;
      el.style.pointerEvents = show > 0.5 ? "" : "none";
    });
    stage.style.setProperty("--far", unit(s * 2 - 0.4).toFixed(3));
    const b = unit(1 - s * 4);
    bar.style.opacity = b;
    bar.style.visibility = b ? "" : "hidden";
  }
  const unstyle = () => [...copies, bar].forEach((el) => el.removeAttribute("style"));

  // ── time: the replay, the smoothed scroll, and when to stop drawing ───────
  const clockEl = $("land-clock"),
    countEl = $("land-count"),
    playBtn = $("land-play"),
    range = $("land-range");
  function setClock(m) {
    clock = m;
    const shown = balls.reduce((n, b) => n + (b.at + b.time / SEC_PER_MIN <= clock ? 1 : 0), 0),
      min = Math.min(maxMin, clock);
    const text =
        maxMin === 95 && min >= 90 ? "90+′" : `${Math.min(Math.floor(min), maxMin - 1) + 1}′`,
      n = shown.toLocaleString("en");
    if (clockEl.textContent !== text) clockEl.textContent = text;
    if (countEl.textContent !== n) countEl.textContent = n;
    range.value = min;
    range.setAttribute("aria-valuetext", `${text}, ${shown} goals`);
    range.style.setProperty("--done", `${(100 * min) / maxMin}%`);
  }
  function play(on) {
    if (on && clock >= maxMin) setClock(0);
    playing = on;
    hover(-1);
    bar.classList.toggle("on", on);
    playBtn.setAttribute(
      "aria-label",
      on ? "Pause the replay" : clock < maxMin ? "Resume the replay" : "Replay the season",
    );
    kick();
  }
  function tick(t) {
    raf = 0;
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016),
      smooth = t - last < 200;
    last = t;
    if (!began) began = t;
    if (calm.matches) s = Math.round(want);
    else {
      s += (want - s) * (1 - Math.exp(-dt * 7));
      if (Math.abs(want - s) < 0.0004) s = want;
    }
    const lean = calm.matches ? [0, 0] : pointer;
    for (const n of [0, 1]) sway[n] += (lean[n] - sway[n]) * (1 - Math.exp(-dt * 3));
    if (playing && s < 0.9) setClock(clock > maxMin + 5 ? 0 : clock + dt / SEC_PER_MIN);
    if (pinned && forms.length && W) {
      aim(s, t);
      draw();
      words();
    }
    // a machine that cannot keep up gets fewer pixels rather than fewer frames
    if (smooth) slow = lerp(slow, dt > 0.024 ? 1 : 0, 0.03);
    if (slow > 0.55 && dpr > 0.8) {
      dpr = Math.max(0.8, dpr * 0.8);
      slow = 0;
      fit();
    }
    if (
      playing ||
      s !== want ||
      Math.hypot(sway[0] - lean[0], sway[1] - lean[1]) > 0.004 ||
      t - began < 2700
    )
      kick();
  }
  function kick() {
    if (!raf && onScreen && pinned) raf = requestAnimationFrame(tick);
  }

  // ── size and scroll ───────────────────────────────────────────────────────
  const STEP = 1.25; // screens of scrolling from one form to the next
  let pinned = false;
  function fit() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    const w = Math.round(W * dpr),
      h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  function layout() {
    land.style.setProperty("--bar", `${document.querySelector(".navbar")?.offsetHeight || 65}px`);
    land.style.setProperty("--run", 1 + LAST * STEP + 0.35);
    pinned = !!gl && innerHeight >= 480;
    land.classList.toggle("flow", !pinned);
    tall = innerWidth <= 820;
    dpr = Math.min(tall ? 2 : 1.75, devicePixelRatio || 1);
    if (pinned) {
      fit();
      measure();
    } else unstyle();
  }
  function measure() {
    if (!pinned) return;
    want = Math.max(0, Math.min(LAST, stage.offsetTop / (stage.clientHeight * STEP)));
    onScreen = stage.getBoundingClientRect().bottom > 0;
    kick();
  }
  addEventListener("scroll", measure, { passive: true });
  let wait = 0;
  addEventListener("resize", () => {
    clearTimeout(wait);
    wait = setTimeout(layout, 60);
  });
  calm.addEventListener("change", () => {
    layout();
    play(!calm.matches);
  });
  if (gl) {
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 1;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      gl.rebuild();
      raf = 0;
      kick();
    });
  }
  stage.addEventListener("focusin", (e) => {
    const k = copies.findIndex((c) => c.contains(e.target));
    if (!pinned || k < 0 || !e.target.matches(":focus-visible") || Math.round(want) === k) return;
    scrollTo({
      top:
        land.getBoundingClientRect().top +
        scrollY -
        stage.getBoundingClientRect().top +
        k * STEP * stage.clientHeight,
      behavior: "instant",
    });
  });

  // ── pointing at a ball ────────────────────────────────────────────────────
  const tip = $("land-tip");
  let picked = -1;
  function nearest(x, y, reach) {
    let best = -1,
      deep = 1e9;
    const k = Math.round(s);
    if (Math.abs(s - k) > 0.12) return -1;
    balls.forEach((b, n) => {
      const q = b.now;
      if (q.a < 0.5 || q.fly) return;
      const p = project([q.x, q.y, q.z]);
      if (!p) return;
      const rad = Math.max(reach, q.r * p[3] + 2);
      if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < rad * rad && p[2] < deep) {
        deep = p[2];
        best = n;
      }
    });
    return best;
  }
  function hover(n, say) {
    if (n === hot && !say) return;
    hot = n;
    canvas.style.cursor = n >= 0 ? "pointer" : "";
    if (n < 0 || !cam) {
      tip.hidden = true;
      kick();
      return;
    }
    const b = balls[n],
      p = who[b.who],
      m = forms[Math.round(s)]?.who?.[n],
      q = project([b.now.x, b.now.y, b.now.z]);
    let html;
    if (m)
      html = `<a href="${esc(m[3] ? playerUrl(m[3], m[4], data.season) : playerUrl(p[0], data.league, data.season))}">${esc(m[0])}</a><span>${esc(m[1])}${m[2] ? `, ${m[2]}` : ""}</span>`;
    else {
      const how =
        b.kind & PENALTY
          ? ", penalty"
          : `${b.kind & HEAD ? ", header" : ""}, a ${Math.max(1, Math.round(b.xg * 100))}% chance`;
      html = `<a href="${esc(playerUrl(p[0], data.league, data.season))}">${esc(p[1])}</a><span>${esc(p[2])}, ${minuteOf(b.min)}${how}</span>${b.by >= 0 ? `<span>Set up by ${esc(who[b.by][1])}</span>` : ""}`;
    }
    tip.innerHTML = html;
    tip.hidden = false;
    const r = tip.getBoundingClientRect(),
      x = q ? q[0] : W / 2,
      y = q ? q[1] : H / 2;
    tip.style.transform = `translate(${Math.round(Math.max(8, Math.min(W - r.width - 8, x + 18 + r.width > W ? x - 18 - r.width : x + 18)))}px,${Math.round(Math.max(8, Math.min(H - r.height - 8, y - r.height / 2)))}px)`;
    if (say) $("land-status").textContent = tip.innerText.replace(/\n+/g, ", ");
    kick();
  }
  const spot = (e) => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const open = () => {
    const a = tip.querySelector("a");
    if (a) location.href = a.href;
  };
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || !cam) return;
    const [x, y] = spot(e);
    pointer = [(x / W) * 2 - 1, (y / H) * 2 - 1];
    if (e.target === canvas) hover(nearest(x, y, 6));
    kick();
  });
  stage.addEventListener("pointerleave", () => {
    pointer = [0, 0];
    hover(-1);
    kick();
  });
  canvas.addEventListener("click", (e) => {
    if (!cam || !balls.length) return;
    const n = nearest(...spot(e), e.pointerType === "touch" ? 22 : 6);
    if (n >= 0 && n === hot && e.pointerType !== "touch") open();
    else hover(n, n >= 0);
  });
  canvas.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!balls.length) return;
    if (step) {
      e.preventDefault();
      if (playing) play(false);
      picked = (picked + step + balls.length) % balls.length;
      hover(picked, true);
    } else if (e.key === "Enter" && hot >= 0) open();
    else if (e.key === "Escape") hover(-1);
  });
  playBtn.addEventListener("click", () => play(!playing));
  range.addEventListener("input", () => {
    if (playing) play(false);
    setClock(+range.value);
    hover(-1);
    kick();
  });

  // ── data ──────────────────────────────────────────────────────────────────
  function take(d) {
    data = d;
    who = d.players;
    maxMin = d.goals.some((g) => g[3] > 105) ? 125 : 95;
    range.max = maxMin;
    const per = {},
      seen = {};
    d.goals.forEach((g) => {
      per[g[3]] = (per[g[3]] || 0) + 1;
    });
    balls = d.goals.map((g, i) => {
      const k = (seen[g[3]] = (seen[g[3]] || 0) + 1),
        x = Math.min(103.6, g[0] * 1.05),
        y = g[1] * 0.68,
        ey = 34 + Math.max(-3.2, Math.min(3.2, (g[2] - 50) * 0.68)),
        ez = Math.max(R, Math.min(2.1, (g[8] / 38) * 2.44));
      const far = Math.hypot(105 - x, ey - y),
        ang = noise(i + 7) * 6.28,
        t = noise(i + 3) * 2 - 1,
        flat = Math.sqrt(1 - t * t);
      return {
        x,
        y,
        ex: 105.9,
        ey,
        ez,
        min: g[3],
        at: Math.min(maxMin, g[3] + k / (per[g[3]] + 1)),
        who: g[4],
        by: g[5],
        xg: g[6],
        kind: g[7],
        seed: noise(i + 19),
        time: 0.42 + far * 0.022,
        drag: 0.22,
        lift: Math.min(2.6, far * (g[7] & HEAD ? 0.1 : 0.045)),
        curl: (noise(i + 31) - 0.5) * far * 0.1,
        now: {
          x,
          y,
          z: R,
          r: R,
          a: 1,
          c: IVORY,
          roll: 0,
          ax: [Math.cos(ang) * flat, Math.sin(ang) * flat, t],
        },
      };
    });
    settle(balls);
    if (gl) {
      bd = new Float32Array(CAP * gl.BALL_STRIDE);
      cd = new Float32Array(CORDS * gl.CORD_STRIDE);
    }
    compose();
    picked = -1;
    setClock(0);
    playBtn.disabled = range.disabled = false;
    began = 0;
    land.classList.add("ready");
    play(!calm.matches);
  }
  const select = $("land-league"),
    status = $("land-status");
  async function load(league) {
    select.value = league;
    status.textContent = "Loading goals…";
    try {
      const r = await fetch(`/api/season-goals?league=${encodeURIComponent(league)}`);
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (select.value !== league) return;
      take(d);
      status.textContent = "";
    } catch (e) {
      console.warn("FootIQ: goals", e);
      status.innerHTML =
        'The goals did not load. <button class="btn-text" type="button">Try Again</button>';
      status.querySelector("button").onclick = () => load(league);
    }
  }
  select.addEventListener("change", () => {
    swoop = 0;
    const u = new URL(location.href);
    u.searchParams.set("league", select.value);
    history.replaceState(null, "", u);
    load(select.value);
  });

  layout();
  const asked = new URLSearchParams(location.search).get("league");
  load([...select.options].some((x) => x.value === asked) ? asked : "Premier League");
})();
