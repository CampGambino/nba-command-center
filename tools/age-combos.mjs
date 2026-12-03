#!/usr/bin/env node
// The lines of the young and the old, for "no other teenager has had…" (0.222.0; the user, 12/3, of ESPN's "Cooper Flagg
// recorded his second career game with 25+ PTS, 10 AST and 5 STL. No other teenager in NBA history has one": "you have all
// the data… to find interesting tidbits like this without actually finding this exact parameters").
//
//   node --max-old-space-size=6000 tools/age-combos.mjs [--dir /home/claude/work/full]
//     →  src/data/age-combos-2025-26.json.gz
//        { from, through, source, floor, rows: [[age in years, id, date, pts, reb, ast, stl, blk, fg3m]], names }
//
// A row is a regular-season line by a player younger than AGE_COMBO.young or AGE_COMBO.old and over (src/records/nightfeats.js)
// in which two or more stats reach their floor (comboKeep). -1: the stat is not on file for that game (steals and blocks
// before 1983-84 in part). The archive is tools/odd-games/README.md's (ESPN 1993-94 on, NBA.com's game logs 1973-74 to
// 1992-93 as f-old-*.json); birthdates are src/data/birthdates.json and src/data/older-ids.json. Nothing else of the archive
// is in the repo. The lines without a birthdate (207 on 12/3/26) are five players of 1986-87 to 1992-93 (Larry Johnson, Armen
// Gilliam, Hot Rod Williams, Steve Smith, Clarence Weatherspoon), each 22 to 34 in those seasons: in neither group.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { AGE_COMBO, comboKeep, ageYears } from "../src/records/nightfeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full");
const DOB = { ...JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")).dob, ...JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8")).dob };
const seen = new Set(), rows = [], NAME = {};
let n = 0, first = "9999", through = "", noDob = 0, lines = 0;
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-|old-)?[\d]+\.json$/.test(x)).sort()) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d || !countedGame(g, seen, CUP_TITLE_DATES)) continue;
  n++; if (g.d > through) through = g.d; if (g.d < first) first = g.d;
  for (const t of g.t) {
    const k = t.known || {}, v = (x, ok) => (ok === false || x == null ? -1 : x);
    for (const p of t.p) {
      if (!(p[4] > 0 || p[5] > 0)) continue;
      const id = String(p[0]), l = { pts: p[5] || 0, reb: v(p[14], k.reb), ast: v(p[15], k.ast), stl: v(p[16], k.stl), blk: v(p[17], k.blk), fg3m: p[8] || 0 };
      if (!comboKeep(l)) continue;
      lines++;
      const dob = DOB[id]; if (!dob) { noDob++; continue; }
      const age = ageYears(dob, g.d);
      if (!(age < AGE_COMBO.young || age >= AGE_COMBO.old)) continue;
      if (p[1]) NAME[id] = p[1];
      rows.push([age, id, g.d, l.pts, l.reb, l.ast, l.stl, l.blk, l.fg3m]);
    }
  }
}
rows.sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
const y = +first.slice(0, 4) - (+first.slice(5, 7) >= 8 ? 0 : 1), from = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const out = { from, through, made: new Date().toISOString().slice(0, 10), games: n,
  source: "NBA.com's game logs 1973-74 to 1992-93 (tools/older-archive.mjs) and ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); birthdates from src/data/birthdates.json and src/data/older-ids.json; tools/age-combos.mjs",
  floor: AGE_COMBO.floor, young: AGE_COMBO.young, old: AGE_COMBO.old, noBirthdate: noDob, kept: lines, rows, names: Object.fromEntries([...new Set(rows.map((r) => r[1]))].map((id) => [id, NAME[id]])) };
const file = "src/data/age-combos-2025-26.json.gz", str = JSON.stringify(out);
fs.writeFileSync(file, zlib.gzipSync(str, { level: 9 }));
console.log(`${file}: ${n} games ${from} to ${through}; ${lines} lines with two stats at their floor, ${noDob} by a player with no birthdate on file; ${rows.length} rows kept (${rows.filter((r) => r[0] < 20).length} by teenagers, ${rows.filter((r) => r[0] < AGE_COMBO.young).length} under ${AGE_COMBO.young}, ${rows.filter((r) => r[0] >= AGE_COMBO.old).length} at ${AGE_COMBO.old}+); ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
