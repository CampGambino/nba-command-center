/**
 * Checking a notes sentence against this season's box scores (docs/data/teams/<TRI>.json):
 * "Caleb Wilson logged 30 points, 14 rebounds and two steals vs. WAS (10/24)" is a claim about one game.
 * If exactly one player on the team had that game this season, we know who the line is about and that
 * it is from this season, whatever the sentence's wording. If the player it names never had such a game,
 * the line is not from this season (or not about him).
 *
 * Only single-game claims are read: "24 points", "11 assists", "4-9 3FG". Thresholds ("30+ points",
 * "at least 25 points"), averages ("10.4 points per game") and totals ("95 points over three games",
 * "6,000 career points") are not claims about one game and are skipped.
 */
import { TEAMS } from "../teams.js";
import { playedIn } from "../situations/played.js";

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const NUM = `(\\d{1,2}|${Object.keys(WORDS).join("|")})`;
const STAT = [
  ["pts", "points|pts"],
  ["reb", "rebounds|boards|reb|rebs"],
  ["ast", "assists|ast|asts|dimes"],
  ["stl", "steals|stl|stls"],
  ["blk", "blocks|blocked shots|blk|blks"],
  ["fg3m", "3-pointers|three-pointers|threes|treys|3PM|3FGM|made 3-pointers|made three-pointers|made threes"],
  ["oreb", "offensive rebounds|offensive boards"],
];
const CLAIM = new RegExp(`(?<![\\d,.+\\-/])${NUM}\\s+(${STAT.map(([, w]) => w).join("|")})\\b(?!\\s*(?:per|a game|in (?:the|a) (?:first|second|third|fourth|quarter|half)|in a quarter|in a half|in an? (?:opening |single )?(?:quarter|half|period)|in the opening|over|through|combined|this season|on the season|in (?:his|their|the) (?:last|first|past)|career|in \\w+ (?:straight|consecutive)|off the bench this))`, "gi");
// 0.204.0: "the first rookie … to post 20 points and 15 rebounds in a game, as he tallied 22 points…": a club's bar after "to
// post / record / have…" is not his line (Aday Mara's read as 20 and 15, which no game of his had).
const NOT_BEFORE = /(?:at least|more than|fewer than|under|over|averaging|averaged|career|total|totaling|a combined|combined|of his|of the|his \d+(?:st|nd|rd|th)|first|reach|reached|to|to (?:post|record|have|tally|register|produce|log|put up|notch|score|grab|collect|dish out|hand out))\s+(?:(?:career|season)-high\s+)?$/i;
const RANGE = [
  [/\b(\d{1,2})-(\d{1,2})\s*(?:3FG|3PT|3P|3-pt|from (?:three|deep|beyond the arc|3-point range))\b/gi, "fg3m", "fg3a"],
  [/\b(\d{1,2})-(\d{1,2})\s*(?:FGs?|from the field)\b/gi, "fgm", "fga"],
  [/\b(\d{1,2})-(\d{1,2})\s*(?:FT|from the (?:free[- ]throw|charity) (?:line|stripe))\b/gi, "ftm", "fta"],
];

/** Single-game stat claims in a sentence -> [{ stat, n }] (each stat once). */
export function statClaims(text) {
  const out = new Map();
  // Totals over several games ("151 points, 18 3FGM and 14 steals through the first seven games") aren't one game.
  if (/\b(?:through|over|across|in|within|during)\s+(?:the\s+|his\s+|their\s+|a\s+)?(?:first\s+|last\s+|past\s+)?(?:\w+\s+){0,2}(?:straight\s+|consecutive\s+)?games\b|\bspan\b|\bcombined\b|\btotals?\b/i.test(text)) return [];
  let prevEnd = -1, prevSkipped = false;
  for (const m of text.matchAll(CLAIM)) {
    // A threshold ("at least 35 points, 10 rebounds and 5 assists") covers the rest of its list too.
    const chained = prevSkipped && /^[\s,]*(?:and\s+|or\s+)?$/.test(text.slice(prevEnd, m.index));
    const skip = chained || NOT_BEFORE.test(text.slice(Math.max(0, m.index - 40), m.index)) || /^\s*(?:\+|-plus|or more|or better)/.test(text.slice(m.index + m[1].length));
    prevEnd = m.index + m[0].length; prevSkipped = skip;
    if (skip) continue;
    const n = WORDS[m[1].toLowerCase()] ?? +m[1];
    const word = m[2].toLowerCase();
    const stat = STAT.find(([, w]) => new RegExp(`^(?:${w})$`, "i").test(word))?.[0];
    if (stat && !out.has(stat)) out.set(stat, n);
  }
  // 0.364.0 (the 12/16 home page review, finding 12: OG Anunoby's "He also made 11 free throws, which tied his career high", of
  // 11/4, dated by its paragraph alone and so never aged): free throws made in one game are a claim the box score settles
  for (const m of text.matchAll(new RegExp(`\\b(?:made|hit|sank|converted|knocked down)\\s+(?:all\\s+)?${NUM}\\s+free throws\\b(?!\\s+(?:per|a game|this season|in (?:his|her|the) (?:last|past)))`, "gi"))) {
    if (!out.has("ftm") && !/(?:at least|more than|averag\w*|career|total)\s*$/i.test(text.slice(Math.max(0, m.index - 20), m.index))) out.set("ftm", WORDS[m[1].toLowerCase()] ?? +m[1]);
  }
  // A stat line written as adjectives ("a 29-point, 14-rebound, 11-assist triple-double"): exact when two or more.
  const adj = [...text.matchAll(/\b(\d{1,2})-(point|rebound|assist|steal|block)\b/gi)];
  if (adj.length >= 2) for (const m of adj) {
    const stat = { point: "pts", rebound: "reb", assist: "ast", steal: "stl", block: "blk" }[m[2].toLowerCase()];
    if (!out.has(stat)) out.set(stat, +m[1]);
  }
  for (const [re, made, att] of RANGE) for (const m of text.matchAll(re)) {
    if (!out.has(made)) out.set(made, +m[1]);
    if (!out.has(att)) out.set(att, +m[2]);
  }
  // "made all 14 of his free throws", "a perfect 9-for-9 from the line", "all six of his 3-pointers" (0.94): made and tried.
  for (const [re, made, att] of [[/\b(?:made|hit|sank|converted|knocked down) all (\d{1,2}|\w+) of (?:his|her|their) (?:free throws|free-throw attempts|foul shots)\b/gi, "ftm", "fta"],
    [/\b(?:made|hit|sank|knocked down) all (\d{1,2}|\w+) of (?:his|her|their) (?:3-pointers|three-pointers|threes|3-point attempts|three-point attempts)\b/gi, "fg3m", "fg3a"],
    [/\b(?:made|hit) all (\d{1,2}|\w+) of (?:his|her|their) (?:shots|field goals|field-goal attempts)\b/gi, "fgm", "fga"]]) for (const m of text.matchAll(re)) {
    const n = WORDS[m[1].toLowerCase()] ?? +m[1];
    if (!(n > 0)) continue;
    if (!out.has(made)) out.set(made, n);
    if (!out.has(att)) out.set(att, n);
  }
  return [...out].map(([stat, n]) => ({ stat, n }));
}

/** Opponents a sentence names ("vs. WAS", "at Detroit", "versus Miami", "@ LAL") -> tricodes. */
export function opponentsIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b(?:vs\.?|versus|at|@|against|over|in a win (?:over|at)|win (?:over|at|against))\s+(?:the\s+)?([A-Z][A-Za-z.]+(?:\s+[A-Z][A-Za-z.]+)?)/g)) {
    const w = m[1];
    for (const [tri, t] of Object.entries(TEAMS)) {
      if (w === tri || w.startsWith(t.city) || w.startsWith(t.nick) || (t.alt || []).some((a) => w.startsWith(a))) out.add(tri);
    }
  }
  return [...out];
}

/**
 * The (player, game) pairs on this team whose box score has every claim.
 * box: the team file ({ keys, names, games: [{ d, opp, pl: { id: [..] } }] }).
 * opts: { ids } to look at only these players, { dates } / { opps } to look at only these games.
 * -> [{ id, d, opp }]
 */
// 0.370.76 (the 12/21/26 review, finding 2; its rule: "A box-score match for a bench feat needs a bench game"): numbers a
// sentence says came off the bench are not a starter's
export const OFF_BENCH = /\boff the bench\b|\bas an? (?:reserve|substitute)\b|\bin (?:a|his) (?:reserve|bench) role\b/i;
export function matchGames(box, claims, { ids = null, dates = null, opps = null, bench = false } = {}) {
  if (!box || !box.games || !claims.length) return [];
  const idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i]));
  if (claims.some((c) => idx[c.stat] === undefined)) return [];
  const out = [];
  for (const g of box.games) {
    if (dates && dates.length && !dates.includes(g.d)) continue;
    if (opps && opps.length && !opps.includes(g.opp)) continue;
    for (const [id, row] of Object.entries(g.pl || {})) {
      if (ids && !ids.includes(id)) continue;
      if (!playedIn(g, id, idx.min)) continue;                            // 0.181.0: a player who sat out has a line of zeros, and it is not a game
      if (bench && idx.starter !== undefined && row[idx.starter] === 1) continue;
      if (claims.every((c) => row[idx[c.stat]] === c.n)) out.push({ id, d: g.d, opp: g.opp });
    }
  }
  return out;
}

/**
 * What the box scores say about a sentence.
 *   who:   the player id the claims point to, if exactly one player on the team had such a game
 *   named: for the player the sentence is credited to (namedId): "yes" he had such a game this season,
 *          "no" he didn't (and the claims are specific enough to tell), or null (nothing to check)
 *   game:  the matching game, when one
 * A single claim with no date or opponent is too common to decide anything ("20 points").
 */
// 0.203.0 (the user, 11/30, of the Bucks' "Scored 20 points in back-to-back games for the first time in his career from Nov.
// 27-28", which was Brayden Burries's and was credited to Tyler Herro, who had exactly 20 on 11/27: "How could the parser get
// this so wrong … how many more notes from game notes are incorrect because due diligence isn't handled?"): a claim across
// several games ("in back-to-back games", "in three straight games", "from Nov. 27-28") is a floor in every one of them,
// and every game in the span has to have it. Exactly 20 in one of the games is not the claim.
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MULTI = /\b(?:back-to-back|consecutive|straight|successive) (?:games|outings|contests|nights)\b|\bin (?:both|each) (?:of )?(?:the|those|these|his)\b/i;
function spanDates(box, text) {
  const out = new Set(), days = (box.games || []).map((g) => g.d);
  for (const m of text.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\s*(?:[-–]|to|through|and)\s*(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? )?(\d{1,2})\b/gi)) {
    const m1 = MON[m[1].toLowerCase()], m2 = m[3] ? MON[m[3].toLowerCase()] : m1, d1 = +m[2], d2 = +m[4];
    for (const d of days) { const mm = +d.slice(5, 7), dd = +d.slice(8, 10), k = mm * 100 + dd; if (k >= m1 * 100 + d1 && k <= m2 * 100 + d2) out.add(d); }
  }
  return [...out].sort();
}
export function checkLine(box, text, { namedId = null, dates = [] } = {}) {
  const claims = statClaims(text);
  if (!box || !claims.length) return { claims, who: null, named: null, game: null };
  if (MULTI.test(text)) {
    const span = spanDates(box, text);
    const idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i]));
    if (claims.some((c) => idx[c.stat] === undefined)) return { claims, who: null, named: null, game: null, multi: true };
    if (span.length < 2) {
      // 0.204.0 (the Wizards' "Is one of eight teenagers in NBA history to post a 20-point, 10-rebound double-double in
      // back-to-back games", credited to Trae Young; it was AJ Dybantsa's, 11/19 and 11/20): with no dates, the claim is
      // still checkable: some run of that many straight team games, in each of which he played and reached every number.
      const nm = text.match(/\bin (\w+) (?:straight|consecutive|successive) (?:games|outings|contests)\b/i);
      const n = nm ? (WORDS[nm[1].toLowerCase()] ?? +nm[1]) : 2;
      if (!(n >= 2 && n <= 20)) return { claims, who: null, named: null, game: null, multi: true };
      const gs = [...box.games].sort((a, b) => a.d.localeCompare(b.d));
      const hit = (id, g) => { const row = g.pl?.[id]; return row && playedIn(g, id, idx.min) && claims.every((c) => row[idx[c.stat]] >= c.n); };
      const runOf = (id) => { for (let i = gs.length - n; i >= 0; i--) if (gs.slice(i, i + n).every((g) => hit(id, g))) return gs.slice(i, i + n); return null; };
      const ids = Object.keys(box.names || {}).filter((id) => runOf(id));
      const named = namedId && box.games?.some((g) => g.pl && g.pl[namedId]) ? (runOf(namedId) ? "yes" : "no") : null;
      const who = ids.length === 1 ? ids[0] : null, r = runOf(named === "yes" ? namedId : who);
      return { claims, who, named, fits: ids, game: r ? { id: named === "yes" ? namedId : who, d: r[0].d, opp: r[0].opp, to: r[r.length - 1].d } : null, multi: true, span: r ? r.map((g) => g.d) : [] };
    }
    const games = box.games.filter((g) => span.includes(g.d));
    const ok = (id) => games.length === span.length && games.every((g) => { const row = g.pl?.[id]; return row && playedIn(g, id, idx.min) && claims.every((c) => row[idx[c.stat]] >= c.n); });
    const ids = Object.keys(box.names || {}).filter(ok);
    const named = namedId && box.games?.some((g) => g.pl && g.pl[namedId]) ? (ok(namedId) ? "yes" : "no") : null;
    const who = ids.length === 1 ? ids[0] : null;
    return { claims, who, named, fits: ids, game: who || named === "yes" ? { id: named === "yes" ? namedId : who, d: span[0], opp: games[0]?.opp } : null, multi: true, span };
  }
  const opps = opponentsIn(text);
  const inSeason = dates.filter((d) => box.games?.some((g) => g.d === d));
  const narrowed = inSeason.length > 0 || opps.length > 0;
  const specific = claims.length >= 2 || narrowed;
  if (!specific) return { claims, who: null, named: null, game: null };
  const look = { dates: inSeason.length ? inSeason : null, opps: opps.length ? opps : null, bench: OFF_BENCH.test(text) };
  const all = matchGames(box, claims, look);
  const players = [...new Set(all.map((x) => x.id))];
  const who = players.length === 1 ? players[0] : null;
  let named = null;
  if (namedId && box.games?.some((g) => g.pl && g.pl[namedId])) {
    const mine = all.filter((x) => x.id === namedId);
    named = mine.length ? "yes" : "no";
  }
  const game = (namedId ? all.find((x) => x.id === namedId) : null) || (who ? all.find((x) => x.id === who) : null) || null;
  return { claims, who, named, game };
}

/**
 * Thresholds in a sentence ("at least 35 points, 10 rebounds and 5 assists in a game", "four-plus steals and
 * four-plus 3FGM", "40+ PTS and 15+ REB") -> [{ stat, min }]. Only read when the sentence says "in a game"
 * (or "single game"), so season and career totals don't count.
 */
export function thresholdClaims(text) {
  if (!/\bin a (?:single |regular[- ]season |)game\b|\bsingle[- ]game\b/i.test(text)) return [];
  const out = new Map();
  const word = (w) => WORDS[w.toLowerCase()] ?? +w;
  const statOf = (w) => STAT.find(([, ws]) => new RegExp(`^(?:${ws})$`, "i").test(w))?.[0];
  const re = new RegExp(`(?:\\bat least\\s+)?${NUM}(\\+|-plus|\\s+or more)?\\s+(${STAT.map(([, w]) => w).join("|")})\\b`, "gi");
  let listOpen = false, prevEnd = -1;
  for (const m of text.matchAll(re)) {
    // 0.170.0: "to reach 45 points, 15 rebounds, six assists, five steals and eight 3-pointers in a game" names bars too
    const atLeast = /^at least/i.test(m[0]) || /\breach(?:es|ed|ing)?\s+$/i.test(text.slice(Math.max(0, m.index - 12), m.index));
    const chained = listOpen && /^[\s,]*(?:and\s+|or\s+)?$/.test(text.slice(prevEnd, m.index));
    if (atLeast || m[2] || chained) {
      const stat = statOf(m[3]);
      if (stat && !out.has(stat)) out.set(stat, word(m[1]));
      listOpen = true;
    } else listOpen = false;
    prevEnd = m.index + m[0].length;
  }
  return [...out].map(([stat, min]) => ({ stat, min }));
}

/** Did this player have a game this season meeting every threshold? -> the first such game, or null. */
export function meetsThresholds(box, id, ths) {
  if (!box || !box.games || !ths.length) return null;
  const idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i]));
  if (ths.some((t) => idx[t.stat] === undefined)) return null;
  for (const g of box.games) {
    const row = g.pl && g.pl[id];
    if (row && ths.every((t) => row[idx[t.stat]] >= t.min)) return { id, d: g.d, opp: g.opp };
  }
  return null;
}

// ---------- A player's count of games this season, against his box scores (0.176.0) ----------
// The user, 11/27, of "Recorded 10 or more assists 14 times with a career-high 13 double-doubles" in Indiana's notes for
// Andrew Nembhard, who had played 14 games and had three such games: "the second bullet is a recap of last season, so
// this does not apply. you have the game logs to check against such claims".
const TIMES = `(\\d{1,3}|once|twice|${Object.keys(WORDS).join("|")})`;
const timesOf = (w) => ({ once: 1, twice: 2 })[w.toLowerCase()] ?? WORDS[w.toLowerCase()] ?? (parseInt(w, 10) || null);
// A count that is not one season's: a career's, a franchise's, a stretch of games, a run, the playoffs.
const NOT_A_SEASON_COUNT = /\b(?:in|of|over|during|for|throughout|across) (?:his|her) (?:\w+ )?career\b|\bcareer (?:totals?|games?|starts?)\b|\ball-time\b|\bin (?:franchise|team|club|NBA|league) history\b|\bsince (?:19|20)\d\d\b|\b(?:last|past|previous|first|final|next) (?:\w+ )?(?:games?|starts?|outings|contests|appearances|seasons?|months?|weeks?)\b|\bplayoffs?\b|\bpostseason\b|\bstraight\b|\bconsecutive\b|\bin a row\b|\bwith (?:the )?\p{Lu}\w+\b|\bas a (?:member|starter|reserve|\p{Lu})|\b(?:in|during) (?:October|November|December|January|February|March|April)\b/u;
/**
 * 0.285.0 (the 12/7 home page review, finding 5: New Orleans's "Bey has been very productive off the bench, averaging 15.8
 * points per game, which ranks 1 among all NBA bench players (min. 10 GP off the bench)" was flagged "the box scores have
 * 15.4 points a game this season, not 15.8": 15.4 was all 23 of his games, and his 15 games off the bench were 15.8; the
 * 12/2 review's fix list, "Apply the line's condition, such as off the bench", built then for the notes' streaks): the
 * part of his season a sentence's number is about.
 *   null                    none named: the whole season
 *   { key, say, test }      a part his box scores can cut: his games off the bench, his starts (test(row, k))
 *   false                   a part they can't cut here (home or road, wins or losses, a quarter or a half, the clutch,
 *                           a back-to-back): the number is not checked at all
 * A part's number is checked against that part. When it differs there but the whole season's number is the one printed,
 * the part was said in passing and the line stands (seasonTotals' have, and `whole` on a count or a record).
 */
const PART_BENCH = /\boff the bench\b|\b(?:as|in) a (?:reserve|bench) role\b|\b(?:among|amongst|of) (?:all )?(?:NBA |league )?(?:bench players|reserves)\b|\bbench players?\b|\bas a sub(?:stitute)?\b/i;
const PART_STARTS = /\bwhen (?:he |she )?start(?:s|ing)\b|\bin (?:his |her )?(?:\d+ )?starts\b|\bas a starter\b/i;
const PART_OTHER = /\bat home\b|\bon the road\b|\bin (?:home|road|away) games\b|\bin (?:wins|losses|victories|defeats)\b|\b(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ](?:quarters?|hal(?:f|ves))\b|\bin (?:the )?clutch\b|\bclutch (?:time|situations|minutes|points)\b|\bon (?:the )?(?:second night|back-to-backs?)\b|\bon zero days'? rest\b/i;
export function seasonPart(text) {
  const t = String(text || "");
  if (PART_OTHER.test(t)) return false;
  const bench = PART_BENCH.test(t), starts = PART_STARTS.test(t);
  if (bench && starts) return false;   // both named: which one the number belongs to can't be told
  if (bench) return { key: "bench", say: "off the bench", test: (row, k) => row[k.starter] !== 1 };
  if (starts) return { key: "starts", say: "as a starter", test: (row, k) => row[k.starter] === 1 };
  return null;
}
// 0.285.0 (the review's finding 6: Indiana's "Smith ranks seventh among all NBA rookies with 3.5 assists per game" was
// flagged "the box scores have 3.8": 49 assists over 13 games, leaving out 10/26, when he played a few seconds; the
// user's rule of 11/28, "few-seconds appearances count as games played"): the counts, records, totals and averages
// below take a game he played by playedIn (minutes, or that game's few-seconds list), as the checks above already do.

/**
 * The counts of his own games a sentence states that a season's box scores can settle:
 *   "10 or more assists 14 times", "topped 30+ points twice", "21 games of 20 or more points",
 *   "scored in double figures 47 times", "13 double-doubles", "in his 57 starts"
 * -> [{ said, what, test(row, k) }], k = { stat: its column in the row }. Nothing for a career's count, a stretch or a run.
 */
export function seasonCounts(text) {
  const t = String(text || ""), out = [];
  if (NOT_A_SEASON_COUNT.test(t)) return out;
  const part = seasonPart(t);   // 0.285.0: a count said of a part of his season is counted in that part, or not at all
  if (part === false) return out;
  const statOf = (w) => STAT.find(([, ws]) => new RegExp(`^(?:${ws})$`, "i").test(w))?.[0];
  const words = STAT.map(([, w]) => w).join("|"), num = (w) => WORDS[w.toLowerCase()] ?? +w;
  const add = (said, what0, test0) => {
    // "in his 12 starts" is already a count of starts: the part adds nothing to it
    const cut = part && !(part.key === "starts" && what0 === "starts");
    const what = cut ? `${what0} ${part.say}` : what0, test = cut ? (row, k) => part.test(row, k) && test0(row, k) : test0;
    if (said >= 1 && !out.some((o) => o.what === what)) out.push(cut ? { said, what, test, whole: test0 } : { said, what, test });
  };
  // "10 or more assists 14 times", "30+ points twice"
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.\\-/])${NUM}(?:\\+|-plus|\\s+or more)\\s+(${words})\\s+(?:on\\s+)?${TIMES}(?:\\s+times\\b|(?<=once|twice)\\b)`, "gi"))) {
    const stat = statOf(m[2]), min = num(m[1]);
    if (stat) add(timesOf(m[3]), `games with ${min}+ ${stat}`, (row, k) => row[k[stat]] >= min);
  }
  // "21 games of 20 or more points", "three games with at least 10 assists"
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.\\-/])${TIMES}\\s+games?\\s+(?:of|with|scoring|recording)\\s+(at least\\s+)?${NUM}(\\+|-plus|\\s+or more)?\\s+(${words})\\b`, "gi"))) {
    const stat = statOf(m[5]), min = num(m[3]);
    if (stat && (m[2] || m[4])) add(timesOf(m[1]), `games with ${min}+ ${stat}`, (row, k) => row[k[stat]] >= min);
  }
  // 0.370.51 (the 12/20 review, finding 2; its rule: "'in N games' after a condition (double figures, 20+) counts the games
  // that meet it, not games played"): "20+ points in 16 games", "at least 10 rebounds in nine games". Not a stretch
  // ("… in 5 games since"), nor games against one team.
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.\\-/])(at least\\s+)?${NUM}(\\+|-plus|\\s+or more)?\\s+(${words})\\s+in\\s+${TIMES}\\s+(?:games|contests)\\b(?!\\s+(?:since|against|versus|vs\\b))`, "gi"))) {
    const stat = statOf(m[4]), min = num(m[2]);
    if (stat && (m[1] || m[3])) add(timesOf(m[5]), `games with ${min}+ ${stat}`, (row, k) => row[k[stat]] >= min);
  }
  // "scored in double figures 47 times", "in double figures in 13 games"
  for (const m of t.matchAll(new RegExp(`\\bin double figures\\s+(?:in\\s+)?${TIMES}\\s+(?:times|games)\\b`, "gi"))) add(timesOf(m[1]), "games in double figures", (row, k) => row[k.pts] >= 10);
  // "13 double-doubles", "a career-high 13 double-doubles", "two triple-doubles" (an ordinal, "his 13th", counts the same)
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.\\-/])(\\d{1,3}|${Object.keys(WORDS).join("|")})(?:st|nd|rd|th)?\\s+(double|triple)-doubles?\\b`, "gi"))) {
    const need = /triple/i.test(m[2]) ? 3 : 2;
    add(num(m[1]), need === 3 ? "triple-doubles" : "double-doubles", (row, k) => ["pts", "reb", "ast", "stl", "blk"].filter((x) => row[k[x]] >= 10).length >= need);
  }
  // 0.227.0 (Chicago's Essengue box, 12/3: "has a steal in five games" when he had one in six; "has recorded multiple steals
  // in a game three times"): a stat in N games ("a steal in five games", "at least one three in 15 games") and "multiple X
  // in a game N times" (2+)
  const single = { steal: "stl", block: "blk", assist: "ast", rebound: "reb", three: "fg3m", "3-pointer": "fg3m", "three-pointer": "fg3m", point: "pts" };
  const condBefore = new RegExp(`(?:\\bin double figures|\\b(?:double|triple)-doubles?|(?:(?<![\\d,.\\-/])\\d{1,2}(?:\\+|-plus)|\\b\\d{1,2} or more|\\bat least (?:\\d{1,2}|${Object.keys(WORDS).join("|")})|\\bmultiple|\\b(?:${Object.keys(WORDS).join("|")}) or more)\\s+(?:made\\s+)?(?:${words}|field goals|free throws))\\s*$`, "i");
  for (const m of t.matchAll(new RegExp(`\\b(?:has|had|have|recorded|registered|logged|with)\\s+(?:recorded\\s+|registered\\s+|tallied\\s+)?(?:a|an|at least one)\\s+(steal|block|assist|rebound|three|3-pointer|three-pointer)\\s+in\\s+${TIMES}\\s+(?:games|contests)\\b`, "gi"))) {
    const stat = single[m[1].toLowerCase()];
    if (stat) add(timesOf(m[2]), `games with a ${m[1].toLowerCase()}`, (row, k) => row[k[stat]] >= 1);
  }
  for (const m of t.matchAll(new RegExp(`\\bmultiple\\s+(${words})\\s+in\\s+a\\s+game\\s+${TIMES}(?:\\s+times\\b|(?<=once|twice)\\b)`, "gi"))) {
    const stat = statOf(m[1]);
    if (stat) add(timesOf(m[2]), `games with 2+ ${stat}`, (row, k) => row[k[stat]] >= 2);
  }
  // "in his 57 starts", "over 45 appearances": games he started or played
  for (const m of t.matchAll(/\b(?:in|over|across|through) (?:his |her |all )?(\d{1,3}) (starts|games|appearances|contests)\b/gi)) {
    if (/\b(?:a|an|one)\s+(?:steal|block|assist|rebound|three|3-pointer|three-pointer)\s*$/i.test(t.slice(Math.max(0, m.index - 30), m.index))) continue;   // 0.227.0: "a block in 12 games" is the count above
    // 0.370.51 (the 12/20 review, finding 2: Cleveland's "He has scored in double figures in 16 games this season and his 12.0
    // PPG … ranks 7th among all NBA rookies" got "The notes are behind: the box scores have 23 games played this season, not
    // 16"; he had played 23 and scored in double figures in 16 of them. Its rule: "'in N games' after a condition (double
    // figures, 20+) counts the games that meet it, not games played"): the games after a condition are the ones that met
    // it (counted above where the condition is one the box scores can test), never his games played.
    if (condBefore.test(t.slice(Math.max(0, m.index - 60), m.index))) continue;
    // 0.362.0 (the 12/16 home page review, finding 5: Amen Thompson's "Over his past 12 GP, averaging 20.1 ppg on 65.8% … 65% or
    // better over 12 games" got "the box scores have 25 games played, not 12", and Kris Murray's "in 10 games since entering
    // the starting lineup" got "23 games played, not 10"): a stretch is not his season. N games "since" something, and N
    // games where the sentence also says "past / last / first N games (GP)", are a window, not a count of his games.
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
    if (/^\s*(?:during|of) (?:the |his |their |a )/i.test(after)) continue;   // 0.370.140 (12/13 review, finding 2): "in 6 games during the Rockets current 7-game winning streak"
    if (/^\s+since\b/i.test(after) || new RegExp(`\\b(?:past|last|previous|first|final|next)\\s+${m[1]}\\s+(?:gp|games|contests|outings|appearances|starts)\\b`, "i").test(t)) continue;
    if (/starts/i.test(m[2])) add(+m[1], "starts", (row, k) => row[k.starter] === 1 && row[k.min] > 0);
    else add(+m[1], "games played", () => true);   // 0.285.0: countInSeason only looks at games he played, a few-seconds game included
  }
  return out;
}
/**
 * 0.182.0: the team's record when he does something, as a sentence in the present tense states it:
 *   "Rockets are 9-1 when he scores 10+ points this season", "5-0 when he records a double-double",
 *   "7-2 when scoring in double figures", "4-1 when he has at least 8 assists"
 * -> { w, l, what, test(row, k) } or null. A bar is needed ("10+", "at least 10", "10 or more"); "when he scored" (past
 * tense) is another season's or another stretch's and is left alone, as is a count NOT_A_SEASON_COUNT rules out.
 */
const WHEN_VERB = "(?:scores?|scoring|records?|recording|has|having|grabs?|grabbing|pulls? down|hands? out|handing out|dishes(?: out)?|dishing(?: out)?|makes?|making|hits?|hitting|tallies|tallying|posts?|posting|notches|notching|registers?|registering|collects?|collecting|blocks?|blocking)";
const STAT_SAY = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes" };
export function recordWhen(text) {
  const t = String(text || "");
  if (NOT_A_SEASON_COUNT.test(t)) return null;
  if (seasonPart(t) !== null) return null;   // 0.285.0: a record said of a part of his season (off the bench, at home) is not set against all of it
  // 0.333.7 (the 12/14/26 review, finding 7: "Minnesota moved to 5-2 when Kuminga notches 15+ points and 5+ rebounds" stood at
  // 7-2): the player may be named where "he" stands, and a second bar may follow "and"
  const head = `(?<![\\d,.\\-/])(\\d{1,2})-(\\d{1,2})\\s+when\\s+(?:he\\s+|she\\s+|[A-Z][\\w'’.-]+\\s+(?:[A-Z][\\w'’.-]+\\s+)?)?${WHEN_VERB}\\s+`;
  const words = STAT.map(([, w]) => w).join("|"), num = (w) => WORDS[w.toLowerCase()] ?? +w;
  let m = t.match(new RegExp(`${head}(at least\\s+)?${NUM}(\\+|-plus|\\s+or more)?\\s+(${words})\\b(?:\\s+and\\s+(at least\\s+)?${NUM}(\\+|-plus|\\s+or more)?\\s+(${words})\\b)?`, "i"));
  if (m && (m[3] || m[5])) {
    const key = (w) => STAT.find(([, ws]) => new RegExp(`^(?:${ws})$`, "i").test(w))?.[0];
    const stat = key(m[6]), min = num(m[4]);
    if (m[10]) {   // two bars: both read, or the sentence is left alone
      const s2 = key(m[10]), min2 = num(m[8]);
      if (!(m[7] || m[9]) || !stat || !s2 || !STAT_SAY[stat] || !STAT_SAY[s2] || !(min >= 1) || !(min2 >= 1)) return null;
      return { w: +m[1], l: +m[2], what: `when he has ${min}+ ${STAT_SAY[stat]} and ${min2}+ ${STAT_SAY[s2]}`, test: (row, k) => row[k[stat]] >= min && row[k[s2]] >= min2 };
    }
    // a second condition that was not read ("… 15+ points and a steal") is not dropped: the sentence is left alone
    if (/^\s*(?:,\s*|and\s+)(?:an?\s|at least\s|\d|one\s|two\s|three\s|multiple\s)/i.test(t.slice(m.index + m[0].length))) return null;
    if (stat && STAT_SAY[stat] && min >= 1) return { w: +m[1], l: +m[2], what: `when he has ${min}+ ${STAT_SAY[stat]}`, test: (row, k) => row[k[stat]] >= min };
  }
  m = t.match(new RegExp(`${head}in double figures\\b`, "i"));
  if (m) return { w: +m[1], l: +m[2], what: "when he scores in double figures", test: (row, k) => row[k.pts] >= 10 };
  m = t.match(new RegExp(`${head}an?\\s+(double|triple)-double\\b`, "i"));
  if (m) { const need = /triple/i.test(m[3]) ? 3 : 2; return { w: +m[1], l: +m[2], what: `when he has a ${need === 3 ? "triple" : "double"}-double`, test: (row, k) => ["pts", "reb", "ast", "stl", "blk"].filter((x) => row[k[x]] >= 10).length >= need }; }
  return null;
}
/**
 * 0.227.0 (Utah's Peterson box, 12/3: "His 0.8 blocks per game rank in the 95th percentile among NBA guards, while his 20
 * combined steals and blocks…": his numbers after game 10; 22 games in he had 0.68 and 40): totals and averages a sentence
 * states for his season, which his box scores settle.
 *   "20 combined steals and blocks" (a sum of two stats), "0.8 blocks per game" / "averaging 4.2 assists" (his average)
 * -> [{ said, what, have(box, id) -> number | null, avg }]. Nothing for a stretch, a career or a run (NOT_A_SEASON_COUNT).
 */
// 0.362.0 (the 12/16 home page review, finding 5: "Dončić leads the NBA in scoring (35.9 PPG), while Reaves ranks 12th with a
// career-high 24.8 points per game", filed under Dončić, got "the box scores have 35.9 points a game this season, not 24.8"):
// a number belongs to the player nearest it. After "while / whereas / and / but <Name> ranks / is / has / averages …", the
// numbers are that player's, and the line's own player is not held to them.
const newSubject = (before) => /\b(?:while|whereas|and|but)\s+(?:[A-Z][\w.'’-]+\s+){1,3}(?:ranks?|is|has|leads?|averages?|sits?|adds?|posts?|contributes?)\b/.test(before);
export function seasonTotals(text) {
  const t = String(text || ""), out = [];
  if (NOT_A_SEASON_COUNT.test(t)) return out;
  const part = seasonPart(t);   // 0.285.0: the part of his season the number is about (off the bench, as a starter), or no check
  if (part === false) return out;
  const statOf = (w) => STAT.find(([, ws]) => new RegExp(`^(?:${ws})$`, "i").test(w))?.[0];
  const words = STAT.map(([, w]) => w).join("|");
  // his games (0.285.0: a few-seconds game is a game played), all of them or the part's
  const rows = (box, id, cut = null) => { const k = Object.fromEntries((box?.keys || []).map((x, i) => [x, i])); return k.min == null ? null : { k, rs: (box.games || []).filter((g) => g.pl?.[String(id)] && playedIn(g, String(id), k.min)).map((g) => g.pl[String(id)]).filter((r) => !cut || cut.test(r, k)) }; };
  // the part's number; when that differs from the one printed and the whole season's is the one printed, the whole season's
  const settle = (said, of) => (box, id) => { const mine = of(rows(box, id, part)); if (!part || mine === said) return mine; const all = of(rows(box, id)); return all === said ? all : mine; };
  // for a part: the whole season's number too, said beside the part's when neither is the one printed (which one the
  // sentence means can't be told, so the reader gets both)
  const whole = (of) => (part ? { all: (box, id) => of(rows(box, id)) } : {});
  const say = (what) => (part ? `${what} ${part.say}` : what);
  for (const m of t.matchAll(new RegExp(`(?<![\\d,.\\-/])(\\d{1,4})\\s+combined\\s+(${words})\\s+and\\s+(${words})\\b`, "gi"))) {
    const a = statOf(m[2]), b = statOf(m[3]);
    if (a && b) { const of = (R) => (R && R.rs.length ? R.rs.reduce((n, r) => n + (r[R.k[a]] || 0) + (r[R.k[b]] || 0), 0) : null); out.push({ said: +m[1], what: say(`combined ${m[2].toLowerCase()} and ${m[3].toLowerCase()}`), have: settle(+m[1], of), ...whole(of) }); }
  }
  for (const m of t.matchAll(new RegExp(`(?<![\\d,\\-/])(\\d{1,2}\\.\\d)\\s+(${words})\\s+(?:per game|a game|per contest)\\b(?!\\s+(?:on|off|in|from|as|when|with|against|at|during|over|per|via|after|before|out of)\\b)`, "gi"))) {   // not "2.4 assists per game on drives" (a part of his assists)
    const a = statOf(m[2]);
    if (newSubject(t.slice(0, m.index))) continue;   // 0.362.0: the number is another player's (below)
    if (a) { const of = (R) => (R && R.rs.length >= 3 ? Math.round((10 * R.rs.reduce((n, r) => n + (r[R.k[a]] || 0), 0)) / R.rs.length) / 10 : null); out.push({ said: +m[1], avg: true, what: say(`${m[2].toLowerCase()} a game`), have: settle(+m[1], of), ...whole(of) }); }
  }
  return out;
}
/** The team's record this season in his games that pass `test`. -> { w, l } or null without his rows or the scores. */
export function recordInSeason(box, id, test) {
  const k = Object.fromEntries((box?.keys || []).map((x, i) => [x, i]));
  if (k.min == null) return null;
  let w = 0, l = 0, rows = 0;
  for (const g of box.games || []) {
    const row = g.pl && g.pl[String(id)];
    if (!row || !playedIn(g, String(id), k.min)) continue;   // 0.285.0: a few-seconds game is a game played
    rows++;
    if (g.pf == null || g.pa == null) return null;
    try { if (test(row, k)) { if (g.pf > g.pa) w++; else l++; } } catch { return null; }
  }
  return rows ? { w, l } : null;
}
/** How many of his games this season pass `test`, and how many he has played. -> { have, played } or null without his rows. */
export function countInSeason(box, id, test) {
  const k = Object.fromEntries((box?.keys || []).map((x, i) => [x, i]));
  if (k.min == null) return null;
  let have = 0, played = 0;
  for (const g of box.games || []) { const row = g.pl && g.pl[String(id)]; if (!row || !playedIn(g, String(id), k.min)) continue; played++; try { if (test(row, k)) have++; } catch { return null; } }   // 0.285.0: playedIn
  return { have, played };
}

// ---------- When an undated feat happened (0.203.0) ----------
// The user, 11/30, of "Also tied a career-high with four steals." (Wizards), "His four made three-pointers tied his
// career-high." (Pelicans), "Queta is the first player in Celtics history with a game of at least 15 points, 10 rebounds,
// five assists and a perfect FG%." and Tatum's 21-point third quarter: "lacks requisite context" / "this could have been
// at any point". A one-game feat with no date gets the most recent game of his that has it, from the box scores (and the
// quarter lines, for a quarter). Null when the line has a date already, isn't one game, or no game of his has it.
const MONTH_DAY = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b|\b(?:last night|last game|tonight|yesterday|(?:on )?(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)\b/i;
// 0.227.0: or a game's shooting line in parentheses ("Smith (8-9 FG, 5-5 3FG) became the 11th center…", Chicago, undated:
// 11/11 vs SAS) and "in game"
const ONE_GAME = /\bcareer[- ]high\b|\bin a (?:single |regular[- ]season )?game\b|\bin game\b|\b(?:with )?a game of\b|\b(?:record|post|have|had|recorded|posted|tally|tallied) a game with\b|\bquarter\b|\bperfect (?:FG%|field-goal|from the field|shooting)|\(\d{1,2}-\d{1,2} (?:FG|3FG|3PT|FT)\b/i;
const QWORD = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4 };
const MON_ABBR = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
export const sayGame = (g) => `${MON_ABBR[+g.d.slice(5, 7) - 1]} ${+g.d.slice(8, 10)} ${g.home === false ? "at" : "vs."} ${g.opp}`;
const flatText = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function whenFeat(box, id, text, { quarter = null, anyNone = false } = {}) {
  if (!box?.games?.length || !id || !text || MONTH_DAY.test(text) || !ONE_GAME.test(text)) return null;
  if (/\baverag|\bper game\b|\bthis season\b.*\b(?:total|in all)\b|\bseason[- ]high\b(?![^.]*\bcareer\b)/i.test(text)) return null;
  const idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i]));
  const exact = statClaims(text).filter((c) => idx[c.stat] !== undefined);
  const floors = thresholdClaims(/\bin a (?:single )?game\b/i.test(text) ? text : text.replace(/\b(?:with )?a game (?:of|with)\b/i, "in a game with")).filter((t) => idx[t.stat] !== undefined);
  // 0.237.0: "… and 0 turnovers" (Harper, 12/4): a game without one; a box with no turnovers on file (the career box) can't say
  const noTov = /\b(?:0|zero|no) turnovers?\b/i.test(text) && idx.tov !== undefined;
  const perfect = /\bperfect (?:FG%|field-goal|from the field|shooting from the field)/i.test(text);
  const q = text.match(/\b(\d{1,2}) points in the (first|second|third|fourth|1st|2nd|3rd|4th) quarter\b/i);
  // A quarter's points aren't the game's: "21 points in the 3rd quarter" is checked on the quarter alone.
  const ex = q ? exact.filter((c) => !(c.stat === "pts" && c.n === +q[1])) : exact;
  if (!ex.length && !floors.length && !perfect && !q && !noTov) return null;
  if (q && !quarter) return null;
  // Joining a club ("became the first…", "one of three…", "the sixth player in NBA history to…") happened the first time he
  // did it; a career high tied or set is the latest time.
  const joined = /\b(?:first|one of|became|joins?|joined|youngest|oldest|fastest|\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:[\w-]+ ){0,4}(?:player|players|rookie|Celtic|Laker|to )/i.test(text) && !/\bcareer[- ]high\b/i.test(text);
  for (const g of [...box.games].sort((a, b) => (joined ? a.d.localeCompare(b.d) : b.d.localeCompare(a.d)))) {
    const row = g.pl?.[id];
    if (!row || !playedIn(g, id, idx.min)) continue;
    if (!ex.every((c) => row[idx[c.stat]] === c.n) || !floors.every((t) => row[idx[t.stat]] >= t.min)) continue;
    if (perfect && !(row[idx.fga] > 0 && row[idx.fgm] === row[idx.fga])) continue;
    if (noTov && row[idx.tov] !== 0) continue;
    if (q) { const line = quarter(g, id, QWORD[q[2].toLowerCase()]); if (!line || line[1] !== +q[1]) continue; }
    return { d: g.d, opp: g.opp, home: g.home, say: sayGame(g) };
  }
  // No game of his this season has it, and the claim is specific enough (two parts or more) to say so: it is from before.
  // Not said for a player with few of the team's games (one who came in a trade may have done it for his old team).
  const his = box.games.filter((g) => g.pl?.[id] && playedIn(g, id, idx.min)).length;
  // anyNone (0.237.0): the caller knows he played only for this team this season, so a player who missed games is no reason to doubt it
  return ex.length + floors.length + (perfect ? 1 : 0) + (q ? 1 : 0) + (noTov ? 1 : 0) >= 2 && (anyNone || his >= 0.8 * box.games.length) ? { none: true, say: "not this season" } : null;
}

// ---------- A dated game line against its box score (0.203.0) ----------
// The Spurs' notes, 11/30: "Victor Wembanyama went for 50 points, to go with 19 rebounds, 5 blocks and 4 steals in a win vs.
// New Orleans on Nov. 21"; the box score has 18 rebounds. Shown as printed, with the box score's number beside it. Only
// when the line names one date he played and every other number in it agrees, so it's plainly that game and that one stat.
const STAT_WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes", oreb: "offensive rebounds", fgm: "field goals made", fga: "field goals tried", fg3a: "threes tried", ftm: "free throws made", fta: "free throws tried" };
export function boxSays(box, id, text) {
  if (!box?.games?.length || !id || MULTI.test(text)) return null;
  const days = new Set();
  for (const m of text.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b(?!\s*[-–]\s*\d)|\b(\d{1,2})\/(\d{1,2})\b(?!\/)/gi)) {
    const mo = m[1] ? MON[m[1].toLowerCase()] : +m[3], dd = m[1] ? +m[2] : +m[4];
    for (const g of box.games) if (+g.d.slice(5, 7) === mo && +g.d.slice(8, 10) === dd) days.add(g.d);
  }
  if (days.size !== 1) return null;
  const g = box.games.find((x) => days.has(x.d)), idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i]));
  const row = g.pl?.[id];
  if (!row || !playedIn(g, id, idx.min)) return null;
  const claims = statClaims(text).filter((c) => idx[c.stat] !== undefined);
  if (claims.length < 3) return null;
  const off = claims.filter((c) => row[idx[c.stat]] !== c.n);
  if (off.length !== 1) return null;
  const c = off[0];
  return { d: g.d, stat: c.stat, said: c.n, box: row[idx[c.stat]], text: `Box check: the notes say ${c.n} ${STAT_WORD[c.stat] || c.stat} ${sayGame(g).replace(/^(\w+\.? \d+)/, "on $1")}; the box score has ${row[idx[c.stat]]}.` };
}

/** 0.204.0: the dates of a run of games a line claims without dates ("…in back-to-back games"), when his box scores have it. */
// 0.227.0 (Utah's "Peterson is also just the 12th teenager in NBA history to record five straight 20-point games", undated:
// his run was 11/6-11/13 and ended 11/15): "N straight X-point games" is found in his games too: the first such run for a
// club he joined ("the 12th … to record"), else the latest.
const RUN_PTS = /\b(\w+) (?:straight|consecutive) (\d{2})-point games\b/i;
export function whenRun(box, id, text) {
  if (!box || !id || MONTH_DAY.test(text)) return null;
  const rp = text.match(RUN_PTS), n = rp ? (WORDS[rp[1].toLowerCase()] ?? +rp[1]) : 0;
  if (rp && n >= 2 && n <= 30) {
    const idx = Object.fromEntries((box.keys || []).map((k, i) => [k, i])), min = +rp[2];
    const gs = [...box.games].sort((a, b) => a.d.localeCompare(b.d)).filter((g) => g.pl?.[id] && playedIn(g, id, idx.min));
    const runs = [];
    for (let i = 0; i + n <= gs.length; i++) if (gs.slice(i, i + n).every((g) => g.pl[id][idx.pts] >= min) && (i === 0 || gs[i - 1].pl[id][idx.pts] < min)) runs.push(gs.slice(i, i + n));
    if (!runs.length) return null;
    const joined = /\b(?:first|\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|one of|joins?|joined|became)\b/i.test(text);
    const r = joined ? runs[0] : runs[runs.length - 1], day = (d) => `${MON_ABBR[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
    let j = gs.indexOf(r[r.length - 1]); while (j + 1 < gs.length && gs[j + 1].pl[id][idx.pts] >= min) j++;
    if (j === gs.length - 1) return null;   // still going: a live run, not a past one
    return { d: r[r.length - 1].d, say: `${day(r[0].d)} to ${day(r[r.length - 1].d)}` };
  }
  if (!MULTI.test(text)) return null;
  const r = checkLine(box, text, { namedId: id });
  if (r.named !== "yes" || !r.span?.length) return null;
  const day = (d) => `${MON_ABBR[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
  return { d: r.span[r.span.length - 1], say: r.span.length === 2 ? `${day(r.span[0])} and ${day(r.span[1])}` : `${day(r.span[0])} to ${day(r.span[r.span.length - 1])}` };
}

/**
 * 0.288.1: the date of a notes line that has none of its own, from the sentence before it in the notes and from the
 * team's box scores, each checked against the other.
 *
 * The user, 12/8/26 (ruling 4 had left two Golden State lines on the list, "The 17-point win over the Lakers marks the
 * largest margin of victory after trailing by 25-or-more points since 1997-98 …" and "… the Warriors have had four
 * consecutive comeback wins after trailing by 10-or-more points …", because neither says when): "we have plenty of box
 * score information from this season to locate the correct game, but also it's definitely listed in the games notes near
 * the note itself. you need to be diligent in parsing the correct information". In the notes each is the second or third
 * sentence of a paragraph whose first sentence has the date ("On October 30 vs. the Lakers … the Warriors overcame a
 * 25-point deficit to win, 112-95."; "In four consecutive games (Oct. 30 - Nov. 5) the Warriors won after trailing by
 * 10-or-more points."). The reader drops those first sentences (they name no record), so the date went with them.
 *
 * gameClaim(text, team): what a sentence says about one of the team's games: the opponent (one other team named), the
 *   margin ("17-point win", "a 9-point loss") and the score ("112-95", both numbers 60 to 199). An opponent alone does
 *   not name a game ("21 of the last 40 meetings with the Pacers"; "tied with the Lakers for third"): a margin or a score
 *   has to be there.
 * datedFromNotes({ box, text, near, playerId }): `near` is the latest date of this season in a sentence just before this
 *   one (src/notes/narrative.js readHistory). When the line names a game, the team's games that fit it are found:
 *   the paragraph's date is used if it is one of them; with no paragraph date (or one that fits none), a single game that
 *   fits is used if the line says nothing of another season; otherwise no date. When the line names no game, the
 *   paragraph's date is used if the team played that day (and, for a line about a player, he played). `before`: the notes'
 *   own day; a game on it or after is not one they could mean.
 *   -> { d, how: "paragraph and box score" | "box score" | "paragraph" } or null.
 */
const CLAIM_OTHER_SEASON = /\b(?:19|20)\d\d(?:-\d\d)?\b|\blast (?:season|year)\b|\bin (?:the )?(?:playoffs|postseason|Finals)\b/i;
export function gameClaim(text, team = null) {
  const t = String(text || "");
  const others = new Set();
  for (const [tri, info] of Object.entries(TEAMS)) {
    if (tri === team) continue;
    const words = [info.nick, ...(info.alt || [])].filter(Boolean);
    if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t))) others.add(tri);
  }
  const mg = /\b(\d{1,2})-point (win|victory|triumph|loss|defeat)\b/i.exec(t);
  const sc = [...t.matchAll(/(?<![\d-])(\d{2,3})-(\d{2,3})(?![\d-])/g)].map((m) => [+m[1], +m[2]]).filter(([a, b]) => a >= 60 && a < 200 && b >= 60 && b < 200);
  return { opp: others.size === 1 ? [...others][0] : null, margin: mg ? +mg[1] : null, won: mg ? /win|victory|triumph/i.test(mg[2]) : null, score: sc.length === 1 ? [Math.max(...sc[0]), Math.min(...sc[0])] : null };
}
const FIRST_N_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const FIRST_N = /\bin (?:each of )?(?:his|their|her|the) first (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty) (?:career |NBA |pro |professional )*(?:games|contests|appearances)( (?:this season|of the season|of (?:the|this) campaign))?\b/i;

export function datedFromNotes({ box, text, near = null, playerId = null, before = null } = {}) {
  const games = (box?.games || []).filter((g) => g.pf != null && g.pa != null && (!before || g.d < before));   // only games the notes could know of
  // A rookie's feat "in his first four NBA games" was complete in his fourth game: his fourth game this season is his
  // fourth career game, so the box scores date it ("… the only Warriors rookies to ever have multiple double-doubles in
  // their first four NBA games": Lendeborg's fourth game, 10/26)
  // (0.288.1, Aaron Wiggins, Atlanta's notes of 11/9: "Knocked down 3+ three-pointers in each of his first three games
  // this season" is his third game this season, rookie or not)
  const fx = playerId ? FIRST_N.exec(text) : null, fn = fx && (fx[2] || /\brookies?\b/i.test(text)) ? fx : null;
  if (fn) {
    const n = /^\d+$/.test(fn[1]) ? +fn[1] : FIRST_N_WORDS[fn[1].toLowerCase()], k = (box.keys || []).indexOf("min");
    const mine = games.filter((g) => playedIn(g, String(playerId), k)).sort((a, b) => a.d.localeCompare(b.d));
    if (n && mine.length >= n) return { d: mine[n - 1].d, how: near === mine[n - 1].d ? "paragraph and box score" : "box score" };
    return null;
  }
  const c = gameClaim(text, box?.team || null), named = c.margin != null || !!c.score;
  if (named) {
    const fits = games.filter((g) => (!c.opp || g.opp === c.opp) && (c.margin == null || (Math.abs(g.pf - g.pa) === c.margin && (g.pf > g.pa) === c.won))
      && (!c.score || (Math.max(g.pf, g.pa) === c.score[0] && Math.min(g.pf, g.pa) === c.score[1])));
    if (near && fits.some((g) => g.d === near)) return { d: near, how: "paragraph and box score" };
    if (fits.length === 1 && !CLAIM_OTHER_SEASON.test(text.replace(/\bsince (?:the )?(?:19|20)\d\d(?:-\d\d)?\b[^.]*/gi, ""))) return { d: fits[0].d, how: "box score" };
    return null;
  }
  if (!near) return null;
  const g = games.find((x) => x.d === near);
  if (!g) return null;
  if (playerId) {
    // a line about a player: he played that day, and every number the line gives for one game is his that day ("His 13
    // assists set the single-game assist record for a center …"): otherwise the sentence before was about another game
    const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i])), row = g.pl?.[String(playerId)];
    if (!playedIn(g, String(playerId), k.min)) return null;
    const claims = statClaims(text);
    if (claims.length && !(row && claims.every((c) => k[c.stat] !== undefined && Math.round(row[k[c.stat]]) === c.n))) return null;
    return { d: near, how: claims.length ? "paragraph and box score" : "paragraph" };
  }
  return { d: near, how: "paragraph" };
}
/**
 * 0.370.136 (the 12/19 and 12/21 reviews: the Lakers' "Reaves … in Friday's 131-116 win at Minnesota", 12/18, stamped "(12/16 vs. MIN)"):
 * a date we add must fit what the sentence says of its game: the weekday, the score. -> true when it says neither.
 */
export function gameFits(text, g, row = null) {
  if (!g) return true;
  // 0.370.140 (the 12/16 review, finding 6: Dončić's "second career game with at least 45 points and 15 rebounds" dated 12/2, when he had
  // 12 rebounds; it is 11/1): his numbers that night reach every mark of the feat
  if (row) { const f = /\bgame with (?:at least )?((?:\d{1,2}\+? (?:points|rebounds|assists|steals|blocks)(?:, and |, | and )?){2,5})/i.exec(flatText(text)); if (f && [...f[1].matchAll(/(\d{1,2})\+? (points|rebounds|assists|steals|blocks)/gi)].some((x) => (row[{ points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk" }[x[2].toLowerCase()]] || 0) < +x[1])) return false; }
  const t = flatText(text), day = /\b(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day(?:['’]s|\s+night|\b)/i.exec(t), sc = /\b(\d{2,3})-(\d{2,3})(?: overtime| OT| home| road)? (?:win|loss|victory|defeat|triumph)\b/i.exec(t);
  if (day && ["sun", "mon", "tues", "wednes", "thurs", "fri", "satur"][new Date(`${g.d}T12:00:00Z`).getUTCDay()] !== day[1].toLowerCase()) return false;
  return !(sc && g.pf != null && Math.max(+sc[1], +sc[2]) >= 70 && (Math.max(g.pf, g.pa) !== Math.max(+sc[1], +sc[2]) || Math.min(g.pf, g.pa) !== Math.min(+sc[1], +sc[2])));
}
