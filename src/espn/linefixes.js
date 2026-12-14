/**
 * ESPN season lines that are wrong, corrected where ESPN's career page is read (0.332.2).
 *
 * ESPN's career page can carry a past season's line that is one or two off from the NBA's count, and its career
 * total then stays off for good (Myles Turner's blocks: 173 in 2016-17, where NBA.com and Basketball Reference
 * have 172). `src/data/espn-season-line-fixes.json` holds the lines `tools/season-line-check.mjs` settled for
 * NBA.com's number: each was checked game by game (ESPN's own games, ESPN's own plays, or an outside box score).
 *
 * The rule is NBA Live's own (its note of 12/10/26, `docs/NBA-LIVE.md`): a correction applies only while ESPN
 * still shows the wrong number for that season. If ESPN mends its line the fix stands down by itself.
 * The user, 12/14/26: "you can fix the corrected season lines if they are correct".
 */

/** The fixes for one athlete: [{ espnId, season, stat, espn, right, teamId? }]. */
export const fixesFor = (fixes, athleteId) => (fixes || []).filter((f) => String(f.espnId) === String(athleteId));

/**
 * data: readCareer's { rows: [{ season, teamId, team, stats }], career, warnings }.
 * Returns a copy with each standing fix applied to the season's row and to the career line, and `fixed`:
 * [{ season, stat, from, to, applied, why? }]. Nothing is changed in `data` itself.
 *
 * A season split between teams has one row a team: the fix names the team's row (`teamId`); without one the
 * season's last row takes it (the fixes on file with a game are from the last days of a season, or one-team seasons).
 */
export function applySeasonLineFixes(data, athleteId, fixes) {
  const mine = fixesFor(fixes, athleteId);
  if (!data || !mine.length || !Array.isArray(data.rows)) return data;
  const rows = data.rows.map((r) => ({ ...r, stats: { ...r.stats } }));
  const career = data.career ? { ...data.career } : data.career;
  const fixed = [];
  for (const f of mine) {
    const season = rows.filter((r) => r.season === f.season);
    const sum = season.every((r) => r.stats[f.stat] != null) ? season.reduce((a, r) => a + r.stats[f.stat], 0) : null;
    if (!season.length || sum == null) { fixed.push({ season: f.season, stat: f.stat, from: f.espn, to: f.right, applied: false, why: "ESPN has no such line" }); continue; }
    if (sum !== f.espn) { fixed.push({ season: f.season, stat: f.stat, from: f.espn, to: f.right, applied: false, why: sum === f.right ? "ESPN now has the right number" : `ESPN now says ${sum}` }); continue; }
    const row = (f.teamId && season.find((r) => String(r.teamId) === String(f.teamId))) || season[season.length - 1];
    const d = f.right - f.espn;
    row.stats[f.stat] += d;
    if (career && career[f.stat] != null) career[f.stat] += d;
    fixed.push({ season: f.season, stat: f.stat, from: f.espn, to: f.right, applied: true });
  }
  return { ...data, rows, career, fixed };
}
