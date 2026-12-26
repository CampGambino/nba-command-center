/**
 * Matchup edges (0.95; the user, 11/17): what is lopsided between tonight's opponents.
 *
 *   1. Scoring by type. Each team's points in the paint, on the fast break, off turnovers and on second chances, scored
 *      and allowed, per game and ranked. A team at one end against a team at the other end is an edge: a top-EDGE.end
 *      offense in the category against a bottom-EDGE.end defense in it, or a bottom offense against a top defense.
 *   2. Players. A player in the league's top EDGE.players in paint, second-chance or off-turnover points a game against
 *      a team that allows the most of it. (There is no player number for fast-break points: see espn/misc.js. The
 *      opponent's own numbers are not set against one player.)
 *   3. Outliers against a group tonight's opponent is in (0.135; the user, 11/20: "I want to make sure we are flagging
 *      the relevant outliers, especially if there is a match between player and opponent or opponent and opponent").
 *      Four groups (GROUPS): the top and bottom EDGE.topDef defenses, the EDGE.topDef best and worst records (ties at
 *      the cutoff all in). A player whose scoring changes most against a group (among the league's EDGE.outliers
 *      biggest drops or rises, by EDGE.gap points or more), and a team whose rating does (among the EDGE.end biggest,
 *      by EDGE.teamGap or more per 100), get a line when tonight's opponent is in that group. One opponent in two
 *      groups (Brooklyn: a bottom-5 defense and a bottom-5 record) gives one line per player or team, naming both.
 *
 * Input rows are the season's results (situations/results.js) with m / mp filled in. Pure: no I/O.
 * The cut-offs in EDGE are first guesses, to be tuned on what the list looks like through a season.
 */
import { teamGameLines, vsTop, topSet, ratings } from "./ratings.js";
import { playerGames, vsDefenses, sideFloors } from "./vsplayers.js";
import { ord, nick, placeWord, placeAmong } from "../text.js";

export const EDGE = { end: 5, players: 10, minGames: 5, share: 0.5, coverage: 0.8, topDef: 5, outliers: 10, gap: 4, teamGap: 5, perGame: 6 };
// 0.216.0 (the user, 12/2, of the Pistons 7-0 against the 8 worst records and 6-7 against the rest, and of Scottie Barnes
// against the top 8 defenses: "is there a sliding scale, not just top 5 and bottom 5 … having a hard rule of top/bottom 5
// misses these matchups"): each group is tried at every size in SLIDE, and a player or team is said at the size where the
// split is strongest (the gap weighed by the games on both sides). IMBALANCE: a team's record against a group of records
// set against its record against everyone else, said on a night the opponent is outside the group too (every opponent is
// on one side of that split): `games` on each side, `pct` of win percentage apart. These numbers are Claude's.
export const SLIDE = [3, 4, 5, 6, 7, 8, 9, 10];
export const IMBALANCE = { games: 5, pct: 0.5 };
// At a size other than the old five, a player must be among the SLID.players biggest drops or rises and a team among the
// SLID.teams biggest (five and ten at size five, as before): eight sizes of four groups are 32 lists to be on.
export const SLID = { players: 5, teams: 3 };
// 0.217.0 (the user, 12/2, of these lines ranking about 350th: "if it has obvious outlier or lopsided nature, it should pop
// and be higher"): a split that is obvious scores 3.5 to 4.0 where the others are about 2 (`pop`), enough for its game's
// card and the first screens of the ranked list. (A first try at 4.3 to 4.9 put four of them in the home page's top seven.) A team's record split pops when one side of it is unbeaten or winless, or the
// two sides are POP.pct of win percentage apart, with POP.games on each side and the sides on opposite sides of .500. A
// player's pops when he is among the POP.top biggest drops or rises at that size, a POP.ppg scorer, POP.pts points and
// POP.share of his average apart, over POP.vsGp games against the group. Claude's numbers.
export const POP = { pct: 0.65, games: 5, top: 3, ppg: 15, pts: 8, share: 0.3, vsGp: 4 };
const popRec = (r) => {
  const a = r.w + r.l, b = r.rw + r.rl; if (a < POP.games || b < POP.games || (r.w >= r.l) === (r.rw >= r.rl)) return 0;
  const d = Math.abs(r.w / a - r.rw / b);
  return r.l === 0 || r.w === 0 || r.rl === 0 || r.rw === 0 || d >= POP.pct ? Math.round((3.5 + Math.min(0.5, Math.max(0, d - 0.5))) * 100) / 100 : 0;
};
/** 0.298.0 (ruling 2): is the group side of a record split ({ w, l } against the group, { rw, rl } against the rest) the one
 *  further from .500, the part that makes the line? (TOR 0-7 against the 9 best and 8-6 against the rest: yes; BKN 4-1
 *  against the 8 worst and 2-14 against the rest: no.) */
export const groupIsOutlier = (r) => { const away = (w, l) => Math.abs(w / (w + l) - 0.5); return away(r.w, r.l) >= away(r.rw, r.rl); };
const strength = (gap, a, b) => Math.abs(gap) * Math.sqrt((a * b) / Math.max(1, a + b));
// 0.135: the groups an opponent can be in. `by`/`side` as in ratings.js topSet; `what` reads after "against the".
export const GROUPS = [
  { cat: "topdef", by: "defense", side: "top", what: (n) => `top ${n} defenses`, tag: (n) => `vs top-${n} defenses` },
  { cat: "botdef", by: "defense", side: "bottom", what: (n) => `bottom ${n} defenses`, tag: (n) => `vs bottom-${n} defenses` },
  { cat: "toprec", by: "record", side: "top", what: (n) => `${n} best records`, tag: (n) => `vs top-${n} records` },
  { cat: "botrec", by: "record", side: "bottom", what: (n) => `${n} worst records`, tag: (n) => `vs bottom-${n} records` },
];
export const CATS = [
  { k: "paint", i: 0, pi: 1, words: "points in the paint", tag: "Paint" },
  { k: "fb", i: 1, pi: null, words: "fast-break points", tag: "Fast break" },
  { k: "pot", i: 2, pi: 3, words: "points off turnovers", tag: "Off turnovers" },
  { k: "sc", i: 3, pi: 2, words: "second-chance points", tag: "Second chance" },
];
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
// A player's line weighs with his role, as the other matchup lines do: 0.8 for a 6-point player, 1.2 at 24+ a game.
const role = (ppg) => 0.8 + Math.min(0.4, Math.max(0, ((ppg || 0) - 6) / 45));
/** A rank counted from the highest number, in words: "the most", "4th most", "3rd fewest", "the fewest". */
export const place = placeWord;   // 0.255.0: src/text.js, shared with shotmatch.js

/** { tri: { gp, games, f: [per game scored by category], a: [allowed] } }, teams whose games are covered only. */
export function teamTypes(rows) {
  const T = {};
  for (const g of rows) {
    for (const [t, mine, opp] of [[g.h, g.m?.[0], g.m?.[1]], [g.a, g.m?.[1], g.m?.[0]]]) {
      const x = (T[t] ??= { gp: 0, games: 0, f: [0, 0, 0, 0], a: [0, 0, 0, 0] });
      x.games++;
      if (!mine || !opp || mine.some((v) => v == null) || opp.some((v) => v == null)) continue;
      x.gp++;
      mine.forEach((v, i) => { x.f[i] += v; });
      opp.forEach((v, i) => { x.a[i] += v; });
    }
  }
  const out = {};
  for (const [t, x] of Object.entries(T)) {
    if (x.gp < EDGE.minGames || x.gp / x.games < EDGE.coverage) continue;
    out[t] = { gp: x.gp, games: x.games, f: x.f.map((v) => v / x.gp), a: x.a.map((v) => v / x.gp) };
  }
  // Ranks counted from the highest number (1 = scores the most / allows the most); ties share a rank.
  const n = Object.keys(out).length;
  for (const side of ["f", "a"]) for (const c of CATS) {
    const vals = Object.values(out).map((x) => x[side][c.i]);
    for (const x of Object.values(out)) {
      (x[`${side}r`] ??= [])[c.i] = 1 + vals.filter((v) => v > x[side][c.i] + 1e-9).length;
      (x[`${side}w`] ??= [])[c.i] = placeAmong(vals, x[side][c.i]);   // 0.370.53: the place in words, a tie said (the 12/19 review's finding 6, the 12/20 review's finding 3)
      (x[`${side}b`] ??= [])[c.i] = 1 + vals.filter((v) => v < x[side][c.i] - 1e-9).length;      // the same rank counted from the lowest number
    }
  }
  return { teams: out, n };
}

/** Players' paint / second-chance / off-turnover points a game: { rows: [{ id, name, tri, gp, v: [paint, sc, pot], r: [...] }], n }. */
export function playerTypes(rows, names = {}) {
  const P = {}, teamGp = {};
  for (const g of rows) {
    if (!g.mq || !g.pl) continue;
    teamGp[g.h] = (teamGp[g.h] || 0) + 1; teamGp[g.a] = (teamGp[g.a] || 0) + 1;
    for (const [id, row] of Object.entries(g.pl)) {
      if (!(row[2] > 0)) continue;                                   // minutes
      const p = (P[id] ??= { id, name: names[id] || id, tri: null, last: "", gp: 0, pts: 0, v: [0, 0, 0] });
      const tri = row[0] === 0 ? g.h : g.a;
      if (g.d >= p.last) { p.last = g.d; p.tri = tri; }
      p.gp++; p.pts += row[3] || 0;
      const m = g.mp?.[id];
      if (m) { p.v[0] += m[1]; p.v[1] += m[2]; p.v[2] += m[3]; }
    }
  }
  const list = Object.values(P).filter((p) => p.gp >= EDGE.minGames && p.gp >= (teamGp[p.tri] || 0) * EDGE.share)
    .map((p) => ({ id: p.id, name: p.name, tri: p.tri, gp: p.gp, ppg: p.pts / p.gp, v: p.v.map((x) => x / p.gp) }));
  for (const p of list) p.r = p.v.map((x, i) => 1 + list.filter((q) => q.v[i] > x + 1e-9).length);
  return { rows: list, n: list.length };
}

/**
 * Tonight's edges: [{ away, home, items: [{ kind: "matchup", edge: true, lopsided: true, team, player?, tag, text, score }] }].
 * tonight: [{ away, home }]; teamFiles: docs/data/teams files (for the players-against-defenses split).
 */
// 0.370.19 (the home page review of 12/18, finding 3: "Off turnovers edge · TOR: … Scottie Barnes scores 5.6 (2nd in the
// NBA)" in the Spotlight with Barnes listed Out; its rule: "a team edge names only leaders who are playing tonight"):
// `sitting(team, name)` says who is listed Out today (src/names.js isOut, the filter the players' own matchup lines
// have had since 0.251.0). He is not named on his team's edge, and the next leader who is playing takes the place.
export function edges({ rows, names = {}, tonight = [], teamFiles = null, sitting = null }) {
  const TT = teamTypes(rows), PT = playerTypes(rows, names), of = TT.n;
  const lines = teamGameLines(rows), R = ratings(lines);
  const topD = topSet(R, EDGE.topDef, "defense");
  // 0.135: each group's players and teams, ranked by how much they change against it (see GROUPS).
  const PGs = teamFiles ? playerGames(teamFiles) : null;
  const G = GROUPS.flatMap((g) => SLIDE.map((N) => {
    const set = topSet(R, N, g.by, g.side), vs = PGs ? vsDefenses(PGs, set) : { rows: [] };
    const tv = vsTop(lines, N, g.by, g.side).teams, key = g.by === "record" ? "net" : "ortg";
    // 0.161.0, 0.162.0: a team needs three games on each side, and more on the smaller side as the season fills (vsplayers.js sideFloors)
    const floors = sideFloors(Object.values(tv).map((x) => x.vsTop?.games || 0), Object.values(tv).map((x) => x.rest?.games || 0));
    const diffs = Object.entries(tv).filter(([, x]) => x.diff != null && x.vsTop?.games >= floors.vs && x.rest?.games >= floors.rest)
      .map(([t, x]) => ({ t, diff: x.diff, games: x.vsTop.games, rg: x.rest.games, vs: x.vsTop[key], rest: x.rest[key], w: x.vsTop.w, l: x.vsTop.l, rw: x.rest.w, rl: x.rest.l })).sort((a, b) => a.diff - b.diff);
    // every team's record against the group and against the rest, whatever the floors (for IMBALANCE)
    const wl = Object.fromEntries(Object.entries(tv).filter(([, x]) => x.vsTop && x.rest).map(([t, x]) => [t, { w: x.vsTop.w, l: x.vsTop.l, rw: x.rest.w, rl: x.rest.l }]));
    const label = g.what(N) + (set.size > N ? ` (${set.size} teams, ties included)` : "");
    return { ...g, N, set, label, drops: vs.rows.filter((x) => x.gap < 0), rises: vs.rows.filter((x) => x.gap > 0).reverse(), under: vs.under || [], minPpg: vs.minPpg, diffs, key, wl };
  }));
  const oppWord = (g, def) => (g.by === "defense" ? `the ${nick(def)} are ${ord(R[def].drank)} in defensive rating` : `the ${nick(def)} are ${R[def].w}-${R[def].l}`);
  // 0.370.101 (the user, 12/23, of "Paint edge: Giannis Antetokounmpo scores 17.9 points in the paint a game (the most in the
  // NBA); the Bulls allow 55.4 a game (the most)": "can you provide a table for previous matvhups this season for that stat,
  // so his two games points in the paint against them"): a scoring-by-type edge carries the games behind it, this season's
  // meetings of the two teams: the player's own line in each for a player's edge, the team's number for a team's. No
  // meeting yet, no table. (`table` goes to docs/data/tables.json and the line keeps its id: scripts/situations.js ownTb.)
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, cap = (w) => w[0].toUpperCase() + w.slice(1);
  const meetings = (x, y) => rows.filter((r) => (r.h === x && r.a === y) || (r.h === y && r.a === x)).sort((p, q) => (p.d < q.d ? -1 : 1));
  const resultFor = (r, t) => { const mine = r.h === t ? r.hs : r.as, theirs = r.h === t ? r.as : r.hs; return `${r.h === t ? "vs" : "@"} ${r.h === t ? r.a : r.h}, ${mine > theirs ? "W" : "L"} ${mine}-${theirs}`; };
  const playerTable = (p, off, def, c) => {
    const gs = meetings(off, def).filter((r) => r.pl?.[p.id]?.[2] > 0 && r.mp?.[p.id] && (r.pl[p.id][0] === 0 ? r.h : r.a) === off);
    return gs.length ? { title: `${p.name} against the ${nick(def)} this season: ${c.words} (${r1(p.v[c.pi - 1])} a game against everyone)`, cols: ["Date", "Game", "MIN", "PTS", cap(c.words)],
      rows: gs.map((r) => [md(r.d), resultFor(r, off), r.pl[p.id][2], r.pl[p.id][3] || 0, r.mp[p.id][c.pi]]) } : null;
  };
  const teamTable = (off, def, c) => {
    const gs = meetings(off, def).filter((r) => r.m?.[0] && r.m?.[1] && r.m[r.h === off ? 0 : 1][c.i] != null);
    return gs.length ? { title: `The ${nick(off)} against the ${nick(def)} this season: ${c.words} (${r1(TT.teams[off].f[c.i])} a game against everyone; the ${nick(def)} allow ${r1(TT.teams[def].a[c.i])})`, cols: ["Date", "Game", cap(c.words)],
      rows: gs.map((r) => [md(r.d), resultFor(r, off), r.m[r.h === off ? 0 : 1][c.i]]) } : null;
  };
  const withTable = (item, table) => (table ? { ...item, table } : item);
  // a number's distance from the average of a list, in the list's own standard deviations (0 when the list has no spread)
  const zOf = (v, list) => { const n = list.length, m = n ? list.reduce((a, x) => a + x, 0) / n : 0, sd = n > 1 ? Math.sqrt(list.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1)) : 0; return sd ? Math.round(((v - m) / sd) * 100) / 100 : 0; };
  // 0.370.107 (the user, 12/23: "how can we preserve the complete data and highlight the important data without being too
  // redundant across the website? … past game logs or averages that elevate or tarnish the current state"; of the figures:
  // "Well go with your proposals"): a player's line against a group of teams carries the games behind it, and the way to
  // his one row among every player (defenses.html, opened on the size of group the sentence used, his row first). The
  // sentence stays on the tonight pages; the table page no longer prints a copy of it.
  const groupTable = (x, g) => {
    const gs = (PGs?.players?.[x.id]?.games || []).filter((m) => g.set.has(m.opp));
    // 0.370.127 (the user, 12/26, of Trey Murphy III's games, three of four of them with New Orleans before his trade: "is it
    // possible to note which team he recorded if they changed teams this season in the table"): a Team column when the games
    // are not all with one team
    const moved = new Set(gs.map((m) => m.team).filter(Boolean)).size > 1;
    return gs.length ? { title: `${x.name} against the ${g.label} this season (${r1(x.restAvg)} points a game in his other ${x.restGp})`, cols: ["Date", ...(moved ? ["Team"] : []), "Game", "MIN", "PTS", "FG"],
      rows: gs.map((m) => [md(m.d), ...(moved ? [m.team] : []), `${m.home ? "vs" : "@"} ${m.opp}`, Math.round(m.min), m.pts, `${m.fgm}-${m.fga}`]),
      link: `defenses.html?view=${g.side === "top" ? "players" : "pbottom"}&pby=${g.by}&pn=${g.N}&p=${encodeURIComponent(x.name)}`, linkText: "His row among every player" } : null;
  };
  // 0.370.108 (the teams' turn of the same rule; his "next", 12/23): a team's line against a group carries its games
  // against it (the result, and the game's own number per 100 possessions: net rating for a group of records, points
  // scored for a group of defenses) and the way to its row among every team (defenses.html, the same kind and size of group)
  const teamGroupTable = (t, g) => {
    const ls = lines.filter((l) => l.team === t && g.set.has(l.opp)).sort((x, y) => (x.date < y.date ? -1 : 1));
    const per = (l) => { const v = g.by === "record" ? (100 * (l.pts - l.oppPts)) / l.poss : (100 * l.pts) / l.poss; return g.by === "record" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${r1(Math.abs(v))}` : r1(v); };
    return ls.length ? { title: `The ${nick(t)} against the ${g.label} this season`, cols: ["Date", "Game", "Result", g.by === "record" ? "Net per 100" : "Points per 100"],
      rows: ls.map((l) => [md(l.date), `${l.home ? "vs" : "@"} ${l.opp}`, `${l.win ? "W" : "L"} ${l.pts}-${l.oppPts}`, per(l)]),
      link: `defenses.html?${g.side === "top" ? "" : "view=bottom&"}by=${g.by}&n=${g.N}&t=${t}`, linkText: "Their row among every team" } : null;
  };
  const out = [];
  for (const g of tonight) {
    const items = [];
    for (const [off, def] of [[g.away, g.home], [g.home, g.away]]) {
      const O = TT.teams[off], D = TT.teams[def];
      // His team's players among the league's leaders in the category, when the other team allows the most of it.
      const leadersIn = (c) => (c.pi == null || !D || D.ar[c.i] > EDGE.end ? [] : PT.rows.filter((p) => p.tri === off && p.r[c.pi - 1] <= EDGE.players && p.v[c.pi - 1] > 0 && !(sitting && sitting(off, p.name))).sort((a, b) => a.r[c.pi - 1] - b.r[c.pi - 1]));
      const inNba = (rank) => (rank === 1 ? "the most in the NBA" : `${ord(rank)} in the NBA`);
      // 0.370.109 (the Scoring by type tab's table of tonight's matchups; his "Next", 12/24): the two numbers of a
      // scoring-type edge as fields, with their ranks from the most and how far each sits from the league's average in
      // standard deviations (a team's among the teams, a player's among the players listed). `text` is unchanged.
      const pairOf = (c, p) => ({ i: c.i, off, def, o: Math.round((p ? p.v[c.pi - 1] : O.f[c.i]) * 10) / 10, or: p ? p.r[c.pi - 1] : O.fr[c.i], zo: p ? zOf(p.v[c.pi - 1], PT.rows.map((x) => x.v[c.pi - 1])) : zOf(O.f[c.i], Object.values(TT.teams).map((t) => t.f[c.i])),
        d: Math.round(D.a[c.i] * 10) / 10, dr: D.ar[c.i], zd: zOf(D.a[c.i], Object.values(TT.teams).map((t) => t.a[c.i])), ...(p ? { player: p.name } : {}) });
      for (const c of CATS) {
        const who = D && D.ab[c.i] > of / 2 ? leadersIn(c) : [], k = c.pi - 1;
        const fr = O?.fr[c.i], ar = D?.ar[c.i];
        // A top offense in the category against a defense that allows the most of it: the edge is the offense's. Its
        // own leaders in the category are named on the same line, not on lines of their own.
        // (Counted from the other end too: when many teams share a number, nobody is at an end of the league.)
        if (O && D && fr <= EDGE.end && ar <= EDGE.end && O.fb[c.i] > of / 2 && D.ab[c.i] > of / 2) {
          items.push(withTable({ kind: "matchup", edge: true, lopsided: true, team: off, cat: c.k, pair: pairOf(c), tag: `${c.tag} edge · ${off}`, score: 1.9 + 0.05 * (2 * EDGE.end + 2 - fr - ar),
            text: `The ${nick(off)} score ${r1(O.f[c.i])} ${c.words} a game (${O.fw?.[c.i] || place(fr, of)}); the ${nick(def)} allow ${r1(D.a[c.i])} (${D.aw?.[c.i] || place(ar, of)}).` +
              (who.length ? ` ${who.slice(0, 3).map((p) => `${p.name} scores ${r1(p.v[k])} (${inNba(p.r[k])})`).join("; ")}.` : "") }, teamTable(off, def, c)));
          continue;
        }
        // A bottom offense against a defense that allows the fewest: the edge is the defense's.
        if (O && D && fr > of - EDGE.end && ar > of - EDGE.end) items.push(withTable({ kind: "matchup", edge: true, lopsided: true, team: def, cat: c.k, pair: pairOf(c), tag: `${c.tag} edge · ${def}`, score: 1.9 + 0.05 * (fr + ar - 2 * (of - EDGE.end)),
          text: `The ${nick(off)} score ${r1(O.f[c.i])} ${c.words} a game (${O.fw?.[c.i] || place(fr, of)}); the ${nick(def)} allow ${r1(D.a[c.i])} (${D.aw?.[c.i] || place(ar, of)}).` }, teamTable(off, def, c)));
        // A leader in the category whose team is not at the top of it, against a defense that allows the most.
        for (const p of who) items.push(withTable({ kind: "matchup", edge: true, lopsided: true, team: off, player: p.name, cat: c.k, pair: pairOf(c, p), tag: `${c.tag} edge · ${p.name}`,
          score: (1.7 + 0.04 * (EDGE.players + 1 - p.r[k]) + 0.03 * (EDGE.end + 1 - D.ar[c.i])) * role(p.ppg),
          text: `${p.name} scores ${r1(p.v[k])} ${c.words} a game (${inNba(p.r[k])}); the ${nick(def)} allow ${r1(D.a[c.i])} a game (${D.aw?.[c.i] || place(D.ar[c.i], of)}).` }, playerTable(p, off, def, c)));
      }
      // 0.135: against a group tonight's opponent is in. One line per player (and per team) naming every group he is an
      // outlier against that includes this opponent, scored on the biggest.
      // 0.216.0: each kind of group at every size in SLIDE; one hit a kind, at the size where the split is strongest
      const cand = {}, teamCand = {}, lean = {};
      for (const g of G) {
        if (!g.set.has(def)) {
          const r = g.by === "record" ? g.wl[off] : null;
          if (r && r.w + r.l >= IMBALANCE.games && r.rw + r.rl >= IMBALANCE.games) {
            const d = r.w / (r.w + r.l) - r.rw / (r.rw + r.rl);
            // a winning record on one side of the split and a losing one on the other (every team does better against the worst)
            const split = (r.w >= r.l) !== (r.rw >= r.rl);
            if (split && Math.abs(d) >= IMBALANCE.pct && (!lean[g.cat] || Math.abs(d) > Math.abs(lean[g.cat].d) || (Math.abs(d) === Math.abs(lean[g.cat].d) && g.N > lean[g.cat].g.N))) lean[g.cat] = { g, r, d };
          }
          continue;
        }
        for (const [list, word] of [[g.drops, "drop"], [g.rises, "rise"]]) list.slice(0, EDGE.outliers).forEach((x, i) => {
          if (x.tri !== off || Math.abs(x.gap) < EDGE.gap || (g.N !== EDGE.topDef && i >= SLID.players)) return;
          const h = { g, x, i, word, w: strength(x.gap, x.vsGp, x.restGp), s: (1.8 + Math.min(0.6, Math.abs(x.gap) / 20) + 0.02 * (EDGE.outliers - i)) * role(x.avg) };
          if (i < POP.top && (x.avg || 0) >= POP.ppg && Math.abs(x.gap) >= POP.pts && Math.abs(x.gap) >= POP.share * x.avg && x.vsGp >= POP.vsGp) { h.s = Math.round((3.5 + Math.min(0.5, Math.abs(x.gap) / 30)) * 100) / 100; h.pop = true; }
          const c = (cand[x.name] ??= {});
          if (!c[g.cat] || h.w > c[g.cat].w) c[g.cat] = h;
        });
        const ti = g.diffs.findIndex((x) => x.t === off), td = g.diffs[ti];
        if (td && Math.abs(td.diff) >= EDGE.teamGap && (ti < EDGE.end || ti >= g.diffs.length - EDGE.end)) {
          const fromTop = ti < EDGE.end ? ti : g.diffs.length - 1 - ti;
          if (g.N !== EDGE.topDef && fromTop >= SLID.teams) continue;
          const h = { g, td, fromTop, word: ti < EDGE.end ? "drop" : "rise", w: strength(td.diff, td.games, td.rg), s: 1.8 + Math.min(0.5, Math.abs(td.diff) / 30) + 0.1 * (EDGE.end - 1 - fromTop) };
          const pr = g.by === "record" ? popRec(td) : 0;
          if (pr) { h.s = pr; h.pop = true; }
          if (!teamCand[g.cat] || h.w > teamCand[g.cat].w) teamCand[g.cat] = h;
        }
      }
      const hits = Object.fromEntries(Object.entries(cand).map(([n, c]) => [n, Object.values(c)])), teamHits = Object.values(teamCand);
      // a record that leans on one end of the league, on a night the opponent is not in that group (and no line above says it)
      // one such line a team a game: the stronger of the two ends
      for (const [cat, { g, r, d }] of Object.entries(lean).sort((a, b) => Math.abs(b[1].d) - Math.abs(a[1].d)).slice(0, 1)) {
        if (teamCand[cat]) continue;
        const pr = popRec(r);
        // 0.298.0 (ruling 2; the user, 12/8, of "TOR 0-7 vs. the 9 best records" against Charlotte: "if the matchup doesn't
        // warrant the outlier portion of the stat, which in this case is saying the Raptors haven't won against a team with a
        // top 7 record, then the notes potency is less"): the outlier portion is the side further from .500. When that is the
        // group, which tonight's opponent is not in, the line does not apply tonight (briefing.js APPLY.no). When it is
        // "everyone else" (the Nets' 2-14 beside 4-1 against the worst), tonight's opponent is on it and the line applies.
        const groupSide = groupIsOutlier(r);
        items.push({ kind: "matchup", edge: true, lopsided: true, team: off, cat, tag: `${g.tag(g.N)} · ${off}`, ...(pr ? { pop: true } : {}), score: pr || 1.6 + Math.min(0.6, Math.abs(d) / 1.5), ...(groupSide ? { applies: false } : {}),
          text: `The ${nick(off)} are ${r.w}-${r.l} against the ${g.label} and ${r.rw}-${r.rl} against everyone else; the ${nick(def)} (${R[def].w}-${R[def].l}) are not in that group.` });
      }
      const sgn = (v) => `${v > 0 ? "+" : "−"}${r1(Math.abs(v))}`, nth = (i) => (i === 0 ? "" : `${ord(i + 1)}-`);
      // 0.370.68 (the 12/21 audit, finding 11): the place is among players at the points floor (vsplayers.js POOL_MIN_PPG).
      // The words say so when it changes the place: when a player under the floor, with the games on each side, has a
      // bigger drop or rise than his.
      const among = (y) => ((y.g.under || []).some((u) => (y.word === "drop" ? u.gap < y.x.gap : u.gap > y.x.gap)) ? ` among players averaging ${y.g.minPpg}+ points` : "");
      for (const [name, hs] of Object.entries(hits)) {
        hs.sort((a, b) => b.s - a.s);
        const [h, ...more] = hs, x = h.x;
        items.push(withTable({ kind: "matchup", edge: true, lopsided: true, team: off, player: name, cat: h.g.cat, cats: hs.map((y) => y.g.cat), tag: `${h.g.tag(h.g.N)} · ${name}`, ...(h.pop ? { pop: true } : {}), score: h.s + 0.15 * more.length,
          out: { place: h.i + 1, of: h.g.drops.length + h.g.rises.length },   // 0.263.0: the Nth-biggest drop or rise among every qualified player
          // 0.370.28 (the user, 12/18, of the grid under "RJ Barrett, second halves": "the format for quarter and half scoring
          // could apply to other stat comparisons overtime like the top/bottom records, winning/losing teams, home/road,
          // top/bottom defenses"; 12/19, of Brandon Miller's line against the top 10 defenses: "I'm still waiting for the
          // format of quarter/halve stats"): the same numbers as the sentence, as two columns for the home page (`cmp`,
          // as a split line's); `text` stays whole for NBA Live's cards and Discord
          cmp: { head: `${name} vs. the ${h.g.label.replace(/ \(.*\)$/, "")}`, now: `Those ${x.vsGp}`, was: `Other ${x.restGp}`,
            sub: `${sgn(x.gap)}: the ${nth(h.i)}biggest ${h.word} in the NBA${among(h)}. ${oppWord(h.g, def).replace(/^the /, "The ")}`,
            rows: [{ k: "pts", l: "Points a game", now: Math.round(x.vsAvg * 10) / 10, was: Math.round(x.restAvg * 10) / 10 }] },
          text: `${name} has averaged ${r1(x.vsAvg)} points in ${x.vsGp} games against the ${h.g.label} and ${r1(x.restAvg)} in his other ${x.restGp} (${sgn(x.gap)}), the ${nth(h.i)}biggest ${h.word} in the NBA${among(h)}; ${oppWord(h.g, def)}.` +
            more.map((y) => ` Against the ${y.g.label}: ${r1(y.x.vsAvg)} in ${y.x.vsGp} (${sgn(y.x.gap)}, the ${nth(y.i)}biggest ${y.word}${among(y)}); ${oppWord(y.g, def)}.`).join("") }, groupTable(x, h.g)));
      }
      if (teamHits.length) {
        teamHits.sort((a, b) => b.s - a.s);
        const say = (t) => (t.g.by === "defense"
          ? `scored ${r1(t.td.vs)} points per 100 possessions in ${t.td.games} games against the ${t.g.label} and ${r1(t.td.rest)} against everyone else (${sgn(t.td.diff)})`
          : `gone ${t.td.w}-${t.td.l} against the ${t.g.label} (net rating ${sgn(t.td.vs)}) and ${t.td.rw}-${t.td.rl} against everyone else (${sgn(t.td.rest)}), a swing of ${sgn(t.td.diff)} per 100`);
        const [h, ...more] = teamHits;
        items.push(withTable({ kind: "matchup", edge: true, lopsided: true, team: off, cat: h.g.cat, cats: teamHits.map((t) => t.g.cat), tag: `${h.g.tag(h.g.N)} · ${off}`, ...(h.pop ? { pop: true } : {}), score: h.s + 0.15 * more.length,
          out: { place: h.fromTop + 1, of: h.g.diffs.length },   // 0.263.0: the Nth-biggest among the teams
          text: `The ${nick(off)} have ${say(h)}, the ${nth(h.fromTop)}biggest ${h.word} in the NBA; ${oppWord(h.g, def)}.` + more.map((t) => ` They have ${say(t)}, the ${nth(t.fromTop)}biggest ${t.word}.`).join("") }, teamGroupTable(off, h.g)));
      }
    }
    items.sort((a, b) => b.score - a.score);
    out.push({ away: g.away, home: g.home, items: items.map((i) => ({ ...i, score: Math.round(i.score * 100) / 100 })) });
  }
  const table = Object.entries(TT.teams).sort((a, b) => a[0].localeCompare(b[0])).map(([t, x]) => ({ team: t, gp: x.gp, f: x.f.map((v) => Math.round(v * 10) / 10), a: x.a.map((v) => Math.round(v * 10) / 10), fr: x.fr, ar: x.ar }));
  const leaders = Object.fromEntries(CATS.filter((c) => c.pi != null).map((c) => [c.k, PT.rows.filter((p) => p.r[c.pi - 1] <= 25 && p.v[c.pi - 1] > 0).sort((a, b) => b.v[c.pi - 1] - a.v[c.pi - 1]).map((p) => ({ name: p.name, team: p.tri, gp: p.gp, v: Math.round(p.v[c.pi - 1] * 10) / 10, rank: p.r[c.pi - 1] }))]));
  return { games: out, table, leaders, teams: of, topDefenses: [...topD].sort((a, b) => R[a].drank - R[b].drank), covered: rows.filter((g) => g.m).length, total: rows.length };
}
