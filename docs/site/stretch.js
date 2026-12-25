// 0.370.116: every player's clutch time (or 4th quarters) against his own rate in the rest of his minutes, for the Clutch
// page's table. The test is the build's own (src/situations/stretchodd.js, 0.200.0: what he would have in the stretch at
// his rate outside it, pulled toward the league's by ODD.prior minutes, times the league's own shift between the stretch
// and the rest, and the chance of what he has: Poisson for counts, points in units of a basket and free throw attempts in
// pairs; binomial for a percentage on his attempts). The build keeps only the rows rare enough for a line (the file's
// `odd`); this works the same sums for every player and stat, so a table can say how clear each row is. Its tails, floors
// and bars are imported from the build's file, and a test holds the two together on the published files: every row of
// `odd` comes out here with the same chance, and nobody else passes the build's bars.
import { ODD, poisLE, binLE } from "../lib/situations/stretchodd.js";

export const COUNT = { pts: 2.2, reb: 1, ast: 1, stl: 1, blk: 1, fg3m: 1, fta: 2, tov: 1 };   // the unit each count is tested in
export const RATE = { fgm: "fga", fg3m: "fg3a", ftm: "fta" };                                   // makes: tries

/**
 * players: clutch-players / q4-players rows, each with `season`; mode "clutch" | "q4".
 * -> { floorMin, bar, rows: Map(id -> { judged, why, counts: { k: { x, mu, gap, chance, matters } }, rates: { mk: { m, a, r, chance } } }) }
 *   judged   he has the minutes for it (ODD.restMin outside the stretch, ODD.ofMedian of the median minutes inside it)
 *   mu       what his rate outside gives in his minutes in the stretch · gap = x - mu
 *   chance   one side, as the build has it · matters: the gap is the build's "gap that matters" (3+ and 40% of mu)
 */
export function stretchRows(players = [], mode = "q4") {
  const restOf = (p) => (p.season ? Object.fromEntries(Object.keys(p.season).map((k) => [k, Math.max(0, p.season[k] - (p[k] || 0))])) : null);
  const tot = (f) => players.reduce((a, p) => { const R = restOf(p); return R ? a + f(p, R) : a; }, 0);
  const lgMin = tot((p) => p.min || 0), lgRestMin = tot((p, R) => R.min), rows = new Map(), bar = mode === "clutch" ? ODD.pClutch : ODD.p;
  if (!lgMin || !lgRestMin) return { floorMin: 0, bar, rows };
  const lg = Object.fromEntries(Object.keys(COUNT).map((k) => { const a = tot((p) => p[k] || 0) / lgMin, b = tot((p, R) => R[k]) / lgRestMin; return [k, { rest: b, shift: b > 0 ? a / b : 1 }]; }));
  const mins = players.filter((p) => p.gp >= 2 && p.min > 0).map((p) => p.min).sort((a, b) => a - b), floorMin = mins.length ? ODD.ofMedian * mins[Math.floor(mins.length / 2)] : 0;
  for (const p of players) {
    const R = restOf(p), row = { judged: false, why: "", counts: {}, rates: {} };
    rows.set(p.id, row);
    if (!R || !(p.min > 0)) { row.why = "no minutes outside it on file"; continue; }
    if (R.min < ODD.restMin) { row.why = `under ${ODD.restMin} minutes outside it`; continue; }
    if (p.min < floorMin) { row.why = `under ${floorMin.toFixed(1)} minutes in it`; continue; }
    row.judged = true;
    for (const [k, u] of Object.entries(COUNT)) {
      const mu = ((R[k] + ODD.prior * lg[k].rest) / (R.min + ODD.prior)) * lg[k].shift * p.min, x = Math.round(p[k] || 0);
      const xu = Math.round(x / u), mu_ = mu / u, low = poisLE(xu, mu_), high = xu > 0 ? 1 - poisLE(xu - 1, mu_) : 1;
      row.counts[k] = { x, mu, gap: x - mu, chance: Math.min(low, high), matters: !(Math.abs(x - mu) < Math.max(3, 0.4 * mu)) };
    }
    for (const [mk, ak] of Object.entries(RATE)) {
      if ((p[ak] || 0) < ODD.att || (R[ak] || 0) < 3 * ODD.att) continue;
      const r = R[mk] / R[ak];
      if (!(r > 0 && r < 1)) continue;
      const low = binLE(p[mk], p[ak], r), high = p[mk] > 0 ? 1 - binLE(p[mk] - 1, p[ak], r) : 1;
      row.rates[mk] = { m: p[mk], a: p[ak], r, chance: Math.min(low, high) };
    }
  }
  return { floorMin, bar, rows };
}

/**
 * The chance that a row would be marked by luck alone: under its own "nothing different" case (a Poisson count around mu,
 * or his makes on his attempts at his rate outside), how often the chance lands at T or under on either side, with the
 * build's gap that matters for a count. Added over a table's rows it is how many marks the test itself expects from chance.
 * It is the test's own arithmetic, not a shuffle of games: the files carry totals, not each game's stretch.
 */
export function markOdds(c, kind, stat, T) {
  if (!c) return 0;
  let total = 0, cdfPrev = 0;
  if (kind === "count") {
    const u = COUNT[stat], mu_ = c.mu / u, top = Math.ceil(mu_ + 12 * Math.sqrt(mu_) + 12);
    let pm = Math.exp(-mu_);
    for (let xu = 0; xu <= top; xu++) {
      if (xu > 0) pm *= mu_ / xu;
      const low = Math.min(1, cdfPrev + pm), high = xu > 0 ? 1 - cdfPrev : 1, x = xu * u;
      if (Math.min(low, high) <= T && !(Math.abs(x - c.mu) < Math.max(3, 0.4 * c.mu))) total += pm;
      cdfPrev = low;
    }
    return Math.min(1, total);
  }
  const n = c.a, p = c.r;
  let pm = Math.pow(1 - p, n);
  for (let k = 0; k <= n; k++) {
    if (k > 0) pm *= ((n - k + 1) / k) * (p / (1 - p));
    const low = Math.min(1, cdfPrev + pm), high = k > 0 ? 1 - cdfPrev : 1;
    if (Math.min(low, high) <= T) total += pm;
    cdfPrev = low;
  }
  return Math.min(1, total);
}
