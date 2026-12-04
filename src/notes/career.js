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
      games.push({ d: r[C.date], opp: r[C.opp], home: r[C.home] == null ? null : !!r[C.home], pl: { [String(id)]: CAREER_KEYS.map((k) => (C[k] == null ? null : r[C[k]])) } });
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
      out.push({ d: g.d, opp: g.opp, home: g.home, v: (s) => (k[s] == null ? null : row[k[s]]) });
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
  if (/\bthis (?:season|year|campaign)\b|\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b|\bin a [A-Z][a-z]+ uniform\b|\bsince\b|\bpostseason\b|\bplayoffs?\b/.test(t)) return null;
  const m = t.match(/\b(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) career (?:regular[- ]season )?(?:games|contests|outings) (?:with|of|recording) (.+?)(?=\s+[–—-]\s|[.;:(]|,\s+(?:the|which|second|third|fourth|fifth|most|tied|trailing|only|behind)\b|$)/i);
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
  const players = {}; let through = null;
  for (const [tri, B] of Object.entries(teamBoxes || {})) {
    const k = Object.fromEntries((B.keys || []).map((x, i) => [x, i]));
    for (const g of B.games || []) {
      if (!through || g.d > through) through = g.d;
      for (const [id, row] of Object.entries(g.pl || {})) {
        if (!(row[k.min] > 0)) continue;
        const p = (players[id] ??= { name: B.names?.[id] || id, team: tri, gp: 0 });
        p.gp++; p.team = tri;
        for (const s of ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm", "oreb", "dreb", "tov"]) if (k[s] != null) p[s] = (p[s] || 0) + (row[k[s]] || 0);
      }
    }
  }
  return { players, through };
}

/**
 * "Is fifth in the league in blocks with 32", "the sixth-most in the league" (of "70 total offensive rebounds this season"),
 * "leads the NBA in steals": -> { said, stat, total } or null. Totals only: a per-game rank, a percentage, a stretch ("since",
 * "over his last"), or a rank among a group (rookies, guards, the bench) is not one list's total.
 */
export function leagueRankClaim(text) {
  const t = plain(text);
  if (/\bper game\b|\ba game\b|\baverag|\bpercent|%|\brate\b|\bper 36\b|\bper 100\b|\bsince\b|\bover (?:his|the|their) (?:last|past)\b|\bin (?:November|December|January|February|March|April|October)\b|\bamong (?:all )?(?:NBA )?(?:rookies|guards|forwards|centers|reserves|bench|second-year|sophomores|players under|teenagers)|\bclutch\b|\bon drives\b|\bspot[- ]up\b|\bin the paint\b|\bfourth quarter|\b4th quarter|\bfirst half|\bsecond half|\bdeflections\b|\bcontested\b|\bcharges\b|\bscreen assists\b|\boff the bench\b|\bbench\b|\bas of\b/i.test(t)) return null;
  const ORD = `(${Object.keys(ORDW).join("|")}|\\d{1,2}(?:st|nd|rd|th))`;
  let m = t.match(new RegExp(`\\b(?:is|ranks?|ranked|sits|stands|currently ranks|currently sits)\\s+(?:tied for\\s+)?${ORD}\\s+in the (?:league|NBA)\\s+in (?:total )?(${STAT_RE})\\b(?:(?:\\s+(?:with|at)\\s+|\\s*\\()(\\d{1,4}(?:,\\d{3})?))?`, "i"));
  if (m) { const s = statOf(m[2]); return s ? { said: ordNum(m[1]), stat: s, total: m[3] ? num(m[3]) : null } : null; }
  m = t.match(new RegExp(`\\b(\\d{1,4}(?:,\\d{3})?)\\s+(?:total\\s+)?(${STAT_RE})\\b[^.;]{0,40}?\\bthe ${ORD}[- ](?:most|highest)(?: total)? in the (?:league|NBA)\\b`, "i"));
  if (m) { const s = statOf(m[2]); return s ? { said: ordNum(m[3]), stat: s, total: num(m[1]) } : null; }
  m = t.match(new RegExp(`\\bleads? (?:the|all of the|all) (?:league|NBA)(?: players)? in (?:total )?(${STAT_RE})\\b(?:(?:\\s+(?:with|at)\\s+|\\s*\\()(\\d{1,4}(?:,\\d{3})?))?`, "i"));
  if (m) { const s = statOf(m[1]); return s ? { said: 1, stat: s, total: m[2] ? num(m[2]) : null } : null; }
  return null;
}
/** His place in the league's totals of that stat: { rank, tie, total, ahead: [{ name, total }] } or null without him. */
export function leagueRank(league, id, stat) {
  const P = league?.players || {}, me = P[String(id)];
  if (!me || me[stat] == null) return null;
  const mine = me[stat], others = Object.entries(P).filter(([x, p]) => x !== String(id) && p[stat] != null);
  const ahead = others.filter(([, p]) => p[stat] > mine).sort((a, b) => b[1][stat] - a[1][stat]).map(([, p]) => ({ name: p.name, total: p[stat] }));
  return { rank: ahead.length + 1, tie: others.some(([, p]) => p[stat] === mine), total: mine, ahead };
}
