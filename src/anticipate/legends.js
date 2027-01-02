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
const NOT_SON = "(?!\\s+(?:jr|sr|ii|iii|iv)\\b)";
export function legendIn(l, legends) {
  if (!l?.text || !legends?.size || !LEGEND_KINDS.has(l.kind)) return null;
  const t = plain(l.text), me = plain(l.player);
  for (const [k, name] of legends) {
    if (k === me || !t.includes(k)) continue;
    const n = esc(k);
    // a place on this season's list, or among active runs ("this season's longest is 51 (Stephen Curry)"), is not his history
    if (new RegExp(`(?:this season|active run|active streak)[\\s\\S]{0,200}?${n}`).test(t)) continue;
    // 0.370.169: "Gary Payton II" is not Gary Payton (a son or a namesake playing today is not the name on the all-time list)
    if (new RegExp(`${CUE}[^.;]{0,80}?${n}${NOT_SON}`).test(t) || new RegExp(`\\([^()]*${n}${NOT_SON}[^()]*\\)`).test(t)) return name;
  }
  return null;
}

/**
 * 0.370.169 (the user, 1/2/27: "for the vs. a legend portion, not all legends are equal. a generalization needs to be scaled for
 * the greats down to the players no longer in the league"). Three tiers, each a rule on the files already read (the rules are
 * mine, put to him that night; the names he adds in src/data/legends-also.json win: `greats` for tier 1, `names` for tier 2):
 *   1, the greats: two or more MVPs, or an MVP with two or more Finals MVPs, or the all-time top GREAT.points in points
 *   2: the rest of legendSet (an MVP or a Finals MVP, the top 20 in points, the top 10 in rebounds or assists)
 *   3: a player no longer in the league who is on an all-time list on file (the career scorers, the top 40 of each list in
 *      career-leaders-<date>.json) or was a Defensive Player of the Year
 * A name on none of them adds nothing, as before. What each tier is worth is LEGEND_W in briefing.js.
 *
 *   legendTiers({ history, scorers, leaders, also, greats, active(plainName) }) -> { 1: Map, 2: Map, 3: Map } (plain name -> as written)
 *   legendBest(line, tiers) -> { name, tier } of the highest tier the line is measured against, or null
 */
export const GREAT = { mvps: 2, finals: 2, points: 5 };
export function legendTiers({ history = null, scorers = null, leaders = null, also = [], greats = [], active = () => false } = {}) {
  const base = legendSet({ history, scorers, leaders, also });
  const count = (k) => { const c = new Map(); for (const r of history?.awards?.[k] || []) c.set(plain(r.player), (c.get(plain(r.player)) || 0) + 1); return c; };
  const mvp = count("NBA Most Valuable Player"), fin = count("NBA Finals Most Valuable Player");
  const top = new Set([...(scorers || [])].sort((a, b) => (b.pts || 0) - (a.pts || 0)).slice(0, GREAT.points).map((r) => plain(r.name)));
  const named = new Map((greats || []).filter(Boolean).map((n) => [plain(n), n]));
  const t1 = new Map(named), t2 = new Map(), t3 = new Map();
  for (const [k, name] of base) {
    if (t1.has(k)) continue;
    ((mvp.get(k) || 0) >= GREAT.mvps || (mvp.get(k) && (fin.get(k) || 0) >= GREAT.finals) || top.has(k) ? t1 : t2).set(k, name);
  }
  const add3 = (n) => { const k = plain(n); if (k && !t1.has(k) && !t2.has(k) && !t3.has(k) && !active(k)) t3.set(k, n); };
  for (const r of scorers || []) add3(r.name);
  for (const list of Object.values(leaders?.lists || {})) for (const r of list || []) add3(r[0]);
  for (const r of history?.awards?.["NBA Defensive Player Of The Year"] || []) add3(r.player);
  return { 1: t1, 2: t2, 3: t3 };
}
export function legendBest(l, tiers) {
  for (const tier of [1, 2, 3]) { const name = legendIn(l, tiers?.[tier]); if (name) return { name, tier }; }
  return null;
}
