#!/usr/bin/env node
/**
 * The season's top lists (highs.json `top.player`) against ESPN's game logs (0.283.0).
 *
 *   NODE_USE_ENV_PROXY=1 node tools/check-top-espn.mjs [highs.json] [--keep <dir>] [--pin <out.json> --before <date>]
 *   NODE_USE_ENV_PROXY=1 node tools/check-top-espn.mjs [highs.json] --slates [--keep <dir>]
 *
 * For every player on a list of a stat ESPN's game log has (all but offensive and defensive rebounds):
 *   - each of his rows is a game in ESPN's log on that date, against that opponent, with that number;
 *   - no game in ESPN's log at or above the list's last value is missing from the list.
 * A player on no list is covered by the file itself: his season high (players[id].s) is under the list's last value
 * (tests/run.js holds the published file to that on every run), and season highs were matched to ESPN's logs for every
 * player on 12/5 (2,940 of 2,940).
 *
 * --keep <dir>  keeps each ESPN answer once (a second run reads the kept copy).
 * --pin <file>  writes the rows played before <date> as a fixture the tests hold the published file to. Use a date
 *               old enough that ESPN no longer corrects the games and the build no longer re-reads them
 *               (src/situations/results.js RECHECK_DAYS).
 * --slates     (0.285.3; NBA Live 2026.12.08.2 cuts a list to an earlier night by each row's date, and asked that a row's
 *               date stay the game's slate date in Eastern time) reads ESPN's scoreboard for every day a row is dated,
 *               player and team lists alike, and says which rows are not a game on that day's scoreboard. The day is
 *               ESPN's own (`scoreboard?dates=`), so nothing here turns a clock time into a date. It reads no game log.
 * Exit code 1 when a row differs or a game is missing.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGameLog } from "../src/espn/parse.js";
import { SEASON } from "../src/season.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
const file = args[0] && !args[0].startsWith("--") ? args[0] : path.join(root, "docs", "data", "highs.json");
const keep = opt("--keep"), pin = opt("--pin"), before = opt("--before");
if (pin && !before) { console.error("--pin needs --before <YYYY-MM-DD>"); process.exit(2); }

/** The stats ESPN's game log carries, under the names readGameLog gives them (the same as the file's). */
const LOG_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta", "tov", "min"];
const ESPN_TRI = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
const etDate = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

const H = JSON.parse(fs.readFileSync(file, "utf8"));
if (!H.top?.player) { console.error(`${file} has no top.player`); process.exit(2); }
const season = Number(opt("--season")) || Number(SEASON.slice(0, 4)) + 1;   // ESPN names a season by the year it ends
const ids = [...new Set(LOG_STATS.flatMap((k) => (H.top.player[k] || []).map((r) => String(r[1]))))];
if (keep) fs.mkdirSync(keep, { recursive: true });

if (args.includes("--slates")) {
  const rowsOf = [...Object.values(H.top.player).flat().map((r) => [r[3], r[4], r[5]]), ...Object.values(H.top.team || {}).flat().map((r) => [r[1], r[2], r[3]])];
  const days = [...new Set(rowsOf.map((r) => r[1]))].sort(), off = [];
  for (const d of days) {
    const f = keep ? path.join(keep, `scoreboard-${d}.json`) : null;
    let j = f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
    for (let i = 0; !j; i++) {
      try {
        const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d.replace(/-/g, "")}`, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        j = await r.json();
        if (f) fs.writeFileSync(f, JSON.stringify(j));
        await new Promise((s) => setTimeout(s, 120));
      } catch (e) { if (i >= 2) { console.error(`${d}: ${e.message}`); process.exit(2); } await new Promise((s) => setTimeout(s, 1500)); }
    }
    const games = new Set((j.events || []).map((e) => (e.competitions?.[0]?.competitors || []).map((c) => ESPN_TRI[c.team?.abbreviation] || c.team?.abbreviation).sort().join("-")));
    for (const [t, , o] of rowsOf.filter((r) => r[1] === d)) if (!games.has([t, o].sort().join("-"))) off.push(`${t} and ${o} on ${d}`);
  }
  const late = rowsOf.filter((r) => r[1] > H.through).length;
  console.log(`${rowsOf.length} rows (${Object.keys(H.top.player).length} player lists, ${Object.keys(H.top.team || {}).length} team lists) dated on ${days.length} days, through ${H.through}: ${off.length} not a game on ESPN's scoreboard for their date, ${late} dated after through`);
  for (const x of [...new Set(off)]) console.log(`  ${x}`);
  process.exit(off.length || late ? 1 : 0);
}

async function logOf(id) {
  const f = keep ? path.join(keep, `gamelog-${id}-${season}.json`) : null;
  if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const url = `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${id}/gamelog?season=${season}`;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (f) fs.writeFileSync(f, JSON.stringify(j));
      return j;
    } catch (e) { if (i >= 2) throw new Error(`${id}: ${e.message}`); await new Promise((s) => setTimeout(s, 1500)); }
  }
}

const games = {};   // id -> [{ d, opp, stats }] regular season, through the file's last day
for (const id of ids) {
  const raw = await logOf(id), log = readGameLog(raw);
  const reg = log.types.filter((t) => /regular season/i.test(t.name) && !t.playIn);
  games[id] = reg.flatMap((t) => t.games).map((g) => { const o = raw.events?.[g.id]?.opponent?.abbreviation; return { d: g.date || etDate(raw.events?.[g.id]?.gameDate), opp: ESPN_TRI[o] || o, stats: g.stats }; })
    .filter((g) => g.d && g.d <= H.through);
  await new Promise((s) => setTimeout(s, 120));
}

const differ = [], missing = [], pinned = {};
let rowsChecked = 0;
for (const k of LOG_STATS) {
  const L = H.top.player[k] || [];
  if (!L.length) continue;
  const cut = L[L.length - 1][0], listed = new Set(L.map((r) => `${r[1]}|${r[4]}`));
  for (const [v, id, name, , d, opp] of L) {
    rowsChecked++;
    const g = games[id].find((x) => x.d === d);
    if (!g) differ.push(`${k}: ${name} ${v} on ${d}: no game that day in ESPN's log`);
    else if (Math.round(g.stats[k] ?? -1) !== v || g.opp !== opp) differ.push(`${k}: ${name} ${v} on ${d} vs ${opp}: ESPN's log has ${g.stats[k]} vs ${g.opp}`);
  }
  for (const id of new Set(L.map((r) => String(r[1])))) for (const g of games[id]) {
    if (Math.round(g.stats[k] ?? -1) >= cut && !listed.has(`${id}|${g.d}`)) missing.push(`${k}: ${H.players[id]?.n || id} ${g.stats[k]} on ${g.d} vs ${g.opp} is in ESPN's log and not on the list (last value ${cut})`);
  }
  if (pin) pinned[k] = { cut, rows: L.filter((r) => r[4] < before).map((r) => [r[0], String(r[1]), r[4]]) };
}
console.log(`${rowsChecked} rows on ${LOG_STATS.length} lists (${ids.length} players' game logs, season ${season}, through ${H.through}): ${differ.length} differ, ${missing.length} games missing`);
for (const x of [...differ, ...missing]) console.log(`  ${x}`);
if (pin) {
  if (differ.length || missing.length) { console.error("not pinned: the lists and ESPN's logs differ"); process.exit(1); }
  const out = { what: "highs.json top.player as ESPN's game logs had it: [value, ESPN player id, date]", checked: new Date().toISOString().slice(0, 10), season, through: H.through, before, stats: pinned };
  fs.writeFileSync(pin, JSON.stringify(out));
  console.log(`pinned ${Object.values(pinned).reduce((n, x) => n + x.rows.length, 0)} rows played before ${before} to ${pin}`);
}
process.exit(differ.length || missing.length ? 1 : 0);
