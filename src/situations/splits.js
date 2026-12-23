/**
 * A star's recent 4th quarters (or clutch time) against his own before (0.185.0).
 *
 * The user, 11/28/26, with Kalshi's post "Jayson Tatum in the 4th Quarter of his last 6 games: 3.7 PPG, 24.0 FG% (6-25 FG),
 * 7.7 3PT% (1-13 3PT), 60.0 FT% (9-15 FT)": "were stats like this sliced up never checked? It's a good representation of
 * the type of ways to cut up data that is noteable, relevant, and I may not have mentioned to find but we have all the
 * data to be checking for this kind of dropoff for a star player."
 *
 * The data: every game's 4th-quarter and clutch-time player lines in the results store (row.q4, row.cp, from the
 * play-by-play; src/espn/pbp.js), and last season's totals (src/data/q4-history-<season>.json, tools/q4-history.mjs).
 *
 * For every scorer (SPLITS.ppg+ a game this season), for each stretch (the 4th quarter; clutch time) and each window of his
 * last N appearances in it (SPLITS.windows), the window is set against his own appearances in that stretch before it: this
 * season's earlier games and all of last season's. Three tests, each a chance figure:
 *   points    his points a stretch, against the earlier average, with the spread of his earlier games this season;
 *   shooting  his made shots, against what his earlier rate would give on the same attempts (a binomial tail);
 *   threes    the same from three.
 * The size decides (SPLITS: points, shooting or threes well off his own), and the strongest chance must be 1 in 10 or
 * less. One line a player, the window with the smallest chance; ranked by that chance and how much he scores.
 *
 *   splitLines({ rows, names, last, slate, teamOf }) -> [{ kind: "split", team, player, id, key, text, score, ... }]
 *   rows: the store's games; names: { espnId: name }; last: q4-history file or null; slate: tonight's games;
 *   teamOf(id, tri): his team now (a traded player's).
 */
// 0.185.0: a first cut that asked for chance-level rarity (1 in 50 after counting every window) found two lines and not
// Tatum's, whose six 4th quarters were a 1-in-14 run for a 40% shooter. The user's bar is what resonates, not what a
// statistician would call rare, so the size of the slide decides and the chance only keeps out plain noise: a slide in
// points a stretch (a quarter or more down, and 1.5+), in his shooting (12+ points of percentage on 15+ shots) or from
// three (15+ points on 10+ threes), with a chance of 1 in 10 or less for the strongest of them. Ranked, not cut further.
export const SPLITS = { bigPts: 0.4, bigFg: 0.15, big3: 0.2, sdFloor: 3, ppg: 12, rankPpg: 15, windows: [5, 6, 7, 8, 10], minBase: 8, minBaseFga: 20, minBase3a: 10, p: 0.1, drop: 0.75, dropPts: 1.5, rise: 1.4, risePts: 2.5, fgGap: 0.12, fgMin: 15, threeGap: 0.15, threeMin: 10, ownMin: 6, ownFew: 3, ownShare: 0.5, showPct: 5, showPts: 0.1, showMakes: 1.5 };   // ppg: 12 from 0.370.16 (the user, 12/18: "can drop 15 points a game to count as scorer to 12 points"; 15 before, Claude's), rankPpg: the rank's lift is still measured from 15; ownMin: 8 in 0.227.0 (mine); 6 from 0.238.0 (the 12/4 review, direction only); from 0.239.0 (the user: "can switch to this season") this season alone is the baseline
// 0.187.0 (the user, 11/28: "build it", of every quarter and each half per player; "same for teams"): every quarter, both
// halves and clutch time. "Short" is the word in "he didn't play in the 4th".
const Q = (n, ord) => ({ say: (k) => `in the ${ord} quarter of his last ${k} games`, base: `${ord} quarters`, minWinFga: 10, short: `the ${ord}`, has: `a ${ord} quarter`, quarter: true, n });
const STRETCH = {
  q1: Q(1, "1st"), q2: Q(2, "2nd"), q3: Q(3, "3rd"),
  q4: { ...Q(4, "4th"), minWinFga: 12 },
  h1: { say: (k) => `in the first half of his last ${k} games`, base: "first halves", minWinFga: 20, short: "the first half", has: "a first half", half: true },
  h2: { say: (k) => `in the second half of his last ${k} games`, base: "second halves", minWinFga: 20, short: "the second half", has: "a second half", half: true },
  clutch: { say: (k) => `in clutch time in his last ${k} games with clutch time`, base: "clutch time", minWinFga: 10 },   // 0.238.0: no explainer (the user, 12/4: "I know what clutch situation is so adding the explainer is a waste of characters")
};
export const STRETCHES = Object.keys(STRETCH);
// 0.370.100 (the user, 12/23, of "Austin Reaves, 1st quarters" at line 48: "1/2/3 quarters are not as important as the 4th
// quarter. i dont know if all are treated the same, but maybe scale them"): they were not the same (0.3 off for the 1st to
// 3rd since 0.187.0); it is 0.5 now. The size is Claude's, a little under the 0.6 he would pick (rule 13), and his to move.
// A player has one split line, his highest-scoring, so a bigger number also hands some players' line to a half or clutch time.
export const STRETCH_WEIGHT = { q1: 0.5, q2: 0.5, q3: 0.5, h1: 0.15, h2: 0.15, q4: 0, clutch: 0 };
// The 8-number line [sec, pts, fgm, fga, fg3m, fg3a, ftm, fta] of a player in one stretch of a game, or null when he had none;
// undefined when that stretch of the game isn't on file (its plays didn't add up, or it was read before 0.187.0).
const add8 = (a, b) => (a && b ? a.map((v, i) => v + b[i]) : a || b || null);
export function stretchLine(g, id, w) {
  const qp = g.qp?.p, q = (k) => (qp?.[id] ? qp[id].slice(1 + (k - 1) * 8, 1 + k * 8) : null), q4 = () => (g.q4?.p?.[id] ? g.q4.p[id].slice(1, 9) : null);
  const on = (x) => (x && (x[0] > 0 || x.slice(1).some((v) => v)) ? x : null);
  if (w === "q1" || w === "q2" || w === "q3") return g.qp ? on(q(+w[1])) : undefined;
  if (w === "q4") return g.q4 ? on(q4()) : undefined;
  if (w === "h1") return g.qp ? on(add8(on(q(1)), on(q(2)))) : undefined;
  if (w === "h2") return g.qp && g.q4 ? on(add8(on(q(3)), on(q4()))) : undefined;
  if (w === "clutch") return g.cp ? on(g.cp.p?.[id] ? g.cp.p[id].slice(1, 9) : null) : undefined;
  return undefined;
}
// the 8-number line: [sec, pts, fgm, fga, fg3m, fg3a, ftm, fta]
const S = { sec: 0, pts: 1, fgm: 2, fga: 3, fg3m: 4, fg3a: 5, ftm: 6, fta: 7 };

// log of the binomial tail, P(X <= k) or P(X >= k), X ~ Bin(n, p)
function lnChoose(n, k) { let s = 0; for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i); return s; }
export function binomTail(k, n, p, upper) {
  if (n <= 0) return 1;
  p = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  let s = 0;
  for (let i = upper ? k : 0; upper ? i <= n : i <= k; i++) s += Math.exp(lnChoose(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return Math.min(1, s);
}
// one-sided normal tail for z (Abramowitz-Stegun 26.2.17)
export function normTail(z) {
  if (z < 0) return 1 - normTail(-z);
  const t = 1 / (1 + 0.2316419 * z), d = 0.3989423 * Math.exp(-z * z / 2);
  return d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
}
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? `${r1((100 * m) / a)}%` : "n/a");

/** Every player's best window in each stretch that passes (one a stretch), before one is picked a player. */
export function splitCandidates({ rows = [], names = {}, last = null, slate = [], teamOf = (id, t) => t } = {}) {
  const playing = new Set((slate || []).flatMap((g) => [g.home, g.away]));
  const games = [...rows].filter((g) => g.pl).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  // his games this season (minutes, or the few-seconds mark) and points, for who is a scorer
  const seasonPts = {}, team = {}, played = {}, since = {}, last1 = {};
  for (const g of games) for (const [id, r] of Object.entries(g.pl)) {
    if (!(r[2] > 0) && !(g.z || []).includes(id)) continue;
    (seasonPts[id] ??= []).push(r[3]); team[id] = r[0] === 0 ? g.h : g.a; (played[id] ??= []).push(g);
    // 0.341.0: the day of his first game with his latest team, once he has had two (a window never spans a trade)
    if (last1[id] && last1[id] !== team[id]) since[id] = g.d;
    last1[id] = team[id];
  }
  const out = [];
  for (const [id, pts] of Object.entries(seasonPts)) {
    const ppg = pts.reduce((a, b) => a + b, 0) / pts.length;
    if (ppg < SPLITS.ppg || pts.length < SPLITS.windows[0] + 3) continue;
    for (const [sk, st] of Object.entries(STRETCH)) {
      const app = [];   // his appearances in the stretch this season, in date order
      for (const g of games) { const x = stretchLine(g, id, sk); if (x) app.push({ d: g.d, x }); }
      const hist = last?.[sk]?.[id];   // [games, sec, pts, fgm, fga, fg3m, fg3a, ftm, fta]
      const half = st.half ? 2 : 1;    // a half has twice a quarter's points and shots
      let best = null;
      for (const n of SPLITS.windows) {
        if (app.length < n) continue;
        const win = app.slice(-n), before = app.slice(0, -n);
        if (since[id] && win[0].d < since[id]) continue;   // 0.341.0 (the user, 12/14, of Dejounte Murray): not across a trade
        const sum = (list, k) => list.reduce((a, e) => a + e.x[k], 0);
        const W = { g: n, pts: sum(win, S.pts), fgm: sum(win, S.fgm), fga: sum(win, S.fga), fg3m: sum(win, S.fg3m), fg3a: sum(win, S.fg3a), ftm: sum(win, S.ftm), fta: sum(win, S.fta) };
        // 0.239.0 (the user, 12/4, of Embiid's 1st quarters against a 7.6 that blended 6 games this season with 38 last season:
        // "can switch to this season"): with SPLITS.ownMin (6) or more of this season's own earlier games, the baseline is this
        // season alone; with fewer, last season fills it in as before
        const own = before.length >= SPLITS.ownMin, H = own ? null : hist;
        const B = { g: before.length + (H?.[0] || 0), pts: sum(before, S.pts) + (H?.[2] || 0), fgm: sum(before, S.fgm) + (H?.[3] || 0), fga: sum(before, S.fga) + (H?.[4] || 0),
          fg3m: sum(before, S.fg3m) + (H?.[5] || 0), fg3a: sum(before, S.fg3a) + (H?.[6] || 0), now: before.length, lastSeason: H?.[0] || 0 };
        if (B.g < (own ? SPLITS.ownMin : SPLITS.minBase) || B.fga < SPLITS.minBaseFga * half || W.fga < st.minWinFga) continue;
        const wp = W.pts / n, bp = B.pts / B.g, rate = B.fgm / B.fga, wr = W.fgm / W.fga, r3 = B.fg3a >= SPLITS.minBase3a ? B.fg3m / B.fg3a : null, w3 = W.fg3a ? W.fg3m / W.fg3a : null;   // 0.370.11: no three-point rate from under minBase3a earlier tries
        const ptsDown = wp <= bp * SPLITS.drop && bp - wp >= SPLITS.dropPts * half, ptsUp = wp >= bp * SPLITS.rise && wp - bp >= SPLITS.risePts * half;
        // one direction: down needs his points down (or flat) and a shooting slide or the points slide itself; up the same
        // 0.205.0 (the user, 12/1, of Quickley's 3rd quarters, 4.9 points a game against 4.4 on hotter threes: "there is
        // barely any difference. why am I being served this?"): the line leads with his points, so his points have to move
        // (the drop or rise above); shooting alone, with his points where they were, is no line
        // 0.206.0 (the user, 12/1: "I don't know how different the change has to be, but also field goal percentage will be
        // something to monitor"): a field-goal slide or surge of SPLITS.bigFg (15 points) on SPLITS.fgMin+ shots a quarter is a
        // line too, as long as his points didn't go the other way; threes alone (Quickley's) still aren't
        const fgDown = W.fga >= SPLITS.fgMin * half && wr <= rate - SPLITS.bigFg, fgUp = W.fga >= SPLITS.fgMin * half && wr >= rate + SPLITS.bigFg;
        const down = ptsDown || (fgDown && wp <= bp), up = ptsUp || (fgUp && wp >= bp);
        if (down === up) continue;
        // 0.288.0 (the user, 12/8, on the 12/7 review's judgment call: Scottie Barnes's 4th quarters "7.8 … before that (3
        // this season, 76 last season): 4.2", when his three earlier 4th quarters this season averaged 7.7, "the shape of
        // the Davion Mitchell case from 12/3"; put to him as "say 'vs. last season', or require the rise inside this
        // season": "makes sense"). Both. With fewer than ownMin of this season's own earlier games the baseline is still
        // filled in with last season, but with SPLITS.ownFew (3) or more of them a change in his points has to show against
        // those games alone too, by SPLITS.ownShare (half) of the gap to the mixed baseline. The 3 and the half are Claude's.
        // And the sentence says when most of the baseline is last season (below).
        if (!own && before.length >= SPLITS.ownFew && (ptsUp || ptsDown)) {
          const op = sum(before, S.pts) / before.length;
          if ((up ? wp - op : op - wp) < SPLITS.ownShare * Math.abs(wp - bp)) continue;
        }
        // 0.227.0: with SPLITS.ownMin+ of this season's own earlier games, they must point the same way as the mixed
        // baseline. 12/3: Davion Mitchell's 4th quarters "6.4 … before that (10 this season, 50 last season): 2.6" called a
        // rise, while his first 10 this season were 7.0 a game: the 2.6 was last season's.
        // (Last season stays in the baseline: the user, 12/1, "judge against his own past seasons"; only a direction this
        // season's games contradict is dropped.)
        // (0.227.0's check that this season's own games point the same way is now the baseline itself, 0.239.0)
        // the spread of his points a stretch, from this season's earlier games (at least 3 a quarter: few games read small)
        const bpts = before.map((e) => e.x[S.pts]), mean = bpts.length ? bpts.reduce((a, b) => a + b, 0) / bpts.length : bp;
        const sd = Math.max(SPLITS.sdFloor * Math.sqrt(half), bpts.length >= 4 ? Math.sqrt(bpts.reduce((a, b) => a + (b - mean) ** 2, 0) / (bpts.length - 1)) : 0);
        // 0.239.0: the baseline's own uncertainty counts too (a two-sample test): with last season in it (60-80 games) this
        // barely moved anything; with this season alone (6-17 games) it keeps a small baseline from reading as proof
        const pPts = normTail(Math.abs(wp - bp) / (sd * Math.sqrt(1 / n + 1 / B.g)));
        const pFg = (down && wr < rate) || (up && wr > rate) ? binomTail(W.fgm, W.fga, rate, up) : 1;
        // 0.370.11 (the home page review of 12/17, finding 10: Jaylen Brown's 1st quarters, 5.9 points over his last 10 against
        // 3.5 in the six before, given a chance of about 1 in a billion trillion and the top rarity boost, because he was
        // 0-for-6 on threes in those six games and any make after that reads as nearly impossible): a three-point rate is
        // a baseline only on SPLITS.minBase3a (10) earlier tries or more (above: r3 is null under that), and a rate of
        // exactly none or all of them is tested as one more make or miss in two more tries, so no chance is 0.
        const r3t = r3 === 0 || r3 === 1 ? (B.fg3m + 1) / (B.fg3a + 2) : r3;
        const p3 = r3 != null && W.fg3a >= SPLITS.threeMin && ((down && w3 < r3) || (up && w3 > r3)) ? binomTail(W.fg3m, W.fg3a, r3t, up) : 1;
        // the strongest of the three (the window and the stretch are choices, said in the line), graded as 0.185.0 graded the
        // 4th quarter: leeway, then ranked (the user: resonance is the bar, not rarity alone)
        const pAdj = Math.min(pPts, pFg, p3);
        // 0.200.0 (the user, 11/30, of Jokić's 4th quarters, 4.0 a game against 5.8: "is there a threshold that needs to be met
        // to have the discrepancy notable?"): the bigger the slide against his own normal, the less proof it needs. Size 1 is a
        // big slide (his points a stretch 40% off his own, or 15 points of field-goal percentage on 15+ shots, or 20 from three
        // on 10+); a slide that big passes at 1 in 10 (Tatum's 1-in-14 4th quarters); a smaller one needs far longer odds
        // (1 in 10 x size^8: size 0.75 needs 1 in 100). 240 candidates on 11/30 kept 152 at size 1+.
        const sgn = down ? -1 : 1;   // only the slide the line is about counts
        const size = Math.max(0, (sgn * (wp - bp)) / Math.max(bp, 1) / SPLITS.bigPts,
          W.fga >= SPLITS.fgMin * half ? (sgn * (wr - rate)) / SPLITS.bigFg : 0,
          r3 != null && W.fg3a >= SPLITS.threeMin ? (sgn * (w3 - r3)) / SPLITS.big3 : 0);
        if (pAdj > SPLITS.p * Math.min(1, size) ** 8) continue;
        if (!best || pAdj < best.pAdj) best = { sk, st, n, W, B, wp, bp, rate, r3, down, pAdj, since: win[0].d, lead: pPts <= pFg && pPts <= p3 ? "pts" : pFg <= p3 ? "fg" : "fg3" };   // 0.354.0: which of the three is the line's case
      }
      if (!best) continue;
      const { n, W, B, wp, bp, r3, down, pAdj } = best;
      const tri = teamOf(id, team[id]) || team[id], name = names[id] || id;
      // 0.352.0 (the 12/14 review, finding 17: "In his clutch time before that, most of them last season (35 last season)"): when
      // every game before is last season's, the line says so once ("all of them last season (35 games)")
      const allLast = !B.now && B.lastSeason > 0;
      const from = allLast ? `${B.lastSeason} game${B.lastSeason === 1 ? "" : "s"}` : [B.now ? `${B.now} this season` : "", B.lastSeason ? `${B.lastSeason} last season` : ""].filter(Boolean).join(", ");
      // games he played in that stretch of time with that stretch on file and none of his: said, so "his last 8 games" is true
      const skipped = st.quarter || st.half ? (played[id] || []).filter((g) => g.d >= best.since && stretchLine(g, id, sk) === null).length : 0;
      const text = `${name} ${st.say(n)}${skipped > 0 ? ` with ${st.has} (he didn't play in ${st.short} in ${skipped} other game${skipped === 1 ? "" : "s"} since ${+best.since.slice(5, 7)}/${+best.since.slice(8, 10)})` : ""}: `
        + `${r1(wp)} points a game, ${W.fgm}-${W.fga} FG (${pct(W.fgm, W.fga)}), ${W.fg3m}-${W.fg3a} 3PT, ${W.ftm}-${W.fta} FT. `
        + `In his ${st.base} before that${allLast ? ", all of them last season" : B.lastSeason > B.now ? ", most of them last season" : ""} (${from}): ${r1(bp)} points a game, ${pct(B.fgm, B.fga)} FG${r3 != null && B.fg3a >= 10 ? `, ${pct(B.fg3m, B.fg3a)} 3PT` : ""}`
        + (st.note ? ` (${st.note})` : "");
      // the 4th quarter and clutch time are the ones people talk about (Kalshi's Tatum post); the 1st to 3rd quarters a little
      // less, the halves in between
      const score = 2.8 + Math.min(0.8, -Math.log10(pAdj) / 3) + Math.max(-0.4, Math.min(0.6, (ppg - SPLITS.rankPpg) / 20)) + (playing.has(tri) ? 0.2 : 0) - (STRETCH_WEIGHT[sk] || 0);
      // 0.354.0 (the user, 12/16, of LaMelo Ball's line: "i don't know if there a more appealing visual to display the differences.
      // this is a lot of text"; then, of the mock-ups: "I like A for the split line graphic"): the same numbers as the sentence, laid
      // out for the home page to draw as bars: now against before, one row a stat. `text` stays whole (NBA Live's cards, Discord).
      const pn = (m, a) => (a ? Math.round((1000 * m) / a) / 10 : null), one = (x) => Math.round(x * 10) / 10;
      // 0.360.0 (the user, 12/17, of the bars for Jalen Brunson's clutch time, 3.0 points a game against 3.2: "this is definelty
      // taking up a lot of space, and you can see that brunson's points barely change, so it doesn't really make sense to show
      // it. maybe group both sides"; of the mock-up: "that looks decent"): two columns, the last N beside the games before
      // (`was` heads that column), a line a stat, and a stat that barely moved is left out: a percentage under SPLITS.showPct
      // points from before, points a game under SPLITS.showPts of before (sizes Claude's). The stat the line was kept for
      // always stays. `sub` now holds only what the two headings don't say.
      // 0.370.24 (the user, 12/18, of Giannis Antetokounmpo's 4th quarters, kept for 3.4 points a game against 6.3, with "50.0% 9-18"
      // in red beside 55.2%: "is 50% much different than 55.2%? what is the calibrator to note when something is notably
      // different?"): it is one made shot (10-18 is 55.6%). A percentage beside the line's own stat is shown only when the gap is
      // worth SPLITS.showMakes (1.5, Claude's) made shots or more on the attempts in the window, as well as SPLITS.showPct points.
      const moved = (r) => Math.abs(r.now - r.was) >= (r.pct ? SPLITS.showPct : SPLITS.showPts * Math.max(r.was, 1)) && (!r.pct || (Math.abs(r.now - r.was) / 100) * (r.att || 0) >= SPLITS.showMakes);
      const cmp = { head: `${name}, ${st.base}`, now: `Last ${n}`, was: allLast ? `${B.lastSeason} last season` : `Previous ${B.now + B.lastSeason}`,
        sub: [!allLast && B.lastSeason ? `Previous ${B.now + B.lastSeason}: ${B.now} this season, ${B.lastSeason} last season` : "",
          skipped > 0 ? `He didn't play in ${st.short} in ${skipped} other game${skipped === 1 ? "" : "s"} since ${+best.since.slice(5, 7)}/${+best.since.slice(8, 10)}` : ""].filter(Boolean).join(". "),
        // the stat the line was kept for (the least likely of the three by chance) is first
        rows: [{ k: "fg", l: "Field goal %", att: W.fga, made: `${W.fgm}-${W.fga}`, note: `${W.fgm}-${W.fga} in his last ${n}`, now: pn(W.fgm, W.fga), was: pn(B.fgm, B.fga), pct: true },
          ...(r3 != null && B.fg3a >= 10 && W.fg3a > 0 ? [{ k: "fg3", l: "3-point %", att: W.fg3a, made: `${W.fg3m}-${W.fg3a}`, note: `${W.fg3m}-${W.fg3a} in his last ${n}`, now: pn(W.fg3m, W.fg3a), was: pn(B.fg3m, B.fg3a), pct: true }] : []),
          { k: "pts", l: "Points a game", now: one(wp), was: one(bp) }].filter((r) => r.now != null && r.was != null).sort((a, b) => (b.k === best.lead) - (a.k === best.lead)).filter((r, i) => i === 0 || moved(r)).map(({ att: _att, ...r }) => r) };
      out.push({ kind: "split", team: tri, player: name, id, key: `split|${id}|${sk}|${down ? "down" : "up"}`, text, cmp, score: Math.round(score * 100) / 100,
        stretch: sk, dir: down ? "down" : "up", n, chance: Number(pAdj.toPrecision(2)), since: best.since, window: W, before: { g: B.g, pts: B.pts, fgm: B.fgm, fga: B.fga, fg3m: B.fg3m, fg3a: B.fg3a, ftm: B.ftm, fta: B.fta, now: B.now, lastSeason: B.lastSeason }, rare: pAdj <= 0.001 });
    }
  }
  return out;
}

/** One line a player a direction, his best-ranked stretch each way (Tatum's 1st quarters up and 4th quarters down are two
 *  stories); then the teams (teamSplitLines). Ranked. */
export function splitLines(args = {}) {
  const best = new Map();
  // the best-ranked stretch each way: the chance, how good he is, and the 4th quarter and clutch time ahead of the rest
  for (const c of splitCandidates(args)) { const k = `${c.id}|${c.dir}`, b = best.get(k); if (!b || c.score > b.score || (c.score === b.score && c.chance < b.chance)) best.set(k, c); }
  return [...best.values(), ...teamSplitLines(args)].sort((a, b) => b.score - a.score);
}

// ---------- teams (0.187.0; the user, 11/28: "same for teams") ----------
// A team's recent quarters or halves against its own before: points scored a stretch (this season's earlier games and all of
// last season's, from the play-by-play) and its margin a stretch (this season's earlier games). One line a team.
export const TEAM_SPLITS = { windows: [5, 6, 7, 8, 10], minBase: 8, p: 0.01, ptsGap: 4, marginGap: 6 };
const meanOf = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sdOf = (a) => { if (a.length < 2) return 0; const m = meanOf(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const gapZ = (a, b, floor) => normTail(Math.abs(meanOf(a) - meanOf(b)) / Math.sqrt(Math.max(floor, sdOf(a)) ** 2 / a.length + Math.max(floor, sdOf(b)) ** 2 / b.length));
const TEAM_SAY = { q1: "1st quarter", q2: "2nd quarter", q3: "3rd quarter", q4: "4th quarter", h1: "first half", h2: "second half" };
const TEAM_BASE = { q1: "1st quarters", q2: "2nd quarters", q3: "3rd quarters", q4: "4th quarters", h1: "first halves", h2: "second halves" };
export function teamSplitLines({ rows = [], last = null, slate = [] } = {}) {
  const playing = new Set((slate || []).flatMap((g) => [g.home, g.away]));
  const games = [...rows].filter((g) => Array.isArray(g.hq) && Array.isArray(g.aq) && g.hq.length >= 4 && g.aq.length >= 4).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const per = {}, rec = {};
  const span = (q, w) => (w === "h1" ? q[0] + q[1] : w === "h2" ? q[2] + q[3] : q[+w[1] - 1]);
  for (const g of games) for (const [t, o, mine, theirs] of [[g.h, g.a, g.hq, g.aq], [g.a, g.h, g.aq, g.hq]]) {
    (per[t] ??= []).push({ d: g.d, opp: o, s: Object.fromEntries(Object.keys(TEAM_SAY).map((w) => [w, [span(mine, w), span(theirs, w)]])) });
    const r = (rec[t] ??= { w: 0, l: 0 }); if (g.hs != null) { const won = (t === g.h ? g.hs > g.as : g.as > g.hs); if (won) r.w++; else r.l++; }
  }
  const out = [];
  for (const [t, list] of Object.entries(per)) {
    const pctW = rec[t].w / Math.max(1, rec[t].w + rec[t].l);
    let best = null;
    for (const w of Object.keys(TEAM_SAY)) {
      const half = w[0] === "h" ? 2 : 1, hist = last?.teams?.[w]?.[t];
      for (const n of TEAM_SPLITS.windows) {
        if (list.length < n + TEAM_SPLITS.minBase) continue;
        const win = list.slice(-n), before = list.slice(0, -n);
        const m = (l, f) => l.reduce((a, e) => a + f(e), 0) / l.length;
        const wPf = m(win, (e) => e.s[w][0]), wPa = m(win, (e) => e.s[w][1]), wMg = wPf - wPa;
        const bMg = m(before, (e) => e.s[w][0] - e.s[w][1]);
        const bPf = (before.reduce((a, e) => a + e.s[w][0], 0) + (hist?.[2] || 0)) / (before.length + (hist?.[0] || 0));
        const mgShift = Math.abs(wMg - bMg) >= TEAM_SPLITS.marginGap * half, pfShift = Math.abs(wPf - bPf) >= TEAM_SPLITS.ptsGap * half;
        if (!mgShift && !pfShift) continue;
        // margin: the window against this season's earlier games, both samples' spread (Welch); points: against this
        // season's earlier games and last season's, with this season's spread
        const pM = mgShift ? gapZ(win.map((e) => e.s[w][0] - e.s[w][1]), before.map((e) => e.s[w][0] - e.s[w][1]), 5 * Math.sqrt(half)) : 1;
        const sdP = Math.max(4 * Math.sqrt(half), sdOf(before.map((e) => e.s[w][0])));
        const pP = pfShift ? normTail(Math.abs(wPf - bPf) / Math.sqrt(Math.max(4 * Math.sqrt(half), sdOf(win.map((e) => e.s[w][0]))) ** 2 / n + sdP ** 2 / (before.length + (hist?.[0] || 0)))) : 1;
        // six stretches looked at, so the chance is counted six times over (the windows overlap and are said in the line)
        const chance = Math.min(1, Math.min(pM, pP) * 6);
        if (chance > TEAM_SPLITS.p) continue;
        const down = pM <= pP ? wMg < bMg : wPf < bPf;
        if (!best || chance < best.chance) best = { w, n, wPf, wPa, wMg, bMg, bPf, pM, pP, before: before.length, lastSeason: hist?.[0] || 0, chance, down, since: win[0].d };
      }
    }
    if (!best) continue;
    const { w, n, wPf, wPa, wMg, bMg, bPf, chance, down } = best;
    const sg = (x) => (x >= 0 ? `+${r1(x)}` : `−${r1(-x)}`);
    const from = [`${best.before} this season`, best.lastSeason ? `${best.lastSeason} last season` : ""].filter(Boolean).join(", ");
    const byPts = best.pP < best.pM;
    const text = byPts
      ? `${t} in the ${TEAM_SAY[w]} of its last ${n} games: ${r1(wPf)} points a game (${sg(wMg)} margin). Before that: ${r1(bPf)} points a game in ${TEAM_BASE[w]} (${from})`
      : `${t} in the ${TEAM_SAY[w]} of its last ${n} games: ${sg(wMg)} a game (${r1(wPf)}-${r1(wPa)}). Before that: ${sg(bMg)} a game in ${TEAM_BASE[w]} this season (${best.before} games)`;
    const score = 2.8 + Math.min(0.8, -Math.log10(chance) / 3) + Math.min(0.5, Math.max(0, pctW - 0.4)) + (playing.has(t) ? 0.2 : 0) - (STRETCH_WEIGHT[w] || 0);
    out.push({ kind: "split", team: t, player: null, id: `team:${t}`, key: `split|${t}|${w}|${down ? "down" : "up"}`, text, score: Math.round(score * 100) / 100,
      stretch: w, dir: down ? "down" : "up", n, chance: Number(chance.toPrecision(2)), since: best.since, teamLine: true, rare: chance <= 0.001,
      // 0.202.0: the numbers, for the Splits table's columns
      nums: { pf: r1(wPf), pa: r1(wPa), mg: r1(wMg), bPf: r1(bPf), bMg: r1(bMg), before: best.before, lastSeason: best.lastSeason, byPts } });
  }
  return out;
}
