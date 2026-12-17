/**
 * What an injury report entry means for tonight (pure): the team's record with and without the
 * player, and which teammates' numbers change in the games he missed.
 *
 *   injuryImpacts(rows, teamFiles, { date }) -> [{ team, id, name, status, reason, gameDate, matchup,
 *        mpg, gp, teamGames, missedInARow, without: { games, w, l, margin }, with: { games, w, l, margin },
 *        movers: [{ id, name, stat, with, without, games }], text, score }]
 *
 * rows: parseReport(...).rows. teamFiles: { TRI: { names, games: [{ d, pf, pa, pl: { id: [starter, min, ...] } }] } }
 * (the same per-team files the With / without page reads). date: "YYYY-MM-DD", the night to describe.
 *
 * Only regulars count (18+ minutes a game over 3+ games with the team); "Available" and
 * "Probable" entries, two-way and G League assignments are left out. A player out for a while
 * shows up every night, so the score favours a NEW absence (he played the team's last game).
 * Samples are small early in the season; every line says how many games it rests on.
 */
import { withWithout, roster } from "../situations/withwithout.js";
import { nameKey, shortReason } from "./report.js";

export const MIN_MPG = 18, MIN_GP = 3;
/**
 * 0.333.5 (the 12/14/26 review, judgment call 8: "J. Landale 6.8 → 10.5 pts without him (10 games)" rested on Landale's 2 of
 * the 10, and the VanVleet card's "M. Smart 5.2 → 17.5 … (4 games)" on Smart's 2 of the 4; the user, 12/14: "sure"). A
 * teammate named in a "without him" line needs MATE_GP of his own games without the player (it was 2; the 3 is Claude's),
 * and the games printed are his, not the team's.
 */
export const MATE_GP = 3;
const WEIGHT = { Out: 1, Doubtful: 0.9, Questionable: 0.7 };
const WORD = { Out: "OUT", Doubtful: "DOUBTFUL", Questionable: "QUESTIONABLE" };
const MOVE = { pts: [3, "pts"], ast: [2, "ast"], reb: [2.5, "reb"], min: [6, "min"] };
const short = (name) => { const p = String(name).split(" "); return p.length < 2 ? name : `${p[0][0]}. ${p.slice(1).join(" ")}`; };
const ymd = (mdY) => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(mdY || ""); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const rec = (r, n) => ({ games: n, w: r.w, l: r.l, margin: r.margin });

/** ESPN id for a report row, matched by name within the team's own file. */
export function matchId(row, file) {
  if (!file || !row.name) return null;
  const want = nameKey(row.name);
  const ids = Object.keys(file.names || {}).filter((id) => nameKey(file.names[id]) === want);
  return ids.length === 1 ? ids[0] : null;
}

export function injuryImpacts(rows, teamFiles, { date } = {}) {
  const out = [];
  // 0.227.0 (the user, 12/3, of "S. Mykhailiuk 3.8 → 9.5 pts" in Markkanen's line with Mykhailiuk out too: "skip for the
  // next one or omit if there is no gainer"): a teammate listed Out or Doubtful tonight is never the one who gains.
  const outTonight = new Set();
  for (const row of rows) {
    if (!/^(?:Out|Doubtful)$/.test(row.status || "") || (date && ymd(row.date) && ymd(row.date) !== date) || !teamFiles[row.team]) continue;
    const id = matchId(row, teamFiles[row.team]);
    if (id) outTonight.add(`${row.team}|${id}`);
  }
  for (const row of rows) {
    if (!WEIGHT[row.status] || /^G League/i.test(row.reason || "")) continue;
    const gameDate = ymd(row.date);
    if (date && gameDate && gameDate !== date) continue;
    const file = teamFiles[row.team];
    const id = matchId(row, file);
    if (!id) continue;
    const r = roster(file).find((p) => p.id === id);
    if (!r || r.gp < MIN_GP || r.mpg < MIN_MPG) continue;
    const ww = withWithout(file, id);
    if (!ww) continue;
    // Games missed in a row, up to tonight.
    const games = [...file.games].sort((a, b) => a.d.localeCompare(b.d)).filter((g) => g.d >= ww.out.since);
    let missedInARow = 0;
    for (let i = games.length - 1; i >= 0 && !((games[i].pl[id]?.[1] ?? 0) > 0); i--) missedInARow++;
    // Teammates whose numbers move most in the games he missed (MATE_GP+ of his own such games, 3+ with him).
    const movers = [];
    if (ww.games.without >= 2) {
      for (const p of ww.players) {
        if (!p.with || !p.without || p.with.gp < 3 || p.without.gp < MATE_GP || outTonight.has(`${row.team}|${p.id}`)) continue;
        for (const [stat, [min]] of Object.entries(MOVE)) {
          const d = p.without[stat] - p.with[stat];
          if (d >= min) movers.push({ id: p.id, name: p.name, stat, with: p.with[stat], without: p.without[stat], games: p.without.gp, size: d / min });
        }
      }
      // Biggest moves first; one stat per teammate, at most two teammates.
      movers.sort((a, b) => b.size - a.size);
      const keep = [];
      for (const m of movers) if (!keep.some((k) => k.id === m.id) && keep.length < 2) keep.push(m);
      movers.splice(0, movers.length, ...keep);
    }
    const W = ww.team.without, H = ww.team.with;
    const status = WORD[row.status];
    const why = shortReason(row.reason);
    // 0.196.0: how long he has been out, when it's a while (the user, 11/29: Curry, Morant, Wilson, Haliburton)
    const head = `${ww.out.name} ${status}${why ? ` (${why})` : ""}${missedInARow >= 3 ? `, after missing ${missedInARow} straight` : ""}`;
    let body;
    if (ww.games.without === 0) body = `${row.team} hasn't played without him this season (${H.w}-${H.l} with him)`;
    else {
      body = `${row.team} ${W.w}-${W.l} without him${W.margin != null ? ` (${W.margin >= 0 ? "+" : ""}${W.margin.toFixed(1)} a game)` : ""}, ${H.w}-${H.l} with`;
      // each teammate's own games: one count when they share it, else beside each
      const same = movers.every((m) => m.games === movers[0]?.games);
      if (movers.length) body += `; ${movers.map((m) => `${short(m.name)} ${m.with.toFixed(1)} → ${m.without.toFixed(1)} ${MOVE[m.stat][1]}${same ? "" : ` (${m.games} games)`}`).join(", ")} without him${same ? ` (${movers[0].games} games${movers.length > 1 ? " each" : ""})` : ""}`;
    }
    const fresh = missedInARow === 0 ? 1.3 : missedInARow <= 2 ? 1 : 0.6;
    out.push({
      team: row.team, id, name: ww.out.name, status: row.status, reason: why, gameDate, matchup: row.matchup,
      mpg: Math.round(r.mpg * 10) / 10, gp: r.gp, teamGames: r.teamGames, missedInARow,
      without: rec(W, ww.games.without), with: rec(H, ww.games.with), movers: movers.map(({ size, ...m }) => m),
      text: `${head}: ${body}`,
      score: Math.round(WEIGHT[row.status] * Math.min(1.5, r.mpg / 24) * fresh * 3.2 * 100) / 100,
    });
  }
  Object.defineProperty(out, "outTonight", { value: outTonight });   // for comboAbsences (not written out)
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Two regulars out at once (0.72.6; the post, 11/15: "Austin Reaves in 3 career games without Luka Doncic, LeBron
 * James since Doncic trade: 51/11/9, 37/8/13, 45/7/7"). For a team with two or more regulars listed Out or Doubtful
 * tonight: its games without both of the two biggest (each already with the team by then), this season and last, and
 * the teammate who scores most in them.
 *
 * impacts: injuryImpacts(...). prior: last season's player games by ESPN id, [{ d, team, pts, reb, ast, win }]
 * (src/anticipate/replay.js pastSeason().pg), or null for this season only.
 */
const IXL = { min: 1, pts: 2, reb: 9, ast: 10 };
export function comboAbsences(impacts, teamFiles, { prior = null, minGames = 2, careerStart = {} } = {}) {
  const out = [];
  const byTeam = {};
  for (const x of impacts) if (x.status === "Out" || x.status === "Doubtful") (byTeam[x.team] ??= []).push(x);
  for (const [team, list] of Object.entries(byTeam)) {
    if (list.length < 2 || !teamFiles[team]) continue;
    const [a, b] = [...list].sort((p, q) => q.mpg - p.mpg), outIds = new Set([...list.map((x) => x.id), ...[...(impacts.outTonight || [])].filter((k) => k.startsWith(`${team}|`)).map((k) => k.slice(team.length + 1))]);
    const file = teamFiles[team];
    // The team's games, oldest first, each with who played: { d, won, lines: { id: { pts, reb, ast } }, season }.
    const games = [];
    if (prior) {
      const byDate = new Map();
      for (const [id, gs] of Object.entries(prior)) for (const g of gs) {
        if (g.team !== team) continue;
        const G = byDate.get(g.d) || byDate.set(g.d, { d: g.d, won: !!g.win, lines: {}, last: true }).get(g.d);
        G.lines[id] = { pts: g.pts || 0, reb: g.reb || 0, ast: g.ast || 0 };
      }
      games.push(...byDate.values());
    }
    for (const g of file.games) {
      const lines = {};
      for (const [id, l] of Object.entries(g.pl)) if ((l[IXL.min] || 0) > 0) lines[id] = { pts: l[IXL.pts] || 0, reb: l[IXL.reb] || 0, ast: l[IXL.ast] || 0 };
      games.push({ d: g.d, won: g.pf > g.pa, lines });
    }
    games.sort((x, y) => x.d.localeCompare(y.d));
    // Without both, once each has played for the team (a game before he arrived isn't a game without him).
    // 0.285.0 (the 12/7 home page review, finding 3: "Buddy Hield 16.8 PPG … (8.8 PPG otherwise)" when it is 8.1: the
    // opener, in which Wilson and Powell both played and Hield scored 0, was in neither list, because a player only
    // counted as arrived from the game AFTER his first): he has arrived in the game he first plays, so that game is one
    // of the "otherwise" games.
    // 0.362.0 (the 12/16 home page review, finding 1: "OKC 12-16 in 28 games without both since last season" when it is
    // 15-17 in 32: Jalen Williams's first game of 2025-26 was 11/28/25, and the four games before it, all without Holmgren
    // too, were left out as games before he "arrived"): the arrived test is for someone new. A player whose career began
    // in an earlier season (`careerStart`, the date of his first NBA game by id, from the career logs) and who played for
    // nobody else in the season of his first game here was on this team from that season's first game, hurt. One who
    // played elsewhere that season arrives in his first game here, as does a rookie and anyone with no career on file.
    const yr = (d) => +d.slice(0, 4) - (+d.slice(5, 7) < 8 ? 1 : 0);
    const elsewhere = (id) => [...(prior?.[id] || []).filter((g) => g.team !== team).map((g) => g.d),
      ...Object.entries(teamFiles).filter(([t]) => t !== team).flatMap(([, f]) => (f.games || []).filter((g) => (g.pl?.[id]?.[IXL.min] || 0) > 0).map((g) => g.d))];
    const hereFrom = (id) => { const first = games.find((g) => g.lines[id])?.d;
      if (!first) return null;
      const s = yr(first);
      if (!(careerStart[id] && yr(careerStart[id]) < s) || elsewhere(id).some((d) => d < first && yr(d) === s)) return first;
      return games.find((g) => yr(g.d) === s).d; };
    const from = { [a.id]: hereFrom(a.id), [b.id]: hereFrom(b.id) };
    const both = [], rest = [];
    for (const g of games) {
      const inA = !!g.lines[a.id], inB = !!g.lines[b.id];
      if (from[a.id] && from[b.id] && g.d >= from[a.id] && g.d >= from[b.id]) (!inA && !inB ? both : rest).push(g);
    }
    if (both.length < minGames) continue;
    const now = new Set(Object.keys(file.games[file.games.length - 1]?.pl || {}));
    let best = null;
    for (const id of new Set(both.flatMap((g) => Object.keys(g.lines)))) {
      if (id === a.id || id === b.id || !now.has(id) || outIds.has(id)) continue;   // 0.227.0: never a teammate who is out too
      // 0.362.0 (the same review, finding 2: "SAS 2-0 in 2 games without both this season; Victor Wembanyama 42.5 PPG …
      // (26.9 PPG otherwise)" when his other games this season average 31.6; 26.9 had last season's in it): "otherwise"
      // covers the span the line names, this season's games when both games without them are this season's
      const mine = both.filter((g) => g.lines[id]), other = (both.some((g) => g.last) ? rest : rest.filter((g) => !g.last)).filter((g) => g.lines[id]);
      if (mine.length < minGames) continue;
      const avg = (gs, k) => gs.reduce((n, g) => n + g.lines[id][k], 0) / gs.length;
      const c = { id, name: file.names[id] || id, n: mine.length, pts: avg(mine, "pts"), reb: avg(mine, "reb"), ast: avg(mine, "ast"), other: other.length ? avg(other, "pts") : null, otherN: other.length };
      // The scorer (15+ a game in them) whose scoring rises most without them (3+ a game, on 3+ other games); failing
      // that, the top scorer. Without the 15, the pick was a deep reserve who only plays then (Stirtz 9.8 from 0.7).
      c.gain = c.other != null && c.otherN >= 3 ? c.pts - c.other : null;
      const rank = (x) => (x.gain != null && x.gain >= 3 && x.pts >= 15 ? 1000 + x.gain : x.pts);
      if (!best || rank(c) > rank(best)) best = c;
    }
    const w = both.filter((g) => g.won).length;
    const span = both.some((g) => g.last) ? " since last season" : " this season";
    const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
    const word = a.status === "Out" && b.status === "Out" ? "out" : "out or doubtful";
    let text = `${a.name} and ${b.name} both ${word}: ${team} ${w}-${both.length - w} in ${both.length} games without both${span}`;
    if (best) text += `; ${best.name} ${r1(best.pts)} PPG, ${r1(best.reb)} RPG, ${r1(best.ast)} APG in ${best.n === both.length ? "them" : `${best.n} of them`}${best.other != null && best.otherN >= 3 ? ` (${r1(best.other)} PPG otherwise)` : ""}`;
    out.push({ team, combo: [a.id, b.id], names: [a.name, b.name], games: both.length, w, l: both.length - w, best, text,
      score: Math.round((Math.max(a.score, b.score) + 0.3 + (best && best.other != null && best.pts - best.other >= 5 ? 0.3 : 0)) * 100) / 100 });
  }
  return out;
}
