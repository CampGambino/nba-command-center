/**
 * The All-Star rosters of a season, from ESPN's box scores of the All-Star game (0.320.0; the user, 12/11/26, of who
 * counts as an award candidate: "I want to keep stars. Maybe incorporate anyone who was an all star the last two
 * seasons?", settled on three seasons).
 *
 * ESPN's box score lists every player on a roster, those who sat out included (2025: Giannis Antetokounmpo, Anthony
 * Davis, LeBron James; 2026: Nikola Jokic, Luka Doncic and three more). A team that is not an All-Star team is named
 * in NOT_ALL_STARS (2025: the Rising Stars winners played in the four-team format as "Team Candace").
 *
 *   NODE_USE_ENV_PROXY=1 node tools/all-stars.mjs 2027-02-14      adds or re-reads that day's game(s) in src/data/all-stars.json
 *
 * Run once a season after the game (docs/SEASON.md). The year is the game's (the 2025-26 season's game is 2026).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(ROOT, "src", "data", "all-stars.json");
export const NOT_ALL_STARS = { 2025: ["Team Candace"] };
const day = process.argv[2];
if (!/^\d{4}-\d\d-\d\d$/.test(day || "")) { console.error("usage: node tools/all-stars.mjs YYYY-MM-DD (the day of the All-Star game)"); process.exit(1); }
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`ESPN ${r.status} ${u}`); return r.json(); };
const year = Number(day.slice(0, 4));
const sb = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${day.replace(/-/g, "")}`);
const events = (sb.events || []).filter((e) => /all-star|team |world/i.test(e.name || ""));
if (!events.length) { console.error(`no All-Star game on ESPN's scoreboard for ${day}`); process.exit(1); }
const out = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { source: "ESPN's box scores of the All-Star game: every player on a roster, those who sat out included", games: {}, players: {} };
const skip = new Set(NOT_ALL_STARS[year] || []), teams = {};
for (const p of Object.values(out.players)) p.years = p.years.filter((y) => y !== year);
for (const e of events) {
  const j = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${e.id}`);
  for (const t of j.boxscore?.players || []) {
    const team = t.team?.displayName || t.team?.name || "?";
    if (skip.has(team)) { teams[team] = "left out"; continue; }
    for (const a of t.statistics?.[0]?.athletes || []) {
      const id = String(a.athlete?.id || ""); if (!id) continue;
      const p = (out.players[id] ??= { name: a.athlete.displayName, years: [] });
      if (!p.years.includes(year)) p.years.push(year);
      (teams[team] ??= new Set()).add(id);
    }
  }
}
for (const [id, p] of Object.entries(out.players)) { p.years.sort(); if (!p.years.length) delete out.players[id]; }
out.games[year] = { day, events: events.map((e) => String(e.id)), teams: Object.fromEntries(Object.entries(teams).map(([t, s]) => [t, typeof s === "string" ? s : s.size])), players: Object.values(out.players).filter((p) => p.years.includes(year)).length };
out.players = Object.fromEntries(Object.entries(out.players).sort((a, b) => a[1].name.localeCompare(b[1].name)));
fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + "\n");
console.log(`${year}: ${out.games[year].players} All-Stars from ${events.length} game(s): ${JSON.stringify(out.games[year].teams)}`);
