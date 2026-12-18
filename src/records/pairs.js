/**
 * Two teams' regular-season games before 2016-17, as far back as they can be trusted (0.88).
 *
 * The user, 11/16, on the team guides: "that information could make it easier to check past records and streaks
 * against opponents". 0.87 read the games; this hands them to the head-to-head lines, which had started in 2016-17.
 *
 *   pairHistory({ deep, official, series }, a, b) -> null | { games, from, whole, exact, by }
 *
 * games   [{ d, home, away, hs, as, type: 2, winner, neutral? }], oldest first, all before 2016-17
 * from    the first season the list covers ("1976-77")
 * whole   the list reaches the first season the two franchises could have met
 * exact   whole, and the count of these games (plus our results since) is the all-time record both guides, or one guide
 *         and the count, agree on: only then is "the longest in the series" said
 * by      whose games they are (one team's validated seasons: deepSeqs)
 */
import { seriesPair } from "./series.js";

const END = "2016-17";
// A printed score is trusted for a margin only if it could be a real one: the largest margin before 2021 was 68.
export const SANE = { low: 30, high: 200, margin: 68 };

export function pairHistory({ deep, official, series, bests = null }, a, b) {
  if (!deep?.seq || !official?.[a] || !official?.[b]) return null;
  const start = [official[a][0][0], official[b][0][0]].sort()[1];
  const side = [a, b].filter((t) => deep.seq[t] && deep.from?.[t] && deep.from[t] < END).sort((x, y) => (deep.from[x] < deep.from[y] ? -1 : 1))[0];
  if (!side) return null;
  const other = side === a ? b : a;
  const games = deep.seq[side].filter((g) => g.opp === other && g.pf !== g.pa).map((g) => {
    const home = g.h === false ? other : side, away = home === side ? other : side;
    const hs = home === side ? g.pf : g.pa, as = home === side ? g.pa : g.pf;
    return { d: g.d, home, away, hs, as, type: 2, winner: g.pf > g.pa ? side : other, ...(g.h == null ? { neutral: true } : {}) };
  }).sort((x, y) => (x.d < y.d ? -1 : 1));
  const whole = deep.from[side] <= start;
  const P = series ? seriesPair(series, a, b) : null;
  const exact = !!(whole && P && P.status === "confirmed" && (series.counted?.[a]?.[b] || []).some((c) => c.by === side && c.w === P.rec.overall.w && c.l === P.rec.overall.l));
  // 0.90: the largest win each way as a guide prints it (Phoenix, Philadelphia, Detroit), from either team's page.
  const pr = (t, o) => bests?.teams?.[t]?.[o]?.win || bests?.teams?.[o]?.[t]?.loss || null;
  const printed = pr(a, b) || pr(b, a) ? { [a]: pr(a, b), [b]: pr(b, a) } : null;
  return { games, from: whole ? start : deep.from[side], whole, exact, by: side, printed };
}

/** Streaks in a list of meetings, oldest first: [{ w, n, start, end }]. */
export function runsOf(list) {
  const out = [];
  for (const m of list) {
    const last = out[out.length - 1];
    if (last && last.w === m.winner) { last.n++; last.end = m.d; } else out.push({ w: m.winner, n: 1, start: m.d, end: m.d });
  }
  return out;
}

/** The largest margin of victory each team has in a list of meetings: { TRI: { m, d, hi, lo, home, also?: [{ d, hi, lo, home }] } } (also: the other games at that margin). */
export function margins(list) {
  const out = {};
  for (const g of list) {
    const m = Math.abs(g.hs - g.as), old = g.d < "2016-10-01";
    if (old && (Math.min(g.hs, g.as) < SANE.low || Math.max(g.hs, g.as) > SANE.high || m > SANE.margin)) continue;
    // 0.370.9 (the home page review of 12/17, finding 8: "the Hawks by 26 (113-87 on 12/30/78)" when they also beat Denver by
    // 26 on 1/19/92, 119-93): the first game at the largest margin, and every later one at it in `also`
    const one = { d: g.d, hi: Math.max(g.hs, g.as), lo: Math.min(g.hs, g.as), home: g.home };
    if (!out[g.winner] || m > out[g.winner].m) out[g.winner] = { m, ...one };
    else if (m === out[g.winner].m && g.d !== out[g.winner].d) (out[g.winner].also ??= []).push(one);
  }
  return out;
}

/**
 * The largest win each way, settled between the games and a guide's print (0.90). Where a guide prints one, it stands
 * unless a game since 2016-17 (our own results) beats it: an older game with a bigger margin than the guide's is more
 * likely a misprinted score than a record the team forgot. With no print, the games decide, if the series is whole.
 * Every game at the largest margin is told: the first as the mark, the others in `also` (0.370.9).
 */
export function bestMargins(list, printed, whole) {
  const all = margins(list), recent = margins(list.filter((g) => g.d >= "2016-10-01")), out = {};
  for (const t of new Set([...Object.keys(all), ...Object.keys(printed || {})])) {
    const p = printed?.[t];
    if (!p) { if (whole && all[t]) out[t] = { ...all[t], src: "games" }; continue; }
    if (recent[t] && recent[t].m > p.m) out[t] = { ...recent[t], src: "games" };
    else if (all[t] && all[t].m === p.m && all[t].d === p.d) out[t] = { ...all[t], src: "both" };
    else {
      // the guide's print stands; games on file at that same margin on other days are named with it (0.370.9)
      const same = all[t] && all[t].m === p.m ? [all[t], ...(all[t].also || [])].filter((g) => g.d !== p.d).map(({ d, hi, lo, home }) => ({ d, hi, lo, home })) : [];
      out[t] = { m: p.m, d: p.d, src: "guide", ...(same.length ? { also: same } : {}) };
    }
  }
  return out;
}

/** One pairing for the lookup table: the longest streak each way, the largest margin each way, the first game on file. */
export function pairSummary(list, a, b, printed = null, whole = true) {
  const reg = list.filter((m) => m.type === 2);
  if (!reg.length) return null;
  const runs = runsOf(reg), best = (t) => runs.filter((r) => r.w === t).sort((x, y) => y.n - x.n || (x.end < y.end ? 1 : -1))[0] || null;
  const mg = bestMargins(reg, printed, whole), cur = runs[runs.length - 1];
  return { games: reg.length, first: reg[0].d, streak: { [a]: best(a), [b]: best(b) }, margin: { [a]: mg[a] || null, [b]: mg[b] || null }, current: { w: cur.w, n: cur.n, since: cur.start } };
}
