/**
 * "Last night" means the night before today (0.322.1; the user, 12/12, of "Shai Gilgeous-Alexander: 25+ points for the
 * 20th time this season" under Last night: "this did not happen last night"; Oklahoma City last played 12/10, and the
 * only game of 12/11 was the Cup Championship, which the season's store leaves out).
 *
 * Most of the detectors that feed "Last night" take yesterday's date. Two took "the latest night in the store" (the
 * counts with a rank in boards.js, the quarter marks in gaps.js), which is the same thing only on the morning after a
 * night with games. This is the one rule for every detector, old or new: a line dated before yesterday is not last
 * night's. A line with no date cannot be judged and stays; `undated` counts them for the build log.
 */
export const dayBefore = (today) => new Date(Date.parse(`${today}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

/** lines: [{ date?: "YYYY-MM-DD", … }] · today: "YYYY-MM-DD" -> { keep, old, undated } */
export function lastNightOnly(lines, today) {
  const y = dayBefore(today), keep = [], old = [];
  let undated = 0;
  for (const l of lines || []) {
    const d = l && typeof l.date === "string" ? l.date.slice(0, 10) : "";
    if (!d) { undated++; keep.push(l); } else if (d >= y) keep.push(l); else old.push(l);
  }
  return { keep, old, undated };
}
