/**
 * Season and career highs for NBA Live (0.253.0; the user, 12/5: "I like option B" — NBA Live keeps its own alerts and
 * takes its numbers from the Command Center instead of asking ESPN for every player's games and scanning Hoops Junkie;
 * "we could still use our information through 2016-17 then default to nba live for all the other data").
 *
 * What was checked first (claude/nba-live-highs-check-2026-12-05.md):
 *   - season highs: 2,940 of 2,940 the same as ESPN's game logs read NBA Live's way; every game on the user's
 *     Basketball-Reference lists (55) and the double- and triple-double counts the same;
 *   - career highs: 1,056 of 1,056 the same for 200 players. For veterans the career file is better than ESPN's game
 *     logs, which miss games (Anthony Davis's 2015-16 has 1 game of 61: his 59 points, 2/21/16; Curry's 13 threes,
 *     11/7/16; Draymond Green's 31 at CHI, 12/6/14). The career file has every regular-season game of every current
 *     player's career (2003-04 on, LeBron James's first season, so every career is whole), from the box-score archive.
 *
 * buildHighs({ rows, careerFile, names, today, slate }) -> the file:
 *   { v, through, season, stats, careerStats, players: { espnId: { n, t, lo: { pts, reb }, gp, gpE, last, rk, s: { stat: [high, times, date, opp] },
 *     c: { stat: [high, times, date, opp] }, cgp, vs: { opp: { stat: [high, times, date] } } } },
 *     best: { player: { stat: [high, [[id, name, team, date, opp]]] }, rookie: {…}, team: { stat: [high, [[team, date, opp]]] } } }
 *   s: this season through `through` (regular season; the NBA Cup final left out, as the NBA and NBA Live leave it out).
 *   c: his career through `through`, this season included; only stats the career file has (turnovers and the
 *      offensive/defensive split are this season's box scores only, so they have no `c`: NBA Live keeps its own there).
 *   vs: career highs against tonight's opponent, for the players on tonight's teams.
 *   Ties: `times` is how many games reached it; the date and opponent are the latest.
 * Pure: no I/O.
 */
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14, oreb: 15, dreb: 16 };
export const SEASON_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta", "tov", "oreb", "dreb", "min"];
export const CAREER_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta", "min"];
const TEAM_BOX = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];
export const TEAM_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov", "oreb", "dreb", "margin"];

/** [high, times, latest date, opponent] over games [{ d, opp, [k]: v }] */
function highOf(games, k) {
  let v = -1, n = 0, d = null, o = null;
  for (const g of games) {
    const x = Math.round(Number(g[k]) || 0);
    if (x > v) { v = x; n = 1; d = g.d; o = g.opp; } else if (x === v) { n++; if (g.d > d) { d = g.d; o = g.opp; } }
  }
  return v < 0 ? null : [v, n, d, o];
}

export function buildHighs({ rows = [], careerFile = null, names = {}, today = null, slate = [] } = {}) {
  const season = rows.filter((g) => g.pl && !g.cupFinal && (!today || g.d < today)).sort((a, b) => a.d.localeCompare(b.d));
  const through = season.length ? season[season.length - 1].d : null;
  // this season's games, player by player (a few seconds with 0 minutes is a game played, as the NBA counts it)
  const mine = {}, team = {};
  for (const g of season) {
    for (const [id, v] of Object.entries(g.pl)) {
      const cameo = !(v[IX.min] > 0) && (g.z || []).includes(id);
      if (!(v[IX.min] > 0) && !cameo) continue;
      const home = v[0] === 0, line = { d: g.d, opp: home ? g.a : g.h, team: home ? g.h : g.a, cameo };
      for (const [k, i] of Object.entries(IX)) line[k] = v[i] || 0;
      (mine[id] ??= []).push(line);
    }
    for (const [tri, opp, us, them, box] of [[g.h, g.a, g.hs, g.as, g.hb], [g.a, g.h, g.as, g.hs, g.ab]]) {
      if (!Array.isArray(box)) continue;
      const t = { d: g.d, opp, pts: us, margin: us - them };
      TEAM_BOX.forEach((k, i) => { t[k] = box[i] || 0; });
      t.reb = t.oreb + t.dreb;
      (team[tri] ??= []).push(t);
    }
  }
  // past seasons from the career file (regular season, before this season's first game)
  const col = Object.fromEntries((careerFile?.columns || []).map((c, i) => [c, i]));
  const start = season.length ? season[0].d : "9999";
  const past = (id) => (careerFile?.players?.[id] || []).filter((r) => r[col.date] < start && (col.type == null || r[col.type] === 2))
    .map((r) => { const g = { d: r[col.date], opp: r[col.opp] }; for (const k of CAREER_STATS) g[k] = col[k] != null ? r[col[k]] || 0 : 0; return g; });
  const tonightOpp = new Map(slate.flatMap((g) => [[g.away, g.home], [g.home, g.away]]));
  const players = {};
  for (const [id, G] of Object.entries(mine)) {
    const P = past(id), all = [...P, ...G], t = G[G.length - 1].team;
    const s = {}, c = {};
    for (const k of SEASON_STATS) s[k] = highOf(G, k);
    for (const k of CAREER_STATS) c[k] = highOf(all, k);
    // last: his latest game; gpE: his games as ESPN's game logs and league table count them (a few-seconds game with nothing in
    // minutes, points, rebounds, assists or shots isn't one there: NBA Live's own rule), so NBA Live can match the two and ask ESPN for anyone who doesn't match
    // lo: his season lows in points and rebounds over the games ESPN counts (NBA Live's star season-low card): [low, latest date, opponent]
    const E = G.filter((g) => !g.cameo || g.pts || g.reb || g.ast || g.fga || g.fta);
    const low = (k) => { let v = Infinity, d = null, o = null; for (const g of E) { if (g[k] < v || (g[k] === v && g.d > d)) { v = g[k]; d = g.d; o = g.opp; } } return v === Infinity ? null : [v, d, o]; };
    const p = { n: names[id] || id, t, lo: { pts: low("pts"), reb: low("reb") }, gp: G.length, gpE: G.filter((g) => !g.cameo || g.pts || g.reb || g.ast || g.fga || g.fta).length, last: G[G.length - 1].d, rk: P.length ? 0 : 1, cgp: all.length, s, c };
    const opp = tonightOpp.get(t);
    if (opp) { const vsG = all.filter((g) => g.opp === opp); if (vsG.length) p.vs = { [opp]: Object.fromEntries(CAREER_STATS.map((k) => [k, highOf(vsG, k).slice(0, 3)])) }; }
    players[id] = p;
  }
  // the NBA's single-game bests this season: players, rookies, teams
  const bestOf = (entries, k, who) => {
    let v = -1, list = [];
    for (const [key, G] of entries) for (const g of G) { const x = Math.round(Number(g[k]) || 0); if (x > v) { v = x; list = []; } if (x === v) list.push(who(key, g)); }
    return v < 0 ? null : [v, list.sort((a, b) => String(b[3] || b[1]).localeCompare(String(a[3] || a[1])))];
  };
  const P = Object.entries(mine), R = P.filter(([id]) => players[id].rk === 1), T = Object.entries(team);
  const pWho = (id, g) => [id, names[id] || id, g.team, g.d, g.opp], tWho = (tri, g) => [tri, g.d, g.opp];
  const best = {
    player: Object.fromEntries(SEASON_STATS.map((k) => [k, bestOf(P, k, pWho)])),
    rookie: Object.fromEntries(SEASON_STATS.map((k) => [k, bestOf(R, k, pWho)])),
    team: Object.fromEntries(TEAM_STATS.map((k) => [k, bestOf(T, k, tWho)])),
  };
  return { v: 1, through, stats: SEASON_STATS, careerStats: CAREER_STATS, teamStats: TEAM_STATS, players, best };
}
