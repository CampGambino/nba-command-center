/**
 * The Play-In Tournament's tables, counted from its games (0.277.0).
 *
 * The NBA's Play-In guide prints these through the Play-In before it. Every one of them is a count over the games
 * (who played whom, at which seed, where, and who won), so they are counted here from the game list and the guide
 * is the check on the count, not the source of it. A new Play-In is six more games in the list.
 *
 *   playinTables(games) -> { appearances, overall, home, road, totals, bySeed, advance, elimination, byType, seedOutcomes }
 *   games: [{ year, conf, kind, away, home, awayPts, homePts, awaySeed, homeSeed }]
 *     kind  "7-8" (the winner is the 7th seed), "9-10" (the loser is out), "8-seed" (the winner is the 8th seed),
 *           "2020" (the one game of 2020: 8th against 9th in the West, where the 9th had to win twice)
 *
 * How the guide counts, found by matching its tables (tests/run.js holds each):
 *   - an appearance is a tournament, not a game;
 *   - the home team is the higher seed in every game, 2020's included (played at Walt Disney World);
 *   - an elimination game is a 9-10 game, an 8-seed game or the 2020 game, for both teams in it;
 *   - a seed "advanced" when the team that came in at that seed reached the playoffs.
 *
 * Pure. The Records page reads the tables this makes (docs/ref/nba-playin.json); the tests make them again from the games.
 */
export const PLAYIN_KINDS = { "7-8": "7 vs. 8", "9-10": "9 vs. 10", "8-seed": "8-Seed Game", "2020": "2020 Game (West 8 vs. 9)" };
const wl = () => ({ w: 0, l: 0 });
const pct = (r) => (r.w + r.l ? r.w / (r.w + r.l) : null);
const order = (m) => Object.entries(m).map(([team, r]) => ({ team, ...r })).sort((a, b) => (pct(b) ?? -1) - (pct(a) ?? -1) || b.w - a.w || a.team.localeCompare(b.team));

export function playinTables(games) {
  const years = {}, overall = {}, home = {}, road = {}, bySeed = {}, elim = {}, byType = {}, seedTeams = {}, advanced = {}, outcomes = {};
  const totals = { overall: wl(), home: wl(), road: wl() };
  for (const g of games) {
    const hw = g.homePts > g.awayPts, W = hw ? "home" : "away", L = hw ? "away" : "home";
    for (const side of ["away", "home"]) {
      const t = g[side], won = side === W, where = side === "home" ? home : road, seed = g[`${side}Seed`];
      (years[t] ||= new Set()).add(g.year);
      for (const m of [overall, where]) { (m[t] ||= wl())[won ? "w" : "l"]++; }
      totals.overall[won ? "w" : "l"]++; totals[side === "home" ? "home" : "road"][won ? "w" : "l"]++;
      (bySeed[seed] ||= wl())[won ? "w" : "l"]++;
      if (g.kind !== "7-8") (elim[seed] ||= wl())[won ? "w" : "l"]++;
      (seedTeams[seed] ||= new Set()).add(`${g.year}|${g.conf}|${t}`);
    }
    (byType[g.kind] ||= wl())[hw ? "w" : "l"]++;
    const o = (outcomes[g.year] ||= { year: g.year, west7: null, west8: null, east7: null, east8: null });
    const c = g.conf.toLowerCase();
    if (g.kind === "7-8") { o[`${c}7`] = g[`${W}Seed`]; (advanced[g[`${W}Seed`]] ||= new Set()).add(`${g.year}|${g.conf}|${g[W]}`); }
    if (g.kind === "8-seed" || g.kind === "2020") { o[`${c}8`] = g[`${W}Seed`]; (advanced[g[`${W}Seed`]] ||= new Set()).add(`${g.year}|${g.conf}|${g[W]}`); }
  }
  const seeds = Object.keys(bySeed).map(Number).sort((a, b) => a - b);
  const all = Object.values(byType).reduce((a, r) => ({ w: a.w + r.w, l: a.l + r.l }), wl());
  return {
    appearances: Object.entries(years).map(([team, s]) => ({ team, n: s.size, years: [...s].sort() })).sort((a, b) => b.n - a.n || a.team.localeCompare(b.team)),
    overall: order(overall), home: order(home), road: order(road), totals,
    bySeed: seeds.map((seed) => ({ seed, ...bySeed[seed] })),
    advance: seeds.map((seed) => ({ seed, appearances: seedTeams[seed].size, advanced: (advanced[seed] || new Set()).size })),
    elimination: seeds.map((seed) => ({ seed, ...(elim[seed] || wl()) })),
    byType: [...Object.keys(PLAYIN_KINDS).filter((k) => byType[k]).map((k) => ({ kind: k, ...byType[k] })), { kind: "all", ...all }],
    seedOutcomes: Object.values(outcomes).sort((a, b) => b.year - a.year),
  };
}

/** A rate as the guide prints it: ".667", "1.000". */
export const pct3 = (w, l) => (w + l === 0 ? "---" : (w / (w + l)).toFixed(3).replace(/^0/, ""));
