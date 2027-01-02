/**
 * The briefing (0.66): one ranking over every candidate line for tonight's slate, for the top of the Watch List.
 * The user (11/14): "how do I extract the pertinent and relevant information to display on the main page to prepare
 * me for the evening slates… how can we highlight the obscure".
 *
 *   rank = the line's own score (how big / how rare, set by its detector)
 *        + who it's about (prominence 0-1: this season's points and minutes, or his name; whoWeight below, 0.205.0)
 *        − the kind of stat (0.264.0: a line about blocks or turnovers gets less of its subject's name than one about points)
 *        + applies tonight (0.263.0: the line is about tonight's opponent, or its condition is met by tonight's game)
 *        + out of line with the league (0.263.0: where the mark sits among every team's or player's: the worst of 30, the
 *          longest of anyone)
 *        + a national TV game
 *        + new today (first seen today; a line seen for days fades)
 *        + rare (a detector's "only / first / most since" flag)
 *        + in the news (0.70: the player, or failing that his team, in the last 72 hours' headlines; src/anticipate/buzz.js)
 *        + the ledger (0.138: src/anticipate/ledger.js): one line per claim, whichever detectors found it (two of them:
 *          a little more); a streak or mark whose numbers moved since the last day it was seen; a claim already at the
 *          top on the days just before with the same numbers fades
 *
 * Top 10: mixed (at most 3 from one game, 3 of one kind, 1 per player); no injuries, rest, TV or context lines there
 * (each game's card keeps those). Deep cuts: the rare and the big about lesser-known players, which would never beat
 * a star's line on prominence.
 */
import { buzzBoost } from "./buzz.js";
import { ledgerAdjust } from "./ledger.js";
const KEEP_OUT = new Set(["injury", "rest", "tv", "context"]);
/** Kinds whose age isn't a nightly repeat: a matchup (0.206.0), a record on pace and a title race (0.208.5). */
// 0.370.24 (the user, 12/18, of "Darius Acuff Jr. has scored 30+ against NOP all 3 times this season" at #91, marked down half a
// point as an old line because its key was first ranked on 12/13, the night of the third game: "why is this not higher? he's
// played them three times already out of a possible 4 ... and he's provided high output all three previous times this season
// while matched up with them tonight?"): a line about tonight's opponent ("vsopp") comes up only on the nights they meet, so
// like a matchup line it is not marked down for the days since it was first ranked
export const AGELESS = new Set(["matchup", "recpace", "title", "vsopp"]);
/** 0.126: an injury line reaches the top ten when one of its players is at least this prominent (tonight.json `stars`). */
export const STAR_OUT = 0.6;
/**
 * 0.126: kinds held to fewer than three of the ten. One shift line: on 11/19 two of them (a shooting slump and a
 * minutes bump) pushed out "MIL is 1-14, its worst start" and "SAS has the best record since 2004-05". The others stay
 * in their games' lists and on the Shifts table.
 */
export const KIND_CAP = { shift: 1, injury: 2 };   // two absences at most: a full build on 11/19 put three in the ten, two of them on top
const RARE_KINDS = new Set(["pstreak", "pace", "record"]);
/**
 * 0.205.0 (the user, 12/1, going through 600+ ranked lines "which is taking me all morning": "star outliers matter more than
 * bench player outliers. buzzy names"; "a jalen Brunson note that is tailored to the night's matchup or soon, has more
 * weight than Duncan Robinson … making his return or Jamison Battle without a free throw"; "I don't want you to completely
 * rehaul the formula"): who it's about counts for more, and more again the bigger the name (prominence^1.5, so 1.0 gives
 * WHO.w, 0.5 about a third of it, 0.25 an eighth); an outlier or form line (a stretch, a split, a cut, a run without
 * something) is worth more for a star and less for a reserve (WHO.outlier × (prominence − 0.6)); and a line about tonight's
 * opponent or matchup (vsopp, matchup) gets WHO.tonight (0.263.0: now the "applies tonight" part, APPLY.w, below).
 */
/**
 * 0.207.0 (the user, 12/1, asked whether "star with a zero" lines should rank higher, Draymond Green's no points in 77.6
 * 4th-quarter minutes being ~108th: "yes to star with zero"): a line whose point is that a player had none of something
 * (`zero: true`, set by the detector that wrote it, never read from the words: a 4th-quarter or clutch stretch with
 * none, a scoreless run, a miss run or drought, a first career game without, a return with no points) gets
 * WHO.zero × (prominence − 0.5) / 0.5: the full amount for the biggest names, nothing for a player at 0.5 or below, so a
 * reserve's zero (his normal) doesn't climb.
 *
 * 0.208.2 (the user, 12/1, of Marcus Smart's "hasn't attempted a free throw in 5 straight games" rising to 10th beside
 * Draymond Green's 4th-quarter zero: "they are different metrics"; "name recognition, stat, outlier, and comparison to
 * league average/other teams/other players/past performance are responsible for importance"; "Marcus Smart's history of
 * free throw attempts does make this an isolated incident"): the push is also scaled by the stat (ZERO_STAT: points
 * count fully, a made field goal or three, a rebound or an assist less, an attempt, a steal or a block least) and by how
 * unusual the zero is against his own past, where the detector measured it (`zero.chance`: 1 in 100 or commoner adds
 * nothing, 1 in 1,000 or rarer the full amount: the 4th-quarter oddities' own bar). The detector gives `zero: { stat, chance }`.
 */
export const ZERO_STAT = { pts: 1, fgm: 0.8, fg3m: 0.6, reb: 0.6, ast: 0.6, ftm: 0.4, fta: 0.3, fga: 0.3, fg3a: 0.3, stl: 0.3, blk: 0.3, tov: 0.2 };
const zeroRare = (chance) => (chance == null ? 1 : Math.max(0, Math.min(1, -Math.log10(Math.max(chance, 1e-12)) - 2)));
export const WHO = { w: 1.6, outlier: 0.8, edge: 0.5, zero: 2.0, legend: 0.3 };   // legend: 0.212.0, a comparison with a legend (src/anticipate/legends.js; the build marks l.legend)
export const TEAM_TONIGHT = 0.8;
const OUTLIER_KINDS = new Set(["shift", "split", "sit", "pstreak", "slump", "form", "checkpoint", "fourth", "luck", "zero", "zeros"]);
export const zeroWeight = (l, prom) => (l.zero && l.player ? WHO.zero * (Math.max(0, prom - 0.5) / 0.5) * (ZERO_STAT[l.zero.stat] ?? 1) * zeroRare(l.zero.chance) : 0);
export const whoWeight = (l, prom) => WHO.w * Math.pow(Math.max(0, prom), 1.5) + (l.player && OUTLIER_KINDS.has(l.kind) ? WHO.outlier * (prom - 0.6) : 0) + zeroWeight(l, prom);
/**
 * 0.263.0 (the user, 12/6, of "Josh Hart's teams have won 14 straight against the Wizards" at 201st on a night the Knicks
 * played them, and "LAC is 0-11 against teams over .500" at 207th on a night it played one: "that has immediate application
 * due to the matchup, and compared to other similar streaks, it's an outlier for active players"; "it's clearer the worst
 * mark of any team given the data"; "things specific to that day or matchup with data points on the opposite ends that are
 * interesting"; and 12/1: "name recognition, stat, outlier, and comparison to league average/other teams/other players/past
 * performance are responsible for importance"). Two parts of a line's rank, asked of every line the same way:
 *
 *   applies tonight (APPLY.w): the line is about tonight's opponent (a matchup line: 0.3 inside "who" until now), or its
 *     condition is met by tonight's game: a record against winning teams on a night the opponent is one, a home or road
 *     record at that venue, a split on the side tonight falls on. The detector says so (`applies: true`; a situational
 *     split's `tonight` becomes it in tonight.js). Never read from the words.
 *   out of line with the league (OUT.w × outExtreme): where the mark sits among its own kind, given by the detector as
 *     `out: { place, of }`: 1st of 30 teams, 8th of 740 players' runs. First in a pool of OUT.minPool or more counts in
 *     full, 2nd and 3rd for OUT.byPlace; in a pool of OUT.bigPool or more, the top OUT.pctFull counts in full, fading to
 *     nothing at OUT.pctNone. Claude proposed 0.8 for each; the user, shown tonight's first 50 before and after: "Start
 *     slightly conservative", so 0.6 each, and no lift for the page's Matchups group. For the user to move.
 */
/**
 * 0.264.0 (the user, 12/6: "type of stat where points is way more valuable than something like turnovers"; and of the list,
 * where "Austin Reaves hasn't blocked a shot in 10 straight games" sat 11th on his name: "Start on all three"): the kind of
 * stat a line is about, for every line that carries one, not only a star's zero. The scale is the one the user set for zeros
 * on 12/1 (ZERO_STAT: points 1 … turnovers 0.2). It takes STAT.share of the name's lift off, in proportion to how little the
 * stat counts: a big name lifts a line about blocks less than a line about points; a reserve's line hardly moves. The
 * detector names the stat (`stat`, or a zero line's `zero.stat`); a line with none, or about something not on the scale, is
 * left alone. Never read from the words.
 */
export const STAT = { share: 0.4 };
export const statValue = (l) => { const k = l.stat ?? l.zero?.stat; if (typeof k !== "string") return null; const key = /pts$/.test(k) ? "pts" : k; return key in ZERO_STAT ? ZERO_STAT[key] : null; };
export const statPart = (l, who) => { const v = statValue(l); return v == null || !(who > 0) ? 0 : -STAT.share * (1 - v) * who; };
// 0.298.0 (rulings 1 and 2; the user, 12/8, of Pascal Siakam's line without Tyrese Haliburton on a night Haliburton
// played: "i think it makes sense to weigh things differently. but also, the wide disparity is notable whether the team is
// playing or not ... not that is needs to ne out of the spotlight entirely, but any changes to the formula will likely
// decrease its point total"; and of "TOR 0-7 vs. the 9 best records" against Charlotte: "same as #1 ... the notes potency
// is less since they aren't playing a team that night with a top 7 record"): a line whose condition is known NOT to hold
// tonight (`applies: false`: the teammate plays; the opponent is not in the group, on the side that makes the line) gets
// no "applies tonight" part. It is not cut. Both lines had been given the part: Siakam's because Haliburton had missed the
// team's last game (the detector's sign that he is out), Toronto's because every matchup line got it by its kind. Taking
// back the 0.6 is the whole change for now (the user, 12/6: "Start slightly conservative"); APPLY.no, a further cut for
// such a line, starts at 0, for him to move.
export const APPLY = { w: 0.6, no: 0 };
export const OUT = { w: 0.6, minPool: 10, byPlace: [1, 0.6, 0.35], bigPool: 100, pctFull: 0.01, pctNone: 0.1 };
const TONIGHT_KINDS = new Set(["matchup", "vsopp", "collide"]);
export const appliesTonight = (l) => l.applies !== false && (l.applies === true || TONIGHT_KINDS.has(l.kind));
export function outExtreme(o) {
  if (!o || !(o.place >= 1) || !(o.of >= OUT.minPool) || o.place > o.of) return 0;
  const byPlace = OUT.byPlace[o.place - 1] ?? 0;
  const byPct = o.of >= OUT.bigPool ? Math.max(0, Math.min(1, 1 - Math.log10(o.place / o.of / OUT.pctFull) / Math.log10(OUT.pctNone / OUT.pctFull))) : 0;
  return Math.round(Math.max(byPlace, byPct) * 100) / 100;
}
const strip = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\d.,%]+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();
export const lineKey = (l) => l.key || `${l.kind}|${l.team}|${l.player || ""}|${strip(l.text).slice(0, 90)}`;

const dayDiff = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/**
 * all: tonightCandidates().all; games: [{ away, home }]; stars: { name: 0-1 }; nationalGames: Set of "AWY@HOM";
 * seen: { key: "YYYY-MM-DD" first seen }; today.
 * -> { top: [line+], deep: [line+], seen }
 */
/** 0.208.10: how prominent a line's subject is (a star out, a player's prominence, a team line about tonight's matchup). */
/** 0.208.14: a star's long absence: prominence, games missed in a row, impact.js's cut and the star's, the age floor. */
export const LONG_OUT = { star: 0.9, missed: 3, fresh: 0.6, starFresh: 0.8, age: -0.5 };
export function promOf(l, stars = {}, starOut = 0) {
  return starOut || (l.player ? (stars[l.player] ?? 0.3) : l.kind === "matchup" || l.kind === "collide" || l.kind === "tv" ? TEAM_TONIGHT : 0.5);
}
/**
 * 0.208.10: a line's rank, the home page's formula in one place (the ranked list and the game cards both use it): the
 * detector's score, who it is about, the matchup edge, national TV, new or old, rare, the news, the ledger.
 */
export function lineRank(l, opts = {}) {
  return Object.values(lineRankParts(l, opts)).reduce((a, b) => a + b, 0);
}
/** 0.252.0 (the user, 12/5: "I'd also like to see the score or weight for the notes on the command center"): lineRank's
 *  pieces, by name, so the page can show what put a line where it is. Their sum is lineRank. */
export const RANK_PART = { score: "detector score", who: "who it's about", stat: "kind of stat", applies: "applies tonight", outlier: "out of line with the league", edge: "matchup edge", tv: "national TV", top: "both teams near the top", back: "against his former team", fresh: "new or old", rare: "rare", news: "in the news", ledger: "seen before / updated", legend: "vs a legend" };
/** 0.370.169 (the user, 1/2/27: "for the vs. a legend portion, not all legends are equal. a generalization needs to be scaled for the
 *  greats down to the players no longer in the league"): what a comparison is worth by the tier of the name in it
 *  (src/anticipate/legends.js legendTiers). The three numbers were put to him that night ("those 4 sound fine"); a line marked
 *  with no tier keeps WHO.legend. */
export const LEGEND_W = { 1: 0.6, 2: 0.35, 3: 0.15 };
/** 0.370.169 (the user, 1/2/27: "so many types of notes that new or old detraction may work against some that should continue to be
 *  spotlighted despite being considered stale"): for the kinds below, the markdown for age counts from the day the line's numbers
 *  last moved (the ledger's `moved`), not from the day its sentence was first seen. "New today" is still only a line's first day.
 *  Which kinds is mine and his to change: a hot or cold run ("35+ points in 3 straight"), a distance to a mark (a milestone, a
 *  record chase), a run of leading his team, and a team's own run or tally. Left out on purpose, measured on the 1/2/27 slate:
 *  every kind (an average moves with every game: 520 of 623 marked-down lines would have lost the markdown), and the two kinds
 *  whose numbers move every night he plays without the story moving, "streak" (a long standing run at a low bar: with it in,
 *  "10+ points in 248 straight games" and four like it stood in the first 17 and one took a record line's place on a game's
 *  card) and "pace" (a total through N games). */
export const AGE_FROM_CHANGE = new Set(["pstreak", "milestone", "record", "lead", "venue", "team"]);
export const staleOf = (l, claim, age, today) => (AGE_FROM_CHANGE.has(l.kind) && claim?.moved && today ? Math.max(0, Math.min(age, dayDiff(claim.moved, today))) : age);
/** The non-zero pieces, rounded to hundredths, for the page: { score: 4.2, who: 0.81, … } */
export const compactParts = (P) => Object.fromEntries(Object.entries(P).filter(([, v]) => Math.abs(v) >= 0.005).map(([k, v]) => [k, Math.round(v * 100) / 100]));
export function lineRankParts(l, { prom = 0.5, age = 0, stale = age, national = false, tv = null, top = 0, back = 0, news = 0, led = 0 } = {}) {
  // a team line that sets one side's numbers against the other's (an edge, a run against a run) is the matchup itself
  const edge = l.edge && !l.player ? WHO.edge : 0;
  // 0.208.14 (the user, 12/2, of Stephen Curry's and Anthony Edwards's absences at #791 and #604: "compromise on stars and meet
  // in the middle of the two options"): a star's long absence (3+ straight) is marked down half as much on both counts: the
  // absence score's cut for a long absence (src/injuries/impact.js: ×0.6, here ×0.8) and the age markdown (−0.5, not −1)
  const starLong = l.kind === "injury" && prom >= LONG_OUT.star && (l.missed || 0) >= LONG_OUT.missed;
  const score = starLong ? (l.score || 0) * (LONG_OUT.starFresh / LONG_OUT.fresh) : (l.score || 0);
  const fresh0 = age === 0 ? 0.35 : AGELESS.has(l.kind) ? 0 : stale >= 7 ? -1 : stale >= 3 ? -0.5 : 0, fresh = starLong ? Math.max(fresh0, LONG_OUT.age) : fresh0;
  const rare = l.rare || RARE_KINDS.has(l.kind) ? 0.3 : 0;
  const who = whoWeight(l, prom);
  return { score, who, stat: statPart(l, who), applies: appliesTonight(l) ? APPLY.w : l.applies === false ? -APPLY.no : 0, outlier: OUT.w * outExtreme(l.out), edge, tv: tv ?? (national ? 0.25 : 0), top, back, fresh, rare, news, ledger: led, legend: l.legend ? LEGEND_W[l.legendTier] ?? WHO.legend : 0 };
}
export function briefing({ all, games = [], stars = {}, nationalGames = new Set(), seen = {}, today, topN = 10, deepN = 5, buzz = null, ledger = null, tvOf = null, topOf = null, backOf = null }) {
  // 0.370.169: what a game adds to every line of it (tvOf, topOf: Map "AWAY@HOME" -> number; src/anticipate/gameweight.js) and what a
  // player's game against a team he left adds to his own lines (backOf(line) -> number). A game with no entry in tvOf is worth
  // the old flat 0.25 when it is in nationalGames.
  const gameParts = (l, game) => ({ national: nationalGames.has(game), tv: tvOf?.has(game) ? tvOf.get(game) : null, top: topOf?.get(game) || 0, back: backOf ? backOf(l) || 0 : 0 });
  const gameOf = new Map();
  for (const g of games) { gameOf.set(g.away, `${g.away}@${g.home}`); gameOf.set(g.home, `${g.away}@${g.home}`); }
  const next = {};
  for (const [k, d] of Object.entries(seen || {})) if (today && dayDiff(d, today) <= 30) next[k] = d;
  const scored = [];
  for (const l of all || []) {
    // 0.138: one line per claim: the claim's best line speaks for it; the others are the same story found again.
    const claim = ledger?.of?.get(l) || null;
    if (claim && claim.best !== l) continue;
    // 0.126 (the user was asked on 11/19 whether a star's absence belongs up top; "you can work on the other things"):
    // an injury line is let in when it is about a star listed out or doubtful. Other injury lines stay in the game cards.
    const starOut = l.kind === "injury" && /^(out|doubtful)$/i.test(l.status || "") ? Math.max(0, ...(l.who || []).map((n) => stars[n] ?? 0)) : 0;
    // 0.206.0: a team's national-TV record in tonight's national game is a matchup fact (the Knicks 1-6, 12/1); a player's
    // national-TV split stays in the game card
    if ((KEEP_OUT.has(l.kind) && starOut < STAR_OUT && !(l.kind === "tv" && !l.player)) || !gameOf.has(l.team)) continue;
    const key = lineKey(l);
    // 0.125: a notes line carries the day the notes first printed it (firstSeen); that wins over the day this wording
    // was first ranked, so a check or tag added in front of an old sentence is not "new today".
    const first = [l.firstSeen, next[key] || today, claim?.first].filter(Boolean).sort()[0];
    next[key] = first;
    // an absence is as old as the games he has already missed (about two days a game), however new the wording
    const age = Math.max(today ? dayDiff(first, today) : 0, l.kind === "injury" ? 2 * (l.missed || 0) : 0);
    // 0.206.0 (the user, 12/1, of Portland's 16.5-point drop against the top 5 defenses at #557 with Minnesota, the 1st
    // defense, tonight: "the matchup alone being tonight boosts the importance of the stat"): a team line about tonight's
    // matchup counts as much as a well-known player's (TEAM_TONIGHT), and every tonight line, team or player, gets the "applies tonight" part (APPLY.w; WHO.tonight until 0.263.0)
    const prom = promOf(l, stars, starOut);
    // 0.206.0: a matchup line is told only on a night its opponent fits (Portland against a top-5 defense), so its age isn't
    // a nightly repeat: it isn't marked down for it (#557 on 12/1 with Minnesota, the 1st defense, in town)
    // 0.208.5: nor a franchise record on pace (it gets more real as the season goes; on 12/1 Klay Thompson's, tracked as a game-card
    // line since 11/22, came in at 268th with a week's markdown on its first day in the list) or a title race (told only on
    // the nights its leaders meet)
    const game = gameOf.get(l.team);
    const parts = lineRankParts(l, { prom, age, stale: staleOf(l, claim, age, today), ...gameParts(l, game), news: buzzBoost(l, buzz), led: ledgerAdjust(claim) });
    const rank = Object.values(parts).reduce((a, b) => a + b, 0);
    const inNews = l.player && buzz?.players?.[l.player] ? buzz.players[l.player] : 0;
    scored.push({ ...l, game, prom, age, news: inNews, rank: Math.round(rank * 100) / 100, w: compactParts(parts), key, claim: claim?.key || null, status: claim ? (claim.isNew && !(l.agedDays > 0) ? "new" : claim.changed ? "updated" : "seen") : null,   /* 0.370.13 (the 12/17 review, finding 12; his ruling 4 of 12/8): a dated happening already ageing through its shelf is never marked New, however newly its sentence is printed */ sources: claim ? claim.kinds.length : 1 });
  }
  scored.sort((a, b) => b.rank - a.rank);
  // 0.208.10: the same rank for every line of tonight's game cards (the user, 12/1, of lines ranked in the home page's top 30
  // missing from their game's card: "Yes" to ranking the cards like the home page). A line the ranked list leaves out (an
  // absence of a lesser name, a TV split, a claim's other wordings) is ranked by the same formula here.
  const byKey = new Map(scored.map((l) => [l.key, l.rank]));
  const rankOf = (l) => {
    const key = lineKey(l);
    if (byKey.has(key)) return byKey.get(key);
    const starOut = l.kind === "injury" && /^(out|doubtful)$/i.test(l.status || "") ? Math.max(0, ...(l.who || []).map((n) => stars[n] ?? 0)) : 0;
    const first = [l.firstSeen, next[key] || today].filter(Boolean).sort()[0];
    const age = Math.max(today ? dayDiff(first, today) : 0, l.kind === "injury" ? 2 * (l.missed || 0) : 0);
    return Math.round(lineRank(l, { prom: promOf(l, stars, starOut), age, stale: staleOf(l, ledger?.of?.get(l) || null, age, today), ...gameParts(l, gameOf.get(l.team)), news: buzzBoost(l, buzz) }) * 100) / 100;
  };
  const pick = (list, n, { perGame, perKind }) => {
    const out = [], g = {}, k = {}, p = new Set();
    for (const l of list) {
      if (out.length >= n) break;
      const names = l.player ? [l.player] : l.who || [];   // an absence line names one or two players: one line each
      if ((g[l.game] || 0) >= perGame || (k[l.kind] || 0) >= (KIND_CAP[l.kind] ?? perKind) || names.some((n) => p.has(n))) continue;
      out.push(l); g[l.game] = (g[l.game] || 0) + 1; k[l.kind] = (k[l.kind] || 0) + 1; for (const n of names) p.add(n);
    }
    return out;
  };
  // 0.125: a line about something that has ended (a notes streak the box scores say is over) is never a top storyline.
  const live = scored.filter((l) => !l.ended);
  const top = pick(live, topN, { perGame: Math.max(3, Math.ceil(topN / Math.max(1, games.length)) + 1), perKind: 3 });
  const taken = new Set(top.map((l) => l.key)), topPlayers = new Set(top.map((l) => l.player).filter(Boolean));
  // Deep cuts: lesser-known players (or a team), rare or big, by their own score (prominence doesn't count here).
  const deepPool = live.filter((l) => !taken.has(l.key) && !topPlayers.has(l.player) && l.prom < 0.45 && (l.rare || RARE_KINDS.has(l.kind) || (l.score || 0) >= 3) && l.age < 7)
    .sort((a, b) => (b.score || 0) + (b.rare ? 0.3 : 0) - ((a.score || 0) + (a.rare ? 0.3 : 0)));
  const deep = pick(deepPool, deepN, { perGame: 2, perKind: 2 });
  // 0.147.0: the whole ranked pool, no caps (the user, 11/24: "there shouldn't be a cap regardless of how many games are
  // played a night. the important information should rise to the front"). The Spotlight and the ranked list read it.
  return { top, deep, seen: next, ranked: live, rankOf };
}

/** A line's words without the status the storylines add behind it ("… · questionable tonight"). */
export const sameLine = (text) => String(text || "").replace(/ · (?:questionable|probable|doubtful) tonight$/i, "").trim();
/** 0.370.136, 0.370.138: a find that sets an Out player's own season against the league is off the list ("Luka Dončić has 4 games with 40+
 *  points and 10+ assists this season. Every other player combined has 1"; his ruling of 12/14); his place within a group by totals stays
 *  ("Cameron Boozer among rookies this season, by totals …"; his rulings of 12/8 and 12/14), and so does a club of several players. */
export const findsTonight = (finds, out) => (finds || []).filter((l) => !l.player || /^find\|group\|/.test(l.key || "") || (l.members?.length || 0) > 1 || !out(l));
/** 0.159.0: the league-wide finds that tonight's lines don't already say (same words; tonight's copy carries its game).
 *  0.208.6 (the user's 12/1 review of the home page): "Karl-Anthony Towns leads the NBA in rebounding … he has never led
 *  the league" said again what tonight's title line says ("is 1st in rebounding … it would be his first rebounding title");
 *  a first-time leader find goes when tonight has the title line for that player and stat (the game card's rule, withoutRepeats). */
export function withoutTonights(finds, tonight) {
  const said = new Set((tonight || []).flatMap((l) => [l.text, ...(l.absorbed || []), ...(l.absorbed && l.was ? [l.was] : [])]).map((t) => sameLine(t)));   // 0.227.0: and what a merged line took in; 0.297.0: and a merged line's own words before the merge
  const titled = new Set((tonight || []).filter((l) => l.kind === "title" && l.key && l.player).map((l) => `${l.player}|${l.key.split("|")[1]}`));
  return (finds || []).filter((l) => {
    if (said.has(sameLine(l.text))) return false;
    const f = /^find\|first\|[^|]+\|(\w+)$/.exec(l.key || "");
    return !(f && titled.has(`${l.player}|${f[1]}`));
  });
}
