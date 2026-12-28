/**
 * The chase list (0.330.0): every fewest-games or youngest record a current player can still reach, with its deadline.
 *
 * The user, 12/13: "can you also forecast to see if a player will come close to meeting an age or games record with
 * various thresholds for multiple or single stats to see if we need to track anything specifically on top of what you
 * already suggested?" The forecast (claude/pace-forecast-2026-12-14.md) found one gap: the site speaks up only within
 * five games of a round number, so a record that is a deadline weeks off has no line, and a chase that dies says
 * nothing. His answer, 12/14: "yes to the chase list. i like it", and "yep" to the plan.
 *
 * THE CHOICES (Claude's, put to him in the plan):
 *   - a record is the first place only (pace.js's lists, since 1973-74; threes 1979-80; steals and blocks 1983-84);
 *   - a games record's deadline is the game before the holder's: reaching the mark in the holder's game only ties him
 *     (0.370.105, his word of 12/23; it was the holder's game until then);
 *   - an age record's deadline is the day before he is as old as the holder was. The games he has before it are an ESTIMATE
 *     (this season's share of the calendar, CHASE regular seasons 10/20 to mid-April), so the date is what is shown;
 *   - he needs CHASE_MIN_GAMES (10) games this season for an average; the average is this season's, held flat;
 *   - listed while what he needs a game is no more than CHASE_REACH (125%) of that average: "on" at or under it,
 *     "close" above it;
 *   - single stats: the round numbers the pace rule tells (points by 100 to 1,000, then every 1,000 in points,
 *     rebounds, assists; 300 up by 100, then every 250, in threes, steals, blocks) within CHASE_AHEAD (150) of his games;
 *   - combinations (combo.js): the firsts his next CHASE_COMBO_AHEAD (82) games would bring at that average. A
 *     combination he would only come close to is not found: combo.js looks for firsts;
 *   - a chase that leaves the list stays on it CHASE_KEEP_DAYS (7) days, marked ended, with why.
 */
import { strictKey } from "./guide.js";
import { PACE_STATS, ageText } from "./pace.js";
import { comboFor, comboMark, comboList } from "./combo.js";

export const CHASE_REACH = 1.25, CHASE_MIN_GAMES = 10, CHASE_AHEAD = 150, CHASE_COMBO_AHEAD = 82, CHASE_SOON = 10, CHASE_KEEP_DAYS = 7;
const BIG3 = new Set(["pts", "reb", "ast"]), LABEL = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
const DAY = 864e5, dayOf = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY), iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const num = (v) => Number(v).toLocaleString("en-US"), r1 = (x) => Math.round(x * 10) / 10;

/** a round number the chase list follows in a single stat */
export const chaseMark = (stat, m) => (stat === "pts" ? (m < 1000 ? m % 100 === 0 : m % 1000 === 0) : BIG3.has(stat) ? m % 1000 === 0 : m >= 300 && (m < 1000 ? m % 100 === 0 : m % 250 === 0));

/**
 * The seasons ahead as [first day, last day] in days since 1970: this one from `start` to `end` (the schedule's), then
 * two more, 10/20 to 4/12 (Claude's stand-in until their schedules exist).
 */
export function chaseCalendar(start, end) {
  const y = Number(String(end).slice(0, 4));
  return [[dayOf(start), dayOf(end)], [dayOf(`${y}-10-20`), dayOf(`${y + 1}-04-12`)], [dayOf(`${y + 1}-10-20`), dayOf(`${y + 2}-04-12`)]];
}
const seasonDays = (cal, a, b) => cal.reduce((x, [s, e]) => x + Math.max(0, Math.min(b, e) - Math.max(a, s)), 0);
/** the day his k-th game from now falls on, at `gpd` of his games a calendar day in season; null past the calendar */
const dayAfter = (cal, t0, k, gpd) => { let left = k / gpd, d = t0; for (const [s, e] of cal) { const a = Math.max(d, s); if (a > e) continue; if (e - a >= left) return a + Math.ceil(left); left -= e - a; d = e; } return null; };
/** 0.370.144, 0.370.156: the day of his k-th game from now. A team that plays today has its next game today, and the ones
 *  after it a game later than his rate of games would put them; one helper for single marks and for combinations (the
 *  combinations were left on the old rule: Paul George's game 971 for "6,000 rebounds and 2,500 threes" was dated 12/31
 *  on 12/28 with Boston playing that night). `t0`, and the answer, are day numbers; null past the calendar. */
export const gameDay = (cal, t0, k, gpd, onToday) => { const kk = onToday ? k - 1 : k; return kk <= 0 ? t0 : dayAfter(cal, t0, kk, gpd); };

/**
 * players: [{ id, name, team, dob, now: { g, tot }, prior: { g, tot } }] (now: before today's games; prior: before this season)
 * table: the pace table · crossings: this season's marks (pace.js seasonCrossings) · index: combo.js comboIndex
 * cal: chaseCalendar · today
 * -> rows, soonest deadline first:
 *    { key, id, player, team, kind: "single" | "combo", stat, mark, what, by: "games" | "age", holder, rec, from,
 *      games, total, need, avg, needPer, ratio, status: "on" | "close", left (games to tie), room (games to break; tieOnly
 *      when only the tying game is left) | deadline + gamesEst (age: the last day he is younger than the holder was),
 *      more ([[stat, count]]: a combination's other parts he has not reached yet; `ratio` is the hardest part's),
 *      also (a combination first by games that is the youngest too), proj: { game, date } }
 */
// 0.370.105 (the user, 12/23, of "Needs 34 points in his next 4 games to tie": "i should be told how many to is needed to break the
// record, not tie"): a chase is measured to breaking the record. By games that is one game sooner than the holder's
// (`room` = `left` − 1; `left` stays the games to tie); with only the tying game left the row says so (`tieOnly`) and is
// measured to the tie. By age it is the day before he is as old as the holder was.
const toBreak = (left) => (left > 1 ? { room: left - 1 } : { room: left, tieOnly: true });
export function buildChases({ players, table, crossings = [], index = null, cal, today, todayTeams = null }) {
  const t0 = dayOf(today), rows = [];
  const exBy = new Map(); for (const x of crossings) { const k = `${x.stat}|${x.mark}`; if (!exBy.has(k)) exBy.set(k, []); exBy.get(k).push(x); }
  for (const p of players) {
    const { now, prior } = p; if (!now || !prior || !p.name) continue;
    const sg = now.g - prior.g; if (sg < CHASE_MIN_GAMES) continue;
    const key = strictKey(p.name), rate = Object.fromEntries(PACE_STATS.map((s) => [s, ((now.tot[s] || 0) - (prior.tot[s] || 0)) / sg]));
    const gpd = Math.min(0.5, sg / Math.max(1, t0 - cal[0][0])), bDay = p.dob ? dayOf(p.dob) : null;
    const base = (stat, mark) => ({ id: String(p.id), player: p.name, team: p.team || null, stat, mark, games: now.g, total: now.tot[stat] || 0, need: mark - (now.tot[stat] || 0), avg: r1(rate[stat]) });
    const push = (row, hardest) => { const ratio = hardest / rate[row.stat]; if (!(ratio <= CHASE_REACH)) return false; const needPer = row.need / (row.by === "games" ? row.room : row.gamesEst); rows.push({ ...row, needPer: r1(needPer), ratio: Math.round(ratio * 100) / 100, status: ratio <= 1 ? "on" : "close" }); return true; };
    // 0.370.144: a team that plays today has its next game today (Towns's game 750 was dated three days on, by his rate of games)
    const onToday = !!(todayTeams && p.team && todayTeams.has(p.team));
    const proj = (k) => { const d = gameDay(cal, t0, k, gpd, onToday); return { game: now.g + k, date: d == null ? null : iso(d) }; };
    const soloFirst = new Set();
    for (const st of PACE_STATS) {
      if (!(rate[st] > 0)) continue;
      const cur = now.tot[st] || 0, top = cur + rate[st] * CHASE_AHEAD * 1.3;
      for (const m of Object.keys(table?.stats?.[st] || {}).map(Number).sort((a, b) => a - b)) {
        if (m <= cur || m > top || !chaseMark(st, m)) continue;
        const T = table.stats[st][m], ex = (exBy.get(`${st}|${m}`) || []).filter((x) => strictKey(x.name) !== key);
        const G = [...T.g.filter((r) => strictKey(r[1]) !== key).map((r) => [r[0], r[1]]), ...ex.map((x) => [x.g, x.name])].sort((a, b) => a[0] - b[0]);
        const A = [...T.a.filter((r) => strictKey(r[1]) !== key).map((r) => [r[0], r[1], r[3]]), ...ex.filter((x) => x.age != null).map((x) => [x.age, x.name, x.ageTxt])].sort((a, b) => a[0] - b[0]);
        const b = base(st, m), k = Math.ceil(b.need / rate[st]), what = `${num(m)} ${LABEL[st]}`, from = table.fromBy?.[st] || table.from;
        if (G.length) {
          const [g1, who] = G[0], left = g1 - now.g, br = toBreak(left);
          if (left > 0 && push({ key: `${p.id}|single|${st}|${m}|games`, ...b, kind: "single", what, by: "games", holder: who, rec: g1, from, left, ...br, proj: proj(k) }, b.need / br.room) && now.g + k <= g1) soloFirst.add(`${st}|${m}`);
        }
        if (A.length && bDay != null) {
          const [a1, who, txt] = A[0], dl = bDay + a1 - 1, est = seasonDays(cal, t0, dl) * gpd;   // 0.370.105: the last day he is younger than the holder was
          if (dl > t0 && est >= 1 && push({ key: `${p.id}|single|${st}|${m}|age`, ...b, kind: "single", what, by: "age", holder: who, rec: txt, from, deadline: iso(dl), gamesEst: Math.floor(est), proj: proj(k) }, b.need / est)) { const d = gameDay(cal, t0, k, gpd, onToday); if (d != null && d <= dl) soloFirst.add(`${st}|${m}`); }
        }
      }
    }
    if (!index) continue;
    // combinations: walk his next games at the average; at each mark a combination is made of, ask combo.js
    const tot = { ...now.tot }, seen = new Set();
    for (let k = 1; k <= CHASE_COMBO_AHEAD; k++) {
      const d = gameDay(cal, t0, k, gpd, onToday); if (d == null) break;   // 0.370.156: as a single mark's game is dated
      for (const st of PACE_STATS) {
        const before = tot[st] || 0; tot[st] = before + rate[st];
        const step = BIG3.has(st) ? 1000 : 250;
        for (let m = (Math.floor(before / step) + 1) * step; m <= Math.floor(tot[st]); m += step) {
          if (!comboMark(st, m) || seen.has(`${st}|${m}`) || soloFirst.has(`${st}|${m}`)) continue; seen.add(`${st}|${m}`);
          const totals = Object.fromEntries(PACE_STATS.map((s) => [s, Math.floor(s === st ? before : tot[s] || 0)]));
          const c = comboFor({ stat: st, mark: m, games: now.g + k, date: iso(d), dob: p.dob || null, name: p.name, totals }, index, table.fromBy || {});
          if (!c || c.only) continue;
          const b = base(st, m), what = comboList(c.need), id = c.need.map((x) => x.join(":")).join("+");
          // the other parts he has not reached yet either: [stat, how many], and how hard the hardest of them is
          const more = c.need.slice(1).map(([s, f]) => [s, f - (now.tot[s] || 0)]).filter(([, n]) => n > 0);
          const hard = (room) => Math.max(b.need / room / rate[st], ...more.map(([s, n]) => (rate[s] > 0 ? n / room / rate[s] : Infinity))) * rate[st];   // as a per-game need in the stat he is reaching
          const extra = more.length ? { more } : {};
          if (c.games.first && c.games.next) {
            const left = c.games.next[1] - now.g, br = toBreak(left);
            if (left > 0) push({ key: `${p.id}|combo|${id}|games`, ...b, kind: "combo", what, parts: c.need, by: "games", holder: c.games.next[0], rec: c.games.next[1], from: c.from, left, ...br, ...extra, ...(c.age?.first ? { also: `the youngest too (${c.age.text})` } : {}), proj: { game: now.g + k, date: iso(d) } }, hard(br.room));
          } else if (c.age?.first && c.age.next?.[2] != null && bDay != null) {
            const dl = bDay + c.age.next[2] - 1, est = seasonDays(cal, t0, dl) * gpd;   // 0.370.105: as above
            if (dl > t0 && est >= 1) push({ key: `${p.id}|combo|${id}|age`, ...b, kind: "combo", what, parts: c.need, by: "age", holder: c.age.next[0], rec: c.age.next[1], from: c.from, deadline: iso(dl), gamesEst: Math.floor(est), ...extra, proj: { game: now.g + k, date: iso(d) } }, hard(est));
          }
        }
      }
    }
  }
  const room = (r) => (r.by === "games" ? r.room : r.gamesEst);
  return rows.sort((a, b) => room(a) - room(b) || a.ratio - b.ratio || a.player.localeCompare(b.player));
}

/**
 * Yesterday's chases that are not on today's list, with why. prev: the last chase file · rows: today's
 * state: (id) => { g, tot } (now) · crossings: this season's marks
 * -> ended rows (the row as it last stood, with ended: { date, why: "set" | "tied" | "late" | "gone" | "off", text }), newest first
 */
export function endedChases(prev, rows, { today, state, crossings = [] }) {
  const live = new Set(rows.map((r) => r.key)), t0 = dayOf(today), out = [];
  for (const r of prev?.rows || []) {
    if (live.has(r.key)) continue;
    const s = state(r.id), total = s?.tot?.[r.stat] ?? null, hit = total != null && total >= r.mark;
    const x = hit ? crossings.find((c) => c.stat === r.stat && c.mark === r.mark && strictKey(c.name) === strictKey(r.player)) : null;
    let why = "off", text = "no longer within reach at his average";
    if (hit && r.by === "games") { const g = x?.g ?? s.g; why = g < r.rec ? "set" : g === r.rec ? "tied" : "late"; text = why === "set" ? `done in ${num(g)} games: the fewest, ahead of ${r.holder}'s ${num(r.rec)}` : why === "tied" ? `done in ${num(g)} games: tied with ${r.holder}` : `reached in ${num(g)} games; ${r.holder} did it in ${num(r.rec)}`; }
    else if (hit) { const on = x?.d || today, ok = dayOf(on) <= dayOf(r.deadline); why = ok ? "set" : "late"; text = ok ? `done${x?.ageTxt ? ` at ${x.ageTxt}` : ""}: the youngest, ahead of ${r.holder} (${r.rec})` : `reached after the day he passed ${r.holder}'s age (${r.rec})`; }
    else if (r.by === "games" && s && s.g >= r.rec) { why = "gone"; text = `out of games: ${r.holder} did it in ${num(r.rec)}, he has played ${num(s.g)}`; }
    else if (r.by === "age" && t0 > dayOf(r.deadline)) { why = "gone"; text = `the day passed: he is now older than ${r.holder} was (${r.rec})`; }
    out.push({ ...r, ended: { date: today, why, text } });
  }
  for (const r of prev?.ended || []) if (!live.has(r.key) && !out.some((o) => o.key === r.key) && t0 - dayOf(r.ended.date) < CHASE_KEEP_DAYS) out.push(r);
  return out.sort((a, b) => b.ended.date.localeCompare(a.ended.date) || a.player.localeCompare(b.player));
}

const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`;
/** "needs 87 points in his next 3 games to break George McGinnis's 28 games to 700 points, the fewest since 1973-74 (29.0 a game; he averages 25.5)" */
export function chaseSay(r) {
  if (!r) return null;
  const unit = `${LABEL[r.stat] || r.stat}${r.more?.length ? ` (and ${r.more.map(([s, n]) => `${num(n)} ${LABEL[s] || s}`).join(", ")})` : ""}`, pace = `${r.needPer} a game; he averages ${r.avg}`;
  const games = (n) => (n === 1 ? "game" : `${num(n)} games`), room = r.room ?? r.left;
  if (r.by === "games") return r.tieOnly || r.room == null
    ? `needs ${num(r.need)} ${unit} in his next ${games(r.left)} to tie ${r.holder}'s ${num(r.rec)} games to ${r.what}, the fewest since ${r.from}${r.tieOnly ? "; he can no longer break it" : ""} (${pace})`
    : `needs ${num(r.need)} ${unit} in his next ${games(room)} to break ${r.holder}'s ${num(r.rec)} games to ${r.what}, the fewest since ${r.from} (${pace})`;
  return `needs ${num(r.need)} ${unit} by ${md(r.deadline)} to be the youngest to ${r.what} since ${r.from}; ${r.holder} was ${r.rec} (about ${num(r.gamesEst)} of his games, ${pace})`;
}
export { ageText };
