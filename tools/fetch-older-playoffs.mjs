#!/usr/bin/env node
/**
 * Playoff results before the main back-fill (0.209.0): every playoff game ESPN has for 1993-94 through 2015-16, for "what
 * happened next" (src/records/morefeats.js outcomeLines: how the seasons that started like this one ended).
 *
 *   NODE_USE_ENV_PROXY=1 node tools/fetch-older-playoffs.mjs        (690 requests, a few minutes)
 *
 * Writes src/data/nba-playoffs-older.json.gz: rows [date, home, away, homeScore, awayScore]. The same team list and fixes
 * as tools/fetch-older-results.mjs (the 1988-2002 Hornets moved to CHA). Each season's champion (the last series' winner)
 * is checked against the NBA Finals MVP's team (src/data/nba-history-2026-27.json); a season that doesn't match is printed.
 * A season with a series no team won even after the scoreboards (2000-01: ESPN has neither the Finals nor all of the Lakers' and
 * the Bucks' series) is listed in `incomplete`, and nothing is said from it.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { seriesOf } from "../src/records/morefeats.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const FROM = 1994, TO = 2016; // ESPN season = the year it ends
const get = async (url) => { for (let k = 0; k < 3; k++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(25000) }); if (r.ok) return await r.json(); } catch { /* retry */ } await new Promise((r) => setTimeout(r, 500)); } return null; };
const etDate = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? `${y}-${String((y + 1) % 100).padStart(2, "0")}` : `${y - 1}-${String(y % 100).padStart(2, "0")}`; };

const tj = await get(`${BASE}/teams`);
const teams = (tj?.sports?.[0]?.leagues?.[0]?.teams || []).map((x) => x.team);
const FIX = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", PHO: "PHX" };
const triOf = Object.fromEntries(teams.map((t) => [t.id, FIX[t.abbreviation] || t.abbreviation]));
const jobs = []; for (const t of teams) for (let y = FROM; y <= TO; y++) jobs.push([t.id, y]);
const raw = new Map(); let i = 0, fails = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < jobs.length) {
    const [id, y] = jobs[i++]; const j = await get(`${BASE}/teams/${id}/schedule?season=${y}&seasontype=3`);
    if (!j) { fails++; continue; }
    for (const e of j.events || []) {
      const c = e?.competitions?.[0]; if (!c || c.status?.type?.completed !== true || raw.has(e.id)) continue;
      const h = (c.competitors || []).find((k) => k.homeAway === "home"), a = (c.competitors || []).find((k) => k.homeAway === "away");
      const ht = triOf[h?.team?.id], at = triOf[a?.team?.id];
      const hs = Number(h?.score?.value ?? h?.score?.displayValue ?? h?.score), as = Number(a?.score?.value ?? a?.score?.displayValue ?? a?.score);
      raw.set(e.id, [etDate(e.date || c.date), ht, at, hs, as]);
    }
  }
}));
// ESPN's team schedules miss some games (the Lakers' 2000 and 2001 runs among them): a season with a series no team won is read
// again from the day-by-day scoreboards, from its first playoff date to June 30.
const undecided = (rows) => {
  const S = {};
  for (const [d, h, a, hs, as] of rows) { const s = seasonOf(d), pk = [h, a].sort().join("|"), x = ((S[s] ??= {})[pk] ??= { first: d, n: 0, w: {} }); x.n++; const win = hs > as ? h : a; x.w[win] = (x.w[win] || 0) + 1; }
  const out = new Set();
  for (const [s, pairs] of Object.entries(S)) {
    const first = {}; for (const [pk, x] of Object.entries(pairs).sort((p, q) => p[1].first.localeCompare(q[1].first))) if (x.n >= 3) for (const t of pk.split("|")) first[t] ??= pk;
    for (const [pk, x] of Object.entries(pairs)) { if (x.n < 3) continue; const bo5 = s <= "2001-02" && pk.split("|").every((t) => first[t] === pk); if (Math.max(...Object.values(x.w)) < (bo5 ? 3 : 4)) out.add(s); }
  }
  return out;
};
const triIdOf = (c) => triOf[c?.team?.id];
for (const s of undecided([...raw.values()].filter((r) => r[1] && r[2]))) {
  const y = +s.slice(0, 4) + 1, firstDay = [...raw.values()].filter((r) => seasonOf(r[0]) === s).map((r) => r[0]).sort()[0];
  let filled = 0;
  for (let t = Date.parse(`${firstDay}T12:00:00Z`); t <= Date.parse(`${y}-06-30T12:00:00Z`); t += 864e5) {
    const day = new Date(t).toISOString().slice(0, 10), j = await get(`${BASE}/scoreboard?dates=${day.replace(/-/g, "")}`);
    for (const e of j?.events || []) {
      const c = e?.competitions?.[0]; if (!c || e.season?.type !== 3 || c.status?.type?.completed !== true || raw.has(e.id)) continue;
      const h = (c.competitors || []).find((k) => k.homeAway === "home"), a = (c.competitors || []).find((k) => k.homeAway === "away");
      raw.set(e.id, [etDate(e.date || c.date), triIdOf(h), triIdOf(a), Number(h?.score), Number(a?.score)]); filled++;
    }
  }
  console.log(`${s}: ${filled} more games from the scoreboards`);
}
const seen = new Set(), games0 = [];
for (const [d, h0, a0, hs, as] of [...raw.values()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
  if (!h0 || !a0 || !(hs >= 40) || !(as >= 40) || hs === as) continue;
  const old = seasonOf(d) < "2002-03", h = old && h0 === "NOP" ? "CHA" : h0, a = old && a0 === "NOP" ? "CHA" : a0;
  if (seen.has(`${d}|${h}|${a}`)) continue;
  seen.add(`${d}|${h}|${a}`); games0.push([d, h, a, hs, as]);
}
// a "series" of one or two games is a misfiled game (ESPN lists a Heat-Magic game on 6/11/95, during the Finals)
const pairN = {}; for (const [d, h, a] of games0) { const k = `${seasonOf(d)}|${[h, a].sort().join("|")}`; pairN[k] = (pairN[k] || 0) + 1; }
const games = games0.filter(([d, h, a]) => pairN[`${seasonOf(d)}|${[h, a].sort().join("|")}`] >= 3);
const still = undecided(games);
if (still.size) console.log(`still a series without a winner: ${[...still].join(", ")}`);
// check: each season's last series against the Finals MVP's team
const hist = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-history-2026-27.json"), "utf8"));
const CITY = { ATL: "Atlanta", BOS: "Boston", BKN: "New Jersey", CHA: "Charlotte", CHI: "Chicago", CLE: "Cleveland", DAL: "Dallas", DEN: "Denver", DET: "Detroit", GSW: "Golden State", HOU: "Houston", IND: "Indiana",
  LAC: "L.A. Clippers", LAL: "L.A. Lakers", MEM: "Memphis", MIA: "Miami", MIL: "Milwaukee", MIN: "Minnesota", NOP: "New Orleans", NYK: "New York", OKC: "Seattle", ORL: "Orlando", PHI: "Philadelphia", PHX: "Phoenix",
  POR: "Portland", SAC: "Sacramento", SAS: "San Antonio", TOR: "Toronto", UTA: "Utah", WAS: "Washington" };
const fmvp = Object.fromEntries((hist.awards["NBA Finals Most Valuable Player"] || []).map((r) => [`${+r.season - 1}-${String(+r.season % 100).padStart(2, "0")}`, r.team]));
const S = seriesOf(games.map(([d, h, a, hs, as]) => [d, h, a, hs, as, 3]));
let ok = 0; const bad = [];
for (const [s, x] of Object.entries(S)) { const t = fmvp[s] || ""; if (x.champion && t && (t === CITY[x.champion] || t.includes(CITY[x.champion].replace("L.A. ", "")))) ok++; else bad.push(`${s}: ${x.champion} (Finals MVP's team ${t})`); }
fs.writeFileSync(path.join(root, "src", "data", "nba-playoffs-older.json.gz"), zlib.gzipSync(JSON.stringify({ source: "ESPN team schedules, playoffs (seasontype 3); tools/fetch-older-playoffs.mjs", seasons: `${FROM - 1}-${String(FROM % 100).padStart(2, "0")} to ${TO - 1}-${String(TO % 100).padStart(2, "0")}`, columns: ["date", "home", "away", "homeScore", "awayScore"], incomplete: [...still].sort(), games }), { level: 9 }));
console.log(`champions matching the Finals MVP's team: ${ok} of ${Object.keys(S).length}`);
console.log(`${games.length} playoff games, ${Object.keys(S).length} seasons, ${fails} failed requests; champions: ${Object.entries(S).map(([s, x]) => `${s} ${x.champion} over ${x.finalist}`).join(", ")}`);
if (bad.length) console.log(`no champion or no Finals MVP: ${bad.join("; ")}`);
