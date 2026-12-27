// Helpers shared by the league and team pages.
const FootIQLeagueParts = {};

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const RES_COL = { W: "#4fb286", D: "#94a3b8", L: "#d8635c" };
  const q = new URLSearchParams(location.search);

  const teamUrl = (league, season, team) =>
    `/team?${new URLSearchParams({ league, season, team })}`;
  const playerUrl = (id, league, season) =>
    `/player?${new URLSearchParams({ player_id: id, league, season })}`;
  const formDots = (form) =>
    `<span class="lg-form">${form.map((r) => `<i style="background:${RES_COL[r]}" title="${r}"></i>`).join("")}</span>`;
  const ordinal = (n) => {
    const s = ["th", "st", "nd", "rd"],
      v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  const signed = (n) => (n > 0 ? "+" : "") + n;
  const fmtStyle = (m, v) =>
    v === null || v === undefined
      ? "–"
      : `${Number(v).toFixed(m.decimals)}${m.unit === "%" ? "%" : m.unit === "m" ? " m" : ""}`;
  // Where a value sits on a bar that starts at zero, so half the value is half the bar. Goal and xG difference
  // go below zero: their bars run left (minus) or right (plus) of a zero line.
  const barScale = (values) => {
    const lo = Math.min(0, ...values),
      span = Math.max(0, ...values) - lo || 1;
    const pos = (v) => (100 * (v - lo)) / span;
    return {
      pos,
      fill: (v) =>
        `<i${v < 0 ? ' class="neg"' : ""} style="left:${Math.min(pos(0), pos(v)).toFixed(1)}%;width:${Math.abs(pos(v) - pos(0)).toFixed(1)}%"></i>`,
      zero: lo < 0 ? `<b style="left:${pos(0).toFixed(1)}%"></b>` : "",
    };
  };
  const rankWord = (m, rank, n) =>
    `${ordinal(rank)} of ${n}${rank === 1 ? (m.order === "low" ? " (lowest)" : " (highest)") : ""}`;

  Object.assign(FootIQLeagueParts, {
    esc,
    $,
    barScale,
    teamUrl,
    fmtStyle,
    signed,
    formDots,
    q,
    RES_COL,
    playerUrl,
    rankWord,
    ordinal,
  });
})();
