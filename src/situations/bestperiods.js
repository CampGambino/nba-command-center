/**
 * Last night's quarter or half among the season's best (0.208.19; the coverage list's "Best quarters and halves, this
 * season": a player's best quarter or half reached the ranked list only through NBA Live's live cards). From Game Flow's
 * season lists (docs/data/flowstats.json `quarters`, `halves`: the 30 best, with dates).
 *   "Brice Sensabaugh scored 25 in the 4th quarter vs LAC: the most points in a quarter this season"
 * BEST (my number): the season's top 3 (ties included).
 */
export const BEST = { top: 3 };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
export function bestPeriodLines({ flow, since, nameOf = (id, n) => n }) {
  const out = [];
  for (const [list, unit, part] of [[flow?.quarters, "quarter", (x) => `the ${ord(x.q > 4 ? x.q - 4 : x.q)}${x.q > 4 ? " overtime" : " quarter"}`], [flow?.halves, "half", (x) => `the ${x.h === 1 ? "first" : "second"} half`]]) {
    for (const x of (list || []).filter((y) => y.date === since)) {
      const above = list.filter((y) => y.pts > x.pts).length, same = list.filter((y) => y.pts === x.pts).length;
      if (above + 1 > BEST.top) continue;
      const where = above === 0 ? (same > 1 ? `tied for the most points in a ${unit} this season` : `the most points in a ${unit} this season`) : `${same > 1 ? "tied for " : ""}the ${ord(above + 1)}-most points in a ${unit} this season`;
      out.push({ kind: "qtr", team: x.team, player: nameOf(x.id, x.name), key: `pmark|${unit}|${x.id}|${x.date}`, date: x.date,
        text: `${nameOf(x.id, x.name)} scored ${x.pts} in ${part(x)} vs ${x.opp}: ${where}`, score: Math.round((3.4 - 0.3 * above) * 100) / 100 });
    }
  }
  return out;
}
