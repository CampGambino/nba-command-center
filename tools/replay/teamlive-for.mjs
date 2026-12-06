// teamlive.json as it would have been published the morning of each date given (0.254.0; for the bridge replay, which
// reads TEAMLIVE_DIR/<date>.json for nights before the file existed).   node tools/replay/teamlive-for.mjs <dir> <date>…
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib";
const ROOT = new URL("../..", import.meta.url).pathname.replace(/\/$/, ""), [dir, ...dates] = process.argv.slice(2);
const { loadStore, allGames } = await import(ROOT + "/src/situations/results.js");
const { teamSeqs } = await import(ROOT + "/src/situations/streakwatch.js");
const { buildTeamLive } = await import(ROOT + "/src/records/teamlive.js");
const { deepSeqs } = await import(ROOT + "/src/situations/deepseq.js");
const gz = (f) => { const p = path.join(ROOT, "src", "data", f); return fs.existsSync(p) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p))) : null; };
const official = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/nba-team-seasons-2026-27.json"), "utf8")).teams;
const deep = deepSeqs({ older: gz("nba-results-older.json.gz"), guide: gz("guide-games-2026-27.json.gz"), official, nba: gz("nba-results-1973-93.json.gz") });
const rows = allGames(loadStore(path.join(ROOT, "history", "results"), fs)), hist = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/nba-results-history.json"), "utf8"));
fs.mkdirSync(dir, { recursive: true });
for (const d of dates) {
  const before = rows.filter((g) => g.d < d), seq = teamSeqs(hist, before);
  for (const [t, older] of Object.entries(deep.seq || {})) if (seq[t]) seq[t] = [...older.filter((g) => g.d < seq[t][0].d), ...seq[t]];
  const slate = rows.filter((g) => g.d === d).map((g) => ({ away: g.a, home: g.h }));
  fs.writeFileSync(path.join(dir, d + ".json"), JSON.stringify({ today: d, ...buildTeamLive({ rows: before, seq, slate, today: d, fromOf: (t) => deep.from[t] }) }));
}
console.log(`teamlive for ${dates.length} nights in ${dir}`);
