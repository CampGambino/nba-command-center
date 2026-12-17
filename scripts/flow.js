#!/usr/bin/env node
/**
 * Game Flow (stage 1 of the GameFlow merge, 11/13): every finished regular-season game's play-by-play,
 * read from ESPN once and kept as a compact file the Game Flow page reads instead of ESPN's ~450 KB summary.
 *
 *   docs/data/flow/<season>/<gameId>.json   one per game (src/gameflow/feeds.js compactFeeds), written once
 *   docs/data/flow/index.json               { season, v, ids: [gameId], missing: [gameId], updated }
 *   docs/data/flow/<season>-lite.json       per game, the slice of the model Scoring highs and the Assist leaderboard read
 *   docs/data/swing-shots.json              0.292.0: every shot to tie or take the lead in the last 90 seconds, for the Clutch page
 *   docs/data/flowstats.json                season facts from those files (src/gameflow/stats.js, 0.59.0): best quarters and
 *                                           halves, usual check-in/out times, foul trouble, leads lost and comebacks; read by
 *                                           NBA Live's bridge (v5)
 *
 * Games come from the results store (history/results, kept by scripts/situations.js). A game whose summary has
 * no play-by-play yet is listed as missing and asked for again next run. At most --max games a run (default 400).
 *   node scripts/flow.js [--max N]
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ["--no-warnings", ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
  process.exit(r.status ?? 1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { loadStore, allGames } = await import("../src/situations/results.js");
const { espnToFeeds, compactFeeds, FLOW_VERSION } = await import("../src/gameflow/feeds.js");

const args = process.argv.slice(2);
const max = args.includes("--max") ? Number(args[args.indexOf("--max") + 1]) : 400;
const store = loadStore(path.join(root, "history", "results"), fs);
if (!store) { console.error("flow: no results store yet"); process.exit(0); }
const rows = allGames(store);
const season = String(store.season || "");
const dir = path.join(root, "docs", "data", "flow", season);
fs.mkdirSync(dir, { recursive: true });
const have = new Set(fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => f.replace(".json", "")));
// Stat corrections (the user, 11/13): a game played in the last RECHECK_DAYS days is read again once a day, and its file
// rewritten if anything changed. index.json keeps the day each recent game was last read.
const RECHECK_DAYS = 3;
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const idxFile = path.join(root, "docs", "data", "flow", "index.json");
const prevIdx = (() => { try { return JSON.parse(fs.readFileSync(idxFile, "utf8")); } catch { return {}; } })();
const checked = prevIdx.checked || {};
const recent = (r) => (Date.parse(today) - Date.parse(r.d)) / 864e5 <= RECHECK_DAYS;
const recheck = rows.filter((r) => have.has(String(r.id)) && recent(r) && checked[r.id] !== today);
// 0.141.13: a file written by an older reader (FLOW_VERSION) is read again, oldest games first.
// 0.145.0: so is one whose plays end short of the final score (NYK at MIN 11/19 ended 102-97 on a 102-99 final): the
// reader now sets the score back on the line score at each period (src/gameflow/feeds.js).
const fileOld = (r) => { try { const c = JSON.parse(fs.readFileSync(path.join(dir, `${r.id}.json`), "utf8")), end = c.a?.[c.a.length - 1];
  return (c.v || 0) < FLOW_VERSION || (end && (end[7] !== r.hs || end[8] !== r.as)); } catch { return true; } };
const stale = rows.filter((r) => have.has(String(r.id)) && !recheck.includes(r) && fileOld(r));
const todo = [...rows.filter((r) => !have.has(String(r.id))), ...recheck, ...stale].slice(0, max);
if (stale.length) console.log(`game flow: ${stale.length} game file(s) from an older reader or ending short of the final, read again`);
const corrected = [];
const missing = [];
let wrote = 0, last = 0;
for (const r of todo) {
  const wait = last + 250 - Date.now();
  if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
  last = Date.now();
  try {
    const res = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${r.id}`, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) { missing.push(String(r.id)); continue; }
    const sum = await res.json();
    if (!sum.plays?.length) { missing.push(String(r.id)); continue; }
    const c = compactFeeds(espnToFeeds(sum));
    // Only a game ESPN calls final, and whose box adds up to the final score we have, is kept for good.
    const final = sum.header?.competitions?.[0]?.status?.type?.completed;
    const [away, home] = c.t;
    if (!final || home.score !== r.hs || away.score !== r.as) { missing.push(String(r.id)); continue; }
    const file = path.join(dir, `${r.id}.json`), text = JSON.stringify(c);
    if (have.has(String(r.id))) { if (fs.readFileSync(file, "utf8") !== text) { fs.writeFileSync(file, text); corrected.push(String(r.id)); } }
    else { fs.writeFileSync(file, text); wrote++; }
    have.add(String(r.id));
    checked[r.id] = today;
  } catch { missing.push(String(r.id)); }
}
// A raw summary for the tests (the flow-sample workflow sets FLOW_SAMPLE): the latest game on file.
if (process.env.FLOW_SAMPLE && rows.length) {
  const r = rows[rows.length - 1];
  const res = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${r.id}`, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" } }).catch(() => null);
  if (res?.ok) fs.writeFileSync(process.env.FLOW_SAMPLE, await res.text());
}
const ids = rows.map((r) => String(r.id)).filter((id) => have.has(id));
const keepChecked = Object.fromEntries(Object.entries(checked).filter(([id]) => rows.some((r) => String(r.id) === id && recent(r))));
fs.writeFileSync(idxFile, JSON.stringify({ season, v: FLOW_VERSION, ids, missing: missing.filter((id) => !have.has(id)), checked: keepChecked, updated: new Date().toISOString() }));
{
  const staleIds = new Set(stale.map((r) => String(r.id)));
  const real = corrected.filter((id) => !staleIds.has(id));
  if (real.length) console.log(`game flow: stat corrections in ${real.length} recent game(s): ${real.join(", ")}`);
  if (corrected.length > real.length) console.log(`game flow: ${corrected.length - real.length} game file(s) rewritten by the newer reader`);
}
// Season facts for the bridge. Never fatal: the flow files above are already written.
try {
  const { flowStats, seededCounts, quarterLists } = await import("../src/gameflow/stats.js");
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const entries = ids.map((id) => ({ row: byId.get(id), c: JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), "utf8")) }));
  const lite = {};
  const S = flowStats(entries, lite);
  // 0.72.7: the final two minutes of close games as its own file, in the clutch page's shape; flowstats keeps the teams
  // and the top scorers for the storylines.
  // 0.76: lists read from a team's notes, counted forward from this season's 20-point quarters.
  try {
    const sf = path.join(root, "src", "data", "seeded-lists.json");
    if (fs.existsSync(sf)) {
      const { nameKey: plain } = await import("../src/names.js");   // 0.255.0: the same key seededCounts uses
      const teamOf = Object.fromEntries(Object.values(S.rotation || {}).map((r) => [plain(r.name), r.team]));
      // 0.304.0: the quarter lists are the whole count since 1996-97 (src/data/big-quarters.json), counted forward
      const bq = path.join(root, "src", "data", "big-quarters.json");
      const big = fs.existsSync(bq) ? JSON.parse(fs.readFileSync(bq, "utf8")) : null;
      if (!big) console.error("seeded lists: src/data/big-quarters.json missing, the quarter lists are left out");
      S.seeded = seededCounts(quarterLists(JSON.parse(fs.readFileSync(sf, "utf8")).lists, big), S.bigQuarters, teamOf, S.bigGames);
    }
  } catch (e) { console.error("seeded lists:", e.message); }
  const { l2m, zones: espnZones, swingLog, ...rest } = S;
  // 0.300.0 (ruling 8; the user, 12/8: "i think we also calculated points within 5 feet, and that is entirely dependent on
  // shot chart location, which in itself is faulty"): NBA.com's shot charts (history/nbacom, src/nba/scoring.js) wherever
  // a game's chart has every shot its box score has; the play-by-play's coordinates elsewhere.
  let zones = espnZones;
  try {
    const { nbaZones, mergeZones, readNbaFiles } = await import("../src/nba/scoring.js");
    const { SEASON } = await import("../src/season.js");
    const nz = nbaZones(rows, readNbaFiles(path.join(root, "history", "nbacom", SEASON), fs), store.names || {});
    zones = mergeZones(espnZones, nz);
    console.log(`shot zones: NBA.com's charts for ${nz.games.length} of ${entries.length} games${nz.short.length ? `; ${nz.short.length} short of the box score (${nz.short.slice(0, 3).join(", ")}), the play-by-play's used` : ""}`);
  } catch (e) { console.error("NBA.com shot zones not used:", e.message); }
  // 0.292.0: each shot to tie or take the lead late, for the Clutch page (flowstats.json keeps its season totals, `swing`)
  if (swingLog) fs.writeFileSync(path.join(root, "docs", "data", "swing-shots.json"), JSON.stringify({ v: 1, generatedAt: new Date().toISOString(), through: entries.reduce((d, e) => (e.row?.d > d ? e.row.d : d), ""), games: S.games, ...swingLog }));
  // 0.251.0: shots by zone, game by game, in their own file (NBA Live loads flowstats.json and has no use for them).
  // 0.273.0: in history/, which the build commits and the site does not publish: the next build's situations.js reads it.
  if (zones) fs.writeFileSync(path.join(root, "history", "shotzones.json"), JSON.stringify({ season, updated: new Date().toISOString(), ...zones }));
  fs.writeFileSync(path.join(root, "docs", "data", "l2m-players.json"), JSON.stringify({ generatedAt: new Date().toISOString(), through: entries.reduce((d, e) => (e.row?.d > d ? e.row.d : d), ""), games: l2m.games, players: l2m.players, teams: l2m.teams }));
  // 0.365.0 (bridge v90): the best quarters since 1996-97 through last season, for the live quarter card's place on that list
  let quarterTop = null;
  try { const { quarterTop: qt } = await import("../src/situations/bestperiods.js"); const bqf = path.join(root, "src", "data", "big-quarters.json"); quarterTop = fs.existsSync(bqf) ? qt(JSON.parse(fs.readFileSync(bqf, "utf8"))) : null; } catch (e) { console.error("quarter top:", e.message); }
  fs.writeFileSync(path.join(root, "docs", "data", "flowstats.json"), JSON.stringify({ season, updated: new Date().toISOString(), ...rest, ...(quarterTop ? { quarterTop } : {}), l2m: { games: l2m.games, teams: l2m.teams, top: l2m.players.slice(0, 15) } }));
  // Game Flow's Scoring highs and Assist leaderboard read this one file instead of every game's (0.60).
  fs.writeFileSync(path.join(root, "docs", "data", "flow", `${season}-lite.json`), JSON.stringify({ season, v: 1, games: lite }));
  // 0.343.0 (the user, 12/14: "make sure nothing is lost from game center"): this season's Scoring highs for Records
  // (records.html#highs; src/records/scoringhighs.js) from the same per-game slices Game Flow's Scoring highs reads. Past
  // seasons are written once from the PC's quarter box scores (tools/quarters/scoring-highs.mjs). Never fatal.
  try {
    const { seasonHighs } = await import("../src/records/scoringhighs.js");
    const { SEASON } = await import("../src/season.js");
    const Q = { season: SEASON, cols: ["period", "pts"], names: {}, games: {} };
    for (const e of entries) {
      const L = e.row && lite[String(e.row.id)];
      if (!L?.box || e.row.cupFinal) continue;
      const g = { d: String(e.row.d).slice(0, 10), type: "reg", home: L.box.homeTeam?.teamTricode, away: L.box.awayTeam?.teamTricode, p: {} };
      for (const pl of L.players || []) { if (!pl.played) continue; Q.names[pl.id] = pl.name; g.p[pl.id] = { t: pl.tri, q: Object.entries(pl.ptsByPeriod || {}).map(([k, v]) => [+k, v]) }; }
      Q.games[String(e.row.id)] = g;
    }
    const H = seasonHighs(Q), hdir = path.join(root, "docs", "data", "highs");
    fs.mkdirSync(hdir, { recursive: true });
    fs.writeFileSync(path.join(hdir, `${SEASON}.json`), JSON.stringify({ season: SEASON, source: "ESPN play-by-play (the Game Flow files), through last night", through: entries.reduce((d, x) => (x.row?.d > d ? String(x.row.d).slice(0, 10) : d), ""), ...H }));
    const ixf = path.join(hdir, "index.json"), ix = fs.existsSync(ixf) ? JSON.parse(fs.readFileSync(ixf, "utf8")) : { seasons: [] };
    ix.seasons = [...ix.seasons.filter((x) => x.season !== SEASON), { season: SEASON, teams: H.teams.length, games: Object.values(H.games).reduce((a, b) => a + b, 0) / 2, current: true }].sort((a, b) => a.season.localeCompare(b.season));
    fs.writeFileSync(ixf, JSON.stringify(ix));
    console.log(`scoring highs: ${SEASON}, ${Object.keys(Q.games).length} games`);
  } catch (e) { console.error("scoring highs not written:", e.message); }
  console.log(`flow stats: ${S.games} games, ${Object.keys(S.rotation).length} players' rotations, best quarter ${S.quarters[0] ? S.quarters[0].pts + " (" + S.quarters[0].name + ")" : "none"}`);
} catch (e) { console.error("flow stats failed:", e.message); }
console.log(`game flow: ${wrote} games read, ${ids.length} of ${rows.length} on file${missing.length ? `, ${missing.length} not yet (no play-by-play or not final)` : ""}${rows.length - ids.length - missing.length > 0 ? `; ${rows.length - ids.length - missing.length} left for the next run` : ""}`);
