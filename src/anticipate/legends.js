/**
 * Whose name in a comparison makes a line land (0.212.0). The user, 12/1: "name recognition, stat, outlier, and comparison to
 * league average/other teams/other players/past performance are responsible for importance"; 12/2, of the 1976-77 box scores
 * ("tied with Michael Jordan and Bernard King" scored the same as "tied with Dajuan Wagner"): "go for all the fixes that makes
 * sense". Pure: no I/O.
 *
 * A legend (the rule is mine): an MVP or a Finals MVP (the NBA Guide's award lists, src/data/nba-history-<season>.json), or a
 * player in the all-time top 20 in points or top 10 in rebounds or assists (src/data/nba-career-scorers-<season>.json,
 * career-leaders-<date>.json), or a name in src/data/legends-also.json (the user's to add to). About 70 names.
 *
 *   legendSet({ history, scorers, leaders, also }) -> Map(plain name -> the name as written)
 *   legendIn(line, legends) -> the first legend a line is measured against, or null
 *
 * A line counts when a legend other than its own player is named in a comparison: after "ties", "passes", "past", "since",
 * "joins", "behind", in a list after "most:", "next:", "longest:" and the like, or anywhere inside parentheses (where the
 * detectors put who else did it: "(with LeBron James and Devin Booker)", "(Kevin Durant '13-14)"). Only kinds that compare:
 * a legend playing tonight, out, or on the floor with someone is not a comparison (LEGEND_KINDS). Nor is a place on this
 * season's list or among active runs ("the longest active run in the league (next: James Harden, 7)").
 */
export const LEGEND = { points: 20, rebounds: 10, assists: 10 };
export const LEGEND_KINDS = new Set(["unique", "era", "record", "milestone", "feat", "club", "pstreak", "streak", "history", "rookie", "recpace", "title", "awards", "count", "monthp", "month", "board", "pace", "team", "context"]);
export const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").toLowerCase().trim();
export function legendSet({ history = null, scorers = null, leaders = null, also = [] } = {}) {
  const out = new Map(), add = (n) => { if (n && !out.has(plain(n))) out.set(plain(n), n); };
  for (const k of ["NBA Most Valuable Player", "NBA Finals Most Valuable Player"]) for (const r of history?.awards?.[k] || []) add(r.player);
  for (const r of [...(scorers || [])].sort((a, b) => (b.pts || 0) - (a.pts || 0)).slice(0, LEGEND.points)) add(r.name);
  for (const [k, n] of [["reb", LEGEND.rebounds], ["ast", LEGEND.assists]]) for (const r of (leaders?.lists?.[k] || []).slice(0, n)) add(r[0]);
  for (const n of also || []) add(n);
  return out;
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CUE = "(?:ties|tied with|tying|passes|passed|passing|past|since|joins|joined|joining|behind|trails|surpass\\w*|most:|next:|longest:|youngest:|oldest:|fastest:|fewest:|best:|last:|was:|only)";
export function legendIn(l, legends) {
  if (!l?.text || !legends?.size || !LEGEND_KINDS.has(l.kind)) return null;
  const t = plain(l.text), me = plain(l.player);
  for (const [k, name] of legends) {
    if (k === me || !t.includes(k)) continue;
    const n = esc(k);
    // a place on this season's list, or among active runs ("this season's longest is 51 (Stephen Curry)"), is not his history
    if (new RegExp(`(?:this season|active run|active streak)[\\s\\S]{0,200}?${n}`).test(t)) continue;
    if (new RegExp(`${CUE}[^.;]{0,80}?${n}`).test(t) || new RegExp(`\\([^()]*${n}[^()]*\\)`).test(t)) return name;
  }
  return null;
}
