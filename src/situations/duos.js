/**
 * The league's top passer-to-scorer pairs as lines (0.250.0; the user, 12/5, of Game Flow's assist network: "No need for
 * round number on assist network but the rest reads good"). From flowstats.json `duos` (src/gameflow/stats.js: every made
 * shot with its assist, from the Game Flow files):
 *   tonight:    the NBA's top pair, or one within 3 of it, on a team playing tonight
 *               "Stephon Castle to Victor Wembanyama: 59 assisted baskets this season, the most of any duo in the NBA (next:
 *                Nikola Jokic to Jamal Murray, 58)"
 *   last night: a pair that took the lead last night
 * 0.370.77 (the 12/21/26 review, finding 4: that line, 83 baskets, on a night Wembanyama was Out; "a duo line needs both players
 * able to play tonight"): the tonight line names both in `needs`, so the injury report's check (tonight.js) drops it when
 * either is Out or Doubtful, or has been traded.
 * NBA Live's card for a pair taking the lead during a game is the bridge's (v64).
 */
export const DUO = { within: 3, base: 2.9, top: 0.3, lastNight: 3.1 };
const pair = (d) => `${d.aName} to ${d.sName}`;

export function duoLines({ flow, since = null, teams = new Set() }) {
  const D = [...(flow?.duos || [])].sort((a, b) => b.n - a.n);
  const lastNight = [], tonight = [];
  if (D.length < 2) return { lastNight, tonight };
  const top = D[0].n, leaders = D.filter((d) => d.n === top);
  const next = D.find((d) => d.n < top);
  // last night: alone at the top now, and not before last night's game
  if (since && leaders.length === 1 && leaders[0].d === since) {
    const L = leaders[0], before = L.n - L.nd;
    const rivalBefore = Math.max(...D.slice(1).map((d) => d.n - (d.d === since ? d.nd : 0)));
    if (before <= rivalBefore) lastNight.push({ kind: "team", team: L.team, key: `duo|lead|${L.a}|${L.s}|${since}`, date: since,
      text: `${L.aName} assisted ${L.sName} ${L.nd} time${L.nd === 1 ? "" : "s"} last night, taking the lead among the NBA's passer-to-scorer duos: ${L.n} this season (next: ${pair(next)}, ${next.n})`,
      score: DUO.lastNight });
  }
  // tonight: the top pair or one within reach of it, on tonight's teams
  for (const d of D) {
    if (!teams.has(d.team) || d.n < top - DUO.within) continue;
    const isTop = d.n === top, others = leaders.filter((x) => x !== d);
    const where = isTop ? (others.length ? `tied with ${others.map(pair).join(", ")} for the most of any duo in the NBA` : `the most of any duo in the NBA${next ? ` (next: ${pair(next)}, ${next.n})` : ""}`)
      : `${top - d.n} behind ${leaders.map(pair).join(", ")} (${top}) for the most of any duo in the NBA`;
    tonight.push({ kind: "team", team: d.team, key: `duo|${d.a}|${d.s}`, standing: true, needs: [d.aName, d.sName],
      text: `${pair(d)}: ${d.n} assisted baskets this season, ${where}`, score: Math.round((DUO.base + (isTop ? DUO.top : 0)) * 100) / 100 });
  }
  return { lastNight, tonight };
}
