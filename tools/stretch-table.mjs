#!/usr/bin/env node
/**
 * Every notable season's game lines since 1973-74, for the stretch finder (src/situations/stretches.js; 0.355.0).
 *
 * The user, 12/16, of Victor Wembanyama's last nine games: "do we have a system to catch insane stat lines over the course of
 * games. I don't even know how this pergame averages and shooting percentages compare to any other 9-game stretch in history";
 * then "i like the stretch against history, which should be vast given the example I had was a nine-game sample. we could even
 * breakdown by month or over a certain number of games or some other filters".
 *
 * Reads the PC's archives (never in the repo): NBA.com's game logs of 1973-74 to 1995-96 (`p-<season>.json`, from
 * data/older-logs-1973-96.tar.gz) and the quarter files of 1996-97 on (data/quarters). Writes one table: for every player season
 * with a run of 3 to 20 games at one of the floors below, each game's date and line. The current season is not in it: the build
 * adds it from its own box scores. Rebuilt once a season (docs/SEASON.md).
 *
 *   node tools/stretch-table.mjs --older <folder of p-*.json> --quarters <folder> --skip 2026-27 --out src/data/stretch-logs-2025-26.json.gz
 */
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path";
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const OD = arg("older"), QD = arg("quarters"), SKIP = arg("skip", ""), OUT = arg("out");
// a season is kept when some run of 3 to 20 of its games averages one of these (the finder never asks for less)
export const KEEP = { pts: 25, reb: 12, ast: 9, stl: 2.5, blk: 2.5, fg3m: 4 };
export const COLS = ["pts", "reb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"];
const P = new Map(), names = {};
const add = (id, sea, name, row) => { names[id] = name; const k = `${id}|${sea}`; (P.get(k) || P.set(k, []).get(k)).push(row); };
for (const f of fs.readdirSync(OD).filter((x) => /^p-\d{4}-\d\d\.json$/.test(x)).sort()) {
  const S = JSON.parse(fs.readFileSync(path.join(OD, f), "utf8")).resultSets[0], h = (k) => S.headers.indexOf(k), sea = f.slice(2, 9);
  const C = ["PTS", "REB", "AST", "STL", "BLK", "FGM", "FGA", "FG3M", "FG3A", "FTM", "FTA"].map(h);
  for (const r of S.rowSet) add(r[h("PLAYER_ID")], sea, r[h("PLAYER_NAME")], [String(r[h("GAME_DATE")]).slice(0, 10), ...C.map((i) => r[i])]);
}
for (const f of fs.readdirSync(QD).filter((x) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(x)).sort()) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(QD, f))));
  if (Q.season === SKIP) continue;
  const ix = COLS.map((k) => Q.cols.indexOf(k));
  for (const g of Object.values(Q.games)) { if (g.type !== "reg") continue;
    for (const [pid, x] of Object.entries(g.p)) { if (!x.q || !x.q.length) continue; add(pid, Q.season, Q.names[pid], [g.d.slice(0, 10), ...ix.map((i) => x.q.reduce((s, q) => s + (q[i] || 0), 0))]); } }
}
const keeps = (a) => { for (const [k, floor] of Object.entries(KEEP)) { const c = COLS.indexOf(k) + 1;
  for (let n = 3; n <= Math.min(20, a.length); n++) { let s = 0, bad = 0;
    for (let i = 0; i < a.length; i++) { s += a[i][c] ?? 0; bad += a[i][c] == null; if (i >= n) { s -= a[i - n][c] ?? 0; bad -= a[i - n][c] == null; } if (i >= n - 1 && !bad && s >= floor * n) return true; } } }
  return false; };
const day = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 864e5);
const ids = [], seasons = []; let games = 0, all = 0, nulls = { stl: {}, blk: {} };
for (const [k, a] of P) { all++; a.sort((x, y) => x[0].localeCompare(y[0]));
  const [id, sea] = k.split("|");
  for (const r of a) for (const s of ["stl", "blk"]) if (r[COLS.indexOf(s) + 1] == null) nulls[s][sea] = (nulls[s][sea] || 0) + 1;
  if (a.length < 3 || !keeps(a)) continue;
  if (!ids.includes(id)) ids.push(id);
  // one byte a number: the day since the game before (the first: 0), then the eleven columns (255 = not kept by the source)
  const b = Buffer.alloc(a.length * 12); a.forEach((r, i) => { b[i * 12] = i ? Math.min(254, day(r[0]) - day(a[i - 1][0])) : 0; for (let c = 1; c <= 11; c++) b[i * 12 + c] = r[c] == null ? 255 : Math.min(254, r[c]); });
  seasons.push([ids.indexOf(id), sea, a[0][0], b.toString("base64")]); games += a.length; }
seasons.sort((x, y) => x[1].localeCompare(y[1]) || x[0] - y[0]);
const out = { v: 1, note: "Game lines of every player season since 1973-74 with a run of 3 to 20 games at a KEEP floor. tools/stretch-table.mjs.", from: "1973-74", through: seasons[seasons.length - 1][1], keep: KEEP, cols: ["gap", ...COLS], names: ids.map((id) => names[id]), seasons };
const gz = zlib.gzipSync(JSON.stringify(out), { level: 9 });
if (OUT) fs.writeFileSync(OUT, gz);
console.log(`${all} player seasons read, ${seasons.length} kept (${ids.length} players, ${games} games), ${(gz.length / 1e6).toFixed(2)} MB${OUT ? ` -> ${OUT}` : ""}`);
for (const s of ["stl", "blk"]) console.log(`${s} not kept by the source: ${Object.entries(nulls[s]).sort().map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`);
