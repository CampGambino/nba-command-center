#!/usr/bin/env node
/**
 * Birthdates and debuts for the players of NBA.com's 1976-77 to 1992-93 logs who never reached the box-score archive (0.210.0):
 * the archive's birthdates are ESPN's (src/data/birthdates.json), which has only players of 1993-94 on.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/older-birthdates.mjs [--logs /home/claude/work/older]
 *     →  adds to src/data/older-ids.json: dob { "n<id>": "YYYY-MM-DD" }, debut { "n<id>": first NBA season (start year) },
 *        drafted { "n<id>": draft year }
 * stats.nba.com commonplayerinfo, one request a player (cached in <logs>/cpi-<id>.json); debut and draft year from playerindex.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const LOGS = arg("--logs", "/home/claude/work/older");
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const O = JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8"));
const PI = JSON.parse(fs.readFileSync(path.join(LOGS, "playerindex.json"), "utf8")).resultSets[0], h = (k) => PI.headers.indexOf(k);
const info = new Map(PI.rowSet.map((r) => [String(r[h("PERSON_ID")]), { from: +r[h("FROM_YEAR")], draft: r[h("DRAFT_YEAR")] == null || r[h("DRAFT_YEAR")] === "Undrafted" ? null : +r[h("DRAFT_YEAR")] }]));
const players = new Set();
for (const f of fs.readdirSync(LOGS).filter((x) => /^p-\d{4}-\d\d\.json$/.test(x))) { const P = JSON.parse(fs.readFileSync(path.join(LOGS, f), "utf8")).resultSets[0]; for (const r of P.rowSet) players.add(String(r[P.headers.indexOf("PLAYER_ID")])); }
const todo = [...players].filter((id) => !O.espn[id]);
const dob = {}, debut = {}, drafted = {};
let fetched = 0, missing = [];
for (const id of todo) {
  const I = info.get(id); if (I) { debut[`n${id}`] = I.from; if (I.draft != null) drafted[`n${id}`] = I.draft; }
  const f = path.join(LOGS, `cpi-${id}.json`);
  let j = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  if (!j) {
    for (let k = 0; k < 3 && !j; k++) { try { const r = await fetch(`https://stats.nba.com/stats/commonplayerinfo?LeagueID=00&PlayerID=${id}`, { headers: HEAD, signal: AbortSignal.timeout(45000) }); if (r.ok) j = await r.json(); } catch { /* retry */ } if (!j) await new Promise((r) => setTimeout(r, 2000)); }
    if (j) { fs.writeFileSync(f, JSON.stringify(j)); fetched++; }
    await new Promise((r) => setTimeout(r, 500));
  }
  const s = j?.resultSets?.[0], b = s?.rowSet?.[0]?.[s.headers.indexOf("BIRTHDATE")];
  if (b) dob[`n${id}`] = String(b).slice(0, 10); else missing.push(id);
}
fs.writeFileSync("src/data/older-ids.json", JSON.stringify({ ...O, dob, debut, drafted }));
console.log(`${todo.length} players before 1993-94 only: ${Object.keys(dob).length} birthdates (${fetched} fetched now), ${missing.length} without one${missing.length ? `: ${missing.slice(0, 20).join(", ")}` : ""}`);
