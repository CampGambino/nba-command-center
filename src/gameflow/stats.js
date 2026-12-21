/*
 * Season facts read from the nightly Game Flow files (docs/data/flow/<season>/<id>.json), for NBA Live's
 * bridge (docs/bridge/cc-bridge.js v5) and the Command Center. 0.59.0.
 *
 *   flowStats(entries) -> {
 *     games,
 *     quarters:     the season's best single quarters by a player (points, regulation quarters), best first
 *     halves:       the same for halves (Q1+Q2, Q3+Q4)
 *     teamQuarters: the best quarters by a team
 *     overtime (0.257.0): the best overtime periods by a player (5+ points), best first
 *     full (0.79):  { halves: [{ id, name, team, opp, h, min, pts, gameId, date }], games: [...], fives: [{ team, opp, h, names }] }
 *     by10 (0.79):  { TRI: { gp, upW, upL, downW, downL, run: [{ lead, opp, d }], longest, last } }   leading / trailing by 10+
 *     swing (0.79): [{ id, name, team, m, a, gp }]   shots to tie or take the lead in the last 90 seconds of the 4th / OT
 *     swingLog (0.292.0): { cols: SWING_COLS, sec, shots: [[…]] }   each of those shots with its game (scripts/flow.js writes
 *                   it to docs/data/swing-shots.json, not flowstats.json)
 *     rotation:     { personId: { name, team, gp, starts, out1, back, in1, out3, full1, open3, n } }   median elapsed seconds
 *                   out1  a starter's first check-out in Q1      back  his first return after it, first half
 *                   in1   a reserve's first check-in             out3  a starter's first check-out in Q3
 *                   full1 starts in which he played all of Q1   open3 starts in which he opened the 3rd quarter
 *                   n     how many games each median rests on
 *     fouls:        { personId: { name, team, gp, trouble, out, troubleIn, outIn } }  games in early foul trouble
 *                   (fouls > period) and foul-outs, with their game ids (so a card never counts tonight's game twice)
 *     leads:        { tri: { gp, blown: [..], comebacks: [..] } } leads of LEAD_MIN+ lost / deficits of LEAD_MIN+ won
 *     leftEarly:    starters who left in the first half and never returned (not foul-outs), who usually play the 2nd half
 *     leadTable:    Game Flow's "Leads & comebacks" rows for the full season (so the page needn't read every game)
 *   }
 *
 * entries: [{ row, c }] where row is the results-store game (id, d, h, a) and c the compact flow file.
 * Elapsed seconds count from the opening tip (Q2 starts at 720), the same clock as NBA Live's playToAbsT.
 */
import { expandFeeds } from "./feeds.js";
import { buildStints, REG_LEN } from "./model.js";

export const LEAD_MIN = 15;
export const CLOSE_PTS = 5;      // "close late": within 5 in the last five minutes of regulation
export const REST_LEAD = 15;     // sat the 4th with his team up this many after three: rest, not a benching
const FINISH_SEC = 90;           // "finished the game": on the floor for at least half of the last three minutes
export const TOP_N = 30;
/** 0.257.0: the Records page lists every quarter of 20+ and half of 28+ by a player (the user, 12/5). */
export const QUARTER_LIST = 20, HALF_LIST = 28;
const median = (xs) => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

/* The slice of a game's model that Game Flow's Scoring highs and Assist leaderboard read (0.60): one season file of
   these instead of every game file. Same fields, same values, as buildStints gives the page. */
export function liteModel(G) {
  return { box: { homeTeam: { teamTricode: G.box.homeTeam.teamTricode }, awayTeam: { teamTricode: G.box.awayTeam.teamTricode } }, maxP: G.maxP,
    players: G.players.filter((p) => p.played).map((p) => ({ id: p.id, name: p.name, tri: p.tri, side: p.side, played: p.played, jersey: p.jersey, ptsByPeriod: p.ptsByPeriod })),
    assists: G.assists.map((a) => ({ from: a.from, to: a.to, side: a.side, pts: a.pts })) };
}

export function gameFacts(row, c, lite) {
  const { pbp, box } = expandFeeds(c);
  const G = buildStints(pbp, box);
  if (lite) lite[String(row.id || c.id)] = liteModel(G);
  const tri = [G.teams[0].teamTricode, G.teams[1].teamTricode];
  const base = { gameId: String(row.id || c.id), date: row.d || null };
  const players = G.players.filter((p) => p.played).map((p) => {
    const st = p.stints;
    const inQ = (a, b) => st.filter((s) => s.st >= a - 1e-6 && s.st < b);
    const q1 = inQ(0, REG_LEN), first = st[0];
    let out1 = null, back = null, in1 = null, out3 = null, full1 = false, open3 = false;
    if (p.starter && first && first.st < 1e-6) {
      if (first.et < REG_LEN - 1e-6) out1 = first.et; else full1 = true;
      const next = st[1];
      if (out1 != null && next && next.st < 2 * REG_LEN) back = next.st;
      // On the floor when the second half opened (a stint that runs through the half-time seam counts).
      const s3 = st.find((s) => s.st <= 2 * REG_LEN + 1e-6 && s.et > 2 * REG_LEN + 1e-6);
      open3 = !!s3 && G.maxP >= 3;
      if (s3 && s3.et < 3 * REG_LEN - 1e-6) out3 = s3.et;
    } else if (!p.starter && first) in1 = first.st;
    const pp = p.ptsByPeriod || {};
    // 0.72.6 (fourth-quarter minutes): seconds on the floor in the 4th, and in the last three minutes of regulation.
    const on = (a, b) => st.reduce((n, s) => n + Math.max(0, Math.min(s.et, b) - Math.max(s.st, a)), 0);
    const q4 = on(3 * REG_LEN, 4 * REG_LEN), last3 = on(4 * REG_LEN - 180, 4 * REG_LEN), second = on(2 * REG_LEN, 3 * REG_LEN);
    // 0.112 (the user, 11/19, of "wasn't on the floor to finish": "is it him not on the court in the final possessions?"):
    // how long before the end of regulation he left the floor for good, so the line can say it. Stints of no length
    // (the marker at the end of a period) are not time on the floor.
    const lastOn = st.reduce((m, s) => (s.et - s.st > 1e-6 && s.st < 4 * REG_LEN ? Math.max(m, Math.min(s.et, 4 * REG_LEN)) : m), 0), gone = Math.round(4 * REG_LEN - lastOn);
    // 0.79 (the user, 11/16: "checking for players who play full halves (rare) and full games (almost never)"): on the
    // floor for every second of a half, or of the whole game with its overtimes.
    const gameLen = 4 * REG_LEN + Math.max(0, G.maxP - 4) * 300;
    const fullH1 = G.maxP >= 2 && on(0, 2 * REG_LEN) >= 2 * REG_LEN - 1, fullH2 = G.maxP >= 4 && on(2 * REG_LEN, 4 * REG_LEN) >= 2 * REG_LEN - 1;
    const fullGame = G.maxP >= 4 && on(0, gameLen) >= gameLen - 1;
    return { id: String(p.id), name: p.name, team: tri[p.side], opp: tri[1 - p.side], starter: !!p.starter, q4, last3, gone, second, fullH1, fullH2, fullGame,
      q: [1, 2, 3, 4].map((k) => pp[k] || 0), ot: Array.from({ length: Math.max(0, G.maxP - 4) }, (_, i) => pp[5 + i] || 0), out1, back, in1, out3, full1, open3, q1n: q1.length,
      lastOut: st.length ? st[st.length - 1].et : null, min: Math.round(p.calcMin || 0), mins: p.calcMin || 0, pts: p.boxPts || 0,
      trouble: !!p.troubleFrom, fouledOut: !!p.fouledOut };
  });
  // Biggest lead each side held, from the score flow (home minus away), and who won.
  let maxHome = 0, maxAway = 0;
  for (const f of G.flow) { if (f.d > maxHome) maxHome = f.d; if (-f.d > maxAway) maxAway = -f.d; }
  // 0.81: the biggest lead each side held in the 4th quarter or overtime, the margin entering the 4th included
  // (the user, 11/16: "losing a 15-point lead in the 4th quarter is noteworthy, just not one that was created in the 1st quarter").
  let enter4 = 0, lateHome = 0, lateAway = 0;
  for (const f of G.flow) { if (f.t <= 3 * REG_LEN) enter4 = f.d; else { if (f.d > lateHome) lateHome = f.d; if (-f.d > lateAway) lateAway = -f.d; } }
  lateHome = Math.max(lateHome, enter4); lateAway = Math.max(lateAway, -enter4);
  const hs = box.game.homeTeam.score, as = box.game.awayTeam.score;
  // Close late: within CLOSE_PTS at some moment of the last five minutes of regulation (the margin entering them counts).
  let entering = 0, closeLate = false;
  for (const f of G.flow) {
    if (f.t < 4 * REG_LEN - 300) entering = f.d;
    else if (f.t <= 4 * REG_LEN && Math.abs(f.d) <= CLOSE_PTS) closeLate = true;
  }
  if (Math.abs(entering) <= CLOSE_PTS) closeLate = true;
  const after3 = [0, 1].map((side) => G.per[side].filter((x) => x.p <= 3).reduce((a, x) => a + x.pts, 0));
  const teams = [0, 1].map((side) => ({ team: tri[side], opp: tri[1 - side], won: side ? hs > as : as > hs, home: side === 1, after3: after3[side] - after3[1 - side],
    neverLed: !!(G.everLed && !G.everLed[side]), neverTrailed: !!(G.everLed && !G.everLed[1 - side]),
    held: !!(G.leadState && G.leadState[side] && G.leadState[side].held), heldStrict: !!(G.leadState && G.leadState[side] && G.leadState[side].heldStrict),
    maxLead: side ? maxHome : maxAway, maxDown: side ? maxAway : maxHome, lead4: side ? lateHome : lateAway, down4: side ? lateAway : lateHome,
    q: G.per[side].filter((x) => x.p <= 4).map((x) => x.pts), score: side ? hs : as, oppScore: side ? as : hs }));
  return { ...base, players, teams, closeLate, periods: G.maxP, l2m: lastTwo(pbp, G, tri), shots: shotLog(pbp, G, tri), swing: swingShots(pbp, G) };
}

/**
 * Shots to tie or take the lead late (0.79; a post the user sent, 11/16: "6-for-7 when taking a shot to tie or take
 * the lead in the final 90 seconds of the 4th or OT"). A field goal attempt in the last SWING_SEC seconds of the 4th
 * quarter or an overtime, by a team tied or behind, that would tie the game or put it ahead if it went in (a two when
 * down 0-2, a three when down 0-3). Free throws are not counted. -> { id: { m, a, s } }
 * 0.292.0 (the user, 12/8: "shots to tie or take lead can also be chopped up as last 90 seconds, last 60 seconds, last 30
 * seconds … and provide the actual games details in a dropdown table … i would add it to players clutch page", and of the
 * score: "trailing or tied for now"): `s` keeps each shot, [period, seconds left, points behind before it (0 tied), the
 * shot's value, made 1/0, the distance the play text states or null, his team's score before it, the other team's].
 */
export const SWING_SEC = 90;
export const SWING_COLS = ["id", "name", "team", "opp", "home", "date", "gameId", "period", "left", "behind", "value", "made", "feet", "score", "oppScore", "final", "oppFinal", "won"];
function swingShots(pbp, G) {
  const A = (pbp.game && pbp.game.actions) || pbp.actions || [];
  const feet = (a) => { const m = /(\d+)-foot/.exec(a.description || ""); return m ? Number(m[1]) : null; };
  const side = {};
  for (const p of G.players) side[String(p.id)] = p.side;
  const out = {};
  let home = 0, away = 0;
  for (const a of A) {
    const isShot = a.actionType === "2pt" || a.actionType === "3pt";
    const left = clockLeft(a.clock), id = a.personId ? String(a.personId) : null, sd = id != null ? side[id] : null;
    if (isShot && a.period >= 4 && left != null && left <= SWING_SEC && sd != null) {
      const v = a.actionType === "3pt" ? 3 : 2, made = a.shotResult === "Made";
      // The score before the shot: a made shot's own row already carries its points.
      let h = home, w = away;
      if (made && a.scoreHome != null && a.scoreHome !== "") { h = Number(a.scoreHome) - (sd === 1 ? v : 0); w = Number(a.scoreAway) - (sd === 0 ? v : 0); }
      const behind = sd === 1 ? w - h : h - w;
      if (behind >= 0 && behind <= v) {
        const L = (out[id] ??= { m: 0, a: 0, s: [] }); L.a++; if (made) L.m++;
        L.s.push([Number(a.period), Math.round(left * 10) / 10, behind, v, made ? 1 : 0, feet(a), sd === 1 ? h : w, sd === 1 ? w : h]);
      }
    }
    if (a.scoreHome != null && a.scoreHome !== "") { home = Number(a.scoreHome); away = Number(a.scoreAway); }
  }
  return out;
}

/**
 * Every shot of a game, per player, in order, each with the seconds he had been on the floor when he took it (0.75; the
 * user, 11/15: "is there anyway to track consecutive made shots over multiple games… longest time without a made field
 * goal… longest time played without a free-throw attempt"). -> { id: { name, team, total (court seconds), ev: [[courtSec, "2"|"3"|"F", made]] } }
 */
function shotLog(pbp, G, tri) {
  const A = (pbp.game && pbp.game.actions) || pbp.actions || [];
  const out = {};
  const by = {};
  for (const p of G.players) if (p.played) { by[String(p.id)] = p; out[String(p.id)] = { name: p.name, team: tri[p.side], total: Math.round(p.stints.reduce((n, x) => n + (x.et - x.st), 0)), ev: [] }; }
  for (const a of A) {
    const k = a.actionType === "2pt" ? "2" : a.actionType === "3pt" ? "3" : a.actionType === "freethrow" ? "F" : null;
    const p = k && a.personId ? by[String(a.personId)] : null;
    const left = p ? clockLeft(a.clock) : null;
    if (!p || left == null || !a.shotResult) continue;
    if (a.shotResult !== "Made" && /heave/i.test(a.subType || "")) continue;   // 0.362.0: a missed heave is not his attempt (the box scores leave it out; src/espn/pbp.js)
    const per = Number(a.period) || 1;
    const t = per <= 4 ? per * REG_LEN - left : 4 * REG_LEN + (per - 4) * 300 - left;
    const on = p.stints.reduce((n, x) => n + Math.max(0, Math.min(x.et, t) - x.st), 0);
    out[String(p.id)].ev.push([Math.round(on), k, a.shotResult === "Made"]);
  }
  return out;
}

/**
 * Runs that cross games: makes in a row (field goals, threes, free throws), misses in a row, and court time since his
 * last made field goal and since his last free-throw attempt. Active runs per player (pruned to the notable), and the
 * season's longest of each for scale.
 *   games: [{ date, shots: gameFacts().shots }], any order.
 */
export const BIG_QUARTER = 20;
// 0.255.0: the shared key (src/names.js). This one kept Jr./III, so a notes list's "P.J. Washington" never met the box
// scores' "P.J. Washington Jr." and his quarters weren't counted forward.
import { nameKey as plainName } from "../names.js";
/**
 * Lists seeded from a team's notes (src/data/seeded-lists.json), counted forward (0.76; the user, 11/16, on the Suns'
 * "MOST 20+ POINT QUARTERS IN THE NBA SINCE 2016-17 (STATHEAD)"). Each row's count is the printed one plus the
 * player's quarters at that level dated after the list's `through` day.
 *   bigQuarters: flowStats().bigQuarters; teamOf: plain name -> team code, for tonight's slate
 *   -> [{ id, what, since, source, through, min, rows: [{ name, n, added, season, team }] }], rows best first
 */
export const BIG_GAME = 40;   // every game of 40+ points is kept, for seeded lists of such games (0.82)
/** The season a date (YYYY-MM-DD) belongs to: August on is the season ending the next year ("2026-11-14" -> "2026-27"),
 * but the 2020 bubble (July to October 2020) is 2019-20 (the user, 12/4: "the 2020 bubble season should be included"). */
export const seasonOfDay = (d) => { const y = +String(d).slice(0, 4), m = +String(d).slice(5, 7), a = y === 2020 && m <= 11 ? 2019 : m >= 8 ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
/**
 * 0.304.0 (the user, 12/9: "can you run the 20+ quarters list back to 1996-97?"): a list with `from: "big-quarters"` is the
 * whole count from src/data/big-quarters.json (every regular-season quarter of 20+ points since 1996-97, NBA.com's
 * play-by-play, through the last full season; tools/quarters/quarter-counts.mjs), not the five names a team's notes print.
 * Its rows are [name, count, { live }]: `live` is a player who played in one of the file's last four seasons (Damian
 * Lillard missed all of 2025-26 and is back). Only he can add this season's quarters, so a son who shares his father's
 * name key (Gary Payton and Gary Payton II; the father last played in 2006-07) never takes the father's count.
 * `whole`: this season's scorers who are not on it join it (seededCounts). Without the file such a list is left out.
 */
export const LIVE_SEASONS = 4;   // Claude's number: a player out three whole seasons and back is still matched by name
const seasonsBack = (s, k) => { const a = +String(s).slice(0, 4) - k; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
export function quarterLists(lists, file) {
  return (lists || []).flatMap((l) => {
    if (l.from !== "big-quarters") return [l];
    if (!file?.q || !file.players) return [];
    const since = l.since || file.since, n = new Map();
    for (const r of file.q) if (r[5] >= l.event.min && seasonOfDay(r[0]) >= since) n.set(r[1], (n.get(r[1]) || 0) + 1);
    const from = seasonsBack(file.through, LIVE_SEASONS - 1);
    const rows = [...n].map(([i, c]) => { const [name, , last] = file.players[i]; return [name, c, { live: last >= from }]; });
    return [{ ...l, through: file.last, whole: true, rows }];
  });
}
export function seededCounts(lists, bigQuarters, teamOf = {}, bigGames = []) {
  // A list counts quarters (20+ points) or whole games (40+ points); `only` in a game list is who can still add to it
  // (the Warriors' "40-point games by players 35+ years old": only the listed players are that old).
  // 0.304.0: a list with no rows (a whole count not yet read from its file by quarterLists) is left out
  return (lists || []).filter((l) => Array.isArray(l.rows) && ((l.event?.type === "quarter" && l.event.min >= BIG_QUARTER) || (l.event?.type === "game" && l.event.min >= BIG_GAME))).map((l) => {
    const events = (l.event.type === "game" ? bigGames : bigQuarters) || [];
    const after = (q) => q.pts >= l.event.min && String(q.date).slice(0, 10) > l.through;
    const rows = l.rows.map(([name, n, o]) => {
      const k = plainName(name);
      // 0.304.0: a player who has not played since an earlier season adds nothing (the key is shared by a son, perhaps)
      const mine = o?.live === false ? [] : events.filter((q) => plainName(q.name) === k && q.pts >= l.event.min);
      const added = mine.filter(after).length;
      // 0.163.0: how many he has this season (the events are this season's), for "the next one…" lines (src/anticipate/tonight.js seededLines)
      // 0.304.0: on a whole count, the name as this season's box scores spell it, when he has one this season (NBA.com's file
      // writes "Luka Dončić"); a notes list keeps the name it printed
      return { name: l.whole && mine.length ? mine[mine.length - 1].name : name, n: n + added, added, season: mine.length, team: teamOf[k] || null };
    });
    if (l.whole) {
      // 0.304.0: on a whole count, a player whose first such quarter (or game) is this season's joins the list
      const on = new Set(l.rows.filter(([, , o]) => o?.live !== false).map(([name]) => plainName(name))), fresh = new Map();
      for (const q of events) {
        const k = plainName(q.name);
        if (!after(q) || on.has(k)) continue;
        const f = fresh.get(k) || fresh.set(k, { name: q.name, n: 0 }).get(k);
        f.n++; f.name = q.name;
      }
      for (const [k, f] of fresh) rows.push({ name: f.name, n: f.n, added: f.n, season: f.n, team: teamOf[k] || null });
    }
    rows.sort((a, b) => b.n - a.n);
    return { id: l.id, what: l.what, since: l.since || null, source: l.source, through: l.through, min: l.event.min, ...(l.whole ? { whole: true } : {}), rows };
  });
}

export const LATE_LEAD = 15; // a lead this big in the 4th quarter or overtime (0.81)
export const SHOT_KEEP = { fg: 8, fg3: 5, ft: 20, fgMiss: 8, fg3Miss: 9, dryFg: 20 * 60, dryFt: 45 * 60 };
export function shotStreaks(games) {
  const P = {}, best = { fg: [], fg3: [], ft: [], dryFg: [], dryFt: [] };
  const fresh = (date) => ({ sec: 0, fga: 0, from: date, games: 0 });
  for (const g of [...games].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    for (const [id, x] of Object.entries(g.shots || {})) {
      const S = P[id] || (P[id] = { name: x.name, team: x.team, last: null, gp: 0, fta: 0, fg: 0, fg3: 0, ft: 0, fgMiss: 0, fg3Miss: 0, dryFg: fresh(g.date), dryFt: fresh(g.date) });
      S.team = x.team; S.last = g.date; S.gp++; S.fta += x.ev.filter((e) => e[1] === "F").length;
      const endMake = (k) => { if (S[k] >= SHOT_KEEP[k]) best[k].push({ n: S[k], name: S.name, team: S.team, from: S[`${k}From`], end: g.date }); S[k] = 0; };
      const endDry = (k, cs, mark) => { const d = S[k]; d.sec += cs - mark; if (d.sec >= SHOT_KEEP[k]) best[k].push({ sec: d.sec, fga: d.fga, name: S.name, team: S.team, from: d.from, end: g.date, games: d.games + 1 }); S[k] = fresh(g.date); };
      let markFg = 0, markFt = 0;
      for (const [cs, k, made] of x.ev) {
        if (k === "F") {
          endDry("dryFt", cs, markFt); markFt = cs;
          if (made) { if (!S.ft) S.ftFrom = g.date; S.ft++; } else endMake("ft");
          continue;
        }
        S.dryFt.fga++;
        if (made) { if (!S.fg) S.fgFrom = g.date; S.fg++; S.fgMiss = 0; endDry("dryFg", cs, markFg); markFg = cs; }
        else { endMake("fg"); if (!S.fgMiss) S.fgMissFrom = g.date; S.fgMiss++; S.dryFg.fga++; }
        if (k === "3") { if (made) { if (!S.fg3) S.fg3From = g.date; S.fg3++; S.fg3Miss = 0; } else { endMake("fg3"); if (!S.fg3Miss) { S.fg3MissFrom = g.date; S.fg3MissGp = S.gp; } S.fg3Miss++; } }
      }
      S.dryFg.sec += x.total - markFg; S.dryFg.games++;
      S.dryFt.sec += x.total - markFt; S.dryFt.games++;
    }
  }
  const players = {};
  for (const [id, S] of Object.entries(P)) {
    // 0.81: how many of his own games the run of missed threes covers (games he played: time missed with an injury doesn't count against it).
    if (S.fg3Miss) S.fg3MissGames = S.gp - (S.fg3MissGp || S.gp) + 1;
    for (const k of ["fg", "fg3", "ft"]) if (S[k] >= SHOT_KEEP[k]) best[k].push({ n: S[k], name: S.name, team: S.team, from: S[`${k}From`], end: S.last, active: true });
    for (const k of ["dryFg", "dryFt"]) if (S[k].sec >= SHOT_KEEP[k]) best[k].push({ ...S[k], name: S.name, team: S.team, end: S.last, active: true });
    if (S.fg >= SHOT_KEEP.fg || S.fg3 >= SHOT_KEEP.fg3 || S.ft >= SHOT_KEEP.ft || S.fgMiss >= SHOT_KEEP.fgMiss || S.fg3Miss >= SHOT_KEEP.fg3Miss || S.dryFg.sec >= SHOT_KEEP.dryFg || S.dryFt.sec >= SHOT_KEEP.dryFt) players[id] = S;
  }
  for (const k of ["fg", "fg3", "ft"]) best[k] = best[k].sort((a, b) => b.n - a.n).slice(0, 10);
  for (const k of ["dryFg", "dryFt"]) best[k] = best[k].sort((a, b) => b.sec - a.sec).slice(0, 10);
  return { players, best };
}

/**
 * The final two minutes (0.72.7; the user, 11/15: "clutch stats in the final 2 minutes of the 4th quarter to differentiate
 * from the final five minutes"). The league's Last Two Minute reports cover games within three points at any time in
 * the last two minutes of the 4th quarter or overtime; this is the same window: for each such period, everything from
 * 2:00 on. Clutch time (the last five minutes, within five) stays what it was.
 * -> null, or { periods, teams: [{ pf, pa }, { pf, pa }] (away, home), players: { id: { sec, pts, fgm, … pm } } }
 */
export const L2M_SEC = 120, L2M_PTS = 3;
const clockLeft = (c) => { const m = /PT(\d+)M([\d.]+)S/.exec(String(c || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function lastTwo(pbp, G, tri) {
  const A = (pbp.game && pbp.game.actions) || pbp.actions || [];
  const side = {};
  for (const p of G.players) side[String(p.id)] = p.side;
  const endOf = (per) => (per <= 4 ? per * REG_LEN : 4 * REG_LEN + (per - 4) * 300);
  const out = { periods: 0, teams: [{ pf: 0, pa: 0 }, { pf: 0, pa: 0 }], players: {} };
  const line = (id) => (out.players[id] ??= { sec: 0, pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, reb: 0, tov: 0, pm: 0 });
  for (let per = 4; per <= G.maxP; per++) {
    const acts = A.filter((a) => a.period === per);
    let entering = null, close = false;
    const inWin = [];
    for (const a of acts) {
      const left = clockLeft(a.clock);
      if (left == null || a.scoreHome == null || a.scoreHome === "") continue;
      const d = Number(a.scoreHome) - Number(a.scoreAway);
      if (left > L2M_SEC) entering = d;
      else { inWin.push({ a, left, d }); if (Math.abs(d) <= L2M_PTS) close = true; }
    }
    if (entering != null && Math.abs(entering) <= L2M_PTS) close = true;
    if (!close || !inWin.length) continue;
    out.periods++;
    const end = endOf(per), start = end - L2M_SEC;
    // Who was on the floor, and for how long.
    for (const p of G.players) {
      const sec = p.stints.reduce((n, x) => n + Math.max(0, Math.min(x.et, end) - Math.max(x.st, start)), 0);
      if (sec > 0) line(String(p.id)).sec += sec;
    }
    // On the floor at t: in a stint that has begun and not ended (at the final horn, the ones that ran to it).
    const onAt = (t) => G.players.filter((p) => p.stints.some((x) => (x.st <= t + 1e-6 && x.et > t + 1e-6) || (t >= end - 1e-6 && x.et >= end - 1e-6 && x.st < end)));
    for (const { a, left } of inWin) {
      const id = a.personId ? String(a.personId) : null, sd = id != null ? side[id] : null;
      const made = a.shotResult === "Made";
      const pts = made ? (a.actionType === "3pt" ? 3 : a.actionType === "2pt" ? 2 : a.actionType === "freethrow" ? 1 : 0) : 0;
      if (id != null && sd != null) {
        const L = line(id);
        if (a.actionType === "2pt" || a.actionType === "3pt") { L.fga++; if (made) L.fgm++; if (a.actionType === "3pt") { L.fg3a++; if (made) L.fg3m++; } }
        else if (a.actionType === "freethrow") { L.fta++; if (made) L.ftm++; }
        else if (a.actionType === "rebound") L.reb++;
        else if (a.actionType === "turnover") L.tov++;
        L.pts += pts;
      }
      if (pts && sd != null) {
        out.teams[sd].pf += pts; out.teams[1 - sd].pa += pts;
        for (const p of onAt(end - left)) line(String(p.id)).pm += p.side === sd ? pts : -pts;
      }
    }
  }
  return out.periods ? out : null;
}

export const OUT_Q = 10, OUT_H = 20;   // 0.245.0: the least a player's quarter or half needs to count as outscoring a team
// 0.251.0: a shot's zone: 0 within 5 feet of the rim, 1 a three, 2 a corner three (also a three), -1 anything else.
// Court coordinates: x 0-50 across, the rim at (25, 1); a corner three is within 3 feet of a sideline and 10 of the baseline.
export function zoneOf(ty, x, y, dist) {
  if (ty === "3pt") return x != null && y != null && (x <= 3 || x >= 47) && y <= 10 ? 2 : 1;
  const d = dist != null ? dist : x != null && y != null ? Math.hypot(x - 25, y - 1) : null;
  return d != null && d <= 5 ? 0 : -1;
}
// 0.251.0 (the user, 12/5: "Good think on closing a game (which only matters if a key starter isn't injured, but that's hard
// to differentiate which non typical closer is replacing the injury common player. Also only matters if the game is close
// enough for coach to warrant typical rotations to try to win game)"): a player who finished each of his team's last
// CLOSER.recent close games (within 5 in the last five minutes; on the floor 90+ seconds of the last three) after finishing
// at most a third of the CLOSER.before or more earlier ones he played in, while every usual closer (CLOSER.usual of the
// earlier ones) played in all of them, and one of those usual closers played in all of them and finished one at most: a
// coach's choice, not an injury's. In the season through 12/4, 33 players took over a closing spot; 24 of them while a
// usual closer was out.
export const CLOSER = { recent: 3, before: 3, minPlayed: 2, share: 1 / 3, usual: 0.6 };
export function newClosers(closeG, names = {}) {
  const out = [];
  for (const [team, gs] of Object.entries(closeG)) {
    const G = [...gs].sort((a, b) => a.d.localeCompare(b.d)), recent = G.slice(-CLOSER.recent), before = G.slice(0, -CLOSER.recent);
    if (recent.length < CLOSER.recent || before.length < CLOSER.before) continue;
    const usual = [...new Set(before.flatMap((g) => g.fin))].filter((u) => before.filter((g) => g.fin.includes(u)).length >= CLOSER.usual * before.length);
    if (usual.some((u) => recent.some((g) => !g.played.includes(u)))) continue;             // a usual closer missed one: the injury's choice
    const displaced = usual.filter((u) => recent.filter((g) => g.fin.includes(u)).length <= 1);
    if (!displaced.length) continue;
    for (const id of recent[0].fin) {
      if (!recent.every((g) => g.fin.includes(id))) continue;
      const bp = before.filter((g) => g.played.includes(id)), bf = bp.filter((g) => g.fin.includes(id)).length;
      if (bp.length < CLOSER.minPlayed || bf / bp.length > CLOSER.share) continue;
      out.push({ team, id, name: names[id] || id, dates: recent.map((g) => g.d), before: [bf, bp.length],
        displaced: displaced.map((u) => ({ id: u, name: names[u] || u, closed: [before.filter((g) => g.fin.includes(u)).length, before.filter((g) => g.played.includes(u)).length], recent: recent.filter((g) => g.fin.includes(u)).length })) });
    }
  }
  return out;
}
/** 0.370.59: how many of a team's games (their dates) came after the day a player last played for it. */
export const gamesSat = (dates, last) => (last ? (dates || []).filter((d) => d > last).length : 0);

export function flowStats(entries, lite = null) {
  const outscored = [];   // 0.245.0: a player's quarter (10+) or half (20+) worth more than the other team's whole quarter or half
  const quarters = [], halves = [], teamQuarters = [], overtime = [], rot = {}, fouls = {}, leads = {}, table = {}, early = [], fourth = {};
  const qsum = {}, bigGames = [];
  const full = { halves: [], games: [], fives: [] }, swing = {}, led = {}, swingLog = [];
  const shotGames = [];
  const l2m = { games: 0, players: {}, teams: {} };
  const L2K = ["sec", "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "tov", "pm"];
  let games = 0;
  const duos = {}, zones = { teams: {}, players: {} }, closeG = {}, closeNames = {}, teamDates = {};
  for (const { row, c } of entries) {
    let F;
    try { F = gameFacts(row, c, lite); } catch { continue; }
    games++;
    const at = { gameId: F.gameId, date: F.date };
    // 0.250.0: who assisted whom (the user, 12/5, of Game Flow's assist network: "the rest reads good"): every made shot
    // with its assist, by passer and scorer; the date of each pair's latest game and how many it had that night.
    if (Array.isArray(c?.a) && Array.isArray(c?.t)) {
      const nm = {}; for (const t of c.t) for (const p of t.p || []) nm[p[0]] = p[5];
      for (const r of c.a) {
        const ty = c.d?.[r[3]], tm = r[2], pid = r[5], ast = r[11];
        if ((ty !== "2pt" && ty !== "3pt") || !r[6] || !ast || (tm !== 0 && tm !== 1)) continue;
        const k = ast + ">" + pid, P = duos[k] || (duos[k] = { a: String(ast), s: String(pid), aName: nm[ast] || "", sName: nm[pid] || "", team: c.t[tm].tri, n: 0, d: null, nd: 0 });
        P.team = c.t[tm].tri; P.n++;
        if (P.d === F.date) P.nd++; else if (!P.d || F.date > P.d) { P.d = F.date; P.nd = 1; }
      }
    }
    // 0.251.0: who finished each close game, for new closers (closers below)
    if (F.closeLate) for (const t of F.teams) {
      const ps = F.players.filter((p) => p.team === t.team);
      (closeG[t.team] || (closeG[t.team] = [])).push({ d: F.date, fin: ps.filter((p) => p.last3 >= FINISH_SEC).map((p) => p.id), played: ps.filter((p) => p.mins > 0).map((p) => p.id) });
      for (const p of ps) closeNames[p.id] = p.name;
    }
    // 0.251.0: shots by zone (the user, 12/5: "is it possible to separate paint and within five feet of the rim? ill take the
    // player data too"): made and tried within 5 feet (the play text's distance, else the court coordinates: the rim is at
    // (25, 1), checked against the text's distance on 24,000 shots, 0.4 ft apart on average), threes and corner threes, each
    // team's for and against and each player's, game by game.
    if (Array.isArray(c?.a) && Array.isArray(c?.t) && c.t.length === 2) {
      const T = c.t.map(() => [0, 0, 0, 0, 0, 0]), P = {};
      for (const r of c.a) {
        const ty = c.d?.[r[3]], tm = r[2];
        if ((ty !== "2pt" && ty !== "3pt") || (tm !== 0 && tm !== 1)) continue;
        const z = zoneOf(ty, r[9], r[10], r[12]); if (z < 0) continue;
        const row = P[r[5]] || (P[r[5]] = [0, 0, 0, 0, 0, 0]);
        for (const o of [T[tm], row]) { o[z * 2 + 1]++; if (r[6]) o[z * 2]++; if (z === 2) { o[3]++; if (r[6]) o[2]++; } }
      }
      c.t.forEach((t, i) => {
        const o = c.t[1 - i].tri;
        (zones.teams[t.tri] || (zones.teams[t.tri] = [])).push([F.date, o, ...T[i], ...T[1 - i]]);
        for (const p of t.p || []) if (p[3]) (zones.players[p[0]] || (zones.players[p[0]] = { name: p[5], team: t.tri, g: [] })).g.push([F.date, o, ...(P[p[0]] || [0, 0, 0, 0, 0, 0])]);
        for (const p of t.p || []) if (p[3] && zones.players[p[0]]) zones.players[p[0]].team = t.tri;
      });
    }
    // 0.79: full halves and full games, and a team whose five all played a whole half.
    for (const p of F.players) {
      for (const h of [1, 2]) if (p[h === 1 ? "fullH1" : "fullH2"]) full.halves.push({ id: p.id, name: p.name, team: p.team, opp: p.opp, h, min: p.min, pts: p.pts, ...at });
      if (p.fullGame) full.games.push({ id: p.id, name: p.name, team: p.team, opp: p.opp, min: p.min, pts: p.pts, ot: Math.max(0, F.periods - 4), ...at });
    }
    for (const t of F.teams) for (const h of [1, 2]) {
      const five = F.players.filter((p) => p.team === t.team && p[h === 1 ? "fullH1" : "fullH2"]);
      if (five.length >= 5) full.fives.push({ team: t.team, opp: t.opp, h, names: five.map((p) => p.name), ...at });
    }
    // 0.81: every player's points by quarter over the season, for the finder (a scorer's three quarters against the league's full games).
    for (const p of F.players) {
      if (!(p.mins > 0)) continue;
      const Q = qsum[p.id] || (qsum[p.id] = { name: p.name, team: p.team, gp: 0, q: [0, 0, 0, 0], pts: 0 });
      Q.team = p.team; Q.gp++; Q.pts += p.pts; p.q.forEach((v, k) => { Q.q[k] += v; });
      if (p.pts >= BIG_GAME) bigGames.push({ pts: p.pts, id: p.id, name: p.name, team: p.team, date: F.date });   // 0.82: for lists of 40-point games counted forward
    }
    for (const [id, x] of Object.entries(F.swing || {})) {
      const who = F.players.find((p) => p.id === id); if (!who) continue;
      const S = swing[id] || (swing[id] = { id, name: who.name, team: who.team, m: 0, a: 0, gp: 0 });
      S.team = who.team; S.m += x.m; S.a += x.a; S.gp++;
      // 0.292.0: every such shot, with the game it was in (the Clutch page's list, docs/data/swing-shots.json)
      const T = F.teams.find((t) => t.team === who.team);
      for (const z of x.s || []) swingLog.push([id, who.name, who.team, who.opp, T?.home ? 1 : 0, F.date, F.gameId, ...z, T ? T.score : null, T ? T.oppScore : null, T?.won ? 1 : 0]);
    }
    for (const p of F.players) {
      // A starter who left in the first half and never came back (not a foul-out): injury news, more often than not.
      if (p.starter && p.lastOut != null && p.lastOut < 2 * REG_LEN - 1e-6 && !p.fouledOut)
        early.push({ id: p.id, name: p.name, team: p.team, opp: p.opp, out: p.lastOut, min: p.min, pts: p.pts, ...at });
      p.q.forEach((pts, k) => { if (pts >= 10) quarters.push({ pts, id: p.id, name: p.name, team: p.team, opp: p.opp, q: k + 1, ...at }); });
      (p.ot || []).forEach((pts, k) => { if (pts >= 5) overtime.push({ pts, id: p.id, name: p.name, team: p.team, opp: p.opp, q: k + 5, ...at }); });   // 0.257.0
      // 0.245.0 (the user, 12/4: "wiggins outscored the 76ers in the 4th quarter. where is the alert?")
      { const O = F.teams.find((t) => t.team === p.opp), oq = O ? O.q : null;
        if (oq) {
          p.q.forEach((pts, k) => { if (k < 4 && pts >= OUT_Q && pts > (oq[k] || 0)) outscored.push({ pts, oppPts: oq[k] || 0, id: p.id, name: p.name, team: p.team, opp: p.opp, q: k + 1, ...at }); });
          [[0, 1], [2, 3]].forEach(([a, b], h) => { const pts = p.q[a] + p.q[b], o = (oq[a] || 0) + (oq[b] || 0); if (pts >= OUT_H && pts > o) outscored.push({ pts, oppPts: o, id: p.id, name: p.name, team: p.team, opp: p.opp, h: h + 1, ...at }); });
        } }
      [[0, 1], [2, 3]].forEach(([a, b], h) => { const pts = p.q[a] + p.q[b]; if (pts >= 15) halves.push({ pts, id: p.id, name: p.name, team: p.team, opp: p.opp, h: h + 1, ...at }); });
      const R = rot[p.id] || (rot[p.id] = { name: p.name, team: p.team, gp: 0, starts: 0, full1: 0, open3: 0, _min: 0, _o1: [], _b: [], _i1: [], _o3: [] });
      R.team = p.team; R.gp++; R._min += p.mins || 0;
      if (F.date && (!R._last || F.date >= R._last)) { R._last = F.date; R._lastTeam = p.team; }     // 0.370.59: `sat`, below
      if (p.starter) R.starts++;
      if (p.full1) R.full1++;
      if (p.open3) R.open3++;
      if (p.out1 != null) R._o1.push(p.out1);
      if (p.back != null) R._b.push(p.back);
      if (p.in1 != null) R._i1.push(p.in1);
      if (p.out3 != null) R._o3.push(p.out3);
      // 0.72.6: a starter's fourth quarters. Sat it out (still playing after halftime, not fouled out), and whether he
      // was on the floor to finish the games that were close late.
      if (p.starter && F.periods >= 4 && p.second > 0 && !(p.fouledOut && p.q4 === 0)) {
        const Q = fourth[p.id] || (fourth[p.id] = { name: p.name, team: p.team, gs: 0, sat: 0, satLed: 0, satW: 0, satMargin: 0, satMin: null, satClose: 0, satPts: 0, satIn: [], close: 0, closed: 0, ends: [] });
        const T = F.teams.find((t) => t.team === p.team);
        if (Q.team !== p.team) Object.assign(Q, { team: p.team, gs: 0, sat: 0, satLed: 0, satW: 0, satMargin: 0, satMin: null, satClose: 0, satPts: 0, satIn: [], close: 0, closed: 0, ends: [] });   // traded: his new team's games only
        Q.gs++;
        if (p.q4 === 0) {
          Q.sat++; Q.satPts += p.pts; Q.satIn.push(F.gameId);
          if (T) { if (T.after3 >= REST_LEAD) Q.satLed++; if (T.won) Q.satW++; Q.satMargin += T.score - T.oppScore; const m = Math.abs(T.score - T.oppScore); Q.satMin = Q.satMin == null ? m : Math.min(Q.satMin, m); }
          if (F.closeLate) Q.satClose++;
        }
        if (F.closeLate) { const fin = p.last3 >= FINISH_SEC; Q.close++; if (fin) Q.closed++; Q.ends.push({ date: F.date, opp: p.opp, fin, gameId: F.gameId, ...(fin ? {} : { gone: p.gone }) }); }
      }
      const Fo = fouls[p.id] || (fouls[p.id] = { name: p.name, team: p.team, gp: 0, trouble: 0, out: 0, troubleIn: [], outIn: [] });
      Fo.team = p.team; Fo.gp++;
      if (p.trouble) { Fo.trouble++; Fo.troubleIn.push(F.gameId); }
      if (p.fouledOut) { Fo.out++; Fo.outIn.push(F.gameId); }
    }
    shotGames.push({ date: F.date, shots: F.shots });
    if (F.l2m) {
      l2m.games++;
      const names = Object.fromEntries(F.players.map((p) => [p.id, p]));
      for (const [id, x] of Object.entries(F.l2m.players)) {
        const who = names[id]; if (!who) continue;
        const P = l2m.players[id] || (l2m.players[id] = { id, name: who.name, team: who.team, gp: 0, ...Object.fromEntries(L2K.map((k) => [k, 0])) });
        P.team = who.team; P.gp++;
        for (const k of L2K) P[k] += x[k];
      }
      F.teams.forEach((t, side) => {
        const T = l2m.teams[t.team] || (l2m.teams[t.team] = { team: t.team, games: 0, w: 0, l: 0, pts: 0, opp: 0, pm: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, reb: 0, tov: 0 });
        T.games++; if (t.won) T.w++; else T.l++;
        T.pts += F.l2m.teams[side].pf; T.opp += F.l2m.teams[side].pa; T.pm = T.pts - T.opp;
        for (const [id, x] of Object.entries(F.l2m.players)) if (names[id]?.team === t.team) for (const k of ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "tov"]) T[k] += x[k];
      });
    }
    for (const t of F.teams) {
      t.q.forEach((pts, k) => teamQuarters.push({ pts, team: t.team, opp: t.opp, q: k + 1, ...at }));
      const L = leads[t.team] || (leads[t.team] = { gp: 0, blown: [], comebacks: [] });
      L.gp++;
      if (F.date) (teamDates[t.team] ??= []).push(F.date);
      // 0.79 (posts the user sent, 11/16: "4-5 when leading by 10+ points this season", "blown a double-digit lead in 3
      // straight games"): each game's biggest lead and deficit with its result, oldest first after the sort below.
      (led[t.team] ??= []).push({ d: F.date, opp: t.opp, won: t.won, lead: t.maxLead, down: t.maxDown, lead4: t.lead4 || 0, down4: t.down4 || 0, gameId: F.gameId });
      if (!t.won && t.maxLead >= LEAD_MIN) L.blown.push({ lead: t.maxLead, lead4: t.lead4 || 0, opp: t.opp, score: t.score + "-" + t.oppScore, ...at });
      if (t.won && t.maxDown >= LEAD_MIN) L.comebacks.push({ down: t.maxDown, down4: t.down4 || 0, opp: t.opp, score: t.score + "-" + t.oppScore, ...at });
      // Game Flow's "Leads & comebacks" table for the full season, the same counts the page makes (renderStreaks).
      const T = table[t.team] || (table[t.team] = { tri: t.team, gp: 0, pf: 0, pa: 0, neverLed: 0, neverTrailed: 0, held: 0, heldStrict: 0, wire: 0, wireGames: [], blown10: 0, comeback10: 0, bigBlown: null, bigComeback: null, games10: { comeback10: [], blown10: [], neverTrailed: [], neverLed: [] } });
      T.gp++; T.pf += t.score; T.pa += t.oppScore;
      // 0.249.0: each count's games, [date, opp, margin, score, home], for "last night made it N, the most in the NBA"
      // (the user, 12/5, of NBA Communications' "the Hawks' eighth win this season after trailing by double digits, an NBA high")
      const g10 = (k, m) => T.games10[k].push([F.date, t.opp, m, t.score + "-" + t.oppScore, !!t.home]);
      if (t.neverLed) { T.neverLed++; g10("neverLed", t.maxDown); }
      if (t.neverTrailed) { T.neverTrailed++; g10("neverTrailed", t.maxLead); }
      if (!t.won && t.maxLead >= 10) g10("blown10", t.maxLead);
      if (t.won && t.maxDown >= 10) g10("comeback10", t.maxDown);
      if (t.held) T.held++;
      if (t.heldStrict) T.heldStrict++;
      // 0.208.17 (the Screwball list: "wire-to-wire wins with the season count"): scored first and was never behind or
      // level again: never trailed and never tied after going ahead (the model's neverTrailed and heldStrict together)
      if (t.neverTrailed && t.heldStrict) { T.wire++; T.wireGames.push({ d: F.date, opp: t.opp, home: t.home, score: t.score + "-" + t.oppScore, gameId: F.gameId }); }
      // noon Eastern, so the page's local date is the game's date anywhere in the Americas
      const vs = { opp: t.opp, date: F.date ? F.date + "T17:00:00Z" : null, home: t.home, score: t.score + "-" + t.oppScore };
      if (!t.won && t.maxLead >= 10) { T.blown10++; if (!T.bigBlown || t.maxLead > T.bigBlown.n) T.bigBlown = { n: t.maxLead, ...vs }; }
      if (t.won && t.maxDown >= 10) { T.comeback10++; if (!T.bigComeback || t.maxDown > T.bigComeback.n) T.bigComeback = { n: t.maxDown, ...vs }; }
    }
  }
  const top = (xs) => xs.sort((a, b) => b.pts - a.pts || String(a.date).localeCompare(String(b.date))).slice(0, TOP_N);
  // 0.257.0 (the user, 12/5: "cap the points in a quarter table at 20 and the points in a half at 28 for players"): every
  // quarter of 20+ and half of 28+ is kept, however many, besides the top TOP_N that NBA Live's bridge places against.
  const topOr = (xs, floor) => xs.sort((a, b) => b.pts - a.pts || String(a.date).localeCompare(String(b.date))).filter((x, i) => i < TOP_N || x.pts >= floor);
  const rotation = {};
  for (const [id, R] of Object.entries(rot)) {
    // mpg (0.72.2): the bridge's foul-trouble card is for starters and for 25.0 minutes a game or more.
    rotation[id] = { name: R.name, team: R.team, gp: R.gp, starts: R.starts, mpg: R.gp ? Math.round(R._min / R.gp * 10) / 10 : 0, full1: R.full1, open3: R.open3,
      out1: median(R._o1), back: median(R._b), in1: median(R._i1), out3: median(R._o3),
      n: { out1: R._o1.length, back: R._b.length, in1: R._i1.length, out3: R._o3.length },
      // 0.370.59 (the 12/21 audit, finding 4): the games of the team he last played for since he last played, 0 when he
      // was in its latest one. The bridge's "hasn't checked in" card is not for a reserve who has sat two or more
      // (Royce O'Neale had the card in seven straight Charlotte games in December and played in none).
      sat: gamesSat(teamDates[R._lastTeam], R._last) };
  }
  for (const id of Object.keys(fouls)) if (!fouls[id].trouble && !fouls[id].out) delete fouls[id];
  // Fourth quarters: games oldest first; `miss` is his current run of close games he didn't finish.
  for (const [id, Q] of Object.entries(fourth)) {
    Q.ends.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    let miss = 0;
    for (let i = Q.ends.length - 1; i >= 0 && !Q.ends[i].fin; i--) miss++;
    Q.miss = miss; Q.ends = Q.ends.slice(-6);
    if (Q.sat < 2 && Q.close < 3) delete fourth[id];
  }
  // Only those who usually play the second half: a rest-day starter pulled at the half is no story.
  const leftEarly = early.filter((e) => { const r = rotation[e.id]; return r && r.starts >= 3 && (r.open3 || 0) >= 0.7 * r.starts; })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  // 0.76: every 20-point quarter of the season (not only the 30 best), so a list counted from a date can be kept current.
  const bigQuarters = quarters.filter((q) => q.pts >= BIG_QUARTER).map(({ pts, id, name, team, q, date }) => ({ pts, id, name, team, q, date })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.pts - a.pts));
  // Record when leading / trailing by 10+, and the current run of games lost after leading by 10+ (0 = the last game wasn't one).
  const by10 = {};
  for (const [tri, gs] of Object.entries(led)) {
    gs.sort((a, b) => String(a.d).localeCompare(String(b.d)));
    const up = gs.filter((g) => g.lead >= 10), dn = gs.filter((g) => g.down >= 10);
    const run = [];
    for (let i = gs.length - 1; i >= 0 && !gs[i].won && gs[i].lead >= 10; i--) run.unshift({ lead: gs[i].lead, opp: gs[i].opp, d: gs[i].d });
    let longest = 0, cur = 0;
    for (const g of gs) { cur = !g.won && g.lead >= 10 ? cur + 1 : 0; if (cur > longest) longest = cur; }
    // 0.82 (the Warriors' notes, 11/16: "four consecutive comeback wins after trailing by 10-or-more points"): the
    // mirror image, games in a row won after trailing by 10+.
    const backRun = [];
    for (let i = gs.length - 1; i >= 0 && gs[i].won && gs[i].down >= 10; i--) backRun.unshift({ down: gs[i].down, opp: gs[i].opp, d: gs[i].d });
    let longestBack = 0, curB = 0;
    for (const g of gs) { curB = g.won && g.down >= 10 ? curB + 1 : 0; if (curB > longestBack) longestBack = curB; }
    // 0.81: the same for a lead of LATE_LEAD+ held in the 4th quarter or overtime (the margin entering the 4th counts).
    const late = gs.filter((g) => g.lead4 >= LATE_LEAD), lateDn = gs.filter((g) => g.down4 >= LATE_LEAD);
    by10[tri] = { gp: gs.length, upW: up.filter((g) => g.won).length, upL: up.filter((g) => !g.won).length, downW: dn.filter((g) => g.won).length, downL: dn.filter((g) => !g.won).length, run, longest, backRun, longestBack, last: gs.length ? gs[gs.length - 1].d : null,
      lateW: late.filter((g) => g.won).length, lateLost: late.filter((g) => !g.won).map((g) => ({ lead: g.lead4, opp: g.opp, d: g.d })), lateWon: lateDn.filter((g) => g.won).map((g) => ({ down: g.down4, opp: g.opp, d: g.d })) };
  }
  const byDate = (a, b) => String(b.date).localeCompare(String(a.date));
  full.halves.sort(byDate); full.games.sort(byDate); full.fives.sort(byDate);
  const swingTop = Object.values(swing).filter((x) => x.a >= 2).sort((a, b) => b.m - a.m || a.a - b.a).slice(0, 40);
  outscored.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // 0.250.0: the league's top passer-to-scorer pairs (a pair whose count is tied with the 40th stays)
  const duoList = Object.values(duos).sort((a, b) => b.n - a.n || a.aName.localeCompare(b.aName));
  const duoTop = duoList.filter((x, i) => i < 40 || x.n === duoList[39]?.n);
  // 0.251.0: zones. Teams: every game [date, opp, rim made, tried, threes made, tried, corner threes made, tried, then the
  // same six for the opponent]. Players: the 40 with the most makes a game in each zone (10+ games), every game he played.
  const ZK = ["rim", "fg3", "c3"], zp = Object.entries(zones.players).filter(([, x]) => x.g.length >= 10), keepP = new Set();
  ZK.forEach((k, z) => zp.map(([id, x]) => [id, x.g.reduce((a, g) => a + g[2 + z * 2], 0) / x.g.length]).sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([id]) => keepP.add(id)));
  const zonesOut = { keys: ZK, cols: ["date", "opp", "rimM", "rimA", "fg3M", "fg3A", "c3M", "c3A"], teams: zones.teams,
    players: Object.fromEntries([...keepP].map((id) => [id, zones.players[id]])) };
  return { games, leadMin: LEAD_MIN, by10, qsum, outscored, duos: duoTop, zones: zonesOut, closers: newClosers(closeG, closeNames), bigGames, full, swing: swingTop, swingLog: { cols: SWING_COLS, sec: SWING_SEC, shots: swingLog.sort((a, b) => String(a[5]).localeCompare(String(b[5])) || String(a[6]).localeCompare(String(b[6])) || a[7] - b[7] || b[8] - a[8]) }, leadTable: Object.values(table), leftEarly, bigQuarters, quarters: topOr(quarters, QUARTER_LIST), halves: topOr(halves, HALF_LIST), teamQuarters: top(teamQuarters), overtime: top(overtime), rotation, fouls, leads, fourth, shots: shotStreaks(shotGames),
    l2m: { games: l2m.games, teams: l2m.teams, players: Object.values(l2m.players).map((p) => ({ ...p, sec: Math.round(p.sec), min: Math.round(p.sec / 6) / 10, ast: null, stl: null, blk: null })).sort((a, b) => b.pts - a.pts) } };
}

/* The place a value would take on a best-first list: 1 = the best. Ties share the place. */
export function placeOn(list, v) {
  return list.filter((x) => x.pts > v).length + 1;
}
