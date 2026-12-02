/**
 * Hustle leaders (0.208.19; the coverage list's "Hustle stats", a table that fed no line). From docs/data/lineups.json
 * `hustle` (NBA.com's hustle box scores, season totals): a league leader by a wide margin, for tonight's teams.
 *   "Dyson Daniels has 115 deflections this season, the most in the NBA (next: Matisse Thybulle, 90)"
 * HUSTLE (my numbers): the leader has 1.25 times the next player's total and leads by 2 or more (10% of his total when
 * that is more).
 */
export const HUSTLE = { ratio: 1.25, gap: 2, share: 0.1 };
const STATS = [["deflections", "deflections"], ["charges", "charges drawn"], ["looseBalls", "loose balls recovered"], ["contested", "shots contested"], ["boxOuts", "box outs"], ["screenAst", "screen assists"]];
export function hustleLines({ lineups, teams = new Set(), nameOf = (id, n) => n }) {
  const C = lineups?.cols?.hustle || [], ix = Object.fromEntries(C.map((c, i) => [c, i])), P = lineups?.players || {};
  const val = (v, k) => (k === "contested" ? (v[ix.contested2] || 0) + (v[ix.contested3] || 0) : v[ix[k]] || 0);
  const out = [];
  for (const [k, word] of STATS) {
    if (k !== "contested" && ix[k] == null) continue;
    const L = Object.entries(lineups?.hustle || {}).map(([p, v]) => ({ p, n: val(v, k) })).sort((a, b) => b.n - a.n);
    const [a, b] = L;
    if (!a || !b || a.n < HUSTLE.ratio * b.n || a.n - b.n < Math.max(HUSTLE.gap, Math.ceil(HUSTLE.share * a.n))) continue;
    const [name, team, espnId] = P[a.p] || [];
    if (!teams.has(team)) continue;
    const nb = P[b.p] || [], tiedNext = L.filter((x) => x.n === b.n).length > 1;
    out.push({ kind: "board", team, player: nameOf(espnId, name), key: `hustle|${k}|${espnId || a.p}`, score: Math.round((2.9 + Math.min(0.6, (a.n / b.n - 1))) * 100) / 100,
      text: `${nameOf(espnId, name)} has ${a.n} ${word} this season, the most in the NBA (next: ${tiedNext ? `${L.filter((x) => x.n === b.n).length} players` : nameOf(nb[2], nb[0])}, ${b.n})` });
  }
  return out;
}
