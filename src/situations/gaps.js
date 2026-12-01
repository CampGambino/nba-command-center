/**
 * The gaps the user named (0.206.1; 12/1: "were these rectified? does the system check for a team without two straight wins
 * or that hasn't lost two in a row?"), and the patterns he asked about ("if the Celtics didn't allow a player to score 30
 * points then allowed it in consecutive games? or if Dylan Harper sets his career high three times this season and does it
 * against the same opponent each time?"). Each is a general rule, for every team and player:
 *
 *   noRuns         a team (10+ games) without two straight wins, or without two straight losses, this season
 *   longWindow     a team's record over its last 11-20 games when it's far from even ("3-11 in its last 14")
 *   quarterMarks   last night: a team's most (or fewest) points in a quarter this season, scored or allowed
 *   seasonTies     last night: a player who tied his season high (8+ games, above a floor)
 *   closeGames     tonight: both teams' records in close games, when they sit far apart
 *   networkRecord  tonight's national game: a team winless or unbeaten on tonight's network (3+ games)
 *   allowedFlips   a team that went GAP.drought+ games without allowing a 30-point (40-point) scorer, then allowed one in
 *                  each of its last 2+ (and the other way round: its own scorers)
 *   sameOpponent   a player who set or tied a career high two or more times this season against the same team
 *
 * rows: season results (pl = { id: [side, starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, …] },
 * hq/aq = points by period). Pure: no I/O.
 */
import { nick, ord, md } from "../text.js";

export const GAP = { minGames: 10, windowFrom: 11, windowTo: 20, windowGap: 8, drought: 8, flipRun: 2, tieMin: 8 };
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

export function longWindow({ rows, slate = [] } = {}) {
  const T = teamGames(rows), out = [];
  for (const g of slate || []) for (const t of [g.away, g.home]) {
    const gs = T[t] || [];
    let best = null;
    for (let n = GAP.windowFrom; n <= Math.min(GAP.windowTo, gs.length - 1); n++) {
      const win = gs.slice(-n), w = win.filter((x) => x.win).length, l = n - w;
      if (Math.abs(w - l) < GAP.windowGap) continue;
      // the stretch says something the season doesn't: its share is 15+ points from the record before it
      const before = gs.slice(0, -n), bw = before.filter((x) => x.win).length;
      if (before.length < 5 || Math.abs(w / n - bw / before.length) < 0.15) continue;   // a window that is nearly the season is the season
      const s = Math.abs(w - l) + n / 100;
      if (!best || s > best.s) best = { s, n, w, l, from: win[0].d, bw, bl: before.length - bw };
    }
    if (!best) continue;
    out.push({ kind: "span", team: t, player: null, key: `window|${t}`,
      text: `The ${nick(t)} are ${best.w}-${best.l} in their last ${best.n} games (since ${md(best.from)})${best.bw + best.bl ? `, after ${best.bw}-${best.bl} before that` : ""}`,
      score: Math.round((2.8 + Math.min(0.8, (Math.abs(best.w - best.l) - GAP.windowGap) / 6)) * 100) / 100 });
  }
  return out;
}

export function quarterMarks({ rows } = {}) {
  const T = teamGames(rows), last = sorted(rows).reduce((m, g) => (g.d > m ? g.d : m), ""), out = [];
  for (const [t, gs] of Object.entries(T)) {
    const i = gs.findIndex((x) => x.d === last);
    if (i < 0 || i < GAP.tieMin) continue;
    const night = gs[i], prev = gs.slice(0, i);
    for (const [arr, prevArr, scored] of [[night.q, prev.map((x) => x.q), true], [night.qa, prev.map((x) => x.qa), false]]) {
      if (!arr) continue;
      const reg = (a) => (a || []).slice(0, 4).filter((v) => v != null);
      const priorMax = Math.max(...prevArr.flatMap(reg)), priorMin = Math.min(...prevArr.flatMap(reg));
      reg(arr).forEach((v, q) => {
        const hi = v > priorMax, lo = v < priorMin;
        if (!hi && !lo) return;
        const who = scored ? `The ${nick(t)} scored ${v} in the ${ord(q + 1)} quarter vs ${night.opp}` : `The ${nick(t)} allowed ${v} in the ${ord(q + 1)} quarter vs ${night.opp}`;
        out.push({ kind: "qtr", team: t, player: null, date: last, key: `qmark|${t}|${scored ? "for" : "against"}|${hi ? "hi" : "lo"}|${last}|${q}`,
          text: `${who}, ${hi ? (scored ? "their most in a quarter this season" : "the most they've allowed in a quarter this season") : (scored ? "their fewest in a quarter this season" : "the fewest they've allowed in a quarter this season")} (${hi ? `previous ${scored ? "high" : "most"}: ${priorMax}` : `previous low: ${priorMin}`})`,
          score: Math.round((2.7 + Math.min(0.6, Math.abs(v - (hi ? priorMax : priorMin)) / 10)) * 100) / 100 });
      });
    }
  }
  return out;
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
    out.push({ kind: "matchup", team: hi[0], player: null, key: `close|${g.away}|${g.home}`, edge: true,
      text: `Within 3 points in the final two minutes this season: the ${nick(hi[0])} are ${hi[1].w}-${hi[1].l}, the ${nick(lo[0])} ${lo[1].w}-${lo[1].l}`,
      score: Math.round((2.5 + Math.min(0.6, Math.abs(pa - ph) - 0.4)) * 100) / 100 });
  }
  return out;
}

/** national: national.json; today: the date. A team winless or unbeaten on tonight's network, 3+ games. */
export function networkRecord({ national, today } = {}) {
  const out = [];
  for (const g of (national?.upcoming || []).filter((x) => x.d === today && x.status !== "dropped")) for (const t of [g.away, g.home]) for (const net of g.networks || []) {
    const r = national.teams?.[t]?.byNet?.[net];
    if (!r || r.w + r.l < 3 || (r.w && r.l)) continue;
    out.push({ kind: "tv", team: t, player: null, key: `net|${t}|${net}`, text: `The ${nick(t)} are ${r.w}-${r.l} on ${net} this season; tonight's game is on ${net}`, score: 2.6 + Math.min(0.6, (r.w + r.l - 3) / 5) });
  }
  // one line a team (NBC and its Peacock simulcast are the same games)
  const seen = new Set();
  return out.filter((l) => !seen.has(l.team) && seen.add(l.team));
}

/** A team's games with a 30-point (40-point) scorer, allowed or its own: a long run without, then one in each of its last 2+. */
export function allowedFlips({ rows, names = {}, slate = [] } = {}) {
  const T = teamGames(rows), out = [], playing = new Set((slate || []).flatMap((g) => [g.home, g.away]));
  for (const [t, gs] of Object.entries(T)) {
    if (!playing.has(t)) continue;
    for (const mark of [40, 30]) for (const own of [false, true]) {
      const who = (x) => Object.entries(x.g.pl || {}).filter(([, r]) => (own ? r[0] === x.side : r[0] !== x.side) && r[3] >= mark).map(([id, r]) => `${names[id] || id} ${r[3]}`);
      const hits = gs.map((x) => who(x));
      let k = 0; while (k < hits.length && hits[hits.length - 1 - k].length) k++;
      if (k < GAP.flipRun) continue;
      let d = 0; while (k + d < hits.length && !hits[hits.length - 1 - k - d].length) d++;
      if (d < GAP.drought) continue;
      const recent = hits.slice(-k).flat();
      out.push({ kind: "turn", team: t, player: null, key: `flip|${t}|${own ? "own" : "allowed"}|${mark}`,
        text: own ? `The ${nick(t)} went ${d} games without a ${mark}-point scorer, then had one in each of their last ${k} (${recent.join(", ")})`
          : `The ${nick(t)} went ${d} games without allowing a ${mark}-point scorer, then allowed one in each of their last ${k} (${recent.join(", ")})`,
        score: Math.round((2.9 + Math.min(0.6, (d - GAP.drought) / 10) + (mark === 40 ? 0.3 : 0) + Math.min(0.3, (k - 2) * 0.15)) * 100) / 100 });
      break;   // the bigger mark speaks for the team's side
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
        out.push({ kind: "unique", team, player: names[id] || id, id, key: `sameopp|${id}|${k}|${opp}`,
          text: `${names[id] || id} has set or tied his career high in ${UNIT[k]} ${ss.length} times this season, ${ss.length === sets.length ? "every time" : `${ss.length} of ${sets.length}`} against ${opp} (${ss.map((s) => `${s.v} on ${md(s.d)}`).join(", ")})${tonight ? `; they meet tonight` : ""}`,
          score: Math.round((3 + 0.3 * (ss.length - 2) + (tonight ? 0.5 : 0)) * 100) / 100 });
      }
    }
  }
  return out;
}
