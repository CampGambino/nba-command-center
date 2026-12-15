#!/usr/bin/env node
/**
 * Past regular-season games at a neutral site (0.333.2), once a season: `docs/SEASON.md`.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/neutral-sites.mjs <work dir> [--from 2017] [--to 2026]
 *
 * `src/data/nba-results-history.json` lists a game by its home team and has no word for a third site, so a home streak
 * counted the 12/7/2023 NBA Cup semifinal in Las Vegas as a Lakers home game (the 12/14/26 review, finding 3). This reads
 * ESPN's schedule of every team for every season the history holds (`neutralSite` on each game) and writes
 * `src/data/neutral-games.json`: [date (ET), home, away, arena, city], and gives each of those rows in the history a seventh
 * value, 1 (column "neutral"). `src/records/matchup.js` and `src/situations/streakwatch.js` read it; this season's games
 * already carry the mark from the box scores (`n`).
 *
 * 300 requests for ten seasons, kept in <work dir>/raw so a second run asks for nothing.
 */
import fs from "node:fs";
import path from "node:path";
import { etDate } from "../src/espn/parse.js";
import { teamFromText } from "../src/teams.js";

const args = process.argv.slice(2), work = args[0];
if (!work) { console.error("usage: node tools/neutral-sites.mjs <work dir> [--from 2017] [--to 2026]"); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? Number(args[i + 1]) : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const history = JSON.parse(fs.readFileSync(path.join(root, "src/data/nba-results-history.json"), "utf8"));
const seasons = history.games.map((g) => Number(g[0].slice(0, 4)) + (g[0].slice(5, 7) >= "09" ? 1 : 0));
const from = opt("--from", Math.min(...seasons)), to = opt("--to", Math.max(...seasons));
const raw = path.join(work, "raw"); fs.mkdirSync(raw, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;
async function schedule(team, year) {
  const f = path.join(raw, `schedule-${team}-${year}.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let k = 0; k < 3; k++) {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${team}/schedule?season=${year}&seasontype=2`);
      asked++;
      if (res.ok) { const j = await res.json(); fs.writeFileSync(f, JSON.stringify(j)); await sleep(150); return j; }
    } catch { /* try again */ }
    await sleep(1500);
  }
  throw new Error(`ESPN's schedule for team ${team}, ${year}: not read`);
}
const out = new Map(), unmapped = new Set(), all = [];
let games = 0;
for (let year = from; year <= to; year++) {
  for (let team = 1; team <= 30; team++) {
    const j = await schedule(team, year);
    for (const e of j.events || []) {
      const c = e.competitions?.[0]; if (!c) continue;
      games++;
      const side = (ha) => { const t = (c.competitors || []).find((x) => x.homeAway === ha)?.team; const tri = teamFromText(t?.displayName || ""); if (!tri) unmapped.add(t?.displayName); return tri; };
      const d = etDate(e.date), h = side("home"), a = side("away"), row = [d, h, a, c.venue?.fullName || null, c.venue?.address?.city || null];
      if (!d || !h || !a) continue;
      all.push(row);
      if (c.neutralSite) out.set(`${d}|${h}|${a}`, row);
    }
  }
}
// ESPN's mark is not on every such game (the two Cup semifinals of 12/7/2023 in Las Vegas; San Antonio and Miami in Mexico City,
// 12/17/2022): a game in a city where ESPN marks any game neutral is one too. No team plays its home games in those cities.
const cities = new Set([...out.values()].map((r) => r[4]).filter(Boolean));
let byCity = 0;
for (const r of all) { const k = `${r[0]}|${r[1]}|${r[2]}`; if (!out.has(k) && cities.has(r[4])) { out.set(k, r); byCity++; } }
const have = new Set(history.games.map((g) => `${g[0]}|${g[1]}|${g[2]}`));
const every = [...out.values()].sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
const notIn = every.filter((r) => !have.has(`${r[0]}|${r[1]}|${r[2]}`));   // the Cup's title games: not in the history, by rule
const rows = every.filter((r) => have.has(`${r[0]}|${r[1]}|${r[2]}`));
const file = { source: "ESPN's team schedules: the game's neutralSite mark, or an arena in a city where ESPN marks any game neutral (tools/neutral-sites.mjs)", cities: [...cities].sort(), seasons: [`${from - 1}-${String(from).slice(2)}`, `${to - 1}-${String(to).slice(2)}`],
  columns: ["date", "home", "away", "arena", "city"], games: rows };
fs.writeFileSync(path.join(root, "src/data/neutral-games.json"), "{\n" + Object.entries(file).filter(([k]) => k !== "games").map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n") + ',\n  "games": [\n' + rows.map((r) => "    " + JSON.stringify(r)).join(",\n") + "\n  ]\n}\n");
// the history's own rows get a seventh value, 1, so every reader of the file sees it (idempotent; the file stays one line)
const hf = path.join(root, "src/data/nba-results-history.json");
let text = fs.readFileSync(hf, "utf8"), stamped = 0;
if (!/"type","neutral"\]/.test(text)) text = text.replace('"awayScore","type"]', '"awayScore","type","neutral"]');
for (const [d, h, a] of rows) {
  const re = new RegExp(`\\["${d}","${h}","${a}",(\\d+),(\\d+),2\\]`);
  if (re.test(text)) { text = text.replace(re, `["${d}","${h}","${a}",$1,$2,2,1]`); stamped++; }
  else if (!text.includes(`["${d}","${h}","${a}",`)) throw new Error(`${d} ${h} ${a}: not found in the history`);
}
JSON.parse(text);
fs.writeFileSync(hf, text);
console.log(`nba-results-history.json: ${stamped} rows newly marked neutral, ${(text.match(/,2,1\]/g) || []).length} marked in all`);
console.log(`${to - from + 1} seasons, ${asked} requests, ${games} team-games read, ${rows.length} neutral-site games in the results history (${byCity} by their city alone: ${[...cities].sort().join(", ")}); left out, not in the history: ${notIn.length}`);
for (const r of notIn) console.log("  not in the history:", r.join(" · "));
if (unmapped.size) console.log("unmapped teams:", [...unmapped].join(", "));
