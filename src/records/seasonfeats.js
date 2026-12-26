// Season-shaped records against the archive (1993-94 to 2025-26) and this season (0.193.0; the user, 11/29, 4:52 PM: "I don't
// think we do #5 so start on that … #10 is good too … All the medium stuff can be built too", and Marc Stein's "Giannis didn't
// start … his first reserve appearance (per @ByTimReynolds research) since December 2015": "it counts how many games they have
// started in a row").
//
//   startLines      straight starts in games played: off the bench last night after a run of 82+ ("for the first time since
//                   12/16/15"); tonight, a start that would be a round number; the league's 30 longest for the Streaks page
//   rookieLines     a rookie's totals through his first N career games against every debut since 1993-94 (#5)
//   openLines       a run to open a season against every season-opening run since 1993-94 (#8)
//   venueLines      a team's home or road start against every team-season since 1993-94 and its franchise's (#9)
//   careerLines     career counts since 1993-94: 30-, 40- and 50-point games, triple-doubles, double-doubles, 20-20s (#12)
//   prefixLines     two or three stats through a player's first N games of a season, against every season since 1993-94 (#6)
//   runLines        a player's totals over his team's current win streak, against any stretch of that many games (#7)
//   monthLines      a defence's and an offence's month: no 30-point scorer allowed, the league's best or worst a game (#10)
//
// Every count is of games a player played. Ranks and counts, not cuts, decide; a line repeats only when its number moves.
import { ord, mdy, nick, poss } from "../text.js";
import { posClause, sinceOf } from "./morefeats.js";

export const STATS6 = ["pts", "reb", "ast", "stl", "blk", "fg3m"];
const SAY6 = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes" };
const tens = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk].filter((x) => x >= 10).length;
/** [kind, test, how a run says it] */
export const OPEN_KINDS = [
  ["dd", (l) => tens(l) >= 2, "double-doubles"], ["td", (l) => tens(l) >= 3, "triple-doubles"],
  ["pts20", (l) => l.pts >= 20, "20-point games"], ["pts25", (l) => l.pts >= 25, "25-point games"], ["pts30", (l) => l.pts >= 30, "30-point games"],
  ["reb10", (l) => l.reb >= 10, "10-rebound games"], ["ast10", (l) => l.ast >= 10, "10-assist games"], ["fg3m3", (l) => l.fg3m >= 3, "games with 3+ threes"],
];
export const CAREER_KINDS = [
  ["pts30", (l) => l.pts >= 30, "30-point games"], ["pts40", (l) => l.pts >= 40, "40-point games"], ["pts50", (l) => l.pts >= 50, "50-point games"],
  ["td", (l) => tens(l) >= 3, "triple-doubles"], ["dd", (l) => tens(l) >= 2, "double-doubles"], ["p20r20", (l) => l.pts >= 20 && l.reb >= 20, "20-point, 20-rebound games"],
];
// a stretch is kept in the archive tables when two of its per-game numbers reach these, so counts at these bars are whole
export const PREFIX_BAR = { pts: 22, reb: 9, ast: 6.5, stl: 1.8, blk: 2, fg3m: 3 };
export const WINDOW_BAR = { pts: 28, reb: 12, ast: 9, stl: 2.5, blk: 3, fg3m: 4.5 };

const r2 = (x) => Math.round(x * 100) / 100;
const fmt = (n) => n.toLocaleString("en-US");
const played = (g) => g.min > 0 || g.cameo;
const SEASON = "2026-27";
const listAnd = (xs) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// ---------- straight starts ----------
export const STARTS = { ended: 82, round: 100 };
/**
 * Straight starts in games he played. hist.starts: { id: [run, from, lastBench] } at the end of 2025-26; this season's games
 * carry it on (a game without a starter mark is skipped). Returns { last, prep, table }.
 */
export function startLines({ pg, names = {}, hist, since, today }) {
  const last = [], prep = [], table = [];
  const H = hist?.starts || {};
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), name = names[id];
    if (!name || !gs.length) continue;
    let [run, from, bench] = H[id] || [0, null, null];
    let before = null;   // the run and last bench game before last night
    for (const g of gs) {
      if (g.d >= since && before == null) before = { run, from, bench };
      if (g.starter === 1) { if (!run) from = g.d; run++; } else if (g.starter === 0) { run = 0; from = null; bench = g.d; }
    }
    const g = gs[gs.length - 1];
    if (g.d >= since && g.starter === 0 && before && before.run >= STARTS.ended) {
      last.push({ kind: "unique", team: g.team, player: name, date: g.d, key: `bench|${id}|${g.d}`, score: r2(Math.min(4.8, 3.6 + before.run / 500)),
        text: `${name} came off the bench vs ${g.opp} for the first time since ${before.bench ? mdy(before.bench) : "at least 1993-94"}, ending a run of ${fmt(before.run)} straight starts in games he played (since ${mdy(before.from)})` });
    }
    if (run > 0) table.push({ id, name, team: g.team, run, from, bench });
  }
  table.sort((a, b) => b.run - a.run);
  table.slice(0, 25).forEach((r, i) => {
    const next = r.run + 1, round = next % STARTS.round === 0;
    if (round) prep.push({ kind: "pstreak", team: r.team, player: r.name, key: `starts|${r.id}`, score: r2((i === 0 ? 3.5 : i < 3 ? 3.1 : 2.8) + (round ? 0.5 : 0)),
      text: `${r.name} has started ${fmt(r.run)} straight games he has played (since ${mdy(r.from)}), ${i === 0 ? "the longest run in the league" : `the ${ord(i + 1)}-longest in the league`}${round ? `; a start tonight is his ${fmt(next)}th` : ""}${r.bench ? `; last off the bench ${mdy(r.bench)}` : ""}` });
  });
  // all: every player's run, for the lineups post (docs/data/starts.json, 0.194.0)
  return { last, prep, table: table.slice(0, 30).map((r) => ({ name: r.name, team: r.team, run: r.run, from: r.from, lastBench: r.bench })), all: Object.fromEntries(table.map((r) => [r.name, [r.run, r.from, r.bench, r.team]])) };
}

// ---------- 5. rookies through their first N games ----------
export const ROOKIE = { top: 5, roundTop: 10, rounds: new Set([1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 82]) };
/** rookies: this season's players with no game in the archive (or the guides' career rows). */
export function rookieLines({ pg, names = {}, hist, rookies, since }) {
  if (!hist?.rookies) return [];
  const out = [];
  // this season's rookies' totals at each N, for the list alongside the archive's
  const cur = {};
  for (const id of rookies) { const gs = (pg[id] || []).filter(played); const t = Object.fromEntries(STATS6.map((k) => [k, 0])); gs.slice(0, 82).forEach((g, i) => { for (const k of STATS6) { t[k] += g[k] || 0; ((cur[k] ??= [])[i] ??= []).push([t[k], id, SEASON, g.d]); } }); }
  const nm = (id) => names[id] || hist.names?.[id] || id;
  for (const id of rookies) {
    const gs = (pg[id] || []).filter(played), n = gs.length, g = gs[n - 1];
    if (!n || n > 82 || g.d < since || !names[id]) continue;
    const parts = [];
    for (const k of STATS6) {
      const mine = (cur[k][n - 1] || []).find((x) => x[1] === id)?.[0] ?? 0;
      if (!mine) continue;
      const others = [...(hist.rookies[k][n - 1] || []), ...(cur[k][n - 1] || []).filter((x) => x[1] !== id && x[3] < g.d)];
      const r = 1 + others.filter((x) => x[0] > mine).length, tied = others.some((x) => x[0] === mine);
      if (r <= ROOKIE.top || (ROOKIE.rounds.has(n) && r <= ROOKIE.roundTop)) {
        // a number that keeps him at the same place every game isn't news: the place moved, or N is a round one, or he leads
        const prevMine = n > 1 ? (cur[k][n - 2] || []).find((x) => x[1] === id)?.[0] : null, prevOthers = n > 1 ? [...(hist.rookies[k][n - 2] || [])] : [];
        const was = prevMine == null ? null : 1 + prevOthers.filter((x) => x[0] > prevMine).length;
        if (!(ROOKIE.rounds.has(n) || r === 1 || was == null || r < was)) continue;
        const top = others.sort((a, b) => b[0] - a[0])[0];
        const own = sinceOf(hist, [k]) !== sinceOf(hist) ? ` (since ${sinceOf(hist, [k])})` : "";
        parts.push({ k, r, sc: (r === 1 ? 4.3 : r <= 3 ? 3.9 : r <= 5 ? 3.5 : 3.1) + (k === "pts" ? 0.2 : ["stl", "fg3m"].includes(k) ? -0.2 : 0),
          text: `${fmt(mine)} ${SAY6[k]}${own}, ${tied ? "tied for " : ""}${r === 1 ? "the most" : `the ${ord(r)}-most`}${r > 1 && top ? ` (most: ${nm(top[1])}, ${fmt(top[0])} in ${top[2]})` : top ? (tied ? ` (with ${others.filter((x) => x[0] === mine).slice(0, 3).map((x) => nm(x[1])).join(" and ")})` : ` (next: ${nm(top[1])}, ${fmt(top[0])})`) : ""}` });
      }
    }
    if (!parts.length) continue;
    parts.sort((a, b) => b.sc - a.sc);
    out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `rookie|${id}|${n}`, score: r2(parts[0].sc + Math.min(0.4, 0.15 * (parts.length - 1))),
      text: `${names[id]} through his first ${n === 1 ? "career game" : `${n} career games`}, against every rookie since ${sinceOf(hist)}: ${parts.slice(0, 3).map((p) => p.text).join("; ")}` });
  }
  return out;
}

// ---------- 8. a run to open a season ----------
export function openLines({ pg, names = {}, hist, since }) {
  if (!hist?.opens) return [];
  const out = [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), name = names[id];
    if (!name || !gs.length || gs[gs.length - 1].d < since) continue;
    const best = [];
    for (const [k, test, say] of OPEN_KINDS) {
      let n = 0; while (n < gs.length && test(gs[n])) n++;
      if (n !== gs.length || n < 5) continue;   // the run must still be going, through every game he has played
      if (!(hist.opens[k] || []).length) continue;
      const list = hist.opens[k] || [], r = 1 + list.filter((x) => x[0] > n).length, tied = list.filter((x) => x[0] === n), passed = list.some((x) => x[0] === n - 1);
      if (r > 10 || !(tied.length || passed || r === 1)) continue;   // said when it ties or passes a run on the list
      const top = list[0];
      best.push({ k, r, sc: (r === 1 ? 4.3 : r <= 3 ? 3.9 : 3.4) + (["dd", "pts30", "td"].includes(k) ? 0.2 : 0),
        text: `${name} has ${n} straight ${say} to open the season: ${tied.length ? "tied for " : ""}${r === 1 ? "the longest" : `the ${ord(r)}-longest`} start since ${sinceOf(hist)}${tied.length ? ` (with ${listAnd(tied.slice(0, 3).map((x) => `${nm(x[1])} in ${x[2]}`))})` : r > 1 && top ? ` (longest: ${nm(top[1])}, ${top[0]} in ${top[2]})` : ""}` });
    }
    if (!best.length) continue;
    best.sort((a, b) => b.sc - a.sc);
    const g = gs[gs.length - 1];
    out.push({ kind: "unique", team: g.team, player: name, date: g.d, key: `open|${id}|${best[0].k}`, score: r2(best[0].sc), text: best[0].text });
  }
  return out;
}

// ---------- 9. a home or road start ----------
/** The 12/26/26 review, finding 4 ("last: the Spurs, 2016-17", with the Warriors 15-2 on the road that season too): every team
 *  of the latest season that did it. rows: [[tri, season, …]] -> "the Spurs and the Warriors, 2016-17" */
function lastTeams(rows) {
  const season = rows.reduce((a, x) => (x[1] > a ? x[1] : a), ""), ts = rows.filter((x) => x[1] === season).map((x) => `the ${nick(x[0])}`).sort();
  return `${ts.length > 3 ? `${ts.length} teams` : ts.length > 1 ? `${ts.slice(0, -1).join(", ")} and ${ts[ts.length - 1]}` : ts[0]}, ${season}`;
}
export const VENUE = { min: 5, most: 20 };
/** rows: this season. Last night's team games where the home or road record so far is among the best or worst starts on file. */
export function venueLines({ rows, hist, since }) {
  if (!hist?.venue) return [];
  const out = [], seq = {};
  const all = [...rows].filter((g) => !g.cupFinal && !g.n).sort((a, b) => a.d.localeCompare(b.d));
  for (const g of all) {
    for (const [t, home, won] of [[g.h, 0, g.hs > g.as], [g.a, 1, g.as > g.hs]]) {
      const s = ((seq[t] ??= ["", ""])[home] += won ? "W" : "L");
      if (g.d < since || s.length < VENUE.min) continue;
      const n = s.length, w = [...s].filter((x) => x === "W").length, l = n - w, where = home === 0 ? "at home" : "on the road";
      const past = Object.entries(hist.venue).map(([k, v]) => [k.split("|")[0], k.split("|")[1], v[home].slice(0, n)]).filter((x) => x[2].length === n);
      const good = w >= l, mine = good ? w : l, ch = good ? "W" : "L";
      const count = (xs) => xs.filter((x) => [...x[2]].filter((c) => c === ch).length >= mine);
      const lg = count(past), fr = count(past.filter((x) => x[0] === t));
      if (lg.length > VENUE.most) continue;   // twenty of 1,000 team-seasons: a start few teams have had
      const lastF = fr.sort((a, b) => b[1].localeCompare(a[1]))[0];
      const recText = `${w}-${l} ${where}`;
      const better = mine === n ? `${good ? "unbeaten" : "winless"} ${where} through ${n}` : `${good ? `${w}-${l} or better` : `${w}-${l} or worse`} ${where} through ${n} games`;
      const fran = fr.length === 0 ? `the ${poss(t)} first since at least ${sinceOf(hist)}` : `the ${poss(t)} first since ${lastF[1]}`;   // 0.204.0: was "a first for the Kings since 1993-94"
      out.push({ kind: "unique", team: t, player: null, date: g.d, key: `venue|${t}|${home}|${g.d}`, score: r2((lg.length <= 3 ? 4.2 : lg.length <= 8 ? 3.8 : 3.4) + (fr.length === 0 ? 0.3 : 0) - (good ? 0 : 0.1)),
        text: `The ${nick(t)} are ${recText}: ${fran}${lg.length ? `; ${lg.length} team${lg.length === 1 ? "" : "s"} since ${sinceOf(hist)} started ${better} (last: ${lastTeams(lg)})` : `; no team since ${sinceOf(hist)} started ${better}`}` });
    }
  }
  return out;
}

// ---------- 12. career counts since 1993-94 ----------
export const CAREER = { top: 25, topCommon: 10, rate: 0.2 };   // tonight's line: one more ties a name, and he does it in 1 game in 5 this season
export function careerLines({ pg, names = {}, hist, since }) {
  if (!hist?.careers) return { last: [], prep: [] };
  const last = [], prep = [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const now = {};
  for (const [id, c] of Object.entries(hist.careers)) now[id] = { ...c };
  const before = {};
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) for (const [k, test] of CAREER_KINDS) if (test(g)) {
    (now[id] ??= {})[k] = (now[id][k] || 0) + 1;
    if (g.d < since) (before[id] ??= {})[k] = (before[id][k] || 0) + 1;
  }
  for (const [k, , say] of CAREER_KINDS) {
    const list = Object.entries(now).map(([id, c]) => [id, c[k] || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    for (const [id, gs] of Object.entries(pg || {})) {
      if (!names[id]) continue;
      const mine = now[id]?.[k] || 0, was = (hist.careers[id]?.[k] || 0) + (before[id]?.[k] || 0), g = gs.filter(played).pop();
      if (!mine) continue;
      const r = 1 + list.filter((x) => x[0] !== id && x[1] > mine).length;
      if (r > (k === "dd" || k === "pts30" ? CAREER.topCommon : CAREER.top)) continue;   // the common lists move nightly below 10th
      if (g?.d >= since && mine > was) {
        const passed = list.filter((x) => x[0] !== id && x[1] >= was && x[1] < mine).map((x) => nm(x[0])), tied = list.filter((x) => x[0] !== id && x[1] === mine).map((x) => nm(x[0]));
        if (passed.length || tied.length || r === 1) last.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `career|${id}|${k}`, score: r2((r <= 3 ? 4.1 : r <= 10 ? 3.7 : 3.3) + (k === "pts50" || k === "td" ? 0.2 : k === "dd" || k === "pts30" ? -0.3 : 0)),
          text: `${names[id]}'s ${ord(mine)} ${say.replace(/s$/, "")} since ${sinceOf(hist)} ${tied.length ? `ties ${listAnd(tied.slice(0, 3))} for ${ord(r)}` : passed.length ? `passes ${listAnd(passed.slice(0, 3))} for ${r === 1 ? "the most" : ord(r)}` : "adds to the most"} on that list${posClause(list, id, mine, hist.pos, nm)}` });
      }
      // tonight: one more ties or passes someone in the top 25
      const ahead = list.filter((x) => x[0] !== id && x[1] > mine), next = ahead[ahead.length - 1];
      const season = gs.filter(played), rate = season.length ? season.filter((x) => CAREER_KINDS.find((c) => c[0] === k)[1](x)).length / season.length : 0;
      if (next && next[1] === mine + 1 && ["pts40", "pts50", "td", "p20r20"].includes(k) && rate >= CAREER.rate) {
        prep.push({ kind: "era", team: g?.team, player: names[id], key: `careernext|${id}|${k}`, score: r2(3.0 + (r <= 10 ? 0.4 : 0) + (k === "pts50" ? 0.3 : 0)),
          text: `${names[id]} has ${mine} ${say} since ${sinceOf(hist)} (${ord(r)}); one more ties ${nm(next[0])} (${next[1]})` });
      }
    }
  }
  return { last, prep };
}

// ---------- 6. two or three stats through the first N games of a season ----------
const COMBOS6 = (() => { const out = []; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { out.push([i, j]); for (let k = j + 1; k < 6; k++) out.push([i, j, k]); } return out; })();
const niceFloor = (k, v) => { const step = k === "pts" ? (v >= 400 ? 50 : 25) : v >= 100 ? 25 : v >= 40 ? 10 : 5; return Math.floor(v / step) * step; };
/** Last night: a player's totals through N games (N a multiple of 5, 3..30) in a combination few seasons since 1993-94 match. */
export function prefixLines({ pg, names = {}, hist, since }) {
  if (!hist?.prefix) return [];
  const out = [], nm = (id) => names[id] || hist.names?.[id] || id;
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), n = gs.length, g = gs[n - 1];
    if (!names[id] || !n || g.d < since || n > 30 || n % 5 !== 0) continue;
    const tot = Object.fromEntries(STATS6.map((k) => [k, gs.reduce((a, x) => a + (x[k] || 0), 0)]));
    const pool = hist.prefix[n] || [];
    let best = null;
    for (const c of COMBOS6) {
      const ks = c.map((i) => STATS6[i]), th = ks.map((k) => niceFloor(k, tot[k]));
      if (ks.some((k, i) => th[i] / n < PREFIX_BAR[k] || th[i] === 0)) continue;   // each stat at its bar (the archive is whole there)
      const from = sinceOf(hist, ks), hit = pool.filter((x) => x[1] >= from && ks.every((k, i) => x[2 + STATS6.indexOf(k)] >= th[i]));
      const cand = { ks, th, hit, from, score: hit.length - (ks.length === 3 ? 0.5 : 0) };
      if (!best || cand.score < best.score) best = cand;
    }
    if (!best || best.hit.length > 5) continue;
    const others = best.hit.sort((a, b) => b[1].localeCompare(a[1])).slice(0, 3).map((x) => `${nm(x[0])} ${x[1]}`);
    out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `prefix|${id}|${n}`, score: r2(best.hit.length === 0 ? 4.4 : best.hit.length <= 2 ? 4.0 : 3.6),
      text: `${names[id]} has ${listAnd(best.ks.map((k) => `${fmt(tot[k])} ${SAY6[k]}`))} through his first ${n} games: ${best.hit.length === 0 ? `no one since ${best.from} had ${listAnd(best.th.map((v, i) => `${fmt(v)} ${SAY6[best.ks[i]]}`))} through ${n}` : `the ${ord(best.hit.length + 1)} player-season since ${best.from} with ${listAnd(best.th.map((v, i) => `${fmt(v)}+ ${SAY6[best.ks[i]]}`))} through ${n} (${others.join("; ")})`}` });
  }
  return out;
}

// ---------- 7. a player's totals over his team's win streak ----------
export const RUN = { min: 6 };
/** Tonight: on a team with a win streak of RUN.min+, each player's totals over the streak against any stretch of as many games. */
export function runLines({ rows, pg, names = {}, hist, today }) {
  if (!hist?.windows) return [];
  const out = [], nm = (id) => names[id] || hist.names?.[id] || id;
  const all = [...rows].filter((g) => !g.cupFinal && g.d < today).sort((a, b) => a.d.localeCompare(b.d));
  const streak = {};
  for (const g of all) for (const [t, won] of [[g.h, g.hs > g.as], [g.a, g.as > g.hs]]) { if (won) (streak[t] ??= []).push(g.d); else streak[t] = []; }
  for (const [t, ds] of Object.entries(streak)) {
    if (ds.length < RUN.min) continue;
    const set = new Set(ds);
    for (const [id, gs0] of Object.entries(pg || {})) {
      const gs = gs0.filter((g) => played(g) && g.team === t && set.has(g.d)), n = gs.length;
      if (!names[id] || n < 5 || n > 20) continue;
      const tot = Object.fromEntries(STATS6.map((k) => [k, gs.reduce((a, x) => a + (x[k] || 0), 0)]));
      const pool = hist.windows[n] || [];
      let best = null;
      for (const c of COMBOS6) {
        const ks = c.map((i) => STATS6[i]), th = ks.map((k) => niceFloor(k, tot[k]));
        if (ks.some((k, i) => th[i] / n < WINDOW_BAR[k] || th[i] === 0)) continue;
        const from = sinceOf(hist, ks), players = new Set(pool.filter((x) => x[1] >= from && ks.every((k, i) => x[3 + STATS6.indexOf(k)] >= th[i])).map((x) => x[0]));
        const cand = { ks, th, players, from, score: players.size - (ks.length === 3 ? 0.5 : 0) };
        if (!best || cand.score < best.score) best = cand;
      }
      if (!best || best.players.size > 5) continue;
      out.push({ kind: "pstreak", team: t, player: names[id], key: `winrun|${id}`, score: r2(best.players.size === 0 ? 4.3 : best.players.size <= 2 ? 3.9 : 3.5),
        text: `Over the ${poss(t)} ${ds.length} straight wins, ${names[id]} has ${listAnd(best.ks.map((k) => `${fmt(tot[k])} ${SAY6[k]}`))} in ${n} games: ${best.players.size === 0 ? `no player since ${best.from} had ${listAnd(best.th.map((v, i) => `${fmt(v)} ${SAY6[best.ks[i]]}`))} in any ${n} straight games he played` : `${best.players.size === 1 ? "one player" : `${best.players.size} players`} since ${best.from} had ${listAnd(best.th.map((v, i) => `${fmt(v)}+ ${SAY6[best.ks[i]]}`))} in ${n} straight games (${best.players.size > 3 ? "including " : ""}${listAnd([...best.players].slice(0, 3).map(nm))})`}` });
    }
  }
  return out;
}

// ---------- 10. a defence's month ----------
// The month's offence, defence and net rating ranks already have lines (seasonlong.js monthLines), and so does a whole season
// without a 30-point game allowed (defenseLines); this is the month: "no player has scored 30 against Minnesota in November".
// 0.370.7 (the user, 12/18: "you can also drop the line to 4 games for teams when checking monthly stats"): games 4, his number (6 before, Claude's)
export const MONTH = { games: 4, most: 3 };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function monthLines({ rows, today }) {
  const ym = today.slice(0, 7), mon = MONTHS[+today.slice(5, 7) - 1], out = [];
  const T = {}, season = {};
  for (const g of rows.filter((x) => x.d < today && !x.cupFinal)) for (const [t, side] of [[g.h, 1], [g.a, 0]]) {
    // the opponent's players: a pl row's side is 0 for the home team, so the home team's opponents are side 1
    const n30 = Object.values(g.pl || {}).filter((v) => v[0] === side && v[3] >= 30).length;
    season[t] = (season[t] || 0) + n30;
    if (g.d.slice(0, 7) !== ym) continue;
    const r = (T[t] ??= { g: 0, n30: 0 }); r.g++; r.n30 += n30;
  }
  const ok = Object.entries(T).filter(([, r]) => r.g >= MONTH.games);
  if (ok.length < 20) return out;
  // 0.370.6 (the home page review of 12/17, finding 4: "No player has scored 30 against the Pacers in December (6 games):
  // the only team" when nobody had against the Lakers either, in 5 games; the 6-game floor had dropped them from the count):
  // the floor decides who gets a line, not who is counted. Every team with a game in the month and no 30-point scorer
  // against it is one of the teams, the ones under the floor with their games said, and so is a team that has allowed none
  // all season (it has the season's line, defenseLines, and no month line of its own).
  const none = Object.entries(T).filter(([, r]) => r.g > 0 && r.n30 === 0);
  if (none.length > MONTH.most) return out;
  const say = ([t, r]) => `${nick(t)}${r.g < MONTH.games ? `, ${r.g} ${r.g === 1 ? "game" : "games"}` : ""}`;
  for (const [t, r] of none.filter(([x, y]) => y.g >= MONTH.games && season[x] > 0)) out.push({ kind: "defense", team: t, player: null, key: `month30|${t}|${ym}`, score: r2(none.length === 1 ? 3.9 : 3.5),
    text: `No player has scored 30 against the ${nick(t)} in ${mon} (${r.g} games)${none.length === 1 ? ": the only team" : `: one of ${none.length} teams (with the ${none.filter((x) => x[0] !== t).map(say).join("; the ")})`}; they allowed ${season[t]} before ${mon}` });
  return out;
}
