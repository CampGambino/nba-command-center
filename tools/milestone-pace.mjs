#!/usr/bin/env node
/**
 * The pace table: fewest games and youngest to each round career number (0.325.0; src/records/pace.js says why).
 *
 *   node tools/milestone-pace.mjs --in <folder with quarters-<season>.json.gz> [--through 2025-26] [--out src/data/milestone-pace-2025-26.json]
 *
 * Reads the quarter box scores kept on the PC (Documents/nba-command-center/data/quarters: every regular-season game
 * since 1996-97, NBA.com's play-by-play by period; never in the repo) and writes a summary: for each stat and mark, how
 * many players reached it and the first KEEP by games and by age. Run once a season, after the last regular-season game
 * (docs/SEASON.md), with --through that season; this season's games are added by the build from the results store.
 *
 * Whose career counts: a player whose first game in the files is in 1997-98 or later, or who debuted in 1996 by ESPN's
 * record (birthdates.json `debut`), so nobody's earlier seasons are missing.
 * A game counts for a player when he has a line in any period (a player with no statistic at all in a game has none,
 * so such a game is not counted: rare for anyone near these lists; LeBron James's 197 games and Luka Dončić's 194 to
 * 5,000 points come out as the league's).
 * Birthdates: src/data/birthdates.json (ESPN), matched by name through the ESPN names kept in src/data's history files;
 * a player without one is counted in the field (`n`) and left off the age list (`na` is how many had one).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { PACE_STATS, ageDays, ageText } = await import(path.join(root, "src/records/pace.js"));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg("--in"), THROUGH = arg("--through", "2025-26"), OUT = arg("--out", path.join(root, "src", "data", `milestone-pace-${THROUGH}.json`));
const KEEP = 15, MIN_N = 20;
if (!IN) { console.error("usage: node tools/milestone-pace.mjs --in <quarters folder> [--through 2025-26] [--out file]"); process.exit(1); }

const birth = JSON.parse(fs.readFileSync(path.join(root, "src/data/birthdates.json"), "utf8"));
const key = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
// ESPN id -> name, from every history file in src/data that carries such a map
const espnNames = {};
const grab = (o, depth = 0) => { if (!o || typeof o !== "object" || depth > 3) return; if (!Array.isArray(o) && o["110"] === "Kobe Bryant") { Object.assign(espnNames, o); return; } for (const v of Object.values(o)) if (v && typeof v === "object" && !Array.isArray(v)) grab(v, depth + 1); };
for (const f of fs.readdirSync(path.join(root, "src/data")).filter((x) => /history|combos|combo-lines|feat-runs/.test(x)).sort()) {
  try { const b = fs.readFileSync(path.join(root, "src/data", f)); grab(JSON.parse(f.endsWith(".gz") ? zlib.gunzipSync(b) : b.toString())); } catch { /* not a names file */ }
}
try { Object.assign(espnNames, JSON.parse(fs.readFileSync(path.join(root, "history/results/index.json"), "utf8")).names || {}); } catch { /* none */ }
const byName = new Map(); for (const [id, n] of Object.entries(espnNames)) { const k = key(n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(id); }

// the year a season started; the 2020 restart (July to October 2020) is 2019-20
const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const P = new Map(), names = {}; let through = "", games = 0;
for (const f of fs.readdirSync(IN).filter((x) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(x)).sort()) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(IN, f))));
  if (Q.season > THROUGH) continue;
  Object.assign(names, Q.names);
  const ix = PACE_STATS.map((k) => Q.cols.indexOf(k));
  for (const g of Object.values(Q.games)) {
    if (g.type !== "reg") continue;
    games++; const d = g.d.slice(0, 10); if (d > through) through = d;
    for (const [pid, x] of Object.entries(g.p)) { if (!x.q || !x.q.length) continue; if (!P.has(pid)) P.set(pid, []); P.get(pid).push([d, ...ix.map((i) => (i < 0 ? 0 : x.q.reduce((s, q) => s + (q[i] || 0), 0)))]); }
  }
}
// every mark the site's spacing can ask for (src/anticipate/cadence.js): 100s to 1,000, 250s, 500s, 1,000s
const marksOf = (stat, max) => { const s = new Set(); for (let m = 100; m <= Math.min(1000, max); m += 100) s.add(m); for (let m = 250; m <= max; m += 250) s.add(m); return [...s].sort((a, b) => a - b); };
const out = { stats: {} }; let whole = 0, noDob = 0;
const reach = Object.fromEntries(PACE_STATS.map((s) => [s, new Map()]));
for (const [pid, a] of P) {
  a.sort((x, y) => x[0].localeCompare(y[0]));
  const first = a[0][0], ids = byName.get(key(names[pid] || "")) || [];
  const e = ids.length <= 1 ? ids[0] : ids.slice().sort((x, y) => Math.abs((birth.debut[x] ?? 0) - seasonOf(first)) - Math.abs((birth.debut[y] ?? 0) - seasonOf(first)))[0];
  const dob = (e && birth.dob[e]) || null, debut = e ? birth.debut[e] : null;
  if (!(first >= "1997-10-01" || (debut === 1996 && first >= "1996-10-01"))) continue;
  whole++; if (!dob) noDob++;
  PACE_STATS.forEach((st, k) => {
    let s = 0, next = 100;
    for (let i = 0; i < a.length; i++) {
      s += a[i][k + 1];
      while (s >= next) { if (next <= 1000 ? next % 100 === 0 : next % 250 === 0) { if (!reach[st].has(next)) reach[st].set(next, []); reach[st].get(next).push({ g: i + 1, d: a[i][0], name: names[pid], age: ageDays(dob, a[i][0]), txt: ageText(dob, a[i][0]) }); } next += next < 1000 ? 100 : 250; }
    }
  });
}
for (const st of PACE_STATS) {
  out.stats[st] = {};
  for (const [m, L] of [...reach[st]].sort((a, b) => a[0] - b[0])) {
    if (L.length < MIN_N) continue;
    const cut = (rows, v) => { const s = rows.slice().sort((a, b) => v(a) - v(b) || a.d.localeCompare(b.d)); const last = s[Math.min(KEEP, s.length) - 1]; return s.filter((r) => v(r) <= v(last)); };   // the first KEEP and everyone tied with the last
    const A = L.filter((r) => r.age != null);
    out.stats[st][m] = { n: L.length, na: A.length, g: cut(L, (r) => r.g).map((r) => [r.g, r.name, r.d]), a: A.length ? cut(A, (r) => r.age).map((r) => [r.age, r.name, r.d, r.txt]) : [] };
  }
}
const file = { source: "NBA.com's play-by-play by period, every regular-season game since 1996-97 (the PC's data/quarters; tools/milestone-pace.mjs); birthdates from src/data/birthdates.json (ESPN)",
  from: "1996-97", through, games, players: whole, noBirthdate: noDob, keep: KEEP,
  note: "At each round number: n players reached it (na of them with a birthdate); g = the fewest games [games, player, date]; a = the youngest [age in days, player, date, age]. The first 15 and ties. Players whose whole career is in the files.", ...out };
fs.writeFileSync(OUT, JSON.stringify(file));
console.log(`${OUT}: ${games} games through ${through}; ${whole} players (${noDob} without a birthdate); marks: ${PACE_STATS.map((s) => `${s} ${Object.keys(out.stats[s]).length}`).join(", ")}; ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
