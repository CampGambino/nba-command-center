#!/usr/bin/env node
/**
 * Scoring highs by season (0.343.0; the user, 12/14: "make sure nothing is lost from game center if removing and using
 * only command center"; 12/15: "go" to the plan). Game Flow's Scoring highs (docs/gameflow/sec-highs.js) reads a season's
 * games live and lists each team's (or the league's) top 20 single quarters, halves (Q1+Q2, Q3+Q4) and overtime periods
 * by a player, ties at 20th included, for the full season or the team's last 2 to 15 games. This writes the same lists
 * for past seasons from the PC's quarter box scores (NBA.com's play-by-play, tools/quarters/build-quarters.mjs), one file
 * a season, so Records can show them without reading 1,230 games in the browser.
 *
 *   node tools/quarters/scoring-highs.mjs --in <data/quarters on the PC> --from 1996-97 --to 2025-26 --out docs/data/highs
 *
 * Out: <out>/<season>.json: { season, source, teams, games: { TEAM: n }, names: [..], ids: [..],
 *   q|h|ot: { TEAM: [[name index, pts, when, opponent, home 1/0, date, k], ...] } }
 *   when: the quarter (1-4), the half (1, 2) or the overtime (1, 2, ...); k: the team's game counted from its last (1 =
 *   its last game). A team's rows are every row in its full-season top 20 and in its top 20 of every last-N window
 *   (N = 2 to 15), ties included, so the page gets any team's or the league's list for any window from them: the league's
 *   top 20 is always inside the teams' own (a row in it is in its team's top 20 of the same games).
 * Regular season only (the files' `type` "reg"; the Cup Championship is not in them). Only summary tables leave the PC.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

import { seasonHighs } from "../../src/records/scoringhighs.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const IN = arg("--in"), OUT = arg("--out"), from = +String(arg("--from", "1996-97")).slice(0, 4), to = +String(arg("--to", "2025-26")).slice(0, 4);
  fs.mkdirSync(OUT, { recursive: true });
  const index = [];
  for (let y = from; y <= to; y++) {
    const season = `${y}-${String(y + 1).slice(2)}`, f = path.join(IN, `quarters-${season}.json.gz`);
    if (!fs.existsSync(f)) { console.log(`${season}: no file`); continue; }
    const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
    const S = seasonHighs(Q);
    const file = { season, source: "NBA.com play-by-play, regular season (quarter box scores on the PC, tools/quarters/build-quarters.mjs)", ...S };
    fs.writeFileSync(path.join(OUT, `${season}.json`), JSON.stringify(file));
    const rows = ["q", "h", "ot"].reduce((a, k) => a + Object.values(S[k]).reduce((b, l) => b + l.length, 0), 0);
    index.push({ season, teams: S.teams.length, games: Object.values(S.games).reduce((a, b) => a + b, 0) / 2 });
    console.log(`${season}: ${S.teams.length} teams, ${index[index.length - 1].games} games, ${rows} rows kept`);
  }
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ built: new Date().toISOString().slice(0, 10), seasons: index }));
}
