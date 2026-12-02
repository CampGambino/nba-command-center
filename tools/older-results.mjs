#!/usr/bin/env node
/**
 * Every result of 1976-77 to 1992-93, regular season and playoffs, from NBA.com's team game logs (0.210.0; tools/fetch-older-logs.mjs
 * fetched t-<season>.json, and tpo-<season>.json is the playoffs' log). The team results behind the month records and "what happened
 * next" (src/situations/monthrecords.js, src/records/morefeats.js outcomeLines) then start at the merger instead of 1993-94.
 *
 *   node tools/older-results.mjs [--logs /home/claude/work/older]   →  src/data/nba-results-1973-93.json.gz
 *
 * Checked: each team-season's regular-season record against the NBA Guide's (src/data/nba-team-seasons-2026-27.json), and each
 * season's champion (the winner of its last series) against the NBA Finals MVP's team (src/data/nba-history-2026-27.json).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { seriesOf } from "../src/records/morefeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const LOGS = arg("--logs", "/home/claude/work/older");
const TRI = { 1610612737: "ATL", 1610612738: "BOS", 1610612739: "CLE", 1610612741: "CHI", 1610612742: "DAL", 1610612743: "DEN", 1610612744: "GSW", 1610612745: "HOU", 1610612746: "LAC", 1610612747: "LAL",
  1610612748: "MIA", 1610612749: "MIL", 1610612750: "MIN", 1610612751: "BKN", 1610612752: "NYK", 1610612753: "ORL", 1610612754: "IND", 1610612755: "PHI", 1610612756: "PHX", 1610612757: "POR",
  1610612758: "SAC", 1610612759: "SAS", 1610612760: "OKC", 1610612762: "UTA", 1610612764: "WAS", 1610612765: "DET", 1610612766: "CHA" };
const CITY = { ATL: "Atlanta", BOS: "Boston", BKN: "New Jersey", CHA: "Charlotte", CHI: "Chicago", CLE: "Cleveland", DAL: "Dallas", DEN: "Denver", DET: "Detroit", GSW: "Golden State", HOU: "Houston", IND: "Indiana",
  LAC: "Clippers", LAL: "Lakers", MEM: "Memphis", MIA: "Miami", MIL: "Milwaukee", MIN: "Minnesota", NOP: "New Orleans", NYK: "New York", OKC: "Seattle", ORL: "Orlando", PHI: "Philadelphia", PHX: "Phoenix",
  POR: "Portland", SAC: "Sacramento", SAS: "San Antonio", TOR: "Toronto", UTA: "Utah", WAS: "Washington" };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const games = [], problems = [];
const official = JSON.parse(fs.readFileSync("src/data/nba-team-seasons-2026-27.json", "utf8")).teams;
for (let y = 1973; y <= 1992; y++) {   // 0.215.0: from 1973-74
  for (const [file, type] of [[`t-${tag(y)}.json`, 2], [`tpo-${tag(y)}.json`, 3]]) {
    const T = JSON.parse(fs.readFileSync(path.join(LOGS, file), "utf8")).resultSets[0], i = (k) => T.headers.indexOf(k);
    const by = {};
    for (const r of T.rowSet) (by[r[i("GAME_ID")]] ??= []).push(r);
    const wl = {};
    for (const [gid, rs] of Object.entries(by)) {
      if (rs.length !== 2) { problems.push(`${tag(y)} ${gid}: ${rs.length} team rows`); continue; }
      const h = rs.find((r) => / vs\. /.test(r[i("MATCHUP")])) || rs[0], a = rs.find((r) => r !== h);
      const ht = TRI[h[i("TEAM_ID")]], at = TRI[a[i("TEAM_ID")]];
      games.push([h[i("GAME_DATE")].slice(0, 10), ht, at, h[i("PTS")], a[i("PTS")], type]);
      if (type === 2) for (const [t, w] of [[ht, h[i("PTS")] > a[i("PTS")]], [at, a[i("PTS")] > h[i("PTS")]]]) (wl[t] ??= [0, 0])[w ? 0 : 1]++;
    }
    for (const [t, [w, l]] of Object.entries(wl)) { const o = (official[t] || []).find((x) => x[0] === tag(y)); if (!o || o[1] !== w || o[2] !== l) problems.push(`${tag(y)} ${t} ${w}-${l} (Guide ${o ? `${o[1]}-${o[2]}` : "none"})`); }
  }
}
const fmvp = Object.fromEntries((JSON.parse(fs.readFileSync("src/data/nba-history-2026-27.json", "utf8")).awards["NBA Finals Most Valuable Player"] || []).map((r) => [tag(+r.season - 1), r.team]));
const S = seriesOf(games);
for (const [s, x] of Object.entries(S)) if (!(fmvp[s] || "").includes(CITY[x.champion])) problems.push(`${s}: champion ${x.champion}, Finals MVP's team ${fmvp[s]}`);
games.sort((a, b) => a[0].localeCompare(b[0]));
fs.writeFileSync("src/data/nba-results-1973-93.json.gz", zlib.gzipSync(JSON.stringify({ source: "stats.nba.com leaguegamelog (teams), regular season and playoffs; tools/older-results.mjs", seasons: "1973-74 to 1992-93", columns: ["date", "home", "away", "homeScore", "awayScore", "type"], games }), { level: 9 }));
console.log(`${games.length} games (${games.filter((g) => g[5] === 3).length} playoff); champions: ${Object.entries(S).map(([s, x]) => `${s} ${x.champion} over ${x.finalist}`).join(", ")}`);
console.log(problems.length ? `problems: ${problems.join("; ")}` : "every record matches the Guide, every champion the Finals MVP's team");
