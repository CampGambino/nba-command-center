/**
 * What matters in a table (0.201.0). Pure, browser-safe; the pages' "Stands out" boxes, their league lines and the cells they
 * color all come from here, so every table weighs players and lineups the same way.
 *
 * The user, 11/30: "We need to do a better job of highlighting what matters from each table, and get a formula that doesn't
 * treat every player equally since i assume it's all based on standard deviation. sometimes I don't even know where to look at
 * in a table or what is different without a league average mark."
 *
 *   leagueMark   the league's line for a stat: the average and the spread of per-game averages among regulars (20+ minutes a
 *                game by default), so a table can show the league's number beside each row's
 *   stake        how much a change matters: its size in units of the league's spread for that stat, times his share of a game
 *                (minutes / 30, at most 1). A bench man's +4 points in 12 minutes weighs less than a starter's +4 in 34, and a
 *                +4 in points weighs less than +4 in assists, because points spread wider across the league.
 *   tDiff        a difference of two averages over its own noise (Welch): how sure it is, for with/without and the like
 *   marginZ      a +/- over some minutes against the league's game-to-game spread of margins: how sure a lineup's number is
 *   marginSpread the league's spread of full-game margins per 48 minutes, from team-games
 */
export const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
export const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
export const REGULAR = 20;

/** { mean, spread, n, minMean } of per-game averages among players averaging `floor`+ minutes. items: [{ value, min }] */
export function leagueMark(items, floor = REGULAR) {
  const reg = items.filter((x) => Number.isFinite(x.value) && x.min >= floor);
  return { mean: mean(reg.map((x) => x.value)), spread: sd(reg.map((x) => x.value)), n: reg.length, minMean: mean(reg.map((x) => x.min)) };
}

/** Size in league spreads, times his share of a game. */
export function stake(gap, spread, min) {
  return spread > 0 && Number.isFinite(gap) ? (Math.abs(gap) / spread) * Math.min(1, Math.max(0, min || 0) / 30) : 0;
}

/** Welch's t of two samples' averages; each { m, s, n } (s may be null for n < 2: then `floor` stands in). */
export function tDiff(a, b, floor = 1) {
  if (!a?.n || !b?.n) return 0;
  const va = Math.max(a.s ?? floor, floor) ** 2 / a.n, vb = Math.max(b.s ?? floor, floor) ** 2 / b.n;
  return (a.m - b.m) / Math.sqrt(va + vb);
}

/** A +/- over `min` minutes in units of what chance gives over that long (sigma48: the spread of a 48-minute margin). */
export function marginZ(pm, min, sigma48) {
  return min > 0 && sigma48 > 0 ? pm / (sigma48 * Math.sqrt(min / 48)) : 0;
}

/** The spread of full-game margins (team-games): [pf - pa, ...] -> sigma per 48. */
export function marginSpread(margins) {
  return sd(margins) ?? 13;
}
