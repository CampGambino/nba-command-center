/**
 * Checkpoints: the season split at a date the user names (0.190.0). The user, 11/28: "There are two checkpoints worth
 * considering. Grand theft auto 6 was released November 19. It may be telling which players perform worse since the
 * release date. Wizards fired coach Keefe after their loss on November 28. All team and player stats before and after are
 * worth tracking." The dates live in src/data/checkpoints.json; add one there and the next build tracks it.
 *
 *   league scope (GTA 6): every player with 15+ points a game before the date and 3+ games since, his per-game numbers
 *     before and since; a line when he is drastically worse (6+ points and a quarter of his average, or 10+ points of FG%
 *     on 40+ shots since) and luck alone would give a drop that big 1 time in 20 or less. Risers are kept for the page.
 *   team scope (Wizards): the team's record, margin and scoring before and since, and every player who played for it
 *     before and since; a team line from the first game since, a player line when his minutes move 6+ a game or his
 *     points 5+ (2+ games since).
 *
 *   A team checkpoint may name a player (Murray, 0.196.0): the team line says how many of the games since he played.
 *
 *   checkpointData({ rows, names, list, today }) -> { checkpoints: [{ ...def, players, record? (team scope), lines }] }
 */
import { gamesByPlayer, usageOf, USAGE } from "./concepts.js";
import { normTail } from "./splits.js";
import { gapChance, rateChance } from "./situational.js";
import { md, ord } from "../text.js";

// pl row: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11 };
export const CHECK = { ppg: 15, minBefore: 5, minAfter: 3, ptsGap: 6, ptsRel: 0.25, fgGap: 0.10, fgMin: 40, p: 0.05, teamMinGap: 6, teamPtsGap: 5, teamMinAfter: 2 };
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? `${r1((100 * m) / a)}%` : "n/a");
const sg = (x) => (x >= 0 ? `+${r1(x)}` : `−${r1(-x)}`);

function sideOf(games) {
  const n = games.length, s = (k) => games.reduce((a, g) => a + g[k], 0);
  if (!n) return { g: 0 };
  return { g: n, min: s("min") / n, pts: s("pts") / n, reb: s("reb") / n, ast: s("ast") / n, fgm: s("fgm"), fga: s("fga"), fg3m: s("fg3m"), fg3a: s("fg3a"), ftm: s("ftm"), fta: s("fta"),
    list: games.map((g) => g.pts), from: games[0].d, to: games[n - 1].d };
}
const slim = (x) => (x.g ? { g: x.g, min: +r1(x.min), pts: +r1(x.pts), reb: +r1(x.reb), ast: +r1(x.ast), fg: [x.fgm, x.fga], fg3: [x.fg3m, x.fg3a], ft: [x.ftm, x.fta], from: x.from, to: x.to } : { g: 0 });

/**
 * Season debuts as checkpoints (0.198.0; the user, 11/30: "another checkpoint is before and after a season debut for a
 * rotation player. recently, Jusuf Nurkic and Brandon Ingram recently made their season debut ... those are just two
 * examples"). Found in the box scores, league-wide: a player whose first game this season came after his team had played
 * DEBUT.after games, and who has played rotation minutes since (DEBUT.min a game, or a key name). Each is a team checkpoint on
 * the day of his debut, naming him. Lines only while it's recent (his team's last DEBUT.recent games): his own numbers with the
 * team before and since (when the team changed by 5+ a game or he scores 15+), and the DEBUT.mates teammates whose minutes
 * moved most (4+ games before). The page keeps every debut.
 */
export const DEBUT = { after: 3, min: 18, careerPpg: 12, recent: 10, mates: 2, mateBefore: 4 };
export function debutCheckpoints({ rows = [], names = {}, careers = {}, stars = {} } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d));
  const teamGames = {}, first = {};
  for (const g of games) for (const t of [g.h, g.a]) (teamGames[t] ??= []).push(g.d);
  for (const g of games) for (const [id, r] of Object.entries(g.pl)) {
    if (!(r[IX.min] > 0 || (g.z || []).includes(id))) continue;
    const team = r[0] === 0 ? g.h : g.a;
    if (!first[id]) first[id] = { team, d: g.d, mins: [] };
    if (first[id].team === team) first[id].mins.push(r[IX.min]);
  }
  const out = [];
  for (const [id, f] of Object.entries(first)) {
    const before = (teamGames[f.team] || []).filter((d) => d < f.d).length, name = names[id];
    if (!name || before < DEBUT.after) continue;
    const mpg = f.mins.reduce((a, x) => a + x, 0) / f.mins.length, c = careers[id];
    const rotation = mpg >= DEBUT.min || (c?.games && c.pts / c.games >= DEBUT.careerPpg) || (stars[name] ?? 0) >= 0.5;
    if (!rotation) continue;
    const md = `${+f.d.slice(5, 7)}/${+f.d.slice(8, 10)}`;
    out.push({ id: `debut-${id}`, auto: "debut", date: f.d, label: `${name}'s season debut`, say: `Since ${name}'s season debut (${md})`, scope: "team", team: f.team, player: name,
      detail: `His first game this season came in the team's ${ord(before + 1)} game; ${f.mins.length} game${f.mins.length === 1 ? "" : "s"} since, ${mpg.toFixed(1)} minutes a game.`, source: "ESPN box scores" });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Starting-lineup changes as checkpoints (0.199.0; the user's "The Knicks are 6-1 since Jarrett Jack moved into the starting
 * lineup", as a concept): for each team, the five that started its last LINEUP.run+ games in a row, when the five before it
 * was different. One a team, while recent (LINEUP.recent team games); named by who came in. A change that is a season debut is
 * left to the debut's checkpoint (one change, one card).
 */
export const LINEUP = { run: 3, before: 5, recent: 10 };
export function lineupCheckpoints({ rows = [], names = {}, debuts = [] } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d));
  const fives = {};
  for (const g of games) for (const [t, side] of [[g.h, 0], [g.a, 1]]) {
    const five = Object.entries(g.pl).filter(([, r]) => r[0] === side && r[1] === 1).map(([id]) => id).sort();
    if (five.length === 5) (fives[t] ??= []).push({ d: g.d, five, key: five.join(",") });
  }
  const out = [], debutOn = new Set(debuts.map((d) => `${d.team}|${d.date}`));
  for (const [t, list] of Object.entries(fives)) {
    const last = list[list.length - 1];
    let i = list.length - 1; while (i >= 0 && list[i].key === last.key) i--;
    const run = list.length - 1 - i, prev = list[i];
    if (run < LINEUP.run || run > LINEUP.recent || i + 1 < LINEUP.before || !prev) continue;
    const from = list[i + 1].d;
    if (debutOn.has(`${t}|${from}`)) continue;
    const cameIn = last.five.filter((id) => !prev.five.includes(id)), wentOut = prev.five.filter((id) => !last.five.includes(id));
    const nm = (ids) => ids.map((id) => names[id] || id);
    const who = nm(cameIn), day = md(from);
    const lead = who.length === 1 ? `${who[0]} moved into the starting lineup` : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1]} moved into the starting lineup`;
    out.push({ id: `lineup-${t}-${from}`, auto: "lineup", date: from, team: t, scope: "team", player: who[0] || null,
      label: `the ${t} starting lineup change (${day})`, say: `Since ${lead} (${day})`,
      detail: `In: ${nm(cameIn).join(", ")}; out: ${nm(wentOut).join(", ")}. This five has started ${run} straight games.`, source: "ESPN box scores (starters)" });
  }
  return out;
}

export function checkpointData({ rows = [], names = {}, list = [], today = null } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const played = (g, id) => g.pl[id] && (g.pl[id][IX.min] > 0 || (g.z || []).includes(id));
  // every player's games: { d, team, min, pts, … }
  const P = {};
  for (const g of games) for (const id of Object.keys(g.pl)) {
    if (!played(g, id)) continue;
    const r = g.pl[id], team = r[0] === 0 ? g.h : g.a;
    (P[id] ??= []).push({ d: g.d, team, ...Object.fromEntries(Object.entries(IX).map(([k, i]) => [k, r[i] || 0])) });
  }
  const out = [], GP = gamesByPlayer(rows);
  // 0.199.0: his usage rate before and since (concepts.js), said beside his points and minutes, and a line of its own when it
  // moves far beyond the usual while his points and minutes don't
  const usg = (id, team, from, since) => usageOf((GP[id] || []).filter((x) => x.team === team && (since ? x.d >= from : x.d < from)));
  for (let cp of list) {
    const after = (x) => x.d >= cp.date;
    const players = [], lines = [];
    if (cp.scope === "team") {
      // the team: record, margin and points before and since
      const tg = games.filter((g) => g.h === cp.team || g.a === cp.team).map((g) => { const home = g.h === cp.team; const pf = home ? g.hs : g.as, pa = home ? g.as : g.hs; return { d: g.d, pf, pa, w: pf > pa }; });
      const side = (l) => (l.length ? { g: l.length, w: l.filter((x) => x.w).length, l: l.filter((x) => !x.w).length, pf: +r1(l.reduce((a, x) => a + x.pf, 0) / l.length), pa: +r1(l.reduce((a, x) => a + x.pa, 0) / l.length) } : { g: 0, w: 0, l: 0 });
      const B = side(tg.filter((x) => !after(x))), A = side(tg.filter(after));
      const team = { before: B, after: A };
      for (const [id, gs] of Object.entries(P)) {
        const mine = gs.filter((x) => x.team === cp.team);
        if (!mine.length) continue;
        const b = sideOf(mine.filter((x) => !after(x))), a = sideOf(mine.filter(after));
        players.push({ id, name: names[id] || id, before: slim(b), after: slim(a) });
        if (a.g >= CHECK.teamMinAfter && b.g && (cp.auto !== "debut" || b.g >= DEBUT.mateBefore)) {
          const dm = a.min - b.min, dp = a.pts - b.pts;
          const UA = usg(id, cp.team, cp.date, true), UB = usg(id, cp.team, cp.date, false);
          let du = 0, usgP = 1;
          if (UA && UB && UB.avail >= 50 && a.min >= USAGE.minMpg && b.min >= USAGE.minMpg) {
            const q = UB.used / UB.avail; du = UA.usg - UB.usg;
            usgP = normTail(Math.abs((UA.used - q * UA.avail) / Math.sqrt(UA.avail * q * (1 - q))));
          }
          const usgMoved = Math.abs(du) >= USAGE.gap && usgP <= USAGE.p, usgText = usgMoved ? `; usage ${r1(UB.usg)}% → ${r1(UA.usg)}%` : "";
          if (Math.abs(dm) >= CHECK.teamMinGap || Math.abs(dp) >= CHECK.teamPtsGap || usgMoved) {
            const what = Math.abs(dp) >= CHECK.teamPtsGap ? `${r1(a.pts)} points a game in ${a.g} games, ${dp > 0 ? "up" : "down"} from ${r1(b.pts)} in ${b.g} before (minutes ${r1(b.min)} → ${r1(a.min)}${usgText})`
              : Math.abs(dm) >= CHECK.teamMinGap ? `${r1(a.min)} minutes a game in ${a.g} games, ${dm > 0 ? "up" : "down"} from ${r1(b.min)} in ${b.g} before (${r1(b.pts)} → ${r1(a.pts)} points${usgText})`
              : `a usage rate of ${r1(UA.usg)}% in ${a.g} games, ${du > 0 ? "up" : "down"} from ${r1(UB.usg)}% in ${b.g} before (${r1(b.pts)} → ${r1(a.pts)} points, ${r1(b.min)} → ${r1(a.min)} minutes)`;
            lines.push({ kind: "checkpoint", team: cp.team, player: names[id] || id, id, key: `checkpoint|${cp.id}|${id}`, text: `${cp.say}: ${names[id] || id}, ${what}`,
              score: Math.round((3.3 + Math.min(0.6, Math.max(Math.abs(dp) / 15, Math.abs(dm) / 20, Math.abs(du) / 15)) + Math.min(0.4, b.pts / 50)) * 100) / 100 });
          }
        }
      }
      if (cp.auto === "debut") {
        const since = tg.filter(after).length, recent = since <= DEBUT.recent;
        const mates = lines.filter((l) => l.player !== cp.player).map((l) => { const p = players.find((x) => x.id === l.id); return { l, move: Math.abs((p?.after.min || 0) - (p?.before.min || 0)) }; }).sort((x, y) => y.move - x.move).slice(0, DEBUT.mates).map((x) => x.l);
        lines.splice(0, lines.length, ...(recent ? mates : []));
        if (!recent) cp = { ...cp, quiet: true };
      }
      // 0.196.0: a checkpoint about one player (Murray's trade request) says how many of the games since he has played
      const who = cp.player ? players.find((x) => x.name === cp.player) : null;
      const his = cp.player ? `; ${cp.player} has played ${who?.after?.g || 0} of them` : "";
      // a season debut (auto) says his own numbers, and its team line only when the team changed: 5+ points of margin a game
      const notable = A.g >= 2 && B.g >= 3 && Math.abs((A.pf - A.pa) - (B.pf - B.pa)) >= 5;
      if (cp.auto === "debut" && !cp.quiet && who?.after?.g && (notable || who.after.pts >= 15)) {
        const a = who.after;
        lines.push({ kind: "checkpoint", team: cp.team, player: cp.player, id: who.id, key: `checkpoint|${cp.id}|self`,
          text: `${cp.player} since his season debut (${md(cp.date)}): ${a.pts} points, ${a.reb} rebounds and ${a.ast} assists in ${a.min} minutes (${a.g} game${a.g === 1 ? "" : "s"}); ${cp.team} is ${A.w}-${A.l} since, ${sg(A.pf - A.pa)} a game, after ${B.w}-${B.l} (${sg(B.pf - B.pa)}) without him`,
          score: Math.round((3.2 + Math.min(0.7, Math.abs((A.pf - A.pa) - (B.pf - B.pa)) / 15) + Math.min(0.4, a.pts / 50)) * 100) / 100 });
      }
      if (cp.auto === "lineup") {
        lines.splice(0, lines.length);
        if (notable) lines.push({ kind: "checkpoint", team: cp.team, player: null, id: `team:${cp.team}`, key: `checkpoint|${cp.id}|team`,
          text: `${cp.say}: ${cp.team} is ${A.w}-${A.l}, ${sg(A.pf - A.pa)} a game; ${B.w}-${B.l} before, ${sg(B.pf - B.pa)}`,
          score: Math.round((3.4 + Math.min(0.7, Math.abs((A.pf - A.pa) - (B.pf - B.pa)) / 15)) * 100) / 100 });
      }
      if (A.g && !cp.auto) {   // a debut's or lineup change's team numbers are in its own line
        lines.push({ kind: "checkpoint", team: cp.team, player: null, id: `team:${cp.team}`, key: `checkpoint|${cp.id}|team`,
          text: `${cp.say}: ${cp.team} is ${A.w}-${A.l}, ${sg(A.pf - A.pa)} a game (${r1(A.pf)}-${r1(A.pa)})${his}; ${B.w}-${B.l} before, ${sg(B.pf - B.pa)} (${r1(B.pf)}-${r1(B.pa)})`,
          score: Math.round((3.6 + Math.min(0.6, Math.abs((A.pf - A.pa) - (B.pf - B.pa)) / 20) + (A.g <= 3 ? 0.3 : 0)) * 100) / 100 });
      }
      players.sort((x, y) => (y.before.min || 0) * (y.before.g || 0) - (x.before.min || 0) * (x.before.g || 0));
      out.push({ ...cp, record: team, players, lines });
      continue;
    }
    // league: every scorer (15+ before), before and since
    for (const [id, gs] of Object.entries(P)) {
      const bl = gs.filter((x) => !after(x)), al = gs.filter(after);
      const b = sideOf(bl), a = sideOf(al);
      if (b.g < CHECK.minBefore || b.pts < CHECK.ppg) continue;
      const row = { id, name: names[id] || id, team: gs[gs.length - 1].team, before: slim(b), after: slim(a) };
      if (a.g >= CHECK.minAfter) {
        const dp = a.pts - b.pts, fgB = b.fgm / Math.max(1, b.fga), fgA = a.fgm / Math.max(1, a.fga);
        const ptsBig = Math.abs(dp) >= CHECK.ptsGap && Math.abs(dp) >= CHECK.ptsRel * b.pts, fgBig = a.fga >= CHECK.fgMin && Math.abs(fgA - fgB) >= CHECK.fgGap;
        const chance = Math.min(ptsBig ? gapChance(a.list, b.list, 4) : 1, fgBig ? rateChance(a.fgm, a.fga, b.fgm, b.fga) : 1);
        row.dir = (ptsBig ? dp < 0 : fgA < fgB) ? "down" : "up"; row.chance = Number(chance.toPrecision(2)); row.big = (ptsBig || fgBig) && chance <= CHECK.p;
        if (row.big && row.dir === "down")
          lines.push({ kind: "checkpoint", team: row.team, player: row.name, id, key: `checkpoint|${cp.id}|${id}`,
            text: `${cp.say}: ${row.name}, ${r1(a.pts)} points a game on ${pct(a.fgm, a.fga)} shooting in ${a.g} games, down from ${r1(b.pts)} on ${pct(b.fgm, b.fga)} in ${b.g} before`,
            score: Math.round((3.0 + Math.min(0.8, -Math.log10(chance) / 3) + Math.min(0.6, (b.pts - CHECK.ppg) / 20)) * 100) / 100, rare: chance <= 0.001 });
      }
      players.push(row);
    }
    players.sort((x, y) => ((x.after.pts ?? x.before.pts) - x.before.pts) - ((y.after.pts ?? y.before.pts) - y.before.pts));
    out.push({ ...cp, players, lines });
  }
  return { today, checkpoints: out };
}
