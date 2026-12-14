/**
 * Fewest games and youngest to a round career number (0.325.0).
 *
 * The user, 12/13, of NBA Live's "nearing 5,000 points" card for Victor Wembanyama: "is this a record or close to it?
 * whether games played or age?"; then "Doesn't the site have historical data"; then, of who should get a note, "Top 5?
 * Top 10? Something arbitrary?" and "Run a season long test to see what notes would have occurred"; and of the result,
 * "I like your recommendation. But I also like the Flagg stuff because it's points to start a career. Similar to Darius
 * acuff point."
 *
 * The table (src/data/milestone-pace-<season>.json, tools/milestone-pace.mjs) is counted from every regular-season box
 * score in the files, for players whose whole career is in them: at each round number, the fewest games and the
 * youngest ages it was reached at, and how many players have reached it. 0.325.0 had the PC's quarter files, 1996-97 on.
 * 0.326.0 (the user, 12/13, asked whether NBA.com's older game logs may be read: "Definitely use nba.com") adds 1973-74
 * to 1995-96, and the table says how far back each stat is whole (`fromBy`): points, rebounds and assists 1973-74,
 * threes 1979-80 (the first season of the line), steals and blocks 1983-84 (the first NBA.com has for every game). This season's games are
 * added each build from the results store, on top of each player's earlier games in the career logs (seasonCrossings,
 * priorFromLogs). Every place is said "since" that season: a player who debuted before 1973-74 (Chamberlain, 5,000
 * points in 133 games; Abdul-Jabbar; Robertson) is not in it. NBA games only: a player who came from the ABA is counted
 * from his first NBA game.
 *
 * THE RULE (his, from the season test; `paceRule`):
 *   - a mark needs FIELD (30) players to have reached it, or a place means nothing;
 *   - a "big" mark is 1,000 or more in points, rebounds and assists, 250 or more in threes, steals and blocks;
 *   - top FRONT (5) by games or by age, at a big mark, or at any tracked mark in points ("points to start a career"):
 *     on the front of the card and on the site's line;
 *   - a smaller mark in another stat only when he is first;
 *   - 6th to BACK (10) at the same marks: the back of the card only;
 *   - anything else: nothing.
 * Season test on the site's round numbers (2025-26): 1,140 reached; top 5 at big marks 21 notes; with points at small
 * marks and firsts, about 29.
 *
 * 0.327.0 (the user, 12/13: "Rerun the last three seasons to see which alerts and notes come through and which ones miss
 * the cut"; of the two things the rerun put to him, "Both changes are good"):
 *   - a mark fewer than FIELD players have reached is no longer silent: first or second (THIN) by games or by age goes
 *     on the front, and the words say how many players the place is among. It had left out LeBron James, the first to
 *     43,000 points, and Kevin Durant, the 2nd-fewest games to 32,000. A third place or lower there is still nothing
 *     ("3rd of 4"). When he is the only player at the mark, the words are "the first", and "the first time any player
 *     has reached" it when the all-time list (career-leaders) shows nobody else there either;
 *   - threes go on the front only when he is first; 2nd to 10th is the back of the card. Today's players take far more
 *     of them than anyone before, so top 5 by games was a third to a half of every season's front (10 of 21 in 2023-24).
 * The rerun with both: front 23, 25 and 28 notes a season (it was 21, 17 and 26: 9, 11 and 7 came in at marks few have reached, 7, 3 and 5 threes went to the back); claude/pace-three-seasons-2026-12-13.md.
 */
import { strictKey } from "./guide.js";

export const PACE_STATS = ["pts", "reb", "ast", "fg3m", "stl", "blk"];
export const FIELD = 30, FRONT = 5, BACK = 10, THIN = 2;
/** A place is worked out for tonight, or for the game he is expected to get there in when that is this close (Claude's number). */
export const PACE_AHEAD = 5;
const SMALL_STEP = new Set(["fg3m", "stl", "blk"]);
export const bigMark = (stat, mark) => mark >= (SMALL_STEP.has(stat) ? 250 : 1000);

/** -> "front" | "back" | null. pg / pa: his place by games / by age (null when unknown); n: players at the mark, him included. */
export function paceRule({ stat, mark, pg = null, pa = null, n = 0 }) {
  const best = Math.min(pg ?? Infinity, pa ?? Infinity);
  if (!(n >= 1) || !Number.isFinite(best)) return null;
  if (best === 1) return "front";
  if (!(bigMark(stat, mark) || stat === "pts")) return null;
  const thin = n < FIELD, front = stat === "fg3m" ? 1 : thin ? THIN : FRONT, back = thin ? THIN : BACK;
  return best <= front ? "front" : best <= back ? "back" : null;
}

const DAY = 864e5, utc = (d) => Date.parse(`${d}T00:00:00Z`);
export const ageDays = (dob, d) => (dob && d ? Math.round((utc(d) - utc(dob)) / DAY) : null);
/** "21y 22d" */
export function ageText(dob, d) {
  if (!dob || !d) return null;
  const a = new Date(utc(dob)), b = utc(d);
  let y = new Date(b).getUTCFullYear() - a.getUTCFullYear();
  let ann = Date.UTC(a.getUTCFullYear() + y, a.getUTCMonth(), a.getUTCDate());
  if (ann > b) { y--; ann = Date.UTC(a.getUTCFullYear() + y, a.getUTCMonth(), a.getUTCDate()); }
  return `${y}y ${Math.round((b - ann) / DAY)}d`;
}
export const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/**
 * A player's games and totals before this season, from the career logs (src/data/player-logs-career.json.gz: every
 * regular-season game of everyone who played in the last three seasons, by ESPN id, so no name has to match).
 * -> (id) => { g, tot } | null. A player with no line there is a rookie (zero) only when `isRookie(id)` says so;
 * otherwise his earlier totals are not known and he is left out.
 */
export function priorFromLogs(career, isRookie = () => false) {
  const c = career?.columns || [], ti = c.indexOf("type"), ix = Object.fromEntries(PACE_STATS.map((s) => [s, c.indexOf(s)]));
  return (id) => {
    const L = career?.players?.[id];
    if (!L || !L.length) return isRookie(id) ? { g: 0, tot: Object.fromEntries(PACE_STATS.map((s) => [s, 0])) } : null;
    const reg = ti < 0 ? L : L.filter((r) => r[ti] === 2);
    return { g: reg.length, tot: Object.fromEntries(PACE_STATS.map((s) => [s, reg.reduce((a, r) => a + (Number(r[ix[s]]) || 0), 0)])) };
  };
}

/**
 * This season's players at the table's marks, from the results store.
 * rows: the store's games ({ d, pl: { id: [side, starter, min, ...PLAYER_BOX_KEYS] } }) · names: { id: name }
 * prior: (id) => { g, tot } | null (priorFromLogs) · boxKeys: PLAYER_BOX_KEYS · dob: { espnId: date } · marks: (stat) => sorted numbers
 * -> { entering: { id: { g, tot } } (after the last of `rows`), crossings: [{ stat, mark, id, name, g, d, age, ageTxt }] }
 */
export function seasonCrossings({ rows, names, prior, boxKeys, dob = {}, marks }) {
  const col = Object.fromEntries(PACE_STATS.map((s) => [s, 3 + boxKeys.indexOf(s)]));
  const state = {}, crossings = [];
  const start = (id) => { const p = prior(id); return (state[id] = p ? { g: p.g, tot: { ...p.tot } } : null); };
  for (const g of [...rows].sort((x, y) => String(x.d).localeCompare(String(y.d)))) {
    for (const [id, p] of Object.entries(g.pl || {})) {
      if (!(Number(p[2]) > 0) && !PACE_STATS.some((s) => Number(p[col[s]]) > 0)) continue;   // on the box score without playing
      const st = id in state ? state[id] : start(id);
      if (!st) continue;
      st.g++;
      for (const s of PACE_STATS) {
        const before = st.tot[s]; st.tot[s] = before + (Number(p[col[s]]) || 0);
        if (st.tot[s] === before) continue;
        for (const m of marks(s)) { if (m > st.tot[s]) break; if (m > before) crossings.push({ stat: s, mark: m, id, name: names[id] || id, g: st.g, d: g.d, age: ageDays(dob[id], g.d), ageTxt: ageText(dob[id], g.d) }); }
      }
    }
  }
  return { entering: Object.fromEntries(Object.entries(state).filter(([, v]) => v)), crossings };
}

/**
 * A player's place at a mark if he reaches it in his `games`-th game on `date`.
 * table: the pace file · extra: this season's crossings at this stat and mark.
 * -> null | { stat, mark, rule: "front" | "back", from, n, games: { value, place, tied: [names], rows }, age: { text, place, rows } | null }
 * rows: the list with him in it: [[place, name, value, date, me?]] (the first ROWS, and his own line when he is below them).
 * 0.327.0: at a mark fewer than FIELD players have reached, `thin` is the number the place is among, and a place below
 * THIN is not given (so nothing words "the 4th-fewest of 6"). When he is the only one, `only` is "ever" (the all-time list
 * `leaders`, [[name, total]] from career-leaders, reaches down past the mark and shows nobody else at it) or "since", and
 * no place is given at all: "the fewest games" of one player is not a place.
 */
export function paceFor({ stat, mark, games, date, dob = null, name }, table, extra = [], leaders = null) {
  const S = table?.stats?.[stat];
  let T = S?.[String(mark)];
  // 0.327.0: the table keeps every mark anyone has reached, so a mark above its highest is one nobody has: he would be the first
  if (!T && S && mark % 250 === 0 && mark > Math.max(...Object.keys(S).map(Number))) T = { n: 0, na: 0, g: [], a: [] };
  if (!T || !(games > 0)) return null;
  const ex = extra.filter((x) => x.stat === stat && x.mark === mark && strictKey(x.name) !== strictKey(name));
  // the table's own line for him at this mark (a mark he reached before the table's last day) is not a second player
  const notMe = (r) => strictKey(r[1]) !== strictKey(name), mine = T.g.some((r) => !notMe(r)) ? 1 : 0;
  const n = T.n - mine + ex.length + 1;
  const G = [...T.g.filter(notMe).map((r) => ({ v: r[0], name: r[1], d: r[2] })), ...ex.map((x) => ({ v: x.g, name: x.name, d: x.d }))];
  const pg = G.filter((r) => r.v < games).length + 1;
  // the table keeps only its first rows: a place past them is not known exactly, and is past the back of the card anyway
  const known = (L, kept, place) => place <= kept || L.length < kept;
  const myAge = ageDays(dob, date);
  const A = [...T.a.filter(notMe).map((r) => ({ v: r[0], name: r[1], d: r[2], txt: r[3] })), ...ex.filter((x) => x.age != null).map((x) => ({ v: x.age, name: x.name, d: x.d, txt: x.ageTxt }))];
  const paRaw = myAge == null ? null : A.filter((r) => r.v < myAge).length + 1;
  const keep = table.keep || 15;
  const thin = n < FIELD, said = (place) => (place != null && (!thin || place <= THIN) ? place : null);
  const pgOk = said(known(T.g, keep, pg) ? pg : null), pa = said(paRaw != null && known(T.a, keep, paRaw) ? paRaw : null);
  const rule = paceRule({ stat, mark, pg: pgOk, pa, n });
  if (!rule) return null;
  if (n === 1) {
    const L = Array.isArray(leaders) ? leaders : [], whole = L.length > 1 && Number(L[L.length - 1][1]) < mark;
    const ever = whole && !L.some((r) => strictKey(r[0]) !== strictKey(name) && Number(r[1]) >= mark);
    return { stat, mark, rule, from: table.fromBy?.[stat] || table.from, n, thin: 1, only: ever ? "ever" : "since", games: { value: games, place: null }, age: myAge == null ? null : { text: ageText(dob, date), place: null } };
  }
  const list = (L, mine, txt) => {
    const all = [...L.map((r) => ({ ...r })), { v: mine, name, d: date, txt, me: true }].sort((a, b) => a.v - b.v || (a.me ? 1 : 0) - (b.me ? 1 : 0) || String(a.d).localeCompare(String(b.d)));
    const place = (r) => all.filter((x) => x.v < r.v).length + 1;
    const at = all.findIndex((r) => r.me), top = all.slice(0, Math.max(ROWS, Math.min(at + 1, BACK)));
    return (top.includes(all[at]) ? top : [...top, all[at]]).map((r) => [place(r), r.name, r.txt ?? r.v, r.d, ...(r.me ? [1] : [])]);
  };
  return {
    stat, mark, rule, from: table.fromBy?.[stat] || table.from, n, ...(thin ? { thin: n } : {}),
    games: pgOk ? { value: games, place: pgOk, tied: G.filter((r) => r.v === games).map((r) => r.name), rows: list(G, games) } : { value: games, place: null },
    age: myAge == null ? null : pa ? { text: ageText(dob, date), place: pa, rows: list(A, myAge, ageText(dob, date)) } : { text: ageText(dob, date), place: null },
  };
}
const ROWS = 5;

const LABEL = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
/** "the 5th-fewest games to 5,000 points since 1996-97 (205, with Kevin Durant)"; a place past BACK (his 16th-youngest) is not said. */
export function paceSay(p) {
  if (!p) return null;
  const what = `${Number(p.mark).toLocaleString("en-US")} ${LABEL[p.stat] || p.stat}`, parts = [];
  if (p.only) {
    const how = [p.games?.value ? `his ${ord(p.games.value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} game` : null, p.age?.text ? `at ${p.age.text}` : null].filter(Boolean).join(", ");
    return `${p.only === "ever" ? `the first time any player has reached ${what}` : `the first to ${what} since ${p.from}`}${how ? ` (${how})` : ""}`;
  }
  const g = p.games?.place, a = p.age?.place, among = p.thin ? ` among the ${p.thin} players to reach it` : "";
  const num = (v) => Number(v).toLocaleString("en-US");
  if (p.thin === 2 && g !== 1 && a !== 1 && (g === 2 || a === 2)) {
    const other = (p.games?.rows || p.age?.rows || []).find((r) => !r[4])?.[1];
    return `the 2nd player to reach ${what} since ${p.from}${other ? `, after ${other}` : ""} (${[`his ${ord(p.games.value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} game`, p.age?.text ? `at ${p.age.text}` : null].filter(Boolean).join(", ")})`;
  }
  if (g && g <= BACK) parts.push(`the ${g === 1 ? "fewest" : `${ord(g)}-fewest`} games to ${what}${among} since ${p.from} (${num(p.games.value)}${p.games.tied?.length ? `, with ${p.games.tied.slice(0, 2).join(" and ")}${p.games.tied.length > 2 ? ` and ${p.games.tied.length - 2} more` : ""}` : ""})`);
  if (a && a <= BACK) parts.push(parts.length ? `the ${a === 1 ? "youngest" : `${ord(a)}-youngest`} (${p.age.text})` : `the ${a === 1 ? "youngest" : `${ord(a)}-youngest`} to ${what}${among} since ${p.from} (${p.age.text})`);
  return parts.length ? parts.join("; ") : null;
}
