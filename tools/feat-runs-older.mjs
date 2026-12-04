#!/usr/bin/env node
/**
 * NBA.com's 1976-77 to 1992-93 games added to the players' runs by franchise (0.211.0; the user, 12/2: "I am comfortable moving
 * the year on the cards for more accuracy"). Runs are within one season and one franchise (tools/build-feat-runs.mjs), so the
 * older seasons are counted on their own and put beside the file's: nothing of 1993-94 on changes.
 *
 *   node tools/feat-runs-older.mjs [--dir /home/claude/work/full] [--logs /home/claude/work/older] [--file src/data/player-feat-runs-2026-27.json.gz]
 *
 * The games: the archive's f-old-*.json (tools/older-archive.mjs; every one's player points add up to the score). A regular-season
 * game in NBA.com's team logs that isn't there (6 left out) is a night that can't be read: it ends a run in `runs` and counts as the
 * feat in `maybe`, as tools/build-feat-runs.mjs does. Blocks are whole only from 1983-84 (src/records/morefeats.js STAT_FROM), so
 * blk5 runs start then (`fromBy`). The file says `from: "1976-77"`.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { countedGame } from "./odd-games/counted.mjs";
import { STAT_FROM } from "../src/records/morefeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), LOGS = arg("--logs", "/home/claude/work/older"), FILE = arg("--file", "src/data/player-feat-runs-2026-27.json.gz");
const tens = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((x) => x >= 10).length;
// the same feats, keys and order as tools/build-feat-runs.mjs and src/anticipate/prep.js (a test keeps them equal), and the stats each needs
const FEATS = [["pts50", (g) => g.pts >= 50, ["pts"]], ["pts40", (g) => g.pts >= 40, ["pts"]], ["pts35", (g) => g.pts >= 35, ["pts"]], ["pts30", (g) => g.pts >= 30, ["pts"]],
  ["reb20", (g) => g.reb >= 20, ["reb"]], ["reb15", (g) => g.reb >= 15, ["reb"]], ["ast15", (g) => g.ast >= 15, ["ast"]], ["ast12", (g) => g.ast >= 12, ["ast"]],
  ["fg3m7", (g) => g.fg3m >= 7, ["fg3m"]], ["fg3m5", (g) => g.fg3m >= 5, ["fg3m"]], ["blk5", (g) => g.blk >= 5, ["blk"]], ["td", (g) => tens(g) >= 3, ["pts", "reb", "ast"]]];
const seasonOf = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const TRI = { 1610612737: "ATL", 1610612738: "BOS", 1610612739: "CLE", 1610612741: "CHI", 1610612742: "DAL", 1610612743: "DEN", 1610612744: "GSW", 1610612745: "HOU", 1610612746: "LAC", 1610612747: "LAL",
  1610612748: "MIA", 1610612749: "MIL", 1610612750: "MIN", 1610612751: "BKN", 1610612752: "NYK", 1610612753: "ORL", 1610612754: "IND", 1610612755: "PHI", 1610612756: "PHX", 1610612757: "POR",
  1610612758: "SAC", 1610612759: "SAS", 1610612760: "OKC", 1610612762: "UTA", 1610612764: "WAS", 1610612765: "DET", 1610612766: "CHA" };

const R = JSON.parse(zlib.gunzipSync(fs.readFileSync(FILE)));
// 0.215.0: run again over a file that has older seasons: they are taken out first and counted afresh (1973-74 on)
const modern = (L) => (L || []).filter((r) => r[4] >= "1993-94");
R.runs = modern(R.runs); R.maybe = modern(R.maybe);
R.unknown = Object.fromEntries(Object.entries(R.unknown || {}).map(([t, o]) => [t, Object.fromEntries(Object.entries(o).filter(([s]) => s >= "1993-94"))]));
R.source = String(R.source || "").replace(/; \d{4}-\d\d to 1992-93 from NBA\.com.*$/, "");
// the games on file, and every regular-season game NBA.com's team logs have
const bySeason = {}, names = {}, have = new Set(), seen = new Set();
for (const f of fs.readdirSync(DIR).filter((x) => /^f-old-\d+\.json$/.test(x))) {
  const g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
  if (!countedGame(g, seen)) continue;
  have.add(g.gid);
  const s = seasonOf(g.d);
  for (const t of g.t) {
    const row = { d: g.d, known: true, lines: new Map() };
    for (const p of t.p) {
      if (!(p[4] > 0 || p[5] > 0)) continue;
      names[p[0]] = p[1];
      row.lines.set(String(p[0]), { pts: p[5] || 0, reb: p[14] || 0, ast: p[15] || 0, stl: p[16] || 0, blk: p[17] || 0, fg3m: p[8] || 0 });
    }
    ((bySeason[s] ??= {})[t.t] ??= []).push(row);
  }
}
const unknown = {};
for (const f of fs.readdirSync(LOGS).filter((x) => /^t-\d{4}-\d\d\.json$/.test(x))) {
  const T = JSON.parse(fs.readFileSync(path.join(LOGS, f), "utf8")).resultSets[0], i = (k) => T.headers.indexOf(k);
  for (const r of T.rowSet) {
    if (have.has(r[i("GAME_ID")])) continue;
    const d = r[i("GAME_DATE")].slice(0, 10), team = TRI[r[i("TEAM_ID")]], s = seasonOf(d);
    ((bySeason[s] ??= {})[team] ??= []).push({ d, known: false, lines: new Map() });
    ((unknown[team] ??= {})[tag(s)] ??= []).push(d);
  }
}
// runs, as tools/build-feat-runs.mjs counts them (certain, and an upper bound where a night can't be read)
const runs = [], maybe = [];
for (const [s0, teams] of Object.entries(bySeason)) for (const [team, list] of Object.entries(teams)) {
  const season = tag(+s0);
  list.sort((a, b) => a.d.localeCompare(b.d));
  const ids = new Set(list.flatMap((r) => [...r.lines.keys()]));
  const gaps = list.some((r) => !r.known);
  for (const id of ids) for (const [k, test, stats] of FEATS) {
    if (+s0 < Math.max(...stats.map((x) => STAT_FROM[x] ?? 1973))) continue;   // blocks before 1983-84: not whole
    const seq = [];
    for (const r of list) { if (!r.known) seq.push([null, r.d]); else if (r.lines.has(id)) seq.push([test(r.lines.get(id)), r.d]); }
    const walk = (wild, out) => {
      let n = 0, sure = 0, end = null;
      const close = () => { if (n >= 2 && (!wild || n > sure) && (wild ? sure >= 1 : true)) out.push([team, k, n, id, season, end]); n = 0; sure = 0; };
      for (const [v, d] of seq) { if (v === true || (wild && v === null)) { n++; if (v === true) { sure++; end = d; } } else close(); }
      close();
    };
    walk(false, runs);
    if (gaps) walk(true, maybe);
  }
}
const byN = (a, b) => b[2] - a[2] || a[5].localeCompare(b[5]);
const merged = { ...R, source: `${R.source}; 1973-74 to 1992-93 from NBA.com's game logs (tools/older-archive.mjs), added by tools/feat-runs-older.mjs`, from: "1973-74",
  fromBy: { blk5: "1983-84" }, built: new Date().toISOString().slice(0, 10),
  runs: [...R.runs, ...runs].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || byN(a, b)),
  maybe: [...(R.maybe || []), ...maybe].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || byN(a, b)),
  unknown: Object.fromEntries([...new Set([...Object.keys(R.unknown || {}), ...Object.keys(unknown)])].map((t) => [t, { ...(unknown[t] || {}), ...(R.unknown?.[t] || {}) }])),
  counts: { ...R.counts, olderRuns: runs.length, olderMaybe: maybe.length },
  names: { ...R.names, ...Object.fromEntries([...new Set([...runs, ...maybe].map((r) => r[3]))].filter((id) => names[id]).map((id) => [id, names[id]])) } };
fs.writeFileSync(FILE, zlib.gzipSync(JSON.stringify(merged), { level: 9 }));
console.log(`${have.size} older games; ${Object.values(unknown).reduce((a, x) => a + Object.values(x).flat().length, 0)} team-nights unreadable; ${runs.length} runs and ${maybe.length} upper bounds added (${R.runs.length} on file before)`);
