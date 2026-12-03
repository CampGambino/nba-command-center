#!/usr/bin/env node
// Tables from every regular-season box score since 1976-77 for src/records/history76.js (0.213.0; the user, 12/2, 2:07 PM:
// "yes to the six suggestion builds with 1976-77"). The archive is tools/odd-games/README.md's (ESPN 1993-94 on, NBA.com's
// game logs 1976-77 to 1992-93 as f-old-*.json); nothing of it is in the repo but this file.
//
//   node --max-old-space-size=7000 tools/history76.mjs [--dir /home/claude/work/full] [--logs /home/claude/work/older]
//     →  src/data/history76-2025-26.json.gz
//
//   streaks     { key: [[games, id, first date, last date, alive?, maybe?]] } the STREAK.keep longest runs of each of the
//               Streaks page's kinds (src/situations/trends.js STREAKS), in games played, across seasons. alive: the run
//               reaches his last game and he played in 2024-25 or 2025-26. maybe: a game NBA.com's logs lack falls inside it.
//   carry       { key: { id: [games, first date] } } every alive run of 5+, to carry into this season
//   lines       the notable single-game lines (history76.js notableLine, GATE), for "the first since": { ids, teams, rows:
//               [[day, id index, team index, pts, reb, ast, stl, blk, fg3m]] } (day: days from 1976-01-01; -1: not on file)
//   seasons     { stat: { tot: [[total, id, season, games]], avg: [[per game, id, season, games]] } } the SEASON.keep best
//               player-seasons (avg: 70% of the season's games)
//   months      { stat: { tot, avg: [[value, id, "YYYY-MM", games, team]] the MONTH.keep best; cal: { MM: { tot, avg } } the
//               MONTH.cal best of each calendar month }, team: { TEAM: { tot, avg } } the MONTH.team best in points }
//   teamRuns    { kind: [[games, team, season, last date]] } the TEAM_RUN.keep longest runs within a season of each team-box
//               kind (trends.js BOX_RUNS and scored120), a team's best a season
//   milestones  { "stat|N": { n, q: [games at the 10th, 25th, 33rd, 50th, 75th percentile], young: [[age in days, id, date]], fast: [[games, id, date]] } } who reached N and how soon:
//               careers that began in 1976-77 or later (the debut rule of tools/morefeats-history.mjs)
//   careers     { id: { g, pts, reb, ast, stl, blk, fg3m, td } } those careers' totals through last season (a player of 2022-23 on)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { STREAKS, BOX_RUNS } from "../src/situations/trends.js";
import { STAT_FROM } from "../src/records/morefeats.js";
import { STREAK, SEASON, MONTH, TEAM_RUN, MILESTONES, MILE, notableLine, DAY0, STATS } from "../src/records/history76.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), LOGS = arg("--logs", "/home/claude/work/older"), FIRST = 1973;   // 0.215.0: from 1973-74 (the name stays)
const ALIAS = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", VAN: "MEM", SEA: "OKC", NJ: "BKN", NOK: "NOP", NOH: "NOP", PHO: "PHX", CHH: "CHA" }, tri = (a) => ALIAS[a] || a;
const seasonOf = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const OLD = JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")), B = JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8"));
const DEBUT = { ...(OLD.debut || {}), ...(B.debut || {}) }, DOB = { ...(OLD.dob || {}), ...(B.dob || {}) };
const dayOf = (d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${DAY0}T12:00:00Z`)) / 864e5);
const win = (stats) => Math.max(FIRST, ...stats.map((k) => STAT_FROM[k] ?? FIRST));

const games = [], seen = new Set(), NAME = {};
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-|old-)?\d+\.json$/.test(x))) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (g?.d && countedGame(g, seen, CUP_TITLE_DATES)) games.push(g);
}
games.sort((a, b) => a.d.localeCompare(b.d));
const through = games[games.length - 1].d;
// the games NBA.com's team logs have and the archive doesn't (left out by tools/older-archive.mjs): [date, team]
const missing = [];
{ const have = new Set(games.filter((g) => g.gid).map((g) => g.gid));
  const TRI = { 1610612737: "ATL", 1610612738: "BOS", 1610612739: "CLE", 1610612741: "CHI", 1610612742: "DAL", 1610612743: "DEN", 1610612744: "GSW", 1610612745: "HOU", 1610612746: "LAC", 1610612747: "LAL",
    1610612748: "MIA", 1610612749: "MIL", 1610612750: "MIN", 1610612751: "BKN", 1610612752: "NYK", 1610612753: "ORL", 1610612754: "IND", 1610612755: "PHI", 1610612756: "PHX", 1610612757: "POR",
    1610612758: "SAC", 1610612759: "SAS", 1610612760: "OKC", 1610612762: "UTA", 1610612764: "WAS", 1610612765: "DET", 1610612766: "CHA" };
  if (fs.existsSync(LOGS)) for (const f of fs.readdirSync(LOGS).filter((x) => /^t-\d{4}-\d\d\.json$/.test(x))) {
    const T = JSON.parse(fs.readFileSync(path.join(LOGS, f), "utf8")).resultSets[0], i = (k) => T.headers.indexOf(k);
    for (const r of T.rowSet) if (!have.has(r[i("GAME_ID")])) missing.push([r[i("GAME_DATE")].slice(0, 10), TRI[r[i("TEAM_ID")]]]);
  } }

// every player's games in order: [season, date, team, line]; every team-season's games: { d, pf, box, opp }
const P = {}, TG = {}, seasonLen = {};
for (const g of games) {
  const s = seasonOf(g.d), old = g.src === "nbacom";
  const sides = g.t.map((t) => {
    const ps = t.p.filter((p) => old || p[4] > 0 || p[5] > 0), sum = (i) => (ps.some((p) => p[i] == null) ? null : ps.reduce((a, p) => a + p[i], 0));
    return { team: tri(t.t), pf: t.s, box: { fgm: sum(6), fga: sum(7), fg3m: sum(8), ast: sum(15), reb: sum(14), stl: sum(16), blk: sum(17) }, ps };
  });
  sides.forEach((S, i) => {
    const O = sides[1 - i], ok = (b) => b.fgm != null && b.fga != null && b.fg3m != null && b.ast != null && b.reb != null;
    ((TG[S.team] ??= {})[s] ??= []).push({ d: g.d, pf: S.pf, box: ok(S.box) ? S.box : null, opp: ok(O.box) ? O.box : null });
    for (const p of S.ps) {
      const id = String(p[0]); if (p[1]) NAME[id] = p[1];
      (P[id] ??= []).push([s, g.d, S.team, { pts: p[5] || 0, reb: p[14], ast: p[15], stl: p[16], blk: p[17], fg3m: p[8] || 0, starter: p[3] }]);
    }
  });
}
for (const [, by] of Object.entries(TG)) for (const [s, L] of Object.entries(by)) seasonLen[s] = Math.max(seasonLen[s] || 0, L.length);
const z = (l) => ({ ...l, reb: l.reb ?? 0, ast: l.ast ?? 0, stl: l.stl ?? 0, blk: l.blk ?? 0 });   // a number not on file: 0 for a test
const topK = (L, K) => L.sort((a, b) => b[0] - a[0]).slice(0, K);
const teamAt = (gs, d) => { let t = null; for (const x of gs) { if (x[1] > d) break; t = x[2]; } return t; };

// 1. streaks across seasons
const streaks = {}, carry = {}, own = {};   // own (0.218.0): each current player's longest finished run of a kind, 5 or more
for (const [key, , test] of STREAKS) {
  if (key === "start") continue;
  const all = [];
  for (const [id, gs] of Object.entries(P)) {
    const live = gs[gs.length - 1][0] >= 2024;
    let n = 0, from = null;
    const close = (to, alive) => {
      if (n >= 5) {
        const maybe = missing.some(([d, t]) => d > from && d < to && teamAt(gs, d) === t);
        all.push([n, id, from, to, alive ? 1 : 0, maybe ? 1 : 0]);
        if (alive) (carry[key] ??= {})[id] = [n, from];
        else if (live && n > ((own[key] ??= {})[id] || 0)) own[key][id] = n;
      }
      n = 0; from = null;
    };
    for (let i = 0; i < gs.length; i++) { const x = gs[i]; if (test(z(x[3]))) { if (!n) from = x[1]; n++; } else if (n) close(gs[i - 1][1], false); }
    if (n) close(gs[gs.length - 1][1], live);
  }
  streaks[key] = topK(all, STREAK.keep);
}

// 2. notable single-game lines
const ids = [], idIx = new Map(), teams = [], teamIx = new Map(), rows = [];
const ix = (m, list, v) => { if (!m.has(v)) { m.set(v, list.length); list.push(v); } return m.get(v); };
for (const [id, gs] of Object.entries(P)) for (const [, d, team, l] of gs) {
  if (!notableLine(z(l))) continue;
  rows.push([dayOf(d), ix(idIx, ids, id), ix(teamIx, teams, team), l.pts, l.reb ?? -1, l.ast ?? -1, l.stl ?? -1, l.blk ?? -1, l.fg3m]);
}
rows.sort((a, b) => a[0] - b[0]);

// 3. player-seasons   4. player-months
const seasons = {}, months = {};
const PS = [], PM = [];
for (const [id, gs] of Object.entries(P)) {
  const byS = {}, byM = {};
  for (const [s, d, team, l] of gs) {
    const a = (byS[s] ??= { g: 0 }), m = (byM[d.slice(0, 7)] ??= { g: 0, s, teams: {} });
    a.g++; m.g++; m.teams[team] = (m.teams[team] || 0) + 1;
    for (const k of STATS) { a[k] = (a[k] || 0) + (l[k] || 0); m[k] = (m[k] || 0) + (l[k] || 0); }
  }
  for (const [s, a] of Object.entries(byS)) PS.push({ id, s: +s, ...a });
  for (const [ym, m] of Object.entries(byM)) PM.push({ id, ym, team: Object.entries(m.teams).sort((x, y) => y[1] - x[1])[0][0], ...m });
}
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
for (const k of STATS) {
  const w = win([k]);
  const S = PS.filter((x) => x.s >= w && x[k] > 0);
  seasons[k] = { tot: topK(S.map((x) => [x[k], x.id, tag(x.s), x.g]), SEASON.keep), avg: topK(S.filter((x) => x.g >= SEASON.share * seasonLen[x.s]).map((x) => [r2(x[k] / x.g), x.id, tag(x.s), x.g]), SEASON.keep) };
  const M = PM.filter((x) => x.s >= w && x[k] > 0), row = (x, avg) => [avg ? r1(x[k] / x.g) : x[k], x.id, x.ym, x.g, x.team], full = M.filter((x) => x.g >= MONTH.minGames);
  const cal = {};
  for (const mm of new Set(M.map((x) => x.ym.slice(5)))) cal[mm] = { tot: topK(M.filter((x) => x.ym.slice(5) === mm).map((x) => row(x)), MONTH.cal), avg: topK(full.filter((x) => x.ym.slice(5) === mm).map((x) => row(x, 1)), MONTH.cal) };
  months[k] = { tot: topK(M.map((x) => row(x)), MONTH.keep), avg: topK(full.map((x) => row(x, 1)), MONTH.keep), cal };
}
months.team = {};
for (const t of new Set(PM.map((x) => x.team))) { const M = PM.filter((x) => x.team === t && x.pts > 0); months.team[t] = { tot: topK(M.map((x) => [x.pts, x.id, x.ym, x.g, t]), MONTH.team), avg: topK(M.filter((x) => x.g >= MONTH.minGames).map((x) => [r1(x.pts / x.g), x.id, x.ym, x.g, t]), MONTH.team) }; }

// 5. team-box runs within a season
const teamRuns = {};
const KINDS = { ...Object.fromEntries(Object.entries(BOX_RUNS).map(([k, [t]]) => [k, (x) => !!(x.box && x.opp) && t(x)])), scored120: (x) => x.pf >= 120 };
for (const [k, test] of Object.entries(KINDS)) {
  if (TEAM_RUN.skip.includes(k)) continue;
  const all = [];
  for (const [team, by] of Object.entries(TG)) for (const [s, L] of Object.entries(by)) {
    let n = 0, best = 0, end = null;
    for (const x of L) { n = test(x) ? n + 1 : 0; if (n > best) { best = n; end = x.d; } }
    if (best >= 3) all.push([best, team, tag(+s), end]);
  }
  teamRuns[k] = topK(all, TEAM_RUN.keep);
}

// 6. milestones: who reached N, how young and in how few games
const milestones = {}, careers = {};
const tens = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk].filter((x) => x >= 10).length;
for (const [id, gs] of Object.entries(P)) {
  const deb = DEBUT[id], dr = OLD.drafted?.[id], aba = gs[0][0] <= 1976 && id.startsWith("n") && dr !== gs[0][0];
  if (aba || !(deb != null ? deb === gs[0][0] : gs[0][0] >= FIRST + 1)) continue;
  const tot = {}, next = Object.fromEntries(Object.keys(MILESTONES).map((k) => [k, 0])), dob = DOB[id];
  gs.forEach(([s, d, , l0], i) => {
    const l = z(l0);
    for (const k of Object.keys(MILESTONES)) {
      if ((k === "stl" || k === "blk") && gs[0][0] < win([k])) continue;   // a career that began before steals and blocks are whole
      tot[k] = (tot[k] || 0) + (k === "td" ? (tens(l) >= 3 ? 1 : 0) : l[k] || 0);
      while (next[k] < MILESTONES[k].length && tot[k] >= MILESTONES[k][next[k]]) {
        const m = (milestones[`${k}|${MILESTONES[k][next[k]]}`] ??= { n: 0, young: [], fast: [] });
        m.n++; m.fast.push([i + 1, id, d]);
        if (dob) m.young.push([Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${dob}T12:00:00Z`)) / 864e5), id, d]);
        next[k]++;
      }
    }
  });
  if (gs[gs.length - 1][0] >= 2022) careers[id] = { g: gs.length, ...tot };   // totals through last season, for this season's players
}
// 0.220.0: the games it took everyone who got there, at the 10th, 25th, 33rd, 50th and 75th percentile (q), so a round number
// can be judged by games played and not by seasons (the user, 12/2: "it might be a games issue instead of a years in season issue")
for (const m of Object.values(milestones)) { const g = m.fast.map((x) => x[0]).sort((a, b) => a - b), at = (f) => g[Math.min(g.length - 1, Math.floor(f * g.length))]; m.q = [0.1, 0.25, 1 / 3, 0.5, 0.75].map(at); }
for (const m of Object.values(milestones)) { m.young = m.young.sort((a, b) => a[0] - b[0]).slice(0, MILE.keep); m.fast = m.fast.sort((a, b) => a[0] - b[0]).slice(0, MILE.keep); }

const used = new Set([...Object.values(streaks).flat().map((x) => x[1]), ...ids, ...Object.values(seasons).flatMap((x) => [...x.tot, ...x.avg]).map((x) => x[1]),
  ...STATS.flatMap((k) => [...months[k].tot, ...months[k].avg, ...Object.values(months[k].cal).flatMap((c) => [...c.tot, ...c.avg])]).map((x) => x[1]), ...Object.values(months.team).flatMap((c) => [...c.tot, ...c.avg]).map((x) => x[1]),
  ...Object.values(milestones).flatMap((m) => [...m.young, ...m.fast]).map((x) => x[1])]);
const out = { from: tag(FIRST), through, games: games.length, source: "NBA.com's game logs 1976-77 to 1992-93 (tools/older-archive.mjs) and ESPN box scores 1993-94 to 2025-26, NBA.com's where ESPN's are missing or don't add up (the archive, tools/odd-games/README.md); tools/history76.mjs",
  missing, streaks, carry, own, lines: { day0: DAY0, ids, teams, rows }, seasons, months, teamRuns, milestones, careers, ids: Object.keys(P).sort(), seasonLen: Object.fromEntries(Object.entries(seasonLen).map(([s, n]) => [tag(+s), n])),
  names: Object.fromEntries([...used].filter((id) => NAME[id]).sort().map((id) => [id, NAME[id]])) };
const file = "src/data/history76-2025-26.json.gz", str = JSON.stringify(out);
fs.writeFileSync(file, zlib.gzipSync(str, { level: 9 }));
const size = (o) => (JSON.stringify(o).length / 1e6).toFixed(2);
console.log(`${games.length} games through ${through}; ${missing.length} team-games not on file; ${(str.length / 1e6).toFixed(1)} MB (${(fs.statSync(file).size / 1e6).toFixed(2)} MB gzipped): streaks ${size(streaks)}, carry ${size(carry)}, lines ${size(out.lines)} (${rows.length}), seasons ${size(seasons)}, months ${size(months)}, teamRuns ${size(teamRuns)}, milestones ${size(milestones)}, names ${size(out.names)}`);
