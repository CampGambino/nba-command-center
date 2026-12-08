#!/usr/bin/env node
/**
 * The Finals tables through 2026 (0.284.0): the 2026 Finals Guide's "Finals history" pages (through 2025) checked
 * against themselves and against ESPN, then the 2026 Finals added by the guide's own rules and the result checked
 * against the NBA Guide 2026-27, which was printed after it.
 *
 *   node tools/postseason/build-finals.mjs <ESPN pull of every Finals day, 1951-2025> <ESPN pull of the 2026 postseason> --out src/data/nba-finals.json
 *
 * Both pulls are tools/postseason/pull-espn.mjs runs (games.json). Reads from src/data: nba-finals-guide-2026.json
 * (parse-finals.py), nba-finals-nbaguide-2026-27.json (parse-finals-after.py), nba-postseason-careers-2026-27.json and
 * nba-single-game-bests-2026-27.json (the NBA Guide's Finals career leaders and single-game bests), nba-history-2026-27.json
 * (the Finals MVPs) and player-logs-career.json.gz (who was a rookie in 2025-26). Prints every check; a difference
 * that is not in KNOWN stops the run.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { norm, franchiseOf, INACTIVE, pct, byLength, seriesCount, coachLists, coachCount, mendEspn, sameTeam, addToGameList, addToCareerList, ESPN_FINALS } from "../../src/records/finals.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2), outFile = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const D = (f) => path.join(root, "src", "data", f), J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const G = J(D("nba-finals-guide-2026.json")), A = J(D("nba-finals-nbaguide-2026-27.json"));
const hist = mendEspn(J(path.join(args[0], "games.json")).games), post26 = J(path.join(args[1], "games.json")).games;
const fin26 = post26.filter((g) => (g.notes || []).some((n) => /^NBA Finals/.test(n))).sort((a, b) => a.date.localeCompare(b.date));
const careersAfter = J(D("nba-postseason-careers-2026-27.json")).careers.finals, bestsAfter = J(D("nba-single-game-bests-2026-27.json")).Finals;
const mvps = J(D("nba-history-2026-27.json")).awards["NBA Finals Most Valuable Player"];

const report = [], problems = [];
const say = (s) => { report.push(s); console.log(s); };
const bad = (s) => { problems.push(s); console.log("  DIFFERS: " + s); };
const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12, "Jan.": 1, "Feb.": 2, "Aug.": 8, "Sept.": 9, "Oct.": 10, "Nov.": 11, "Dec.": 12 };
const iso = (s) => { const m = /^([A-Z][a-z]+\.?) (\d+), (\d{4})$/.exec(s); return m && MONTHS[m[1]] ? `${m[3]}-${String(MONTHS[m[1]]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}` : null; };
const city = (t) => String(t).replace(/^LA /, "L.A. ").replace(/^Ft\. /, "Fort ");
// the guide's "most" lists by the name of the number they rank, and its single-game lists by theirs
const MOST = { "MOST YEARS PLAYED": "yrs", "MOST GAMES PLAYED": "gp", "MOST MINUTES PLAYED": "min", "MOST POINTS": "pts", "MOST FIELD GOAL ATTEMPTS": "fga", "MOST FIELD GOALS MADE": "fgm",
  "MOST FREE THROW ATTEMPTS": "fta", "MOST FREE THROWS MADE": "ftm", "MOST 3-POINT ATTEMPTS": "fg3a", "MOST 3-POINTERS MADE": "fg3m", "MOST REBOUNDS": "reb", "MOST OFFENSIVE REBOUNDS": "oreb",
  "MOST DEFENSIVE REBOUNDS": "dreb", "MOST ASSISTS": "ast", "MOST STEALS": "stl", "MOST BLOCKED SHOTS": "blk", "MOST TURNOVERS": "tov", "MOST PERSONAL FOULS": "pf", "MOST DISQUALIFICATIONS": "dq" };
const GAME = { POINTS: "pts", "FIELD GOALS MADE": "fgm", "THREE-POINTERS MADE": "3pm", "FREE THROWS MADE": "ftm", REBOUNDS: "reb", ASSISTS: "ast", STEALS: "stl", "BLOCKED SHOTS": "blk" };
const BOX = { "3pm": "fg3m", "3pa": "fg3a" };       // a guide column -> the box score's name for it

// What is known to differ, each with its reason. Anything else that differs stops the run.
const errata = [
  { page: 29, where: "Road games won-lost", printed: "TToronto Raptors", read: "Toronto Raptors", why: "a doubled letter" },
  { page: 30, where: "By victories; By winning percentage", printed: "Johnny Kundla", read: "John Kundla", why: "the results (pp. 17-18), the By games list on the same page and the NBA Guide print John Kundla" },
];
// Where the two NBA books differ on something that is not 2026. Each is kept as the Finals guide prints it.
const booksDiffer = [
  { where: "Results, 1955 and 1956: Fort Wayne's coach", finalsGuide: "Charles Eckman", nbaGuide: "Charley Eckman", why: "one man, two spellings of his first name" },
  { where: "Most 3-pointers made, career", finalsGuide: "Derek Fisher 48", nbaGuide: "Derek Fisher 43", why: "ESPN's box scores, which lack four of his 43 Finals games, already give him 44, so 43 cannot be right; 48 is kept" },
];
G.standings.forEach((t) => t.rows.forEach((r) => { if (r.team === "TToronto Raptors") r.team = "Toronto Raptors"; }));
G.coaches.forEach((t) => t.rows.forEach((r) => { if (r.name === "Johnny Kundla") r.name = "John Kundla"; }));

// ---------------------------------------------------------------- 1. the guide against itself
const checks = {};
{
  const L = byLength(G.results);
  if (JSON.stringify(L) !== JSON.stringify(G.bySeriesLength)) bad(`by series length: counted ${JSON.stringify(L)}, printed ${JSON.stringify(G.bySeriesLength)}`);
  const S = seriesCount(G.results), tab = (t) => Object.fromEntries(G.standings.find((x) => x.title === t).rows.map((r) => [r.team, r]));
  const ser = tab("SERIES WON-LOST"), gm = tab("GAMES WON-LOST"), hm = tab("HOME GAMES WON-LOST"), rd = tab("ROAD GAMES WON-LOST");
  let n = 0;
  for (const [f, x] of Object.entries(S)) {
    if (!ser[f] || !gm[f] || !hm[f] || !rd[f]) { bad(`${f} is not in every standings table`); continue; }
    n++;
    if (ser[f].w !== x.series[0] || ser[f].l !== x.series[1]) bad(`series ${f}: counted ${x.series.join("-")}, printed ${ser[f].w}-${ser[f].l}`);
    if (gm[f].w !== x.games[0] || gm[f].l !== x.games[1]) bad(`games ${f}: counted ${x.games.join("-")}, printed ${gm[f].w}-${gm[f].l}`);
    if (hm[f].w + rd[f].w !== gm[f].w || hm[f].l + rd[f].l !== gm[f].l) bad(`${f}: home plus road is not its games`);
    for (const [name, T] of [["series", ser], ["games", gm], ["home", hm], ["road", rd]]) if (pct(T[f].w, T[f].l) !== T[f].pct) bad(`${name} ${f}: ${T[f].w}-${T[f].l} printed as ${T[f].pct}`);
    if (INACTIVE.includes(f) !== !!ser[f].inactive) bad(`${f}: active or not`);
  }
  for (const t of G.standings) { const w = t.rows.reduce((s, r) => s + r.w, 0), l = t.rows.reduce((s, r) => s + r.l, 0); if (w !== t.totals.w || l !== t.totals.l || pct(w, l) !== t.totals.pct) bad(`${t.title}: the rows add to ${w}-${l}, the totals line says ${t.totals.w}-${t.totals.l} ${t.totals.pct}`); }
  if (n !== 28 || Object.keys(ser).length !== 28) bad(`standings: ${n} franchises counted, ${Object.keys(ser).length} printed`);
  checks.standings = { franchises: n, tables: 4 };
  say(`1. The guide against itself: ${G.results.length} Finals (1947-${G.through}); by series length as counted; the series and games tables are the results counted for all ${n} franchises; home plus road is each franchise's games; every percentage and totals line is right`);
  const CL = coachLists(G.results), same = (a, b, f) => JSON.stringify(a.map(f)) === JSON.stringify(b.map(f));
  const P = (t) => G.coaches.find((x) => x.title === t).rows;
  if (!same(CL.victories, P("BY VICTORIES"), (c) => [c.name, c.w, c.l, c.pct])) bad("coaches by victories: the count from the results is not the printed list");
  if (!same(CL.pct, P("BY WINNING PERCENTAGE"), (c) => [c.name, c.w, c.l, c.pct])) bad("coaches by winning percentage: the count is not the printed list");
  if (!same(CL.games, P("BY GAMES"), (c) => [c.name, c.games])) bad("coaches by games: the count is not the printed list");
  checks.coaches = { lists: 3, rows: 30 };
  say("   the three coach lists (30 rows) are the results counted, in the printed order");
  // the career pages against each other: a player's number is the same wherever it is printed
  const seen = {}, put = (name, key, v, where) => { const k = norm(name) + "|" + key; if (k in seen && seen[k].v !== v) bad(`${name} ${key}: ${seen[k].v} (${seen[k].where}) and ${v} (${where})`); else seen[k] = { v, where }; };
  for (const r of G.career.totalPoints.rows) for (const k of ["yrs", "gp", "min", "fgm", "fga", "ftm", "fta", "pts", "ppg"]) if (r[k] != null) put(r.name, k, r[k], "p. 26");
  const AK = { GP: "gp", G: "gp", FGM: "fgm", FGA: "fga", FTM: "ftm", FTA: "fta", PTS: "pts", PPG: "ppg", "3PM": "fg3m", "3PA": "fg3a", REB: "reb", AST: "ast", BLK: "blk", STL: "stl", MIN: "min" };
  // (the games beside a blocks or steals average are the games since those were first kept, 1973-74: Abdul-Jabbar 52 of his 56)
  for (const t of G.career.averages) for (const r of t.rows) for (const [c, k] of Object.entries(AK)) if (r[c] != null && !(c === "G" && /BLOCKED|STEALS/.test(t.title))) put(r.name, k, r[c], "p. 27 " + t.title);
  for (const t of G.career.most) for (const r of t.rows) if (r.name) put(r.name, MOST[t.title], r.value, `p. ${t.page} ${t.title}`);
  checks.careerCross = Object.keys(seen).length;
  say(`   the career pages agree with each other: ${Object.keys(seen).length} player numbers, each the same wherever it is printed`);
}

// ---------------------------------------------------------------- 2. the guide against ESPN
const resOf = Object.fromEntries(G.results.map((r) => [r.year, r]));
const byDate = {}; for (const g of hist) (byDate[g.date] ??= []).push(g);
const teamOf = (espnTeam, year) => { const r = resOf[year]; return sameTeam(espnTeam.name, r.winner.team) ? r.winner.team : sameTeam(espnTeam.name, r.loser.team) ? r.loser.team : null; };
{
  // every Finals from 1951: the number of games; from 1994, the result game by game
  let games = 0, series = 0; const short = [], wrong = [];
  for (const r of G.results) {
    if (r.year < 1951) continue;
    const gs = hist.filter((g) => g.date.startsWith(String(r.year)));
    if (gs.some((g) => !teamOf(g.home, r.year) || !teamOf(g.away, r.year))) { bad(`${r.year}: ESPN has a team that is not a finalist`); continue; }
    const need = r.games[0] + r.games[1];
    if (gs.length !== need) short.push(`${r.year} (${gs.length} of ${need})`);
    const w = gs.filter((g) => teamOf(g.home.score > g.away.score ? g.home : g.away, r.year) === r.winner.team).length;
    if (gs.length === need && (w !== r.games[0] || gs.length - w !== r.games[1])) wrong.push(`${r.year} (ESPN's rows make it ${w}-${gs.length - w})`);
    if (gs.length === need && w === r.games[0]) series++;
    games += gs.length;
  }
  if (short.join() !== "2001 (1 of 5)") bad(`ESPN is short of games in: ${short.join(", ")}`);
  if (wrong.join(", ") !== "1990 (ESPN's rows make it 3-2), 1977 (ESPN's rows make it 2-4)") bad(`ESPN's rows give another result in: ${wrong.join(", ")}`);
  checks.espn = { games, series, of: G.results.filter((r) => r.year >= 1951).length, boxes: hist.filter((g) => g.players.length).length };
  say(`2. Against ESPN: ${games} Finals games on the guide's dates, 1951-2025; the result of ${series} of ${checks.espn.of} Finals is ESPN's rows counted (not 2001, where ESPN has one game of five; not 1977 and 1990, where its rows have the teams on the wrong sides); ${checks.espn.boxes} box scores, 1994-2025`);
  // the single-game lists
  const c = { rows: 0, box: 0, side: 0 }, oldSide = [];
  for (const [group, lists] of Object.entries(G.singleGame)) for (const L of Object.values(lists)) {
    const stat = GAME[L.title], cut = L.rows.at(-1)[stat];
    if (stat == null || cut == null) bad(`${group} ${L.title}: no stat or no last value`);
    if (!L.rows.every((r, i) => !i || L.rows[i - 1][stat] >= r[stat])) bad(`${group} ${L.title}: the rows are not high to low`);
    for (const r of L.rows) {
      c.rows++;
      const y = +r.date.slice(0, 4), fin = resOf[y], tag = `${group} ${L.title}: ${r.name} ${r[stat]} (${r.team} ${r.home ? "vs." : "at"} ${r.opp}, ${r.date})`;
      const two = fin && [fin.winner.team, fin.loser.team];
      if (!fin || !two.includes(r.team) || !two.includes(r.opp) || r.team === r.opp) { bad(tag + ": not that year's finalists"); continue; }
      const g = (byDate[r.date] || [])[0];
      if (!g) { if (y >= 1951 && !(y === 2001 && r.date < "2001-06-15")) bad(tag + ": ESPN has no Finals game that day"); continue; }
      const home = teamOf(g.home, y) === r.team;
      if (home !== r.home) { if (y >= ESPN_FINALS.boxesFrom) bad(tag + `: ESPN has ${g.away.name} at ${g.home.name}`); else oldSide.push(r.date); }
      else c.side++;
      if (!g.players.length) continue;
      const p = g.players.find((x) => norm(x.name) === norm(r.name));
      if (!p) { bad(tag + ": not in ESPN's box score"); continue; }
      c.box++;
      for (const col of L.cols) { const k = col.toLowerCase(), v = p[BOX[k] || k]; if (r[k] != null && v !== r[k]) bad(tag + `: ${col} printed ${r[k]}, ESPN ${v}`); }
      if (r.ot && g.periods - 4 !== r.ot) bad(tag + `: ${r.ot} overtime${r.ot > 1 ? "s" : ""} printed, ESPN has ${g.periods - 4}`);
    }
    // the reverse: nobody in ESPN's box scores stands at or above the list's last value without being on it
    if (group === "all") for (const g of hist) for (const p of g.players) { const v = p[BOX[stat] || stat]; if (v >= cut && !L.rows.some((r) => r.date === g.date && norm(r.name) === norm(p.name))) bad(`${L.title}: ${p.name} ${v} on ${g.date} is at or above the list's last value (${cut}) and not printed`); }
  }
  const old = [...new Set(oldSide)].sort();
  if (old.join() !== "1977-06-05,1986-06-05,1987-06-14") bad(`ESPN and the guide disagree on the home team before 1994 on: ${old.join(", ")}`);
  checks.singleGame = { rows: c.rows, box: c.box, lists: 24 };
  say(`   single-game lists: ${c.rows} rows on 24 lists; every row names that year's finalists and a day ESPN has a Finals game (but Games 1-4 of 2001); ${c.box} rows from 1994 on are in ESPN's box scores with every printed number the same; nobody in the box scores is at or above a list's last value without being on it`);
  say(`   who was at home: ESPN agrees on every row from 1994 on; before that it differs on ${old.length} days (${old.join(", ")}), and on those the guide is right by ESPN's own series result or the 2-3-2 format (see ESPN_FINALS in src/records/finals.js)`);
}

// box-score totals by player over the Finals ESPN has (1994-2025), for the career pages and for 2026
const KEYS = ["min", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl", "blk", "tov", "pf", "pts"];
function totals(games) {
  const o = {};
  for (const g of games) for (const p of g.players) {
    if (!p.played) continue;
    const t = (o[p.id] ??= { id: p.id, name: p.name, gp: 0, dq: 0, years: new Set(), first: g.date, ...Object.fromEntries(KEYS.map((k) => [k, 0])) });
    t.gp++; t.years.add(g.date.slice(0, 4)); if (p.pf >= 6) t.dq++; if (g.date < t.first) t.first = g.date;
    for (const k of KEYS) t[k] += p[k] || 0;
  }
  for (const t of Object.values(o)) t.yrs = t.years.size;
  return o;
}
const before = totals(hist);
{
  // a career that is whole in ESPN's box scores (the guide's games played equal the box scores') must have the guide's numbers
  const byName = {}; for (const t of Object.values(before)) byName[norm(t.name)] = t;
  const gpOf = {}; for (const r of G.career.totalPoints.rows) gpOf[norm(r.name)] = r.gp;
  for (const t of G.career.averages) for (const r of t.rows) { const g = r.GP ?? r.G; if (g != null) gpOf[norm(r.name)] = g; }
  for (const r of G.career.most.find((t) => t.title === "MOST GAMES PLAYED").rows) if (r.name) gpOf[norm(r.name)] = r.value;
  let n = 0, players = new Set(), minOff = 0; const skip = new Set();
  const cmp = (name, key, v, where) => {
    const t = byName[norm(name)];
    if (!t || gpOf[norm(name)] !== t.gp) { skip.add(name); return; }
    const have = key === "ppg" ? Number((t.pts / t.gp).toFixed(1)) : t[key];
    if (have == null) return;
    // minutes: the NBA adds up seconds and rounds once; a box score has whole minutes, so a career can be a few minutes off
    if (key === "min") { minOff = Math.max(minOff, Math.abs(have - v)); if (Math.abs(have - v) > 5) bad(`${name} minutes: printed ${v} (${where}), ESPN's box scores ${have}`); return; }
    n++; players.add(name);
    if (have !== v) bad(`${name} ${key}: printed ${v} (${where}), ESPN's box scores ${have}`);
  };
  for (const r of G.career.totalPoints.rows) for (const k of ["yrs", "gp", "min", "fgm", "fga", "ftm", "fta", "pts", "ppg"]) if (r[k] != null) cmp(r.name, k, r[k], "p. 26");
  const AK = { FGM: "fgm", FGA: "fga", FTM: "ftm", FTA: "fta", PTS: "pts", "3PM": "fg3m", "3PA": "fg3a", REB: "reb", AST: "ast", BLK: "blk", STL: "stl" };
  for (const t of G.career.averages) for (const r of t.rows) for (const [c, k] of Object.entries(AK)) if (r[c] != null) cmp(r.name, k, r[c], "p. 27");
  for (const t of G.career.most) for (const r of t.rows) if (r.name && MOST[t.title] !== "dq") cmp(r.name, MOST[t.title], r.value, `p. ${t.page} ${t.title}`);
  checks.career = { numbers: n, players: players.size, notWhole: skip.size, minutesWithin: minOff };
  say(`   career pages: ${n} printed numbers of ${players.size} players whose whole Finals career is in ESPN's box scores, every one the same; their minutes are within ${minOff} of the box scores' whole minutes (${skip.size} other players' careers reach back before 1994 or into the five games ESPN lacks)`);
}

// ---------------------------------------------------------------- 3. the 2026 Finals, added by the guide's rules
const after26 = A.results.find((r) => r.year === 2026);
if (fin26.length !== 5 || !after26) { console.error("the 2026 Finals: five games and the NBA Guide's row are needed"); process.exit(1); }
const side26 = (t) => (sameTeam(t.name, after26.winner.team) ? after26.winner.team : sameTeam(t.name, after26.loser.team) ? after26.loser.team : null);
const mvp26 = mvps.find((m) => String(m.season) === "2026");
const MON = ["", "Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const span = (a, b) => { const [, am, ad] = a.split("-").map(Number), [, bm, bd] = b.split("-").map(Number); return am === bm ? `${MON[am]} ${ad}-${bd}` : `${MON[am]} ${ad}–${MON[bm]} ${bd}`; };
const w26 = fin26.filter((g) => side26(g.home.score > g.away.score ? g.home : g.away) === after26.winner.team).length;
const row26 = { year: 2026, dates: span(fin26[0].date, fin26.at(-1).date), winner: { ...after26.winner }, loser: { ...after26.loser }, mvp: mvp26 ? { name: mvp26.player, team: city(mvp26.team) } : null, games: [w26, 5 - w26], new: true };
const results = [row26, ...G.results.map(({ page, ...r }) => r)].map((r) => ({ ...r, winnerFranchise: franchiseOf(r.winner.team, r.year), loserFranchise: franchiseOf(r.loser.team, r.year) }));
// the single-game lists
const lines26 = fin26.flatMap((g) => g.players.filter((p) => p.played).map((p) => { const home = p.side === "home", mine = home ? g.home : g.away, other = home ? g.away : g.home;
  return { id: p.id, name: p.name, team: side26(mine), home, opp: side26(other), date: g.date, ...(g.periods > 4 ? { ot: g.periods - 4 } : {}), box: p }; }));
const career = JSON.parse(zlib.gunzipSync(fs.readFileSync(D("player-logs-career.json.gz")))), cDate = career.columns.indexOf("date");
const isRookie = (id) => { const r = career.players[id]; return !!r && r.length > 0 && r.every((x) => x[cDate] >= "2025-10-01"); };
const beforeName = new Set(Object.values(before).map((t) => norm(t.name)));
const debut = {}; for (const l of lines26) if (!before[l.id] && !beforeName.has(norm(l.name)) && !(l.id in debut)) debut[l.id] = l.date;
const pool = { all: lines26, rookies: lines26.filter((l) => isRookie(l.id)), debuts: lines26.filter((l) => debut[l.id] === l.date) };
const singleGame = {}, added = [], orderNotes = [];   // orderNotes: lists whose equal values are not all in the usual order
for (const [group, lists] of Object.entries(G.singleGame)) {
  singleGame[group] = {};
  for (const L of Object.values(lists)) {
    const stat = GAME[L.title];
    const cand = pool[group].map(({ id, box, ...l }) => ({ ...l, ...Object.fromEntries(L.cols.map((c) => [c.toLowerCase(), box[BOX[c.toLowerCase()] || c.toLowerCase()]])) }));
    const tiesNewestFirst = (rows) => rows.some((r, i) => i && rows[i - 1][stat] === r[stat] && rows[i - 1].date > r.date) && !rows.some((r, i) => i && rows[i - 1][stat] === r[stat] && rows[i - 1].date < r.date);
    const newestFirst = group !== "all";
    if (L.rows.some((r, i) => i && L.rows[i - 1][stat] === r[stat]) && tiesNewestFirst(L.rows) !== newestFirst && L.rows.some((r, i) => i && L.rows[i - 1][stat] === r[stat] && (newestFirst ? L.rows[i - 1].date < r.date : L.rows[i - 1].date > r.date)))
      orderNotes.push(`${group} ${L.title}`);
    const r = addToGameList(L.rows.map(({ page, ...x }) => x), cand, stat, { newestFirst });
    singleGame[group][stat] = { title: L.title, cols: L.cols, stat, rows: r.rows };
    for (const x of r.added) added.push({ group, list: L.title, stat, ...x });
  }
}
// the standings
const delta = {};
for (const g of fin26) for (const [t, o, home] of [[g.home, g.away, true], [g.away, g.home, false]]) {
  const d = (delta[franchiseOf(side26(t), 2026)] ??= { games: [0, 0], home: [0, 0], road: [0, 0] }), won = t.score > o.score ? 0 : 1;
  d.games[won]++; d[home ? "home" : "road"][won]++;
}
delta[franchiseOf(after26.winner.team, 2026)].series = [1, 0]; delta[franchiseOf(after26.loser.team, 2026)].series = [0, 1];
const TKEY = { "SERIES WON-LOST": "series", "GAMES WON-LOST": "games", "HOME GAMES WON-LOST": "home", "ROAD GAMES WON-LOST": "road" };
const standings = G.standings.map((t) => {
  const k = TKEY[t.title];
  const rows = t.rows.map((r) => { const d = delta[r.team]?.[k]; return d ? { team: r.team, w: r.w + d[0], l: r.l + d[1], pct: pct(r.w + d[0], r.l + d[1]), was: [r.w, r.l] } : { ...r }; });
  rows.sort((a, b) => (!!a.inactive - !!b.inactive) || Number(b.pct) - Number(a.pct) || b.w - a.w || a.team.localeCompare(b.team));
  const w = rows.reduce((s, r) => s + r.w, 0), l = rows.reduce((s, r) => s + r.l, 0);
  return { key: k, title: t.title, rows, totals: { w, l, pct: pct(w, l), was: [t.totals.w, t.totals.l] } };
});
// the coaches
const CL = coachLists(results), coachesAll = coachCount(results).map((c) => ({ ...c, games: c.w + c.l, pct: pct(c.w, c.l) })).sort((a, b) => b.w - a.w || b.games - a.games || a.name.localeCompare(b.name));
const slim = (c) => ({ name: c.name, w: c.w, l: c.l, pct: c.pct, games: c.games });
const coaches = { victories: CL.victories.map(slim), pct: CL.pct.map(slim), games: CL.games.map(slim), minGames: 15, all: coachesAll.map((c) => ({ ...slim(c), series: c.series, titles: c.titles })) };
// the career lists
const t26 = totals(fin26);
const now = Object.values(t26).map((t) => { const b = before[t.id] || Object.values(before).find((x) => norm(x.name) === norm(t.name));
  const o = { id: t.id, name: t.name, yrs: (b?.yrs || 0) + 1, gp: t.gp + (b?.gp || 0), dq: t.dq + (b?.dq || 0), finals2026: Object.fromEntries(["gp", ...KEYS].map((k) => [k, t[k]])) };
  for (const k of KEYS) o[k] = t[k] + (b?.[k] || 0);
  return o; });
const careerChanges = [];
const most = G.career.most.map((t) => {
  const key = MOST[t.title];
  const r = addToCareerList(t.rows, now.map((x) => ({ name: x.name, value: x[key] })), { key: "value" });
  for (const x of [...r.changed, ...r.joined]) careerChanges.push({ list: t.title, name: x.name, value: x.value, ...(x.was != null ? { was: x.was } : { new: true }) });
  for (const x of r.tiedRows) careerChanges.push({ list: t.title, name: x.name, value: x.value, tied: true });
  return { key, title: t.title, rows: r.rows };
});
const AVG = {   // each average list: who is eligible, and the row its columns make
  "HIGHEST SCORING AVERAGE": { min: (x) => x.gp >= 10 || x.pts >= 300, row: (x) => ({ GP: x.gp, FGM: x.fgm, FTM: x.ftm, PTS: x.pts, PPG: +(x.pts / x.gp).toFixed(1) }) },
  "HIGHEST FIELD GOAL PERCENTAGE": { min: (x) => x.fgm >= 50, row: (x) => ({ FGM: x.fgm, FGA: x.fga, "FG%": +(x.fgm / x.fga).toFixed(3) }) },
  "HIGHEST 3-POINT FIELD GOAL PERCENTAGE": { min: (x) => x.fg3m >= 15, row: (x) => ({ "3PM": x.fg3m, "3PA": x.fg3a, "3P%": +(x.fg3m / x.fg3a).toFixed(3) }) },
  "HIGHEST FREE THROW PERCENTAGE": { min: (x) => x.ftm >= 40, row: (x) => ({ FTM: x.ftm, FTA: x.fta, "FT%": +(x.ftm / x.fta).toFixed(3) }) },
  "HIGHEST REBOUNDING AVERAGE": { min: (x) => x.gp >= 10, row: (x) => ({ G: x.gp, REB: x.reb, RPG: +(x.reb / x.gp).toFixed(1) }) },
  "HIGHEST ASSISTS AVERAGE": { min: (x) => x.gp >= 10, row: (x) => ({ G: x.gp, AST: x.ast, APG: +(x.ast / x.gp).toFixed(1) }) },
  "HIGHEST BLOCKED SHOTS AVERAGE": { min: (x) => x.gp >= 10, row: (x) => ({ G: x.gp, BLK: x.blk, BPG: +(x.blk / x.gp).toFixed(2) }) },
  "HIGHEST STEALS AVERAGE": { min: (x) => x.gp >= 10, row: (x) => ({ G: x.gp, STL: x.stl, SPG: +(x.stl / x.gp).toFixed(2) }) },
};
const averages = G.career.averages.map((t) => {
  const rule = AVG[t.title], key = t.cols.at(-1);
  if (!rule) { console.error(`no rule for the average list ${t.title}`); process.exit(1); }
  const r = addToCareerList(t.rows, now.filter(rule.min).map((x) => ({ name: x.name, ...rule.row(x) })), { key });
  const show = (v) => (key.endsWith("%") ? v.toFixed(3).replace(/^0/, "") : String(v));
  for (const x of [...r.changed, ...r.joined]) careerChanges.push({ list: t.title, name: x.name, value: show(x[key]), ...(x.was != null ? { was: show(x.was) } : { new: true }), detail: t.cols.slice(0, -1).map((c) => `${x[c]} ${c}`).join(", ") });
  return { title: t.title, min: t.min, cols: t.cols, rows: r.rows };
});
const ptsCut = G.career.totalPoints.rows.at(-1).pts;
if (now.some((x) => x.pts >= ptsCut || G.career.totalPoints.rows.some((r) => norm(r.name) === norm(x.name)))) { console.error("a 2026 player belongs on the total points table: its full line needs building"); process.exit(1); }
say(`3. 2026 added: New York 4, San Antonio 1 (${row26.dates}); ${lines26.length} player lines in five games; rookies in them: ${[...new Set(pool.rookies.map((l) => l.name))].join(", ") || "none"}; ${Object.keys(debut).length} players in their first Finals; ${added.length} new rows on the single-game lists; ${careerChanges.length} changes to the career lists`);
if (orderNotes.length) say(`   (equal values are not all in the usual order, as printed, in: ${orderNotes.join("; ")})`);
for (const x of added) say(`   + ${x.group} ${x.list}: ${x.name} ${x[x.stat]} (${x.team} ${x.home ? "vs." : "at"} ${x.opp}, ${x.date})`);
for (const x of careerChanges) say(`   ~ ${x.list}: ${x.name} ${x.value}${x.was != null ? ` (was ${x.was})` : x.tied ? " (lands on a tied row)" : " (new)"}`);

// ---------------------------------------------------------------- 4. against the NBA Guide 2026-27, printed after the 2026 Finals
{
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // the results, all 80 years
  const flat = (r) => [r.year, r.dates.replace(/–/g, "-").replace(/\s/g, ""), city(r.winner.team), r.winner.coach, !!r.winner.best, city(r.loser.team), r.loser.coach, !!r.loser.best, r.games.join("-")];
  const mine = Object.fromEntries(results.map((r) => [r.year, flat(r)]));
  const eck = (x) => JSON.stringify(x).replace("Charley Eckman", "Charles Eckman");
  let n = 0; for (const r of A.results) { n++; if (eck(mine[r.year]) !== eck(flat(r))) bad(`results ${r.year}: built ${JSON.stringify(mine[r.year])}, the NBA Guide ${JSON.stringify(flat(r))}`); }
  if (n !== results.length) bad(`results: ${results.length} years built, ${n} in the NBA Guide`);
  // the MVPs, 1969 on, against the NBA Guide's list of the award
  let m = 0; for (const r of results) { const a = mvps.find((x) => +x.season === r.year); if (!a !== !r.mvp) bad(`${r.year}: an MVP in one book only`); else if (a) { m++; if (norm(a.player) !== norm(r.mvp.name) || city(a.team) !== city(r.mvp.team)) bad(`${r.year} MVP: ${r.mvp.name} (${r.mvp.team}), the NBA Guide ${a.player} (${a.team})`); } }
  say(`4. Against the NBA Guide 2026-27 (printed after the 2026 Finals): all ${n} results the same, year, dates, teams, coaches, games and best-record marks (but the spelling of one coach's first name); ${m} Finals MVPs the same`);
  // the standings
  const AT = { "OVERALL SERIES RECORD": "series", "GAMES WON-LOST": "games", "HOME RECORD": "home", "ROAD RECORD": "road" };
  let rows = 0, order = [];
  for (const t of A.standings) {
    const b = standings.find((x) => x.key === AT[t.title]);
    if (!b) { bad(`standings: no table for ${t.title}`); continue; }
    const want = Object.fromEntries(t.rows.map((r) => [r.name, r]));
    for (const r of b.rows) { rows++; const w = want[r.team]; if (!w || w.w !== r.w || w.l !== r.l || w.pct !== r.pct || !!w.inactive !== !!r.inactive) bad(`standings ${b.key} ${r.team}: built ${r.w}-${r.l} ${r.pct}, the NBA Guide ${w ? `${w.w}-${w.l} ${w.pct}` : "nothing"}`); }
    if (t.totals.w !== b.totals.w || t.totals.l !== b.totals.l || t.totals.pct !== b.totals.pct) bad(`standings ${b.key} totals: built ${b.totals.w}-${b.totals.l}, the NBA Guide ${t.totals.w}-${t.totals.l}`);
    if (!same(t.rows.map((r) => r.name), b.rows.map((r) => r.team))) { order.push(b.key); b.rows.sort((x, y) => t.rows.findIndex((r) => r.name === x.team) - t.rows.findIndex((r) => r.name === y.team)); }
  }
  checks.afterStandings = { rows, order };
  say(`   standings: all ${rows} rows of the four tables and their totals are the guide's plus the five games of 2026${order.length ? `; the order of equal percentages is the NBA Guide's in: ${order.join(", ")}` : ", in the same order"}`);
  // the coaches
  const AC = { "BY VICTORIES": ["victories", (c) => [norm(c.name), c.w, c.l, c.pct]], "BY WINNING PERCENTAGE": ["pct", (c) => [norm(c.name), c.w, c.l, c.pct]], "BY GAMES": ["games", (c) => [norm(c.name), c.games]] };
  for (const t of A.coaches) { const [k, f] = AC[t.title]; if (!same(t.rows.map(f), coaches[k].map(f))) bad(`coaches ${k}: built ${JSON.stringify(coaches[k].map(f))}, the NBA Guide ${JSON.stringify(t.rows.map(f))}`); }
  say("   coaches: the three lists counted through 2026 are the NBA Guide's, row for row");
  // the single-game lists for all players
  const BK = { pts: "pts", fgm: "fgm", ftm: "ftm", "3pm": "fg3m", reb: "reb", ast: "ast", stl: "stl", blk: "blk" };
  let g = 0;
  for (const [stat, L] of Object.entries(singleGame.all)) {
    const B = bestsAfter[BK[stat]], cut = Math.max(L.rows.at(-1)[stat], B.floor);
    const key = (name, date, v, home, team, detail) => [norm(name), date, v, home, city(team), ...detail].join("|");
    const a = B.games.filter((x) => x.value >= cut).map((x) => key(x.player, iso(x.date), x.value, x.home, x.team, x.detail)).sort();
    const b = L.rows.filter((r) => r[stat] >= cut).map((r) => key(r.name, r.date, r[stat], r.home, r.team, L.cols.map((c) => r[c.toLowerCase()]))).sort();
    g += b.length;
    for (const x of a) if (!b.includes(x)) bad(`single game ${stat}: the NBA Guide has ${x}, not built`);
    for (const x of b) if (!a.includes(x)) bad(`single game ${stat}: built ${x}, not in the NBA Guide`);
    L.afterFloor = B.floor;
  }
  checks.afterSingleGame = g;
  say(`   single-game lists, all players: ${g} rows at or above both books' last values are the same in both, player, day, home or road and every number, the 2026 rows included`);
  // the career "most" lists
  const CK = { yrs: "seasons" }; let c = 0;
  for (const t of most) {
    const B = careersAfter[CK[t.key] || t.key];
    if (!B) { bad(`career ${t.key}: not in the NBA Guide's lists`); continue; }
    const a = B.map((r) => [/tied/i.test(r.name) ? "tied" : norm(r.name), t.key === "fg3m" && r.name === "Derek Fisher" && r.value === 43 ? 48 : r.value]), b = t.rows.map((r) => [r.tied ? "tied" : norm(r.name), r.value]);
    c += b.length;
    if (!same(a.map(String).sort(), b.map(String).sort())) bad(`career ${t.title}: built ${JSON.stringify(b)}, the NBA Guide ${JSON.stringify(a)}`);
  }
  checks.afterCareer = c;
  say(`   career lists: ${c} rows of the 19 "most" lists are the NBA Guide's, but Derek Fisher's three-pointers (48 here, 43 there)`);
  // the averages and percentages: the NBA Guide keeps ten rows, so everything at or above its last value must be the same
  let v = 0;
  for (const t of averages) {
    const B = A.averages.find((x) => x.title === t.title);
    if (!B) { bad(`averages: ${t.title} is not in the NBA Guide`); continue; }
    const key = t.cols.at(-1), cut = B.rows.at(-1).values.at(-1);
    const a = B.rows.map((r) => [norm(r.name), ...r.values]), b = t.rows.filter((r) => r[key] >= cut).map((r) => [norm(r.name), ...t.cols.map((k) => r[k])]);
    v += a.length;
    if (!same(a, b)) bad(`averages ${t.title}: built ${JSON.stringify(b)}, the NBA Guide ${JSON.stringify(a)}`);
  }
  checks.afterAverages = v;
  say(`   averages and percentages: the ${v} rows of the NBA Guide's eight lists are the built lists down to its last value (it keeps ten rows; a list here keeps the Finals guide's last value)`);
  say(`   the total points table (p. 26), the rookie lists and the debut lists are in the Finals guide only: nothing printed after 2026 checks their 2026 rows`);
}

// ---------------------------------------------------------------- 5. what 2026 changed, and the file
const changed = [];
{
  const L = byLength(results), L0 = G.bySeriesLength, n = row26.games[0] + row26.games[1];
  changed.push(`${row26.winner.team} ${row26.games[0]}, ${row26.loser.team} ${row26.games[1]} (${row26.dates}). Coaches: ${row26.winner.coach} and ${row26.loser.coach}. Finals MVP: ${row26.mvp ? row26.mvp.name : "not known"}.`);
  changed.push(`${L[n]} Finals have gone ${n} games (${L0[n]} before).`);
  const hw = fin26.filter((g) => g.home.score > g.away.score).length, H = standings.find((t) => t.key === "home").totals;
  changed.push(`The home team won ${hw} of the ${fin26.length} games; all-time, home teams are ${H.w}-${H.l} (${H.was[0]}-${H.was[1]} before).`);
  for (const f of [franchiseOf(row26.winner.team, 2026), franchiseOf(row26.loser.team, 2026)]) {
    const g = (k) => standings.find((t) => t.key === k).rows.find((r) => r.team === f), x = (r) => `${r.w}-${r.l} (was ${r.was[0]}-${r.was[1]})`;
    changed.push(`${f}: series ${x(g("series"))}, games ${x(g("games"))}, home ${x(g("home"))}, road ${x(g("road"))}.`);
  }
  for (const c of [row26.winner.coach, row26.loser.coach]) { const a = coaches.all.find((x) => x.name === c); changed.push(`${c}: ${a.w}-${a.l} in Finals games, ${a.series} Finals, ${a.titles} won.`); }
  const day = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  for (const x of added) changed.push(`${x.group === "all" ? "Single-game list" : x.group === "rookies" ? "Rookie list" : "Finals-debut list"}, ${x.list.toLowerCase()}: ${x.name}, ${x[x.stat]} (${x.team} ${x.home ? "vs." : "at"} ${x.opp}, ${day(x.date)}).`);
  for (const x of careerChanges) changed.push(`Career list, ${x.list.toLowerCase()}: ${x.name}, ${x.value}${x.detail ? ` (${x.detail})` : ""}${x.was != null ? ` (was ${x.was})` : x.tied ? " (on a tied row)" : " (new to the list)"}.`);
}
if (problems.length) { console.error(`\n${problems.length} difference(s) not accounted for: stopping`); process.exit(1); }
const out = {
  source: "NBA 2026 Finals Guide pp. 17-30 (through 2025), with the 2026 Finals added from ESPN's box scores by the guide's own rules and checked against the NBA Guide 2026-27 (tools/postseason/build-finals.mjs)",
  through: 2026, results, bySeriesLength: byLength(results), singleGame,
  career: { totalPoints: { rows: G.career.totalPoints.rows }, averages, most },
  standings, coaches, changed, errata, booksDiffer, espn: ESPN_FINALS, checks,
  rookies2026: [...new Set(pool.rookies.map((l) => l.name))], debuts2026: Object.keys(debut).length,
  finals2026: now.map((x) => ({ name: x.name, ...x.finals2026 })).sort((a, b) => b.pts - a.pts),
};
if (outFile) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log(`\nwrote ${outFile} (${fs.statSync(outFile).size} bytes)`); }
console.log("\nWhat 2026 changed:"); for (const c of changed) console.log("  " + c);

