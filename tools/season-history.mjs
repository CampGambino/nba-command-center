#!/usr/bin/env node
// Tables from the box-score archive (1993-94 to 2025-26) for src/records/seasonfeats.js (0.193.0; the user, 11/29, 4:52 PM:
// "I don't think we do #5 so start on that … #10 is good too … All the medium stuff can be built too", and Marc Stein on
// Giannis's "first reserve appearance since December 2015": "it counts how many games they have started in a row").
//
//   node tools/season-history.mjs [--dir /home/claude/work/full]   →  src/data/season-history-2025-26.json
//
//   starts    { id: [run, runFrom, lastBench] }: each player of 2024-25 or 2025-26, his straight starts in games he played at
//             the end of 2025-26 (a team game without starters marked is skipped, neither a start nor a bench game), and the
//             last game he came off the bench (null: never, since 1993-94)
//   rookies   { stat: [for N = 1..82: the 15 best totals through a player's first N career games, [total, id, season]] }: debuts
//             from 1993-94, by ESPN's debut year (src/data/birthdates.json)
//   opens     { kind: the 25 longest runs to open a season, [games, id, season] }, one a player-season
//   venue     { "TEAM|season": [home results, road results] } as "WWL…", the franchise's
//   careers   { id: { kind: count } } since 1993-94: 50- and 40-point games, triple-doubles, 20-20 games
//   prefix    { N: [[id, season, pts, reb, ast, stl, blk, fg3m]] }: a player's totals through his first N games of a season
//             (N = 3..30), kept when two of his per-game numbers reach the bars in PREFIX_BAR (so counts at those bars are whole)
//   windows   { N: [[id, season, date of the last, pts, reb, ast, stl, blk, fg3m]] }: the same for any N games in a row he played
//             (N = 5..20, within a season), at the higher WINDOW_BAR
// 0.210.0: --older adds NBA.com's 1976-77 to 1992-93 games (f-old-*.json, tools/older-archive.mjs; ids, debuts and drafts in
// src/data/older-ids.json); `from` says where the tables start. Steals and blocks count from 1983-84 (src/records/morefeats.js
// STAT_FROM): the rookies' steal and block lists take debuts from then, and an older season's stretches carry its steals and
// blocks as null. A 1976-77 debut is a rookie only if drafted in 1976: the ABA's players (David Thompson, drafted 1975) joined that season. ESPN's debut years count the ABA (Moses Malone, 1974).
import fs from "node:fs";
import path from "node:path";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { OPEN_KINDS, CAREER_KINDS, PREFIX_BAR, WINDOW_BAR, STATS6 } from "../src/records/seasonfeats.js";
import { STAT_FROM } from "../src/records/morefeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), OLDER = process.argv.includes("--older"), FIRST = OLDER ? 1973 : 1993;
const OLD = OLDER ? JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")) : { debut: {}, drafted: {} };
const whole = (k, s) => s >= Math.max(FIRST, STAT_FROM[k] ?? FIRST);   // a stat's season is on file whole
const ALIAS = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", VAN: "MEM", SEA: "OKC", NJ: "BKN", NOK: "NOP", NOH: "NOP", PHO: "PHX", CHH: "CHA" }, tri = (a) => ALIAS[a] || a;
const seasonOf = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

const games = [], seen = new Set(), NAME = {};
const DEBUT = { ...(OLD.debut || {}), ...(JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8")).debut || {}) };
for (const f of fs.readdirSync(DIR).filter((x) => (OLDER ? /^f-(nba-|old-)?\d+\.json$/ : /^f-(nba-)?\d+\.json$/).test(x))) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (g?.d && countedGame(g, seen, CUP_TITLE_DATES)) games.push(g);
}
games.sort((a, b) => a.d.localeCompare(b.d));
const through = games[games.length - 1].d;
// a player's games, in order: [season, date, starter (1, 0, or null: not marked), line]
const P = {}, venue = {};
for (const g of games) {
  const s = seasonOf(g.d);
  for (const t of g.t) {
    const known = t.p.filter((p) => p[3] === 1).length === 5, opp = g.t.find((x) => x !== t);
    const won = (t.s ?? 0) > (opp.s ?? 0);
    const key = `${tri(t.t)}|${tag(s)}`, home = t.home === 1;
    (venue[key] ??= ["", ""])[home ? 0 : 1] += won ? "W" : "L";
    for (const p of t.p) {
      if (!(p[4] > 0 || p[5] > 0)) continue;
      const id = String(p[0]); if (p[1]) NAME[id] = p[1];
      (P[id] ??= []).push([s, g.d, known ? p[3] : null, { pts: p[5] || 0, reb: p[14] || 0, ast: p[15] || 0, stl: p[16] || 0, blk: p[17] || 0, fg3m: p[8] || 0 }]);
    }
  }
}
const starts = {}, rookies = {}, opens = {}, careers = {}, prefix = {}, windows = {};
const lastSeasons = new Set([2024, 2025]);
const push = (o, k, v) => (o[k] ??= []).push(v);
for (const [id, gs] of Object.entries(P)) {
  // starts
  if (gs.some((x) => lastSeasons.has(x[0]))) {
    let run = 0, from = null, bench = null;
    for (const x of gs) { if (x[2] === 1) { if (!run) from = x[1]; run++; } else if (x[2] === 0) { run = 0; from = null; bench = x[1]; } }
    starts[id] = [run, from, bench];
  }
  // careers
  const c = {};
  for (const x of gs) for (const [k, test] of CAREER_KINDS) if (test(x[3])) c[k] = (c[k] || 0) + 1;
  if (Object.keys(c).length) careers[id] = c;
  // rookies: a player whose first archive season is his debut season (ESPN's debutYear; without one, a first season from
  // 1994-95, since a player first seen in 1993-94 may have played before it). Michael Jordan's 1994-95 is not a debut.
  const deb = DEBUT[id], dr = OLD.drafted?.[id], aba = gs[0][0] <= 1976 && id.startsWith("n") && dr !== gs[0][0];
  if (!aba && (deb != null ? deb === gs[0][0] : gs[0][0] >= FIRST + 1)) {
    const tot = Object.fromEntries(STATS6.map((k) => [k, 0]));
    gs.slice(0, 82).forEach((x, i) => { for (const k of STATS6) { if (!whole(k, gs[0][0])) continue; tot[k] += x[3][k] || 0; ((rookies[k] ??= [])[i] ??= []).push([tot[k], id, tag(gs[0][0])]); } });
  }
  // by season
  const bySeason = {};
  for (const x of gs) (bySeason[x[0]] ??= []).push(x);
  for (const [s, sg] of Object.entries(bySeason)) {
    for (const [k, test] of OPEN_KINDS) { let n = 0; while (n < sg.length && test(sg[n][3])) n++; if (n >= 3) push(opens, k, [n, id, tag(+s)]); }
    const cum = [];
    let t = Object.fromEntries(STATS6.map((k) => [k, 0]));
    sg.forEach((x) => { t = Object.fromEntries(STATS6.map((k) => [k, t[k] + (x[3][k] || 0)])); cum.push(t); });
    const nul = (v) => STATS6.map((k, i) => (whole(k, +s) ? v[i] : null));   // a stat not whole that season: null
    const strong = (v, n, bar) => STATS6.filter((k) => v[k] / n >= bar[k]).length >= 2;
    for (let n = 3; n <= Math.min(30, sg.length); n++) { const v = cum[n - 1]; if (strong(v, n, PREFIX_BAR)) push(prefix, n, [id, tag(+s), ...nul(STATS6.map((k) => v[k]))]); }
    for (let n = 5; n <= Math.min(20, sg.length); n++) {
      // a player's stretches in a season: only those no other stretch of his beats in all six numbers (a count of players
      // reaching given totals needs nothing more)
      const keep = [];
      for (let e = n - 1; e < sg.length; e++) {
        const v = STATS6.map((k) => cum[e][k] - (e - n >= 0 ? cum[e - n][k] : 0));
        if (!strong(Object.fromEntries(STATS6.map((k, i) => [k, v[i]])), n, WINDOW_BAR)) continue;
        if (keep.some((x) => x.v.every((y, i) => y >= v[i]))) continue;
        for (let i = keep.length - 1; i >= 0; i--) if (v.every((y, j) => y >= keep[i].v[j])) keep.splice(i, 1);
        keep.push({ v, d: sg[e][1] });
      }
      for (const x of keep) push(windows, n, [id, tag(+s), x.d, ...nul(x.v)]);
    }
  }
}
for (const k of Object.keys(rookies)) rookies[k] = rookies[k].map((list) => list.sort((a, b) => b[0] - a[0]).slice(0, 15));
for (const k of Object.keys(opens)) opens[k] = opens[k].sort((a, b) => b[0] - a[0]).slice(0, 25);
// windows: one entry a player a season a length at most per distinct totals is still many; keep each player-season's best by
// the sum of its per-stat shares, plus every window (they are needed for whole counts) — sizes are printed below
const ids = new Set([...Object.keys(starts), ...Object.values(rookies).flat(2).map((x) => x[1]), ...Object.values(opens).flat().map((x) => x[1]), ...Object.keys(careers).filter((id) => Object.values(careers[id]).some((v) => v >= 3)), ...Object.values(prefix).flat().map((x) => x[0]), ...Object.values(windows).flat().map((x) => x[0])]);
const out = { from: tag(FIRST), through, source: OLDER ? "NBA.com's game logs 1976-77 to 1992-93 (tools/older-archive.mjs) and ESPN box scores 1993-94 to 2025-26; tools/season-history.mjs" : "ESPN box scores 1993-94 to 2025-26 (the archive, tools/odd-games/README.md); tools/season-history.mjs", stats: STATS6, starts, rookies, opens, venue, careers, prefix, windows, ids: Object.keys(P).sort(), names: Object.fromEntries([...ids].filter((id) => NAME[id]).sort().map((id) => [id, NAME[id]])) };
const s = JSON.stringify(out);
fs.writeFileSync("src/data/season-history-2025-26.json", s);
const size = (o) => (JSON.stringify(o).length / 1e6).toFixed(2);
console.log(`${games.length} games through ${through}; ${(s.length / 1e6).toFixed(2)} MB: starts ${size(starts)}, rookies ${size(rookies)}, opens ${size(opens)}, venue ${size(venue)}, careers ${size(careers)}, prefix ${size(prefix)}, windows ${size(windows)}`);
