// 0.245.0 (the user, 12/4: "wiggins outscored the 76ers in the 4th quarter. where is the alert?"): every regular-season
// quarter (10+ points) and half (20+) since 1996-97 in which one player scored more than the other team, from the quarter
// box scores (build-quarters.mjs; games where every player's points add up). Through the last full season; this
// season's come from the Game Flow files every night (src/gameflow/stats.js `outscored`).
//
//   node tools/quarters/outscored.mjs --in /home/claude/work/quarters --through 2025-26 --out docs/ref/quarter-outscored.json
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg("--in"), THROUGH = arg("--through"), OUT = arg("--out");
const MIN_Q = 10, MIN_H = 20;
const q = [], h = [], po = [], games = {};
for (const f of fs.readdirSync(IN).filter((x) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(x)).sort()) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(IN, f))));
  if (Q.season > THROUGH) continue;
  const ci = Object.fromEntries(Q.cols.map((c, i) => [c, i]));
  for (const g of Object.values(Q.games)) {
    if (!Object.values(g.p).every((P) => !(P.off || []).includes("pts"))) continue;
    if (g.type === "reg") games[Q.season] = (games[Q.season] || 0) + 1;
    const tp = {};
    for (const P of Object.values(g.p)) for (const x of P.q) (tp[P.t] ??= {})[x[0]] = (tp[P.t][x[0]] || 0) + x[ci.pts];
    for (const [pid, P] of Object.entries(g.p)) {
      const opp = P.t === g.home ? g.away : g.home, o = tp[opp] || {}, half = [0, 0];
      for (const x of P.q) {
        const per = x[0], v = x[ci.pts];
        if (per > 4) continue;
        half[per <= 2 ? 0 : 1] += v;
        if (v >= MIN_Q && v > (o[per] || 0)) (g.type === "reg" ? q : po).push([g.d.slice(0, 10), Q.names[pid], P.t, opp, per, v, o[per] || 0, Q.season]);
      }
      if (g.type === "reg") half.forEach((v, k) => { const ov = (o[k * 2 + 1] || 0) + (o[k * 2 + 2] || 0); if (v >= MIN_H && v > ov) h.push([g.d.slice(0, 10), Q.names[pid], P.t, opp, k + 1, v, ov, Q.season]); });
    }
  }
}
const byDate = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
q.sort(byDate); h.sort(byDate); po.sort(byDate);
const seasons = {}; for (const r of q) seasons[r[7]] = (seasons[r[7]] || 0) + 1;
const full = Object.keys(games).filter((s) => !["1998-99", "2011-12", "2019-20", "2020-21"].includes(s)).sort().slice(-5);   // last five full 82-game seasons
const recent = Math.round(full.reduce((a, s) => a + (seasons[s] || 0), 0) / full.length * 10) / 10;
const often = {}; for (const r of q) often[r[1]] = (often[r[1]] || 0) + 1;
const strip = (r) => r.slice(0, 7);
const out = {
  v: 1, since: "1996-97", through: THROUGH, minQ: MIN_Q, minH: MIN_H, built: new Date().toISOString().slice(0, 10),
  note: "Regular season, quarters 1-4. A player's points in the quarter (10+) or half (20+) above the other team's in it. Rows: [date, name, team, opp, quarter or half, his points, theirs]. From NBA.com's play-by-play; only games where every player's points add up to NBA.com's box score.",
  q: { n: q.length, seasons, recentSeasons: full, recent, byQ: [1, 2, 3, 4].map((k) => q.filter((r) => r[4] === k).length),
    margin: [...q].sort((a, b) => (b[5] - b[6]) - (a[5] - a[6]) || byDate(a, b)).slice(0, 5).map(strip),
    most: [...q].sort((a, b) => b[5] - a[5] || byDate(a, b)).slice(0, 5).map(strip),
    often: Object.entries(often).sort((a, b) => b[1] - a[1]).slice(0, 8),
    last: q.slice(-5).map(strip) },
  h: { n: h.length, all: h.map(strip) },
  po: { n: po.length, last: po.slice(-5).map(strip) },
};
fs.writeFileSync(OUT, JSON.stringify(out));
console.log("quarters", q.length, "recent a season", recent, full.join(","), "halves", h.length, "playoff quarters", po.length);
