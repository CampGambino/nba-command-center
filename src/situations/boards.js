/**
 * Counts, leaderboards and venue streaks (0.206.0; the Screwball list the user okayed 12/1, "use the order you prefer"):
 *
 *   1. Games-over-a-mark leaderboards: every player's count of games this season at each mark (20+ points … 10+ threes,
 *      double- and triple-doubles), and a team's (130+ points, held under 100, 20+ threes, 30+ free throws made). A line
 *      when tonight's player or team leads by a wide gap ("Wembanyama has 9 games with 5+ blocks; nobody else has more than
 *      2"), at whichever mark the gap is widest.
 *   2. Last night's counts with a rank: a player who reached a mark last night, told as his Nth time this season and where
 *      that count ranks ("30+ points for the 8th time this season, 3rd-most in the NBA"), when it's top BOARD.lastTop.
 *   3. Home and road streaks with the last time: a team on a win or loss streak at tonight's venue (BOARD.venueMin+), and
 *      the last time it had one that long, from the results back to 2016-17 (src/data/nba-results-history.json).
 *
 * Every line carries the table behind it (`table`: title, columns, rows, the row it's about), so the page can open it.
 * rows: season results (pl = { id: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, …] });
 * names; slate: tonight's games; past: nba-results-history.json. Pure: no I/O.
 */
import { an, nick, ord, md } from "../text.js";

export const BOARD = { gap: 3, ratio: 2, minCount: 3, rows: 10, lastTop: 3, lastMin: 3, venueMin: 5 };
const COL = { pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14 };
const MARKS = { pts: [20, 25, 30, 35, 40, 45, 50], reb: [10, 12, 15, 18, 20], ast: [8, 10, 12, 15], stl: [3, 4, 5], blk: [3, 4, 5, 6], fg3m: [4, 5, 6, 7, 8, 10] };
const UNIT = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes" };
const DOUBLES = [["dd", "double-doubles", 2], ["td", "triple-doubles", 3]];
const tens = (r) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => r[COL[k]] >= 10).length;

/** Each player's games this season and counts at every mark. -> { id: { team, gp, c: { "pts|30": n, dd: n, … }, last: date } } */
export function playerCounts(rows) {
  const P = {};
  const games = [...(rows || [])].filter((g) => g.pl).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  for (const g of games) for (const [id, r] of Object.entries(g.pl)) {
    if (!(r[2] > 0) && !(g.z || []).includes(id)) continue;
    const p = (P[id] ??= { team: null, gp: 0, c: {}, games: [] });
    p.team = r[0] === 0 ? g.h : g.a; p.gp++;
    const hit = [];
    for (const [k, ms] of Object.entries(MARKS)) for (const m of ms) if (r[COL[k]] >= m) { p.c[`${k}|${m}`] = (p.c[`${k}|${m}`] || 0) + 1; hit.push(`${k}|${m}`); }
    for (const [k, , n] of DOUBLES) if (tens(r) >= n) { p.c[k] = (p.c[k] || 0) + 1; hit.push(k); }
    p.games.push({ d: g.d, hit });
  }
  return P;
}
const label = (key) => { if (key === "dd") return "double-doubles"; if (key === "td") return "triple-doubles"; const [k, m] = key.split("|"); return `games with ${m}+ ${UNIT[k]}`; };
const board = (P, key, names) => Object.entries(P).map(([id, p]) => ({ id, name: names[id] || id, team: p.team, n: p.c[key] || 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
/** A leaderboard as a table: rank (ties share it), player, team, count; `hi` = the row the line is about. */
function tableOf(title, list, id, rowsMax = BOARD.rows) {
  const rows = [], ids = [], rankAt = (i) => list.findIndex((x) => x.n === list[i].n) + 1;
  list.forEach((x, i) => { if (i < rowsMax || x.id === id) { rows.push([rankAt(i), x.name, x.team, x.n]); ids.push(x.id); } });
  return { title, cols: ["#", "Player", "Team", "Games"], rows, hi: ids.indexOf(id) };
}

/** 1. Tonight's players who lead a games-over-a-mark board by a wide gap: the mark where the gap is widest. */
export function leaderLines({ rows, names = {}, slate = [], teamOf = (id, t) => t } = {}) {
  const P = playerCounts(rows), playing = new Set((slate || []).flatMap((g) => [g.home, g.away]));
  const keys = [...Object.entries(MARKS).flatMap(([k, ms]) => ms.map((m) => `${k}|${m}`)), ...DOUBLES.map(([k]) => k)];
  const best = {};
  for (const key of keys) {
    const list = board(P, key, names);
    if (list.length < 2) continue;
    const [a, b] = list;
    if (a.n < BOARD.minCount || a.n < b.n + BOARD.gap || (b.n > 0 && a.n < BOARD.ratio * b.n)) continue;
    const team = teamOf(a.id, a.team) || a.team;
    if (!playing.has(team)) continue;
    const s = (a.n - b.n) / (b.n + 1);
    if (!best[a.id] || s >= best[a.id].s) best[a.id] = { s, key, a, b, team, list };   // a tie goes to the higher mark
  }
  return Object.values(best).map(({ key, a, b, team, list }) => ({
    kind: "board", team, player: a.name, id: a.id, key: `board|${a.id}|${key}`,
    text: `${a.name} has ${a.n} ${label(key)} this season; ${b.n === 0 ? "nobody else has one" : `nobody else has more than ${b.n}`}`,
    score: Math.round((2.5 + Math.min(1, (a.n - b.n) / 8) + (b.n <= 1 ? 0.3 : 0)) * 100) / 100,
    table: tableOf(`Most ${label(key)} this season`, list, a.id),
  }));
}

/** 2. Last night's counts with a rank (the night of the latest game in rows). */
export function lastNightCounts({ rows, names = {}, teamOf = (id, t) => t } = {}) {
  const P = playerCounts(rows), last = (rows || []).reduce((m, g) => (g.d > m ? g.d : m), "");
  const out = [];
  for (const [id, p] of Object.entries(P)) {
    const night = p.games.find((x) => x.d === last);
    if (!night) continue;
    // the highest mark he reached last night in each stat (and a double- or triple-double)
    const top = {};
    for (const h of night.hit) { const [k, m] = h.split("|"); if (!m) { top[k] = h; continue; } if (!top[k] || +m > +top[k].split("|")[1]) top[k] = h; }
    let pick = null;
    for (const key of Object.values(top)) {
      if (key === "dd" && top.td) continue;
      const list = board(P, key, names), n = p.c[key], rank = list.findIndex((x) => x.n === n) + 1, tied = list.filter((x) => x.n === n).length > 1;
      if (n < BOARD.lastMin || rank > BOARD.lastTop) continue;
      const s = (BOARD.lastTop + 1 - rank) + (tied ? 0 : 0.5) + n / 10;   // alone at a rank beats a tie
      if (!pick || s > pick.s) pick = { s, key, n, rank, tied, list };
    }
    if (!pick) continue;
    const { key, n, rank, tied, list } = pick, name = names[id] || id, team = teamOf(id, p.team) || p.team;
    const what = key === "dd" ? "a double-double" : key === "td" ? "a triple-double" : `${key.split("|")[1]}+ ${UNIT[key.split("|")[0]]}`;
    out.push({ kind: "count", team, player: name, id, date: last, key: `count|${id}|${key}`,
      text: `${name}: ${what} for the ${ord(n)} time this season, ${rank === 1 ? (tied ? "tied for the most" : "the most") : `${tied ? "tied for " : ""}${ord(rank)}-most`} in the NBA`,
      score: Math.round((2.6 + (rank === 1 ? 0.4 : rank === 2 ? 0.2 : 0) + Math.min(0.4, n / 40)) * 100) / 100,
      table: tableOf(`Most ${label(key)} this season`, list, id) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Team counts: games this season at a few marks, and tonight's team that leads one by a wide gap. */
const TEAM_MARKS = [
  ["pts130", "games with 130+ points", (g, me) => (me === "h" ? g.hs : g.as) >= 130],
  ["held100", "games holding the opponent under 100", (g, me) => (me === "h" ? g.as : g.hs) < 100],
  ["fg3m20", "games with 20+ threes", (g, me) => (me === "h" ? g.hb : g.ab)?.[2] >= 20],
  ["ftm30", "games with 30+ free throws made", (g, me) => (me === "h" ? g.hb : g.ab)?.[4] >= 30],
  ["lowfgwin", "wins shooting under 40% from the field", (g, me) => { const b = me === "h" ? g.hb : g.ab, won = me === "h" ? g.hs > g.as : g.as > g.hs; return won && b?.[1] > 0 && b[0] / b[1] < 0.4; }],
];
export function teamLeaderLines({ rows, slate = [] } = {}) {
  const playing = new Set((slate || []).flatMap((g) => [g.home, g.away])), out = [];
  for (const [k, what, test] of TEAM_MARKS) {
    const c = {};
    for (const g of rows || []) { if (g.hs == null) continue; for (const me of ["h", "a"]) { const t = me === "h" ? g.h : g.a; c[t] = (c[t] || 0) + (test(g, me) ? 1 : 0); } }
    const list = Object.entries(c).map(([t, n]) => ({ id: t, name: t, team: t, n })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    if (list.length < 2) continue;
    const [a, b] = list;
    if (!playing.has(a.team) || a.n < BOARD.minCount || a.n < b.n + BOARD.gap - 1 || (b.n > 0 && a.n < BOARD.ratio * b.n)) continue;
    const t = tableOf(`Most ${what} this season`, list, a.id);
    t.cols = ["#", "Team", "", "Games"];
    out.push({ kind: "board", team: a.team, player: null, key: `board|${a.team}|${k}`,
      text: `The ${nick(a.team)} have ${a.n} ${what} this season; no other team has more than ${b.n}`,
      score: Math.round((2.5 + Math.min(0.8, (a.n - b.n) / 6)) * 100) / 100, table: t });
  }
  return out;
}

/**
 * 3. Home and road streaks at tonight's venue, with the last time the team had one that long.
 * 0.294.0 (the user, 12/8: "Use 1973 for this outdated checkers"): with `deep` (deepseq.js) a team's home and road games
 * reach back as far as its seasons can be verified (every team to 1973-74, some to their first season), not only to 2016-17:
 * "their longest at home since at least 1973-74", or "in franchise history" where its games reach the first season.
 */
export function venueStreaks({ rows, slate = [], past = null, deep = null } = {}) {
  const out = [];
  const pastGames = (past?.games || []).filter((g) => g[5] === 2).map((g) => ({ d: g[0], h: g[1], a: g[2], hs: g[3], as: g[4] }));
  const now = [...(rows || [])].filter((g) => g.hs != null && !g.n).map((g) => ({ d: g.d, h: g.h, a: g.a, hs: g.hs, as: g.as }));
  const cut = now.length ? now.reduce((m, g) => (g.d < m ? g.d : m), now[0].d) : "9999";
  const all = [...pastGames.filter((g) => g.d < cut), ...now].sort((a, b) => (a.d < b.d ? -1 : 1));
  const from = pastGames.length ? pastGames.reduce((m, g) => (g.d < m ? g.d : m), pastGames[0].d) : cut;
  const fromSeason = (() => { const y = +from.slice(0, 4), m = +from.slice(5, 7); const s = m >= 8 ? y : y - 1; return `${s}-${String(s + 1).slice(2)}`; })();
  // every team's runs at each venue, in order: { win, n, from, to }
  // a team's verified games before the results above (deepseq.js; a game at a third site is neither home nor road)
  const older = (tri, home) => (deep?.seq?.[tri] || []).filter((g) => g.h === home && g.d < from)
    .map((g) => (home ? { d: g.d, h: tri, a: g.opp, hs: g.pf, as: g.pa } : { d: g.d, h: g.opp, a: tri, hs: g.pa, as: g.pf }));
  const runsOf = (tri, home) => {
    const gs = [...older(tri, home), ...all.filter((g) => (home ? g.h === tri : g.a === tri))], runs = [];
    for (const g of gs) {
      const win = home ? g.hs > g.as : g.as > g.hs, r = runs[runs.length - 1];
      if (r && r.win === win) { r.n++; r.to = g.d; } else runs.push({ win, n: 1, from: g.d, to: g.d });
    }
    return runs;
  };
  const active = {};
  for (const tri of new Set(all.map((g) => g.h))) for (const home of [true, false]) { const r = runsOf(tri, home); if (r.length) active[`${tri}|${home}`] = r[r.length - 1]; }
  for (const g of slate || []) for (const [tri, home] of [[g.home, true], [g.away, false]]) {
    if (g.neutral) continue;
    const runs = runsOf(tri, home), cur = runs[runs.length - 1];
    if (!cur || cur.n < BOARD.venueMin) continue;
    const where = home ? "at home" : "on the road";
    const prev = [...runs.slice(0, -1)].reverse().find((r) => r.win === cur.win && r.n >= cur.n);
    const ever = deep?.whole?.[tri] ? `their longest ${where} in franchise history` : `their longest ${where} since at least ${deep?.from?.[tri] && deep.from[tri] < fromSeason ? deep.from[tri] : fromSeason}`;
    const since = prev ? `their longest since ${an(prev.n)} ${prev.n}-game run from ${md(prev.from)}/${prev.from.slice(2, 4)} to ${md(prev.to)}/${prev.to.slice(2, 4)}` : ever;
    const peers = Object.entries(active).filter(([k, r]) => k.endsWith(`|${home}`) && r.win === cur.win).map(([k, r]) => ({ id: k.split("|")[0], name: k.split("|")[0], team: k.split("|")[0], n: r.n })).sort((a, b) => b.n - a.n);
    const t = tableOf(`Active ${home ? "home" : "road"} ${cur.win ? "winning" : "losing"} streaks`, peers, tri); t.cols = ["#", "Team", "", "Games"];
    out.push({ kind: "venue", team: tri, player: null, key: `venue|${tri}|${home}|${cur.win}`,
      text: `The ${nick(tri)} have ${cur.win ? "won" : "lost"} ${cur.n} straight ${where} (since ${md(cur.from)}${cur.from < cut ? `/${cur.from.slice(2, 4)}` : ""}), ${since}`,
      score: Math.round((2.6 + Math.min(1, (cur.n - BOARD.venueMin) / 6) + (prev ? 0 : 0.3)) * 100) / 100, table: t });
  }
  return out;
}
