#!/usr/bin/env node
/**
 * The pace table: fewest games and youngest to each round career number (0.325.0; src/records/pace.js says why).
 *
 *   node tools/milestone-pace.mjs --in <folder with quarters-<season>.json.gz> [--older <folder with f-old-*.json>] [--logs <folder with p-<season>.json>]
 *                                 [--through 2025-26] [--out src/data/milestone-pace-2025-26.json]
 *
 * 0.326.0 (the user, 12/13, asked whether NBA.com's older game logs may be read so the lists reach 1973-74: "Definitely use
 * nba.com"): --older adds the seasons before the quarter files, 1973-74 to 1995-96, from NBA.com's game logs as checked
 * by tools/older-archive.mjs (NODE_USE_ENV_PROXY=1 node tools/fetch-older-logs.mjs --from 1973 --to 1995 --out <logs>,
 * then node tools/older-archive.mjs --from 1973 --to 1995 --logs <logs> --out <older>; 46 requests for the logs and one
 * for each team-game of 1984-85 whose players don't add up, 278 on 12/13/26). --logs gives the players' lines of a game
 * the archive leaves out (one: DET-WAS, 4/12/1985). With it the table says, stat by stat, how far back it is whole
 * (`fromBy`): points, rebounds and assists 1973-74; threes 1979-80, the first season of the line; steals and blocks
 * 1983-84, the first season NBA.com has them for every game.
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
const IN = arg("--in"), OLDER = arg("--older"), LOGS = arg("--logs"), THROUGH = arg("--through", "2025-26"), OUT = arg("--out", path.join(root, "src", "data", `milestone-pace-${THROUGH}.json`));
// 0.327.0: every mark is kept, down to the one only a single player has reached (it was 20 players or more): the rule now
// gives a first or second place at a mark few have reached (src/records/pace.js THIN), and needs the list to stand in.
const KEEP = 15, MIN_N = 1;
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
const P = new Map(), names = {}; let through = "", games = 0, olderGames = 0, rawGames = 0;
// 0.326.0: the seasons before the quarter files. A line's value is null where NBA.com does not have that column for the
// team-game (the archive's `known`); the player's id there is ESPN's or "n" + NBA.com's, turned back into NBA.com's.
const older = OLDER ? JSON.parse(fs.readFileSync(path.join(root, "src/data/older-ids.json"), "utf8")) : null;
const nbaOf = older ? Object.fromEntries(Object.entries(older.espn).map(([n, e]) => [e, n])) : {};
if (OLDER) {
  const COL = { pts: 5, fg3m: 8, reb: 14, ast: 15, stl: 16, blk: 17 }, seen = new Set();
  for (const f of fs.readdirSync(OLDER).filter((x) => /^f-old-\d+\.json$/.test(x))) {
    const g = JSON.parse(fs.readFileSync(path.join(OLDER, f), "utf8")), d = g.d.slice(0, 10);
    seen.add(String(g.gid)); olderGames++; games++;
    for (const t of g.t) for (const r of t.p) {
      const pid = String(r[0]).startsWith("n") ? String(r[0]).slice(1) : nbaOf[String(r[0])] || String(r[0]);
      names[pid] = r[1];
      if (!P.has(pid)) P.set(pid, []);
      P.get(pid).push([d, ...PACE_STATS.map((k) => (k === "fg3m" && d < "1979-10-01" ? 0 : r[COL[k]] == null ? null : r[COL[k]]))]);
    }
  }
  // a game the archive left out (its field goals or free throws don't add up to the team's): the game log's own lines
  if (LOGS) for (const f of fs.readdirSync(LOGS).filter((x) => /^p-\d{4}-\d\d\.json$/.test(x))) {
    const S = JSON.parse(fs.readFileSync(path.join(LOGS, f), "utf8")).resultSets[0], h = (k) => S.headers.indexOf(k), C = { pts: "PTS", fg3m: "FG3M", reb: "REB", ast: "AST", stl: "STL", blk: "BLK" };
    const miss = new Set();
    for (const r of S.rowSet) { const gid = String(r[h("GAME_ID")]); if (seen.has(gid)) continue; miss.add(gid); const pid = String(r[h("PLAYER_ID")]), d = String(r[h("GAME_DATE")]).slice(0, 10); names[pid] ??= r[h("PLAYER_NAME")];
      if (!P.has(pid)) P.set(pid, []); P.get(pid).push([d, ...PACE_STATS.map((k) => (k === "fg3m" && d < "1979-10-01" ? 0 : r[h(C[k])] == null ? null : r[h(C[k])]))]); }
    rawGames += miss.size; games += miss.size;
  }
}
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
const out = { stats: {} }; let whole = 0, noDob = 0, est = 0; const badDob = [];
const reach = Object.fromEntries(PACE_STATS.map((s) => [s, new Map()])); const MARKS = [];
const FIRST = OLDER ? "1974-10-01" : "1997-10-01", FIRST_SEASON = OLDER ? 1973 : 1996;
// how far back each stat is whole for a player: his first game on or after this day
const STAT_FROM = OLDER ? { stl: "1983-10-01", blk: "1983-10-01" } : {};
for (const [pid, a] of P) {
  a.sort((x, y) => x[0].localeCompare(y[0]));
  const first = a[0][0], ids = byName.get(key(names[pid] || "")) || [];
  const mapped = older?.espn?.[pid];
  const e = mapped || (ids.length <= 1 ? ids[0] : ids.slice().sort((x, y) => Math.abs((birth.debut[x] ?? 0) - seasonOf(first)) - Math.abs((birth.debut[y] ?? 0) - seasonOf(first)))[0]);
  let dob = older?.dob?.[`n${pid}`] || (e && birth.dob[e]) || null; const debut = older?.debut?.[`n${pid}`] ?? (e ? birth.debut[e] : null) ?? null;
  // a birthdate found by name has to fit the player: 17.9 to 33 years old at his first game here, and, where ESPN gives a debut
  // year, within a year of it (two players of one name: "Jabari Smith" of 2000-05 took Jabari Smith Jr.'s, "Mike Brown" another's)
  if (dob) { const a0 = ageDays(dob, first) / 365.25; if (a0 < 17.9 || a0 > 33 || (!mapped && !older?.dob?.[`n${pid}`] && e && birth.debut[e] != null && Math.abs(birth.debut[e] - seasonOf(first)) > 1)) { dob = null; badDob.push(names[pid]); } }
  // his whole career is in the files: his first game is after the first season in them, or he debuted in that season
  if (!(first >= FIRST || (debut === FIRST_SEASON && seasonOf(first) === FIRST_SEASON))) continue;
  whole++; if (!dob) noDob++;
  const mine = {};   // 0.328.0: his own game and day at each round number, for the combinations (the marks file)
  PACE_STATS.forEach((st, k) => {
    if (STAT_FROM[st] && first < STAT_FROM[st]) return;
    // a game whose count NBA.com does not have takes his average for the season in the games it does have; a mark
    // reached after such a game is kept as estimated (a fifth element on its rows)
    const avg = {}; for (const r of a) { const y = seasonOf(r[0]); (avg[y] ??= [0, 0]); if (r[k + 1] != null) { avg[y][0] += r[k + 1]; avg[y][1]++; } }
    let s = 0, next = 100, guessed = false; const mk = { g: [], d: [] };
    for (let i = 0; i < a.length; i++) {
      const v = a[i][k + 1];
      if (v == null) { const m = avg[seasonOf(a[i][0])]; s += m[1] ? m[0] / m[1] : 0; guessed = true; } else s += v;
      while (s >= next) { if (guessed && mk.e == null) mk.e = mk.g.length; mk.g.push(i + 1); mk.d.push(Math.round(Date.parse(`${a[i][0]}T00:00:00Z`) / 864e5)); if (!reach[st].has(next)) reach[st].set(next, []); reach[st].get(next).push({ g: i + 1, d: a[i][0], name: names[pid], age: ageDays(dob, a[i][0]), txt: ageText(dob, a[i][0]), est: guessed }); if (guessed) est++; next += next < 1000 ? 100 : 250; }
    }
    if (mk.g.length) mine[st] = mk;
  });
  if (Object.keys(mine).length) MARKS.push({ n: names[pid], ...(dob ? { b: dob } : {}), s: mine });
}
for (const st of PACE_STATS) {
  out.stats[st] = {};
  for (const [m, L] of [...reach[st]].sort((a, b) => a[0] - b[0])) {
    if (L.length < MIN_N) continue;
    const cut = (rows, v) => { const s = rows.slice().sort((a, b) => v(a) - v(b) || a.d.localeCompare(b.d)); const last = s[Math.min(KEEP, s.length) - 1]; return s.filter((r) => v(r) <= v(last)); };   // the first KEEP and everyone tied with the last
    const A = L.filter((r) => r.age != null);
    out.stats[st][m] = { n: L.length, na: A.length, g: cut(L, (r) => r.g).map((r) => [r.g, r.name, r.d, ...(r.est ? [1] : [])]), a: A.length ? cut(A, (r) => r.age).map((r) => [r.age, r.name, r.d, r.txt, ...(r.est ? [1] : [])]) : [] };
  }
}
const file = { source: `NBA.com's play-by-play by period, every regular-season game since 1996-97 (the PC's data/quarters)${OLDER ? "; before that, NBA.com's game logs, 1973-74 to 1995-96, checked team-game by team-game (tools/older-archive.mjs)" : ""}; tools/milestone-pace.mjs; birthdates from src/data/birthdates.json (ESPN)${OLDER ? " and src/data/older-ids.json" : ""}`,
  from: OLDER ? "1973-74" : "1996-97", ...(OLDER ? { fromBy: { pts: "1973-74", reb: "1973-74", ast: "1973-74", fg3m: "1979-80", stl: "1983-84", blk: "1983-84" } } : {}),
  through, games, ...(OLDER ? { olderGames, rawGames } : {}), players: whole, noBirthdate: noDob, estimated: est, keep: KEEP,
  note: "At each round number: n players reached it (na of them with a birthdate); g = the fewest games [games, player, date]; a = the youngest [age in days, player, date, age]. The first 15 and ties. Players whose whole career is in the files (for steals and blocks: from 1983-84). A row ending in 1 is estimated: NBA.com has no count of that stat for a game of his before the mark, and his season's average was used.", ...out };
fs.writeFileSync(OUT, JSON.stringify(file));
// 0.328.0 (the user, 12/13, of notes on several stats at once: "dont you already have all the stats to see fewest games and
// youngest age for variartions of stats and thresholds?"; "go for it"): every player's game number and day at every round
// number he reached, so the build can rank any combination of them (src/records/combo.js). Not box scores: one pair of
// numbers per round number. Marks run 100, 200, ... 1,000, then every 250; the k-th entry of `g` and `d` is the k-th mark.
const MOUT = OUT.replace(/milestone-pace-/, "milestone-marks-").replace(/\.json$/, ".json.gz");
if (MOUT !== OUT) {
  const marksFile = { source: file.source, from: file.from, ...(file.fromBy ? { fromBy: file.fromBy } : {}), through, players: MARKS.length,
    note: "Each player whose whole career is in the files: n name, b birthdate (when known), s by stat: g = his game number at each round number in turn (100, 200, ... 1,000, then every 250), d = the day (days since 1970-01-01), e = the first entry that is estimated (NBA.com has no count for a game before it), when any.",
    list: MARKS };
  fs.writeFileSync(MOUT, zlib.gzipSync(JSON.stringify(marksFile), { level: 9 }));
  console.log(`${MOUT}: ${MARKS.length} players, ${MARKS.reduce((a, p) => a + Object.values(p.s).reduce((x, m) => x + m.g.length, 0), 0)} marks; ${Math.round(fs.statSync(MOUT).size / 1024)} KB`);
}
console.log(`birthdates set aside (they do not fit the player): ${badDob.length}${badDob.length ? ` (${badDob.slice(0, 12).join(", ")}${badDob.length > 12 ? ", …" : ""})` : ""}`);
console.log(`${OUT}: ${games} games${OLDER ? ` (${olderGames} before 1996-97, ${rawGames} of them from the game log alone)` : ""} through ${through}; ${whole} players (${noDob} without a birthdate; ${est} marks estimated); marks: ${PACE_STATS.map((s) => `${s} ${Object.keys(out.stats[s]).length}`).join(", ")}; ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
