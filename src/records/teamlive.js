/**
 * Team cards for NBA Live (0.254.0, bridge v65; the user, 12/5: "Instead of teams best or worst, do the worst or best for
 * any team this season: similar to player best this season. Team streaks ending is fine. I prefer a heads up if these are
 * alert cards. Maybe on track display in the last 2:30 if current marks meet the criteria").
 *
 * buildTeamLive({ rows, seq, slate, today, fromOf }) -> docs/data/teamlive.json:
 *   marks:  the NBA's single-game marks this season by any team, both ways, through last night:
 *           { stat: { most: [value, [[team, date, opp], …]], fewest: […] } } (percentages as fractions; 3-point percentage
 *           only in games with 20+ attempts; margin: the biggest win). NBA Live has the all-time team records; nothing
 *           of a team's own season is here.
 *   runs:   for each team on tonight's slate, the runs tonight's game can end: its current winning or losing streak
 *           (5+), its home or road streak (6+: the home team's at home, the road team's on the road), its streak against
 *           tonight's opponent anywhere (6+), and the road team's streak in tonight's building (5+).
 *           [{ team, opp, kind: "all" | "home" | "road" | "vs" | "at", won: true|false, n, from (first game of the run),
 *              last (the last game that went the other way, or null: none in the games on file), atLeast (the run reaches
 *              the first game on file) }]
 * Regular season only; the Cup final and today left out. Pure: no I/O.
 */
const BOX = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];
export const TEAM_MARKS = [
  { k: "pts", most: "points", fewest: "points" },
  { k: "reb", most: "rebounds", fewest: "rebounds" },
  { k: "ast", most: "assists", fewest: "assists" },
  { k: "stl", most: "steals" },
  { k: "blk", most: "blocks" },
  { k: "fg3m", most: "threes", fewest: "threes" },
  { k: "fgm", most: "field goals", fewest: "field goals" },
  { k: "ftm", most: "free throws made" },
  { k: "oreb", most: "offensive rebounds" },
  { k: "tov", most: "turnovers", fewest: "turnovers" },
  { k: "fgPct", most: "field-goal percentage", fewest: "field-goal percentage", pct: ["fgm", "fga"], minA: 1 },
  { k: "fg3Pct", most: "3-point percentage", fewest: "3-point percentage", pct: ["fg3m", "fg3a"], minA: 20 },
  { k: "margin", most: "margin of victory" },
];
export const RUN_MIN = { all: 5, home: 6, road: 6, vs: 6, at: 5 };

/** One team's line in one game: the box stats, points, margin and the two percentages (null below its attempts). */
export function teamLine(box, us, them) {
  const t = { pts: us, margin: us - them };
  BOX.forEach((k, i) => { t[k] = Number(box?.[i]) || 0; });
  t.reb = t.oreb + t.dreb;
  for (const m of TEAM_MARKS) if (m.pct) t[m.k] = t[m.pct[1]] >= m.minA ? t[m.pct[0]] / t[m.pct[1]] : null;
  return t;
}

export function buildTeamLive({ rows = [], seq = {}, slate = [], today = null, fromOf = () => null } = {}) {
  const games = rows.filter((g) => !g.cupFinal && (!today || g.d < today) && g.hs != null && Array.isArray(g.hb) && Array.isArray(g.ab));
  const through = games.reduce((a, g) => (g.d > a ? g.d : a), "") || null;
  const lines = games.flatMap((g) => [{ team: g.h, opp: g.a, d: g.d, ...teamLine(g.hb, g.hs, g.as) }, { team: g.a, opp: g.h, d: g.d, ...teamLine(g.ab, g.as, g.hs) }]);
  const marks = {};
  for (const m of TEAM_MARKS) {
    const vals = lines.filter((l) => l[m.k] != null && (m.k !== "margin" || l.margin > 0));
    const pick = (better) => {
      if (!vals.length) return null;
      const v = vals.reduce((a, l) => (better(l[m.k], a) ? l[m.k] : a), vals[0][m.k]);
      const who = vals.filter((l) => Math.abs(l[m.k] - v) < 1e-9).sort((a, b) => b.d.localeCompare(a.d)).map((l) => [l.team, l.d, l.opp]);
      return [m.pct ? Math.round(v * 1000) / 1000 : v, who];
    };
    marks[m.k] = { most: pick((x, a) => x > a) };
    if (m.fewest) marks[m.k].fewest = pick((x, a) => x < a);
  }
  // runs tonight's games can end
  const runs = [];
  const homeOf = (g) => (g.home != null ? !!g.home : !!g.h);
  for (const s of slate) {
    for (const [team, opp, atHome] of [[s.home, s.away, true], [s.away, s.home, false]]) {
      const G = (seq[team] || []).filter((g) => (!today || g.d < today) && g.pf != null && g.pa != null && g.pf !== g.pa);
      if (!G.length) continue;
      const run = (list, kind) => {
        if (!list.length) return;
        const won = list[list.length - 1].pf > list[list.length - 1].pa;
        let i = list.length - 1;
        while (i >= 0 && (list[i].pf > list[i].pa) === won) i--;
        const n = list.length - 1 - i;
        if (n < RUN_MIN[kind]) return;
        runs.push({ team, opp, kind, won, n, from: list[i + 1].d, last: i >= 0 ? list[i].d : null, atLeast: i < 0, window: fromOf(team) });
      };
      run(G, "all");
      run(G.filter((g) => homeOf(g) === atHome), atHome ? "home" : "road");
      run(G.filter((g) => g.opp === opp), "vs");
      if (!atHome) run(G.filter((g) => g.opp === opp && !homeOf(g)), "at");
    }
  }
  return { v: 1, through, marks, runs };
}
