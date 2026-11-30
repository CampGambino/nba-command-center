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
import { gapChance, rateChance } from "./situational.js";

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
  const out = [];
  for (const cp of list) {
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
        if (a.g >= CHECK.teamMinAfter && b.g) {
          const dm = a.min - b.min, dp = a.pts - b.pts;
          if (Math.abs(dm) >= CHECK.teamMinGap || Math.abs(dp) >= CHECK.teamPtsGap) {
            const what = Math.abs(dp) >= CHECK.teamPtsGap ? `${r1(a.pts)} points a game in ${a.g} games, ${dp > 0 ? "up" : "down"} from ${r1(b.pts)} in ${b.g} before (minutes ${r1(b.min)} → ${r1(a.min)})`
              : `${r1(a.min)} minutes a game in ${a.g} games, ${dm > 0 ? "up" : "down"} from ${r1(b.min)} in ${b.g} before (${r1(b.pts)} → ${r1(a.pts)} points)`;
            lines.push({ kind: "checkpoint", team: cp.team, player: names[id] || id, id, key: `checkpoint|${cp.id}|${id}`, text: `${cp.say}: ${names[id] || id}, ${what}`,
              score: Math.round((3.3 + Math.min(0.6, Math.max(Math.abs(dp) / 15, Math.abs(dm) / 20)) + Math.min(0.4, b.pts / 50)) * 100) / 100 });
          }
        }
      }
      // 0.196.0: a checkpoint about one player (Murray's trade request) says how many of the games since he has played
      const who = cp.player ? players.find((x) => x.name === cp.player) : null;
      const his = cp.player ? `; ${cp.player} has played ${who?.after?.g || 0} of them` : "";
      if (A.g) {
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
