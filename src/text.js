// Small wording helpers shared by the line builders (0.195.0; the audit, 11/29: "Reduce redundancy"). Before this, the same
// one-line helpers were written out in a dozen modules. Node only (the page copies in docs/lib keep their own).
import { TEAMS } from "./teams.js";

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 101st, 111th */
export const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
/** Where a rank sits among `of`, from the top or the bottom (0.255.0: edges.js and shotmatch.js each had this): "the most",
 *  "3rd most", "2nd fewest", "the fewest". */
export const placeWord = (rank, of) => (rank === 1 ? "the most" : rank === of ? "the fewest" : rank <= of / 2 ? `${ord(rank)} most` : `${ord(of - rank + 1)} fewest`);
/** A number's place among `vals` (one a team, his own included), from the top or the bottom, an equal number said as a
 *  tie (0.370.53): "the most", "tied for the most", "T-3rd most", "2nd fewest", "tied for the fewest". Untied, the words
 *  are placeWord's. */
export const placeAmong = (vals, v) => {
  const above = vals.filter((x) => x > v + 1e-9).length, below = vals.filter((x) => x < v - 1e-9).length, of = vals.length, tied = of - above - below > 1;
  const top = above + 1 <= of / 2 || !above, r = top ? above + 1 : below + 1, end = top ? "most" : "fewest";
  return r === 1 ? `${tied ? "tied for " : ""}the ${end}` : `${tied ? "T-" : ""}${ord(r)} ${end}`;
};
/** "2026-11-29" → "11/29" */
export const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** "2026-11-29" → "11/29/26" */
export const mdy = (d) => `${md(d)}/${d.slice(2, 4)}`;
/** "MEM" → "Grizzlies" */
/** "a 7-game run", "an 8-game run", "an 11-game run". */
export const an = (n) => (/^(?:8|11$|18$|1[18],|8\d)/.test(String(n)) ? "an" : "a");
export const nick = (t) => TEAMS[t]?.nick || t;
/** "MEM" → "Grizzlies'", "UTA" → "Jazz's" */
export const poss = (t) => { const n = nick(t); return n.endsWith("s") ? `${n}'` : `${n}'s`; };
