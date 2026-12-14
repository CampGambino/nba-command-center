/**
 * After the NBA Cup Championship: how each finalist played before the title game and after it (0.333.0).
 *
 * The user, 12/14/26: "Well want to track the performance of the spurs and Celtics coming out of the cup championship at a
 * team level. Compare past participants coming out of the cup championships. I recall those teams being so-so in the
 * immediate games following the cup game. It may have been the extra game or something else." Asked whether team level
 * meant the record and margin or also shooting, turnovers and rebounding: "All of it".
 *
 * A finalist's row: its games before the title game, its first 5 and first 10 after, and every game after (the rest of the
 * season for a past finalist, so far for this season's). The title game itself is in no window: it counts in no record
 * (src/data/cup-finals.json). Each window is sums (`tally`), so the page and the lines work out rates from it (`rates`).
 * Team numbers are the players' lines added up, both sides: a team turnover or team rebound charged to no player is not in
 * them, the same way for every team and season.
 *
 * The line's weight (the user, 12/14/26, when the first version sat at #600 of 1,012 whatever the team had done: "weigh it
 * based on severity. if there is no change, then it doesn't really matter. if they underperform or over perform, then I
 * want to know"). Severity is how far the team is from itself before the title game, by point margin or by record,
 * whichever says more, in units of what that many games usually swing (`shiftOf`). Under `z` there is no line at all (the table still has him); from there the score climbs with |z|, the same
 * for better and for worse. It is on the ranked list only (`listOnly`): a game's card and NBA Live's pre-game cards are
 * as before.
 *
 * Whose numbers: 5 and 10 games are Claude's windows; a line shows through the finalist's tenth game after (`lineGames`);
 * `minGames` 2 (one game is one game), `z` 1, `base`, `perZ` and `cap` are Claude's (2.6 at z 1, 4.0 at z 2, 4.7 at z 2.5,
 * capped at 4.8). Six past finalists are too few to call anything a pattern: the lines give the counts and say no more.
 */
export const CUP_AFTER = { windows: [5, 10], lineGames: 10, minGames: 2, minBefore: 8, z: 1, base: 2.6, perZ: 1.4, cap: 4.8 };
export const SUMS = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "oreb", "ast", "tov", "stl", "blk"];
const zero = () => Object.fromEntries(SUMS.map((k) => [k, 0]));

/** games: [{ d, opp, home, pf, pa, t: sums, o: sums }] -> { g, w, l, pf, pa, mq, t, o } (mq: the squares of the margins added up, for the spread) */
export function tally(games) {
  const out = { g: 0, w: 0, l: 0, pf: 0, pa: 0, mq: 0, t: zero(), o: zero() };
  for (const x of games || []) {
    out.g++; if (x.pf > x.pa) out.w++; else out.l++;
    out.pf += x.pf; out.pa += x.pa; out.mq += (x.pf - x.pa) ** 2;
    for (const k of SUMS) { out.t[k] += x.t?.[k] || 0; out.o[k] += x.o?.[k] || 0; }
  }
  return out;
}

const r1 = (x) => Math.round(x * 10) / 10, pct = (m, a) => (a ? Math.round((m / a) * 1000) / 10 : null);
/** What the page shows for one window. null where there are no games. */
export function rates(tl) {
  if (!tl || !tl.g) return null;
  const per = (x) => r1(x / tl.g);
  return { g: tl.g, w: tl.w, l: tl.l, pts: per(tl.pf), opp: per(tl.pa), margin: r1((tl.pf - tl.pa) / tl.g),
    fg: pct(tl.t.fgm, tl.t.fga), fg3: pct(tl.t.fg3m, tl.t.fg3a), fg3a: per(tl.t.fg3a), ft: pct(tl.t.ftm, tl.t.fta), fta: per(tl.t.fta),
    reb: per(tl.t.reb), oreb: per(tl.t.oreb), rebMargin: r1((tl.t.reb - tl.o.reb) / tl.g), ast: per(tl.t.ast), tov: per(tl.t.tov), oppTov: per(tl.o.tov),
    stl: per(tl.t.stl), blk: per(tl.t.blk), oppFg: pct(tl.o.fgm, tl.o.fga), oppFg3: pct(tl.o.fg3m, tl.o.fg3a) };
}

/**
 * How far a stretch is from the games before it: { n, diff, zMargin, zRecord, z }. zMargin = the change in point margin ÷
 * (the spread of the margins before ÷ √n); zRecord = the change in winning rate ÷ what n games swing at the rate before;
 * z is whichever is further from 0 (the 2023 Lakers went 14-9 then 1-4 with a margin only 0.9 spreads down: the record
 * said it, the margin did not). null when there are fewer than `minBefore` games before.
 */
export function shiftOf(before, after) {
  if (!before || !after || before.g < CUP_AFTER.minBefore || !after.g || before.mq == null) return null;
  const mb = (before.pf - before.pa) / before.g, ma = (after.pf - after.pa) / after.g;
  const sd = Math.sqrt(Math.max(0, (before.mq - before.g * mb * mb) / (before.g - 1)));
  if (!(sd > 0)) return null;
  const r2 = (x) => Math.round(x * 100) / 100, zm = r2((ma - mb) / (sd / Math.sqrt(after.g)));
  // The record the same way: wins since against the rate before (kept between .1 and .9, so a 20-5 team's spread is not nil).
  const p = Math.min(0.9, Math.max(0.1, before.w / before.g)), zr = r2((after.w / after.g - before.w / before.g) / Math.sqrt((p * (1 - p)) / after.g));
  return { n: after.g, diff: r1(ma - mb), zMargin: zm, zRecord: zr, z: Math.abs(zr) > Math.abs(zm) ? zr : zm };
}
/** The line's score for a shift: null under the bar or with too few games since. */
export function severityScore(shift) {
  if (!shift || shift.n < CUP_AFTER.minGames || Math.abs(shift.z) < CUP_AFTER.z) return null;
  return Math.round(Math.min(CUP_AFTER.cap, CUP_AFTER.base + CUP_AFTER.perZ * (Math.abs(shift.z) - CUP_AFTER.z)) * 100) / 100;
}

/**
 * One finalist. final: { season, date, team, opp, won, score: [his, theirs] }; games: his season's games that count, any order.
 * `rest` is every game after the title game; `next5` / `next10` hold fewer while the season is young.
 */
export function finalistRow(final, games) {
  const all = [...(games || [])].filter((g) => g.d !== final.date).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const before = all.filter((g) => g.d < final.date), after = all.filter((g) => g.d > final.date);
  const row = { season: final.season, team: final.team, opp: final.opp, won: !!final.won, final: final.date, score: final.score || null,
    before: tally(before), rest: tally(after), played: after.length };
  for (const n of CUP_AFTER.windows) row[`next${n}`] = tally(after.slice(0, n));
  if (after.length) {
    const f = after[0];
    row.daysOff = Math.round((Date.parse(f.d) - Date.parse(final.date)) / 864e5);
    row.first = { d: f.d, opp: f.opp, home: !!f.home, pf: f.pf, pa: f.pa };
  }
  return row;
}

/**
 * A team's games from this season's team files (docs/data/teams/<TRI>.json: { keys, games: [{ id, d, opp, home, pf, pa, pl }] }),
 * with the opponent's sums from the opponent's own file by game id. files: { TRI: file }.
 */
export function gamesFromTeamFiles(files, team) {
  const sumsOf = (file, g) => {
    const K = file.keys, s = zero();
    for (const row of Object.values(g.pl || {})) for (const k of SUMS) { const i = K.indexOf(k); if (i >= 0) s[k] += Number(row[i]) || 0; }
    return s;
  };
  const mine = files[team];
  return (mine?.games || []).filter((g) => g.pf != null && g.pa != null && g.pl).map((g) => {
    const of = files[g.opp], og = (of?.games || []).find((x) => String(x.id) === String(g.id));
    return { d: g.d, opp: g.opp, home: !!g.home, pf: g.pf, pa: g.pa, t: sumsOf(mine, g), o: og ? sumsOf(of, og) : zero() };
  });
}

/**
 * The table. past: src/data/cup-after.json ({ rows, finals }); files: this season's team files; today: YYYY-MM-DD.
 * This season's finalists come from `finals`' row with `now: true` (the title game is in no results file, on purpose).
 * -> { rows: [past…, this season's two], sample: { teams, next5, next10, before, winners, losers } } (the sample is past finalists only)
 */
export function cupAfterTable(past, files, today) {
  const rows = [...(past?.rows || [])];
  const now = (past?.finals || []).find((f) => f.now && (!today || f.date < today));
  if (now && files) {
    for (const [team, opp, won, score] of [[now.winner, now.loser, true, now.score], [now.loser, now.winner, false, [now.score[1], now.score[0]]]]) {
      if (!files[team]) continue;
      rows.push({ ...finalistRow({ season: now.season, date: now.date, team, opp, won, score }, gamesFromTeamFiles(files, team)), now: true });
    }
  }
  const old = rows.filter((r) => !r.now), add = (list, k) => list.reduce((a, r) => ({ w: a.w + r[k].w, l: a.l + r[k].l }), { w: 0, l: 0 });
  const part = (list) => ({ teams: list.length, before: add(list, "before"), next5: add(list, "next5"), next10: add(list, "next10"), rest: add(list, "rest") });
  return { rows, sample: { ...part(old), winners: part(old.filter((r) => r.won)), losers: part(old.filter((r) => !r.won)) } };
}

/** The table as the page reads it: every window already worked out (`rates`), this season's finalists first, then the newest Cup. */
export function cupAfterView(table) {
  const rows = [...(table?.rows || [])].sort((x, y) => y.season - x.season || Number(y.won) - Number(x.won)).map((r) => ({
    season: r.season, team: r.team, opp: r.opp, won: r.won, final: r.final, score: r.score, now: !!r.now, played: r.played, daysOff: r.daysOff ?? null, first: r.first || null,
    before: rates(r.before), next5: rates(r.next5), next10: rates(r.next10), rest: rates(r.rest),
    // the margin since against before: this season's finalist so far (his first ten at most), a past finalist's first ten
    shift: shiftOf(r.before, r.now && r.played < 10 ? r.rest : r.next10) }));
  return { rows, sample: table?.sample || null, windows: CUP_AFTER.windows };
}

const sgn = (x) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(1);
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const WORD = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * Tonight's lines: one for each of this season's finalists playing tonight, through his tenth game after the title game,
 * when his margin since is far enough from before it (`severityScore`); the further, the higher. slate: [{ away, home }].
 * The earlier finalists' counts are said as counts; nothing is called a trend.
 */
export function cupAfterLines(table, slate) {
  const out = [], tonight = new Set((slate || []).flatMap((g) => [g.away, g.home])), s = table?.sample;
  if (!s || !s.teams) return out;
  for (const r of (table.rows || []).filter((x) => x.now && tonight.has(x.team) && x.played < CUP_AFTER.lineGames)) {
    const shift = shiftOf(r.before, r.rest), score = severityScore(shift);
    if (score == null) continue;   // no change to speak of, or one game: "then it doesn't really matter"
    const b = rates(r.before), a = rates(r.rest), how = r.won ? "winning" : "losing", side = r.won ? s.winners : s.losers;
    out.push({ kind: "cup", team: r.team, key: `cupafter|${r.team}`, listOnly: true, z: shift.z,
      // said by what moved: the margin ("11.5 points a game worse than before it"), or the record when the margin says less
      text: (shift.z === shift.zMargin
        ? `${r.team} are ${a.w}-${a.l} since ${how} the NBA Cup Championship on ${md(r.final)}, ${Math.abs(shift.diff).toFixed(1)} points a game ${shift.diff < 0 ? "worse" : "better"} than before it (${sgn(a.margin)} a game since; ${b.w}-${b.l}, ${sgn(b.margin)} before). `
        : `${r.team} are ${a.w}-${a.l} since ${how} the NBA Cup Championship on ${md(r.final)}; they were ${b.w}-${b.l} before it (${sgn(a.margin)} a game since, ${sgn(b.margin)} before). `)
        + `The ${WORD[s.teams] || s.teams} finalists before them went ${s.next5.w}-${s.next5.l} in their first five games after it and ${s.next10.w}-${s.next10.l} in their first ten; the ${WORD[side.teams] || side.teams} who ${r.won ? "won" : "lost"} it, ${side.next5.w}-${side.next5.l} and ${side.next10.w}-${side.next10.l}`,
      score });
  }
  return out;
}
