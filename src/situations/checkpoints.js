/**
 * Checkpoints: the season split at a date the user names (0.190.0). The user, 11/28: "There are two checkpoints worth
 * considering. Grand theft auto 6 was released November 19. It may be telling which players perform worse since the
 * release date. Wizards fired coach Keefe after their loss on November 28. All team and player stats before and after are
 * worth tracking." The dates live in src/data/checkpoints.json; add one there and the next build tracks it.
 *
 *   league scope (GTA 6): every player with CHECK.ppg+ points a game before the date and 3+ games since, his per-game numbers
 *     before and since; a line when he is drastically worse (6+ points and a quarter of his average, or 10+ points of FG%
 *     on 40+ shots since) and luck alone would give a drop that big 1 time in 20 or less. Risers are kept for the page.
 *   team scope (Wizards): the team's record, margin and scoring before and since, and every player who played for it
 *     before and since; a team line from the first game since, a player line when his minutes move 6+ a game or his
 *     points 5+ (2+ games since).
 *
 *   A team checkpoint may name a player (Murray, 0.196.0): the team line says how many of the games since he played.
 *   A checkpoint may have an `end` (0.226.0): from that day it is closed, counted to the day before, and makes no lines.
 *
 *   checkpointData({ rows, names, list, today }) -> { checkpoints: [{ ...def, players, record? (team scope), lines }] }
 */
import { gamesByPlayer, usageOf, USAGE } from "./concepts.js";
import { normTail } from "./splits.js";
import { gapChance, rateChance } from "./situational.js";
import { md, ord } from "../text.js";
import { teamGameLines, ratings } from "./ratings.js";

// pl row: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11 };
// ppg: 12 from 0.370.16 (the user, 12/18: "can drop 15 points a game to count as scorer to 12 points"; 15 before); rankPpg: the rank's lift is still measured from 15
export const CHECK = { ppg: 12, rankPpg: 15, minBefore: 5, minAfter: 3, ptsGap: 6, ptsRel: 0.25, fgGap: 0.10, fgMin: 40, p: 0.05, teamMinGap: 6, teamPtsGap: 5, teamMinAfter: 2, teamMinBefore: 3, near: 14 };
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? `${r1((100 * m) / a)}%` : "n/a");
const sg = (x) => (x >= 0 ? `+${r1(x)}` : `−${r1(-x)}`);

function sideOf(games) {
  const n = games.length, s = (k) => games.reduce((a, g) => a + g[k], 0);
  if (!n) return { g: 0 };
  // 0.202.0: each stat's game-to-game spread, so the page can mark a change that is beyond his usual swings
  const sd = (k) => { if (n < 2) return null; const m = s(k) / n; return Math.round(Math.sqrt(games.reduce((a, g) => a + (g[k] - m) ** 2, 0) / (n - 1)) * 100) / 100; };
  return { g: n, min: s("min") / n, pts: s("pts") / n, reb: s("reb") / n, ast: s("ast") / n, fgm: s("fgm"), fga: s("fga"), fg3m: s("fg3m"), fg3a: s("fg3a"), ftm: s("ftm"), fta: s("fta"),
    sd: { min: sd("min"), pts: sd("pts"), reb: sd("reb"), ast: sd("ast") }, list: games.map((g) => g.pts), from: games[0].d, to: games[n - 1].d };
}
const slim = (x) => (x.g ? { g: x.g, min: +r1(x.min), pts: +r1(x.pts), reb: +r1(x.reb), ast: +r1(x.ast), fg: [x.fgm, x.fga], fg3: [x.fg3m, x.fg3a], ft: [x.ftm, x.fta], sd: x.sd, from: x.from, to: x.to } : { g: 0 });

/**
 * Season debuts as checkpoints (0.198.0; the user, 11/30: "another checkpoint is before and after a season debut for a
 * rotation player. recently, Jusuf Nurkic and Brandon Ingram recently made their season debut ... those are just two
 * examples"). Found in the box scores, league-wide: a player whose first game this season came after his team had played
 * DEBUT.after games, and who has played rotation minutes since (DEBUT.min a game, or a key name). Each is a team checkpoint on
 * the day of his debut, naming him. Lines only while it's recent (his team's last DEBUT.recent games): his own numbers with the
 * team before and since (when the team changed by 5+ a game or he scores 15+), and the DEBUT.mates teammates whose minutes
 * moved most (4+ games before). The page keeps every debut.
 */
export const DEBUT = { after: 3, min: 15, careerPpg: 10, sincePpg: 12, recent: 10, mates: 2, mateBefore: 4, away: 3 };
export function debutCheckpoints({ rows = [], names = {}, careers = {}, stars = {} } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d));
  const teamGames = {}, first = {};
  for (const g of games) for (const t of [g.h, g.a]) (teamGames[t] ??= []).push(g.d);
  for (const g of games) for (const [id, r] of Object.entries(g.pl)) {
    if (!(r[IX.min] > 0 || (g.z || []).includes(id))) continue;
    const team = r[0] === 0 ? g.h : g.a;
    if (!first[id]) first[id] = { team, d: g.d, mins: [], pts: [] };
    if (first[id].team === team) { first[id].mins.push(r[IX.min]); first[id].pts.push(r[IX.pts] || 0); }
  }
  const out = [];
  for (const [id, f] of Object.entries(first)) {
    const before = (teamGames[f.team] || []).filter((d) => d < f.d).length, name = names[id];
    if (!name || before < DEBUT.after) continue;
    const mpg = f.mins.reduce((a, x) => a + x, 0) / f.mins.length, c = careers[id];
    // 0.200.0 (the user, 11/30: "i don't need information on season debuts for grant williams, patrick williams, javon small,
    // trendon watford, caleb martin, micah peavy"): a rotation player (DEBUT.min minutes a game since) whose return matters:
    // a scorer before this season (DEBUT.careerPpg career), one scoring DEBUT.sincePpg+ since, or a prominent name. Minutes
    // alone (all six played 18+) don't make a debut news.
    const ppgSince = f.pts.reduce((a, x) => a + x, 0) / f.pts.length;
    const matters = (c?.games && c.pts / c.games >= DEBUT.careerPpg) || ppgSince >= DEBUT.sincePpg || (stars[name] ?? 0) >= 0.5;
    if (mpg < DEBUT.min || !matters) continue;
    const md = `${+f.d.slice(5, 7)}/${+f.d.slice(8, 10)}`;
    out.push({ id: `debut-${id}`, auto: "debut", date: f.d, label: `${name}'s season debut`, say: `Since ${name}'s season debut (${md})`, scope: "team", team: f.team, player: name,
      detail: `His first game this season came in the team's ${ord(before + 1)} game; ${f.mins.length} game${f.mins.length === 1 ? "" : "s"} since, ${mpg.toFixed(1)} minutes a game.`, source: "ESPN box scores" });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Moves into the starting lineup as checkpoints (0.199.0; redone 0.200.0). The user's "The Knicks are 6-1 since Jarrett Jack
 * moved into the starting lineup", as a concept. 0.199.0 took a new five as the move and named Kingston Flemings, who had
 * started since 11/4 and was back from three games out on 11/22; the user, 11/30: "he made his first start 11/4, but you
 * assumed when he came back from injury that that was the beginning of his move to the starting lineup… we can't fuck around
 * with incorrect notes, especially when we have all the information to check against."
 *
 * Now it is a player's move, read from his own games for the team (games he missed don't count either way):
 *   - a start right after LINEUP.bench+ straight games off the bench, and every game he has played since a start;
 *   - LINEUP.starts+ starts since, and his move within the team's last LINEUP.recent games;
 *   - "moved back into" when he had started for the team before the bench stretch; a season debut as a starter is the
 *     debut's checkpoint, and a return from games missed into his old place isn't a move at all.
 * A move needs a starter sent to the bench, playing off it that night: filling in for a starter who is out hurt is the absences'
 * story, not a lineup decision. The team's record in his starts since, against its record before the move.
 */
export const LINEUP = { bench: 2, starts: 3, recent: 15 };
/**
 * 0.205.0 (the user, 12/1, of "Since Oso Ighodaro moved into the starting lineup (11/5): PHX is 8-5 in his 13 starts": "it
 * would have been much more impactful to note when the team was 8-2 since he joined the lineup. the three-game losing
 * streak removes a bit of the luster"): where the record in his starts turned, if it did. The split into his first k
 * starts and the rest (3+ each side) with the widest gap in win share; kept at half a win share or more.
 * -> { first: { g, w, l }, since: { g, w, l } } or null
 */
export function turnIn(games) {
  let best = null;
  for (let k = 3; k <= games.length - 3; k++) {
    const a = games.slice(0, k), b = games.slice(k), w = (l) => l.filter((x) => x.pf > x.pa).length;
    const gap = Math.abs(w(a) / a.length - w(b) / b.length);
    if (gap >= 0.5 && (!best || gap > best.gap)) best = { gap, first: { g: a.length, w: w(a), l: a.length - w(a) }, since: { g: b.length, w: w(b), l: b.length - w(b) } };
  }
  return best ? { first: best.first, since: best.since } : null;
}
const join = (a) => (a.length <= 2 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
export function lineupCheckpoints({ rows = [], names = {} } = {}) {
  const games = [...rows].filter((g) => g.pl && g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d));
  const byTeam = {};
  for (const g of games) for (const [t, side] of [[g.h, 0], [g.a, 1]]) {
    const pf = side === 0 ? g.hs : g.as, pa = side === 0 ? g.as : g.hs;
    const starters = Object.entries(g.pl).filter(([, r]) => r[0] === side && r[1] === 1).map(([id]) => id);
    (byTeam[t] ??= []).push({ d: g.d, pf, pa, starters, played: new Set(Object.entries(g.pl).filter(([id, r]) => r[0] === side && (r[IX.min] > 0 || (g.z || []).includes(id))).map(([id]) => id)) });
  }
  const out = [];
  for (const [t, list] of Object.entries(byTeam)) {
    const ids = new Set(list.flatMap((x) => [...x.played]));
    for (const id of ids) {
      const mine = list.map((x, i) => ({ i, x, s: x.played.has(id) ? (x.starters.includes(id) ? "S" : "b") : null })).filter((e) => e.s);
      let k = mine.length - 1; while (k >= 0 && mine[k].s === "S") k--;
      const first = k + 1, starts = mine.length - first;   // his current run of starts in the games he played
      if (starts < LINEUP.starts || first === 0) continue;
      const bench = mine.slice(Math.max(0, first - LINEUP.bench), first);
      if (bench.length < LINEUP.bench || bench.some((e) => e.s !== "b")) continue;
      const at = mine[first].i, since = list.length - at;
      if (since > LINEUP.recent) continue;
      const back = mine.slice(0, first).some((e) => e.s === "S");
      // whose place: the last game's starters not in this five who came off the bench that night. A starter who was out
      // hurt left a spot to fill, not a decision: that's the absences' story.
      const prevGame = list[at - 1];
      const demoted = (prevGame ? prevGame.starters.filter((x) => !list[at].starters.includes(x)) : []).filter((x) => list[at].played.has(x));
      if (!demoted.length) continue;
      const out_ = demoted;
      const rec = (l) => ({ g: l.length, w: l.filter((x) => x.pf > x.pa).length, l: l.filter((x) => x.pf < x.pa).length, pf: l.reduce((a, x) => a + x.pf, 0) / (l.length || 1), pa: l.reduce((a, x) => a + x.pa, 0) / (l.length || 1) });
      const startsSince = mine.slice(first).map((e) => e.x), before = list.slice(0, at);
      const name = names[id] || id, day = md(list[at].d);
      out.push({ id: `lineup-${t}-${id}`, auto: "lineup", date: list[at].d, team: t, scope: "team", player: name,
        label: `${name} into the ${t} starting lineup (${day})`, say: `Since ${name} moved ${back ? "back " : ""}into the starting lineup (${day})`,
        detail: `${starts} straight starts in the games he has played since; ${join(out_.map((x) => names[x] || x))} went to the bench. Before it: ${bench.length >= LINEUP.bench ? `${mine.slice(0, first).filter((e) => e.s === "b").length} games off the bench` : ""}${back ? ", after starting earlier in the season" : ""}.`,
        starts: { ...rec(startsSince), turn: turnIn(startsSince) }, before: rec(before), source: "ESPN box scores (starters)" });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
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
  // 0.370.0 (the user, 12/16, of a team checkpoint: "do these team specific before/since trackers also track team
  // performance? stats and net rating and compared to the rest of the league for that time span?"; of the board that drew
  // it, 12/18: "look like a good pivot for now. we can tinker as needed"): a team checkpoint's two sides each carry the
  // team's offensive and defensive rating (points per 100 possessions, src/situations/ratings.js) and its place among the
  // teams that played over the same days. Left out when a side's games with box totals are not the games its record counts.
  const TL = teamGameLines(games);
  const rateOf = (team, keep, g) => {
    const R = ratings(TL.filter(keep)), me = R[team];
    if (!me || me.games !== g) return null;
    return { ortg: +r1(me.ortg), drtg: +r1(me.drtg), net: +r1(me.net), orank: me.orank, drank: me.drank, of: Object.keys(R).length };
  };
  // 0.199.0: his usage rate before and since (concepts.js), said beside his points and minutes, and a line of its own when it
  // moves far beyond the usual while his points and minutes don't
  const usg = (id, team, from, since) => usageOf((GP[id] || []).filter((x) => x.team === team && (since ? x.d >= from : x.d < from)));
  for (let cp of list) {
    // 0.226.0: a chapter that has closed (`end`: the first day no longer counted; Dejounte Murray's trade request ended with
    // his trade on 12/2/26). Its numbers are the games before `end`, they stay on the page, and it makes no more lines.
    if (cp.end && (!today || today >= cp.end)) {
      const { end, ...open } = cp;
      const done = checkpointData({ rows: rows.filter((g) => g.d < end), names, list: [open], today }).checkpoints[0];
      if (done) out.push({ ...done, say: cp.sayClosed || done.say, end, closed: true, lines: [] });
      continue;
    }
    const after = (x) => x.d >= cp.date;
    const players = [], lines = [];
    if (cp.scope === "team") {
      // the team: record, margin and points before and since
      const tg = games.filter((g) => g.h === cp.team || g.a === cp.team).map((g) => { const home = g.h === cp.team; const pf = home ? g.hs : g.as, pa = home ? g.as : g.hs; return { d: g.d, pf, pa, w: pf > pa }; });
      const side = (l) => (l.length ? { g: l.length, w: l.filter((x) => x.w).length, l: l.filter((x) => !x.w).length, pf: +r1(l.reduce((a, x) => a + x.pf, 0) / l.length), pa: +r1(l.reduce((a, x) => a + x.pa, 0) / l.length), mg: l.reduce((a, x) => a + x.pf - x.pa, 0) / l.length } : { g: 0, w: 0, l: 0 });   // 0.227.0: mg, the margin unrounded (UTA's −143 in 19 is −7.5, not 107.8 − 115.4 = −7.6)
      const B = side(tg.filter((x) => !after(x))), A = side(tg.filter(after));
      const team = { before: B, after: A };
      const rb = B.g ? rateOf(cp.team, (l) => l.date < cp.date, B.g) : null, ra = A.g ? rateOf(cp.team, (l) => l.date >= cp.date, A.g) : null;
      if (rb) B.rate = rb;
      if (ra) A.rate = ra;
      for (const [id, gs] of Object.entries(P)) {
        const mine = gs.filter((x) => x.team === cp.team);
        if (!mine.length) continue;
        const b = sideOf(mine.filter((x) => !after(x))), a = sideOf(mine.filter(after));
        players.push({ id, name: names[id] || id, before: slim(b), after: slim(a) });
        // 0.362.0 (the 12/16 home page review, finding 10: Maxime Raynaud "19.3 minutes a game in 3 games, up from 11.0 in 1
        // before"): the before side needs CHECK.teamMinBefore games, the floor the user set for a shift on 12/15
        // the 12/20/26 review, finding 4 ("Since Cam Thomas's season debut (12/1): Jaren Jackson Jr., 18.0 minutes a game in 5
        // games, down from 26.0 in 4 before": Jackson was hurt 10/27 to 12/13, and his own return line tells it): a teammate who was
        // himself away when the debut came, DEBUT.away or more team games between his last game before it and his first since, has
        // his absence's story, not the debut's
        const lastB = b.g ? mine.filter((x) => !after(x)).pop().d : null, firstA = a.g ? mine.find(after).d : null;
        if (cp.auto === "debut" && names[id] !== cp.player && lastB && firstA > cp.date && tg.filter((x) => x.d > lastB && x.d < firstA).length >= DEBUT.away) continue;
        if (a.g >= CHECK.teamMinAfter && b.g >= CHECK.teamMinBefore && (cp.auto !== "debut" || b.g >= DEBUT.mateBefore)) {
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
          text: `${cp.player} since his season debut (${md(cp.date)}): ${r1(a.pts)} points, ${r1(a.reb)} rebounds and ${r1(a.ast)} assists in ${r1(a.min)} minutes (${a.g} game${a.g === 1 ? "" : "s"}); ${cp.team} is ${A.w}-${A.l} since, ${sg(A.mg ?? A.pf - A.pa)} a game, after ${B.w}-${B.l} (${sg(B.mg ?? B.pf - B.pa)}) without him`,
          score: Math.round((3.2 + Math.min(0.7, Math.abs((A.pf - A.pa) - (B.pf - B.pa)) / 15) + Math.min(0.4, a.pts / 50)) * 100) / 100 });
      }
      if (cp.auto === "lineup") {   // the team in his starts since, against before the move
        lines.splice(0, lines.length);
        const S = cp.starts, P = cp.before, gap = S && P?.g ? Math.abs((S.pf - S.pa) - (P.pf - P.pa)) : 0;
        if (S?.g >= LINEUP.starts && P?.g >= 3 && gap >= 5) lines.push({ kind: "checkpoint", team: cp.team, player: cp.player, id: `team:${cp.team}`, key: `checkpoint|${cp.id}|team`,
          text: S.turn
            ? `${cp.say}: ${cp.team} went ${S.turn.first.w}-${S.turn.first.l} in his first ${S.turn.first.g} starts and is ${S.turn.since.w}-${S.turn.since.l} since (${S.w}-${S.l} in all, ${sg(S.pf - S.pa)} a game); ${P.w}-${P.l} before, ${sg(P.pf - P.pa)}`
            : `${cp.say}: ${cp.team} is ${S.w}-${S.l} in his ${S.g} starts, ${sg(S.pf - S.pa)} a game; ${P.w}-${P.l} before, ${sg(P.pf - P.pa)}`,
          score: Math.round((3.4 + Math.min(0.7, gap / 15)) * 100) / 100 });
      }
      if (A.g && !cp.auto) {   // a debut's or lineup change's team numbers are in its own line
        lines.push({ kind: "checkpoint", team: cp.team, player: null, id: `team:${cp.team}`, key: `checkpoint|${cp.id}|team`,
          text: `${cp.say}: ${cp.team} is ${A.w}-${A.l}, ${sg(A.mg ?? A.pf - A.pa)} a game (${r1(A.pf)}-${r1(A.pa)})${his}; ${B.w}-${B.l} before, ${sg(B.mg ?? B.pf - B.pa)} (${r1(B.pf)}-${r1(B.pa)})`,
          score: Math.round((3.6 + Math.min(0.6, Math.abs((A.pf - A.pa) - (B.pf - B.pa)) / 20) + (A.g <= 3 ? 0.3 : 0)) * 100) / 100 });
      }
      players.sort((x, y) => (y.before.min || 0) * (y.before.g || 0) - (x.before.min || 0) * (x.before.g || 0));
      out.push({ ...cp, record: team, players, lines });
      continue;
    }
    // league: every scorer (CHECK.ppg+ before), before and since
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
            score: Math.round((3.0 + Math.min(0.8, -Math.log10(chance) / 3) + Math.max(-0.4, Math.min(0.6, (b.pts - CHECK.rankPpg) / 20))) * 100) / 100, rare: chance <= 0.001 });
      }
      players.push(row);
    }
    players.sort((x, y) => ((x.after.pts ?? x.before.pts) - x.before.pts) - ((y.after.pts ?? y.before.pts) - y.before.pts));
    out.push({ ...cp, players, lines });
  }
  // the 12/26/26 review, finding 7 (New Orleans's trades of 12/2 and 12/10, each telling Fears's usage, Bey's and Jones's minutes
  // and the team's record): two dated checkpoints of one team CHECK.near days apart or closer split the season at nearly the same
  // place. Their lines carry the first one's id (`near`), and the fold pass makes one line of the two that are about the same
  // player, or both about the team (overlaps.js rule R).
  const dated = out.filter((c) => c.scope === "team" && !c.auto && !c.closed && c.lines?.length).sort((a, b) => a.date.localeCompare(b.date));
  for (const c of dated) {
    const first = dated.find((x) => x !== c && x.team === c.team && x.date <= c.date && (Date.parse(c.date) - Date.parse(x.date)) / 864e5 <= CHECK.near) || (dated.some((x) => x !== c && x.team === c.team && x.date >= c.date && (Date.parse(x.date) - Date.parse(c.date)) / 864e5 <= CHECK.near) ? c : null);
    if (first) for (const l of c.lines) l.near = first.id;
  }
  return { today, checkpoints: out };
}
