/**
 * Scoring highs by season (0.343.0): each team's top 20 single quarters, halves (Q1+Q2, Q3+Q4) and overtime periods by a
 * player, ties at 20th included, for the full season or its last 2 to 15 games, as Game Flow's Scoring highs lists them
 * (docs/gameflow/sec-highs.js). Pure and browser-safe: tools/quarters/scoring-highs.mjs writes past seasons from the PC's
 * quarter box scores, scripts/flow.js this season from the Game Flow files, and Records (records.html#highs) reads the
 * lists with highsList. A copy is at docs/lib/records/scoringhighs.js (the tests hold them equal).
 *
 * A season file: { season, source, teams, games: { TEAM: n }, names: [..], ids: [..],
 *   q|h|ot: { TEAM: [[name index, pts, when, opponent, home 1/0, date, k], ...] } }
 *   when: the quarter (1-4), the half (1, 2) or the overtime (1, 2, ...); k: the team's game counted from its last (1 = its
 *   last game). A team's rows are every row in its full-season top 20 and in its top 20 of every last-N window, ties
 *   included, so any team's or the league's list for any window comes from them (a row in the league's top 20 is in its
 *   own team's top 20 of the same games).
 */
export const HIGHS = { n: 20, maxSpan: 15 };

/** Ranked by points, then the earlier date first (Game Flow's order); the top n with everyone tied at the nth. */
export const byPts = (a, b) => b.pts - a.pts || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0) || a.key.localeCompare(b.key);
export function topWithTies(sorted, n) {
  if (sorted.length <= n) return sorted.slice();
  const out = sorted.slice(0, n), cut = out[out.length - 1].pts;
  for (let i = n; i < sorted.length && sorted[i].pts === cut; i++) out.push(sorted[i]);
  return out;
}

/** One season's file (build-quarters.mjs's shape) -> the season's summary. */
export function seasonHighs(Q, { n = HIGHS.n, maxSpan = HIGHS.maxSpan } = {}) {
  const P = Object.fromEntries((Q.cols || []).map((c, i) => [c, i]));
  const games = Object.entries(Q.games || {}).filter(([, g]) => g.type === "reg" && g.home && g.away).sort(([a, x], [b, y]) => (x.d < y.d ? -1 : x.d > y.d ? 1 : a.localeCompare(b)));
  const teamGames = {};
  for (const [gid, g] of games) for (const t of [g.home, g.away]) (teamGames[t] ??= []).push(gid);
  const kOf = {};   // team|gid -> its game counted from its last
  for (const [t, list] of Object.entries(teamGames)) list.forEach((gid, i) => { kOf[`${t}|${gid}`] = list.length - i; });
  const rows = { q: {}, h: {}, ot: {} };
  for (const [gid, g] of games) {
    for (const [pid, pl] of Object.entries(g.p || {})) {
      const t = pl.t; if (t !== g.home && t !== g.away) continue;
      const home = t === g.home, opp = home ? g.away : g.home, k = kOf[`${t}|${gid}`];
      const per = {}; for (const r of pl.q || []) per[r[P.period]] = (per[r[P.period]] || 0) + (r[P.pts] || 0);
      const base = { pid, t, opp, home, d: g.d, k };
      const push = (kind, when, pts) => { if (pts > 0) (rows[kind][t] ??= []).push({ ...base, when, pts, key: `${gid}|${pid}|${kind}${when}` }); };
      for (let p = 1; p <= 4; p++) push("q", p, per[p] || 0);
      push("h", 1, (per[1] || 0) + (per[2] || 0)); push("h", 2, (per[3] || 0) + (per[4] || 0));
      for (const p of Object.keys(per).map(Number).filter((p) => p > 4).sort((a, b) => a - b)) push("ot", p - 4, per[p]);
    }
  }
  const names = [], ids = [], at = new Map();
  const idx = (pid) => { if (!at.has(pid)) { at.set(pid, names.length); names.push((Q.names || {})[pid] || pid); ids.push(pid); } return at.get(pid); };
  const out = { teams: Object.keys(teamGames).sort(), games: Object.fromEntries(Object.entries(teamGames).map(([t, l]) => [t, l.length])), q: {}, h: {}, ot: {} };
  for (const kind of ["q", "h", "ot"]) for (const t of out.teams) {
    const all = (rows[kind][t] || []).sort(byPts), keep = new Map();
    for (const r of topWithTies(all, n)) keep.set(r.key, r);
    for (let N = 2; N <= maxSpan; N++) for (const r of topWithTies(all.filter((x) => x.k <= N), n)) keep.set(r.key, r);
    out[kind][t] = [...keep.values()].sort(byPts).map((r) => [idx(r.pid), r.pts, r.when, r.opp, r.home ? 1 : 0, r.d, r.k]);
  }
  return { season: Q.season, ...out, names, ids };
}

/** The page's list from a season file: one team or all, the full season (span 0) or its last `span` games. */
export function highsList(file, kind, { team = null, span = 0, n = HIGHS.n } = {}) {
  const teams = team ? [team] : file.teams, list = [];
  for (const t of teams) for (const r of file[kind]?.[t] || []) if (!span || r[6] <= span) list.push({ name: file.names[r[0]], id: file.ids[r[0]], t, pts: r[1], when: r[2], opp: r[3], home: !!r[4], d: r[5], k: r[6], key: `${t}|${r[5]}|${r[0]}|${r[2]}` });
  return topWithTies(list.sort(byPts), n);
}

