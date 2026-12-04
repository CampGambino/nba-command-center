// How many times a player has had a line, and who has had it more (0.232.0).
//
// The user, 12/4, of a post that Cooper Flagg "now has the 3rd most games by a forward in NBA HISTORY with 25+ PTS, 10+ AST,
// 5+ REB, 5+ STL. Only LeBron & Pippen have more": "Is this true or even provable? And I'm not saying track this one
// specifically, but the concept of it."
//
// The concept: a line a player had last night, each stat stepped down to a round level; every pair, three and four of those
// stats counted for every player since the stats were kept; said when the line is rare in all (COMBO_COUNT.rare games or
// fewer), it is at least his second, and two players or fewer have had it more often. "His 3rd game with 40+ points and 7+
// blocks: nobody has more since 1983-84." The table is tools/combo-lines.mjs's (src/data/combo-lines-2025-26.json.gz, every
// line since 1973-74 with two stats at their floor); this season's games are counted on top.
//
// A place among guards, forwards or centers (0.234.0, after the user's ruling of 12/4: "Magic is a guard and Marion is a
// forward"): when more than COMBO_COUNT.ahead players have had the line more often, but no more than that many of his own
// position have, it is said by position ("only LeBron James (5) and Scottie Pippen (3) have more among forwards"). Positions
// are src/data/morefeats-history's `pos` (ESPN's and NBA.com's labels where they agree, the user's rulings in
// src/data/positions.json over both); nothing is said by position when he, or anyone with more, has no clear position ("?":
// the rule of morefeats.js posClause). Every number here is mine: the cap, the two players, the support levels, the 0.2 a
// place by position gives up.
import { AGE_COMBO, comboKeep } from "./nightfeats.js";

export const COMBO_COUNT = {
  rare: 150,       // the line has happened this many times or fewer, by anyone
  ahead: 2,        // this many players or fewer have had it more often
  own: 2,          // at least his second (a first is the "first since" lines' to say)
  tied: 2,         // name this many players level with him; more is "tied with N others"
  top: 4.2,
  byPos: 0.2,      // a place among his position scores this much less than the same place among everyone
  // a stat under its floor can still narrow a line, at these levels (the post's "5+ REB" beside 25 points and 10 assists)
  support: { reb: [5, 8], ast: [5], stl: [3], blk: [3], fg3m: [3] },
};
const POS_WORD = { G: ["guard", "guards"], F: ["forward", "forwards"], C: ["center", "centers"] };
const KEYS = ["pts", "reb", "ast", "fg3m", "stl", "blk"], WORD = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
const FROM = { stl: 1983, blk: 1983, fg3m: 1979 };   // morefeats.js STAT_FROM: the first season every game has them; the three-point line is 1979-80's
const COL = { pts: 2, reb: 3, ast: 4, stl: 5, blk: 6, fg3m: 7 };
const seasonStartOf = (d) => (+d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const andList = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : a[0]);
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const r2 = (x) => Math.round(x * 100) / 100;
/** The round level a number steps down to: the stat's own steps and, under its floor, its support levels. */
export function comboLevel(k, v) {
  const steps = [...(COMBO_COUNT.support[k] || []), ...AGE_COMBO.steps[k]];
  return steps.filter((s) => v >= s).at(-1) ?? null;
}

/**
 * pg: this season's games per player ({ id: [{ d, min, team, opp, pts, reb, ast, stl, blk, fg3m }] }); hist: the table;
 * names: { id: name } of this season's players; since: last night; skip: a Set of "id|date" another line has already said;
 * pos: { id: "G" | "F" | "C" | "?" } (morefeats-history's, rulings applied): a place by position needs it.
 * One line a player a night: the framing with the fewest players ahead, then alone at the top, then the fewest stats, then
 * one with his points in it, then the rarest.
 */
export function countComboLines({ pg, hist, names = {}, stars = {}, since, skip = new Set(), pos = {} }) {
  if (!hist?.rows) return [];
  const first = +String(hist.from).slice(0, 4), nm = (id) => names[id] || hist.names?.[id] || "a player";
  // every notable line, the table's and this season's, as [id, date, pts, reb, ast, stl, blk, fg3m, season]
  const all = hist.rows.map((r) => [...r, seasonStartOf(r[1])]), mine = [];
  for (const [id, games] of Object.entries(pg || {})) for (const g of games) {
    if (!(g.min > 0) || !(g.d > hist.through) || !comboKeep(g)) continue;
    const row = [id, g.d, g.pts || 0, g.reb || 0, g.ast || 0, g.stl || 0, g.blk || 0, g.fg3m || 0, seasonStartOf(g.d)];
    all.push(row); if (g.d >= since && names[id] && !skip.has(`${id}|${g.d}`)) mine.push([row, g]);
  }
  const out = [];
  for (const [row, g] of mine) {
    const [id, d] = row, opts = [];
    // each stat's levels to try: its own round level; under its floor, each support level he reached (8+ and 5+ rebounds),
    // because the line that makes it his second game is often the wider one
    for (const k of KEYS) {
      const v = row[COL[k]], isAnchor = v >= AGE_COMBO.floor[k];
      const levels = isAnchor ? [comboLevel(k, v)] : (COMBO_COUNT.support[k] || []).filter((s) => v >= s).reverse();
      for (const lv of levels) opts.push({ k, lv, anchor: isAnchor });
    }
    const subsets = [];
    const walk = (start, sub) => {
      if (sub.length >= 2 && sub.filter((o) => o.anchor).length >= 2) subsets.push([...sub]);
      if (sub.length === 4) return;
      for (let i = start; i < opts.length; i++) { if (sub.some((o) => o.k === opts[i].k)) continue; sub.push(opts[i]); walk(i + 1, sub); sub.pop(); }
    };
    walk(0, []);
    let best = null;
    for (const sub of subsets) {
      const from = Math.max(first, ...sub.map((o) => FROM[o.k] || first)), count = new Map();
      let total = 0;
      for (const r of all) {
        if (r[8] < from || r[1] > d) continue;
        let ok = true; for (const o of sub) if (r[COL[o.k]] < o.lv) { ok = false; break; }
        if (!ok) continue;
        total++; count.set(r[0], (count.get(r[0]) || 0) + 1);
      }
      const own = count.get(id) || 0;
      if (own < COMBO_COUNT.own || total > COMBO_COUNT.rare) continue;
      const others = [...count].filter(([p]) => p !== id).sort((a, b) => b[1] - a[1]);
      let ahead = others.filter(([, n]) => n > own), tied = others.filter(([, n]) => n === own), next = others.find(([, n]) => n < own) || null, by = null;
      if (ahead.length > COMBO_COUNT.ahead) {
        // a place among his position: everyone with more must have a clear one
        const p = pos[id], clear = (q) => pos[q] && pos[q] !== "?";
        if (!clear(id) || ahead.some(([q]) => !clear(q))) continue;
        const same = (list) => list.filter(([q]) => pos[q] === p);
        if (same(ahead).length > COMBO_COUNT.ahead) continue;
        by = p; ahead = same(ahead); tied = same(tied); next = others.find(([q, n]) => n < own && pos[q] === p) || null;
      }
      const c = { sub, from, own, total, ahead, tied, next, by };
      // a place among everyone before one among his position; then fewest players ahead; then alone at the top before level
      // with others; then the fewest stats; then a line with his points in it (the headline of a 45-point night is the 45);
      // then the rarest line
      const rank = (x) => [x.by ? 1 : 0, x.ahead.length, x.ahead.length === 0 && x.tied.length ? 1 : 0, x.sub.length, x.sub.some((o) => o.k === "pts") ? 0 : 1, x.total];
      const a = rank(c), b = best && rank(best), i = b ? a.findIndex((v, j) => v !== b[j]) : 0;
      if (!best || (i >= 0 && a[i] < b[i])) best = c;
    }
    if (!best) continue;
    const name = nm(id), prom = stars[name] ?? 0, tag = `${best.from}-${String((best.from + 1) % 100).padStart(2, "0")}`;
    const shown = KEYS.map((k) => best.sub.find((o) => o.k === k)).filter(Boolean), bar = andList(shown.map((o) => `${o.lv}+ ${WORD[o.k]}`));
    const who = (list) => andList(list.map(([p, n]) => `${nm(p)} (${n})`));
    const [one, many] = POS_WORD[best.by] || [], among = best.by ? ` among ${many}` : "", most = best.by ? `the most by a ${one}` : "the most";
    const place = best.ahead.length ? `only ${who(best.ahead)} ${best.ahead.length === 1 ? "has" : "have"} more${among}`
      : best.tied.length === 0 ? `${most}${best.next ? ` (${nm(best.next[0])} has ${best.next[1]})` : ""}`
      : best.tied.length <= COMBO_COUNT.tied ? `level with ${andList(best.tied.map(([p]) => nm(p)))} for ${most}`
      : `tied with ${best.tied.length} others for ${most}`;
    // short on purpose (the user, 12/4, of another box: "way too much text"): the bar says what he did
    const text = `${name}'s ${ord(best.own)} game with ${bar}, vs ${g.opp}: ${place} since ${tag} (${best.total} in all)`;
    out.push({ kind: "unique", team: g.team, player: name, key: `combocount|${id}|${d}`, date: d,
      score: r2(Math.min(COMBO_COUNT.top, 3.4 + (best.ahead.length === 0 ? 0.3 : 0) + (best.total <= 50 ? 0.2 : 0) + 0.4 * prom - (best.by ? COMBO_COUNT.byPos : 0))), text,
      nums: { own: best.own, total: best.total, ahead: best.ahead.length, stats: shown.map((o) => o.k), levels: shown.map((o) => o.lv), from: tag, ...(best.by ? { pos: best.by } : {}) } });
  }
  return out.sort((a, b) => b.score - a.score);
}
