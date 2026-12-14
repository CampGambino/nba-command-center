#!/usr/bin/env node
/**
 * Box scores before the archive (0.210.0; the user, 12/2, 12:02 PM: "do it", to pulling NBA.com's game logs before 1993-94,
 * the merger forward first): every regular-season player game log and team game log NBA.com has for 1976-77 through 1992-93
 * (stats.nba.com leaguegamelog, one request a season for players, one for teams and one for the playoffs' team log).
 *
 *   NODE_USE_ENV_PROXY=1 node tools/fetch-older-logs.mjs [--from 1976] [--to 1992] [--out /home/claude/work/older] [--only p]
 *
 * Writes <out>/p-<season>.json, t-<season>.json and tpo-<season>.json (NBA.com's resultSets as given). Nothing goes in the repo: the raw
 * logs stay in the workspace like the box-score archive (tools/odd-games/README.md); tools/older-archive.mjs checks them and
 * writes them out as archive files.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const FROM = +arg("--from", 1976), TO = +arg("--to", 1992), OUT = arg("--out", "/home/claude/work/older");
// 0.326.0: --only p reads the players' logs alone (one request a season), for tools/milestone-pace.mjs
const ONLY = arg("--only", null);
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
fs.mkdirSync(OUT, { recursive: true });
const get = async (u) => {
  for (let k = 0; k < 4; k++) {
    try { const r = await fetch(u, { headers: HEAD, signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
    catch (e) { if (k === 3) throw e; await new Promise((r) => setTimeout(r, 3000 * (k + 1))); }
  }
};
for (let y = FROM; y <= TO; y++) {
  for (const [who, kind, pre] of [["P", "Regular%20Season", "p"], ["T", "Regular%20Season", "t"], ["T", "Playoffs", "tpo"]]) {   // tpo: the playoffs' team log
    const f = path.join(OUT, `${pre}-${tag(y)}.json`);
    if (ONLY && ONLY !== pre) continue;
    if (fs.existsSync(f)) continue;
    const j = await get(`https://stats.nba.com/stats/leaguegamelog?Counter=0&Direction=ASC&LeagueID=00&PlayerOrTeam=${who}&Season=${tag(y)}&SeasonType=${kind}&Sorter=DATE`);
    fs.writeFileSync(f, JSON.stringify(j));
    console.log(`${tag(y)} ${pre}: ${j.resultSets?.[0]?.rowSet?.length ?? "?"} rows`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}
