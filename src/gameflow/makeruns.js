/**
 * Consecutive made shots across games, for NBA Live (0.217.0; the user, 12/2, asked whether NBA Live should card them:
 * "maybe if it's significant based on previous data").
 *
 * The data is flowstats.json `shots` (src/gameflow/stats.js, 0.75): every player's active run of made field goals, threes
 * and free throws through his last game, and this season's longest runs of each. The play-by-play is this season's only,
 * so "previous data" here is this season.
 *
 * 0.296.0 (the user, 12/8, of Nickeil Alexander-Walker's 36 free throws in a row, carded as one of the season's three
 * longest with Stephen Curry's 51 well ahead: "does one of the three longest streaks take into consideration the distance
 * between streaks 1 2 and 3? ... if the first two are 60 and 55, then 36 isn't really notable other than it is the 3rd
 * longest"). It didn't: the bar was the season's third-longest run, however far behind the longest. The bar is now NEAR
 * makes from the longest (5 free throws; 2 field goals or threes, whose longest runs are 13 and 9), never under FLOOR.
 *
 *   makeRunWatch(shots, teams) -> [{ id, name, team, kind: "fg" | "fg3" | "ft", n, from, bar, top: { n, name } }]
 *     the active runs of tonight's players that a perfect night could carry to `bar` (NEAR[kind] short of the longest
 *     run by anyone else): n + REACH[kind] >= bar. The bridge adds tonight's makes while he hasn't missed, and cards the
 *     run when it reaches the bar, ties the longest, passes it, and when a miss ends it.
 *
 * FLOOR, REACH and NEAR are Claude's numbers.
 */
export const KINDS = { fg: "field goals", fg3: "threes", ft: "free throws" };
export const FLOOR = { fg: 9, fg3: 6, ft: 25 };   // a "third-longest" below these is not a card (early in a season the list is short)
export const REACH = { fg: 8, fg3: 5, ft: 12 };   // the most a perfect night is taken to add
export const NEAR = { fg: 2, fg3: 2, ft: 5 };      // 0.296.0: how close to the season's longest a run is a card
export function makeRunWatch(shots, teams = null) {
  const out = [];
  if (!shots?.players || !shots.best) return out;
  for (const [id, p] of Object.entries(shots.players)) {
    if (teams && !teams.has(p.team)) continue;
    for (const kind of Object.keys(KINDS)) {
      const n = p[kind] || 0, from = p[`${kind}From`] || null;
      const others = (shots.best[kind] || []).filter((x) => !(x.name === p.name && x.from === from)).sort((a, b) => b.n - a.n);
      if (!others.length) continue;
      const bar = Math.max(FLOOR[kind], others[0].n - NEAR[kind]);
      if (n + REACH[kind] < bar) continue;
      out.push({ id: String(id), name: p.name, team: p.team, kind, n, from, bar, top: { n: others[0].n, name: others[0].name } });
    }
  }
  return out;
}
