/**
 * Last night's quarter or half among the season's best (0.208.19; the coverage list's "Best quarters and halves, this
 * season": a player's best quarter or half reached the ranked list only through NBA Live's live cards). From Game Flow's
 * season lists (docs/data/flowstats.json `quarters`, `halves`: the 30 best, with dates).
 *   "Brice Sensabaugh scored 25 in the 4th quarter vs LAC: the most points in a quarter this season"
 * BEST (my number): the season's top 3 (ties included).
 *
 * 0.361.0 (the user, 12/17, of a post, "Most points scored in the first quarter in the play-by-play era (since 1996-97):
 * Kevin Love 34, Bam Adebayo 31, Luka Doncic 31 (tonight)": "are we tracking this type of information"; the list was in the
 * repo and only its count of 20-point quarters was used; of saying it for a quarter of 25 or more: "I think top five is
 * better than threshold of 25 points"). A quarter's place among every quarter since 1996-97 (src/data/big-quarters.json,
 * every regular-season quarter of 20+ points through last season, with this season's on top) is said when it is in the top
 * BEST.since: among quarters of its own number (1st quarters), and among all quarters. A quarter in that top five is a
 * line even when it is not among the season's three best. Overtime is not in the list.
 *   "Luka Dončić scored 31 in the 1st quarter vs MIN: the most points in a quarter this season; tied for the 2nd-most in a
 *    1st quarter since 1996-97, with Bam Adebayo (the most: Kevin Love, 34 in 2016); tied for the 5th-most in any quarter"
 */
export const BEST = { top: 3, since: 5 };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const andNames = (a) => (a.length <= 2 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
/** Every quarter of 20+ since the file's first season, this season's among them: [{ pts, q, name, date, opp, own }]. */
export function quartersSince(big, flow, nameOf = (id, n) => n) {
  if (!big?.q || !big.players) return null;
  const old = big.q.map((r) => ({ pts: r[5], q: r[4], name: big.players[r[1]]?.[0] || "", date: r[0], opp: r[3] }));
  const now = (flow?.quarters || []).filter((y) => y.q >= 1 && y.q <= 4 && y.date > big.last).map((y) => ({ pts: y.pts, q: y.q, name: nameOf(y.id, y.name), date: y.date, opp: y.opp, id: y.id }));
  return { since: big.since, rows: [...old, ...now] };
}
/**
 * 0.365.0: the lists the live quarter card needs (bridge v90), through last season: every quarter at or above the fifth-best
 * of its quarter number, and of any quarter. -> { since, through, q: { 1: [[pts, name, date, opp]], … 4 }, any: [...] } or
 * null. This season's quarters are added on the card from the season's own list.
 */
export function quarterTop(big, keep = BEST.since) {
  if (!big?.q || !big.players) return null;
  const rows = big.q.map((r) => [r[5], big.players[r[1]]?.[0] || "", r[0], r[3], r[4]]).sort((a, b) => b[0] - a[0] || (a[2] < b[2] ? -1 : 1));
  const cut = (list) => { const floor = list[Math.min(keep, list.length) - 1]?.[0] ?? 0; return list.filter((r) => r[0] >= floor).map((r) => r.slice(0, 4)); };
  return { since: big.since, through: big.through || null, q: Object.fromEntries([1, 2, 3, 4].map((k) => [k, cut(rows.filter((r) => r[4] === k))])), any: cut(rows) };
}
export function bestPeriodLines({ flow, since, nameOf = (id, n) => n, big = null }) {
  const out = [], H = quartersSince(big, flow, nameOf);
  // 0.361.0: where a quarter stands since 1996-97, for its own quarter number and for any quarter
  const sinceOf = (x) => {
    if (!H || !(x.q >= 1 && x.q <= 4)) return null;
    const mine = (y) => y.date === x.date && String(y.id) === String(x.id) && y.q === x.q;
    const place = (rows) => { const others = rows.filter((y) => !mine(y)), above = others.filter((y) => y.pts > x.pts), tied = others.filter((y) => y.pts === x.pts), top = [...others].sort((a, b) => b.pts - a.pts || (a.date < b.date ? -1 : 1))[0];
      return { r: above.length + 1, tied, top, rows: [...others, { pts: x.pts, q: x.q, name: nameOf(x.id, x.name), date: x.date, opp: x.opp }].sort((a, b) => b.pts - a.pts || (a.date < b.date ? -1 : 1)) }; };
    const own = place(H.rows.filter((y) => y.q === x.q)), any = place(H.rows);
    if (own.r > BEST.since && any.r > BEST.since) return null;
    const say = (P, what) => `${P.tied.length ? "tied for " : ""}${P.r === 1 ? "the most" : `the ${ord(P.r)}-most`} in ${what}`;
    const who = (P) => (P.tied.length ? `, with ${andNames(P.tied.slice(0, 3).map((y) => y.name))}${P.tied.length > 3 ? ` and ${P.tied.length - 3} more` : ""}` : "") + (P.r > 1 && P.top ? ` (the most: ${P.top.name}, ${P.top.pts} in ${P.top.date.slice(0, 4)})` : "");
    const qn = `${ord(x.q)} quarter`, parts = [];
    if (own.r <= BEST.since) parts.push(`${say(own, `a ${qn} since ${H.since}`)}${who(own)}`);
    if (any.r <= BEST.since) parts.push(`${say(any, own.r <= BEST.since ? "any quarter" : `a quarter since ${H.since}`)}${own.r <= BEST.since ? "" : who(any)}`);
    const P = own.r <= BEST.since ? own : any, best = Math.min(own.r, any.r);
    const cut = P.rows.filter((y, i) => i < 5 || y.pts >= x.pts);
    return { text: parts.join("; "), best, table: { title: `Most points in ${own.r <= BEST.since ? `a ${qn}` : "a quarter"}, since ${H.since}`, cols: ["Player", "PTS", "Date", "Opp"],
      rows: cut.map((y) => [y.name, y.pts, `${+y.date.slice(5, 7)}/${+y.date.slice(8, 10)}/${y.date.slice(0, 4)}`, y.opp || ""]) } };
  };
  for (const [list, unit, part] of [[flow?.quarters, "quarter", (x) => `the ${ord(x.q > 4 ? x.q - 4 : x.q)}${x.q > 4 ? " overtime" : " quarter"}`], [flow?.halves, "half", (x) => `the ${x.h === 1 ? "first" : "second"} half`]]) {
    for (const x of (list || []).filter((y) => y.date === since)) {
      const above = list.filter((y) => y.pts > x.pts).length, same = list.filter((y) => y.pts === x.pts).length;
      const era = unit === "quarter" ? sinceOf(x) : null;
      if (above + 1 > BEST.top && !era) continue;
      const season = above + 1 > BEST.top ? "" : above === 0 ? (same > 1 ? `tied for the most points in a ${unit} this season` : `the most points in a ${unit} this season`) : `${same > 1 ? "tied for " : ""}the ${ord(above + 1)}-most points in a ${unit} this season`;
      const where = era ? (season ? `${season}; ${era.text}` : era.text.replace(/^(tied for )?(the (?:\d+\w\w-)?most) in /, "$1$2 points in ")) : season;
      out.push({ kind: "qtr", team: x.team, player: nameOf(x.id, x.name), key: `pmark|${unit}|${x.id}|${x.date}`, date: x.date,
        text: `${nameOf(x.id, x.name)} scored ${x.pts} in ${part(x)} vs ${x.opp}: ${where}`,
        score: Math.round(Math.max(above + 1 > BEST.top ? 0 : 3.4 - 0.3 * above, era ? (era.best === 1 ? 4.5 : era.best <= 3 ? 4.2 : 4.0) : 0) * 100) / 100, ...(era ? { table: era.table } : {}) });
    }
  }
  return out;
}
