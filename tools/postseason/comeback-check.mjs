#!/usr/bin/env node
/**
 * The largest deficit each game's winner overcame, from ESPN's plays (0.308.0).
 *
 *   node tools/postseason/comeback-check.mjs <pull dir> [<pull dir> …] [--floor 20] > src/data/boxchecks/playoff-comebacks-2026-12-09.json
 *
 * A pull dir is what tools/postseason/pull-espn.mjs --plays writes (games.json and raw/gameplays-<id>.json). The rule is
 * the Finals tab's (build-finals-facts.mjs): each team's score is taken as the most it has reached, so a play logged
 * out of order cannot widen a gap, and a game's plays are used only when they end on the box score's final.
 * Keeps one row a game whose winner was down --floor or more (default 20), and the counts of games read and usable.
 * A game whose plays do not end on the final score (ESPN's early seasons are short of baskets) is listed with the gap its plays
 * show and the most the gap can have been (atMost).
 * build-playoffs-facts.py lays the Playoff Guide's p. 131 against it. The raw plays stay out of the repo.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const fi = args.indexOf("--floor");
const floor = fi >= 0 ? Number(args[fi + 1]) : 20;
const dirs = args.filter((a, i) => !a.startsWith("--") && (fi < 0 || i !== fi + 1));
if (!dirs.length) { console.error("usage: comeback-check.mjs <pull dir> [<pull dir> …] [--floor N]"); process.exit(2); }
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

const pulls = [], rows = [];
// The most a winner can have trailed by in a game whose plays are short of baskets: at any moment of period q the true gap is
// at most the plays' gap, plus the points the plays lack for the loser through period q, less the points they lack for the
// winner before period q (the line score says how many each period lacks). With no line score: the plays' gap plus all the
// loser's missing points.
function atMost(plays, g, homeWon) {
  const W = homeWon ? "home" : "away", L = homeWon ? "away" : "home";
  const qs = { home: (g.home.q || []).map(Number), away: (g.away.q || []).map(Number) };
  const n = Math.max(0, ...plays.map((p) => p.per || 0));
  const whole = qs.home.length > 0 && qs.home.length >= n && qs.away.length === qs.home.length && qs.home.reduce((a, b) => a + b, 0) === g.home.score && qs.away.reduce((a, b) => a + b, 0) === g.away.score;
  const reach = { home: 0, away: 0 }, endOf = [], gapIn = [];           // the plays' score at each period's end; the largest gap they show within it
  for (const p of plays) {
    reach.home = Math.max(reach.home, Number(p.home)); reach.away = Math.max(reach.away, Number(p.away));
    const q = (p.per || 1) - 1; endOf[q] = { ...reach }; gapIn[q] = Math.max(gapIn[q] ?? -99, reach[L] - reach[W]);
  }
  if (!whole) return { bound: null, by: "no line score" };
  // from the line score alone: within a period the gap is at most the gap going in plus the loser's points in it, and at most
  // the gap coming out plus the winner's points in it
  let line = 0, tL = 0, tW = 0, fits = plays.length > 0;
  const cum = [];
  for (let q = 0; q < qs.home.length; q++) {
    const d0 = tL - tW; tL += qs[L][q]; tW += qs[W][q]; cum[q] = { [L]: tL, [W]: tW };
    line = Math.max(line, Math.min(d0 + qs[L][q], tL - tW + qs[W][q]));
    const e = endOf[q]; if (e && (e[L] > tL || e[W] > tW)) fits = false;   // the plays have more points than the period's true score: not a short copy of the game
  }
  if (!fits) return { bound: line, by: "the line score alone" };
  let bound = 0, lackW = 0;
  for (let q = 0; q < qs.home.length; q++) {
    const e = endOf[q] || endOf[q - 1] || { home: 0, away: 0 };
    const lackL = cum[q][L] - e[L];                                      // the loser's points the plays lack through this period
    bound = Math.max(bound, gapIn[q] != null ? gapIn[q] + lackL - lackW : Math.min(cum[q][L] - (cum[q][W] - qs[W][q]), cum[q][L] - cum[q][W] + qs[W][q]));
    lackW = cum[q][W] - e[W];                                            // the winner's, before the next period
  }
  return { bound: Math.min(bound, line), by: bound <= line ? "the plays and the line score" : "the line score alone" };
}
for (const dir of dirs) {
  const games = J(path.join(dir, "games.json")).games;
  let read = 0, usable = 0;
  const notUsable = [];
  for (const g of games) {
    const f = path.join(dir, "raw", `gameplays-${g.id}.json`);
    const homeWon = g.home.score > g.away.score, name = `${g.date} ${g.away.abbr} @ ${g.home.abbr}`;
    const plays = fs.existsSync(f) ? (J(f).plays || []).filter((p) => p.home != null && p.away != null) : [];
    if (!plays.length) { notUsable.push({ game: name, type: g.type, final: `${g.away.score}-${g.home.score}`, end: null, down: null, ...atMost([], g, homeWon), why: "no plays" }); continue; }
    read++;
    const pts = plays.map((p) => [Number(p.away), Number(p.home)]);
    const end = pts.at(-1), fits = end[0] === g.away.score && end[1] === g.home.score;
    let ma = 0, mh = 0, down = 0;
    for (const [a, h] of pts) { ma = Math.max(ma, a); mh = Math.max(mh, h); down = Math.max(down, homeWon ? ma - mh : mh - ma); }
    if (!fits) { notUsable.push({ game: name, type: g.type, final: `${g.away.score}-${g.home.score}`, end: end.join("-"), down, ...atMost(plays, g, homeWon), why: "the plays do not end on the final score" }); continue; }
    usable++;
    if (down >= floor) rows.push({ date: g.date, type: g.type, winner: (homeWon ? g.home : g.away).name, loser: (homeWon ? g.away : g.home).name,
      score: homeWon ? `${g.home.score}-${g.away.score}` : `${g.away.score}-${g.home.score}`, site: homeWon ? "home" : "away", down, notes: (g.notes || []).join("; ") });
  }
  const days = games.map((g) => g.date).sort();
  pulls.push({ from: days[0], to: days.at(-1), games: games.length, playoffGames: games.filter((g) => g.type === "playoffs").length, withPlays: read, usable, notUsable });
}
rows.sort((a, b) => b.down - a.down || a.date.localeCompare(b.date));
process.stdout.write(JSON.stringify({
  _about: "The largest deficit a game's winner overcame, from ESPN's play-by-play (tools/postseason/comeback-check.mjs): one row a game whose winner was down " +
    `${floor} or more, among the postseason games of the days pulled. Each team's score is taken as the most it has reached; a game counts only when its plays end on the final score.`,
  floor, pulls, rows }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
