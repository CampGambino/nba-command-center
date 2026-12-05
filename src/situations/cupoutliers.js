/**
 * NBA Cup nights: players and teams far from their usual selves in Cup games (0.250.0; the user, 12/5: "I can't find the
 * nba cup vs season stats in the game flow page. It would be nice to see which players perform much better or worse in
 * either in case any of the few games upcoming have an outlier. Also, the team angle you suggested works.")
 *
 * The comparison is Records → NBA Cup's "Cup games vs the rest of the season" (src/records/cupform.js, records.json
 * cup.vsSeason; it left the Game Flow page in 0.57.0): his Cup games against every other game he played, the gap divided by
 * his spread over √(Cup games) (z). Lines only on a night with Cup games, for the teams playing one:
 *   "Christian Braun: 21.3 points a game in his 4 Cup games, 11.6 in his other 15 (z +4.2)"
 *   "DAL: 4-1 in Cup games (+6.6 a game), 8-9 in its others (−2.9)"
 * A Cup night: a Group Play game on the guide's schedule, or any game on a knockout date (only Cup games are played then).
 */
export const CUP_OUT = { minCup: 3, minBase: 8, z: 2.5, gap: { pts: 5, reb: 3, ast: 3, fg3m: 1.5 }, perTeam: 2, teamGap: 8, teamMin: 4 };
const WORD = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "threes" };
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, ".0");
const sgn = (x) => (x >= 0 ? "+" : "−") + f1(Math.abs(x));

/** Tonight's Cup games: [{ away, home }] of the slate that are Cup games. cup: the Cup guide file (group, knockout). */
export function cupGamesTonight(slate, cup, today) {
  const keys = new Set((cup?.group || []).map((g) => `${g.d}|${g.away}|${g.home}`));
  const ko = new Set([...(cup?.knockout?.quarterfinals || []), ...(cup?.knockout?.semifinals || []), cup?.knockout?.championship].filter(Boolean));
  return (slate || []).filter((g) => keys.has(`${today}|${g.away}|${g.home}`) || ko.has(today));
}

export function cupOutlierLines({ vsSeason, games = [] }) {
  const out = [];
  if (!vsSeason || !games.length) return out;
  const teams = new Set(games.flatMap((g) => [g.away, g.home]));
  const per = {};
  const players = (vsSeason.players || []).filter((p) => teams.has(p.tri) && p.cupGp >= CUP_OUT.minCup && p.baseGp >= CUP_OUT.minBase)
    .map((p) => {
      const best = Object.keys(WORD).filter((k) => p.z?.[k] != null && Math.abs(p.z[k]) >= CUP_OUT.z && Math.abs(p.gap?.[k] ?? 0) >= CUP_OUT.gap[k])
        .sort((a, b) => Math.abs(p.z[b]) - Math.abs(p.z[a]))[0];
      return best ? { p, k: best, z: p.z[best] } : null;
    }).filter(Boolean).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  for (const { p, k, z } of players) {
    if ((per[p.tri] = (per[p.tri] || 0) + 1) > CUP_OUT.perTeam) continue;
    out.push({ kind: "cup", team: p.tri, player: p.name, key: `cupform|${p.id}|${k}`,
      text: `${p.name}: ${f1(p.cup[k])} ${WORD[k]} a game in his ${p.cupGp} Cup games, ${f1(p.base[k])} in his other ${p.baseGp} (z ${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(1)})`,
      score: Math.round((3.0 + Math.min(0.6, (Math.abs(z) - CUP_OUT.z) * 0.2)) * 100) / 100 });
  }
  for (const t of vsSeason.teams || []) {
    if (!teams.has(t.tri) || (t.cup?.n || 0) < CUP_OUT.teamMin || Math.abs(t.gap || 0) < CUP_OUT.teamGap) continue;
    out.push({ kind: "cup", team: t.tri, key: `cupform|team|${t.tri}`,
      text: `${t.tri}: ${t.cup.w}-${t.cup.l} in Cup games (${sgn(t.cup.mg)} a game), ${t.rest.w}-${t.rest.l} in its others (${sgn(t.rest.mg)})`,
      score: Math.round((2.9 + Math.min(0.5, (Math.abs(t.gap) - CUP_OUT.teamGap) / 20)) * 100) / 100 });
  }
  return out;
}
