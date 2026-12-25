#!/usr/bin/env node
// Is a stat the night's coverage ran one that the site leaves unsaid on purpose? (0.370.123; the user, 12/25: "1, 2, and
// 3 are good", 3 being the other half of his "A" of 12/25: the morning buzz check marks which misses are ordinary, so the
// scorecard's number is the rare ones.) The morning buzz check runs this before it calls such a stat "missed". It asks the
// site's own rule, with the rule's own numbers, and prints one line of JSON: { kind, team, date, ordinary, rule }.
//
//   node tools/buzz-ordinary.mjs stretch <TEAM> <DATE> <wins> <games>   "won 5 of its last 6": the team's record over its
//                                                                       latest <games> games through DATE (gaps.js longWindow)
//   node tools/buzz-ordinary.mjs first <TEAM> <DATE>                    two straight wins (or losses) on DATE for the first
//                                                                       time since … (gaps.js firstRuns)
//   node tools/buzz-ordinary.mjs streak <TEAM> <DATE>                   a winning or losing streak, overall or at home or on
//                                                                       the road, that DATE's game ended (prep.js teamEndedLines)
//
// ordinary: true  = our data holds it, the rule looked at it and its own count says a team with that record shows it often,
//                   or it is under the rule's floor: the buzz check writes ours "ordinary" with `rule` as the item's rule.
// ordinary: false = the rule says it (the site should have the line: look again) or it is rare and unsaid: a real miss.
// Exits 1 when the claim is not what our results show (then it is not "true" either). DATE is the night of the game.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pct = (p) => `${Math.round(p * 100)} times in 100`;

/** rows: the season's results (history/results). -> { ordinary, rule } or { error }. Pure but for the two imports. */
export async function ordinary(kind, { team, date, wins, games }, rows) {
  const G = await import("../src/situations/gaps.js");
  const done = [...rows].filter((g) => g.hs != null && g.as != null && !g.cupFinal && g.d <= date && (g.h === team || g.a === team)).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)));
  const gs = done.map((g) => ({ d: g.d, win: g.h === team ? g.hs > g.as : g.as > g.hs, home: g.h === team && !g.n, road: g.a === team && !g.n }));
  if (!gs.length || gs[gs.length - 1].d !== date) return { error: `${team} has no game on ${date} in history/results` };
  const W = gs.map((x) => x.win), nW = W.filter(Boolean).length, rec = `${nW}-${W.length - nW}`;
  if (kind === "stretch") {
    const n = Number(games), w = Number(wins);
    if (!(n >= 2 && n <= W.length) || !(w >= 0 && w <= n)) return { error: "give the wins and the games of the stretch" };
    const got = W.slice(-n).filter(Boolean).length;
    if (got !== w) return { error: `${team} is ${got}-${n - got} in its last ${n} games through ${date}, not ${w}-${n - w}` };
    if (w === n || w === 0) return { ordinary: false, rule: `${w}-${n - w} is a streak, not a stretch: the streak lines' matter` };
    if (w * W.length === nW * n) return { ordinary: true, rule: `${w}-${n - w} in ${n} is ${team}'s own pace (${rec})` };
    const hot = w * W.length > nW * n, p = G.windowTail(W.length, nW, n, w, hot), chance = G.windowChance(W, { n, w, hot, p }, `${team}|${W.length}|${nW}`);
    return { ordinary: chance > G.GAP.windowLuck, chance: +chance.toFixed(3), rule: `a ${rec} team shows a latest stretch as lopsided as ${w}-${n - w} in ${n} about ${pct(chance)} when its results are shuffled; the line is made at ${pct(G.GAP.windowLuck)} or rarer` };
  }
  if (kind === "first") {
    const i = W.length - 1;
    if (i < 1 || W[i] !== W[i - 1]) return { error: `${team} did not make it two straight on ${date}` };
    if (i >= 2 && W[i - 2] === W[i]) return { error: `${team}'s run was already two or more before ${date}` };
    const k = W[i], what = k ? "wins" : "losses"; let j = -1;
    for (let x = i - 2; x >= 1; x--) if (W[x] === k && W[x - 1] === k) { j = x; break; }
    if (j < 0) return W.length >= G.GAP.minGames ? { ordinary: false, rule: `the first two straight ${what} of the season, in game ${W.length}: the rule says it` } : { ordinary: true, rule: `the first two straight ${what} of the season came in game ${W.length}; the rule starts at a team's ${G.GAP.minGames}th game` };
    const wait = i - j, chance = G.waitChance(W, k, wait, `${team}|${W.length}|${nW}|${k}`);
    if (wait < G.GAP.waitMin) return { ordinary: true, chance: +chance.toFixed(3), rule: `${wait - 2} games between the two runs; the rule needs ${G.GAP.waitMin - 2} or more` };
    return { ordinary: chance > G.GAP.waitLuck, chance: +chance.toFixed(3), rule: `a ${rec} team goes ${wait} games without two straight ${what} about ${pct(chance)} when its results are shuffled; the line is made at ${pct(G.GAP.waitLuck)} or rarer` };
  }
  if (kind === "streak") {
    const last = gs[gs.length - 1], before = gs.slice(0, -1), tail = (list) => { if (!list.length) return { n: 0 }; const w = list[list.length - 1].win; let n = 0; for (let x = list.length - 1; x >= 0 && list[x].win === w; x--) n++; return { w, n }; };
    const all = tail(before), side = last.home || last.road ? tail(before.filter((x) => (last.home ? x.home : x.road))) : { n: 0 };
    const ended = [all.n >= 2 && all.w !== last.win ? `${all.n} ${all.w ? "wins" : "losses"} overall` : "", side.n >= 2 && side.w !== last.win ? `${side.n} ${side.w ? "wins" : "losses"} ${last.home ? "at home" : "on the road"} this season` : ""].filter(Boolean);
    if (!ended.length) return { error: `${team}'s game on ${date} ended no streak of two or more` };
    const long = (all.w !== last.win && all.n >= 5) || (side.n && side.w !== last.win && side.n >= 5);
    return { ordinary: !long, rule: long ? `it ended ${ended.join(" and ")}: the rule says a streak of 5 or more that ended` : `it ended ${ended.join(" and ")}; the rule starts at 5 (a home or road run can be longer with last season's games: read the site's line if there is one)` };
  }
  return { error: `kind must be stretch, first or streak, not ${kind}` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [kind, team, date, wins, games] = process.argv.slice(2);
  if (!kind || !team || !/^\d{4}-\d\d-\d\d$/.test(date || "")) { console.error("usage: node tools/buzz-ordinary.mjs stretch <TEAM> <DATE> <wins> <games> | first <TEAM> <DATE> | streak <TEAM> <DATE>"); process.exit(1); }
  const { allGames, loadStore } = await import("../src/situations/results.js");
  const r = await ordinary(kind, { team: team.toUpperCase(), date, wins, games }, allGames(loadStore(path.join(root, "history", "results"), fs)));
  if (r.error) { console.error(`not checked: ${r.error}`); process.exit(1); }
  console.log(JSON.stringify({ kind, team: team.toUpperCase(), date, ...r }));
}
