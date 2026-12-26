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
 *   closedYears      "Over a three-season span from 2021-22 through 2023-24, Landale was one of three players …"
 */
import { gamesOf } from "./career.js";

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
export function teamTotal(text, league, own) {
  const m = new RegExp(`\\brank(?:s|ed)? (?:tied for )?(${ORDW}) in the (?:NBA|league) in total (steals|blocks|assists|rebounds|points) with ([\\d,]+) (?:on the|this) season\\b`, "i").exec(flat(text)), st = m && statOf(m[2]);
  const T = league?.teams;
  if (!st || !T?.[own]) return null;
  const have = T[own][st[0]];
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

/** Runs last, on lines the other checks left with nothing said against the box scores. Mutates and returns the lines. */
export function recount(lines, { box = null, cbox = null, league = null, today = null } = {}) {
  const own = box?.team || null, thru = league?.through ? ` through ${md(league.through)}` : "";
  for (const l of lines || []) {
    if (!l.text || l.pastSeason || l.wrongWho) continue;
    const cy = closedYears(l.text, today);
    if (cy) { l.pastSeason = { why: `a club over past seasons (through ${cy.to}): nothing this season can change it` }; continue; }
    if (l.playerId && l.how !== "named") {
      const g = guessedRecord(l.text, { box, cbox, playerId: l.playerId });
      if (g) { l.wrongWho = `credited to ${l.player}, who has ${g.have} career game${g.have === 1 ? "" : "s"} of ${g.what}, not ${g.said}`; continue; }
    }
    const he = highElsewhere(l.text, { box, cbox, playerId: l.playerId });
    if (he) { l.pastSeason = { why: `an earlier season's game (${he.say})`, d: he.d }; continue; }
    if (l.countCheck || /check:|notes are behind/i.test(l.hook?.text || "")) continue;
    const say = (note, tag = null, whole = false) => { l.hook = l.hook && !whole ? { ...l.hook, text: `${l.hook.text ? `${l.hook.text} ` : ""}${note}` } : { text: note, live: false }; if (tag) l.tag = tag; l.recounted = true; };
    const eg = everyGameTeams(l.text, league, l.team && typeof l.team === "string" ? l.team : own);
    if (eg && eg.ok && eg.have !== eg.said) { say(`Count check: ${eg.have === 1 ? "it is the only team" : `${eg.have} teams have`} ${eg.what}${thru} by the box scores (${eg.teams.join(", ")}), not ${eg.said}.`, eg.have === 1 ? "Only one this season" : `1 of ${eg.have} this season`); continue; }
    const sr = stocksRank(l.text, league, own);
    if (sr && !fits(sr.game, sr.said) && !fits(sr.total, sr.said)) { say(`Rank check: the box scores have ${own} ${sayPlace(sr.game)} in steals and blocks a game (${sr.avg.toFixed(1)}) and ${sayPlace(sr.total)} in total${thru}, not ${ord(sr.said)}.`, `${sr.game.level > 1 ? "T-" : ""}${ord(sr.game.place)} in NBA`); continue; }
    const mdb = monthDoubles(l.text, league, l.playerId);
    if (mdb && mdb.mine < mdb.top.n) { say(`Count check: ${mdb.top.name} has ${mdb.top.n} ${mdb.kind} in ${mdb.month}${thru}; ${last(l.player)} has ${mdb.mine}, ${sayPlace(mdb.place)}.`, `${mdb.place.level > 1 ? "T-" : ""}${ord(mdb.place.place)} in NBA in ${mdb.month}`); continue; }
    const mr = monthRank(l.text, league, box);
    if (mr && (mr.have !== mr.saidN || !fits(mr.place, mr.said))) { say(`Rank check: with ${mr.have} ${mr.word} in ${mr.month}, ${last(mr.name)} is ${sayPlace(mr.place)}${thru} by the box scores, not ${ord(mr.said)}.`, `${mr.place.level > 1 ? "T-" : ""}${ord(mr.place.place)} in NBA in ${mr.month}`); continue; }
    const tt = teamTotal(l.text, league, own);
    if (tt && (tt.have !== tt.saidN || !fits(tt.place, tt.said))) { say(`${tt.have > tt.saidN ? "The notes are behind" : "Count check"}: the box scores have ${fmt(tt.have)} ${tt.word}, ${sayPlace(tt.place)}${thru}, not ${fmt(tt.saidN)} and ${ord(tt.said)}.`, `${tt.place.level > 1 ? "T-" : ""}${ord(tt.place.place)} in NBA`); continue; }
    const nt = needsTo(l.text, { box, cbox, playerId: l.playerId });
    if (nt) { say(nt.left <= 0 ? `The notes are behind: he passed ${fmt(nt.target)} on ${md(nt.on)} and has ${fmt(nt.have)} career ${nt.word}.` : `The notes are behind: the box scores have him at ${fmt(nt.have)} career ${nt.word}, ${fmt(nt.left)} from ${fmt(nt.target)}.`, null, true); continue; }
    const rw = recordWhen(l.text, box);
    if (rw) say(`The notes are behind: the box scores have the team ${rw.have} in ${rw.name}'s games with ${rw.what} this season, not ${rw.said}.`);
  }
  return lines;
}
