/**
 * Absences (0.196.0; the user, 11/29: "players like Stephen Curry, Ja Morant, Caleb Wilson, Tyrese Haliburton have missed
 * significant time. tracking player numbers and team numbers could be an angle"). League-wide, for every key player:
 *
 *   his games missed this season (in a row now, and in all), each run's reason as the injury report printed it that day
 *   (history/injuries/<date>.json; "not on the report" when he sat without a listing), and his numbers in the games he played;
 *   his team's record, margin and ratings with him and without him;
 *   after a return: his numbers since, beside his numbers before.
 *
 * A game missed is a team game, while he was with that team, in which he didn't play (the store's few-seconds games count as
 * played). With the team: from the first game he was in its box score or on its injury report to the last (so a trade ends a
 * stint, and a player out from opening night is counted from the first report that lists him).
 *
 * A key player: 12+ points a game this season (3+ games), 15+ for his career before it (the guides), or a prominent name
 * (prep's stars, 0.5+).
 *
 *   absenceData({ rows, names, reports, careers, stars, today, since }) ->
 *     { players: [...], last: [return lines], prep: [since-return lines] }
 */
import { nameKey } from "../injuries/report.js";
import { an, md, nick } from "../text.js";

// pl row: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11 };
// team box (hb/ab): fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf
const BX = { fga: 1, fta: 5, oreb: 6, tov: 11 };
// 0.202.0 (the user, 11/30, of Jalen Johnson and Grayson Allen: "he played a bunch, missed 3 games, then returned to the
// lineup … is any of this information on this tab valuable?"): listed while out now (RUN+ in a row) or back within the team's
// last BACK_WINDOW games from an absence of BACK_RUN+; a few games missed and long since back is no longer a row.
export const ABSENCE = { ppg: 12, careerPpg: 15, star: 0.5, gp: 3, run: 3, backRun: 5, returnWindow: 10, sinceMin: 2, sinceMax: 6, beforeMin: 3, impactMin: 2, netSd: 13, mateFloor: { pts: 4, reb: 2, ast: 1.5, min: 3 } };
const r1 = (x) => Math.round(x * 10) / 10;
const sgn = (x) => (x >= 0 ? `+${x.toFixed(1)}` : `−${(-x).toFixed(1)}`);
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// 0.204.0: "Right Plantar Fasciitis" reads as a title in a sentence; it is said "right plantar fasciitis".
const cleanReason = (r) => String(r || "").replace(/^Injury\/Illness - /, "").trim().replace(/\b([A-Z])([a-z]+)\b/g, (w, a, b) => a.toLowerCase() + b);

const poss = (b, ob) => (Array.isArray(b) && Array.isArray(ob) ? (b[BX.fga] - b[BX.oreb] + b[BX.tov] + 0.44 * b[BX.fta] + ob[BX.fga] - ob[BX.oreb] + ob[BX.tov] + 0.44 * ob[BX.fta]) / 2 : null);
/** A team's record, margin and ratings over its games (each { pf, pa, poss }). */
function teamSide(gs) {
  if (!gs.length) return { g: 0, w: 0, l: 0 };
  const w = gs.filter((x) => x.pf > x.pa).length, n = gs.length;
  const withPoss = gs.filter((x) => x.poss > 0), P = withPoss.reduce((a, x) => a + x.poss, 0);
  const ortg = P ? (100 * withPoss.reduce((a, x) => a + x.pf, 0)) / P : null, drtg = P ? (100 * withPoss.reduce((a, x) => a + x.pa, 0)) / P : null;
  return { g: n, w, l: n - w, margin: r1(gs.reduce((a, x) => a + x.pf - x.pa, 0) / n), ...(ortg != null ? { ortg: r1(ortg), drtg: r1(drtg), net: r1(ortg - drtg) } : {}) };
}
/** A player's per-game numbers over his games. */
function playerSide(gs) {
  if (!gs.length) return { g: 0 };
  const s = (k) => gs.reduce((a, x) => a + (x[k] || 0), 0), n = gs.length;
  return { g: n, min: r1(s("min") / n), pts: r1(s("pts") / n), reb: r1(s("reb") / n), ast: r1(s("ast") / n), fg: [s("fgm"), s("fga")], fg3: [s("fg3m"), s("fg3a")] };
}
const fgPct = (x) => (x?.fg?.[1] ? `${((100 * x.fg[0]) / x.fg[1]).toFixed(1)}%` : null);

/** Teammates' points, rebounds, assists and minutes with him and without him, in his stint: the biggest moves each way. */
function mateMoves(mine, team, id, names = {}) {
  const F = ABSENCE.mateFloor, stat = Object.keys(F);
  const by = {};
  for (const x of mine) for (const [m, r] of Object.entries(x.g.pl)) {
    if (m === id || (r[0] === 0 ? x.g.h : x.g.a) !== team || !(r[IX.min] > 0)) continue;
    ((by[m] ??= { w: [], o: [] })[x.played ? "w" : "o"]).push(Object.fromEntries(stat.map((k) => [k, r[IX[k]] || 0])));
  }
  const ms = (a, k) => { const n = a.length, m = a.reduce((q, v) => q + v[k], 0) / n; return { m, s: n > 1 ? Math.sqrt(a.reduce((q, v) => q + (v[k] - m) ** 2, 0) / (n - 1)) : 0, n }; };
  const out = [];
  for (const [m, { w, o }] of Object.entries(by)) {
    if (w.length < 2 || o.length < 2) continue;
    const share = Math.min(1, Math.max(ms(w, "min").m, ms(o, "min").m) / 30);
    for (const k of stat) {
      const A = ms(o, k), B = ms(w, k), d = A.m - B.m;
      if (Math.abs(d) < F[k] / 2) continue;
      const t = d / Math.sqrt(Math.max(A.s, F[k]) ** 2 / A.n + Math.max(B.s, F[k]) ** 2 / B.n);
      // minutes say who took his; points, rebounds and assists say who played better or worse: those come first
      if (Math.abs(t) >= 2) out.push({ id: m, name: names[m] || m, k, without: r1(A.m), with: r1(B.m), d: r1(d), t: Math.round(t * 10) / 10, w: Math.abs(t) * share * (k === "min" ? 0.5 : 1), g: [o.length, w.length] });
    }
  }
  const best = (pos) => out.filter((x) => (x.d > 0) === pos).sort((a, b) => b.w - a.w).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, 2).map(({ w, ...x }) => x);
  return { up: best(true), down: best(false) };
}

/** 0.370.128 (the user, 12/26, of "Jordan Clarkson returned from a 10-game absence …: 4 points (2-for-4) in 15 minutes", 38th
 *  on the page: "given clarkson's playing time, was his absence worth the 38th slot?"). No: the line's score was the same for
 *  any name back from that many games. It now scales with his minutes: the average of his minutes a game before the absence
 *  and his minutes in the game back, against RETURN.full (a full-time player keeps the old score; RETURN.floor is the least a
 *  return is worth). The numbers are Claude's. */
export const RETURN = { base: 2.6, role: 0.7, full: 30, floor: 0.3 };
export function returnScore(prom, n, minBefore, minBack) {
  const mb = Number(minBefore) > 0 ? Number(minBefore) : Number(minBack) || 0;
  const role = Math.max(RETURN.floor, Math.min(1, (0.5 * mb + 0.5 * (Number(minBack) || 0)) / RETURN.full));
  return r1(RETURN.base + role * (RETURN.role + 0.9 * prom + Math.min(0.5, n / 30)));
}
export function absenceData({ rows = [], names = {}, reports = {}, careers = {}, stars = {}, today = null, since = null } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)));
  // the injury report each night, by team and name key: { status, reason }
  const rep = {};
  for (const [d, list] of Object.entries(reports || {})) for (const r of list || []) if (r?.team && r.name) (rep[d] ??= {})[`${r.team}|${nameKey(r.name)}`] = { status: r.status, reason: cleanReason(r.reason) };
  const onReport = (d, team, id) => rep[d]?.[`${team}|${nameKey(names[id] || "")}`] || null;
  // each team's games, and who appeared for it (box score)
  const T = {};
  for (const g of games) for (const [t, side, o] of [[g.h, 0, g.a], [g.a, 1, g.h]]) {
    const pf = side === 0 ? g.hs : g.as, pa = side === 0 ? g.as : g.hs;
    (T[t] ??= []).push({ g, d: g.d, opp: o, side, pf, pa, poss: side === 0 ? poss(g.hb, g.ab) : poss(g.ab, g.hb) });
  }
  const line = (g, id) => { const r = g.pl[id]; return r ? Object.fromEntries(Object.entries(IX).map(([k, i]) => [k, r[i] || 0])) : null; };
  const playedIn = (g, id) => { const r = g.pl[id]; return !!r && (r[IX.min] > 0 || (g.z || []).includes(id)); };
  const players = [];
  const ids = new Set(games.flatMap((g) => Object.keys(g.pl)));
  for (const id of ids) {
    const name = names[id];
    if (!name) continue;
    // his teams this season: every team he appeared for in a box score
    const teams = [...new Set(games.filter((g) => g.pl[id]).map((g) => (g.pl[id][0] === 0 ? g.h : g.a)))];
    // 0.370.155 (the review of 12/26, item 15, found on the way: "the list has Trey Murphy III with NOP (BKN since 12/13 by
    // our box scores)"): a team he has left is not his team. Once he is in a later box score for another team, the old
    // team's row, its return line and its since-return line are not made: "back within his team's last 10 games" was being
    // counted to the end of his time there, so the row never aged out.
    const lastFor = {};
    for (const g of games) if (g.pl[id]) { const t = g.pl[id][0] === 0 ? g.h : g.a; if (!lastFor[t] || g.d > lastFor[t]) lastFor[t] = g.d; }
    for (const team of teams) {
      if (teams.some((t) => t !== team && lastFor[t] > lastFor[team])) continue;
      const tg = T[team] || [];
      const present = (x) => (x.g.pl[id] && (x.g.pl[id][0] === 0 ? x.g.h : x.g.a) === team) || !!onReport(x.d, team, id);
      const i0 = tg.findIndex(present);
      if (i0 < 0) continue;
      let i1 = tg.length - 1;
      // left the team: after his last game present, when there are reports after it to show he's gone
      while (i1 > i0 && !present(tg[i1]) && rep[tg[i1].d]) i1--;
      const stint = tg.slice(i0, i1 + 1);
      const mine = stint.map((x) => ({ ...x, played: playedIn(x.g, id), ln: line(x.g, id), rp: onReport(x.d, team, id) }));
      const gp = mine.filter((x) => x.played);
      const ppg = gp.length ? gp.reduce((a, x) => a + x.ln.pts, 0) / gp.length : 0;
      const c = careers[id], cppg = c?.games ? c.pts / c.games : 0;
      const key = (gp.length >= ABSENCE.gp && ppg >= ABSENCE.ppg) || cppg >= ABSENCE.careerPpg || (stars[name] ?? 0) >= ABSENCE.star;
      if (!key) continue;
      // runs of missed games
      const runs = [];
      let cur = null;
      for (const x of mine) {
        if (!x.played) { if (!cur) { cur = { from: x.d, to: x.d, n: 0, reasons: [], rep: 0 }; runs.push(cur); } cur.n++; cur.to = x.d; if (rep[x.d]) cur.rep++; if (x.rp) cur.reasons.push(x.rp.reason || x.rp.status); }
        else cur = null;
      }
      const last = mine[mine.length - 1], current = last && !last.played ? runs[runs.length - 1] : null;
      const missed = mine.length - gp.length;
      // the last run of RUN+ that he has come back from, within the window of team games
      const backFrom = [...runs].reverse().find((r) => r !== current && r.n >= ABSENCE.backRun);
      const backIdx = backFrom ? mine.findIndex((x) => x.d > backFrom.to && x.played) : -1;
      const recent = backIdx >= 0 && mine.length - backIdx <= ABSENCE.returnWindow;
      if (!((current && current.n >= ABSENCE.run) || recent)) continue;
      const withG = mine.filter((x) => x.played), without = mine.filter((x) => !x.played);
      // the reason the report printed on the last night of the run ("Left Hamstring Strain"; the status when it gave none)
      const reasonOf = (r) => (r?.reasons.length ? r.reasons[r.reasons.length - 1] : "not on the injury report");
      // 0.370.33 (the user, 12/19, of "Tim Hardaway Jr. returned from a 7-game absence (not on the injury report)": "if it was
      // determined he wasn't out on any of the injury reports, then this is a return to the rotation and can be classified as
      // such"): a run with a report on file for every one of its nights and his name on none of them was not an injury; he was
      // out of the rotation. A night with no report on file leaves it undetermined, and the old words stand.
      const rotationOf = (r) => !!r && r.n > 0 && r.reasons.length === 0 && r.rep === r.n;
      const entry = {
        id, name, team, gp: gp.length, teamGames: mine.length, missed,
        current: current ? { n: current.n, from: current.from, reason: reasonOf(current), ...(rotationOf(current) ? { rotation: true } : {}) } : null,
        runs: runs.map((r) => ({ from: r.from, to: r.to, n: r.n, reason: reasonOf(r) })),
        player: playerSide(gp.map((x) => x.ln)),
        with: teamSide(withG), without: teamSide(without),
        // 0.202.0: the teammates who moved most with him out (each against his own swings, weighted by minutes)
        mates: mateMoves(mine, team, id, names),
      };
      if (backFrom && backIdx >= 0) {
        const before = mine.slice(0, mine.findIndex((x) => x.d >= backFrom.from)).filter((x) => x.played).map((x) => x.ln);
        const after = mine.slice(backIdx).filter((x) => x.played).map((x) => x.ln);
        entry.back = { from: backFrom.from, to: backFrom.to, n: backFrom.n, reason: reasonOf(backFrom), ...(rotationOf(backFrom) ? { rotation: true } : {}), on: mine[backIdx].d, before: playerSide(before), since: playerSide(after), team: teamSide(mine.slice(backIdx)), his: teamSide(mine.slice(backIdx).filter((x) => x.played)), sat: mine.slice(backIdx).filter((x) => !x.played).length };
      }
      players.push(entry);
    }
  }
  // 0.228.0 (the user, 12/3, of the page's order: "is there a rhyme or reason? just most missed games but not really how it
  // impacts the team or teammates?"). It was the longest absence first. `impact`: how far the team's net rating without him
  // is from its net rating with him, in units of what chance alone would give over that many games on each side (a team's
  // game-to-game net rating swings about ABSENCE.netSd points), so 25 points over 2 games doesn't outrank 9 over 20. It needs
  // ABSENCE.impactMin games on each side; a player with fewer keeps the old order after the rest. Both numbers are mine.
  for (const p of players) {
    const a = p.with, b = p.without, ok = a?.g >= ABSENCE.impactMin && b?.g >= ABSENCE.impactMin && a.net != null && b.net != null;
    p.impact = ok ? Math.round((100 * Math.abs(b.net - a.net) * Math.sqrt((a.g * b.g) / (a.g + b.g))) / ABSENCE.netSd) / 100 : null;
  }
  players.sort((a, b) => (b.impact ?? -1) - (a.impact ?? -1) || (b.current?.n || 0) - (a.current?.n || 0) || b.missed - a.missed);
  // 0.202.0 (the user: "team rankings for stats if there is an improvement or dropoff"): where the team's offense, defense
  // and net rating with him and without him would rank among the 30 teams' season ratings
  const season = Object.fromEntries(Object.entries(T).map(([t, l]) => [t, teamSide(l)]));
  // (against the other 29 teams: his team's own season is what's being split)
  const rankIn = (team, k, v, low) => (v == null ? null : 1 + Object.entries(season).filter(([t, x]) => t !== team && x[k] != null && (low ? x[k] < v : x[k] > v)).length);
  for (const p of players) for (const side of ["with", "without"]) {
    const x = p[side];
    if (x.ortg != null) x.rank = { off: rankIn(p.team, "ortg", x.ortg), def: rankIn(p.team, "drtg", x.drtg, true), net: rankIn(p.team, "net", x.net) };
  }

  // ---------- lines ----------
  const last = [], prep = [];
  // 0.204.0 (the user, 11/30, of "The Knicks went 4-1 (+5.4 a game, +5.4 net rating)": one stat, one number): the net
  // rating only when it says something the margin doesn't (a point or more apart).
  const recTxt = (s) => `${s.w}-${s.l}${s.margin != null ? ` (${sgn(s.margin)} a game${s.net != null && Math.abs(s.net - s.margin) >= 1 ? `, ${sgn(s.net)} net rating` : ""})` : ""}`;
  for (const p of players) {
    if (!p.back) continue;
    const b = p.back, prom = Math.min(1, (stars[p.name] ?? 0) + (p.player.pts || 0) / 30);
    const T0 = (T[p.team] || []).filter((x) => x.d >= b.from && x.d <= b.to);
    const without = teamSide(T0);
    // last night: he came back
    if (since && b.on >= since) {
      const g = (T[p.team] || []).find((x) => x.d === b.on), ln = g && line(g.g, p.id);
      if (ln) last.push({ kind: "unique", team: p.team, player: p.name, date: b.on, key: `return|${p.id}|${b.on}`, ...(b.rotation ? { rotation: true } : {}), ...(ln.pts === 0 ? { zero: { stat: "pts" } } : {}), score: returnScore(prom, b.n, b.before?.min, ln.min),
        text: `${p.name} ${b.rotation ? `returned to the rotation after ${b.n} straight games out of it (on no injury report)` : `returned from ${an(b.n)} ${b.n}-game absence (${b.reason})`}: ${pl(ln.pts, "point")} (${ln.fga ? `${ln.fgm}-for-${ln.fga}` : ln.fta ? `${ln.ftm}-for-${ln.fta} from the line` : "no shots"}) in ${pl(Math.round(ln.min), "minute")} vs ${g.opp}. The ${nick(p.team)} went ${recTxt(without)} without him` });
    }
    // tonight: his numbers since, when they've moved
    const S = b.since, B = b.before;
    // (not while he's out again: Murray came back 11/4 and has been out since 11/13)
    if (today && !p.current && b.on < today && S.g >= ABSENCE.sinceMin && S.g <= ABSENCE.sinceMax && B.g >= ABSENCE.beforeMin) {
      const dp = S.pts - B.pts, dm = S.min - B.min;
      // 0.340.2 (the 12/15/26 review, judgment call 3: Morant's "up from 15.8 on 54.2% in 26 before" read as 26 games; it was 26.0
      // minutes in 4 games): the before side says its minutes and its games, and every average keeps one decimal (the 12/2 fix
      // list, 9). The user, 12/15, of the 4 games: "4 is a fine enough baseline. three games could be fine too" (the floor stays 3).
      const f1 = (x) => Number(x).toFixed(1);
      const was = `${p.name} since ${b.rotation ? `returning to the rotation (${md(b.on)}, ${b.n} games out of it)` : `returning from his ${b.n}-game absence (${md(b.on)})`}: ${S.pts} points${fgPct(S) ? ` on ${fgPct(S)}` : ""} in ${S.min} minutes (${pl(S.g, "game")}), ${dp < 0 ? "down" : "up"} from ${B.pts}${fgPct(B) ? ` on ${fgPct(B)}` : ""} in ${B.min} before; the ${nick(p.team)} are ${b.team.w}-${b.team.l} since`;
      // the 12/26/26 review, finding 10 (Ayton, 2 games since 12/18, "the Wizards are 2-2 since"): the record is his games' own
      if (Math.abs(dp) >= 4 || Math.abs(dm) >= 5) prep.push({ kind: "shift", team: p.team, player: p.name, key: `sinceback|${p.id}`, score: r1(2.9 + 0.8 * prom + Math.min(0.6, Math.abs(dp) / 15)), was,
        text: `${p.name} since ${b.rotation ? `returning to the rotation (${md(b.on)}, ${b.n} games out of it)` : `returning from his ${b.n}-game absence (${md(b.on)})`}: ${f1(S.pts)} points${fgPct(S) ? ` on ${fgPct(S)}` : ""} in ${f1(S.min)} minutes (${pl(S.g, "game")}), ${dp < 0 ? "down" : "up"} from ${f1(B.pts)}${fgPct(B) ? ` on ${fgPct(B)}` : ""} in ${f1(B.min)} minutes (${pl(B.g, "game")}) before; ${b.sat ? `the ${nick(p.team)} are ${b.his.w}-${b.his.l} with him since (he sat ${pl(b.sat, "game")} in that time)` : `the ${nick(p.team)} are ${b.team.w}-${b.team.l} since`}` });
    }
  }
  return { players, last, prep };
}
