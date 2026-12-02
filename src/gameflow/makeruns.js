/**
 * Consecutive made shots across games, for NBA Live (0.217.0; the user, 12/2, asked whether NBA Live should card them:
 * "maybe if it's significant based on previous data").
 *
 * The data is flowstats.json `shots` (src/gameflow/stats.js, 0.75): every player's active run of made field goals, threes
 * and free throws through his last game, and this season's longest runs of each. The play-by-play is this season's only,
 * so "previous data" here is this season: a run is significant when it reaches the season's three longest.
 *
 *   makeRunWatch(shots, teams) -> [{ id, name, team, kind: "fg" | "fg3" | "ft", n, from, bar, top: { n, name } }]
 *     the active runs of tonight's players that a perfect night could carry to `bar` (the season's third-longest, others'
 *     runs only): n + REACH[kind] >= bar. The bridge adds tonight's makes while he hasn't missed, and cards the run when
 *     it reaches the bar, ties the longest, and passes it.
 *
 * FLOOR and REACH are Claude's numbers.
 */
export const KINDS = { fg: "field goals", fg3: "threes", ft: "free throws" };
export const FLOOR = { fg: 9, fg3: 6, ft: 25 };   // a "third-longest" below these is not a card (early in a season the list is short)
export const REACH = { fg: 8, fg3: 5, ft: 12 };   // the most a perfect night is taken to add
export function makeRunWatch(shots, teams = null) {
  const out = [];
  if (!shots?.players || !shots.best) return out;
  for (const [id, p] of Object.entries(shots.players)) {
    if (teams && !teams.has(p.team)) continue;
    for (const kind of Object.keys(KINDS)) {
      const n = p[kind] || 0, from = p[`${kind}From`] || null;
      const others = (shots.best[kind] || []).filter((x) => !(x.name === p.name && x.from === from)).sort((a, b) => b.n - a.n);
      if (!others.length) continue;
      const bar = Math.max(FLOOR[kind], (others[2] || others[others.length - 1]).n);
      if (n + REACH[kind] < bar) continue;
      out.push({ id: String(id), name: p.name, team: p.team, kind, n, from, bar, top: { n: others[0].n, name: others[0].name } });
    }
  }
  return out;
}
