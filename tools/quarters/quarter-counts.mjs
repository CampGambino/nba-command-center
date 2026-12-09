// 0.304.0 (the user, 12/9: "can you run the 20+ quarters list back to 1996-97?"): every regular-season quarter of 20+
// points since 1996-97, from the quarter box scores (build-quarters.mjs, NBA.com's play-by-play; kept on the PC in
// data/quarters). Through the last full season; this season's are counted forward every night from the Game Flow files
// (src/gameflow/stats.js `bigQuarters`, `quarterLists`, `seededCounts`). It replaces the two lists read from the Suns'
// 11/15 notes (five names each, one of them "since 2016-17").
//
// Regular season only, quarters 1-4 (an overtime is not a quarter), no play-in (not in the archive) and no NBA Cup final
// (not a regular-season game in NBA.com's ids; the archive has 1,189 regular-season games a season to 2003-04 and 1,230
// after). Every quarter counts, also in a game where some player's line doesn't add up: those are listed in `doubt`.
//
//   node tools/quarters/quarter-counts.mjs --in <folder with quarters-<season>.json.gz> --through 2025-26 --out src/data/big-quarters.json
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg("--in"), THROUGH = arg("--through"), OUT = arg("--out");
const MIN = 20;
const P = new Map();   // NBA.com person id -> { i, name, last }
const players = [], q = [], doubt = [];
let lastDate = "", games = 0, seasons = 0;
for (const f of fs.readdirSync(IN).filter((x) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(x)).sort()) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(IN, f))));
  if (Q.season > THROUGH) continue;
  seasons++;
  const ci = Q.cols.indexOf("pts");
  for (const g of Object.values(Q.games)) {
    if (g.type !== "reg") continue;
    games++;
    const d = g.d.slice(0, 10);
    if (d > lastDate) lastDate = d;
    const ok = Object.values(g.p).every((x) => !(x.off || []).includes("pts"));
    for (const [pid, x] of Object.entries(g.p)) {
      const p = P.get(pid);
      if (p) { p.last = Q.season; p.name = Q.names[pid] || p.name; }
      for (const r of x.q) {
        if (r[0] > 4 || r[ci] < MIN) continue;
        let me = P.get(pid);
        if (!me) { me = { i: players.length, name: Q.names[pid], last: Q.season }; P.set(pid, me); players.push(pid); }
        const opp = x.t === g.home ? g.away : g.home;
        q.push([d, me.i, x.t, opp, r[0], r[ci]]);
        if (!ok) doubt.push(`${d}|${me.i}|${r[0]}`);
      }
    }
  }
}
q.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1] || a[4] - b[4]));
const out = {
  v: 1, since: "1996-97", through: THROUGH, last: lastDate, games, seasons, min: MIN, built: new Date().toISOString().slice(0, 10),
  note: "Every regular-season quarter (1-4) of 20+ points by one player since 1996-97, from NBA.com's play-by-play (one request a game, 12/4/26), every regular-season game. players: [name as NBA.com spells it, NBA.com person id, last season he played through `through`]. q: [date, index in players, his team, opponent, quarter, points]. doubt: indexes in q of quarters in games where some player's points don't add up to NBA.com's box score (counted).",
  players: players.map((pid) => { const p = P.get(pid); return [p.name, +pid, p.last]; }),
  cols: ["date", "p", "team", "opp", "q", "pts"], q,
  doubt: q.map((r, k) => (doubt.includes(`${r[0]}|${r[1]}|${r[4]}`) ? k : -1)).filter((k) => k >= 0),
};
fs.writeFileSync(OUT, JSON.stringify(out));
const count = (m) => { const c = new Map(); for (const r of q) if (r[5] >= m) c.set(r[1], (c.get(r[1]) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]); };
console.log(`${games} games, ${seasons} seasons through ${lastDate}; ${q.length} quarters of 20+ by ${players.length} players; ${count(25).reduce((a, x) => a + x[1], 0)} of 25+; ${out.doubt.length} in doubt; ${(fs.statSync(OUT).size / 1024).toFixed(1)} KB`);
console.log("20+:", count(20).slice(0, 10).map(([i, n]) => `${out.players[i][0]} ${n}`).join(", "));
console.log("25+:", count(25).slice(0, 8).map(([i, n]) => `${out.players[i][0]} ${n}`).join(", "));
