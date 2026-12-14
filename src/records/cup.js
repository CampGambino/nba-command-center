/**
 * NBA Cup career leaderboards kept current: the Cup media guide's all-time leaders (2023-2025 Cups,
 * src/data/nba-cup-<season>.json) plus this season's Cup games, picked out of the box scores by the
 * guide's Group Play schedule (date + teams). Knockout games (quarterfinals Dec. 4-5, semifinals Dec. 8-9)
 * aren't on the schedule yet: a game on those dates between two teams is counted as a Cup game, and on those
 * dates tonight's games are Cup games (0.256.0).
 * The Championship (Dec. 11) is outside the regular season and never in the box-score files: since 0.332.3 the build
 * reads it by itself (src/records/cupfinal.js) and passes each finalist's game here as `finalGames` (the user, 12/14/26:
 * "Keep counting it").
 *
 *   cupRecords({ cup, teamFiles, tonight, today }) -> { items (kind "cup"), boards, cupGames, tonight: [games] }
 */
import { currentRecords } from "./guide.js";

export function cupGameKeys(cup) {
  return new Set((cup.group || []).map((g) => `${g.d}|${g.away}|${g.home}`));
}

/** Only the Cup games in each team file. */
export function cupOnly(teamFiles, cup, finalGames = null) {
  const keys = cupGameKeys(cup);
  const ko = new Set([...(cup.knockout?.quarterfinals || []), ...(cup.knockout?.semifinals || [])]);
  const out = {};
  for (const [tri, f] of Object.entries(teamFiles || {})) {
    const games = (f.games || []).filter((g) => keys.has(g.home || g.dh ? `${g.d}|${g.opp}|${tri}` : `${g.d}|${tri}|${g.opp}`) || ko.has(g.d));   // 0.145.0: dh at a neutral site
    out[tri] = { ...f, games: finalGames?.[tri] && !games.some((g) => g.id === finalGames[tri].id) ? [...games, finalGames[tri]].sort((a, b) => a.d.localeCompare(b.d)) : games };
  }
  return out;
}

/** Knockout rounds a team can still play counting from a date's round: quarterfinal 3 (QF, SF, Championship), semifinal 2, Championship 1. */
export function koRoundsFrom(cup, d) {
  const k = cup?.knockout || {};
  return (k.quarterfinals || []).includes(d) ? 3 : (k.semifinals || []).includes(d) ? 2 : d && d === k.championship ? 1 : 0;
}

export function cupRecords({ cup, teamFiles, tonight = [], today = null, finalTonight = [], finalGames = null }) {
  const keys = cupGameKeys(cup);
  // 0.256.0: a game on a knockout date is a Cup game (only Cup games are played then). Until now only the Group
  // Play schedule counted, so the quarterfinals of 12/4-12/5 had no Cup marks and NBA Live checked no Cup lists.
  const todayKo = koRoundsFrom(cup, today);
  // 0.259.0: each with its round (group, qf, sf, final), so NBA Live's bridge can say which Cup record a game sets; the
  // Championship comes from the slate's Cup final (it is outside the regular season, so not in `tonight`)
  const RND = { 3: "qf", 2: "sf", 1: "final" };
  const cupTonight = [...(tonight || []).filter((g) => keys.has(`${today}|${g.away}|${g.home}`) || todayKo > 0).map((g) => ({ ...g, round: todayKo ? RND[todayKo] : "group" })),
    ...(finalTonight || []).map((g) => ({ ...g, round: "final" }))];
  const files = cupOnly(teamFiles, cup, finalGames);
  // Cup games left for each team: its remaining Group Play games, plus the knockout rounds it can still reach
  // (tonight's knockout teams from tonight's round; a team that won its last knockout game, the rounds after it).
  const left = {};
  for (const g of cup.group || []) if (!today || g.d >= today) for (const t of [g.away, g.home]) left[t] = (left[t] || 0) + 1;
  if (todayKo) for (const g of cupTonight) for (const t of [g.away, g.home]) left[t] = Math.max(left[t] || 0, todayKo);
  for (const [tri, f] of Object.entries(files)) {
    const ko = (f.games || []).filter((g) => koRoundsFrom(cup, g.d) && g.pf != null && g.pa != null && (!today || g.d < today));
    const last = ko[ko.length - 1];
    if (last && last.pf > last.pa) left[tri] = Math.max(left[tri] || 0, koRoundsFrom(cup, last.d) - 1);
  }
  const guide = { alltime: cup.leaders || {}, active: {}, extra: {}, watch: [], targets: [], rounds: [], coaches: {}, franchises: [], teamRecords: {} };
  const r = currentRecords({ guide, teamFiles: files, today, tonight: cupTonight, where: "in NBA Cup history", record: "the NBA Cup record", rounds: false, kind: "cup", horizon: 4 });
  // Only what can still happen in this season's Cup games.
  // Counting stats only (passing someone in games played isn't news), and only what his Cup games left can reach.
  const items = r.items.filter((i) => i.kind === "cup" && !["gp", "min"].includes(i.stat) && (left[i.team] || 0) >= i.gamesAway)
    .map((i) => ({ ...i, cupGamesLeft: left[i.team] || 0, horizonGames: left[i.team] || 0 }));
  const played = (cup.group || []).filter((g) => today && g.d < today).length;
  // All-time Cup standings (the guide's 2023-2025, knockout and Championships included) plus this season's Cup games.
  const standings = Object.entries(cup.standings || {}).map(([team, s]) => {
    const G = files[team]?.games?.filter((g) => g.pf != null && g.pa != null) || [];
    const add = (base, games) => [base[0] + games.filter((g) => g.pf > g.pa).length, base[1] + games.filter((g) => g.pf < g.pa).length];
    return { team, overall: add(s.overall, G), home: add(s.home, G.filter((g) => g.home)), road: add(s.road, G.filter((g) => !g.home && !g.n)), season: add([0, 0], G), cupGamesLeft: left[team] || 0 };
  }).sort((a, b) => b.overall[0] / Math.max(1, b.overall[0] + b.overall[1]) - a.overall[0] / Math.max(1, a.overall[0] + a.overall[1]) || b.overall[0] - a.overall[0]);
  return { items, boards: r.boards, problems: r.problems, cupGamesPlayed: played, tonight: cupTonight, standings };
}
