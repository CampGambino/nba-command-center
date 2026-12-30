/**
 * 0.237.0: a notes line checked against more than the team's games this season (the user, 12/4, after the home page review:
 * "we have the more accurate data … it's still good to check and display the correct information", "we can override if we
 * know we are right", and of Vassell, Harper and Wembanyama, "you have the information to check against, both in the game
 * notes to see what season the achievement occurred, and the current history").
 *
 *   careerBox      a player's games before this season (src/data/player-logs-career.json.gz) as a box the readers know
 *   careerCount    "N career games with 20+ points and multiple three-pointers" against every game of his career
 *   whenReached    "to reach 2k boards", "have 300+ blocks", "the most points through 400 games": the day he got there
 *   leagueTotals   every player's season totals, from all thirty teams' box scores
 *   leagueRank     "is fifth in the league in blocks with 32": his place in those totals
 *   perGameRank    his place in a per-game list, among players in 70% of their team's games (0.285.0)
 *   careerHighAvg  "averaging a career-high 0.6 blocks per game" against his earlier seasons (0.285.0)
 *
 * The career file has no turnovers, offensive or defensive rebounds: a claim on those is not checked against it.
 */
// The stats a career row carries, in the order the career box keeps them.
export const CAREER_KEYS = ["min", "pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta"];
const MON_ABBR = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
/** "Oct. 24, 2025" */
export const sayDay = (d) => `${MON_ABBR[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`;
export const sayGameYear = (g) => `${sayDay(g.d)} ${g.home === false ? "at" : "vs."} ${g.opp}`;
/** The first day of the season `today` is in (Aug 1 on). */
export const seasonStartOf = (today) => `${+today.slice(5, 7) >= 8 ? today.slice(0, 4) : +today.slice(0, 4) - 1}-08-01`;

/**
 * Players' games before this season, as a box: { keys: CAREER_KEYS, games: [{ d, opp, home, pl: { id: row } }] }, one
 * game a player-day (the team's other players are not in it). Regular season only, as the career file is.
 *   file    the career-logs file ({ columns, players })
 *   ids     the players to take (the team's)
 *   before  the first day of this season: later rows are left out (this season's games are the team's own box)
 */
export function careerBox(file, ids, before) {
  if (!file?.columns || !file.players) return null;
  const C = Object.fromEntries(file.columns.map((c, i) => [c, i]));
  if (C.date == null || C.min == null) return null;
  const games = [];
  for (const id of ids || []) {
    for (const r of file.players[String(id)] || []) {
      if (!(r[C.date] < before)) continue;
      games.push({ d: r[C.date], opp: r[C.opp], home: r[C.home] == null ? null : !!r[C.home], win: C.result == null ? null : r[C.result] === "W" ? true : r[C.result] === "L" ? false : null, pl: { [String(id)]: CAREER_KEYS.map((k) => (C[k] == null ? null : r[C[k]])) } });   // 0.340.0: win
    }
  }
  return { keys: CAREER_KEYS, games: games.sort((a, b) => a.d.localeCompare(b.d)) };
}

/** A player's games in date order, before this season (career box) and this season (the team's box): [{ d, opp, home, v(stat) }]. */
export function gamesOf(id, { box = null, cbox = null } = {}) {
  const out = [], key = String(id);
  for (const B of [cbox, box]) {
    if (!B?.games) continue;
    const k = Object.fromEntries((B.keys || []).map((x, i) => [x, i]));
    for (const g of B.games) {
      const row = g.pl?.[key];
      if (!row || !(row[k.min] > 0)) continue;
      out.push({ d: g.d, opp: g.opp, home: g.home, win: g.win ?? (g.pf != null && g.pa != null ? g.pf > g.pa : null), v: (s) => (k[s] == null ? null : row[k[s]]) });   // 0.340.0: win
    }
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

// Stat words in a notes sentence -> our key. Longest first, so "offensive rebounds" isn't read as "rebounds".
const STAT_WORDS = [
  ["oreb", "offensive (?:rebounds|boards)"], ["dreb", "defensive (?:rebounds|boards)"],
  ["fg3m", "(?:made )?(?:three-pointers|3-pointers|threes|triples|treys|3PM|three-point field goals|3-point field goals)"],
  ["ftm", "(?:made )?free throws"], ["fgm", "(?:made )?field goals"],
  ["pts", "points"], ["reb", "(?:total )?(?:rebounds|boards)"], ["ast", "assists"], ["stl", "steals"], ["blk", "(?:blocks|blocked shots)"], ["tov", "turnovers"],
];
const STAT_RE = STAT_WORDS.map(([, w]) => w).join("|");
const statOf = (w) => STAT_WORDS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(w.trim()))?.[0] || null;
const WORDN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const ORDW = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
const num = (s) => { const t = String(s).toLowerCase().replace(/,/g, ""); if (/^\d+(?:\.\d+)?k$/.test(t)) return Math.round(parseFloat(t) * 1000); return WORDN[t] ?? (/^\d+$/.test(t) ? +t : null); };
const ordNum = (s) => { const t = String(s).toLowerCase(); return ORDW[t] ?? (/^\d+(?:st|nd|rd|th)$/.test(t) ? parseInt(t, 10) : null); };
const plain = (t) => String(t || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** One condition of a game: "20+ points", "at least 10 rebounds", "multiple three-pointers", "a double-double". -> { test, say } */
function condition(s) {
  const t = s.trim().replace(/^(?:and|with|at least)\s+/i, "").replace(/^at least\s+/i, "");
  let m = t.match(new RegExp(`^(\\d{1,2})(?:\\+|-plus| or more)? (${STAT_RE})$`, "i")) || t.match(new RegExp(`^(${Object.keys(WORDN).join("|")})(?:\\+|-plus| or more)? (${STAT_RE})$`, "i"));
  if (m) { const k = statOf(m[2]), n = num(m[1]); return k && n != null ? { stat: k, min: n, say: `${n}+ ${m[2].toLowerCase()}` } : null; }
  m = t.match(new RegExp(`^(?:multiple|two or more|two-plus|2\\+|2 or more) (${STAT_RE})$`, "i"));
  if (m) { const k = statOf(m[1]); return k ? { stat: k, min: 2, say: `2+ ${m[1].toLowerCase()}` } : null; }
  m = t.match(/^an? (double|triple)-double$/i);
  if (m) return { dbl: m[1].toLowerCase() === "double" ? 2 : 3, say: `a ${m[1].toLowerCase()}-double` };
  return null;
}

/**
 * "now has 89 career games with 20+ points and multiple three-pointers": -> { said, conds, what } or null. Only a count the
 * sentence calls his career's, with every condition read (one we can't read leaves the line alone).
 */
export function careerCountClaim(text) {
  const t = plain(text);
  if (/\bthis (?:season|year|campaign)\b|\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b|\bin a [A-Z][a-z]+ uniform\b|\bsince\b|\bpostseason\b|\bplayoffs?\b/.test(t.replace(/\bsince (?:entering|joining) the (?:league|NBA)\b/gi, ""))) return null;
  // 0.370.79 (the 12/22/26 review, finding 2: Dallas's "Flagg has now totaled 19 career games with 30+ points, one game shy from
  // tying LeBron James (20) …" when the logs have 20): a clause that says how far he is from a mark ("one game shy", "two more
  // away") ends the conditions, like "the second-most" does
  const END = String.raw`(?=\s+[–—-]\s|[.;:(]|,\s+(?:the|which|second|third|fourth|fifth|most|tied|trailing|only|behind|\d{1,2}(?:st|nd|rd|th))\b|,\s+[\w-]+ (?:games?|more) (?:shy|away|short|from|behind)\b|$)`;
  let m = t.match(new RegExp(String.raw`\b(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) career (?:regular[- ]season )?(?:games|contests|outings) (?:with|of|recording) (.+?)${END}`, "i"));
  // 0.333.6 (the 12/14/26 review, findings 5 and 7: "Robinson has made at least 5 3-pointers in 83 games in his career" when the
  // logs have 99, and Towns's "134th career game with 15+ rebounds" at 139): the same count worded two more ways
  if (!m) { const o = t.match(new RegExp(String.raw`\b(\d{1,4})(?:st|nd|rd|th) career (?:regular[- ]season )?(?:game|contest|outing) (?:with|of|recording) (.+?)${END}`, "i")); if (o) m = o; }
  if (!m) { const o = t.match(new RegExp(String.raw`\b(?:has|have) (?:made|scored|recorded|grabbed|dished|had|tallied|posted|registered|logged) (.+?) in (\d{1,4}) (?:career )?(?:games|contests|outings)(?: in (?:his|her) career)?\b`, "i")); if (o && /\bcareer\b/i.test(o[0])) m = [o[0], o[2], o[1]]; }
  if (!m) return null;
  const parts = m[2].split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean);
  const conds = parts.map(condition);
  if (!conds.length || conds.some((c) => !c)) return null;
  return { said: num(m[1]), conds, what: `career games with ${conds.map((c) => c.say).join(" and ")}` };
}
const DBL = ["pts", "reb", "ast", "stl", "blk"];
const passes = (g, c) => (c.dbl ? DBL.filter((s) => g.v(s) >= 10).length >= c.dbl : g.v(c.stat) != null && g.v(c.stat) >= c.min);
/** The count our box scores give for that claim: { have } or null when a stat isn't on file for a game. */
export function careerCount(claim, games) {
  if (!claim || !games?.length) return null;
  if (claim.conds.some((c) => !c.dbl && games.some((g) => g.v(c.stat) == null))) return null;
  return { have: games.filter((g) => claim.conds.every((c) => passes(g, c))).length, played: games.length };
}

/**
 * A mark reached in his career, said without a date: -> { kind: "total", stat, n } ("to reach 2k boards", "and have 300+
 * blocks") or { kind: "games", n } ("the fifth-most points through 400 games"). Not a countdown ("needs 55 assists to reach
 * 4,500"), not this season's, not a run.
 */
export function reachedClaim(text) {
  const t = plain(text);
  if (/\bthis (?:season|year|campaign)\b|\bin a (?:single )?season\b|\bper game\b|\baverag|\b(?:straight|consecutive|in a row)\b|\bon pace\b/i.test(t)) return null;
  const ahead = /\b(?:needs?|needing|away from|shy of|short of|from reaching|would|could|chance to|within|next|is set to|closing in|approaching|on the verge)\b/i;
  // "to reach 150 steals and 150 blocks": every mark it names, reached when the last of them is
  const NUMRE = "(\\d{1,3}(?:,\\d{3})+|\\d{3,5}|\\d+(?:\\.\\d)?k)";
  const total = (m) => {
    if (!m || ahead.test(t.slice(0, m.index))) return null;
    const marks = [[m[1], m[2]]], NEXT = new RegExp(`^(?:,\\s*(?:and\\s+)?|\\s+and\\s+)${NUMRE}\\+? (?:career )?(${STAT_RE})\\b`, "i");
    for (let rest = t.slice(m.index + m[0].length), x; (x = rest.match(NEXT)); rest = rest.slice(x[0].length)) marks.push([x[1], x[2]]);
    const all = marks.map(([a, b]) => ({ n: num(a), stat: statOf(b) }));
    return all.every((x) => x.n >= 100 && x.stat) ? { kind: "total", stat: all[0].stat, n: all[0].n, marks: all } : null;
  };
  const r1 = total(t.match(new RegExp(`\\bto (?:reach|surpass|eclipse|top|hit|amass|tally|record) ${NUMRE}\\+? (?:career )?(${STAT_RE})\\b`, "i")));
  if (r1) return r1;
  const r2 = total(t.match(new RegExp(`\\b(?:have|has|had|with|recorded|tallied|amassed|reached|surpassed|eclipsed) ${NUMRE}\\+ (?:career )?(${STAT_RE})\\b`, "i")));
  if (r2) return r2;
  let m;
  m = t.match(/\b(?:most|fewest|highest|lowest)\b[^.;]{0,60}?\bthrough (?:his |the )?(?:first )?(\d{2,4}) (?:career )?games\b|\bthrough (?:his |the )?(?:first )?(\d{2,4}) (?:career )?games\b[^.;]{0,60}?\b(?:most|fewest|highest|lowest)\b/i);
  if (m && !/\bof (?:a|any|the) season\b|\bseasons?\b/i.test(t)) { const n = +(m[1] || m[2]); if (n >= 50) return { kind: "games", n }; }
  return null;
}
/** The game he got there: his Nth career game, or the game his career total first reached n. -> { d, opp, home } or null. */
export function whenReached(claim, games) {
  if (!claim || !games?.length) return null;
  if (claim.kind === "games") return games.length >= claim.n ? games[claim.n - 1] : null;
  const marks = claim.marks || [{ stat: claim.stat, n: claim.n }];
  if (marks.some((x) => games.some((g) => g.v(x.stat) == null))) return null;
  const tot = {};
  for (const g of games) { for (const x of marks) tot[x.stat] = (tot[x.stat] || 0) + (g.v(x.stat) || 0); if (marks.every((x) => tot[x.stat] >= x.n)) return g; }
  return null;
}

/**
 * Every player's totals this season, from all thirty teams' box files: { players: { id: { name, team, gp, pts, … } },
 * through }. A player traded in the season is one row, his teams' games added up.
 */
export function leagueTotals(teamBoxes) {
  const players = {}, games = {}; let through = null;
  // 0.333.6: each team's own totals and its opponents' (the other team's players in the same game, by game id), for a
  // team's place in the league (teamRank). bench: points by players who did not start.
  const TS = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "stl", "blk", "tov"], byGame = {}, teams = {};
  for (const [tri, B] of Object.entries(teamBoxes || {})) {
    const k = Object.fromEntries((B.keys || []).map((x, i) => [x, i]));
    for (const g of B.games || []) {
      const own = Object.fromEntries(TS.map((x) => [x, 0])); own.bench = 0;
      const dbl = [];   // 0.333.8: how many of pts, reb, ast, stl, blk each player had in double figures, and his points
      for (const [pid, row] of Object.entries(g.pl || {})) { for (const x of TS) if (k[x] != null) own[x] += row[k[x]] || 0; if (k.starter != null && !row[k.starter]) own.bench += row[k.pts] || 0;
        // 0.363.0: his id and his steals, blocks and threes too, for a player's count of games and its place (playerCount)
        if (row[k.min] > 0) dbl.push({ id: String(pid), name: B.names?.[pid] || String(pid), n: ["pts", "reb", "ast", "stl", "blk"].filter((x) => (row[k[x]] || 0) >= 10).length, pts: row[k.pts] || 0, reb: row[k.reb] || 0, ast: row[k.ast] || 0, stl: row[k.stl] || 0, blk: row[k.blk] || 0, fg3m: row[k.fg3m] || 0, fgm: row[k.fgm] || 0, fga: row[k.fga] || 0, fg3a: row[k.fg3a] || 0, st: k.starter == null ? null : row[k.starter] ? 1 : 0 }); }
      // 0.370.5 (the 12/17 review, findings 3 and 5): a team's turnovers are the team box's (the file's tt: [own, opponent's]),
      // not its players' added up; a game without it keeps the players' sum and is marked, so no count is made from it
      const tt = Array.isArray(g.tt) && Number.isFinite(g.tt[0]) && Number.isFinite(g.tt[1]) ? g.tt : null;
      if (tt) own.tov = tt[0];
      if (g.id != null) (byGame[g.id] ??= {})[tri] = own;
      const T = (teams[tri] ??= { gp: 0, ptsFor: 0, ptsAgainst: 0, bench: 0, oppKnown: 0, ...Object.fromEntries(TS.flatMap((x) => [[x, 0], [`o_${x}`, 0]])) });
      T.gp++; T.ptsFor += g.pf || 0; T.ptsAgainst += g.pa || 0; T.bench += own.bench;
      (T.rows ??= []).push({ d: g.d, ...own, pts: g.pf ?? own.pts, opp: g.pa ?? null, otov: tt ? tt[1] : null, tt: !!tt, pl: dbl });   // 0.333.7: game by game, for a team's count of games with N+ of a stat
      for (const x of TS) T[x] += own[x];
    }
  }
  for (const sides of Object.values(byGame)) { const ts = Object.keys(sides); if (ts.length !== 2) continue; ts.forEach((t, i) => { const o = sides[ts[1 - i]], T = teams[t]; T.oppKnown++; for (const x of TS) T[`o_${x}`] += o[x]; }); }
  for (const [tri, B] of Object.entries(teamBoxes || {})) {
    const k = Object.fromEntries((B.keys || []).map((x, i) => [x, i]));
    games[tri] = (B.games || []).length;   // 0.285.0: each team's games, for who qualifies for a per-game list
    for (const g of B.games || []) {
      if (!through || g.d > through) through = g.d;
      for (const [id, row] of Object.entries(g.pl || {})) {
        if (!(row[k.min] > 0) && !(g.z || []).includes(String(id))) continue;   // 0.285.0: a few-seconds game (g.z) is a game played
        const p = (players[id] ??= { name: B.names?.[id] || id, team: tri, gp: 0 });
        p.gp++; p.team = tri;
        for (const s of ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm", "oreb", "dreb", "tov", "fga", "fg3a", "fta"]) if (k[s] != null) p[s] = (p[s] || 0) + (row[k[s]] || 0);
      }
    }
  }
  return { players, through, games, teams };
}

/**
 * 0.333.6 (the 12/14/26 review, findings 5 and 6: "Detroit leads the NBA in opponent 3-point percentage (.328)" when Boston
 * and Houston were level or ahead; "the Lakers lead the NBA in total steals (255)" with New Orleans at 258; "fourth in
 * scoring (117.4 points per game)" when they were third; Curry "ranked second in 3-point field goal percentage" when he
 * was third; LaMelo Ball's "55 made threes rank third in the NBA" when he had 63 and was 18th). His ruling of 12/4: "we
 * have the more accurate data, but it's still good to check and display the correct information".
 *
 * rankClaims(text, who): every place a sentence gives in the league this season, in a stat the box scores hold:
 *   -> [{ said, tied, stat, value }] ; who: "team" | "player". A sentence about part of the season or part of the league
 * (a conference, a month, a stretch, the bench of one team's players …) gives none. A place carries to the stats listed
 * after it ("second in A and B, third in C"); "top seven" is no place and stops that.
 * Team stats: RANK_TEAM. Player stats here are the three percentages (totals and per-game places have their own checks).
 */
const pctOf = (m, a) => (a > 0 ? m / a : null);
export const RANK_TEAM = [
  // key, words, kind ("pct" | "pg" | "tot" | "either": by the number printed), better ("high" | "low"), value(T)
  ["opp3", /opponent(?:s'?)? (?:3|three)-?point(?:er)?(?: fi ?eld[- ]goal)? percentage/i, "pct", "low", (T) => pctOf(T.o_fg3m, T.o_fg3a), "opponent 3-point percentage"],
  ["oppfg", /opponent(?:s'?)? fi ?eld[- ]goal percentage/i, "pct", "low", (T) => pctOf(T.o_fgm, T.o_fga), "opponent field-goal percentage"],
  ["opppts", /points allowed(?: per game)?|opponent (?:points|scoring)(?: per game)?/i, "pg", "low", (T) => T.ptsAgainst / T.gp, "points allowed a game"],
  ["opptov", /opponent turnovers(?: per game)?|forced turnovers(?: per game)?|turnovers forced(?: per game)?/i, "pg", "high", (T) => T.o_tov / T.oppKnown, "opponent turnovers a game"],
  ["bench", /bench (?:points|scoring)(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.bench : T.bench / T.gp), "bench points"],
  ["fg3pct", /(?:3|three)-?point(?:er)?(?: fi ?eld[- ]goal)? percentage/i, "pct", "high", (T) => pctOf(T.fg3m, T.fg3a), "3-point percentage"],
  ["ftpct", /free[- ]throw percentage/i, "pct", "high", (T) => pctOf(T.ftm, T.fta), "free-throw percentage"],
  ["fgpct", /fi ?eld[- ]goal percentage/i, "pct", "high", (T) => pctOf(T.fgm, T.fga), "field-goal percentage"],
  ["pts", /scoring|points(?: scored)? per game|points scored/i, "pg", "high", (T) => T.ptsFor / T.gp, "points a game"],
  // 0.370.79 (the 12/22/26 review, finding 2: Washington's "ranking seventh in the NBA in combined steals and blocks" when it is
  // tied for 11th a game and tied for 9th by total): steals and blocks together, before either alone
  ["stocks", /(?:combined |total )?(?:steals (?:and|plus|\+) blocks|blocks (?:and|plus|\+) steals|stocks)(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.stl + T.blk : (T.stl + T.blk) / T.gp), "steals plus blocks"],
  ["stl", /(?:total )?steals(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.stl : T.stl / T.gp), "steals"],
  ["blk", /(?:total )?blocks(?: per game)?|blocked shots(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.blk : T.blk / T.gp), "blocks"],
  ["ast", /(?:total )?assists(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.ast : T.ast / T.gp), "assists"],
  // 0.363.0 (the 12/16 review, finding 7: "OKC ranks 7th in the league in rebounds per game (45.4)" when it is 6th): a team's
  // rebounds, all of them; not its offensive or defensive rebounds alone, a rate or a margin
  ["reb", /(?<!offensive |defensive |opponent |opponents' |opponents |team |\w-)(?:total )?rebounds(?: per game)?(?! (?:percentage|rate|margin|differential))|(?<!offensive |defensive )rebounding(?! (?:percentage|rate|margin|differential))/i, "either", "high", (T, tot) => (tot ? T.reb : T.reb / T.gp), "rebounds"],
  ["fg3m", /(?:3|three)-?point(?:er)?s?(?: fi ?eld[- ]goals)? made(?: per game)?|made (?:3|three)-?pointers(?: per game)?|made threes(?: per game)?|threes(?: made)?(?: per game)?/i, "either", "high", (T, tot) => (tot ? T.fg3m : T.fg3m / T.gp), "threes"],
];
// the NBA's floors for a percentage leader, a full season's: 300 field goals, 82 threes, 125 free throws made; by his team's games
export const PCT_FLOOR = { fgpct: 300, fg3pct: 82, ftpct: 125 };
export const RANK_PLAYER = [
  ["fg3pct", /(?:3|three)-?point(?:er)?(?: fi ?eld[- ]goal)? percentage/i, "pct", "high", (P) => pctOf(P.fg3m, P.fg3a), "3-point percentage", "fg3m"],
  ["ftpct", /free[- ]throw percentage/i, "pct", "high", (P) => pctOf(P.ftm, P.fta), "free-throw percentage", "ftm"],
  ["fgpct", /fi ?eld[- ]goal percentage/i, "pct", "high", (P) => pctOf(P.fgm, P.fga), "field-goal percentage", "fgm"],
];
// words that put a stat out of the box scores' reach, or change which stat it is, when they stand right before it
const NOT_BEFORE = /(?:effective|true|points off|second[- ]chance|fast[- ]?break|paint|paint points|points in the|clutch|contested|deflections and|per 100|per 36)\s*$/i;
const PART_OF = /\bsince\b|\b(?:over|in|across) (?:his|the|their) (?:last|past|previous|first)\b|\bin (?:October|November|December|January|February|March|April)\b|\bthis month\b|\b(?:East|West)(?:ern)?\b|\bconference\b|\bdivision\b|\bamong\b|\bat home\b|\bon the road\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarter|half)|\b(?:in|during|over|across) (?:this|that) (?:span|stretch|run)\b|\bstarters\b|\bstarting (?:five|lineup|unit)\b|\bclutch\b|\bin (?:NBA|league|franchise|team) history\b|\ball-time\b|\blast season\b|\b(?:19|20)\d\d-\d\d\b|\bcareer\b|\bas of\b/i;
/**
 * 0.370.75 (the 12/21/26 review, finding 1: "The Timberwolves rank fourth in the NBA in points in the paint, averaging 51.2 points
 * per game" got "the box scores have MIN 5th in points a game at 116.0"; its rule: "A rank check applies only when the stat it
 * ranks is the sentence's stat"). Two ways a stat's words are not the stat the place is for:
 *   - words after it make it part of another ("11.8 points per game off dribble-handoffs", Brooklyn 12/2): NOT_AFTER;
 *   - the place names its own stat ("fourth in the NBA in points in the paint", "leads the NBA in second-chance points") and
 *     this one only comes later with a number before it ("averaging 51.2 points per game", "a margin of 12.4 points per
 *     game"): it is the unit, or another number, unless it is the stat the place named ("third in scoring, averaging 119.3
 *     points per game").
 */
const NOT_AFTER = /^\s+(?:off (?!the bench)|in the paint\b|in transition\b|on (?:drives|cuts|pull-ups|post-ups|isolations?|the (?:fast )?break|the offensive glass|second chances)\b|from (?:the corner|mid|isolation)|via\b)/i;
export function rankClaims(text, who = "team") {
  const t = plain(text).replace(/[’]/g, "'");
  // 0.370.79 (the 12/22/26 review, finding 2: Oklahoma City's "He ranks first among all rookies and 8th in the NBA in three-point
  // percentage" for Bennett Stirtz, 10th, went unchecked): "among …" right after a place of its own is that place's group only;
  // the NBA place joined to it by "and" is the league's
  if (PART_OF.test(t.replace(new RegExp(`\\b(?:${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th)) among (?:all |the )?[a-z' -]+?(?= and (?:the )?(?:${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th)) (?:in|among) the (?:NBA|league)\\b)`, "gi"), ""))) return [];
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`;
  const marks = [];
  for (const m of t.matchAll(/\b(?:leads?|leading|pac(?:es|ing)|tops?) (?:the|all of the) (?:NBA|league)\b(?:\s+this season)?(?:\s+in\b)?/gi)) marks.push({ at: m.index, end: m.index + m[0].length, said: 1, tied: false });
  for (const m of t.matchAll(new RegExp(`\\b(tied for |ties for |tying for )?(?:the )?${ORD}(?:[- ](?:best|most|highest))?(?:\\s+(?:in|across) the (?:NBA|league))?(?:\\s+this season)?\\s+in\\b`, "gi"))) marks.push({ at: m.index, end: m.index + m[0].length, said: ordNum(m[2]), tied: !!m[1] });
  // 0.362.0 (the 12/16 home page review, finding 5: "the Nets are 8th in the NBA with a 36.8% 3PT and 5th with 14.9 3-pointers
  // made per game" got "the box scores have BKN 5th in threes a game …; the notes say 8th"): a place belongs to the stat
  // nearest it, so "Nth with" opens a place of its own, and the place before it stops there
  for (const m of t.matchAll(new RegExp(`\\b(tied for |ties for |tying for )?(?:the )?${ORD}\\s+with\\b`, "gi"))) if (!marks.some((x) => x.at === m.index)) marks.push({ at: m.index, end: m.index + m[0].length, said: ordNum(m[2]), tied: !!m[1] });
  for (const m of t.matchAll(/\btop[- ](?:\d{1,2}|three|five|seven|ten)\b|\bbottom[- ](?:\d{1,2}|three|five|ten)\b/gi)) marks.push({ at: m.index, said: null });
  if (!marks.some((x) => x.said) || !/\b(?:NBA|league)\b/.test(t)) return [];
  marks.sort((a, b) => a.at - b.at);
  const table = who === "team" ? RANK_TEAM : RANK_PLAYER, out = [];
  // a team's reserves are its bench: "New Orleans' reserves are ranked 2nd in the NBA in points per game" is bench points
  const benchSubject = who === "team" && /\breserves\b|\bbench\b|\bsecond unit\b/i.test(t);
  marks.forEach((mk, i) => {
    if (!mk.said) return;
    let seg = t.slice(mk.at, i + 1 < marks.length ? marks[i + 1].at : t.length);
    // the stat named right after "Nth in the NBA in": one of ours, or one the box scores do not hold (null); undefined
    // when the place does not name one there ("5th in the league with 9.4 steals per game")
    const rest = seg.slice(mk.end - mk.at), named = / in$/i.test(seg.slice(0, mk.end - mk.at)) && !/^\s+(?:the|all of the) (?:NBA|league)\b/i.test(rest)
      ? table.find(([, re]) => { const g = new RegExp(`^\\s*(?:both |total |team )?(?:${re.source})`, "i").exec(rest); return g && !NOT_AFTER.test(rest.slice(g[0].length)); })?.[0]
        ?? (/^\s*(?:total )?points\b(?!\s+(?:in|off|from|allowed|against)\b)/i.test(rest) ? "pts" : /^\s*(?:made )?(?:3|three)-?pointers\b(?!\s+(?:allowed|against)\b)/i.test(rest) ? "fg3m" : null) : undefined;
    for (const [stat, re, kind] of table) {
      const g = new RegExp(re.source, "gi");
      for (let m; (m = g.exec(seg)); ) {
        if (NOT_BEFORE.test(seg.slice(0, m.index)) || NOT_AFTER.test(seg.slice(m.index + m[0].length))) continue;
        if (named !== undefined && named !== stat && /(?:^|\s)[\d,]*\.?\d+\s+$/.test(seg.slice(0, m.index))) continue;
        const v = /^\s*\((\.\d{3}|\d{1,3}(?:,\d{3})?(?:\.\d{1,2})?)\s*(%| percent)?/.exec(seg.slice(m.index + m[0].length));
        const raw = v ? v[1].replace(/,/g, "") : null, per = /per game/i.test(m[0]), total = /^total /i.test(m[0]);
        // which number it is: a percentage as printed (.328 or 47.8%), a per-game number (a decimal) or a total (a whole number)
        // 0.370.79: a team's place in a stat that can be a total or a rate, with no number printed and neither word: "either"
        // (checked both ways; the notes' place holds when it is either one). A player's keeps no mode, as before.
        const mode = kind === "pct" ? "pct" : kind === "pg" ? "pg" : per ? "pg" : total ? "tot" : raw == null ? (who === "team" ? "either" : null) : /\./.test(raw) ? "pg" : "tot";
        const st = benchSubject && stat === "pts" ? "bench" : stat;
        if (benchSubject && st !== "bench") continue;   // another stat of the bench alone is not in the team's totals
        // lead: the stat named right after the place (the one a tag made from that place is about)
        if (mode) out.push({ said: mk.said, tied: mk.tied, stat: st, mode, value: raw == null ? null : kind === "pct" ? (/^\./.test(raw) ? +raw : +raw / 100) : +raw, lead: mk.at + m.index - mk.end <= 4 });
        // one reading a phrase, its number in parentheses included ("scoring (117.4 points per game)")
        const shut = v ? seg.indexOf(")", m.index + m[0].length) : -1, end = shut > 0 ? shut + 1 : m.index + m[0].length;
        seg = seg.slice(0, m.index) + " ".repeat(end - m.index) + seg.slice(end);
        g.lastIndex = end;
      }
    }
  });
  return out;
}
const shown = (mode, v) => (mode === "pct" ? Math.round(v * 1000) / 1000 : mode === "pg" ? Math.round(v * 10) / 10 : Math.round(v));
// 0.370.163: a number that prints the same as the one it is set against is said one place finer (.3278 to .3282, 46.32 to 46.29)
export const rankSayBy = (mode, v, vs) => (vs != null && rankSay(mode, v) === rankSay(mode, vs) && v !== vs ? (mode === "pct" ? v.toFixed(4).replace(/^0/, "") : mode === "pg" ? v.toFixed(2) : String(v)) : rankSay(mode, v));
export const rankSay = (mode, v) => (mode === "pct" ? v.toFixed(3).replace(/^0/, "") : mode === "pg" ? v.toFixed(1) : String(v));
/**
 * A team's place in the league in one of RANK_TEAM's stats. Until 0.370.163 by the number as it prints (.328, 117.4, 255), so two
 * teams the notes would print alike shared the place; now by the unrounded number, with the printed one said. -> { rank, shared, value, ahead: [{ team, value }], level: [team] } or null.
 */
export function teamRank(league, team, stat, mode) {
  const row = RANK_TEAM.find((r) => r[0] === stat), T = league?.teams || {};
  if (!row || !T[team] || !T[team].gp) return null;
  // 0.370.163 (the 12/30 home page review, finding 4: "the box scores have NOP tied for 3rd in steals a game at 9.5" when DAL
  // was 9.516 and NOP 9.500): places are decided on the unrounded numbers; the number said is the one as it prints
  const raw = (x) => { const v = row[4](x, mode === "tot"); return v == null || !Number.isFinite(v) ? null : v; };
  if (stat.startsWith("opp") && stat !== "opppts" && Object.values(T).some((x) => x.oppKnown !== x.gp)) return null;   // an opponent's box not on file
  const mine = raw(T[team]);
  if (mine == null) return null;
  const same = (v) => Math.abs(v - mine) < 1e-9;
  const others = Object.entries(T).filter(([t, x]) => t !== team && x.gp > 0).map(([t, x]) => ({ team: t, raw: raw(x) })).filter((x) => x.raw != null).map((x) => ({ team: x.team, value: shown(mode, x.raw), raw: x.raw }));
  const better = (v) => !same(v) && (row[3] === "low" ? v < mine : v > mine);
  const ahead = others.filter((x) => better(x.raw)).sort((a, b) => (row[3] === "low" ? a.raw - b.raw : b.raw - a.raw)).map(({ team: t, value, raw: rv }) => ({ team: t, value, raw: rv }));
  return { rank: ahead.length + 1, shared: 1 + others.filter((x) => same(x.raw)).length, value: shown(mode, mine), raw: mine, ahead, level: others.filter((x) => same(x.raw)).map((x) => x.team), label: row[5] };
}
/**
 * 0.333.7 (the 12/14/26 review, finding 7; his rulings of 12/4: "we have the more accurate data … display the correct
 * information", "we can override if we know we are right"). Counts a notes sentence gives that the box scores hold:
 *
 * teamCountClaim: a team's games with N+ of a stat this season, worded as a count or as "the Nth time", with the place it
 *   is given in the league if any: "their 16th game with 25+ assists this season, which ties for second in the NBA",
 *   "pulled down 50+ rebounds for the sixth time this season", "their 15th time securing 40+ rebounds, tying for second".
 *   -> { said, stat, min, place: { said, tied } | null } or null. teamCount: the count now and its place among the teams.
 * shyClaim: "Is 7 rebounds shy of 750 for his career" -> { need, stat, target }.
 * lastNClaim: "Averaging 15.6 points (…) and 6.1 assists in 27.9 minutes in last 15 games" -> { n, stats: [{ stat, said }] }.
 */
const T_STATS = [["ast", "assists?"], ["reb", "rebounds?"], ["pts", "points?"], ["stl", "steals?"], ["blk", "blocks?|blocked shots?"], ["fg3m", "3-pointers?|three-pointers?|threes|3FGM|made threes"], ["tov", "turnovers?"]];
const T_RE = T_STATS.map(([, w]) => w).join("|"), tStat = (w) => T_STATS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(w.trim()))?.[0] || null;
const TC_NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
export function teamCountClaim(text) {
  const t = plain(text);
  if (/\b(?:franchise|team|club|NBA|league) history\b|\ball-time\b|\bsince (?:19|20)\d\d\b|\blast season\b|\bcareer\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarter|half)\b|\bat home\b|\bon the road\b|\b(?:straight|consecutive|in a row)\b/i.test(t) || PC_MONTH.test(t) || /\bthis month\b/i.test(t)) return null;   // 0.370.75: a month's count is not the season's
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,3}(?:st|nd|rd|th))`, VERB = "(?:pulled down|grabbed|dished out|handed out|recorded|scored|tallied|registered|made|hit|collected|secured|securing|recording|scoring|grabbing|posted|posting|forced|forcing|committed)";
  let said = null, min = null, stat = null, m;
  if ((m = t.match(new RegExp(`\\b(?:their|its) ${ORD} game (?:with|of|scoring|recording) (\\d{1,3})\\+ (${T_RE})\\b`, "i")))) { said = ordNum(m[1]); min = +m[2]; stat = tStat(m[3]); }
  else if ((m = t.match(new RegExp(`\\b${VERB} (\\d{1,3})\\+ (${T_RE}) for the ${ORD} time\\b`, "i")))) { min = +m[1]; stat = tStat(m[2]); said = ordNum(m[3]); }
  else if ((m = t.match(new RegExp(`\\b(?:their|its) ${ORD} time ${VERB} (\\d{1,3})\\+ (${T_RE})\\b`, "i")))) { said = ordNum(m[1]); min = +m[2]; stat = tStat(m[3]); }
  // 0.370.66 (the 12/21 audit, finding 10: "Minnesota notched their 15th 15+ made threes game this season …, tied for
  // third-most such games in the NBA this season", when four teams have more): the mark ahead of the word "game"
  else if ((m = t.match(new RegExp(`\\b(?:their|its) ${ORD} (\\d{1,3})\\+ (?:made )?(${T_RE}) game\\b`, "i")))) { said = ordNum(m[1]); min = +m[2]; stat = tStat(m[3]); }
  // 0.333.8: points allowed ("the eighth time Phoenix has allowed under 100 points this season")
  // 0.370.5 (the 12/17 review, finding 3: "Denver has forced 15+ opponent turnovers in 14 games this season" at 15): the
  // count given as a number of games
  if (!said && (m = t.match(new RegExp(`\\b${VERB} (\\d{1,3})\\+ (?:opponent |opponents' )?(${T_RE}) in (\\d{1,2}|${Object.keys(TC_NUM).join("|")}) (?:of (?:their|its) )?games(?: so far)? this season\\b`, "i")))) { min = +m[1]; stat = tStat(m[2]); said = /^\d/.test(m[3]) ? +m[3] : TC_NUM[m[3].toLowerCase()]; }
  // turnovers a team forces are its opponents' ("forced 20+ turnovers for the fifth time" was read as its own)
  if (m && stat === "tov" && /\bforc(?:ed|ing)\b|\bopponents?'? turnovers\b/i.test(m[0])) stat = "otov";
  if (!said && (m = t.match(new RegExp(`\\bthe ${ORD} time (?:[A-Z][\\w.' ]{2,30}? )?(?:has |have )?(?:allowed|held (?:an opponent|opponents|a team|teams) (?:to|under)|given up) (under|fewer than|less than|\\d{2,3}\\+|at least \\d{2,3}) ?(\\d{2,3})? points\\b`, "i")))) {
    const under = /under|fewer|less/i.test(m[2]), n0 = under ? +m[3] : +String(m[2]).replace(/\D/g, "");
    if (n0 > 0) return { said: ordNum(m[1]), stat: "opp", min: n0, under, place: null };
  }
  if (!said || !stat || !(min > 0)) return null;
  // the place is the one given after the count, in its own sentence ("… is tied for the 13th longest streak … This marks
  // their 15th time securing 40+ rebounds, tying for second in the NBA": the 13th is another claim's)
  const rest = t.slice(m.index + m[0].length).split(/\.\s+(?=[A-Z])/)[0];
  const p = rest.match(new RegExp(`\\b(tie[sd]?|tying)(?: for)?(?: the)? ${ORD}(?:[- ]most)?(?: in the (?:NBA|league))?\\b|\\b(?:ranks?|is|are) ${ORD}(?:[- ]most)? in the (?:NBA|league)\\b|\\b(tie[sd]?|tying) for the most\\b|\\bthe most in the (?:NBA|league)\\b`, "i"));
  const place = !p || !/\b(?:NBA|league)\b/.test(rest) ? null : p[2] ? { said: ordNum(p[2]), tied: true } : p[3] ? { said: ordNum(p[3]), tied: false } : { said: 1, tied: !!p[4] };
  return { said, stat, min, place };
}
/** -> { have, rank, shared } : the team's games with `min`+ of `stat`, and where that count sits among the teams'. */
/**
 * 0.363.0 (the 12/16 home page review, finding 7: Devin Booker's "nine 30+ point games, the tied-fifth-most in the NBA this
 * season" when he is tied for 4th; Ausar Thompson's "seven games so far this season with at least two steals and one block,
 * tied for the third-most games in the league" when he is tied for 4th; neither got a note): a player's count of games this
 * season at one or two marks, with the place the sentence gives it in the league.
 *   "has nine 30+ point games", "has logged seven games so far this season with at least two steals and one block"
 *   0.370.4 (the 12/17 review, finding 3): and with no verb after "has": "has nine games this season with 30+ points"
 * -> { said, tests: [{ stat, min }], place: { said, tied } | null } or null. Only this season's whole count: not a career, a
 * stretch, a venue, a role or a result.
 */
const PC_NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const PC_N = `(\\d{1,2}|${Object.keys(PC_NUM).filter((w) => w.length > 2).join("|")})`, pcNum = (w) => (/^\d/.test(w) ? +w : PC_NUM[String(w).toLowerCase()] || null);
const PC_STAT = [["pts", "points?"], ["reb", "rebounds?"], ["ast", "assists?"], ["stl", "steals?"], ["blk", "blocks?|blocked shots?"], ["fg3m", "3-pointers?|three-pointers?|threes|made threes"]];
const PC_RE = PC_STAT.map(([, w]) => w).join("|"), pcStat = (w) => PC_STAT.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(String(w).trim()))?.[0] || null;
/**
 * 0.370.75 (the 12/21/26 review, finding 1: Phoenix's "Has six 30+ point games in December, most in the NBA, and 12 30+ point
 * games on the season, fourth most in the NBA" got "the box scores have 12 games … this season, not 6"; both numbers were
 * right; its rule: "A count qualified by a month is checked against that month"): every such count in the sentence, each
 * with the month and the place said of it. -> [{ said, tests, place, month (1-12) | null }]. A count with no month and no
 * "this season" of its own, in a sentence that names a month, is left alone. "This month" is not read: which one depends
 * on the day the notes were written.
 */
const PC_MONTH = /\b(?:in|during)\s+(?:the month of\s+)?(October|November|December|January|February|March|April)\b(?!\s+(?:of\b|\d))/i;
const PC_SEASON = /\bthis season\b|\bso far\b|\bon the (?:season|year)\b/i;
const PC_ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
export function playerCountClaims(text) {
  const t = plain(text).replace(/[’]/g, "'"), hasMonth = PC_MONTH.test(t) || /\bthis month\b/i.test(t);
  if (!(PC_SEASON.test(t) || hasMonth) || /\bcareer\b|\blast season\b|\bsince\b|\b(?:last|past|previous|first) \w+ (?:games|contests)\b|\bstraight\b|\bconsecutive\b|\bin a row\b|\bat home\b|\bon the road\b|\boff the bench\b|\bas a (?:starter|reserve)\b|\bin (?:wins|losses)\b|\bquarters?\b|\bhal(?:f|ves)\b/i.test(t)) return [];
  const hits = [];
  // "has nine 30+ point games", and after a first count "and 12 30+ point games"
  for (const m of t.matchAll(new RegExp(`\\b(has|had|have|with|owns|recorded|posted|logged|tallied|and|plus)\\s+${PC_N}\\s+(\\d{1,2})\\+?[- ]?(point|rebound|assist|steal|block)s?\\s+games\\b`, "gi"))) {
    if (/^(?:and|plus)$/i.test(m[1]) && !hits.length) continue;
    hits.push({ at: m.index, said: pcNum(m[2]), tests: [{ stat: pcStat(`${m[4]}s`), min: +m[3] }] });
  }
  if (!hits.length) {
    const m = t.match(new RegExp(`\\b(?:has|have)\\s+(?:now\\s+)?(?:(?:logged|recorded|posted|had|tallied|registered|notched)\\s+)?${PC_N}\\s+games\\b([^.;]{0,40}?)\\bwith\\s+(?:at least\\s+)?${PC_N}(?:\\+|-plus)?\\s+(${PC_RE})(?:\\s+and\\s+(?:at least\\s+)?${PC_N}(?:\\+|-plus)?\\s+(${PC_RE}))?`, "i"));
    if (m) hits.push({ at: m.index, said: pcNum(m[1]), tests: [{ stat: pcStat(m[4]), min: pcNum(m[3]) }, ...(m[5] ? [{ stat: pcStat(m[6]), min: pcNum(m[5]) }] : [])] });
  }
  const out = [];
  hits.forEach((h, i) => {
    if (!h.said || h.tests.some((x) => !x.stat || !(x.min >= 1))) return;
    // what is said of a count stands between it and the next one; the first count has the words before it too
    const seg = t.slice(i ? h.at : 0, i + 1 < hits.length ? hits[i + 1].at : t.length);
    const mon = seg.match(PC_MONTH), month = mon ? MONTHS.findIndex((x) => x.toLowerCase() === mon[1].toLowerCase()) + 1 : null;
    if (!month && (/\bthis month\b/i.test(seg) || (hasMonth && !PC_SEASON.test(seg)))) return;
    const p = seg.match(/\b(tied[- ]for[- ](?:the[- ])?|tied[- ]|tying for (?:the )?)?(?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,2}(?:st|nd|rd|th))[- ]most\b[^.;]{0,30}\bin the (?:NBA|league)\b/i) || seg.match(/\b(tied for |tying for )?the (most)\b[^.;]{0,30}\bin the (?:NBA|league)\b/i)
      || seg.match(/,\s*(tied[- ](?:for )?)?(most)\b[^.;]{0,30}\bin the (?:NBA|league)\b/i);   // "in December, most in the NBA", "tied-most in the NBA"
    out.push({ said: h.said, tests: h.tests, place: p ? { said: p[2].toLowerCase() === "most" ? 1 : PC_ORD[p[2].toLowerCase()] || parseInt(p[2], 10), tied: !!p[1] } : null, month });
  });
  return out;
}
/** The sentence's count for the season, as before 0.370.75: { said, tests, place } or null. */
export function playerCountClaim(text) {
  const c = playerCountClaims(text).find((x) => !x.month);
  return c ? { said: c.said, tests: c.tests, place: c.place } : null;
}
/** His games this season (or in one month of it) at those marks, and where that count stands among every player's. -> { have, rank, shared, ahead: [{ name, n }] } or null. */
export function playerCount(league, id, tests, month = null) {
  const T = league?.teams || {}, by = {}, names = {}, ym = month ? monthOf(league, month) : null;
  if (month && !ym) return null;
  for (const x of Object.values(T)) for (const r of x.rows || []) if (!ym || String(r.d).slice(0, 7) === ym) for (const p of r.pl || []) { if (p.id == null) return null; names[p.id] = p.name; if (tests.every((c) => (p[c.stat] || 0) >= c.min)) by[p.id] = (by[p.id] || 0) + 1; }
  if (!Object.keys(names).length || !(String(id) in names)) return null;
  const have = by[String(id)] || 0, others = Object.entries(by).filter(([k]) => k !== String(id));
  const ahead = others.filter(([, n]) => n > have).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ name: names[k], n }));
  return { have, rank: ahead.length + 1, shared: 1 + others.filter(([, n]) => n === have).length, ahead };
}
/**
 * 0.364.0 (the 12/16 home page review, finding 7: Houston's "Averaging 107.0 ppg over the past 2 games after averaging 122.1 the
 * 11 games prior", when 122.1 is the 12 games before and the 11 before average 121.8): a team's scoring over its last A games
 * set against the B games before them. -> { a, saidA, b, saidB } or null.
 */
export function teamStretchClaim(text) {
  const m = plain(text).match(/\baveraging (\d{2,3}\.\d) (?:ppg|points(?: per game)?) over the (?:past|last) (\d{1,2}) games,? after averaging (\d{2,3}\.\d)(?: ppg| points(?: per game)?)? (?:in |over )?the (\d{1,2}) games prior\b/i);
  return m ? { a: +m[2], saidA: +m[1], b: +m[4], saidB: +m[3] } : null;
}
/** The team's points a game over its last `a` games and over each count of games before them from b - 2 to b + 2. -> { haveA, before: { n: avg } } or null. */
export function teamStretch(league, team, a, b) {
  const rows = [...(league?.teams?.[team]?.rows || [])].sort((x, y) => String(x.d).localeCompare(String(y.d)));
  if (rows.length < a + b - 2 || a < 1) return null;
  const avg = (rs) => Math.round((10 * rs.reduce((n, r) => n + (r.pts || 0), 0)) / rs.length) / 10, last = rows.slice(-a), rest = rows.slice(0, -a), before = {};
  for (let n = Math.max(1, b - 2); n <= b + 2; n++) if (rest.length >= n) before[n] = avg(rest.slice(-n));
  return { haveA: avg(last), before };
}
export function teamCount(league, team, stat, min, under = false) {
  const T = league?.teams || {}, of = (x) => (x?.rows || []).filter((r) => r[stat] != null && (under ? r[stat] < min : (r[stat] || 0) >= min)).length;
  if (!T[team]?.rows) return null;
  // 0.370.5: turnovers are counted only when every game on file has the team's total (a players' sum is low, and a low count
  // would call a right line another season's)
  if ((stat === "tov" || stat === "otov") && Object.values(T).some((x) => (x.rows || []).some((r) => !r.tt))) return null;
  const have = of(T[team]), each = Object.entries(T).filter(([t]) => t !== team).map(([t, x]) => ({ team: t, n: of(x) })), others = each.map((x) => x.n);
  // 0.370.66: who is ahead, for the note
  return { have, rank: 1 + others.filter((n) => n > have).length, shared: 1 + others.filter((n) => n === have).length, ahead: each.filter((x) => x.n > have).sort((a, b) => b.n - a.n || a.team.localeCompare(b.team)) };
}
/**
 * 0.333.8 (the 12/14/26 review, finding 1: "The Wizards are one of three teams this season to have three players record a
 * double-double in a game" when nine teams had; his ruling 1 of 12/4). A club of teams whose condition the box scores hold:
 *   "one of N teams this season to have K players record a double-double (score 20+ points) in a game"
 *   "one of N teams who have recorded K steals in all their games this season"
 * -> { said, test(row), every } (every: the condition holds in all of a team's games, else in one at least) or null.
 * teamClub: the teams that meet it and, for one team, the first game that does.
 */
export function teamClubClaim(text) {
  const t = plain(text);
  if (!/\bthis season\b/i.test(t) || /\b(?:NBA|league|franchise|team) history\b|\bsince (?:19|20)\d\d\b|\b(?:East|West)(?:ern)?\b|\bconference\b/i.test(t)) return null;
  const N = "(\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)", n = (w) => num(w);
  const head = t.match(new RegExp(`\\bone of (?:only |just )?${N} teams\\b`, "i"));
  if (!head) return null;
  const rest = t.slice(head.index);
  let m = rest.match(new RegExp(`\\bto have ${N} (?:different )?players (?:record|post|notch|tally|register|with|score|scoring|recording|grab|dish) (?:an? )?(double-double|triple-double|(\\d{1,2})\\+ (points|rebounds|assists))s? in (?:a|one|the same|a single) game\\b`, "i"));
  if (m) {
    const k = n(m[1]), dd = /double-double/i.test(m[2]) ? 2 : /triple/i.test(m[2]) ? 3 : 0, key = m[4] ? { points: "pts", rebounds: "reb", assists: "ast" }[m[4].toLowerCase()] : null, min = m[3] ? +m[3] : 0;
    return k ? { said: n(head[1]), every: false, what: `a game with ${k} players at ${dd ? (dd === 2 ? "a double-double" : "a triple-double") : `${min}+ ${m[4].toLowerCase()}`}`, test: (r) => (r.pl || []).filter((p) => (dd ? p.n >= dd : p[key] >= min)).length >= k } : null;
  }
  m = rest.match(new RegExp(`\\b(?:who|that|to) have (?:recorded|had|tallied|registered|scored|made|grabbed|forced) (?:at least )?${N}\\+? (${T_RE}) in (?:all|each of|every one of) (?:of )?their games\\b`, "i"));
  if (m) { const min = n(m[1]), stat = tStat(m[2]); return stat && min ? { said: n(head[1]), every: true, what: `${min}+ ${m[2].toLowerCase()} in every game`, test: (r) => (r[stat] || 0) >= min } : null; }
  return null;
}
export function teamClub(league, team, claim) {
  const T = league?.teams || {};
  if (!claim || !T[team]?.rows) return null;
  const meets = (x) => { const rs = x.rows || []; return rs.length > 0 && (claim.every ? rs.every(claim.test) : rs.some(claim.test)); };
  const teams = Object.keys(T).filter((t) => meets(T[t])).sort();
  const first = claim.every ? null : [...T[team].rows].sort((a, b) => String(a.d).localeCompare(String(b.d))).find(claim.test)?.d || null;
  return { have: teams.length, teams, mine: teams.includes(team), first };
}
/** The players at every one of a club's per-game marks this season ({ stat, min } as the notes print them), with the NBA's share of games. */
export function playerClub(league, thresholds, share = PER_GAME_SHARE) {
  const P = league?.players || {}, G = league?.games || {};
  if (!thresholds?.length || thresholds.some((t) => !["pts", "reb", "ast", "stl", "blk", "fg3m", "stocks"].includes(t.stat))) return null;
  const tot = (p, s) => (s === "stocks" ? (p.stl || 0) + (p.blk || 0) : p[s] || 0);   // 0.370.47: steals plus blocks
  return Object.values(P).filter((p) => p.gp > 0 && G[p.team] > 0 && p.gp >= share * G[p.team] && thresholds.every((t) => Math.round((10 * tot(p, t.stat)) / p.gp) / 10 >= t.min)).map((p) => p.name).sort();
}
export function shyClaim(text) {
  const t = plain(text);
  if (!/\bcareer\b/i.test(t) || /\bthis season\b|\bas an? [A-Z]|\bwith the [A-Z]|\bplayoff/i.test(t)) return null;
  const m = t.match(new RegExp(`\\b(?:is|sits|stands|needs?) (?:just |only )?(\\d{1,3}) (${STAT_RE}) (?:shy of|short of|away from|from) (\\d{1,2},?\\d{3}|\\d{3})\\b`, "i"));
  const stat = m && statOf(m[2]);
  return stat ? { need: +m[1], stat, target: num(m[3]) } : null;
}
/**
 * 0.338.0 (the 12/15/26 review, finding 5: "racking up a total of 18 STL over that stretch (2.25 SPG over his last 8 games)"
 * at 16 and 2.0): a total over his last N games ("a total of 18 STL", "combined for 61 points") and an average written as a
 * per-game abbreviation ("2.25 SPG"), as well as "averaging 21.4 points". { n, stats: [{ stat, said, word, kind: "avg" | "tot", dp }] }
 */
const LAST_ABBR = { pts: "pts", ppg: "pts", reb: "reb", rpg: "reb", ast: "ast", apg: "ast", stl: "stl", spg: "stl", blk: "blk", bpg: "blk", "3pm": "fg3m", points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk", threes: "fg3m", "3-pointers": "fg3m" };
const LAST_WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes" };
const LAST_WINDOW = /\b(?:in|over|across|during|through) (?:his |her |the )?(last|past|first|previous|opening) (\d{1,2}|three|four|five|six|seven|eight|nine|ten) (?:games|contests|outings|starts|appearances)\b/gi;
const LAST_NUMW = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function lastNClaim(text) {
  const t = plain(text), m0 = t.match(/\b(?:in|over|across) (?:his |her |the )?(?:last|past) (\d{1,2}|three|four|five|six|seven|eight|nine|ten) games\b/i);
  const m = m0 && Object.assign(m0, { 1: String(LAST_NUMW[m0[1].toLowerCase()] ?? m0[1]) });
  if (!m || +m[1] < 3 || /\blast season\b|\bteam\b|\boff the bench\b|\bas a starter\b|\bstarts\b/i.test(t)) return null;
  // 0.370.4 (the 12/17 home page review, finding 3: Dallas's "Gafford has recorded 12 steals in his last four games, the most
  // steals in a four-game span in his career" at 10): a count that stands right before the stretch ("12 steals in his last
  // four games"), with the games written as a word. What the sentence then says of his career is another claim, so "career"
  // after the stretch no longer stops the reading; "career" before it still does (a career number over a stretch).
  const direct = t.slice(0, m.index).match(/(?<![\d.+-])(\d{1,3}) (points|rebounds|assists|steals|blocks|threes|3-pointers)\s*$/i);
  if (/\bcareer\b/i.test(direct ? t.slice(0, m.index) : t)) return null;
  // 0.362.0 (the 12/16 home page review, finding 5: Utah's trio "combining to average 50.7 points" over the last 10 games got
  // "over his last 10 games the box scores have 20.8 points", Keyonte George's own): several players' number together is
  // not one player's. A trio, duo or pair, and an average they "combine" for, are left alone.
  if (/\b(?:trio|duo|tandem|pair|backcourt|frontcourt)\b/i.test(t) || (/\baverag/i.test(t) && /\bcombin(?:e|es|ed|ing)\b|\btogether\b/i.test(t))) return null;
  if (!/\baverag/i.test(t)) {
    const stats = [];
    for (const x of t.matchAll(/\b(?:a total of|total(?:ing|ling)|combined for|rack(?:ing|ed) up|tall(?:ying|ied)) (\d{1,3}) (points|rebounds|assists|steals|blocks|threes|3-pointers|PTS|REB|AST|STL|BLK|3PM)\b/gi)) stats.push({ stat: LAST_ABBR[x[2].toLowerCase()], said: +x[1], kind: "tot", dp: 0 });
    for (const x of t.matchAll(/(?<![\d.])(\d{1,2}\.\d{1,2}) (PPG|RPG|APG|SPG|BPG)\b/g)) stats.push({ stat: LAST_ABBR[x[2].toLowerCase()], said: +x[1], kind: "avg", dp: x[1].split(".")[1].length });
    if (direct && !/\b(?:each|all|every) of\s*$/i.test(t.slice(0, direct.index)) && !stats.some((x) => x.kind === "tot" && x.stat === LAST_ABBR[direct[2].toLowerCase()])) stats.push({ stat: LAST_ABBR[direct[2].toLowerCase()], said: +direct[1], kind: "tot", dp: 0 });
    for (const s of stats) s.word = LAST_WORD[s.stat];
    // 0.370.51 (the 12/20 review, finding 2: Cleveland's "a steal in 10 of his last 11 games, racking up a total of 22 STL over
    // that stretch (2.00 SPG over his last 10 games)" got "over his last 10 games the box scores have 21 steals (2.10 a
    // game), not 22 (2.00)": the 22 is his last 11, and right; its rule: "when a sentence gives two windows, check each
    // number against its own window"): a total said "over that stretch" after "N of his last M games" is over those M
    // games; an average keeps the window it is printed with, and carries M as the other window it may be (`alt`).
    const wideM = t.match(/\bin (?:\d{1,2}|three|four|five|six|seven|eight|nine|ten) of (?:his |her |the )?(?:last|past) (\d{1,2}) games\b/i), wide = wideM ? +wideM[1] : null;
    if (wide && wide !== +m[1] && wideM.index < m.index) {
      const span = /^\s*(?:over|in|during|across) (?:that|this) (?:stretch|span|run|time)\b/i;
      let moved = false;
      for (const x of t.matchAll(/\b(?:a total of|total(?:ing|ling)|combined for|rack(?:ing|ed) up|tall(?:ying|ied)) (?:a total of )?(\d{1,3}) (points|rebounds|assists|steals|blocks|threes|3-pointers|PTS|REB|AST|STL|BLK|3PM)\b/gi)) {
        if (x.index < wideM.index || !span.test(t.slice(x.index + x[0].length))) continue;
        const st = stats.find((y) => y.kind === "tot" && y.stat === LAST_ABBR[x[2].toLowerCase()] && y.said === +x[1]);
        if (st) { st.n = wide; moved = true; }
      }
      if (moved) for (const st of stats) if (st.kind === "avg" && stats.some((y) => y.kind === "tot" && y.stat === st.stat && y.n === wide)) st.alt = wide;
    }
    return stats.length ? { n: +m[1], stats, abbr: true } : null;
  }
  // 0.370.75 (the 12/21/26 review, finding 1: Memphis's "Coward has averaged 27.6 points in his last five games after averaging
  // 15.6 points in his first 24 contests" got "over his last 5 games the box scores have 27.6 points and 27.6 points"; its
  // rule: "'His first N' is the season's first N games, not a last-N window"; the same shape in Milwaukee's 12/6 notes,
  // "16.6 points per game over his last nine contests compared to his 13.3 points per game overall this season"): an average
  // is over the last N games only when it is said of them. One in a comparison ("after averaging", "compared to", "up
  // from"), or printed with another window ("in his first 24 contests"), is left out.
  const spans = [...t.matchAll(/\b(?:after averaging|compared (?:to|with)|up from|down from|versus)\b/gi)].map((x) => { const e = t.slice(x.index).search(/;|\.(?!\d)|,\s+(?!\d|and\s+\d)/); return [x.index, e < 0 ? t.length : x.index + e]; });
  const spanAt = (i) => spans.findIndex(([a, b]) => i >= a && i < b), home = spanAt(m.index);
  const windows = [...t.matchAll(LAST_WINDOW)].map((x) => ({ at: x.index, last: /^(?:last|past)$/i.test(x[1]) && (LAST_NUMW[x[2].toLowerCase()] ?? +x[2]) === +m[1] }));
  const isLastN = (i) => { const near = windows.filter((w) => spanAt(w.at) === home), after = near.find((w) => w.at > i) || near[near.length - 1]; return spanAt(i) === home && (!after || after.last); };
  const stats = [...t.matchAll(/(?<![\d.])(\d{1,2}\.\d) (points|rebounds|assists|steals|blocks)\b(?! per 36| per 100)/gi)].filter((x) => isLastN(x.index)).map((x) => ({ stat: { points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk" }[x[2].toLowerCase()], said: +x[1], word: x[2].toLowerCase() }));
  return stats.length ? { n: +m[1], stats } : null;
}
/**
 * 0.338.0 (the 12/14/26 review, finding 4: "DeRozan has 26,914 career points and is 32 points away from tying Hakeem Olajuwon
 * (26,946)" at 26,923; "Murray has 633 career steals" at 637): a career total, and the distance to a name with his total in
 * parentheses. -> { said, stat, away: { n, how: "tie" | "pass", name, target } | null, franchise } or null. Not a part of a
 * career (this season, with a team, the playoffs, against a team, a role).
 */
export function careerTotalClaim(text) {
  const t = plain(text);
  if (/\bthis (?:season|year|campaign)\b|\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b|\bin a [A-Z][a-z]+ uniform\b|\bsince\b|\bpostseason\b|\bplayoffs?\b|\bagainst\b|\bvs\.?\s|\bat home\b|\bon the road\b|\boff the bench\b|\bas a (?:starter|reserve)\b|\bin (?:his|her) (?:last|first)\b/i.test(t)) return null;
  const m = t.match(new RegExp(`\\b(?:has|have|now has|now owns|owns|with|at|totals?)\\s+(\\d{1,2},\\d{3}|\\d{3,5})\\s+career\\s+(?:regular[- ]season\\s+)?(${STAT_RE})\\b`, "i"));
  const stat = m && statOf(m[2]);
  if (!stat) return null;
  const a = t.match(new RegExp(`\\b(\\d{1,4})\\s+(?:(?:${STAT_RE})\\s+)?(?:away from|shy of|short of)\\s+(tying|passing|surpassing|catching|overtaking)\\s+([^(.;]{2,40}?)\\s*\\((\\d{1,2},\\d{3}|\\d{3,5})\\)`, "i"));
  const away = a ? { n: +a[1], how: /^tying$/i.test(a[2]) ? "tie" : "pass", name: a[3].trim(), target: num(a[4]) } : null;
  return { said: num(m[1]), stat, away, franchise: /\b(?:franchise|team|club) history\b|\b(?:franchise|team|club)['’]s\b|\b[A-Z][a-z]+ (?:history|annals)\b/.test(t) && !/\b(?:NBA|league) history\b/.test(t) };
}
/**
 * 0.338.0 (the 12/15/26 review, finding 6: "the 5th-highest 3FG% in the NBA this season of any player with at least 50 3FGA and
 * 10 games played" with Grant now ahead): a percentage place with the floor the sentence prints. -> [{ said, tied, stat, mode,
 * lead, floor: { att, gp } }]
 */
const PCT_WORD = [["fg3pct", /^(?:3FG%|3PT%|3P%|3-point(?:er)? percentage|three-point percentage)$/i, "fg3a"], ["ftpct", /^(?:FT%|free[- ]throw percentage)$/i, "fta"], ["fgpct", /^(?:FG%|field[- ]goal percentage)$/i, "fga"]];
export function pctFloorClaims(text) {
  const t = plain(text), ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`, out = [];
  const re = new RegExp(`\\b(tied for |T-)?(?:the )?${ORD}[- ](?:highest|best) (3FG%|3PT%|3P%|3-point(?:er)? percentage|three-point percentage|FT%|free[- ]throw percentage|FG%|field[- ]goal percentage)(?=[\\s,.;])[^.;]*?\\bat least (\\d{1,4}) (3FGA|3PA|3-point attempts|three-point attempts|FTA|free[- ]throw attempts|FGA|field[- ]goal attempts)(?:,? and (?:at least )?(\\d{1,3}) games(?: played)?)?`, "gi");
  for (const m of t.matchAll(re)) {
    const row = PCT_WORD.find(([, w]) => w.test(m[3]));
    if (!row || !new RegExp(`^${row[2] === "fg3a" ? "(?:3FGA|3PA|3-point attempts|three-point attempts)" : row[2] === "fta" ? "(?:FTA|free[- ]throw attempts)" : "(?:FGA|field[- ]goal attempts)"}$`, "i").test(m[5])) continue;
    out.push({ said: ordNum(m[2]), tied: !!m[1], stat: row[0], mode: "pct", lead: true, floor: { att: +m[4], gp: m[6] ? +m[6] : 0, attKey: row[2] } });
  }
  // 0.363.0 (the 12/16 review, finding 7: Kyshawn George "Ranks sixth in the league in three-point percentage (.401) among
  // players with at least 160 attempts this season", 7th once Jamal Murray had 160, got no note): the place first, then the
  // percentage, then the floor ("among players with at least N attempts")
  const re2 = new RegExp(`\\b(?:ranks?|ranked|ranking|is|sits)\\s+(tied for |T-)?${ORD} in the (?:league|NBA) in (3FG%|3PT%|3P%|3-point(?:er)? percentage|three-point percentage|FT%|free[- ]throw percentage|FG%|field[- ]goal percentage)(?:\\s*\\([^)]*\\))?\\s+among (?:all )?(?:NBA )?players with at least (\\d{1,4}) (?:3FGA|3PA|(?:3-point |three-point |free[- ]throw |field[- ]goal )?attempts|FTA|FGA)\\b`, "gi");
  for (const m of t.matchAll(re2)) {
    const row = PCT_WORD.find(([, w]) => w.test(m[3]));
    if (row && !out.some((x) => x.stat === row[0])) out.push({ said: ordNum(m[2]), tied: !!m[1], stat: row[0], mode: "pct", lead: true, floor: { att: +m[4], gp: 0, attKey: row[2] } });
  }
  return out;
}
/** A player's place in a percentage among players at a floor of attempts and games (0.338.0). */
export function pctRankAt(league, id, stat, floor) {
  const row = RANK_PLAYER.find((r) => r[0] === stat), P = league?.players || {}, me = P[String(id)];
  if (!row || !me || !floor) return null;
  const on = (p) => (p[floor.attKey] || 0) >= floor.att && (p.gp || 0) >= (floor.gp || 0) && row[4](p) != null;
  if (!on(me)) return null;
  const mine = row[4](me), same = (v) => Math.abs(v - mine) < 1e-9;   // 0.370.163: unrounded, as teamRank
  const others = Object.entries(P).filter(([x, p]) => x !== String(id) && on(p)).map(([, p]) => ({ name: p.name, raw: row[4](p) }));
  const ahead = others.filter((x) => x.raw > mine && !same(x.raw)).sort((a, b) => b.raw - a.raw).map((x) => ({ name: x.name, value: shown("pct", x.raw), raw: x.raw }));
  return { rank: ahead.length + 1, shared: 1 + others.filter((x) => same(x.raw)).length, value: shown("pct", mine), raw: mine, ahead, level: others.filter((x) => same(x.raw)).map((x) => x.name), label: row[5] };
}
/**
 * 0.340.0 (the 12/15/26 review, finding 11: "Denver is 16-2 all-time when Murray tallied that many threes or more", the number
 * in a sentence not shown; the user, 12/15: "Provide the number if we can find and calculate"): a team's record when he
 * reaches a number the sentence doesn't print. -> { w, l, stat, word } or null.
 */
export function thatManyClaim(text) {
  const t = plain(text), m = t.match(/\b(\d{1,3})-(\d{1,3})\b[^.;]{0,40}?\bwhen (?:he|[A-Z][\w'.-]+(?: [A-Z][\w'.-]+)?) (?:has |had |)(?:tallied|made|hit|knocked down|scored|recorded|posted|grabbed|dished|records|makes|hits|scores|posts|tallies|grabs|dishes|has|had) (?:that many|as many) (threes|3-pointers|three-pointers|points|rebounds|assists|steals|blocks)(?: or more)?\b/i);
  if (!m) return null;
  const stat = { threes: "fg3m", "3-pointers": "fg3m", "three-pointers": "fg3m", points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk" }[m[3].toLowerCase()];
  return stat ? { w: +m[1], l: +m[2], stat, word: m[3].toLowerCase() } : null;
}
/** The one threshold N at which his games with N or more of the stat give that record (every game's result on file), or null. */
export function solveThatMany(claim, games) {
  if (!claim || !games?.length || games.some((g) => g.win == null || g.v(claim.stat) == null)) return null;
  const hits = [];
  for (let n = 1; n <= 80; n++) { const s = games.filter((g) => g.v(claim.stat) >= n), w = s.filter((g) => g.win).length; if (w === claim.w && s.length - w === claim.l) hits.push(n); if (!s.length) break; }
  return hits.length === 1 ? { n: hits[0] } : null;
}
/** A player's place in a percentage, among players at the NBA's floor of makes for his team's games so far. Null when he is under it. */
export function pctRank(league, id, stat) {
  const row = RANK_PLAYER.find((r) => r[0] === stat), P = league?.players || {}, G = league?.games || {}, me = P[String(id)];
  if (!row || !me) return null;
  const on = (p) => G[p.team] > 0 && (p[row[6]] || 0) >= (PCT_FLOOR[stat] / 82) * G[p.team] && row[4](p) != null;
  if (!on(me)) return null;
  const mine = row[4](me), same = (v) => Math.abs(v - mine) < 1e-9;   // 0.370.163: unrounded, as teamRank
  const others = Object.entries(P).filter(([x, p]) => x !== String(id) && on(p)).map(([, p]) => ({ name: p.name, raw: row[4](p) }));
  const ahead = others.filter((x) => x.raw > mine && !same(x.raw)).sort((a, b) => b.raw - a.raw).map((x) => ({ name: x.name, value: shown("pct", x.raw), raw: x.raw }));
  return { rank: ahead.length + 1, shared: 1 + others.filter((x) => same(x.raw)).length, value: shown("pct", mine), raw: mine, ahead, level: others.filter((x) => same(x.raw)).map((x) => x.name), label: row[5] };
}

/**
 * "Is fifth in the league in blocks with 32", "the sixth-most in the league" (of "70 total offensive rebounds this season"),
 * "leads the NBA in steals": -> { said, stat, total } or null. Totals only: a per-game rank, a percentage, a stretch ("since",
 * "over his last"), or a rank among a group (rookies, guards, the bench) is not one list's total.
 */
export function leagueRankClaim(text) {
  const t = plain(text);
  // 0.285.0 (the 12/7 home page review, finding 9: Charlotte's "Diabate currently leads the league in all major offensive
  // rebounding statistics; total offensive rebounds (90), offensive rebounds per game (5.3) and offensive rebounding
  // percentage (18.4%)" stood unchecked, tagged "Leads NBA", when Sabonis had 90 too): a total the sentence itself calls a
  // total and gives in brackets, in a list a "leads the league" opens, is read even with a per-game number beside it.
  // And `tied` says the sentence itself calls the place shared, so a "leads" that is a tie can be told from "tied for first".
  const tied = /\btied for\b|\btied (?:atop|with)\b|\bshares? the\b|\bco-leads?\b|\bis tied\b/i.test(t);
  if (!/\bsince\b|\bover (?:his|the|their) (?:last|past)\b|\bin (?:November|December|January|February|March|April|October)\b|\bamong (?:all )?(?:NBA )?(?:rookies|guards|forwards|centers|reserves|bench|second-year|sophomores|players under|teenagers)|\bclutch\b|\bfourth quarter|\b4th quarter|\bfirst half|\bsecond half|\boff the bench\b|\bbench\b|\bas of\b/i.test(t)) {
    const lead = t.match(/\bleads? (?:the|all of the|all) (?:league|NBA)\b/i);
    const m0 = lead && t.slice(lead.index).match(new RegExp(`\\btotal (${STAT_RE})\\s*\\((\\d{1,4}(?:,\\d{3})?)\\)`, "i"));
    const s0 = m0 && statOf(m0[1]);
    if (s0) return { said: 1, stat: s0, total: num(m0[2]), tied };
  }
  if (/\bper game\b|\ba game\b|\baverag|\bpercent|%|\brate\b|\bper 36\b|\bper 100\b|\bsince\b|\bover (?:his|the|their) (?:last|past)\b|\bin (?:November|December|January|February|March|April|October)\b|\bamong (?:all )?(?:NBA )?(?:rookies|guards|forwards|centers|reserves|bench|second-year|sophomores|players under|teenagers)|\bclutch\b|\bon drives\b|\bspot[- ]up\b|\bin the paint\b|\bfourth quarter|\b4th quarter|\bfirst half|\bsecond half|\bdeflections\b|\bcontested\b|\bcharges\b|\bscreen assists\b|\boff the bench\b|\bbench\b|\bas of\b/i.test(t)) return null;
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`;
  let m = t.match(new RegExp(`\\b(?:is|ranks?|ranked|sits|stands|currently ranks|currently sits)\\s+(?:tied for\\s+)?${ORD}\\s+in the (?:league|NBA)\\s+in (?:total )?(${STAT_RE})\\b(?:(?:\\s+(?:with|at)\\s+|\\s*\\()(\\d{1,4}(?:,\\d{3})?))?`, "i"));
  if (m) { const s = statOf(m[2]); return s ? { said: ordNum(m[1]), stat: s, total: m[3] ? num(m[3]) : null, tied } : null; }
  m = t.match(new RegExp(`\\b(\\d{1,4}(?:,\\d{3})?)\\s+(?:total\\s+)?(${STAT_RE})\\b[^.;]{0,40}?\\bthe ${ORD}[- ](?:most|highest)(?: total)? in the (?:league|NBA)\\b`, "i"));
  if (m) { const s = statOf(m[2]); return s ? { said: ordNum(m[3]), stat: s, total: num(m[1]), tied } : null; }
  // 0.333.6 (the 12/14/26 review, finding 5: "His 55 made threes rank third in the NBA this season" stood unchecked at 63 and 18th)
  m = t.match(new RegExp(`\\b(\\d{1,4}(?:,\\d{3})?)\\s+(?:total\\s+|made\\s+)?(${STAT_RE})\\b(?:\\s+made)?\\s+(?:ranks?|is|are|stands?)\\s+(?:tied for\\s+)?${ORD}(?:[- ]most)?\\s+in the (?:league|NBA)\\b`, "i"));
  if (m) { const s = statOf(m[2]); return s ? { said: ordNum(m[3]), stat: s, total: num(m[1]), tied } : null; }
  m = t.match(new RegExp(`\\bleads? (?:the|all of the|all) (?:league|NBA)(?: players)? in (?:total )?(${STAT_RE})\\b(?:(?:\\s+(?:with|at)\\s+|\\s*\\()(\\d{1,4}(?:,\\d{3})?))?`, "i"));
  if (m) { const s = statOf(m[1]); return s ? { said: 1, stat: s, total: m[2] ? num(m[2]) : null, tied } : null; }
  return null;
}
/** His place in the league's totals of that stat: { rank, tie, total, ahead: [{ name, total }] } or null without him. */
export function leagueRank(league, id, stat) {
  const P = league?.players || {}, me = P[String(id)];
  if (!me || me[stat] == null) return null;
  const mine = me[stat], others = Object.entries(P).filter(([x, p]) => x !== String(id) && p[stat] != null);
  const ahead = others.filter(([, p]) => p[stat] > mine).sort((a, b) => b[1][stat] - a[1][stat]).map(([, p]) => ({ name: p.name, total: p[stat] }));
  return { rank: ahead.length + 1, tie: others.some(([, p]) => p[stat] === mine), total: mine, ahead, level: others.filter(([, p]) => p[stat] === mine).map(([, p]) => p.name) };
}

/**
 * 0.285.0 (the 12/7 home page review, finding 8: Indiana's notes give Nembhard's 7.5 assists a game as seventh in the NBA
 * on one page and eighth on another, and each line was flagged by the other, "so the reader gets no answer"): his place in
 * a per-game list by our own count. A player is on the list when he has played in PER_GAME_SHARE of his team's games (the
 * NBA's leaders need 58 of 82, which is 70.7%; a few-seconds game is a game). -> { rank, shared, avg, ahead: [{ name, avg }] }
 * or null when he isn't on the list himself or a team's games aren't known.
 */
export const PER_GAME_SHARE = 0.7;
export function perGameRank(league, id, stat, share = PER_GAME_SHARE) {
  const P = league?.players || {}, G = league?.games || {}, me = P[String(id)];
  const on = (p) => !!p && p[stat] != null && p.gp > 0 && G[p.team] > 0 && p.gp >= share * G[p.team];
  if (!on(me)) return null;
  const avg = (p) => p[stat] / p.gp, mine = avg(me), r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const others = Object.entries(P).filter(([x, p]) => x !== String(id) && on(p));
  const ahead = others.filter(([, p]) => avg(p) > mine + 1e-9).sort((a, b) => avg(b[1]) - avg(a[1])).map(([, p]) => ({ name: p.name, avg: r1(avg(p)) }));
  return { rank: ahead.length + 1, shared: 1 + others.filter(([, p]) => Math.abs(avg(p) - mine) <= 1e-9).length, avg: r1(mine), ahead };
}

/**
 * 0.370.4 (the 12/17 home page review, finding 3: Indiana's "Zubac ranks 12th in the NBA with 10.2 rebounds per game" when
 * he was 11th, "Siakam … ranks 19th in the NBA with 22.3 points per game" at 22.1 and 22nd, and Nembhard "eighth in the NBA"
 * in assists on two pages, at 7.2 and at 7.3, when he was 9th; none got a note, because a per-game place was read only
 * when two lines gave two places for one number). A place in the league said beside a per-game number:
 *   "ranks 12th in the NBA with 10.2 rebounds per game", "Ranks eighth in the NBA in assists with 7.2 per game",
 *   "averaging 10.2 rebounds per game, which ranks 12th in the NBA", "leads the NBA with 31.2 points per game"
 * -> { said, tied, stat, avg } or null. This season's whole list only: not a stretch, a month, a group (rookies,
 * guards, a conference), a part of the game or a role.
 */
const PG_STATS = [["pts", "points|scoring|PPG"], ["reb", "rebounds|rebounding|RPG"], ["ast", "assists|APG"], ["stl", "steals|SPG"], ["blk", "blocks|blocked shots|BPG"], ["fg3m", "3-pointers(?: made)?|three-pointers(?: made)?|made threes|threes"]];
const PG_UNIT = "(?:points|rebounds|assists|steals|blocks|PPG|RPG|APG|SPG|BPG)";
const PG_NOT = /\bsince\b|\b(?:over|in|across|during) (?:his|the|their) (?:last|past|previous|first)\b|\bin (?:October|November|December|January|February|March|April)\b|\bthis month\b|\bamong\b|\b(?:East|West)(?:ern)?\b|\bconference\b|\bclutch\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarter|half)|\boff the bench\b|\bbench\b|\bas a (?:starter|reserve)\b|\bat home\b|\bon the road\b|\bin (?:wins|losses)\b|\bper 36\b|\bper 100\b|\blast season\b|\bcareer\b|\bas of\b|\b(?:NBA|league|franchise|team) history\b|\brookies?\b/i;
const PG_RE = PG_STATS.map(([, w]) => w).join("|"), pgStat = (w) => PG_STATS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(String(w).trim()))?.[0] || null;
/**
 * 0.370.66 (the 12/21 audit, finding 10: the Lakers' "Six-time All-Star Dončić leads the NBA in scoring (35.9 PPG), while
 * Reaves ranks 12th with a career-high 24.8 points per game", on the page when Reaves was 10th at 25.9 and a newer line of
 * the same notes said 10th): a second player's place in the same sentence, given without the league's name because the
 * clause before it has it. -> { said, tied, stat, avg, at } (at: where the claim starts, for whose it is) or null.
 */
export function perGamePlaceAfter(text) {
  const t = plain(text);
  if (PG_NOT.test(t.replace(/\bcareer-(?:high|best)\b/gi, ""))) return null;   // "a career-high 24.8 points per game" is still this season's average
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`;
  const m = new RegExp(`\\b(?:while|and|with)\\s+(?:teammate\\s+)?(?:[A-Z][\\w.'-]+\\s+){1,3}(ranks?|ranked|is|sits)\\s+(tied for\\s+)?${ORD}\\s+(?:with|at)\\s+(?:a\\s+)?(?:career-high\\s+|team-high\\s+)?(\\d{1,2}\\.\\d)\\s+(${PG_RE})\\s+(?:per game|a game|per contest)`, "").exec(t);
  if (!m || !/\b(?:NBA|league)\b/.test(t.slice(0, m.index))) return null;
  const k = pgStat(m[5]), said = ordNum(m[3]);
  return k && said ? { said, tied: !!m[2], stat: k, avg: (+m[4]).toFixed(1), at: m.index + m[0].indexOf(m[1]) } : null;
}
/**
 * 0.370.66 (the same finding: Chicago's "Buzelis (17 blocks) ranks tied for second in the NBA in blocks in December (most:
 * Victor Wembanyama - 23)" at 18 and third): a player's total in a named month of this season and the place given for it.
 *   "(17 blocks) ranks tied for second in the NBA in blocks in December", "has 17 blocks in December, tied for second in the NBA",
 *   "leads the NBA in steals in December (31)"
 * -> { month (1-12), stat, total | null, said, tied } or null. Not a per-game number, a group (rookies, a conference) or a role.
 * monthRank: his total in that month from every team's box scores and its place. -> { total, rank, shared, ahead: [{ name, n }], through }
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MT_STATS = [["pts", "points"], ["reb", "rebounds"], ["ast", "assists"], ["stl", "steals"], ["blk", "blocks|blocked shots"], ["fg3m", "3-pointers(?: made)?|three-pointers(?: made)?|made threes|threes"]];
const MT_RE = MT_STATS.map(([, w]) => w).join("|"), mtStat = (w) => MT_STATS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(String(w).trim()))?.[0] || null;
export function monthTotalClaim(text) {
  const t = plain(text);
  if (/\b(?:per game|a game|per contest|PPG|RPG|APG|SPG|BPG|averag\w+)\b|\bamong\b|\brookies?\b|\b(?:East|West)(?:ern)?\b|\bconference\b|\boff the bench\b|\breserves?\b|\bcareer\b|\blast season\b|\bhistory\b|\bsince\b|\bquarters?\b|\bhal(?:f|ves)\b|\bclutch\b|%/i.test(t)) return null;
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`, MON = `(${MONTHS.join("|")})`, NBA = "in the (?:NBA|league)";
  const out = (mon, stat, total, said, tied) => { const k = mtStat(stat), month = MONTHS.findIndex((x) => x.toLowerCase() === String(mon).toLowerCase()) + 1; return k && month && said ? { month, stat: k, total: total == null ? null : +total, said, tied: !!tied } : null; };
  let m = t.match(new RegExp(`\\((\\d{1,3}) (${MT_RE})\\)\\s+(?:ranks?|is|sits)\\s+(tied for\\s+)?${ORD}\\s+${NBA}\\s+in\\s+(?:total\\s+)?(${MT_RE})\\s+in\\s+${MON}`, "i"));
  if (m && mtStat(m[2]) === mtStat(m[5])) return out(m[6], m[5], m[1], ordNum(m[4]), m[3]);
  m = t.match(new RegExp(`\\b(?:ranks?|is|sits)\\s+(tied for\\s+)?${ORD}\\s+${NBA}\\s+in\\s+(?:total\\s+)?(${MT_RE})\\s+in\\s+${MON}(?:\\s+(?:with|\\()\\s*(\\d{1,3})\\b)?`, "i"));
  if (m) return out(m[4], m[3], m[5] ?? null, ordNum(m[2]), m[1]);
  m = t.match(new RegExp(`\\b(?:has|had|with|totaled|recorded|tallied)\\s+(\\d{1,3})\\s+(${MT_RE})\\s+in\\s+${MON},?\\s+(?:which\\s+)?(?:(?:ranks?|is|good for)\\s+)?(tied for\\s+)?(?:the\\s+)?${ORD}(?:[- ]most)?\\s+${NBA}`, "i"));
  if (m) return out(m[3], m[2], m[1], ordNum(m[5]), m[4]);
  m = t.match(new RegExp(`\\b(?:has|had|with|totaled|recorded|tallied)\\s+(\\d{1,3})\\s+(${MT_RE})\\s+in\\s+${MON},?\\s+(tied for\\s+)?the most\\s+${NBA}`, "i"));
  if (m) return out(m[3], m[2], m[1], 1, m[4]);
  m = t.match(new RegExp(`\\bleads? (?:the|all of the) (?:NBA|league)\\s+in\\s+(?:total\\s+)?(${MT_RE})\\s+in\\s+${MON}(?:\\s+(?:with|\\()\\s*(\\d{1,3})\\b)?`, "i"));
  if (m) return out(m[2], m[1], m[3] ?? null, 1, /\btied\b|\bco-leads?\b/i.test(t));
  return null;
}
/** "2026-12" for month 12 of the season on file: the one that has started by the last game on file, else null. */
function monthOf(league, month) {
  if (!league?.through) return null;
  const y0 = +league.through.slice(0, 4), m0 = +league.through.slice(5, 7), year = month <= m0 ? y0 : m0 <= 7 && month >= 8 ? y0 - 1 : null;
  return year ? `${year}-${String(month).padStart(2, "0")}` : null;
}
export function monthRank(league, id, stat, month) {
  const T = league?.teams || {}, by = {}, names = {}, ym = monthOf(league, month); let through = null;
  if (!ym) return null;
  for (const x of Object.values(T)) for (const r of x.rows || []) {
    if (String(r.d).slice(0, 7) !== ym) continue;
    for (const p of r.pl || []) { if (p.id == null || p[stat] == null) return null; names[p.id] = p.name; by[p.id] = (by[p.id] || 0) + p[stat]; }
    if (!through || r.d > through) through = r.d;
  }
  if (!(String(id) in by)) return null;
  const total = by[String(id)], others = Object.entries(by).filter(([k]) => k !== String(id));
  const ahead = others.filter(([, n]) => n > total).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ name: names[k], n }));
  return { total, rank: ahead.length + 1, shared: 1 + others.filter(([, n]) => n === total).length, ahead, through };
}
export function perGamePlaceClaim(text) {
  const t = plain(text);
  if (PG_NOT.test(t)) return null;
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`, RANKS = "(?:ranks?|ranked|is|sits|stands)", NBA = "in the (?:NBA|league)(?:\\s+this season)?", PER = "(?:per game|a game|per contest)";
  const tied = /\btied for\b|\btied (?:atop|with)\b|\bshares? the\b|\bco-leads?\b|\bis tied\b/i.test(t);
  const out = (said, stat, avg) => { const k = pgStat(stat); return k && said ? { said, tied, stat: k, avg: (+avg).toFixed(1) } : null; };
  let m = t.match(new RegExp(`\\b${RANKS}\\s+(?:tied for\\s+)?${ORD}\\s+${NBA}\\s+with\\s+(\\d{1,2}\\.\\d)\\s+(${PG_RE})\\s+${PER}`, "i"));
  if (m) return out(ordNum(m[1]), m[3], m[2]);
  m = t.match(new RegExp(`\\b${RANKS}\\s+(?:tied for\\s+)?${ORD}\\s+${NBA}\\s+in\\s+(${PG_RE})(?:\\s+${PER})?\\s*(?:with|at|\\()\\s*(\\d{1,2}\\.\\d)(?!\\d|%)(?:\\s+${PG_UNIT})?`, "i"));
  if (m) return out(ordNum(m[1]), m[2], m[3]);
  m = t.match(new RegExp(`(?<![\\d.])(\\d{1,2}\\.\\d)\\s+(${PG_RE})\\s+${PER},?\\s+(?:which\\s+)?(?:is\\s+)?(?:${RANKS}|good for)\\s+(?:tied for\\s+)?${ORD}\\s+${NBA}`, "i"));
  if (m) return out(ordNum(m[3]), m[2], m[1]);
  m = t.match(new RegExp(`\\bleads? (?:the|all of the) (?:NBA|league)(?:\\s+this season)?\\s+with\\s+(\\d{1,2}\\.\\d)\\s+(${PG_RE})\\s+${PER}`, "i"));
  if (m) return out(1, m[2], m[1]);
  m = t.match(new RegExp(`\\bleads? (?:the|all of the) (?:NBA|league)(?:\\s+this season)?\\s+in\\s+(${PG_RE})(?:\\s+${PER})?\\s*(?:with|at|\\()\\s*(\\d{1,2}\\.\\d)(?!\\d|%)(?:\\s+${PG_UNIT})?`, "i"));
  if (m) return out(1, m[1], m[2]);
  return null;
}

/**
 * 0.370.13 (the home page review of 12/17, finding 12: Denver's "He trails Bobby Jones (660) for seventh-most steals in
 * franchise history" never says his own number, 638; the user, 12/15: "Provide the number if we can find and calculate"):
 * a name and total he trails on a list, with no number of his own in the sentence.
 *   -> { name, target, stat, franchise } or null
 */
export function trailsClaim(text) {
  const t = plain(text);
  if (/\bthis (?:season|year)\b|\bpostseason\b|\bplayoffs?\b|\brookies?\b|\bamong\b|\boff the bench\b/i.test(t)) return null;
  const m = t.match(new RegExp(`\\btrails\\s+([A-Z][\\w.'-]+(?: [A-Z][\\w.'-]+){1,3})\\s*\\((\\d{1,2},\\d{3}|\\d{3,5})\\)\\s+for\\s+(?:the\\s+)?(?:[\\w-]+[- ])?(?:most|place|spot)\\s+(?:career\\s+)?(${STAT_RE})\\b`, "i"));
  const stat = m && statOf(m[3]);
  if (!stat || !CAREER_KEYS.includes(stat)) return null;
  // his own number is not in the sentence: no other total, and no distance ("by 22", "22 shy")
  const rest = t.replace(m[0], " ");
  if (/\b\d{1,2},\d{3}\b|\b\d{3,5}\b|\bby \d+\b|\b\d+ (?:away|shy|short|behind|back)\b/i.test(rest)) return null;
  return { name: m[1].trim(), target: num(m[2]), stat, word: m[3].toLowerCase(), franchise: /\b(?:franchise|team|club) history\b|\b(?:franchise|team|club)['’]s\b/i.test(t) && !/\b(?:NBA|league) history\b/.test(t) };
}

/**
 * 0.370.4 (the same finding: Denver's "Jokić is shooting a career-high 89.4% from the free-throw line this season" at 86.8%,
 * 105-for-121, a hair under his 2020-21): a shooting percentage the sentence calls his career high.
 *   "is shooting a career-high 89.4% from the free-throw line", "a career-best .412 from three", "a career-high 52.1 percent from the field"
 * -> { said (in percent, one decimal), stat: "ft" | "fg" | "fg3", word } or null. The whole season only.
 * seasonPcts: his made and tried this season (the team's box) and his best earlier season of CAREER_AVG_MIN_GAMES games
 * or more (the career box) -> { now: { m, a, pct }, best: { season, m, a, pct } | null } or null.
 */
const PCT_WHERE = [["ft", "(?:from|at) the (?:free[- ]throw |foul |charity )(?:line|stripe)|(?:from|at) the (?:line|stripe)|free[- ]throw percentage|on free throws"], ["fg3", "from (?:three|3|deep|downtown|distance|long range|(?:three|3)-point (?:range|land)|the (?:three|3)-point line|beyond the arc|behind the arc)|(?:three|3)-point(?: field[- ]goal)? percentage|on (?:threes|3-pointers|three-pointers)"], ["fg", "from the (?:field|floor)|field[- ]goal percentage|overall|shooting(?! from| on| at| possessions| splits)"]];
export function careerHighPctClaim(text) {
  const t = plain(text);
  if (/\bsince\b|\b(?:over|in|across|during) (?:his|the|their) (?:last|past|previous|first)\b|\b(?:stretch|span)\b|\bthis month\b|\bin (?:October|November|December|January|February|March|April)\b|\boff the bench\b|\bas a (?:starter|reserve)\b|\bat home\b|\bon the road\b|\bclutch\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarter|half)|\bplayoffs?\b|\bpostseason\b|\bcatch[- ]and[- ]shoot\b|\bpull[- ]?up\b|\bcorner\b|\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b/.test(t)) return null;
  const m = t.match(new RegExp(`\\bcareer[- ](?:high|best)\\s+(?:\\d{1,3}-(?:of-|for-)?\\d{1,3}\\s+\\()?(\\d{2}\\.\\d|\\.\\d{3})\\)?\\s*(?:%|percent)?\\s+(?:shooting\\s+(?=from|on|at))?(${PCT_WHERE.map(([, w]) => w).join("|")})`, "i"));
  if (!m) return null;
  const stat = PCT_WHERE.find(([, w]) => new RegExp(`^(?:${w})$`, "i").test(m[2]))?.[0];
  if (/^shooting$/i.test(m[2]) && !/^\./.test(m[1]) && !/(?:%|percent)\s+shooting$/i.test(m[0])) return null;   // "a career-high 12.5 shooting possessions" is no percentage
  const said = m[1].startsWith(".") ? Math.round(+m[1] * 1000) / 10 : +m[1];
  return stat ? { said, stat, word: { ft: "free throws", fg: "field goals", fg3: "threes" }[stat] } : null;
}
export function seasonPcts(box, cbox, id, stat) {
  const made = `${stat}m`, tried = `${stat}a`, sum = (B, by) => {
    const k = Object.fromEntries((B?.keys || []).map((x, i) => [x, i]));
    if (k.min == null || k[made] == null || k[tried] == null) return false;
    for (const g of B.games || []) { const row = g.pl?.[String(id)]; if (!row || !(row[k.min] > 0)) continue; if (row[k[made]] == null || row[k[tried]] == null) return false; const S = (by[seasonTag(g.d)] ??= { g: 0, m: 0, a: 0 }); S.g++; S.m += row[k[made]]; S.a += row[k[tried]]; }
    return true;
  };
  const mine = {}, past = {};
  if (!sum(box, mine) || !sum(cbox, past)) return null;
  const now = Object.values(mine).reduce((a, S) => ({ m: a.m + S.m, a: a.a + S.a }), { m: 0, a: 0 });
  if (!(now.a > 0)) return null;
  let best = null;
  for (const [season, S] of Object.entries(past)) { if (S.g < CAREER_AVG_MIN_GAMES || !(S.a > 0)) continue; const pct = S.m / S.a; if (!best || pct > best.pct) best = { season, m: S.m, a: S.a, pct }; }
  return { now: { ...now, pct: now.m / now.a }, best };
}

/**
 * 0.285.0 (the review's finding 7: Brooklyn's "Ellis is averaging a career-high 0.6 blocks per game" stood unchecked when
 * the career logs have 0.8 in 2024-25, 63 in 80 games; the user's ruling of 12/4, "we have the more accurate data … it's
 * still good to check and display the correct information"): an average the sentence calls his career high.
 *   "is averaging a career-high 0.6 blocks per game", "a career-best 21.3 points a game" -> { said, stat } or null
 * Not a part of a season or of his game (a month, a stretch, off the bench, a quarter), and not a stat the career file
 * doesn't carry (turnovers, offensive and defensive rebounds).
 */
export const CAREER_AVG_MIN_GAMES = 20;
export function careerHighAvgClaim(text) {
  const t = plain(text);
  if (/\bsince\b|\bover (?:his|the|their) (?:last|past)\b|\b(?:last|past|first) \w+ (?:games|starts|outings)\b|\b(?:stretch|span)\b|\bthis month\b|\bin (?:November|December|January|February|March|April|October)\b|\boff the bench\b|\bas a (?:starter|reserve)\b|\bat home\b|\bon the road\b|\bclutch\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarter|half)|\bplayoffs?\b|\bpostseason\b|\bper 36\b|\bper 100\b/i.test(t)) return null;
  if (/\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b/.test(t)) return null;   // with one team, not his career
  const m = t.match(new RegExp(`\\bcareer[- ](?:high|best)\\s+(\\d{1,2}\\.\\d)\\s+(${STAT_RE})\\s+(?:per game|a game|per contest)\\b`, "i"))
    || t.match(new RegExp(`\\baverag(?:es|ing|ed)\\s+(?:a\\s+)?career[- ](?:high|best)\\s+(\\d{1,2}\\.\\d)\\s+(${STAT_RE})\\b`, "i"));
  if (!m) return null;
  const stat = statOf(m[2]);
  return stat && CAREER_KEYS.includes(stat) ? { said: +m[1], stat, word: m[2].toLowerCase() } : null;
}
/** The season `d` is in ("2024-25"; Aug 1 on, and the 2020 restart with 2019-20). */
const seasonTag = (d) => { const y = +d.slice(0, 4), late = +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31"); const a = late ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
/**
 * His best earlier season in that stat, a game: { season, g, total, avg } (avg to one decimal, as the notes print it), over
 * his seasons of CAREER_AVG_MIN_GAMES or more in the career box. Null without such a season or when a game lacks the stat.
 */
export function bestSeasonAvg(cbox, id, stat) {
  const k = Object.fromEntries((cbox?.keys || []).map((x, i) => [x, i]));
  if (k.min == null || k[stat] == null) return null;
  const by = {};
  for (const g of cbox.games || []) {
    const row = g.pl?.[String(id)];
    if (!row || !(row[k.min] > 0)) continue;
    if (row[k[stat]] == null) return null;
    const S = (by[seasonTag(g.d)] ??= { g: 0, total: 0 });
    S.g++; S.total += row[k[stat]];
  }
  let best = null;
  for (const [season, S] of Object.entries(by)) {
    if (S.g < CAREER_AVG_MIN_GAMES) continue;
    const avg = Math.round((10 * S.total) / S.g) / 10;
    if (!best || avg > best.avg || (avg === best.avg && season > best.season)) best = { season, g: S.g, total: S.total, avg };
  }
  return best;
}
