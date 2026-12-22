/**
 * Players against the top defenses, and 30-point games allowed (moved from NBA GameFlow, 11/13).
 * Pure and browser-safe: the "vs top teams" page imports a copy (docs/lib/situations/vsplayers.js).
 *
 * Input: the team files (docs/data/teams/<TRI>.json: { team, keys, names, games: [{ d, opp, home, pf, pa, pl: { id: [..keys] } }] }).
 * Only games a player played (minutes > 0) count. A traded player's games are combined; his team is the latest.
 *
 * GameFlow's rules, kept: "vs the rest" is the complement of the group (the two columns partition his games, so the gap is
 * like for like); shooting is makes over attempts across the games, never an average of percentages; a qualified player
 * averages 5+ points and has 3+ games on each side of the split (0.161.0; half his team's games too, until 0.370.15).
 */
// 0.161.0 (the user, 11/25: "this early in the season, three games is adequate"): three games on each side, up from two.
// "Brandon Miller has averaged 14.0 points in 2 games against the bottom 5 defenses … the 2nd-biggest drop in the NBA"
// was a highlighted line on two games.
export const POOL_MIN_PPG = 5, POOL_SHARE = 0.5, POOL_MIN_SIDE = 3, THIRTY = 30;
// 0.162.0 (the user, 11/25: "this early in the season, most teams haven't faced a top-five team that often. while 2 is an ok
// check, three seems ok right now. as the season progresses and the data pool grows, the minimum should shift proportionate
// to … the comparable games played by other players or teams on the minimum side"): the floor grows with the pool. The
// smaller side of the split (nearly always the games against the group) needs POOL_MIN_SIDE games, or POOL_SIDE_SHARE of
// what is typical there among those being compared (the median), whichever is more. In late November the typical player
// has faced a five-team group three or four times: the floor is 3. By April it is about fourteen: the floor is about 7.
export const POOL_SIDE_SHARE = 0.5;
export const median = (a) => { const v = [...a].sort((x, y) => x - y), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : 0; };
export const sideMin = (counts) => Math.max(POOL_MIN_SIDE, Math.ceil(POOL_SIDE_SHARE * median(counts)));
/** The floors for the two sides of a split, from everyone's counts on each: { vs, rest }. Only the smaller side's grows. */
export function sideFloors(vsCounts, restCounts) {
  const vsSmaller = median(vsCounts) <= median(restCounts);
  return { vs: vsSmaller ? sideMin(vsCounts) : POOL_MIN_SIDE, rest: vsSmaller ? POOL_MIN_SIDE : sideMin(restCounts) };
}

/** { id: { id, name, tri, games: [{ d, opp, home, pts, fgm, fga, fg3m, fg3a, min }] } } and { tri: team games played }. */
export function playerGames(teamFiles) {
  const players = {}, teamGp = {};
  for (const [tri, f] of Object.entries(teamFiles || {})) {
    const ix = Object.fromEntries((f.keys || []).map((k, i) => [k, i]));
    const games = (f.games || []).filter((g) => g.pf != null && g.pa != null);
    teamGp[tri] = games.length;
    for (const g of games) {
      for (const [id, row] of Object.entries(g.pl || {})) {
        if (!(row[ix.min] > 0) && !(g.z || []).includes(id)) continue;   // 0.145.0: z = in for a few seconds
        const p = (players[id] ??= { id, name: f.names?.[id] || id, tri, last: "", games: [] });
        if (g.d >= p.last) { p.last = g.d; p.tri = tri; p.name = f.names?.[id] || p.name; }
        p.games.push({ d: g.d, opp: g.opp, home: !!g.home, team: tri, pts: row[ix.pts] || 0, fgm: row[ix.fgm] || 0, fga: row[ix.fga] || 0, fg3m: row[ix.fg3m] || 0, fg3a: row[ix.fg3a] || 0, min: row[ix.min] || 0 });
      }
    }
  }
  for (const p of Object.values(players)) { p.games.sort((a, b) => a.d.localeCompare(b.d)); delete p.last; }
  return { players, teamGp };
}

const mean = (a) => (a.length ? a.reduce((s, g) => s + g.pts, 0) / a.length : null);
const shot = (a) => { let m = 0, t = 0; for (const g of a) { m += g.fgm; t += g.fga; } return { m, t, pct: t ? (100 * m) / t : null }; };

/** One player split against a set of opponents. */
export function splitRow(p, top) {
  const vs = p.games.filter((g) => top.has(g.opp)), rest = p.games.filter((g) => !top.has(g.opp));
  const mv = mean(vs), mr = mean(rest);
  const sv = shot(vs), sr = shot(rest);
  return { id: p.id, name: p.name, tri: p.tri, gp: p.games.length, avg: mean(p.games), fg: shot(p.games),
    vsGp: vs.length, vsAvg: mv, vsFg: sv, restGp: rest.length, restAvg: mr, restFg: sr,
    gap: mv != null && mr != null ? mv - mr : null, fgGap: sv.pct != null && sr.pct != null ? sv.pct - sr.pct : null };
}

/** Every qualified player against the top defenses, biggest drop first, with counts of who was left out and why. */
export function vsDefenses({ players, teamGp }, top) {
  const pool = [], low = [];
  let considered = 0, quiet = 0, thin = 0, oneSided = 0;
  for (const p of Object.values(players)) {
    considered++;
    const r = splitRow(p, top);
    if ((r.avg ?? 0) < POOL_MIN_PPG) { quiet++; low.push(r); continue; }
    // 0.370.15 (the home page review of 12/17, judgment call 4: Aaron Nesmith's "+7.8 … the 3rd-biggest rise in the NBA"
    // left out Brandon Ingram, +10.5 in 3 games against those defenses and 6 against the rest, for not having played
    // half his team's games, and did not say so; the user, 12/18: "I think 3 games on either side is fine"): the games
    // on each side are the floor. Half of his team's games (POOL_SHARE, GameFlow's rule) no longer is. `thin` stays in
    // the answer, always 0, for the page that reads it.
    r.need = 0;
    pool.push(r);
  }
  // 0.162.0: the floor on each side, set by what is typical among these players (see POOL_SIDE_SHARE)
  const floors = sideFloors(pool.map((r) => r.vsGp), pool.map((r) => r.restGp));
  const out = pool.filter((r) => (r.vsGp < floors.vs || r.restGp < floors.rest ? (oneSided++, false) : true));
  out.sort((a, b) => a.gap - b.gap || a.name.localeCompare(b.name));
  // 0.370.68 (the 12/21 audit, finding 11: Cedric Coward's "the 5th-biggest drop in the NBA" was 6th with Jose Alvarado,
  // 4.2 points a game, counted): the players the points floor keeps out who have the games on each side, for the words
  // of a place they would change (edges.js)
  const under = low.filter((r) => r.gap != null && r.vsGp >= floors.vs && r.restGp >= floors.rest);
  return { rows: out, under, minPpg: POOL_MIN_PPG, considered, quiet, thin, oneSided, minVs: floors.vs, minRest: floors.rest };
}

/**
 * 30-point games allowed: one is credited to a defense for every opposing player who reached 30 against it (two in one
 * game count twice). ratings: { tri: { games, drtg } } from ratings.js. -> { teams: [{ tri, allowed, gp, perGame, drtg, players, who }], games: [...] }
 */
export function thirtyAllowed({ players, teamGp }, ratings = {}) {
  const games = [];
  for (const p of Object.values(players)) for (const g of p.games) if (g.pts >= THIRTY) games.push({ id: p.id, name: p.name, team: g.team, pts: g.pts, against: g.opp, d: g.d, home: g.home });
  games.sort((a, b) => b.pts - a.pts || a.d.localeCompare(b.d));
  const tris = new Set([...Object.keys(teamGp), ...Object.keys(ratings), ...Object.values(players).flatMap((p) => p.games.map((g) => g.opp))]);
  const teams = [...tris].map((tri) => {
    const allowed = games.filter((g) => g.against === tri).length, gp = teamGp[tri] || ratings[tri]?.games || 0;
    // 0.78 (the user, 11/16: "if a player has scored 30 or more points more than once against the same team, please note
    // how many times"): who = [{ name, n, pts: [each game's points, by date] }], most often first.
    const mine = games.filter((g) => g.against === tri).sort((a, b) => a.d.localeCompare(b.d));
    const who = [...new Set(mine.map((g) => g.name))].map((name) => ({ name, n: mine.filter((g) => g.name === name).length, pts: mine.filter((g) => g.name === name).map((g) => g.pts) }))
      .sort((a, b) => b.n - a.n);
    return { tri, allowed, gp, perGame: gp ? allowed / gp : null, drtg: ratings[tri]?.drtg ?? null, players: who.map((w) => w.name), who };
  }).sort((a, b) => b.allowed - a.allowed || (b.perGame ?? 0) - (a.perGame ?? 0) || a.tri.localeCompare(b.tri));
  return { teams, games };
}
