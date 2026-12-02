// Nine concepts from the user's posts (0.209.0; the user, 12/2, 10:40 AM, with fourteen old posts from ESPN Insights, NBC Sports
// California and MSG: "Maybe some of them can help ideate stats worth tracking if they aren't already … it doesn't need to be
// specific to that player, team, or stat. It's more of a concept"; 10:47 AM: "all nine work"). claude/screenshot-ideas-2026-12-02.md.
//
//   firstNLines     a count of big games through a player's first N career games ("his 10th 25-point game in his 20th career
//                   game"), against every debut since 1993-94
//   madeRunLines    runs on more box-score columns: made field goals, made free throws, offensive rebounds ("8th straight game
//                   with 13+ FG"), against every run in a season since 1993-94; tonight's: one more ties or passes a name
//   rareTrioLines   last night's line in any three of the six counting stats, done 4 or fewer times since 1993-94 ("the 1st
//                   player with 50 points, 5 blocks and 5 threes"); the live five stay NBA Live's (src/situations/linerare.js)
//   seasonComboLines  one season's count of a multi-stat game against every season since 1993-94 ("his 4th game this season with
//                   40, 10 and 5 blocks")
//   pairLines       two teammates both reaching a line in the same game, their running count together ("each had 30-5-5 for the
//                   7th time")
//   ageCutLines     counts by an age ("the most 50-point games by anyone 22 or younger"), 20 to 24 (teenagers: nightfeats.js)
//   posRank         a career count's rank among guards, forwards or centers ("only four guards have more"), added to careerLines
//   outcomeLines    what happened next: how the seasons that started like this one ended ("each of the previous 5 made the Finals")
//   nightCountLines league-wide counts for one night (40-point scorers, triple-doubles) against every night since 1993-94, and
//                   15-point comebacks against every night this season (the play-by-play is this season's only)
//
// The history is src/data/morefeats-history-2025-26.json.gz (tools/morefeats-history.mjs, from the box-score archive) and the
// playoff results (src/data/nba-playoffs-older.json.gz, tools/fetch-older-playoffs.mjs; nba-results-history.json from 2016-17).
// Every count is of regular-season games a player played. Ranks decide, not cuts; a list kept short (the top 15 or 25) is used
// only where it is whole at the number said.
import { ord, mdy, poss } from "../text.js";

const r2 = (x) => Math.round(x * 100) / 100;
const played = (g) => g.min > 0 || g.cameo;
const listAnd = (xs) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const tens = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk].filter((x) => x >= 10).length;
const seasonTag = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7), a = m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };

/**
 * 0.210.0: the box scores reach 1976-77 (NBA.com's game logs before the archive), but steals, blocks and offensive rebounds are
 * whole only from 1983-84. A table says where it starts (`from`); a line says the later of that and its stats' first season.
 * Threes before 1979-80 are 0 (no three-point line), so they start with the rest. A double-double or triple-double before
 * 1983-84 counts steals and blocks only where NBA.com has them (most games): its window is the points' and rebounds'.
 */
export const STAT_FROM = { pts: 1973, reb: 1973, ast: 1973, fg3m: 1973, fgm: 1973, ftm: 1973, stl: 1983, blk: 1983, oreb: 1983 };   // 0.215.0: 1973-74 (was 1976-77)
export const yearTag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
export const sinceOf = (hist, stats = []) => { const base = +String(hist?.from || "1993-94").slice(0, 4); return yearTag(Math.max(base, ...stats.map((k) => STAT_FROM[k] ?? base))); };

/**
 * A rank against a list kept to its top K: { r, tied, passed } or null when the list can't say (it is full and its last entry
 * is at or above the number, so others with the same number may be missing). list: [[count, ...]] best first; mine: the
 * count; was: the count before last night (to name whom he passed).
 */
export function rankOf(list, mine, K, was = null) {
  const L = [...list].sort((a, b) => b[0] - a[0]);
  if (L.length >= K && L[L.length - 1][0] >= mine) return null;
  const r = 1 + L.filter((x) => x[0] > mine).length, tied = L.filter((x) => x[0] === mine), passed = was == null ? [] : L.filter((x) => x[0] >= was && x[0] < mine);
  return { r, tied, passed, top: L[0] || null };
}
/** A kept list (the archive's top K) says nothing about a number at or below its last entry once it is full. */
export const whole = (list, K, mine) => !(list && list.length >= K && Math.min(...list.map((x) => x[0])) >= mine);
const placeText = (r, tied, what = "most") => `${tied ? "tied for " : ""}${r === 1 ? `the ${what}` : `the ${ord(r)}-${what}`}`;

// ---------- 1. big games through a player's first N career games ----------
export const FIRSTN_KINDS = [
  ["td", (l) => tens(l) >= 3, "triple-double", "triple-doubles", ["pts", "reb", "ast"]], ["pts40", (l) => l.pts >= 40, "40-point game", "40-point games", ["pts"]],
  ["pts30", (l) => l.pts >= 30, "30-point game", "30-point games", ["pts"]], ["pts25", (l) => l.pts >= 25, "25-point game", "25-point games", ["pts"]],
  ["dd", (l) => tens(l) >= 2, "double-double", "double-doubles", ["pts", "reb", "ast"]], ["pts20", (l) => l.pts >= 20, "20-point game", "20-point games", ["pts"]],
  ["ast10", (l) => l.ast >= 10, "10-assist game", "10-assist games", ["ast"]], ["reb15", (l) => l.reb >= 15, "15-rebound game", "15-rebound games", ["reb"]],
];
export const FIRSTN = { keep: 15, min: 3, top: 3, topTied: 5, rounds: new Set([5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 82]) };
/** hist.firstN: { kind: [for N = 1..82: [[count, id, season]] the FIRSTN.keep best] }. rookies: this season's debuts (ids). */
export function firstNLines({ pg, names = {}, hist, rookies = [], since }) {
  if (!hist?.firstN) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const cnt = {};   // this season's rookies: counts through each N
  for (const id of rookies) { const gs = (pg[id] || []).filter(played).slice(0, 82); const c = {}; cnt[id] = gs.map((g) => { for (const [k, t] of FIRSTN_KINDS) if (t(g)) c[k] = (c[k] || 0) + 1; return { ...c }; }); }
  const out = [];
  for (const id of rookies) {
    const gs = (pg[id] || []).filter(played), n = gs.length, g = gs[n - 1];
    if (!names[id] || !n || n > 82 || g.d < since) continue;
    let best = null;
    for (const [k, test, one, , st] of FIRSTN_KINDS) {
      if (!test(g)) continue;
      const mine = cnt[id][n - 1][k] || 0;
      if (mine < FIRSTN.min) continue;
      const others = [...(hist.firstN[k]?.[n - 1] || []), ...Object.entries(cnt).filter(([o, a]) => o !== id && a.length >= n && a[n - 1][k]).map(([o, a]) => [a[n - 1][k], o, seasonTag(g.d)])];
      if (!whole(hist.firstN[k]?.[n - 1], FIRSTN.keep, mine)) continue;
      const R = rankOf(others, mine, Infinity);
      if (!R || !(R.r <= FIRSTN.top || (R.tied.length && R.r <= FIRSTN.topTied))) continue;
      // a place he keeps every game isn't news: said at a round N, or when the place is better than after his previous game
      if (!FIRSTN.rounds.has(n) && n > 1) {
        const m0 = cnt[id][n - 2][k] || 0, o0 = [...(hist.firstN[k]?.[n - 2] || []), ...Object.entries(cnt).filter(([o, a]) => o !== id && a.length >= n - 1 && a[n - 2][k]).map(([o, a]) => [a[n - 2][k], o])];
        const R0 = m0 ? rankOf(o0, m0, Infinity) : null;
        if (R0 && (R0.r < R.r || (R0.r === R.r && !(R0.tied.length && !R.tied.length)))) continue;
      }
      const sc = (R.r === 1 ? 4.2 : R.r <= 3 ? 3.8 : 3.4) + (["td", "pts40", "pts30"].includes(k) ? 0.2 : k === "pts20" || k === "dd" ? -0.2 : 0);
      if (best && best.sc >= sc) continue;
      const with_ = R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 3).map((x) => `${nm(x[1])} in ${x[2]}`))})` : R.r > 1 && R.top ? ` (most: ${nm(R.top[1])}, ${R.top[0]} in ${R.top[2]})` : "";
      best = { sc, k, text: `${names[id]}'s ${ord(mine)} ${one} in his first ${n} career games: ${placeText(R.r, R.tied.length)} by a player in his first ${n} since ${sinceOf(hist, st)}${with_}` };
    }
    if (best) out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `firstn|${id}|${best.k}|${n}`, score: r2(best.sc), text: best.text });
  }
  return out;
}

// ---------- 2. runs on more columns ----------
export const RUN_KINDS = [
  ["fgm15", (l) => l.fgm >= 15, "15+ made field goals", ["fgm"]], ["fgm12", (l) => l.fgm >= 12, "12+ made field goals", ["fgm"]], ["fgm10", (l) => l.fgm >= 10, "10+ made field goals", ["fgm"]],
  ["ftm12", (l) => l.ftm >= 12, "12+ made free throws", ["ftm"]], ["ftm10", (l) => l.ftm >= 10, "10+ made free throws", ["ftm"]], ["oreb5", (l) => l.oreb >= 5, "5+ offensive rebounds", ["oreb"]],
];
export const MADE_RUN = { keep: 30, min: 3, top: 10 };
/** hist.runs: { kind: [[games, id, season, last date]] } the MADE_RUN.keep longest in a season (one a player-season). -> { last, prep } */
export function madeRunLines({ pg, names = {}, hist, since }) {
  if (!hist?.runs) return { last: [], prep: [], live: [] };
  const nm = (id) => names[id] || hist.names?.[id] || id;
  // 0.217.0 (the user, 12/2, asked whether NBA Live should card these: "maybe if it's significant based on previous data"):
  // `live` is what one more such game tonight would be, for every active run whose next game ranks in the MADE_RUN.top
  // longest in a season: { id, name, team, k, stat, min, n, r, text } (one a player and stat, the best place). The bridge
  // shows the text when his box score reaches `min` in `stat`.
  const live = [];
  // this season's best run of each kind for every player (others' finished runs count too)
  const cur = {};
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played);
    for (const [k, test] of RUN_KINDS) { let n = 0, best = 0; for (const g of gs) { n = test(g) ? n + 1 : 0; best = Math.max(best, n); } let now = 0; for (let i = gs.length - 1; i >= 0 && test(gs[i]); i--) now++; (cur[id] ??= {})[k] = { best, now }; }
  }
  const last = [], prep = [];
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), g = gs[gs.length - 1];
    if (!names[id] || !g) continue;
    let bestLast = null, bestPrep = null; const bestLive = {};
    for (const [k, , say, st] of RUN_KINDS) {
      const n = cur[id][k].now, since = sinceOf(hist, st);
      if (n < MADE_RUN.min) continue;
      const S = seasonTag(g.d), others = [...(hist.runs[k] || []), ...Object.entries(cur).filter(([o, c]) => o !== id && c[k].best >= MADE_RUN.min).map(([o, c]) => [c[k].best, o, S])];
      if (!whole(hist.runs[k], MADE_RUN.keep, n)) continue;
      const R = rankOf(others, n, Infinity, n - 1);
      if (!R || R.r > MADE_RUN.top) continue;
      const sc = (R.r === 1 ? 4.2 : R.r <= 3 ? 3.8 : 3.4) + (k.startsWith("fgm") ? 0.2 : 0) + (k === "fgm15" || k === "ftm12" ? 0.2 : 0);
      if (g.d >= since && (R.r === 1 || R.tied.length || R.passed.length) && !(bestLast && bestLast.sc >= sc)) {
        const tail = R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 3).map((x) => `${nm(x[1])} in ${x[2]}`))})` : R.r > 1 && R.top ? ` (longest: ${nm(R.top[1])}, ${R.top[0]} in ${R.top[2]})` : "";
        bestLast = { sc, k, text: `${names[id]} has ${say} in ${n} straight games: ${placeText(R.r, R.tied.length, "longest")} run in a season since ${since}${tail}` };
      }
      if (whole(hist.runs[k], MADE_RUN.keep, n + 1)) {
        const R1 = rankOf(others, n + 1, Infinity), [, stat, min] = /^([a-z]+)(\d+)$/.exec(k);
        if (R1 && R1.r <= MADE_RUN.top && !(bestLive[stat] && bestLive[stat].r <= R1.r)) {
          const tail = R1.tied.length ? ` (with ${listAnd(R1.tied.slice(0, 3).map((x) => `${nm(x[1])} in ${x[2]}`))})` : R1.r > 1 && R1.top ? ` (longest: ${nm(R1.top[1])}, ${R1.top[0]} in ${R1.top[2]})` : "";
          bestLive[stat] = { id, name: names[id], team: g.team, k, stat, min: Number(min), n: n + 1, r: R1.r, text: `${say} in ${n + 1} straight games: ${placeText(R1.r, R1.tied.length, "longest")} run in a season since ${since}${tail}` };
        }
      }
      // tonight: one more ties or passes a run on the list
      const ahead = others.filter((x) => x[0] > n).sort((a, b) => a[0] - b[0])[0], at = others.filter((x) => x[0] === n + 1);
      if (ahead && ahead[0] === n + 1 && !(bestPrep && bestPrep.sc >= sc - 0.4)) {
        const R1 = whole(hist.runs[k], MADE_RUN.keep, n + 1) ? rankOf(others, n + 1, Infinity) : null;
        if (R1) bestPrep = { sc: sc - 0.4, k, text: `${names[id]} has ${say} in ${n} straight games; one more tonight ties ${listAnd(at.slice(0, 2).map((x) => `${nm(x[1])} (${x[2]})`))} for ${R1.r === 1 ? "the longest" : `the ${ord(R1.r)}-longest`} run in a season since ${since}` };
      }
    }
    if (bestLast) last.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `madeRun|${id}|${bestLast.k}`, score: r2(bestLast.sc), text: bestLast.text });
    if (bestPrep) prep.push({ kind: "pstreak", team: g.team, player: names[id], key: `madeRunNext|${id}|${bestPrep.k}`, score: r2(bestPrep.sc), text: bestPrep.text });
    live.push(...Object.values(bestLive));
  }
  return { last, prep, live };
}

// ---------- 3. any three of the six counting stats ----------
export const SIX = ["pts", "reb", "ast", "fg3m", "stl", "blk"];
export const CAPS = { pts: 100, reb: 40, ast: 30, fg3m: 16, stl: 12, blk: 15 };
// as in src/situations/linerare.js: a stat counts toward a combination only when it is notable on its own
export const NOTABLE = { pts: 20, reb: 10, ast: 10, fg3m: 5, stl: 4, blk: 4 };
export const TRIOS = (() => { const o = []; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) for (let k = j + 1; k < 6; k++) o.push([SIX[i], SIX[j], SIX[k]]); return o; })();
export const trioId = (keys) => keys.join("-");
export const RARE_MAX = 4;
const WORD = { pts: ["point", "points"], reb: ["rebound", "rebounds"], ast: ["assist", "assists"], fg3m: ["three", "threes"], stl: ["steal", "steals"], blk: ["block", "blocks"] };
/** a line's cell in a trio: each stat capped, and 0 where it isn't notable on its own */
export const trioCell = (keys, l) => keys.map((k) => { const v = Math.min(CAPS[k], Math.max(0, Math.floor(Number(l[k]) || 0))); return v >= NOTABLE[k] ? v : 0; });
const phrase = (keys, l) => { const ks = SIX.filter((k) => keys.includes(k)), p = ks.map((k) => `${l[k]} ${WORD[k][l[k] === 1 ? 0 : 1]}`); return p.length > 1 ? `${p.slice(0, -1).join(", ")} and ${p.at(-1)}` : p[0]; };
/**
 * hist.trios: { "pts-reb-ast": { h: [[x, y, z, n]], top: [[x, y, z, id, team, date]] } } (cells after trioCell; top: the games
 * whose own count is RARE_MAX + 1 or fewer). Last night's lines, each against every game before it.
 */
export function rareTrioLines({ pg, names = {}, hist, since }) {
  if (!hist?.trios) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const before = [], lastN = [];
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) (g.d >= since ? lastN : before).push({ id, g });
  const out = [];
  // this season's earlier lines, per trio: only those with 2+ notable stats can match a query of 2+ stats
  const B = {};
  for (const t of TRIOS) B[trioId(t)] = before.map((r) => [trioCell(t, r.g), r]).filter(([c]) => c.filter((x) => x > 0).length >= 2);
  const count = (t, v, skipKeys) => {
    const q = v.map((x, i) => (skipKeys.includes(i) ? 0 : x));
    let n = 0;
    for (const [x, y, z, c] of hist.trios[trioId(t)]?.h || []) if (x >= q[0] && y >= q[1] && z >= q[2]) n += c;
    const who = [];
    for (const [c, r] of B[trioId(t)]) if (c[0] >= q[0] && c[1] >= q[1] && c[2] >= q[2]) { n++; who.push([nm(r.id), r.g.d]); }
    return { n, q, who };
  };
  for (const { id, g } of lastN) {
    if (!names[id]) continue;
    let best = null;
    for (const t of TRIOS) {
      const v = trioCell(t, g);
      if (v.filter((x) => x > 0).length < 2) continue;
      let c = count(t, v, v.map((x, i) => (x > 0 ? -1 : i)).filter((i) => i >= 0));
      if (c.n > RARE_MAX) continue;
      // the stats that matter: one whose removal leaves the count the same is left out
      let drop = v.map((x, i) => (x > 0 ? -1 : i)).filter((i) => i >= 0);
      for (let i = 0; i < 3; i++) { if (drop.includes(i) || 3 - drop.length <= 2) continue; const c2 = count(t, v, [...drop, i]); if (c2.n === c.n) { drop = [...drop, i]; c = c2; } }
      const keys = t.filter((_, i) => !drop.includes(i));
      const cand = { n: c.n, keys, c, t };
      if (!best || cand.n < best.n || (cand.n === best.n && cand.keys.length < best.keys.length)) best = cand;
    }
    if (!best) continue;
    const named = [...(hist.trios[trioId(best.t)]?.top || []).filter((x) => x[0] >= best.c.q[0] && x[1] >= best.c.q[1] && x[2] >= best.c.q[2]).map((x) => [nm(x[3]), x[5]]), ...best.c.who]
      .sort((a, b) => b[1].localeCompare(a[1])).slice(0, 4).map(([w, d]) => `${w} ${mdy(d)}`);
    const n = best.n, since = sinceOf(hist, best.t);   // the trio's window: its table counts games from then
    out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `trio|${id}|${g.d}|${best.keys.join("-")}`, score: r2(n === 0 ? 4.4 : n === 1 ? 4.0 : 3.6),
      text: `${names[id]} had ${phrase(best.keys, g)} vs ${g.opp}: ${n === 0 ? `no one else has done that in a game since ${since}` : `the ${ord(n + 1)} such game since ${since}${named.length === n ? ` (${named.join(", ")})` : ""}`}` });
  }
  return out;
}

// ---------- 4. one season's count of a multi-stat game ----------
const ge = (m) => Object.assign((l) => Object.entries(m).every(([k, v]) => (l[k] || 0) >= v), { stats: Object.keys(m) });
export const statsOf = (test) => test.stats || ["pts", "reb", "ast"];   // a triple-double: the window of points and rebounds
export const SEASON_COMBOS = [
  ["p40r10b5", ge({ pts: 40, reb: 10, blk: 5 }), "40 points, 10 rebounds and 5 blocks"], ["p30r10b5", ge({ pts: 30, reb: 10, blk: 5 }), "30 points, 10 rebounds and 5 blocks"],
  ["p40r10", ge({ pts: 40, reb: 10 }), "40 points and 10 rebounds"], ["p40a10", ge({ pts: 40, ast: 10 }), "40 points and 10 assists"],
  ["p40r5a5", ge({ pts: 40, reb: 5, ast: 5 }), "40 points, 5 rebounds and 5 assists"], ["p30r10a5", ge({ pts: 30, reb: 10, ast: 5 }), "30 points, 10 rebounds and 5 assists"],
  ["p30r10", ge({ pts: 30, reb: 10 }), "30 points and 10 rebounds"], ["p30a10", ge({ pts: 30, ast: 10 }), "30 points and 10 assists"],
  ["p30r5a5", ge({ pts: 30, reb: 5, ast: 5 }), "30 points, 5 rebounds and 5 assists"], ["p40t5", ge({ pts: 40, fg3m: 5 }), "40 points and 5 threes"],
  ["p30t5", ge({ pts: 30, fg3m: 5 }), "30 points and 5 threes"], ["p20r20", ge({ pts: 20, reb: 20 }), "20 points and 20 rebounds"],
  ["p20a15", ge({ pts: 20, ast: 15 }), "20 points and 15 assists"], ["p30td", (l) => l.pts >= 30 && tens(l) >= 3, "a 30-point triple-double"],
];
export const SEASON_COMBO = { keep: 25, min: 2, top: 5 };
/** hist.seasonCombos: { kind: [[count, id, season]] the SEASON_COMBO.keep best player-seasons } */
export function seasonComboLines({ pg, names = {}, hist, since }) {
  if (!hist?.seasonCombos) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const cnt = {};
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) for (const [k, t] of SEASON_COMBOS) if (t(g)) { const c = (cnt[id] ??= {}); c[k] = (c[k] || 0) + 1; }
  const out = [];
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), g = gs[gs.length - 1];
    if (!names[id] || !g || g.d < since) continue;
    let best = null;
    for (const [k, test, say] of SEASON_COMBOS) {
      if (!test(g)) continue;
      const mine = cnt[id][k];
      if (mine < SEASON_COMBO.min) continue;
      const S = seasonTag(g.d), others = [...(hist.seasonCombos[k] || []), ...Object.entries(cnt).filter(([o, c]) => o !== id && c[k]).map(([o, c]) => [c[k], o, S])];
      if (!whole(hist.seasonCombos[k], SEASON_COMBO.keep, mine)) continue;
      const R = rankOf(others, mine, Infinity, mine - 1);
      if (!R || R.r > SEASON_COMBO.top || !(R.r === 1 || R.tied.length || R.passed.length)) continue;
      const sc = (R.r === 1 ? 4.2 : R.r <= 3 ? 3.8 : 3.4) + (k.startsWith("p40") || k === "p30td" || k === "p30r10b5" ? 0.2 : 0);
      if (best && best.sc >= sc) continue;
      const tail = R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 3).map((x) => `${nm(x[1])} in ${x[2]}`))})` : R.r > 1 && R.top ? ` (most: ${nm(R.top[1])}, ${R.top[0]} in ${R.top[2]})` : R.passed.length ? ` (passing ${listAnd(R.passed.slice(0, 2).map((x) => `${nm(x[1])}'s ${x[0]} in ${x[2]}`))})` : "";
      best = { sc, k, text: `${names[id]}'s ${ord(mine)} game this season with ${say}: ${placeText(R.r, R.tied.length)} in a season since ${sinceOf(hist, statsOf(test))}${tail}` };
    }
    if (best) out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `seasoncombo|${id}|${best.k}`, score: r2(best.sc), text: best.text });
  }
  return out;
}

// ---------- 5. two teammates, the same line, the same game ----------
export const PAIR_KINDS = [
  ["p30r5a5", ge({ pts: 30, reb: 5, ast: 5 }), "30 points, 5 rebounds and 5 assists each"], ["p30", ge({ pts: 30 }), "30 points each"],
  ["p20r10", ge({ pts: 20, reb: 10 }), "20 points and 10 rebounds each"], ["p25r5a5", ge({ pts: 25, reb: 5, ast: 5 }), "25 points, 5 rebounds and 5 assists each"],
  ["p25", ge({ pts: 25 }), "25 points each"],
];
export const PAIR = { keep: 25, min: 3, top: 5 };
export const pairKey = (a, b) => (String(a) < String(b) ? `${a}|${b}` : `${b}|${a}`);
/**
 * hist.pairs: { kind: { top: [[count, "idA|idB"]] the PAIR.keep most, cur: { "idA|idB": count } for pairs with a player of the
 * last two seasons } }. rows: this season's games, with pl (src/situations/trends.js LINE_IX).
 */
export function pairLines({ pg, names = {}, hist, since }) {
  if (!hist?.pairs) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  // this season's team games: who met each kind
  const byGame = {};
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) (byGame[`${g.gameId}|${g.team}`] ??= { d: g.d, team: g.team, opp: g.opp, ls: [] }).ls.push([id, g]);
  const now = {};   // kind -> pairKey -> this season's count
  for (const G of Object.values(byGame)) for (const [k, t] of PAIR_KINDS) { const ids = G.ls.filter(([, l]) => t(l)).map(([i]) => i); for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const pk = pairKey(ids[i], ids[j]); (now[k] ??= {})[pk] = (now[k][pk] || 0) + 1; } }
  const out = [];
  for (const G of Object.values(byGame)) {
    if (G.d < since) continue;
    let best = null;
    for (const [k, t, say] of PAIR_KINDS) {
      const ids = G.ls.filter(([, l]) => t(l)).map(([i]) => i);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const pk = pairKey(ids[i], ids[j]), mine = (hist.pairs[k]?.cur?.[pk] || 0) + (now[k]?.[pk] || 0);
        if (mine < PAIR.min || !names[ids[i]] || !names[ids[j]]) continue;
        const pool = new Map((hist.pairs[k]?.top || []).map(([c, p]) => [p, c]));
        for (const [p, c] of Object.entries(hist.pairs[k]?.cur || {})) pool.set(p, c + (now[k]?.[p] || 0));
        for (const [p, c] of Object.entries(now[k] || {})) if (!pool.has(p)) pool.set(p, c);
        pool.delete(pk);
        if (!whole(hist.pairs[k]?.top, PAIR.keep, mine)) continue;
        const R = rankOf([...pool].map(([p, c]) => [c, p]), mine, Infinity, mine - 1);
        if (!R || R.r > PAIR.top || !(R.r === 1 || R.tied.length || R.passed.length)) continue;
        const sc = (R.r === 1 ? 4.1 : R.r <= 3 ? 3.7 : 3.3) + (k === "p30r5a5" || k === "p30" ? 0.2 : 0);
        if (best && best.sc >= sc) continue;
        const two = (p) => p.split("|").map(nm).join(" and ");
        const tail = R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 2).map((x) => two(x[1])))})` : R.r > 1 && R.top ? ` (most: ${two(R.top[1])}, ${R.top[0]})` : "";
        const [a, b] = [ids[i], ids[j]].sort((x, y) => (G.ls.find((z) => z[0] === y)[1].pts - G.ls.find((z) => z[0] === x)[1].pts));
        best = { sc, k, pk, text: `${names[a]} and ${names[b]} had ${say} vs ${G.opp}, the ${ord(mine)} time together: ${placeText(R.r, R.tied.length)} by two teammates since ${sinceOf(hist, statsOf(t))}${tail}` };
      }
    }
    if (best) out.push({ kind: "unique", team: G.team, date: G.d, key: `pair|${best.pk}|${best.k}`, score: r2(best.sc), text: best.text });
  }
  return out;
}

// ---------- 6. counts by an age ----------
export const AGE_CUT_FEATS = [
  ["pts50", (l) => l.pts >= 50, "50-point game", "50-point games"], ["pts40", (l) => l.pts >= 40, "40-point game", "40-point games"],
  ["td", (l) => tens(l) >= 3, "triple-double", "triple-doubles"], ["reb20", (l) => l.reb >= 20, "20-rebound game", "20-rebound games"],
  ["ast15", (l) => l.ast >= 15, "15-assist game", "15-assist games"], ["pts30", (l) => l.pts >= 30, "30-point game", "30-point games"],
];
export const AGE_CUTS = [20, 21, 22, 23, 24];   // "N or younger"; 19 or younger is the teenager lines' (src/records/nightfeats.js)
export const AGE_CUT = { keep: 15, min: 2, top: 3, topTied: 5 };
export const years = (dob, d) => { const [y, m, dd] = dob.split("-").map(Number), [Y, M, D] = d.split("-").map(Number); return Y - y - (M < m || (M === m && D < dd) ? 1 : 0); };
/**
 * hist.ageCut: { kind: { N: [[count, id]] the AGE_CUT.keep most by anyone N or younger }, cur: { kind: { id: { N: count } } } for
 * players born 1998 or later }. dob: { id: "YYYY-MM-DD" }.
 */
export function ageCutLines({ pg, dob, names = {}, hist, since }) {
  if (!hist?.ageCut || !dob) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const at = (id, k, N) => {   // his count at N or younger: the archive's and this season's
    let c = hist.ageCut.cur?.[k]?.[id]?.[N] || 0;
    for (const g of (pg[id] || []).filter(played)) if (AGE_CUT_FEATS.find((f) => f[0] === k)[1](g) && years(dob[id], g.d) <= N) c++;
    return c;
  };
  const out = [];
  for (const [id, gs0] of Object.entries(pg || {})) {
    const gs = gs0.filter(played), g = gs[gs.length - 1];
    if (!names[id] || !g || g.d < since || !dob[id]) continue;
    const age = years(dob[id], g.d);
    if (!AGE_CUTS.includes(age)) continue;
    let best = null;
    for (const [k, test, one] of AGE_CUT_FEATS) {
      if (!test(g)) continue;
      const mine = at(id, k, age);
      if (mine < AGE_CUT.min) continue;
      const pool = new Map((hist.ageCut[k]?.[age] || []).map(([c, o]) => [o, c]));
      for (const o of Object.keys(pg)) if (o !== id && dob[o] && years(dob[o], since) <= age + 1) { const c = at(o, k, age); if (c > (pool.get(o) || 0)) pool.set(o, c); }
      pool.delete(id);
      if (!whole(hist.ageCut[k]?.[age], AGE_CUT.keep, mine)) continue;
      const R = rankOf([...pool].map(([o, c]) => [c, o]), mine, Infinity);
      if (!R || !(R.r <= AGE_CUT.top || (R.tied.length && R.r <= AGE_CUT.topTied))) continue;
      const sc = (R.r === 1 ? 4.1 : R.r <= 3 ? 3.7 : 3.3) + (k === "pts50" || k === "td" ? 0.3 : k === "pts30" ? -0.4 : 0);
      if (best && best.sc >= sc) continue;
      const tail = R.tied.length ? ` (with ${listAnd(R.tied.slice(0, 3).map((x) => nm(x[1])))})` : R.r > 1 && R.top ? ` (most: ${nm(R.top[1])}, ${R.top[0]})` : "";
      best = { sc, k, text: `${names[id]}'s ${ord(mine)} ${one} at ${age} or younger: ${placeText(R.r, R.tied.length)} by anyone ${age} or younger since ${sinceOf(hist, ["pts", "reb", "ast"])}${tail}` };
    }
    if (best) out.push({ kind: "unique", team: g.team, player: names[id], date: g.d, key: `agecut|${id}|${best.k}|${age}`, score: r2(best.sc), text: best.text });
  }
  return out;
}

// ---------- 7. a career count among guards, forwards or centers ----------
const POS_WORD = { G: ["guard", "guards"], F: ["forward", "forwards"], C: ["center", "centers"] };
/**
 * For careerLines (src/records/seasonfeats.js): the clause after "on that list" when his rank among players of his position (the
 * archive's most common ESPN position label, src/data/morefeats-history: pos) is better than his rank overall and in the top 5.
 * list: [[id, count]] best first (everyone); pos: { id: "G" | "F" | "C" | "?" }: nothing is said when he, or anyone above him,
 * has no clear position (0.210.0: Kobe Bryant, ESPN mostly a forward, NBA.com "F-G", above James Harden).
 */
export function posClause(list, id, mine, pos, nm) {
  const p = pos?.[id];
  if (!p || p === "?") return "";
  if (list.some((x) => x[0] !== id && x[1] > mine && (!pos[x[0]] || pos[x[0]] === "?"))) return "";   // a swingman above him: not said
  const same = list.filter((x) => x[0] !== id && pos[x[0]] === p && x[1] > mine);
  const all = list.filter((x) => x[0] !== id && x[1] > mine);
  if (same.length >= all.length || same.length > 4) return "";
  const [one, many] = POS_WORD[p], tied = list.some((x) => x[0] !== id && pos[x[0]] === p && x[1] === mine);
  return same.length === 0 ? `; ${tied ? "tied for " : ""}the most by a ${one}` : `; only ${same.length === 1 ? "one" : ["two", "three", "four"][same.length - 2]} ${same.length === 1 ? one : many} ${same.length === 1 ? "has" : "have"} more (${listAnd(same.map((x) => nm(x[0])))})`;
}

// ---------- 8. what happened next ----------
/**
 * Playoff series from games [date, home, away, hs, as, type] (type 3; the play-in left out by the caller). -> { season: {
 * champion, finalist, won: { TEAM: series won } } } (a team in the playoffs has an entry, 0 when it lost its first series).
 */
export function seriesOf(games) {
  const S = {};
  for (const [d, h, a, hs, as, type] of games) {
    if (type !== 3 || hs == null || as == null || hs === as) continue;
    const s = seasonTag(d), pk = [h, a].sort().join("|"), x = ((S[s] ??= {})[pk] ??= { first: d, last: d, w: {} });
    x.last = d > x.last ? d : x.last; const win = hs > as ? h : a; x.w[win] = (x.w[win] || 0) + 1;
  }
  const out = {};
  for (const [s, pairs] of Object.entries(S)) {
    const won = {}, list = Object.entries(pairs).map(([pk, x]) => { const [a, b] = pk.split("|"); const wa = x.w[a] || 0, wb = x.w[b] || 0; return { a, b, winner: wa > wb ? a : b, loser: wa > wb ? b : a, last: x.last }; });
    for (const x of list) { won[x.a] ??= 0; won[x.b] ??= 0; won[x.winner]++; }
    const fin = list.sort((p, q) => q.last.localeCompare(p.last))[0];
    out[s] = { champion: fin?.winner || null, finalist: fin?.loser || null, won };
  }
  return out;
}
export const OUTCOME = { minGames: 10, maxGames: 60, high: 0.75, low: 0.25, maxMatches: 40, every: 5, from: "1993-94", skip: ["1999-00"] };
/**
 * rows: this season ({ d, h, a, hs, as }); older, recent: the results files (regular season); playoffs: seriesOf(...) for every
 * season on file; skip: seasons whose playoffs aren't whole (src/data/nba-playoffs-older.json.gz incomplete: 2000-01). A team that played last night with a record of .750 or better (.250 or worse) after 10-60 games: the
 * team-seasons since 1993-94 at least that good (bad) through as many games, and how their seasons ended.
 */
export function outcomeLines({ rows, older = null, recent = null, playoffs = {}, skip = [], since, from = OUTCOME.from }) {
  const left = [...new Set([...OUTCOME.skip, ...skip])].sort(), aside = left.length ? ` (${listAnd(left)} aside)` : "";
  const pick = (f, typeCol) => {
    if (!f?.games) return [];
    const c = f.columns || [], ix = (n, i) => (c.indexOf(n) >= 0 ? c.indexOf(n) : i), T = typeCol ? c.indexOf("type") : -1;
    return f.games.filter((g) => T < 0 || g[T] === 2).map((g) => [g[ix("date", 0)], g[ix("home", 1)], g[ix("away", 2)], g[ix("homeScore", 3)], g[ix("awayScore", 4)]]);
  };
  const seq = {};   // "TEAM|season" -> wins after each game
  for (const [d, h, a, hs, as] of [...pick(older), ...pick(recent, true)].sort((x, y) => x[0].localeCompare(y[0]))) {
    if (hs == null || as == null || hs === as) continue;
    const s = seasonTag(d);
    if (s < from || left.includes(s)) continue;
    for (const [t, w] of [[h, hs > as], [a, as > hs]]) { const L = (seq[`${t}|${s}`] ??= []); L.push((L.length ? L[L.length - 1] : 0) + (w ? 1 : 0)); }
  }
  const now = {};
  for (const g of [...(rows || [])].sort((x, y) => x.d.localeCompare(y.d))) for (const [t, w] of [[g.h, g.hs > g.as], [g.a, g.as > g.hs]]) { const L = (now[t] ??= []); L.push({ d: g.d, w: (L.length ? L[L.length - 1].w : 0) + (w ? 1 : 0) }); }
  const out = [];
  for (const [team, L] of Object.entries(now)) {
    const n = L.length, last = L[n - 1];
    if (last.d < since || n < OUTCOME.minGames || n > OUTCOME.maxGames) continue;
    const w = last.w, l = n - w, p = w / n, hi = p >= OUTCOME.high, lo = p <= OUTCOME.low;
    if (!hi && !lo) continue;
    const thisSeason = seasonTag(last.d);
    const matchAt = (n, w) => Object.entries(seq).filter(([k, W]) => { const s = k.split("|")[1]; return s < thisSeason && playoffs[s] && !left.includes(s) && W.length >= n && (hi ? W[n - 1] >= w : W[n - 1] <= w); })
      .map(([k]) => { const [t, s] = k.split("|"), P = playoffs[s], won = P.won[t]; return { t, s, made: won != null, conf: (won || 0) >= 2, finals: P.champion === t || P.finalist === t, title: P.champion === t }; });
    const match = matchAt(n, w);
    if (!match.length || match.length > OUTCOME.maxMatches) continue;
    // not every game: every OUTCOME.every games, or the first time the league's teams went all one way ("none made the playoffs")
    const allOne = (M) => M.length && (hi ? M.every((m) => m.made) : M.every((m) => !m.made));
    if (n % OUTCOME.every !== 0) {
      const p0 = L[n - 2].w / (n - 1), M0 = (hi ? p0 >= OUTCOME.high : p0 <= OUTCOME.low) ? matchAt(n - 1, L[n - 2].w) : [];
      if (!(allOne(match) && !(M0.length <= OUTCOME.maxMatches && allOne(M0)))) continue;
    }
    const c = (f) => match.filter(f).length, own = match.filter((m) => m.t === team).sort((a, b) => b.s.localeCompare(a.s));
    const rec = `${w}-${l}`, orWord = hi ? "or better" : "or worse";
    const league = hi ? `${c((m) => m.made)} made the playoffs, ${c((m) => m.finals)} reached the Finals and ${c((m) => m.title)} won the title`
      : `${c((m) => m.made) === 0 ? "none" : c((m) => m.made)} made the playoffs`;
    const ownText = !own.length ? "" : hi
      ? `; the ${poss(team)} own ${own.length === 1 ? `in ${own[0].s}` : `${own.length} (${own.map((m) => m.s).join(", ")})`}: ${own.length === 1 ? (own[0].title ? "won the title" : own[0].finals ? "reached the Finals" : own[0].conf ? "reached the conference finals" : own[0].made ? "made the playoffs" : "missed the playoffs") : `${c((m) => m.t === team && m.finals) === own.length ? `all reached the Finals, ${c((m) => m.t === team && m.title)} won the title` : `${c((m) => m.t === team && m.finals)} reached the Finals, ${c((m) => m.t === team && m.title)} won the title`}`}`
      : own.length === 1 ? `; the ${poss(team)} own, in ${own[0].s}, ${own[0].made ? "made" : "missed"} the playoffs`
        : `; the ${poss(team)} own ${own.length} (${own.map((m) => m.s).join(", ")}): ${c((m) => m.t === team && m.made) === 0 ? "none made the playoffs" : `${c((m) => m.t === team && m.made)} made the playoffs`}`;
    const sc = (match.length <= 10 ? 3.8 : match.length <= 20 ? 3.5 : 3.2) + (own.length >= 2 ? 0.3 : 0);
    out.push({ kind: "team", team, date: last.d, key: `outcome|${team}|${rec}`, score: r2(sc),
      text: `${team} is ${rec}: since ${from}${aside}, ${match.length} ${match.length === 1 ? "team was" : "teams were"} ${rec} ${orWord} through ${n} games; ${league}${ownText}` });
  }
  return out;
}

// ---------- 9. one night, league-wide ----------
// [column in hist.nights, test on a player line, what a count says, the least worth a line]
export const NIGHT_KINDS = [
  ["p50", (l) => l.pts >= 50, (n) => `${n} players scored 50+`, 2, ["pts"]], ["p40", (l) => l.pts >= 40, (n) => `${n} players scored 40+`, 3, ["pts"]],
  ["td", (l) => tens(l) >= 3, (n) => `${n} players had triple-doubles`, 4, ["pts", "reb", "ast"]], ["r20", (l) => l.reb >= 20, (n) => `${n} players had 20+ rebounds`, 3, ["reb"]],
  ["a15", (l) => l.ast >= 15, (n) => `${n} players had 15+ assists`, 3, ["ast"]], ["t8", (l) => l.fg3m >= 8, (n) => `${n} players made 8+ threes`, 3, ["fg3m"]],
  ["p30", (l) => l.pts >= 30, (n) => `${n} players scored 30+`, 10, ["pts"]],
];
export const NIGHT_COLS = ["games", ...NIGHT_KINDS.map((k) => k[0])];
export const NIGHT = { top: 3, comeback: 15, comebackMin: 3 };
const WORDNUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const cap1 = (s) => s[0].toUpperCase() + s.slice(1);
const nWord = (n) => (n <= 10 ? WORDNUM[n] : String(n));
/**
 * hist.nights: { "YYYY-MM-DD": [games, p50, p40, td, r20, a15, t8, p30] } (NIGHT_COLS) since 1993-94. leads: Game Flow's
 * per-team comebacks this season (docs/data/flowstats.json leads: { TEAM: { comebacks: [{ down, date, opp, score }] } }).
 */
export function nightCountLines({ pg, hist, names = {}, leads = null, since }) {
  const out = [];
  const nights = {};
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs.filter(played)) { const N = (nights[g.d] ??= { games: new Set(), who: {} }); N.games.add(g.gameId); for (const [k, t] of NIGHT_KINDS) if (t(g)) (N.who[k] ??= []).push([names[id] || id, g]); }
  const L = nights[since];
  if (L && hist?.nights) {
    let best = null;
    for (const [k, , say, min, st] of NIGHT_KINDS) {
      const n = (L.who[k] || []).length;
      if (n < min) continue;
      const ci = NIGHT_COLS.indexOf(k), others = [...Object.entries(hist.nights).map(([d, r]) => [r[ci] || 0, d]), ...Object.entries(nights).filter(([d]) => d !== since).map(([d, N]) => [(N.who[k] || []).length, d])];
      const R = rankOf(others, n, Infinity);
      if (R.r > NIGHT.top) continue;
      const sc = (R.r === 1 ? 4.0 : 3.5) + (k === "p50" || k === "td" ? 0.2 : k === "p30" ? -0.3 : 0);
      if (best && best.sc >= sc) continue;
      const when = R.tied.sort((a, b) => b[1].localeCompare(a[1])).slice(0, 3).map((x) => mdy(x[1]));
      const who = L.who[k].sort((a, b) => b[1].pts - a[1].pts).slice(0, 6).map(([w]) => w);
      best = { sc, k, text: `${cap1(say(nWord(n)))} last night (${listAnd(who)}${n > 6 ? ", …" : ""}): ${placeText(R.r, R.tied.length)} on one night since ${sinceOf(hist, st)}${when.length ? ` (also ${listAnd(when)}${R.tied.length > 3 ? ", …" : ""})` : ""}` };
    }
    if (best) out.push({ kind: "count", team: null, date: since, key: `night|${best.k}|${since}`, score: r2(best.sc), text: best.text });
  }
  // comebacks: the play-by-play is this season's only
  if (leads) {
    const by = {};
    for (const [t, x] of Object.entries(leads)) for (const c of x.comebacks || []) if (c.down >= NIGHT.comeback && c.date) (by[c.date] ??= []).push([t, c]);
    const n = (by[since] || []).length;
    if (n >= NIGHT.comebackMin) {
      const others = Object.entries(by).filter(([d]) => d !== since).map(([d, L2]) => [L2.length, d]), R = rankOf(others, n, Infinity);
      if (R.r === 1) out.push({ kind: "count", team: null, date: since, key: `night|comeback|${since}`, score: r2(R.tied.length ? 3.4 : 3.7),
        text: `${cap1(nWord(n))} teams won after trailing by ${NIGHT.comeback}+ last night (${listAnd(by[since].sort((a, b) => b[1].down - a[1].down).map(([t, c]) => `${t} from ${c.down} down`))}): ${R.tied.length ? "tied for " : ""}the most on one night this season` });
    }
  }
  return out;
}
