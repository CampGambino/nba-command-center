#!/usr/bin/env node
/**
 * Past NBA Cup finalists before and after the title game (0.333.0): src/data/cup-after.json.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/cup-after.mjs <work dir> [--now 2026-12-11,BOS,SAS,94,84]
 *
 * For every title game in src/data/cup-finals.json it takes each finalist's season from src/data/nba-results-history.json
 * (the games that count; the title game is not among them) and reads ESPN's box score of each game for both teams' numbers
 * (ESPN's team schedule gives the game ids; every answer is kept once under <work dir>/raw and is not for the repo). A
 * game whose players' points do not add up to the final score is listed and still used (the score is the results file's).
 * It writes the six rows as sums (src/records/cupafter.js `finalistRow`) and the list of title games; `--now` names this
 * season's title game (date, winner, loser, scores), which is in no results file on purpose: the build works that season's
 * two rows out itself from the team files. Run once a season, after the title game (docs/SEASON.md).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readBox } from "../src/espn/parse.js";
import { ESPN_TEAM_ID } from "../src/situations/statchanges.js";
import { finalistRow, SUMS } from "../src/records/cupafter.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const args = process.argv.slice(2), work = args[0], nowAt = args.indexOf("--now");
if (!work) { console.error("usage: cup-after.mjs <work dir> [--now date,winner,loser,winner score,loser score]"); process.exit(2); }
const raw = path.join(work, "raw"); fs.mkdirSync(raw, { recursive: true });
let last = 0, asked = 0;
async function get(file, url, shrink = (j) => j) {
  const f = path.join(raw, file);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let tries = 0; ; tries++) {
    const wait = last + 250 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now();
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = shrink(await res.json()); asked++;
      fs.writeFileSync(f + ".tmp", JSON.stringify(j)); fs.renameSync(f + ".tmp", f);
      return j;
    } catch (e) { if (tries >= 3) throw new Error(`${url}: ${e.message}`); await new Promise((r) => setTimeout(r, 2000 * (tries + 1))); }
  }
}
const hist = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-results-history.json"), "utf8")).games;
const finals = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "cup-finals.json"), "utf8")).games;
const endYear = (d) => Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) >= 10 ? 1 : 0);
const etDay = (iso) => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().slice(0, 10);   // Eastern standard time is enough to place a tip-off on its day

const rows = [], odd = [], list = [];
for (const [date, home, away, hs, as] of finals) {
  const winner = hs > as ? home : away, loser = hs > as ? away : home, score = [Math.max(hs, as), Math.min(hs, as)], season = endYear(date);
  list.push({ season: season - 1, date, winner, loser, score });
  for (const [team, opp, won] of [[winner, loser, true], [loser, winner, false]]) {
    const sched = await get(`sched-${team}-${season}.json`, `${SITE}/teams/${ESPN_TEAM_ID[team]}/schedule?season=${season}&seasontype=2`,
      (j) => ({ events: (j.events || []).map((e) => ({ id: e.id, date: e.date })) }));
    const idOn = new Map(sched.events.map((e) => [etDay(e.date), String(e.id)]));
    const games = [];
    for (const g of hist.filter((x) => x[5] === 2 && endYear(x[0]) === season && (x[1] === team || x[2] === team))) {
      const isHome = g[1] === team, id = idOn.get(g[0]);
      const row = { d: g[0], opp: isHome ? g[2] : g[1], home: isHome, pf: isHome ? g[3] : g[4], pa: isHome ? g[4] : g[3], t: null, o: null };
      if (!id) { odd.push(`${team} ${g[0]}: no ESPN game on that day`); games.push(row); continue; }
      const G = await get(`game-${id}.json`, `${SITE}/summary?event=${id}`, (j) => ({ header: j.header, boxscore: j.boxscore }));
      const sum = {};
      for (const p of readBox(G).players) { if (!p.played) continue; const s = (sum[p.team] ||= Object.fromEntries([...SUMS, "pts"].map((k) => [k, 0]))); for (const k of [...SUMS, "pts"]) s[k] += Number(p.stats[k]) || 0; }
      row.t = sum[team] || null; row.o = sum[row.opp] || null;
      if (!row.t || !row.o) odd.push(`${team} ${g[0]} (${id}): box score names ${Object.keys(sum).join(", ") || "no team"}`);
      else if (row.t.pts !== row.pf || row.o.pts !== row.pa) odd.push(`${team} ${g[0]} (${id}): players add up to ${row.t.pts}-${row.o.pts}, the score is ${row.pf}-${row.pa}`);
      games.push(row);
    }
    const r = finalistRow({ season: season - 1, date, team, opp, won, score: won ? score : [score[1], score[0]] }, games);
    rows.push(r);
    console.log(`${season - 1} ${team} ${won ? "won" : "lost"}: ${games.length} games | before ${r.before.w}-${r.before.l} | next 5 ${r.next5.w}-${r.next5.l} | next 10 ${r.next10.w}-${r.next10.l} | after ${r.rest.w}-${r.rest.l} | ${r.daysOff} days to ${r.first.home ? "vs" : "at"} ${r.first.opp}`);
  }
}
if (nowAt >= 0) { const [date, winner, loser, ws, ls] = args[nowAt + 1].split(","); list.push({ season: endYear(date) - 1, date, winner, loser, score: [Number(ws), Number(ls)], now: true }); }
console.log(`${rows.length} finalists, ${asked} ESPN requests, ${odd.length} games to look at${odd.length ? ":\n  " + odd.join("\n  ") : ""}`);
fs.writeFileSync(path.join(root, "src", "data", "cup-after.json"), JSON.stringify({
  note: "NBA Cup finalists before and after the title game: sums over each window (src/records/cupafter.js). Built by tools/cup-after.mjs from nba-results-history.json and ESPN's box scores; a team's numbers are its players' lines added up. The row marked now is this season's title game, whose two finalists the build adds from the team files.",
  asOf: new Date().toISOString().slice(0, 10), finals: list, rows, odd }, null, 1) + "\n");
