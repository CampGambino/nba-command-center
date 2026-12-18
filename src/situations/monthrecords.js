/**
 * A team's record in a calendar month against the same month in its past seasons (0.208.16; the user, 12/1-12/2: the
 * Screwball list's "calendar month: … in November against franchise records for a month", and "start on the bigger
 * builds"). In the first days of a month, the month just ended:
 *
 *   "SAS went 14-2 in November: its best November since 2015-16 (14-1)"
 *   "OKC went 14-1 in November: its best November on file (since 1993-94), and its best month"
 *
 * Results: ESPN's team schedules, regular season (src/data/nba-results-older.json.gz 1993-94 to 2015-16,
 * nba-results-history.json 2016-17 to 2025-26, this season's games). ESPN files a franchise's past under its current
 * code (Seattle under OKC, New Jersey under BKN). 1999-00 is left out: about 23 of its games are missing.
 *
 * MONTH_REC: a month counts with 4+ games (0.370.16; the user, 12/18: "a month's record, decrease to 4 games"; 8 before,
 * Claude's), this season's and the past ones it is set against; a line when the record is .700 or better (or .300 or
 * worse) and the team hasn't had a month that good (or bad) in the same calendar month in 10+ seasons, or ever on file
 * (those numbers are Claude's). "Its best month of any on file" is still said only of a month of 8+ games against months
 * of 8+ (`anyMin`, Claude's): a 4-0 October is not set against a 14-1 November.
 */
export const MONTH_REC = { minGames: 4, anyMin: 8, seasons: 10, high: 0.7, low: 0.3, days: 5, from: "1993-94", skip: ["1999-00"] };
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); const a = m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };

/** -> Map "TEAM|season|MM" -> { w, l } from [date, home, away, hs, as] games */
function tally(games, into = new Map()) {
  for (const [d, h, a, hs, as] of games) {
    if (hs == null || as == null || hs === as) continue;
    const s = seasonOf(d), m = d.slice(5, 7);
    for (const [t, won] of [[h, hs > as], [a, as > hs]]) {
      const k = `${t}|${s}|${m}`, r = into.get(k) || into.set(k, { w: 0, l: 0 }).get(k);
      if (won) r.w++; else r.l++;
    }
  }
  return into;
}

/**
 * rows: this season's games ({ d, h, a, hs, as }); older, recent: the results files ({ columns, games });
 * today: "YYYY-MM-DD". -> [{ kind: "month", team, key, text, score, month, w, l }]
 */
export function monthRecordLines({ rows, older = null, recent = null, today, from = MONTH_REC.from }) {   // from: 0.210.0, "1976-77" with NBA.com's older results
  const day = +today.slice(8, 10), ym = today.slice(0, 7);
  if (day > MONTH_REC.days) return [];
  const target = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 2, 15)).toISOString().slice(0, 7);
  const season = seasonOf(`${target}-15`), mm = target.slice(5, 7), month = MON[+mm - 1];
  const pick = (f, typeCol) => {
    if (!f?.games) return [];
    const c = f.columns || [], ix = (n, i) => (c.indexOf(n) >= 0 ? c.indexOf(n) : i);
    const D = ix("date", 0), H = ix("home", 1), A = ix("away", 2), HS = ix("homeScore", 3), AS = ix("awayScore", 4), T = typeCol ? c.indexOf("type") : -1;
    return f.games.filter((g) => T < 0 || g[T] === 2).map((g) => [g[D], g[H], g[A], g[HS], g[AS]]);
  };
  const past = tally([...pick(older), ...pick(recent, true)]);
  const now = tally((rows || []).filter((g) => g.d && g.d.slice(0, 7) === target).map((g) => [g.d, g.h, g.a, g.hs, g.as]));
  const pct = (r) => r.w / (r.w + r.l), say = (r) => `${r.w}-${r.l}`;
  const out = [];
  for (const [k, r] of now) {
    const [team] = k.split("|");
    if (r.w + r.l < MONTH_REC.minGames) continue;
    const p = pct(r), hi = p >= MONTH_REC.high, lo = p <= MONTH_REC.low;
    if (!hi && !lo) continue;
    const rowsPast = [...past].map(([kk, v]) => { const [t, s, m] = kk.split("|"); return { t, s, m, ...v }; })
      .filter((x) => x.t === team && x.s < season && x.s >= from && !MONTH_REC.skip.includes(x.s) && x.w + x.l >= MONTH_REC.minGames);
    if (!rowsPast.length) continue;
    const same = rowsPast.filter((x) => x.m === mm).sort((a, b) => b.s.localeCompare(a.s));
    const beat = (x) => (hi ? pct(x) >= p : pct(x) <= p);
    const last = same.find(beat);
    const gap = last ? +season.slice(0, 4) - +last.s.slice(0, 4) : Infinity;
    if (gap < MONTH_REC.seasons) continue;
    const word = hi ? "best" : "worst";
    const allMonths = r.w + r.l >= MONTH_REC.anyMin && rowsPast.filter((x) => x.w + x.l >= MONTH_REC.anyMin).every((x) => (hi ? pct(x) < p : pct(x) > p));
    const tie = last && pct(last) === p;
    const since = !last ? `its ${word} ${month} on file (since ${from}; 1999-00 not complete)`
      : tie ? `its ${word} ${month} since ${last.s}, when it also went ${say(last)}`
      : `its ${word} ${month} since ${last.s} (${say(last)})`;
    out.push({ kind: "month", team, key: `monthrec|${target}|${team}`, month: target, w: r.w, l: r.l,
      text: `${team} went ${say(r)} in ${month}: ${since}${allMonths ? `, and its ${word} month of any on file` : ""}`,
      score: Math.round((3.2 + (last ? Math.min(0.6, (gap - MONTH_REC.seasons) / 20) : 0.8) + (allMonths ? 0.4 : 0)) * 100) / 100 });
  }
  return out.sort((a, b) => b.score - a.score);
}
