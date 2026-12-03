#!/usr/bin/env node
// Two tables from the box-score archive (1993-94 to 2025-26) for the morning-after lines of src/records/nightfeats.js (0.192.0):
//
//   src/data/teammates-history-2025-26.json  { through, source, games: [[date, franchise, [[espnId, pts], ...top 4]]] }
//     every team game where the 2nd scorer had 28+, the 3rd 22+ or the 4th 20+ (the user, 11/29, backfill #4: "Grimes 47 and
//     Dončić 35", "Embiid, Brown and Maxey 25+ each").
//   src/data/age-history-2025-26.json  { through, source, feats, young: { feat: [[ageDays, id, date, value]] }, old: {...},
//     teen: { id: { games, pts, reb, ast, feat: n } }, over35: { id: { feat: n } }, teenHigh: { pts|reb|ast: [[value, id, date, ageDays]] } }
//     (backfill #13, opened by birthdates: "teenager, youngest and oldest").
//
//   node tools/night-history.mjs [--dir /home/claude/work/full]
// The games are the archive's counted ones (tools/odd-games/counted.mjs); a game played is one with minutes or points.
import fs from "node:fs";
import path from "node:path";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { AGE_FEATS, ageDays, isTeen } from "../src/records/nightfeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), OLDER = process.argv.includes("--older");   // 0.210.0: and NBA.com's older games (1973-74 on since 0.215.0)
const ALIAS = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", VAN: "MEM", SEA: "OKC", NJ: "BKN", NOK: "NOP", NOH: "NOP", PHO: "PHX", CHH: "CHA" }, tri = (a) => ALIAS[a] || a;
const DOB = { ...(OLDER ? JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")).dob : {}), ...JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8")).dob };
const KEEP = 40;   // youngest and oldest kept for each feat

const seen = new Set(), mates = [], young = {}, old = {}, teen = {}, over35 = {}, teenHigh = { pts: [], reb: [], ast: [] };
let n = 0, through = "";
const NAME = {};
for (const f of fs.readdirSync(DIR).filter((x) => (OLDER ? /^f-(nba-|old-)?[\d]+\.json$/ : /^f-(nba-)?[\d]+\.json$/).test(x)).sort()) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d || !countedGame(g, seen, CUP_TITLE_DATES)) continue;
  n++; if (g.d > through) through = g.d;
  for (const t of g.t) {
    const played = t.p.filter((p) => p[4] > 0 || p[5] > 0);
    const top = played.map((p) => [String(p[0]), p[5] || 0]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    if ((top[1]?.[1] ?? 0) >= 28 || (top[2]?.[1] ?? 0) >= 22 || (top[3]?.[1] ?? 0) >= 20) mates.push([g.d, tri(t.t), top]);
    for (const p of played) {
      const id = String(p[0]), dob = DOB[id];
      if (p[1]) NAME[id] = p[1];
      if (!dob) continue;
      const line = { pts: p[5] || 0, reb: p[14] || 0, ast: p[15] || 0, stl: p[16] || 0, blk: p[17] || 0 };
      const age = ageDays(dob, g.d), teenNow = isTeen(dob, g.d), vet = age >= 35 * 365.25;
      for (const [k, test, val] of AGE_FEATS) {
        if (!test(line)) continue;
        const y = (young[k] ??= {}), o = (old[k] ??= {});
        if (!y[id] || age < y[id][0]) y[id] = [age, id, g.d, val(line)];
        if (!o[id] || age > o[id][0]) o[id] = [age, id, g.d, val(line)];
        if (teenNow) { const r = (teen[id] ??= { games: 0, pts: 0, reb: 0, ast: 0 }); r[k] = (r[k] || 0) + 1; }
        if (vet) { const r = (over35[id] ??= {}); r[k] = (r[k] || 0) + 1; }
      }
      if (teenNow) {
        const r = (teen[id] ??= { games: 0, pts: 0, reb: 0, ast: 0 });
        r.games++; r.pts += line.pts; r.reb += line.reb; r.ast += line.ast;
        for (const k of ["pts", "reb", "ast"]) teenHigh[k].push([line[k], id, g.d, age]);
      }
    }
  }
  if (n % 2000 === 0) for (const k of Object.keys(teenHigh)) { teenHigh[k].sort((a, b) => b[0] - a[0]); teenHigh[k] = teenHigh[k].slice(0, KEEP); }
}
// one entry a player (his youngest and his oldest game with the feat), the KEEP youngest and oldest players
for (const k of Object.keys(young)) { young[k] = Object.values(young[k]).sort((a, b) => a[0] - b[0]).slice(0, KEEP); old[k] = Object.values(old[k]).sort((a, b) => b[0] - a[0]).slice(0, KEEP); }
for (const k of Object.keys(teenHigh)) { teenHigh[k].sort((a, b) => b[0] - a[0]); teenHigh[k] = teenHigh[k].slice(0, KEEP); }
const src = `${OLDER ? "NBA.com's game logs 1973-74 to 1992-93 (tools/older-archive.mjs) and " : ""}ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); birthdates from src/data/birthdates.json${OLDER ? " and src/data/older-ids.json" : ""}; tools/night-history.mjs`, from = OLDER ? "1973-74" : "1993-94";   // 0.227.0: was "1976-77" after 0.215.0 added 1973-76 to the games (the label alone lagged)
const pick = (ids) => Object.fromEntries([...new Set(ids)].filter((id) => NAME[id]).sort().map((id) => [id, NAME[id]]));
fs.writeFileSync("src/data/teammates-history-2025-26.json", JSON.stringify({ from, through, source: src, games: mates, names: pick(mates.flatMap((m) => m[2].map((x) => x[0]))) }));
const ageIds = [...Object.values(young).flat(), ...Object.values(old).flat()].map((x) => x[1]).concat(Object.keys(teen), Object.keys(over35), Object.values(teenHigh).flat().map((x) => x[1]));
fs.writeFileSync("src/data/age-history-2025-26.json", JSON.stringify({ from, through, source: src, feats: AGE_FEATS.map((x) => x[0]), young, old, teen, over35, teenHigh, names: pick(ageIds) }));
console.log(`${n} games through ${through}: ${mates.length} team games for teammates; ${Object.keys(teen).length} teenagers, ${Object.keys(over35).length} players at 35+`);
