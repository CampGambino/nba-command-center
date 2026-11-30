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
import { md, nick } from "../text.js";

// pl row: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11 };
// team box (hb/ab): fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf
const BX = { fga: 1, fta: 5, oreb: 6, tov: 11 };
export const ABSENCE = { ppg: 12, careerPpg: 15, star: 0.5, gp: 3, run: 3, total: 5, returnWindow: 10, sinceMin: 2, sinceMax: 6, beforeMin: 3 };
const r1 = (x) => Math.round(x * 10) / 10;
const sgn = (x) => (x >= 0 ? `+${x.toFixed(1)}` : `−${(-x).toFixed(1)}`);
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const cleanReason = (r) => String(r || "").replace(/^Injury\/Illness - /, "").trim();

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
    for (const team of teams) {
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
        if (!x.played) { if (!cur) { cur = { from: x.d, to: x.d, n: 0, reasons: [] }; runs.push(cur); } cur.n++; cur.to = x.d; if (x.rp) cur.reasons.push(x.rp.reason || x.rp.status); }
        else cur = null;
      }
      const last = mine[mine.length - 1], current = last && !last.played ? runs[runs.length - 1] : null;
      const missed = mine.length - gp.length;
      // the last run of RUN+ that he has come back from, within the window of team games
      const backFrom = [...runs].reverse().find((r) => r !== current && r.n >= ABSENCE.run);
      const backIdx = backFrom ? mine.findIndex((x) => x.d > backFrom.to && x.played) : -1;
      const recent = backIdx >= 0 && mine.length - backIdx <= ABSENCE.returnWindow;
      if (!((current && current.n >= ABSENCE.run) || missed >= ABSENCE.total || recent)) continue;
      const withG = mine.filter((x) => x.played), without = mine.filter((x) => !x.played);
      // the reason the report printed on the last night of the run ("Left Hamstring Strain"; the status when it gave none)
      const reasonOf = (r) => (r?.reasons.length ? r.reasons[r.reasons.length - 1] : "not on the injury report");
      const entry = {
        id, name, team, gp: gp.length, teamGames: mine.length, missed,
        current: current ? { n: current.n, from: current.from, reason: reasonOf(current) } : null,
        runs: runs.map((r) => ({ from: r.from, to: r.to, n: r.n, reason: reasonOf(r) })),
        player: playerSide(gp.map((x) => x.ln)),
        with: teamSide(withG), without: teamSide(without),
      };
      if (backFrom && backIdx >= 0) {
        const before = mine.slice(0, mine.findIndex((x) => x.d >= backFrom.from)).filter((x) => x.played).map((x) => x.ln);
        const after = mine.slice(backIdx).filter((x) => x.played).map((x) => x.ln);
        entry.back = { from: backFrom.from, to: backFrom.to, n: backFrom.n, reason: reasonOf(backFrom), on: mine[backIdx].d, before: playerSide(before), since: playerSide(after), team: teamSide(mine.slice(backIdx)) };
      }
      players.push(entry);
    }
  }
  players.sort((a, b) => (b.current?.n || 0) - (a.current?.n || 0) || b.missed - a.missed);

  // ---------- lines ----------
  const last = [], prep = [];
  const recTxt = (s) => `${s.w}-${s.l}${s.margin != null ? ` (${sgn(s.margin)} a game${s.net != null ? `, ${sgn(s.net)} net rating` : ""})` : ""}`;
  for (const p of players) {
    if (!p.back) continue;
    const b = p.back, prom = Math.min(1, (stars[p.name] ?? 0) + (p.player.pts || 0) / 30);
    const T0 = (T[p.team] || []).filter((x) => x.d >= b.from && x.d <= b.to);
    const without = teamSide(T0);
    // last night: he came back
    if (since && b.on >= since) {
      const g = (T[p.team] || []).find((x) => x.d === b.on), ln = g && line(g.g, p.id);
      if (ln) last.push({ kind: "unique", team: p.team, player: p.name, date: b.on, key: `return|${p.id}|${b.on}`, score: r1(3.3 + 0.9 * prom + Math.min(0.5, b.n / 30)),
        text: `${p.name} returned from a ${b.n}-game absence (${b.reason}): ${pl(ln.pts, "point")} (${ln.fgm}-for-${ln.fga}) in ${pl(Math.round(ln.min), "minute")} vs ${g.opp}. The ${nick(p.team)} went ${recTxt(without)} without him` });
    }
    // tonight: his numbers since, when they've moved
    const S = b.since, B = b.before;
    // (not while he's out again: Murray came back 11/4 and has been out since 11/13)
    if (today && !p.current && b.on < today && S.g >= ABSENCE.sinceMin && S.g <= ABSENCE.sinceMax && B.g >= ABSENCE.beforeMin) {
      const dp = S.pts - B.pts, dm = S.min - B.min;
      if (Math.abs(dp) >= 4 || Math.abs(dm) >= 5) prep.push({ kind: "shift", team: p.team, player: p.name, key: `sinceback|${p.id}`, score: r1(2.9 + 0.8 * prom + Math.min(0.6, Math.abs(dp) / 15)),
        text: `${p.name} since returning from his ${b.n}-game absence (${md(b.on)}): ${S.pts} points${fgPct(S) ? ` on ${fgPct(S)}` : ""} in ${S.min} minutes (${pl(S.g, "game")}), ${dp < 0 ? "down" : "up"} from ${B.pts}${fgPct(B) ? ` on ${fgPct(B)}` : ""} in ${B.min} before; the ${nick(p.team)} are ${b.team.w}-${b.team.l} since` });
    }
  }
  return { players, last, prep };
}
