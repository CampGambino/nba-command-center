// Quarter box scores, step 1: NBA.com play-by-play (playbyplayv3, one request per game) and each season's
// player game log (leaguegamelog, the full-game check). Resumable: a game already saved is not asked for again.
// NBA.com answers the cloud session but not GitHub's machines, so this runs by hand, not in a workflow.
//
//   NODE_USE_ENV_PROXY=1 node tools/quarters/fetch-pbp.mjs --from 1996 --to 2026 --out /home/claude/work/pbp [--conc 4]
//
// Out: <out>/<season>/log-reg.json, log-po.json (game log rows), <out>/<season>/g/<gameId>.json.gz (plays, trimmed).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FROM = +arg("--from", 1996), TO = +arg("--to", FROM), OUT = arg("--out"), CONC = +arg("--conc", 4);
if (!OUT) { console.error("usage: fetch-pbp.mjs --from 1996 --to 2026 --out <dir> [--conc 4]"); process.exit(1); }
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, tries = 6) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(u, { headers: HEAD, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
    catch (e) { if (i >= tries) throw e; await sleep(2000 * 2 ** i); }
  }
}
const seasonName = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const KEEP = ["actionNumber", "period", "clock", "teamTricode", "personId", "playerName", "actionType", "subType", "shotResult", "shotValue", "isFieldGoal", "description", "scoreHome", "scoreAway", "location"];

for (let y = FROM; y <= TO; y++) {
  const S = seasonName(y), dir = path.join(OUT, S), gdir = path.join(dir, "g");
  fs.mkdirSync(gdir, { recursive: true });
  const ids = new Set();
  for (const [k, type] of [["reg", "Regular Season"], ["po", "Playoffs"]]) {
    const f = path.join(dir, `log-${k}.json`);
    if (!fs.existsSync(f) || y >= 2026) {
      const j = await get(`https://stats.nba.com/stats/leaguegamelog?Counter=0&Direction=ASC&LeagueID=00&PlayerOrTeam=P&Season=${S}&SeasonType=${encodeURIComponent(type)}&Sorter=DATE`);
      fs.writeFileSync(f, JSON.stringify({ headers: j.resultSets[0].headers, rows: j.resultSets[0].rowSet }));
    }
    const L = JSON.parse(fs.readFileSync(f, "utf8")), gi = L.headers.indexOf("GAME_ID");
    for (const r of L.rows) ids.add(r[gi]);
  }
  const todo = [...ids].sort().filter((id) => !fs.existsSync(path.join(gdir, `${id}.json.gz`)));
  let done = 0, failed = [];
  const t0 = Date.now();
  async function worker() {
    while (todo.length) {
      const id = todo.shift();
      try {
        const j = await get(`https://stats.nba.com/stats/playbyplayv3?GameID=${id}&StartPeriod=0&EndPeriod=0`);
        const a = (j.game?.actions || []).map((x) => KEEP.map((k) => x[k]));
        if (!a.length) throw new Error("no plays");
        fs.writeFileSync(path.join(gdir, `${id}.json.gz`), zlib.gzipSync(JSON.stringify({ id, cols: KEEP, a })));
        done++;
      } catch (e) { failed.push(id + " " + e.message); }
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  console.log(S, ids.size, "games;", done, "fetched now;", failed.length, "failed", failed.slice(0, 5).join("; "), `${Math.round((Date.now() - t0) / 1000)}s`);
}
