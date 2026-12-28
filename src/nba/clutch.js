/**
 * NBA.com's clutch table as the Clutch page's minutes and plus-minus (0.370.154; pure, no imports).
 *
 * The user, 12/28/26, 4:57 AM, after every player's clutch line was laid against NBA.com's (claude/clutch-national-check-
 * 2026-12-28.md: points equal for 388 of 391, plus-minus different for 154, minutes about 2.3% under): "Is nba.com clutch
 * stats the standard?"; told it is the number that gets quoted and offered "plus-minus and minutes from NBA.com: one more
 * request in the nightly pull", 4:58 AM: "Ok. That works".
 *
 * The nightly pull (tools/fetch-rotations.mjs) asks stats.nba.com leaguedashplayerclutch once: the last five minutes of
 * the 4th quarter or overtime, ahead or behind by five or fewer, totals, through the latest day before today in New York
 * (DateTo, so the table is whole days and the build knows which). Kept as history/nbacom/<season>/clutch.json:
 * { asOf, season, through, cols: CLUTCH_COLS, players: [[...]] }.
 *
 * The build (scripts/situations.js) gives a player NBA.com's minutes and plus-minus through that day plus our own count of
 * his games since, so a late build is not a day behind and a failed pull only makes "since" longer. Points, shots and every
 * other count stay ours (ESPN's plays). A player is matched by name, one of that name on each side, and only when
 * NBA.com's points through that day are within PTS_SLACK of ours: otherwise his line stays ours.
 */
export const CLUTCH_COLS = ["id", "name", "team", "gp", "min", "pm", "pts"];
export const PTS_SLACK = 2;   // points apart at which the two rows are not taken as the same count (Claude's; the three that differ on 12/28 differ by 1)
const F = { id: "PLAYER_ID", name: "PLAYER_NAME", team: "TEAM_ABBREVIATION", gp: "GP", min: "MIN", pm: "PLUS_MINUS", pts: "PTS" };

/** The request's query: season "2026-27", through "2026-12-27" (sent as 12/27/2026). */
export function clutchQuery(season, through = "") {
  const [y, m, d] = String(through).split("-"), dateTo = y && m && d ? `${m}/${d}/${y}` : "";
  return new URLSearchParams({ AheadBehind: "Ahead or Behind", ClutchTime: "Last 5 Minutes", College: "", Conference: "", Country: "", DateFrom: "", DateTo: dateTo, Division: "", DraftPick: "", DraftYear: "",
    GameScope: "", GameSegment: "", Height: "", LastNGames: "0", LeagueID: "00", Location: "", MeasureType: "Base", Month: "0", OpponentTeamID: "0", Outcome: "", PORound: "0", PaceAdjust: "N", PerMode: "Totals",
    Period: "0", PlayerExperience: "", PlayerPosition: "", PlusMinus: "N", PointDiff: "5", Rank: "N", Season: season, SeasonSegment: "", SeasonType: "Regular Season", ShotClockRange: "", StarterBench: "", TeamID: "0",
    VsConference: "", VsDivision: "", Weight: "" }).toString();
}

/** NBA.com's rows (objects by header) -> the file, or null when the answer is not a whole table. */
export function clutchTable(rows, { season, through, asOf = new Date().toISOString() }) {
  if (!Array.isArray(rows) || rows.length < 100 || !CLUTCH_COLS.every((c) => F[c] in rows[0])) return null;
  return { asOf, season, through, cols: CLUTCH_COLS, players: rows.map((r) => CLUTCH_COLS.map((c) => (c === "id" ? String(r[F[c]]) : c === "min" ? Math.round(r[F[c]] * 100) / 100 : r[F[c]]))) };
}

const key = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");

/**
 * own: clutchPlayerTotals over every game; late: the same over the games after file.through.
 * -> { players, nba: { through, asOf, taken, kept } | null }. A taken line has NBA.com's min and pm (plus ours since),
 * sec to match, `own: [our min, our pm]`, and the unsure mark only for unsure games since.
 */
export function mergeNbaClutch(own, late, file, { season, through }) {
  if (!file || file.season !== season || !file.through || file.through > through || !Array.isArray(file.players) || !Array.isArray(file.cols)) return { players: own, nba: null };
  const I = Object.fromEntries(file.cols.map((c, i) => [c, i]));
  if (!["name", "min", "pm", "pts"].every((c) => c in I)) return { players: own, nba: null };
  const one = (L, name) => { const m = new Map(); for (const x of L) { const k = key(name(x)); m.set(k, m.has(k) ? null : x); } return m; };
  const N = one(file.players, (r) => r[I.name]), O = one(own, (p) => p.name), L = new Map((late || []).map((p) => [p.id, p]));
  let taken = 0, kept = 0;
  const players = own.map((p) => {
    const k = key(p.name), r = N.get(k), l = L.get(p.id);
    if (!r || O.get(k) !== p || Math.abs(r[I.pts] - (p.pts - (l?.pts || 0))) > PTS_SLACK) { kept++; return p; }
    taken++;
    const { unsureGames: _was, ...rest } = p, min = Math.round((r[I.min] + (l?.min || 0)) * 100) / 100;
    return { ...rest, ...(l?.unsureGames ? { unsureGames: l.unsureGames } : {}), sec: Math.round(min * 600) / 10, min, pm: r[I.pm] + (l?.pm || 0), own: [p.min, p.pm] };
  });
  return { players, nba: { through: file.through, asOf: file.asOf, taken, kept } };
}
