/**
 * Whose line is it? A check of a notes line against the player it is credited to (0.204.0).
 *
 * The user, 11/30, of the Wizards' "Is one of eight teenagers in NBA history to post a 20-point, 10-rebound double-double
 * in back-to-back games", credited to Trae Young: "without even looking this up, I know it is wrongly assigned to Trae Young
 * and likely belongs to AJ Dybantsa. What happened to the rule earlier that was suppose to catch this infractions?" And of
 * the Bucks' line on Brayden Burries's page credited to Tyler Herro: "shouldn't you be able to check based on the game notes
 * which note belongs to the player?"
 *
 * What a line says about its player is checked against what is known of him: his age ("teenager", "under the age of 23"),
 * his NBA seasons ("rookie", "third-year"), and the numbers in it against his box scores (one game, or a run of games).
 *
 *   personChecks(text, notesDate) -> [{ kind, say, test(person) -> true | false | null }]   (null: nothing on file to say)
 *   whoFits({ text, box, people, notesDate, flowOf, cbox }) -> { checks, fits: [ids], fails: { id: [reasons] } }   (flowOf: 0.208.1, src/notes/periods.js)
 */
import { checkLine, statClaims, OFF_BENCH } from "./boxscore.js";
import { gamesOf } from "./career.js";
import { partOfGame, partSpans, withoutPart, periodLine, PBP_STATS } from "./periods.js";

const ORD = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const ageOn = (dob, d) => { if (!dob || !d) return null; const a = new Date(`${dob}T12:00:00Z`), b = new Date(`${d}T12:00:00Z`); let y = b.getUTCFullYear() - a.getUTCFullYear(); if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--; return y; };
// "rookie" about someone else's past ("since his rookie season", "as a rookie in 2019") isn't a claim that he is one now.
const PAST_ROOKIE = /\b(?:his|her|their) rookie (?:season|year|campaign|contract)\b|\bas a rookie\b|\brookie (?:season|year|campaign|contract|scale|deal)\b|\bsince (?:his )?rookie\b|\brookie[- ]record\b/i;

export function personChecks(text, notesDate) {
  const t = String(text || ""), out = [];
  if (/\bteen(?:ager|aged)?s?\b/i.test(t)) out.push({ kind: "teen", say: "a teenager", test: (p) => { const a = ageOn(p?.dob, notesDate); return a == null ? null : a <= 20; } });
  const u = t.match(/\bunder (?:the )?age (?:of )?(\d{2})\b|\byounger than (\d{2})\b/i);
  if (u) { const n = +(u[1] || u[2]); out.push({ kind: "age", say: `under ${n}`, test: (p) => { const a = ageOn(p?.dob, notesDate); return a == null ? null : a <= n; } }); }
  // His NBA seasons before this one: the NBA Guide's year by year (prior), else ESPN's experience, which is 0 for a rookie
  // but counts this season for everyone else (Sarr, in his third season, is 3), so it says only rookie or not.
  if (/\brookies?\b/i.test(t) && !PAST_ROOKIE.test(t)) out.push({ kind: "rookie", say: "a rookie", test: (p) => (p?.prior != null ? p.prior === 0 : p?.exp == null ? null : p.exp === 0) });
  const y = t.match(/\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)-year (?:players?|guards?|forwards?|centers?|pros?)\b/i);
  if (y && !/\bhis (?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)-year\b/i.test(t)) { const n = ORD[y[1].toLowerCase()]; out.push({ kind: "year", say: `in his ${y[1].toLowerCase()} season`, test: (p) => (p?.prior == null ? null : p.prior === n - 1) }); }
  return out;
}

/** Every player on the team who fits everything the line says (the numbers only when they can be checked). */
/**
 * 0.205.0: the box-score facts a line can be checked by with one number.
 *   - one number from one game ("His 22 assists are the most in an NBA game this season", credited to Nic Claxton; Josh
 *     Giddey had them, 11/22): it decides only when exactly one teammate has had a game with that number;
 *   - a run of triple-doubles or double-doubles ("three consecutive triple doubles this season", credited to Jusuf
 *     Nurkić, who had played two games): his straight games, each with one.
 */
const ORDW = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
function oneNumber(box, text) {
  const idx = Object.fromEntries((box?.keys || []).map((k, i) => [k, i]));
  const c = statClaims(text).filter((x) => idx[x.stat] !== undefined);
  if (c.length !== 1 || !/\bin (?:an? )?(?:NBA )?game\b|\bthis season\b|\bcareer[- ]high\b|\bseason[- ]high\b|\btonight\b/i.test(text)) return null;
  const col = idx[c[0].stat], n = c[0].n, bench = OFF_BENCH.test(text) && idx.starter !== undefined;   // 0.370.76: a bench feat needs a bench game
  const has = (id) => (box.games || []).some((g) => g.pl?.[id]?.[col] === n && !(bench && g.pl[id][idx.starter] === 1));
  const ids = Object.keys(box.names || {}).filter(has);
  if (ids.length === 1) return { has };
  // 0.206.0 (the user, 12/1: "what if a checker finds more than one teammate with the number?"): when several teammates had a
  // game with it, a line that says it's the most this season belongs to the one whose high it is (the team's highest); a line
  // about one game still can't be his if he never had that number, so the credited player is checked, and stays when he has
  // it. An average or a total ("averaging", "a game", "per game") isn't one game's number and isn't checked this way.
  if (ids.length < 2 || /\baverag|\b(?:a|per) game\b|\bppg\b|\brpg\b|\bapg\b|\btotal|\bcombined\b|\bover (?:his|the|their) (?:last|past)\b/i.test(text)
    || !/\bin (?:an? )?(?:NBA )?game\b|\bcareer[- ]high\b|\bseason[- ]high\b|\btonight\b/i.test(text)) return null;
  if (/\b(?:most|season[- ]high)\b/i.test(text) && /\bthis season\b|\bseason[- ]high\b/i.test(text)) {
    const top = Math.max(...Object.keys(box.names || {}).map((id) => Math.max(0, ...(box.games || []).map((g) => g.pl?.[id]?.[col] ?? 0))));
    if (top === n) return { has };
    return null;   // the team's high is bigger: the line is about the league or another game, not one we can pin down
  }
  return { has };
}
function multiRun(box, text) {
  const m = text.match(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten) (?:straight|consecutive|successive) (triple|double)[- ]doubles?\b/i);
  if (!m) return null;
  const n = ORDW[m[1].toLowerCase()] ?? +m[1], need = m[2].toLowerCase() === "triple" ? 3 : 2;
  const idx = Object.fromEntries((box?.keys || []).map((k, i) => [k, i]));
  const gs = [...(box.games || [])].sort((a, b) => a.d.localeCompare(b.d));
  const dd = (row) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => idx[k] != null && row[idx[k]] >= 10).length >= need;
  const has = (id) => { let run = 0; for (const g of gs) { const row = g.pl?.[id]; if (!row || !(row[idx.min] > 0)) continue; run = dd(row) ? run + 1 : 0; if (run >= n) return true; } return false; };
  return { has, thisSeason: /\bthis season\b/i.test(text) };
}
/**
 * 0.370.76 (the 12/21/26 review, finding 2: Brooklyn's "He has the most 3-pointers made through 24 career games in franchise
 * history (64)" on Noah Clowney's page; Clowney had 13 through 24 and has played 163, Mikel Brown Jr. has 64 in exactly 24;
 * its rule: "A 'through N career games' line is checked against the named player"): his totals through his first N games.
 *   "the most 3-pointers made through 24 career games … (64)", "the second-most 3-pointers made (258) through 158 career games",
 *   "has made 60 3-pointers this season, which is the 4th most by any player through 23 career games"     -> exactly that total
 *   "275+ PTS, 75+ AST and 45+ 3PM in their first 20 career games"                                        -> at least those
 * -> { n, marks: [{ stat, value, min }] } or null. Not a count of games at a mark ("in 107 career games", "five 15+ point
 * games over their first 10 career games"), nor his games with one team.
 */
const CM_STAT = [["fg3m", "3-pointers(?: made)?|three-pointers(?: made)?|made (?:3|three)-pointers|threes|3PM|3FGM"], ["pts", "points|PTS"], ["reb", "(?:total )?rebounds|REB"], ["ast", "assists|AST"], ["stl", "steals|STL"], ["blk", "blocks|blocked shots|BLK"]];
const CM_RE = CM_STAT.map(([, w]) => w).join("|"), cmStat = (w) => CM_STAT.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(String(w).trim()))?.[0] || null, cmNum = (x) => Number(String(x).replace(/,/g, ""));
export function careerMark(text) {
  const t = String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const w = t.match(/\bthrough (?:(?:his|her|their|the) )?(?:first )?(\d{1,4}) (?:career|NBA) games\b|\b(?:in|over|across|during) (?:his|her|their|the) first (\d{1,4}) (?:career|NBA) games\b/i);
  if (!w || /\bcareer games with the [A-Z]|\bplayoffs?\b|\bpostseason\b/.test(t)) return null;
  const n = +(w[1] || w[2]), marks = [];
  // the sentence the window is in; the marks have to be in it
  const from = Math.max(0, ...[...t.slice(0, w.index).matchAll(/[.!?](?=\s+\p{Lu})/gu)].map((m) => (/\b(?:Jr|Sr|vs|No|St|[A-Z])$/.test(t.slice(0, m.index)) ? 0 : m.index + 1))), rest = t.slice(w.index + w[0].length), end = rest.search(/[.!?](?=\s+\p{Lu}|\s*$)/u);
  const s = t.slice(from, w.index + w[0].length + (end < 0 ? rest.length : end));
  let m = s.match(new RegExp(`\\bmost (${CM_RE})\\b\\s*(?:\\((\\d[\\d,]*)\\))?`, "i"));
  if (m) { const v = m[2] || (s.slice(s.indexOf(w[0]) + w[0].length).match(/^[^()]*\((\d[\d,]*)\)/) || [])[1]; if (v) marks.push({ stat: cmStat(m[1]), value: cmNum(v), min: false }); }
  if (!marks.length && /\bmost\b/i.test(s) && (m = s.match(new RegExp(`\\b(?:has|had|have) (?:now )?(?:made|hit|recorded|scored|totaled|tallied|grabbed|dished) (\\d[\\d,]*) (?:career )?(${CM_RE})\\b(?! games?\\b)`, "i")))) marks.push({ stat: cmStat(m[2]), value: cmNum(m[1]), min: false });
  if (!marks.length) for (const x of s.matchAll(new RegExp(`(?:\\bat least (\\d[\\d,]*)|(?<![\\d,.])(\\d[\\d,]*)\\+) (${CM_RE})\\b(?!,? games?\\b)`, "gi"))) marks.push({ stat: cmStat(x[3]), value: cmNum(x[1] || x[2]), min: true });
  return marks.length && marks.every((x) => x.stat && x.value >= 10) && !/\+ ?-?(?:point|rebound|assist|steal|block)\b/i.test(s) ? { n, marks } : null;
}
/** Whether he had those totals through his first n games: every game of his career on file. */
function careerHas(box, cbox, cm) {
  return (id) => { const gs = gamesOf(id, { box, cbox }).slice(0, cm.n); if (gs.length < cm.n) return false; return cm.marks.every((k) => { if (gs.some((g) => g.v(k.stat) == null)) return false; const tot = gs.reduce((a, g) => a + g.v(k.stat), 0); return k.min ? tot >= k.value : tot === k.value; }); };
}
/**
 * 0.208.1: the game a dated line is about ("(11/28)", "Nov. 28"), among the team's games this season; the first date in
 * the line that is one of them (a comparison's "1/18/24" carries its year and isn't).
 */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
function gameOn(box, text, notesDate) {
  const y = +(notesDate || "").slice(0, 4), nm = +(notesDate || "").slice(5, 7);
  if (!y) return null;
  const ds = [...String(text).matchAll(/\b(\d{1,2})\/(\d{1,2})\b(?!\/)|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b/g)]
    .map((m) => { const mo = m[1] ? +m[1] : MONTHS[m[3].toLowerCase()], d = m[1] ? +m[2] : +m[4]; return `${mo > nm ? y - 1 : y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; });
  for (const d of ds) { const g = (box?.games || []).find((x) => x.d === d); if (g) return g; }
  return null;
}
/**
 * 0.208.1: a line about a half or a quarter ("seven assists in the first half … alongside nine points (3-6 3FG)") is never
 * read against the whole game. With its game's play-by-play (flowOf(gameId) -> Game Flow's compact game), each number in
 * it must be what he had in that part (any half or quarter for "in a half", "in a quarter") or in the whole game; a player
 * whose play-by-play doesn't add up to his box score in those stats can't be judged this way and isn't failed by it.
 * -> { has(id) -> true | false | null } or null when it can't be checked (no date, no play-by-play, no numbers)
 */
function partCheck(box, text, notesDate, flowOf) {
  const part = partOfGame(text);
  if (!part) return null;
  const g = flowOf && box ? gameOn(box, text, notesDate) : null, c = g ? flowOf(g.id) : null;
  const idx = Object.fromEntries((box?.keys || []).map((k, i) => [k, i]));
  const claims = c ? statClaims(withoutPart(text)).filter((x) => PBP_STATS.includes(x.stat) && idx[x.stat] !== undefined) : [];
  if (!claims.length) return { part, has: () => null };
  const spans = partSpans(part);
  return { part, has: (id) => {
    const row = g.pl?.[id];
    if (!row || !(row[idx.min] > 0)) return false;
    const whole = periodLine(c, id, null);
    if (claims.some((x) => whole[x.stat] !== row[idx[x.stat]])) return null;   // his play-by-play and box score differ: no call
    const lines = spans.map((p) => periodLine(c, id, p));
    return claims.every((x) => row[idx[x.stat]] === x.n || lines.some((L) => L[x.stat] === x.n));
  } };
}
export function whoFits({ text, box = null, people = {}, notesDate = null, dates = [], flowOf = null, cbox = null }) {
  const checks = personChecks(text, notesDate);
  const ids = Object.keys(box?.names || {});
  const fails = {}, fits = [];
  let numeric = false;
  const pc = box ? partCheck(box, text, notesDate, flowOf) : null;
  const cm = box && cbox ? careerMark(text) : null, inCareer = cm ? careerHas(box, cbox, cm) : null;   // 0.370.76
  const one = box && !pc && !cm ? oneNumber(box, text) : null, run = box ? multiRun(box, text) : null;
  for (const id of ids) {
    const why = [];
    for (const c of checks) if (c.test(people[id]) === false) why.push(c.say);
    if (cm) { numeric = true; if (!inCareer(id)) why.push("the numbers in it"); }
    const r = box && !pc && !cm ? checkLine(box, text, { namedId: id, dates }) : null;
    if (pc) { const h = pc.has(id); if (h !== null) numeric = true; if (h === false) why.push("the numbers in it"); }
    else if (r && r.named != null && (r.multi || r.claims.length >= 2 || dates.length)) { numeric = true; if (r.named === "no") why.push("the numbers in it"); }
    else if (one) { numeric = true; if (!one.has(id)) why.push("the numbers in it"); }
    if (run) { numeric = true; if (!run.has(id)) why.push("the run in it"); }
    if (why.length) fails[id] = why; else fits.push(id);
  }
  return { checks: checks.map((c) => c.kind).concat(numeric ? ["numbers"] : []), fits, fails, runThisSeason: !!run?.thisSeason };
}
