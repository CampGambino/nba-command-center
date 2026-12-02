/**
 * Wire-to-wire wins (0.208.17; the user, 12/2: "start on the bigger builds", the Screwball list's "wire-to-wire wins with
 * the season count"). From Game Flow's lead table (docs/data/flowstats.json leadTable: `wire`, `wireGames`; a team that
 * scored first and was never behind or level again):
 *
 *   last night:  "BOS led wire to wire in its 121-98 win at DAL: its 3rd wire-to-wire win this season (most: OKC, 6)"
 *   tonight:     "OKC has 6 wire-to-wire wins this season, the most in the NBA (next: SAS, 4)"
 *
 * WIRE (my numbers): tonight's line for the league leader with 4+ and a lead of 2+ over the next team.
 */
export const WIRE = { leaderMin: 4, gap: 2 };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/** flow: flowstats.json · since: last night's date ("YYYY-MM-DD") · teams: Set of tonight's teams -> { lastNight, tonight } */
export function wireLines({ flow, since, teams = new Set() }) {
  const T = (flow?.leadTable || []).filter((t) => t.wireGames);
  if (!T.length) return { lastNight: [], tonight: [] };
  const sorted = [...T].sort((a, b) => b.wire - a.wire || a.tri.localeCompare(b.tri));
  const top = sorted[0], tied = sorted.filter((t) => t.wire === top.wire);
  const lead = tied.length === 1 ? `most: ${top.tri}, ${top.wire}` : `most: ${tied.map((t) => t.tri).join(", ")}, ${top.wire}`;
  const lastNight = [];
  for (const t of T) for (const g of t.wireGames.filter((x) => x.d === since)) {
    const n = t.wireGames.filter((x) => x.d <= g.d).length, best = t.wire === top.wire;
    lastNight.push({ kind: "team", team: t.tri, key: `wire|${t.tri}|${g.d}`, date: g.d,
      text: `${t.tri} led wire to wire in its ${g.score} win ${g.home ? "over" : "at"} ${g.opp}: its ${ord(n)} wire-to-wire win this season (${best ? (tied.length === 1 ? "the most in the NBA" : `tied for the most in the NBA with ${tied.filter((x) => x !== t).map((x) => x.tri).join(", ")}`) : lead})`,
      score: Math.round((2.8 + (best ? 0.6 : 0) + Math.min(0.4, n / 15)) * 100) / 100 });
  }
  const tonight = [];
  const next = sorted.find((t) => t.wire < top.wire);
  if (tied.length === 1 && top.wire >= WIRE.leaderMin && (!next || top.wire - next.wire >= WIRE.gap) && teams.has(top.tri))
    tonight.push({ kind: "team", team: top.tri, key: `wire|lead|${top.tri}`, standing: true,
      text: `${top.tri} has ${top.wire} wire-to-wire wins this season, the most in the NBA${next ? ` (next: ${sorted.filter((t) => t.wire === next.wire).map((t) => t.tri).join(", ")}, ${next.wire})` : ""}`,
      score: Math.round((3.0 + Math.min(0.6, (top.wire - (next?.wire || 0)) / 5)) * 100) / 100 });
  return { lastNight, tonight };
}
