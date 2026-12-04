#!/usr/bin/env node
// Every notable line since 1973-74, for "his 3rd game with 40+ points and 7+ blocks: nobody has more" (0.232.0; the user,
// 12/4, of a post that Cooper Flagg "now has the 3rd most games by a forward in NBA HISTORY with 25+ PTS, 10+ AST, 5+ REB,
// 5+ STL. Only LeBron & Pippen have more": "Is this true or even provable? And I'm not saying track this one specifically,
// but the concept of it").
//
//   node --max-old-space-size=6000 tools/combo-lines.mjs [--dir /home/claude/work/full]
//     →  src/data/combo-lines-2025-26.json.gz
//        { from, through, source, floor, rows: [[id, date, pts, reb, ast, stl, blk, fg3m]], names }
//
// A row is a regular-season line, by a player of any age, in which two or more stats reach their floor (comboKeep,
// src/records/nightfeats.js: 20 points, 10 rebounds, 8 assists, 4 steals, 4 blocks, 5 threes). -1: the stat is not on file
// for that game (steals and blocks before 1983-84 in part). tools/age-combos.mjs keeps the same lines for the young and the
// old only, with their ages. The archive is tools/odd-games/README.md's (ESPN 1993-94 on, NBA.com's game logs 1973-74 to
// 1992-93 as f-old-*.json). Nothing else of the archive is in the repo. Run it again once a season.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { AGE_COMBO, comboKeep } from "../src/records/nightfeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full");
const seen = new Set(), rows = [], NAME = {};
let n = 0, first = "9999", through = "";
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
      if (p[1]) NAME[id] = p[1];
      rows.push([id, g.d, l.pts, l.reb, l.ast, l.stl, l.blk, l.fg3m]);
    }
  }
}
rows.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
const y = +first.slice(0, 4) - (+first.slice(5, 7) >= 8 ? 0 : 1), from = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const out = { from, through, made: new Date().toISOString().slice(0, 10), games: n,
  source: "NBA.com's game logs 1973-74 to 1992-93 (tools/older-archive.mjs) and ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); tools/combo-lines.mjs",
  floor: AGE_COMBO.floor, rows, names: Object.fromEntries([...new Set(rows.map((r) => r[0]))].map((id) => [id, NAME[id]])) };
const file = "src/data/combo-lines-2025-26.json.gz", str = JSON.stringify(out);
fs.writeFileSync(file, zlib.gzipSync(str, { level: 9 }));
console.log(`${file}: ${n} games ${from} to ${through}; ${rows.length} lines with two stats at their floor by ${Object.keys(out.names).length} players; ${(fs.statSync(file).size / 1024).toFixed(0)} KB (${(str.length / 1e6).toFixed(1)} MB unpacked)`);
