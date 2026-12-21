/**
 * Shot-zone matchups (0.251.0; the user, 12/5: "is it possible to separate paint and within five feet of the rim? ill take
 * the player data too to find those outlier matchups of top paint scorers against teams that allow a lot in the paint or
 * even within 5 feet", after "See what you can find in terms of these types of matchups and how they have fared this
 * season to note if they are just small sample size or worth flagging").
 *
 * From history/shotzones.json (src/gameflow/stats.js zones; the Game Flow files): shots made within 5 feet, threes and
 * corner threes, by team (for and against) and by player, game by game. What the season says (Claude's check, 327 games,
 * each game set against the offense's other games and the defense's other games):
 *   within 5 feet   the defense carries over (slope 0.76): a top-8 offense makes +2.1 against the 8 that allow the most,
 *                   −1.9 against the 8 that allow the fewest. (The rest of the paint, beyond 5 feet, carries over weakly:
 *                   0.31. So the paint's matchup is the rim's; edges.js's points-in-the-paint line gives way to this one.)
 *   threes          +1.1 / −1.4 (slope 0.50); corner threes +1.0 / −1.3 (0.67)
 *   players         the top 25 in each: +0.4 / −0.7 within 5 feet, ±0.1 threes, +0.3 / −0.2 corner threes, small
 * So a matchup is only said when the team or player has shown it: in SHOT.minVs or more games against the group the
 * opponent is in (the SHOT.group teams that allow the most, or the fewest), by SHOT.gap or more against his other games,
 * the same way. Otherwise it is a small sample or not borne out, and nothing is said.
 *
 *   team:   "The Pelicans make 23.0 shots within 5 feet a game (the most, 63%); the Bulls allow 23.1 (the most, 66%).
 *            Against the 8 teams that allow the most, the Pelicans have made 25.4 in 6 games, 21.9 in their other 16."
 *   player: "Zion Williamson makes 8.1 shots within 5 feet a game (2nd in the NBA, 64%); the Bulls allow 23.1 (the most).
 *            Against the 8 teams that allow the most, he has made 9.6 in 5 games, 7.4 in his other 14."
 * Pure: no I/O. Thresholds are Claude's first guesses.
 */
import { nick, ord, placeWord, placeAmong } from "../text.js";
import { QUALIFY } from "../anticipate/finder.js";

export const SHOT = { end: 5, players: 10, group: 8, minVs: 3, perGame: 3, minGp: 10,
  gap: { rim: [2.0, 0.6], fg3: [1.5, 0.5], c3: [0.8, 0.3] }, share: 0.12 };
export const ZONES = [
  { k: "rim", i: 2, words: "shots within 5 feet" },
  { k: "fg3", i: 4, words: "threes" },
  { k: "c3", i: 6, words: "corner threes" },
];
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? `${Math.round((100 * m) / a)}%` : "");
const place = placeWord;   // 0.255.0: src/text.js, shared with edges.js
const rankOf = (vals, v) => 1 + vals.filter((x) => x > v + 1e-9).length;

/** Each team's per-game numbers in a zone: { tri: { gp, f, fp, a, ap, fr, ar } } (fr/ar: rank from the most, 1 = most). */
export function zoneTeams(zones, z) {
  const out = {};
  for (const [t, G] of Object.entries(zones?.teams || {})) {
    if (!G.length) continue;
    const s = (j) => G.reduce((x, g) => x + (g[j] || 0), 0);
    out[t] = { gp: G.length, f: s(z.i) / G.length, fp: pct(s(z.i), s(z.i + 1)), a: s(z.i + 6) / G.length, ap: pct(s(z.i + 6), s(z.i + 7)) };
  }
  const F = Object.values(out).map((x) => x.f), A = Object.values(out).map((x) => x.a);
  // 0.370.53 (the home page review of 12/20, finding 3: "GSW and BKN each have 409 threes in 27 games, so it is T-3rd";
  // its rule, the user's of 12/3: "An equal number is said as a tie"): fw / aw are the place in words, ties said
  for (const x of Object.values(out)) { x.fr = rankOf(F, x.f); x.ar = rankOf(A, x.a); x.fw = placeAmong(F, x.f); x.aw = placeAmong(A, x.a); }
  return out;
}

/** A team's or player's games split by whether the opponent was in `group`: { n, vs, others, on } (on: games against `opp`). */
export function splitBy(games, i, group, opp) {
  const v = games.filter((g) => group.has(g[1])), o = games.filter((g) => !group.has(g[1])), h = games.filter((g) => g[1] === opp);
  return { n: v.length, vs: mean(v.map((g) => g[i])), m: o.length, others: mean(o.map((g) => g[i])), on: h.map((g) => g[i]) };
}

export function shotMatchups({ zones, games = [] }) {
  const out = [];
  if (!zones?.teams) return out;
  const n = Object.keys(zones.teams).length;
  for (const z of ZONES) {
    const T = zoneTeams(zones, z);
    const byA = Object.keys(T).sort((a, b) => T[b].a - T[a].a);
    const most = new Set(byA.slice(0, SHOT.group)), fewest = new Set(byA.slice(-SHOT.group));
    const ppl = Object.entries(zones.players || {}).filter(([, p]) => p.g.length >= SHOT.minGp)
      .map(([id, p]) => ({ id, ...p, avg: mean(p.g.map((g) => g[z.i])), fp: pct(p.g.reduce((x, g) => x + g[z.i], 0), p.g.reduce((x, g) => x + g[z.i + 1], 0)) }))
      .sort((a, b) => b.avg - a.avg);
    // 0.370.53 (the same finding: "Nickeil Alexander-Walker makes 3.2 threes a game (10th in the NBA, 34%)… Under the NBA's
    // 70% minimum (your 12/18 ruling) he is 8th… Two players under the minimum rank ahead of him, through SHOT.minGp";
    // "A season per-game league place uses the NBA minimum everywhere, not only in the finder"): a place in the NBA is
    // counted among the players with QUALIFY.share of their team's games. A player short of it keeps his line when
    // he would be in the first SHOT.players, with his games said and no place.
    for (const p of ppl) { const tg = (zones.teams[p.team] || []).length; p.ok = p.g.length >= QUALIFY.games && p.g.length >= QUALIFY.share * (tg || p.g.length); }
    const okp = ppl.filter((q) => q.ok);
    ppl.forEach((p) => { p.rank = 1 + okp.filter((q) => q !== p && q.avg > p.avg + 1e-9).length; p.tied = p.ok && okp.some((q) => q !== p && Math.abs(q.avg - p.avg) <= 1e-9); });
    for (const gm of games) {
      for (const [off, def] of [[gm.away, gm.home], [gm.home, gm.away]]) {
        const O = T[off], D = T[def];
        if (!O || !D) continue;
        const boost = D.ar <= SHOT.end, snuff = D.ar > n - SHOT.end;
        if (!boost && !snuff) continue;
        const group = boost ? most : fewest, gw = boost ? "allow the most" : "allow the fewest", sign = boost ? 1 : -1;
        const defPart = `the ${nick(def)} allow ${r1(D.a)} (${D.aw || place(D.ar, n)}${D.ap ? `, ${D.ap}` : ""})`;
        const met = (on) => (on.length ? `; ${on.join(" and ")} against the ${nick(def)} this season` : "");
        // the team
        if (O.fr <= SHOT.end) {
          const S = splitBy(zones.teams[off], z.i, group, def), d = (S.vs - S.others) * sign;
          if (S.n >= SHOT.minVs && S.m >= SHOT.minVs && d >= SHOT.gap[z.k][0]) out.push({ away: gm.away, home: gm.home, item: {
            kind: "matchup", edge: true, lopsided: true, shot: z.k, team: off, cat: z.k, tag: `${boost ? "Strength vs weakness" : "Strength vs strength"} · ${z.words} · ${off}`,
            text: `The ${nick(off)} make ${r1(O.f)} ${z.words} a game (${O.fw || place(O.fr, n)}${O.fp ? `, ${O.fp}` : ""}); ${defPart}. Against the ${SHOT.group} teams that ${gw}, the ${nick(off)} have made ${r1(S.vs)} in ${S.n} games, ${r1(S.others)} in their other ${S.m}${met(S.on)}.`,
            score: Math.round((2.3 + Math.min(0.5, (d / SHOT.gap[z.k][0] - 1) * 0.25)) * 100) / 100 } });
        }
        // the players
        for (const p of ppl) {
          if (p.rank > SHOT.players || p.team !== off) continue;
          const S = splitBy(p.g, z.i, group, def), d = (S.vs - S.others) * sign;
          if (S.n < SHOT.minVs || S.m < SHOT.minVs || d < Math.max(SHOT.gap[z.k][1], SHOT.share * p.avg)) continue;
          out.push({ away: gm.away, home: gm.home, item: {
            kind: "matchup", edge: true, lopsided: true, shot: z.k, team: off, player: p.name, cat: z.k, tag: `${boost ? "Strength vs weakness" : "Strength vs strength"} · ${z.words} · ${p.name}`,
            text: `${p.name} makes ${r1(p.avg)} ${z.words} a game (${!p.ok ? `in ${p.g.length} games` : p.rank === 1 ? `${p.tied ? "tied for " : ""}the most in the NBA` : `${p.tied ? "T-" : ""}${ord(p.rank)} in the NBA`}${p.fp ? `, ${p.fp}` : ""}); ${defPart}. Against the ${SHOT.group} teams that ${gw}, he has made ${r1(S.vs)} in ${S.n} games, ${r1(S.others)} in his other ${S.m}${met(S.on)}.`,
            score: Math.round((2.3 + Math.min(0.5, (d / Math.max(SHOT.gap[z.k][1], SHOT.share * p.avg) - 1) * 0.25)) * 100) / 100 } });
        }
      }
    }
  }
  // per game, the best SHOT.perGame
  const byGame = {};
  for (const x of out) (byGame[`${x.away}@${x.home}`] ??= { away: x.away, home: x.home, items: [] }).items.push(x.item);
  return Object.values(byGame).map((g) => ({ ...g, items: g.items.sort((a, b) => b.score - a.score).slice(0, SHOT.perGame) }));
}
