#!/usr/bin/env node
/**
 * The 2026 Finals Guide's facts and figures (pp. 51-72) through 2026 (0.302.0): every table checked against the guide's
 * own results and against what this repo already holds, then the 2026 Finals (New York 4, San Antonio 1) added.
 *
 *   node tools/postseason/build-finals-facts.mjs <Finals pull, 1951-2025> <2026 postseason pull> <plays pull> --out src/data/nba-finals-facts.json
 *
 * The first two pulls are the ones build-finals.mjs reads. The plays pull is tools/postseason/pull-espn.mjs with --plays
 * over every Finals day from 2002 (ESPN has no plays before) and the five days of 2026: it gives the comebacks.
 *
 * Reads from src/data: nba-finals-facts-guide-2026.json (parse-finals-facts.py: the 52 tables as printed),
 * nba-finals.json (the 80 Finals through 2026, the 2026 Finals totals and the 40-point games), nba-coach-seasons-2026-27.json
 * (coach-seasons.py: every head coach's NBA seasons from the NBA Guide's team pages), nba-team-seasons-2026-27.json
 * (every franchise's record by season), nba-career-seasons-2026-27.json (players' seasons), nba-history-2026-27.json
 * (the MVPs and Finals MVPs), nba-single-game-bests-2026-27.json and nba-record-book-2026-27.json (the NBA Guide's
 * Finals lists, printed after the 2026 Finals).
 *
 * Every check prints. A difference that is not in KNOWN stops the run. Each table comes out with what was checked, what
 * 2026 changed and what is not proven.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { norm, franchiseOf, INACTIVE, mendEspn, sameTeam } from "../../src/records/finals.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2), outFile = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const D = (f) => path.join(root, "src", "data", f), J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const P = J(D("nba-finals-facts-guide-2026.json")), PT = P.tables;
const FIN = J(D("nba-finals.json")), R = [...FIN.results].sort((a, b) => a.year - b.year);
const C = J(D("nba-coach-seasons-2026-27.json")).coaches;
const TS = J(D("nba-team-seasons-2026-27.json")).teams;
const CAREER = J(D("nba-career-seasons-2026-27.json")).players;
const AW = J(D("nba-history-2026-27.json")).awards;
const BESTS = J(D("nba-single-game-bests-2026-27.json")).Finals, BOOK = J(D("nba-record-book-2026-27.json"));
const hist = mendEspn(J(path.join(args[0], "games.json")).games);
const post26 = J(path.join(args[1], "games.json")).games;
const fin26 = post26.filter((g) => (g.notes || []).some((n) => /^NBA Finals/i.test(n))).sort((a, b) => a.date.localeCompare(b.date));
const playsDir = args[2];

const NOW = Math.max(...R.map((r) => r.year)), PRINTED = NOW - 1;     // 2026; the guide's tables run through 2025
const byYear = Object.fromEntries(R.map((r) => [r.year, r]));
const season = (y) => `${y - 1}-${String(y).slice(2)}`, yearOf = (s) => +String(s).slice(0, 4) + 1;
const report = [], problems = [];
const say = (s) => { report.push(s); console.log(s); };
// 0.309.0: the user's Basketball-Reference screenshots of 12/9/26, and the once-printed lists of people laid against the NBA Guide's player rows
const SHOTS = J(path.join(root, "src", "data", "boxchecks", "record-page-screenshots-2026-12-09.json"));
const TL = J(path.join(root, "src", "data", "boxchecks", "title-lists-check-2026-12-09.json"));
// 0.311.0: NBA.com's play-by-play for the playoff games of 1998-2001 and the Finals game of 6/20/2006 (the user, 12/9: "please use nba.com")
const NB = J(path.join(root, "src", "data", "boxchecks", "playoff-comebacks-nbacom-2026-12-09.json"));
const bad = (s) => { problems.push(s); console.log("  DIFFERS: " + s); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, "Oct.": 10, November: 11, December: 12 };
const iso = (s) => { let m = /^([A-Z][a-z]+\.?) (\d+), (\d{4})$/.exec(s); if (m) return `${m[3]}-${String(MONTHS[m[1]]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
const longDate = (d) => { const [y, m, dd] = d.split("-").map(Number); const M = Object.keys(MONTHS).find((k) => MONTHS[k] === m && !/\./.test(k)); return `${m === 10 ? "Oct." : M} ${dd}, ${y}`; };
const lastName = (n) => { const w = String(n).replace(/ (Jr\.|Sr\.|II|III|IV)$/, "").split(" "); return norm(w[w.length - 1]); };
const fmt = (v, d) => (v === 1 && d === 3 ? "1.000" : d === 3 ? v.toFixed(3).replace(/^0/, "") : v.toFixed(d));
const tables = {}, changed = [], notProven = [];
const put = (key, t) => { tables[key] = t; };
const base = (key) => { const t = PT[key]; return { page: t.page, title: t.title, ...(t.intro ? { intro: t.intro } : {}), ...(t.note ? { note: t.note } : {}), ...(t.notes ? { notes: [].concat(t.notes) } : {}) }; };

// What is known, each with its reason. Anything else that differs stops the run.
const errata = [
  { page: 56, where: "1988, Western Conference finals", printed: "Lakers (1) def. Dallas (3)", read: "L.A. Lakers", why: "every other row, and the 1988 Finals on the same line, print \"L.A. Lakers\"" },
  { page: 52, where: "NBA Finals appearances by franchise, Portland", printed: "1991-92, Jack Ramsay", read: "Rick Adelman", why: "Portland's coach in the 1992 Finals was Rick Adelman (the same guide, pp. 17 and 70); Jack Ramsay coached its 1977 Finals" },
  { page: 60, where: "Game 7s, 1955", printed: "SYRACUSE NATIONALS def. Fort Wayne Pistons 92-81", read: "92-91", why: "the same guide's recap of 1955 (p. 76) says \"a 92-91 comeback victory over Fort Wayne in Game 7\", and ESPN's box says 92-91" },
  { page: 63, where: "Most consecutive NBA Finals series played", printed: "eight players, down to Satch Sanders's six", read: "ten", why: "Andre Iguodala played in six Finals in a row (2015-20, Golden State and Miami) and James Jones in six (2012-17, Miami and Cleveland; he was on Miami's 2011 roster and did not play), by ESPN's box scores; both are added at six" },
  { page: 68, where: "Most 40-point games in the NBA Finals", printed: "two players with two (Bob Pettit, Devin Booker)", read: "seven with two", why: "the guide's own list of every 40-point Finals game (pp. 19-21) gives two to Stephen Curry, John Havlicek, Dwyane Wade, George Mikan and Kyrie Irving as well, and so does the NBA Guide's (p. 180); the five are added below the two printed" },
];
const KNOWN = {
  nameAlias: { "Lester Harrison": "Les Harrison" },        // p. 51 prints the long form of the Royals' coach; the results (p. 18) and the NBA Guide, "Les"
  lostIn: "2006-07 San Antonio: \"Lost in Western Finals\" (every other row: \"Lost Western Finals\")",
};
const L = (s) => String(s).replace(/^L\.A\. /, "Los Angeles ").replace(/^LA /, "Los Angeles ");
const isTeam = (full, city) => norm(L(full)).startsWith(norm(L(city)));
const alias = (n) => KNOWN.nameAlias[n] || n;

// ---------------------------------------------------------------- 1. franchises: titles, Finals, streaks, matchups
function counts(results) {
  const o = {};
  for (const r of results) for (const [f, won, coach] of [[r.winnerFranchise, true, r.winner.coach], [r.loserFranchise, false, r.loser.coach]]) {
    const t = (o[f] ||= { titles: 0, finals: 0 });
    t.finals++; t.lastF = season(r.year); t.coachF = coach;
    if (won) { t.titles++; t.lastT = season(r.year); t.coachT = coach; }
  }
  return o;
}
const order = (a, b, k) => b[k] - a[k] || (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.team.localeCompare(b.team);
{
  const c25 = counts(R.filter((r) => r.year <= PRINTED)), c26 = counts(R);
  const rowsT = (c) => Object.entries(c).filter(([, t]) => t.titles).map(([team, t]) => ({ team, titles: t.titles, last: t.lastT, coach: t.coachT, active: !INACTIVE.includes(team) })).sort((a, b) => order(a, b, "titles"));
  const rowsF = (c) => Object.entries(c).map(([team, t]) => ({ team, finals: t.finals, last: t.lastF, coach: t.coachF, active: !INACTIVE.includes(team) })).sort((a, b) => order(a, b, "finals"));
  const printedT = PT.titles.rows.map((r) => ({ ...r, coach: alias(r.coach) }));
  if (!same(rowsT(c25), printedT)) bad(`titles: counted ${JSON.stringify(rowsT(c25))}`);
  else say(`titles (p. 51): all ${printedT.length} franchises, their counts, last titles and coaches are the results counted through ${PRINTED}, in the printed order (most, then active clubs, then by name); "Lester Harrison" is the results' Les Harrison`);
  const finalsRead = PT.finals.rows.map((r) => ({ ...r, coach: r.team === "Portland Trail Blazers" && r.coach === "Jack Ramsay" ? "Rick Adelman" : alias(r.coach) }));
  const diffF = rowsF(c26).map((r, i) => [r, finalsRead[i]]).filter(([a, b]) => !same(a, b));
  if (diffF.length) bad(`finals: counted / printed ${JSON.stringify(diffF)}`);
  else say(`finals (p. 52): all ${PT.finals.rows.length} franchises are the results counted through ${NOW} (the guide was printed with the ${NOW} finalists known), once Portland's coach is read as Rick Adelman (errata)`);
  const was = Object.fromEntries(printedT.map((r) => [r.team, r]));
  const T = rowsT(c26).map((r) => (same(r, was[r.team]) ? r : { ...r, new: true, was: was[r.team] ? { titles: was[r.team].titles, last: was[r.team].last, coach: was[r.team].coach } : null }));
  put("titles", { ...base("titles"), rows: T.map((r) => r.coach === "Les Harrison" ? { ...r, coach: "Lester Harrison" } : r) });
  put("finals", { ...base("finals"), rows: finalsRead.map((r) => (r.coach === "Les Harrison" ? { ...r, coach: "Lester Harrison" } : r.coach === "Rick Adelman" ? { ...r, printed: "Jack Ramsay" } : r)) });
  for (const r of T.filter((x) => x.new)) changed.push(`${r.team}: ${r.titles} titles (was ${r.was.titles}); the last in ${r.last}, coached by ${r.coach}.`);

  // streaks: consecutive years with the same franchise (the label is the club's name then)
  const streaks = (min) => {
    const out = [];
    let run = [];
    const flush = () => { if (run.length >= min) out.push(run); run = []; };
    for (const r of R) {
      if (run.length && run.at(-1).year === r.year - 1 && run.at(-1).f === r.winnerFranchise) run.push({ year: r.year, f: r.winnerFranchise });
      else { flush(); run = [{ year: r.year, f: r.winnerFranchise }]; }
    }
    flush();
    return out;
  };
  // Finals runs need both teams of a year followed, so count them per franchise instead
  const finalsRuns = (min) => {
    const years = {};
    for (const r of R) for (const f of [r.winnerFranchise, r.loserFranchise]) (years[f] ||= []).push(r.year);
    const out = [];
    for (const [f, ys] of Object.entries(years)) {
      let run = [ys[0]];
      for (const y of [...ys.slice(1), null]) { if (y === run.at(-1) + 1) run.push(y); else { if (run.length >= min) out.push({ f, ys: run }); run = [y]; } }
    }
    return out;
  };
  const label = (f, y) => (f === "Los Angeles Lakers" && y <= 1960 ? "Minneapolis Lakers" : f);
  const tRuns = streaks(2).map((run) => ({ team: label(run[0].f, run[0].year), n: run.length, seasons: [season(run[0].year), season(run.at(-1).year)] }))
    .sort((a, b) => b.n - a.n || b.seasons[1].localeCompare(a.seasons[1]));
  if (!same(tRuns, PT.titleStreaks.rows)) bad(`titleStreaks: counted ${JSON.stringify(tRuns)}`);
  else say(`titleStreaks (p. 51): the ${tRuns.length} runs of two or more titles are the results, in the printed order; ${NOW} starts none`);
  const fRuns = finalsRuns(4).map((x) => ({ team: x.f, n: x.ys.length, seasons: [season(x.ys[0]), season(x.ys.at(-1))] })).sort((a, b) => b.n - a.n || b.seasons[1].localeCompare(a.seasons[1]));
  if (!same(fRuns, PT.finalsStreaks.rows)) bad(`finalsStreaks: counted ${JSON.stringify(fRuns)}`);
  else say(`finalsStreaks (p. 52): the ${fRuns.length} runs of four or more Finals are the results; New York and San Antonio have none`);
  put("titleStreaks", { ...base("titleStreaks"), rows: PT.titleStreaks.rows });
  put("finalsStreaks", { ...base("finalsStreaks"), rows: PT.finalsStreaks.rows });

  // matchups: franchise pairs met three or more times
  const pairs = (upTo) => {
    const o = {};
    for (const r of R.filter((x) => x.year <= upTo)) { const k = [r.winnerFranchise, r.loserFranchise].sort().join("|"); (o[k] ||= []).push(r.year); }
    return o;
  };
  const strip = (s) => ({ "St. Louis Hawks": "Atlanta Hawks" })[s.replace(/\*$/, "")] || s.replace(/\*$/, "");   // the Hawks are named for St. Louis, where they met Boston
  const p25 = pairs(PRINTED), p26 = pairs(NOW);
  const want = Object.entries(p25).filter(([, ys]) => ys.length >= 3).map(([k, ys]) => ({ k, n: ys.length, first: ys[0], last: ys.at(-1) }));
  const got = PT.matchups.rows.map((r) => ({ k: [strip(r.a), strip(r.b)].sort().join("|"), n: r.n, first: r.first, last: r.last }));
  if (!same([...want].sort((a, b) => a.k.localeCompare(b.k)), [...got].sort((a, b) => a.k.localeCompare(b.k)))) bad(`matchups: counted ${JSON.stringify(want)}`);
  else say(`matchups (p. 62): the ${got.length} pairs that met three or more times, with their first and last meetings, are the results counted; New York and San Antonio have now met twice (1999, ${NOW})`);
  if (Object.values(p26).filter((ys) => ys.length >= 3).length !== want.length) bad("matchups: 2026 changes the list");
  put("matchups", { ...base("matchups"), rows: PT.matchups.rows });
}

// ---------------------------------------------------------------- 2. the season after a Finals; conference finals since 1984
const CF_CITY = { Atlanta: "Atlanta Hawks", "LA Clippers": "LA Clippers", Memphis: "Memphis Grizzlies", Minnesota: "Minnesota Timberwolves", Sacramento: "Sacramento Kings", Lakers: "Los Angeles Lakers" };
const cityFr = (c, y) => franchiseOf(c, y) || CF_CITY[c] || null;
const S84 = Object.fromEntries(PT.since1984.rows.map((r) => [r.year, r]));
{
  for (const [key, side, who] of [["championsNext", "winner", "champion"], ["runnersUpNext", "loser", "runnerUp"]]) {
    const rows = PT[key].rows, issues = [];
    if (rows.length !== R.filter((r) => r.year <= PRINTED).length) issues.push(`${rows.length} rows`);
    let finalsChecked = 0, cfChecked = 0;
    for (const row of rows) {
      const y = yearOf(row.season), r = byYear[y], nx = byYear[y + 1];
      if (!r || r[side].team !== row[who]) { issues.push(`${row.season}: ${row[who]}, the results ${r?.[side].team}`); continue; }
      const f = side === "winner" ? r.winnerFranchise : r.loserFranchise;
      if (nx) {
        const expect = nx.winnerFranchise === f ? "Won NBA Finals" : nx.loserFranchise === f ? "Lost NBA Finals" : null;
        if (expect ? row.next !== expect : /NBA Finals/.test(row.next)) issues.push(`${row.season} ${row[who]}: "${row.next}"`); else finalsChecked++;
      }
      const s = S84[y + 1];
      if (s) {
        const lostEast = cityFr(s.east.l, y + 1) === f, lostWest = cityFr(s.west.l, y + 1) === f;
        const says = /^Lost (?:in )?(Eastern|Western) Finals$/.exec(row.next);
        if ((lostEast || lostWest) !== !!says || (says && (says[1] === "Eastern") !== lostEast)) issues.push(`${row.season} ${row[who]}: "${row.next}" (conference finals of ${y + 1})`); else cfChecked++;
        if (/^Lost in /.test(row.next) && !KNOWN.lostIn.startsWith(row.season)) issues.push(`${row.season}: "${row.next}"`);
      }
    }
    if (issues.length) bad(`${key}: ${issues.join("; ")}`);
    else say(`${key} (p. ${PT[key].page}): ${rows.length} ${who === "champion" ? "champions" : "runners-up"} are the results; ${finalsChecked} next seasons agree with the next Finals (won it, lost it, or neither) and ${cfChecked} since 1984 with the conference finals (p. 56). The rest of each "next season" (first round, semifinals, missed the playoffs) has no second printing here`);
  }
  // the intros: franchises with back-to-back titles; runners-up who won the next year
  const b2b = new Set(R.filter((r) => byYear[r.year - 1]?.winnerFranchise === r.winnerFranchise).map((r) => r.winnerFranchise));
  const intro1 = /^Seven franchises/.test(PT.championsNext.intro) && b2b.size === 7;
  const ru = R.filter((r) => byYear[r.year - 1]?.loserFranchise === r.winnerFranchise).length;
  if (!intro1 || !/ 14 times/.test(PT.runnersUpNext.intro) || ru !== 14) bad(`next-season intros: ${b2b.size} franchises with back-to-back titles, ${ru} runners-up won the next year`);
  else say(`next-season intros: seven franchises have won back to back and runners-up have won the next year 14 times, counted from the results (${NOW} adds neither)`);
  const add = (who, team) => ({ season: season(NOW), [who]: team, next: null, new: true });
  put("championsNext", { ...base("championsNext"), rows: [add("champion", byYear[NOW].winner.team), ...PT.championsNext.rows] });
  put("runnersUpNext", { ...base("runnersUpNext"), rows: [add("runnerUp", byYear[NOW].loser.team), ...PT.runnersUpNext.rows] });
  changed.push(`${byYear[NOW].winner.team} and ${byYear[NOW].loser.team} join the two next-season lists; their ${season(NOW + 1)} seasons are being played.`);

  // conference finals and Finals since 1984 (p. 56)
  const rows = PT.since1984.rows.map((r) => (r.year === 1988 && r.west.w === "Lakers" ? { ...r, west: { ...r.west, w: "L.A. Lakers" } } : r));
  const issues = [];
  for (const r of rows) {
    if (r.year > PRINTED) continue;
    const g = byYear[r.year], f = r.finals;
    if (!f || f.w !== g.winner.team || f.l !== g.loser.team) issues.push(`${r.year} Finals: ${JSON.stringify(f)}`);
    const conf = (t) => [r.east, r.west].find((c) => c.w === t);
    if (!conf(f.w) || conf(f.w).ws !== f.ws || !conf(f.l) || conf(f.l).ws !== f.ls || conf(f.w) === conf(f.l)) issues.push(`${r.year}: the Finals teams and seeds are not the two conference winners`);
  }
  const r26 = rows.find((r) => r.year === NOW), g26 = byYear[NOW];
  const tbd = r26.finals.tbd, east26 = [r26.east, r26.west].find((c) => c.w === g26.winner.team), west26 = [r26.east, r26.west].find((c) => c.w === g26.loser.team);
  if (!tbd || !east26 || !west26) issues.push(`${NOW}: the printed finalists are not the results' (${JSON.stringify(r26.finals)})`);
  if (issues.length) bad(`since1984: ${issues.join("; ")}`);
  else say(`since1984 (p. 56): ${rows.length - 1} Finals (1984-${PRINTED}) are the results, and each Finals team is its conference's winner with the same seed; ${NOW}'s "TBD" is ${g26.winner.team} (${east26.ws}) def. ${g26.loser.team} (${west26.ws})`);
  const filled = rows.map((r) => (r.year === NOW ? { ...r, finals: { w: g26.winner.team, ws: east26.ws, l: g26.loser.team, ls: west26.ws }, new: true } : r));
  put("since1984", { ...base("since1984"), rows: filled });
  changed.push(`${NOW} Finals on the conference finals page: ${g26.winner.team} (${east26.ws}) def. ${g26.loser.team} (${west26.ws}), where the guide printed "TBD".`);

  // seed counts (p. 57) and the lowest seeds (p. 55)
  const seedCounts = (upTo) => {
    const cf = {}, cfm = {}, fs = {}, fm = {};
    const key = (a, b) => `${Math.min(a, b)} vs. ${Math.max(a, b)}`;
    for (const r of filled.filter((x) => x.year <= upTo)) {
      for (const c of [r.east, r.west]) { cf[c.ws] = (cf[c.ws] || 0) + 1; cf[c.ls] = (cf[c.ls] || 0) + 1; cfm[key(c.ws, c.ls)] = (cfm[key(c.ws, c.ls)] || 0) + 1; }
      const f = r.finals; for (const s of [f.ws, f.ls]) (fs[s] ||= { n: 0, champions: 0, runnersUp: 0 }).n++;
      fs[f.ws].champions++; fs[f.ls].runnersUp++; fm[key(f.ws, f.ls)] = (fm[key(f.ws, f.ls)] || 0) + 1;
    }
    return { cf, cfm, fs, fm };
  };
  const s25 = seedCounts(PRINTED), s26 = seedCounts(NOW);
  const mrows = (o) => Object.entries(o).map(([m, n]) => ({ m, n })).sort((a, b) => b.n - a.n || a.m.localeCompare(b.m));
  const cfRows = (o) => [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ({ seed, n: o[seed] || 0 }));
  const fsRows = (o) => [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ({ seed, n: o[seed]?.n || 0, champions: o[seed]?.champions || 0, runnersUp: o[seed]?.runnersUp || 0 }));
  const seedIssues = [];
  if (!same(cfRows(s25.cf), PT.cfSeeds.rows)) seedIssues.push(`cfSeeds ${JSON.stringify(cfRows(s25.cf))}`);
  if (!same(mrows(s25.cfm), PT.cfMatchups.rows)) seedIssues.push(`cfMatchups ${JSON.stringify(mrows(s25.cfm))}`);
  if (!same(fsRows(s25.fs), PT.finalsSeeds.rows)) seedIssues.push(`finalsSeeds ${JSON.stringify(fsRows(s25.fs))}`);
  if (!same(mrows(s25.fm), PT.finalsMatchups.rows)) seedIssues.push(`finalsMatchups ${JSON.stringify(mrows(s25.fm))}`);
  if (seedIssues.length) bad(`seed counts: ${seedIssues.join("; ")}`);
  else say(`seed counts (p. 57): all four tables are the conference finals and Finals of p. 56 counted, 1984-${PRINTED} (42 years); with ${NOW} added they count 43`);
  const mark = (rows, old, k) => rows.map((r) => { const o = old.find((x) => x[k] === r[k]); return same(r, o) ? r : { ...r, new: true, was: o || null }; });
  put("cfSeeds", { ...base("cfSeeds"), rows: mark(cfRows(s26.cf), PT.cfSeeds.rows, "seed") });
  put("cfMatchups", { ...base("cfMatchups"), rows: mark(mrows(s26.cfm), PT.cfMatchups.rows, "m") });
  put("finalsSeeds", { ...base("finalsSeeds"), rows: mark(fsRows(s26.fs), PT.finalsSeeds.rows, "seed") });
  put("finalsMatchups", { ...base("finalsMatchups"), rows: mark(mrows(s26.fm), PT.finalsMatchups.rows, "m") });
  {
    const f = filled.find((r) => r.year === NOW).finals, W = fsRows(s26.fs)[f.ws - 1], Lr = fsRows(s26.fs)[f.ls - 1], M = mrows(s26.fm), m = `${Math.min(f.ws, f.ls)} vs. ${Math.max(f.ws, f.ls)}`;
    const rank = 1 + M.filter((x) => x.n > M.find((y) => y.m === m).n).length;
    changed.push(`Seeds since 1984, with ${NOW} added: No. ${f.ws} seeds have won ${W.champions} titles in ${W.n} Finals, No. ${f.ls} seeds have lost ${Lr.runnersUp} of ${Lr.n}; ${m} has been the Finals matchup ${M.find((y) => y.m === m).n} times (${["", "most", "second most", "third most"][rank] || `No. ${rank}`} common).`);
  }

  // lowest seeds: every conference finalist and Finals team seeded 4 or lower
  const low = (upTo) => {
    const out = [];
    for (const r of filled.filter((x) => x.year <= upTo)) {
      for (const [stage, c] of [["East", r.east], ["West", r.west]]) for (const [t, s, res] of [[c.w, c.ws, "Won"], [c.l, c.ls, "Lost"]]) if (s >= 4) out.push({ stage, seed: s, city: t, season: season(r.year), result: res, year: r.year });
      const f = r.finals; for (const [t, s, res] of [[f.w, f.ws, "Won"], [f.l, f.ls, "Lost"]]) if (s >= 4) out.push({ stage: "Finals", seed: s, city: t, season: season(r.year), result: res, year: r.year });
    }
    return out;
  };
  const key = (x) => `${x.stage}|${x.seed}|${x.season}|${x.result}`;
  const want = low(PRINTED), got = PT.lowSeeds.rows;
  const miss = want.filter((w) => !got.some((g) => key(g) === key(w) && isTeam(g.team, w.city))), extra = got.filter((g) => !want.some((w) => key(g) === key(w) && isTeam(g.team, w.city)));
  if (miss.length || extra.length) bad(`lowSeeds: missing ${JSON.stringify(miss)}; not on p. 56 ${JSON.stringify(extra)}`);
  else say(`lowSeeds (p. 55): its ${got.length} rows are every conference finalist and Finals team seeded fourth or lower on p. 56, 1984-${PRINTED}; the page has no ${season(NOW)} rows`);
  const FULL = { Cleveland: "Cleveland Cavaliers" };
  const add26 = low(NOW).filter((x) => x.year === NOW).map((x) => ({ stage: x.stage, seed: x.seed, team: FULL[x.city] || x.city, season: x.season, result: x.result, new: true }));
  const rowsLow = [...got, ...add26].sort((a, b) => ["Finals", "East", "West"].indexOf(a.stage) - ["Finals", "East", "West"].indexOf(b.stage) || b.seed - a.seed || b.season.localeCompare(a.season));
  put("lowSeeds", { ...base("lowSeeds"), rows: rowsLow });
  for (const x of add26) changed.push(`Lowest seeds: ${x.team}, the East's No. ${x.seed}, reached the ${NOW} conference finals (${x.result.toLowerCase()}); the page stops at ${season(PRINTED)}.`);
}

// ---------------------------------------------------------------- 3. games: series scenarios, comebacks, the longest games, Game 7s
// One list of games a Finals: who won each and who was at home. ESPN's rows from 1951; four series before 1994 have their
// last games (the last one in 1990) with the two teams swapped and the scores in place (see the 0.284.0 notes), and ESPN has
// no record of Games 1-4 of 2001 (the NBA Guide's record book: the Lakers won four in a row after losing Game 1 at home to
// Philadelphia, Allen Iverson's 48 "at LA Lakers, June 6, 2001"; Games 1-2 in Los Angeles, 3-5 in Philadelphia, the 2-3-2 format).
const SWAP = { 1977: 2, 1986: 2, 1987: 2, 1990: 1 };
const seriesGames = {};
{
  const byY = {};
  for (const g of [...hist, ...fin26]) (byY[+g.date.slice(0, 4)] ||= []).push(g);
  for (const [y0, gs] of Object.entries(byY)) {
    const y = +y0, r = byYear[y];
    if (!r) continue;
    gs.sort((a, b) => a.date.localeCompare(b.date));
    const list = gs.map((g) => {
      const hw = g.home.score > g.away.score;
      let home = sameTeam(g.home.name, r.winner.team) ? "w" : sameTeam(g.home.name, r.loser.team) ? "l" : null;
      return { date: g.date, id: g.id, homeSide: home, won: null, hw, g };
    });
    const n = SWAP[y] || 0;
    list.forEach((x, i) => { if (i >= list.length - n) x.homeSide = x.homeSide === "w" ? "l" : "w"; x.won = x.hw ? x.homeSide : x.homeSide === "w" ? "l" : "w"; });
    seriesGames[y] = list;
  }
  seriesGames[2001] = [
    { date: "2001-06-06", homeSide: "w", won: "l" }, { date: "2001-06-08", homeSide: "w", won: "w" }, { date: "2001-06-10", homeSide: "l", won: "w" },
    { date: "2001-06-13", homeSide: "l", won: "w" }, ...(seriesGames[2001] || []),
  ];
  const off = [];
  for (const [y, list] of Object.entries(seriesGames)) {
    const r = byYear[y], w = list.filter((x) => x.won === "w").length, l = list.filter((x) => x.won === "l").length;
    if (list.some((x) => !x.homeSide) || w !== r.games[0] || l !== r.games[1]) off.push(`${y}: ${w}-${l} (${r.games.join("-")})`);
  }
  if (off.length) bad(`Finals games by series: ${off.join("; ")}`);
  else say(`Finals games: ${Object.keys(seriesGames).length} series (1951-${NOW}) have every game, and each adds up to its result`);
}
{
  // the thirteen scenarios, counted the way the guide words them
  const RULES = [
    ["Teams that win Game 1 of the NBA Finals", (s) => s[0] && { team: s[0].won }],
    ["Teams that win Game 1 of the NBA Finals at home", (s) => s[0] && s[0].won === s[0].homeSide && { team: s[0].won }],
    ["Teams that win Game 1 of the NBA Finals on the road", (s) => s[0] && s[0].won !== s[0].homeSide && { team: s[0].won }],
    ["Teams that win the first two games of the NBA Finals", (s) => s[1] && s[0].won === s[1].won && { team: s[0].won }],
    ["Teams that win the first two games of the NBA Finals at home", (s) => s[1] && s[0].won === s[1].won && s[0].homeSide === s[0].won && s[1].homeSide === s[1].won && { team: s[0].won }],
    ["Teams that win the first two games of the NBA Finals on the road", (s) => s[1] && s[0].won === s[1].won && s[0].homeSide !== s[0].won && s[1].homeSide !== s[1].won && { team: s[0].won }],
    ["Teams that win Game 3 of a 1-1 NBA Finals", (s) => s[2] && s[0].won !== s[1].won && { team: s[2].won }],
    ["Teams that lead the NBA Finals 2-1", (s) => s[2] && lead(s, 3, 2) && { team: lead(s, 3, 2) }],
    ["Teams that win the first three games of the NBA Finals", (s) => s[2] && lead(s, 3, 3) && { team: lead(s, 3, 3) }],
    ["Teams that lead the NBA Finals 3-1", (s) => s[3] && lead(s, 4, 3) && { team: lead(s, 4, 3) }],
    ["Teams that win Game 5 of a 2-2 NBA Finals", (s) => s[4] && wins(s, 4, "w") === 2 && { team: s[4].won }],
    ["Teams that lead the NBA Finals 3-2", (s) => s[4] && lead(s, 5, 3) && { team: lead(s, 5, 3) }],
    ["Home teams", (s) => s[6] && { team: s[6].homeSide }],
  ];
  function wins(s, n, side) { return s.slice(0, n).filter((x) => x.won === side).length; }
  function lead(s, n, k) { const w = wins(s, n, "w"), l = n - w; return w === k ? "w" : l === k ? "l" : null; }
  const tally = (years) => RULES.map(([what, f]) => {
    let w = 0, l = 0;
    for (const y of years) { const hit = f(seriesGames[y]); if (hit) (what === "Home teams" ? hit.team === seriesGames[y][6].won : hit.team === "w") ? w++ : l++; }
    return { what, w, l };
  });
  const counted = tally(Object.keys(seriesGames).filter((y) => +y <= PRINTED)), printed = PT.scenarios.rows;
  // what the 1947-50 Finals (four series ESPN has no games for: 4-1, 4-2, 4-2, 4-2) must make up
  const gap = printed.map((p, i) => ({ what: p.what, w: p.w - counted[i].w, l: p.l - counted[i].l }));
  const ok = gap.every((g) => g.w >= 0 && g.l >= 0 && g.w + g.l <= 4) && gap[0].w + gap[0].l === 4 && gap[1].w + gap[1].l + gap[2].w + gap[2].l === 4 && gap[12].w + gap[12].l === 0 && printed.every((p, i) => p.what === RULES[i][0]);
  const pctOk = printed.every((p) => Math.abs(p.pct - Math.round((1000 * p.w) / (p.w + p.l)) / 10) < 1e-9);
  if (!ok || !pctOk) bad(`scenarios: printed minus the games 1951-${PRINTED}: ${JSON.stringify(gap)}`);
  else say(`scenarios (p. 58): every percentage is its own record; the games of 1951-${PRINTED} count to the printed numbers less what the four Finals of 1947-50 hold (${gap.map((g) => `${g.w}-${g.l}`).join(", ")}), which ESPN does not have; every Game 7 is from 1951 on and agrees exactly`);
  const plus = tally([NOW]);
  const rows = printed.map((p, i) => {
    const w = p.w + plus[i].w, l = p.l + plus[i].l, pct = Math.round((1000 * w) / (w + l)) / 10;
    const text = p.text.replace(/[\d.]+% of the time \(\d+-\d+\)/, `${pct === 100 ? "100" : pct.toFixed(1)}% of the time (${w}-${l})`);
    return plus[i].w + plus[i].l ? { ...p, w, l, pct, text, new: true, was: { pct: p.pct, w: p.w, l: p.l } } : { ...p };
  });
  put("scenarios", { ...base("scenarios"), through: NOW, rows });
  const c = rows.filter((r) => r.new);
  changed.push(`Series scenarios: ${byYear[NOW].winner.team} won Games 1 and 2 at ${byYear[NOW].loser.team}, led 2-1 and 3-1, and won. The records now: ${c.map((r) => `${r.what.replace(/^Teams that /, "").replace(/ of the NBA Finals| the NBA Finals/, "")} ${r.w}-${r.l} (was ${r.was.w}-${r.was.l})`).join("; ")}.`);
}
{
  // comebacks: the largest deficit the winner overcame, from ESPN's plays (2002 on); a game's plays are used only when
  // their score never goes down and ends on the box score's
  const pull = J(path.join(playsDir, "games.json")).games;
  const deficits = {};
  for (const g of pull) {
    const f = path.join(playsDir, "raw", `gameplays-${g.id}.json`);
    if (!fs.existsSync(f)) continue;
    const plays = J(f).plays || [];
    const pts = plays.filter((p) => p.home != null && p.away != null).map((p) => [Number(p.away), Number(p.home)]);
    const end = pts.at(-1), fits = end && end[0] === g.away.score && end[1] === g.home.score;
    const homeWon = g.home.score > g.away.score;
    let ma = 0, mh = 0, worst = 0, worstRaw = 0;
    for (const [a, h] of pts) { ma = Math.max(ma, a); mh = Math.max(mh, h); worst = Math.max(worst, homeWon ? ma - mh : mh - ma); worstRaw = Math.max(worstRaw, homeWon ? a - h : h - a); }
    const down = pts.some((p, i) => i && (p[0] < pts[i - 1][0] || p[1] < pts[i - 1][1]));
    deficits[g.date] = { usable: fits, worst, worstRaw, down, end: end ? `${end[0]}-${end[1]}` : "", final: `${g.away.score}-${g.home.score}`, winner: homeWon ? g.home.name : g.away.name, loser: homeWon ? g.away.name : g.home.name, id: g.id };
  }
  const nick = (full) => full.split(" ").at(-1);
  const gameNo = (d) => { const y = +d.slice(0, 4), list = seriesGames[y]; return list ? list.findIndex((x) => x.date === d) + 1 : null; };
  const rows = PT.comebacks.rows, issues = [], unproven = [], outside = [];
  const nb = (d, deficit) => { const r = NB.rows.find((x) => x.date === d && x.finals); if (!r || r.down !== deficit) { issues.push(`${d}: NBA.com's plays have ${r ? r.down : "no game"}`); return ""; } return `; NBA.com's play-by-play has ${r.down} as the largest gap of the game (${r.at})`; };
  const f98 = NB.rows.filter((x) => x.why === "1998-2001" && x.finals);
  if (NB.finalsGames1998to2001 !== 22 || NB.notUsable.length || f98.some((x) => x.down >= Math.min(...rows.map((r) => r.deficit)))) issues.push(`1998-2001 by NBA.com: ${NB.finalsGames1998to2001} Finals games; ${f98.map((x) => `${x.date} down ${x.down}`).join(", ")}`);
  for (const r of rows) {
    const d = iso(r.date), x = deficits[d];
    if (gameNo(d) !== r.game) issues.push(`${r.date}: Game ${gameNo(d)}`);
    if (!x) { unproven.push(`${r.date} (no plays)`); continue; }
    if (nick(x.winner) !== r.team || nick(x.loser) !== r.opp) issues.push(`${r.date}: ${x.winner} over ${x.loser}`);
    if (!x.usable) {
      // 0.309.0: Basketball-Reference's play-by-play, from the user's screenshot, where ESPN's plays are short
      const o = SHOTS.games.find((g) => g.date === d && g.down === r.deficit);
      if (o) outside.push(`${r.date} is Basketball-Reference's play-by-play (the user's screenshot, 12/9/26: ${o.shows.split("play-by-play: ")[1]}); ESPN's plays for that game are short of baskets (they stop ${x.end} for a ${x.final} final) and have their largest gap, ${x.worstRaw}, at the same play${nb(d, r.deficit)}`);
      else unproven.push(`${r.date} (ESPN's plays do not end on the final score)`);
      continue;
    }
    if (x.worst !== r.deficit) issues.push(`${r.date}: down ${x.worst} by ESPN's plays`);
  }
  const floor = Math.min(...rows.map((r) => r.deficit));
  const missing = Object.entries(deficits).filter(([d, x]) => +d.slice(0, 4) <= PRINTED && x.usable && x.worst >= floor && !rows.some((r) => iso(r.date) === d));
  if (issues.length || missing.length) bad(`comebacks: ${issues.join("; ")}; down ${floor}+ and not listed: ${missing.map(([d, x]) => `${d} ${x.worst}`).join(", ")}`);
  else say(`comebacks (p. 59): ${rows.length - unproven.length - outside.length} of ${rows.length} rows are ESPN's plays (deficit, teams, game number; each team's score taken as the most it has reached, so a play logged out of order cannot widen a gap); no other Finals game from 2002 to ${PRINTED} with usable plays has a winner who was down ${floor} or more. ${outside.length ? outside.join(". ") + ". " : ""}The ${NB.finalsGames1998to2001} Finals games of 1998 to 2001, which ESPN has no plays for, are NBA.com's play-by-play (read 12/9/26): no winner trailed by ${floor} or more. So the list is whole from 1998 to ${PRINTED}${unproven.length ? ". Not proven: " + unproven.join("; ") : ""}`);
  if (unproven.length) notProven.push(`Comebacks: ${unproven.join("; ")}.`);
  const add = fin26.map((g) => ({ g, x: deficits[g.date] })).filter(({ x }) => x && x.usable && x.worst >= floor);
  if (fin26.some((g) => !deficits[g.date]?.usable)) bad(`comebacks: a ${NOW} game without usable plays`);
  const newRows = add.map(({ g, x }) => ({ deficit: x.worst, team: nick(x.winner), opp: nick(x.loser), date: longDate(g.date), game: gameNo(g.date), new: true }));
  const all = [...rows, ...newRows].sort((a, b) => b.deficit - a.deficit || (a.new ? 1 : 0) - (b.new ? 1 : 0));
  put("comebacks", { ...base("comebacks"), rows: all });
  const big = newRows.sort((a, b) => b.deficit - a.deficit), top = rows[0], d = (r) => r.date.replace(/, \d{4}$/, "");
  const list = big.map((r, i) => `${i ? "" : "by "}${r.deficit} in Game ${r.game} (${d(r)})`);
  if (big.length) changed.push(`Comebacks: the ${big[0].team} won ${big.length === 1 ? "a game" : `${["", "", "two", "three", "four", "five"][big.length]} games`} they trailed by ${floor} or more: ${list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list.at(-1) : list[0]}.${big[0].deficit > top.deficit ? ` ${big[0].deficit} is the largest Finals comeback since 1998 (the ${top.team}' ${top.deficit} in ${top.date.slice(-4)} was the most).` : ""} The list keeps every comeback of ${floor} or more.`);
}
{
  // the longest games: two or more overtimes
  const long = hist.filter((g) => g.periods >= 6).map((g) => ({ date: g.date, ots: g.periods - 4, hi: Math.max(g.home.score, g.away.score), lo: Math.min(g.home.score, g.away.score) }));
  const rows = PT.longest.rows, issues = [];
  for (const r of rows) {
    const g = long.find((x) => x.date === iso(r.date)), m = /(\d+)-(\d+)$/.exec(r.result);
    if (!g || g.ots !== r.ots || g.hi !== +m[1] || g.lo !== +m[2]) issues.push(`${r.date}: ${JSON.stringify(g)}`);
  }
  const extra = long.filter((g) => !rows.some((r) => iso(r.date) === g.date));
  if (issues.length || extra.length) bad(`longest: ${issues.join("; ")}; not listed: ${JSON.stringify(extra)}`);
  else say(`longest (p. 59): the ${rows.length} games are every Finals game ESPN has with two or more overtimes (1951 on), with the same scores; ${NOW} had no overtime`);
  if (fin26.some((g) => g.periods > 4)) bad("longest: a 2026 overtime game");
  put("longest", { ...base("longest"), rows });

  // Game 7s
  const g7 = R.filter((r) => r.year <= PRINTED && r.games[0] + r.games[1] === 7).map((r) => r.year).sort((a, b) => b - a), issues7 = [];
  if (!same(g7, PT.game7s.rows.map((r) => r.year))) issues7.push(`years ${g7}`);
  let home = 0, away = 0;
  for (const row of PT.game7s.rows) {
    const m = /^(.+?) (?:def\.|defeat) (.+?) (\d+)-(\d+)(?: \((?:\d )?OT\))?$/.exec(row.result.replace(/92-81$/, row.year === 1955 ? "92-91" : "92-81")), r = byYear[row.year], last = seriesGames[row.year]?.at(-1);
    if (!m) { issues7.push(`${row.year}: ${row.result}`); continue; }
    const wHome = m[1] === m[1].toUpperCase(), lHome = m[2] === m[2].toUpperCase();
    if (wHome === lHome) issues7.push(`${row.year}: which team was at home?`);
    wHome ? home++ : away++;
    if (!isTeam(m[1].toLowerCase(), r.winner.team) || !isTeam(m[2].toLowerCase(), r.loser.team)) issues7.push(`${row.year}: ${m[1]} over ${m[2]}`);
    const g = last?.g;
    if (g && (Math.max(g.home.score, g.away.score) !== +m[3] || Math.min(g.home.score, g.away.score) !== +m[4])) issues7.push(`${row.year}: ESPN ${g.home.score}-${g.away.score}`);
    if (g && row.year >= 1994 && (last.homeSide === "w") !== wHome) issues7.push(`${row.year}: ESPN has the other team at home`);
    if (g && row.year < 1994 && (last.homeSide === "w") !== wHome) notProven.push(`Game 7 of ${row.year}: ESPN puts the other team at home (its sides before 1994 are not used).`);
  }
  const intro = /There have been 20 Game 7s/.test(PT.game7s.intro) && /home team has a 16-4 record/.test(PT.game7s.intro) && home === 16 && away === 4;
  const scen = tables.scenarios.rows.at(-1);
  if (issues7.length || !intro || scen.was?.w !== undefined || scen.w !== home || scen.l !== away) bad(`game7s: ${issues7.join("; ")}; home ${home}-${away}`);
  else say(`game7s (p. 60): the ${g7.length} Game 7s are the results' seven-game Finals, with ESPN's scores; the capitals make the home teams ${home}-${away}, as the intro and p. 58 say; ESPN's home teams agree from 1994 on`);
  put("game7s", { ...base("game7s"), rows: PT.game7s.rows.map((r) => (r.year === 1955 ? { ...r, result: r.result.replace(/92-81$/, "92-91"), printed: "92-81" } : r)) });
}

// ---------------------------------------------------------------- 4. the best regular seasons
const FR_ABBR = { "Atlanta Hawks": "ATL", "Boston Celtics": "BOS", "Brooklyn Nets": "BKN", "Chicago Bulls": "CHI", "Cleveland Cavaliers": "CLE", "Dallas Mavericks": "DAL", "Denver Nuggets": "DEN",
  "Detroit Pistons": "DET", "Golden State Warriors": "GSW", "Houston Rockets": "HOU", "Indiana Pacers": "IND", "Los Angeles Lakers": "LAL", "Miami Heat": "MIA", "Milwaukee Bucks": "MIL",
  "New York Knicks": "NYK", "Oklahoma City Thunder": "OKC", "Orlando Magic": "ORL", "Philadelphia 76ers": "PHI", "Phoenix Suns": "PHX", "Portland Trail Blazers": "POR", "Sacramento Kings": "SAC",
  "San Antonio Spurs": "SAS", "Toronto Raptors": "TOR", "Utah Jazz": "UTA", "Washington Wizards": "WAS" };
const ABBR_FR = Object.fromEntries(Object.entries(FR_ABBR).map(([k, v]) => [v, k]));
const rec = (abbr, s) => (TS[abbr] || []).find((x) => x[0] === s);
const placeOf = (abbr, s) => { const me = rec(abbr, s); if (!me) return null; const p = me[1] / (me[1] + me[2]); return 1 + Object.keys(TS).filter((k) => { const o = rec(k, s); return o && o[1] / (o[1] + o[2]) > p + 1e-12; }).length; };
{
  const all = [];
  for (const [abbr, list] of Object.entries(TS)) for (const [s, w, l] of list) if (w / (w + l) >= 0.8 - 1e-12) all.push({ abbr, season: s, w, l });
  const rows = PT.best.rows, issues = [];
  for (const r of rows) {
    const hit = all.find((x) => x.season === r.season && x.w === r.w && x.l === r.l);
    if (!hit && r.team !== "Washington Capitols") { issues.push(`${r.team} ${r.season}`); continue; }
    if ((r.w / (r.w + r.l)).toFixed(3).replace(/^0/, "") !== r.pct) issues.push(`${r.team} ${r.season}: ${r.pct}`);
    const y = yearOf(r.season), g = byYear[y], f = hit ? ABBR_FR[hit.abbr] : "Washington Capitols";
    const expect = g.winnerFranchise === f ? "Won NBA Finals" : g.loserFranchise === f ? "Lost NBA Finals" : null;
    if (expect ? r.result !== expect : /NBA Finals/.test(r.result)) issues.push(`${r.team} ${r.season}: ${r.result}`);
    const s = S84[y];
    if (s && /(Eastern|Western) Finals/.test(r.result) && ![s.east.l, s.west.l].some((c) => cityFr(c, y) === f)) issues.push(`${r.team} ${r.season}: ${r.result}`);
  }
  const extra = all.filter((x) => +x.season.slice(0, 4) + 1 <= PRINTED && !rows.some((r) => r.season === x.season && r.w === x.w && r.l === x.l));
  const won = rows.filter((r) => r.result === "Won NBA Finals").length;
  if (issues.length || extra.length || rows.length !== 19 || won !== 13) bad(`best: ${issues.join("; ")}; not listed ${JSON.stringify(extra)}; ${rows.length} rows, ${won} won`);
  else say(`best (p. 61): the 18 seasons of .800 or better in the NBA Guide's standings are the 18 rows of clubs still playing (the 19th, the 1946-47 Washington Capitols, folded); every Finals result is the results' and every conference finals loss since 1984 is p. 56's; 13 won the title, as the intro says`);
  const best26 = Object.keys(TS).map((k) => ({ k, r: rec(k, season(NOW)) })).filter((x) => x.r).sort((a, b) => b.r[1] / (b.r[1] + b.r[2]) - a.r[1] / (a.r[1] + a.r[2]))[0];
  if (best26.r[1] / (best26.r[1] + best26.r[2]) >= 0.8) bad(`best: ${best26.k} ${best26.r} in ${season(NOW)}`);
  put("best", { ...base("best"), rows, after: `No club reached .800 in ${season(NOW)}; the best was ${ABBR_FR[best26.k]}, ${best26.r[1]}-${best26.r[2]} (.${String(Math.round((1000 * best26.r[1]) / (best26.r[1] + best26.r[2])))}).` });

  // the two best records in the Finals
  const want = [], issuesM = [];
  for (const r of R.filter((x) => x.year >= 1950)) {
    const s = season(r.year), a = FR_ABBR[r.winnerFranchise], b = FR_ABBR[r.loserFranchise], pa = placeOf(a, s), pb = placeOf(b, s);
    if (pa == null || pb == null) { issuesM.push(`${r.year}: no record`); continue; }
    if ((pa === 1 && pb <= 2) || (pb === 1 && pa <= 2)) want.push({ year: r.year, wPlace: pa, lPlace: pb, tied: pa === 1 && pb === 1, games: r.games[0] + r.games[1], r });
  }
  const rows2 = PT.bestMet.rows;
  for (const w of want.filter((x) => x.year <= PRINTED)) {
    const p = rows2.find((x) => x.year === w.year);
    if (!p || p.wPlace !== w.wPlace || p.lPlace !== w.lPlace || p.tied !== w.tied || p.games !== w.games || p.w !== w.r.winner.team || p.l !== w.r.loser.team) issuesM.push(`${w.year}: ${JSON.stringify(p)} / places ${w.wPlace}, ${w.lPlace}`);
    if ((w.wPlace === 1) !== !!w.r.winner.best || (w.lPlace === 1) !== !!w.r.loser.best) issuesM.push(`${w.year}: p. 17's best-record mark`);
  }
  const extra2 = rows2.filter((p) => !want.some((w) => w.year === p.year));
  const outright = rows2.filter((x) => !x.tied), up = outright.filter((x) => x.wPlace === 1).length, down = outright.filter((x) => x.lPlace === 1).length;
  const introOk = /met in the NBA Finals 19 times/.test(PT.bestMet.intro) && /12-5/.test(PT.bestMet.intro) && /have met twice/.test(PT.bestMet.intro) && rows2.length === 19 && up === 12 && down === 5 && rows2.filter((x) => x.tied).length === 2;
  if (issuesM.length || extra2.length || !introOk) bad(`bestMet: ${issuesM.join("; ")}; not two best: ${extra2.map((x) => x.year)}; ${up}-${down}`);
  else say(`bestMet (p. 61): every Finals from 1950 to ${PRINTED} between the best record and the second best (or two tied for the best) in the NBA Guide's standings is listed and no other is, with the same places and games; the best record is 12-5 against the second, and two met tied for the best, as the intro says. Clubs that folded are not in those standings, so for 1950-54 the places leave them out.`);
  const r26 = byYear[NOW], pw = placeOf(FR_ABBR[r26.winnerFranchise], season(NOW)), pl = placeOf(FR_ABBR[r26.loserFranchise], season(NOW));
  put("bestMet", { ...base("bestMet"), rows: rows2, after: `${NOW}: ${r26.loser.team} had the ${pl === 2 ? "second-best" : `No. ${pl}`} record and ${r26.winner.team} the ${pw === 6 ? "sixth-best (tied)" : `No. ${pw}`}, so the list does not change.` });
}

// ---------------------------------------------------------------- 5. players
// ESPN's box scores (1994 on; 1995 lacks Game 4, 2001 lacks Games 1-4): who was on a Finals team and who played
const boxes = {};
for (const g of [...hist, ...fin26]) {
  const y = +g.date.slice(0, 4), r = byYear[y];
  if (!r || y < 1994 || !(g.players || []).length) continue;
  for (const p of g.players) {
    const team = g[p.side], side = sameTeam(team.name, r.winner.team) ? "w" : "l";
    const k = norm(p.name), b = ((boxes[y] ||= {})[k] ||= { name: p.name, side, team: team.abbr, gp: 0, rows: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, td: [] });
    b.rows++;
    if (!p.played) continue;
    b.gp++;
    for (const s of ["pts", "reb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]) b[s] += Number(p[s]) || 0;
    if (["pts", "reb", "ast", "stl", "blk"].filter((s) => (Number(p[s]) || 0) >= 10).length >= 3) b.td.push(g.date);
  }
}
const boxYears = Object.keys(boxes).map(Number).sort((a, b) => a - b);
const careerOf = (k) => {
  const ys = boxYears.filter((y) => boxes[y][k]);
  return { ys, played: ys.filter((y) => boxes[y][k].gp > 0), titles: ys.filter((y) => boxes[y][k].side === "w"), td: ys.flatMap((y) => boxes[y][k].td) };
};
const allKeys = [...new Set(boxYears.flatMap((y) => Object.keys(boxes[y])))];
// six Finals in a row that p. 63 leaves out (errata), with their teams as the page prints a team
const STREAK_ADD = [norm("Andre Iguodala"), norm("James Jones")], TEAM_RUN = { [norm("Andre Iguodala")]: "Golden State/Miami", [norm("James Jones")]: "Miami/Cleveland" };
const run = (ys) => { let best = [], cur = []; for (const y of ys) { cur = cur.length && y === cur.at(-1) + 1 ? [...cur, y] : [y]; if (cur.length > best.length) best = cur; } return best; };
{
  // titles, Finals and Finals in a row: the players whose whole Finals career is in the box scores (first Finals 1995 on)
  const full = (k) => { const c = careerOf(k); return c.ys.length && c.ys[0] >= 1995 ? c : null; };
  const issues = [], checked = [];
  // a title list prints its years: only a player whose titles are all from 1994 on can be counted from the box scores
  for (const r of PT.playerTitles.rows) { const ys = (r.teams.match(/\b(19|20)\d\d\b/g) || []).map(Number); const c = careerOf(norm(r.player)); if (ys.length && Math.min(...ys) >= 1994) { checked.push(r.player); if (c.titles.filter((y) => y <= PRINTED).length !== r.titles) issues.push(`${r.player}: ${c.titles.length} titles`); } }
  for (const r of PT.playerFinals.rows) { const c = full(norm(r.player)); if (c) { checked.push(r.player); if (c.played.filter((y) => y <= PRINTED).length !== r.n) issues.push(`${r.player}: ${c.played.length} Finals`); } }
  for (const r of PT.playerFinalsStreak.rows) { const c = full(norm(r.player)); if (c) { checked.push(r.player); const b = run(c.played.filter((y) => y <= PRINTED)); if (b.length !== r.n || `${b[0]}-${String(b.at(-1)).slice(2)}` !== r.years) issues.push(`${r.player}: ${b.length} (${b[0]}-${b.at(-1)})`); } }
  const minT = Math.min(...PT.playerTitles.rows.map((r) => r.titles)), minF = Math.min(...PT.playerFinals.rows.map((r) => r.n)), minS = Math.min(...PT.playerFinalsStreak.rows.map((r) => r.n));
  const listed = (rows, k) => rows.some((r) => norm(r.player) === k);
  for (const k of allKeys) {
    const c = careerOf(k);
    if (c.titles.length >= minT && !listed(PT.playerTitles.rows, k)) issues.push(`${k}: ${c.titles.length} titles, not listed`);
    if (c.played.length >= minF && !listed(PT.playerFinals.rows, k)) issues.push(`${k}: ${c.played.length} Finals, not listed`);
    if (run(c.played.filter((y) => y <= PRINTED)).length >= minS && !listed(PT.playerFinalsStreak.rows, k) && !STREAK_ADD.includes(k)) issues.push(`${k}: ${run(c.played).length} Finals in a row, not listed`);
  }
  const streakAdd = STREAK_ADD.map((k) => { const c = careerOf(k), b = run(c.played.filter((y) => y <= PRINTED)), last = boxes[b.at(-1)][k]; return { player: last.name, team: TEAM_RUN[k], n: b.length, years: `${b[0]}-${String(b.at(-1)).slice(2)}`, added: "not on p. 63" }; });
  if (streakAdd.some((x) => x.n !== minS)) bad(`playerFinalsStreak: ${JSON.stringify(streakAdd)}`);
  // Robert Horry's first Finals were 1994, the first year of the box scores; his seven titles are all in them
  const horry = careerOf(norm("Robert Horry"));
  if (horry.titles.length !== 7) issues.push(`Robert Horry: ${horry.titles.length} titles`); else checked.push("Robert Horry");
  if (issues.length) bad(`players' titles and Finals: ${issues.join("; ")}`);
  else say(`playerTitles, playerFinals, playerFinalsStreak (p. 63): ${[...new Set(checked)].join(", ")} agree with ESPN's box scores, and nobody in them (1994-${NOW}) reaches a list without being on it`);
  for (const k of ["playerTitles", "playerFinals"]) put(k, { ...base(k), rows: PT[k].rows });
  put("playerFinalsStreak", { ...base("playerFinalsStreak"), rows: [...PT.playerFinalsStreak.rows, ...streakAdd].sort((a, b) => b.n - a.n || lastName(a.player).localeCompare(lastName(b.player))) });

  // seasons before a first title or Finals: the NBA Guide's seasons (1979-80 on) for the players it has
  const seasonsOf = (name) => (CAREER[name] || []).filter((x) => x[1] > 0).map((x) => x[0]);
  const wIssues = [], wChecked = [];
  for (const key of ["waitTitle", "waitFinals"]) for (const r of PT[key].rows) {
    const s = seasonsOf(r.player);
    if (!s.length) continue;
    const n = s.filter((x) => x >= r.from && x <= r.to).length;
    if (n !== r.seasons || s[0] !== r.from) wIssues.push(`${key} ${r.player}: ${n} seasons from ${s[0]}`); else wChecked.push(`${r.player} (${key === "waitTitle" ? "title" : "Finals"})`);
  }
  // 2026: the Knicks' champions and every first-Finals player of both teams who played
  const mins = { waitTitle: Math.min(...PT.waitTitle.rows.map((r) => r.seasons)), waitFinals: Math.min(...PT.waitFinals.rows.map((r) => r.seasons)) };
  const cands = [];
  for (const [k, b] of Object.entries(boxes[NOW])) {
    const s = seasonsOf(b.name), n = s.filter((x) => x <= season(NOW)).length, before = careerOf(k).played.filter((y) => y < NOW);
    if (b.side === "w" && n >= mins.waitTitle) cands.push(`${b.name} (${n} seasons, champion)`);
    if (!before.length && n >= mins.waitFinals) cands.push(`${b.name} (${n} seasons, first Finals, ${b.gp ? "played" : "did not play"})`);
    if (!s.length) wIssues.push(`${b.name}: no seasons in the NBA Guide`);
  }
  if (wIssues.length) bad(`waits: ${wIssues.join("; ")}`);
  else say(`waitTitle, waitFinals (p. 64): ${wChecked.length} rows agree with the NBA Guide's seasons (${wChecked.join(", ")}); the others played before its year-by-year lines begin (1979-80) or are not in it. ${NOW}: ${cands.join("; ") || "nobody"}`);
  const biyombo = cands.find((c) => /did not play/.test(c));
  put("waitTitle", { ...base("waitTitle"), rows: PT.waitTitle.rows, after: `${NOW}: no Knick had played ${mins.waitTitle} seasons.` });
  put("waitFinals", { ...base("waitFinals"), rows: PT.waitFinals.rows, after: `${NOW}: nobody in a first Finals had played ${mins.waitFinals} seasons and played in it${biyombo ? ` (${biyombo.replace(/ \(.*/, "")}, in his ${/(\d+) seasons/.exec(biyombo)[1]}th season, was on San Antonio's Finals roster and did not play)` : ""}.` });

  // playoff games without a title or a Finals: who the 2026 Finals take off the lists
  for (const key of ["noTitle", "noTitleActive", "noFinals", "noFinalsActive"]) {
    const rows = PT[key].rows, title = /noTitle/.test(key), out = [];
    for (const r of rows) {
      const c = careerOf(norm(r.player)), before = (title ? c.titles : c.played).filter((y) => y <= PRINTED);
      if (before.length) bad(`${key}: ${r.player} has a ${title ? "title" : "Finals game"} in the box scores (${before})`);
      const b = boxes[NOW][norm(r.player)];
      if (b && (title ? b.side === "w" : b.gp > 0)) out.push(r.player);
    }
    const kept = rows.filter((r) => !out.includes(r.player));
    put(key, { ...base(key), rows: kept, gone: rows.filter((r) => out.includes(r.player)).map((r) => ({ ...r, why: title ? `won the ${NOW} title` : `played in the ${NOW} Finals` })) });
    if (out.length) changed.push(`${PT[key].title}: ${out.join(" and ")} come off (${title ? "champions" : "played in the Finals"}); the list's next players are not known here (it would take every active player's playoff games), so it now has ${kept.length} rows.`);
  }
  say(`noTitle, noFinals (p. 64): nobody on the four lists has a title or a Finals game in the box scores (1994-${PRINTED}); ${NOW} takes off the players named in "What changed"`);
  for (const k of ["brothers", "fathersSons", "playerAndCoach"]) put(k, { ...base(k), rows: PT[k].rows });
  // 0.309.0: each printed title year against the NBA Guide's year-by-year player lines (tools/postseason/check-title-lists.py)
  const ROWS_SAY = "the NBA Guide's year-by-year pages have the player's regular-season line with that season's champion";
  for (const [k, what] of [["brothers", "brothers"], ["fathersSons", "fathers and sons"], ["playerAndCoach", "men"]]) {
    const P = TL[k].people, n = P.reduce((a, p) => a + p.printed.length, 0), ok = P.reduce((a, p) => a + p.withChampion.length, 0);
    if (P.some((p) => p.noRow.length)) bad(`${k}: no line with the champion: ${P.filter((p) => p.noRow.length).map((p) => `${p.name} ${p.noRow.join(", ")}`).join("; ")}`);
    if (P.length !== (k === "brothers" ? 7 : k === "fathersSons" ? PT[k].rows.length * 2 : PT[k].rows.length)) bad(`${k}: ${P.length} people checked`);
    // 0.312.0: how much of that season he played, from NBA.com's box scores
    const mon = (d) => `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+d.slice(5, 7) - 1]} ${+d.slice(8)}, ${d.slice(0, 4)}`;
    const how = (p) => (p.thatSeason || []).map((t) => ` (${t.year}: ${t.games} game${t.games === 1 ? "" : "s"} for it, the last on ${mon(t.last)}, and ${t.playoffGames ? t.playoffGames + " in" : "none in"} that year's playoffs, by NBA.com's box scores)`).join("");
    const extra = P.filter((p) => p.rowNotPrinted.length).map((p) => `${p.name} also has a line with the ${p.rowNotPrinted.join(", ")} champion${p.rowNotPrinted.length > 1 ? "s" : ""}${how(p)}, which the guide does not count for him (a line is a regular-season line; it does not show he was on the roster for the title)`);
    const tail = k === "playerAndCoach"
      ? `; of the ${TL[k].championCoaches} head coaches with a title, ${TL[k].otherCoachesWithAChampionLine.length ? "these others have a line with a champion: " + TL[k].otherCoachesWithAChampionLine.map((c) => c.coach).join(", ") : "no other has a player's line with a champion, so the list is whole by this count"}`
      : k === "fathersSons" ? "; outside, ESPN counts five such pairs and Wikipedia's list of fathers and sons names these five (read 12/9/26)" : "; that no other family belongs is not proven: the files do not say who is whose brother";
    say(`${k} (p. ${TL[k].page}): for all ${n} title years printed for these ${P.length} ${what}, ${ROWS_SAY}${extra.length ? "; " + extra.join("; ") : ""}${tail}`);
  }
  notProven.push("Brothers (p. 65): that no other pair of brothers has won titles as players (nothing on file says who is whose brother, and no outside list was found). The people lists of pp. 65 and 71 are checked for who was with which champion from regular-season lines, which do not show a title roster; 2026 adds no one to them, checked by hand against the Knicks' Finals roster and Mike Brown's career (he did not play in the NBA).");
}
{
  // single-Finals leaders: the box scores from 1994 (the series 1995 and 2001 lack games, so they are left out of the search)
  const M = P.leadMinimums, LISTS = {
    lead_ppg: { stat: "pts", avg: "ppg", d: 1 }, lead_rpg: { stat: "reb", avg: "rpg", d: 1 }, lead_apg: { stat: "ast", avg: "apg", d: 1 }, lead_spg: { stat: "stl", avg: "spg", d: 2 }, lead_bpg: { stat: "blk", avg: "bpg", d: 2 },
    lead_fgPct: { m: "fgm", a: "fga", min: M.fgm }, lead_fg3Pct: { m: "fg3m", a: "fg3a", min: M.fg3m }, lead_ftPct: { m: "ftm", a: "fta", min: M.ftm },
  };
  const ABB = { NY: "NYK", SA: "SAS" };
  const val = (b, L) => (L.stat ? b[L.stat] / b.gp : b[L.a] ? b[L.m] / b[L.a] : 0);
  const shown = (b, L) => (L.stat ? fmt(val(b, L), L.d) : fmt(val(b, L), 3));
  const qualifies = (b, L) => b.gp >= M.games && (L.stat || b[L.m] >= L.min);
  const summary = [];
  for (const [key, L] of Object.entries(LISTS)) {
    const rows = PT[key].rows, issues = [], checked = [];
    const lastV = (r) => +(L.stat ? r[L.avg] : r.pct);
    const exact = (r) => (L.stat ? r[L.stat] / r.games : r[L.m] / r[L.a]);
    const floor = Math.min(...rows.map(exact));
    for (const r of rows) {
      const y = yearOf(r.season), b = boxes[y]?.[norm(r.player)];
      if (!b || y === 1995 || y === 2001) continue;
      const tot = L.stat ? b[L.stat] === r[L.stat] : b[L.m] === r[L.m] && b[L.a] === r[L.a];
      if (b.gp !== r.games || !tot || shown(b, L) !== (L.stat ? r[L.avg] : r.pct)) issues.push(`${r.player} ${r.season}: ${b.gp} games, ${JSON.stringify(L.stat ? b[L.stat] : [b[L.m], b[L.a]])}`); else checked.push(r.player);
    }
    for (const y of boxYears.filter((y) => y <= PRINTED && y !== 1995 && y !== 2001)) for (const [k, b] of Object.entries(boxes[y])) {
      if (qualifies(b, L) && val(b, L) >= floor - 1e-12 && !rows.some((r) => yearOf(r.season) === y && norm(r.player) === k)) issues.push(`${b.name} ${y}: ${shown(b, L)}, not listed`);
    }
    // print order: the number, then the last name
    const sorted = [...rows].sort((a, b) => lastV(b) - lastV(a) || lastName(a.player).localeCompare(lastName(b.player)));
    const orderOk = same(sorted, rows);
    if (issues.length || !orderOk) bad(`${key}: ${issues.join("; ")}${orderOk ? "" : "; not in the printed order"}`);
    summary.push(`${key.replace("lead_", "")} ${checked.length}`);
    // 2026: from the Finals' own totals (nba-finals.json), each player's team from the box scores
    const add = FIN.finals2026.filter((b) => qualifies(b, L) && val(b, L) >= floor - 1e-12).map((b) => {
      const team = ABB[boxes[NOW][norm(b.name)]?.team] || boxes[NOW][norm(b.name)]?.team;
      return L.stat ? { player: b.name, team, season: season(NOW), games: b.gp, [L.stat]: b[L.stat], [L.avg]: shown(b, L), new: true } : { player: b.name, team, season: season(NOW), games: b.gp, [L.m]: b[L.m], [L.a]: b[L.a], pct: shown(b, L), new: true };
    });
    const all = [...rows, ...add].sort((a, b) => lastV(b) - lastV(a) || lastName(a.player).localeCompare(lastName(b.player)));
    put(key, { ...base(key), rows: all, ...(key === "lead_ppg" ? { minimums: M } : {}) });
    for (const a of add) changed.push(`${PT[key].title.replace(/^NBA Finals leaders in a single season: /, "Single-Finals ")}: ${a.player} (${L.stat ? `${a[L.avg]}, ${a[L.stat]} in ${a.games} games` : `${a.pct}, ${a[L.m]} of ${a[L.a]}`}) goes in at No. ${all.indexOf(a) + 1}.`);
  }
  say(`single-Finals leaders (pp. 66-67): rows checked against ESPN's box totals (games, totals, average): ${summary.join(", ")}; nobody in the box scores of 1994-${PRINTED} (less 1995 and 2001) is at or above a list's last value without being on it; every list is in the printed order (the number, then the last name)`);
}
{
  // 40- and 50-point games: both books' lists of every 40-point Finals game (the Finals Guide pp. 19-21 with 2026 added, the NBA Guide p. 180)
  const fg = FIN.singleGame.all.pts.rows.map((r) => ({ name: r.name, date: r.date, pts: r.pts }));
  const nb = BESTS.pts.games.map((r) => ({ name: r.player, date: iso(r.date), pts: r.value }));
  const tally = (list, min) => { const o = {}; for (const r of list) if (r.pts >= min) { const t = (o[norm(r.name)] ||= { name: r.name, n: 0, last: "" }); t.n++; if (r.date > t.last) t.last = r.date; } return o; };
  for (const [key, min] of [["pts40", 40], ["pts50", 50]]) {
    const a = tally(fg, min), b = tally(nb, min), rows = PT[key].rows, issues = [];
    if (!same(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.n]).sort()), Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.n]).sort()))) issues.push("the two books' 40-point lists differ");
    const a25 = tally(fg.filter((r) => +r.date.slice(0, 4) <= PRINTED), min);
    for (const r of rows) { const t = a25[norm(r.player)]; if (!t || t.n !== r.n || t.last !== iso(r.last)) issues.push(`${r.player}: ${t ? `${t.n}, last ${t.last}` : "none"}`); }
    const floor = Math.min(...rows.map((r) => r.n));
    const missing = Object.entries(a25).filter(([k, t]) => t.n >= floor && !rows.some((r) => norm(r.player) === k));
    const firstName = (n) => norm(n.split(" ")[0]);
    const sorted = [...rows].sort((x, y) => y.n - x.n || firstName(x.player).localeCompare(firstName(y.player)));
    if (!same(sorted, rows)) issues.push("not in the printed order (the number, then the first name)");
    const known = key === "pts40" ? ["curry", "havlicek", "wade", "mikan", "irving"] : [];
    const unknown = missing.filter(([k]) => !known.some((s) => k.endsWith(s)));
    if (issues.length || unknown.length || missing.length !== known.length) bad(`${key}: ${issues.join("; ")}; not on p. 68: ${missing.map(([, t]) => `${t.name} ${t.n}`).join(", ")}`);
    else say(`${key} (p. 68): every printed count and last date is the guide's own list of 40-point games (pp. 19-21), which is the NBA Guide's (p. 180) game for game${missing.length ? `; ${missing.map(([, t]) => t.name).join(", ")} also have ${floor} and are not printed (errata)` : ""}`);
    const a26 = tally(fg, min), add = missing.map(([k, t]) => ({ player: t.name, n: t.n, last: longDate(t.last), added: "not on p. 68" }));
    const now = [...rows, ...add].map((r) => { const t = a26[norm(r.player)]; return t.n !== r.n ? { ...r, n: t.n, last: longDate(t.last), new: true, was: { n: r.n, last: r.last } } : r; })
      .sort((x, y) => y.n - x.n || firstName(x.player).localeCompare(firstName(y.player)));
    const new26 = Object.entries(a26).filter(([k, t]) => t.n >= floor && !now.some((r) => norm(r.player) === k));
    if (new26.length) bad(`${key}: ${NOW} puts ${new26.map(([, t]) => t.name)} on the list`);
    put(key, { ...base(key), rows: now });
  }
  const brunson = fg.filter((r) => r.date.startsWith(String(NOW)) && r.pts >= 40);
  changed.push(brunson.length ? `40-point games: ${brunson.map((r) => `${r.name} scored ${r.pts} (${longDate(r.date)})`).join("; ")}, the only 40-point game${brunson.length > 1 ? "s" : ""} of the ${NOW} Finals; one does not reach the list (two or more).` : `40-point games: none in the ${NOW} Finals.`);

  // triple-doubles: ESPN's box scores for players whose Finals were all from 1995 on; the NBA Guide's record book has the top two
  const book = BOOK.find((t) => t.book === "Finals" && /Most triple-doubles, career/.test(t.title)).entries.map((e) => ({ name: e.holder, n: +e.value }));
  const rows = PT.tripleDoubles.rows, issues = [], checked = [];
  for (const e of book) { const r = rows.find((x) => norm(x.player) === norm(e.name)); if (!r || r.n !== e.n) issues.push(`the NBA Guide: ${e.name} ${e.n}`); }
  for (const r of rows) {
    const c = careerOf(norm(r.player));
    if (!c.ys.length || c.ys[0] < 1995) continue;
    const td = c.td.filter((d) => +d.slice(0, 4) <= PRINTED).sort();
    if (td.length !== r.n || td.at(-1) !== iso(r.last)) issues.push(`${r.player}: ${td.length}, last ${td.at(-1)}`); else checked.push(r.player);
  }
  const floor = Math.min(...rows.map((r) => r.n));
  for (const k of allKeys) { const c = careerOf(k); if (c.ys[0] >= 1995 && c.td.filter((d) => +d.slice(0, 4) <= PRINTED).length >= floor && !rows.some((r) => norm(r.player) === k)) issues.push(`${k}: ${c.td.length}, not listed`); }
  const one = PT.tripleDoublesOneFinals.rows, oneIssues = [];
  for (const y of boxYears.filter((y) => y <= PRINTED)) for (const [k, b] of Object.entries(boxes[y])) {
    const r = one.find((x) => x.year === y && norm(x.player) === k);
    if (b.td.length >= 2 && !r) oneIssues.push(`${b.name} ${y}: ${b.td.length}, not listed`);
    if (r && b.td.length !== r.n) oneIssues.push(`${b.name} ${y}: ${b.td.length}`);
  }
  const td26 = Object.values(boxes[NOW]).filter((b) => b.td.length);
  if (issues.length || oneIssues.length) bad(`triple-doubles: ${[...issues, ...oneIssues].join("; ")}`);
  else say(`tripleDoubles (p. 68): LeBron James 11 and Magic Johnson 8 are the NBA Guide's record book; ${checked.join(", ")} agree with the box scores (count and last date); no one whose Finals are all in them (1995 on) has ${floor} without being listed; tripleDoublesOneFinals: every row from 1994 on is the box scores and no one else had two in one Finals. ${NOW}: ${td26.length ? td26.map((b) => `${b.name} ${b.td.length}`).join(", ") : "no triple-double"}`);
  if (td26.length) bad("triple-doubles: 2026 has one; add it");
  put("tripleDoubles", { ...base("tripleDoubles"), rows });
  put("tripleDoublesOneFinals", { ...base("tripleDoublesOneFinals"), rows: one });
}

// ---------------------------------------------------------------- 6. coaches
{
  const titles = {}, finals = {}, years = {};
  for (const r of R) for (const [c, won, team] of [[r.winner.coach, true, r.winnerFranchise], [r.loser.coach, false, r.loserFranchise]]) {
    (finals[c] ||= []).push(r.year); (years[c] ||= []).push({ year: r.year, won, team });
    if (won) (titles[c] ||= []).push(r.year);
  }
  const upTo = (ys, y) => ys.filter((x) => x <= y);
  const spans = (s) => s.split(/;\s*/).flatMap((part) => part.replace(/^[^:]*:\s*/, "").split(/,\s*/)).flatMap((t) => {
    const m = /^(\d{4})(?:-(\d{2,4}))?$/.exec(t.trim()); if (!m) return [NaN];
    const a = +m[1], b = m[2] ? (m[2].length === 4 ? +m[2] : +(m[1].slice(0, 2) + m[2])) : a; return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
  const issues = [];
  for (const r of PT.coachTitles.rows) { const t = upTo(titles[r.coach] || [], PRINTED); if (t.length !== r.titles || !same(spans(r.teams), t)) issues.push(`coachTitles ${r.coach}: ${t}`); }
  for (const r of PT.coachFinals.rows) { const t = upTo(finals[r.coach] || [], PRINTED); if (t.length !== r.n) issues.push(`coachFinals ${r.coach}: ${t.length}`); }
  for (const r of PT.coachFinalsStreak.rows) { const b = run(upTo(finals[r.coach] || [], PRINTED)); if (b.length !== r.n || `${b[0]}-${String(b.at(-1)).slice(2)}` !== r.years) issues.push(`coachFinalsStreak ${r.coach}: ${b}`); }
  const minT = Math.min(...PT.coachTitles.rows.map((r) => r.titles)), minF = Math.min(...PT.coachFinals.rows.map((r) => r.n)), minS = Math.min(...PT.coachFinalsStreak.rows.map((r) => r.n));
  for (const c of Object.keys(finals)) {
    if (upTo(titles[c] || [], PRINTED).length >= minT && !PT.coachTitles.rows.some((r) => r.coach === c)) issues.push(`${c}: titles, not listed`);
    if (upTo(finals[c], PRINTED).length >= minF && !PT.coachFinals.rows.some((r) => r.coach === c)) issues.push(`${c}: Finals, not listed`);
    if (run(upTo(finals[c], PRINTED)).length >= minS && !PT.coachFinalsStreak.rows.some((r) => r.coach === c)) issues.push(`${c}: Finals in a row, not listed`);
    if (titles[c]?.length >= minT && !(upTo(titles[c], PRINTED).length >= minT)) issues.push(`${c}: reaches the titles list in ${NOW}`);
  }
  if (issues.length) bad(`coach lists: ${issues.join("; ")}`);
  else say(`coachTitles, coachFinals, coachFinalsStreak (p. 69): every count, year and run is the results counted, and no other coach reaches a list; ${byYear[NOW].winner.coach} now has 1 title in 2 Finals, ${byYear[NOW].loser.coach} 0 in 1`);
  for (const k of ["coachTitles", "coachFinals", "coachFinalsStreak"]) put(k, { ...base(k), rows: PT[k].rows });

  // seasons before a first title: the NBA Guide's team pages (coach-seasons.py)
  const wait = PT.coachWait.rows, wIssues = [];
  const first = Object.fromEntries(Object.entries(titles).map(([c, ys]) => [c, ys[0]]));
  for (const r of wait) {
    const y = first[r.coach], g = byYear[y];
    if (!g || y !== r.first || !isTeam(r.team, g.winner.team === "L.A. Lakers" ? "Los Angeles Lakers" : g.winner.team)) wIssues.push(`${r.coach}: first title ${y} (${g?.winner.team})`);
    const n = new Set((C[r.coach] || []).filter((x) => x[0] <= season(r.first)).map((x) => x[0])).size;
    if (n !== r.seasons) wIssues.push(`${r.coach}: ${n} seasons by the NBA Guide's team pages`);
  }
  const champs = Object.keys(first).filter((c) => first[c] <= PRINTED);
  const missing = champs.filter((c) => !wait.some((r) => r.coach === c));
  const sortW = (rows) => [...rows].sort((a, b) => b.seasons - a.seasons || lastName(a.coach).localeCompare(lastName(b.coach)));
  if (wIssues.length || missing.length || !same(sortW(wait), wait)) bad(`coachWait: ${wIssues.join("; ")}; missing ${missing}`);
  else say(`coachWait (p. 70): all ${wait.length} coaches who won a title through ${PRINTED} are listed, each with the results' first title and team, and every count of seasons is the NBA Guide's team-by-team pages counted (NBA seasons only; a season counts when he coached any of it)`);
  const added = Object.keys(first).filter((c) => first[c] > PRINTED).map((c) => {
    const n = new Set((C[c] || []).map((x) => x[0]).filter((s) => s <= season(first[c]))).size;
    return { coach: c, first: first[c], team: byYear[first[c]].winnerFranchise, seasons: n, new: true };
  });
  if (added.some((a) => !a.seasons)) bad(`coachWait: no seasons for ${added.map((a) => a.coach)}`);
  const allW = sortW([...wait, ...added]);
  put("coachWait", { ...base("coachWait"), rows: allW });
  for (const a of added) {
    const teams = [...new Set((C[a.coach] || []).map((x) => x[1]))].map((t) => t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()));
    changed.push(`Seasons before a first title: ${a.coach}, ${a.seasons} (${teams.join(", ")}), goes in at No. ${allW.indexOf(a) + 1}, behind only Larry Brown's 21.`);
  }

  // against a team he played for or coached
  const vs = (key) => {
    const rows = PT[key].rows, out = [];
    for (const r of rows) {
      const g = byYear[r.year], won = g.winner.coach === r.coach, lost = g.loser.coach === r.coach;
      const team = won ? g.winner.team : g.loser.team, opp = won ? g.loser.team : g.winner.team;
      if ((!won && !lost) || team !== r.team || opp !== r.opp || r.result !== (won ? "Won" : "Lost") || r.series !== `${Math.max(...g.games)}-${Math.min(...g.games)}`) out.push(`${r.year} ${r.coach}`);
    }
    return out;
  };
  const v1 = vs("coachVsPlayedFor"), v2 = vs("coachVsCoached");
  // coached: every Finals coach whose NBA seasons include the other team's franchise before that Finals
  const want = [];
  for (const g of R) for (const [c, oppF, won] of [[g.winner.coach, g.loserFranchise, true], [g.loser.coach, g.winnerFranchise, false]]) {
    if ((C[c] || []).some(([s, t]) => s <= season(g.year) && t === oppF.toUpperCase())) want.push(`${g.year} ${c}`);
  }
  const got = PT.coachVsCoached.rows.map((r) => `${r.year} ${r.coach}`);
  const miss = want.filter((x) => +x.slice(0, 4) <= PRINTED && !got.includes(x)), extra = got.filter((x) => !want.includes(x));
  if (v1.length || v2.length || miss.length || extra.length || want.some((x) => +x.slice(0, 4) > PRINTED)) bad(`coachVs: ${[...v1, ...v2].join("; ")}; coached the other team but not listed: ${miss}; listed but not by the team pages: ${extra}`);
  else say(`coachVsPlayedFor, coachVsCoached (p. 70): every row's team, opponent, result and series is the results'; the coached list is exactly the Finals coaches whose NBA seasons (the team pages) include the other franchise; ${NOW}'s two coaches never coached the other team`);
  {
    // 0.309.0: the played-for list from the NBA Guide's player lines
    const V = TL.coachVsPlayedFor, none = V.rows.filter((r) => !r.playedThere.length);
    if (none.length || V.rows.length !== PT.coachVsPlayedFor.rows.length) bad(`coachVsPlayedFor: no player line with the opponent for ${none.map((r) => `${r.coach} ${r.year}`).join(", ")}`);
    say(`coachVsPlayedFor (p. 70): all ${V.rows.length} printed coaches have a player's line with the other Finals team in an earlier season in the NBA Guide's year-by-year pages, and ${V.countedNotPrinted.length ? "these Finals coaches do too and are not printed: " + V.countedNotPrinted.map((r) => `${r.coach} ${r.year}`).join(", ") : "no other Finals coach through " + PRINTED + " does"}; ${NOW}: ${V.in2026.length ? V.in2026.map((r) => r.coach).join(", ") : "none"}`);
  }
  for (const k of ["coachVsPlayedFor", "coachVsCoached"]) put(k, { ...base(k), rows: PT[k].rows });
  notProven.push(`Head coaches against a team they played for (p. 70) rests on the guide: this repo has no players' teams before 1979-80. ${byYear[NOW].winner.coach} and ${byYear[NOW].loser.coach} did not play in the NBA (by hand).`);
}

// ---------------------------------------------------------------- 7. MVPs
{
  const mvp = AW["NBA Most Valuable Player"], fmvp = AW["NBA Finals Most Valuable Player"];
  const want = [];
  for (const m of mvp) {
    const y = yearOf(m.season), g = byYear[y];
    if (!g) continue;
    const f = franchiseOf(m.team, y);
    if (f === g.winnerFranchise) want.push({ season: m.season, player: m.player, result: `Defeated ${g.loser.team}`, won: true });
    else if (f === g.loserFranchise) want.push({ season: m.season, player: m.player, result: `Lost to ${g.winner.team}`, won: false });
  }
  const rows = PT.mvpInFinals.rows, issues = [];
  for (const w of want) { const r = rows.find((x) => x.season === w.season); if (!r || norm(r.player) !== norm(w.player) || r.result !== w.result) issues.push(`${w.season}: ${JSON.stringify(r)}`); }
  const extra = rows.filter((r) => !want.some((w) => w.season === r.season));
  const won = want.filter((w) => w.won && yearOf(w.season) <= PRINTED).length, lost = want.filter((w) => !w.won && yearOf(w.season) <= PRINTED).length;
  const intro = /reached the NBA Finals 33 times/.test(PT.mvpInFinals.intro) && /24-9/.test(PT.mvpInFinals.intro) && won === 24 && lost === 9;
  const both = mvp.filter((m) => fmvp.some((f) => +f.season === yearOf(m.season) && norm(f.player) === norm(m.player))).map((m) => ({ season: m.season, player: m.player }));
  const rows2 = PT.mvpBoth.rows;
  const bothOk = same(both.filter((b) => yearOf(b.season) <= PRINTED).map((b) => b.season).sort(), rows2.map((r) => r.season).sort()) && rows2.every((r) => both.some((b) => b.season === r.season && norm(b.player) === norm(r.player)));
  const fm = {};
  for (const r of R) if (r.mvp && r.year <= PRINTED) (fm[norm(r.mvp.name)] ||= { name: r.mvp.name, ys: [] }).ys.push(r.year);
  const rows3 = PT.finalsMvps.rows, fIssues = [];
  for (const r of rows3) {
    const t = fm[norm(r.player)], ys = r.years.split(/[;,]\s*/).flatMap((p) => { const m = /^(\d{4})(?:-(\d{2}))?$/.exec(p.trim()); const a = +m[1], b = m[2] ? +(m[1].slice(0, 2) + m[2]) : a; return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
    if (!t || t.ys.length !== r.n || !same(t.ys, ys)) fIssues.push(`${r.player}: ${t?.ys}`);
  }
  const fMiss = Object.values(fm).filter((t) => t.ys.length >= 2 && !rows3.some((r) => norm(r.player) === norm(t.name)));
  if (issues.length || extra.length || !intro || !bothOk || fIssues.length || fMiss.length) bad(`MVPs: ${issues.join("; ")}; extra ${extra.map((r) => r.season)}; ${won}-${lost}; both ${bothOk}; ${fIssues.join("; ")}; ${fMiss.map((t) => t.name)}`);
  else say(`mvpInFinals, mvpBoth, finalsMvps (p. 72): the ${rows.length} MVPs in the Finals (24-9, as the intro says), the ${rows2.length} who were MVP of both, and every Finals MVP with two or more are the NBA Guide's award lists and the results; the ${season(NOW)} MVP (${mvp.at(-1).player}, ${mvp.at(-1).team}) did not reach the Finals; ${byYear[NOW].mvp.name} has his first Finals MVP`);
  for (const k of ["mvpInFinals", "mvpBoth", "finalsMvps"]) put(k, { ...base(k), rows: PT[k].rows });
}

// ---------------------------------------------------------------- out
const ORDER = Object.keys(PT);
const missingT = ORDER.filter((k) => !tables[k]);
if (missingT.length) bad(`tables not built: ${missingT}`);
// how the page groups and shows them: [key, header, "n" for a number column]
const GROUPS = [
  ["Franchises", ["titles", "titleStreaks", "finals", "finalsStreaks", "matchups", "championsNext", "runnersUpNext"]],
  ["Seeds and rounds since 1984", ["since1984", "lowSeeds", "cfSeeds", "cfMatchups", "finalsSeeds", "finalsMatchups"]],
  ["Series and games", ["scenarios", "comebacks", "longest", "game7s"]],
  ["The best regular seasons", ["best", "bestMet"]],
  ["Players", ["playerTitles", "playerFinals", "playerFinalsStreak", "waitTitle", "waitFinals", "noTitle", "noTitleActive", "noFinals", "noFinalsActive", "brothers", "fathersSons"]],
  ["Single-Finals leaders", ["lead_ppg", "lead_rpg", "lead_apg", "lead_spg", "lead_bpg", "lead_fgPct", "lead_fg3Pct", "lead_ftPct"]],
  ["Big games", ["pts40", "pts50", "tripleDoubles", "tripleDoublesOneFinals"]],
  ["Coaches", ["coachTitles", "coachFinals", "coachFinalsStreak", "coachWait", "coachVsPlayedFor", "coachVsCoached", "playerAndCoach"]],
  ["MVPs", ["mvpInFinals", "mvpBoth", "finalsMvps"]],
];
const lead = (stat, avg, H, HA) => [["player", "Player"], ["team", "Team"], ["season", "Season"], ["games", "G", "n"], [stat, H, "n"], [avg, HA, "n"]];
const pctL = (m, a, H) => [["player", "Player"], ["team", "Team"], ["season", "Season"], ["games", "G", "n"], [m, H + "M", "n"], [a, H + "A", "n"], ["pct", H + "%", "n"]];
const COLS = {
  titles: [["team", "Franchise"], ["titles", "Titles", "n"], ["last", "Last"], ["coach", "Its coach"]], finals: [["team", "Franchise"], ["finals", "Finals", "n"], ["last", "Last"], ["coach", "Its coach"]],
  titleStreaks: [["team", "Team"], ["n", "In a row", "n"], ["seasons", "Seasons"]], finalsStreaks: [["team", "Team"], ["n", "In a row", "n"], ["seasons", "Seasons"]],
  matchups: [["a", "Team"], ["b", "Team"], ["n", "Finals", "n"], ["first", "First", "n"], ["last", "Last", "n"]],
  championsNext: [["season", "Season"], ["champion", "Champion"], ["next", "The next season"]], runnersUpNext: [["season", "Season"], ["runnerUp", "Runner-up"], ["next", "The next season"]],
  since1984: [["year", "Year", "n"], ["east", "East finals"], ["west", "West finals"], ["finals", "NBA Finals"]],
  lowSeeds: [["stage", "Round"], ["seed", "Seed", "n"], ["team", "Team"], ["season", "Season"], ["result", "Result"]],
  cfSeeds: [["seed", "Seed", "n"], ["n", "Conference finals", "n"]], cfMatchups: [["m", "Seeds"], ["n", "Times", "n"]],
  finalsSeeds: [["seed", "Seed", "n"], ["n", "Finals", "n"], ["champions", "Won", "n"], ["runnersUp", "Lost", "n"]], finalsMatchups: [["m", "Seeds"], ["n", "Times", "n"]],
  scenarios: [["what", "Teams that"], ["w", "Won the series", "n"], ["l", "Lost it", "n"], ["pct", "Pct", "n"]],
  comebacks: [["deficit", "Down by", "n"], ["team", "Won"], ["opp", "Against"], ["date", "Date"], ["game", "Game", "n"]],
  longest: [["date", "Date"], ["result", "Result"], ["ots", "Overtimes", "n"]], game7s: [["year", "Year", "n"], ["result", "Result"]],
  best: [["team", "Team"], ["season", "Season"], ["w", "W", "n"], ["l", "L", "n"], ["pct", "Pct", "n"], ["result", "Playoffs"]],
  bestMet: [["year", "Year", "n"], ["w", "Champion"], ["wPlace", "Its record", "n"], ["l", "Runner-up"], ["lPlace", "Its record", "n"], ["games", "Games", "n"]],
  playerTitles: [["player", "Player"], ["titles", "Titles", "n"], ["teams", "Teams and years"]], playerFinals: [["player", "Player"], ["n", "Finals", "n"]],
  playerFinalsStreak: [["player", "Player"], ["team", "Team"], ["n", "In a row", "n"], ["years", "Years"]],
  waitTitle: [["player", "Player"], ["seasons", "Seasons", "n"], ["from", "First"], ["to", "Title season"]], waitFinals: [["player", "Player"], ["seasons", "Seasons", "n"], ["from", "First"], ["to", "Finals season"]],
  noTitle: [["player", "Player"], ["games", "Playoff games", "n"]], noTitleActive: [["player", "Player"], ["games", "Playoff games", "n"]],
  noFinals: [["player", "Player"], ["games", "Playoff games", "n"]], noFinalsActive: [["player", "Player"], ["games", "Playoff games", "n"]],
  brothers: [["family", "Family"], ["text", "Champions"]], fathersSons: [["father", "Father"], ["fatherTeam", "Won with"], ["son", "Son"], ["sonTeam", "Won with"]],
  lead_ppg: lead("pts", "ppg", "Pts", "PPG"), lead_rpg: lead("reb", "rpg", "Reb", "RPG"), lead_apg: lead("ast", "apg", "Ast", "APG"), lead_spg: lead("stl", "spg", "Stl", "SPG"), lead_bpg: lead("blk", "bpg", "Blk", "BPG"),
  lead_fgPct: pctL("fgm", "fga", "FG"), lead_fg3Pct: pctL("fg3m", "fg3a", "3P"), lead_ftPct: pctL("ftm", "fta", "FT"),
  pts40: [["player", "Player"], ["n", "Games", "n"], ["last", "The last"]], pts50: [["player", "Player"], ["n", "Games", "n"], ["last", "Date"]],
  tripleDoubles: [["player", "Player"], ["n", "Triple-doubles", "n"], ["last", "The last"]], tripleDoublesOneFinals: [["player", "Player"], ["n", "Triple-doubles", "n"], ["year", "Finals", "n"]],
  coachTitles: [["coach", "Coach"], ["titles", "Titles", "n"], ["teams", "Teams and years"]], coachFinals: [["coach", "Coach"], ["n", "Finals", "n"]],
  coachFinalsStreak: [["coach", "Coach"], ["team", "Team"], ["n", "In a row", "n"], ["years", "Years"]], coachWait: [["coach", "Coach"], ["seasons", "Seasons", "n"], ["first", "First title", "n"], ["team", "Team"]],
  coachVsPlayedFor: [["year", "Year", "n"], ["coach", "Coach"], ["team", "His team"], ["opp", "Against"], ["result", "Result"], ["series", "Series", "n"]],
  coachVsCoached: [["year", "Year", "n"], ["coach", "Coach"], ["team", "His team"], ["opp", "Against"], ["result", "Result"], ["series", "Series", "n"]],
  playerAndCoach: [["name", "Name"], ["player", "As a player"], ["coach", "As head coach"]],
  mvpInFinals: [["season", "Season"], ["player", "MVP"], ["team", "Team"], ["result", "Finals"]], mvpBoth: [["season", "Season"], ["player", "Player"], ["team", "Team"]],
  finalsMvps: [["player", "Player"], ["n", "Finals MVPs", "n"], ["years", "Years"]],
};
// each table's own lines of the check report
const TAGS = { cfSeeds: ["seed counts"], cfMatchups: ["seed counts"], finalsSeeds: ["seed counts"], finalsMatchups: ["seed counts"], championsNext: ["championsNext", "next-season intros"], runnersUpNext: ["runnersUpNext", "next-season intros"],
  scenarios: ["Finals games", "scenarios"], tripleDoublesOneFinals: ["tripleDoubles"], noTitleActive: ["noTitle"], noFinalsActive: ["noFinals"], ...Object.fromEntries(GROUPS[5][1].map((k) => [k, ["single-Finals leaders"]])) };
for (const k of ORDER) {
  const tags = TAGS[k] || [k];
  tables[k].cols = COLS[k];
  tables[k].check = report.filter((l) => { const head = /^(.*?)(?: \(pp?\. [\d-]+\))?: /.exec(l)?.[1] || ""; return tags.some((t) => head === t || head.split(/,\s*/).includes(t)); }).map((l) => l.replace(/^.*?(?: \(pp?\. [\d-]+\))?: /, ""));
}
const noCheck = ORDER.filter((k) => !tables[k].check.length);
if (noCheck.length) bad(`tables without a check line: ${noCheck}`);      // 0.309.0: none (brothers, fathers and sons, player and coach have one now)
if (ORDER.some((k) => !COLS[k]) || !same(GROUPS.flatMap((g) => g[1]).sort(), [...ORDER].sort())) bad("COLS or GROUPS do not cover every table");
const out = {
  source: `NBA ${PRINTED + 1} Finals Guide (dated 6/2/26), pp. 51-72, as printed (through ${PRINTED}; some pages already have the ${NOW} finalists), with the ${NOW} Finals added; checked against the guide's own results and the NBA Guide ${NOW}-${String(NOW + 1).slice(2)}`,
  through: NOW, groups: GROUPS, tables: Object.fromEntries(ORDER.map((k) => [k, tables[k]])), changed, errata, notProven, checks: report,
};
if (problems.length) { console.log(`\n${problems.length} difference(s) not explained; nothing written`); process.exit(1); }
if (outFile) { fs.writeFileSync(path.join(root, outFile), JSON.stringify(out, null, 0) + "\n"); console.log(`\nwrote ${outFile}`); }
