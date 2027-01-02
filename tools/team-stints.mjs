#!/usr/bin/env node
/**
 * Which teams each current player has played for, through last season (0.370.170), for return games
 * (src/anticipate/gameweight.js returnGames). The user, 1/2/27: "return games should include players facing former teams,
 * even ones they weren't on this season. for example, jaylen brown facing the celtics".
 *
 *   node tools/team-stints.mjs <path to nba-who-played-2003-to-2026.csv> [--through 2025-26]
 *
 * The career game logs in the repo carry a game's opponent and not the player's own team, so this reads the who-played table
 * (one row for each player in a box score since 10/28/2003: ESPN's box scores with NBA.com's filling in; built 12/28/26 for the
 * user's injury database and kept on his PC, never in the repo) and writes a summary, src/data/team-stints-<season>.json:
 * for each player in the career logs, his teams in order, each with the first and last day he played for it and his
 * regular-season games for it. A team he came back to has two rows. This season's teams come from the build's own games.
 * A franchise that moved keeps one code (NJN is BKN, SEA is OKC, NOH and NOK are NOP). Run once a season, after the last game.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2], ti = process.argv.indexOf("--through"), through = ti > 0 ? process.argv[ti + 1] : "2025-26";
if (!file || !fs.existsSync(file)) { console.error("give the path to nba-who-played-2003-to-2026.csv"); process.exit(1); }
const NOW = { NJN: "BKN", SEA: "OKC", NOH: "NOP", NOK: "NOP" };
const want = new Set(Object.keys(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "src", "data", "player-logs-career.json.gz")))).players));
const rows = new Map();   // id -> [[day, team, regular]]
const rl = readline.createInterface({ input: fs.createReadStream(file) });
let head = null, read = 0;
for await (const line of rl) {
  const c = line.split(",");
  if (!head) { head = Object.fromEntries(c.map((k, i) => [k, i])); continue; }
  read++;
  const id = c[head.espn_athlete_id];
  if (!want.has(id) || c[head.played] !== "1" || c[head.season] > through) continue;
  (rows.get(id) || rows.set(id, []).get(id)).push([c[head.game_date_et], NOW[c[head.team]] || c[head.team], c[head.game_type] === "regular" ? 1 : 0]);
}
const players = {};
for (const [id, gs] of rows) {
  gs.sort((a, b) => a[0].localeCompare(b[0]));
  const st = [];
  for (const [d, team, reg] of gs) {
    const last = st[st.length - 1];
    if (last && last[0] === team) { last[2] = d; last[3] += reg; } else st.push([team, d, d, reg]);
  }
  players[id] = st;
}
const out = { source: "the who-played table (ESPN box scores with NBA.com's filling in, 10/28/2003 on; built 12/28/26, on the user's PC), summed by tools/team-stints.mjs", through, cols: ["team", "first", "last", "games"],
  note: "Each player's teams in order through the season named: the first and last day he played for each, and his regular-season games for it. A team he came back to has two rows. A franchise that moved keeps its present code.", players };
const to = path.join(root, "src", "data", `team-stints-${through}.json`);
fs.writeFileSync(to, JSON.stringify(out));
console.log(`${read} rows read; ${Object.keys(players).length} of ${want.size} players in the career logs have a game through ${through}; ${Object.values(players).filter((s) => s.length > 1).length} have played for more than one team; ${path.relative(root, to)} ${Math.round(fs.statSync(to).size / 1024)} KB`);
