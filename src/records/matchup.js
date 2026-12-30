/**
 * Tonight's matchups: what's active or lopsided between the two teams, and for each regular against tonight's opponent (0.48).
 *
 *   matchups({ history, logs, teamFiles, tonight, today }) -> [{ id, away, home, items: [{ kind, team, player, text, tag, score, … }] }]
 *
 * history   src/data/nba-results-history.json (every game 2016-17 to 2025-26, regular season and playoffs)
 * logs      src/data/player-logs-history.json.gz, unzipped ({ players: { espnId: [[date, opp, home, W|L, type, min, pts, reb, ast, stl, blk, fg3m, …]] } })
 * teamFiles this season's box scores (docs/data/teams/*.json), which carry everything since the last back-fill.
 *
 * Team items (regular season): a run of 3+ straight wins in the series, 8+ of the last 10 (stretched back while it stays 80%+), 4+ straight at tonight's arena,
 * 3+ straight season series, and this season's series so far. Player items (players averaging 18+ minutes this season):
 * his average against tonight's opponent when it is his best or worst against any team (4+ games, and far from his
 * average), his team's record in those games when lopsided, and a streak still going against this opponent.
 *
 * Everything says its window: "since 2016-17" (the first season on file), or "in his career" when his first game is in it.
 */
import { seriesItems } from "./series.js";
import { pairHistory, runsOf, bestMargins } from "./pairs.js";
import { CUP_TITLE_DATES } from "../situations/results.js";
import { md, nick, poss } from "../text.js";
import { gamesTable } from "../anticipate/prep.js";

const FIRST = "2016-17";
// The season a date belongs to; the 2020 bubble (July to October 2020) finished 2019-20.
const seasonOf = (d) => { const y = Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? 1 : 0); return `${y - 1}-${String(y).slice(2)}`; };
const avg = (rows, i) => rows.reduce((a, r) => a + (r[i] || 0), 0) / rows.length;
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const C = { date: 0, opp: 1, home: 2, res: 3, type: 4, min: 5, pts: 6, reb: 7, ast: 8, stl: 9, blk: 10, fg3m: 11 };
// 0.171.0: the logs now come with the Bulls and Pelicans games of 2016-17 and 2017-18 that ESPN lacks (src/situations/logfill.js).
// A filled row's last column says where it is from: "n" is NBA.com's whole line; "p" (5 rows) has the game, the result and
// the points right but only a floor for rebounds, assists, steals and blocks, so it counts for a win or a loss, not an average.
const SRC = 17;
const wholeLine = (r) => r[SRC] !== "p";
/**
 * Was he in the league before the files begin? The Guide's first season for him when it has one (`firstSeason(name)`);
 * failing that, whether his first game on file is in the first weeks of 2016-17. The date alone called Jrue Holiday
 * (first game 11/18/16) and Khris Middleton (2/8/17) players whose careers began on file: each missed the start of that season.
 */
const beforeFiles = (name, games, firstSeason, from = FIRST) => { const s = firstSeason?.(name); return s ? s < from : games.length > 0 && games[0][C.date] <= `${from.slice(0, 4)}-11-15`; };
/**
 * 0.172.0: where the player logs begin. The matchup step now reads every current player's whole career from the box-score
 * archive (src/data/player-logs-career.json.gz, tools/build-career-logs.mjs: "2003-04 to 2025-26", `whole`), so nothing
 * here says "since 2016-17" any more; with the ESPN logs alone ("2016-17 to 2025-26") everything is as it was.
 */
const logsFrom = (logs) => (/^(\d{4}-\d{2})\b/.exec(String(logs?.seasons || "")) || [])[1] || FIRST;
const startOf = (from) => `${from.slice(0, 4)}-10-01`;
/**
 * A player the whole-career logs don't have though the Guide has seasons for him: he joined this season's files after
 * the logs were built (tools/build-career-logs.mjs has to be run again). His past games are unknown, so nothing is said
 * of his career until they are in: no matchup line, and a "+" on his rows in the list.
 */
export const careerMissing = (logs, id, name, firstSeason) => Boolean(logs?.whole && !logs.players?.[id] && firstSeason?.(name));
const STAT = { pts: ["points", 5], reb: ["rebounds", 3], ast: ["assists", 3] };
// 0.88: a series streak is placed in the series' history from 5 straight; "last won there" is added from 6 at one site.
export const STREAK = { context: 5, there: 6 };

/** Every game between two teams, oldest first: { d, home, away, hs, as, type, winner }. */
export function meetings(history, teamFiles, a, b) {
  const out = new Map();
  // 0.333.2 (the 12/14/26 review, finding 3: "The Lakers have won 8 straight at home against the Pelicans" counted the 12/7/2023
  // Cup semifinal in Las Vegas): a past game at a third site carries a seventh value, 1 (tools/neutral-sites.mjs), and is
  // no one's home game, as this season's already are.
  for (const [d, h, aw, hs, as, type, n] of history?.games || []) {
    if ((h === a && aw === b) || (h === b && aw === a)) out.set(`${d}|${h}|${aw}`, { d, home: h, away: aw, hs, as, type, winner: hs > as ? h : aw, ...(n ? { neutral: true } : {}) });
  }
  for (const t of [a, b]) {
    for (const g of teamFiles?.[t]?.games || []) {
      if (g.opp !== (t === a ? b : a) || g.pf == null || g.pa == null) continue;
      // 0.145.0: at a neutral site neither team file is home; dh marks the listed home team (before, the Mexico City game
      // was entered twice, once each way round).
      const h = g.home || g.dh;
      const home = h ? t : g.opp, away = h ? g.opp : t;
      const hs = h ? g.pf : g.pa, as = h ? g.pa : g.pf;
      out.set(`${g.d}|${home}|${away}`, { d: g.d, home, away, hs, as, type: 2, winner: hs > as ? home : away, ...(g.n ? { neutral: true } : {}) });
    }
  }
  return [...out.values()].sort((x, y) => (x.d < y.d ? -1 : 1));
}

/** The run at the end of a list: [winner, length]. */
function tailRun(list, key) {
  if (!list.length) return [null, 0];
  const w = key(list[list.length - 1]);
  let n = 0;
  for (let i = list.length - 1; i >= 0 && key(list[i]) === w; i--) n++;
  return [w, n];
}

/**
 * 0.370.121 (rule 24, the coverage's "Utah's first win at Chase Center after 11 straight losses there", 12/1, and its first
 * win at Madison Square Garden since 3/20/22, 12/23): last night's win that ended a run of losses to one opponent
 * (ENDED.series+, every regular-season meeting) or at one opponent's building, or at home to one opponent (ENDED.there+,
 * the floor of the pre-game line "have won 4 straight at home against"). One line a game, told by the team that ended it,
 * said once (only while that game is the latest on file). The meetings on file start in 2016-17.
 */
export const ENDED = { series: 5, there: 4 };
export function seriesEndedLines({ rows, history, teamFiles } = {}) {
  const done = [...(rows || [])].filter((g) => g.hs != null && g.as != null && !g.cupFinal);
  if (!done.length) return [];
  const last = done.reduce((m, g) => (g.d > m ? g.d : m), ""), out = [], mdy = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`;
  for (const g of done.filter((x) => x.d === last)) {
    const every = meetings(history, teamFiles, g.a, g.h).filter((m) => m.d < last), reg = every.filter((m) => m.type === 2);
    if (!reg.length) continue;
    const W = g.hs > g.as ? g.h : g.a, L = W === g.h ? g.a : g.h, atHome = W === g.h, sc = `${Math.max(g.hs, g.as)}-${Math.min(g.hs, g.as)}`;
    // a playoff win inside the run (the count is the regular season's, as the pre-game line's is): the line then says so
    const run = (list, floor, home) => { const [w, n] = tailRun(list, (m) => m.winner); if (n < floor || w !== L) return null;
      const from = list[list.length - n].d; return { n, lastWin: n < list.length ? list[list.length - n - 1].d : null, po: every.some((m) => m.type !== 2 && m.winner === W && m.d > from && (!home || m.home === home)) }; };
    const ser = run(reg, ENDED.series);
    const there = g.n ? null : run(reg.filter((m) => m.home === g.h && !m.neutral && !(m.d >= "2020-07-01" && m.d <= "2020-10-31")), ENDED.there, g.h);
    if (!ser && !there) continue;
    const since = (x) => (x.lastWin ? `since ${mdy(x.lastWin)}` : `since at least ${FIRST}`);
    const rs = (x) => (x.po ? " in the regular season" : ""), rl = (x) => (x.po ? " regular-season" : "");
    const text = ser
      ? `The ${nick(W)} beat the ${nick(L)}${rs(ser)} for the first time ${since(ser)}, ending ${ser.n} straight${rl(ser)} losses to them (${sc})`
        + (there ? `; it was also their first${rl(there)} ${atHome ? "home" : "road"} win over them ${since(there)} (${there.n} straight ${atHome ? "home losses" : "losses there"})` : "")
      : atHome ? `The ${nick(W)} beat the ${nick(L)} at home${rs(there)} for the first time ${since(there)}, ending ${there.n} straight${rl(there)} home losses to them (${sc})`
        : `The ${nick(W)} beat the ${nick(L)} on the road${rs(there)} for the first time ${since(there)}, ending ${there.n} straight${rl(there)} losses there (${sc})`;
    // scores are mine: a little under the team's own streak (3), more for a longer run
    const score = ser ? 2.8 + Math.min(1, (ser.n - ENDED.series) * 0.1) + (there ? 0.1 : 0) : 2.6 + Math.min(1, (there.n - ENDED.there) * 0.1);
    out.push({ kind: "broken", team: W, player: null, key: `sbroken|${W}|${L}|${last}`, ended: last, rare: (ser ? ser.n : 0) >= 10 || (there ? there.n : 0) >= 8, text, score: Math.round(score * 100) / 100 });
  }
  return out;
}

/**
 * `past` (0.88): the two teams' games before 2016-17 (pairHistory), so a streak is measured against the series as far
 * back as it is known, not against ten seasons. Without it everything is as before, "since 2016-17".
 */
export function teamItems(history, teamFiles, away, home, today, past = null) {
  const all = [...(past?.games || []), ...meetings(history, teamFiles, away, home)].filter((m) => m.d < today);
  const reg = all.filter((m) => m.type === 2);
  const items = [];
  if (!reg.length) return items;
  // What "every meeting" is out of: the whole series, or the window on file.
  const since = past ? (past.whole ? " in the series' history" : ` since ${past.from}`) : reg[0].d.slice(0, 10) < "2016-11-15" ? ` since ${FIRST}` : "";
  const mdy = (d) => `${md(d)}/${d.slice(2, 4)}`, yr = (d) => d.slice(0, 4);
  // A run of straight wins in the series.
  const [w, n] = tailRun(reg, (m) => m.winner);
  if (n >= 3) {
    const l = w === away ? home : away;
    const every = n === reg.length ? `, every meeting${since}` : "";
    // 0.88: where the run stands in the series. "The longest by either team" needs every game and a count that
    // lands on the printed record (`exact`); short of that it is "since at least" the first season on file.
    let place = "", bump = 0;
    if (past && n >= STREAK.context && n < reg.length) {
      const prior = runsOf(reg).slice(0, -1), mine = prior.filter((r) => r.w === w);
      const top = [...prior].sort((x, y) => y.n - x.n)[0], myTop = [...mine].sort((x, y) => y.n - x.n)[0];
      const span = (r) => (yr(r.start) === yr(r.end) ? yr(r.end) : `${yr(r.start)}-${yr(r.end).slice(2)}`);
      const back = [...mine].reverse().find((r) => r.n >= n);
      // 0.341.0 (the user, 12/14, of the Bucks' "the longest streak by either team in the series (was 7, the Bucks, 1996-00)":
      // "the note about what the previous longest winning streak in a matchup doesn't matter if the current one exceeds it";
      // of the Lakers' "A win tonight would be the Lakers' 11th straight": "I don't need to be told a win tonight will extend
      // the streak to 11. I can glean that from the current streak being 10 straight"). The longest says so and stops; a run
      // one short of the series' longest says that, on the streak's own line; no "a win tonight would be" line.
      const short = past.exact && top && n + 1 === top.n;
      if (past.exact && (!top || n > top.n)) { place = ", the longest streak by either team in the series"; bump = 0.8; }
      else if (past.exact && n === top.n) { place = `, matching the longest streak by either team in the series (the ${nick(top.w)}, ${span(top)})`; bump = 0.6; }
      else if (!myTop || n > myTop.n) { place = past.exact ? ", their longest ever against them" : `, their longest since at least ${past.from}`; bump = 0.5; }
      else if (back && !(short && back === top)) place = `, their longest since a run of ${back.n} that ended in ${yr(back.end)}`;
      if (short) { place += `, one short of the longest streak by either team in the series (${top.n}, the ${nick(top.w)}, ${span(top)})`; bump = Math.max(bump, 0.5); }
    }
    const lastG = reg[reg.length - 1];
    items.push({ kind: "matchup", team: w, text: `The ${nick(w)} have won ${n} straight against the ${nick(l)}${every}${place} (last: ${lastG.hs > lastG.as ? `${lastG.hs}-${lastG.as}` : `${lastG.as}-${lastG.hs}`} on ${md(lastG.d)}${seasonOf(lastG.d) !== seasonOf(today) ? `/${lastG.d.slice(2, 4)}` : ""}).`, tag: `Series streak · ${n}`, score: 1.5 + 0.3 * Math.min(n, 20) + bump, active: true, dates: reg.slice(-n).map((g) => String(g.d).slice(0, 10)) });   // dates: 0.238.0, the streak's games (tonight.js mergeSameClaims 12)
  }
  // The recent meetings, when one-sided: at least the last 10, and further back for as long as it stays
  // 80%+ (the user, 11/13: don't cut a longer run off at 10). "13-3 in the last 16 meetings".
  if (reg.length >= 10) {
    for (const t of [away, home]) {
      let best = null;
      for (let N = 10; N <= reg.length; N++) {
        const last = reg.slice(-N), k = last.filter((m) => m.winner === t).length;
        if (k >= 8 && k / N >= 0.8) best = { N, k, first: last[0] };
      }
      if (!best || (n >= 8 && w === t && n >= best.k)) continue;
      const { N, k, first } = best;
      // his ruling of 12/18/26: "the cavs in last 17 meetings is accurate since we don't compare regular season to postseason": the
      // count is the regular season's and no "regular-season" is added (0.370.135 had added it; taken out in 0.370.138)
      const whole = N === reg.length ? `, every meeting${since}` : "";
      items.push({ kind: "matchup", team: t, text: `The ${nick(t)} are ${k}-${N - k} in the last ${N} meetings with the ${nick(t === away ? home : away)}${whole} (since ${md(first.d)}/${first.d.slice(2, 4)}).`, tag: `Last ${N} · ${k}-${N - k}`, score: 1.3 + 0.45 * (Math.min(k, 16) - 7) * Math.min(1, k / N / 0.9) });
    }
  }
  // Tonight's arena.
  // Not a home game: one a guide lists at a third site, or one in the 2020 bubble (0.88).
  const there = reg.filter((m) => m.home === home && !m.neutral && !(m.d >= "2020-07-01" && m.d <= "2020-10-31"));
  const [vw, vn] = tailRun(there, (m) => m.winner);
  if (vn >= 4) {
    let text = vw === home ? `The ${nick(home)} have won ${vn} straight at home against the ${nick(away)}.` : `The ${nick(away)} have won ${vn} straight road games against the ${nick(home)}.`;
    // 0.88: when the other side last won there, where the games on file reach that far.
    const lost = vn < there.length ? there[there.length - vn - 1] : null;
    if (past && lost && vn >= STREAK.there) text = text.replace(/\.$/, vw === home ? `; the ${nick(away)} last won there on ${mdy(lost.d)}.` : `; the ${nick(home)} last beat them at home on ${mdy(lost.d)}.`);
    items.push({ kind: "matchup", team: vw, text: vn === there.length ? text.replace(/\.$/, `, every game there${since}.`) : text, tag: `${vw === home ? "Home" : "Road"} streak · ${vn}`, score: 1.2 + 0.25 * Math.min(vn, 12), active: true });
  }
  // 0.88: the largest margin each way, when the whole series is on file.
  if (past?.whole || past?.printed) {
    // 0.370.9 (the 12/17 review, finding 8): every game at the largest margin is named, three at most, then how many
    const one = (g) => `${g.hi ? `${g.hi}-${g.lo} on ` : ""}${mdy(g.d)}`;
    // 0.370.163 (the 12/30 home page review, finding 10: "the Suns by 30 (2/24/90 and 127-97 on 11/14/86)"): when one of the games
    // has no score on file, the games are told by their dates alone ("2/24/90 and 11/14/86"); the margin is the line's number
    const games = (x) => { const all = [x, ...(x.also || [])], f = all.every((g) => g.hi) ? one : (g) => mdy(g.d);
      return all.length <= 3 ? all.map(f).join(all.length === 2 ? " and " : ", ") : `${all.length} times, first ${f(all[0])}, last ${f(all[all.length - 1])}`; };
    const mg = bestMargins(reg, past.printed, past.whole), say = (t) => (mg[t] ? `the ${nick(t)} by ${mg[t].m} (${games(mg[t])})` : null);
    const parts = [say(home), say(away)].filter(Boolean);
    if (parts.length === 2) items.push({ kind: "matchup", team: home, tag: "Series margins", score: 0.9, text: `Largest wins in the series: ${parts.join("; ")}.` });
  }
  // Season series, completed seasons.
  const cur = seasonOf(today);
  const bySeason = new Map();
  for (const m of reg) { const s = seasonOf(m.d); const x = bySeason.get(s) || { [away]: 0, [home]: 0 }; x[m.winner]++; bySeason.set(s, x); }
  const done = [...bySeason.entries()].filter(([s]) => s !== cur).map(([s, x]) => ({ s, w: x[away] > x[home] ? away : x[home] > x[away] ? home : null, x }));
  const [sw, sn] = tailRun(done, (z) => z.w);
  const now = bySeason.get(cur);
  if (sw && sn >= 3) items.push({ kind: "matchup", team: sw, text: `The ${nick(sw)} have won ${sn} straight season series against the ${nick(sw === away ? home : away)}${sn === done.length ? `, every one${since}` : ""}${now ? ` (this season: ${now[sw]}-${now[sw === away ? home : away]})` : ""}.`, tag: `Season series · ${sn} straight`, score: 1.3 + 0.3 * Math.min(sn, 8) });
  // This season so far.
  if (now) {
    const lead = now[away] === now[home] ? null : now[away] > now[home] ? away : home;
    const lastM = reg[reg.length - 1];
    items.push({ kind: "matchup", team: lead || home, text: lead ? `The ${nick(lead)} lead the season series ${now[lead]}-${now[lead === away ? home : away]} (${lastM.winner === away ? nick(away) : nick(home)} ${Math.max(lastM.hs, lastM.as)}-${Math.min(lastM.hs, lastM.as)} on ${md(lastM.d)}).` : `The season series is tied ${now[away]}-${now[home]}.`, tag: "Season series", score: 1.0 });
  }
  // Last season's playoff series only (the user, 11/13: two playoffs ago is too old to surface).
  const po = all.filter((m) => m.type === 3 && seasonOf(m.d) === seasonOf(`${Number(seasonOf(today).slice(0, 4)) - 1}-10-01`));
  if (po.length >= 4) {
    const s = seasonOf(po[po.length - 1].d);
    const ser = po.filter((m) => seasonOf(m.d) === s);
    const wins = { [away]: 0, [home]: 0 };
    for (const m of ser) wins[m.winner]++;
    const win = wins[away] > wins[home] ? away : home;
    const ago = Number(seasonOf(today).slice(0, 4)) - Number(s.slice(0, 4));
    items.push({ kind: "matchup", team: win, text: `${ago === 1 ? "Playoff rematch: t" : "T"}he ${nick(win)} beat the ${nick(win === away ? home : away)} ${wins[win]}-${wins[win === away ? home : away]} in the ${s} playoffs.`, tag: ago === 1 ? "Playoff rematch" : `${s} playoffs`, score: ago === 1 ? 2.3 : 1.4 });
  }
  return items;
}

/** A player's regular-season games, oldest first, from the back-fill and this season's box scores (rows in the logs' columns). */
export function playerGames(id, logs, teamFiles) {
  const out = new Map();
  // 0.171.0: the Cup's title game is in no regular-season count (as in src/records/streakbars.js)
  for (const r of logs?.players?.[id] || []) if (r[C.type] === 2 && !CUP_TITLE_DATES.has(r[C.date])) out.set(`${r[C.date]}|${r[C.opp]}`, r);
  for (const [t, f] of Object.entries(teamFiles || {})) {
    const k = Object.fromEntries((f.keys || []).map((x, i) => [x, i]));
    for (const g of f.games || []) {
      const l = g.pl?.[id];
      if (!l || (!(l[k.min] > 0) && !(g.z || []).includes(id)) || CUP_TITLE_DATES.has(g.d)) continue;   // 0.145.0: z = in for a few seconds
      out.set(`${g.d}|${g.opp}`, [g.d, g.opp, g.home ? 1 : 0, g.pf > g.pa ? "W" : "L", 2, l[k.min], l[k.pts], l[k.reb], l[k.ast], l[k.stl], l[k.blk], l[k.fg3m], t]);
    }
  }
  return [...out.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/**
 * 0.171.0 (the user, 11/27, on "Jamal Murray's teams have won 8 straight against the Jazz with him playing": "that would be
 * something else to track for players who change teams, their win/loss streak against another team… Dennis Schroder has
 * played for about 12 teams, so he is a possible test case… That would require knowing when those players played and
 * not on the injury report against those teams throughout their career"; and, offered a league-wide list of them, "sure").
 *
 * Every current player's run of wins or losses against each team, in the regular-season games he played, whatever team
 * he was on. A game he missed is not in his log, so it neither extends nor ends the run: that is why Murray's 8 sits
 * inside Denver's 10. The same count as the "Streak vs …" line of tonight's matchups, for every opponent and every day.
 *   teamFiles: { TRI: { names, keys, games } } (this season); logs: the history back to 2016-17; tonight: [{ home, away }]
 * -> [{ id, name, team, opp, res: "W" | "L", n, since, last, games, career?, atLeast?, tonight? }], longest first.
 *   career: every game he has played against them; atLeast: the run reaches his first game on file and he was in the
 *   league before the files begin, so it may be longer. A run against the team he is on now is left out: it can't go on.
 *   team: the team of his last game this season, or the roster's when he has moved since (teamNow).
 */
export const TEAM_RUN = { min: 5 };
/**
 * 0.263.0 (the user, 12/6, of Josh Hart's 14 straight wins against the Wizards: "compared to other similar streaks, it's an
 * outlier for active players"): where a player's run of wins or losses against tonight's opponent sits among every active
 * player's run of the same kind against any team (teamRunsVs's rows), and among those of the players in tonight's games.
 *   -> { out: { place, of }, say } or null with fewer than 10 runs to compare. say: "the longest such run of anyone playing
 *      tonight (8th-longest active in the NBA)"; nothing past 10th in the league unless it leads tonight's.
 */
export function placeRun(rows, run, { sitting = null } = {}) {
  const same = (rows || []).filter((r) => r.res === run.res);
  if (same.length < 10) return null;
  const ordW = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
  const place = 1 + same.filter((r) => r.n > run.n).length, tied = same.filter((r) => r.n === run.n).length > 1;
  // 0.370.8 (the home page review of 12/17, finding 7: "Daniel Gafford's teams have lost 7 straight against the 76ers with
  // him playing: tied for the longest such run of anyone playing tonight", when the only other 7 was P.J. Washington's and
  // he was listed Out): "anyone playing tonight" is who the words say, so a player listed Out or Doubtful (`sitting(row)`,
  // the build's, from tonight's injury report) is not one of them. His run still counts in the league's places: it is
  // still active.
  const ton = same.filter((r) => r.tonight && !(sitting && sitting(r))), tp = 1 + ton.filter((r) => r.n > run.n).length, tt = ton.filter((r) => r.n === run.n).length > 1;
  const lg = place === 1 ? `${tied ? "tied for " : ""}the longest active in the NBA` : place <= 10 ? `${tied ? "T-" : ""}${ordW(place)}-longest active in the NBA` : null;
  const tn = ton.length >= 2 && tp === 1 ? `${tt ? "tied for " : ""}the longest such run of anyone playing tonight` : null;
  return { out: { place, of: same.length }, say: tn && lg ? `${tn} (${lg})` : tn || lg || "" };
}
export function teamRunsVs({ logs, teamFiles, names = {}, today, tonight = [], teamNow = null, firstSeason = null }) {
  const oppTonight = new Map();
  for (const g of tonight || []) { oppTonight.set(g.home, g.away); oppTonight.set(g.away, g.home); }
  const from = logsFrom(logs), start = startOf(from);
  const ids = new Set(), listedOn = new Map(), listedAt = new Map();
  for (const [t, f] of Object.entries(teamFiles || {})) {
    for (const id of Object.keys(f.names || {})) { ids.add(id); if (!listedOn.has(id)) listedOn.set(id, t); }
    for (const g of f.games || []) for (const id of Object.keys(g.pl || {})) if (!(listedAt.get(id) >= g.d)) { listedAt.set(id, g.d); listedOn.set(id, t); }
  }
  const rows = [];
  for (const id of ids) {
    const games = playerGames(id, logs, teamFiles).filter((r) => (!today || r[C.date] < today) && r[C.date] >= start);
    if (!games.length) continue;
    // this season's rows carry the team he played for (a past row has a number there); with no game yet this season, the
    // team whose box scores last listed him
    // `teamNow(id, team)`: the roster's word when he has moved since (signed elsewhere, or "FA" when waived)
    const played = [...games].reverse().find((r) => typeof r[12] === "string")?.[12] || listedOn.get(id) || null;
    const team = teamNow ? teamNow(id, played) || played : played;
    const before = logs?.whole ? careerMissing(logs, id, names[id], firstSeason) : beforeFiles(names[id], games, firstSeason, from);
    const by = new Map();
    for (const r of games) (by.get(r[C.opp]) || by.set(r[C.opp], []).get(r[C.opp])).push(r);
    for (const [opp, rs] of by) {
      if (opp === team) continue;
      const res = rs[rs.length - 1][C.res];
      let n = 0;
      for (let i = rs.length - 1; i >= 0 && rs[i][C.res] === res; i--) n++;
      if (n < TEAM_RUN.min) continue;
      rows.push({ id, name: names[id] || id, team, opp, res, n, since: rs[rs.length - n][C.date], last: rs[rs.length - 1][C.date], games: rs.length,
        ...(n === rs.length ? (before ? { atLeast: true } : { career: true }) : {}), ...(team && oppTonight.get(team) === opp ? { tonight: true } : {}) });
    }
  }
  return rows.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name) || a.opp.localeCompare(b.opp));
}

export function playerItems({ id, name, team, opp, logs, teamFiles, today, minGames = 4, firstSeason = null }) {
  // every game he played (a win or a loss is known for each), and the ones with a whole stat line (the averages and stat runs)
  if (careerMissing(logs, id, name, firstSeason)) return [];
  const from = logsFrom(logs);
  const played = playerGames(id, logs, teamFiles).filter((r) => r[C.date] < today && r[C.date] >= startOf(from));
  const games = played.filter(wholeLine);
  const vs = games.filter((r) => r[C.opp] === opp), vsPlayed = played.filter((r) => r[C.opp] === opp);
  const items = [];
  if (vsPlayed.length < 2) return items;
  const career = played.length > 0 && (logs?.whole || !beforeFiles(name, played, firstSeason, from));
  const scope = career ? "in his career" : `since ${from}`;
  const who = name;
  // Best or worst against any team.
  if (vs.length >= minGames) {
    const byOpp = new Map();
    for (const r of games) { const a = byOpp.get(r[C.opp]) || []; a.push(r); byOpp.set(r[C.opp], a); }
    const field = [...byOpp.entries()].filter(([, rs]) => rs.length >= minGames);
    let best = null;
    for (const [stat, [word, gap]] of Object.entries(STAT)) {
      const all = avg(games, C[stat]), mine = avg(vs, C[stat]);
      const ranked = field.map(([o, rs]) => [o, avg(rs, C[stat])]).sort((x, y) => y[1] - x[1]);
      const at = ranked.findIndex(([o]) => o === opp);
      if (field.length < 8 || at < 0) continue;
      const hi = at === 0 && mine - all >= gap, lo = at === ranked.length - 1 && all - mine >= gap && all >= gap * 2;
      if (!hi && !lo) continue;
      const strength = Math.abs(mine - all) / gap;
      if (!best || strength > best.strength) best = { stat, word, hi, mine, all, strength };
    }
    if (best) items.push({ kind: "matchup", team, player: name, text: `${who} has averaged ${r1(best.mine)} ${best.word} in ${vs.length} games against the ${nick(opp)} ${scope}, his ${best.hi ? "most" : "fewest"} against any team he has faced ${minGames} or more times (${r1(best.all)} overall).`, tag: best.hi ? `Best vs any team` : `Worst vs any team`, score: 1.6 + 0.5 * Math.min(best.strength, 3), lopsided: true });
    // His teams' record in those games.
    const W = vsPlayed.filter((r) => r[C.res] === "W").length, L = vsPlayed.length - W;
    if (vsPlayed.length >= 8 && (W / vsPlayed.length >= 0.85 || L / vsPlayed.length >= 0.85)) items.push({ kind: "matchup", team, player: name, text: `${who}'s teams are ${W}-${L} against the ${nick(opp)} in games he's played ${scope}.`, tag: `${W}-${L} vs ${opp}`, score: Math.min(2.6, 1.4 + 0.08 * Math.max(W, L)), lopsided: true });
  }
  // A streak still going against this opponent.
  const runs = [
    ["30+ points", (r) => r[C.pts] >= 30, 3, 2.0], ["25+ points", (r) => r[C.pts] >= 25, 4, 1.7], ["20+ points", (r) => r[C.pts] >= 20, 6, 1.5],
    ["a double-double", (r) => [r[C.pts], r[C.reb], r[C.ast], r[C.stl], r[C.blk]].filter((x) => x >= 10).length >= 2, 4, 1.6],
    ["10+ rebounds", (r) => r[C.reb] >= 10, 5, 1.4], ["10+ assists", (r) => r[C.ast] >= 10, 4, 1.5], ["3+ threes", (r) => r[C.fg3m] >= 3, 5, 1.4],
    // His teams' run against this opponent (the user liked "Oubre's teams have lost 6 straight against the Knicks", 11/13).
    ["a win", (r) => r[C.res] === "W", 6, 1.8], ["a loss", (r) => r[C.res] === "L", 6, 1.8],
  ];
  // A scoring or rebounding streak counts only at a bar near his own average (20+ in a row means little from a 30-a-game scorer).
  const mean = (i) => (games.length ? avg(games, i) : 0);
  const bar = { "30+ points": 30 >= mean(C.pts) - 2, "25+ points": 25 >= mean(C.pts) - 2, "20+ points": 20 >= mean(C.pts) - 2, "10+ rebounds": 10 >= mean(C.reb) - 1, "10+ assists": 10 >= mean(C.ast) - 1, "3+ threes": 3 >= mean(C.fg3m) - 0.5, "a double-double": true, "a win": true, "a loss": true };
  let top = null;
  for (const [what, test, min, base] of runs) {
    if (!bar[what]) continue;
    const of = what === "a win" || what === "a loss" ? vsPlayed : vs;
    let n = 0;
    for (let i = of.length - 1; i >= 0 && test(of[i]); i--) n++;
    if (n < min) continue;
    const score = base + 0.25 * (n - min);
    if (!top || score > top.score) top = { what, n, score, all: n === of.length };
  }
  if (top) {
    const text = top.what === "a win" ? `${who}'s teams have won ${top.n} straight against the ${nick(opp)} with him playing${top.all ? `, every game ${scope}` : ""}.`
      : top.what === "a loss" ? `${who}'s teams have lost ${top.n} straight against the ${nick(opp)} with him playing${top.all ? `, every game ${scope}` : ""}.`
      : `${who} has ${top.what} in ${top.n} straight games against the ${nick(opp)}${top.all ? `, every game ${scope}` : ""}.`;
    // dates (0.238.0): a win or loss run's games, so a run inside the team's own series streak can be told with it
    // 0.370.24 (the user, 12/18, of "Streak vs UTA · 4: Jayson Tatum has 25+ points in 4 straight games against the Jazz" and
    // Austin Reaves's against Minnesota: "why is the jayson tatum/austin reaves stat not have a table with the game logs?"):
    // a stat run's games, newest first, as the table under a line about tonight's opponent has them (prep.js `gamesTable`)
    const statRun = top.what !== "a win" && top.what !== "a loss";
    const table = statRun ? gamesTable(`${name} vs. ${opp}: his last ${top.n} games`, vs.slice(-top.n).reverse().map((r) => ({ d: r[C.date], min: r[C.min], pts: r[C.pts], reb: r[C.reb], ast: r[C.ast], fg3m: r[C.fg3m] }))) : null;
    items.push({ kind: "matchup", team, player: name, text, tag: `Streak vs ${opp} · ${top.n}`, score: top.score, active: true, ...(table ? { table } : {}), ...(top.what === "a win" || top.what === "a loss" ? { dates: vsPlayed.slice(-top.n).map((r) => r[C.date]), run: { res: top.what === "a win" ? "W" : "L", n: top.n } } : {}) });
  }
  // The last meeting, when big.
  const lastG = vs[vs.length - 1];
  if (!lastG) return items;
  if (seasonOf(lastG[C.date]) === seasonOf(today) && (lastG[C.pts] >= 30 || lastG[C.reb] >= 15 || lastG[C.ast] >= 12)) {
    const parts = [[C.pts, "points"], [C.reb, "rebounds"], [C.ast, "assists"]].filter(([i]) => lastG[i] >= 10).map(([i, w]) => `${lastG[i]} ${w}`);
    items.push({ kind: "matchup", team, player: name, text: `${who} had ${parts.join(", ")} against the ${nick(opp)} on ${md(lastG[C.date])} (${lastG[C.res] === "W" ? "won" : "lost"}).`, tag: "Last meeting", score: 1.2 + (lastG[C.pts] >= 40 ? 0.6 : 0) });
  }
  return items;
}

/** Regulars this season: 18+ minutes a game over 3+ games, on the team they last played for. */
export function regulars(teamFiles, tri) {
  const f = teamFiles?.[tri];
  if (!f) return [];
  const k = Object.fromEntries((f.keys || []).map((x, i) => [x, i]));
  const lastTeam = new Map();
  for (const [t, ff] of Object.entries(teamFiles)) for (const g of ff.games || []) for (const id of Object.keys(g.pl || {})) if (g.pl[id][k.min] > 0 && (!lastTeam.has(id) || lastTeam.get(id).d < g.d)) lastTeam.set(id, { t, d: g.d });
  const out = [];
  for (const [id, name] of Object.entries(f.names || {})) {
    if (lastTeam.get(id)?.t !== tri) continue;
    const g = (f.games || []).filter((x) => x.pl?.[id]?.[k.min] > 0);
    if (g.length >= 3 && g.reduce((a, x) => a + x.pl[id][k.min], 0) / g.length >= 18) out.push({ id, name, ppg: g.reduce((a, x) => a + x.pl[id][k.pts], 0) / g.length });
  }
  return out;
}

export function matchups({ history, logs, teamFiles, tonight, today, series = null, deep = null, official = null, bests = null, firstSeason = null }) {
  // 0.84: the all-time series from the team media guides (through last season) plus this season's meetings.
  const y = Number(String(today).slice(0, 4)) - (Number(String(today).slice(5, 7)) >= 8 ? 0 : 1), seasonStart = `${y}-08-01`;
  return (tonight || []).map((g) => {
    const items = [...teamItems(history, teamFiles, g.away, g.home, today, deep ? pairHistory({ deep, official, series, bests }, g.away, g.home) : null)];
    if (series) {
      const season = meetings(history, teamFiles, g.away, g.home).filter((m) => m.type === 2 && m.d >= seasonStart && m.d < today);
      items.push(...seriesItems(series, season, g.away, g.home, today));
    }
    // A player's lines weigh with his role: 0.8 for a 6-point player, 1.0 at 15, 1.2 at 24+ points a game this season.
    for (const [t, o] of [[g.away, g.home], [g.home, g.away]]) for (const p of regulars(teamFiles, t)) {
      const role = 0.8 + Math.min(0.4, Math.max(0, (p.ppg - 6) / 45));
      items.push(...playerItems({ id: p.id, name: p.name, team: t, opp: o, logs, teamFiles, today, firstSeason }).map((i) => ({ ...i, score: Math.round(i.score * role * 100) / 100 })));
    }
    return { id: g.id, away: g.away, home: g.home, items: items.sort((a, b) => b.score - a.score) };
  });
}
