#!/usr/bin/env node
/**
 * The first round of a draft from ESPN, for a rookie's standing before his numbers make him a name (0.350.0; the user,
 * 12/14: "dybantsa was the first pick in the draft and gets a bump", "the peterson note is a highly touted rookie not
 * performing well and should be higher"). One request; run once a season after the draft.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/fetch-draft.mjs 2026   ->   src/data/draft-2026.json
 *   { year, season, source, read, picks: [[overall, ESPN player id (the box scores'), name], ...] }
 */
import fs from "node:fs";
const year = +(process.argv[2] || new Date().getFullYear());
const url = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/draft?season=${year}`;
const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" } });
if (!r.ok) { console.error(`ESPN's draft page: HTTP ${r.status}`); process.exit(1); }
const d = await r.json();
const picks = (d.picks || []).filter((p) => p.round === 1 && p.athlete).sort((a, b) => a.overall - b.overall).map((p) => [p.overall, String(p.athlete.alternativeId || p.athlete.id), p.athlete.displayName]);
if (picks.length < 25 || picks[0][0] !== 1) { console.error(`a first round of ${picks.length} picks: not written`); process.exit(1); }
const out = { year, season: `${year}-${String((year + 1) % 100).padStart(2, "0")}`, source: `ESPN, ${url}`, read: new Date().toISOString().slice(0, 10), picks };
fs.writeFileSync(new URL(`../src/data/draft-${year}.json`, import.meta.url), JSON.stringify(out, null, 1));
console.log(`draft ${year}: ${picks.length} first-round picks; 1. ${picks[0][2]}, 2. ${picks[1][2]}, 3. ${picks[2][2]}`);
