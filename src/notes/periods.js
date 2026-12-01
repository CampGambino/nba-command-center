/**
 * A notes line about part of a game, checked against that part (0.208.1).
 *
 * The 12/1 notes audit flagged the Bulls' "Buddy Hield totaled seven assists in the first half vs. IND (11/28) … alongside
 * nine points (3-6 3FG), four rebounds and one steal" as numbers not in his box scores: they were read as a whole game (he
 * had 19 points and 8 assists in it). Game Flow's play-by-play for that first half says 9 points, 3-6 from three, 4
 * rebounds and 7 assists: the line is right. A line about a half or a quarter is never checked against the whole game's
 * box; where its game can be found, it is checked against those periods of the play-by-play.
 *
 * Play-by-play counts are used only for a player whose whole-game counts from it equal his box score in every stat the
 * line names (the standing rule: a number rebuilt from play-by-play is used only where it equals the box score). Steals
 * and blocks aren't in the compact play-by-play and aren't checked.
 *
 *   partOfGame(text) -> { unit: "half" | "quarter", periods: [1, 2] | [n] | null, say } | null   (null: "in a quarter", any one)
 *   partSpans(part) -> [[periods]]: the one named, or each half or quarter
 *   periodLine(compact, personId, periods|null) -> { pts, fgm, fga, fg3m, fg3a, ftm, fta, ast, reb, tov }
 *   withoutPart(text) -> the text with "in the first half" and the like taken out, so every number in it is read
 */
const Q = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4 };
const PART = /\b(?:in|during|of|over) (?:the|a|an|his|one|a single) (first|second|third|fourth|1st|2nd|3rd|4th|opening|single)?[- ]?(half|quarter|period|frame)\b|\b(first|second|1st|2nd)-half\b|\b(first|second|third|fourth|1st|2nd|3rd|4th)-quarter\b/i;

export function partOfGame(text) {
  const m = PART.exec(String(text || ""));
  if (!m) return null;
  const which = (m[1] || m[3] || m[4] || "").toLowerCase(), unit = (m[2] || (m[3] ? "half" : "quarter")).toLowerCase();
  const n = which === "opening" ? 1 : Q[which];
  if (unit === "half") return { unit: "half", periods: n === 1 ? [1, 2] : n === 2 ? [3, 4] : null, say: m[0] };
  return { unit: "quarter", periods: n ? [n] : null, say: m[0] };
}
/** The stretches a part can be: the one it names, or (for "in a half", "in a quarter") each of them. */
export const partSpans = (part) => (part.periods ? [part.periods] : part.unit === "half" ? [[1, 2], [3, 4]] : [[1], [2], [3], [4]]);

export const withoutPart = (text) => String(text || "").replace(new RegExp(PART.source, "gi"), "");

export const PBP_STATS = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "ast", "reb", "tov"];

export function periodLine(c, personId, periods = null) {
  const out = Object.fromEntries(PBP_STATS.map((k) => [k, 0]));
  const T = c?.d || [], id = String(personId);
  for (const r of c?.a || []) {
    if (periods && !periods.includes(r[0])) continue;
    const ty = T[r[3]], made = r[6] === 1;
    if (String(r[5]) === id) {
      if (ty === "2pt" || ty === "3pt") { out.fga++; if (ty === "3pt") out.fg3a++; if (made) { out.fgm++; out.pts += ty === "3pt" ? 3 : 2; if (ty === "3pt") out.fg3m++; } }
      else if (ty === "freethrow") { out.fta++; if (made) { out.ftm++; out.pts++; } }
      else if (ty === "rebound") out.reb++;
      else if (ty === "turnover") out.tov++;
    }
    if ((ty === "2pt" || ty === "3pt") && made && r[11] != null && String(r[11]) === id) out.ast++;
  }
  return out;
}
