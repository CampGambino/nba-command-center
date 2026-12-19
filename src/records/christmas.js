/**
 * Christmas Day (the user, 12/19/26: "I added a new pdf … It holds all Christmas Day game records. We'll need to read it and
 * save the relevant data to use to compare for games played on Christmas. Games played that day are also regular games so the
 * usual trackers and alerts will work but also need alerts for Christmas Day games highs and record and what not").
 *
 * The book is src/data/christmas-guide-2026.json (the NBA's 2026 Christmas Day Media Guide, through Christmas 2025). A current
 * player's Christmas career line is not the guide's: it is counted here from his career logs (every regular-season game of
 * every current player's career, src/data/player-logs-career.json.gz), which the tests hold equal to every current player the
 * guide names.
 */
export const XMAS = "12-25";
export const XMAS_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm"];
export const isChristmas = (date) => typeof date === "string" && date.slice(5, 10) === XMAS;

/** career: { columns, players: { espnId: [row] } } -> { espnId: { g, w, l, pts, …, best: { stat: [value, date] }, games: [[date, opp, home, result, …stats]] } } */
export function christmasCareers(career) {
  const col = Object.fromEntries(career.columns.map((c, i) => [c, i])), out = {};
  for (const [id, rows] of Object.entries(career.players || {})) {
    for (const r of rows) {
      if (!isChristmas(r[col.date])) continue;
      const t = out[id] || (out[id] = { g: 0, w: 0, l: 0, best: {}, games: [], ...Object.fromEntries(XMAS_STATS.map((s) => [s, 0])) });
      t.g++; r[col.result] === "W" ? t.w++ : t.l++;
      for (const s of XMAS_STATS) {
        const v = Number(r[col[s]]) || 0;
        t[s] += v;
        if (!t.best[s] || v > t.best[s][0]) t.best[s] = [v, r[col.date]];
      }
      t.games.push([r[col.date], r[col.opp], r[col.home], r[col.result], ...XMAS_STATS.map((s) => Number(r[col[s]]) || 0)]);
    }
  }
  return out;
}

/** The guide's stat keys are the site's, bar threes: the guide's "3pm" is the logs' "fg3m". */
export const GUIDE_KEY = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", "3pm": "fg3m", fgm: "fgm", ftm: "ftm" };
