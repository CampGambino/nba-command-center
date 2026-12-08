/**
 * Season and career highs for NBA Live (0.253.0; the user, 12/5: "I like option B" — NBA Live keeps its own alerts and
 * takes its numbers from the Command Center instead of asking ESPN for every player's games and scanning Hoops Junkie;
 * "we could still use our information through 2016-17 then default to nba live for all the other data").
 *
 * What was checked first (claude/nba-live-highs-check-2026-12-05.md):
 *   - season highs: 2,940 of 2,940 the same as ESPN's game logs read NBA Live's way; every game on the user's
 *     Basketball-Reference lists (55) and the double- and triple-double counts the same;
 *   - career highs: 1,056 of 1,056 the same for 200 players. For veterans the career file is better than ESPN's game
 *     logs, which miss games (Anthony Davis's 2015-16 has 1 game of 61: his 59 points, 2/21/16; Curry's 13 threes,
 *     11/7/16; Draymond Green's 31 at CHI, 12/6/14). The career file has every regular-season game of every current
 *     player's career (2003-04 on, LeBron James's first season, so every career is whole), from the box-score archive.
 *
 * buildHighs({ rows, careerFile, names, today, slate }) -> the file:
 *   { v, through, season, stats, careerStats, players: { espnId: { n, t, lo: { pts, reb }, gp, gpE, last, rk, s: { stat: [high, times, date, opp] },
 *     c: { stat: [high, times, date, opp] }, cgp, vs: { opp: { stat: [high, times, date] } } } },
 *     best: { player: { stat: [high, [[id, name, team, date, opp]]] }, rookie: {…}, team: { stat: [high, [[team, date, opp]]] } },
 *     top: { player: { stat: [[value, id, name, team, date, opp], …] }, team: { stat: [[value, team, date, opp], …] } } }
 *   s: this season through `through` (regular season; the NBA Cup final left out, as the NBA and NBA Live leave it out).
 *   c: his career through `through`, this season included; only stats the career file has (turnovers and the
 *      offensive/defensive split are this season's box scores only, so they have no `c`: NBA Live keeps its own there).
 *   vs: career highs against tonight's opponent, for the players on tonight's teams.
 *   Ties: `times` is how many games reached it; the date and opponent are the latest.
 *   top (0.283.0; NBA Live's ask, the user's go 12/8): the ten best single games this season in each of `best`'s stats, over
 *      the same games as `best`, high to low, with every game tied with the tenth (TOP_N). A game is a row, so a player
 *      or team can be on a list more than once. Among equal values the latest game is first, as in `best`, so the rows
 *      at the top value are `best`'s holders in `best`'s order. A player's row is never a zero.
 * Pure: no I/O.
 */
const IX = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14, oreb: 15, dreb: 16 };
export const SEASON_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta", "tov", "oreb", "dreb", "min"];
export const CAREER_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta", "min"];
const TEAM_BOX = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];
export const TEAM_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov", "oreb", "dreb", "margin"];

/** How many rows a `top` list has before ties with the last of them are added. NBA Live's number (its note, 12/8). */
export const TOP_N = 10;

/** [high, times, latest date, opponent] over games [{ d, opp, [k]: v }] */
function highOf(games, k) {
  let v = -1, n = 0, d = null, o = null;
  for (const g of games) {
    const x = Math.round(Number(g[k]) || 0);
    if (x > v) { v = x; n = 1; d = g.d; o = g.opp; } else if (x === v) { n++; if (g.d > d) { d = g.d; o = g.opp; } }
  }
  return v < 0 ? null : [v, n, d, o];
}

/**
 * 0.264.0 (the user, 12/6: "even something like the Spurs allowing the last two career-highs (December 2 and 4). if that
 * becomes a pattern, then it's worth at least flagging"): career highs in points given up, team by team.
 * A game counts when a player with ALLOWED.career or more career games going in scores ALLOWED.pts or more and sets or
 * ties his career high (both bars are Claude's: a rookie raises his high most weeks, and a reserve's career-high 12 is
 * not the pattern meant). Flagged for a team in ALLOWED.of of its last ALLOWED.last games, or when it has given up the
 * most in the NBA (ALLOWED.season or more).
 */
export const ALLOWED = { career: 100, pts: 20, of: 2, last: 3, season: 4, keep: 6 };
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const ordW = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
/**
 * Tonight's teams with the pattern. allowed: buildHighs().allowed; teams: a Set of tricodes.
 * -> [{ kind: "team", team, player: null, key, text, score, stat: "pts", out? }]
 */
export function allowedLines(allowed, teams) {
  const out = [];
  for (const tri of teams || []) {
    const A = allowed?.teams?.[tri];
    if (!A || !A.n) continue;
    const top = A.place === 1 && !A.tied && A.n >= ALLOWED.season;
    if (!(A.run >= ALLOWED.of || A.recent >= ALLOWED.of || top)) continue;
    const names = (list) => list.map((e) => `${e.n} ${e.v} on ${md(e.d)}${e.tied ? " (tied)" : ""}`).join(", ");
    const head = A.run >= ALLOWED.of ? `${tri} has allowed a career high in points in ${A.run} straight games (${names(A.list.slice(0, Math.min(A.run, 4)))})`
      : A.recent >= ALLOWED.of ? `${tri} has allowed a career high in points in ${A.recent} of its last ${ALLOWED.last} games (${names(A.list.slice(0, A.recent))})`
      : `${tri} has allowed ${A.n} career highs in points this season (latest: ${names(A.list.slice(0, 1))})`;
    const nx = !A.next?.length ? "" : A.next.length > 3 ? ` (${A.next.length} teams have ${A.next[0].n})` : ` (next: ${A.next.map((x) => x.team).join(", ")}, ${A.next[0].n})`;
    const lg = A.place <= 3 ? `, ${A.tied ? "tied for " : ""}the ${A.place === 1 ? "" : `${ordW(A.place)}-`}most in the NBA${A.place === 1 ? nx : ""}` : "";
    const season = head.includes("this season") ? lg.replace(/^, /, ", ") : `; ${A.n} this season${lg}`;
    out.push({ kind: "team", team: tri, player: null, key: `allowed|${tri}`, stat: "pts", ...(A.place <= 3 ? { out: { place: A.place, of: allowed.of } } : {}),
      score: Math.round((3.3 + Math.min(0.6, 0.3 * Math.max(0, A.run - ALLOWED.of)) + (A.place === 1 ? 0.3 : 0)) * 100) / 100,
      text: `${head}${season}. Counted: ${ALLOWED.pts}+ points by a player with ${ALLOWED.career}+ career games; a tie counts` });
  }
  return out;
}

export function buildHighs({ rows = [], careerFile = null, names = {}, today = null, slate = [] } = {}) {
  const season = rows.filter((g) => g.pl && !g.cupFinal && (!today || g.d < today)).sort((a, b) => a.d.localeCompare(b.d));
  const through = season.length ? season[season.length - 1].d : null;
  // this season's games, player by player (a few seconds with 0 minutes is a game played, as the NBA counts it)
  const mine = {}, team = {};
  for (const g of season) {
    for (const [id, v] of Object.entries(g.pl)) {
      const cameo = !(v[IX.min] > 0) && (g.z || []).includes(id);
      if (!(v[IX.min] > 0) && !cameo) continue;
      const home = v[0] === 0, line = { d: g.d, opp: home ? g.a : g.h, team: home ? g.h : g.a, cameo };
      for (const [k, i] of Object.entries(IX)) line[k] = v[i] || 0;
      (mine[id] ??= []).push(line);
    }
    for (const [tri, opp, us, them, box] of [[g.h, g.a, g.hs, g.as, g.hb], [g.a, g.h, g.as, g.hs, g.ab]]) {
      if (!Array.isArray(box)) continue;
      const t = { d: g.d, opp, pts: us, margin: us - them };
      TEAM_BOX.forEach((k, i) => { t[k] = box[i] || 0; });
      t.reb = t.oreb + t.dreb;
      (team[tri] ??= []).push(t);
    }
  }
  // past seasons from the career file (regular season, before this season's first game)
  const col = Object.fromEntries((careerFile?.columns || []).map((c, i) => [c, i]));
  const start = season.length ? season[0].d : "9999";
  const past = (id) => (careerFile?.players?.[id] || []).filter((r) => r[col.date] < start && (col.type == null || r[col.type] === 2))
    .map((r) => { const g = { d: r[col.date], opp: r[col.opp] }; for (const k of CAREER_STATS) g[k] = col[k] != null ? r[col[k]] || 0 : 0; return g; });
  const tonightOpp = new Map(slate.flatMap((g) => [[g.away, g.home], [g.home, g.away]]));
  const players = {}, events = [];
  for (const [id, G] of Object.entries(mine)) {
    const P = past(id), all = [...P, ...G], t = G[G.length - 1].team;
    // 0.264.0: each game this season in which he set or tied his career high in points, for the teams that gave them up
    if (P.length) { let hi = P.reduce((m, g) => Math.max(m, Math.round(g.pts || 0)), 0);
      G.forEach((g, i) => { const v = Math.round(g.pts || 0); if (P.length + i >= ALLOWED.career && v >= ALLOWED.pts && v >= hi) events.push({ id, n: names[id] || id, t: g.team, opp: g.opp, d: g.d, v, tied: v === hi }); if (v > hi) hi = v; }); }
    const s = {}, c = {};
    for (const k of SEASON_STATS) s[k] = highOf(G, k);
    for (const k of CAREER_STATS) c[k] = highOf(all, k);
    // last: his latest game; gpE: his games as ESPN's game logs and league table count them (a few-seconds game with nothing in
    // minutes, points, rebounds, assists or shots isn't one there: NBA Live's own rule), so NBA Live can match the two and ask ESPN for anyone who doesn't match
    // lo: his season lows in points and rebounds over the games ESPN counts (NBA Live's star season-low card): [low, latest date, opponent]
    const E = G.filter((g) => !g.cameo || g.pts || g.reb || g.ast || g.fga || g.fta);
    const low = (k) => { let v = Infinity, d = null, o = null; for (const g of E) { if (g[k] < v || (g[k] === v && g.d > d)) { v = g[k]; d = g.d; o = g.opp; } } return v === Infinity ? null : [v, d, o]; };
    const p = { n: names[id] || id, t, lo: { pts: low("pts"), reb: low("reb") }, gp: G.length, gpE: G.filter((g) => !g.cameo || g.pts || g.reb || g.ast || g.fga || g.fta).length, last: G[G.length - 1].d, rk: P.length ? 0 : 1, cgp: all.length, s, c };
    const opp = tonightOpp.get(t);
    if (opp) { const vsG = all.filter((g) => g.opp === opp); if (vsG.length) p.vs = { [opp]: Object.fromEntries(CAREER_STATS.map((k) => [k, highOf(vsG, k).slice(0, 3)])) }; }
    players[id] = p;
  }
  // the NBA's single-game bests this season: players, rookies, teams
  const bestOf = (entries, k, who) => {
    let v = -1, list = [];
    for (const [key, G] of entries) for (const g of G) { const x = Math.round(Number(g[k]) || 0); if (x > v) { v = x; list = []; } if (x === v) list.push(who(key, g)); }
    return v < 0 ? null : [v, list.sort((a, b) => String(b[3] || b[1]).localeCompare(String(a[3] || a[1])))];
  };
  const P = Object.entries(mine), R = P.filter(([id]) => players[id].rk === 1), T = Object.entries(team);
  const pWho = (id, g) => [id, names[id] || id, g.team, g.d, g.opp], tWho = (tri, g) => [tri, g.d, g.opp];
  const best = {
    player: Object.fromEntries(SEASON_STATS.map((k) => [k, bestOf(P, k, pWho)])),
    rookie: Object.fromEntries(SEASON_STATS.map((k) => [k, bestOf(R, k, pWho)])),
    team: Object.fromEntries(TEAM_STATS.map((k) => [k, bestOf(T, k, tWho)])),
  };
  // 0.283.0: the ten best single games in each stat, and every game tied with the tenth, for NBA Live's season lists.
  // Before this NBA Live had only `best` (the top value) and filled the lines under it from the box scores its page had
  // watched, so a night's 33 points read as the season's 3rd-best game (the user, 12/8: "i know season points single
  // game high scorers cant be right"). The date is the row's next-to-last field for a player and for a team.
  const topOf = (entries, k, who, floor) => {
    const all = [];
    for (const [key, G] of entries) for (const g of G) { const x = Math.round(Number(g[k]) || 0); if (floor == null || x > floor) all.push([x, ...who(key, g)]); }
    all.sort((a, b) => b[0] - a[0] || String(b[b.length - 2]).localeCompare(String(a[a.length - 2])));
    return all.length <= TOP_N ? all : all.filter((r) => r[0] >= all[TOP_N - 1][0]);
  };
  const top = {
    player: Object.fromEntries(SEASON_STATS.map((k) => [k, topOf(P, k, pWho, 0)])),
    team: Object.fromEntries(TEAM_STATS.map((k) => [k, topOf(T, k, tWho, null)])),
  };
  // career highs in points allowed, by team: the count, the run of games in a row, how many of the last few, the latest ones
  const allowedTeams = {};
  for (const [tri, G] of Object.entries(team)) {
    const mineEv = events.filter((e) => e.opp === tri).sort((a, b) => b.d.localeCompare(a.d) || b.v - a.v), on = new Set(mineEv.map((e) => e.d));
    const dates = G.map((g) => g.d).sort();
    let run = 0; for (let i = dates.length - 1; i >= 0 && on.has(dates[i]); i--) run++;
    allowedTeams[tri] = { n: mineEv.length, run, recent: dates.slice(-ALLOWED.last).filter((d) => on.has(d)).length, list: mineEv.slice(0, ALLOWED.keep).map(({ id, n, t, d, v, tied }) => ({ id, n, t, d, v, ...(tied ? { tied: true } : {}) })) };
  }
  for (const [tri, A] of Object.entries(allowedTeams)) {
    const more = Object.values(allowedTeams).filter((x) => x.n > A.n).length, same = Object.entries(allowedTeams).filter(([t, x]) => t !== tri && x.n === A.n);
    const behind = Object.entries(allowedTeams).filter(([, x]) => x.n < A.n).sort((a, b) => b[1].n - a[1].n);
    A.place = more + 1; if (same.length) A.tied = true;
    A.next = behind.filter(([, x]) => x.n === behind[0][1].n).map(([t2, x]) => ({ team: t2, n: x.n }));
  }
  const allowed = { stat: "pts", career: ALLOWED.career, min: ALLOWED.pts, of: Object.keys(allowedTeams).length, teams: allowedTeams };
  return { v: 1, through, stats: SEASON_STATS, careerStats: CAREER_STATS, teamStats: TEAM_STATS, players, best, top, ...(careerFile ? { allowed } : {}) };
}
