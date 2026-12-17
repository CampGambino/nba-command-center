/**
 * A player's last N games against every N-game stretch on file (0.355.0).
 *
 * The user, 12/16/26, of Victor Wembanyama's last nine games (39.2 points, 13.1 rebounds): "do we have a system to catch insane
 * stat lines over the course of games. I don't even know how this pergame averages and shooting percentages compare to any
 * other 9-game stretch in history"; then "i like the stretch against history, which should be vast given the example I had was
 * a nine-game sample. we could even breakdown by month or over a certain number of games or some other filters".
 *
 * The rule: for a player on tonight's slate, his last N games (N from 5 to 15, all this season, the last of them within two
 * weeks) are set against every run of N games inside one season since 1973-74 (src/data/stretch-logs-*.json.gz, every notable
 * season's game lines; this season from the build's own box scores). The floors are his own averages rounded down (39.2 points
 * is "39+"), one stat or two together. A line is said only when at most STRETCH.others other players have ever had such a run,
 * and it names them; the table under it shows each one's best run. Steals and blocks are whole in the logs only from 1983-84,
 * so a floor in either is counted, and said, from 1983-84.
 *
 * Claude's numbers, his to change, and conservative to start: N from 5; two stats at most (three floors cut to a player's own
 * line would make every good week "the only one"); 3 other players or fewer; the floors a stat needs before it can be told.
 */
export const STRETCH = { minN: 5, maxN: 15, others: 3, days: 14, full: "1983-84", from: "1973-74",
  // a stat is told only at or above its floor; its "+" mark is his average rounded down to the step
  stats: { pts: { floor: 25, step: 1, say: "points" }, reb: { floor: 12, step: 1, say: "rebounds" }, ast: { floor: 9, step: 1, say: "assists" },
    stl: { floor: 2.5, step: 0.5, say: "steals", late: true }, blk: { floor: 2.5, step: 0.5, say: "blocks", late: true }, fg3m: { floor: 4, step: 0.5, say: "threes" },
    fg: { floor: 50, step: 1, say: "shooting", with: "pts", minPts: 30 } },   // field goal %, only beside 30+ points
  base: 3.6, bump: [0.9, 0.7, 0.5, 0.3], oneStat: 0.1 };
export const COLS = ["pts", "reb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"];
// 0.356.0: a season is in the table (tools/stretch-table.mjs) and in the page's file for this season (packNow) when some run of 3 to
// 20 of its games averages one of these; the Stretches page asks for at least one floor at or above them, so its answers are whole
export const KEEP = { pts: 25, reb: 12, ast: 9, stl: 2.5, blk: 2.5, fg3m: 4 };
const dayOf = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 864e5), dateOf = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim();

/** One season's games as prefix sums: { name, sea, n, days[], sum: { col: Int32Array(n + 1) }, gone: { stl, blk: Int32Array } } */
function season(name, sea, days, col) {
  const n = days.length, sum = {}, gone = {};
  for (const k of COLS) { const a = new Int32Array(n + 1), src = col[k]; for (let i = 0; i < n; i++) a[i + 1] = a[i] + (src[i] == null ? 0 : src[i]); sum[k] = a; }
  for (const k of ["stl", "blk"]) { const a = new Int32Array(n + 1), src = col[k]; for (let i = 0; i < n; i++) a[i + 1] = a[i] + (src[i] == null ? 1 : 0); gone[k] = a; }
  return { name, key: plain(name), sea, n, days, sum, gone };
}
/**
 * 0.356.0 (the user, 12/16: "we could even breakdown by month or over a certain number of games or some other filters"; "Yes" to
 * the Stretches page): this season's seasons that reach a KEEP floor, packed like the table (12 bytes a game: the days since his
 * game before, then COLS), for docs/stretches.html, which reads the table and this file.
 */
export function packNow(cur, { table = null, through = null } = {}) {
  const names = [], seasons = [];
  for (const S of Object.values(cur || {})) {
    let keep = false;
    for (const [k, floor] of Object.entries(KEEP)) for (let n = 3; n <= Math.min(20, S.n) && !keep; n++) for (let i = 0; i + n <= S.n; i++) if (S.sum[k][i + n] - S.sum[k][i] >= floor * n - 1e-9) { keep = true; break; }
    if (!keep) continue;
    const b = Buffer.alloc(S.n * 12);
    for (let i = 0; i < S.n; i++) { b[i * 12] = i ? Math.min(254, S.days[i] - S.days[i - 1]) : 0; COLS.forEach((k, c) => { b[i * 12 + 1 + c] = Math.min(254, S.sum[k][i + 1] - S.sum[k][i]); }); }
    names.push(S.name); seasons.push([names.length - 1, S.sea, dateOf(S.days[0]), b.toString("base64")]);
  }
  return { v: 1, season: seasons[0]?.[1] || null, table, through, keep: KEEP, cols: ["gap", ...COLS], names, seasons };
}
/** The packed table (tools/stretch-table.mjs) -> seasons. */
export function decodeStretchTable(T) {
  if (!T?.seasons) return [];
  return T.seasons.map(([pi, sea, first, b64]) => { const b = Buffer.from(b64, "base64"), n = b.length / 12, days = new Array(n), col = Object.fromEntries(COLS.map((k) => [k, new Array(n)]));
    let d = dayOf(first);
    for (let i = 0; i < n; i++) { d += b[i * 12]; days[i] = d; COLS.forEach((k, c) => { const v = b[i * 12 + 1 + c]; col[k][i] = v === 255 ? null : v; }); }
    return season(T.names[pi], sea, days, col); });
}
/** This season's games from the results store rows -> { id: season } (pl row: side, start, min, pts, fgm, fga, 3m, 3a, ftm, fta, reb, ast, tov, stl, blk). */
export function currentSeasons(rows, names, sea) {
  const by = {};
  for (const g of [...rows].sort((a, b) => a.d.localeCompare(b.d))) for (const [id, r] of Object.entries(g.pl || {})) {
    if (!(r[2] > 0)) continue;
    (by[id] ||= { team: null, d: [], col: Object.fromEntries(COLS.map((k) => [k, []])) });
    const o = by[id]; o.team = r[0] === 0 ? g.h : g.a; o.d.push(dayOf(g.d));
    const v = { pts: r[3], fgm: r[4], fga: r[5], fg3m: r[6], fg3a: r[7], ftm: r[8], fta: r[9], reb: r[10], ast: r[11], stl: r[13], blk: r[14] };
    for (const k of COLS) o.col[k].push(v[k] ?? 0);
  }
  return Object.fromEntries(Object.entries(by).map(([id, o]) => [id, { ...season(names[id] || id, sea, o.d, o.col), team: o.team, id }]));
}
// a window's value in a stat: an average a game, or the field goal % of the window
const val = (S, k, i, n) => (k === "fg" ? (S.sum.fga[i + n] - S.sum.fga[i] ? (100 * (S.sum.fgm[i + n] - S.sum.fgm[i])) / (S.sum.fga[i + n] - S.sum.fga[i]) : 0) : (S.sum[k][i + n] - S.sum[k][i]) / n);
const whole = (S, k, i, n) => !S.gone[k] || S.gone[k][i + n] === S.gone[k][i];
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1), md = (day, yr) => { const d = dateOf(day); return `${+d.slice(5, 7)}/${+d.slice(8, 10)}${yr ? `/${d.slice(2, 4)}` : ""}`; };
const an = (n) => (n === 8 || n === 11 ? "an" : "a");   // an 8-game, an 11-game
const sayFloor = (k, f) => (k === "fg" ? `${f}%+ shooting` : `${Number.isInteger(f) ? f : f.toFixed(1)}+ ${STRETCH.stats[k].say}`);

/**
 * hist: decodeStretchTable(...) · cur: currentSeasons(...) · slate: [{ away, home }] · today "YYYY-MM-DD"
 * -> lines (kind "era", key `stretch|<id>`), one a player at most, each with its table
 */
export function stretchLines({ hist, cur, slate = [], today, out = () => false }) {
  if (!hist?.length || !cur) return [];
  const playing = new Set(slate.flatMap((g) => [g.away, g.home])), all = [...hist, ...Object.values(cur)], lines = [];
  // the most any window of n games reaches in each stat, a season: lets a floor skip nearly every season without a scan
  const peaks = new Map();
  const peak = (S, n) => { let m = peaks.get(S); if (!m) peaks.set(S, (m = {})); if (m[n]) return m[n];
    const p = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fg3m: 0 };
    for (let i = 0; i + n <= S.n; i++) for (const k in p) { if (!whole(S, k, i, n)) continue; const v = S.sum[k][i + n] - S.sum[k][i]; if (v > p[k]) p[k] = v; }
    return (m[n] = p); };
  for (const me of Object.values(cur)) {
    if (!playing.has(me.team) || me.n < STRETCH.minN || dayOf(today) - me.days[me.n - 1] > STRETCH.days || out(me)) continue;
    let best = null;
    for (let n = STRETCH.minN; n <= Math.min(STRETCH.maxN, me.n); n++) {
      const i0 = me.n - n, mine = {}, floors = {};
      for (const [k, st] of Object.entries(STRETCH.stats)) { const v = val(me, k, i0, n); mine[k] = v; if (v >= st.floor && (!st.with || mine[st.with] >= st.minPts)) floors[k] = Math.floor(v / st.step + 1e-9) * st.step; }
      const keys = Object.keys(floors).filter((k) => k !== "fg");
      const combos = [...keys.map((k) => [k]), ...keys.flatMap((a, x) => keys.slice(x + 1).map((b) => [a, b])), ...(floors.fg != null ? [["pts", "fg"]] : [])];
      for (const combo of combos) {
        const late = combo.some((k) => STRETCH.stats[k].late), found = new Map();
        for (const S of all) {
          if (S.key === me.key || S.n < n || (late && S.sea < STRETCH.full)) continue;
          const p = peak(S, n);
          if (combo.some((k) => k !== "fg" && p[k] < floors[k] * n - 1e-9)) continue;
          for (let i = 0; i + n <= S.n; i++) {
            if (!combo.every((k) => whole(S, k, i, n) && val(S, k, i, n) >= floors[k] - 1e-9)) continue;
            const was = found.get(S.key), v = val(S, combo[0], i, n);
            if (!was || v > was.v) found.set(S.key, { S, i, v });
          }
          if (found.size > STRETCH.others) break;
        }
        if (found.size > STRETCH.others) continue;
        // fewest others first. Level at none: the one-stat claim (the plainer "no one else"). Level above none: two stats (as rare,
        // and it says more of him). Then the longer stretch.
        const c = { n, i0, combo, floors, mine, late, found: [...found.values()].sort((a, b) => b.v - a.v) };
        if (!best || c.found.length < best.found.length || (c.found.length === best.found.length && ((c.found.length ? combo.length > best.combo.length : combo.length < best.combo.length) || (combo.length === best.combo.length && n > best.n)))) best = c;
      }
    }
    if (!best) continue;
    const { n, i0, combo, floors, mine, late, found } = best, since = late ? STRETCH.full : STRETCH.from;
    const what = combo.map((k) => sayFloor(k, floors[k])).join(" and "), who = found.map((f) => `${f.S.name} (${f.S.sea})`);
    const his = combo.map((k) => (k === "fg" ? `${r1(mine.fg)}% shooting` : `${r1(mine[k])} ${STRETCH.stats[k].say}`)).join(combo.includes("fg") ? " on " : " and ") + (combo.includes("fg") ? "" : " a game");
    const text = `${me.name} over his last ${n} games: ${his}. Since ${since}, ${who.length ? `only ${who.length === 1 ? who[0] : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1]}`} ${who.length === 1 ? "has" : "have"} had` : "no one else has had"} ${an(n)} ${n}-game stretch of ${what}`;
    const row = (S, i, yr) => [S.name, S.sea, `${md(S.days[i], yr)} to ${md(S.days[i + n - 1], yr)}`, r1(val(S, "pts", i, n)), r1(val(S, "reb", i, n)), r1(val(S, "ast", i, n)),
      ...(late ? [r1(val(S, "stl", i, n)), r1(val(S, "blk", i, n))] : []), ...(combo.includes("fg3m") ? [r1(val(S, "fg3m", i, n))] : []), `${r1(val(S, "fg", i, n))}%`];
    lines.push({ kind: "era", team: me.team, player: me.name, id: me.id, key: `stretch|${me.id}`, text,
      score: Math.round((STRETCH.base + (STRETCH.bump[found.length] || 0) + (combo.length === 1 ? STRETCH.oneStat : 0) + Math.min(0.3, (n - STRETCH.minN) * 0.03)) * 100) / 100,
      stretch: { n, combo, floors: Object.fromEntries(combo.map((k) => [k, floors[k]])), others: found.length, since },
      table: { link: `stretches.html?n=${n}&${combo.map((k) => `${k}=${floors[k]}`).join("&")}`, linkText: "Every such stretch, and other lengths and months", title: `${n}-game stretches of ${what}, since ${since}`, cols: ["Player", "Season", "Games", "PTS", "REB", "AST", ...(late ? ["STL", "BLK"] : []), ...(combo.includes("fg3m") ? ["3PM"] : []), "FG%"], hi: 0,
        rows: [row(me, i0, false), ...found.map((f) => row(f.S, f.i, true))] } });
  }
  return lines.sort((a, b) => b.score - a.score);
}
