// 0.370.145 (the user, 12/27/26, of the 45 milestones that rest on ESPN's career total alone: "what stats need to be
// confirmed?", then "sure" and "ok" to a second count from NBA.com): every active player's career totals through last
// season, from NBA.com. It asks the table the nightly pull already reads (leaguedashplayerstats, Base, Totals, regular
// season; tools/fetch-rotations.mjs) once for each past season, 2003-04 on (no active player began earlier), and adds a
// player's seasons up by NBA.com's player id. One request a season, a pause between them, run once a season by hand:
//   NODE_USE_ENV_PROXY=1 node tools/career-totals-nbacom.mjs [--raw <dir>] [--from 2003]
// The season answers are kept in <dir> (default /tmp/nbacom-career, never in the repo); the sums of the players in this
// season's history/nbacom/<season>/season-totals.json, and of everyone else with a season in the last four, are written to
// src/data/career-totals-nbacom-<last season>.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NBA_COLS } from "../src/situations/statchanges.js";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const RAW = arg("--raw", "/tmp/nbacom-career"), FROM = Number(arg("--from", 2003));
const SEASON = fs.readdirSync(path.join(root, "history", "nbacom")).filter((d) => /^\d{4}-\d{2}$/.test(d)).sort().pop(), Y = Number(SEASON.slice(0, 4));
const label = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, LAST = label(Y - 1);
const src = fs.readFileSync(path.join(root, "tools", "fetch-rotations.mjs"), "utf8");
const Q = (/const Q = `(College=[^`]+)`/.exec(src) || [])[1], HEAD = JSON.parse((/const HEAD = (\{[^\n]+\});/.exec(src) || [])[1].replace(/([{,] ?)([A-Za-z]+):/g, '$1"$2":'));
if (!Q || !Q.includes("${SEASON}")) throw new Error("the nightly pull's request was not found in tools/fetch-rotations.mjs");
const F = { id: "PLAYER_ID", name: "PLAYER_NAME", team: "TEAM_ABBREVIATION", gp: "GP", pts: "PTS", reb: "REB", oreb: "OREB", dreb: "DREB", ast: "AST", stl: "STL", blk: "BLK", tov: "TOV", fgm: "FGM", fga: "FGA", fg3m: "FG3M", fg3a: "FG3A", ftm: "FTM", fta: "FTA", pf: "PF" };
const SUM = NBA_COLS.filter((c) => !["id", "name", "team"].includes(c));
fs.mkdirSync(RAW, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tot = {}; let asked = 0;
for (let y = FROM; y < Y; y++) {
  const s = label(y), f = path.join(RAW, `${s}.json`); let j = null;
  if (fs.existsSync(f)) j = JSON.parse(fs.readFileSync(f, "utf8"));
  else { if (asked++) await sleep(2500);
    const r = await fetch(`https://stats.nba.com/stats/leaguedashplayerstats?${Q.replace("${SEASON}", s)}`, { headers: HEAD, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`${s}: HTTP ${r.status}`); j = await r.json(); fs.writeFileSync(f, JSON.stringify(j)); }
  const rs = (j.resultSets || [])[0], I = Object.fromEntries(rs.headers.map((h, i) => [h, i]));
  if (rs.rowSet.length < 300 || !SUM.every((c) => F[c] in I)) throw new Error(`${s}: ${rs.rowSet.length} rows, or a column is missing`);
  for (const r of rs.rowSet) { const t = (tot[String(r[I.PLAYER_ID])] ||= { first: s, seasons: 0, ...Object.fromEntries(SUM.map((c) => [c, 0])) }); t.seasons++; t.name = r[I.PLAYER_NAME]; t.last = y; for (const c of SUM) t[c] += r[I[F[c]]] || 0; }
  console.log(`${s}: ${rs.rowSet.length} players`);
}
const now = JSON.parse(fs.readFileSync(path.join(root, "history", "nbacom", SEASON, "season-totals.json"), "utf8"));
const out = now.players.map((p) => { const t = tot[String(p[0])]; return [String(p[0]), p[1], t ? t.seasons : 0, t ? t.first : null, ...SUM.map((c) => (t ? t[c] : 0))]; });
// 0.370.147 (the user, 12/27, "Go"): and every player with a season in the last KEEP who has not played yet this season, so a
// player who comes back (or is still out) has his past seasons counted. Without them his NBA.com count was this season's
// games alone. KEEP is Claude's.
const KEEP = 4, have = new Set(out.map((r) => r[0]));
for (const [id, t] of Object.entries(tot)) if (!have.has(id) && t.last >= Y - KEEP) out.push([id, t.name, t.seasons, t.first, ...SUM.map((c) => t[c])]);
const file = path.join(root, "src", "data", `career-totals-nbacom-${LAST}.json`);
fs.writeFileSync(file, JSON.stringify({ source: `stats.nba.com leaguedashplayerstats (Base, Totals, regular season), one request for each season ${label(FROM)} to ${LAST}, added up by NBA.com's player id; built by tools/career-totals-nbacom.mjs`, asOf: new Date().toISOString().slice(0, 10), through: LAST, cols: ["id", "name", "seasons", "first", ...SUM], players: out }));
console.log(`${out.length} players (${now.players.length} of ${SEASON}, ${out.length - now.players.length} more from the last ${KEEP} seasons); ${out.filter((r) => r[2] > 0).length} with an earlier season; ${asked} requests made; written ${path.relative(root, file)}`);
