/**
 * This season's NBA Cup Championship, read for the Cup's own books only (0.332.5).
 *
 * The title game counts in no regular-season record, so it never reaches the results store (0.111: the reader gives it
 * its own season type and src/situations/results.js drops its date). The Cup tab and the Cup's career lists took this
 * season's Cup games from that store, so from 12/11/26 the quarterfinals and semifinals were there and the Championship
 * was not: no Boston 1-0 or San Antonio 0-2 in the standings, no line of the game in the Championship records or totals.
 * The user, 12/14/26: "were the cup standings updated? I don't see the 2026 championship records". His rulings stand:
 * "the finals dont count for any nba record books, but we still track it" (12/5) and, of the Cup's career lists,
 * "Keep counting it" (12/14).
 *
 * The row built here is handed to the Cup's tables alone. It is never written to the results store or a team file.
 */
import { CUP_FINAL } from "../espn/parse.js";

const PTS = 0;   // a player's box line `s` starts with points (PLAYER_BOX_KEYS)

/**
 * game: one of readScoreboard's games. detail: espn.detail's data ({ final, players: { id: { side, starter, min, s, name } } }).
 * -> { row: { id, d, h, a, hs, as, n?, cupFinal: true, pl }, names } or { row: null, why }.
 */
export function cupFinalRowFrom(game, detail) {
  if (!game || game.seasonType !== CUP_FINAL) return { row: null, why: "no Championship on that date" };
  if (!game.final || game.homeScore == null || game.awayScore == null || !game.homeTri || !game.awayTri) return { row: null, why: "the Championship is not final yet" };
  const players = detail?.players;
  if (!detail?.final || !players || !Object.keys(players).length) return { row: null, why: "the Championship's box score has no player lines" };
  const pl = {}, names = {}, sum = { home: 0, away: 0 };
  for (const [id, x] of Object.entries(players)) {
    pl[id] = [x.side === "home" ? 0 : 1, x.starter ? 1 : 0, x.min, ...x.s];
    if (x.name) names[id] = x.name;
    sum[x.side === "home" ? "home" : "away"] += x.s?.[PTS] || 0;
  }
  if (sum.home !== game.homeScore || sum.away !== game.awayScore) return { row: null, why: `the Championship's player lines add to ${sum.home}-${sum.away}, the final was ${game.homeScore}-${game.awayScore}` };
  return { row: { id: game.id, d: game.date, h: game.homeTri, a: game.awayTri, hs: game.homeScore, as: game.awayScore, ...(game.neutral ? { n: 1 } : {}), cupFinal: true, pl }, names };
}

/** Reads the title game of `date` (the Cup file's knockout.championship). Never throws. */
export async function readCupFinal(espn, date) {
  try {
    const sb = await espn.scoreboard(date);
    if (!sb.ok) return { row: null, why: sb.error || "ESPN's scoreboard was not read" };
    const game = (sb.data.games || []).find((g) => g.date === date && g.seasonType === CUP_FINAL);
    if (!game) return { row: null, why: "no Championship on that date" };
    if (!game.final) return { row: null, why: "the Championship is not final yet" };
    const d = await espn.detail(game.id);
    if (!d.ok) return { row: null, why: d.error || "the Championship's box score was not read" };
    return cupFinalRowFrom(game, d.data);
  } catch (e) { return { row: null, why: e.message }; }
}

/** The row as each team's game entry, in the team files' shape (scripts/situations.js `perTeam`), for the Cup's career lists. */
export function cupFinalTeamGames(row) {
  if (!row?.pl) return {};
  const out = {};
  for (const [side, tri] of [[0, row.h], [1, row.a]]) {
    const pl = Object.fromEntries(Object.entries(row.pl).filter(([, v]) => v[0] === side).map(([id, v]) => [id, v.slice(1)]));
    out[tri] = { id: row.id, d: row.d, opp: side === 0 ? row.a : row.h, home: side === 0 && !row.n, pf: side === 0 ? row.hs : row.as, pa: side === 0 ? row.as : row.hs, pl, cupFinal: 1, ...(row.n ? { n: 1, ...(side === 0 ? { dh: 1 } : {}) } : {}) };
  }
  return out;
}
