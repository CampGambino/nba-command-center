/**
 * Trackers from the user's own posts, as concepts (0.199.0; the user, 11/30: "remember that I don't want only these trackers
 * for this specific players. it's a concept … are the gaps you suggest building faithful to the filters in the screenshot or
 * are they variable and sliding based on the stats? I don't want to fix any of these to one number or one player").
 *
 * Every tracker here runs over every player and team, and no bar is one number: each line's own player sets his bar (his
 * rate, his marks, his minutes) and the rarity of the result decides whether it's a line and how high it ranks.
 *
 *   zeroRunLines     a stat he hasn't recorded in N straight games (M minutes), against his own rate: "hasn't attempted a free
 *                    throw in 34 straight games (731 minutes)"; no turnovers is the good side of the same thing; and the most
 *                    minutes anyone has played this season without one ("no blocks in 382 minutes, the most in the league");
 *                    0.233.0: and against every game of his career ("…, the longest of his career (previously 3)")
 *   usageData        usage rate from the box scores (shots, free throws and turnovers, against his team's while he played);
 *   usageLines       a usage move over his last games against before, by how unlikely it is for his own share
 *   winLossLines     a player's numbers in wins and in losses, when the gap is far beyond the usual
 *   q4BenchLines     a regular who sits the whole fourth quarter of close games, against how often he used to
 *   minutesRunLines  the league's longest run of games at a minutes level, at whichever level he leads it
 *   astToLines       a stretch of assists to turnovers better than anyone's this season, over whatever span is his best
 *   teamLeaderLines  a player leading his team a game in points, rebounds and assists, or in four or five of the five
 *   markRecordLines  his team's record when he reaches a mark and when he doesn't, at whichever stat and mark split it most
 *   sinceLeaderLines a player leading the league in a stat a game since a date, when he doesn't for the season
 *
 * Inputs: rows (this season's results), names, stars (prep's prominence), today; zeroRunLines also takes `career`, the
 * career-logs file (src/data/player-logs-career.json.gz: { columns, players: { id: [row] } }).
 */
import { normTail, binomTail } from "./splits.js";
import { md, mdy, nick, ord } from "../text.js";

/**
 * 0.287.2: who is next behind a leader, when more than one player is there. The 12/7 home page review, of "Since 11/23,
 * Jeremiah Fears leads the league in total steals (15 in 5 games; next: Donovan Mitchell, 14)": "Kris Murray and Cooper
 * Flagg also have 14, and the line doesn't say so." Put to the user as "say 'next: three players at 14'": "ok" (12/8).
 * A rule for every line that names the next player: one name when he is alone at that number, the count when he is not.
 * `tied` counts the players at the next value as it is printed (a total, or an average to one decimal).
 */
const COUNT_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const nextSay = (name, value, tied, unit = "") => (tied > 1 ? `${COUNT_WORDS[tied] || tied} players at ${value}${unit}` : `${name}, ${value}${unit}`);

// pl row: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const IX = { side: 0, starter: 1, min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14 };
// team box: fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf
const BX = { fga: 1, fta: 5, tov: 11 };
const r1 = (x) => Math.round(x * 10) / 10;
/**
 * 0.341.0 (the user, 12/14, of Dejounte Murray's "8.4 shots over his last 8 games, down from 17.0": "the dejounte stat doesn't
 * hold much water since six of those games were with his former team before he demanded a trade"). THE RULE: a last-N-games
 * line does not span a trade. -> how many of his latest games (date order, each with `team`) are with his latest team.
 */
export const ownRun = (gs, teamOf = (g) => g.team) => { const n = gs.length; if (!n) return 0; const t = teamOf(gs[n - 1]); let k = n; while (k > 0 && teamOf(gs[k - 1]) === t) k--; return n - k; };
// 0.238.0 (the 12/4 review: "43% shooting" for 42.98%; standing: averages and percentages keep one decimal): for a line's text
const d1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const r2 = (x) => Math.round(x * 100) / 100;
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmt = (n) => Number(n).toLocaleString("en-US");
const lg10 = (p) => -Math.log10(Math.max(p, 1e-12));

/** Every player's games this season, in order, with his team's totals that night. */
export function gamesByPlayer(rows) {
  const out = {};
  for (const g of [...rows].filter((x) => x.pl && x.hs != null && !x.cupFinal).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)))) {
    const teamMin = [0, 0];
    for (const v of Object.values(g.pl)) teamMin[v[IX.side]] += v[IX.min] || 0;
    for (const [id, v] of Object.entries(g.pl)) {
      const cameo = !(v[IX.min] > 0) && (g.z || []).includes(id);
      if (!(v[IX.min] > 0) && !cameo) continue;
      const side = v[IX.side], home = side === 0, box = home ? g.hb : g.ab;
      const line = { d: g.d, g, id, team: home ? g.h : g.a, opp: home ? g.a : g.h, win: home ? g.hs > g.as : g.as > g.hs, side, teamMin: teamMin[side], tbox: Array.isArray(box) ? box : null };
      for (const [k, i] of Object.entries(IX)) if (i >= 1) line[k] = v[i] || 0;
      (out[id] ??= []).push(line);
    }
  }
  return out;
}

// ---------- zero runs ----------
// 0.290.0: with `on`, the day of his last one, the minutes count from it (see zeroRunLines' `after`): "(211 minutes since his
// last on 11/19)"; without, the run's whole games, as before.
const zmin = (m, on) => `(${fmt(m)} minutes${on ? ` since his last on ${md(on)}` : ""})`;
export const ZERO_STATS = [
  // key, how a run says it, the good side?, weight
  ["fta", (n, m, on) => `hasn't attempted a free throw in ${n} straight games ${zmin(m, on)}`, false, 0],
  ["fg3a", (n, m, on) => `hasn't attempted a three in ${n} straight games ${zmin(m, on)}`, false, -0.1],
  ["blk", (n, m, on) => `hasn't blocked a shot in ${n} straight games ${zmin(m, on)}`, false, -0.1],
  ["stl", (n, m, on) => `hasn't had a steal in ${n} straight games ${zmin(m, on)}`, false, -0.1],
  ["ast", (n, m, on) => `hasn't had an assist in ${n} straight games ${zmin(m, on)}`, false, 0],
  ["reb", (n, m, on) => `hasn't had a rebound in ${n} straight games ${zmin(m, on)}`, false, 0],
  ["tov", (n, m, on) => `hasn't committed a turnover in ${n} straight games ${zmin(m, on)}`, true, 0],
];
const SEASON_ZERO = { fta: "free throw attempts", fg3a: "3-point attempts", blk: "blocks", stl: "steals", ast: "assists", reb: "rebounds", tov: "turnovers" };
export const ZERO = { games: 3, p: 0.002, baseMin: 150, careerMin: 500 };
// 0.233.0 (the user, 12/4, of "De'Aaron Fox hasn't had a steal in 5 straight games (149 minutes)": "any way to check these
// stats to see if it's the longest in their careers? I don't think you can check minutes but games works"). The run is set
// against every regular-season game he has played before it: the career file's, then this season's before the run began.
// Said when he has `games` games before it (a rookie's longest is no news): the longest of his career, or matching it, or
// his longest in `years` or more. A career-long run ranks `push` higher, a match half that ("longer timeframes garner more
// importance"). The three numbers are mine. Turnovers are not in the career file, so that run gets no career clause.
export const ZERO_CAREER = { games: 82, years: 1, push: 0.15 };   // push: 0.3 in 0.233.0; 0.15 from 0.239.0 (the user, 12/4: "can lower longest of his career to 0.15. again, this is all subjective")
const yearsApart = (a, b) => (Date.parse(b) - Date.parse(a)) / (365.25 * 864e5);
/**
 * His games without stat `k` before a run: how many games are on file, the longest run of them without one (`long`, and the
 * most minutes any such run took, `longMin`), and the day the last run of `n` or more ended (`last`).
 *   before  this season's games before the run (gamesByPlayer lines), oldest first
 * A run that is every game he has played this season may have begun last season: the games without one that end the
 * career file are then part of this run, not an earlier one (`tail`, their minutes `tailMin`, the first of them `tailFrom`),
 * and are left out of the counts. zeroRunLines adds them to the run (0.236.0).
 */
export function zeroCareer(career, id, before, k, n) {
  const C = career?.columns ? Object.fromEntries(career.columns.map((c, i) => [c, i])) : null, rows = career?.players?.[id];
  if (!C || C[k] == null || C.min == null || !rows) return null;
  const past = [...rows.filter((r) => r[C.min] > 0).map((r) => ({ d: r[C.date], v: r[C[k]], min: r[C.min] })).sort((a, b) => a.d.localeCompare(b.d)), ...before.map((g) => ({ d: g.d, v: g[k], min: g.min }))];
  let tail = 0, tailMin = 0, tailFrom = null;
  if (!before.length) while (past.length && !(past[past.length - 1].v > 0)) { const g = past.pop(); tail++; tailMin += g.min || 0; tailFrom = g.d; }
  let long = 0, longMin = 0, last = null, cur = 0, curMin = 0;
  for (const g of past) {
    if (g.v > 0) { cur = 0; curMin = 0; continue; }
    cur++; curMin += g.min || 0;
    if (cur > long) long = cur;
    if (curMin > longMin) longMin = curMin;
    if (cur >= n) last = g.d;
  }
  return { games: past.length, long, longMin: Math.round(longMin), last, tail, tailMin, tailFrom };
}
// The season a date belongs to, by its start year (a season starts in the fall; July-October 2020 is 2019-20's bubble).
const seasonYear = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(y === 2020 && m <= 10) ? y : y - 1; };
/**
 * A run: his last games played with 0 of a stat. Its chance from his own rate in the rest of his season (Poisson: e^(-rate x
 * minutes); with too little of a season outside the run, his career rate before this season (the guides' season rows: a
 * center who never shoots threes has a career rate near zero, so his run is nothing). No basis, no line. One line a player
 * (his rarest), tonight's notes. The season zero: the most minutes anyone has played this season with none of a stat, said
 * when his career rate makes none in that many minutes as unlikely as a run (a center with no threes isn't news).
 * With `career` (0.233.0), the run is also set against every game of his career: see ZERO_CAREER.
 * With `after` (0.290.0): after(gameId, playerId, stat, count) → { sec } or null, his seconds on the floor after his last one
 * in the game he had it (src/gameflow/lastplay.js, from the Game Flow files). Those minutes join the run's: its minutes,
 * chance and text count from his last one, not from the next game. Asked only when the whole of that game could make the
 * line; the games count and the career clause are unchanged (the career file has no play-by-play).
 */
export function zeroRunLines({ rows = [], names = {}, stars = {}, careers = {}, career = null, after = null } = {}) {
  const P = gamesByPlayer(rows), out = [], wholeRun = new Set();
  const totalMin = Object.fromEntries(Object.entries(P).map(([id, gs]) => [id, gs.reduce((a, x) => a + x.min, 0)]));
  const minRank = Object.fromEntries(Object.entries(totalMin).sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i + 1]));
  for (const [id, gs] of Object.entries(P)) {
    const name = names[id];
    if (!name || gs.length < ZERO.games) continue;
    let best = null;
    for (const [k, say, good, w] of ZERO_STATS) {
      let i = gs.length - 1; while (i >= 0 && !(gs[i][k] > 0)) i--;
      const run = gs.slice(i + 1), n = run.length, games = run.reduce((a, x) => a + x.min, 0);
      if (n < ZERO.games || !Math.round(games)) continue;
      const rest = gs.slice(0, i + 1), rm = rest.reduce((a, x) => a + x.min, 0);
      const c = careers[id], cr = c?.min >= ZERO.careerMin && c[k] != null ? c[k] / c.min : null;
      const rate = rm >= ZERO.baseMin ? rest.reduce((a, x) => a + x[k], 0) / rm : cr;
      if (!rate) continue;
      // 0.290.0: his minutes after his last one, in that game
      const lastG = i >= 0 ? gs[i] : null, tail = lastG && after && Math.exp(-rate * (games + lastG.min)) <= ZERO.p ? after(lastG.g.id, id, k, lastG[k]) : null;
      const tailMin = tail?.sec > 0 ? tail.sec / 60 : 0, m = Math.round(games + tailMin), lastOn = tailMin ? lastG.d : null;
      const p = Math.exp(-rate * m);
      if (p > ZERO.p) continue;
      const prom = stars[name] ?? 0;
      const Z = zeroCareer(career, id, rest, k, n), on = Z && Z.games >= ZERO_CAREER.games;
      // 0.236.0 (the user, 12/4, of "Luke Kornet hasn't attempted a three in 23 straight games … every game he has played this
      // season", when he had none in all 68 games of 2025-26 either: "we can fix the zero-run cut off at the season's start"):
      // a run that is every game this season carries back through the games without one that end his career file, as the
      // 10+ points runs do. The run's length, minutes, chance and career clause are the whole run's.
      const back = Z && i < 0 ? Z.tail : 0, N = n + back, M = m + (back ? Math.round(Z.tailMin) : 0), pr = back ? Math.exp(-rate * M) : p;
      const start = back ? Z.tailFrom : run[0].d, last = back ? zeroCareer(career, id, rest, k, N).last : Z?.last;   // his last run as long as the whole one
      const most = on && N > Z.long, ties = on && N === Z.long, since = on && N < Z.long && last && yearsApart(last, start) >= ZERO_CAREER.years ? last : null;
      const clause = most ? `, the longest of his career${Z.long >= 2 ? ` (previously ${Z.long})` : ""}` : ties ? ", matching the longest of his career" : since ? `, his longest since ${mdy(since)}` : "";
      const span = back ? `, going back to ${seasonYear(Z.tailFrom) === seasonYear(run[0].d) - 1 ? "last season" : mdy(Z.tailFrom)}` : i < 0 ? ", every game he has played this season" : "";
      const score = 2.8 + Math.min(1.2, (lg10(pr) - 2) * 0.35) + 0.6 * prom + w + (good ? 0.1 : 0) + (most ? ZERO_CAREER.push : ties ? ZERO_CAREER.push / 2 : 0);
      if (!best || score > best.score) best = { score, text: `${name} ${say(N, M, lastOn)}${span}${clause}`, k, p: pr, whole: i < 0,
        cols: { stat: k, good, games: N, minutes: M, per36: r1(rate * 36), whole: i < 0, ...(lastOn ? { lastOn, tail: Math.round(tailMin) } : {}), ...(back ? { seasonGames: n, seasonMinutes: m, from: Z.tailFrom } : {}), ...(on ? { careerLong: Z.long, careerLongMin: Z.longMin, careerGames: Z.games, ...(most ? { careerMost: true } : {}) } : {}) } };
    }
    if (best) { out.push({ kind: "pstreak", team: gs[gs.length - 1].team, player: name, key: `zero|${id}`, zero: { stat: best.k, chance: Number(best.p.toPrecision(2)) }, score: r2(best.score), text: best.text, chance: Number(best.p.toPrecision(2)), cols: best.cols }); if (best.whole) wholeRun.add(`${id}|${best.k}`); }
  }
  // the season zero: the most minutes without one, among the league's big-minute players
  for (const [k] of ZERO_STATS) {
    const none = Object.entries(P).filter(([id, gs]) => names[id] && gs.every((x) => !(x[k] > 0))).sort((a, b) => totalMin[b[0]] - totalMin[a[0]]);
    const top = none[0];
    if (!top || wholeRun.has(`${top[0]}|${k}`)) continue;
    const id = top[0], m = Math.round(totalMin[id]), next = none[1], c = careers[id];
    if (!(c?.min >= ZERO.careerMin) || Math.exp(-(c[k] / c.min) * m) > ZERO.p) continue;   // his career rate makes none this unlikely
    out.push({ kind: "pstreak", team: top[1][top[1].length - 1].team, player: names[id], key: `zeroseason|${id}|${k}`, zero: { stat: k, chance: Number(Math.exp(-(c[k] / c.min) * m).toPrecision(2)) }, score: r2(3.0 + Math.min(0.8, (lg10(Math.exp(-(c[k] / c.min) * m)) - 2) * 0.3) + 0.5 * (stars[names[id]] ?? 0)),
      cols: { stat: k, games: top[1].length, minutes: m, per36: r1((c[k] / c.min) * 36), whole: true, season: true, next: next ? names[next[0]] || next[0] : null, nextMin: next ? Math.round(totalMin[next[0]]) : null },
      text: `${names[id]} has no ${SEASON_ZERO[k]} in ${fmt(m)} minutes this season (${minRank[id] <= 30 ? `${ord(minRank[id])} in the league in minutes` : `${pl(top[1].length, "game")}`}), the most minutes without one${next ? ` (next: ${names[next[0]] || next[0]}, ${fmt(Math.round(totalMin[next[0]]))})` : ""}` });
  }
  return out;
}

// ---------- zero runs in one quarter (0.257.0) ----------
/**
 * The user, 12/5, of the Runs without a stat table: "is draymonds minutes without a point in the fourth quarter tracked? or is it
 * only full game stats. and its not draymond specifically, but he hasnt scored in the fourth quarter this season."
 * A run of his last games that he played in a quarter without scoring in it, against his own scoring: the chance of no scoring
 * play (a field goal or a trip to the line) in that many minutes at his rate this season (every quarter, so a quarter-only slump
 * shows). Every player and quarter; one line a player, his rarest. From the results store's quarter lines (row.qp for the 1st to
 * 3rd, row.q4 for the 4th: [side, then per quarter seconds, points, FGM, FGA, 3PM, 3PA, FTM, FTA]).
 */
export const QZERO = { games: 4, p: 0.01, minutes: 30 };
const QWORD = ["1st", "2nd", "3rd", "4th"];
export function quarterZeroLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), out = [];
  // his line for quarter k; [0, …] when the quarter's lines are on file and he isn't in them (didn't play it); null when they aren't on file
  const qline = (g, id, k) => { const src = k === 4 ? (g.q4?.ok ? g.q4.p : null) : g.qp?.p; if (!src) return null; const r = src[id]; return r ? (k === 4 ? r.slice(1, 9) : r.slice(1 + (k - 1) * 8, 1 + k * 8)) : [0, 0, 0, 0, 0, 0, 0, 0]; };
  for (const [id, gs] of Object.entries(P)) {
    const name = names[id];
    if (!name || gs.length < QZERO.games) continue;
    const min = gs.reduce((a, x) => a + x.min, 0);
    const trips = gs.reduce((a, x) => a + x.fgm + Math.ceil((x.ftm || 0) / 2), 0);   // scoring plays: baskets, and trips that scored
    if (!(min > 0) || !(trips > 0)) continue;
    const rate = trips / min;
    let best = null;
    for (let k = 1; k <= 4; k++) {
      // a game whose quarter lines aren't on file ends the run there: he may have scored in it
      const played = gs.map((x) => ({ x, q: qline(x.g, id, k) })).filter((y) => y.q == null || y.q[0] > 0);
      if (played.length < QZERO.games) continue;
      let i = played.length - 1; while (i >= 0 && played[i].q && !(played[i].q[1] > 0)) i--;
      const whole0 = i < 0 || (played[i].q == null && played.slice(0, i).every((y) => y.q == null));
      const run = played.slice(i + 1), n = run.length, m = run.reduce((a, y) => a + y.q[0] / 60, 0);
      if (n < QZERO.games || m < QZERO.minutes) continue;
      const p = Math.exp(-rate * m);
      if (p > QZERO.p) continue;
      const shots = run.reduce((a, y) => a + (y.q[3] || 0), 0), fta = run.reduce((a, y) => a + (y.q[7] || 0), 0);
      const score = 2.7 + Math.min(1.2, (lg10(p) - 2) * 0.35) + 0.6 * (stars[name] ?? 0) + (k === 4 ? 0.15 : 0);
      if (!best || score > best.score) best = { k, n, m: Math.round(m), p, score, whole: i < 0 && whole0, shots, fta };
    }
    if (!best) continue;
    const { k, n, m, p, whole, shots, fta } = best;
    out.push({ kind: "pstreak", team: gs[gs.length - 1].team, player: name, key: `qzero|${id}|${k}`, zero: { stat: `q${k}pts`, chance: Number(p.toPrecision(2)) }, score: r2(best.score), chance: Number(p.toPrecision(2)),
      text: `${name} hasn't scored in the ${QWORD[k - 1]} quarter in ${n} straight games he played in it (${fmt(m)} minutes; ${pl(shots, "shot")}, ${pl(fta, "free throw")})${whole ? ", every game he has played in it this season" : ""}`,
      cols: { stat: `q${k}pts`, games: n, minutes: m, per36: r1((36 * gs.reduce((a, x) => a + x.pts, 0)) / min), whole, shots, fta } });
  }
  return out;
}

// ---------- usage ----------
/** Possessions he used and the team's while he was on the floor (its possessions x his share of its minutes). */
function usageParts(x) {
  if (!x.tbox || !x.teamMin || !(x.min > 0)) return null;
  const mine = x.fga + 0.44 * x.fta + x.tov, team = x.tbox[BX.fga] + 0.44 * x.tbox[BX.fta] + x.tbox[BX.tov];
  return { used: mine, avail: (team * x.min) / (x.teamMin / 5) };
}
const usageOf = (gs) => { let u = 0, a = 0; for (const x of gs) { const p = usageParts(x); if (p) { u += p.used; a += p.avail; } } return a ? { usg: (100 * u) / a, used: u, avail: a } : null; };
export const USAGE = { minMpg: 15, minGames: 5, gap: 4, p: 0.01, spans: [5, 8, 12] };
/** Every regular's season usage (for the page) and his rank. */
export { usageOf };
export function usageData({ rows = [], names = {} } = {}) {
  const P = gamesByPlayer(rows), list = [];
  for (const [id, gs] of Object.entries(P)) {
    const m = gs.reduce((a, x) => a + x.min, 0) / gs.length, u = usageOf(gs);
    if (!names[id] || !u || gs.length < USAGE.minGames || m < USAGE.minMpg) continue;
    list.push({ id, name: names[id], team: gs[gs.length - 1].team, g: gs.length, mpg: r1(m), usg: r1(u.usg) });
  }
  list.sort((a, b) => b.usg - a.usg).forEach((x, i) => (x.rank = i + 1));
  return list;
}
/** A usage move over his last games (whichever span is the most unlikely), against his share before. */
export function usageLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), out = [];
  for (const [id, gs] of Object.entries(P)) {
    const name = names[id];
    if (!name || gs.length < USAGE.minGames * 2) continue;
    let best = null;
    const own = ownRun(gs);   // 0.341.0
    for (const n of USAGE.spans) {
      if (gs.length - n < USAGE.minGames || n > own) continue;
      const mp = (a) => a.reduce((q, x) => q + x.min, 0) / a.length;
      if (mp(gs.slice(-n)) < USAGE.minMpg || mp(gs.slice(0, -n)) < USAGE.minMpg) continue;
      const A = usageOf(gs.slice(-n)), B = usageOf(gs.slice(0, -n));
      if (!A || !B || B.avail < 50) continue;
      const pB = B.used / B.avail, z = (A.used - pB * A.avail) / Math.sqrt(A.avail * pB * (1 - pB)), p = normTail(Math.abs(z));
      if (Math.abs(A.usg - B.usg) < USAGE.gap || p > USAGE.p) continue;
      if (!best || p < best.p) best = { n, A, B, p };
    }
    if (!best) continue;
    const up = best.A.usg > best.B.usg, mpgB = gs.slice(0, -best.n).reduce((a, x) => a + x.min, 0) / (gs.length - best.n), mpgA = gs.slice(-best.n).reduce((a, x) => a + x.min, 0) / best.n;
    out.push({ kind: "shift", team: gs[gs.length - 1].team, player: name, key: `usage|${id}`, score: r2(3.0 + Math.min(0.9, (lg10(best.p) - 2) * 0.3) + 0.6 * (stars[name] ?? 0)), chance: Number(best.p.toPrecision(2)),
      cols: { games: best.n, since: gs[gs.length - best.n].d, usg: r1(best.A.usg), before: r1(best.B.usg), mpg: r1(mpgA), mpgBefore: r1(mpgB) },
      text: `${name}'s usage rate is ${d1(best.A.usg)}% over his last ${best.n} games (since ${md(gs[gs.length - best.n].d)}), ${up ? "up" : "down"} from ${d1(best.B.usg)}% before (${d1(mpgA)} minutes a game, ${d1(mpgB)} before)`,
      // 0.370.102 (the user, 12/23, of Karl-Anthony Towns's line: "something that can be shown similar to player's quarter split
      // or by opponent record"): the same numbers as two columns for the home page (`cmp`); the sentence is unchanged
      // His minutes are a row of their own only when they moved by a tenth or more (the user, 12/17, of a stat that barely
      // changed: "it doesn't really make sense to show it"); otherwise they are in the small print. The tenth is Claude's.
      cmp: { head: `${name}, usage rate`, now: `Last ${best.n}`, was: `Previous ${gs.length - best.n}`,
        sub: `Since ${md(gs[gs.length - best.n].d)}${Math.abs(mpgA - mpgB) >= 0.1 * mpgB ? "" : `. Minutes a game: ${d1(mpgA)}, ${d1(mpgB)} before`}`,
        rows: [{ k: "usg", l: "Usage rate", now: r1(best.A.usg), was: r1(best.B.usg), pct: true }, ...(Math.abs(mpgA - mpgB) >= 0.1 * mpgB ? [{ k: "min", l: "Minutes a game", now: r1(mpgA), was: r1(mpgB) }] : [])] } });
  }
  return out;
}

// ---------- wins and losses ----------
export const WINLOSS = { games: 5, z: 3, ppg: 10 };
/** His points in wins and in losses, when the gap is far beyond what game-to-game swings give (z of the difference). */
export function winLossLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), out = [];
  for (const [id, gs] of Object.entries(P)) {
    const name = names[id], W = gs.filter((x) => x.win), L = gs.filter((x) => !x.win);
    if (!name || W.length < WINLOSS.games || L.length < WINLOSS.games) continue;
    const mean = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length, vr = (a, k) => { const m = mean(a, k); return a.reduce((s, x) => s + (x[k] - m) ** 2, 0) / Math.max(1, a.length - 1); };
    if (mean(gs, "pts") < WINLOSS.ppg) continue;
    const z = (mean(W, "pts") - mean(L, "pts")) / Math.sqrt(vr(W, "pts") / W.length + vr(L, "pts") / L.length || 1);
    if (Math.abs(z) < WINLOSS.z) continue;
    const fg = (a) => { const m = a.reduce((s, x) => s + x.fgm, 0), t = a.reduce((s, x) => s + x.fga, 0); return t ? `${d1((100 * m) / t)}%` : "n/a"; };
    const t = gs[gs.length - 1].team;
    out.push({ kind: "shift", team: t, player: name, key: `winloss|${id}`, score: r2(2.9 + Math.min(0.8, (Math.abs(z) - WINLOSS.z) * 0.3) + 0.6 * (stars[name] ?? 0)),
      cols: { wG: W.length, wPts: r1(mean(W, "pts")), wFg: fg(W), lG: L.length, lPts: r1(mean(L, "pts")), lFg: fg(L), gap: r1(mean(W, "pts") - mean(L, "pts")) },
      text: `${name} in ${nick(t)} wins: ${d1(mean(W, "pts"))} points on ${fg(W)} shooting (${pl(W.length, "game")}); in losses: ${d1(mean(L, "pts"))} on ${fg(L)} (${pl(L.length, "game")})${z < 0 ? ": he scores more when they lose" : ""}` });
  }
  return out;
}

// ---------- the fourth quarter ----------
export const Q4 = { min3: 18, close: 12, games: 6, minSat: 3, p: 0.01 };
/**
 * A regular (Q4.min3+ minutes through three quarters) who sat the whole fourth quarter of close games (within Q4.close
 * entering it): over his last games, whichever span is the most unlikely against how often he sat it before, pulled toward
 * the league's rate for regulars (about 1 close game in 30).
 */
export function q4BenchLines({ rows = [], names = {}, stars = {} } = {}) {
  const games = [...rows].filter((g) => g.q4?.ok && g.q4.p && g.qp?.p && g.hq && g.aq && g.pl).sort((a, b) => a.d.localeCompare(b.d));
  const seen = {};
  for (const g of games) {
    const after3 = (g.hq || []).slice(0, 3).reduce((a, x) => a + x, 0) - (g.aq || []).slice(0, 3).reduce((a, x) => a + x, 0);
    if (Math.abs(after3) > Q4.close) continue;
    for (const [id, q] of Object.entries(g.qp.p)) {
      const sec3 = q[1] + q[9] + q[17];
      if (sec3 < Q4.min3 * 60) continue;
      const sat = !(g.q4.p[id]?.[1] > 0);
      (seen[id] ??= []).push({ d: g.d, sat, team: q[0] === 0 ? g.h : g.a });
    }
  }
  const out = [], all = Object.values(seen).flat(), league = all.length ? all.filter((x) => x.sat).length / all.length : 0.05;
  for (const [id, list] of Object.entries(seen)) {
    const name = names[id];
    if (!name || list.length < Q4.games) continue;
    let best = null;
    for (let n = Q4.games, own = ownRun(list); n <= Math.min(list.length, own); n++) {   // 0.341.0: not across a trade
      const A = list.slice(-n), k = A.filter((x) => x.sat).length, B = list.slice(0, -n);
      // how often he sat it before, pulled toward the league's rate for regulars (5 games' worth of it)
      const pB = Math.max(0.02, (B.filter((x) => x.sat).length + 5 * league) / (B.length + 5));
      if (k < Q4.minSat) continue;
      const p = binomTail(k, n, pB, true);
      if (p <= Q4.p && (!best || p < best.p)) best = { n, k, p };
    }
    if (!best) continue;
    const t = list[list.length - 1].team;
    out.push({ kind: "shift", team: t, player: name, key: `q4bench|${id}`, score: r2(3.0 + Math.min(0.8, (lg10(best.p) - 2) * 0.3) + 0.6 * (stars[name] ?? 0)), chance: Number(best.p.toPrecision(2)),
      cols: { sat: best.k, of: best.n },
      text: `${name} has sat the entire fourth quarter in ${best.k} of his last ${best.n} close games (within ${Q4.close} entering it) after playing ${Q4.min3}+ minutes through three` });
  }
  return out;
}

// ---------- minutes runs ----------
export const MINUTES = { levels: [30, 32, 34, 36, 38, 40], games: 8 };
/** The league's longest run of games at each minutes level; one line a player, at the highest level he leads. */
// 0.370.163 (the 12/30 home page review, finding 2: "AJ Dybantsa has played 32+ minutes in 19 straight games" when ESPN's 32 on
// 12/16 was 31:48 by NBA.com's rotation; the standing rule that ESPN rounds minutes): a game at exactly the level by ESPN's
// whole minutes is settled by NBA.com's seconds (`secs`: { gameId: { espnId: seconds } }, docs/data/lineups.json) where it has
// the game; without them ESPN's minute stands
export function atLeastMinutes(g, lv, secs) {
  if (!(g.min >= lv)) return false;
  if (g.min > lv) return true;
  const s = secs?.[String(g.g?.id)]?.[String(g.id)];
  return s == null ? true : s >= lv * 60;
}
export function minutesRunLines({ rows = [], names = {}, stars = {}, secs = null } = {}) {
  const P = gamesByPlayer(rows), out = [], led = {};
  for (const lv of MINUTES.levels) {
    const runs = [];
    for (const [id, gs] of Object.entries(P)) { let n = 0; for (let i = gs.length - 1; i >= 0 && atLeastMinutes(gs[i], lv, secs); i--) n++; if (n) runs.push([id, n]); }
    runs.sort((a, b) => b[1] - a[1]);
    const [lead, second] = runs;
    if (lead && lead[1] >= MINUTES.games && (!second || second[1] < lead[1])) led[lead[0]] = { lv, n: lead[1], next: second, tied: second ? runs.filter((r) => r[1] === second[1]).length : 0, runs };
  }
  for (const [id, x] of Object.entries(led)) {
    const gs = P[id], name = names[id];
    if (!name) continue;
    out.push({ kind: "pstreak", team: gs[gs.length - 1].team, player: name, key: `minrun|${id}`, score: r2(2.8 + Math.min(0.8, (x.n - MINUTES.games) / 15) + (x.lv - 30) / 25 + 0.5 * (stars[name] ?? 0)),
      cols: { level: x.lv, games: x.n, next: x.next ? names[x.next[0]] || x.next[0] : null, nextGames: x.next ? x.next[1] : null },
      // 0.353.0 (the user, 12/16, of Barnes's 11 straight at 34+ minutes: "i think a lot of these notes could use a table. this for
      // example could display the top players at 34+ minutes in consecutive games"): the league's active runs at that level, the
      // ten longest and everyone level with the tenth, with where each began and his minutes a game in it
      table: (() => { const cut = x.runs[Math.min(9, x.runs.length - 1)][1], top = x.runs.filter((r) => r[1] >= Math.max(2, cut)).slice(0, 25); let rank = 0, prev = null;
        // 0.370.127 (the user, 12/26: "remove the since column in the Dybantsa table and tables like it. it takes up too much room")
        return { title: `Active runs of ${x.lv}+ minutes`, cols: ["#", "Player", "Games", "Min a game"], hi: 0,
          rows: top.map(([pid, n], i) => { if (n !== prev) { rank = i + 1; prev = n; } const run = P[pid].slice(-n); return [rank, names[pid] || pid, n, (run.reduce((a, g) => a + g.min, 0) / n).toFixed(1)]; }) }; })(),
      text: `${name} has played ${x.lv}+ minutes in ${x.n} straight games, the longest active run in the league${x.next ? ` (next: ${nextSay(names[x.next[0]] || x.next[0], x.next[1], x.tied)})` : ""}` });
  }
  return out;
}

// ---------- assists to turnovers ----------
export const ASTTO = { apg: 5, spans: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] };
/** His best stretch of assists to turnovers (any span from 5 to 15 games, ending last game), when no one's is better this season. */
export function astToLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), out = [];
  // every stretch this season, by span: the best ratio anyone has had
  const bestBy = {};
  for (const [id, gs] of Object.entries(P)) for (const n of ASTTO.spans) for (let e = n; e <= gs.length; e++) {
    const s = gs.slice(e - n, e), a = s.reduce((q, x) => q + x.ast, 0), t = s.reduce((q, x) => q + x.tov, 0);
    if (a / n < ASTTO.apg) continue;
    const ratio = a / Math.max(t, 0.5);
    if (!bestBy[n] || ratio > bestBy[n].ratio) bestBy[n] = { ratio, id, end: e === gs.length };
  }
  for (const [id, gs] of Object.entries(P)) {
    const name = names[id];
    if (!name) continue;
    let mine = null;
    for (const n of ASTTO.spans) {
      if (gs.length < n || n > ownRun(gs) || bestBy[n]?.id !== id || !bestBy[n].end) continue;   // 0.341.0
      const s = gs.slice(-n), a = s.reduce((q, x) => q + x.ast, 0), t = s.reduce((q, x) => q + x.tov, 0);
      if (!mine || n > mine.n) mine = { n, a, t };
    }
    if (!mine) continue;
    out.push({ kind: "pstreak", team: gs[gs.length - 1].team, player: name, key: `astto|${id}`, score: r2(3.0 + Math.min(0.6, mine.n / 25) + 0.6 * (stars[name] ?? 0)),
      cols: { games: mine.n, ast: mine.a, tov: mine.t, ratio: r1(mine.a / Math.max(mine.t, 1)) },
      text: `${name} has ${mine.a} assists and ${pl(mine.t, "turnover")} over his last ${mine.n} games, the best ratio of any ${mine.n}-game stretch of ${ASTTO.apg}+ assists a game this season (${mine.a / Math.max(mine.t, 1) >= 10 ? d1(mine.a / Math.max(mine.t, 1)) : (mine.a / Math.max(mine.t, 1)).toFixed(1)} to 1)` });
  }
  return out;
}

// ---------- team leaders ----------
export const LEADERS = { share: 0.6 };
const LEAD_STATS = [["pts", "points"], ["reb", "rebounds"], ["ast", "assists"], ["stl", "steals"], ["blk", "blocks"]];
/**
 * A player leading his team a game in points, rebounds and assists (Carmelo's 2016 kind), or in four or five of points,
 * rebounds, assists, steals and blocks; with how many others in the league do the same. Players with 60% of the team's games.
 */
export function teamLeaderLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), byTeam = {}, teamGames = {};
  for (const g of rows.filter((x) => x.hs != null && !x.cupFinal)) for (const t of [g.h, g.a]) teamGames[t] = (teamGames[t] || 0) + 1;
  for (const [id, gs] of Object.entries(P)) {
    const t = gs[gs.length - 1].team, mine = gs.filter((x) => x.team === t);
    if (!names[id] || mine.length < LEADERS.share * (teamGames[t] || 0)) continue;
    (byTeam[t] ??= []).push({ id, g: mine.length, ...Object.fromEntries(LEAD_STATS.map(([k]) => [k, mine.reduce((a, x) => a + x[k], 0) / mine.length])) });
  }
  const leads = [];
  for (const [t, ps] of Object.entries(byTeam)) for (const p of ps) {
    const ks = LEAD_STATS.filter(([k]) => p[k] > 0 && ps.every((q) => q === p || p[k] > q[k])).map(([k]) => k);
    const trio = ["pts", "reb", "ast"].every((k) => ks.includes(k));
    if (trio || ks.length >= 4) leads.push({ t, p, ks, trio });
  }
  const say = (ks) => { const w = ks.map((k) => LEAD_STATS.find((x) => x[0] === k)[1]); return w.length === 2 ? w.join(" and ") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`; };
  return leads.map(({ t, p, ks, trio }) => {
    const same = leads.filter((x) => (ks.length >= 4 ? x.ks.length >= ks.length : x.trio)).length;
    const what = ks.length >= 4 ? `${ks.length} of points, rebounds, assists, steals and blocks` : "points, rebounds and assists";
    return { kind: "team", team: t, player: names[p.id], key: `teamlead|${p.id}`, score: r2(3.0 + (ks.length - 3) * 0.4 + (same === 1 ? 0.4 : 0) + 0.5 * (stars[names[p.id]] ?? 0)),
      // 0.370.127 (the user, 12/26: "team leader stats should read the number first then the stat"; of the Others in the league
      // column: "if all it means is that there are two other people, I know that because I can see the list"): `others` stays in
      // the file for the sentence's count and is no longer a column on the page
      cols: { leads: ks.map((k) => `${r1(p[k])} ${LEAD_STATS.find((x) => x[0] === k)[1]}`).join(", "), count: ks.length, others: same - 1 },
      text: `${names[p.id]} leads the ${nick(t)} in ${say(ks)} a game: ${same === 1 ? `the only player in the league leading his team in ${what}` : `one of ${same} players leading their teams in ${what}`}` };
  });
}

// ---------- his team's record when he reaches a mark ----------
export const MARK = { games: 10, side: 3, p: 0.002, stats: [["pts", "scores", "points"], ["reb", "grabs", "rebounds"], ["ast", "has", "assists"], ["fg3m", "makes", "threes"], ["stl", "has", "steals"], ["blk", "has", "blocks"], ["tov", "commits", "turnovers"]] };
/**
 * His team's record when he reaches a mark and when he doesn't, at whichever stat and mark split its games most unlikely
 * (two-sided, Fisher's exact test over every mark he has reached: "The Celtics are 9-0 when Jaylen Brown scores 30+ and 3-8
 * when he doesn't", or the other way, as in Rondo's 7-17 with 15+ assists). One line a player; this season's games for his
 * current team.
 */
export function markRecordLines({ rows = [], names = {}, stars = {} } = {}) {
  const P = gamesByPlayer(rows), out = [];
  for (const [id, all] of Object.entries(P)) {
    const name = names[id], t = all.length ? all[all.length - 1].team : null, gs = all.filter((x) => x.team === t);
    if (!name || gs.length < MARK.games) continue;
    let best = null;
    for (const [k, verb, noun] of MARK.stats) {
      for (const m of [...new Set(gs.map((x) => x[k]))].filter((v) => v > 0).sort((a, b) => a - b)) {
        const hit = gs.filter((x) => x[k] >= m), miss = gs.filter((x) => x[k] < m);
        if (hit.length < MARK.side || miss.length < MARK.side) continue;
        const hw = hit.filter((x) => x.win).length, mw = miss.filter((x) => x.win).length;
        const p = fisher(hw, hit.length, mw, miss.length);
        if (p <= MARK.p && (!best || p < best.p)) best = { k, verb, noun, m, hw, hl: hit.length - hw, mw, ml: miss.length - mw, p };
      }
    }
    if (!best) continue;
    const b = best, what = b.k === "pts" ? `${b.m}+` : `${b.m}+ ${b.m === 1 ? b.noun.replace(/s$/, "").replace(/ve$/, "f") : b.noun}`;
    out.push({ kind: "shift", team: t, player: name, key: `markrec|${id}`, score: r2(3.1 + Math.min(0.8, (lg10(b.p) - 2.7) * 0.3) + 0.6 * (stars[name] ?? 0)), chance: Number(b.p.toPrecision(2)),
      cols: { mark: `${b.m}+ ${b.k === "pts" ? "points" : b.noun}`, hit: `${b.hw}-${b.hl}`, miss: `${b.mw}-${b.ml}` },
      text: `The ${nick(t)} are ${b.hw}-${b.hl} when ${name} ${b.verb} ${what} and ${b.mw}-${b.ml} when he doesn't` });
  }
  return out;
}
/** Two-sided Fisher's exact test of a 2x2 table (wins a of n, wins c of m). */
export function fisher(a, n, c, m) {
  const K = a + c, N = n + m, lf = (x) => { let s = 0; for (let i = 2; i <= x; i++) s += Math.log(i); return s; };
  const lc = (x, y) => lf(x) - lf(y) - lf(x - y), pr = (x) => Math.exp(lc(n, x) + lc(m, K - x) - lc(N, K));
  const p0 = pr(a); let p = 0;
  for (let x = Math.max(0, K - m); x <= Math.min(n, K); x++) { const q = pr(x); if (q <= p0 * (1 + 1e-9)) p += q; }
  return Math.min(1, p);
}

// ---------- league leaders since a date ----------
// 0.227.0 (the user, 12/3: Giannis and Wembanyama "played 4 games in the five game stretch … both have more rebounds per
// game over their team's last 5 games even though [they] missed one of the games"; then, asked for the bar, "Two-thirds"):
// a player counts a game when he played two-thirds of HIS OWN team's games since the date (rounded up), and at least
// SINCE.games. It was 70% of the most games anyone had played, and at least 5: Giannis, in all 4 of Miami's games since
// 11/23, was left out of "Since 11/23, Donovan Clingan leads the league in rebounds a game (12.8 …)" with 13.8.
//
// 0.333.5 (the 12/14/26 review, judgment call 5: "Since 12/7, Scottie Barnes leads the league in points: 105 total and 35.0 a
// game (3 games …)" when Victor Wembanyama had 40.5 in both of San Antonio's games since; the user, 12/14: "the since 12/7
// means since 12/7, it's three games for barnes but two for wembanyama. if you want all players' last three games, then
// you need to compensate for that"). THE RULE: a since-date claim is by the date. Everyone with two-thirds of his own
// team's games since the date is in the comparison, however few that is. SINCE.games (3, Claude's) no longer keeps anyone
// out of it: it only decides whether the leader gets a line. When the real leader has fewer, no one "leads since" that
// date, and the finder's longer stretches are tried as before.
export const SINCE = { days: [7, 10, 14, 21, 28, 35, 42, 56], share: 2 / 3, games: 3, part: 0.6, overGames: 2 };
const SINCE_STATS = [["pts", "points"], ["reb", "rebounds"], ["ast", "assists"], ["stl", "steals"], ["blk", "blocks"], ["fg3m", "threes"]];
/** Games a player needs to count a game over a stretch in which his team played `teamGames`. */
export const sinceNeed = (teamGames) => Math.max(1, Math.ceil(SINCE.share * teamGames - 1e-9));
/**
 * A player leading the league in a stat since a date, when he doesn't lead it for the season: the longest stretch back
 * (SINCE.days) he leads it. Two ways (0.202.0; the user, 11/30: "you may have to incorporate league leaders with totals as
 * well, not just averages and percentages"): a game (among players with two-thirds of their own team's games since) and in
 * total (everyone). When the same player leads the same stat over the same stretch both ways, it is one line with both
 * numbers and both runners-up (0.227.0; the user, 12/2: "if you can merge the leaders information once without losing from
 * either, then it could work"). Otherwise one line a player each way.
 */
export function sinceLeaderLines({ rows = [], names = {}, stars = {}, today = null } = {}) {
  const P = gamesByPlayer(rows), out = [], days = rows.map((g) => g.d).filter(Boolean).sort();
  const last = days[days.length - 1];
  if (!last) return out;
  const teamDays = {};   // team -> its game days
  for (const g of rows.filter((x) => x.pl && x.hs != null && !x.cupFinal)) for (const t of [g.h, g.a]) (teamDays[t] ??= []).push(g.d);
  const teamGames = (t, from) => (teamDays[t] || []).filter((d) => d >= from).length;
  const leaderOf = (from, k, mode) => {
    const pool = Object.entries(P).map(([id, gs]) => [id, gs.filter((x) => x.d >= from)]).filter(([, gs]) => gs.length);
    const ok = ([, gs]) => mode !== "avg" || gs.length >= sinceNeed(teamGames(gs[gs.length - 1].team, from));
    const ranked = pool.filter(ok).map(([id, gs]) => { const t = gs.reduce((a, x) => a + x[k], 0); return [id, mode === "avg" ? t / gs.length : t, gs.length]; }).sort((a, b) => b[1] - a[1]);
    const shown = (v) => (mode === "avg" ? v.toFixed(1) : String(Math.round(v)));   // as the line prints it
    if (mode === "avg" && ranked[0] && ranked[0][2] < SINCE.games) return null;   // 0.333.5: the real leader has too few games for a line, and nobody else leads
    // 0.370.68 (the 12/21 audit, finding 11: "Since 12/14, Devin Booker leads the league in points: 142 total and 35.5 a
    // game" with Luka Dončić at 42.0 in 2 of the Lakers' games since; "Since 11/16, Desmond Bane … 4.3 a game" with Stephen
    // Curry at 5.67 in 6): the two-thirds rule is the user's (12/3) and stands; the line now names the best player it
    // keeps out, when his number a game is higher and he played SINCE.overGames or more (Claude's number)
    let over = null;
    if (mode === "avg" && ranked[0]) for (const e of pool) { if (ok(e)) continue; const gs = e[1], v = gs.reduce((a, x) => a + x[k], 0) / gs.length;
      if (gs.length >= SINCE.overGames && v > ranked[0][1] && (!over || v > over.v)) over = { id: e[0], v, g: gs.length, team: gs[gs.length - 1].team, tg: teamGames(gs[gs.length - 1].team, from) }; }
    return ranked[0] && (!ranked[1] || ranked[0][1] > ranked[1][1]) ? { id: ranked[0][0], v: ranked[0][1], g: ranked[0][2], next: ranked[1], tied: ranked[1] ? ranked.slice(1).filter((r) => shown(r[1]) === shown(ranked[1][1])).length : 0, over } : null;
  };
  const day = (n) => { const d = new Date(`${today || last}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  // a stretch is only "since" when it leaves out a good part of the season (no more than SINCE.part of its days)
  const span = (Date.parse(`${today || last}T12:00:00Z`) - Date.parse(`${days[0]}T12:00:00Z`)) / 864e5;
  const found = { avg: {}, tot: {} };
  for (const mode of ["avg", "tot"]) {
    const mine = found[mode];
    for (const [k, noun] of SINCE_STATS) {
      const season = leaderOf("0000", k, mode);
      for (const n of SINCE.days.filter((n) => n <= SINCE.part * span)) {
        const L = leaderOf(day(n), k, mode);
        if (!L || L.id === season?.id || !names[L.id]) continue;
        const prev = mine[L.id];
        if (!prev || n > prev.n) mine[L.id] = { n, k, noun, ...L, from: day(n) };
      }
    }
  }
  const avg1 = (y) => y.toFixed(1), tot1 = (y) => String(Math.round(y)), nm = (id) => names[id] || id;
  // 0.370.68: who the two-thirds rule keeps out of a per-game claim he would lead
  const overSay = (o) => (o && names[o.id] ? `; under two-thirds of his team's games: ${nm(o.id)}, ${avg1(o.v)} a game in ${o.g} of ${o.team}'s ${o.tg}` : "");
  const overCols = (o) => (o && names[o.id] ? { over: nm(o.id), overValue: Number(avg1(o.v)), overGames: o.g, overTeamGames: o.tg } : {});
  // 0.347.0 (the user, 12/14, of Curry's threes since 12/4: "could use an expanded table to show the players and totals at
  // the top"): the top ten behind a "since" line, ranked the way the line is (a game: two-thirds of his team's games)
  const topTable = (from, k, noun, mode, id) => {
    const pool = Object.entries(P).map(([pid, gs]) => [pid, gs.filter((x) => x.d >= from)]).filter(([, gs]) => gs.length);
    const ok = ([, gs]) => mode !== "avg" || gs.length >= sinceNeed(teamGames(gs[gs.length - 1].team, from));
    const R = pool.filter(ok).map(([pid, gs]) => ({ pid, t: gs.reduce((a, x) => a + x[k], 0), g: gs.length, team: gs[gs.length - 1].team }))
      .sort((a, b) => (mode === "avg" ? b.t / b.g - a.t / a.g : b.t - a.t) || a.g - b.g).slice(0, 10);
    let rank = 0, prev = null;
    return { title: `${noun[0].toUpperCase()}${noun.slice(1)} since ${md(from)}${mode === "avg" ? ", a game (two-thirds of his team's games or more)" : ""}`, cols: ["#", "Player", "Team", "G", "Total", "A game"],
      rows: R.map((r, i) => { const v = mode === "avg" ? avg1(r.t / r.g) : tot1(r.t); if (v !== prev) { rank = i + 1; prev = v; } return [rank, nm(r.pid), r.team, r.g, tot1(r.t), avg1(r.t / r.g)]; }),
      hi: R.findIndex((r) => r.pid === id) };
  };
  const scoreOf = (id, n, mode) => r2(2.9 + Math.min(0.6, n / 50) + 0.6 * (stars[names[id]] ?? 0) - (mode === "tot" ? 0.1 : 0));
  const merged = new Set();
  // Both ways over one stretch: at the per-game line's stretch first, then at the total's.
  for (const [id, a] of Object.entries(found.avg)) {
    const t0 = found.tot[id];
    if (!t0) continue;
    let per = null, tot = null;
    const T1 = leaderOf(a.from, a.k, "tot");
    if (T1?.id === id) { per = a; tot = T1; }
    else { const A2 = leaderOf(t0.from, t0.k, "avg"); if (A2?.id === id) { per = { ...A2, n: t0.n, k: t0.k, noun: t0.noun, from: t0.from }; tot = t0; } }
    if (!per) continue;
    const gs = P[id], next = [];
    if (tot.next && per.next && tot.next[0] === per.next[0] && !(tot.tied > 1) && !(per.tied > 1)) next.push(`${nm(tot.next[0])}, ${tot1(tot.next[1])} and ${avg1(per.next[1])}`);
    else { if (tot.next) next.push(nextSay(nm(tot.next[0]), tot1(tot.next[1]), tot.tied, " total")); if (per.next) next.push(nextSay(nm(per.next[0]), avg1(per.next[1]), per.tied, " a game")); }
    out.push({ kind: "shift", team: gs[gs.length - 1].team, player: names[id], key: `since|${id}|avg`, score: scoreOf(id, per.n, "avg"), table: topTable(per.from, per.k, per.noun, "tot", id),
      cols: { stat: per.noun, mode: "both", from: per.from, value: Number(avg1(per.v)), total: Math.round(tot.v), games: per.g, next: per.next ? nm(per.next[0]) : null, nextValue: per.next ? Number(avg1(per.next[1])) : null, nextTotal: tot.next ? nm(tot.next[0]) : null, nextTotalValue: tot.next ? Math.round(tot.next[1]) : null, ...overCols(per.over), ...(per.tied > 1 ? { nextTied: per.tied } : {}), ...(tot.tied > 1 ? { nextTotalTied: tot.tied } : {}) },
      text: `Since ${md(per.from)}, ${names[id]} leads the league in ${per.noun}: ${tot1(tot.v)} total and ${avg1(per.v)} a game (${pl(per.g, "game")}${next.length ? `; next: ${next.join("; ")}` : ""}${overSay(per.over)})` });
    merged.add(id);
  }
  for (const mode of ["avg", "tot"]) {
    for (const [id, x] of Object.entries(found[mode])) {
      if (merged.has(id)) continue;
      const gs = P[id], name = names[id], v = mode === "avg" ? avg1 : tot1;
      out.push({ kind: "shift", team: gs[gs.length - 1].team, player: name, key: `since|${id}|${mode}`, score: scoreOf(id, x.n, mode), table: topTable(x.from, x.k, x.noun, mode, id),
        cols: { stat: x.noun, mode, from: x.from, value: Number(v(x.v)), games: x.g, next: x.next ? nm(x.next[0]) : null, nextValue: x.next ? Number(v(x.next[1])) : null, ...(mode === "avg" ? overCols(x.over) : {}), ...(x.tied > 1 ? { nextTied: x.tied } : {}) },
        text: mode === "avg"
          ? `Since ${md(x.from)}, ${name} leads the league in ${x.noun} a game (${v(x.v)} in ${pl(x.g, "game")}${x.next ? `; next: ${nextSay(nm(x.next[0]), v(x.next[1]), x.tied)}` : ""}${overSay(x.over)})`
          : `Since ${md(x.from)}, ${name} leads the league in total ${x.noun} (${v(x.v)} in ${pl(x.g, "game")}${x.next ? `; next: ${nextSay(nm(x.next[0]), v(x.next[1]), x.tied)}` : ""})` });
    }
  }
  return out;
}

// ---------- teammate trios (0.203.0) ----------
// The user, 11/30, of a post ("Memphis: the only trio in the NBA with 40 made threes and 40+% from deep"): "something else
// that you could be tracking without my input." Three teammates who each reach a bar no other team's three all reach. The
// bars are round ones (resonance, not rarity): threes made in tens (fives under 20) at 35, 40 or 45% from three, and three
// 15-, 20- or 25-point scorers. Each player's games for his current team, half its games or more.
export const TRIO = { share: 0.5, fg3aPg: 2, pcts: [45, 40, 35], ppg: [25, 20, 15] };
export function trioLines({ rows = [], names = {} } = {}) {
  const P = gamesByPlayer(rows), byTeam = {}, teamGames = {};
  for (const g of rows.filter((x) => x.hs != null && !x.cupFinal)) for (const t of [g.h, g.a]) teamGames[t] = (teamGames[t] || 0) + 1;
  for (const [id, gs] of Object.entries(P)) {
    const t = gs[gs.length - 1].team, mine = gs.filter((x) => x.team === t);
    if (!names[id] || mine.length < TRIO.share * (teamGames[t] || 0)) continue;
    const s = (k) => mine.reduce((a, x) => a + x[k], 0);
    (byTeam[t] ??= []).push({ id, name: names[id], g: mine.length, fg3m: s("fg3m"), fg3a: s("fg3a"), pts: s("pts") });
  }
  const nice = (n) => (n >= 20 ? Math.floor(n / 10) * 10 : Math.floor(n / 5) * 5);
  const out = [], last = (n) => n.split(" ").slice(-1)[0];
  const list = (ps, f) => `${ps.slice(0, -1).map((p) => `${p.name} (${f(p)})`).join(", ")} and ${ps[ps.length - 1].name} (${f(ps[ps.length - 1])})`;
  // Threes: at each round percentage, the third-best total among a team's shooters at it.
  for (const pct of TRIO.pcts) {
    const at = Object.entries(byTeam).map(([t, ps]) => {
      const ok = ps.filter((p) => p.fg3a >= TRIO.fg3aPg * p.g && (100 * p.fg3m) / p.fg3a >= pct).sort((a, b) => b.fg3m - a.fg3m);
      return { t, three: ok.slice(0, 3), n: ok.length >= 3 ? ok[2].fg3m : 0 };
    }).filter((x) => x.n >= 10);
    for (const x of at) {
      const bar = nice(x.n), others = at.filter((y) => y.t !== x.t && y.n >= bar);
      if (others.length || out.some((o) => o.team === x.t && o.key.startsWith("trio3|"))) continue;
      out.push({ kind: "team", team: x.t, key: `trio3|${x.t}`, score: r2(2.7 + bar / 100 + (pct - 35) / 25),
        cols: { bar: `${bar}+ threes at ${pct}%+`, who: x.three.map((p) => last(p.name)).join(", ") },
        text: `${list(x.three, (p) => `${p.fg3m}, ${(100 * p.fg3m / p.fg3a).toFixed(1)}%`)} are the only three teammates in the league with ${bar}+ threes each at ${pct}%+ from three this season` });
    }
  }
  // Scorers: three teammates at a round scoring average.
  for (const ppg of TRIO.ppg) {
    const at = Object.entries(byTeam).map(([t, ps]) => ({ t, three: ps.filter((p) => p.pts / p.g >= ppg).sort((a, b) => b.pts / b.g - a.pts / a.g) })).filter((x) => x.three.length >= 3);
    for (const x of at) {
      if (out.some((o) => o.team === x.t && o.key.startsWith("trioP|"))) continue;
      const n = at.length;
      if (n > 3) continue;
      out.push({ kind: "team", team: x.t, key: `trioP|${x.t}`, score: r2(2.6 + ppg / 25 + (n === 1 ? 0.5 : 0)),
        cols: { bar: `three ${ppg}-point scorers`, who: x.three.slice(0, 3).map((p) => last(p.name)).join(", ") },
        text: `${list(x.three.slice(0, 3), (p) => (p.pts / p.g).toFixed(1))}: ${n === 1 ? `the only team with three players averaging ${ppg}+` : `one of ${n} teams with three players averaging ${ppg}+ (${at.filter((y) => y.t !== x.t).map((y) => y.t).join(", ")})`}` });
    }
  }
  return out;
}
