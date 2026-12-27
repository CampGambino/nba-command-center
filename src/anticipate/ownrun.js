/**
 * A player's own back-to-back (0.222.0).
 *
 * The user, 12/3, of "Jalen Brunson last two games: 18 FGA, 0 FTA; 30 FGA, 0 FTA. His first time having 0 free throw
 * attempts in consecutive games since March 2022": "is this something that is tracked in nba live or would I have to wait
 * until the next day in command center". It was in neither. The concept, not the stat ("these are simply concepts"):
 * something a player almost never does in a game, done in each of his last two or more, set against his own career.
 *
 * A kind is a chance and a zero: of the games in which he had the chance (10 shots, 4 threes tried, 20 minutes), how often
 * did the zero happen (no free throw attempt, no made three, no assist, no rebound, single-digit points)? It is his line
 * only when that is OWN.share of them or fewer over his last OWN.window such games, with OWN.games of them on file: one
 * rule for every player, so a reserve who rarely shoots is left out by the count, not by name. The run is consecutive games
 * played; a game without the chance or without the zero ends it. The time before is the last such run of the same length
 * in every regular-season game of his career (src/data/player-logs-career.json.gz and this season's): said when there is
 * none, or it ended OWN.years or more ago. Scoreless runs are nightfeats.js scorelessLines' own. The numbers are mine.
 * `zero` names the stat for the ranking's star-with-a-zero push, at the user's weight for that stat (briefing.js ZERO_STAT:
 * "different stats are different metrics"; a free throw attempt is 0.3 of a point). Single digits is not a zero.
 *
 *   ownRunLines({ pg, career, names, stars, since }) -> [{ kind: "pstreak", team, player, key, date, score, text }]
 *     pg      this season's games per player id (trends.js playerGames)
 *     career  the career-logs file ({ columns, players: { id: [row] } })
 */
import { mdy } from "../text.js";

export const OWN = { run: 2, share: 0.1, games: 40, window: 164, years: 1, star: 0.3, min: 20, top: 3.8 };
const sum = (gs, k) => gs.reduce((a, g) => a + (g[k] || 0), 0);
export const OWN_KINDS = [
  { k: "nofta", z: "fta", say: "without a free throw attempt", least: "10 or more shots", chance: (g) => g.fga >= 10, zero: (g) => g.fta === 0, with: (gs) => `${sum(gs, "fga")} shots` },
  { k: "no3", z: "fg3m", say: "without a made three", least: "4 or more tries", chance: (g) => g.fg3a >= 4, zero: (g) => g.fg3m === 0, with: (gs) => `0-for-${sum(gs, "fg3a")}` },
  { k: "noast", z: "ast", say: "without an assist", least: "20 or more minutes", chance: (g) => g.min >= OWN.min, zero: (g) => g.ast === 0, with: (gs) => `${sum(gs, "min")} minutes` },
  { k: "noreb", z: "reb", say: "without a rebound", least: "20 or more minutes", chance: (g) => g.min >= OWN.min, zero: (g) => g.reb === 0, with: (gs) => `${sum(gs, "min")} minutes` },
  { k: "under10", say: "in single digits", least: "20 or more minutes", chance: (g) => g.min >= OWN.min, zero: (g) => g.pts < 10, with: (gs) => gs.map((g) => g.pts).join(" and ") + " points" },
];
/** His career before this season as game lines, oldest first. */
export function careerGames(career, id) {
  const C = career?.columns ? Object.fromEntries(career.columns.map((c, i) => [c, i])) : null, rows = career?.players?.[id];
  if (!C || !rows) return [];
  return rows.filter((r) => r[C.min] > 0).map((r) => ({ d: r[C.date], min: r[C.min], pts: r[C.pts], reb: r[C.reb], ast: r[C.ast], fg3m: r[C.fg3m], fg3a: r[C.fg3a], fga: r[C.fga], fta: r[C.fta] }));
}
const years = (a, b) => (Date.parse(b) - Date.parse(a)) / (365.25 * 864e5);

export function ownRunLines({ pg, career, names = {}, stars = {}, since }) {
  const out = [];
  for (const [id, season] of Object.entries(pg || {})) {
    const name = names[id], now = (season || []).filter((g) => g.min > 0);
    if (!name || now.length < OWN.run || now[now.length - 1].d < since) continue;
    const prom = stars[name] ?? 0;
    if (prom < OWN.star) continue;
    const all = [...careerGames(career, id), ...now];
    let best = null;
    for (const K of OWN_KINDS) {
      const hit = (g) => K.chance(g) && K.zero(g);
      let r = 0; while (r < all.length && hit(all[all.length - 1 - r])) r++;
      if (r < OWN.run) continue;
      const before = all.slice(0, all.length - r), chances = before.filter(K.chance).slice(-OWN.window);
      if (chances.length < OWN.games) continue;
      const share = chances.filter(K.zero).length / chances.length;
      if (share > OWN.share) continue;
      // the last run of the same length before this one
      let prev = null;
      for (let j = before.length - 1, c = 0; j >= 0; j--) { c = hit(before[j]) ? c + 1 : 0; if (c >= r) { prev = before.slice(j, j + r); break; } }
      const run = all.slice(all.length - r), today = run[r - 1].d, gap = prev ? years(prev[r - 1].d, today) : Infinity;
      if (gap < OWN.years) continue;
      const score = Math.min(OWN.top, 2.6 + 0.3 * prom + Math.min(0.6, gap === Infinity ? 0.6 : gap * 0.15) + 0.2 * (r - OWN.run) + Math.min(0.3, (OWN.share - share) * 3));
      if (!best || score > best.score) best = { K, r, run, prev, share, score, n: all.length };
    }
    if (!best) continue;
    const { K, r, run, prev } = best, g = run[r - 1];
    const when = prev ? `the first time since ${r === 2 ? `${mdy(prev[0].d)} and ${mdy(prev[1].d)}` : `${r} straight ending ${mdy(prev[r - 1].d)}`}` : `the first time in his career (${best.n} games)`;
    // 0.370.135 (the 12/11/26 review: Maxey's "back-to-back games without a made three (0-for-10): the first time in his career", with 35
    // earlier pairs of games without one on fewer tries): a kind that counts only games with N or more tries says so when the same
    // zeros on fewer tries came before
    const loose = K.least ? (() => { let c = 0; for (const x of all.slice(0, all.length - r)) { c = K.zero(x) ? c + 1 : 0; if (c >= r && (!prev || x.d > prev[r - 1].d)) return true; } return false; })() : false;
    out.push({ kind: "pstreak", team: g.team, player: name, key: `ownrun|${id}|${K.k}`, date: g.d, ...(K.z ? { zero: { stat: K.z } } : {}), score: Math.round(best.score * 100) / 100,
      text: `${name} has gone ${r === 2 ? "back-to-back games" : `${r} straight games`} ${K.say} (${K.with(run)}): ${when}${loose ? ` with ${K.least} in each` : ""}` });
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------- 0.224.0: the same, for NBA Live, on the night it would happen ----------
// The user, 12/3, asked whether these should be NBA Live cards: "not sure. only if its rare"; shown a stricter bar that
// fired 7 times in 37 mornings (a 0.6 name, and never before or 3 years or more): "Go on the rare live cards". The watch
// is every such player whose last game had the chance and the zero: one more tonight makes the run, and the card says so
// while it stands late and at the final (a zero can be undone). OWN_CARD is mine; the user approved its rate.
export const OWN_CARD = { star: 0.6, years: 3 };
// the live box score's names for a kind's chance and zero: [field, at least] and [field, at most]
const LIVE = { nofta: [["fga", 10], ["fta", 0], "fga"], no3: [["tpa", 4], ["tpm", 0], "tpa"], noast: [["min", OWN.min], ["ast", 0], "min"], noreb: [["min", OWN.min], ["reb", 0], "min"], under10: [["min", OWN.min], ["pts", 9], "pts"] };
const OURS = { fga: "fga", tpa: "fg3a", min: "min", pts: "pts" };
/**
 * -> [{ id, name, team, k, say, n (the run's length if tonight adds to it), chance: [field, least], zero: [field, most],
 *       sum: [field, total so far] | pts: [each game's points], when }]   (prep.json `ownLive`; tonight.json `ownRuns`)
 */
export function ownRunWatch({ pg, career, names = {}, stars = {}, today }) {
  const out = [];
  for (const [id, season] of Object.entries(pg || {})) {
    const name = names[id], now = (season || []).filter((g) => g.min > 0);
    if (!name || !now.length || (stars[name] ?? 0) < OWN_CARD.star) continue;
    const all = [...careerGames(career, id), ...now];
    for (const K of OWN_KINDS) {
      const hit = (g) => K.chance(g) && K.zero(g);
      let r0 = 0; while (r0 < all.length && hit(all[all.length - 1 - r0])) r0++;
      if (r0 < OWN.run - 1) continue;
      const r = r0 + 1, before = all.slice(0, all.length - r0), chances = before.filter(K.chance).slice(-OWN.window);
      if (chances.length < OWN.games || chances.filter(K.zero).length / chances.length > OWN.share) continue;
      let prev = null;
      for (let j = before.length - 1, c = 0; j >= 0; j--) { c = hit(before[j]) ? c + 1 : 0; if (c >= r) { prev = before.slice(j, j + r); break; } }
      if (prev && years(prev[r - 1].d, today) < OWN_CARD.years) continue;
      const run = all.slice(all.length - r0), L = LIVE[K.k];
      out.push({ id, name, team: now[now.length - 1].team, k: K.k, say: K.say, n: r, chance: L[0], zero: L[1],
        ...(K.k === "under10" ? { pts: run.map((g) => g.pts) } : { sum: [L[2], sum(run, OURS[L[2]])] }),
        when: prev ? `the first time since ${r === 2 ? `${mdy(prev[0].d)} and ${mdy(prev[1].d)}` : `${r} straight ending ${mdy(prev[r - 1].d)}`}` : `the first time in his career (${all.length + 1} games)` });
    }
  }
  return out;
}

