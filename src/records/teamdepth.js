/**
 * How many different players of one team have done something, and how soon (0.225.0).
 *
 * The user, 12/3, of a post ("With Bones dropping 32 tonight, 6 timberwolves players have scored 30 points this season"):
 * "is this something or nothing based on the historical data?" It was something (no team since 1973-74 had six by its 23rd
 * game; the 1993-94 Suns had theirs in game 29) and it was nowhere on the page. Asked whether to add the general check:
 * "yes". The concept, not the stat: a team's k-th different player to reach a mark, set against the game in which every
 * team-season since 1973-74 got its k-th.
 *
 * A feat is one game's line (DEPTH_FEATS: 20, 30 and 40 points, 15 rebounds, 10 assists, a double-double, a triple-double,
 * 5 threes, 5 steals, 5 blocks). The table (tools/team-depth.mjs → src/data/team-depth-2025-26.json) holds, for each feat
 * and each k, how many team-seasons got their k-th different player in each game number, the three fastest by name, and the
 * most in a season. A line is said the morning after a team's k-th player joins, when DEPTH.max or fewer team-seasons had k
 * that soon. One line a team a night: the rarest. The feats, DEPTH.max and DEPTH.min are mine.
 *
 *   depthOf(games)                      -> reach: { featId: { k: game number } } for one team-season (the tool and the build)
 *   teamDepthLines({ pg, names, hist, since })  -> [{ kind: "unique", team, key, date, score, text }]
 */
import { TEAMS } from "../teams.js";

export const DEPTH = { min: 2, max: 5, top: 5.2 };
const tens = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((v) => (v || 0) >= 10).length;
// from: the first season every game has the stat (steals and blocks: 1983-84, as morefeats.js STAT_FROM)
export const DEPTH_FEATS = [
  { id: "pts30", say: "a 30-point game", is: (g) => g.pts >= 30, val: (g) => `${g.pts} points` },
  { id: "pts40", say: "a 40-point game", is: (g) => g.pts >= 40, val: (g) => `${g.pts} points` },
  { id: "pts20", say: "a 20-point game", is: (g) => g.pts >= 20, val: (g) => `${g.pts} points` },
  { id: "td", say: "a triple-double", is: (g) => tens(g) >= 3, val: () => "a triple-double" },
  { id: "reb15", say: "a 15-rebound game", is: (g) => g.reb >= 15, val: (g) => `${g.reb} rebounds` },
  { id: "ast10", say: "a 10-assist game", is: (g) => g.ast >= 10, val: (g) => `${g.ast} assists` },
  { id: "dd", say: "a double-double", is: (g) => tens(g) >= 2, val: () => "a double-double" },
  { id: "fg3m5", say: "a game with 5 threes", is: (g) => g.fg3m >= 5, val: (g) => `${g.fg3m} threes` },
  { id: "stl5", say: "a 5-steal game", from: 1983, is: (g) => g.stl >= 5, val: (g) => `${g.stl} steals` },
  { id: "blk5", say: "a 5-block game", from: 1983, is: (g) => g.blk >= 5, val: (g) => `${g.blk} blocks` },
];
/**
 * One team-season's lines ([{ d, id, pts, reb, ast, stl, blk, fg3m }], any order; every game the team played has a line)
 * -> { games, reach: { featId: [game number of the 1st different player, of the 2nd, …] }, who: { featId: [[id, d, line]] } }
 */
export function depthOf(lines) {
  const dates = [...new Set(lines.map((g) => g.d))].sort(), no = new Map(dates.map((d, i) => [d, i + 1]));
  const sorted = [...lines].sort((a, b) => String(a.d).localeCompare(String(b.d))), reach = {}, who = {};
  for (const F of DEPTH_FEATS) {
    const seen = new Set(); reach[F.id] = []; who[F.id] = [];
    for (const g of sorted) { if (seen.has(g.id) || !F.is(g)) continue; seen.add(g.id); reach[F.id].push(no.get(g.d)); who[F.id].push([g.id, g.d, g]); }
  }
  return { games: dates.length, reach, who };
}
// A past team by the name it had: the archive's older seasons carry today's code for the franchise.
const PAST = [["OKC", 2007, "SuperSonics"], ["SEA", 9999, "SuperSonics"], ["LAC", 1977, "Braves"], ["WAS", 1996, "Bullets"], ["WSH", 1996, "Bullets"], ["NJ", 9999, "Nets"], ["VAN", 9999, "Grizzlies"],
  ["NO", 2012, "Hornets"], ["NOP", 2012, "Hornets"], ["CHA", 2001, "Hornets"], ["CHA", 2013, "Bobcats"]];
const CODE = { NY: "NYK", GS: "GSW", SA: "SAS", UTAH: "UTA", WSH: "WAS", NO: "NOP" };
export function pastTeam(code, season) {
  const y = +String(season).slice(0, 4), p = PAST.find(([c, last]) => c === code && y <= last);
  return `the ${season} ${p ? p[2] : (TEAMS[CODE[code] || code] || {}).nick || code}`;
}
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/** pg: this season's games per player id (each with team, opp, d and its stats); hist: the table; since: last night. */
export function teamDepthLines({ pg, names = {}, hist, since }) {
  if (!hist?.feats) return [];
  const byTeam = {};
  for (const [id, gs] of Object.entries(pg || {})) for (const g of gs) if (g.min > 0 || g.pts > 0) (byTeam[g.team] ??= []).push({ ...g, id });
  const out = [];
  for (const [team, lines] of Object.entries(byTeam)) {
    const D = depthOf(lines); let best = null;
    for (const F of DEPTH_FEATS) {
      const H = hist.feats[F.id], k = D.who[F.id].length;
      if (!H || k < DEPTH.min) continue;
      const [id, d, g] = D.who[F.id][k - 1], G = D.reach[F.id][k - 1];
      if (d < since || !names[id]) continue;                    // the k-th joined before last night: said then
      const h = H.reach[k] || [], sooner = h.slice(0, G + 1).reduce((a, n) => a + (n || 0), 0);   // team-seasons with k by game G
      if (sooner > DEPTH.max) continue;
      const c = { F, k, id, g, G, sooner, fast: (H.fast[k] || [])[0] || null, ever: h.reduce((a, n) => a + (n || 0), 0), most: (H.most || [])[0] || null };
      if (!best || c.sooner < best.sooner || (c.sooner === best.sooner && c.k > best.k)) best = c;
    }
    if (!best) continue;
    const { F, k, id, g, G, sooner, fast, ever, most } = best, from = hist.from1983 && F.from ? hist.from1983 : hist.from;
    const lead = `${names[id]} (${F.val(g)} vs ${g.opp}) is the ${ord(k)} different ${team} player with ${F.say} this season, in the team's ${ord(G)} game`;
    const tail = !ever ? `no team has had ${k} in a whole season since ${from}`
      : sooner === 0 ? `no team since ${from} had ${k} that soon${fast ? ` (${pastTeam(fast[1], fast[2])} had theirs in game ${fast[0]})` : ""}`
        : `only ${sooner} team${sooner === 1 ? "" : "s"} since ${from} had ${k} by then${fast ? ` (the soonest: ${pastTeam(fast[1], fast[2])}, game ${fast[0]})` : ""}`;
    const record = ever && most && k >= most[0] ? `; the most in a season is ${most[0]} (${pastTeam(most[1], most[2])})` : "";
    out.push({ kind: "unique", team, key: `depth|${team}|${F.id}|${k}`, date: g.d, score: Math.round(Math.min(DEPTH.top, (sooner === 0 ? 5.2 : 4.6 - 0.1 * sooner)) * 100) / 100, text: `${lead}: ${tail}${record}` });
  }
  return out.sort((a, b) => b.score - a.score);
}
