/**
 * Tonight's slate for the situations step (0.370.58; the 12/21 audit's finding 3).
 *
 * scripts/situations.js took the slate from ESPN's scoreboard and, when that read failed, went on with no games at
 * all: the build ended as a success with matchups.json empty and about 120 of the page's lines gone (forced in a local
 * build 12/21: 976 ranked lines to 859), and nothing said. The first step of the build (scripts/tonight.js) has
 * already read the same slate into the Watch List, so that is the second source; with neither, the step stops and the
 * last published files stay.
 *
 * slateFor({ sb, watch, today }) -> { games, from, why }
 *   games  [{ id, away, home, start }] (tricodes), or null when there is no slate to go on
 *   from   "scoreboard" | "watch" | null
 *   why    for "watch" and null: what was wrong with the scoreboard, in words
 */
const fromWatch = (watch) => (watch.games || []).filter((g) => g && g.id != null && g.awayTri && g.homeTri).map((g) => ({ id: String(g.id), away: g.awayTri, home: g.homeTri, start: g.start ?? null }));

export function slateFor({ sb, watch, today }) {
  const listed = watch && watch.today === today && Array.isArray(watch.games) ? fromWatch(watch) : null;
  if (sb && sb.ok) {
    const games = (sb.data?.games || []).filter((g) => g.date === today && g.seasonType === 2).map((g) => ({ id: g.id, away: g.awayTri, home: g.homeTri, start: g.start }));
    // an answer with no games on a day the Watch List has some is a bad answer, not a day off
    if (!games.length && listed && listed.length) return { games: listed, from: "watch", why: `ESPN's scoreboard answered with no games for ${today}` };
    return { games, from: "scoreboard", why: null };
  }
  const why = `ESPN's scoreboard could not be read (${String(sb?.error || "no answer").replace(/^ESPN scoreboard-[\d-]+: /, "")})`;
  if (listed) return { games: listed, from: "watch", why };
  return { games: null, from: null, why: `${why}, and the Watch List on file is for ${watch?.today || "no day"}, not ${today}` };
}
