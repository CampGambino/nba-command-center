/**
 * Who a player is, for rules that turn on it (0.219.0; the user, 12/2, 7:55 PM).
 *
 *   whoTable({ pg, seasons, names, nameKey, season, logs, careers }) -> { [name]: [seasons in the league, career games, ...stats outside his mold] }
 *
 * Career games (0.220.0; the user, 12/2, 9:55 PM: "if they played only 5 games rookie season, you penalize the player who
 * gets it in year two. it might be a games issue instead of a years in season issue"): his games through last season in
 * the box-score archive (history76 `careers`, players of 2022-23 on) plus this season's; null when he isn't in it and has
 * earlier seasons (a round number then falls back to seasons).
 *
 * Seasons in the league: his seasons in the NBA Guide's year by year (src/data/nba-career-seasons-<season>.json) before this
 * one, plus this one. "Can't cut a player because it's [his] second year. Figure a way to scale player year with number of
 * stat and stat": tonight.js noteCut sets a round number against PACE x seasons.
 *
 * Outside his mold ("You have player box scores and previous season stats. Check against that for not fitting the mold"):
 * a stat he is producing this season well above anything he has done before. Per game (pts, reb, ast, stl, blk, fg3m):
 * MOLD.ratio times his best earlier season of MOLD.games games or more, and at least MOLD.floor. Shooting (fgPct, fg3Pct,
 * ftPct): MOLD.pct points (6; 8 for free throws) above his career mark before this season, with MOLD.att attempts now and MOLD.attBefore before.
 * A rookie has no earlier season and so no mold to be outside of. MOLD's numbers are Claude's.
 */
export const MOLD = { games: 20, nowGames: 8, ratio: 1.6, floor: { pts: 10, reb: 5, ast: 3, stl: 1, blk: 0.8, fg3m: 1.5 }, pct: { fgPct: 6, fg3Pct: 6, ftPct: 8 },
  att: { fgPct: 150, fg3Pct: 60, ftPct: 60 }, attBefore: { fgPct: 300, fg3Pct: 100, ftPct: 80 } };
const loose = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(?:jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const seasonOf = (d) => (d >= "2020-07-01" && d <= "2020-10-31" ? 2019 : +d.slice(5, 7) >= 8 ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const SHOT = { fgPct: ["fgm", "fga"], fg3Pct: ["fg3m", "fg3a"], ftPct: ["ftm", "fta"] };

/** logs: the past game logs by player id ({ columns, players: { id: [[date, …]] } }), for the seasons of a player whose name the Guide spells another way. */
export function whoTable({ pg, seasons, names = {}, nameKey = (n) => n, season, logs = null, careers = null }) {
  const K = Object.fromEntries((seasons?.keys || []).map((k, i) => [k, i])), out = {};
  if (K.season == null || K.g == null) return out;
  const byName = new Map(Object.entries(seasons?.players || {}).map(([n, rows]) => [nameKey(n), rows])), byLoose = new Map(Object.entries(seasons?.players || {}).map(([n, rows]) => [loose(n), rows]));
  const di = Math.max(0, (logs?.columns || []).indexOf("date")), start = season ? +String(season).slice(0, 4) : null;
  const logYears = (id) => { const S = new Set(); for (const r of logs?.players?.[id] || []) { const s = seasonOf(String(r[di])); if (start == null || s < start) S.add(s); } return S.size; };
  for (const [id, gs0] of Object.entries(pg || {})) {
    const name = names[id]; if (!name) continue;
    const past = (byName.get(nameKey(name)) || byLoose.get(loose(name)) || []).filter((r) => (!season || r[K.season] < season) && r[K.g] > 0);
    const gs = gs0.filter((g) => g.min > 0 || g.cameo), mold = [];
    if (past.length && gs.length >= MOLD.nowGames) {
      for (const [k, floor] of Object.entries(MOLD.floor)) {
        if (K[k] == null) continue;
        const now = gs.reduce((a, g) => a + (g[k] || 0), 0) / gs.length;
        const full = past.filter((r) => r[K.g] >= MOLD.games); if (!full.length) continue;
        const best = Math.max(...full.map((r) => (r[K[k]] || 0) / r[K.g]));
        if (now >= floor && now >= MOLD.ratio * best) mold.push(k);
      }
      for (const [k, [m, a]] of Object.entries(SHOT)) {
        if (K[m] == null || K[a] == null) continue;
        const nm = gs.reduce((x, g) => x + (g[m] || 0), 0), na = gs.reduce((x, g) => x + (g[a] || 0), 0);
        const pm = past.reduce((x, r) => x + (r[K[m]] || 0), 0), pa = past.reduce((x, r) => x + (r[K[a]] || 0), 0);
        if (na >= MOLD.att[k] && pa >= MOLD.attBefore[k] && (100 * nm) / na >= (100 * pm) / pa + MOLD.pct[k]) mold.push(k);
      }
    }
    const years = Math.max(past.length, logYears(id)) + 1, before = careers?.[id]?.g;
    out[name] = [years, before != null ? before + gs.length : years === 1 ? gs.length : null, ...mold];
  }
  return out;
}
