// Small wording helpers shared by the line builders (0.195.0; the audit, 11/29: "Reduce redundancy"). Before this, the same
// one-line helpers were written out in a dozen modules. Node only (the page copies in docs/lib keep their own).
import { TEAMS } from "./teams.js";

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 101st, 111th */
export const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
/** Where a rank sits among `of`, from the top or the bottom (0.255.0: edges.js and shotmatch.js each had this): "the most",
 *  "3rd most", "2nd fewest", "the fewest". */
export const placeWord = (rank, of) => (rank === 1 ? "the most" : rank === of ? "the fewest" : rank <= of / 2 ? `${ord(rank)} most` : `${ord(of - rank + 1)} fewest`);
/** "2026-11-29" → "11/29" */
export const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** "2026-11-29" → "11/29/26" */
export const mdy = (d) => `${md(d)}/${d.slice(2, 4)}`;
/** "MEM" → "Grizzlies" */
export const nick = (t) => TEAMS[t]?.nick || t;
/** "MEM" → "Grizzlies'", "UTA" → "Jazz's" */
export const poss = (t) => { const n = nick(t); return n.endsWith("s") ? `${n}'` : `${n}'s`; };
