#!/usr/bin/env node
// Every game since 1973-74 that meets one of NBA Live's "only player(s) ever" lines (0.224.0; src/records/combobook.js).
//
//   node --max-old-space-size=6000 tools/combo-holders.mjs [--dir /home/claude/work/full]
//     →  src/data/combo-holders-2025-26.json   { from, through, games, source, counts: { sig: games }, combos: { sig: [[name, date]] } }
//
// The lines are src/data/live-combos.json. A stat that is not on file for a game (steals and blocks before 1983-84 in part)
// can't meet a line. The archive is tools/odd-games/README.md's; nothing else of it is in the repo. A line met by more
// than KEEP games is not an "only" line at all: its games are counted, the newest KEEP named.
import fs from "node:fs";
import path from "node:path";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { comboSig, comboMeets, comboKnown } from "../src/records/combobook.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), KEEP = 60;
const list = JSON.parse(fs.readFileSync("src/data/live-combos.json", "utf8")).lines.filter(([req]) => comboKnown(req));
const seen = new Set(), combos = Object.fromEntries(list.map(([req]) => [comboSig(req), []]));
let n = 0, first = "9999", through = "";
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-|old-)?[\d]+\.json$/.test(x)).sort()) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d || !countedGame(g, seen, CUP_TITLE_DATES)) continue;
  n++; if (g.d > through) through = g.d; if (g.d < first) first = g.d;
  for (const t of g.t) {
    const k = t.known || {}, v = (x, ok) => (ok === false || x == null ? null : x);
    for (const p of t.p) {
      if (!(p[4] > 0 || p[5] > 0)) continue;
      const l = { pts: p[5] || 0, reb: v(p[14], k.reb), ast: v(p[15], k.ast), stl: v(p[16], k.stl), blk: v(p[17], k.blk), fg3m: p[8] || 0 };
      for (const [req] of list) if (comboMeets(req, l)) combos[comboSig(req)].push([p[1], g.d]);
    }
  }
}
const counts = {};
for (const [sig, hits] of Object.entries(combos)) { hits.sort((a, b) => a[1].localeCompare(b[1])); counts[sig] = hits.length; if (hits.length > KEEP) combos[sig] = hits.slice(-KEEP); }
const y = +first.slice(0, 4) - (+first.slice(5, 7) >= 8 ? 0 : 1);
fs.writeFileSync("src/data/combo-holders-2025-26.json", JSON.stringify({ from: `${y}-${String((y + 1) % 100).padStart(2, "0")}`, through, games: n, made: new Date().toISOString().slice(0, 10),
  source: "NBA.com's game logs 1973-74 to 1992-93 and ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); tools/combo-holders.mjs", counts, combos }));
console.log(`${n} games ${first} to ${through}; ${list.length} lines, ${Object.values(counts).filter((c) => c === 0).length} met by no game on file, most games for one line: ${Math.max(...Object.values(counts))}`);
