/**
 * A second source for a pass read from a notes layout nobody has hand-checked (0.370.164).
 *
 * The user, 1/1/27, of "LeBron James: 1 steal from passing Gary Payton (No. 5) in NBA history (not confirmed)": "how do we fix
 * these two?". The line was unconfirmed for one reason: Philadelphia's notes layout is not one of the six hand-checked ones,
 * and on an unchecked layout only a round number ESPN confirms was publishable, because a pass also rests on the other
 * player's total as the parser read it. THE RULE: such a pass is confirmed when (1) ESPN confirms his own total, (2) the
 * list is an NBA career list with no subset in its name, (3) the player he would pass is on the site's own all-time list
 * for that stat (src/data/career-leaders-<date>.json, the lists the user sent 11/12/26) with exactly the total the notes
 * print, and (4) that player is not on a current roster (by his name as written: a son with the same name and "II" or
 * "Jr." is another player), so his total cannot have moved since the list was made. Two
 * sources then agree on every number in the sentence. Anything else stays unconfirmed as before.
 *
 *   i: a watch item ({ kind, scope, qualifier, tracking, stat, target, passing: { player } })
 *   leaders: { asOf, lists: { stl: [[name, total], …], … } }   isActive: (name) => is he on a current roster
 * Returns null, or { name, total, asOf } of the row that confirms it.
 */
import { sameName } from "../notes/names.js";

/** A name as written, folded only for case, accents and punctuation: "Gary Payton" is not "Gary Payton II" (his son plays now). */
export const exactName = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

export function passSecond(i, leaders, isActive = null) {
  if (!i || i.kind !== "pass" || i.scope !== "nba" || i.qualifier || !leaders?.lists) return null;
  if (!(i.tracking === "confirmed" || i.tracking === "corrected")) return null;
  const list = leaders.lists[i.stat], who = i.passing?.player;
  if (!Array.isArray(list) || !who || !Number.isFinite(i.target)) return null;
  const row = list.find((r) => sameName(r[0], who));
  if (!row || row[1] !== i.target - 1) return null;
  if (isActive && isActive(row[0])) return null;
  return { name: row[0], total: row[1], asOf: leaders.asOf ?? null };
}
