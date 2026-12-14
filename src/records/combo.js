/**
 * Fewest games and youngest to several round career numbers at once (0.328.0).
 *
 * The user, 12/13: "What about combination stats like fastest to x points rebounds and assists? Is that something that
 * gets circulated and discussed?"; then, of the answer that a fixed ladder was needed, "dont you already have all the
 * stats to see fewest games and youngest age for variartions of stats and thresholds?"; then "regarding the combination
 * notes, go for it".
 *
 * They are circulated: the league's own note of 1/14/2025 had Nikola Jokić the fastest to 15,000 points, 7,500 rebounds
 * and 5,000 assists, in 709 games, Larry Bird before him in 799. The marks file reproduces both numbers (tests).
 *
 * The marks file (src/data/milestone-marks-<season>.json.gz, tools/milestone-pace.mjs) has every player's game number
 * and day at every round number he reached, for players whose whole career is in the files (from 1973-74; threes from
 * 1979-80, steals and blocks from 1983-84). A player's games to a combination is the latest of his games to its parts.
 *
 * THE RULE (Claude's guards, put to him before his "go for it"; `comboFor`):
 *   - asked when he is about to reach a 1,000 in points, rebounds or assists, or 500 or a 250 from 1,000 up in threes,
 *     steals or blocks (`comboMark`), and the single-stat place (pace.js) does not already have him first;
 *   - the other parts are HIS OWN floors in the other stats: the last 1,000 (or the last 500) in points, rebounds and
 *     assists; in threes, steals and blocks the last 250 from 1,000 up and 500 below it; a part below a big round
 *     number is not used;
 *   - two or three stats (COMBO_MAX), the one he is reaching always among them;
 *   - no floor on how many players have reached the combination (COMBO_MIN is 1; it was 10 in 0.328.0). The user, 12/14:
 *     "why have a floor at all if players qualify, why leave them out? would there be too many players to track?" It
 *     would not: with no floor the three seasons give a first at 67, 66 and 52 round numbers, against 38, 37 and 24,
 *     and the floor of 10 left out the league's own Jokić note (seven players). What a floor guarded against is
 *     handled in the words instead: when he is the only player at it, the line says "the first to", not "the fewest
 *     games"; and a part only he has reached (LeBron James's 43,000 points) is not used, since it would make every
 *     combination of his a first;
 *   - only a first place, by games or by age;
 *   - one combination per round number: the fewest stats, then a first by games before a first by age alone, then the
 *     most players at it.
 * The search picks the most flattering of his combinations: that is what the notes that circulate do, and the guards
 * are what keep it from finding a first for everyone. Run on the three seasons before (scratch, 12/13): a first at some
 * combination at 38, 37 and 24 round numbers a season, from 14, 10 and 13 players (it was 53 to 72 with the 100s of threes, steals and blocks let in).
 */
import { strictKey } from "./guide.js";
import { PACE_STATS, bigMark, ageDays, ageText, ord } from "./pace.js";

export const COMBO_MIN = 1, COMBO_MAX = 3;
const BIG3 = new Set(["pts", "reb", "ast"]);
const DAY = 864e5, dayOf = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY), iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
/** the place of a mark in the file's lists (100, 200, ... 1,000, then every 250); -1 when it is not one of them */
export const markIndex = (m) => (m <= 0 ? -1 : m <= 1000 ? (m % 100 ? -1 : m / 100 - 1) : m % 250 ? -1 : 9 + (m - 1000) / 250);
/**
 * His floor in a stat, on the file's marks. Points, rebounds, assists: grid "A" the last 1,000, grid "B" the last 500.
 * Threes, steals, blocks: the last 250 from 1,000 up, and 500 below it on either grid (250 and 750 are not marks of
 * the file; the 100s were tried and found a first at 53 to 72 round numbers a season, "5,000 assists and 400 blocks").
 */
/** a mark a combination can be made of: every 1,000 in points, rebounds, assists; 500 and every 250 from 1,000 in the others */
export const comboMark = (stat, mark) => mark > 0 && (BIG3.has(stat) ? mark % 1000 === 0 : mark === 500 || (mark >= 1000 && mark % 250 === 0));
export const comboFloor = (stat, total, grid = "A") => {
  const t = Number(total) || 0, fl = (s) => Math.floor(t / s) * s;
  if (BIG3.has(stat)) return fl(grid === "A" ? 1000 : 500);
  return t >= 1000 ? fl(250) : t >= 500 ? 500 : 0;
};

/**
 * The players to rank against: the marks file, with this season's marks (pace.js seasonCrossings) laid over it.
 * -> [{ name, key, at(stat, mark) -> [games, day, age in days | null, age text | null] | null }]
 */
export function comboIndex(marksFile, crossings = []) {
  const season = new Map();   // key -> { name, m: Map("stat|mark" -> [g, day, age, txt]) }
  for (const x of crossings) {
    const k = strictKey(x.name); if (!season.has(k)) season.set(k, { name: x.name, m: new Map() });
    season.get(k).m.set(`${x.stat}|${x.mark}`, [x.g, dayOf(x.d), x.age ?? null, x.ageTxt ?? null]);
  }
  const out = [], seen = new Set();
  for (const p of marksFile?.list || []) {
    const key = strictKey(p.n), b = p.b ? dayOf(p.b) : null, extra = season.get(key)?.m || null; seen.add(key);
    out.push({ name: p.n, key, at(stat, mark) {
      const L = p.s[stat], k = markIndex(mark);
      if (L && k >= 0 && k < L.g.length) return [L.g[k], L.d[k], b == null ? null : L.d[k] - b, b == null ? null : ageText(p.b, iso(L.d[k]))];
      return extra?.get(`${stat}|${mark}`) || null;
    } });
  }
  // a player with no line in the file whose every mark is this season's: a rookie (anyone else's earlier marks are not known)
  for (const [key, v] of season) if (!seen.has(key)) out.push({ name: v.name, key, rookieOnly: true, at: (stat, mark) => v.m.get(`${stat}|${mark}`) || null });
  return out;
}

/**
 * His place at one combination. need: [[stat, mark], ...]; me: { name, games, date, dob }.
 * -> { n (players at it before his date, him included), pg, pa (null without a birthdate), tied: [names], next: [name, games] | null, young: [name, age text, age in days] | null }
 */
export function comboRank(need, me, index) {
  const key = strictKey(me.name), day = dayOf(me.date), age = ageDays(me.dob, me.date);
  let n = 1, pg = 1, pa = age == null ? null : 1, next = null, young = null; const tied = [];
  for (const o of index) {
    if (o.key === key) continue;
    let og = 0, od = 0, oa = -1, otxt = null, ok = true;
    for (const [s, m] of need) { const r = o.at(s, m); if (!r) { ok = false; break; } if (r[0] > og) og = r[0]; if (r[1] > od) od = r[1]; if (r[2] == null) oa = null; else if (oa != null && r[2] > oa) { oa = r[2]; otxt = r[3]; } }
    if (!ok || od >= day) continue;
    n++;
    if (og < me.games) pg++; else if (og === me.games) tied.push(o.name);
    if (!next || og < next[1]) next = [o.name, og];
    if (oa != null && oa >= 0) { if (age != null && oa < age) pa++; if (!young || oa < young[2]) young = [o.name, otxt, oa]; }
  }
  return { n, pg, pa, tied, next, young };   // young: [name, age text, age in days] (0.330.0: the days, for the chase list's deadline)
}

const subsets = (arr, max) => { const o = []; for (let i = 0; i < arr.length; i++) { o.push([arr[i]]); if (max >= 2) for (let j = i + 1; j < arr.length; j++) o.push([arr[i], arr[j]]); } return o; };

/**
 * The combination to tell when he reaches `mark` in `stat` in his `games`-th game on `date`, or null.
 * totals: his totals before that game ({ pts, reb, ... }) · fromBy: the pace table's { stat: first whole season }.
 * -> { need: [[stat, mark], ...] (the one he is reaching first), n, from, games: { value, first, tied, next }, age: { text, first, next } | null }
 */
export function comboFor({ stat, mark, games, date, dob = null, name, totals = {} }, index, fromBy = {}) {
  if (!PACE_STATS.includes(stat) || !comboMark(stat, mark) || markIndex(mark) < 0 || !(games > 0) || !index?.length) return null;
  const me = { name, games, date, dob }, others = PACE_STATS.filter((s) => s !== stat), tried = new Set(), myKey = strictKey(name), day = dayOf(date);
  const memo = new Map(), reachedByOther = (s, f) => { const k = `${s}|${f}`; if (!memo.has(k)) memo.set(k, index.some((o) => { if (o.key === myKey) return false; const r = o.at(s, f); return !!r && r[1] < day; })); return memo.get(k); };
  let best = null;
  for (const grid of ["A", "B"]) for (const sub of subsets(others, COMBO_MAX - 1)) {
    const parts = sub.map((s) => [s, comboFloor(s, totals[s], grid)]);
    if (parts.some(([s, f]) => !bigMark(s, f))) continue;
    if (parts.some(([s, f]) => !reachedByOther(s, f))) continue;   // a part only he has reached adds nothing
    const need = [[stat, mark], ...parts], id = need.map((x) => x.join(":")).join("|");
    if (tried.has(id)) continue; tried.add(id);
    const r = comboRank(need, me, index);
    if (r.n < COMBO_MIN || !(r.pg === 1 || r.pa === 1)) continue;
    const score = [need.length, r.pg === 1 ? 0 : 1, -r.n];
    if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2])))) best = { score, need, r };
  }
  if (!best) return null;
  const { need, r } = best, from = need.map(([s]) => fromBy[s] || "").sort().pop() || null;
  return {
    need, n: r.n, from, ...(r.n === 1 ? { only: true } : {}),
    games: { value: games, first: r.pg === 1, tied: r.pg === 1 ? r.tied : [], next: r.next },
    age: dob ? { text: ageText(dob, date), first: r.pa === 1, next: r.young } : null,
  };
}

const LABEL = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
const num = (v) => Number(v).toLocaleString("en-US");
export const comboList = (need) => { const w = [...need].sort((a, b) => PACE_STATS.indexOf(a[0]) - PACE_STATS.indexOf(b[0])).map(([s, m]) => `${num(m)} ${LABEL[s] || s}`); return w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}` : w[0]; };
/** "the fewest games to 14,000 points and 4,000 assists since 1973-74 (485; next LeBron James, 575)" */
export function comboSay(c) {
  if (!c) return null;
  const what = comboList(c.need), since = c.from ? ` since ${c.from}` : "";
  if (c.only) return `the first to ${what}${since} (his ${ord(c.games.value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} game${c.age?.text ? `, at ${c.age.text}` : ""})`;
  const nextG = c.games.next ? `; next ${c.games.next[0]}, ${num(c.games.next[1])}` : "", nextA = c.age?.next?.[1] ? `; next ${c.age.next[0]}, ${c.age.next[1]}` : "";
  if (c.games.first) {
    const tie = c.games.tied.length ? `, with ${c.games.tied.slice(0, 2).join(" and ")}${c.games.tied.length > 2 ? ` and ${c.games.tied.length - 2} more` : ""}` : nextG;
    return `the fewest games to ${what}${since} (${num(c.games.value)}${tie})${c.age?.first ? `; the youngest (${c.age.text})` : ""}`;
  }
  return c.age?.first ? `the youngest to ${what}${since} (${c.age.text}${nextA})` : null;
}
