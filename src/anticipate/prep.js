/**
 * Prep stats (0.66): the kinds of line other accounts post before and after games, worked out ahead of time.
 * The user's examples (11/14), one detector each:
 *
 *   seasonLines  "Curry this season: 30.6 PPG (highest since '20-21), 50.3% FG (highest since '15-16), 45.7% 3PT (career-high)";
 *                "Durant: 21.0 PPG (lowest since his rookie year), 12.8 FGA/G (career-low)"; Jokić's career-worst 22.9% from three.
 *   absenceLines "Ayo Dosunmu since Anthony Edwards' injury: 20.6 PPG, 5.7 RPG… Wolves' leading scorer, 4-2 in that span."
 *   runLines     "Curry over the Warriors' 7-game winning streak: 6 GP, 33.8 PPG… 73.3 TS%"; Wemby over the Spurs' 9 straight.
 *   streakLines  "Players with 40+ in 5 straight games… Luka can join tonight"; Franz Wagner's 30+ in four straight.
 *   vsOppLines   "Jokić has a triple-double in 14 of his last 17 games vs. the Pelicans."
 *   paceLines    "Most points through the first 10 games of a season: … Luka Dončić 393 (this season)."
 *
 * History: the ESPN game logs of current players (2016-17 on) and the NBA Guide's year-by-year seasons (1979-80 on, active
 * players). The logs hold only current players, so every count from them is among current players; since 0.294.0 the build
 * gives whole careers (from 2003-04) and the lines say no window, where before they said "since 2016-17".
 */
import { md } from "../text.js";
import { seasonTotalLines } from "../records/seasontotals.js";
const STATS = ["min", "pts", "reb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "tov"];
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? (100 * m) / a : null);
const ts = (t) => (t.fga + 0.44 * t.fta ? (100 * t.pts) / (2 * (t.fga + 0.44 * t.fta)) : null);
const short = (season) => `'${season.slice(2, 4)}-${season.slice(5, 7)}`;
const surname = (n) => n.replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").slice(-1)[0];
/**
 * 0.347.0 (the user, 12/14: "matchup note like giannis against bulls could use a table with the last 8 game statlines"; his
 * rule: a line that is a streak against a team, a place on a list, or a club of N opens to the rows behind it): a line's
 * games as a table (index.html's "table" button; scripts/situations.js keeps one copy by id in tables.json). Most recent
 * first, at most `cap`; `mark` puts a check in the claim's column.
 */
export const TABLE_CAP = 25;
/** "A", "A and B", "A, B and C" (0.362.0: every season tied at an old mark is named). */
const listSay = (a) => (a.length <= 2 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
export function gamesTable(title, games, { mark = null, markCol = null, cap = TABLE_CAP } = {}) {
  const mdy = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`, list = games.slice().sort((a, b) => b.d.localeCompare(a.d));
  // 0.370.23 (the user, 12/18, of the "30+" column of checks under "Victor Wembanyama has scored 30+ in each of his last 3
  // games against CHI": "I don't need a checkmark telling me he scored 30 points. that's the point of the note. remove
  // that column"): no column of checks for a points mark (the Pts column says it), nor when every row would have one
  // (the table is the run itself). It stays where it tells rows apart: a double-double in 5 of his last 11.
  const shown = list.slice(0, cap), checks = !!mark && !/^\d+\+$/.test(String(markCol || "")) && !shown.every((g) => mark(g));
  return { title: `${title}${list.length > cap ? ` (the last ${cap})` : ""}`, cols: ["Date", ...(checks ? [markCol] : []), "Min", "Pts", "Reb", "Ast", "3PM"],
    rows: shown.map((g) => [mdy(g.d), ...(checks ? [mark(g) ? "✓" : ""] : []), g.min == null ? "" : Math.round(g.min), g.pts ?? "", g.reb ?? "", g.ast ?? "", g.fg3m ?? ""]) };
}

/**
 * 0.353.0 (the user, 12/16, of the table under "Since 11/25, Giannis Antetokounmpo leads the league in total rebounds": "can do
 * without the Team column in this table to create more room for data"): a line's table of players has no Team column, whichever
 * finder made it. A table of teams keeps its own.
 */
export const TABLE_TOP = { rows: 5, lead: 3, gap: 2, rel: 0.1 };
const tnum = (x) => (typeof x === "number" ? x : /^-?[\d,]*\.?\d+$/.test(String(x ?? "").trim()) ? Number(String(x).replace(/,/g, "")) : NaN);
/** The column a ranked table is ordered by: the numeric one where two rows share a place exactly when they share a value. */
function rankedBy(t) {
  for (let j = 1; j < t.cols.length; j++) {
    if (t.cols[j] === "G" || /rank/i.test(t.cols[j])) continue;
    const v = t.rows.map((r) => tnum(r[j]));
    if (v.some(Number.isNaN)) continue;
    if (t.rows.every((r, k) => !k || (String(r[0]) === String(t.rows[k - 1][0])) === (v[k] === v[k - 1])) && new Set(v).size > 1) return j;
  }
  return -1;
}
/**
 * 0.370.24 (the user, 12/18, of the ten rows under "Since 11/27, Giannis Antetokounmpo leads the league in total rebounds":
 * "in most cases on the table, a top-5 should suffice. if the top 3 are far enough away from the rest of the pack, then top 3
 * is good enough"): a ranked table (first column "#") shows its first five places, or its first three when the drop from 3rd
 * to 4th is at least twice the spread of the top three and at least a tenth of the 3rd's number (TABLE_TOP.gap and .rel,
 * Claude's sizes). No place is cut in two, and the line's own row is added under them when it is further down.
 */
function topRows(t) {
  let keep = TABLE_TOP.rows;
  const j = rankedBy(t);
  if (j >= 0 && t.rows.length > TABLE_TOP.lead) {
    const v = (k) => tnum(t.rows[k][j]), L = TABLE_TOP.lead, d13 = Math.abs(v(0) - v(L - 1)), d34 = Math.abs(v(L - 1) - v(L));
    if (d34 > 0 && d34 >= TABLE_TOP.gap * d13 && d34 >= TABLE_TOP.rel * Math.abs(v(L - 1))) keep = L;
  }
  // rows level across the cut: back to the last place that ends at or above it when that leaves three rows or more
  // (1, 2, 2, 4, 4, 4, 4 shows three), else on through the rows that are level (1, 2, then four level at 3rd: all six)
  const same = (k) => k < t.rows.length && String(t.rows[k][0]) === String(t.rows[k - 1][0]);
  if (same(keep)) { let back = keep; while (back > 0 && same(back)) back--; if (back >= TABLE_TOP.lead) keep = back; else while (same(keep)) keep++; }
  if (keep >= t.rows.length) return t;
  const rows = t.rows.slice(0, keep);
  let hi = t.hi;
  if (Number.isInteger(hi) && hi >= keep && t.rows[hi]) { rows.push(t.rows[hi]); hi = rows.length - 1; }
  return { ...t, rows, ...(t.hi != null ? { hi } : {}) };
}
/**
 * A line's table as the page gets it. 0.353.0: no Team column in a players' table. 0.370.24: a ranked table is cut to its top
 * (topRows), and a list of one is no table (the user, 12/18, of the one-row table under "Players this season with 300
 * rebounds, 35 steals and 55 threes: Victor Wembanyama. Nobody else": "if a player is the only player, he doesn't get a table
 * since he is the only player"): null, and the line keeps no table button. A game log of one game is still a table.
 */
export function slimTable(t) {
  if (!t?.cols) return t;
  const i = t.cols.indexOf("Team");
  let out = i < 0 || !t.cols.includes("Player") ? t : { ...t, cols: t.cols.filter((_, j) => j !== i), rows: t.rows.map((r) => r.filter((_, j) => j !== i)) };
  if (!out.cols.includes("Date") && !out.link && (out.rows || []).length <= 1) return null;   // a table that carries a link to its source keeps it (Claude's, his to change)
  if (out.cols[0] === "#" && out.rows.length > TABLE_TOP.lead) out = topRows(out);
  return out;
}

function sum(games) {
  const t = { g: games.length };
  for (const k of STATS) t[k] = games.reduce((s, g) => s + (g[k] || 0), 0);
  return t;
}

// 0.294.0 (the user, 12/8: "Use 1973 for this outdated checkers"): the build now gives these checkers every current player's
// whole regular-season career (logsource.js `careers`, from 2003-04, when no current player's career began). Their counts
// are then over whole careers and say no window; with the ESPN logs alone they still say "since 2016-17".
const WIN = (logs) => (logs?.careers ? "" : " since 2016-17");
/** A game's line in the logs' column order -> { d, opp, home, win, type, min, pts, … }. */
// One conversion per logs object (0.72): three detectors ask for it, and every "Did we see it coming?" morning asks again.
const LOG_ROWS = new WeakMap();
function logRows(logs) {
  if (logs && LOG_ROWS.has(logs)) return LOG_ROWS.get(logs);
  const out = logRows0(logs);
  if (logs) LOG_ROWS.set(logs, out);
  return out;
}
function logRows0(logs) {
  const C = logs?.columns || [];
  const ix = Object.fromEntries(C.map((c, i) => [c, i]));
  const out = {};
  for (const [id, rows] of Object.entries(logs?.players || {})) {
    out[id] = rows.map((r) => ({ d: r[ix.date], opp: r[ix.opp], home: !!r[ix.home], win: r[ix.result] === "W", type: r[ix.type],
      ...Object.fromEntries(STATS.filter((k) => ix[k] != null).map((k) => [k, r[ix[k]] ?? 0])) }));
  }
  return out;
}
const seasonOfDate = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? `${y}-${String((y + 1) % 100).padStart(2, "0")}` : `${y - 1}-${String(y % 100).padStart(2, "0")}`; };
const td = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((x) => x >= 10).length >= 3;
const dd = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((x) => x >= 10).length >= 2;

// ---------------------------------------------------------------------------------------------------------------
// 1. This season against his career seasons.
const METRICS = [
  // key, label, value(t), worth saying this season (t, high?), qualifies a past season (t), lows worth saying (career),
  // the past-season floor in words (0.333.2: said when a season under it would break the claim)
  ["ppg", "PPG", (t) => t.pts / t.g, (t, hi) => t.min / t.g >= 20 && (!hi || t.pts / t.g >= 15), (t) => t.g >= 20, (c) => c.bestPpg >= 15, "20 games"],
  ["rpg", "RPG", (t) => t.reb / t.g, (t, hi) => t.min / t.g >= 20 && hi && t.reb / t.g >= 8, (t) => t.g >= 20, () => false, "20 games"],
  ["apg", "APG", (t) => t.ast / t.g, (t, hi) => t.min / t.g >= 20 && hi && t.ast / t.g >= 6, (t) => t.g >= 20, () => false, "20 games"],
  ["fgp", "FG", (t) => pct(t.fgm, t.fga), (t) => t.fga / t.g >= 9, (t) => t.fga >= 300, (c) => c.bestPpg >= 15, "300 shots"],
  ["fg3p", "3PT", (t) => pct(t.fg3m, t.fg3a), (t) => t.fg3a / t.g >= 4, (t) => t.fg3a >= 120, (c) => c.bestPpg >= 15, "120 threes"],
  ["fga", "FGA/G", (t) => t.fga / t.g, (t, hi) => t.min / t.g >= 20 && !hi, (t) => t.g >= 20, (c) => c.bestPpg >= 20, "20 games"],
  ["ts", "TS%", ts, (t) => t.fga / t.g >= 12, (t) => t.fga >= 500, (c) => c.bestPpg >= 18, "500 shots"],
];
// What a line keeps: the order a reader wants, at most three.
const ORDER = ["ppg", "rpg", "apg", "fgp", "fg3p", "ts", "fga"];
const fmtM = (k, v) => (["fgp", "fg3p", "ftp"].includes(k) ? `${r1(v)}%` : r1(v));

export function seasonLines({ pg, seasons, names, nameKey = (n) => n, season, minGames = 6 }) {
  const K = seasons?.keys || [];
  const ix = Object.fromEntries(K.map((k, i) => [k, i]));
  const byName = new Map(Object.entries(seasons?.players || {}).map(([n, rows]) => [nameKey(n), rows]));
  const out = [];
  for (const [id, games] of Object.entries(pg)) {
    const name = names[id];
    if (!name || games.length < minGames) continue;
    const past = (byName.get(nameKey(name)) || []).filter((r) => r[ix.season] < season)
      .map((r) => ({ season: r[ix.season], ...Object.fromEntries(["g", ...STATS].filter((k) => ix[k] != null).map((k) => [k, r[ix[k]] || 0])) }));
    if (past.filter((p) => p.g >= 20).length < 3) continue;
    const now = sum(games);
    const team = games[games.length - 1].team;
    const ctx = { bestPpg: Math.max(...past.filter((p) => p.g >= 20).map((p) => p.pts / p.g), 0) };
    const first = past[0].season;
    const parts = [];
    let best = 0;
    for (const [k, label, val, okNow, okPast, lowsOk, floor] of METRICS) {
      const v = val(now);
      const P = past.filter(okPast).map((p) => ({ season: p.season, v: val(p) })).filter((p) => p.v != null);
      // 0.333.2 (the 12/14/26 review, finding 12: "Trae Young this season (25 games): … 12.4 FGA/G (career-low)" when he took
      // 11.8 a game in his 15 games of 2025-26): a past season under the floor is no season to compare against, but it can
      // break the words. "career-low" and "lowest since" are said plain only when every past season he played in bears
      // them out; otherwise the floor is said the way a stat line says it ("career-low, min. 20 games").
      const under = past.filter((p) => p.g > 0 && !okPast(p)).map((p) => ({ season: p.season, v: val(p) })).filter((p) => p.v != null && Number.isFinite(p.v));
      if (v == null || P.length < 3) continue;
      for (const dir of [1, -1]) {
        if (!okNow(now, dir > 0) || (dir < 0 && !lowsOk(ctx))) continue;
        const beats = (p) => (dir > 0 ? v > p.v + 1e-9 : v < p.v - 1e-9);
        if (P.every(beats)) {
          parts.push({ k, s: `${fmtM(k, v)} ${label} (${under.every(beats) ? `career-${dir > 0 ? "high" : "low"}` : `career-${dir > 0 ? "high" : "low"}, min. ${floor}`})`, w: 2.6 + (dir < 0 ? 0.15 : 0) });
          break;
        }
        // Since when: the last past season at least this good.
        const last = [...P].reverse().find((p) => !beats(p));
        const gap = last ? past.filter((p) => p.season > last.season).length : 0;
        if (last && gap >= 4) {
          const rookie = last.season === first;
          const plain = under.filter((p) => p.season > last.season).every(beats);
          parts.push({ k, s: `${fmtM(k, v)} ${label} (${dir > 0 ? "highest" : "lowest"} since ${rookie ? "his rookie year" : short(last.season)}${plain ? "" : `, min. ${floor}`})`, w: 2.1 + Math.min(0.5, gap * 0.05) });
          break;
        }
      }
    }
    if (!parts.length) continue;
    // FGA/G alone isn't a story; TS% is said only when FG% isn't.
    let P2 = parts.filter((p) => !(p.k === "ts" && parts.some((q) => q.k === "fgp")));
    // FGA/G only beside a scoring low (Durant: "12.8 FGA/G (career-low)").
    if (!P2.some((p) => p.k === "ppg" && /low/.test(p.s))) P2 = P2.filter((p) => p.k !== "fga");
    // One shooting number alone isn't a line; scoring alone is.
    if (!P2.length || (P2.length === 1 && P2[0].k !== "ppg")) continue;
    P2 = P2.sort((a, b) => b.w - a.w).slice(0, 3).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
    best = Math.max(...P2.map((p) => p.w));
    out.push({ kind: "season", team, player: name, id, key: `season|${id}|${P2.map((p) => p.k).join(",")}`,
      text: `${name} this season (${now.g} games): ${P2.map((p) => p.s).join(", ")}`, score: best + 0.15 * (P2.length - 1), rare: P2.some((p) => /career-/.test(p.s)) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Team games this season, in order: { TRI: [{ id, d, opp, win }] }.
function teamGames(rows) {
  const T = {};
  for (const g of [...rows].filter((g) => g.hs != null && g.as != null).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)))) {
    (T[g.h] ??= []).push({ id: g.id, d: g.d, opp: g.a, win: g.hs > g.as });
    (T[g.a] ??= []).push({ id: g.id, d: g.d, opp: g.h, win: g.as > g.hs });
  }
  return T;
}
const statLine = (t, { tsToo = false } = {}) => {
  const bits = [`${r1(t.pts / t.g)} PPG`, `${r1(t.reb / t.g)} RPG`, `${r1(t.ast / t.g)} APG`];
  if (t.stl / t.g >= 1.5) bits.push(`${r1(t.stl / t.g)} SPG`);
  if (t.blk / t.g >= 1.5) bits.push(`${r1(t.blk / t.g)} BPG`);
  if (t.fga >= 20) bits.push(`${Math.round(pct(t.fgm, t.fga))}% FG`);
  if (t.fg3a >= 15) bits.push(`${Math.round(pct(t.fg3m, t.fg3a))}% 3PT`);
  if (tsToo && ts(t) != null) bits.push(`${r1(ts(t))} TS%`);
  return bits.join(", ");
};

// 2. Since a key teammate went out: who has stepped up, and the team's record.
export function absenceLines({ pg, rows, names, minOut = 3 }) {
  const T = teamGames(rows);
  const byTeam = {};
  for (const [id, games] of Object.entries(pg)) for (const g of games) ((byTeam[g.team] ??= {})[id] ??= new Map()).set(g.gameId, g);
  const out = [];
  for (const [team, list] of Object.entries(T)) {
    const players = byTeam[team] || {};
    for (const [id, gm] of Object.entries(players)) {
      const played = list.filter((g) => gm.has(g.id));
      const ppg = played.reduce((s, g) => s + gm.get(g.id).pts, 0) / Math.max(1, played.length);
      if (played.length < 3 || ppg < 18) continue;
      // Out for the team's last N games (and not traded: his last game was for this team).
      let n = 0;
      for (let i = list.length - 1; i >= 0 && !gm.has(list[i].id); i--) n++;
      if (n < minOut) continue;
      const span = list.slice(list.length - n), before = list.slice(0, list.length - n);
      const W = span.filter((g) => g.win).length;
      // The teammate who has done the most with him out: points per game in the span (2+ games), vs before.
      let best = null;
      for (const [oid, om] of Object.entries(players)) {
        if (oid === id) continue;
        const sg = span.filter((g) => om.has(g.id)).map((g) => om.get(g.id)), bg = before.filter((g) => om.has(g.id)).map((g) => om.get(g.id));
        if (sg.length < Math.max(2, n - 2)) continue;
        const t = sum(sg), b = bg.length ? sum(bg) : null;
        const up = t.pts / t.g - (b ? b.pts / b.g : 0);
        if (!best || t.pts / t.g > best.t.pts / best.t.g) best = { oid, t, b, up };
      }
      if (!best || best.t.pts / best.t.g < 12 || (best.b && best.up < 3)) continue;
      const who = names[best.oid] || best.oid, out0 = names[id] || id;
      const lead = Object.entries(players).every(([oid, om]) => oid === best.oid || oid === id || span.filter((g) => om.has(g.id)).reduce((s, g) => s + om.get(g.id).pts, 0) / Math.max(1, span.filter((g) => om.has(g.id)).length) <= best.t.pts / best.t.g);
      // 0.285.0 (the 12/7 home page review, finding 2: "Scottie Barnes since RJ Barrett last played (11/17), 7 games: 34.8
      // PPG … 3-4 in that span" when Barnes sat two of the seven and 34.8 is his five): the averages are over the games HE
      // played, so the line gives his count when it is fewer than the team's, and says the record is the team's.
      const all = best.t.g === n;
      out.push({ kind: "span", team, player: who, id: best.oid, key: `absence|${team}|${id}`,
        text: `${who} since ${out0} last played (${md(list[list.length - n - 1]?.d || span[0].d)}), ${all ? `${n} games` : `${best.t.g} of ${team}'s ${n} games`}: ${statLine(best.t)}${best.b ? ` (${r1(best.b.pts / best.b.g)} PPG before)` : ""}${lead ? `; ${team}'s leading scorer` : ""}, ${all ? "" : `${team} `}${W}-${n - W} in ${all ? "that span" : `the ${n}`}`,
        score: 2.9 + Math.min(0.6, best.up / 15) });
    }
  }
  return out;
}

// 3. Over the team's current winning streak (5+): its best scorer in the span.
export function runLines({ pg, rows, names, minRun = 5 }) {
  const T = teamGames(rows);
  const out = [];
  for (const [team, list] of Object.entries(T)) {
    let n = 0;
    for (let i = list.length - 1; i >= 0 && list[i].win; i--) n++;
    if (n < minRun) continue;
    const ids = new Set(list.slice(-n).map((g) => g.id));
    let best = null;
    for (const [id, games] of Object.entries(pg)) {
      const sg = games.filter((g) => g.team === team && ids.has(g.gameId));
      if (sg.length < Math.max(3, n - 2)) continue;
      const t = sum(sg);
      if (!best || t.pts / t.g > best.t.pts / best.t.g) best = { id, t };
    }
    if (!best) continue;
    const who = names[best.id] || best.id;
    const start = list[list.length - n - 1];
    out.push({ kind: "span", team, player: who, id: best.id, key: `run|${team}`,
      text: `${who} over ${team}'s ${n}-game winning streak${start && !start.win && list.length - n <= 3 ? ` (after a ${list.length - n === 1 ? "0-1" : `0-${list.length - n}`} start)` : ""}: ${best.t.g} GP, ${statLine(best.t, { tsToo: true })}`,
      score: 2.8 + Math.min(0.8, (n - minRun) * 0.12) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Player streaks: what tonight would make of his run, against every run in the logs since 2016-17.
const FEATS = [
  ["pts50", "50+ points", (g) => g.pts >= 50], ["pts40", "40+ points", (g) => g.pts >= 40], ["pts35", "35+ points", (g) => g.pts >= 35], ["pts30", "30+ points", (g) => g.pts >= 30],
  ["reb20", "20+ rebounds", (g) => g.reb >= 20], ["reb15", "15+ rebounds", (g) => g.reb >= 15], ["ast15", "15+ assists", (g) => g.ast >= 15], ["ast12", "12+ assists", (g) => g.ast >= 12],
  ["fg3m7", "7+ threes", (g) => g.fg3m >= 7], ["fg3m5", "5+ threes", (g) => g.fg3m >= 5], ["blk5", "5+ blocks", (g) => g.blk >= 5], ["td", "a triple-double", td],
];
const RARE = 5;
function runsOf(games, test) {
  const out = [];
  let s = -1;
  games.forEach((g, i) => { if (test(g)) { if (s < 0) s = i; } else if (s >= 0) { out.push({ n: i - s, end: games[i - 1].d }); s = -1; } });
  if (s >= 0) out.push({ n: games.length - s, end: games[games.length - 1].d, current: true });
  return out;
}
// 4b. The same run against his franchise's past (0.106): every player's runs by franchise since 1993-94, from ESPN's box
// scores (src/data/player-feat-runs-2026-27.json.gz, tools/build-feat-runs.mjs), with this season's finished runs on top.
// The league-wide count above knows only players still active; this one knows everyone, but only since 1993-94, and says so.
// Said when at most `most` of the franchise's players have gone one game further. On its own (no league-wide line to ride
// on) a run of two is said only when at most `fewAt2` have: "would be the fourth to do it three straight" is not news.
export const FRANCHISE = { most: 4, fewAt2: 1 };
const ALSO = { OKC: "Seattle", MEM: "Vancouver", BKN: "New Jersey" };
// 0.211.0: the runs reach 1976-77 (NBA.com's game logs), and with them the franchises' older cities
export const alsoFor = (team, from) => {
  if (from >= "1993-94") return ALSO[team];
  const old = { SAC: from <= "1984-85" ? "Kansas City" : null, LAC: from <= "1977-78" ? "San Diego and Buffalo" : from <= "1983-84" ? "San Diego" : null,
    UTA: from <= "1978-79" ? "New Orleans" : null, BKN: from <= "1976-77" ? "New York and New Jersey" : "New Jersey" };
  return team in old ? old[team] : ALSO[team];
};
const ORD = ["", "first", "second", "third", "fourth", "fifth"];
const RUN_IX = new WeakMap();
function runIndex(runs) {
  if (RUN_IX.has(runs)) return RUN_IX.get(runs);
  const ix = { sure: new Map(), maybe: new Map() };
  for (const [which, list] of [["sure", runs.runs], ["maybe", runs.maybe]]) for (const [team, feat, n, id, season] of list || []) {
    const k = `${team}|${feat}`;
    (ix[which].get(k) || ix[which].set(k, []).get(k)).push({ n, id: String(id), season });
  }
  RUN_IX.set(runs, ix);
  return ix;
}
/** The file as it stood before a season (for replaying a past morning). */
export function runsBefore(runs, season) {
  return runs && { ...runs, runs: runs.runs.filter((r) => r[4] < season), maybe: (runs.maybe || []).filter((r) => r[4] < season) };
}
function franchiseClause({ runs, pg, names, id, team, k, test, n, nick }) {
  if (!runs?.runs || !team || runs.blind?.[team]?.length) return null; // Chicago and New Orleans: six seasons ESPN has no player numbers for
  const ix = runIndex(runs), key = `${team}|${k}`;
  // this season's finished runs with this team, everyone's (his own earlier ones too)
  const now = [];
  for (const [pid, gs] of Object.entries(pg)) {
    const mine = gs.filter((g) => g.team === team);
    for (const r of runsOf(mine, test)) if (r.n >= 2 && !(pid === id && r.current)) now.push({ n: r.n, id: String(pid), season: "this season" });
  }
  const all = [...(ix.sure.get(key) || []), ...now];
  const best = (min) => { const m = new Map(); for (const x of all) if (x.n >= min && (!m.has(x.id) || m.get(x.id).n < x.n)) m.set(x.id, x); return [...m.values()].sort((a, b) => b.n - a.n); };
  const ahead = best(n + 1);
  if (ahead.some((x) => x.id === String(id)) || ahead.length > FRANCHISE.most) return null; // he has done it before, or it is not rare here
  // a night we could not read that might hide a longer run by someone not already counted: nothing is said
  if ((ix.maybe.get(key) || []).some((x) => x.n >= n + 1 && !ahead.some((y) => y.id === x.id))) return null;
  const nm = (x) => `${names[x.id] || runs.names?.[x.id] || "a player"} ${x.season === "this season" ? "this season" : short(x.season)}`;
  const from = runs.fromBy?.[k] || runs.from || "1993-94", also = alsoFor(team, from);   // 0.211.0: the file's start (blocks: 1983-84)
  const scope = `${nick} player since ${from}${also ? ` (${also} included)` : ""}`;
  if (!ahead.length) {
    const at = best(n).filter((x) => x.id !== String(id));
    // someone who may have had n straight on a night we could not read: the claim stands, the list of names is left off
    // 0.170.0: "the longest such run by a Spurs player since 1993-94" read as if one had done it in 1993-94; that season
    // is where the box scores on file begin
    const floor = scope.replace(` since ${from}`, ` since at least ${from}`);
    if ((ix.maybe.get(key) || []).some((x) => x.n >= n && !at.some((y) => y.id === x.id) && x.id !== String(id))) return { ahead: 0, text: `one more tonight would be the longest such run by a ${floor}` };
    return { ahead: 0, text: `one more tonight would be the longest such run by a ${floor}${at.length ? ` (${n} straight: ${at.slice(0, 4).map(nm).join(", ")}${at.length > 4 ? ` and ${at.length - 4} more` : ""})` : ` (no one else has had ${n} straight)`}` };
  }
  return { ahead: ahead.length, text: `one more tonight would make him the ${ORD[ahead.length + 1]} ${scope} to do it ${n + 1} straight (${ahead.map(nm).join(", ")})` };
}

/**
 * The minutes behind a run (0.141.15, the backtest: most of a hot streak is minutes; points per minute carry only 28% over
 * five games, minutes far more). His minutes a game in the run against his games before it this season (3 or more):
 * 3+ minutes more or fewer is said, otherwise "on his usual minutes". Nothing without 3 games before the run.
 */
export function minutesClause(games, n) {
  const run = games.slice(-n), before = games.slice(0, -n);
  if (before.length < 3 || !run.length || run.some((g) => !Number.isFinite(g.min))) return "";
  const avg = (gs) => gs.reduce((a, g) => a + g.min, 0) / gs.length, f = (x) => x.toFixed(1).replace(/\.0$/, "");
  const r = avg(run), b = avg(before);
  if (r - b >= 3) return ` (with more minutes: ${f(r)} a game in the run, ${f(b)} before it)`;
  if (b - r >= 3) return ` (on fewer minutes: ${f(r)} a game in the run, ${f(b)} before it)`;
  return ` (on his usual minutes, ${f(r)} a game)`;
}
export function streakLines({ pg, logs, names, runs = null, nicks = null }) {
  const L = logRows(logs);
  const out = [];
  // Every run in history (regular season, one season at a time), per feat, with whose it was.
  const hist = {};
  for (const [k, , test] of FEATS) {
    hist[k] = [];
    for (const [id, rows] of Object.entries(L)) {
      const by = {};
      for (const g of rows) if (g.type === 2) (by[seasonOfDate(g.d)] ??= []).push(g);
      for (const [s, gs] of Object.entries(by)) for (const r of runsOf(gs, test)) if (r.n >= 2) hist[k].push({ id, n: r.n, season: s });
    }
    // This season's finished runs too (a current run is the player's own and is left out below).
    for (const [id, gs] of Object.entries(pg)) for (const r of runsOf(gs, test)) if (r.n >= 2 && !r.current) hist[k].push({ id, n: r.n, season: "this season" });
  }
  for (const [id, games] of Object.entries(pg)) {
    const name = names[id];
    if (!name) continue;
    const team = games[games.length - 1].team;
    let best = null;
    for (const [k, label, test] of FEATS) {
      const r = runsOf(games, test).pop();
      if (!r || !r.current || r.n < 2) continue;
      const others = hist[k];
      const atN = others.filter((x) => x.n >= r.n), atNext = others.filter((x) => x.n >= r.n + 1);
      if (atNext.length > RARE) continue;
      const players = [...new Map(atNext.map((x) => [x.id, x])).values()];
      if (!best || atNext.length < best.atNext.length || (atNext.length === best.atNext.length && r.n > best.r.n)) best = { k, label, r, atN, atNext, players };
    }
    // The franchise's own history for the same run; on its own when the league-wide count has nothing rare to say.
    const nick = nicks?.[team] || team;
    const samTeam = (r) => games.slice(-r.n).every((g) => g.team === team);
    let fr = null;
    if (runs) {
      if (best && samTeam(best.r)) { const f = FEATS.find((x) => x[0] === best.k); fr = franchiseClause({ runs, pg, names, id, team, k: best.k, test: f[2], n: best.r.n, nick }); }
      if (!best) for (const [k, label, test] of FEATS) {
        const r = runsOf(games, test).pop();
        if (!r || !r.current || r.n < 2 || !samTeam(r)) continue;
        const c = franchiseClause({ runs, pg, names, id, team, k, test, n: r.n, nick });
        if (c && (r.n >= 3 || c.ahead <= FRANCHISE.fewAt2) && (!fr || c.ahead < fr.ahead || (c.ahead === fr.ahead && r.n > fr.r.n))) fr = { ...c, k, label, r };
      }
      if (!best && fr) {
        out.push({ kind: "pstreak", team, player: name, id, key: `pstreak|${id}|${fr.k}`, text: `${name} has ${fr.label.replace(/^a /, "")}${/^a /.test(fr.label) ? "s" : ""} in ${fr.r.n} straight games${minutesClause(games, fr.r.n)}: ${fr.text}`,
          score: 3 + (fr.ahead ? 0.4 : 0.8) + Math.min(0.4, fr.r.n * 0.05), rare: true, franchise: true });
        continue;
      }
    }
    if (!best) continue;
    const { label, r, atNext, players, atN } = best;
    const nm = (x) => `${names[x.id] || x.id} ${x.season === "this season" ? "this season" : short(x.season)}`;
    const nobody = !atNext.length;
    const text = `${name} has ${label.replace(/^a /, "")}${/^a /.test(label) ? "s" : ""} in ${r.n} straight games${minutesClause(games, r.n)}: ${nobody
      ? `no current player has done it ${r.n + 1} straight${WIN(logs)}${atN.length ? ` (${atN.length} did ${r.n}: ${[...new Map(atN.map((x) => [x.id, x])).values()].slice(0, 3).map(nm).join(", ")})` : ""}`
      : `one more tonight would put him with ${players.slice(0, 4).map(nm).join(", ")} as the only current players to do it ${r.n + 1} straight${WIN(logs)}`}`;
    out.push({ kind: "pstreak", team, player: name, id, key: `pstreak|${id}|${best.k}`, text: fr ? `${text}. For the ${nick}: ${fr.text}` : text, ...(fr ? { franchise: true } : {}),
      score: 3 + (nobody ? 0.9 : 0.4) + Math.min(0.4, r.n * 0.05), rare: true });
  }
  return out;
}

// 4d. A team's run that ended last night (0.141.15, the user's order 11/21: "ended" lines for team runs): a winning or
// losing streak of 5+ that the latest game ended, said once (only while that game is the latest on file), with whether it
// was the league's longest active run of its kind going into the night.
// 0.370.121 (rule 24, the coverage's "Golden State's nine-game home winning streak", 12/1): a home or road streak of
// `venueMin`+ (5, the floor of the line that tells one while it runs: boards.js `venueStreaks`) that the game ended is on
// the same line, or a line of its own when the team's overall streak was short. `past` (src/data/nba-results-history.json)
// lets a home or road run reach back into earlier seasons, as the running line counts it.
const an = (n) => (/^(8|11|18)/.test(String(n)) ? "an" : "a");
export function teamEndedLines({ rows, minRun = 5, past = null, venueMin = 5 }) {
  const done = [...rows].filter((g) => g.hs != null && g.as != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)));
  if (!done.length) return [];
  const last = done[done.length - 1].d, first = done[0].d, T = {}, older = {};
  for (const g of done) {
    (T[g.h] ??= []).push({ d: g.d, opp: g.a, home: true, win: g.hs > g.as, us: g.hs, them: g.as, neutral: !!g.n });
    (T[g.a] ??= []).push({ d: g.d, opp: g.h, home: false, win: g.as > g.hs, us: g.as, them: g.hs, neutral: !!g.n });
  }
  for (const [d, h, a, hs, as, type, n] of past?.games || []) {
    if (type !== 2 || n || d >= first) continue;
    (older[h] ??= []).push({ d, home: true, win: hs > as }); (older[a] ??= []).push({ d, home: false, win: as > hs });
  }
  // Each team's run going into the latest date: [won?, length].
  const going = {};
  for (const [t, list] of Object.entries(T)) {
    const before = list.filter((g) => g.d < last);
    if (!before.length) continue;
    const w = before[before.length - 1].win;
    let n = 0; for (let i = before.length - 1; i >= 0 && before[i].win === w; i--) n++;
    going[t] = { w, n, from: before[before.length - n].d };
  }
  const out = [], [, mm, dd] = last.split("-"), day = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}${d < first ? `/${d.slice(2, 4)}` : ""}`;
  for (const [t, list] of Object.entries(T)) {
    const g = list[list.length - 1], r0 = going[t];
    if (g.d !== last) continue;   // no game last night
    const r = r0 && r0.n >= minRun && g.win !== r0.w ? r0 : null;   // the overall run, when it was long and ended
    // the run at home (or on the road) going into the game, earlier seasons included
    let ven = null;
    if (!g.neutral) {
      const side = [...(older[t] || []).sort((a, b) => a.d.localeCompare(b.d)), ...list.filter((x) => x.d < last && !x.neutral)].filter((x) => x.home === g.home);
      if (side.length) { const w = side[side.length - 1].win; let n = 0; for (let i = side.length - 1; i >= 0 && side[i].win === w; i--) n++; if (n >= venueMin && w !== g.win) ven = { w, n, from: side[side.length - n].d }; }
    }
    // a home (or road) run that lies wholly inside the overall streak that ended is that streak's own games: not said twice
    if (r && ven && ven.w === r.w && ven.from >= r.from) ven = null;
    if (!r && !ven) continue;
    const res = `${g.home ? (g.win ? "beat" : "lost to") : (g.win ? "won at" : "lost at")} ${g.opp} ${g.us}-${g.them}`, where = g.home ? "home" : "road";
    const vrun = ven ? `${ven.n}-game ${where} ${ven.w ? "winning" : "losing"} streak (since ${day(ven.from)})` : "";
    let text, score, key = `tbroken|${t}|${last}`;
    if (r) {
      const longest = Object.entries(going).every(([u, x]) => u === t || x.w !== r.w || x.n < r.n);
      const tie = Object.entries(going).some(([u, x]) => u !== t && x.w === r.w && x.n === r.n);
      const lead = longest ? ` (${tie ? "tied for " : ""}the NBA's longest active ${r.w ? "winning" : "losing"} streak)` : "";
      text = (r.w ? `${t}'s ${r.n}-game winning streak${lead} ended ${+mm}/${+dd}: ${res}` : `${t} ended ${an(r.n)} ${r.n}-game losing streak${lead} ${+mm}/${+dd}: ${res}`)
        + (ven ? (ven.w ? `; their ${vrun} ended with it` : `; it also ended ${an(ven.n)} ${vrun}`) : "");
      score = 3 + Math.min(0.9, (r.n - minRun) * 0.15) + (longest ? 0.2 : 0) + (ven ? 0.15 : 0);
    } else {
      text = ven.w ? `${t}'s ${vrun} ended ${+mm}/${+dd}: ${res}` : `${t} ended ${an(ven.n)} ${vrun} ${+mm}/${+dd}: ${res}`;
      score = 2.8 + Math.min(0.9, (ven.n - venueMin) * 0.15);   // a little under the overall streak's 3 (mine)
    }
    out.push({ kind: "broken", team: t, key, ended: last, rare: (r ? r.n : 0) >= 8 || (ven ? ven.n : 0) >= 8, text, score: Math.round(score * 100) / 100 });
  }
  return out;
}

// 4e. A streak the team's game notes were following that ended last night (0.141.15, the user's order 11/21). The notes
// only say which streak a player has going ("a double-double in nine straight games", "5+ assists in 13 straight", "his
// 10th consecutive game with a block"); the run's length and its end come from the box scores, so a count is never a
// stale notes count, and no notes text is copied. Only forms that can be checked against a box score are read; a run
// the box scores don't fully cover (one that began last season) is left alone.
const WORDN = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15 };
const NOTE_STAT = { point: "pts", points: "pts", rebound: "reb", rebounds: "reb", assist: "ast", assists: "ast", steal: "stl", steals: "stl", block: "blk", blocks: "blk",
  "3-pointer": "fg3m", "3-pointers": "fg3m", "three-pointer": "fg3m", "three-pointers": "fg3m", three: "fg3m", threes: "fg3m" };
const NOTE_WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes" };
/** A notes sentence -> { n, tests: [{ k, min } | "dd" | "td" | "start"], label } or null. */
export function noteStreak(text) {
  const t = String(text || "").toLowerCase();
  // Streaks tied to a split the box rows can't tell apart are left alone (a "vs. BKN (11/8)" naming the game is fine).
  if (/off the bench|\bagainst\b|road games|home games|\bwhen\b|\bin (wins|losses)\b/.test(t)) return null;
  const num = (w) => (/^\d+$/.test(w) ? +w : /^\d+(st|nd|rd|th)$/.test(w) ? parseInt(w, 10) : WORDN[w] ?? null);
  const m = /\b(\w+) (?:straight|consecutive) (?:regular[- ]season )?games?\b/.exec(t) || /\bin (\w+) (?:straight|consecutive)\b/.exec(t);
  const n = m ? num(m[1]) : null;
  if (!n || n < 3) return null;
  const tests = [], words = [];
  if (/triple-double/.test(t)) { tests.push("td"); words.push("a triple-double"); }
  else if (/double-double/.test(t)) { tests.push("dd"); words.push("a double-double"); }
  if (/\bstarted\b|\bstarts\b/.test(t)) { tests.push("start"); words.push("a start"); }
  for (const x of t.matchAll(/(?:at least |)(\d+)(?:\+| or more)? ?(points?|rebounds?|assists?|steals?|blocks?|3-pointers?|three-pointers?|threes?)\b/g)) {
    const k = NOTE_STAT[x[2]]; if (!k) continue;
    const plus = new RegExp(`${x[1]}(\\+| or more)`).test(t) || new RegExp(`at least ${x[1]}`).test(t);
    if (!plus) continue;                                   // "12 points" alone is a line, not a condition
    tests.push({ k, min: +x[1] }); words.push(`${x[1]}+ ${NOTE_WORD[k]}`);
  }
  if (/multiple (3-pointers|three-pointers|threes)/.test(t)) { tests.push({ k: "fg3m", min: 2 }); words.push("2+ threes"); }
  for (const [re, k, w] of [[/\ba block\b/, "blk", "a block"], [/\ba steal\b/, "stl", "a steal"], [/\ba (3-pointer|three-pointer|three)\b/, "fg3m", "a three"]]) if (re.test(t) && !tests.some((x) => x.k === k)) { tests.push({ k, min: 1 }); words.push(w); }
  if (!tests.length) return null;
  return { n, tests, label: words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0], ...(/to start (the|a|this) season/.test(t) ? { fromStart: true } : {}) };
}
const meets = (g, tests) => tests.every((x) => (x === "dd" ? dd(g) : x === "td" ? td(g) : x === "start" ? !!g.starter : (g[x.k] ?? 0) >= x.min));
export function notesEndedLines({ pg, names, notesFacts = null }) {
  if (!notesFacts?.teams) return [];
  const last = Object.values(pg).reduce((m, gs) => (gs.length && gs[gs.length - 1].d > m ? gs[gs.length - 1].d : m), "");
  if (!last) return [];
  const out = [], seen = new Set(), [, mm, dd2] = last.split("-");
  for (const [team, facts] of Object.entries(notesFacts.teams)) for (const f of facts || []) {
    const id = f.playerId && String(f.playerId), gs = id && pg[id];
    if (!gs || gs.length < 4 || gs[gs.length - 1].d !== last) continue;
    const st = noteStreak(f.text);
    if (!st) continue;
    const key = `${id}|${JSON.stringify(st.tests)}`;
    if (seen.has(key)) continue;
    const g = gs[gs.length - 1], before = gs.slice(0, -1);
    if (meets(g, st.tests)) continue;                      // the run went on (or there was none)
    let n = 0; for (let i = before.length - 1; i >= 0 && meets(before[i], st.tests); i--) n++;
    // The same run the notes meant: at least as long as they said, and no longer than that plus his games since the note first
    // appeared (an older run of the same kind isn't credited to the notes). A run the notes count from last season is longer
    // than his games this season and fails the first test.
    const since = f.firstSeen ? before.filter((x) => x.d >= f.firstSeen).length : 0;
    // A run "to start the season" that covers every game he has played is that run, however stale the notes' count
    // (Towns, 11/21: the notes still said nine, the box scores fifteen).
    const wholeSeason = st.fromStart && n === before.length;
    if (n < 3 || n < st.n || (n > st.n + since + 1 && !wholeSeason)) continue;
    seen.add(key);
    const got = st.tests.includes("start") ? "came off the bench" : `${g.pts} points, ${g.reb} rebounds, ${g.ast} assists${st.tests.some((x) => x.k === "blk" || x.k === "stl") ? `, ${g.stl} steals, ${g.blk} blocks` : ""}${st.tests.some((x) => x.k === "fg3m") ? `, ${g.fg3m}-${g.fg3a} from three` : ""}`;
    out.push({ kind: "broken", team: g.team, player: names[id] || f.player, id, key: `nbroken|${id}|${last}`, ended: last, fromNotes: true,
      text: `${names[id] || f.player}'s run of ${n} straight games with ${st.label} ended ${+mm}/${+dd2} (${got}): a streak in the ${team} game notes`,
      score: 3 + Math.min(0.6, (n - 3) * 0.06) });
  }
  return out;
}

// 5. Against tonight's opponent: a feat he does far more often against this team (career logs + this season).
const VS = [["td", "a triple-double", td], ["pts30", "30+ points", (g) => g.pts >= 30], ["dd", "a double-double", dd], ["pts40", "40+ points", (g) => g.pts >= 40]];
// 4c. A streak that ended last night (0.141.7, audit step 5's last piece: "storylines that update", the end said once).
// The same finder as above, run without each player's game on the latest date: a run it would have said, which that
// game ended, becomes "X's run of 5 straight games with 30+ points ended last night (24)", with what one more would have
// meant. Said only while that game is the latest on file, so once, the day after.
const FEAT_STAT = { pts50: "pts", pts40: "pts", pts35: "pts", pts30: "pts", reb20: "reb", reb15: "reb", ast15: "ast", ast12: "ast", fg3m7: "fg3m", fg3m5: "fg3m", blk5: "blk" };
const STAT_WORD = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", blk: "blocks" };
export function brokenLines({ pg, logs, names, runs = null, nicks = null }) {
  const last = Object.values(pg).reduce((m, gs) => (gs.length && gs[gs.length - 1].d > m ? gs[gs.length - 1].d : m), "");
  if (!last) return [];
  const before = {}, lastGame = {};
  for (const [id, gs] of Object.entries(pg)) {
    if (gs.length < 3 || gs[gs.length - 1].d !== last) continue;
    before[id] = gs.slice(0, -1); lastGame[id] = gs[gs.length - 1];
  }
  const was = streakLines({ pg: before, logs, names, runs, nicks });
  const out = [];
  for (const l of was) {
    const k = l.key.split("|")[2], f = FEATS.find((x) => x[0] === k), g = lastGame[l.id];
    if (!f || !g || f[2](g)) continue;                      // the run went on: nothing ended
    const n = runsOf(before[l.id], f[2]).pop()?.n;
    if (!n) continue;
    const st = FEAT_STAT[k], got = st ? `${g[st]} ${STAT_WORD[st]}` : `${g.pts}-${g.reb}-${g.ast}`;
    const label = f[1].replace(/^a /, "");
    // "one more would have put him with A '18-19, B '23-24" (his own past run reads "his own '25-26 run")
    const withWho = /one more tonight would put him with (.*?) as the only current players/.exec(l.text)?.[1];
    let more = /no current player has done it/.test(l.text) ? `one more would have been a run no current player has had${WIN(logs)}` : null;
    if (withWho) {
      const parts = withWho.split(", "), own = parts.filter((x) => x.startsWith(`${l.player} `)), others = parts.filter((x) => !x.startsWith(`${l.player} `));
      const ownTxt = own.map((x) => `his own ${x.slice(l.player.length + 1)} run`);
      const all = [...others, ...ownTxt], list = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
      more = !others.length ? `one more would have matched ${ownTxt.join(" and ")}` : `one more would have put him with ${list}`;
    }
    const [, mm, dd] = last.split("-");
    out.push({ kind: "broken", team: g.team, player: l.player, id: l.id, key: `broken|${l.id}|${k}|${last}`,
      text: `${l.player}'s run of ${n} straight games with ${label}${/^a /.test(f[1]) ? "s" : ""} ended ${+mm}/${+dd} (${got})${more ? `: ${more}` : ""}`,
      score: Math.max(3, (l.score || 3.4) - 0.3), rare: true, ended: last });
  }
  return out;
}

export function vsOppLines({ pg, logs, names, games: slate, lastN = 20 }) {
  const L = logRows(logs);
  const opp = new Map();
  for (const g of slate || []) { opp.set(g.away, g.home); opp.set(g.home, g.away); }
  const out = [];
  for (const [id, games] of Object.entries(pg)) {
    const name = names[id];
    const team = games[games.length - 1]?.team;
    const o = opp.get(team);
    if (!name || !o) continue;
    const all = [...(L[id] || []).filter((g) => g.type === 2), ...games.map((g) => ({ ...g, type: 2 }))].sort((a, b) => a.d.localeCompare(b.d));
    const allVs = all.filter((g) => g.opp === o), vs = allVs.slice(-lastN);
    if (vs.length < 6) continue;
    let best = null;
    for (const [k, label, test] of VS) {
      const hit = vs.filter(test).length, rate = hit / vs.length;
      const base = all.filter(test).length / all.length;
      if (hit < 4 || rate < 0.4 || rate - base < 0.2) continue;
      const w = rate - base + (k === "td" || k === "pts40" ? 0.15 : 0);
      if (!best || w > best.w) best = { k, label, hit, rate, base, w };
    }
    if (!best) continue;
    // 0.164.0 (the user, 11/25: "the most recent, usually higher number, is most accurate"): the window is his last 20
    // games against them, so "in 20 of his last 20 vs. PHI" stood beside the matchup line's "23 straight games against
    // the 76ers" (both right, by the box scores: Giannis Antetokounmpo's last game against Philadelphia without a
    // double-double was 3/4/18). When every game of the window has it, the line says the run itself, counted past the
    // window; `every` lets tonight's list drop it where a matchup line already says that run.
    let span = vs, every = null;
    if (best.hit === vs.length) { const test = VS.find((v) => v[0] === best.k)[2]; let n = 0; for (let i = allVs.length - 1; i >= 0 && test(allVs[i]); i--) n++; span = allVs.slice(-n); every = { label: best.label, n }; }
    const t = sum(span);
    // 0.208.6 (the user's 12/1 review): "(62% of all his games since 2016-17)" read as if those games were 62% of his
    // career; it is how often he does it against everyone, and now says so. `was` keeps the line's first-seen date.
    const head = `${name} has ${best.label} in ${every ? `each of his last ${every.n}` : `${best.hit} of his last ${vs.length}`} games vs. ${o}`, pc = Math.round(best.base * 100), tail = `; ${r1(t.pts / t.g)} PPG, ${r1(t.reb / t.g)} RPG, ${r1(t.ast / t.g)} APG in those games`;
    const test = VS.find((v) => v[0] === best.k)[2], SHORT = { td: "TD", pts30: "30+", dd: "DD", pts40: "40+" };
    out.push({ kind: "vsopp", team, opp: o, player: name, id, key: `vsopp|${id}|${o}|${best.k}`,
      text: `${head} (he does it in ${pc}% of his games overall${WIN(logs)})${tail}`, was: `${head} (${pc}% of all his games since 2016-17)${tail}`,
      table: gamesTable(`${name} vs. ${o}: ${every ? `his last ${every.n}` : `his last ${vs.length}`} games`, span, { mark: test, markCol: SHORT[best.k] }),   // 0.347.0
      ...(every ? { every } : {}), score: 2.7 + Math.min(0.9, best.w * 1.5) });
  }
  return out;
}

// 6. Through N games: the most points (and threes) through his team's first N games of a season, since 2016-17.
export function paceLines({ pg, logs, names }) {
  const L = logRows(logs);
  const out = [];
  const K = [["pts", "points"], ["fg3m", "threes"], ["reb", "rebounds"], ["ast", "assists"]];
  // For every current player's past season: his running totals through 1, 2, 3… games.
  const seasonsOf = [];
  for (const [id, rows] of Object.entries(L)) {
    const by = {};
    for (const g of rows) if (g.type === 2) (by[seasonOfDate(g.d)] ??= []).push(g);
    for (const [s, gs] of Object.entries(by)) seasonsOf.push({ id, season: s, gs });
  }
  for (const [k, label] of K) {
    const cur = Object.entries(pg).map(([id, gs]) => ({ id, n: gs.length, v: gs.reduce((s, g) => s + g[k], 0) })).filter((x) => x.n >= 5 && names[x.id]);
    const byN = new Map();
    for (const n of new Set(cur.map((c) => c.n))) byN.set(n, seasonsOf.filter((x) => x.gs.length >= n).map((x) => ({ id: x.id, season: x.season, v: x.gs.slice(0, n).reduce((a, g) => a + g[k], 0) })).sort((a, b) => b.v - a.v));
    for (const c of cur) {
      const hist = byN.get(c.n);
      const better = hist.filter((h) => h.v >= c.v);
      const thisBetter = cur.filter((x) => x.n === c.n && x.v > c.v).length;
      if (better.length + thisBetter > 2 || c.v < (k === "pts" ? 150 : 25)) continue;
      const name = names[c.id];
      const rank = better.length + thisBetter + 1;
      const next = hist.find((h) => h.v < c.v);
      out.push({ kind: "pace", team: pg[c.id][pg[c.id].length - 1].team, player: name, id: c.id, key: `pace|${c.id}|${k}`,
        text: `${name}'s ${c.v} ${label} through ${c.n} games are ${rank === 1 ? "the most" : `the ${rank === 2 ? "2nd" : "3rd"}-most`} by any current player through ${c.n} games of a season${WIN(logs)}${rank > 1 && better.length ? ` (${better.slice(0, 2).map((h) => `${names[h.id] || h.id} ${h.v}, ${short(h.season)}`).join("; ")})` : next ? ` (next: ${names[next.id] || next.id} ${next.v}, ${short(next.season)})` : ""}`,
        score: (rank === 1 ? 3.4 : 2.8) + (k === "pts" ? 0.3 : 0), rare: rank === 1 });
    }
  }
  return out;
}

// 7. His own best start (0.76; the Clippers' notes, 11/15: "His 114 points through first 10 games is the most through
// his first 10 games of any season (previous: 108 points in 2025-26)"). paceLines measures a start against the league;
// this measures it against the player's own seasons. The logs begin in 2016-17, so for a player who was already in
// the league then the line says "since 2016-17".
const OWN = { games: 8, past: 3, mpg: 20, perGame: { pts: 10, reb: 6, ast: 4, fg3m: 1.8 }, low: { past: 5, mpg: 24, bestPpg: 18 }, keep: 30 };
const OWN_STATS = [["pts", "points"], ["reb", "rebounds"], ["ast", "assists"], ["fg3m", "threes"]];
// 0.238.0 (the 12/4 review: "LeBron James's 298 points through 17 games are his fewest through 17 games of any season since
// 2016-17", when his rookie season also had 298 and "17.5 PPG (career-low)" was on the page): with the career logs
// (`career`, every regular-season game since 2003-04), his seasons before 2016-17 count too, and no span is said.
export function ownStartLines({ pg, logs, career = null, names, seasons = null, nameKey = (n) => n, keep = OWN.keep }) {
  const L0 = logRows(logs), LC = career ? logRows(career) : null;
  const L = LC ? new Proxy(L0, { get: (o, id) => { const a = o[id], c = LC[id]; if (!c) return a; if (!a) return c; const first = a.reduce((m, g) => (g.d < m ? g.d : m), "9999"); return [...c.filter((g) => g.d < first), ...a]; } }) : L0;
  const out = [];
  const si = seasons?.keys ? seasons.keys.indexOf("season") : -1;
  const firstByKey = si >= 0 ? new Map(Object.entries(seasons.players || {}).map(([nm, rows]) => [nameKey(nm), rows.map((r) => r[si]).sort()[0]])) : new Map();
  const firstSeason = (nm) => firstByKey.get(nameKey(nm)) || null;
  for (const [id, gs] of Object.entries(pg)) {
    const name = names[id], n = gs.length;
    if (!name || n < OWN.games || !L[id]) continue;
    const now = seasonOfDate(gs[n - 1].d);
    const by = {};
    for (const g of L[id]) if (g.type === 2 && seasonOfDate(g.d) < now) (by[seasonOfDate(g.d)] ??= []).push(g);
    const all = Object.entries(by).map(([season, rows]) => ({ season, rows: rows.sort((a, b) => (a.d < b.d ? -1 : 1)) }));
    const past = all.filter((x) => x.rows.length >= n);
    if (past.length < OWN.past) continue;
    const t = sum(gs);
    if (t.min / n < OWN.mpg) continue;
    // The logs start in 2016-17: a player whose career began before then (the NBA Guide's seasons say) gets "since 2016-17".
    const span = LC?.[id] ? "" : all.some((x) => x.season === "2016-17") && !(firstSeason(name) >= "2016-17") ? " since 2016-17" : "";
    const through = (rows, k) => rows.slice(0, n).reduce((a, g) => a + (g[k] || 0), 0);
    let best = null;
    for (const [k, label] of OWN_STATS) {
      const v = t[k];
      if (v / n < OWN.perGame[k]) continue;
      const every = past.map((x) => ({ season: x.season, v: through(x.rows, k) })).sort((a, b) => b.v - a.v || (a.season < b.season ? -1 : 1)), prev = { ...every[0], seasons: every.filter((x) => x.v === every[0].v).map((x) => x.season) };
      if (v <= prev.v) continue;
      const lift = (v - prev.v) / Math.max(1, prev.v);
      if (!best || (k === "pts" ? 1 : 0) + lift > best.rank) best = { rank: (k === "pts" ? 1 : 0) + lift, k, label, v, prev, lift };
    }
    if (best) {
      out.push({ kind: "pace", team: gs[n - 1].team, player: name, id, key: `own|${id}|${best.k}`,
        text: `${name}'s ${best.v} ${best.label} through ${n} games are his most through ${n} games of any season${span} (previous: ${best.prev.v}, ${listSay(best.prev.seasons.map(short))})`,
        score: 2.3 + Math.min(0.5, best.lift * 2) + (best.k === "pts" ? 0.2 : 0) });
      continue;
    }
    // The other end, for a scorer: his fewest points through this many games.
    const bestPpg = Math.max(...all.filter((x) => x.rows.length >= 20).map((x) => x.rows.reduce((a, g) => a + g.pts, 0) / x.rows.length), 0);
    if (past.length < OWN.low.past || t.min / n < OWN.low.mpg || bestPpg < OWN.low.bestPpg) continue;
    // 0.362.0 (the 12/16 home page review, finding 4: Andrew Wiggins's "previous low: 308, '14-15" when he also had 308
    // through 25 games in 2023-24): every season at the old mark is named, here and for the most above
    const lows = past.map((x) => ({ season: x.season, v: through(x.rows, "pts") })).sort((a, b) => a.v - b.v || (a.season < b.season ? -1 : 1)), low = { ...lows[0], seasons: lows.filter((x) => x.v === lows[0].v).map((x) => x.season) };
    if (t.pts >= low.v) continue;
    out.push({ kind: "pace", team: gs[n - 1].team, player: name, id, key: `own|${id}|ptsLow`,
      text: `${name}'s ${t.pts} points through ${n} games are his fewest through ${n} games of any season${span} (previous low: ${low.v}, ${listSay(low.seasons.map(short))})`,
      score: 2.3 + Math.min(0.5, ((low.v - t.pts) / Math.max(1, low.v)) * 2) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, keep);
}

// 8. Already at last season's count (0.76; the Clippers' notes: "Has recorded 20-point performances in four of 11
// games this season, after doing so three times during entire 25-26 campaign"). And one short of it, which is the
// line to have before the game: one more tonight matches all of last season.
const ALREADY = { games: 8, lastGames: 40, share: 0.5, keep: 30,
  // 0.241.0 (the user, 12/4, of NBA Communications' graphic "Dylan Harper has scored 20+ points eight times this season,
  // matching his total from his rookie year", which ranked 183rd of 210 here: "recalibrate the season to see how much the
  // harper stat should be weighed"). The old score (2.2 + 0.15 x rank) put every such line between 2.36 and 2.74, so
  // Wembanyama's five 40-point games in 18 (as many as in 64 last season) scored the same as a role player's three
  // 5-three games. Now it weighs what makes it news: the feat (a 40-point game is rarer than a 20-point one), how early
  // (18 games of 69 is a quarter of a season), how many (8 is more than 3), and whether he passed or only matched it.
  // All numbers mine.
  base: 2.4, how: { more: 0.4, same: 0.3, one: 0.15 }, feat: { pts40: 0.9, pts30: 0.6, td: 0.6, pts20: 0.35, ast10: 0.3, dd: 0.25, fg3m5: 0.25 }, early: 1.2, size: 15, sizeMax: 0.5,
  // 0.348.0 (the user, 12/14, of Scottie Barnes's "7 30-point games in 18 games this season: already more than in all of
  // last season": "the next frontier on something like this is total such games this season compared to all previous
  // seasons combined … the more seasons in a career, the more impactful"). His whole career before this season, two seasons
  // or more, 100 games or more; the more seasons, the higher. Numbers mine, conservative.
  // 0.349.0 (the user, 12/16: "Don't we have game logs going back to 1956?"): the build passes every current player's whole
  // career (logsource.js `careers`, the career file from 2003-04, when no current player's career had begun), so no player
  // is left out; only with the ESPN logs alone (2016-17 on) is a career that began before them skipped (`from`).
  career: { from: "2017-08-01", seasons: 2, games: 100, how: { more: 0.5, same: 0.35, best: 0.35 }, bump: 0.1, perSeason: 0.08, max: 0.4 } };
const SAY_N = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24"];
/** Do these logs hold this player's whole regular-season career (logsource.js wholeLogs with `careers`)? */
const wholeCareer = (logs, id) => !!logs?.careers && (!logs.inCareer || logs.inCareer.has(String(id)));
const EVENTS = [
  // family, key, label (plural), test; the first of a family that qualifies is the one said
  ["pts", "pts40", "40-point games", (g) => g.pts >= 40], ["pts", "pts30", "30-point games", (g) => g.pts >= 30], ["pts", "pts20", "20-point games", (g) => g.pts >= 20],
  ["dbl", "td", "triple-doubles", td], ["dbl", "dd", "double-doubles", dd],
  ["fg3", "fg3m5", "games with 5+ threes", (g) => g.fg3m >= 5], ["ast", "ast10", "games with 10+ assists", (g) => g.ast >= 10],
];
export function alreadyLines({ pg, logs, names }) {
  const L = logRows(logs);
  const out = [];
  for (const [id, gs] of Object.entries(pg)) {
    const name = names[id], n = gs.length;
    if (!name || n < ALREADY.games || !L[id]) continue;
    const now = seasonOfDate(gs[n - 1].d);
    const lastTag = `${+now.slice(0, 4) - 1}-${String(+now.slice(0, 4) % 100).padStart(2, "0")}`;
    const last = L[id].filter((g) => g.type === 2 && seasonOfDate(g.d) === lastTag);
    // 0.348.0: his career before this season, when the logs hold all of it
    const C = ALREADY.career, first = L[id].reduce((m, g) => (g.d < m ? g.d : m), "9999");
    const prev = wholeCareer(logs, id) || first >= C.from ? L[id].filter((g) => g.type === 2 && seasonOfDate(g.d) < now) : [];
    const prevSeasons = new Set(prev.map((g) => seasonOfDate(g.d))).size;
    if (prevSeasons >= C.seasons && prev.length >= C.games) {
      const seenC = new Set();
      let bestC = null;
      for (const [fam, key, label, test] of EVENTS) {
        if (seenC.has(fam)) continue;
        const c = gs.filter(test).length, per = {};
        for (const g of prev) if (test(g)) { const t = seasonOfDate(g.d); per[t] = (per[t] || 0) + 1; }
        const was = Object.values(per).reduce((a, b) => a + b, 0), top = Object.entries(per).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
        // 0.362.0 (the 12/16 review, finding 4: Charles Bassey's "(2 in 2024-25)" when he also had 2 in 2025-26): every season at that most
        if (top) top[2] = Object.entries(per).filter((x) => x[1] === top[1]).map((x) => x[0]).sort();
        // more than his whole career before this season; as many; or more than in any one season of it (a season high)
        const how = c > was && was >= 2 ? "more" : c === was && was >= 3 ? "same" : top && c > top[1] && top[1] >= 2 ? "best" : null;
        if (!how) continue;
        seenC.add(fam);
        const rank = { more: 3, same: 2, best: 1.5 }[how] + (fam === "pts" ? 0.5 : 0) + Math.min(0.4, was / 50);
        if (!bestC || rank > bestC.rank) bestC = { rank, how, key, label, c, was, top, test };
      }
      if (bestC) {
        const seasons = `his first ${SAY_N[prevSeasons] || prevSeasons} seasons`;
        const tail = bestC.how === "best" ? `already more than in any season before (${bestC.top[1]} in ${listSay(bestC.top[2] || [bestC.top[0]])}); ${bestC.was} in ${seasons} combined (${prev.length} games)`
          : `already ${bestC.how === "more" ? "more than" : "as many as"} in ${seasons} combined (${bestC.was} in ${prev.length} games)`;
        out.push({ kind: "season", team: gs[n - 1].team, player: name, id, key: `already|${id}|${bestC.key}`,
          text: `${name} has ${bestC.c} ${bestC.label} in ${n} games this season: ${tail}`,
          score: Math.round(100 * (ALREADY.base + C.how[bestC.how] + (ALREADY.feat[bestC.key] ?? 0.25) + ALREADY.early * Math.max(0, 1 - n / 82) + Math.min(ALREADY.sizeMax, bestC.was / ALREADY.size)
            + Math.min(C.max, C.bump + C.perSeason * (prevSeasons - C.seasons)))) / 100, career: prevSeasons });
        continue;
      }
    }
    if (last.length < ALREADY.lastGames || n > last.length * ALREADY.share) continue;
    const seen = new Set();
    let best = null;
    for (const [fam, key, label, test] of EVENTS) {
      if (seen.has(fam)) continue;
      const c = gs.filter(test).length, was = last.filter(test).length;
      const how = c > was && was >= 2 ? "more" : c === was && was >= 3 ? "same" : c === was - 1 && was >= 3 && c >= 2 ? "one" : null;
      if (!how) continue;
      seen.add(fam);
      const rank = { more: 3, one: 2, same: 1 }[how] + (fam === "pts" ? 0.5 : 0) + Math.min(0.4, was / 50);
      if (!best || rank > best.rank) best = { rank, how, key, label, c, was };
    }
    if (!best) continue;
    const tail = best.how === "more" ? `already more than in all of last season (${best.was} in ${last.length} games)`
      : best.how === "same" ? `already as many as in all of last season (${best.was} in ${last.length} games)`
      : `one more matches all of last season (${best.was} in ${last.length} games)`;
    out.push({ kind: "season", team: gs[n - 1].team, player: name, id, key: `already|${id}|${best.key}`,
      text: `${name} has ${best.c} ${best.label} in ${n} games this season: ${tail}`,
      score: Math.round(100 * (ALREADY.base + ALREADY.how[best.how] + (ALREADY.feat[best.key] ?? 0.25) + ALREADY.early * Math.max(0, 1 - n / last.length) + Math.min(ALREADY.sizeMax, best.was / ALREADY.size))) / 100,
      ...(best.how === "one" ? { tonight: true } : {}) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, ALREADY.keep);
}

// ---------------------------------------------------------------------------------------------------------------
// 9. Hot and cold shooting over his last few games (0.78; the user, 11/16, on a post: "Joel Embiid … is just 1-for-25
//    from three over his last nine games": "even something like this … looks noteworthy, especially for the top
//    players"). Every player in the league, threes, field goals and free throws: the stretch of his latest games
//    (3 to 12) that is furthest from what he normally shoots, when it is far enough (SLUMP.z standard deviations of a
//    shooter at his own rate) and on enough attempts. His normal is his career rate in the logs before the stretch
//    (2016-17 on), or this season's before it for a player with little history.
export const SLUMP = { games: 6, minN: 3, maxN: 12, z: 2.8, also: 2.4, mpg: 18, keep: 40,
  shots: [["fg3", "fg3m", "fg3a", "from three", 15, 150], ["fg", "fgm", "fga", "from the field", 40, 400], ["ft", "ftm", "fta", "at the line", 15, 150]] };
export function slumpLines({ pg, logs, names }) {
  const L = logRows(logs);
  const prom = prominence(pg, names);
  const out = [];
  for (const [id, gs] of Object.entries(pg)) {
    const name = names[id], n = gs.length;
    if (!name || n < SLUMP.games) continue;
    const first = gs[0].d;
    const past = (L[id] || []).filter((g) => g.type === 2 && g.d < first);
    let best = null;
    const byType = {};
    for (const [key, mk, ak, where, minAtt, minBase] of SLUMP.shots) {
      for (let N = SLUMP.minN, own = (() => { let k = n; while (k > 0 && gs[k - 1].team === gs[n - 1].team) k--; return n - k; })(); N <= Math.min(SLUMP.maxN, n - 1, own); N++) {   // 0.341.0: not across a trade
        const win = gs.slice(-N), before = [...past, ...gs.slice(0, -N)];
        const m = win.reduce((x, g) => x + (g[mk] || 0), 0), a = win.reduce((x, g) => x + (g[ak] || 0), 0);
        if (a < minAtt || win.reduce((x, g) => x + (g.min || 0), 0) / N < SLUMP.mpg) continue;
        const bm = before.reduce((x, g) => x + (g[mk] || 0), 0), ba = before.reduce((x, g) => x + (g[ak] || 0), 0);
        if (ba < minBase) continue;
        const p0 = bm / ba, z = (m - a * p0) / Math.sqrt(a * p0 * (1 - p0));
        if (!(Math.abs(z) >= SLUMP.also)) continue;
        // The stretch starts with a game on the same side of his normal (it isn't padded with an ordinary one).
        const g0 = win[0], side = (g0[ak] ? g0[mk] / g0[ak] : p0) - p0;
        if (g0[ak] && Math.sign(side) !== Math.sign(z)) continue;
        const f = { key, where, N, m, a, p0, z, career: past.length >= 40, from: g0.d };
        if (!byType[key] || Math.abs(z) > Math.abs(byType[key].z)) byType[key] = f;
        if (Math.abs(z) >= SLUMP.z && (!best || Math.abs(z) > Math.abs(best.z))) best = f;
      }
    }
    if (!best) continue;
    const cold = best.z < 0, pr = prom[name] ?? 0;
    // A second kind of shot gone the same way ("…and is just 1-for-25 from three over his last nine games").
    const also = Object.values(byType).filter((f) => f.key !== best.key && Math.sign(f.z) === Math.sign(best.z)).sort((x, y) => Math.abs(y.z) - Math.abs(x.z))[0];
    out.push({ kind: "span", team: gs[n - 1].team, player: name, id, key: `slump|${id}|${best.key}|${cold ? "cold" : "hot"}`,
      text: `${name} is ${best.m}-for-${best.a} ${best.where} over his last ${best.N} games (${r1(pct(best.m, best.a))}%, since ${md(best.from)}); he ${best.career ? "had shot" : "was at"} ${r1(100 * best.p0)}% ${best.career ? `for his career before that${!logs?.careers && past[0].d < "2017-08-01" ? " (since 2016-17)" : ""}` : "this season before that"}${also ? `; also ${also.m}-for-${also.a} ${also.where} over his last ${also.N} (${r1(100 * also.p0)}% before)` : ""}`,
      score: Math.round((2.5 + Math.min(1, (Math.abs(best.z) - SLUMP.z) * 0.4) + 0.7 * pr) * 100) / 100, rare: Math.abs(best.z) >= 4 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, SLUMP.keep);
}

/** Everyone's prominence (0-1) from this season's minutes and points, for the briefing's ranking. */
/**
 * How well known a player is, 0 to 1: this season's role (points and minutes a game), or his name (0.205.0), whichever is
 * more. The user, 12/1: "I am looking at the name, star power, and difference in scoring that caught my eye. star outliers
 * matter more than bench player outliers. buzzy names" (Embiid's threes, Draymond Green's 4th quarters: this season's role
 * alone had them at 0.74 and 0.25). His name: his career points (16,000 is a full 1), his best season's scoring (a 26-point
 * season is a full 1) and his awards (an MVP or a Finals MVP 1, Defensive Player of the Year 0.85, Rookie of the Year,
 * Sixth Man, Most Improved and Clutch Player 0.6), counted at 0.92 of their value so this season still decides between two
 * well-known names.
 *
 * 0.370.159 (the user, 12/29, of "Harrison Barnes: 1 game from 1,100 career games": "harrison barnes has been a role player
 * his career to the point that i don't need to know about his 1,100th game played"; shown the 22 players career points alone
 * made names: "klay and conley shouldn't be rated that high. i like option b [career points not counted], but it dings horford
 * too much. maybe find a middle ground"; shown any All-NBA selection as a name: "deandre jordan is too high"; shown this:
 * "thats fine"). THE RULE: career points make a name only for a player who has been named to an All-NBA team, and then at
 * CAREER_NAME.share of their old value (16,000 points: 0.70, 0.64 as a standing), so a long career as a role player is not a
 * name and a long career after an All-NBA season still is. Horford (15,077 points, one selection) 0.61; Barnes (14,572, none)
 * 0.47 from his best season; DeAndre Jordan (9,536, three) 0.38. The 0.70 is Claude's.
 *   seasons: the NBA Guide's year by year ({ keys, players: { name: rows } }) · awards: nba-history's awards lists
 *   allNba: his All-NBA selections, a number (src/data/all-nba.json, tools/fetch-all-nba.mjs); 0 or missing: none
 */
export const CAREER_NAME = { full: 16000, share: 0.7 };
export const AWARD_WEIGHT = { "NBA Most Valuable Player": 1, "NBA Finals Most Valuable Player": 1, "NBA Defensive Player Of The Year": 0.85, "NBA Rookie Of The Year": 0.6, "NBA Sixth Man Of The Year": 0.6, "NBA Most Improved Player": 0.6, "NBA Clutch Player Of The Year": 0.6 };
export function nameValue(name, { seasons = null, nameKey = (n) => n, awards = null, allNba = 0 } = {}) {
  const K = Object.fromEntries((seasons?.keys || []).map((k, i) => [k, i]));
  let v = 0;
  if (seasons && K.pts != null) {
    const rows = seasons.byKey?.get(nameKey(name)) || seasons.players?.[name] || [];
    const career = rows.reduce((a, r) => a + (r[K.pts] || 0), 0);
    const peak = Math.max(0, ...rows.filter((r) => (r[K.g] || 0) >= 40).map((r) => r[K.pts] / r[K.g]));
    v = Math.max(v, allNba > 0 ? CAREER_NAME.share * Math.min(1, career / CAREER_NAME.full) : 0, Math.min(1, Math.max(0, (peak - 12) / 14)));
  }
  for (const [award, w] of Object.entries(AWARD_WEIGHT)) if ((awards?.[award] || []).some((x) => nameKey(x.player) === nameKey(name))) v = Math.max(v, w);
  return v;
}
/**
 * 0.350.0 (the user, 12/14: "dybantsa was the first pick in the draft and gets a bump due to disparity in home/road"; "the
 * peterson note is a highly touted rookie not performing well and should be higher"). THE RULE: a rookie taken at the top
 * of the draft counts as a name before his numbers make him one. In his first season a top-DRAFT_NAME.picks pick's standing
 * is at least DRAFT_NAME.top less DRAFT_NAME.step a pick (No. 1: 0.80, No. 2: 0.76, No. 3: 0.72): above a "name" (0.6), below a star
 * (0.9). How far down and the sizes are Claude's, conservative. draft: src/data/draft-<year>.json (tools/fetch-draft.mjs).
 */
export const DRAFT_NAME = { picks: 3, top: 0.8, step: 0.04 };
export const draftFloor = (id, draft) => { const p = (draft?.picks || []).find((x) => String(x[1]) === String(id)); return p && p[0] <= DRAFT_NAME.picks ? Math.round((DRAFT_NAME.top - DRAFT_NAME.step * (p[0] - 1)) * 100) / 100 : 0; };
export function prominence(pg, names, { seasons = null, nameKey = (n) => n, awards = null, draft = null, allNba = null } = {}) {
  const out = {};
  const S = seasons ? { ...seasons, byKey: new Map(Object.entries(seasons.players || {}).map(([n, r]) => [nameKey(n), r])) } : null;
  for (const [id, gs] of Object.entries(pg)) {
    const name = names[id];
    if (!name || !gs.length) continue;
    const t = sum(gs);
    const role = Math.max(0, Math.min(1, 0.6 * Math.min(1, Math.max(0, (t.pts / t.g - 6) / 22)) + 0.4 * Math.min(1, Math.max(0, (t.min / t.g - 12) / 22))));
    out[name] = Math.round(Math.max(role, 0.92 * nameValue(name, { seasons: S, nameKey, awards, allNba: allNba?.players?.[id]?.[1] || 0 }), draftFloor(id, draft)) * 100) / 100;
  }
  return out;
}

/** All of it, for scripts/situations.js -> docs/data/prep.json. */
/**
 * 0.348.0 (the user, 12/14, of Daniel Gafford's 7 made threes in a row: "considering gafford's history of not taking three
 * pointers, this is much more notable"; his rule: a run line says his career number when it is tiny). Players on this
 * season's lists whose whole career is in the logs (every current player's in the build, 0.349.0) and who had made few threes before this
 * season: { name: { fg3m, seasons } }. The made-threes-in-a-row line says it (tonight.js shotLines).
 */
export const FEW_THREES = { max: 10, from: "2017-08-01" };
export function fewThrees({ pg = {}, logs = null, names = {} } = {}) {
  const L = logRows(logs), out = {};
  for (const [id, gs] of Object.entries(pg)) {
    const name = names[id], mine = L[id];
    if (!name || !gs.length || !mine?.length) continue;
    const now = seasonOfDate(gs[gs.length - 1].d), first = mine.reduce((m, g) => (g.d < m ? g.d : m), "9999");
    if (!wholeCareer(logs, id) && first < FEW_THREES.from) continue;   // 0.349.0: whole careers when the logs hold them
    const prev = mine.filter((g) => g.type === 2 && seasonOfDate(g.d) < now);
    if (!prev.length) continue;
    const fg3m = prev.reduce((a, g) => a + (g.fg3m || 0), 0);
    if (fg3m <= FEW_THREES.max) out[name] = { fg3m, seasons: new Set(prev.map((g) => seasonOfDate(g.d))).size };
  }
  return out;
}
export function prepLines(args) {
  const parts = [["season", seasonLines], ["absence", absenceLines], ["run", runLines], ["streak", streakLines], ["broken", brokenLines], ["tbroken", teamEndedLines], ["nbroken", notesEndedLines], ["vsopp", vsOppLines], ["pace", paceLines], ["own", ownStartLines], ["already", alreadyLines], ["slump", slumpLines], ["totals", seasonTotalLines]];
  const lines = [], errors = [];
  for (const [k, f] of parts) { try { lines.push(...f(args)); } catch (e) { errors.push(`${k}: ${e.message}`); } }
  // A run the box-score finder already said ended (brokenLines) isn't said again from the notes.
  const boxEnded = new Set(lines.filter((l) => l.kind === "broken" && !l.fromNotes && l.id).map((l) => l.id));
  return { lines: lines.filter((l) => !(l.fromNotes && boxEnded.has(l.id))), errors, stars: prominence(args.pg, args.names, { seasons: args.seasons, nameKey: args.nameKey, awards: args.awards, draft: args.draft, allNba: args.allNba }), fewThrees: fewThrees(args) };
}
export { surname };
