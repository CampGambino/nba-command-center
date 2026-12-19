// Six checks against every regular-season box score since 1976-77 (0.213.0; the user, 12/2, 2:07 PM, offered them after the
// box scores reached the merger: "yes to the six suggestion builds with 1976-77"). The tables are
// src/data/history76-2025-26.json.gz (tools/history76.mjs). Pure: no I/O.
//
//   streakClause     a run on the Streaks page against every run since 1976-77, across seasons ("the 3rd-longest since
//                    1976-77 (longest: Michael Jordan, 866)"), and what the next game or few would tie
//   firstSinceLines  last night's big line: the first by a player of his franchise, or by anyone, since whom ("the first
//                    Spurs player with 40 points and 15 rebounds since David Robinson (1/15/94)")
//   seasonPaceLines  a total or an average on pace for one of the ten best seasons since 1976-77 (waits for March 1 unless a
//                    big name or a top-three season, as the franchise records on pace do: tonight.js PACE)
//   playerMonthLines the month just ended against every player's month since 1976-77, the same calendar month, and his
//                    franchise's (the first days of a month)
//   teamRunClause    a team-box run (30+ assists, 15+ threes …) against the longest in a season since 1976-77
//   milestoneLines   a career round number reached last night or within reach tonight: how young and in how few games, among
//                    careers that began in 1976-77 or later
//
// Every count is of games played. The numbers (how many are kept, what place is said) are Claude's; each is a constant here.
import { ord, mdy, nick } from "../text.js";
import { STAT_FROM, yearTag, rankOf, whole } from "./morefeats.js";
import { ageText } from "./nightfeats.js";
import { alsoFor } from "../anticipate/prep.js";
import { strictKey } from "./guide.js";

export const STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m"];
export const DAY0 = "1973-01-01";
export const STREAK = { keep: 40, top: 10, near: 5 };
export const SEASON = { keep: 60, share: 0.7, top: 10, early: 3, star: 0.9, minTeamGames: 15, games: 82, lateMonth: 3 };
export const MONTH = { keep: 40, cal: 10, team: 5, minGames: 10, days: 5, top: 10, calTop: 5, teamTop: 2 };
export const TEAM_RUN = { keep: 30, top: 10, skip: ["oppFg3m10"] };   // under 10 threes allowed was every night before the 2010s
export const MILESTONES = { pts: [1000, 2000, 3000, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000], reb: [1000, 2500, 5000, 7500, 10000, 12500, 15000], ast: [1000, 2500, 5000, 7500, 10000, 12500],
  fg3m: [100, 250, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000], stl: [500, 1000, 1500, 2000, 2500], blk: [250, 500, 1000, 1500, 2000, 2500, 3000], td: [10, 25, 50, 100, 150, 200] };
export const MILE = { keep: 25, top: 10, share: 3, reach: 1.5 };   // a place is said in the top 10 and the top third of those who got there (or first)
export const FIRST = { teamYears: 10, leagueYears: 5 };
// a franchise whose first season is inside the box scores: "in franchise history", not "since at least 1976-77"
export const FOUNDED = { UTA: 1974, DAL: 1980, CHA: 1988, MIA: 1988, MIN: 1989, ORL: 1989, TOR: 1995, MEM: 1995, NOP: 2002 };

const r2 = (x) => Math.round(x * 100) / 100;
const fmt = (n) => n.toLocaleString("en-US");
const played = (g) => g.min > 0 || g.cameo;
const listAnd = (xs) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const tens = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk].filter((x) => x >= 10).length;
const seasonStart = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const sinceBy = (hist, stats = []) => yearTag(Math.max(+String(hist?.from || "1973-74").slice(0, 4), ...stats.map((k) => STAT_FROM[k] ?? 1973)));
const WORD = { pts: ["point", "points"], reb: ["rebound", "rebounds"], ast: ["assist", "assists"], fg3m: ["three", "threes"], stl: ["steal", "steals"], blk: ["block", "blocks"], td: ["triple-double", "triple-doubles"] };
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const place = (r, tied, what) => `${tied ? "tied for " : ""}${r === 1 ? `the ${what}` : `the ${ord(r)}-${what}`}`;

// ---------- 1. a streak against every run since 1976-77 ----------
/**
 * key: a Streaks-page kind (trends.js STREAKS); n: the run now; id: whose. -> null | { r, text, was? }. The clause is said when
 * the run is among the STREAK.top longest; "N more ties X" when the next run above is within STREAK.near games.
 */
export function streakClause(hist, key, n, id, names = {}) {
  const list0 = hist?.streaks?.[key];
  if (!list0 || !n) return null;
  const list = list0.filter((x) => !(String(x[1]) === String(id) && x[4]));   // his own run, as it stood last season
  if (!whole(list0, STREAK.keep, n)) return null;
  const R = rankOf(list, n, Infinity);
  if (R.r > STREAK.top) return null;
  const nm = (x) => names[x[1]] || hist.names?.[x[1]] || "a player";
  const above = list.filter((x) => x[0] > n).sort((a, b) => a[0] - b[0])[0];
  const top = R.top && R.top[0] > n ? `longest: ${nm(R.top)}, ${fmt(R.top[0])}` : null;
  const next = above && above[0] - n <= STREAK.near ? `${above[0] - n} more ${above[0] - n === 1 ? "ties" : "tie"} ${nm(above)}${above === R.top ? " for the longest" : ""}` : null;
  const since = sinceBy(hist);
  const text = `; ${R.r === 1 ? `${R.tied.length ? "tied for " : ""}the longest such run since ${since}${R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 2).map(nm))})` : ""}` : `${place(R.r, R.tied.length, "longest")} such run since ${since}${top ? ` (${top})` : ""}`}${next ? `; ${next}` : ""}`;
  return { r: R.r, text };
}

// ---------- 2. the first since ----------
/** The lines the table keeps (tools/history76.mjs). A question is asked of the table only when every line that answers it is one of these. */
// 0.223.0 (the user, 12/2: "how do stats impact change compared to the current formula?"; shown the levels at which each stat
// is about equally rare today, 12/3: "even"). The first levels (35 points, 18 rebounds, 14 assists, 6 steals, 6 blocks, 8
// threes) were mine and uneven: since 2016-17 a 35-point game happens 28.7 times per 100 games against 2.2 to 8.6 for the
// others, so two of every three games past the gate were there on points. GATE is each stat at about one game in ten over
// 2016-17 to 2025-26 (11.1, 8.6, 11.1, 9.1, 7.6, 12.6 per 100 games). The combinations after it are unchanged.
export const GATE = { pts: 40, reb: 18, ast: 13, stl: 5, blk: 5, fg3m: 7 };
export const notableLine = (l) => l.pts >= GATE.pts || l.reb >= GATE.reb || l.ast >= GATE.ast || l.stl >= GATE.stl || l.blk >= GATE.blk || l.fg3m >= GATE.fg3m || tens(l) >= 3 || (l.pts >= 25 && (l.reb >= 15 || l.ast >= 12)) || (l.reb >= 15 && l.ast >= 10);
const STEPS = { pts: [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80], reb: [10, 12, 15, 18, 20, 22, 25, 30], ast: [10, 12, 13, 14, 15, 18, 20, 22, 25], stl: [4, 5, 6, 7, 8, 9, 10], blk: [4, 5, 6, 7, 8, 9, 10, 12], fg3m: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14] };
const floorStep = (k, v) => { let out = null; for (const s of STEPS[k]) if (v >= s) out = s; return out; };
const COLS = { pts: 3, reb: 4, ast: 5, stl: 6, blk: 7, fg3m: 8 };
const dateOf = (day, day0 = DAY0) => new Date(Date.parse(`${day0}T12:00:00Z`) + day * 864e5).toISOString().slice(0, 10);
const SAY_ORDER = ["pts", "reb", "ast", "fg3m", "stl", "blk"];
const sayTh = (th) => listAnd(SAY_ORDER.filter((k) => th[k] != null).map((k) => `${th[k]}+ ${WORD[k][1]}`));
/**
 * pg: this season's games per player; since: last night. One line a player: the first by a player of his franchise in
 * FIRST.teamYears seasons or more (or ever on file), with the first by anyone when that is FIRST.leagueYears or more; or the
 * league's alone. The stats said are the fewest that give the longest wait.
 */
export function firstSinceLines({ pg, names = {}, hist, since }) {
  const T = hist?.lines;
  if (!T?.rows) return [];
  const nm = (id) => names[id] || hist.names?.[id] || "a player";
  // this season's notable lines before last night, in the table's shape: [date, id, team, line]
  const now = [], last = [];
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) { if (!notableLine(g)) continue; (g.d >= since ? last : now).push({ d: g.d, id, team: g.team, l: g, opp: g.opp }); }
  const out = [];
  for (const me of last) {
    if (!names[me.id]) continue;
    const ks = SAY_ORDER.filter((k) => floorStep(k, me.l[k] || 0) != null), th0 = Object.fromEntries(ks.map((k) => [k, floorStep(k, me.l[k])]));
    const subsets = [];
    for (let a = 0; a < ks.length; a++) { subsets.push([ks[a]]); for (let b = a + 1; b < ks.length; b++) { subsets.push([ks[a], ks[b]]); for (let c = b + 1; c < ks.length; c++) subsets.push([ks[a], ks[b], ks[c]]); } }
    const season = seasonStart(me.d);
    let bestTeam = null, bestLeague = null;
    for (const sub of subsets) {
      // two or three stats together: with his points, or rebounds and assists (not "9 threes and 4 steals")
      if (sub.length > 1 && !sub.includes("pts") && !(sub.includes("reb") && sub.includes("ast"))) continue;
      const th = Object.fromEntries(sub.map((k) => [k, th0[k]]));
      if (!notableLine({ pts: th.pts || 0, reb: th.reb || 0, ast: th.ast || 0, stl: th.stl || 0, blk: th.blk || 0, fg3m: th.fg3m || 0 })) continue;   // the table is whole for this question
      const from = +sinceBy(hist, sub).slice(0, 4);
      let lg = null, tm = null;
      for (let i = T.rows.length - 1; i >= 0 && !(lg && tm); i--) {
        const r = T.rows[i];
        if (!sub.every((k) => r[COLS[k]] >= th[k])) continue;
        const d = dateOf(r[0], hist.lines.day0); if (seasonStart(d) < from) break;
        const hit = { d, id: T.ids[r[1]], team: T.teams[r[2]] };
        lg ??= hit; if (!tm && hit.team === me.team) tm = hit;
      }
      for (const x of now) { if (!sub.every((k) => (x.l[k] || 0) >= th[k])) continue; if (!lg || x.d > lg.d) lg = x; if (x.team === me.team && (!tm || x.d > tm.d)) tm = x; }
      const gap = (h) => (h ? season - seasonStart(h.d) : Infinity);
      const cand = { sub, th, from, lg, tm, gT: gap(tm), gL: gap(lg) };
      // the longest wait; then the fewest stats; then the longer wait by the other measure; then the stats in the order they are said
      // (the other measure: a wait with a name to say, "since Chris Webber", before one with none)
      const other = (c, g) => { const v = c[g === "gT" ? "gL" : "gT"]; return v === Infinity ? -1 : v; }, pri = (c) => c.sub.map((k) => SAY_ORDER.indexOf(k)).join("");
      // 0.223.0: with the same wait and as many stats, the combination with his points leads (the user: resonance over rarity).
      // The even gate let "12 rebounds, 11 assists and 7 threes" stand in for Luka Dončić's "45 points, 12 rebounds and 11
      // assists" (12/2/26) because the league had waited longer for it.
      const withPts = (c) => (c.sub.includes("pts") ? 1 : 0);
      const better = (a, b, g) => !b || a[g] > b[g] || (a[g] === b[g] && (a.sub.length < b.sub.length || (a.sub.length === b.sub.length && (withPts(a) > withPts(b) || (withPts(a) === withPts(b) && (other(a, g) > other(b, g) || (other(a, g) === other(b, g) && pri(a) < pri(b))))))));
      if (cand.gT >= FIRST.teamYears && better(cand, bestTeam, "gT")) bestTeam = cand;
      if (cand.lg && cand.gL >= FIRST.leagueYears && better(cand, bestLeague, "gL")) bestLeague = cand;
    }
    const c = bestTeam || bestLeague;
    if (!c) continue;
    const who = (h) => `${nm(h.id)} (${mdy(h.d)})`, tag = yearTag(c.from);
    const had = listAnd(SAY_ORDER.filter((k) => c.th[k] != null).map((k) => `${me.l[k]} ${WORD[k][me.l[k] === 1 ? 0 : 1]}`));
    let text, sc;
    if (bestTeam) {
      const also = alsoFor(me.team, tag), whole_ = (FOUNDED[me.team] ?? 0) >= c.from;
      const tail = c.tm ? `since ${who(c.tm)}` : whole_ ? "in franchise history" : `since at least ${tag}${also ? ` (${also} included)` : ""}`;
      const league = c.lg && c.gL >= FIRST.leagueYears && (!c.tm || c.lg.d !== c.tm.d) ? `; the first in the NBA since ${who(c.lg)}` : "";
      text = `${names[me.id]} had ${had} vs ${me.opp}: the first ${nick(me.team)} player with ${sayTh(c.th)} in a game ${tail}${league}`;
      sc = (!c.tm ? 4.1 : c.gT >= 25 ? 3.9 : 3.5) + (league ? 0.3 : 0);
    } else {
      text = `${names[me.id]} had ${had} vs ${me.opp}: the first player with ${sayTh(c.th)} in a game since ${who(c.lg)}`;
      sc = c.gL >= 20 ? 4.2 : c.gL >= 10 ? 3.8 : 3.4;
    }
    out.push({ kind: "unique", team: me.team, player: names[me.id], date: me.d, key: `firstsince|${me.id}|${me.d}`, score: r2(sc), text });
  }
  return out;
}

// ---------- 3. a season on pace ----------
const lateSeason = (today) => { const y = +today.slice(0, 4), m = +today.slice(5, 7); return today >= `${m >= 8 ? y + 1 : y}-${String(SEASON.lateMonth).padStart(2, "0")}-01`; };
/** rows: this season's games ({ d, h, a }); stars: prominence by name. One line a player: his best place. */
export function seasonPaceLines({ pg, rows, names = {}, hist, stars = {}, today }) {
  if (!hist?.seasons) return [];
  const nm = (x) => names[x[1]] || hist.names?.[x[1]] || "a player";
  const tg = {}; for (const g of rows || []) { tg[g.h] = (tg[g.h] || 0) + 1; tg[g.a] = (tg[g.a] || 0) + 1; }
  const out = [];
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), name = names[id]; if (!name || !gs.length) continue;
    const team = gs[gs.length - 1].team, n = tg[team] || 0; if (n < SEASON.minTeamGames) continue;
    let best = null;
    for (const k of STATS) {
      const S = hist.seasons[k]; if (!S) continue;
      const tot = gs.reduce((a, g) => a + (g[k] || 0), 0); if (!tot) continue;
      const since = sinceBy(hist, [k]);
      const pace = Math.round(tot + (tot / n) * (SEASON.games - n)), avg1 = Math.round((tot / gs.length) * 10) / 10;
      // 0.370.20 (the home page review of 12/18, finding 4: "Luka Dončić is averaging 36.1 points: over a season that would
      // be the 3rd-highest since 1973-74" at 36.136, 795 points in 22 games, with James Harden's 2018-19 on the list as
      // 36.13; its rule: "rank the unrounded average; round only for print"): the average is placed to two decimals, as
      // the list's own are kept, and printed to one. To two when another season on the list prints the same to one.
      const avg = Math.round((tot / gs.length) * 100) / 100, two = S.avg.some((x) => x[0] !== avg && x[0].toFixed(1) === avg.toFixed(1)), avgSay = two ? avg.toFixed(2) : avg1.toFixed(1);
      const cands = [];
      if (whole(S.tot, SEASON.keep, pace)) { const R = rankOf(S.tot, pace, Infinity); if (R.r <= SEASON.top) cands.push({ R, kindOf: "tot", text: `${name} is on pace for ${fmt(pace)} ${WORD[k][1]} (${fmt(tot)} in ${n} team games): ${place(R.r, false, "most")} in a season since ${since}${R.top ? ` (${R.r > 1 ? "most" : "the mark"}: ${nm(R.top)}, ${fmt(R.top[0])} in ${R.top[2]})` : ""}` }); }
      if (gs.length >= SEASON.share * n && whole(S.avg, SEASON.keep, avg)) { const R = rankOf(S.avg, avg, Infinity); if (R.r <= SEASON.top) cands.push({ R, kindOf: "avg", text: `${name} is averaging ${avgSay} ${WORD[k][1]}: over a season that would be ${place(R.r, false, "highest")} since ${since}${R.top ? ` (${R.r > 1 ? "highest" : "the mark"}: ${nm(R.top)}, ${R.top[0].toFixed(two ? 2 : 1)} in ${R.top[2]})` : ""}` }); }
      for (const c of cands) { const v = { ...c, k, rank: c.R.r }; if (!best || v.rank < best.rank || (v.rank === best.rank && STATS.indexOf(k) < STATS.indexOf(best.k))) best = v; }
    }
    if (!best) continue;
    if (!(lateSeason(today) || (stars[name] ?? 0) >= SEASON.star || best.rank <= SEASON.early)) continue;
    out.push({ kind: "recpace", team, player: name, key: `seasonpace|${id}|${best.k}|${best.kindOf}`, rare: best.rank <= 3,
      score: r2((best.rank === 1 ? 4.2 : best.rank <= 3 ? 3.9 : best.rank <= 5 ? 3.6 : 3.3) + (["pts", "reb", "ast"].includes(best.k) ? 0.2 : 0) + (lateSeason(today) ? 0.3 : 0)), text: best.text });
  }
  return out;
}

// ---------- 4. a player's month ----------
const monthSay = (ym) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
/** In the first MONTH.days days of a month: the month just ended. One line a player: the best of (any month, his calendar month, his franchise). */
export function playerMonthLines({ pg, names = {}, hist, today }) {
  if (!hist?.months || +today.slice(8, 10) > MONTH.days) return [];
  const target = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 2, 15)).toISOString().slice(0, 7), mm = target.slice(5, 7), month = MON[+mm - 1];
  const nm = (x) => names[x[1]] || hist.names?.[x[1]] || "a player";
  const out = [];
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter((g) => played(g) && g.d.slice(0, 7) === target), name = names[id]; if (!name || gs.length < MONTH.minGames) continue;
    const team = gs[gs.length - 1].team, g = gs.length;
    let best = null;
    const offer = (c) => { if (!best || c.sc > best.sc) best = c; };
    for (const k of STATS) {
      const M = hist.months[k]; if (!M) continue;
      const tot = gs.reduce((a, x) => a + (x[k] || 0), 0); if (!tot) continue;
      const avg = Math.round((tot / g) * 10) / 10, since = sinceBy(hist, [k]), w = WORD[k][1], lead = k === "pts" ? 0.2 : 0;
      for (const [how, v, ok] of [["avg", avg, g >= MONTH.minGames], ["tot", tot, g >= MONTH.minGames]]) {   // a stub of a month (six games in October) isn't a month
        if (!ok) continue;
        const said = how === "avg" ? `${name} averaged ${avg.toFixed(1)} ${w} in ${month} (${g} games)` : `${name} had ${fmt(tot)} ${w} in ${month} (${g} games)`;
        const best1 = (x) => `${nm(x)}, ${how === "avg" ? x[0].toFixed(1) : fmt(x[0])} in ${monthSay(x[2])}`;
        if (whole(M[how], MONTH.keep, v)) { const R = rankOf(M[how], v, Infinity); if (R.r <= MONTH.top) offer({ sc: (R.r === 1 ? 4.3 : R.r <= 3 ? 4.0 : R.r <= 5 ? 3.7 : 3.4) + lead, k, text: `${said}: ${place(R.r, R.tied.length, how === "avg" ? "highest" : "most")} in any month since ${since}${R.top && R.r > 1 ? ` (${how === "avg" ? "highest" : "most"}: ${best1(R.top)})` : ""}` }); }
        const C = M.cal?.[mm]?.[how];
        if (C && whole(C, MONTH.cal, v)) { const R = rankOf(C, v, Infinity); if (R.r <= MONTH.calTop) offer({ sc: (R.r === 1 ? 3.9 : 3.5) + lead, k, text: `${said}: ${place(R.r, R.tied.length, how === "avg" ? "highest" : "most")} in ${/^[AO]/.test(month) ? "an" : "a"} ${month} since ${since}${R.top && R.r > 1 ? ` (${how === "avg" ? "highest" : "most"}: ${best1(R.top)})` : R.top ? ` (was: ${best1(R.top)})` : ""}` }); }
        const F = k === "pts" ? hist.months.team?.[team]?.[how] : null;
        if (F && whole(F, MONTH.team, v)) { const R = rankOf(F, v, Infinity), also = alsoFor(team, since), whole_ = (FOUNDED[team] ?? 0) >= +since.slice(0, 4);
          if (R.r <= MONTH.teamTop) offer({ sc: (R.r === 1 ? 4.0 : 3.5) + lead, k, text: `${said}: ${place(R.r, R.tied.length, how === "avg" ? "highest-scoring" : "most")}${how === "avg" ? " month" : " in a month"} by a ${nick(team)} player ${whole_ ? "in franchise history" : `since at least ${since}${also ? ` (${also} included)` : ""}`}${R.top ? ` (${R.r > 1 ? "the best" : "was"}: ${best1(R.top)})` : ""}` }); }
      }
    }
    if (best) out.push({ kind: "monthp", team, player: name, key: `month76|${id}|${target}`, score: r2(best.sc), text: best.text });
  }
  return out;
}

// ---------- 5. a team-box run ----------
/** k: a team-box kind (trends.js BOX_RUNS, scored120); n: the run now. -> null | { r, text } */
export function teamRunClause(hist, k, n) {
  const list = hist?.teamRuns?.[k];
  if (!list || !n || !whole(list, TEAM_RUN.keep, n)) return null;
  const R = rankOf(list, n, Infinity);
  if (R.r > TEAM_RUN.top) return null;
  const since = sinceBy(hist), one = (x) => `${x[1]}, ${x[0]} in ${x[2]}`;
  return { r: R.r, text: `; ${place(R.r, R.tied.length, "longest")} such run in a season since ${since}${R.r > 1 && R.top ? ` (longest: ${one(R.top)})` : R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 2).map((x) => `${x[1]} in ${x[2]}`))})` : R.top ? ` (was: ${one(R.top)})` : ""}` };
}

// ---------- 6. a round number: how young, in how few games ----------
/**
 * hist.careers: { id: { g, pts, reb, ast, stl, blk, fg3m, td } } through last season, for careers that began in 1976-77 or
 * later (steals and blocks: 1983-84 or later). dob: { id: "YYYY-MM-DD" }. -> { last, prep }: a number reached last night;
 * one within reach tonight (MILE.reach times his average a game). Said when he is among the MILE.top youngest or fastest.
 */
export function milestoneLines({ pg, names = {}, hist, dob = {}, rookies = [], since, today, pace = null }) {
  if (!hist?.milestones || !hist.careers) return { last: [], prep: [] };
  const nm = (x) => names[x[1]] || hist.names?.[x[1]] || "a player";
  const last = [], prep = [];
  const days = (b, d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
  const ageSay = (n) => `${Math.floor(n / 365.25)} years, ${Math.round(n - Math.floor(n / 365.25) * 365.25)} days`;
  // 0.333.2 (the 12/14/26 review, finding 2: "tied for the 9th-fewest games" to 5,000 points for Victor Wembanyama, where the
  // site's own 1973-74 table has him 11th). This file's list leaves out a player who came from the ABA (David Thompson, 192
  // games; George Gervin, 195) and is cut at last season's end; the pace table (src/records/pace.js) counts them from their
  // first NBA game. THE RULE: the "since" label is the searched list's own, and where two lists cover a mark the whole one
  // is used: the pace table (`pace.table`) with this season's players at the mark (`pace.crossings`). Only a mark the table
  // does not have (triple-doubles) is still placed on this file's list.
  const listsFor = (k, N, id, name) => {
    const T = pace?.table?.stats?.[k]?.[String(N)];
    if (T) {
      const me = strictKey(name), notMe = (r) => strictKey(r[1]) !== me, keep = pace.table.keep || 15;
      const ex = (pace.crossings || []).filter((x) => x.stat === k && x.mark === N && String(x.id) !== String(id) && strictKey(x.name) !== me);
      const by = (a, b) => a[0] - b[0];
      // the table keeps its first rows and every tie with the last of them: a value at or under that one is placed exactly
      const to = (L) => (L.length < keep ? Infinity : L[L.length - 1][0]);
      return { n: T.n - (T.g.some((r) => !notMe(r)) ? 1 : 0) + ex.length, to: { fast: to(T.g), young: to(T.a) }, nameOf: (x) => x[1], since: pace.table.fromBy?.[k] || pace.table.from,
        fast: [...T.g.filter(notMe).map((r) => [r[0], r[1]]), ...ex.map((x) => [x.g, x.name])].sort(by),
        young: [...T.a.filter(notMe).map((r) => [r[0], r[1]]), ...ex.filter((x) => x.age != null).map((x) => [x.age, x.name])].sort(by) };
    }
    const M = hist.milestones[`${k}|${N}`]; if (!M) return null;
    const to = (L) => (L.length < MILE.keep ? Infinity : L[L.length - 1][0] - 1);   // cut at MILE.keep with no ties kept: only under the last one
    return { n: M.n, to: { fast: to(M.fast), young: to(M.young) }, nameOf: nm, since: sinceBy(hist, k === "td" ? [] : [k]), fast: M.fast, young: M.young };   // steals and blocks: 1983-84, as the list was counted
  };
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), name = names[id], C = hist.careers[id] || (rookies.includes(id) ? { g: 0 } : null);   // rookies: this season's debuts (no game on file before it)
    if (!name || !gs.length || !C) continue;
    const g = gs[gs.length - 1];
    for (const k of Object.keys(MILESTONES)) {
      if (C[k] == null && C.g > 0) continue;   // a stat his career's first seasons don't have whole
      const val = (x) => (k === "td" ? (tens(x) >= 3 ? 1 : 0) : x[k] || 0);
      const before = (C[k] || 0) + gs.slice(0, -1).reduce((a, x) => a + val(x), 0), now = before + val(g), games = C.g + gs.length;
      const judge = (N, gamesAt, date) => {
        const M = listsFor(k, N, id, name); if (!M) return null;
        const parts = [], near = (r, n) => r <= MILE.top && (r === 1 || r <= (n + 1) / MILE.share);   // inside the kept list (so exact), and not "6th-youngest" of seven
        if (gamesAt <= M.to.fast) { const r = 1 + M.fast.filter((x) => x[0] < gamesAt).length, top = M.fast[0]; if (near(r, M.n)) parts.push({ r, text: `${place(r, M.fast.some((x) => x[0] === gamesAt), "fewest")} games (${r > 1 && top ? `fewest: ${M.nameOf(top)}, ${fmt(top[0])}` : top ? `was: ${M.nameOf(top)}, ${fmt(top[0])}` : "the first"})` }); }
        if (dob[id]) { const a = days(dob[id], date); if (a <= M.to.young) { const r = 1 + M.young.filter((x) => x[0] < a).length, top = M.young[0]; if (near(r, M.n)) parts.push({ r, text: `at ${ageText(dob[id], date)}, ${place(r, false, "youngest")}${r > 1 && top ? ` (youngest: ${M.nameOf(top)}, ${ageSay(top[0])})` : top ? ` (was: ${M.nameOf(top)}, ${ageSay(top[0])})` : ""}` }); } }
        return parts.length ? Object.assign(parts.sort((a, b) => a.r - b.r), { who: `among players who debuted since ${M.since}` }) : null;
      };
      const word = (N) => `${fmt(N)} career ${WORD[k][1]}`;
      // reached last night
      const crossed = MILESTONES[k].filter((N) => before < N && now >= N).pop();
      if (crossed && g.d >= since) {
        const parts = judge(crossed, games, g.d);
        if (parts) last.push({ kind: "unique", team: g.team, player: name, date: g.d, key: `mile76|${id}|${k}|${crossed}`, score: r2((parts[0].r === 1 ? 4.3 : parts[0].r <= 3 ? 4.0 : parts[0].r <= 5 ? 3.7 : 3.4) + (k === "pts" ? 0.2 : 0)),
          text: `${name} reached ${word(crossed)} in his ${fmt(games)}${ord(games).replace(/^\d+/, "")} game: ${parts.who}, ${parts.map((p) => p.text).join("; ")}` });
      }
      // within reach tonight
      const nextN = MILESTONES[k].find((N) => N > now), per = gs.reduce((a, x) => a + val(x), 0) / gs.length;
      if (nextN && today && per > 0 && nextN - now <= Math.max(1, MILE.reach * per)) {
        const parts = judge(nextN, games + 1, today);
        if (parts) prep.push({ kind: "milestone", team: g.team, player: name, key: `mile76next|${id}|${k}|${nextN}`, score: r2((parts[0].r === 1 ? 4.0 : parts[0].r <= 3 ? 3.7 : parts[0].r <= 5 ? 3.4 : 3.1) + (k === "pts" ? 0.2 : 0)),
          text: `${name} is ${fmt(nextN - now)} ${WORD[k][nextN - now === 1 ? 0 : 1]} from ${word(nextN)}; tonight would be his ${fmt(games + 1)}${ord(games + 1).replace(/^\d+/, "")} game: ${parts.who}, ${parts.map((p) => p.text).join("; ")}` });
      }
    }
  }
  return { last, prep };
}
