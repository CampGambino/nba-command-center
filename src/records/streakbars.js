/**
 * Which runs are worth a live card (0.166.0). Pure: no I/O.
 *
 * The user, 11/25/26, on a "STREAK EXTENDED: Kyle Kuzma — 10+ points in 6 straight games" card in NBA Live: "a six game
 * streak of 10+ points doesn't warrant an alert. that's very low level. maybe when they approach 75 or 100 straight
 * games, but it is something that is common. … It'll be very notable if a player is close to not extending the number
 * late in the game, maybe over 100 games. … It's all situational, because a steak of 10+ points will be longer than a
 * streak of 30+ point games, something that is uncommon past 5 games. sliding scale if you will".
 *
 * The scale: a run counts once it is as long as the 50th-longest run of its kind in the box scores on file (2016-17 on,
 * regular season, the games a player played). That is about five runs a season league-wide, whatever the feat, and it
 * lands where the user pointed: 82 games for 10+ points, 6 for 30+ points (11/25/26 files). The same rule gives every
 * other feat its own bar (41 for 15+ points, 20 for 20+, 11 for a double-double, 48 for a made three), and any run a
 * team's notes name gets its bar the same way.
 *
 * The box scores on file are ESPN's logs of this season's players back to 2016-17 (425 players on 11/25/26), not every
 * player of those seasons, so a bar is, if anything, a little low. A run that reaches the first game on file for a
 * player who was already playing in 2016-17 is longer than we can count (`atLeast`).
 */
import { streakMet } from "./featlive.js";
import { CUP_TITLE_DATES, PLAY_IN_DATES } from "../situations/results.js";

export const BAR_RANK = 50;    // a run counts once it is as long as the 50th-longest of its kind on file
export const BAR_FLOOR = 3;    // and never under three games

const T = (k, min) => ({ k, min });
/** The feats watched for every player. A run named in a team's notes with other tests is weighed by the same rule. */
export const RUN_FEATS = [
  ...[10, 15, 20, 25, 30, 35, 40].map((n) => ({ tests: [T("pts", n)], label: `${n}+ points` })),
  ...[10, 15].map((n) => ({ tests: [T("reb", n)], label: `${n}+ rebounds` })),
  ...[5, 10].map((n) => ({ tests: [T("ast", n)], label: `${n}+ assists` })),
  { tests: ["dd"], label: "a double-double" }, { tests: ["td"], label: "a triple-double" },
  { tests: [T("fg3m", 1)], label: "a made three" }, ...[2, 3, 5].map((n) => ({ tests: [T("fg3m", n)], label: `${n}+ threes` })),
  { tests: [T("blk", 1)], label: "a block" }, ...[2, 3].map((n) => ({ tests: [T("blk", n)], label: `${n}+ blocks` })),
  { tests: [T("stl", 1)], label: "a steal" }, ...[2, 3].map((n) => ({ tests: [T("stl", n)], label: `${n}+ steals` })),
  // 0.370.125 (the user's decision of 12/24, in NBA Live's note: "the Command Center owns streak cards. NBA Live will
  // remove its own once yours cover them"; its own card for this run started at 10 games): 20 points, 5 rebounds, 5 assists.
  { tests: [T("pts", 20), T("reb", 5), T("ast", 5)], label: "a 20-5-5 game" },
];
export const testsKey = (tests) => JSON.stringify(tests);
/**
 * 0.168.0 (the user, 11/26, on the scale: "your numbers seem fine … I think made three streak can start at 50.
 * double-double at 10. 30+ points at 5 and each game after since it rarely gets past 14"): bars the user set, in place
 * of the 50th-longest (which gave 48, 11 and 6).
 */
// 0.370.125 (the user, 12/24, "Your picks are good", of the figures put to him when NBA Live handed its streak cards
// over): 30+ points starts at 3, where NBA Live's own card started (his 5 of 11/26 was set while NBA Live showed the 3rd
// and 4th game; on this season's box scores through 12/23 that is 42 cards where 5 gave 18), and a 20-5-5 run at 10
// (NBA Live's number).
export const BAR_SET = { [testsKey([T("fg3m", 1)])]: 50, [testsKey(["dd"])]: 10, [testsKey([T("pts", 30)])]: 3,
  [testsKey([T("pts", 20), T("reb", 5), T("ast", 5)])]: 10 };
/**
 * 0.370.125: a run with a mark of its own, which the card names from three games off (NBA Live's rule for its own
 * card: "RECORD TIED at 20, RECORD from 21, and 'record 20 · Luka Dončić (2019)' under the card from 17"). 20-5-5: the
 * 20 is the longest since the 1976 merger (NBA Live, 12/24: "since the 1976 merger, on purpose"); the all-time mark is
 * Oscar Robertson's 29 in 1964-65 (NBA.com, 12/8/2019), which the card names too so RECORD is never read as all-time
 * (the user's pick of 12/24).
 */
export const RUN_MARKS = { [testsKey([T("pts", 20), T("reb", 5), T("ast", 5)])]: { n: 20, name: "Luka Dončić", when: "2019", since: 1976, all: { n: 29, name: "Oscar Robertson", when: "1964-65" } } };
/** The season a date falls in: "2025-26" (July on is the season ending the next year). */
export const seasonOf = (d) => { const y = Number(String(d).slice(0, 4)), a = Number(String(d).slice(5, 7)) >= 7 ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
/** 0.370.125: a run's games by season, oldest first ([["2025-26", 4], ["2026-27", 28]]); null when it is all one season. */
export function splitOf(gs, n) {
  const m = new Map();
  for (const g of (gs || []).slice(-n)) { const k = seasonOf(g.d); m.set(k, (m.get(k) || 0) + 1); }
  return m.size > 1 ? [...m] : null;
}
/** 0.370.125: one player's runs for a test, each with its dates: [{ n, start, end, active? }] (active: his latest game is in it). */
export function runsDated(games, tests) {
  const out = []; let cur = null;
  for (const g of games || []) { if (streakMet(tests, g)) { if (!cur) cur = { n: 0, start: g.d }; cur.n++; cur.end = g.d; } else if (cur) { out.push(cur); cur = null; } }
  if (cur) out.push({ ...cur, active: true });
  return out;
}
/**
 * 0.168.0 (the user, 11/26: "the leaders for 20+ points and 10+ points should get updated when they extend the streak"):
 * for these kinds the longest active run in the league is carded every game it is extended, not only at round marks.
 * The leader's bar is half the kind's (11 games for 20+ points, 41 for 10+): on 11/26 the 20+ leaders were at 16, five
 * short of 21, and would have had no card to update. The half is mine. A tie has two leaders.
 */
export const LEADER_EVERY_GAME = new Set([testsKey([T("pts", 10)]), testsKey([T("pts", 20)])]);
/** Can this run be counted in the history on file? (Starts aren't in it.) */
export const countable = (tests) => (tests || []).length > 0 && tests.every((x) => x === "dd" || x === "td" || (x && x.k && ["pts", "reb", "ast", "stl", "blk", "fg3m"].includes(x.k)));

/**
 * Every player's regular-season games played, oldest first: the history file's (type 2, minutes played, the Cup's title
 * game and the play-in left out, as the NBA and Basketball-Reference count) and then this season's.
 *   logs: player-logs-history ({ columns, players: { id: [[...]] } }), or null; pg: this season's games per player
 */
export function careerGames(logs, pg = {}) {
  const C = Object.fromEntries((logs?.columns || []).map((c, i) => [c, i])), out = {};
  for (const [id, rows] of Object.entries(logs?.players || {})) {
    out[id] = rows.filter((r) => r[C.type] === 2 && r[C.min] > 0 && !CUP_TITLE_DATES.has(r[C.date]) && !PLAY_IN_DATES.has(r[C.date]))
      .map((r) => ({ d: r[C.date], pts: r[C.pts], reb: r[C.reb], ast: r[C.ast], stl: r[C.stl], blk: r[C.blk], fg3m: r[C.fg3m], ...(C.opp != null && r[C.opp] ? { opp: r[C.opp], home: !!r[C.home] } : {}) }));   // 0.370.137: the opponent, for a run's list of games
  }
  for (const [id, gs] of Object.entries(pg || {})) {
    const have = new Set((out[id] || []).map((g) => g.d));
    out[id] = [...(out[id] || []), ...gs.filter((g) => !have.has(g.d))];
  }
  for (const id of Object.keys(out)) out[id].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return out;
}

/**
 * 0.170.0: how long each of the Streaks page's runs stood at a player's last game before this season, and the bar for each
 * kind, counted from the same box scores as the live cards (careerGames: the Cup's title game and the play-in left out).
 * The page had its own count, made once from ESPN's game logs (src/data/streak-carry-*.json), which leaves out the play-in
 * and the All-Star game but counts the Cup's title game: on 11/27/26 the home page said Gilgeous-Alexander 235 straight
 * with 10+ points, Wembanyama 77 and Lillard 66 with a made three, where NBA Live's cards and Basketball-Reference had
 * 234, 76 and 65 (each played in a title game inside his run: 12/17/24, 12/16/25).
 *   streaks: trends.js STREAKS ([key, label, test]); tests: trends.js STREAK_TESTS ({ key: featlive tests })
 *   fallback: the carry file, for a player the history file doesn't hold
 * -> { players: { id: { key: [n, from, atLeast?] } }, bars: { key: bar } }
 */
export function seasonCarry({ logs, pg = {}, streaks = [], tests = {}, fallback = null }) {
  const career = careerGames(logs, {}), players = {}, bars = {};
  for (const [id, games] of Object.entries(pg)) {
    const first = games[0]?.d, past = (career[id] || []).filter((g) => !first || g.d < first);
    if (!past.length) { if (fallback?.players?.[id]) players[id] = fallback.players[id]; continue; }
    for (const [key, , test] of streaks) {
      if (key === "start") continue;
      let n = 0;
      for (let i = past.length - 1; i >= 0 && test(past[i]); i--) n++;
      if (n >= 1) (players[id] ??= {})[key] = [n, past[past.length - n].d, ...(n === past.length && past[0].d < "2017-01-01" ? [true] : [])];
    }
  }
  const all = careerGames(logs, pg);
  for (const [key, t] of Object.entries(tests)) { const b = BAR_SET[testsKey(t)] ?? barOf(all, t); if (Number.isFinite(b)) bars[key] = b; }
  return { players, bars };
}

/** One player's runs for a test: every finished or current run's length, and the run still going (or null). */
export function runsOf(games, tests) {
  const lengths = []; let n = 0, start = null;
  for (const g of games) { if (streakMet(tests, g)) { if (!n) start = g.d; n++; } else { if (n) lengths.push(n); n = 0; start = null; } }
  if (n) lengths.push(n);
  return { lengths, active: n ? { n, start, fromFirst: start === games[0].d } : null };
}

/** The bar for a kind of run: the length of the 50th-longest on file (never under three; unreachable when there aren't 50). */
export function barOf(career, tests, rank = BAR_RANK) {
  const all = [];
  for (const gs of Object.values(career)) for (const n of runsOf(gs, tests).lengths) all.push(n);
  all.sort((a, b) => b - a);
  return all.length >= rank ? Math.max(BAR_FLOOR, all[rank - 1]) : Infinity;
}

/**
 * The runs still going that are at their bar, or one game from it.
 *   career: careerGames(); pg: this season's games (a run is followed only for a player who has played this season)
 *   extra: [{ tests, label, id, note? }] runs a team's notes name, for tests outside RUN_FEATS
 *   -> { runs: [{ id, name, team, tests, label, n, bar, start, source: "box", leader?, everyGame?, atLeast?, note? }],
 *        bars: { label: bar }, leaders: { label: { n, names } } }
 */
/**
 * 0.370.137 (the user, 12/26, 6:09 PM: "Please add a back to the streak card for 30-point games … the earlier games in the
 * streak, newest first: points, date, and opponent with vs or @ … Show up to 9 earlier games, then \"+ N more\""): the latest
 * games of a run of 30+ points (or 35+, 40+), newest first, RUN_GAMES at most: [date, points, opponent, 1 at home / 0 away / 2 neutral].
 * Only for a run whose one test is points at RUN_GAMES_MIN or more; a game with no opponent on file has "".
 */
export const RUN_GAMES = 9, RUN_GAMES_MIN = 30;
export function runGames(tests, gs, n) {
  if (!(Array.isArray(tests) && tests.length === 1 && tests[0] && tests[0].k === "pts" && tests[0].min >= RUN_GAMES_MIN) || !(n > 0)) return null;
  return gs.slice(-n).reverse().slice(0, RUN_GAMES).map((g) => [g.d, g.pts, g.opp || "", g.home ? 1 : g.neutral ? 2 : 0]);   // 2: a neutral site, written "vs" (the user, 12/26: "correct nuetral site")
}
export function longRuns({ career, pg = {}, names = {}, teamOf = () => null, extra = [] }) {
  const feats = [...RUN_FEATS], keys = new Set(feats.map((f) => testsKey(f.tests)));
  for (const x of extra) if (countable(x.tests) && !keys.has(testsKey(x.tests))) { keys.add(testsKey(x.tests)); feats.push({ tests: x.tests, label: x.label, only: new Set(extra.filter((y) => testsKey(y.tests) === testsKey(x.tests)).map((y) => String(y.id))) }); }
  const noteOf = (id, tests) => extra.find((x) => String(x.id) === String(id) && testsKey(x.tests) === testsKey(tests))?.note || null;
  const runs = [], bars = {};
  const leaders = {};
  for (const f of feats) {
    const key = testsKey(f.tests), bar = BAR_SET[key] ?? barOf(career, f.tests);
    bars[f.label] = Number.isFinite(bar) ? bar : null;
    if (!Number.isFinite(bar)) continue;
    // every active run of the kind among this season's players: the longest is the leader (a tie has two)
    const active = [];
    for (const id of Object.keys(pg)) { const gs = career[id]; if (!gs || !gs.length) continue; const a = runsOf(gs, f.tests).active; if (a) active.push({ id, gs, a }); }
    const top = active.reduce((m, x) => Math.max(m, x.a.n), 0);
    if (!f.only && top) leaders[f.label] = { n: top, names: active.filter((x) => x.a.n === top).map((x) => names[x.id] || String(x.id)) };
    const tied = active.filter((x) => x.a.n === top).length > 1;
    for (const { id, gs, a } of active) {
      if (f.only && !f.only.has(String(id))) continue;
      const note = noteOf(id, f.tests), leader = !f.only && a.n === top, every = leader && LEADER_EVERY_GAME.has(key);
      const myBar = every ? Math.min(bar, Math.ceil(bar / 2)) : bar;
      if (a.n + 1 < myBar) continue;
      runs.push({ id: String(id), name: names[id] || String(id), team: teamOf(id), tests: f.tests, label: f.label, n: a.n, bar: myBar, start: a.start, source: "box",
        ...(leader ? { leader: true, ...(tied ? { tied: true } : {}) } : {}), ...(every ? { everyGame: true } : {}),
        ...(a.fromFirst && a.start < "2017-01-01" ? { atLeast: true } : {}), ...(note ? { note } : {}), last: gs[gs.length - 1].d,
        ...(splitOf(gs, a.n) ? { seasons: splitOf(gs, a.n) } : {}), ...(RUN_MARKS[key] ? { mark: RUN_MARKS[key] } : {}), ...(runGames(f.tests, gs, a.n) ? { games: runGames(f.tests, gs, a.n) } : {}) });
    }
  }
  return { runs: runs.sort((a, b) => b.n / b.bar - a.n / a.bar), bars, leaders };
}
