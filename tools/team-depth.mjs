#!/usr/bin/env node
// When each team-season since 1973-74 got its k-th different player with a feat (0.225.0; src/records/teamdepth.js).
//
//   node --max-old-space-size=7000 tools/team-depth.mjs [--dir /home/claude/work/full]
//     →  src/data/team-depth-2025-26.json
//        { from, from1983, through, games, teamSeasons, source,
//          feats: { id: { n: team-seasons in its window, reach: { k: [team-seasons whose k-th came in game 0, 1, 2, …] },
//                         fast: { k: [[game, team, season] ×3] }, most: [[players, team, season] ×3] } } }
//
// A team-season's game numbers are its game days in order. The archive is tools/odd-games/README.md's (ESPN 1993-94 on,
// NBA.com's game logs 1973-74 to 1992-93 as f-old-*.json); nothing else of it is in the repo. Steals and blocks feats
// count team-seasons from 1983-84 (the first season every game has them).
import fs from "node:fs";
import path from "node:path";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { DEPTH_FEATS, depthOf } from "../src/records/teamdepth.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full");
const seasonOf = (d) => { if (d >= "2020-07-01" && d <= "2020-10-31") return 2019; const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 ? y : y - 1; };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const seen = new Set(), TS = new Map();
let n = 0, first = "9999", through = "";
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-|old-)?[\d]+\.json$/.test(x)).sort()) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d || !countedGame(g, seen, CUP_TITLE_DATES)) continue;
  n++; if (g.d > through) through = g.d; if (g.d < first) first = g.d;
  const s = seasonOf(g.d);
  for (const t of g.t) {
    const key = `${s}|${t.t}`, k = t.known || {}, v = (x, ok) => (ok === false || x == null ? 0 : x);
    let a = TS.get(key); if (!a) TS.set(key, (a = []));
    for (const p of t.p) { if (!(p[4] > 0 || p[5] > 0)) continue; a.push({ d: g.d, id: String(p[0]), pts: p[5] || 0, reb: v(p[14], k.reb), ast: v(p[15], k.ast), stl: v(p[16], k.stl), blk: v(p[17], k.blk), fg3m: p[8] || 0 }); }
  }
}
const feats = Object.fromEntries(DEPTH_FEATS.map((F) => [F.id, { n: 0, reach: {}, fast: {}, most: [] }]));
for (const [key, lines] of TS) {
  const [s, team] = key.split("|"), D = depthOf(lines);
  for (const F of DEPTH_FEATS) {
    if (F.from && +s < F.from) continue;
    const H = feats[F.id], r = D.reach[F.id]; H.n++;
    r.forEach((g, i) => { const k = i + 1; (H.reach[k] ??= []); H.reach[k][g] = (H.reach[k][g] || 0) + 1; (H.fast[k] ??= []).push([g, team, tag(+s)]); });
    H.most.push([r.length, team, tag(+s)]);
  }
}
for (const H of Object.values(feats)) {
  for (const k of Object.keys(H.reach)) { H.reach[k] = Array.from(H.reach[k], (x) => x || 0); H.fast[k] = H.fast[k].sort((a, b) => a[0] - b[0] || b[2].localeCompare(a[2])).slice(0, 3); }
  H.most = H.most.sort((a, b) => b[0] - a[0] || b[2].localeCompare(a[2])).slice(0, 3);
}
const y0 = seasonOf(first);
fs.writeFileSync("src/data/team-depth-2025-26.json", JSON.stringify({ from: tag(y0), from1983: "1983-84", through, games: n, teamSeasons: TS.size, made: new Date().toISOString().slice(0, 10),
  source: "NBA.com's game logs 1973-74 to 1992-93 and ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); tools/team-depth.mjs", feats }));
console.log(`${n} games ${first} to ${through}; ${TS.size} team-seasons; ` + DEPTH_FEATS.map((F) => `${F.id}: most ${feats[F.id].most[0].join(" ")}`).join("; "));
