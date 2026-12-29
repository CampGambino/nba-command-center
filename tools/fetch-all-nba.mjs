#!/usr/bin/env node
/**
 * Who has been named to an All-NBA team, from ESPN's player pages, for a player's standing (0.370.159; the user, 12/29:
 * "i like option b, but it dings horford too much. maybe find a middle ground"). One request a player on a current roster
 * (about 500); run once a season, after the All-NBA teams are named.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/fetch-all-nba.mjs   ->   src/data/all-nba.json
 *   { source, read, checked, players: { ESPN player id (the box scores'): [name, All-NBA selections] } }
 *
 * Only players with a selection are written. Nothing is written when a page could not be read or the list looks short.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), TEAMS = path.join(ROOT, "docs", "data", "teams");
const ids = {};
for (const f of fs.readdirSync(TEAMS).filter((x) => x.endsWith(".json"))) for (const [id, name] of Object.entries(JSON.parse(fs.readFileSync(path.join(TEAMS, f), "utf8")).names || {})) ids[id] = name;
const all = Object.entries(ids), players = {}, failed = [];
const url = (id) => `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${id}/bio`;
/** All-NBA selections in one bio: every "All-NBA … Team" entry, counted by its seasons. */
export const allNbaCount = (bio) => (bio?.awards || []).filter((a) => /^All-NBA\b/.test(a.name || "")).reduce((s, a) => s + ((a.seasons || []).length || Number(String(a.displayCount || "").replace(/\D/g, "")) || 1), 0);
const one = async ([id, name]) => {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(url(id), { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return;                      // no bio page: no honors listed
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const n = allNbaCount(await r.json());
      if (n) players[id] = [name, n];
      return;
    } catch { await new Promise((s) => setTimeout(s, 800)); }
  }
  failed.push(name);
};
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  for (let i = 0; i < all.length; i += 6) { await Promise.all(all.slice(i, i + 6).map(one)); await new Promise((s) => setTimeout(s, 250)); }
  const n = Object.keys(players).length;
  if (failed.length || all.length < 400 || n < 30) { console.error(`not written: ${all.length} players, ${n} with a selection, ${failed.length} not read (${failed.slice(0, 5).join(", ")})`); process.exit(1); }
  fs.writeFileSync(path.join(ROOT, "src", "data", "all-nba.json"), JSON.stringify({ source: "ESPN's player pages (awards: All-NBA 1st, 2nd and 3rd Team)", read: new Date().toISOString().slice(0, 10), checked: all.length, players }, null, 1));
  console.log(`all-nba: ${all.length} players read, ${n} with a selection`);
}
