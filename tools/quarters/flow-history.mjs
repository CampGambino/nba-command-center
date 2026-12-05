// 0.249.0 (the user, 12/5, of NBA Communications' "Tonight marks the Hawks' eighth win this season after trailing by
// double digits, an NBA high": "You can build all three suggested"): each team-season's Game Flow counts since 1996-97,
// from NBA.com's play-by-play (fetch-pbp.mjs; the running score on each play): the season record for each count and the
// most through each number of team games, so a line can say where a team stands against them.
//
//   node tools/quarters/flow-history.mjs --pbp /home/claude/work/pbp --quarters /home/claude/work/quarters --through 2025-26 --out docs/ref/team-flow-history.json
//
// Counts (regular season), the same as Game Flow's lead table (src/gameflow/stats.js):
//   comeback10  won after trailing by 10+          blown10      lost after leading by 10+
//   neverTrailed never behind at any point          neverLed     never ahead at any point
//   wire        scored first and was never behind or level again
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PBP = arg("--pbp"), QD = arg("--quarters"), THROUGH = arg("--through"), OUT = arg("--out");
const KEYS = ["comeback10", "blown10", "neverTrailed", "neverLed", "wire"];
const ALIAS = { NJN: "BKN", NOH: "NOP", NOK: "NOP", SEA: "OKC", VAN: "MEM", CHH: "CHA" };   // the franchise, for "the record is TEAM's"
const seasons = fs.readdirSync(QD).filter((f) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(f)).map((f) => f.slice(9, 16)).filter((s) => s <= THROUGH).sort();

const rec = {};          // key -> { season: [n, team, season], byGame: [[n, team, season] per game number] }
for (const k of KEYS) rec[k] = { season: [0, null, null], byGame: [] };
let games = 0, skipped = 0, checked = 0, off = 0;
for (const S of seasons) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(QD, `quarters-${S}.json.gz`))));
  const ci = Q.cols.indexOf("pts");
  const team = {};       // tri -> [{ d, flags }]
  for (const [gid, g] of Object.entries(Q.games).sort((a, b) => (a[1].d < b[1].d ? -1 : a[1].d > b[1].d ? 1 : a[0] < b[0] ? -1 : 1))) {
    if (g.type !== "reg" || !g.home || !g.away) continue;
    const f = path.join(PBP, S, "g", gid + ".json.gz");
    if (!fs.existsSync(f)) { skipped++; continue; }
    const P = JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), ix = Object.fromEntries(P.cols.map((c, i) => [c, i]));
    // the running score, home minus away, at every scoring play; a row whose score goes backward is a feed glitch
    let h = 0, a = 0, maxH = 0, maxA = 0, first = null, homeBehind = false, awayBehind = false, homeTiedAfter = false, awayTiedAfter = false, homeAhead = false, awayAhead = false;
    for (const x of P.a) {
      const sh = x[ix.scoreHome], sa = x[ix.scoreAway];
      if (sh === "" || sh == null || sa === "" || sa == null) continue;
      const nh = +sh, na = +sa;
      if (!Number.isFinite(nh) || !Number.isFinite(na) || nh < h || na < a || (nh === h && na === a)) continue;
      h = nh; a = na;
      if (first == null) first = h > a ? "home" : "away";
      const m = h - a;
      maxH = Math.max(maxH, m); maxA = Math.max(maxA, -m);
      if (m < 0) homeBehind = true; if (m > 0) awayBehind = true;
      if (m > 0) homeAhead = true; if (m < 0) awayAhead = true;
      if (m === 0 && first) { if (first === "home") homeTiedAfter = true; else awayTiedAfter = true; }
    }
    // check the final score against the box score (the players' points)
    const tp = {}; let ok = true;
    for (const p of Object.values(g.p)) { if ((p.off || []).includes("pts")) ok = false; for (const q of p.q) tp[p.t] = (tp[p.t] || 0) + q[ci]; }
    if (ok) { checked++; if (tp[g.home] !== h || tp[g.away] !== a) { off++; continue; } }
    games++;
    const won = { home: h > a, away: a > h };
    for (const side of ["home", "away"]) {
      const tri = g[side], lead = side === "home" ? maxH : maxA, down = side === "home" ? maxA : maxH;
      const behind = side === "home" ? homeBehind : awayBehind, ahead = side === "home" ? homeAhead : awayAhead;
      const tiedAfter = side === "home" ? homeTiedAfter : awayTiedAfter;
      (team[tri] ??= []).push({
        comeback10: won[side] && down >= 10, blown10: !won[side] && lead >= 10, neverTrailed: !behind, neverLed: !ahead,
        wire: first === side && !behind && !tiedAfter,
      });
    }
  }
  for (const [tri, gs] of Object.entries(team)) {
    const fr = ALIAS[tri] || tri;
    for (const k of KEYS) {
      let n = 0;
      gs.forEach((x, i) => {
        if (x[k]) n++;
        const b = rec[k].byGame[i];
        if (!b || n > b[0]) rec[k].byGame[i] = [n, fr, S];
      });
      if (n > rec[k].season[0]) rec[k].season = [n, fr, S];
    }
  }
}
const out = { v: 1, since: seasons[0], through: THROUGH, built: new Date().toISOString().slice(0, 10), keys: KEYS,
  note: "Regular season. season: [the most in a season, team, season]; byGame[i]: the most through i+1 team games [n, team, season] (the first to reach it). From NBA.com's play-by-play: the running score at each scoring play; games whose final score doesn't match the box score are left out.",
  games, check: { checked, off, noPlays: skipped }, ...rec };
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`${games} games, ${off} of ${checked} checked games off (left out), ${skipped} without plays`);
for (const k of KEYS) console.log(k, "season record", rec[k].season.join(" "), "· through 22 games", (rec[k].byGame[21] || []).join(" "));
