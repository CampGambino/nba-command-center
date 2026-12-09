#!/usr/bin/env node
/**
 * The playoff history tables through 2026 (0.305.0): the 2026 Playoff Guide's "Playoff history" pages (pp. 37-49,
 * through the 2025 playoffs) checked against themselves and against box scores, then the 2026 playoffs added by the
 * guide's own rules and the result checked against the NBA Guide 2026-27, which was printed after them.
 *
 *   node tools/postseason/build-playoffs.mjs <ESPN pull of the 2026 postseason> <folder of NBA.com quarter box scores> \
 *        [<ESPN pull of the 1994-96 rows' days>] --out src/data/nba-playoffs.json
 *
 * The ESPN pulls are tools/postseason/pull-espn.mjs runs (games.json). The quarter box scores are
 * tools/quarters/build-quarters.mjs's quarters-<season>.json.gz (NBA.com's play-by-play, kept on the PC in
 * data/quarters): every playoff game from 1997 through 2026, each player's line by period. Reads from src/data:
 * nba-playoffs-guide-2026.json (parse-playoffs.py), nba-playoffs-nbaguide-2026-27.json (parse-playoffs-after.py),
 * nba-postseason-careers-2026-27.json and nba-single-game-bests-2026-27.json (the NBA Guide's playoff "most" lists and
 * single-game bests) and nba-coach-seasons-2026-27.json (who coached each team in 2025-26). Prints every check; a
 * difference that is not written down below (errata, booksDiffer, KNOWN) stops the run.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { norm, pct, addToGameList, addToCareerList } from "../../src/records/finals.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2), opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const pos = args.filter((a, i) => !a.startsWith("--") && !(i && args[i - 1].startsWith("--")));
const outFile = opt("--out");
const D = (f) => path.join(root, "src", "data", f), J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const G = J(D("nba-playoffs-guide-2026.json")), A = J(D("nba-playoffs-nbaguide-2026-27.json"));
const post26 = J(path.join(pos[0], "games.json")).games.filter((g) => g.type === "playoffs").sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const careersAfter = J(D("nba-postseason-careers-2026-27.json")).careers.playoffs, bestsAfter = J(D("nba-single-game-bests-2026-27.json")).Playoffs;
const coachSeasons = J(D("nba-coach-seasons-2026-27.json")).coaches;
const early = pos[2] ? J(path.join(pos[2], "games.json")).games : [];

const report = [], problems = [];
const say = (s) => { report.push(s); console.log(s); };
const bad = (s) => { problems.push(s); console.log("  DIFFERS: " + s); };
const MON = ["", "Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12, "Jan.": 1, "Feb.": 2, "Aug.": 8, "Sept.": 9, "Oct.": 10, "Nov.": 11, "Dec.": 12 };
const iso = (s) => { const m = /^([A-Z][a-z]+\.?) (\d+), (\d{4})$/.exec(s); return m && MONTHS[m[1]] ? `${m[3]}-${String(MONTHS[m[1]]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}` : null; };
const city = (t) => String(t).replace(/^LA /, "L.A. ").replace(/^Ft\. /, "Fort ");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const p3 = (m, a) => (a ? Number((m / a).toFixed(3)) : 0);
// the guide's "most" lists by the number they rank, and its single-game lists by theirs
const MOST = { "MOST YEARS PLAYED": "yrs", "MOST GAMES PLAYED": "gp", "MOST MINUTES PLAYED": "min", "MOST POINTS": "pts", "MOST FIELD GOAL ATTEMPTS": "fga", "MOST FIELD GOALS MADE": "fgm",
  "MOST FREE THROW ATTEMPTS": "fta", "MOST FREE THROWS MADE": "ftm", "MOST 3-POINT ATTEMPTS": "fg3a", "MOST 3-POINTERS MADE": "fg3m", "MOST REBOUNDS": "reb", "MOST OFFENSIVE REBOUNDS": "oreb",
  "MOST DEFENSIVE REBOUNDS": "dreb", "MOST ASSISTS": "ast", "MOST STEALS": "stl", "MOST BLOCKED SHOTS": "blk", "MOST TURNOVERS": "tov", "MOST PERSONAL FOULS": "pf", "MOST DISQUALIFICATIONS": "dq" };
const GAME = { POINTS: "pts", "FIELD GOALS MADE": "fgm", "THREE-POINTERS MADE": "3pm", "FREE THROWS MADE": "ftm", REBOUNDS: "reb", ASSISTS: "ast", STEALS: "stl", "BLOCKED SHOTS": "blk" };
const BOX = { "3pm": "fg3m", "3pa": "fg3a" };       // a guide column -> the box score's name for it
const AVG = { "HIGHEST SCORING AVERAGE": ["pts", "PPG"], "HIGHEST REBOUNDING AVERAGE": ["reb", "RPG"], "HIGHEST ASSISTS AVERAGE": ["ast", "APG"], "HIGHEST BLOCKED SHOTS AVERAGE": ["blk", "BPG"], "HIGHEST STEALS AVERAGE": ["stl", "SPG"],
  "HIGHEST FIELD GOAL PERCENTAGE": ["fgm", "FG%", "fga"], "HIGHEST 3-POINT FIELD GOAL PERCENTAGE": ["fg3m", "3P%", "fg3a"], "HIGHEST FREE THROW PERCENTAGE": ["ftm", "FT%", "fta"] };
// a guide's column label -> the career number it is
const COL = { GP: "gp", G: "gp", FGM: "fgm", FGA: "fga", FTM: "ftm", FTA: "fta", PTS: "pts", REB: "reb", AST: "ast", BLK: "blk", STL: "stl", "3PM": "fg3m", "3PA": "fg3a" };

// What is known to differ, each with its reason. Anything else that differs stops the run.
const errata = [
  { page: 46, where: "Most free throw attempts", printed: "Kareem Abdul-Jabar", read: "Kareem Abdul-Jabbar", why: "a dropped letter (the other lists on pp. 44-46 spell it Abdul-Jabbar)" },
  { page: 46, where: "Most assists", printed: "CHRIS PAUL", read: "Chris Paul", why: "set in capitals on this line only" },
];
const booksDiffer = [];
errata.push({ page: 44, where: "Total points", printed: "Shaquille O’Neal, 18 years", read: "17", why: "p. 45's most years played and the NBA Guide's career scoring (p. 174) both give 17" });
const KNOWN = [];
// First in NBA.com's files after 1996-97, yet not a rookie: a veteran who missed all of 1996-97.
const NOT_ROOKIE = { "Chuck Person": "the guide's own rookie points list has him in 1987 (Indiana vs. Atlanta, May 1, 1987); he played no game in 1996-97, so NBA.com's files first have him in 1997-98" };
G.career.totalPoints.rows.forEach((r) => { if (r.name === "Shaquille O’Neal" && r.yrs === 18) r.yrs = 17; });
G.career.most.forEach((t) => t.rows.forEach((r) => { if (r.name === "Kareem Abdul-Jabar") r.name = "Kareem Abdul-Jabbar"; if (r.printed) delete r.printed; }));

// ---------------------------------------------------------------- the box scores: NBA.com's quarters, 1997-2026 playoffs
// One line a player a game: his periods summed. A stat that does not add up to NBA.com's own line for him is left out of
// that line (build-quarters.mjs marks it `off`). firstSeason: the first season he is in the files at all (regular season
// or playoffs); for anyone first seen after 1996-97 that is his rookie season.
const CITY = { Atlanta: ["ATL"], Boston: ["BOS"], Brooklyn: ["BKN"], "New Jersey": ["NJN"], Charlotte: ["CHA", "CHH"], Chicago: ["CHI"], Cleveland: ["CLE"], Dallas: ["DAL"], Denver: ["DEN"],
  Detroit: ["DET"], "Golden State": ["GSW"], Houston: ["HOU"], Indiana: ["IND"], "L.A. Clippers": ["LAC"], "L.A. Lakers": ["LAL"], Memphis: ["MEM"], Miami: ["MIA"], Milwaukee: ["MIL"],
  Minnesota: ["MIN"], "New Orleans": ["NOH", "NOP", "NOK"], "New York": ["NYK"], "Oklahoma City": ["OKC"], Orlando: ["ORL"], Philadelphia: ["PHI"], Phoenix: ["PHX"], Portland: ["POR"],
  Sacramento: ["SAC"], "San Antonio": ["SAS"], Seattle: ["SEA"], Toronto: ["TOR"], Utah: ["UTA"], Washington: ["WAS"], Vancouver: ["VAN"] };
const nba = { lines: [], firstSeason: {}, lastSeason: {}, firstPo: {}, names: {}, teamPo: {} };
{
  const qdir = pos[1];
  for (const f of fs.readdirSync(qdir).filter((x) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(x)).sort()) {
    const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(qdir, f))));
    const ci = Object.fromEntries(Q.cols.map((c, i) => [c, i]));
    const games = Object.entries(Q.games).sort((a, b) => a[1].d.localeCompare(b[1].d));
    for (const [, g] of games) if (g.type === "po") {
      const h = g.score.reduce((s, x) => s + x[0], 0), a = g.score.reduce((s, x) => s + x[1], 0);
      for (const [t, won] of [[g.home, h > a], [g.away, a > h]]) { const r = (nba.teamPo[`${Q.season}|${t}`] ??= [0, 0]); r[won ? 0 : 1]++; }
    }
    for (const [gid, g] of games) for (const [pid, P] of Object.entries(g.p)) {
      nba.names[pid] = Q.names[pid];
      nba.firstSeason[pid] ??= Q.season; nba.lastSeason[pid] = Q.season;
      if (g.type !== "po") continue;
      const line = { pid, name: Q.names[pid], team: P.t, home: P.t === g.home, opp: P.t === g.home ? g.away : g.home, date: g.d.slice(0, 10), season: Q.season, gid, off: P.off || [] };
      for (const c of Q.cols.slice(1)) line[c] = P.q.reduce((s, x) => s + x[ci[c]], 0);
      line.dreb = line.reb - line.oreb;
      nba.lines.push(line);
      nba.firstPo[pid] ??= line.date;
    }
  }
}
const byNameDate = new Map(); for (const l of nba.lines) byNameDate.set(`${norm(l.name)}|${l.date}`, l);
const nbaFrom = "1996-97", nbaPoFrom = "1997-04-01";

// ---------------------------------------------------------------- 1. the guide against itself
const checks = {};
{
  let n = 0, sortErr = 0;
  const seen = new Map();
  for (const [group, lists] of Object.entries(G.singleGame)) for (const L of Object.values(lists)) {
    const stat = GAME[L.title];
    if (!stat || !L.cols.map((c) => c.toLowerCase()).includes(stat)) bad(`single game ${group} ${L.title}: the list's own number is not among its columns (${L.cols})`);
    L.rows.forEach((r, i) => {
      n++;
      if (i && L.rows[i - 1][stat] < r[stat]) { sortErr++; bad(`single game ${group} ${L.title}: ${r.name} (${r[stat]}) below a smaller number`); }
      if (stat === "pts") { const three = r.pts - 2 * r.fgm - r.ftm; if (three < 0 || three > r.fgm) bad(`single game ${group} points: ${r.name} ${r.date}: ${r.fgm} FG and ${r.ftm} FT cannot make ${r.pts}`); }
      for (const [m, a] of [["fgm", "fga"], ["3pm", "3pa"], ["ftm", "fta"]]) if (r[m] != null && r[a] != null && r[a] < r[m]) bad(`single game ${group} ${L.title}: ${r.name} ${r.date}: ${r[m]} made of ${r[a]}`);
      const k = `${norm(r.name)}|${r.date}`, prev = seen.get(k);
      if (prev) for (const c of L.cols.map((x) => x.toLowerCase())) if (prev[c] != null && prev[c] !== r[c]) bad(`single game: ${r.name} ${r.date} has ${c} ${prev[c]} in one list and ${r[c]} in another`);
      seen.set(k, { ...(prev || {}), ...Object.fromEntries(L.cols.map((x) => [x.toLowerCase(), r[x.toLowerCase()]])), team: r.team, home: r.home, opp: r.opp });
      if (prev && (prev.team !== r.team || prev.home !== r.home || prev.opp !== r.opp)) bad(`single game: ${r.name} ${r.date} is set as two different games`);
    });
  }
  checks.selfSingleGame = { rows: n, games: seen.size };
  say(`1. The guide against itself: ${n} single-game rows (${seen.size} games): every list in order, every points line possible from its field goals and free throws, every game the same wherever it is printed`);
  // career numbers: every player's number the same wherever it is printed
  const P = {};
  const put = (name, key, v, where) => { if (v == null) return; const p = (P[norm(name)] ??= { name, v: {} }); const x = p.v[key]; if (x && x.v !== v) bad(`career ${name} ${key}: ${x.v} (${x.where}) and ${v} (${where})`); else p.v[key] ??= { v, where }; };
  for (const r of G.career.totalPoints.rows) {
    for (const k of ["yrs", "gp", "min", "fgm", "fga", "ftm", "fta", "pts"]) put(r.name, k, r[k], "p. 44");
    if (p3(r.fgm, r.fga) !== r.fgPct) bad(`total points ${r.name}: FG% ${r.fgPct}, ${r.fgm}/${r.fga} is ${p3(r.fgm, r.fga)}`);
    if (p3(r.ftm, r.fta) !== r.ftPct) bad(`total points ${r.name}: FT% ${r.ftPct}, ${r.ftm}/${r.fta} is ${p3(r.ftm, r.fta)}`);
    if (r1(r.pts / r.gp) !== r.ppg) bad(`total points ${r.name}: PPG ${r.ppg}, ${r.pts}/${r.gp} is ${r1(r.pts / r.gp)}`);
  }
  for (const t of G.career.averages) {
    const [num, key, den] = AVG[t.title] || [];
    if (!num) { bad(`averages: ${t.title} not known`); continue; }
    t.key = key;
    for (const r of t.rows) {
      // a blocks or steals average counts the games since 1973-74, when those were first kept (Kareem Abdul-Jabbar: 237 games, 196 with blocks)
      for (const c of t.cols) if (COL[c]) put(r.name, c === "G" && (key === "BPG" || key === "SPG") ? `gp_${key}` : COL[c], r[c], `p. 45 ${t.title.toLowerCase()}`);
      const want = den ? p3(r[t.cols[0]], r[t.cols[1]]) : (key === "BPG" || key === "SPG" ? r2 : r1)(r[t.cols[t.cols.length - 2]] / r[t.cols[0]]);
      if (want !== r[key]) bad(`averages ${t.title}: ${r.name} ${r[key]}, counted ${want}`);
    }
    if (t.rows.some((r, i) => i && t.rows[i - 1][key] < r[key])) bad(`averages ${t.title}: not in order`);
  }
  for (const t of G.career.most) {
    t.key = MOST[t.title];
    if (!t.key) { bad(`most: ${t.title} not known`); continue; }
    for (const r of t.rows) if (r.name) put(r.name, t.key, r.value, `p. ${t.page} ${t.title.toLowerCase()}`);
    if (t.rows.some((r, i) => i && t.rows[i - 1].value < r.value)) bad(`most ${t.title}: not in order`);
  }
  const multi = Object.values(P).reduce((s, p) => s + Object.keys(p.v).length, 0);
  checks.selfCareer = { players: Object.keys(P).length, numbers: multi };
  say(`   career: ${Object.keys(P).length} players, ${multi} numbers, each the same wherever pp. 44-46 print it; every percentage and average is its own made and tried, or total and games`);
  G._careerByName = P;
  // the standings: home plus road is the whole, each table's totals balance
  const T = Object.fromEntries(G.standings.map((t) => [t.title, t]));
  const rows = (t) => Object.fromEntries(t.rows.map((r) => [norm(r.team), r]));
  const all = rows(T["GAMES WON-LOST"]), home = rows(T["HOME GAMES WON-LOST"]), road = rows(T["ROAD GAMES WON-LOST"]);
  for (const [k, r] of Object.entries(all)) {
    const h = home[k], o = road[k];
    if (!h || !o) { bad(`standings: ${r.team} not in both the home and the road tables`); continue; }
    if (h.w + o.w !== r.w || h.l + o.l !== r.l) bad(`standings ${r.team}: home ${h.w}-${h.l} and road ${o.w}-${o.l} do not make ${r.w}-${r.l}`);
  }
  for (const t of G.standings) {
    for (const r of t.rows) if (pct(r.w, r.l) !== r.pct) bad(`standings ${t.title} ${r.team}: ${r.pct}, counted ${pct(r.w, r.l)}`);
    const w = t.rows.reduce((s, r) => s + r.w, 0), l = t.rows.reduce((s, r) => s + r.l, 0);
    if (w !== t.totals.w || l !== t.totals.l) bad(`standings ${t.title}: rows add to ${w}-${l}, totals ${t.totals.w}-${t.totals.l}`);
  }
  if (T["GAMES WON-LOST"].totals.w !== T["GAMES WON-LOST"].totals.l || T["SERIES WON-LOST"].totals.w !== T["SERIES WON-LOST"].totals.l) bad("standings: games or series won and lost are not equal");
  if (T["HOME GAMES WON-LOST"].totals.w !== T["ROAD GAMES WON-LOST"].totals.l) bad("standings: home wins are not road losses");
  checks.selfStandings = { teams: Object.keys(all).length, games: T["GAMES WON-LOST"].totals.w, series: T["SERIES WON-LOST"].totals.w };
  say(`   standings: ${Object.keys(all).length} franchises; every team's home and road records make its record; ${T["GAMES WON-LOST"].totals.w} games and ${T["SERIES WON-LOST"].totals.w} series won and lost; home wins are road losses (${T["HOME GAMES WON-LOST"].totals.w})`);
  // the coaches: three lists, one record a coach
  const C = {};
  for (const t of G.coaches) for (const r of t.rows) {
    const c = (C[norm(r.name)] ??= { name: r.name });
    for (const k of ["w", "l", "pct", "games"]) if (r[k] != null) { if (c[k] != null && c[k] !== r[k]) bad(`coaches ${r.name}: ${k} ${c[k]} and ${r[k]}`); c[k] = r[k]; }
  }
  for (const c of Object.values(C)) {
    if (c.w != null && c.pct != null && pct(c.w, c.l) !== c.pct) bad(`coaches ${c.name}: ${c.pct}, counted ${pct(c.w, c.l)}`);
    if (c.w != null && c.games != null && c.w + c.l !== c.games) bad(`coaches ${c.name}: ${c.w}-${c.l} is not ${c.games} games`);
  }
  checks.selfCoaches = Object.keys(C).length;
  say(`   coaches: ${Object.keys(C).length} coaches on the three lists, each with one record wherever printed, every percentage its record, every games count its wins and losses`);
}

// ---------------------------------------------------------------- 2. against box scores
{
  const sgRows = [];
  for (const [group, lists] of Object.entries(G.singleGame)) for (const L of Object.values(lists)) for (const r of L.rows) sgRows.push({ group, L, r });
  let agree = 0, notIn = 0, early94 = 0;
  const checked = new Set(), missing = [];
  for (const { group, L, r } of sgRows) {
    const k = `${norm(r.name)}|${r.date}`;
    let line = byNameDate.get(k), from = "NBA.com";
    if (!line && r.date < nbaPoFrom) {
      const e = early.find((g) => g.date === r.date && g.players.some((p) => norm(p.name) === norm(r.name)));
      if (e) { const p = e.players.find((x) => norm(x.name) === norm(r.name)); line = { ...p, off: [] }; from = "ESPN"; }
    }
    if (!line) { if (r.date >= "1994-04-01") { notIn++; missing.push(`${group} ${L.title}: ${r.name} ${r.date}`); } continue; }
    if (from === "ESPN") early94++;
    if (from === "NBA.com" && !(CITY[r.team] || []).includes(line.team)) bad(`box ${group} ${L.title}: ${r.name} ${r.date}: the guide's ${r.team}, NBA.com's ${line.team}`);
    if (from === "ESPN" && (line.side === "home") !== r.home) bad(`box ${group} ${L.title}: ${r.name} ${r.date}: the guide has him ${r.home ? "at home" : "on the road"}, ESPN not`);
    if (from === "NBA.com" && line.home !== r.home) bad(`box ${group} ${L.title}: ${r.name} ${r.date}: the guide has him ${r.home ? "at home" : "on the road"}`);
    for (const c of L.cols.map((x) => x.toLowerCase())) {
      const b = BOX[c] || c;
      if (line.off.includes(b)) continue;
      if (line[b] !== r[c]) bad(`box ${group} ${L.title}: ${r.name} ${r.date} ${c}: the guide ${r[c]}, ${from} ${line[b]}`);
    }
    agree++; checked.add(k);
  }
  checks.boxRows = { agree, espn1994to1996: early94, notFound: notIn };
  say(`2. Against box scores: ${agree} single-game rows from 1994 on are NBA.com's play-by-play (1997-2025) or ESPN's box score (1994-96, ${early94} rows) in every number${notIn ? `; ${notIn} not found: ${missing.join("; ")}` : ""}`);
  // and the other way: nobody at or above a list's last value is missing from it
  const rookie = (l) => nba.firstSeason[l.pid] === l.season && l.season > nbaFrom && !NOT_ROOKIE[l.name];
  const debut = (l) => nba.firstPo[l.pid] === l.date && nba.firstSeason[l.pid] > nbaFrom;
  let looked = 0;
  for (const [group, lists] of Object.entries(G.singleGame)) for (const L of Object.values(lists)) {
    const stat = GAME[L.title], b = BOX[stat] || stat, cut = L.rows.at(-1)[stat];
    const on = new Set(L.rows.map((r) => `${norm(r.name)}|${r.date}`));
    const pool = nba.lines.filter((l) => l.season <= "2024-25" && (group === "all" || (group === "rookies" ? rookie(l) : debut(l))) && !l.off.includes(b) && l[b] >= cut);
    looked++;
    for (const l of pool) if (!on.has(`${norm(l.name)}|${l.date}`)) bad(`box ${group} ${L.title}: ${l.name} ${l.date} has ${l[b]} (the list stops at ${cut}) and is not on it`);
  }
  say(`   and the other way: no player-game in NBA.com's play-by-play of 1997-2025 is at or above a list's last value without being on it (${looked} lists; for rookies and debuts, players who came into the league from 1997-98 on)`);
  // career numbers of players whose whole playoff career is in NBA.com's files
  const P = G._careerByName, T = {}, gp = {};
  for (const l of nba.lines) if (l.season <= "2024-25") {
    const t = (T[norm(l.name)] ??= { pid: l.pid, off: 0 });
    gp[norm(l.name)] = (gp[norm(l.name)] || 0) + 1;
    for (const k of ["pts", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov"]) { if (l.off.includes(k) || (k === "dreb" && (l.off.includes("reb") || l.off.includes("oreb")))) t[`off_${k}`] = true; t[k] = (t[k] || 0) + l[k]; }
  }
  let cmp = 0, same0 = 0, players = 0; const diff = [];
  for (const [k, p] of Object.entries(P)) {
    const t = T[k]; if (!t || nba.firstSeason[t.pid] <= nbaFrom) continue;
    players++;
    for (const [key, { v, where }] of Object.entries(p.v)) {
      if (!(key in t)) continue;
      cmp++;
      if (t[key] === v) same0++;
      else diff.push(`${p.name} ${key}: ${where} ${v}, NBA.com ${t[key]}${t[`off_${key}`] ? " (a game of his does not add up there)" : ""}`);
    }
  }
  checks.boxCareer = { players, numbers: cmp, same: same0, differ: diff };
  say(`   career numbers of the ${players} players on pp. 44-46 who came into the league from 1997-98 on: ${same0} of ${cmp} are NBA.com's play-by-play added up${diff.length ? `; ${diff.length} differ: ${diff.join("; ")}` : ""}`);
}

// ---------------------------------------------------------------- 3. 2026 added by the guide's rules
const ESPN_NBA = {};          // ESPN player id -> NBA.com person id, by name and team on the same day
const lines26 = [];
const tri = { "Los Angeles Lakers": "LAL", "LA Clippers": "LAC" };
{
  const n26 = nba.lines.filter((l) => l.season === "2025-26");
  let pairs = 0;
  const diffs = [];
  for (const g of post26) for (const p of g.players.filter((x) => x.played)) {
    const home = p.side === "home", mine = home ? g.home : g.away, other = home ? g.away : g.home;
    const l = n26.find((x) => x.date === g.date && norm(x.name) === norm(p.name));
    if (l) { ESPN_NBA[p.id] = l.pid; pairs++; for (const k of ["pts", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "reb", "ast", "stl", "blk"]) if (!l.off.includes(k) && l[k] !== p[k]) diffs.push(`${p.name} ${g.date} ${k}: ESPN ${p[k]}, NBA.com ${l[k]}`); }
    lines26.push({ id: p.id, name: p.name, team: mine.name, tri: mine.abbr, home, opp: other.name, date: g.date, ...(g.periods > 4 ? { ot: g.periods - 4 } : {}), box: p });
  }
  const unmatched = lines26.filter((l) => !ESPN_NBA[l.id] && (l.box.pts || l.box.reb || l.box.ast || l.box.fga || l.box.fta)).map((l) => `${l.name} ${l.date}`);
  checks.lines2026 = { games: post26.length, lines: lines26.length, matched: pairs, differ: diffs, unmatched };
  say(`3. 2026: ${post26.length} playoff games, ${lines26.length} player lines (ESPN); ${pairs} matched to NBA.com's play-by-play by name and day${diffs.length ? `; ${diffs.length} numbers differ: ${diffs.slice(0, 12).join("; ")}` : ", every number the same"}${unmatched.length ? `; not matched: ${unmatched.join(", ")}` : ""}`);
  if (diffs.length > 12) bad(`2026 lines: ${diffs.length} numbers differ between ESPN and NBA.com`);
}
const nbaPid = (l) => ESPN_NBA[l.id] || null;
const rookie26 = (l) => { const p = nbaPid(l); return p ? nba.firstSeason[p] === "2025-26" : false; };
const debut26 = {}; for (const l of lines26) { const p = nbaPid(l); if (p && nba.firstPo[p] >= "2026-01-01" && !(l.id in debut26)) debut26[l.id] = l.date; }
const pool = { all: lines26, rookies: lines26.filter(rookie26), debuts: lines26.filter((l) => debut26[l.id] === l.date) };
const CITYOF = { "Los Angeles Lakers": "L.A. Lakers", "LA Clippers": "L.A. Clippers", "Portland Trail Blazers": "Portland" };
const cityOf = (team) => CITYOF[team] || team.replace(/ (\w+|Trail Blazers|76ers)$/, "");
const singleGame = {}, added = [];
for (const [group, lists] of Object.entries(G.singleGame)) {
  singleGame[group] = {};
  for (const L of Object.values(lists)) {
    const stat = GAME[L.title];
    const cand = pool[group].map(({ id, box, tri: _t, ...l }) => ({ ...l, team: cityOf(l.team), opp: cityOf(l.opp), ...Object.fromEntries(L.cols.map((c) => [c.toLowerCase(), box[BOX[c.toLowerCase()] || c.toLowerCase()]])) }));
    const { rows, added: a } = addToGameList(L.rows.map(({ page, ...r }) => r), cand, stat, { newestFirst: group !== "all" });
    singleGame[group][stat] = { title: L.title, cols: L.cols, rows };
    for (const x of a) added.push({ group, list: L.title, stat, ...x });
  }
}
// career totals, 2026: from ESPN's box scores (minutes are ESPN's whole minutes, added up)
const t26 = {};
for (const l of lines26) {
  const t = (t26[norm(l.name)] ??= { name: l.name, id: l.id, gp: 0, min: 0, pts: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg3m: 0, fg3a: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, dq: 0 });
  t.gp++; for (const k of ["min", "pts", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"]) t[k] += l.box[k] || 0;
  if ((l.box.pf || 0) >= 6) t.dq++;
}
for (const t of Object.values(t26)) t.yrs = 1;
// a player's career before 2026 where the guide does not print it: NBA.com's play-by-play (careers from 1996-97 on)
const before26 = {};
for (const l of nba.lines) if (l.season <= "2024-25") {
  const t = (before26[norm(l.name)] ??= { gp: 0, seasons: new Set(), pts: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg3m: 0, fg3a: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0 });
  t.gp++; t.seasons.add(l.season);
  for (const k of ["pts", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov"]) t[k] += l[k];
}
// Minutes: ESPN gives whole minutes, so a 2026 total can be off by up to half a minute a game. Where the NBA Guide's
// career scoring (p. 174) prints a player's minutes and they are within that, its exact number is used (and counted).
const minFix = [];
const exactMin = (name, built, gp26) => {
  const B = A.scoring.find((x) => norm(x.name) === norm(name));
  if (!B || B.min === built) return built;
  if (Math.abs(B.min - built) <= Math.ceil(gp26 / 2)) { minFix.push(`${name} ${built} → ${B.min}`); return B.min; }
  return built;
};
const careerChanges = [];
const most = G.career.most.map((t) => {
  const key = t.key, rows0 = t.rows.map((r) => ({ ...r }));
  const listed = new Set(rows0.filter((r) => r.name).map((r) => norm(r.name)));
  const totals = Object.entries(t26).map(([k, x]) => {
    const was = rows0.find((r) => r.name && norm(r.name) === k);
    if (was) return { name: was.name, value: key === "min" ? exactMin(was.name, was.value + x.min, x.gp) : was.value + x[key], from: "guide" };
    const b = before26[k];
    if (!b || !(key in x)) return null;
    const pre = key === "yrs" ? b.seasons.size : key === "gp" ? b.gp : b[key];
    if (pre == null) return null;
    return { name: x.name, value: pre + x[key], from: "NBA.com" };
  }).filter(Boolean);
  const { rows, changed, joined, tiedRows } = addToCareerList(rows0, totals, { key: "value" });
  for (const r of changed) careerChanges.push({ list: t.title, name: r.name, value: r.value, was: r.was });
  for (const r of joined) careerChanges.push({ list: t.title, name: r.name, value: r.value, joined: true, from: r.from });
  for (const r of tiedRows) careerChanges.push({ list: t.title, name: r.name, value: r.value, tied: true });
  rows.forEach((r) => delete r.from);
  return { title: t.title, key, page: t.page, rows, listed: [...listed].length };
});
// the total points table: every player's line with his 2026 games, and anyone 2026 puts at or above its last value
const totalPoints = (() => {
  const rows = G.career.totalPoints.rows.map((r) => {
    const x = t26[norm(r.name)]; if (!x) return { ...r };
    const n = { ...r, was: { ...r } }; delete n.was.was;
    for (const k of ["yrs", "gp", "min", "fgm", "fga", "ftm", "fta", "pts"]) n[k] = r[k] + x[k];
    n.min = exactMin(r.name, n.min, x.gp);
    n.fgPct = p3(n.fgm, n.fga); n.ftPct = p3(n.ftm, n.fta); n.ppg = r1(n.pts / n.gp);
    return n;
  });
  const cut = Math.min(...G.career.totalPoints.rows.map((r) => r.pts)), have = new Set(rows.map((r) => norm(r.name)));
  for (const [k, x] of Object.entries(t26)) {
    const b = before26[k]; if (have.has(k) || !b || b.pts + x.pts < cut) continue;
    const n = { name: x.name, yrs: b.seasons.size + 1, gp: b.gp + x.gp, min: null, fgm: b.fgm + x.fgm, fga: b.fga + x.fga, ftm: b.ftm + x.ftm, fta: b.fta + x.fta, pts: b.pts + x.pts, new: true,
      from: "NBA.com's play-by-play through 2025 and ESPN's 2026 box scores; minutes from the NBA Guide (NBA.com's play-by-play gives none)" };
    const B = A.scoring.find((y) => norm(y.name) === k); n.min = B ? B.min : null;
    n.fgPct = p3(n.fgm, n.fga); n.ftPct = p3(n.ftm, n.fta); n.ppg = r1(n.pts / n.gp);
    rows.push(n);
  }
  rows.sort((a, b) => b.pts - a.pts);
  return { title: "TOTAL POINTS", rows, cut };
})();
// the averages and percentages
const averages = G.career.averages.map((t) => {
  const [num, key, den] = AVG[t.title];
  const minG = /40 games/.test(t.min || ""), minPts = /1,000 points/.test(t.min || "");
  const rows = t.rows.map((r) => {
    const x = t26[norm(r.name)]; if (!x) return { ...r };
    const n = { ...r, was: Object.fromEntries(t.cols.map((c) => [c, r[c]])) };
    for (const c of t.cols.slice(0, den ? 2 : t.cols.length - 1)) n[c] = r[c] + x[COL[c]];
    n[key] = den ? p3(n[t.cols[0]], n[t.cols[1]]) : (key === "BPG" || key === "SPG" ? r2 : r1)(n[t.cols[t.cols.length - 2]] / n[t.cols[0]]);
    return n;
  });
  // a 2026 player not on the list who now qualifies and reaches its last value joins it
  const cut = Math.min(...t.rows.map((r) => r[key])), listed = new Set(t.rows.map((r) => norm(r.name)));
  for (const [k, x] of Object.entries(t26)) {
    const b = before26[k]; if (listed.has(k) || !b) continue;
    const tot = Object.fromEntries(["gp", "pts", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "reb", "ast", "stl", "blk"].map((c) => [c, b[c] + x[c]]));
    const ok = /40 games or 1,000 points/.test(t.min) ? tot.gp >= 40 || tot.pts >= 1000 : /40 games/.test(t.min) ? tot.gp >= 40 : /(\d+) (3PM|FGM|FTM)/.test(t.min) ? tot[COL[RegExp.$2]] >= +RegExp.$1 : false;
    if (!ok) continue;
    const n = { name: x.name, ...Object.fromEntries(t.cols.slice(0, -1).map((c) => [c, tot[COL[c]]])), new: true, from: "NBA.com's play-by-play through 2025 and ESPN's 2026 box scores" };
    n[key] = den ? p3(n[t.cols[0]], n[t.cols[1]]) : (key === "BPG" || key === "SPG" ? r2 : r1)(n[t.cols[t.cols.length - 2]] / n[t.cols[0]]);
    if (n[key] >= cut) rows.push(n);
  }
  rows.sort((a, b) => b[key] - a[key]);
  return { title: t.title, min: t.min, cols: t.cols, key, rows, cut };
});
// the standings: 2026's games and series by franchise
const FR = (name) => ({ "LA Clippers": "LA Clippers", "Los Angeles Lakers": "Los Angeles Lakers" }[name] || name);
const standings = (() => {
  const add = {}; const at = (f) => (add[f] ??= { games: [0, 0], home: [0, 0], road: [0, 0], series: [0, 0] });
  const series = {};
  for (const g of post26) {
    const h = FR(g.home.name), a = FR(g.away.name), hw = g.home.score > g.away.score;
    at(h).games[hw ? 0 : 1]++; at(a).games[hw ? 1 : 0]++; at(h).home[hw ? 0 : 1]++; at(a).road[hw ? 1 : 0]++;
    const k = [h, a].sort().join("|"); const s = (series[k] ??= { [h]: 0, [a]: 0 }); s[hw ? h : a]++;
  }
  for (const [k, s] of Object.entries(series)) { const [x, y] = k.split("|"); const w = s[x] === 4 ? x : s[y] === 4 ? y : null; if (!w) bad(`2026 series ${k}: no team won four (${JSON.stringify(s)})`); else { at(w).series[0]++; at(w === x ? y : x).series[1]++; } }
  const key = { "GAMES WON-LOST": "games", "SERIES WON-LOST": "series", "HOME GAMES WON-LOST": "home", "ROAD GAMES WON-LOST": "road" };
  return { tables: G.standings.map((t) => {
    const k = key[t.title];
    const rows = t.rows.map((r) => { const x = add[r.team]; if (!x) return { ...r }; const w = r.w + x[k][0], l = r.l + x[k][1]; return { ...r, w, l, pct: pct(w, l), was: [r.w, r.l] }; });
    const unknown = Object.keys(add).filter((f) => !t.rows.some((r) => r.team === f));
    if (unknown.length) bad(`standings ${t.title}: 2026 teams not in the table: ${unknown.join(", ")}`);
    const w = rows.reduce((s, r) => s + r.w, 0), l = rows.reduce((s, r) => s + r.l, 0);
    rows.sort((a, b) => Number(b.pct) - Number(a.pct) || (b.w - a.w));
    return { key: k, title: t.title, rows, totals: { w, l, pct: pct(w, l), was: [t.totals.w, t.totals.l] } };
  }), add, series };
})();
// the coaches: who coached each 2026 playoff team (the NBA Guide's team pages, 2025-26), and his 2026 games
// A season with two head coaches: the one who coached the playoffs.
const PLAYOFF_COACH = { "Portland Trail Blazers 2025-26": { coach: "Tiago Splitter", why: "the NBA Guide's Portland page lists Chauncey Billups and Tiago Splitter for 2025-26, and the Bulls' game notes of 11/16/26 credit Splitter with Portland's 2025-26 record, 42-39 (src/data/coach-tenures.json); nothing printed here says who coached the five playoff games" } };
const TEAMTRI = { "ATLANTA HAWKS": ["ATL"], "BOSTON CELTICS": ["BOS"], "BROOKLYN NETS": ["BKN"], "NEW JERSEY NETS": ["NJN"], "CHARLOTTE HORNETS": ["CHH", "CHA"], "CHARLOTTE BOBCATS": ["CHA"], "CHICAGO BULLS": ["CHI"],
  "CLEVELAND CAVALIERS": ["CLE"], "DALLAS MAVERICKS": ["DAL"], "DENVER NUGGETS": ["DEN"], "DETROIT PISTONS": ["DET"], "GOLDEN STATE WARRIORS": ["GSW"], "HOUSTON ROCKETS": ["HOU"], "INDIANA PACERS": ["IND"],
  "LOS ANGELES CLIPPERS": ["LAC"], "LOS ANGELES LAKERS": ["LAL"], "MEMPHIS GRIZZLIES": ["MEM"], "VANCOUVER GRIZZLIES": ["VAN"], "MIAMI HEAT": ["MIA"], "MILWAUKEE BUCKS": ["MIL"], "MINNESOTA TIMBERWOLVES": ["MIN"],
  "NEW ORLEANS PELICANS": ["NOP"], "NEW ORLEANS HORNETS": ["NOH"], "NEW ORLEANS/OKLAHOMA CITY HORNETS": ["NOK", "NOH"], "NEW YORK KNICKS": ["NYK"], "OKLAHOMA CITY THUNDER": ["OKC"], "SEATTLE SUPERSONICS": ["SEA"],
  "ORLANDO MAGIC": ["ORL"], "PHILADELPHIA 76ERS": ["PHI"], "PHOENIX SUNS": ["PHX"], "PORTLAND TRAIL BLAZERS": ["POR"], "SACRAMENTO KINGS": ["SAC"], "SAN ANTONIO SPURS": ["SAS"], "TORONTO RAPTORS": ["TOR"],
  "UTAH JAZZ": ["UTA"], "WASHINGTON WIZARDS": ["WAS"], "WASHINGTON BULLETS": ["WAS"] };
const coachOf = (team, season) => {
  const t = PLAYOFF_COACH[`${team} ${season}`]; if (t) return [t.coach];
  const up = team.toUpperCase().replace(/^LA CLIPPERS$/, "LOS ANGELES CLIPPERS");
  return Object.entries(coachSeasons).filter(([, ss]) => ss.some(([s, x]) => s === season && x === up)).map(([n]) => n);
};
const coach26 = {};
for (const g of post26) for (const [side, won] of [[g.home, g.home.score > g.away.score], [g.away, g.away.score > g.home.score]]) {
  const who = coachOf(side.name, "2025-26");
  if (who.length !== 1) { bad(`2026 coach of ${side.name}: ${who.length ? who.join(", ") : "none"} in the NBA Guide's team pages`); continue; }
  const c = (coach26[who[0]] ??= { name: who[0], team: side.name, w: 0, l: 0 }); c[won ? "w" : "l"]++;
}
// a coach's playoff record before 2026 from NBA.com's games, for a coach whose every season is 1996-97 or later
// and who was his team's only coach that season (else null: not counted)
const coachBefore = (name) => {
  const ss = coachSeasons[name]; if (!ss || ss.some(([s]) => s < "1996-97")) return null;
  let w = 0, l = 0;
  for (const [s, team] of ss) {
    if (s >= "2025-26") continue;
    const others = Object.entries(coachSeasons).filter(([n, x]) => n !== name && x.some(([s2, t2]) => s2 === s && t2 === team));
    const tri = TEAMTRI[team]; if (!tri) return null;
    const rec = tri.map((t) => nba.teamPo[`${s}|${t}`]).find(Boolean);
    if (!rec) continue;                       // the team did not make the playoffs
    if (others.length) return null;
    w += rec[0]; l += rec[1];
  }
  return { w, l };
};
const coaches = (() => {
  const C = {};
  for (const t of G.coaches) for (const r of t.rows) { const c = (C[norm(r.name)] ??= { name: r.name }); for (const k of ["w", "l", "games"]) if (r[k] != null) c[k] = r[k]; }
  const out = {}, joins = [];
  for (const t of G.coaches) {
    const k = { "BY VICTORIES": "victories", "BY WINNING PERCENTAGE": "pct", "BY GAMES": "games" }[t.title];
    const rows = t.rows.map((r) => { const x = coach26[r.name] || coach26[Object.keys(coach26).find((n) => norm(n) === norm(r.name))]; if (!x) return { ...r }; const n = { ...r, was: { ...r } };
      if (r.w != null) { n.w = r.w + x.w; n.l = r.l + x.l; n.pct = pct(n.w, n.l); } if (r.games != null) n.games = r.games + x.w + x.l; return n; });
    const listed = new Set(t.rows.map((r) => norm(r.name)));
    const last = t.rows.at(-1), minGames = /40 games/.test(t.min || "") ? 40 : 0;
    for (const x of Object.values(coach26)) {
      if (listed.has(norm(x.name))) continue;
      const g = C[norm(x.name)];
      let pre = g && g.w != null ? { w: g.w, l: g.l, from: "the guide's other list" } : null;
      if (!pre) { const b = coachBefore(x.name); if (b) pre = { ...b, from: "NBA.com's playoff games and the NBA Guide's team pages" }; }
      if (!pre) {
        // not countable here (a season he shared with another coach): the NBA Guide's lists after 2026 decide. If he is on
        // none of them he joins none of these; if he is, his record before 2026 is the NBA Guide's less his 2026 games.
        const a = A.coaches.flatMap((t) => t.rows).find((r) => norm(r.name) === norm(x.name) && r.w != null);
        if (!a) { (out.unknown ??= new Set()).add(x.name); continue; }
        pre = { w: a.w - x.w, l: a.l - x.l, from: "the NBA Guide's record after 2026, less his 2026 games" };
      }
      const w = pre.w + x.w, l = pre.l + x.l, games = w + l, p = pct(w, l);
      const joinsIt = k === "victories" ? w >= last.w : k === "games" ? games >= last.games : games >= minGames && Number(p) >= Number(last.pct);
      if (!joinsIt) continue;
      const row = { name: x.name, ...(k === "games" ? { games } : { w, l, pct: p }), new: true, was: { w: pre.w, l: pre.l }, from: pre.from };
      rows.push(row); joins.push({ list: t.title, ...row });
    }
    const v = (r) => (k === "games" ? r.games : k === "pct" ? Number(r.pct) : r.w);
    rows.sort((a, b) => v(b) - v(a));
    out[k] = rows;
  }
  out.joins = joins; out.unknown = [...(out.unknown || [])];
  return out;
})();

// ---------------------------------------------------------------- 4. against the NBA Guide 2026-27 (printed after the 2026 playoffs)
{
  say("4. Against the NBA Guide 2026-27:");
  // single-game lists, all players
  const BK = { pts: "pts", fgm: "fgm", ftm: "ftm", "3pm": "fg3m", reb: "reb", ast: "ast", stl: "stl", blk: "blk" };
  let g = 0;
  for (const [stat, L] of Object.entries(singleGame.all)) {
    const B = bestsAfter[BK[stat]]; if (!B) { bad(`single game ${stat}: not in the NBA Guide`); continue; }
    const floor = Math.min(...B.games.map((x) => x.value)), cut = Math.max(L.rows.at(-1)[stat], floor);
    const key = (name, date, v, home, team, detail) => [norm(name), date, v, home, city(team), ...detail].join("|");
    const a = B.games.filter((x) => x.value >= cut).map((x) => key(x.player, iso(x.date), x.value, x.home, x.team, x.detail)).sort();
    const b = L.rows.filter((r) => r[stat] >= cut).map((r) => key(r.name, r.date, r[stat], r.home, r.team, L.cols.map((c) => r[c.toLowerCase()]))).sort();
    g += b.length;
    for (const x of a) if (!b.includes(x)) bad(`single game ${stat}: the NBA Guide has ${x}, not built`);
    for (const x of b) if (!a.includes(x)) bad(`single game ${stat}: built ${x}, not in the NBA Guide`);
    L.afterFloor = floor;
  }
  checks.afterSingleGame = g;
  say(`   single-game lists, all players: ${g} rows at or above both books' last values are the same in both`);
  // the "most" lists
  const CK = { yrs: "seasons" }; let c = 0;
  for (const t of most) {
    const B = ["yrs", "gp", "min"].includes(t.key) ? A.most[CK[t.key] || t.key] : careersAfter[t.key];
    if (!B) { bad(`career ${t.key}: not in the NBA Guide's lists`); continue; }
    const cut = Math.min(...B.map((r) => r.value));
    const a = B.filter((r) => r.value >= cut).map((r) => [/tied/i.test(r.name) ? "tied" : norm(r.name), r.value]), b = t.rows.filter((r) => r.value >= cut).map((r) => [r.tied ? "tied" : norm(r.name), r.value]);
    c += b.length;
    if (!same(a.map(String).sort(), b.map(String).sort())) bad(`career ${t.title}: built ${JSON.stringify(b)}, the NBA Guide ${JSON.stringify(a)}`);
  }
  checks.afterMost = c;
  say(`   career "most" lists: ${c} rows of the 19 lists are the NBA Guide's`);
  // the total points table against the NBA Guide's career scoring
  let s = 0;
  for (const r of totalPoints.rows) {
    const B = A.scoring.find((x) => norm(x.name) === norm(r.name)); if (!B) continue;
    s++;
    for (const k of ["yrs", "gp", "min", "fgm", "fga", "ftm", "fta", "pts", "fgPct", "ftPct", "ppg"]) if (B[k] !== r[k]) bad(`total points ${r.name} ${k}: built ${r[k]}, the NBA Guide ${B[k]}`);
  }
  // p. 44 holds every player down to its last retired one (the lowest of its players with no game in 2024-25), and
  // active players below that; the NBA Guide's p. 174 holds everyone with 2,000. So a player the NBA Guide adds above
  // p. 44's last value must be a retired one below that line.
  const pidOf = Object.fromEntries(Object.entries(nba.names).map(([p, n]) => [norm(n), p]));
  const retired = (name) => { const p = pidOf[norm(name)]; return !p || nba.lastSeason[p] < "2024-25"; };
  const retiredCut = Math.min(...G.career.totalPoints.rows.filter((r) => retired(r.name)).map((r) => r.pts));
  const leftOut = [];
  for (const B of A.scoring) if (B.pts >= totalPoints.cut && !totalPoints.rows.some((r) => norm(r.name) === norm(B.name))) {
    if (B.pts < retiredCut && retired(B.name) && !t26[norm(B.name)]) leftOut.push(`${B.name} ${B.pts}`);
    else bad(`total points: the NBA Guide's ${B.name} (${B.pts}) is above the guide's last value and not built`);
  }
  checks.totalPointsRule = { retiredCut, leftOut };
  say(`   p. 44 lists every player with ${retiredCut} points or more and active players below that (to ${totalPoints.cut}); the NBA Guide's retired players between are not on it (${leftOut.join(", ")})`);
  checks.afterTotalPoints = s; checks.minutesFromNbaGuide = minFix;
  say(`   total points (p. 44): ${s} players are on the NBA Guide's career scoring (p. 174) with the same years, games, minutes, shots and points`);
  // the averages
  let v = 0;
  for (const t of averages) {
    const B = A.averages.find((x) => x.title === t.title); if (!B) { bad(`averages: ${t.title} is not in the NBA Guide`); continue; }
    const cut = Math.max(B.rows.at(-1).values.at(-1), t.cut);     // each book keeps ten rows: compare above both last values
    const a = B.rows.filter((r) => r.values.at(-1) >= cut).map((r) => [norm(r.name), ...r.values]), b = t.rows.filter((r) => r[t.key] >= cut).map((r) => [norm(r.name), ...t.cols.map((k) => r[k])]);
    v += a.length;
    if (!same(a.map(String).sort(), b.map(String).sort())) bad(`averages ${t.title}: built ${JSON.stringify(b)}, the NBA Guide ${JSON.stringify(a)}`);
  }
  checks.afterAverages = v;
  say(`   averages and percentages: the ${v} rows of the NBA Guide's eight lists are the built lists down to its last value`);
  // the standings
  const AK = { "OVERALL RECORD": "games", "SERIES WON-LOST": "series", "HOME RECORD": "home", "ROAD RECORD": "road" };
  const fr = (n) => n.replace(/^Los Angeles Clippers$/, "LA Clippers");
  let rows = 0;
  for (const t of A.standings) {
    const b = standings.tables.find((x) => x.key === AK[t.title]);
    for (const r of t.rows) { const x = b.rows.find((y) => y.team === fr(r.team)); rows++; if (!x || x.w !== r.w || x.l !== r.l) bad(`standings ${b.key} ${r.team}: built ${x ? `${x.w}-${x.l}` : "none"}, the NBA Guide ${r.w}-${r.l}`); }
    if (t.totals.w !== b.totals.w || t.totals.l !== b.totals.l) bad(`standings ${b.key} totals: built ${b.totals.w}-${b.totals.l}, the NBA Guide ${t.totals.w}-${t.totals.l}`);
  }
  checks.afterStandings = rows;
  say(`   standings: all ${rows} rows of the four tables and their totals are the guide's plus the 85 games and 15 series of 2026`);
  // the coaches
  const ck = { "BY VICTORIES": "victories", "BY WINNING PERCENTAGE": "pct", "BY GAMES": "games" };
  for (const t of A.coaches) {
    const b = coaches[ck[t.title]];
    for (const r of t.rows) {
      const x = b.find((y) => norm(y.name) === norm(r.name));
      if (!x) { bad(`coaches ${t.title}: ${r.name} (${r.w ?? r.games}${r.l != null ? `-${r.l}` : ""}) is in the NBA Guide, not built`); continue; }
      for (const k of ["w", "l", "pct", "games"]) if (r[k] != null && x[k] !== r[k]) bad(`coaches ${t.title} ${r.name} ${k}: built ${x[k]}, the NBA Guide ${r[k]}`);
    }
  }
  for (const t of A.coaches) {
    const b = coaches[ck[t.title]], k = ck[t.title], v = (r) => (k === "games" ? r.games : k === "pct" ? Number(r.pct) : r.w), cut = v(t.rows.at(-1));
    for (const x of b) if (v(x) > cut && !t.rows.some((r) => norm(r.name) === norm(x.name))) bad(`coaches ${t.title}: built ${x.name} (${v(x)}) above the NBA Guide's last value, not in it`);
  }
  say(`   coaches: the three lists through 2026 are the NBA Guide's, row for row above its last values (${coaches.joins.map((j) => `${j.name} joins ${j.list.toLowerCase()}`).join("; ") || "nobody joins"})`);
}

// ---------------------------------------------------------------- 5. what 2026 changed, and the file
const day = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const changed = [];
for (const x of added) changed.push(`${x.group === "all" ? "Single-game list" : x.group === "rookies" ? "Rookie list" : "Playoff-debut list"}, ${x.list.toLowerCase()}: ${x.name}, ${x[x.stat]} (${x.team} ${x.home ? "vs." : "at"} ${x.opp}, ${day(x.date)}).`);
const fmt = (v) => (typeof v === "number" ? v.toLocaleString("en-US") : v);
for (const x of careerChanges) changed.push(`Career list, ${x.list.toLowerCase()}: ${x.name}, ${fmt(x.value)}${x.was != null ? ` (was ${fmt(x.was)})` : x.tied ? " (on a tied row)" : " (new to the list)"}.`);
for (const r of totalPoints.rows.filter((x) => x.new)) changed.push(`Total points: ${r.name} joins with ${fmt(r.pts)} (${r.gp} games, ${r.ppg.toFixed(1)} a game).`);
for (const t of averages) for (const r of t.rows.filter((x) => x.new)) changed.push(`${t.title[0]}${t.title.slice(1).toLowerCase()}: ${r.name} joins (${t.cols.map((c) => `${c} ${r[c]}`).join(", ")}).`);
for (const j of coaches.joins) changed.push(`Coaches ${j.list.toLowerCase()}: ${j.name} joins at ${j.w}-${j.l} (${j.pct}); he was ${j.was.w}-${j.was.l} before 2026.`);
for (const c of Object.values(coach26)) changed.push(`${c.name} (${c.team}): ${c.w}-${c.l} in the 2026 playoffs.`);
if (problems.length) { console.error(`\n${problems.length} difference(s) not accounted for: stopping`); process.exit(1); }
const out = {
  source: "NBA 2026 Playoff Guide pp. 37-49 (through 2025), with the 2026 playoffs added from ESPN's box scores by the guide's own rules and checked against the NBA Guide 2026-27 (tools/postseason/build-playoffs.mjs)",
  through: 2026, singleGame, career: { totalPoints, averages, most }, standings: standings.tables, coaches, coaches2026: Object.values(coach26),
  changed, errata, booksDiffer, checks, report,
  typed: [...Object.entries(PLAYOFF_COACH).map(([k, v]) => `${v.coach} coached the ${k.replace(/ (\d{4}-\d\d)$/, " in $1")}: ${v.why}`), ...Object.entries(NOT_ROOKIE).map(([k, v]) => `${k} is not a rookie of 1997-98: ${v}`)],
};
if (outFile) { fs.writeFileSync(outFile, JSON.stringify(out)); console.log(`\nwrote ${outFile} (${fs.statSync(outFile).size} bytes)`); }
console.log("\nWhat 2026 changed:"); for (const c of changed) console.log("  " + c);
