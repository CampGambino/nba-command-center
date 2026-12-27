/**
 * Notes sentences counted again from the box scores, for the shapes the checks in facts.js don't read (0.370.133).
 *
 * The user, 12/26/26, of the daily review's findings: "what's the point of finding the errors if nothing is done to fix
 * them"; then "start fixing now". The sentences are the ones the review of 12/26 found contradicted with nothing said beside
 * them (claude/site-review-2026-12-26.md, findings 1, 2, 6 and 8). His ruling of 12/4 stands for all of them: when our box
 * scores contradict a notes count or rank, the page shows our number, and the notes' words stay.
 *
 *   everyGameTeams   "one of four teams in the NBA with 10+ 3-pointers made in every game this season"
 *   stocksRank       "ranking eighth in the NBA in combined steals and blocks" (a game and in total: either may be meant)
 *   monthDoubles     "tied for the most triple-doubles in the NBA during the month of December"
 *   monthRank        "tied for 7th in the NBA with 34 3PM in December"
 *   teamTotal        "rank fourth in the league in total steals with 241 on the season"
 *   needsTo          "needs 23 points (2,977) to reach 3,000 career points"
 *   recordWhen       "The Mavericks are 12-4 when Risacher scores 10-or-more points"
 *   guessedRecord    "His team is now 8-2 when he scores 25+ all-time" under a name taken from the paragraph
 *   highElsewhere    "a career-high nine assists" when his only such game was in an earlier season
 *   passing          "Kyrie Irving (1,925) is 6 3-pointers away from passing J.R. Smith (1,930)", "one game away from tying Alex English (837)"
 *   threesWins       "13-2 when making 15+ threes, the second most wins in the NBA"
 *   homeAtThisPoint  "have also played 15 home games at this point in the season, going 10-5"
 *   noBackToBack     "not lost consecutive games since …, the longest active streak in the NBA"
 *   benchRun         "has outscored the opponents' second unit in 23 straight games"
 *   sinceRank        "Since Nov. 23, Randle is 7th in the NBA with 347 total points"
 *   leaderNow        who is next behind a season's leader, from the box scores and not the notes' own list
 *   recordWhenEver   "Denver is 8-0 all-time when Murray has eight or more threes made"
 *   quarterHigh      "the most points in a single quarter in his career (17) and the most by any Grizzlies player in a quarter this season"
 *   franchiseAverage a franchise-history average under a player who has nothing like it (LeBron James's under Bronny James)
 *   oldWindow        "won its first eight road games", "Through 24 games this season", "in his first four NBA games"
 *   closedYears      "Over a three-season span from 2021-22 through 2023-24, Landale was one of three players …"
 */
import { gamesOf } from "./career.js";
import { more } from "./countmore.js";

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const num = (w) => NUM[String(w).toLowerCase()] ?? parseInt(String(w).replace(/,/g, ""), 10);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const fmt = (n) => n.toLocaleString("en-US"), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const flat = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
const last = (n) => flat(n).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop();
const MONTH = { january: "01", february: "02", march: "03", april: "04", october: "10", november: "11", december: "12" };
const MON_RE = "(January|February|March|April|October|November|December)";
const N = "\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen";
const ORDW = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d{1,2}(?:st|nd|rd|th)";
const STATS = [["fg3m", "3-pointers?(?: made)?|three-pointers?(?: made)?|threes|3PM", "threes"], ["pts", "points?|PTS", "points"], ["reb", "rebounds?|REB", "rebounds"], ["ast", "assists?|AST", "assists"], ["stl", "steals?|STL", "steals"], ["blk", "blocks?|BLK", "blocks"], ["fgm", "field goals?(?: made)?|FGM", "field goals"]];
const SW = STATS.map((x) => x[1]).join("|"), statOf = (w) => STATS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(w));

/** A count over a closed window of games keeps its place this many days (the notes' own standing shelf, facts.js SHELF.standing). */
export const OLD_WINDOW = 14;

/** Where v stands in a list (1 = most), and how many are level with it. */
const placeIn = (vs, v) => ({ place: 1 + vs.filter((x) => x > v + 1e-9).length, level: vs.filter((x) => Math.abs(x - v) <= 1e-9).length });
const fits = (p, said) => said >= p.place && said <= p.place + p.level - 1;
const sayPlace = (p) => `${p.level > 1 ? "tied for " : ""}${ord(p.place)}`;

export function everyGameTeams(text, league, own) {
  const m = new RegExp(`\\bone of (${N}) teams (?:in the (?:NBA|league) )?(?:with|to (?:make|have|record)) (?:at least )?(\\d{1,3})\\+? (?:or more )?(${SW}) (?:made )?in every (?:single )?game this season\\b`, "i").exec(flat(text));
  const st = m && statOf(m[3]);
  if (!st || !league?.teams) return null;
  const teams = Object.entries(league.teams).filter(([, T]) => T.rows?.length && T.rows.every((r) => (r[st[0]] || 0) >= +m[2])).map(([t]) => t).sort();
  return { said: num(m[1]), have: teams.length, teams, ok: teams.includes(own), what: `${m[2]}+ ${st[2]} in every game` };
}
export function stocksRank(text, league, own) {
  const m = new RegExp(`\\brank(?:s|ed|ing)? (?:tied for )?(${ORDW}) in the (?:NBA|league) in combined (?:steals and blocks|blocks and steals)\\b`, "i").exec(flat(text));
  const T = league?.teams;
  if (!m || !T?.[own]) return null;
  const all = Object.values(T).filter((x) => x.gp), v = (x) => (x.stl + x.blk) / x.gp, me = T[own];
  return { said: num(m[1]), avg: Math.round(10 * v(me)) / 10, game: placeIn(all.map(v), v(me)), total: placeIn(all.map((x) => x.stl + x.blk), me.stl + me.blk) };
}
/** Each player's games in one calendar month of this season: name -> { id, sum(stat), n(test) }. */
function monthRows(league, month) {
  const P = new Map();
  for (const T of Object.values(league?.teams || {})) for (const r of T.rows || []) if (r.d.slice(5, 7) === month) for (const p of r.pl || []) (P.get(p.id) || P.set(p.id, { name: p.name, g: [] }).get(p.id)).g.push(p);
  return P;
}
export function monthDoubles(text, league, playerId) {
  const m = new RegExp(`\\bmost (triple|double)-doubles in the (?:NBA|league) (?:during|in) (?:the month of )?${MON_RE}\\b`, "i").exec(flat(text));
  if (!m || !playerId) return null;
  const P = monthRows(league, MONTH[m[2].toLowerCase()]), need = /triple/i.test(m[1]) ? 3 : 2, cnt = (x) => x.g.filter((p) => p.n >= need).length;
  const me = P.get(String(playerId));
  if (!me) return null;
  const all = [...P.values()].map((x) => ({ name: x.name, n: cnt(x) })).sort((a, b) => b.n - a.n), mine = cnt(me);
  return { mine, top: all[0], place: placeIn(all.map((x) => x.n), mine), kind: `${m[1].toLowerCase()}-doubles`, month: m[2] };
}
export function monthRank(text, league, box) {
  const t = flat(text), m = new RegExp(`\\b(${ORDW}) in the (?:NBA|league) with (\\d{1,3}) (${SW}) in ${MON_RE}\\b`, "i").exec(t), st = m && statOf(m[3]);
  if (!st || !["pts", "reb", "ast", "stl", "blk", "fg3m"].includes(st[0])) return null;
  // the player the sentence names, by the whole name (the line may be filed under the team)
  const ids = Object.entries(box?.names || {}).filter(([, n]) => t.includes(flat(n))).map(([id]) => id);
  const P = monthRows(league, MONTH[m[4].toLowerCase()]), me = ids.length === 1 ? P.get(String(ids[0])) : null;
  if (!me) return null;
  const sum = (x) => x.g.reduce((a, p) => a + (p[st[0]] || 0), 0), have = sum(me);
  return { said: num(m[1]), saidN: +m[2], have, place: placeIn([...P.values()].map(sum), have), word: st[2], month: m[4], name: me.name };
}
/** 0.370.135: each player's games since a day of this season, over all his teams: id -> { name, g }. */
function rowsSince(league, from) {
  const P = new Map();
  for (const T of Object.values(league?.teams || {})) for (const r of T.rows || []) if (r.d >= from) for (const p of r.pl || []) (P.get(p.id) || P.set(p.id, { name: p.name, g: [] }).get(p.id)).g.push(p);
  return P;
}
const KEPT = ["pts", "reb", "ast", "stl", "blk", "fg3m"], total = (x, k) => x.g.reduce((a, p) => a + (p[k] || 0), 0);
/** "Since Nov. 23, Julius Randle is … 7th in the NBA with 347 total points"; "7th in the NBA with 347 points over the past month (since 11/23)" */
export function sinceRank(text, league, playerId) {
  const t = flat(text), a = new RegExp(`\\b(${ORDW}) in the (?:NBA|league) with ([\\d,]+) (?:total )?(${SW})\\b`, "i").exec(t), st = a && statOf(a[3]);
  const d = /\bsince (?:(Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})|(\d{1,2})\/(\d{1,2}))\b(?!\s*,?\s*(?:19|20)\d\d)/i.exec(t);
  if (!st || !KEPT.includes(st[0]) || !d || !playerId || !league?.through) return null;
  const mon = d[1] ? { jan: 1, feb: 2, mar: 3, apr: 4, oct: 10, nov: 11, dec: 12 }[d[1].toLowerCase()] : +d[3], y = +league.through.slice(0, 4), start = +league.through.slice(5, 7) >= 9 ? y : y - 1;
  const from = `${mon >= 9 ? start : start + 1}-${String(mon).padStart(2, "0")}-${String(+(d[2] || d[4])).padStart(2, "0")}`;
  const P = rowsSince(league, from), me = P.get(String(playerId));
  if (!me || from > league.through) return null;
  const have = total(me, st[0]);
  return { said: num(a[1]), saidN: num(a[2]), have, place: placeIn([...P.values()].map((x) => total(x, st[0])), have), word: st[2], name: me.name, from };
}
/** Who is next behind a season's leader by today's box scores, when the line's own number is his season total ("276 assists … leading the league"). */
export function leaderNow(text, league, playerId) {
  const m = new RegExp(`\\b([\\d,]{2,5}) (?:total )?(${SW})\\b`, "i").exec(flat(text)), st = m && statOf(m[2]);
  if (!st || !KEPT.includes(st[0]) || !playerId || !league?.teams) return null;
  const P = rowsSince(league, ""), me = P.get(String(playerId)), have = me && total(me, st[0]);
  if (!me || have !== num(m[1])) return null;
  const rest = [...P].filter(([id]) => id !== String(playerId)).map(([, x]) => ({ name: x.name, n: total(x, st[0]) })).sort((x, y) => y.n - x.n);
  return { have, word: st[2], name: me.name, next: rest[0], place: placeIn([have, ...rest.map((x) => x.n)], have) };
}
export function teamTotal(text, league, own) {
  const m = new RegExp(`\\brank(?:s|ed)? (?:tied for )?(${ORDW}) in the (?:NBA|league) in total (steals|blocks|assists|rebounds|points) with ([\\d,]+) (?:on the|this) season\\b`, "i").exec(flat(text)), st = m && statOf(m[2]);
  const T = league?.teams;
  if (!st || !T?.[own]) return null;
  const have = T[own][st[0]];
  // 0.370.141: a number under half the team's is one player's ("Is ranked 12th in the NBA in total steals with 38 on the season", on his own bio
  // page with no name in it: how is "bio", which 0.370.140's test for a named player passed over)
  if (num(m[3]) < have / 2) return null;
  return { said: num(m[1]), saidN: num(m[3]), have, place: placeIn(Object.values(T).map((x) => x[st[0]]), have), word: st[2] };
}
export function needsTo(text, { box, cbox, playerId }) {
  const m = new RegExp(`\\bneeds (\\d[\\d,]*) (?:more )?(games?|${SW}) \\(([\\d,]+)\\) to reach ([\\d,]+) career\\b`, "i").exec(flat(text));
  if (!m || !playerId || !cbox || !box) return null;
  const st = /^game/i.test(m[2]) ? ["gp", "", "games"] : statOf(m[2]), G = st && gamesOf(playerId, { box, cbox });
  if (!G?.length) return null;
  const v = (g) => (st[0] === "gp" ? 1 : g.v(st[0]));
  if (G.some((g) => v(g) == null)) return null;
  let run = 0, on = null; const target = num(m[4]);
  for (const g of G) { run += v(g); if (!on && run >= target) on = g.d; }
  // behind only: our total is above the notes'
  // and only by exactly his latest game or games: a difference no games add up to is a difference of sources too (Kyrie Irving's
  // assists, ours one above Basketball Reference's and the notes'; the user, 12/4: a one-off is "possibly wrong", not "wrong")
  const now = gamesOf(playerId, { box }), said = num(m[3]), G0 = [...now].reverse(); let back = 0, exact = false;
  for (const g of G0) { back += v(g); if (v(g) > 0 && back === run - said) { exact = true; break; } if (back > run - said) break; }
  return exact ? { said, have: run, target, left: target - run, on, word: st[2] } : null;
}
/**
 * 0.370.142: the day a sentence was first printed: under its own words, or as the opening of a longer printing of it (Giddey's half of 11/18 was
 * first read on 11/20 with one more sentence after it, and on 12/19 alone). seen: { key: day } (history/notes-facts); key: the same words as keyOf.
 */
export function firstPrinted(seen, key) {
  let day = seen?.[key] || null;
  if (key.length >= 40) for (const [k, d] of Object.entries(seen || {})) if (d && k.startsWith(`${key} `) && (!day || d < day)) day = d;
  return day;
}
/**
 * 0.370.142 (the 12/7 to 12/23 reviews: Norman Powell's "first player in the NBA this season to score 30-plus points without missing from
 * inside the arc" of 10/28, Giddey's 131st Chicago game of 11/2 and his 10-10-5 half of 11/18, all three on the page of 12/26): a line that
 * tells one thing that happened once and gives no date. It is at least as old as the day it was first printed (history/notes-facts),
 * and goes by that day when nothing better dates it. Not a standing place, an average, a count of games, a run, or a line the
 * notes' own "settled by" mark explains.
 */
export function oneOff(text) {
  const t = flat(text), own = t.replace(/\((?:other|previous|most|record|high|last)\b[^)]*\)|\bsince (?:[A-Z][a-z]{2,8}\.? \d{1,2}(?:, \d{4})?|\d{1,2}\/\d{1,2})/gi, " ");
  if (/\b(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d|\b\d{1,2}\/\d{1,2}\b|\bsettled by\b|\blast night\b|\btonight\b|\baverag|\bper game\b|\bcurrently\b|\branks?\b|\bon pace\b|\baway from\b|\b(?:needs?|shy|short) \b|\b(?:straight|consecutive)\b|\bseries\b|\ball-time (?:leader|record)\b/i.test(own)) return null;
  if (/\btwo games of \d+\+ bench points this season\b/i.test(own)) return "the second of two games";
  if (/\bin \d{2,3} games\) is the (?:\w+-)?fastest\b|\b(?:is|was|became) the (?:\w+-)?fastest player\b/i.test(own)) return "a mark reached once";
  if (/\b(?:is|was|became) (?:also )?(?:just )?(?:the|only the) (?:first|only|\w+(?:st|nd|rd|th)|second|third) [^.;]{0,90}?\bto (?:record|score|have|post|notch|tally|register|make|grab|log|produce|dish)(?: out)? (?:a |an |at least |more than |\d)/i.test(own)
    && /\b(?:in a (?:single[- ])?(?:game|half|quarter)|(?:a|an) (?:\w+[- ]){0,3}(?:half|quarter|game|triple-double)|without missing)\b/i.test(own) && !/\bgames\b/i.test(own)) return "one game";
  // "In the first half, Williamson posted 11 points …"; "His 20 points against the Trail Blazers are tied for the most he has scored against
  // Portland"; "His four steals are his most in a game"; "The Knicks 8-for-8 start is tied for the 13th longest"
  if (/^In the (?:first|second|third|fourth) (?:half|quarter), [A-Z][\w.'-]+(?: [A-Z][\w.'-]+)? (?:posted|scored|recorded|had|tallied)\b/.test(own) || /^(?:His|Her) (?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (?:points|rebounds|assists|steals|blocks|threes)\b[^.;]{0,50}\b(?:are|were|is|was|tied|matched) (?:tied for )?(?:his|her|the) most\b/i.test(own) || /^The [\w ]{3,20} \d{1,2}-for-\d{1,2} start\b/.test(own)) return "one game";
  if (/\bmultiple\b/i.test(own)) return null;
  if (/^(?:[A-Z][\w.'-]+ ){0,3}(?:also )?(?:tied|matched|set|tallied|scored|recorded|posted|notched|made|grabbed|led|reached|blocked)\b/.test(own) && !/\b(?:has|have|is|are|now|leads?|games|times)\b/i.test(own) && /\b(?:career|season|franchise|quarter|half|record|history)\b/i.test(own)) return "one game";
  return null;
}
export function recordWhen(text, box) {
  const t = flat(text), m = new RegExp(`\\bare (\\d{1,2})-(\\d{1,2}) when ([A-Z][\\w'.-]+(?: [A-Z][\\w'.-]+)?) (?:scores?|has|records?|grabs?|dishes|makes) (?:at least )?(\\d{1,2})(?:\\+|-or-more| or more)? (${SW})\\b`).exec(t), st = m && statOf(m[5]);
  if (!st || !box?.games || !/\+|or-more|or more|at least/.test(m[0]) || /\ball-time\b|\bcareer\b|\bsince\b|\blast season\b|\bat home\b|\bon the road\b/i.test(t)) return null;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const ids = Object.entries(box.names || {}).filter(([, n]) => last(n) === last(m[3])).map(([id]) => id);
  if (ids.length !== 1) return null;
  const G = box.games.filter((g) => g.pl?.[ids[0]]?.[k.min] > 0 && (g.pl[ids[0]][k[st[0]]] || 0) >= +m[4]), w = G.filter((g) => g.pf > g.pa).length;
  const said = `${+m[1]}-${+m[2]}`, have = `${w}-${G.length - w}`;
  // one that is a few games behind; a much smaller or larger count is a count of something else
  return G.length > +m[1] + +m[2] && G.length - (+m[1] + +m[2]) <= 5 && w >= +m[1] && G.length - w >= +m[2] ? { said, have, what: `${m[4]}+ ${st[2]}`, name: box.names[ids[0]] } : null;
}
export function guessedRecord(text, { box, cbox, playerId }) {
  const m = new RegExp(`\\b(\\d{1,3})-(\\d{1,3}) when he (?:scores|has|records|grabs) (\\d{1,2})\\+? (?:or more )?(${SW}|all-time)`, "i").exec(flat(text));
  if (!m || !playerId || !cbox) return null;
  const st = statOf(m[4]) || STATS[1], G = gamesOf(playerId, { box, cbox }).filter((g) => (g.v(st[0]) || 0) >= +m[3]), said = +m[1] + +m[2];
  return G.length < said ? { said, have: G.length, what: `${m[3]}+ ${st[2]}` } : null;
}
export function highElsewhere(text, { box, cbox, playerId }) {
  const t = flat(text);
  if (!playerId || !cbox || !box || /\b(?:aver|per game|a game|this season|last season|streak|straight|consecutive|ti(?:ed|es|ing)|match)|\b(?:19|20)\d\d\b|\b\d{1,2}\/\d{1,2}\b|\b(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d/i.test(t)) return null;
  const m = new RegExp(`\\bcareer[- ](?:high|best) (${N}) (${SW})\\b`, "i").exec(t), st = m && statOf(m[2]);
  if (!st) return null;
  const n = num(m[1]), G = gamesOf(playerId, { box, cbox }), now = gamesOf(playerId, { box });
  const hit = G.filter((g) => (g.v(st[0]) || 0) >= n), exact = hit.filter((g) => g.v(st[0]) === n);
  if (!now.length || !exact.length || now.some((g) => (g.v(st[0]) || 0) >= n)) return null;
  const g = exact[exact.length - 1];
  return { d: g.d, say: `his ${n} ${st[2]} came ${md(g.d)}/${g.d.slice(2, 4)} ${g.home === false || g.home === 0 ? "at" : "vs."} ${g.opp}` };
}
export function closedYears(text, today) {
  const m = /\b(?:from|between) (?:the )?((?:19|20)\d\d)-(\d\d) (?:through|to|and|until) (?:the )?((?:19|20)\d\d)-\d\d\b/.exec(flat(text)), y = +String(today || "").slice(0, 4), cur = +String(today || "").slice(5, 7) >= 8 ? y : y - 1;
  return m && today && +m[3] < cur && /\bone of (?:only |just )?[\w-]+ (?:[\w'-]+ ){0,3}(?:players|teams|guards|forwards|centers)\b/i.test(text) && !/\bthis season\b/i.test(text) ? { to: `${m[3]}-${String(+m[3] + 1).slice(2)}` } : null;
}

/** Our total against the total a countdown to a name implies. Behind only, and only by exactly his latest games. */
export function passing(text, { box, cbox, playerId }) {
  const t = flat(text), m = new RegExp(`\\b(${N}) (${SW}|games?|baskets?) (?:made )?(?:away )?from (tying|passing|surpassing) ([A-Z][\\w.'-]+(?: [A-Z][\\w.'-]+){1,2}) \\(([\\d,]+)\\)`).exec(t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten) (?=3-point|three-point|game|point|rebound|assist|steal|block)/i, (x) => x.toLowerCase()));
  if (!m || !playerId || !box || !cbox) return null;
  const st = /^game/i.test(m[2]) ? ["gp", "", "games"] : /^basket/i.test(m[2]) ? null : statOf(m[2]);
  if (!st) return null;
  // a franchise's list counts his games for this team only: every game on file must be with it (none against it before)
  const old = gamesOf(playerId, { cbox });
  if (/\b(?:franchise|team|club) history\b|\bfranchise's\b|\bin [A-Z][a-z]+s? history\b/.test(t) && !/\bNBA history\b/.test(t) && (old.length < 40 || old.some((g) => g.opp === box.team))) return null;
  const v = (g) => (st[0] === "gp" ? 1 : g.v(st[0])), G = gamesOf(playerId, { box, cbox });
  if (!G.length || G.some((g) => v(g) == null)) return null;
  const target = num(m[5]), said = target - num(m[1]) + (m[3] === "tying" ? 0 : 1), have = G.reduce((a, g) => a + v(g), 0);
  return have > said && behindBy(gamesOf(playerId, { box }), v, have - said) ? { said, have, target, name: m[4], word: st[2] } : null;
}
const behindBy = (now, v, d) => { let back = 0; for (const g of [...now].reverse()) { back += v(g); if (v(g) > 0 && back === d) return true; if (back > d) return false; } return false; };
export function threesWins(text, league, own) {
  const t = flat(text), m = /\b(\d{1,2})-(\d{1,2}) when making (\d{2})\+ (?:threes|3-pointers|three-pointers)\b/i.exec(t) || /\b(\d{1,2}) wins when making ()(\d{2})\+ (?:threes|3-pointers|three-pointers)\b/i.exec(t);
  const at = new RegExp(`\\b(?:the )?(?:(${ORDW})[- ])?most (?:such )?wins\\b`, "i").exec(t), T = league?.teams;
  if (!m || !at || !T?.[own]) return null;
  const rec = Object.fromEntries(Object.entries(T).map(([k, x]) => { const g = (x.rows || []).filter((r) => r.fg3m >= +m[3] && r.opp != null), w = g.filter((r) => r.pts > r.opp).length; return [k, { w, l: g.length - w }]; }));
  const place = placeIn(Object.values(rec).map((x) => x.w), rec[own].w), more = Object.entries(rec).filter(([, x]) => x.w > rec[own].w).sort((a, b) => b[1].w - a[1].w).map(([k, x]) => `${k} ${x.w}-${x.l}`);
  return { said: at[1] ? num(at[1]) : 1, place, more, mark: +m[3], now: `${rec[own].w}-${rec[own].l}`, saidW: +m[1], w: rec[own].w };
}
export function homeAtThisPoint(text, box) {
  const m = new RegExp(`\\bplayed (${N}) (home|road) games at this point in the season, going (\\d{1,2})-(\\d{1,2})\\b`, "i").exec(flat(text));
  if (!m || !box?.games) return null;
  const G = box.games.filter((g) => g.pf != null && !g.n && !!g.home === /home/i.test(m[2])), w = G.filter((g) => g.pf > g.pa).length;
  return G.length > num(m[1]) ? { n: G.length, w, l: G.length - w, where: m[2].toLowerCase(), said: num(m[1]) } : null;
}
export function noBackToBack(text, league, own) {
  if (!/\bnot (?:lost|dropped) (?:consecutive|back-to-back|two straight) games since\b[^]*\blongest active streak in the (?:NBA|league)\b/i.test(flat(text)) || !league?.teams?.[own]) return null;
  const run = (rows) => { const L = [...rows].filter((r) => r.opp != null).sort((a, b) => a.d.localeCompare(b.d)).map((r) => r.pts < r.opp); let i = L.length - 1; while (i > 0 && !(L[i] && L[i - 1])) i--; return { n: i > 0 ? L.length - 1 - i : L.length, all: !(i > 0) }; };
  const R = Object.fromEntries(Object.entries(league.teams).map(([t, T]) => [t, run(T.rows || [])]));
  const more = Object.entries(R).filter(([t, r]) => t !== own && r.n > R[own].n).sort((a, b) => b[1].n - a[1].n);
  return { now: R[own].n, more: more.map(([t, r]) => `${t} ${r.n}${r.all ? " (all season)" : ""}`), place: more.length + 1 };
}
/** "Denver is 8-0 all-time when Murray has eight or more threes made" (the 12/25 review, finding 3: 9-0), over every game of his career on file. */
export function recordWhenEver(text, { box, cbox }) {
  const t = flat(text), m = new RegExp(`\\bis (?:now )?(\\d{1,3})-(\\d{1,3}) all-time when ([A-Z][\\w'.-]+(?: [A-Z][\\w'.-]+)?) (?:scores?|has|records?|grabs?|dishes|makes|made|had|tall(?:y|ies|ied)) (?:at least )?(${N})(?:\\+|-or-more| or more)? (${SW})\\b`).exec(t), st = m && statOf(m[5]);
  if (!st || !box?.games || !cbox || !/\+|or-more|or more|at least/.test(m[0]) || /\b(?:playoffs?|postseason|at home|on the road|since)\b/i.test(t)) return null;
  const ids = Object.entries(box.names || {}).filter(([, n]) => last(n) === last(m[3])).map(([id]) => id);
  if (ids.length !== 1) return null;
  const G = gamesOf(ids[0], { box, cbox }).filter((g) => (g.v(st[0]) || 0) >= num(m[4])), said = +m[1] + +m[2];
  if (!G.length || G.some((g) => g.win == null)) return null;
  const w = G.filter((g) => g.win).length, l = G.length - w;
  return G.length > said && G.length - said <= 5 && w >= +m[1] && l >= +m[2] ? { said: `${+m[1]}-${+m[2]}`, have: `${w}-${l}`, what: `${num(m[4])}+ ${st[2]}`, name: box.names[ids[0]], last: G.at(-1).d } : null;
}
export function benchRun(text, league, own, box) {
  const m = /\boutscored (?:the |their )?(?:opponents?'?s?'?|opposing(?: teams?'?s?'?)?) (?:second units?|bench(?:es)?|reserves) in (\d{1,2}) (?:straight|consecutive) games\b/i.exec(flat(text));
  if (!m || !league?.teams?.[own] || !box?.games) return null;
  let n = 0;
  const G = [...box.games].sort((a, b) => a.d.localeCompare(b.d));
  for (let i = G.length - 1; i >= 0; i--) { const g = G[i], me = league.teams[own].rows?.find((r) => r.d === g.d), op = league.teams[g.opp]?.rows?.find((r) => r.d === g.d); if (!me || !op || me.bench == null || op.bench == null) return null; if (me.bench <= op.bench) break; n++; }
  return { said: +m[1], now: n, last: G[G.length - 1]?.d };
}
/** Every quarter his team's players have had this season (`quarter`: a player's line for quarter k, [seconds, points …]). */
export function quarterHigh(text, { box, playerId, quarter }) {
  const m = /\bmost points in a (?:single )?quarter in his career \((\d{2})\)[^.]*\bmost by any [A-Z][a-z]+ player in a quarter this season\b/i.exec(flat(text));
  if (!m || !quarter || !playerId || !box?.games) return null;
  const said = +m[1], top = []; let read = 0;
  for (const g of box.games) for (const id of Object.keys(g.pl || {})) for (const k of [1, 2, 3, 4]) { const x = quarter(g, id, k); if (!x) continue; read++; if (x[1] >= said) top.push({ id, name: box.names?.[id], d: g.d, k, pts: x[1], opp: g.opp }); }
  if (!read) return null;
  top.sort((a, b) => b.pts - a.pts || b.d.localeCompare(a.d));
  const high = top[0], others = [...new Set(top.filter((x) => x.pts === said && x.id !== String(playerId)).map((x) => x.name))];
  return !high || (high.pts === said && !others.length) ? null : { said, high, others };
}
export function franchiseAverage(text, { box, cbox, playerId, player }) {
  const t = flat(text);
  if (!playerId || !cbox || !/\b(?:franchise|team|club) history\b/i.test(t) || /\bthis season\b/i.test(t) || (player && t.includes(flat(player)))) return null;
  const said = [...t.matchAll(/\b(points|rebounds|assists|steals|blocks) per game \((\d{1,2}\.\d)\)/gi)].map((x) => ({ stat: statOf(x[1])[0], v: +x[2] })), G = gamesOf(playerId, { box, cbox });
  if (!said.length || !G.length) return null;
  const avg = (s) => G.reduce((a, g) => a + (g.v(s) || 0), 0) / G.length;
  return said.every((s) => avg(s.stat) < 0.6 * s.v) ? { said } : null;
}
/** A count over a window of games that closed a while ago: -> { d, what } with the day its last game was played. */
export function oldWindow(text, { box, cbox, playerId, quarter = null }) {
  const t = flat(text), G = (box?.games || []).filter((g) => g.pf != null).sort((a, b) => a.d.localeCompare(b.d));
  if (!G.length) return null;
  let m = !playerId && new RegExp(`\\bwon (?:its|their) first (${N}) (home|road) games(?: this season)?\\b`, "i").exec(t);
  if (m) { const v = G.filter((g) => !g.n && !!g.home === /home/i.test(m[2])), g = v[num(m[1]) - 1]; return g && v.length > num(m[1]) ? { d: g.d, what: `the ${ord(num(m[1]))} ${m[2].toLowerCase()} game` } : null; }
  m = !playerId && /^through (\d{1,2}) games this season\b/i.exec(t);
  if (m) { const g = G[+m[1] - 1]; return g && G.length > +m[1] ? { d: g.d, what: `game ${m[1]}` } : null; }
  // "the first team to start a season 0-3 and then win their next eight games" is settled at the 11th (12/7, 12/14 reviews: the Warriors, 11/11)
  m = !playerId && new RegExp(`\\bstart (?:a|the) season (\\d{1,2})-(\\d{1,2}) and then win (?:its|their) next (${N}) games\\b`, "i").exec(t);
  if (m) { const n = +m[1] + +m[2] + num(m[3]), g = G[n - 1]; return g && G.length > n ? { d: g.d, what: `the ${ord(n)} game` } : null; }
  m = playerId && cbox && new RegExp(`\\b(?:in|through|over) (?:his|her) first (${N}) (?:(?:NBA|career) )?games\\b(?! (?:of|this|as|with|in))`, "i").exec(t);
  if (m) { const all = gamesOf(playerId, { box, cbox }), g = all[num(m[1]) - 1]; return g && all.length > num(m[1]) ? { d: g.d, what: `his ${ord(num(m[1]))} career game` } : null; }
  // 0.370.136: whole months that are over ("to average at least 16.0 points … over the months of October and November")
  m = new RegExp(`\\b(?:over|in|during|for|through) the months? of ${MON_RE}(?:(?:,| and|, and) ${MON_RE})*`, "i").exec(t);
  if (m) { const ms = [...m[0].matchAll(new RegExp(MON_RE, "gi"))].map((x) => MONTH[x[0].toLowerCase()]), end = G.filter((g) => ms.includes(g.d.slice(5, 7))).at(-1), y = ms.at(-1); return end && G.at(-1).d.slice(0, 7) > end.d.slice(0, 7) && G.some((g) => g.d.slice(5, 7) === y) ? { d: end.d, what: "the last game of those months" } : null; }
  // one game's feat with no date of its own, when exactly one of his games this season fits (the 12/7 to 12/23 reviews: Pritchard's "19 in
  // the third quarter" of 10/26, Powell's "30-plus points without missing from inside the arc" of 10/28, Beringer's "4+ steal/4+ block
  // game" of 11/23). Not a line that prints a date, counts such games or says "this season".
  // 0.370.142: "the first player in the NBA this season to …" is one game too: "this season" is the first's, not a count's
  const one = /\bfirst (?:player|rookie|center|guard|forward|reserve)\b[^.;]{0,30}\bthis season\b/i.test(t) ? t.replace(/\bthis season\b/gi, " ") : t;
  if (!playerId || /\b(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d|\b\d{1,2}\/\d{1,2}\b|\baverag|\bper game\b|\bthis season\b|\bstraight\b|\bconsecutive\b|\bgames\b|\btimes\b|\b(?:\d+(?:st|nd|rd|th)|second|third|fourth|fifth) (?:career )?(?:such )?game\b/i.test(one)) return null;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i])), id = String(playerId), his = G.filter((g) => g.pl?.[id]?.[k.min] > 0), only = (f, what) => { const h = his.filter(f); return h.length === 1 ? { d: h[0].d, what } : null; };
  m = new RegExp(`\\b(\\d{2})(?: points| of (?:his|her) \\d{2} points)? in the (first|second|third|fourth) quarter\\b`, "i").exec(t);
  if (m && quarter) return only((g) => quarter(g, id, num(m[2]))?.[1] === +m[1], `his ${m[1]}-point ${m[2].toLowerCase()} quarter`);
  m = /\b(\d{2})(?:\+|-plus)? points without missing (?:a shot )?(?:from )?inside the arc\b/i.exec(t);
  if (m && k.fga != null && k.fg3a != null) return only((g) => { const r = g.pl[id], a = r[k.fga] - r[k.fg3a]; return r[k.pts] >= +m[1] && a > 0 && a === r[k.fgm] - r[k.fg3m]; }, "that game");
  m = /\b(\d{1,2})\+? steals?\s?\/\s?(\d{1,2})\+? blocks? game\b/i.exec(t);
  if (m && k.stl != null) return only((g) => g.pl[id][k.stl] >= +m[1] && g.pl[id][k.blk] >= +m[2], "that game");
  return null;
}

/** Runs last, on lines the other checks left with nothing said against the box scores. Mutates and returns the lines. */
export function recount(lines, { box = null, cbox = null, league = null, today = null, quarter = null, clutch = null, allTime = null, lastResults = null, seenOf = null, isStar = null } = {}) {
  const cache = {}, own = box?.team || null, thru = league?.through ? ` through ${md(league.through)}` : "";
  for (const l of lines || []) {
    if (!l.text || l.pastSeason || l.wrongWho) continue;
    const cy = closedYears(l.text, today);
    if (cy) { l.pastSeason = { why: `a club over past seasons (through ${cy.to}): nothing this season can change it` }; continue; }
    if (l.playerId && l.how !== "named") {
      const g = guessedRecord(l.text, { box, cbox, playerId: l.playerId });
      if (g) { l.wrongWho = `credited to ${l.player}, who has ${g.have} career game${g.have === 1 ? "" : "s"} of ${g.what}, not ${g.said}`; continue; }
    }
    const ow = oldWindow(l.text, { box, cbox, playerId: l.playerId, quarter }), age = ow && today ? Math.round((Date.parse(today) - Date.parse(ow.d)) / 864e5) : 0;
    if (age > OLD_WINDOW) { l.pastSeason = { why: `past one-off (${ow.what} was ${md(ow.d)}, ${age} days ago)`, d: ow.d }; continue; }
    // not by the reader's paragraph date: Coward's half of "last night" (12/20) had carried 11/13 from the paragraph beside it
    const once = !ow && today && !l.feat?.d && !/box score/.test(l.dated?.how || "") ? oneOff(l.printed || l.text) : null, days = once ? [l.firstSeen, seenOf?.(l.text), l.printed && seenOf?.(l.printed)].filter(Boolean).sort() : [], first = days[0] || null, since = first ? Math.round((Date.parse(today) - Date.parse(first)) / 864e5) : 0;
    if (since > (isStar?.(l.playerId) ? Math.round(OLD_WINDOW * 1.5) : OLD_WINDOW)) { l.pastSeason = { why: `past one-off (${once}, with no date; first printed ${md(first)}, ${since} days ago)`, d: first }; continue; }
    const fa = franchiseAverage(l.text, { box, cbox, playerId: l.playerId, player: l.player });
    if (fa) { l.wrongWho = `credited to ${l.player}, whose career averages are nowhere near the numbers in it`; continue; }
    const he = highElsewhere(l.text, { box, cbox, playerId: l.playerId });
    if (he) { l.pastSeason = { why: `an earlier season's game (${he.say})`, d: he.d }; continue; }
    const br = benchRun(l.text, league, own, box);
    if (br) {
      if (br.now === br.said) { l.tag = `Active streak · ${br.now}`; l.hook = { text: "", live: true }; } else if (br.now > br.said) { l.tag = `Now ${br.now} straight`; l.hook = { text: `The notes are behind: the box scores have it at ${br.now} straight through ${md(br.last)}.`, live: true }; } else { l.tag = "Streak over"; l.hook = { text: `Not active: the box scores have ${br.now} through ${md(br.last)}, not ${br.said}.`, live: false }; }
      l.recounted = true; continue;
    }
    // 0.370.140: the other counts a sentence makes (src/notes/countmore.js); a line of another season goes
    const mo = more(l, { box, cbox, league, quarter, clutch, allTime, lastResults }, cache), behind = l.countCheck || /check:|notes are behind/i.test(l.hook?.text || "");
    if (mo?.past) { l.pastSeason = { why: mo.past }; continue; }
    if (mo && !(behind && l.hook?.text)) { l.hook = { text: mo.note, live: false }; if (mo.tag) l.tag = mo.tag; l.recounted = true; continue; }
    if (behind) continue;
    const say = (note, tag = null, whole = false) => { l.hook = l.hook && !whole ? { ...l.hook, text: `${l.hook.text ? `${l.hook.text} ` : ""}${note}` } : { text: note, live: false }; if (tag) l.tag = tag; l.recounted = true; };
    const eg = everyGameTeams(l.text, league, l.team && typeof l.team === "string" ? l.team : own);
    if (eg && eg.ok && eg.have !== eg.said) { say(`Count check: ${eg.have === 1 ? "it is the only team" : `${eg.have} teams have`} ${eg.what}${thru} by the box scores (${eg.teams.join(", ")}), not ${eg.said}.`, eg.have === 1 ? "Only one this season" : `1 of ${eg.have} this season`); continue; }
    const sr = stocksRank(l.text, league, own);
    if (sr && !fits(sr.game, sr.said) && !fits(sr.total, sr.said)) { say(`Rank check: the box scores have ${own} ${sayPlace(sr.game)} in steals and blocks a game (${sr.avg.toFixed(1)}) and ${sayPlace(sr.total)} in total${thru}, not ${ord(sr.said)}.`, `${sr.game.level > 1 ? "T-" : ""}${ord(sr.game.place)} in NBA`); continue; }
    const mdb = monthDoubles(l.text, league, l.playerId);
    if (mdb && mdb.mine < mdb.top.n) { say(`Count check: ${mdb.top.name} has ${mdb.top.n} ${mdb.kind} in ${mdb.month}${thru}; ${last(l.player)} has ${mdb.mine}, ${sayPlace(mdb.place)}.`, `${mdb.place.level > 1 ? "T-" : ""}${ord(mdb.place.place)} in NBA in ${mdb.month}`); continue; }
    const mr = monthRank(l.text, league, box);
    if (mr && (mr.have !== mr.saidN || !fits(mr.place, mr.said))) { say(`Rank check: with ${mr.have} ${mr.word} in ${mr.month}, ${last(mr.name)} is ${sayPlace(mr.place)}${thru} by the box scores, not ${ord(mr.said)}.`, `${mr.place.level > 1 ? "T-" : ""}${ord(mr.place.place)} in NBA in ${mr.month}`); continue; }
    const sk = sinceRank(l.text, league, l.playerId);
    if (sk && (sk.have !== sk.saidN || !fits(sk.place, sk.said))) { say(`Rank check: with ${fmt(sk.have)} ${sk.word} since ${md(sk.from)}, ${last(sk.name)} is ${sayPlace(sk.place)} in the NBA${thru} by the box scores, not ${ord(sk.said)}.`, `${sk.place.level > 1 ? "T-" : ""}${ord(sk.place.place)} in NBA over a stretch`); continue; }
    const ln = l.tag === "Leads NBA" && l.hook?.race?.rank === 1 && l.hook.race.scope !== "history" ? leaderNow(l.text, league, l.playerId) : null;
    if (ln?.next) {
      if (ln.next.n > ln.have) say(`Rank check: ${ln.next.name} has ${fmt(ln.next.n)} ${ln.word}${thru}; ${last(ln.name)} is ${sayPlace(ln.place)} with ${fmt(ln.have)}.`, `${ln.place.level > 1 ? "T-" : ""}${ord(ln.place.place)} in NBA`, true);
      else { l.hook = { ...l.hook, text: ln.next.n === ln.have ? `Level with ${ln.next.name} at ${fmt(ln.have)}${thru}.` : `Leads ${ln.next.name} by ${fmt(ln.have - ln.next.n)} (${fmt(ln.have)} to ${fmt(ln.next.n)}${thru}).` }; l.recounted = true; }
      continue;
    }
    const tt = l.playerId && l.how === "named" ? null : teamTotal(l.text, league, own);   // 0.370.140: "Zion Williamson is ranked 12th … in total steals with 38" is his, not the team's
    if (tt && (tt.have !== tt.saidN || !fits(tt.place, tt.said))) { say(`${tt.have > tt.saidN ? "The notes are behind" : "Count check"}: the box scores have ${fmt(tt.have)} ${tt.word}, ${sayPlace(tt.place)}${thru}, not ${fmt(tt.saidN)} and ${ord(tt.said)}.`, `${tt.place.level > 1 ? "T-" : ""}${ord(tt.place.place)} in NBA`); continue; }
    const nt = needsTo(l.text, { box, cbox, playerId: l.playerId });
    if (nt) { say(nt.left <= 0 ? `The notes are behind: he passed ${fmt(nt.target)} on ${md(nt.on)} and has ${fmt(nt.have)} career ${nt.word}.` : `The notes are behind: the box scores have him at ${fmt(nt.have)} career ${nt.word}, ${fmt(nt.left)} from ${fmt(nt.target)}.`, null, true); continue; }
    const ps = passing(l.text, { box, cbox, playerId: l.playerId });
    if (ps) { const d = ps.target - ps.have; say(`The notes are behind: the box scores have him at ${fmt(ps.have)} career ${ps.word}, ${d > 0 ? `${d} from tying ${ps.name}` : d === 0 ? `level with ${ps.name}` : `past ${ps.name}`} (${fmt(ps.target)}).`, null, true); continue; }
    const tw = threesWins(l.text, league, own);
    if (tw && (!fits(tw.place, tw.said) || tw.w !== tw.saidW)) { say(`Rank check: ${own} is ${tw.now} with ${tw.mark}+ threes, ${sayPlace(tw.place)} in such wins${thru}${tw.more.length ? ` (${tw.more.slice(0, 3).join(", ")})` : ""}, not ${ord(tw.said)}.`, `${tw.place.level > 1 ? "T-" : ""}${ord(tw.place.place)} in NBA`); continue; }
    const hp = homeAtThisPoint(l.text, box);
    if (hp) { say(`The notes are behind: ${hp.n} ${hp.where} games now, ${hp.w}-${hp.l}, not ${hp.said}.`); continue; }
    const nb = noBackToBack(l.text, league, own);
    if (nb && nb.more.length) { say(`Rank check: by this season's results ${nb.more.slice(0, 3).join(" and ")} ${nb.more.length > 1 ? "have" : "has"} gone longer without losing two straight; ${own} is ${ord(nb.place)} at ${nb.now} games.`, `${ord(nb.place)}-longest in NBA`); continue; }
    const qh = quarterHigh(l.text, { box, playerId: l.playerId, quarter });
    if (qh) { say(`Count check: ${qh.high.pts > qh.said ? `${qh.high.name} scored ${qh.high.pts} in the ${ord(qh.high.k)} quarter on ${md(qh.high.d)}` : `${qh.others.join(" and ")} ${qh.others.length > 1 ? "have" : "has"} scored ${qh.said} in a quarter this season too`}.`, "Count check"); continue; }
    const re = recordWhenEver(l.text, { box, cbox });
    if (re) { say(`The notes are behind: the team is ${re.have} in ${re.name}'s career games with ${re.what} (the last: ${md(re.last)}), not ${re.said}.`); continue; }
    const rw = recordWhen(l.text, box);
    if (rw) say(`The notes are behind: the box scores have the team ${rw.have} in ${rw.name}'s games with ${rw.what} this season, not ${rw.said}.`);
  }
  return lines;
}
