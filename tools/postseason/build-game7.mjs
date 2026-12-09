#!/usr/bin/env node
/**
 * Game 7s through the 2026 playoffs (0.276.0): the NBA's 2026 Game 7 Guide (through 2025) plus 2026's Game 7s.
 *
 *   node tools/postseason/build-game7.mjs <pull of the guide's Game 7 dates> <pull of the 2026 postseason>
 *
 * Both pulls are folders written by tools/postseason/pull-espn.mjs (ESPN's box scores; they stay off the repo).
 * Reads src/data/nba-game7-guide-2026.json (tools/postseason/parse-game7.py) and writes src/data/nba-game7.json:
 * the guide's lists carried forward by src/records/game7.js, what changed, and how the guide stood up against ESPN.
 *
 * Three things are checked before anything is added, and the run stops if one fails:
 *   1. every Game 7 in the guide against ESPN's score for that day (ESPN has them back to 1951);
 *   2. every single-game high, triple-double, career total and appearance count the guide prints against ESPN's box
 *      scores, for the games ESPN has a box score for (1994 on, two games missing);
 *   3. that nobody in those box scores stands at or above a list's last value without being on the list.
 *
 * What is typed in here rather than read: the head coaches of the 2026 Game 7s (ESPN's recaps and the AP, 12/7/26)
 * and where each has coached. Their Game 7 records before 2026 are then counted from the guide's own game list.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { G7_STATS, sameName, lastNameKey, addToCountList, addToHighList, addToCareerTotals, addToCareerPerGame, teamRecords, game7Facts, avg1 } from "../../src/records/game7.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const [histDir, newDir] = process.argv.slice(2);
if (!histDir || !newDir) { console.error("usage: build-game7.mjs <pull of the guide's dates> <pull of the new postseason>"); process.exit(2); }
const G = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-game7-guide-2026.json"), "utf8"));
const H = JSON.parse(fs.readFileSync(path.join(histDir, "games.json"), "utf8")).games;
const N = JSON.parse(fs.readFileSync(path.join(newDir, "games.json"), "utf8")).games;
const problems = [], gaps = [];
// 0.308.0: what ESPN can't check, from Basketball-Reference as the user photographed it (12/9/26): three scores and the two
// box scores ESPN lacks. src/data/boxchecks/game7-screenshots-2026-12-09.json; typed by hand, each column held to the page's totals.
const SHOT = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "boxchecks", "game7-screenshots-2026-12-09.json"), "utf8"));
const SHOT_SRC = "Basketball-Reference (the user's screenshots, 12/9/26)";
const SEASON = "2025-26", YEAR = 2026;

// ---------------------------------------------------------------- ESPN's teams as ours
const ABBR = { GS: "GSW", NY: "NYK", SA: "SAS", NO: "NOP", UTAH: "UTA", WSH: "WAS", SEA: "OKC", NJ: "BKN" };
const NAME = {}; for (const g of G.games) { NAME[g.away] = g.awayTri; NAME[g.home] = g.homeTri; }
Object.assign(NAME, { "Washington Bullets": "WAS", "Golden State Warriors": "GSW", "Atlanta Hawks": "ATL" });
const tri = (s) => (s.abbr ? ABBR[s.abbr] || s.abbr : NAME[s.name] ?? null);
const TODAY = Object.fromEntries(G.teamRecords.filter((r) => r.tri).map((r) => [r.tri, r.team]));
const CITY = { LAL: "L.A. Lakers", LAC: "LA Clippers", GSW: "Golden State", NYK: "New York", OKC: "Oklahoma City", SAS: "San Antonio", NOP: "New Orleans", POR: "Portland", UTA: "Utah", IND: "Indiana", MIN: "Minnesota" };
const city = (t) => CITY[t] || TODAY[t].split(" ").slice(0, -1).join(" ");
const EAST = new Set(["ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"]);

// ---------------------------------------------------------------- 1. the guide's games against ESPN's scores
const scoreCheck = { agree: 0, notChecked: [], outside: [] };
const espnOf = new Map();
for (const g of G.games) {
  const key = `${g.date} ${g.away} @ ${g.home}`;
  const e = H.find((x) => x.date === g.date && tri(x.away) === g.awayTri && tri(x.home) === g.homeTri);
  if (!e) {
    const shot = SHOT.scores.find((x) => x.date === g.date);
    if (shot) {   // the guide's score against the screenshot's: the cities are the page's ("Philadelphia", "St. Louis")
      if (!g.away.startsWith(shot.away) || !g.home.startsWith(shot.home) || shot.awayPts !== g.awayPts || shot.homePts !== g.homePts) problems.push(`${key}: the guide ${g.awayPts}-${g.homePts}, ${SHOT_SRC} ${shot.away} ${shot.awayPts}, ${shot.home} ${shot.homePts}`);
      else scoreCheck.outside.push({ game: key, source: SHOT_SRC, note: shot.note });
      continue;
    }
    const day = H.filter((x) => x.date === g.date);
    const sameScore = day.find((x) => x.away.score === g.awayPts && x.home.score === g.homePts);
    scoreCheck.notChecked.push({ game: key, why: sameScore ? `ESPN lists ${sameScore.away.name} @ ${sameScore.home.name} that day with the same score (${sameScore.away.score}-${sameScore.home.score})` : day.length ? `ESPN has other games that day: ${day.map((x) => `${x.away.name} @ ${x.home.name}`).join(", ")}` : "ESPN has no game that day" });
    continue;
  }
  const ot = Math.max(0, (e.periods || 4) - 4);
  if (e.away.score !== g.awayPts || e.home.score !== g.homePts || ot !== g.ot) problems.push(`${key}: the guide ${g.awayPts}-${g.homePts} ot ${g.ot}, ESPN ${e.away.score}-${e.home.score} ot ${ot}`);
  else scoreCheck.agree++;
  espnOf.set(g, e);
}

// ---------------------------------------------------------------- box scores -> every player's Game 7s
const logs = new Map();   // ESPN athlete id -> { id, name, games: [...] }
const addLines = (g, e, isNew) => {
  const homeWon = g.homePts > g.awayPts;
  for (const side of ["away", "home"]) {
    const pts = e.players.filter((p) => p.played && p.side === side).reduce((a, p) => a + p.pts, 0);
    if (pts !== g[`${side}Pts`]) problems.push(`${g.date} ${g[side]}: the players' points add to ${pts}, the score is ${g[`${side}Pts`]}`);
  }
  for (const p of e.players) {
    if (!p.played) continue;
    if (!logs.has(p.id)) logs.set(p.id, { id: p.id, name: p.name, games: [] });
    logs.get(p.id).games.push({ date: g.date, season: g.season, isNew, side: p.side, team: g[p.side], opp: g[p.side === "home" ? "away" : "home"], where: p.side === "home" ? "home" : "road",
      won: (p.side === "home") === homeWon, round: g.round, ot: g.ot, ...Object.fromEntries(G7_STATS.map((s) => [s, p[s]])) });
  }
};
const boxed = [], noBox = [], typed = [];
// A typed box score as one of ESPN's: each player gets his ESPN id where ESPN has him (in that game's own list, or in any
// other game of the two pulls under the same name, when one player has it), so his Game 7s stay one player's.
const foldName = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.'\u2019]/g, "").replace(/ (jr|sr|ii|iii|iv)$/, "").replace(/\s+/g, " ").trim();
const idsByName = new Map();
for (const x of [...H, ...N]) for (const p of x.players) { const k = foldName(p.name); if (!idsByName.has(k)) idsByName.set(k, new Set()); idsByName.get(k).add(p.id); }
const typedBox = (g, e) => {
  const b = SHOT.boxes.find((x) => x.date === g.date && x.away === g.away && x.home === g.home);
  if (!b) return null;
  const ix = Object.fromEntries(SHOT.cols.map((c, i) => [c, i]));
  const players = [];
  for (const side of ["away", "home"]) for (const r of b.teams[side]) {
    const k = foldName(r[ix.name]);
    const own = e?.players.find((p) => foldName(p.name) === k), ids = idsByName.get(k);
    const id = own ? own.id : ids && ids.size === 1 ? [...ids][0] : `typed:${k}`;
    players.push({ id, name: own?.name || r[ix.name], side, played: true, ...Object.fromEntries(SHOT.cols.filter((c) => !["name", "mp", "pm"].includes(c)).map((c) => [c, r[ix[c]]])) });
    const sum = (c) => b.teams[side].reduce((a, x) => a + x[ix[c]], 0), t = b.totals[side], tc = SHOT.totalCols;
    for (const c of tc) if (c !== "tov" && sum(c) !== t[tc.indexOf(c)]) problems.push(`${g.date} ${g[side]}: the typed ${c} add to ${sum(c)}, the page's total is ${t[tc.indexOf(c)]}`);
  }
  return { players, typed: true };
};
for (const g of G.games) {
  const e = espnOf.get(g);
  const t = (!e || e.players.filter((p) => p.played).length < 10) && typedBox(g, e);
  if (t) { boxed.push(g); typed.push(`${g.date} ${g.away} @ ${g.home}`); addLines(g, t, false); continue; }
  if (e && e.players.filter((p) => p.played).length >= 10) { boxed.push(g); addLines(g, e, false); }
  else if (g.date >= "1994-05-01") noBox.push({ game: `${g.date} ${g.away} @ ${g.home}`, listed: e ? e.players.map((p) => p.id) : [] });
}
boxed.sort((a, b) => a.date.localeCompare(b.date));
for (const l of logs.values()) l.games.sort((a, b) => a.date.localeCompare(b.date));
const firstBox = boxed[0].date;
const fold = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.'\u2019]/g, "").replace(/\s+/g, " ").trim();
let index = null, indexSize = -1;
/** The guide's name -> that player's box scores (null when he has none, or when two players share the name). */
const find = (name) => {
  if (indexSize !== logs.size) { index = new Map(); for (const l of logs.values()) { const k = fold(l.name); index.set(k, index.has(k) ? null : l); } indexSize = logs.size; }
  const k = fold({ "Metta World Peace": "Ron Artest" }[name] && !index.get(fold(name)) ? "Ron Artest" : name);
  return index.get(k) || null;
};
// A box-score name in the guide's spelling when the guide prints that player anywhere ("Manu Ginóbili", "Nikola Jokić").
const SPELL = new Map();
for (const r of [...Object.values(G.players).flat(), ...G.tripleDoubles, ...Object.values(G.playerHighs).flatMap((b) => [...b.any, ...b.finals]), ...Object.values(G.careers).flatMap((b) => [...b.total, ...b.perGame])]) if (r.name) SPELL.set(fold(r.name), r.name);
const spell = (n) => SPELL.get(fold(n)) || n;
const tot = (l, st, f = () => true) => l.games.filter(f).reduce((a, x) => a + x[st], 0);
const old = (x) => !x.isNew;

// ---------------------------------------------------------------- 2. the guide's lists against the box scores (before 2026 is added)
const boxCheck = { games: boxed.length, from: firstBox, noBox: noBox.map((x) => x.game), typed, typedSource: SHOT_SRC, highs: 0, careers: 0, careersOlder: 0, tripleDoubles: 0, appearances: 0 };
for (const [st, both] of Object.entries(G.playerHighs)) for (const [scope, rows] of Object.entries(both)) {
  const named = rows.filter((r) => r.name), tie = rows.find((r) => r.tied);
  for (const r of named) {
    if (r.date < firstBox || !boxed.some((g) => g.date === r.date && [g.home, g.away].includes(r.team))) continue;
    const gm = find(r.name)?.games.find((x) => x.date === r.date);
    if (!gm) problems.push(`${st} ${scope}: ${r.name} ${r.date} is not in ESPN's box score`);
    else if (gm[st] !== r.value) problems.push(`${st} ${scope}: ${r.name} ${r.date}: the guide ${r.value}, ESPN ${gm[st]}`);
    else boxCheck.highs++;
  }
  const floor = Math.min(...named.map((r) => r.value));
  const listed = new Set(named.map((r) => `${find(r.name)?.id}|${r.date}|${r.value}`));
  let atTie = 0;
  for (const l of logs.values()) for (const gm of l.games) {
    if (scope === "finals" && gm.round !== "NBA Finals") continue;
    if (gm[st] >= floor && !listed.has(`${l.id}|${gm.date}|${gm[st]}`)) problems.push(`${st} ${scope}: ${l.name} had ${gm[st]} on ${gm.date}, at or above the guide's last named value (${floor}), and is not on the list`);
    if (tie && gm[st] === tie.value) atTie++;
  }
  if (tie && atTie > tie.tied) problems.push(`${st} ${scope}: the guide has ${tie.tied} tied at ${tie.value}, ESPN's box scores alone have ${atTie}`);
}
const partial = new Set();   // players whose box scores are known to be short of their real Game 7s
for (const x of noBox) for (const id of x.listed) partial.add(id);
for (const r of [...G.players.played, ...Object.values(G.careers).flatMap((b) => [...b.total, ...b.perGame])]) { const l = r.name && find(r.name); if (l && (r.n ?? r.g) > l.games.length) partial.add(l.id); }
for (const [st, both] of Object.entries(G.careers)) {
  const onTotal = new Set(both.total.filter((r) => r.name).map((r) => find(r.name)?.id)), onPer = new Set(both.perGame.filter((r) => r.name).map((r) => find(r.name)?.id));
  for (const [kind, rows] of Object.entries(both)) for (const r of rows) {
    if (!r.name) continue;
    const l = find(r.name); if (!l) { boxCheck.careersOlder++; continue; }
    const tG = kind === "total" ? r.value : r.total;
    if (l.games.length === r.g) { if (tot(l, st) !== tG) problems.push(`career ${st}: ${r.name}: the guide ${tG} in ${r.g}, ESPN's box scores ${tot(l, st)} in ${l.games.length}`); else boxCheck.careers++; }
    else if (l.games.length > r.g) problems.push(`career ${st}: ${r.name}: the guide has ${r.g} games, ESPN's box scores ${l.games.length}`);
    else boxCheck.careersOlder++;   // some of his Game 7s are before 1994 or in a game with no box score
  }
  // nobody whose every Game 7 is in the box scores sits above a cut without being listed (a player with games before 1994 can look short, never long)
  const floorT = Math.min(...both.total.map((r) => r.value));
  const last = both.perGame.at(-1), floorP = last.tied ? last.value : last.total / last.g;
  for (const l of logs.values()) {
    if (tot(l, st) > floorT && !onTotal.has(l.id)) problems.push(`career ${st}: ${l.name} has ${tot(l, st)} in ESPN's box scores, above the guide's last value (${floorT}), and is not listed`);
    if (!partial.has(l.id) && l.games.length >= 2 && tot(l, st) / l.games.length > floorP + 1e-9 && !onPer.has(l.id)) problems.push(`career ${st} per game: ${l.name} averages ${(tot(l, st) / l.games.length).toFixed(2)} in ${l.games.length} in ESPN's box scores, above the guide's last value (${floorP.toFixed(2)}), and is not listed`);
  }
  for (const [kind, rows] of Object.entries(both)) {
    const tie = rows.find((r) => r.tied); if (!tie) continue;
    const on = kind === "total" ? onTotal : onPer;
    const at = [...logs.values()].filter((l) => !on.has(l.id) && (kind === "total" ? tot(l, st) === tie.value : l.games.length >= 2 && Math.abs(tot(l, st) / l.games.length - tie.value) < 1e-9));
    if (at.filter((l) => !partial.has(l.id)).length > tie.tied) problems.push(`career ${st} ${kind}: the guide has ${tie.tied} tied at ${tie.value}, ESPN's box scores have ${at.length}`);
  }
}
for (const r of G.tripleDoubles) {
  if (r.date < firstBox) continue;
  const gm = find(r.name)?.games.find((x) => x.date === r.date);
  if (!gm) problems.push(`triple-double: ${r.name} ${r.date} is not in ESPN's box score`);
  else if (gm.pts !== r.pts || gm.reb !== r.reb || gm.ast !== r.ast) problems.push(`triple-double: ${r.name} ${r.date}: the guide ${r.pts}/${r.reb}/${r.ast}, ESPN ${gm.pts}/${gm.reb}/${gm.ast}`);
  else boxCheck.tripleDoubles++;
}
const isTD = (gm) => ["pts", "reb", "ast", "stl", "blk"].filter((s) => gm[s] >= 10).length >= 3;
const tdListed = new Set(G.tripleDoubles.map((r) => `${find(r.name)?.id}|${r.date}`));
for (const l of logs.values()) for (const gm of l.games) if (isTD(gm) && !tdListed.has(`${l.id}|${gm.date}`)) problems.push(`triple-double: ${l.name} ${gm.date} (${gm.pts}/${gm.reb}/${gm.ast}) is in ESPN's box score and not in the guide`);
for (const [k, rows] of Object.entries(G.players)) for (const r of rows) {
  const l = find(r.name); if (!l) continue;
  const g = l.games.length, w = l.games.filter((x) => x.won).length, mine = k === "played" ? g : w;
  if (mine > r.n) problems.push(`${k}: ${r.name}: the guide ${r.n}, ESPN's box scores already have ${mine}`);
  else if (mine === r.n) boxCheck.appearances++;
}
{   // nobody in the boxes is at a box's cut without being in it
  const floors = { played: Math.min(...G.players.played.map((r) => r.n)), won: Math.min(...G.players.won.map((r) => r.n)), unbeaten: Math.min(...G.players.unbeaten.map((r) => r.n)) };
  const inBox = Object.fromEntries(Object.entries(G.players).map(([k, rows]) => [k, new Set(rows.map((r) => find(r.name)?.id))]));
  for (const l of logs.values()) {
    const g = l.games.length, w = l.games.filter((x) => x.won).length;
    if (g >= floors.played && !inBox.played.has(l.id)) problems.push(`most played: ${l.name} has ${g} in ESPN's box scores and is not in the guide's box`);
    if (w >= floors.won && !inBox.won.has(l.id)) problems.push(`most won: ${l.name} has ${w} in ESPN's box scores and is not in the guide's box`);
    if (w === g && w >= floors.unbeaten && !partial.has(l.id) && !inBox.unbeaten.has(l.id)) problems.push(`won without a loss: ${l.name} is ${w}-0 in ESPN's box scores and is not in the guide's box`);
  }
}

// ---------------------------------------------------------------- the new season's Game 7s
const ROUND = [[/1st Round|First Round/i, "First Round"], [/Semifinals/i, "Conference Semifinals"], [/NBA Finals/i, "NBA Finals"], [/Finals/i, "Conference Finals"]];
const series = new Map();
for (const g of N.filter((g) => g.type === "playoffs")) { const k = [tri(g.away), tri(g.home)].sort().join("-"); (series.get(k) || series.set(k, []).get(k)).push(g); }
const added = [];
for (const [k, gs] of series) {
  if (gs.length > 7) problems.push(`${k}: ${gs.length} games in one series`);
  const noted = gs.filter((g) => g.notes.some((n) => /Game 7/.test(n)));
  if ((gs.length === 7) !== (noted.length === 1) || (noted[0] && noted[0] !== gs[6])) { problems.push(`${k}: ${gs.length} games, ${noted.length} marked Game 7 by ESPN`); continue; }
  if (gs.length !== 7) continue;
  const e = gs[6], note = e.notes.find((n) => /Game 7/.test(n));
  const round = ROUND.find(([re]) => re.test(note))?.[1];
  if (!round) { problems.push(`${k}: can't read the round from "${note}"`); continue; }
  const winsBefore = (i) => { const w = {}; for (const g of gs.slice(0, i)) { const t = g.home.score > g.away.score ? tri(g.home) : tri(g.away); w[t] = (w[t] || 0) + 1; } return w; };
  const first3 = winsBefore(3), from03 = Object.values(first3).some((v) => v === 3), first4 = winsBefore(4), from13 = Object.values(first4).some((v) => v === 3);
  const g = { date: e.date, season: SEASON, round, away: TODAY[tri(e.away)], awayPts: e.away.score, home: TODAY[tri(e.home)], homePts: e.home.score, ot: Math.max(0, (e.periods || 4) - 4), awayTri: tri(e.away), homeTri: tri(e.home), new: true };
  const winner = g.homePts > g.awayPts ? g.homeTri : g.awayTri;
  g.conference = /East/.test(note) ? "Eastern" : /West/.test(note) ? "Western" : null;
  g.series = { order: gs.map((x) => (x.home.score > x.away.score ? tri(x.home) : tri(x.away))), from03: from03 && first3[winner] !== 3 ? winner : from03 ? (winner === g.homeTri ? g.awayTri : g.homeTri) : null, from13: from13 && first4[winner] === 1 ? winner : null };
  if (e.neutral) problems.push(`${g.date}: ESPN marks this Game 7 as played on a neutral floor`);
  added.push([g, e]);
}
added.sort((a, b) => a[0].date.localeCompare(b[0].date) || a[1].start.localeCompare(b[1].start));
for (const [g, e] of added) addLines(g, e, true);
const games = [...G.games, ...added.map(([g]) => g)];
const newGames = added.map(([g]) => g);
const participants = [...logs.values()].filter((l) => l.games.some((x) => x.isNew));
for (const l of participants) if (noBox.some((x) => x.listed.includes(l.id))) problems.push(`${l.name} played a ${YEAR} Game 7 and is listed in ${noBox.find((x) => x.listed.includes(l.id)).game}, which has no box score: his totals before ${YEAR} are short`);

// ---------------------------------------------------------------- team records
const counted = teamRecords(games), countedOld = teamRecords(G.games);
const teamRecordsOut = G.teamRecords.map((r) => {
  const k = r.tri || r.team.replace(" (inactive)", ""), now = counted[k], was = countedOld[k];
  for (const f of ["w", "l", "homeW", "homeL", "roadW", "roadL"]) if (was[f] !== r[f]) problems.push(`${r.team}: the guide's table and its game list differ`);
  const row = { team: r.team, tri: r.tri, ...now };
  if (now.w + now.l !== r.w + r.l) row.was = { w: r.w, l: r.l, homeW: r.homeW, homeL: r.homeL, roadW: r.roadW, roadL: r.roadL };
  return row;
});

// ---------------------------------------------------------------- appearances
const changes = [];
const note = (list, lines) => { for (const n of lines) changes.push({ list, text: n }); };
const count = (l, f) => l.games.filter(f).length;
const players = {};
{
  const mk = (key, label, val) => {
    const r = addToCountList(G.players[key], participants.map((l) => ({ name: spell(l.name), before: val(l, old), after: val(l, () => true) })), { label });
    problems.push(...r.problems); note(label, r.notes); players[key] = r.rows; return r;
  };
  mk("played", "Most Game 7s played", (l, f) => count(l, f));
  mk("won", "Most Game 7s won", (l, f) => count(l, (x) => f(x) && x.won));
  mk("unbeaten", "Most Game 7s won without a loss", (l, f) => (count(l, f) > 0 && count(l, (x) => f(x) && !x.won) === 0 ? count(l, (x) => f(x) && x.won) : count(l, f) === 0 ? 0 : null));
}

// ---------------------------------------------------------------- coaches (typed in: who coached; counted: their records)
const COACHED = {   // head coach on the day, from ESPN's recap of the game unless marked
  "2026-05-02|PHI": "Nick Nurse",        // 6abc/ESPN and the AP, 5/3/26
  "2026-05-02|BOS": "Joe Mazzulla",
  "2026-05-03|ORL": "Jamahl Mosley", "2026-05-03|DET": "J.B. Bickerstaff",
  "2026-05-03|TOR": "Darko Rajaković", "2026-05-03|CLE": "Kenny Atkinson",
  "2026-05-17|CLE": "Kenny Atkinson",   // named in ESPN's recaps of 5/3 and 5/19, either side of this game
  "2026-05-17|DET": "J.B. Bickerstaff",
  "2026-05-30|SAS": "Mitch Johnson", "2026-05-30|OKC": "Mark Daigneault",   // the AP, 5/30/26
};
const TENURES = {   // every head-coaching job each has held, by season ending year (a mid-season start or end is noted)
  "Nick Nurse": [["TOR", 2019, 2023], ["PHI", 2024, 2026]],
  "Joe Mazzulla": [["BOS", 2023, 2026]],
  "Jamahl Mosley": [["ORL", 2022, 2026]],
  "J.B. Bickerstaff": [["HOU", 2016, 2016], ["MEM", 2018, 2019], ["CLE", 2020, 2024], ["DET", 2025, 2026]],   // HOU and MEM from November as interim; CLE from February 2020
  "Darko Rajaković": [["TOR", 2024, 2026]],
  "Kenny Atkinson": [["BKN", 2017, 2020], ["CLE", 2025, 2026]],   // BKN until March 2020
  "Mitch Johnson": [["SAS", 2025, 2026]],
  "Mark Daigneault": [["OKC", 2021, 2026]],
};
const coaches = {}, coachRows = [];
{
  const rec = {};
  for (const [name, jobs] of Object.entries(TENURES)) {
    const mine = G.games.filter((g) => jobs.some(([t, a, b]) => [g.homeTri, g.awayTri].includes(t) && Number(g.date.slice(0, 4)) >= a && Number(g.date.slice(0, 4)) <= b));
    const w = mine.filter((g) => jobs.some(([t, a, b]) => (g.homePts > g.awayPts ? g.homeTri : g.awayTri) === t && Number(g.date.slice(0, 4)) >= a && Number(g.date.slice(0, 4)) <= b)).length;
    rec[name] = { before: { g: mine.length, w }, after: { g: mine.length, w } };
  }
  for (const g of newGames) for (const side of ["away", "home"]) {
    const t = g[`${side}Tri`], name = COACHED[`${g.date}|${t}`];
    if (!name || !rec[name]) { problems.push(`${g.date} ${t}: no head coach typed in`); continue; }
    rec[name].after.g++; if ((side === "home") === (g.homePts > g.awayPts)) rec[name].after.w++;
    (g.coaches ||= {})[side] = name;
  }
  for (const [name, r] of Object.entries(rec)) coachRows.push({ name, before: `${r.before.w}-${r.before.g - r.before.w}`, after: `${r.after.w}-${r.after.g - r.after.w}` });
  const unb = (x) => (x.g === 0 ? 0 : x.w === x.g ? x.w : null);
  const mk = (key, label, val) => {
    const r = addToCountList(G.coaches[key], Object.entries(rec).map(([name, x]) => ({ name, before: val(x.before), after: val(x.after) })), { label });
    problems.push(...r.problems); note(label, r.notes); coaches[key] = r.rows;
  };
  mk("coached", "Most Game 7s coached", (x) => x.g);
  mk("won", "Most Game 7s won (coaches)", (x) => x.w);
  mk("unbeaten", "Most Game 7s won without a loss (coaches)", unb);
}

// ---------------------------------------------------------------- team highs
const teamHighs = { any: G.teamHighs.any.map((r) => ({ ...r })), finals: G.teamHighs.finals.map((r) => ({ ...r })) };
const teamLines = [];
for (const [g, e] of added) for (const side of ["away", "home"]) {
  const ps = e.players.filter((p) => p.played && p.side === side);
  const sum = Object.fromEntries(G7_STATS.map((s) => [s, ps.reduce((a, p) => a + p[s], 0)]));
  const tt = e.teamTotals?.[e[side].abbr] || {};
  const theirs = { fgm: Number(String(tt["fieldGoalsMade-fieldGoalsAttempted"] || "").split("-")[0]), fg3m: Number(String(tt["threePointFieldGoalsMade-threePointFieldGoalsAttempted"] || "").split("-")[0]), ftm: Number(String(tt["freeThrowsMade-freeThrowsAttempted"] || "").split("-")[0]), reb: Number(tt.totalRebounds), ast: Number(tt.assists), stl: Number(tt.steals), blk: Number(tt.blocks) };
  for (const [k, v] of Object.entries(theirs)) if (Number.isFinite(v) && v !== sum[k]) problems.push(`${g.date} ${g[side]}: players' ${k} add to ${sum[k]}, ESPN's team line has ${v}`);
  teamLines.push({ date: g.date, team: g[side], opp: g[side === "home" ? "away" : "home"], where: side === "home" ? "home" : "road", ot: g.ot, round: g.round, season: g.season, ...sum });
}
for (const scope of ["any", "finals"]) for (const st of G7_STATS) {
  const rows = teamHighs[scope].filter((r) => r.stat === st), best = rows[0].value;
  for (const l of teamLines) {
    if (scope === "finals" && l.round !== "NBA Finals") continue;
    if (l[st] >= best) { teamHighs[scope].push({ stat: st, value: l[st], team: l.team, where: l.where, opp: l.opp, ot: l.ot, date: l.date, round: l.round, season: l.season, new: true }); changes.push({ list: `Team ${st}${scope === "finals" ? " (Finals)" : ""}`, text: `${l.team} ${l[st]} (${l.date}) ${l[st] > best ? "sets" : "ties"} the record` }); }
  }
}
const teamBest = Object.fromEntries(G7_STATS.map((st) => { const l = [...teamLines].sort((a, b) => b[st] - a[st])[0]; return [st, { value: l[st], team: l.team, date: l.date, record: G.teamHighs.any.find((r) => r.stat === st).value }]; }));

// ---------------------------------------------------------------- player highs
const playerHighs = {};
const bestNew = {};
for (const st of G7_STATS) {
  playerHighs[st] = {};
  const lines = participants.flatMap((l) => l.games.filter((x) => x.isNew).map((x) => ({ name: spell(l.name), value: x[st], team: x.team, where: x.where, opp: x.opp, ot: x.ot, date: x.date, round: x.round, season: x.season })));
  for (const scope of ["any", "finals"]) {
    const r = addToHighList(G.playerHighs[st][scope], scope === "finals" ? lines.filter((l) => l.round === "NBA Finals") : lines, { label: `${st} ${scope}` });
    problems.push(...r.problems); note(`Most ${st} in a Game 7${scope === "finals" ? " (Finals)" : ""}`, r.notes); playerHighs[st][scope] = r.rows;
  }
  const top = [...lines].sort((a, b) => b.value - a.value)[0];
  bestNew[st] = { name: top.name, value: top.value, date: top.date, team: top.team, floor: Math.min(...G.playerHighs[st].any.map((r) => r.value)) };
}

// ---------------------------------------------------------------- career lists
const careers = {};
for (const st of G7_STATS) {
  const people = participants.map((l) => ({ name: spell(l.name), before: { total: tot(l, st, old), g: count(l, old) }, after: { total: tot(l, st), g: l.games.length } }));
  const strip = (rows) => rows.map(({ inBoxes, alsoPrinted, ...r }) => r);
  const t = addToCareerTotals(strip(G.careers[st].total), people, { label: `career ${st}` });
  const p = addToCareerPerGame(strip(G.careers[st].perGame), people, { label: `career ${st} per game` });
  problems.push(...t.problems, ...p.problems); note(`Career ${st} in Game 7s`, t.notes); note(`Career ${st} per game in Game 7s`, p.notes);
  // a tied row's names, when ESPN's box scores account for every one of them (the guide prints the count only)
  const nameTie = (rows, kind) => {
    const tie = rows.find((r) => r.tied); if (!tie) return;
    const on = new Set(rows.filter((r) => r.name).map((r) => fold(r.name)));
    const at = [...logs.values()].filter((l) => !on.has(fold(l.name)) && !partial.has(l.id) && (kind === "total" ? tot(l, st) === tie.value : l.games.length >= 2 && Math.abs(tot(l, st) / l.games.length - tie.value) < 1e-9));
    if (at.length > tie.tied) problems.push(`career ${st} ${kind}: ${tie.tied} tied at ${tie.value}, ESPN's box scores have ${at.length}: ${at.map((l) => l.name).join(", ")}`);
    if (at.length === tie.tied && at.every((l) => l.games[0].date >= "1996-01-01")) tie.names = at.map((l) => spell(l.name)).sort((a, b) => lastNameKey(a).localeCompare(lastNameKey(b)));
  };
  nameTie(t.rows, "total"); nameTie(p.rows, "perGame");
  careers[st] = { total: t.rows, perGame: p.rows };
}

// ---------------------------------------------------------------- triple-doubles, road winners, 0-3
const tripleDoubles = G.tripleDoubles.map((r) => ({ ...r }));
for (const l of participants) for (const x of l.games.filter((x) => x.isNew && isTD(x))) { tripleDoubles.push({ date: x.date, name: spell(l.name), round: x.round, team: x.team, where: x.where, opp: x.opp, pts: x.pts, reb: x.reb, ast: x.ast, season: x.season, new: true }); changes.push({ list: "Triple-doubles in Game 7", text: `${l.name} ${x.pts}/${x.reb}/${x.ast} (${x.date})` }); }
const roadWinners = G.roadWinners.map((r) => ({ ...r }));
for (const g of newGames.filter((g) => g.awayPts > g.homePts)) {
  roadWinners.push({ year: YEAR, team: city(g.awayTri), opp: city(g.homeTri), round: g.round, neutral: false, date: g.date, conference: g.round === "NBA Finals" ? null : g.conference, roundPrinted: null, new: true });
  changes.push({ list: "Game 7 road winners", text: `${city(g.awayTri)} (${city(g.homeTri)}), ${g.round}` });
  if (g.conference && g.round !== "NBA Finals" && (g.conference === "Eastern") !== (EAST.has(g.homeTri) && EAST.has(g.awayTri))) problems.push(`${g.date}: ESPN's note says ${g.conference}, the teams say otherwise`);
}
const from03 = G.from03.map((r) => ({ ...r }));
for (const g of newGames) if (g.series.from03) { from03.push({ year: YEAR, team: TODAY[g.series.from03], opp: g.series.from03 === g.homeTri ? g.away : g.home, date: g.date, round: g.round, new: true }); changes.push({ list: "Forced a Game 7 from 0-3", text: `${TODAY[g.series.from03]} (${g.date})` }); }
const finalsGame7s = G.finalsGame7s.map((r) => ({ ...r }));
for (const g of newGames.filter((g) => g.round === "NBA Finals")) { const hw = g.homePts > g.awayPts; finalsGame7s.push({ year: YEAR, winner: hw ? g.home : g.away, loser: hw ? g.away : g.home, winPts: Math.max(g.homePts, g.awayPts), losePts: Math.min(g.homePts, g.awayPts), home: hw ? "winner" : "loser", ot: g.ot, date: g.date, new: true }); }

// ---------------------------------------------------------------- everyone's Game 7 totals from the box scores (1994 on)
const guideGames = new Map();   // the guide's number of Game 7s for a player it lists (through 2025)
for (const r of [...G.players.played, ...Object.values(G.careers).flatMap((b) => [...b.total, ...b.perGame])]) if (r.name) guideGames.set(fold(r.name), Math.max(guideGames.get(fold(r.name)) || 0, r.n ?? r.g));
const career = [...logs.values()].map((l) => {
  const row = { name: spell(l.name), g: l.games.length, w: l.games.filter((x) => x.won).length, ...Object.fromEntries(G7_STATS.map((s) => [s, tot(l, s)])), first: l.games[0].date.slice(0, 4), last: l.games.at(-1).date.slice(0, 4) };
  const mine = l.games.filter((x) => x.isNew);
  if (mine.length) row.y26 = { g: mine.length, w: mine.filter((x) => x.won).length, ...Object.fromEntries(G7_STATS.map((s) => [s, mine.reduce((a, x) => a + x[s], 0)])) };
  const miss = noBox.filter((x) => x.listed.includes(l.id)).map((x) => x.game.slice(0, 10));
  const older = guideGames.get(fold(l.name)) > l.games.filter(old).length ? { g: guideGames.get(fold(l.name)) } : null;
  if (miss.length) row.missing = miss;
  if (older) row.guideGames = older.g + mine.length;
  return row;
}).sort((a, b) => b.g - a.g || b.pts - a.pts || a.name.localeCompare(b.name));
gaps.push(...noBox.map((x) => `${x.game}: ESPN has no box score, so the players in it are a game short in the box-score totals`));
gaps.push(`Box-score totals start with ${firstBox}: a player whose Game 7s began earlier is short there (the guide's own lists are complete)`);
for (const x of scoreCheck.notChecked) gaps.push(`${x.game}: score not checked against ESPN (${x.why})`);

// ---------------------------------------------------------------- write
const facts = game7Facts(games), factsGuide = game7Facts(G.games);
const out = {
  source: "NBA 2026 Game 7 Guide (through the 2025 playoffs; src/data/nba-game7-guide-2026.json) plus the 2026 Game 7s from ESPN's box scores, carried forward by src/records/game7.js (tools/postseason/build-game7.mjs)",
  through: `${YEAR} playoffs`, guideThrough: G.through, built: new Date().toISOString().slice(0, 10),
  rule: "Each list keeps the guide's cut: everyone at or above the last value the guide printed. A row the guide prints as a count of tied players stays a count.",
  added: newGames,
  games: games.map(({ series, coaches: c, conference, ...g }) => g),
  facts, factsGuide,
  teamRecords: teamRecordsOut, players, coaches, coachRecords: coachRows,
  teamHighs, teamBest2026: teamBest, playerHighs, playerBest2026: bestNew, careers,
  tripleDoubles, roadWinners, from03, finalsGame7s, memorable: G.memorable, bubbleNote: G.bubbleNote,
  changes,
  checks: { scores: scoreCheck, boxes: boxCheck },
  career, careerNote: `Every player in the Game 7 box scores, ${firstBox.slice(0, 4)} to ${YEAR} (${boxed.length + newGames.length} games: ESPN's${typed.length ? `, and ${typed.length} typed from ${SHOT_SRC}` : ""}). y26 is his part in ${YEAR}. "missing" names a Game 7 of his with no box score; "guideGames" is his real number of Game 7s where the guide prints more than the box scores hold.`,
  gaps, errata: G.errata,
};
console.log(`${G.games.length} + ${newGames.length} = ${games.length} games; scores: ${scoreCheck.agree} agree, ${scoreCheck.notChecked.length} not checked; boxes: ${boxed.length} from ${firstBox}`);
console.log(`checked against the boxes: ${boxCheck.highs} highs, ${boxCheck.careers} career rows (${boxCheck.careersOlder} with older games), ${boxCheck.tripleDoubles} triple-doubles, ${boxCheck.appearances} appearance rows`);
for (const g of newGames) console.log(`  + ${g.date} ${g.round}: ${g.away} ${g.awayPts} @ ${g.home} ${g.homePts}${g.ot ? " (OT)" : ""} | ${g.series.order.join(" ")}${g.series.from13 ? ` | ${g.series.from13} came back from 3-1` : ""}${g.series.from03 ? ` | ${g.series.from03} forced it from 0-3` : ""} | ${g.coaches.away} / ${g.coaches.home}`);
console.log(`changes: ${changes.length}`); for (const c of changes) console.log(`  ${c.list}: ${c.text}`);
console.log(`coaches: ${coachRows.map((r) => `${r.name} ${r.before} → ${r.after}`).join("; ")}`);
console.log(`problems: ${problems.length}`); for (const p of problems) console.log("  PROBLEM:", p);
if (problems.length) process.exit(1);
fs.writeFileSync(path.join(root, "src", "data", "nba-game7.json"), JSON.stringify(out));
console.log("wrote src/data/nba-game7.json", fs.statSync(path.join(root, "src", "data", "nba-game7.json")).size, "bytes");
