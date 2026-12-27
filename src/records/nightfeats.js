// Four kinds of line the coverage cites and no check on the site stated (0.192.0; the user, 11/29: "1, 4, and birthdays are fine
// to start", from the season backfill of the buzz check, and Deandre Ayton's "scored for the first time since November 16th"):
//
//   scorelessLines   a run of games played without a point: the run going on (tonight's notes) and the run that ended last night
//   teamMarkLines    last night's team games that set or tied a season high or low: the NBA's, the team's own, or what the
//                    opponent has allowed ("the Grizzlies' NBA season-high 42 assists", "the Spurs' season-low 93")
//   mateLines        teammates in the same game, against every team game since 1993-94 ("Grimes 47 and Dončić 35";
//                    "Embiid, Brown and Maxey 25+ each")
//   ageLines         youngest and oldest with a feat, a teenager's counts and single-game highs, and 35-and-over counts, since
//                    1993-94, from birthdates (src/data/birthdates.json); teenChase: a teenager's points against the teen list
//
// Every line counts only games a player played (minutes, or the few seconds the store marks). Nothing here is cut for being
// small; the score says how much it matters (the user: "rank and grade instead of cutting").
import { ord, md, mdy, nick, poss } from "../text.js";
import { sinceOf } from "./morefeats.js";

const r2 = (x) => Math.round(x * 100) / 100;
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const sumMin = (gs) => Math.round(gs.reduce((a, g) => a + (g.min || 0), 0));

// ---------- ages ----------
const DAY = 864e5;
export const ageDays = (dob, d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${dob}T12:00:00Z`)) / DAY);
// a 2/29 birthday falls on 2/28 in other years
const birthday = (dob, years) => { const y = +dob.slice(0, 4) + years, leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; return `${y}${dob.slice(4) === "-02-29" && !leap ? "-02-28" : dob.slice(4)}`; };
export const isTeen = (dob, d) => d < birthday(dob, 20);
export function ageText(dob, d) {
  let y = +d.slice(0, 4) - +dob.slice(0, 4);
  if (d.slice(5) < dob.slice(5)) y--;
  const days = ageDays(birthday(dob, y), d);
  return `${y} years, ${pl(days, "day")}`;
}
const dd = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk].filter((x) => x >= 10).length;
/** [key, test, the number it is about] */
export const AGE_FEATS = [
  ["pts20", (l) => l.pts >= 20, (l) => l.pts], ["pts30", (l) => l.pts >= 30, (l) => l.pts], ["pts40", (l) => l.pts >= 40, (l) => l.pts], ["pts50", (l) => l.pts >= 50, (l) => l.pts],
  ["reb15", (l) => l.reb >= 15, (l) => l.reb], ["reb20", (l) => l.reb >= 20, (l) => l.reb], ["ast10", (l) => l.ast >= 10, (l) => l.ast], ["ast15", (l) => l.ast >= 15, (l) => l.ast],
  ["dd", (l) => dd(l) >= 2, (l) => l.pts], ["td", (l) => dd(l) >= 3, (l) => l.pts],
];
const FEAT_SAY = { pts20: ["a 20-point game", "20-point game"], pts30: ["a 30-point game", "30-point game"], pts40: ["a 40-point game", "40-point game"], pts50: ["a 50-point game", "50-point game"],
  reb15: ["a 15-rebound game", "15-rebound game"], reb20: ["a 20-rebound game", "20-rebound game"], ast10: ["a 10-assist game", "10-assist game"], ast15: ["a 15-assist game", "15-assist game"],
  dd: ["a double-double", "double-double"], td: ["a triple-double", "triple-double"] };
// the order a player's feats are weighed in: the bigger feat of the same stat first (one stat, one number)
const FAMILY = { pts50: "pts", pts40: "pts", pts30: "pts", pts20: "pts", reb20: "reb", reb15: "reb", ast15: "ast", ast10: "ast", td: "multi", dd: "multi" };
// feats rare enough that extending one's own mark is news each time (a 20-point game is most nights)
const RARE = new Set(["pts40", "pts50", "td", "reb20", "ast15"]);
const BIG = ["pts50", "pts40", "td", "reb20", "ast15", "pts30", "reb15", "ast10", "dd", "pts20"];

// ---------- 1. scoreless runs ----------
/**
 * pg: playerGames(rows) (this season). careers: { id: { games, pts } } before this season (the guides' season rows).
 * stars: prep prominence by name (0-1). since: last night's date. Returns { prep, last }.
 *   prep: a run of 3+ straight games played without a point that is still going (kind "pstreak", for tonight's notes)
 *   last: a run of 3+ that ended last night ("scored for the first time since 11/16")
 */
// minutes (0.218.0; the user, 12/2: "three or four straight games without a point but it's less than 25 minutes doesn't need to be
// marked upon … that's essentially one game for most players. find a good line for minutes without a stat"): a run is said
// from 40 minutes on the floor (the user, 12/2, 7:55 PM: "Minutes without point can be checked at 40. A full game for most players
// is 36 minutes"; 0.218.0 had Claude's 48).
export const SCORELESS = { min: 3, minutes: 40 };
export function scorelessLines({ pg, names = {}, careers = {}, stars = {}, since }) {
  const prep = [], last = [];
  for (const [id, all] of Object.entries(pg || {})) {
    const games = all.filter((g) => g.min > 0 || g.cameo), name = names[id];
    if (!name || games.length < SCORELESS.min) continue;
    const runBack = (end) => { let i = end; while (i >= 0 && !(games[i].pts > 0)) i--; return { from: i + 1, n: end - i, before: i >= 0 ? games[i] : null }; };
    const c = careers[id] || { games: 0, pts: 0 }, cg = c.games + games.length, cp = c.pts + games.reduce((a, g) => a + (g.pts || 0), 0);
    const ppg = cg ? cp / cg : 0, prom = stars[name] ?? 0;
    // A known scorer going without a point is the story; a deep reserve's run is his normal and sits low.
    const weight = (n, min) => 2.4 + Math.min(0.6, (n - SCORELESS.min) * 0.15) + Math.min(1.2, Math.max(0, ppg - 4) * 0.1) + 0.6 * prom + Math.min(0.4, min / 75);
    const career = ppg >= 4 && c.games >= 82 ? `; he has averaged ${ppg.toFixed(1)} points for his career` : "";
    const L = games.length - 1, cur = runBack(L);
    if (cur.n >= SCORELESS.min && sumMin(games.slice(cur.from)) >= SCORELESS.minutes) {
      const run = games.slice(cur.from), m = sumMin(run), fga = run.reduce((a, g) => a + (g.fga || 0), 0), fgm = run.reduce((a, g) => a + (g.fgm || 0), 0);
      const all0 = cur.before == null;
      prep.push({ kind: "pstreak", team: games[L].team, player: name, key: `scoreless|${id}`, zero: { stat: "pts" }, score: r2(weight(cur.n, m)),
        text: `${name} has gone ${cur.n} straight games without a point${all0 ? " (every game he has played this season)" : ""}: ${pl(m, "minute")}, ${fgm}-for-${fga} from the field since ${md(run[0].d)}${career}` });
    }
    // ended last night: he scored, and the games before were 3+ without a point
    const g = games[L];
    if (g.d >= since && g.pts > 0 && L >= SCORELESS.min) {
      const prev = runBack(L - 1);
      if (prev.n >= SCORELESS.min) {
        const run = games.slice(prev.from, L), m = sumMin(run);
        last.push({ kind: "unique", team: g.team, player: name, date: g.d, key: `scoreless-end|${id}|${g.d}`, score: r2(weight(prev.n, m) + 0.2),
          text: `${name} scored for the first time ${prev.before ? `since ${md(prev.before.d)}` : "this season"}: ${pl(g.pts, "point")} (${g.fga ? `${g.fgm}-for-${g.fga}` : g.fta ? `${g.ftm}-for-${g.fta} from the line` : "no shots"}) in ${pl(Math.round(g.min), "minute")} vs ${g.opp}, after ${prev.n} straight games without a point (${pl(m, "minute")})${career}` });
      }
    }
  }
  return { prep, last };
}

// ---------- 2. team season highs and lows ----------
// TEAM_BOX_KEYS (the results store's hb/ab): fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf
const BX = { fgm: 0, fga: 1, fg3m: 2, ast: 8, stl: 9, blk: 10, tov: 11 };
export const MARK_STATS = [
  // key, value, directions, how it is said, weight
  ["pts", (s) => s.pts, ["hi", "lo"], (s) => `scored ${s.pts}`, 0],
  ["fg", (s) => (s.fga ? s.fgm / s.fga : null), ["hi", "lo"], (s) => `shot ${(100 * s.fgm / s.fga).toFixed(1)}% (${s.fgm}-for-${s.fga})`, 0],
  ["fgm", (s) => s.fgm, ["hi", "lo"], (s) => `made ${pl(s.fgm, "field goal")}`, -0.1],   // the buzz check, 11/29: "Washington matched its season low with 28 field goals"
  ["ast", (s) => s.ast, ["hi", "lo"], (s) => `had ${pl(s.ast, "assist")}`, 0],
  ["fg3m", (s) => s.fg3m, ["hi", "lo"], (s) => `made ${pl(s.fg3m, "three")}`, 0],
  ["reb", (s) => s.reb, ["hi", "lo"], (s) => `grabbed ${pl(s.reb, "rebound")}`, -0.2],
  ["stl", (s) => s.stl, ["hi"], (s) => `had ${pl(s.stl, "steal")}`, -0.3],
  ["blk", (s) => s.blk, ["hi"], (s) => `blocked ${pl(s.blk, "shot")}`, -0.3],
  ["tov", (s) => s.tov, ["hi", "lo"], (s) => `committed ${pl(s.tov, "turnover")}`, -0.3],
];
export const MARKS = { teamGames: 5, fullTeam: 10, leagueGames: 150, parts: 3 };
const TIE_OK = new Set(["pts", "fgm", "ast", "fg3m"]);
function sides(g) {
  if (!Array.isArray(g.hb) || !Array.isArray(g.ab)) return [];
  const one = (b, pts) => ({ pts, fgm: b[BX.fgm], fga: b[BX.fga], fg3m: b[BX.fg3m], ast: b[BX.ast], stl: b[BX.stl], blk: b[BX.blk], tov: b[BX.tov], reb: (b[6] || 0) + (b[7] || 0) });
  return [{ team: g.h, opp: g.a, s: one(g.hb, g.hs) }, { team: g.a, opp: g.h, s: one(g.ab, g.as) }];
}
/** rows: this season's results rows; since: last night. records: last night's record lines, whose numbers aren't said again. */
export function teamMarkLines({ rows, since, records = [] }) {
  const all = [...rows].filter((g) => !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)));
  const out = [];
  for (const g of all.filter((x) => x.d >= since)) {
    const before = all.filter((x) => x.d < g.d).flatMap(sides);
    if (!before.length) continue;
    for (const side of sides(g)) {
      const T = side.team, O = side.opp, otNote = g.ot ? ` in ${g.ot > 1 ? `${g.ot}OT` : "overtime"}` : "";
      const parts = [];
      let score = 0;
      for (const [k, val, dirs, say, w] of MARK_STATS) {
        const v = val(side.s);
        if (v == null || Number.isNaN(v)) continue;
        const lg = before.map((x) => val(x.s)).filter((x) => x != null), own = before.filter((x) => x.team === T).map((x) => val(x.s)).filter((x) => x != null), alw = before.filter((x) => x.opp === O).map((x) => val(x.s)).filter((x) => x != null);
        for (const dir of dirs) {
          const best = (xs) => (dir === "hi" ? Math.max(...xs) : Math.min(...xs)), beat = (xs) => (dir === "hi" ? v > best(xs) : v < best(xs)), tie = (xs) => Math.abs(v - best(xs)) < 1e-9;
          // A tie of a team's own high or low counts for the headline numbers (points, assists, threes); a team's 7 steals
          // "tying" its season high is most nights. A number that is both a team's high and its low says nothing yet.
          const flat = (xs) => Math.max(...xs) === Math.min(...xs);
          const flag = (xs, n, ties) => (xs.length >= n && !flat(xs) ? (beat(xs) ? "set" : ties && tie(xs) ? "tie" : null) : null);
          const L = flag(lg, MARKS.leagueGames, TIE_OK.has(k)), M = L ? null : flag(own, MARKS.teamGames, TIE_OK.has(k)), A = L ? null : flag(alw, MARKS.teamGames, TIE_OK.has(k));
          if (!L && !M && !A) continue;
          const fg = k === "fg", sup = fg ? (dir === "hi" ? "best" : "worst") : dir === "hi" ? "most" : "fewest";
          const p = [];
          if (L) p.push(`${L === "tie" ? "tied for " : ""}the ${sup}${fg ? " shooting game" : ""} by any team this season`);
          if (M) p.push(`${M === "tie" ? "tied for " : ""}their ${sup}${fg ? " shooting game" : ""} this season`);
          if (A) p.push(fg ? `${A === "tie" ? "tied for " : ""}the ${sup} any team has shot against the ${nick(O)} this season` : `${A === "tie" ? "tied for " : ""}the ${sup} the ${nick(O)} have ${k === "tov" ? "forced" : "allowed"} this season`);
          const sc = (L ? 3.9 + (L === "set" ? 0.2 : 0) : (M ? 2.9 : 0) + (A ? (M ? 0.3 : 2.8) : 0) - (M === "tie" && (!A || A === "tie") ? 0.2 : 0)) + w + (dir === "lo" && ["ast", "reb", "fg3m"].includes(k) ? -0.2 : 0)
            - (!L && Math.max(M ? own.length : 99, A ? alw.length : 99) < MARKS.fullTeam && Math.min(M ? own.length : 99, A ? alw.length : 99) < MARKS.fullTeam ? 0.3 : 0);   // a season low after 5 games counts less than after 20
          // the same number said by a record line last night (a franchise or NBA record): that line says it
          const num = fg ? (100 * side.s.fgm / side.s.fga).toFixed(1) : String(v);
          if (records.some((l) => (l.team === T || l.team === O) && l.date === g.d && new RegExp(`\\b${num.replace(".", "\\.")}\\b`).test(l.text))) continue;
          parts.push({ sc, say: `${say(side.s)}${k === "pts" ? otNote : ""}`, p: p.join("; "), k, dir });
        }
      }
      if (!parts.length) continue;
      // one line a team a game: its marks together, the biggest first
      parts.sort((a, b) => b.sc - a.sc);
      parts.splice(MARKS.parts);
      score = parts[0].sc + Math.min(0.4, 0.15 * (parts.length - 1));
      const res = `${/^8/.test(String(side.s.pts)) ? "an" : "a"} ${side.s.pts}-${T === g.h ? g.as : g.hs} ${side.s.pts > (T === g.h ? g.as : g.hs) ? "win" : "loss"}`;
      out.push({ kind: "unique", team: T, player: null, date: g.d, key: `teammark|${T}|${g.d}`, score: r2(score), marks: parts.map((p) => `${p.k}:${p.dir}`),
        text: [`The ${nick(T)} ${parts[0].say} vs the ${nick(O)} (${res}): ${parts[0].p}`, ...parts.slice(1).map((p) => `They also ${p.say}: ${p.p}`)].join(". ") });
    }
  }
  return out;
}

// ---------- 3. teammates in the same game ----------
const tops = (g, side) => Object.entries(g.pl || {}).filter(([id, v]) => v[0] === side && (v[2] > 0 || v[3] > 0 || (g.z || []).includes(id))).map(([id, v]) => [id, v[3] || 0]).sort((a, b) => b[1] - a[1]).slice(0, 4);
const floor5 = (x) => Math.floor(x / 5) * 5;
/**
 * hist: src/data/teammates-history-2025-26.json. rows: this season. One line a team a game: the rarest of its pair (2nd scorer
 * 30+), trio (3rd 25+) and four (4th 20+), counted against every team game on file before it (since 1993-94).
 */
export const MATES = { seasons: 33 };   // the seasons the grade's steps were set on (1993-94 to 2025-26)
export function mateLines({ rows, hist, names = {}, since }) {
  if (!hist?.games) return [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  const season = [];
  for (const g of rows) for (const [side, t] of [[0, g.h], [1, g.a]]) season.push([g.d, t, tops(g, side)]);
  const pool = [...hist.games, ...season];
  const out = [];
  for (const g of rows.filter((x) => x.d >= since)) {
    for (const [side, T, O] of [[0, g.h, g.a], [1, g.a, g.h]]) {
      const top = tops(g, side), prior = pool.filter((x) => x[0] < g.d);
      const feats = [];
      // a pair: the top two, each at his own level (45 and 35; 35 each)
      if ((top[1]?.[1] ?? 0) >= 30) {
        const A = floor5(top[0][1]), B = floor5(top[1][1]), hit = (x) => (x[2][0]?.[1] ?? 0) >= A && (x[2][1]?.[1] ?? 0) >= B;
        // 0.370.23 (the home page review of 12/18, finding 7: "Tyrese Maxey (31) and Joel Embiid (30) scored 30+ each … the 15th
        // time for the two of them" with 16 such games on file; the one missed was 12/22/23, when Tobias Harris's 33 led the
        // team and Embiid was third; its rule: "count every game where both reached the level, not only games where they
        // were the top two"): the two of them, each at a level, wherever they stood among the team's scorers that night
        const ptsOf = (x, id) => x[2].find((y) => y[0] === id)?.[1] ?? 0;
        const same = prior.filter((x) => { const a = ptsOf(x, top[0][0]), b = ptsOf(x, top[1][0]); return Math.max(a, b) >= A && Math.min(a, b) >= B; }).length;
        feats.push({ who: top.slice(0, 2), lvl: A === B ? `${A}+ each` : `${A}+ and ${B}+`, hit, same, kind: "pair" });
      }
      if ((top[2]?.[1] ?? 0) >= 25) { const C = floor5(top[2][1]); feats.push({ who: top.slice(0, 3), lvl: `${C}+ each`, hit: (x) => (x[2][2]?.[1] ?? 0) >= C, kind: "trio" }); }
      if ((top[3]?.[1] ?? 0) >= 20) { const C = floor5(top[3][1]); feats.push({ who: top.slice(0, 4), lvl: `${C}+ each`, hit: (x) => (x[2][3]?.[1] ?? 0) >= C, kind: "four" }); }
      if (!feats.length) continue;
      for (const f of feats) { f.nL = prior.filter(f.hit).length; f.also = [...new Set(pool.filter((x) => x[0] === g.d && x[1] !== T && f.hit(x)).map((x) => x[1]))]; f.fr = prior.filter((x) => x[1] === T && f.hit(x)); }
      feats.sort((a, b) => a.nL - b.nL);
      const f = feats[0], n = f.who.length, lastF = f.fr.sort((a, b) => b[0].localeCompare(a[0]))[0];
      const list = f.who.map(([id, p]) => `${nm(id)} (${p})`), who = n === 2 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list[n - 1]}`;
      const group = { 2: "teammates", 3: "three teammates", 4: "four teammates" }[n];
      const league = f.nL === 0 ? `a first for any team since ${sinceOf(hist)}` : `the ${ord(f.nL + 1)} time since ${sinceOf(hist)} any team has had ${group} score ${f.lvl}`;
      // 0.370.136 (the 12/11 review: two teams on one night, both "the 1258th time"): a night another team did it too says so
      const shared = f.also.length ? `; ${f.also.join(" and ")} did it the same night` : "";
      const fran = f.fr.length === 0 ? `the ${poss(T)} first` : `the ${poss(T)} ${ord(f.fr.length + 1)}; their last: ${lastF[2].slice(0, n).map((y) => nm(y[0])).join(n === 2 ? " and " : ", ")}, ${mdy(lastF[0])}`;
      // 0.212.0 (the user, 12/2: "go for all the fixes that makes sense"): graded by how often a season, not by the raw count.
      // The steps (5, 20, 60, 150, 400) were set on the 33 seasons from 1993-94; with the games from 1976-77 the same night
      // read "the 30th time", not "the 21st", and fell a step. per33: the count as it would be over 33 seasons.
      const per33 = f.nL * (MATES.seasons / Math.max(MATES.seasons, +g.d.slice(0, 4) - (+g.d.slice(5, 7) >= 8 ? 0 : 1) - +String(hist.from || "1993-94").slice(0, 4)));
      const sc = (per33 <= 5 ? 4.6 : per33 <= 20 ? 4.2 : per33 <= 60 ? 3.8 : per33 <= 150 ? 3.4 : per33 <= 400 ? 3.0 : 2.7) + (f.fr.length === 0 ? 0.2 : 0);
      out.push({ kind: "unique", team: T, player: null, date: g.d, key: `mates|${T}|${g.d}`, score: r2(sc),
        text: `${who} scored ${f.lvl} for the ${nick(T)} vs ${nick(O)}: ${league} (${fran})${f.same ? `; the ${ord(f.same + 1)} time for the two of them` : ""}${shared}` });
    }
  }
  return out;
}

// ---------- 4. ages ----------
// the age table is usable only whole (tools/night-history.mjs writes every part)
const ageReady = (hist) => !!(hist?.feats && hist.young && hist.old && hist.teen && hist.over35 && hist.teenHigh?.pts && hist.teenHigh.reb && hist.teenHigh.ast);
/** This season's games before `since` folded into the archive's lists (youngest and oldest a player, teen and 35+ counts). */
function ageTables({ hist, pg, dob, since }) {
  const young = {}, old = {}, teen = {}, over35 = {}, teenHigh = { pts: [...hist.teenHigh.pts], reb: [...hist.teenHigh.reb], ast: [...hist.teenHigh.ast] };
  for (const k of hist.feats) { young[k] = Object.fromEntries((hist.young[k] || []).map((x) => [x[1], x])); old[k] = Object.fromEntries((hist.old[k] || []).map((x) => [x[1], x])); }
  for (const [id, r] of Object.entries(hist.teen)) teen[id] = { ...r };
  for (const [id, r] of Object.entries(hist.over35)) over35[id] = { ...r };
  for (const [id, games] of Object.entries(pg)) {
    const b = dob[id];
    if (!b) continue;
    for (const g of games.filter((x) => x.d < since && (x.min > 0 || x.cameo))) {
      const age = ageDays(b, g.d), t = isTeen(b, g.d), v = age >= 35 * 365.25;
      for (const [k, test, val] of AGE_FEATS) {
        if (!test(g)) continue;
        if (!young[k][id] || age < young[k][id][0]) young[k][id] = [age, id, g.d, val(g)];
        if (!old[k][id] || age > old[k][id][0]) old[k][id] = [age, id, g.d, val(g)];
        if (t) { const r = (teen[id] ??= { games: 0, pts: 0, reb: 0, ast: 0 }); r[k] = (r[k] || 0) + 1; }
        if (v) { const r = (over35[id] ??= {}); r[k] = (r[k] || 0) + 1; }
      }
      if (t) { const r = (teen[id] ??= { games: 0, pts: 0, reb: 0, ast: 0 }); r.games++; r.pts += g.pts || 0; r.reb += g.reb || 0; r.ast += g.ast || 0; for (const k of ["pts", "reb", "ast"]) teenHigh[k].push([g[k] || 0, id, g.d, age]); }
    }
  }
  return { young, old, teen, over35, teenHigh };
}
const rankBy = (n, list, better) => 1 + list.filter(better).length;
const placeWord = (r, word) => (r === 1 ? `the ${word}` : `the ${ord(r)}-${word}`);

/** Last night's age lines: one a player, his feats together. */
export function ageLines({ pg, dob, hist, names = {}, since }) {
  if (!ageReady(hist) || !dob) return [];
  const T = ageTables({ hist, pg, dob, since }), out = [];
  const nm = (id) => names[id] || hist.names?.[id] || id;
  for (const [id, games] of Object.entries(pg)) {
    const b = dob[id];
    if (!b) continue;
    for (const g of games.filter((x) => x.d >= since && (x.min > 0 || x.cameo))) {
      const age = ageDays(b, g.d), teen = isTeen(b, g.d), vet = age >= 35 * 365.25, parts = [], fams = new Set();
      for (const k of BIG) {
        const f = AGE_FEATS.find((x) => x[0] === k);
        if (!f[1](g) || fams.has(FAMILY[k])) continue;
        const ys = Object.values(T.young[k]), os = Object.values(T.old[k]);
        const first = !T.young[k][id];
        // youngest: his first one, against every player's first
        if (first) {
          const r = rankBy(age, ys, (x) => x[0] < age);
          if (r <= 10) { const top = [...ys].sort((a, c) => a[0] - c[0])[0]; parts.push({ sc: r <= 3 ? 4.4 : 3.8, text: `${placeWord(r, "youngest")} player with ${FEAT_SAY[k][0]} since ${sinceOf(hist)}${r > 1 && top ? ` (the youngest: ${nm(top[1])}, ${ageText(dob[top[1]] || b, top[2])})` : ""}` }); fams.add(FAMILY[k]); }
        }
        // oldest: against every player's oldest
        // oldest: against every player's oldest, said when the game moves him up (LeBron's 20-point games at 41 aren't a
        // line every night he stays 3rd)
        if (!fams.has(FAMILY[k]) && age >= 33 * 365.25) {
          const others = os.filter((x) => x[1] !== id), r = rankBy(age, others, (x) => x[0] > age), prev = T.old[k][id]?.[0];
          const was = prev == null ? null : rankBy(prev, others, (x) => x[0] > prev);
          if (r <= 10 && (was == null || r < was || (r === 1 && RARE.has(k)))) { const top = [...os].filter((x) => x[1] !== id).sort((a, c) => c[0] - a[0])[0]; parts.push({ sc: r <= 3 ? 4.4 : 3.8, text: `${placeWord(r, "oldest")} player with ${FEAT_SAY[k][0]} since ${sinceOf(hist)}${r > 1 && top ? ` (the oldest: ${nm(top[1])}, ${ageText(dob[top[1]] || b, top[2])})` : was === 1 && prev != null ? ` (he already was, at ${ageText(b, T.old[k][id][2])})` : ""}` }); fams.add(FAMILY[k]); }
        }
        // a teenager's count, and a 35-and-over count
        for (const [on, tab, when] of [[teen, T.teen, "as a teenager"], [vet, T.over35, "since turning 35"]]) {
          if (!on || fams.has(FAMILY[k])) continue;
          const n = (tab[id]?.[k] || 0) + 1, others = Object.entries(tab).filter(([x]) => x !== id).map(([x, r]) => [x, r[k] || 0]).filter((x) => x[1] > 0);
          const r = rankBy(n, others, (x) => x[1] > n), tied = others.some((x) => x[1] === n), lead = others.sort((a, c) => c[1] - a[1])[0];
          // said when the game moves him: he ties someone, or passes someone (Durant's 190th 20-point game at 35+ staying 3rd isn't news)
          const passed = others.some((x) => x[1] === n - 1);
          if (n >= 2 && r <= 5 && (tied || passed || (r === 1 && RARE.has(k)))) {
            const withWho = tied ? ` (with ${others.filter((x) => x[1] === n).map((x) => nm(x[0])).join(", ")})` : r > 1 && lead ? ` (${nm(lead[0])} has ${lead[1]})` : lead ? ` (next: ${nm(lead[0])}, ${lead[1]})` : "";
            parts.push({ sc: r === 1 ? 4.1 : 3.5, text: `his ${ord(n)} ${FEAT_SAY[k][1]} ${when}, ${tied ? "tied for " : ""}${r === 1 ? "the most" : `the ${ord(r)}-most`} since ${sinceOf(hist)}${withWho}` }); fams.add(FAMILY[k]);
          }
        }
      }
      // a teenager's single-game high, for a number not already said
      if (teen) for (const k of ["pts", "reb", "ast"]) {
        if ( !((g[k] || 0) >= { pts: 25, reb: 12, ast: 8 }[k])) continue;
        const v = g[k], r = rankBy(v, T.teenHigh[k], (x) => x[0] > v), tied = T.teenHigh[k].some((x) => x[0] === v && x[1] !== id);
        if (r <= 10) { const top = [...T.teenHigh[k]].sort((a, c) => c[0] - a[0])[0]; parts.push({ sc: r === 1 ? 4.4 : r <= 3 ? 3.9 : 3.4, text: `${tied ? "tied for " : ""}${r === 1 ? "the most" : `the ${ord(r)}-most`} ${{ pts: "points", reb: "rebounds", ast: "assists" }[k]} by a teenager in a game since ${sinceOf(hist)}${r > 1 && top ? (top[1] === id ? ` (his own ${top[0]} is the most)` : ` (most: ${nm(top[1])}, ${top[0]})`) : tied ? ` (with ${[...new Set(T.teenHigh[k].filter((x) => x[0] === v && x[1] !== id).map((x) => nm(x[1])))].join(", ")})` : ""}` }); }
      }
      // his points as a teenager passing someone's on the list
      if (teen && T.teen[id]) {
        const was = T.teen[id].pts, now = was + (g.pts || 0), passed = Object.entries(T.teen).filter(([x, r]) => x !== id && r.pts >= was && r.pts < now).sort((a, c) => c[1].pts - a[1].pts)[0];
        if (passed) { const r = 1 + Object.entries(T.teen).filter(([x, q]) => x !== id && q.pts >= now).length; if (r <= 10) parts.push({ sc: r <= 3 ? 4.2 : 3.6, text: `${now.toLocaleString("en-US")} points as a teenager, past ${nm(passed[0])} (${passed[1].pts.toLocaleString("en-US")}) for ${r === 1 ? "the most" : `the ${ord(r)}-most`} since ${sinceOf(hist)}` }); }
      }
      if (!parts.length) continue;
      parts.sort((a, c) => c.sc - a.sc);
      const box = `${g.pts} points, ${pl(g.reb, "rebound")} and ${pl(g.ast, "assist")}`;
      out.push({ kind: "unique", team: g.team, player: nm(id), date: g.d, key: `age|${id}|${g.d}`, score: r2(parts[0].sc + Math.min(0.4, 0.15 * (parts.length - 1))),
        text: `${nm(id)} (${ageText(b, g.d)}) had ${box} vs ${g.opp}: ${parts.map((p) => p.text).join("; ")}` });
    }
  }
  return out;
}

/** Tonight: a teenager's points against the list of the most by teenagers since 1993-94, when his next game can move him. */
export function teenChase({ pg, dob, hist, names = {}, today }) {
  if (!ageReady(hist) || !dob) return [];
  const T = ageTables({ hist, pg, dob, since: today }), nm = (id) => names[id] || hist.names?.[id] || id, out = [];
  const list = Object.entries(T.teen).map(([id, r]) => [id, r.pts]).sort((a, b) => b[1] - a[1]);
  for (const [id, games] of Object.entries(pg)) {
    const b = dob[id];
    if (!b || !isTeen(b, today) || !T.teen[id]) continue;
    const mine = T.teen[id].pts, r = 1 + list.filter((x) => x[1] > mine).length, next = list.filter((x) => x[1] > mine).pop();
    const season = games.filter((g) => g.min > 0 || g.cameo), ppg = season.length ? season.reduce((a, g) => a + (g.pts || 0), 0) / season.length : 0;
    const need = next ? next[1] - mine + 1 : 0, left = Math.floor(ageDays(today, birthday(b, 20)) * 3.4 / 7);   // about 3.4 games a week
    if (!next || r > 15 || !(need <= 2 * ppg || (r <= 5 && need <= ppg * left))) continue;
    const last = season[season.length - 1];
    out.push({ kind: "era", team: last?.team, player: nm(id), key: `teenpts|${id}`, score: r2(3.3 + (r <= 5 ? 0.5 : r <= 10 ? 0.2 : 0) + (need <= ppg ? 0.2 : 0)),
      text: `${nm(id)} has ${mine.toLocaleString("en-US")} points as a teenager, the ${ord(r)}-most since ${sinceOf(hist)}; ${need} more passes ${nm(next[0])} (${next[1].toLocaleString("en-US")}) for ${r === 2 ? "the most" : `the ${ord(r - 1)}-most`}. He turns 20 on ${md(birthday(b, 20))}/${birthday(b, 20).slice(0, 4)} and is averaging ${ppg.toFixed(1)} points this season` });
  }
  return out;
}

// ---------- 0.361.0: a teenager one or two games from the next name on a count ----------
// The user, 12/17, of a post ("Most 30-point games by a teenager in NBA history: LeBron James 20, Cooper Flagg 19. The Mavs
// have 2 more games before Flagg turns 20"): "are we tracking this type of information". The count was kept and was said
// only on the night a game tied or passed someone (ageLines); his 19th did neither. Of a line for "a teenager one or two
// away from the next name on a count, with his birthday and games left": "The teenage one works". THE RULE: tonight, a
// current teenager's count of a single feat (BIG's, the bigger of a stat first, one a stat) is said when he is in the top
// TEEN_COUNTS.top with TEEN_COUNTS.min or more and TEEN_COUNTS.within or fewer from the nearest count above his, with his
// 20th birthday and, when the team's schedule is known (`gamesLeft`: { id: [{ date, vs }] } before that birthday), the
// games left. A count he can no longer reach in the games left is not said. Two counts at most.
export const TEEN_COUNTS = { top: 5, min: 2, within: 2 };
export function teenCountLines({ pg, dob, hist, names = {}, today, gamesLeft = {} }) {
  if (!ageReady(hist) || !dob) return [];
  const T = ageTables({ hist, pg, dob, since: today }), nm = (id) => names[id] || hist.names?.[id] || id, out = [];
  const word = (n) => ["no", "one", "two", "three"][n] || String(n);
  for (const [id, games] of Object.entries(pg)) {
    const b = dob[id];
    if (!b || !isTeen(b, today) || !T.teen[id] || !names[id]) continue;
    const left = Array.isArray(gamesLeft[id]) ? gamesLeft[id] : null, fams = new Set(), mine = [];
    for (const k of BIG) {
      if (fams.has(FAMILY[k])) continue;
      const n = T.teen[id][k] || 0;
      if (n < TEEN_COUNTS.min) continue;
      const others = Object.entries(T.teen).filter(([x]) => x !== id).map(([x, r]) => [x, r[k] || 0]).filter((x) => x[1] > 0);
      const r = 1 + others.filter((x) => x[1] > n).length, tied = others.filter((x) => x[1] === n);
      const above = others.filter((x) => x[1] > n).sort((a, c) => a[1] - c[1])[0] || null, gap = above ? above[1] - n : 99;
      if (r > TEEN_COUNTS.top || gap > TEEN_COUNTS.within || (left && left.length < gap)) continue;
      fams.add(FAMILY[k]);
      mine.push({ k, n, r, tied, above, gap });
    }
    if (!mine.length) continue;
    mine.sort((a, c) => a.gap - c.gap || a.r - c.r);
    const part = ({ k, n, r, tied, above, gap }) => `${n} ${FEAT_SAY[k][1]}s as a teenager, ${tied.length ? "tied for " : ""}the ${ord(r)}-most since ${sinceOf(hist)}${tied.length ? ` (with ${tied.slice(0, 3).map((x) => nm(x[0])).join(", ")})` : ""}: `
      + `${word(gap)} more ${gap === 1 ? "ties" : "tie"} ${nm(above[0])} (${above[1]})`;
    const bd = birthday(b, 20), last = games[games.length - 1], top = mine[0];
    const sched = left ? (left.length ? `; ${left.length} game${left.length === 1 ? "" : "s"} before then (${left.map((g) => `${md(g.date)} ${g.vs}`).join(", ")})` : "; no games before then") : "";
    out.push({ kind: "era", team: last?.team, player: nm(id), id, key: `teencount|${id}`, score: r2(3.4 + (top.r <= 2 ? 0.4 : 0.2) + (top.gap === 1 ? 0.3 : 0.1)),   // a little over a pair's line (teenPairLines): one stat, and a date it runs out
      text: `${nm(id)} has ${mine.slice(0, 2).map(part).join("; ")}. He turns 20 on ${md(bd)}/${bd.slice(0, 4)}${sched}` });
  }
  return out;
}

// ---------- 0.222.0: the company a young or an old player's line keeps ----------
// The user, 12/3, of ESPN's "Cooper Flagg recorded his second career game with 25+ PTS, 10 AST and 5 STL. No other teenager
// in NBA history has one": "i know these are the things I need you to check before it happens, but I can't know these things.
// you have all the data… to find interesting tidbits like this without actually finding this exact parameters". ageLines
// asks about a fixed list of feats, one stat at a time (20 points, a triple-double). This asks about the line he had: each
// stat at its floor is stepped down to a round level, every pair and three of them is counted among the players of his age
// group since the stats were kept, and the line is said when AGE_COMBO.others or fewer other players of that group have
// done it and he has not made a habit of it himself (AGE_COMBO.again). The fewest others wins, then the fewest stats, then
// the narrower group. The table is tools/age-combos.mjs's
// (src/data/age-combos-2025-26.json.gz); this season's games are counted on top. The floors, steps and groups are mine.
export const AGE_COMBO = { young: 22, old: 35, others: 2, top: 4.2, again: { alone: 3, shared: 2 },
  floor: { pts: 20, reb: 10, ast: 8, stl: 4, blk: 4, fg3m: 5 },
  steps: { pts: [20, 25, 30, 35, 40, 45, 50, 60], reb: [10, 12, 15, 18, 20, 25], ast: [8, 10, 12, 15, 18, 20], stl: [4, 5, 6, 7, 8], blk: [4, 5, 6, 7, 8, 10], fg3m: [5, 6, 7, 8, 9, 10] },
  // narrowest first: [id, is he in it at this age, "no other … has", "as a …"]
  groups: [["teen", (a) => a < 20, "teenager", "as a teenager"], ["u22", (a) => a < 22, "player 21 or younger", "at 21 or younger"],
    ["o40", (a) => a >= 40, "player 40 or older", "at 40 or older"], ["o35", (a) => a >= 35, "player 35 or older", "at 35 or older"]] };
const COMBO_KEYS = ["pts", "reb", "ast", "fg3m", "stl", "blk"], COMBO_WORD = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
const COMBO_FROM = { stl: 1983, blk: 1983 };   // morefeats.js STAT_FROM: the first season every game has them
export const comboKeep = (l) => COMBO_KEYS.filter((k) => (l[k] || 0) >= AGE_COMBO.floor[k]).length >= 2;
export function ageYears(dob, d) { let y = +d.slice(0, 4) - +dob.slice(0, 4); if (d.slice(5) < dob.slice(5)) y--; return y; }
const seasonStartOf = (d) => (+d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const andList = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a.at(-1)}` : a[0]);
/** pg: this season's games per player; dob: { id: birthdate }; hist: the age-combos table; since: last night. One line a player. */
export function ageComboLines({ pg, dob, hist, names = {}, stars = {}, since }) {
  if (!hist?.rows || !dob) return [];
  const first = +String(hist.from).slice(0, 4), nm = (id) => names[id] || hist.names?.[id] || "a player";
  // every line of the young and the old, the table's and this season's: [age, id, date, { stats }]
  const all = hist.rows.map((r) => [r[0], r[1], r[2], { pts: r[3], reb: r[4], ast: r[5], stl: r[6], blk: r[7], fg3m: r[8] }]);
  const mine = [];
  for (const [id, games] of Object.entries(pg || {})) {
    const b = dob[id]; if (!b) continue;
    for (const g of games) {
      if (!(g.min > 0) || !comboKeep(g)) continue;
      const age = ageYears(b, g.d); if (!(age < AGE_COMBO.young || age >= AGE_COMBO.old)) continue;
      const row = [age, id, g.d, { pts: g.pts || 0, reb: g.reb || 0, ast: g.ast || 0, stl: g.stl || 0, blk: g.blk || 0, fg3m: g.fg3m || 0 }, g];
      all.push(row); if (g.d >= since && names[id]) mine.push(row);
    }
  }
  const out = [];
  for (const [age, id, d, l, g] of mine) {
    const ks = COMBO_KEYS.filter((k) => l[k] >= AGE_COMBO.floor[k]), th0 = Object.fromEntries(ks.map((k) => [k, AGE_COMBO.steps[k].filter((s) => l[k] >= s).at(-1)]));
    const subsets = [];
    for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) { subsets.push([ks[a], ks[b]]); for (let c = b + 1; c < ks.length; c++) subsets.push([ks[a], ks[b], ks[c]]); }
    let best = null;
    AGE_COMBO.groups.forEach(([gid, inGroup, noun, asA], gi) => {
      if (!inGroup(age)) return;
      for (const sub of subsets) {
        const from = Math.max(first, ...sub.map((k) => COMBO_FROM[k] || first));
        const hits = all.filter((r) => inGroup(r[0]) && seasonStartOf(r[2]) >= from && sub.every((k) => r[3][k] >= th0[k]));
        const others = [...new Set(hits.filter((r) => r[1] !== id).map((r) => r[1]))], own = hits.filter((r) => r[1] === id && r[2] <= d).length;
        if (others.length > AGE_COMBO.others) continue;
        // his own habit is not news (LeBron James's 37th game of 20 points and 8 assists at 40 or older, "only John Stockton")
        if (own > (others.length ? AGE_COMBO.again.shared : AGE_COMBO.again.alone)) continue;
        const c = { gi, noun, asA, sub, from, others, own };
        if (!best || c.others.length < best.others.length || (c.others.length === best.others.length && (c.sub.length < best.sub.length || (c.sub.length === best.sub.length && c.gi < best.gi)))) best = c;
      }
    });
    if (!best) continue;
    const name = nm(id), prom = stars[name] ?? 0, tag = `${best.from}-${String((best.from + 1) % 100).padStart(2, "0")}`;
    const had = andList(COMBO_KEYS.filter((k) => best.sub.includes(k)).map((k) => `${l[k]} ${l[k] === 1 ? COMBO_WORD[k].slice(0, -1) : COMBO_WORD[k]}`));
    const bar = andList(COMBO_KEYS.filter((k) => best.sub.includes(k)).map((k) => `${th0[k]}+ ${COMBO_WORD[k]}`));
    const again = best.own > 1 ? `; it is his ${ord(best.own)}` : "";
    const text = best.others.length === 0
      ? `${name} (${age}) had ${had} vs ${g.opp}: no other ${best.noun} has had ${bar} in a game since ${tag}${again}`
      : `${name} (${age}) had ${had} vs ${g.opp}: only ${andList(best.others.map(nm))} had ${bar} in a game ${best.asA} since ${tag}${again}`;
    out.push({ kind: "unique", team: g.team, player: name, key: `agecombo|${id}|${d}`, date: d, score: r2(Math.min(AGE_COMBO.top, (best.others.length === 0 ? 3.8 : 3.4) + 0.4 * prom + (best.own > 1 && best.others.length === 0 ? 0.1 : 0))), text });
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------- 0.349.0: a teenager's games of two round numbers at once ----------
// The user, 12/14, of a post ("Cooper Flagg: second-most 20-point, 10-assist games by a teenager"): "are we tracking … I don't
// know what combinations are tracked"; told that only single feats were counted for teenagers, 8:45 PM: "it makes sense to
// track the teenage stuff". THE RULE: a teenager's games of two round numbers at once are counted since 1973-74 the way his
// single feats are, with his place and the leader. The pairs are the career boards' (morefeats.js p20r10, p20a10, p30r10)
// and 30 with 10 assists; which pairs is Claude's. From the age-combos table (every line of a player 21 or younger with two
// stats at its floors, 1973-74 on) with this season's games on top. Two lines:
//   tonight (kind era, key teenpair|id): a current teenager's count, place and the leader, and what one more does, for
//     each pair he is in the top TEEN_PAIRS.top of with TEEN_PAIRS.min or more; a pair one game from a tie first; two at most
//   last night (kind unique, key teenpair|id|date): the game that tied or passed someone, or extended his own lead
export const TEEN_PAIRS = { top: 5, min: 2, pairs: [
  ["p30a10", { pts: 30, ast: 10 }, "30-point, 10-assist"], ["p30r10", { pts: 30, reb: 10 }, "30-point, 10-rebound"],
  ["p20a10", { pts: 20, ast: 10 }, "20-point, 10-assist"], ["p20r10", { pts: 20, reb: 10 }, "20-point, 10-rebound"]] };
export function teenPairLines({ pg, dob, hist, names = {}, today, since }) {
  if (!hist?.rows || !dob) return { tonight: [], last: [] };
  const nm = (id) => names[id] || hist.names?.[id] || "a player", tag = String(hist.from || "1973-74");
  const hit = (l, bar) => Object.entries(bar).every(([k, v]) => (l[k] || 0) >= v);
  const tonight = [], last = [];
  // per pair: { id: count } as teenagers, the table's and this season's before today; and last night's games on their own
  const counts = {}, lastGames = [];
  for (const [key, bar] of TEEN_PAIRS.pairs) {
    const c = (counts[key] = {});
    for (const r of hist.rows) if (r[0] < 20 && hit({ pts: r[3], reb: r[4], ast: r[5] }, bar)) c[r[1]] = (c[r[1]] || 0) + 1;
  }
  for (const [id, games] of Object.entries(pg || {})) {
    const b = dob[id]; if (!b) continue;
    for (const g of games) {
      if (!(g.min > 0) || !isTeen(b, g.d) || g.d >= today) continue;
      for (const [key, bar] of TEEN_PAIRS.pairs) if (hit(g, bar)) { counts[key][id] = (counts[key][id] || 0) + 1; if (since && g.d >= since) lastGames.push({ id, key, g }); }
    }
  }
  const place = (key, id, n) => { const others = Object.entries(counts[key]).filter(([x]) => x !== String(id)); return { r: 1 + others.filter((x) => x[1] > n).length, tied: others.filter((x) => x[1] === n).map((x) => x[0]), lead: others.sort((a, c) => c[1] - a[1])[0] || null, others }; };
  const say = (r, tied) => `${tied ? "tied for " : ""}${r === 1 ? "the most" : `the ${ord(r)}-most`}`;
  // tonight: each current teenager's pairs in the top TEEN_PAIRS.top, the one a game from moving him first, two at most
  for (const [id, games] of Object.entries(pg || {})) {
    const b = dob[id]; if (!b || !isTeen(b, today) || !names[id]) continue;
    const mine = [];
    TEEN_PAIRS.pairs.forEach(([key, , label], i) => {
      const n = counts[key][id] || 0; if (n < TEEN_PAIRS.min) return;
      const P = place(key, id, n); if (P.r > TEEN_PAIRS.top) return;
      const above = P.others.filter((x) => x[1] > n).sort((a, c) => a[1] - c[1])[0] || null;   // the nearest count above his
      mine.push({ key, label, n, P, i, above, gap: above ? above[1] - n : 99 });
    });
    if (!mine.length) continue;
    mine.sort((a, c) => (a.gap === 1 ? 0 : 1) - (c.gap === 1 ? 0 : 1) || a.P.r - c.P.r || a.i - c.i);
    const part = ({ label, n, P, above, gap }) => {
      const who = P.tied.length ? `, with ${P.tied.slice(0, 3).map(nm).join(", ")}${P.tied.length > 3 ? ` and ${P.tied.length - 3} more` : ""}` : "";
      // 0.370.10 (the home page review of 12/17, finding 9: "8 20-point, 10-assist games, tied for the most, with LeBron James
      // (next: LeBron James, 8)" when the next was Luka Dončić with 5): with nobody above him, "next" is the highest count
      // under his own, never a player already named as level with him
      const below = P.others.filter((x) => x[1] < n).sort((a, c) => c[1] - a[1])[0] || null;
      const next = above ? (gap === 1 ? `one more ties ${nm(above[0])}` : `${nm(above[0])} has ${above[1]}`) : below ? `next: ${nm(below[0])}, ${below[1]}` : "";
      const lead = P.r > 1 && P.lead && above && above[0] !== P.lead[0] ? `; the most: ${nm(P.lead[0])}, ${P.lead[1]}` : "";
      return `${n} ${label} games, ${say(P.r, P.tied.length)}${who}${next || lead ? ` (${next}${lead})` : ""}`;
    };
    const top = mine[0], lastG = games[games.length - 1];
    tonight.push({ kind: "era", team: lastG?.team, player: nm(id), id, key: `teenpair|${id}`, score: r2(3.3 + (top.P.r === 1 ? 0.6 : top.P.r <= 3 ? 0.4 : 0.2) + (top.gap === 1 ? 0.2 : 0)),
      text: `${nm(id)} as a teenager, since ${tag}: ${mine.slice(0, 2).map(part).join("; ")}. He turns 20 on ${md(birthday(b, 20))}/${birthday(b, 20).slice(0, 4)}` });
  }
  // last night: the game that moved him (counts already include it)
  const seen = new Set();
  for (const { id, key, g } of lastGames) {
    if (seen.has(`${id}|${g.d}`) || !names[id]) continue;
    const [, , label] = TEEN_PAIRS.pairs.find((x) => x[0] === key), n = counts[key][id], P = place(key, id, n);
    const passed = P.others.some((x) => x[1] === n - 1);
    if (n < TEEN_PAIRS.min || P.r > TEEN_PAIRS.top || !(P.tied.length || passed || P.r === 1)) continue;
    seen.add(`${id}|${g.d}`);
    const withWho = P.tied.length ? ` (with ${P.tied.slice(0, 3).map(nm).join(", ")})` : P.r > 1 && P.lead ? ` (${nm(P.lead[0])} has ${P.lead[1]})` : P.lead ? ` (next: ${nm(P.lead[0])}, ${P.lead[1]})` : "";
    last.push({ kind: "unique", team: g.team, player: nm(id), key: `teenpair|${id}|${g.d}`, date: g.d, score: r2(P.r === 1 ? 4.0 : 3.5),
      text: `${nm(id)} (${ageText(dob[id], g.d)}) had ${g.pts} points${"ast" in TEEN_PAIRS.pairs.find((x) => x[0] === key)[1] ? ` and ${g.ast} assists` : ` and ${g.reb} rebounds`} vs ${g.opp}: his ${ord(n)} ${label} game as a teenager, ${say(P.r, P.tied.length)} since ${tag}${withWho}` });
  }
  return { tonight: tonight.sort((a, b) => b.score - a.score), last };
}
