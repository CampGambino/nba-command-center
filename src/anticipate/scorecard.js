/**
 * The weekly news scorecard (0.255.0; the user, 12/5: "Start with … 6" — the news check's found rate as the weekly measure
 * of what matters). From the morning buzz check's files (history/buzz/<date>.json, the 8:13 AM scheduled task): each claim
 * the night's coverage made, with `ours` — "found" (a line or table on the site said it, before the game or after, or an NBA
 * Live card fires for it), "missed" (our data holds it and nothing said it; `cut` is the check that would), "ordinary"
 * (0.370.123: our data holds it and a rule left it unsaid on purpose, its own count calling it what a team with that record
 * usually shows; counted apart and not in the rate) or "n/a".
 *
 * scorecard(files) -> { weeks: [{ from, to, nights, found, missed, ordinary, na, rate }] newest first, misses: [{ date, claim, cut }]
 *   (the newest week's), total: { found, missed, rate } }. Weeks run Monday to Sunday (the night of the games).
 * Pure: no I/O.
 */
const monday = (d) => { const t = new Date(`${d}T12:00:00Z`), w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };
const plus = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const rate = (f, m) => (f + m ? Math.round((1000 * f) / (f + m)) / 10 : null);

export function scorecard(files = []) {
  const weeks = new Map(), all = { found: 0, missed: 0, ordinary: 0 };
  for (const b of files) {
    if (!b?.date || !Array.isArray(b.items)) continue;
    const k = monday(b.date), W = weeks.get(k) || { from: k, to: plus(k, 6), nights: 0, found: 0, missed: 0, ordinary: 0, na: 0, misses: [] };
    W.nights++;
    for (const i of b.items) {
      if (i.ours === "found") { W.found++; all.found++; }
      else if (i.ours === "missed") { W.missed++; all.missed++; W.misses.push({ date: b.date, claim: i.claim, cut: i.cut || null }); }
      else if (i.ours === "ordinary") { W.ordinary++; all.ordinary++; }
      else W.na++;
    }
    weeks.set(k, W);
  }
  const list = [...weeks.values()].sort((a, b) => b.from.localeCompare(a.from)).map((W) => ({ ...W, rate: rate(W.found, W.missed) }));
  return { weeks: list.map(({ misses, ...w }) => w), misses: list[0]?.misses || [], total: { ...all, rate: rate(all.found, all.missed) } };
}
