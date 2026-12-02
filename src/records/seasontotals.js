/**
 * Season totals against his own past seasons (0.203.0).
 *
 * The user, 11/30 (Ausar Thompson's assists, Jaime Jaquez Jr.'s threes): "it would be nice to know when players are about
 * to record a season-high in a counting stat, especially if it's required fewer games than they needed in a previous
 * season … once a player is close to 85% of a previous season high in a counting stat while games played doesn't
 * surpass games played of the season the record was achieved, it could be something to monitor, especially if they
 * surpass that stat early in this season."
 *
 *   seasonTotals({ pg, seasons, names, nameKey, season }) -> rows, one per player and stat:
 *     { id, name, team, stat, label, now, games, best: { season, total, g }, share, status: "passed" | "near",
 *       passedOn, passedIn, need, others: [{ season, total, g }] (his other past seasons this one has passed in fewer games),
 *       score, text }
 *   seasonTotalLines(args) -> the briefing's lines: players near their best season tonight, and a pass made last game.
 *
 * His best season in the stat is the bar (the NBA Guide's year by year, src/data/nba-career-seasons-<season>.json). A row
 * is kept while this season's total is 90% of that season's or more (NEAR) and he has played fewer games than he did that
 * season. Nothing is cut for size: the score ranks (how big the season he's chasing was for the stat, how few games
 * this one has taken), and the page sorts by it.
 */
const STATS = [["pts", "points"], ["reb", "rebounds"], ["ast", "assists"], ["stl", "steals"], ["blk", "blocks"], ["fg3m", "threes"]];
// A typical starter's season in each stat, only to weigh one stat against another in the ranking (not a cut).
const SCALE = { pts: 1200, reb: 450, ast: 300, stl: 80, blk: 60, fg3m: 140 };
export const NEAR = 0.9;   // 0.214.0 (the user, 12/2: "dial it up to 90% of another season best"); was 0.85, the user's 11/30 number
const fmt = (n) => Number(n).toLocaleString("en-US");
const short = (s) => `'${String(s).slice(2, 4)}-${String(s).slice(5, 7)}`;

export function seasonTotals({ pg, seasons, names, nameKey = (n) => n, season, near = NEAR }) {
  const K = Object.fromEntries((seasons?.keys || []).map((k, i) => [k, i]));
  if (K.season == null || K.g == null) return [];
  const byName = new Map(Object.entries(seasons?.players || {}).map(([n, rows]) => [nameKey(n), rows]));
  const out = [];
  for (const [id, gs] of Object.entries(pg || {})) {
    const name = names?.[id];
    if (!name || !gs.length) continue;
    const past = (byName.get(nameKey(name)) || []).filter((r) => !season || r[K.season] < season);
    if (!past.length) continue;
    const games = [...gs].sort((a, b) => a.d.localeCompare(b.d)), n = games.length;
    for (const [stat, label] of STATS) {
      if (K[stat] == null) continue;
      const now = games.reduce((a, g) => a + (g[stat] || 0), 0);
      if (!now) continue;
      const rows = past.map((r) => ({ season: r[K.season], total: r[K[stat]] || 0, g: r[K.g] || 0 })).filter((r) => r.total > 0);
      if (!rows.length) continue;
      const best = rows.reduce((a, r) => (r.total > a.total || (r.total === a.total && r.g < a.g) ? r : a));
      if (now < near * best.total) continue;
      const status = now > best.total ? "passed" : "near";
      // The game that took him past it (the running total on each date). A pass counts when it came in fewer games than
      // that season took; it stays on the page after, while a "near" row needs fewer games played than that season still.
      let run = 0, passedOn = null, passedIn = null;
      for (let i = 0; i < n; i++) { run += games[i][stat] || 0; if (run > best.total) { passedOn = games[i].d; passedIn = i + 1; break; } }
      if (status === "near" ? n >= best.g : passedIn >= best.g) continue;
      const others = rows.filter((r) => r !== best && now > r.total && n < r.g && r.total >= 0.4 * best.total).sort((a, b) => b.total - a.total);
      const weight = Math.min(1, best.total / SCALE[stat]);
      const speed = 1 - (passedIn || n) / best.g;   // how much of that season's games this one hasn't needed
      // The size of the season he is chasing leads (5 blocks tied is not 241 points close); fewer games and being past it add.
      const score = Math.round((1.4 + 2.2 * weight + 0.6 * speed + (status === "passed" ? 0.3 : 0.4 * (now / best.total))) * 100) / 100;
      const team = games[n - 1].team;
      const was = `${fmt(best.total)} in ${short(best.season)}, ${best.g} games`;
      const text = status === "passed"
        ? `${name}'s ${fmt(now)} ${label} in ${n} games are already the most of any season of his (was ${was}; passed in game ${passedIn})`
        : best.total - now === 0
          ? `${name} has ${fmt(now)} ${label} in ${n} games, tied with his best season (${was}); one more passes it`
          : `${name} has ${fmt(now)} ${label} in ${n} games, ${Math.round((100 * now) / best.total)}% of his best season (${was}); ${fmt(best.total - now + 1)} more passes it`;
      const mins = games.map((g) => g.min).filter((m) => m != null);
      out.push({ id, name, team, stat, label, now, games: n, mpg: mins.length ? Math.round((10 * mins.reduce((a, m) => a + m, 0)) / mins.length) / 10 : null, best, share: Math.round((1000 * now) / best.total) / 1000, status, passedOn, passedIn,
        need: status === "passed" ? 0 : best.total - now + 1, others: others.slice(0, 4), score, text });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * 0.216.0 (the user, 12/2, of Jared McCain a block from his season best: "rotation players like jared mccain can get an nba
 * [live] alert when he passes the block mark. one, he's buzzy … and two he is at 21 games now but his record was with 67
 * games. minutes played may also be a factor"): the rows NBA Live watches tonight (tonight.json `seasonBest`). A "near" row
 * of a player whose team plays tonight, who is in the rotation (SBEST.mpg minutes a game this season) or a name
 * (prominence SBEST.star), in SBEST.share of that season's games or fewer, and within one big game of passing it
 * (SBEST.reach). No floor on the size of the total: five blocks counts. SBEST's numbers are Claude's.
 */
export const SBEST = { mpg: 15, star: 0.6, share: 0.6, reach: { pts: 45, reb: 20, ast: 15, stl: 6, blk: 6, fg3m: 9 } };
export function seasonBestWatch(rows, { teams = null, stars = {} } = {}) {
  return (rows || []).filter((r) => r.status === "near" && (!teams || teams.has(r.team)) && ((r.mpg ?? 0) >= SBEST.mpg || (stars[r.name] ?? 0) >= SBEST.star)
    && r.games + 1 <= SBEST.share * r.best.g && r.need <= (SBEST.reach[r.stat] ?? 0))
    .map((r) => ({ id: String(r.id), name: r.name, team: r.team, stat: r.stat, label: r.label, now: r.now, need: r.need, games: r.games, best: r.best }));
}

/**
 * For tonight: every "near" row (it moves each game), and a pass only on the first night after it (the user doesn't want
 * a line repeated night after night without movement; the page keeps them all).
 */
export function seasonTotalLines(args) {
  const rows = seasonTotals(args);
  const out = [];
  for (const r of rows) {
    const last = args.pg[r.id][args.pg[r.id].length - 1]?.d;
    if (r.status === "passed" && r.passedOn !== last) continue;
    // The briefing takes the ones about a real season (20+ games, as the season-vs-career lines use) of some size for the
    // stat (a quarter of a regular's season or more); the rest stay on the Records page, ranked below.
    if (r.best.g < 20 || r.best.total < 0.25 * SCALE[r.stat]) continue;
    out.push({ kind: "season", team: r.team, player: r.name, id: r.id, key: `seasontotal|${r.id}|${r.stat}`, text: r.text,
      score: r.score, ...(r.status === "near" ? { tonight: true } : {}) });
  }
  return out;
}
