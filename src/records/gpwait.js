/**
 * A long wait for a run of games played (0.370.83; the user, 12/22: "are there any players like Anthony Davis or Zion
 * Williamson or Ja Morant who haven't played more than 10 games in a row in a long time? that might be something to track
 * depending on the name and how many years they have gone with limited straight games played"; shown the list, "build").
 * Pure: no I/O.
 *
 * A run is his team's games in a row with him in each (gpstreak.js `appeared`); a game his team played without him ends
 * it, whatever the reason (injury, rest, a suspension, a coach's decision), and so does a whole season away. His team is
 * read from his games as in gpstreak.js: a season's first team from its first game, a team joined in mid-season from his
 * first game for it, a team left in mid-season to his last game for it.
 *
 * Through 12/21/26: Ja Morant's last run of 11 or more was 11, 12/15/22 to 1/5/23; 121 games in 30 runs since, the longest
 * the 10 he is on. Joel Embiid: 14, to 11/21/23 (103 games since, longest 9). Anthony Davis: 24, to 12/31/24 (longest 9).
 * Zion Williamson does not fit (17 straight in March 2026). The same walk gives the site's own count of every active run
 * (featlive.json `gpTable`) for 321 of 322 players.
 *
 * Three lines, for a "name" whose last run of GPWAIT.bar or more ended GPWAIT.years or more ago (or who has never had one,
 * that long after his first game):
 *   tonight      he has played bar - 1 straight and his team plays: "an 11th tonight would be his first run of more than
 *                10 since January 2023"; `needs` his name, so the injury report takes it down;
 *   last night   he played the bar-th straight game; or he sat with the run at bar - 1.
 * The bar is the user's ("more than 10"). A name (an All-Star in the last GPWAIT.allStar games on file, or a season of
 * GPWAIT.peak points a game, or that many this season) and the two years are Claude's, shown to him before the build: his
 * to move. "His longest run since" at every length was tried and is noise (Devin Booker's 29 straight, Brook Lopez's 84).
 */
import { appeared } from "./gpstreak.js";

// table (0.370.85, the user 12/22: "Sure", to a table of the waits from one year): the floor of the Trends page's table,
// so a name coming up to the two years of the line is seen before he gets there.
export const GPWAIT = { bar: 11, years: 2, table: 1, peak: 18, peakGames: 20, nowGames: 10, allStar: 3,
  // the line's score: a little under what Claude would pick (the user's rule for a new line), more for a longer wait. At 3.9
  // Morant's line stood #4 of 1,512 on the build for 12/23 (15 games); at 3.4 it is #12.
  base: 3.4, perYear: 0.15, top: 0.5, did: -0.1, ended: -0.3 };

// Regular seasons never start before October: 2019-20's last games (August 2020) and 2020-21's first (December) both fall right.
export const startYear = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 10 ? y : y - 1; };
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthYear = (d) => `${MONTH[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const mdy = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`;
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const art = (n) => (n === 8 || n === 11 || n === 18 || (n >= 80 && n < 90) ? "an" : "a");
const yearsBetween = (a, b) => (Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5 / 365.25;

/**
 * Every team's regular-season dates by season, and who each team played on a date.
 * history: src/data/nba-results-history.json (rows [date, home, away, hs, as, type]); older: nba-results-older.json.gz
 * ([date, home, away, …], regular season only); rows: this season's store.
 */
export function schedules({ history = null, older = null, rows = [] } = {}) {
  const sets = {}, oppOn = new Map();
  const add = (d, h, a) => { const s = startYear(d); for (const [t, o] of [[h, a], [a, h]]) { (sets[`${t}|${s}`] ??= new Set()).add(d); oppOn.set(`${d}|${t}`, o); } };
  for (const g of older?.games || []) add(g[0], g[1], g[2]);
  for (const g of history?.games || []) if (g[5] === 2) add(g[0], g[1], g[2]);
  for (const g of rows) if (g.hs != null && !g.cupFinal) add(g.d, g.h, g.a);
  const sched = {};
  for (const [k, v] of Object.entries(sets)) sched[k] = [...v].sort();
  return { sched, oppOn };
}

/**
 * Every player's games, oldest first: { id: [{ d, team, season, pts }] }.
 * career: src/data/player-logs-career.json.gz (a row has no team: his team is the side that played `opp` that day).
 */
export function appearances({ rows = [], career = null, oppOn, zero = null } = {}) {
  const apps = {};
  const K = Object.fromEntries((career?.columns || []).map((c, i) => [c, i]));
  for (const [id, L] of Object.entries(career?.players || {})) for (const r of L) {
    if (r[K.type] !== 2) continue;
    const team = oppOn.get(`${r[K.date]}|${r[K.opp]}`);
    if (team) (apps[id] ??= []).push({ d: r[K.date], team, season: startYear(r[K.date]), pts: r[K.pts] || 0 });
  }
  for (const g of [...rows].filter((g) => g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d))) for (const [id, v] of Object.entries(g.pl || {})) {
    if (!appeared(v[1], v[2], v.slice(3, 18), (g.z || []).includes(id) || !!zero?.has(`${g.id}|${id}`))) continue;
    (apps[id] ??= []).push({ d: g.d, team: v[0] === 0 ? g.h : g.a, season: startYear(g.d), pts: v[3] || 0 });
  }
  for (const A of Object.values(apps)) A.sort((a, b) => a.d.localeCompare(b.d));
  return apps;
}

/**
 * His runs of games played, oldest first: { runs: [{ n, from, to, broke }], current }.
 * broke: the first game he missed after the run (absent while the run is alive, or when his team has not played since).
 * current: the run alive at his team's latest game (0 when he missed it).
 * through: the latest date on file; season: its start year; left: he is no longer on the team of his last game.
 */
export function careerRuns(apps, sched, { through, season, left = false } = {}) {
  const played = new Set(apps.map((a) => `${a.d}|${a.team}`));
  const stints = [];
  for (const a of apps) { const s = stints[stints.length - 1]; if (s && s.team === a.team && s.season === a.season) s.to = a.d; else stints.push({ team: a.team, season: a.season, from: a.d, to: a.d }); }
  const runs = [];
  let cur = null;
  const close = (d = null) => { if (cur) { if (d) cur.broke = d; runs.push(cur); } cur = null; };
  stints.forEach((s, i) => {
    const games = sched[`${s.team}|${s.season}`] || [];
    const first = i === 0 || stints[i - 1].season !== s.season, last = i === stints.length - 1 || stints[i + 1].season !== s.season;
    if (i > 0 && s.season - stints[i - 1].season > 1) close();                        // a whole season away
    const from = first && i > 0 ? (games[0] ?? s.from) : s.from;
    const to = !last || (i === stints.length - 1 && left) ? s.to : s.season === season ? through : (games[games.length - 1] ?? s.to);
    for (const d of games) {
      if (d < from || d > to) continue;
      if (played.has(`${d}|${s.team}`)) { cur ??= { n: 0, from: d, to: d }; cur.n++; cur.to = d; }
      else close(d);
    }
  });
  const current = cur ? cur.n : 0;
  close();
  return { runs, current };
}

/** Is he a name: an All-Star in the last GPWAIT.allStar games on file, or a season of GPWAIT.peak points a game, then or now. */
export function isName(id, apps, allStars = null) {
  const years = Object.keys(allStars?.games || {}).map(Number).sort((a, b) => a - b), from = years.length ? years[years.length - 1] - GPWAIT.allStar + 1 : null;
  if (from != null && (allStars.players?.[id]?.years || []).some((y) => y >= from)) return true;
  const by = {};
  for (const a of apps) { const x = (by[a.season] ??= [0, 0]); x[0]++; x[1] += a.pts; }
  const now = Math.max(...Object.keys(by).map(Number));
  return Object.entries(by).some(([s, [g, p]]) => g >= (Number(s) === now ? GPWAIT.nowGames : GPWAIT.peakGames) && p / g >= GPWAIT.peak);
}

/**
 * The wait of every name: [{ id, name, team, current, last: { n, from, to } | null, first, since, best, years, state }].
 * since: games played after `last` ended; best: the longest run in them; years: from `last`'s end (or his first game) to
 * `today`; state: "next" (one game short of the bar), "did" (reached it in his latest game), "ended" (sat with the run one
 * short), else null.
 */
export function gpWaits({ rows = [], career = null, history = null, older = null, zero = null, names = {}, allStars = null, nowTeam = null, today }) {
  const { sched, oppOn } = schedules({ history, older, rows });
  const apps = appearances({ rows, career, oppOn, zero });
  const done = rows.filter((g) => g.hs != null && !g.cupFinal);
  if (!done.length) return [];
  const through = done.reduce((m, g) => (g.d > m ? g.d : m), ""), season = startYear(through), B = GPWAIT.bar;
  const out = [];
  for (const [id, A] of Object.entries(apps)) {
    const lastApp = A[A.length - 1];
    if (lastApp.season !== season || !isName(id, A, allStars)) continue;
    const now = nowTeam ? nowTeam(id) : null, left = !!now && now !== lastApp.team;
    if (left && now === "FA") continue;
    const { runs, current } = careerRuns(A, sched, { through, season, left });
    const live = current ? runs[runs.length - 1] : null, past = live ? runs.slice(0, -1) : runs;
    // the run he is on counts as his last once it is past the bar (no wait then); at the bar exactly it is the news itself
    const pool = live && live.n > B ? runs : past;
    let i = -1;
    for (let k = pool.length - 1; k >= 0; k--) if (pool[k].n >= B) { i = k; break; }
    const last = i >= 0 ? pool[i] : null, after = runs.slice(i + 1);
    const since = after.reduce((s, r) => s + r.n, 0), best = after.reduce((m, r) => Math.max(m, r.n), 0);
    const ended = !live && past.length ? past[past.length - 1] : null;
    const state = live && live.n === B - 1 ? "next" : live && live.n === B ? "did" : ended && ended.n === B - 1 && ended.broke ? "ended" : null;
    const ref = state === "did" ? live.to : state === "ended" ? ended.broke : today;
    out.push({ id, name: names[id] || id, team: left ? now : lastApp.team, ...(left ? { between: true } : {}), current, last: last ? { n: last.n, from: last.from, to: last.to } : null, first: A[0].d,
      since, best, years: Math.round(yearsBetween(last ? last.to : A[0].d, ref) * 100) / 100, state, ...(state === "did" ? { on: live.to } : state === "ended" ? { on: ended.broke } : {}) });
  }
  return out.sort((a, b) => b.years - a.years);
}

/**
 * The Trends page's table (docs/data/gpwait.json `rows`): every name whose wait is GPWAIT.table years or more, longest first.
 * A row: { id, name, team, last: { n, from, to } | null, first, years, since, best, current, line } (line: he is past the
 * two years, so the night he can play the bar-th straight he gets the home page's line).
 */
export function gpWaitTable(waits) {
  return waits.filter((w) => w.years >= GPWAIT.table && !w.between)
    .map((w) => ({ id: w.id, name: w.name, team: w.team, last: w.last, first: w.first, years: w.years, since: w.since, best: w.best, current: w.current, line: w.years >= GPWAIT.years }));
}

/**
 * The lines: { tonight, lastNight, waits }. teams: tonight's teams; yday: the day before `today`.
 */
export function gpWaitLines({ teams = new Set(), today, yday = null, ...data }) {
  const waits = gpWaits({ ...data, today }), B = GPWAIT.bar, tonight = [], lastNight = [];
  for (const w of waits) {
    if (!w.state || w.years < GPWAIT.years || w.between) continue;
    const then = w.last ? `since ${monthYear(w.last.to)} (${w.last.n} straight, ${mdy(w.last.from)} to ${mdy(w.last.to)}; ${w.since} games played since)` : `of his career (${w.since} games, the first ${mdy(w.first)})`;
    const first = w.last ? "his first run" : "the first run";
    const score = Math.round((GPWAIT.base + Math.min(GPWAIT.top, (w.years - GPWAIT.years) * GPWAIT.perYear) + (w.state === "did" ? GPWAIT.did : w.state === "ended" ? GPWAIT.ended : 0)) * 100) / 100;
    if (w.state === "next" && teams.has(w.team))
      tonight.push({ kind: "pstreak", team: w.team, player: w.name, id: w.id, key: `gpwait|${w.id}`, needs: [w.name], applies: true, score,
        text: `${w.name} has played ${B - 1} straight games: ${art(B)} ${ordinal(B)} tonight would be ${first} of more than ${B - 1} ${then}` });
    else if (w.state === "did" && (!yday || w.on >= yday))
      lastNight.push({ kind: "pstreak", team: w.team, player: w.name, id: w.id, key: `gpwait|did|${w.id}|${w.on}`, date: w.on, score,
        text: `${w.name} played his ${ordinal(B)} straight game ${md(w.on)}, ${first} of more than ${B - 1} ${then}` });
    else if (w.state === "ended" && (!yday || w.on >= yday))
      lastNight.push({ kind: "broken", team: w.team, player: w.name, id: w.id, key: `gpwait|ended|${w.id}|${w.on}`, date: w.on, ended: w.on, score,
        text: `${w.name} did not play ${md(w.on)}: his run of games played ends at ${B - 1}. ${w.last ? `He has not played more than ${B - 1} straight ${then}` : `He has never played more than ${B - 1} straight (${w.since} games, the first ${mdy(w.first)})`}` });
  }
  return { tonight, lastNight, waits };
}
