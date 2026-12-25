/**
 * The gaps the user named (0.206.1; 12/1: "were these rectified? does the system check for a team without two straight wins
 * or that hasn't lost two in a row?"), and the patterns he asked about ("if the Celtics didn't allow a player to score 30
 * points then allowed it in consecutive games? or if Dylan Harper sets his career high three times this season and does it
 * against the same opponent each time?"). Each is a general rule, for every team and player:
 *
 *   noRuns         a team (10+ games) without two straight wins, or without two straight losses, this season
 *   firstRuns      last night: two straight wins (or losses) for the first time this season, or in a wait luck rarely gives (0.370.122)
 *   longWindow     a team's record over its latest 5 to 25 games, when a stretch that lopsided is rare for a team with its record (0.370.118)
 *   quarterMarks   last night: a team's most (or fewest) points in a quarter this season, scored or allowed
 *   halfMarks      the same for a half, and for a 1st half or a 2nd half alone (0.370.119)
 *   periodLines    the two together, a quarter's mark folded into its half's line
 *   seasonTies     last night: a player who tied his season high (8+ games, above a floor)
 *   closeGames     tonight: both teams' records in close games, when they sit far apart
 *   networkRecord  tonight's national game: a team winless or unbeaten on tonight's network (3+ games)
 *   reversals      a team that did (or didn't do) something in a run of games, then the opposite in each of its latest
 *                  games: points, threes, rebounds, turnovers, free throws, assists, its scorers and the ones it allowed
 *   sameOpponent   a player who set or tied a career high two or more times this season against the same team
 *
 * rows: season results (pl = { id: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, …] },
 * hq/aq = points by period). Pure: no I/O.
 */
import { nick, ord, md } from "../text.js";
import { leadNets } from "./national.js";

export const GAP = { minGames: 10, windowFrom: 5, windowTo: 25, windowBefore: 5, windowLuck: 0.25, windowDraws: 400, drought: 8, flipRun: 2, tieMin: 8, halfOwn: true, waitLuck: 0.25, waitMin: 8 };   // halfOwn (0.370.119): a mark among 1st halves or 2nd halves alone is a line too; false leaves only the mark among all halves
const COL = { pts: 3, fg3m: 6, reb: 10, ast: 11, stl: 13, blk: 14 };
const FLOOR = { pts: 25, reb: 12, ast: 10, fg3m: 5, stl: 4, blk: 4 };
const UNIT = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes", stl: "steals", blk: "blocks" };
const sorted = (rows) => [...(rows || [])].filter((g) => g.hs != null).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
const played = (r, g, id) => r && (r[2] > 0 || (g.z || []).includes(id));
function teamGames(rows) {
  const T = {};
  for (const g of sorted(rows)) for (const me of ["h", "a"]) {
    const t = me === "h" ? g.h : g.a, o = me === "h" ? g.a : g.h, side = me === "h" ? 0 : 1;
    (T[t] ??= []).push({ g, d: g.d, opp: o, side, win: me === "h" ? g.hs > g.as : g.as > g.hs, q: me === "h" ? g.hq : g.aq, qa: me === "h" ? g.aq : g.hq });
  }
  return T;
}

export function noRuns({ rows, slate = [] } = {}) {
  const T = teamGames(rows), playing = new Set((slate || []).flatMap((g) => [g.home, g.away])), out = [];
  const lacking = { w: [], l: [] };
  for (const [t, gs] of Object.entries(T)) {
    if (gs.length < GAP.minGames) continue;
    for (const k of ["w", "l"]) {
      let two = false;
      for (let i = 1; i < gs.length; i++) if (gs[i].win === (k === "w") && gs[i - 1].win === (k === "w")) { two = true; break; }
      if (!two) lacking[k].push(t);
    }
  }
  for (const k of ["w", "l"]) for (const t of lacking[k]) {
    if (!playing.has(t)) continue;
    const gs = T[t], w = gs.filter((x) => x.win).length, others = lacking[k].filter((x) => x !== t);
    const last = gs[gs.length - 1];
    const tonight = last.win === (k === "w") ? ` A ${k === "w" ? "win" : "loss"} tonight would be its first ${k === "w" ? "winning" : "losing"} streak.` : "";
    out.push({ kind: "scarce", team: t, player: null, key: `norun|${t}|${k}`,
      text: `The ${nick(t)} haven't ${k === "w" ? "won" : "lost"} two straight games this season (${w}-${gs.length - w})${others.length ? `; ${others.length === 1 ? `the ${nick(others[0])} are the only other team` : `${others.length} other teams haven't either`}` : "; the only team in the NBA"}.${tonight}`,
      score: Math.round((3 + (others.length === 0 ? 0.4 : 0) + Math.min(0.5, (gs.length - GAP.minGames) / 20) + (tonight ? 0.3 : 0)) * 100) / 100 });
  }
  return out;
}

/**
 * 0.370.122 (rule 24, a repeat miss of the night's coverage: Brooklyn's first two wins in a row of the season, 12/7; Charlotte's
 * first since 10/24 and 10/26, 12/14; Denver's first since 11/18 to 11/22, 12/15): last night's win (or loss) that made two
 * straight for the first time this season, or for the first time in a long while. The first of the season is always a line
 * (it is the end of the wait noRuns tells before the game). A first "since" is a line only when luck rarely gives a wait
 * that long (GAP.waitLuck): the team's results to date are put in random order GAP.windowDraws times (seeded by the team
 * and its record) and the longest stretch with no two straight wins (or losses) is measured in each. Every number is mine.
 */
const longestWait = (a, k) => { let best = 0, cur = 0; for (let i = 0; i < a.length; i++) { cur = i > 0 && a[i] === k && a[i - 1] === k ? 1 : cur + 1; if (cur > best) best = cur; } return best; };
export function waitChance(wins, k, wait, seedText) {
  let h = 2166136261; for (const c of String(seedText)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => { h |= 0; h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let hit = 0; const a = [...wins];
  for (let d = 0; d < GAP.windowDraws; d++) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (longestWait(a, k) >= wait) hit++;
  }
  return (hit + 1) / (GAP.windowDraws + 1);
}
export function firstRuns({ rows } = {}) {
  const T = teamGames(rows), last = sorted(rows).reduce((m, g) => (g.d > m ? g.d : m), ""), out = [];
  for (const [t, gs] of Object.entries(T)) {
    const i = gs.length - 1, wins = gs.map((x) => !!x.win);
    if (i < 1 || gs[i].d !== last || wins[i] !== wins[i - 1] || (i >= 2 && wins[i - 2] === wins[i])) continue;   // last night made it exactly two straight
    const k = wins[i]; let j = -1;
    for (let x = i - 2; x >= 1; x--) if (wins[x] === k && wins[x - 1] === k) { j = x; break; }   // the last game of the run before this one
    const w = wins.filter(Boolean).length, rec = `${w}-${gs.length - w}`, did = k ? "won" : "lost";
    if (j < 0) {
      if (gs.length < GAP.minGames) continue;
      out.push({ kind: "scarce", team: t, player: null, date: last, key: `firstrun|${t}|${k ? "w" : "l"}|${last}`,
        text: `The ${nick(t)} have ${did} two straight (${md(gs[i - 1].d)}, ${md(gs[i].d)}) for the first time this season, in their ${ord(gs.length)} game (${rec})`,
        score: Math.round((3.2 + Math.min(0.6, (gs.length - GAP.minGames) / 25)) * 100) / 100 });
      continue;
    }
    // the stretch with no two straight: from the last game of the earlier run through the game before last night's
    const wait = i - j, chance = waitChance(wins, k, wait, `${t}|${gs.length}|${w}|${k}`);
    if (wait < GAP.waitMin || chance > GAP.waitLuck) continue;
    const mid = gs.slice(j + 1, i - 1), mw = mid.filter((x) => x.win).length; let s = j; while (s > 0 && wins[s - 1] === k) s--;
    out.push({ kind: "scarce", team: t, player: null, date: last, key: `firstrun|${t}|${k ? "w" : "l"}|${last}`, chance: +chance.toFixed(3),
      text: `The ${nick(t)} have ${did} two straight (${md(gs[i - 1].d)}, ${md(gs[i].d)}) for the first time since ${s === j - 1 ? `${md(gs[s].d)} and ${md(gs[j].d)}` : `a ${j - s + 1}-game ${k ? "winning" : "losing"} streak from ${md(gs[s].d)} to ${md(gs[j].d)}`}: ${mw}-${mid.length - mw} in the ${mid.length} games between`,
      score: Math.round((3 + 0.8 * Math.min(1, Math.max(0, (-Math.log10(chance) - 0.6) / 1.4))) * 100) / 100 });
  }
  return out;
}

// 0.370.118 (the user, 12/25, 12:50 AM, of the six things to reconsider: "go with 1 and 2", and of this rule, 1:09 AM: "A").
// 1 is the stats the night's coverage ran that the site did not have, repeat kinds first; a team's record over a stretch
// other than its last 10 was missed seven times from 11/29 to 12/22. 2 is a luck count for every rule. This rule took a
// stretch of 11 to 20 games with 8 more wins than losses (or the reverse); the coverage's are often 5 to 10 games, and by
// a shuffle of the team's own results most of those are ordinary ("won 5 of its last 6" for Dallas: 4 times in 5). "A" is
// a line only for a stretch luck rarely gives. Of every stretch of GAP.windowFrom to GAP.windowTo games that ends with
// the team's last game (GAP.windowBefore games left before it; not all wins or all losses, which is a streak line's),
// the one whose wins are least likely when the season's results are put in random order (windowTail). Looking at twenty
// lengths finds something lopsided more often than one would, so the line's `chance` is counted: the team's results are
// shuffled GAP.windowDraws times and the same search run on each (the same shuffles every build: the seed is the team
// and its record). A line is made at GAP.windowLuck or less. Every number here is Claude's.
const LNF = [0], lnFact = (n) => { for (let i = LNF.length; i <= n; i++) LNF[i] = LNF[i - 1] + Math.log(i); return LNF[n]; };
const lnC = (n, k) => lnFact(n) - lnFact(k) - lnFact(n - k);
/** The chance that n games drawn from a season of G games with W wins hold w wins or more (hot) or w or fewer. */
export function windowTail(G, W, n, w, hot) {
  let p = 0;
  for (let k = Math.max(0, n - (G - W)); k <= Math.min(n, W); k++) if (hot ? k >= w : k <= w) p += Math.exp(lnC(W, k) + lnC(G - W, n - k) - lnC(G, n));
  return Math.min(1, p);
}
/** The latest stretch furthest from the team's own record: { n, w, hot, p } or null. `wins` is oldest first. */
export function bestWindow(wins) {
  const G = wins.length, W = wins.filter(Boolean).length; let best = null, w = wins.slice(G - GAP.windowFrom + 1).filter(Boolean).length;
  for (let n = GAP.windowFrom; n <= Math.min(GAP.windowTo, G - GAP.windowBefore); n++) {
    w += wins[G - n] ? 1 : 0;
    if (w === n || w === 0 || w * G === W * n) continue;
    const hot = w * G > W * n, p = windowTail(G, W, n, w, hot);
    if (!best || p < best.p - 1e-12) best = { n, w, hot, p };
  }
  return best;
}
/** How often a team with this record shows a latest stretch at least this lopsided when its results are in random order. */
export function windowChance(wins, best, seedText) {
  let h = 2166136261; for (const c of String(seedText)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => { h |= 0; h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let hit = 0; const a = [...wins];
  for (let d = 0; d < GAP.windowDraws; d++) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const b = bestWindow(a); if (b && b.p <= best.p + 1e-12) hit++;
  }
  return (hit + 1) / (GAP.windowDraws + 1);
}
export function longWindow({ rows, slate = [], told = [] } = {}) {
  const T = teamGames(rows), out = [];
  for (const g of slate || []) for (const t of [g.away, g.home]) {
    const gs = T[t] || [], wins = gs.map((x) => !!x.win), best = bestWindow(wins);
    if (!best) continue;
    const chance = windowChance(wins, best, `${t}|${wins.length}|${wins.filter(Boolean).length}`);
    if (chance > GAP.windowLuck) continue;
    const win = gs.slice(-best.n), before = gs.slice(0, -best.n), bw = before.filter((x) => x.win).length;
    // the team's turn line already tells this stretch, or one that began inside it ("5-2 since 12/10" inside "8-12 in
    // their last 20"): `told` is those lines, each with `from`, the day its latest stretch began
    if (told.some((l) => l.team === t && l.from && Date.parse(l.from) >= Date.parse(win[0].d) - 3 * 864e5)) continue;
    out.push({ kind: "span", team: t, player: null, key: `window|${t}`, chance: +chance.toFixed(3),
      text: `The ${nick(t)} are ${best.w}-${best.n - best.w} in their last ${best.n} games (since ${md(win[0].d)}), after ${bw}-${before.length - bw} before that`,
      // 3.0 at 1 in 4, 3.8 at 1 in 100 or rarer (the old rule gave 2.8 to 3.6 by wins over losses; fewer lines pass now)
      score: Math.round((3 + 0.8 * Math.min(1, Math.max(0, (-Math.log10(chance) - 0.6) / 1.4))) * 100) / 100 });
  }
  return out;
}

// One rule for a quarter and a half (0.370.119). A half is two regulation quarters added; overtime is in neither.
// `step`: the points past the old mark that give the whole 0.6 of score. A half's `base` 2.6, and 2.4 for a mark among
// 1st halves (or 2nd halves) only, are mine: a little under the quarter's 2.7 (rule 13).
const UNITS = {
  quarter: { key: (rest) => `qmark|${rest}`, vals: (a) => (a || []).slice(0, 4).filter((v) => v != null), base: 2.7, step: 10 },
  half: { key: (rest) => `hmark|${rest}`, vals: (a) => { const q = (a || []).slice(0, 4); return q.length === 4 && q.every((v) => v != null) ? [q[0] + q[1], q[2] + q[3]] : []; }, base: 2.6, ownBase: 2.4, step: 15 },
};
const MARK = { hi: [(u) => `their most in ${u} this season`, (u) => `the most they've allowed in ${u} this season`], lo: [(u) => `their fewest in ${u} this season`, (u) => `the fewest they've allowed in ${u} this season`] };
/** -> [{ line, m }]: the line, and what it was made from (m: unit, team, scored, hi, v, at, again, own, tail). */
function periodMarks(rows, unit) {
  const U = UNITS[unit], T = teamGames(rows), last = sorted(rows).reduce((m, g) => (g.d > m ? g.d : m), ""), out = [];
  // 0.370.15 (the home page review of 12/17, judgment call 3: "The Lakers scored 49 in the 1st quarter vs MIN, their most in a
  // quarter this season (previous high: 45)" when 49 was the most by any team in any quarter this season; the user, 12/18:
  // "i like adding the context on the lakers note"): a team's mark that is also the league's this season says so, with the
  // next team and its number. Every team's regulation quarters (or halves) this season, scored (q) and allowed (qa).
  const league = (key) => Object.entries(T).flatMap(([tm, gs]) => gs.flatMap((x) => U.vals(x[key]).map((v) => ({ tm, v }))));
  const LQ = { q: league("q"), qa: league("qa") };
  const leagueSay = (t, v, scored, hi) => {
    const others = LQ[scored ? "q" : "qa"].filter((x) => x.tm !== t), best = (tm) => { const vs = others.filter((x) => x.tm === tm).map((x) => x.v); return hi ? Math.max(...vs) : Math.min(...vs); };
    const marks = [...new Set(others.map((x) => x.tm))].map((tm) => [tm, best(tm)]).sort((a, b) => (hi ? b[1] - a[1] : a[1] - b[1]));
    if (marks.length < 20 || (hi ? marks[0][1] > v : marks[0][1] < v)) return "";
    const what = hi ? (scored ? `the most by any team in a ${unit} this season` : `the most any team has allowed in a ${unit} this season`) : (scored ? `the fewest by any team in a ${unit} this season` : `the fewest any team has allowed in a ${unit} this season`);
    const at = marks.filter((x) => x[1] === marks[0][1]).map((x) => x[0]);
    return marks[0][1] === v ? `; tied for ${what} (with ${at.slice(0, 3).join(", ")}${at.length > 3 ? ` and ${at.length - 3} more` : ""})` : `; ${what} (next: ${at.slice(0, 3).join(", ")}${at.length > 3 ? ` and ${at.length - 3} more` : ""}, ${marks[0][1]})`;
  };
  for (const [t, gs] of Object.entries(T)) {
    const i = gs.findIndex((x) => x.d === last);
    if (i < 0 || i < GAP.tieMin) continue;
    const night = gs[i], prev = gs.slice(0, i);
    for (const [arr, prevArr, scored] of [[night.q, prev.map((x) => x.q), true], [night.qa, prev.map((x) => x.qa), false]]) {
      const vals = U.vals(arr), past = prevArr.map(U.vals).filter((x) => x.length), before = past.flat();
      if (!vals.length || !before.length) continue;
      const found = [];
      for (const hi of [true, false]) {
        const beats = (v, x) => (hi ? v > x : v < x), ext = (xs) => (hi ? Math.max(...xs) : Math.min(...xs));
        // 0.370.119: the night's periods in the order they were played. A period is the mark only if it beat every one
        // before it, tonight's earlier ones too ("The Hornets scored 38 in the 3rd quarter vs CLE, their most in a quarter
        // this season (previous high: 37)" ran beside their 40 in the 2nd quarter of the same game). One line a night: the
        // period that holds the mark at the final, with the mark it really passed.
        const prior = ext(before);
        let run = prior, at = -1, was = prior, wasAt = -1;
        vals.forEach((v, k) => { if (beats(v, run)) { was = run; wasAt = at; run = v; at = k; } });
        const again = at < 0 ? [] : vals.map((v, k) => (k > at && v === run ? k : -1)).filter((k) => k >= 0);
        if (at >= 0) found.push({ hi, v: run, at, was, wasAt, prior, again });
        // a half that is the team's most (or fewest) among its 1st halves, or its 2nd halves, and not among all its halves
        // (the coverage's "Orlando scored a season-best 70 points in the first half", 12/21: its best 1st half, after 71 in a
        // 2nd half on 12/6). The line gives the mark among all halves beside it.
        if (unit === "half" && GAP.halfOwn) vals.forEach((v, k) => {
          const mine = past.map((x) => x[k]);
          if (k === at || again.includes(k) || !beats(v, ext(mine))) return;
          found.push({ hi, v, at: k, was: ext(mine), wasAt: -1, prior: ext(mine), again: [], own: true, all: run });
        });
      }
      for (const m of found.sort((a, b) => a.at - b.at || (a.own ? 1 : 0) - (b.own ? 1 : 0))) {
        const { hi, v } = m, nth = `${ord(m.at + 1)} ${unit}`, part = `${nth}${m.again.length ? ` and again in the ${m.again.map((k) => ord(k + 1)).join(" and ")}` : ""}`;
        const who = scored ? `The ${nick(t)} scored ${v} in the ${part} vs ${night.opp}` : `The ${nick(t)} allowed ${v} in the ${part} vs ${night.opp}`;
        const old = `${hi ? `previous ${scored ? "high" : "most"}` : "previous low"}: ${m.was}${m.wasAt >= 0 ? `, in the ${ord(m.wasAt + 1)} ${unit}` : ""}${m.own ? (m.all === v ? `; level with ${hi ? "the most" : "the fewest"} in any half` : `; ${hi ? "the most" : "the fewest"} in any half: ${m.all}`) : ""}`;
        const tail = `${MARK[hi ? "hi" : "lo"][scored ? 0 : 1](m.own ? `a ${nth}` : `a ${unit}`)} (${old})${m.own ? "" : leagueSay(t, v, scored, hi)}`;
        out.push({ m: { unit, team: t, scored, hi, v, at: m.at, again: m.again, own: !!m.own, tail },
          line: { kind: "qtr", team: t, player: null, date: last, key: U.key(`${t}|${scored ? "for" : "against"}|${hi ? "hi" : "lo"}|${last}|${m.at}${m.own ? "|own" : ""}`), text: `${who}, ${tail}`,
            score: Math.round(((m.own ? U.ownBase : U.base) + Math.min(0.6, Math.abs(v - m.prior) / U.step)) * 100) / 100 } });
      }
    }
  }
  return out;
}
export function quarterMarks({ rows } = {}) { return periodMarks(rows, "quarter").map((x) => x.line); }
/**
 * 0.370.119 (rule 24, the second repeat miss of the night's coverage: "The 73 points Minnesota gave up in that first half
 * were the most it has allowed in any half this season", 12/2; "Orlando scored a season-best 70 points in the first half",
 * 12/21): the same line for a half.
 *   "The Timberwolves allowed 73 in the 1st half vs LAC, the most they've allowed in a half this season (previous most: 65)"
 *   "The Magic scored 70 in the 1st half vs SAC, their most in a 1st half this season (previous high: 69; the most in any half: 71)"
 */
export function halfMarks({ rows } = {}) { return periodMarks(rows, "half").map((x) => x.line); }
/**
 * Last night's quarter and half marks as the page gets them: a quarter's mark inside a half that is a mark of the same
 * kind (the same team, scored or allowed, most or fewest) is said on the half's line and has no line of its own.
 *   "The Nuggets allowed 81 in the 2nd half vs GSW, the most they've allowed in a half this season (previous most: 74); 43 of
 *    them in the 4th quarter, also the most they've allowed in a quarter this season (previous most: 42)"
 */
export function periodLines({ rows } = {}) {
  const Q = periodMarks(rows, "quarter"), H = periodMarks(rows, "half"), used = new Set(), out = [];
  for (const h of H) {
    const q = Q.find((x) => !used.has(x) && !x.m.again.length && x.m.team === h.m.team && x.m.scored === h.m.scored && x.m.hi === h.m.hi && Math.floor(x.m.at / 2) === h.m.at);
    if (!q) { out.push(h.line); continue; }
    used.add(q);
    out.push({ ...h.line, text: `${h.line.text}; ${q.m.v} of them in the ${ord(q.m.at + 1)} quarter, also ${q.m.tail}`, score: Math.max(h.line.score, q.line.score) });
  }
  return [...Q.filter((x) => !used.has(x)).map((x) => x.line), ...out];
}

export function seasonTies({ rows, names = {}, teamOf = (id, t) => t } = {}) {
  const gs = sorted(rows).filter((g) => g.pl), last = gs.reduce((m, g) => (g.d > m ? g.d : m), ""), P = {}, out = [];
  for (const g of gs) for (const [id, r] of Object.entries(g.pl)) if (played(r, g, id)) (P[id] ??= []).push({ g, r });
  for (const [id, list] of Object.entries(P)) {
    const night = list[list.length - 1];
    if (night.g.d !== last || list.length < GAP.tieMin) continue;
    const before = list.slice(0, -1), ties = [];
    for (const [k, c] of Object.entries(COL)) {
      const v = night.r[c], hi = Math.max(...before.map((x) => x.r[c]));
      if (v === hi && v >= FLOOR[k]) ties.push(`${v} ${UNIT[k]}`);
    }
    if (!ties.length) continue;
    const team = teamOf(id, night.r[0] === 0 ? night.g.h : night.g.a);
    out.push({ kind: "season", team, player: names[id] || id, id, date: last, key: `tie|${id}|${last}`,
      text: `${names[id] || id} tied his season high with ${ties.join(" and ")} vs ${night.r[0] === 0 ? night.g.a : night.g.h}`, score: 2.6 + 0.2 * (ties.length - 1) });
  }
  return out;
}

/** l2m: flowstats.json l2m.teams ({ games, w, l }): games within 3 points at some moment of the final two minutes (Game Flow). */
export function closeGames({ l2m, slate = [] } = {}) {
  const out = [], T = l2m?.teams || {};
  for (const g of slate || []) {
    const a = T[g.away], h = T[g.home];
    if (!a || !h || a.games < 4 || h.games < 4) continue;
    const pa = a.w / (a.w + a.l || 1), ph = h.w / (h.w + h.l || 1);
    if (Math.abs(pa - ph) < 0.4) continue;
    const [hi, lo] = pa > ph ? [[g.away, a], [g.home, h]] : [[g.home, h], [g.away, a]];
    out.push({ kind: "matchup", team: hi[0], player: null, key: `close|${g.away}|${g.home}`, edge: true, l2m: { [hi[0]]: `${hi[1].w}-${hi[1].l}`, [lo[0]]: `${lo[1].w}-${lo[1].l}` },   // 0.352.0: for the fold pass
      text: `Within 3 points in the final two minutes this season: the ${nick(hi[0])} are ${hi[1].w}-${hi[1].l}, the ${nick(lo[0])} ${lo[1].w}-${lo[1].l}`,
      score: Math.round((2.5 + Math.min(0.6, Math.abs(pa - ph) - 0.4)) * 100) / 100 });
  }
  return out;
}

/** national: national.json; today: the date. A team winless or unbeaten on tonight's network, 3+ games. */
export function networkRecord({ national, today } = {}) {
  const out = [];
  for (const g of (national?.upcoming || []).filter((x) => x.d === today && x.status !== "dropped")) for (const t of [g.away, g.home]) for (const net of leadNets(g.networks)) {   // 0.370.96: a simulcast is its broadcast network's game
    const r = national.teams?.[t]?.byNet?.[net];
    if (!r || r.w + r.l < 3 || (r.w && r.l)) continue;
    out.push({ kind: "tv", team: t, player: null, key: `net|${t}|${net}`, text: `The ${nick(t)} are ${r.w}-${r.l} on ${net} this season; tonight's game is on ${net}`, score: 2.6 + Math.min(0.6, (r.w + r.l - 3) / 5) });
  }
  // one line a team (NBC and its Peacock simulcast are the same games)
  const seen = new Set();
  return out.filter((l) => !seen.has(l.team) && seen.add(l.team));
}

/**
 * Reversals (0.206.2; the user, 12/1, of the 30-point-scorer check: "this is too narrow. the moment has passed already. I
 * need wider parameters for a team doing or not doing something, then immediately reversing course. nothing will be spotted
 * because every team has allowed a 30-point scorer"). For every team, a yes/no each game for many things it does or allows,
 * each at every round mark: points scored and allowed (95-135), threes made and allowed, rebounds and rebounds allowed,
 * turnovers committed and forced, free throws taken and allowed, assists, a 30-point (or 25-point) scorer of its own or
 * allowed, a win, a win or loss by 10+. A reversal is a run of one answer (GAP.runMin+ games) right before a run of the other
 * in its latest games (GAP.flipRun to REV.flipMax: longer is a new normal). It counts when the earlier run was unlikely league-wide (1 in GAP.runOdds or rarer: a
 * share q of team games gives q^n) and the turn itself was too (the new answer at league share p, p^k, 1 in GAP.flipOdds).
 * Each team's strongest (by how unlikely both runs were) in each family, the best GAP.perTeam of those.
 */
export const REV = { runMin: 4, runOdds: 20, flipOdds: 4, perTeam: 2, flipMax: 5 };   // flipMax: a turn longer than that is a new normal, not a turn
/**
 * 0.208.2 (the user, 12/1, of the reversals at #199-#512: "That grizzlies one is interesting about the scoring and not scoring.
 * I think longer timeframes garner more importance. so name recognition, stat, outlier, and comparison to league
 * average/other teams/other players/past performance are responsible for importance"): besides how unlikely both runs were
 * league-wide (the outlier), a reversal weighs more for what it is about (REV_FAM: scoring, points allowed and winning
 * most; a 25-40-point scorer next; threes; the rest least) and for how long it has gone (both runs together past 6 games,
 * REV_LEN.span a game up to REV_LEN.spanMax; the new run past its first 2 games, REV_LEN.flip a game).
 */
export const REV_FAM = { pts: 0.6, opp: 0.6, win: 0.6, big: 0.5, bigl: 0.5, scorer: 0.4, oscorer: 0.4, fg3: 0.3, ofg3: 0.3, reb: 0.15, oreb: 0.15, ast: 0.15, tov: 0.15, otov: 0.15, fta: 0.15, ofta: 0.15 };
export const REV_LEN = { span: 0.04, spanMax: 0.6, flip: 0.1 };
export const revWeight = (fam, d, k) => (REV_FAM[fam] ?? 0.15) + Math.min(REV_LEN.spanMax, Math.max(0, d + k - 6) * REV_LEN.span) + Math.max(0, k - 2) * REV_LEN.flip;
function revEvents() {
  const ev = [];
  const marks = (from, to, step) => { const out = []; for (let m = from; m <= to; m += step) out.push(m); return out; };
  const add = (fam, list, f, on, off) => { for (const m of list) ev.push({ fam, m, f: (x) => f(x, m), on: on(m), off: off(m) }); };
  const box = (x, own, i) => { const b = own ? x.b : x.ob; return Array.isArray(b) && Number.isFinite(b[i]) ? b[i] : null; };
  add("pts", marks(95, 135, 5), (x, m) => x.pf >= m, (m) => `scored ${m}+`, (m) => `scored under ${m}`);
  add("opp", marks(95, 135, 5), (x, m) => x.pa >= m, (m) => `allowed ${m}+`, (m) => `held opponents under ${m}`);
  add("fg3", marks(8, 22, 1), (x, m) => { const v = box(x, true, 2); return v == null ? null : v >= m; }, (m) => `made ${m}+ threes`, (m) => `made fewer than ${m} threes`);
  add("ofg3", marks(8, 22, 1), (x, m) => { const v = box(x, false, 2); return v == null ? null : v >= m; }, (m) => `allowed ${m}+ threes`, (m) => `held opponents under ${m} threes`);
  add("reb", marks(36, 56, 2), (x, m) => { const a = box(x, true, 6), b = box(x, true, 7); return a == null || b == null ? null : a + b >= m; }, (m) => `grabbed ${m}+ rebounds`, (m) => `grabbed fewer than ${m} rebounds`);
  add("oreb", marks(36, 56, 2), (x, m) => { const a = box(x, false, 6), b = box(x, false, 7); return a == null || b == null ? null : a + b >= m; }, (m) => `gave up ${m}+ rebounds`, (m) => `held opponents under ${m} rebounds`);
  add("tov", marks(10, 22, 1), (x, m) => { const v = box(x, true, 11); return v == null ? null : v >= m; }, (m) => `committed ${m}+ turnovers`, (m) => `committed fewer than ${m} turnovers`);
  add("otov", marks(10, 22, 1), (x, m) => { const v = box(x, false, 11); return v == null ? null : v >= m; }, (m) => `forced ${m}+ turnovers`, (m) => `forced fewer than ${m} turnovers`);
  // 0.333.2 (the 12/14/26 review, finding 13: "allowed 30+ free throws in each of their last 5" where opponents made under 30
  // in 3 of the 5): the count is attempts, and the words say so
  add("fta", marks(14, 34, 2), (x, m) => { const v = box(x, true, 5); return v == null ? null : v >= m; }, (m) => `attempted ${m}+ free throws`, (m) => `attempted fewer than ${m} free throws`);
  add("ofta", marks(14, 34, 2), (x, m) => { const v = box(x, false, 5); return v == null ? null : v >= m; }, (m) => `allowed ${m}+ free-throw attempts`, (m) => `held opponents under ${m} free-throw attempts`);
  add("ast", marks(20, 34, 1), (x, m) => { const v = box(x, true, 8); return v == null ? null : v >= m; }, (m) => `had ${m}+ assists`, (m) => `had fewer than ${m} assists`);
  add("scorer", [25, 30, 35, 40], (x, m) => (x.pl ? x.top >= m : null), (m) => `had a ${m}-point scorer`, (m) => `went without a ${m}-point scorer`);
  add("oscorer", [25, 30, 35, 40], (x, m) => (x.pl ? x.otop >= m : null), (m) => `allowed a ${m}-point scorer`, (m) => `went without allowing a ${m}-point scorer`);
  add("win", [0], (x) => x.win, () => "won", () => "lost");
  add("big", [10, 15, 20], (x, m) => x.pf - x.pa >= m, (m) => `won by ${m}+`, (m) => `didn't win by ${m}+`);
  add("bigl", [10, 15, 20], (x, m) => x.pa - x.pf >= m, (m) => `lost by ${m}+`, (m) => `didn't lose by ${m}+`);
  return ev;
}
export function reversals({ rows, slate = [] } = {}) {
  const playing = new Set((slate || []).flatMap((g) => [g.home, g.away])), T = {};
  for (const g of sorted(rows)) for (const me of ["h", "a"]) {
    const t = me === "h" ? g.h : g.a, side = me === "h" ? 0 : 1;
    const pts = (own) => Object.values(g.pl || {}).filter((r) => (own ? r[0] === side : r[0] !== side)).map((r) => r[3] || 0);
    (T[t] ??= []).push({ d: g.d, opp: me === "h" ? g.a : g.h, pf: me === "h" ? g.hs : g.as, pa: me === "h" ? g.as : g.hs, win: me === "h" ? g.hs > g.as : g.as > g.hs,
      b: me === "h" ? g.hb : g.ab, ob: me === "h" ? g.ab : g.hb, pl: !!g.pl, top: Math.max(0, ...pts(true)), otop: Math.max(0, ...pts(false)) });
  }
  const EV = revEvents(), share = new Map();
  for (const e of EV) { let y = 0, n = 0; for (const gs of Object.values(T)) for (const x of gs) { const v = e.f(x); if (v == null) continue; n++; if (v) y++; } share.set(e, n ? y / n : null); }
  const out = [];
  for (const [t, gs] of Object.entries(T)) {
    if (!playing.has(t) || gs.length < GAP.minGames) continue;
    const best = {};
    for (const e of EV) {
      const p = share.get(e); if (p == null || p <= 0 || p >= 1) continue;
      const v = gs.map((x) => e.f(x));
      if (v[v.length - 1] == null) continue;
      const now = v[v.length - 1];
      let k = 0; while (k < v.length && v[v.length - 1 - k] === now) k++;
      let d = 0; while (k + d < v.length && v[v.length - 1 - k - d] === !now) d++;
      if (k < GAP.flipRun || k > REV.flipMax || d < REV.runMin) continue;
      const qBefore = now ? 1 - p : p, qNow = now ? p : 1 - p;
      const before = -d * Math.log10(qBefore), turn = -k * Math.log10(qNow);
      if (before < Math.log10(REV.runOdds) || turn < Math.log10(REV.flipOdds)) continue;
      const sc = before + turn;
      if (!best[e.fam] || sc > best[e.fam].sc) best[e.fam] = { e, d, k, now, sc, from: gs[gs.length - k].d };
    }
    const picks = Object.values(best).sort((a, b) => b.sc - a.sc).slice(0, REV.perTeam);
    for (const { e, d, k, now, sc } of picks) {
      const was = now ? e.off : e.on, is = now ? e.on : e.off;
      const text = e.fam === "win" ? `The ${nick(t)} ${now ? "lost" : "won"} ${d} straight, then ${now ? "won" : "lost"} their last ${k}`
        : `The ${nick(t)} ${was} in ${d} straight games, then ${is} in each of their last ${k}`;
      out.push({ kind: "turn", team: t, player: null, key: `rev|${t}|${e.fam}|${e.m}|${now ? 1 : 0}`, text,
        score: Math.round((2.8 + Math.min(1, (sc - Math.log10(REV.runOdds * REV.flipOdds)) / 3) + revWeight(e.fam, d, k)) * 100) / 100 });
    }
  }
  return out;
}

/** career: { id: [[date, opp, home, result, type, min, pts, reb, ast, stl, blk, fg3m, …]] } (career logs); seasonStart. */
export function sameOpponent({ rows, names = {}, career = null, seasonStart = null, slate = [], teamOf = (id, t) => t } = {}) {
  const out = [], CC = { pts: 6, reb: 7, ast: 8, stl: 9, blk: 10, fg3m: 11 };
  const oppTonight = new Map((slate || []).flatMap((g) => [[g.away, g.home], [g.home, g.away]]));
  const gs = sorted(rows).filter((g) => g.pl), P = {};
  for (const g of gs) for (const [id, r] of Object.entries(g.pl)) if (played(r, g, id)) (P[id] ??= []).push({ d: g.d, opp: r[0] === 0 ? g.a : g.h, team: r[0] === 0 ? g.h : g.a, r });
  for (const [id, list] of Object.entries(P)) {
    const past = (career?.players?.[id] || career?.[id] || []).filter((x) => (x[4] ?? 2) === 2 && (!seasonStart || x[0] < seasonStart));
    if (past.length < 20) continue;   // a rookie's every game is a career high: no story in that
    for (const [k, c] of Object.entries(COL)) {
      if (!CC[k]) continue;
      let hi = Math.max(...past.map((x) => x[CC[k]] || 0));
      const sets = [];
      for (const x of list) { const v = x.r[c]; if (v >= hi && v >= FLOOR[k]) { sets.push({ ...x, v, tie: v === hi }); hi = v; } }
      const by = {};
      for (const s of sets) (by[s.opp] ??= []).push(s);
      for (const [opp, ss] of Object.entries(by)) {
        if (ss.length < 2) continue;
        const team = teamOf(id, list[list.length - 1].team), tonight = oppTonight.get(team) === opp;
        // 0.370.7 (the home page review of 12/17, finding 6: "Cooper Flagg has set or tied his career high in assists 2 times
        // this season, 2 of 4 against BKN (12 on 11/8, 13 on 12/16)" under DAL @ PHI; he had done it 4 times): the season's
        // count leads and the opponent's share follows ("4 times this season, 2 of them against BKN"). `tonight` and `last`
        // say where the line belongs: under tonight's game only when that opponent is tonight's, else among last night's
        // lines the morning after the latest one (the build places it; scripts/situations.js).
        out.push({ kind: "unique", team, player: names[id] || id, id, key: `sameopp|${id}|${k}|${opp}`, tonight, last: ss[ss.length - 1].d,
          text: `${names[id] || id} has set or tied his career high in ${UNIT[k]} ${sets.length} times this season, ${ss.length === sets.length ? "every time" : `${ss.length} of them`} against ${opp} (${ss.map((s) => `${s.v} on ${md(s.d)}`).join(", ")})`,   // 0.352.0: no "; they meet tonight" (the user, 12/16: the line is under that game)
          score: Math.round((3 + 0.3 * (ss.length - 2) + (tonight ? 0.5 : 0)) * 100) / 100 });
      }
    }
  }
  return out;
}
