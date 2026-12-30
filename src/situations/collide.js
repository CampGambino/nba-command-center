/**
 * Streak meets streak (0.206.0; the user, 12/1: "if the pistons were facing the lakers tonight, would the program know to
 * highlight the pistons holding teams to less than 110 points in 8 straight games and the lakers scoring less than 100
 * points in six straight games? … what if the rockets were facing the pistons -- the rockets have scored 110+ points in 11
 * straight games while the pistons have not allowed 110+ points in 8 straight … I want you to be openminded to matchup
 * data worth my time in preparation and forecasting").
 *
 * For each of tonight's games, each team's active runs, in each stat both ways (what it does, what it allows):
 * points, threes, rebounds, turnovers, free-throw attempts, assists. A run is "N straight games at T or more" or "under T",
 * at whichever round number T makes it least likely by chance (league-wide this season, a game clears T a share q of the
 * time; a run of N is q^N). Then one team's side is set against the other's mirror (its offense against the opponent's
 * defense in the same stat):
 *   - something gives: one runs over T, the other has held under T (or under a lower mark): both can't go on tonight;
 *   - same way: both run low (or both high), so the two point the same way tonight;
 *   - one long run alone (1 in COLLIDE.lone or rarer), told with where the opponent ranks in the mirror stat.
 * Every run says how it sits against the league: the longest active in the NBA (or its place), and for points how often a
 * run that long happened in the last three full seasons (src/data/nba-results-history.json), so a reader can tell the
 * norm from an outlier.
 *
 * rows: season results (situations/results.js: h, a, hs, as, hb/ab team box in TEAM_BOX_KEYS order); tonight: [{ away, home }];
 * past: nba-results-history.json (optional). Pure: no I/O.
 */
import { nick, ord } from "../text.js";

export const COLLIDE = { minRun: 4, minSurprise: 1.2, pair: 3, lone: 1000, perGame: 3, pastSeasons: 3, maxShare: 0.62, ends: 3 };
const PCT3 = { k: "fg3pct", unit: "three-point shooting", pct: true };
/** A team's three-point percentage (own: its shooting; opp: what it allows) over the season's totals, ranked high to low. */
function pctRank(games, tri, side) {
  const rows = Object.entries(games).map(([t, list]) => {
    let m = 0, a = 0;
    for (const x of list) { if (x[side].fg3m3 == null) continue; m += x[side].fg3m3[0]; a += x[side].fg3m3[1]; }
    return [t, a >= 100 ? (100 * m) / a : null];
  }).filter(([, v]) => v != null).sort((p, q) => q[1] - p[1]);
  return placeAt(rows, tri);
}
/**
 * 0.370.84 (the 12/22/26 review, finding 4: "The Raptors grab 41.0 rebounds a game (3rd-fewest in the NBA)" when Toronto and
 * Detroit both have 1,147 in 28 games; its rule: "a place equal to another team's number is said as a tie"): a team's place by
 * the number as the line prints it (one decimal), from the top (rank) and from the bottom (low), and how many share it.
 * rows: [[team, value]] sorted high to low.
 */
/** A's own end of a stat against B's end of what it allows: "Strength meets weakness" and so on (0.370.84). */
export function edgeLabel(ea, eb, k) {
  const goodA = (ea === "top") !== (k === "tov"), goodB = (eb === "bottom") !== (k === "tov");
  return `${goodA ? "Strength" : "Weakness"} meets ${goodB ? "strength" : "weakness"}`;
}
export function placeAt(rows, tri) {
  // 0.370.163 (the 12/30 home page review, finding 6: "the Pelicans allow 46.3 (tied for 2nd-most)" at 46.32 to MIL's 46.29; and
  // 12/28 #7, 12/29 #4): a tie is the same number unrounded (TOR and DET's 1,147 in 28 games), not the same number as it prints
  const me = rows.find(([t]) => t === tri);
  if (!me) return null;
  const v = me[1], same = (x) => Math.abs(x - v) < 1e-9, above = rows.filter(([, x]) => x > v && !same(x)).length, below = rows.filter(([, x]) => x < v && !same(x)).length;
  return { rank: above + 1, low: below + 1, shared: rows.filter(([, x]) => same(x)).length, of: rows.length, v: me[1] };
}
// box column indexes: fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf
const STATS = [
  { k: "pts", unit: "points", own: "scored", opp: "allowed", lowOpp: (t) => `held opponents under ${t}`, from: 85, to: 145, step: 5, v: (g, me) => (me === "h" ? g.hs : g.as) },
  { k: "fg3m", unit: "threes", own: "made", opp: "allowed", lowOpp: (t) => `held opponents under ${t} threes`, from: 6, to: 25, step: 1, v: (g, me) => box(g, me, 2) },
  { k: "reb", unit: "rebounds", own: "grabbed", opp: "given up", lowOpp: (t) => `held opponents under ${t} rebounds`, from: 30, to: 60, step: 1, v: (g, me) => sum(box(g, me, 6), box(g, me, 7)) },
  { k: "tov", unit: "turnovers", own: "committed", opp: "forced", lowOpp: (t) => `forced fewer than ${t} turnovers`, lowOwn: (t) => `committed fewer than ${t} turnovers`, from: 6, to: 25, step: 1, v: (g, me) => box(g, me, 11) },
  { k: "fta", unit: "free-throw attempts", own: "taken", opp: "allowed", lowOpp: (t) => `held opponents under ${t} free-throw attempts`, from: 10, to: 40, step: 1, v: (g, me) => box(g, me, 5) },
  { k: "ast", unit: "assists", own: "had", opp: "allowed", lowOpp: (t) => `held opponents under ${t} assists`, from: 15, to: 40, step: 1, v: (g, me) => box(g, me, 8) },
];
function box(g, me, i) { const b = me === "h" ? g.hb : g.ab; return Array.isArray(b) && Number.isFinite(b[i]) ? b[i] : null; }
function sum(a, b) { return a == null || b == null ? null : a + b; }
const flip = (me) => (me === "h" ? "a" : "h");

/** Each team's games in date order, with each stat for it and against it. */
function teamGames(rows) {
  const T = {};
  const games = [...(rows || [])].filter((g) => g.hs != null && g.as != null).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  for (const g of games) for (const me of ["h", "a"]) {
    const t = me === "h" ? g.h : g.a;
    const own = {}, opp = {};
    for (const s of STATS) { own[s.k] = s.v(g, me); opp[s.k] = s.v(g, flip(me)); }
    for (const [o, side] of [[own, me], [opp, flip(me)]]) { const m = box(g, side, 2), a = box(g, side, 3); o.fg3m3 = m != null && a != null ? [m, a] : null; }
    (T[t] ??= []).push({ d: g.d, own, opp });
  }
  return T;
}

/** The active run at the end of a list of values: how many straight meet the test. */
const runOf = (vals, test) => { let n = 0; for (let i = vals.length - 1; i >= 0; i--) { if (vals[i] == null || !test(vals[i])) break; n++; } return n; };

/**
 * Every team's best active run in each stat, side (own/opp) and direction (over/under): the threshold that makes it least
 * likely league-wide. -> { [tri]: { [`${k}|${side}|${dir}`]: { k, side, dir, t, n, q, surprise } } } and the league shares.
 */
export function activeRuns(rows) {
  const T = teamGames(rows), all = Object.values(T).flat();
  const share = {};   // share[k][t] = league share of team-games at t or more
  for (const s of STATS) {
    share[s.k] = {};
    const vals = all.map((x) => x.own[s.k]).filter((v) => v != null);
    for (let t = s.from; t <= s.to; t += s.step) share[s.k][t] = vals.length ? vals.filter((v) => v >= t).length / vals.length : null;
  }
  const runs = {};
  for (const [tri, list] of Object.entries(T)) {
    runs[tri] = {};
    for (const s of STATS) for (const side of ["own", "opp"]) {
      const vals = list.map((x) => x[side][s.k]);
      for (const dir of ["over", "under"]) {
        let best = null;
        for (let t = s.from; t <= s.to; t += s.step) {
          const p = share[s.k][t];
          if (p == null || p <= 0 || p >= 1) continue;
          const q = dir === "over" ? p : 1 - p;
          if (q > COLLIDE.maxShare) continue;   // a mark most games clear ("under 50 rebounds", 81%) isn't a run worth telling
          const n = runOf(vals, dir === "over" ? (v) => v >= t : (v) => v < t);
          if (n < COLLIDE.minRun) continue;
          const surprise = -n * Math.log10(q);
          if (!best || surprise > best.surprise + 1e-9 || (Math.abs(surprise - best.surprise) < 1e-9 && n > best.n)) best = { k: s.k, side, dir, t, n, q, surprise };
        }
        if (best && best.surprise >= COLLIDE.minSurprise) runs[tri][`${s.k}|${side}|${dir}`] = best;
      }
    }
  }
  return { runs, share, games: T };
}

/** Where a run stands among every team's active run in the same stat, side, direction and threshold: 1 = the longest. */
function placeOf(games, r, tri) {
  const s = STATS.find((x) => x.k === r.k), test = r.dir === "over" ? (v) => v >= r.t : (v) => v < r.t;
  const lens = Object.entries(games).map(([t, list]) => [t, runOf(list.map((x) => x[r.side][s.k]), test)]);
  const longer = lens.filter(([t, n]) => t !== tri && n > r.n).length, tied = lens.filter(([t, n]) => t !== tri && n === r.n).length;
  return { place: longer + 1, tied: tied > 0 };
}

/** How many times a team's points run this long (scored or allowed, over or under t) happened in the last full seasons. */
export function pastRuns(past, r, seasons = COLLIDE.pastSeasons) {
  if (!past?.games?.length || r.k !== "pts") return null;
  const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
  const reg = past.games.filter((g) => g[5] === 2);
  const years = [...new Set(reg.map((g) => seasonOf(g[0])))].sort((a, b) => a - b).slice(-seasons);
  if (!years.length) return null;
  const test = r.dir === "over" ? (v) => v >= r.t : (v) => v < r.t;
  let count = 0;
  for (const y of years) {
    const byTeam = {};
    for (const g of reg.filter((x) => seasonOf(x[0]) === y).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      for (const [t, mine, theirs] of [[g[1], g[3], g[4]], [g[2], g[4], g[3]]]) (byTeam[t] ??= []).push(r.side === "own" ? mine : theirs);
    }
    for (const vals of Object.values(byTeam)) { let run = 0; for (const v of vals) { if (test(v)) { run++; if (run === r.n) count++; } else run = 0; } }
  }
  return { count, seasons: years.length, from: `${years[0]}-${String(years[0] + 1).slice(2)}` };
}

/** The table behind a run: every team's active run in the same stat, side, direction and mark, longest first. */
function runTable(games, r, tri, title) {
  const s = STATS.find((x) => x.k === r.k), test = r.dir === "over" ? (v) => v >= r.t : (v) => v < r.t;
  const lens = Object.entries(games).map(([t, list]) => [t, runOf(list.map((x) => x[r.side][s.k]), test)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const rows = [], ids = [];
  lens.forEach(([t, n], i) => { if (i < 10 || t === tri) { rows.push([lens.findIndex((x) => x[1] === n) + 1, t, n]); ids.push(t); } });
  return { title, cols: ["#", "Team", "Games"], rows, hi: ids.indexOf(tri) };
}
const runTitle = (r) => { const s = STATS.find((x) => x.k === r.k); return `Active runs: ${r.side === "own" ? s.own : s.opp} ${r.dir === "over" ? `${r.t}+` : `under ${r.t}`} ${s.unit}`; };
const pctTxt = (q) => `${Math.round(100 * q)}%`;
function say(tri, r) {
  const s = STATS.find((x) => x.k === r.k), who = `the ${nick(tri)}`;
  const what = r.dir === "over"
    ? `${r.side === "own" ? s.own : s.opp} ${r.t}+ ${s.unit}`
    : r.side === "own" ? (s.lowOwn ? s.lowOwn(r.t) : `${s.own} ${r.k === "pts" ? "under" : "fewer than"} ${r.t} ${s.unit}`) : s.lowOpp(r.t);
  return `${who} have ${what} in ${r.n} straight games`;
}
function context(r, games, tri, past, share) {
  const { place, tied } = placeOf(games, r, tri);
  const bits = [place === 1 ? (tied ? "tied for the longest active run in the NBA" : "the longest active run in the NBA") : place <= 5 ? `${tied ? "T-" : ""}${ord(place)}-longest active` : null];
  const p = share[r.k]?.[r.t];
  const s = STATS.find((x) => x.k === r.k);
  if (p != null) bits.push(`${pctTxt(r.dir === "over" ? p : 1 - p)} of team games this season are ${r.dir === "over" ? `${r.t}+` : `under ${r.t}`}${r.side === "opp" && r.k !== "pts" ? ` ${s.unit}` : ""}`);
  const h = pastRuns(past, r);
  if (h) bits.push(h.count === 0 ? `no team had a run that long in the last ${h.seasons} seasons` : `${h.count} run${h.count === 1 ? "" : "s"} that long in the last ${h.seasons} seasons (${(h.count / h.seasons).toFixed(1)} a season)`);
  return bits.filter(Boolean).join("; ");
}

/**
 * Tonight's collisions. -> [{ away, home, items: [{ kind: "matchup", collide: true, team, tag, text, score, runs }] }]
 */
export function collisions({ rows = [], tonight = [], past = null } = {}) {
  const { runs, share, games } = activeRuns(rows);
  const out = [];
  // a team's offense goes against the other's defense in the same stat: own vs opp, both ways round
  const rankOf = (k, side, tri, high) => {
    const s = STATS.find((x) => x.k === k);
    const avg = Object.entries(games).map(([t, list]) => { const v = list.map((x) => x[side][s.k]).filter((y) => y != null); return [t, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null]; }).filter(([, v]) => v != null);
    avg.sort((a, b) => (high ? b[1] - a[1] : a[1] - b[1]));
    const r = placeAt(high ? avg : [...avg].reverse(), tri);
    return r && !high ? { ...r, rank: r.low, low: r.rank } : r;
  };
  for (const g of tonight || []) {
    const items = [];
    for (const [A, B] of [[g.away, g.home], [g.home, g.away]]) {
      for (const s of STATS) {
        // A's own side against B's opp side, in each direction pairing
        const ao = runs[A]?.[`${s.k}|own|over`], au = runs[A]?.[`${s.k}|own|under`], bo = runs[B]?.[`${s.k}|opp|over`], bu = runs[B]?.[`${s.k}|opp|under`];
        const pairs = [];
        if (ao && bu && ao.t >= bu.t) pairs.push(["gives", ao, bu]);      // A runs at T+, B has held under T' <= T: one ends tonight
        if (au && bo && bo.t >= au.t) pairs.push(["gives", au, bo]);      // A runs under T, B has allowed T'+ >= T
        if (au && bu) pairs.push(["same", au, bu]);                         // both low
        if (ao && bo) pairs.push(["same", ao, bo]);                         // both high
        for (const [how, x, y] of pairs) {
          const sur = x.surprise + y.surprise;
          if (sur < COLLIDE.pair) continue;
          const lead = how === "gives" ? "Something gives" : x.dir === "under" ? "Both running low" : "Both running high";
          const text = `${lead}: ${say(A, x)} (${context(x, games, A, past, share)}); ${say(B, y)} (${context(y, games, B, past, share)}).`;
          items.push({ kind: "matchup", collide: true, edge: true, team: A, tag: `${how === "gives" ? "Streak vs streak" : "Same way"} · ${s.unit}`, text: text.charAt(0).toUpperCase() + text.slice(1),
            score: Math.round((1.9 + Math.min(1.3, sur / 6) + (how === "gives" ? 0.2 : 0) + (s.k === "pts" ? 0.2 : 0)) * 100) / 100, runs: [x, y], how, stat: s.k,
            out: { place: Math.min(placeOf(games, x, A).place, placeOf(games, y, B).place), of: Object.keys(games).length },   // 0.263.0: the longer-standing of the two, among every team's
            table: runTable(games, x, A, runTitle(x)) });
        }
      }
    }
    // one long run alone, with where tonight's opponent stands in the mirror stat
    for (const [A, B] of [[g.away, g.home], [g.home, g.away]]) for (const r of Object.values(runs[A] || {})) {
      if (10 ** r.surprise < COLLIDE.lone) continue;
      if (items.some((i) => i.runs?.some((x) => x === r))) continue;
      const s = STATS.find((x) => x.k === r.k), mirror = r.side === "own" ? "opp" : "own";
      // the opponent's season average on the mirror side (its defense for an offense's run, its offense for a defense's)
      const rk = rankOf(s.k, mirror, B, true);
      const verb = (mirror === "opp" ? s.opp : s.own).replace(/^scored$/, "score").replace(/^made$/, "make").replace(/^grabbed$/, "grab").replace(/^committed$/, "commit").replace(/^taken$/, "take").replace(/^had$/, "have").replace(/^allowed$/, "allow").replace(/^given up$/, "give up").replace(/^forced$/, "force");
      const tie = rk && rk.shared > 1 ? "tied for " : "";
      const opp = rk ? `; the ${nick(B)} ${verb} ${rk.v.toFixed(1)} ${s.unit} a game (${tie}${(rk.rank <= Math.ceil(rk.of / 2) ? `${ord(rk.rank)}-most` : `${ord(rk.low)}-fewest`).replace(tie ? /^$/ : /^1st-/, "")})` : "";
      const text = `${say(A, r)} (${context(r, games, A, past, share)})${opp}.`;
      items.push({ kind: "matchup", collide: true, edge: true, team: A, tag: `Run · ${s.unit}`, text: text.charAt(0).toUpperCase() + text.slice(1),
        score: Math.round((1.8 + Math.min(1.2, r.surprise / 5) + (s.k === "pts" ? 0.2 : 0)) * 100) / 100, runs: [r], how: "lone", stat: s.k, table: runTable(games, r, A, runTitle(r)),
        out: { place: placeOf(games, r, A).place, of: Object.keys(games).length } });   // 0.263.0: its place among every team's active run of this kind
    }
    // season ranks against each other: one team at an end of a stat (top or bottom COLLIDE.ends) against the other at an end
    // of the mirror (what it allows), both ways round. Three-point percentage too, from the season's totals.
    for (const [A, B] of [[g.away, g.home], [g.home, g.away]]) for (const s of [...STATS, PCT3]) {
      const ra = s.pct ? pctRank(games, A, "own") : rankOf(s.k, "own", A, true), rb = s.pct ? pctRank(games, B, "opp") : rankOf(s.k, "opp", B, true);
      if (!ra || !rb) continue;
      const end = (r) => (r.rank <= COLLIDE.ends ? "top" : r.low <= COLLIDE.ends ? "bottom" : null), ea = end(ra), eb = end(rb);
      if (!ea || !eb) continue;
      // a place shared with another team is said as a tie ("tied for 3rd-fewest"); "the most" only when alone
      const place = (r) => { const top = end(r) === "top", n = top ? r.rank : r.low, tie = r.shared > 1;
        return `${tie ? "tied for " : ""}${n === 1 ? (tie ? "the " : "") : `${ord(n)}-`}${top ? (s.pct ? "highest" : "most") : (s.pct ? "lowest" : "fewest")}`; };
      const fmt = (v) => (s.pct ? `${v.toFixed(1)}%` : v.toFixed(1));
      // 0.370.84 (the 12/19/26 review, finding 11: "Strength meets strength · three-point shooting: The Hawks shoot 33.3% on threes
      // (lowest in the NBA); the Magic allow 37.2% (3rd-highest)"; its rule: "name the label by good and bad. Allowing a high
      // number is a weakness"): A's side is good when it is high (turnovers: low); B's, what it allows, is good when it is low
      // (turnovers forced: high)
      const how = edgeLabel(ea, eb, s.k);
      const ownV = { pts: "score", fg3m: "make", reb: "grab", tov: "commit", fta: "take", ast: "have", fg3pct: "shoot" }[s.k], oppV = s.k === "tov" ? "force" : "allow";
      const text = s.pct
        ? `The ${nick(A)} shoot ${fmt(ra.v)} on threes (${place(ra)} in the NBA); the ${nick(B)} allow ${fmt(rb.v)} (${place(rb)}).`
        : `The ${nick(A)} ${ownV} ${fmt(ra.v)} ${s.unit} a game (${place(ra)} in the NBA); the ${nick(B)} ${oppV} ${fmt(rb.v)} (${place(rb)}).`;
      items.push({ kind: "matchup", collide: true, edge: true, team: A, tag: `${how} · ${s.unit}`, text, how: "rank", stat: s.k,
        score: Math.round((1.9 + 0.12 * (2 * COLLIDE.ends - Math.min(ra.rank, ra.low) - Math.min(rb.rank, rb.low)) + (s.k === "pts" ? 0.2 : 0)) * 100) / 100 });
    }
    items.sort((a, b) => b.score - a.score);
    // one line a stat a game (the strongest), then the cap
    const seen = new Set(), kept = [];
    for (const i of items) { const key = i.stat; if (seen.has(key)) continue; seen.add(key); kept.push(i); }
    out.push({ away: g.away, home: g.home, items: kept.slice(0, COLLIDE.perGame) });
  }
  return { games: out, runs, share };
}
