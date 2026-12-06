/**
 * Every NBA Cup game, every season, by round (0.258.0): the past Cups from src/data/nba-cup-games-2023-26.json
 * (tools/cup-history.mjs, ESPN's box scores) and this season's from the results store, in one shape, for the Records page's
 * NBA Cup tab (its single-game records and totals, filtered by season and round).
 *
 * The user, 12/5: "the round robin games cant be compared to knockout round or finals game. quarterfinal and semifinals cant be
 * compared to finals. the finals dont count for any nba record books, but we still track it."
 *
 *   cupHistory({ past, rows, cup, today, names }) -> { seasons, columns, games: [{ id, d, season, round, h, a, hs, as }],
 *                                                      names, lines: [[game, espnId, side, ...columns]] }
 *   cupRecordsBy(H, { season, rounds }) -> { players: { stat: [{ value, id, name, team, opp, d, round }] }, teams: {…}, totals: {…} }
 */
// (no imports: the Records page runs this file too, from docs/lib/records/cuphistory.js)
const cupGameKeys = (cup) => new Set((cup?.group || []).map((g) => `${g.d}|${g.away}|${g.home}`));

export const CUP_COLUMNS = ["min", "pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "oreb", "tov"];
// results row pl: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const PL = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14, oreb: 15 };

/** This season's round for a results row, or null when it isn't a Cup game. */
export function cupRoundOf(row, cup, keys = cupGameKeys(cup)) {
  const k = cup?.knockout || {};
  if (row.cupFinal || row.d === k.championship) return "final";
  if ((k.semifinals || []).includes(row.d)) return "sf";
  if ((k.quarterfinals || []).includes(row.d)) return "qf";
  return keys.has(`${row.d}|${row.a}|${row.h}`) ? "group" : null;
}

export function cupHistory({ past, rows = [], cup, season, names = {} }) {
  const out = { seasons: [...(past?.seasons || [])], columns: CUP_COLUMNS, games: [], names: { ...(past?.names || {}) }, lines: [] };
  const pc = Object.fromEntries((past?.columns || []).map((c, i) => [c, i + 3]));
  for (const g of past?.games || []) out.games.push({ ...g });
  for (const l of past?.lines || []) out.lines.push([l[0], l[1], l[2], ...CUP_COLUMNS.map((c) => (pc[c] != null ? l[pc[c]] : 0))]);
  const keys = cupGameKeys(cup);
  const mine = rows.filter((r) => r.pl && r.hs != null && cupRoundOf(r, cup, keys)).sort((a, b) => a.d.localeCompare(b.d));
  if (mine.length && !out.seasons.includes(season)) out.seasons.push(season);
  for (const r of mine) {
    const gi = out.games.length;
    out.games.push({ id: r.id, d: r.d, season, round: cupRoundOf(r, cup, keys), h: r.h, a: r.a, hs: r.hs, as: r.as, ...(r.n ? { n: 1 } : {}) });
    for (const [id, v] of Object.entries(r.pl)) {
      if (!(v[PL.min] > 0)) continue;
      if (names[id]) out.names[id] = names[id];
      out.lines.push([gi, id, v[0], ...CUP_COLUMNS.map((c) => v[PL[c]] || 0)]);
    }
  }
  return out;
}

export const CUP_ROUNDS = { all: ["group", "qf", "sf", "final"], group: ["group"], ko: ["qf", "sf"], qf: ["qf"], sf: ["sf"], final: ["final"] };
export const CUP_PLAYER_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm", "oreb"];
export const CUP_TEAM_STATS = ["pts", "fewest", "margin", "fg3m", "reb", "ast", "stl", "blk"];

/** Single-game records and totals for one season (or every season: null) and one set of rounds (a CUP_ROUNDS key). */
export function cupRecordsBy(H, { season = null, rounds = "all", top = 5 } = {}) {
  const R = new Set(CUP_ROUNDS[rounds] || CUP_ROUNDS.all), C = Object.fromEntries(H.columns.map((c, i) => [c, i + 3]));
  const inG = H.games.map((g) => (season == null || g.season === season) && R.has(g.round));
  const best = (list) => { list.sort((a, b) => b.value - a.value || a.d.localeCompare(b.d)); const cut = list[Math.min(top, list.length) - 1]?.value; return list.filter((x) => x.value >= cut); };
  const players = {}, teams = {}, tot = {};
  for (const st of CUP_PLAYER_STATS) {
    const L = [];
    for (const l of H.lines) {
      if (!inG[l[0]] || !(l[C[st]] > 0)) continue;
      const g = H.games[l[0]], team = l[2] === 0 ? g.h : g.a, opp = l[2] === 0 ? g.a : g.h;
      L.push({ value: l[C[st]], id: l[1], name: H.names[l[1]] || l[1], team, opp, d: g.d, round: g.round, season: g.season });
    }
    players[st] = best(L);
  }
  // team totals from the players' lines; points and margin from the score
  const side = {};
  for (const l of H.lines) {
    if (!inG[l[0]]) continue;
    const k = `${l[0]}|${l[2]}`, s = (side[k] ??= { gi: l[0], side: l[2] });
    for (const st of ["fg3m", "reb", "ast", "stl", "blk"]) s[st] = (s[st] || 0) + l[C[st]];
  }
  const T = Object.values(side).map((s) => {
    const g = H.games[s.gi], pts = s.side === 0 ? g.hs : g.as, opp = s.side === 0 ? g.as : g.hs;
    return { ...s, pts, fewest: -pts, margin: pts - opp, team: s.side === 0 ? g.h : g.a, opp: s.side === 0 ? g.a : g.h, d: g.d, round: g.round, season: g.season, score: `${pts}-${opp}` };
  });
  for (const st of CUP_TEAM_STATS) teams[st] = best(T.filter((t) => st !== "margin" || t.margin > 0).map((t) => ({ value: t[st], team: t.team, opp: t.opp, d: t.d, round: t.round, season: t.season, score: t.score }))).map((x) => (st === "fewest" ? { ...x, value: -x.value } : x));
  for (const l of H.lines) {
    if (!inG[l[0]]) continue;
    const g = H.games[l[0]], p = (tot[l[1]] ??= { id: l[1], name: H.names[l[1]] || l[1], gp: 0, team: null, last: "" });
    p.gp++;
    if (g.d >= p.last) { p.last = g.d; p.team = l[2] === 0 ? g.h : g.a; }
    for (const st of [...CUP_PLAYER_STATS, "min"]) p[st] = (p[st] || 0) + l[C[st]];
  }
  return { players, teams, totals: Object.values(tot), games: inG.filter(Boolean).length };
}

/**
 * 0.259.0 (the user, 12/6: "I want the original table with all-time team standings, and I want a filter for the table to view by
 * year. also, within the all-time table, there should be extra columns for record in the QF, SF, and Final"): each team's Cup
 * record for one season (or every season: null), overall, at home, on the road, at a neutral site, and in each knockout round.
 * Over every season it matches the Cup media guide's all-time standings (overall, home and road) for all 30 teams.
 */
export function cupStandings(H, season = null) {
  const T = {}, z = () => [0, 0];
  for (const g of H.games) {
    if (season != null && g.season !== season) continue;
    for (const [t, home] of [[g.h, true], [g.a, false]]) {
      const x = (T[t] ??= { team: t, overall: z(), home: z(), road: z(), neutral: z(), qf: z(), sf: z(), final: z() });
      const i = (home ? g.hs > g.as : g.as > g.hs) ? 0 : 1;
      x.overall[i]++;
      (g.n ? x.neutral : home ? x.home : x.road)[i]++;
      if (g.round !== "group") x[g.round][i]++;
    }
  }
  return Object.values(T).sort((a, b) => b.overall[0] / (b.overall[0] + b.overall[1] || 1) - a.overall[0] / (a.overall[0] + a.overall[1] || 1) || b.overall[0] - a.overall[0] || a.team.localeCompare(b.team));
}

/**
 * 0.259.0 (the user, 12/6: "a player can set a single game record in the knockout rounds that isn't an overall record since it
 * doesn't apply to the group play. a level down, a record in the finals may not be an all-time record if it is outdone by a game
 * in the group or knockout rounds. just make sure to know when an nba cup record is set, whether it's all-time or just within
 * that group"): the single-game marks NBA Live's bridge checks a Cup game against, in four books: every Cup game ("all"), group
 * play, the knockout rounds (quarterfinals and semifinals) and the Championship. Each stat's top `top` games, dated, so the
 * bridge can leave out tonight's own.
 */
export const CUP_BEST_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm"];
export function cupBests(H, top = 10) {
  const books = {};
  for (const [book, rounds] of [["all", "all"], ["group", "group"], ["ko", "ko"], ["final", "final"]]) {
    const R = cupRecordsBy(H, { rounds, top });
    books[book] = Object.fromEntries(CUP_BEST_STATS.map((st) => [st, (R.players[st] || []).map((x) => [x.value, x.name, x.team, x.opp, x.d, x.round])]));
  }
  return { v: 1, cols: ["value", "name", "team", "opp", "date", "round"], books };
}
