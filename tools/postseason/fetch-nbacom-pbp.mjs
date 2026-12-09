// NBA.com play-by-play (stats.nba.com playbyplayv3) for a named list of games: one request a game, each answer kept once.
//
//   cd <work dir with games.json: [{ id: "0049700001", date, away, home, ... }]> && NODE_USE_ENV_PROXY=1 node <repo>/tools/postseason/fetch-nbacom-pbp.mjs
//
// Writes raw/<id>.json.gz (the plays reduced to period, clock, team, type, description and the running score). The raw files
// stay out of the repo; tools/postseason/comeback-nbacom.py reads them. Play-by-play from nba.com is the user's call each time
// (standing rule); 0.311.0 ran it on his word of 12/9/26 ("please use nba.com") for 299 playoff games.
import fs from "node:fs"; import zlib from "node:zlib";
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, tries = 5) { for (let i = 0; ; i++) { try { const r = await fetch(u, { headers: HEAD, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } catch (e) { if (i >= tries) throw e; await sleep(2000 * 2 ** i); } } }
const KEEP = ["actionNumber", "period", "clock", "teamTricode", "actionType", "description", "scoreHome", "scoreAway"];
fs.mkdirSync("raw", { recursive: true });
const todo = JSON.parse(fs.readFileSync("games.json", "utf8")).map((g) => g.id).filter((id) => !fs.existsSync(`raw/${id}.json.gz`));
let done = 0; const failed = [];
async function worker() { while (todo.length) { const id = todo.shift(); try { const j = await get(`https://stats.nba.com/stats/playbyplayv3?GameID=${id}&StartPeriod=0&EndPeriod=0`); const a = (j.game?.actions || []).map((x) => KEEP.map((k) => x[k])); if (!a.length) throw new Error("no plays"); fs.writeFileSync(`raw/${id}.json.gz`, zlib.gzipSync(JSON.stringify({ id, cols: KEEP, a }))); done++; } catch (e) { failed.push(id + " " + e.message); } await sleep(300); } }
await Promise.all(Array.from({ length: 3 }, worker));
console.log(done, "fetched;", failed.length, "failed", failed.slice(0, 8).join("; "));
