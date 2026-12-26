/**
 * Career feat boards and live streaks (0.142; pure, no imports: bundled into docs/bridge/cc-bridge.js as FEAT_RULES by
 * tools/bundle-bridge-rules.mjs, and used by the build for the site's lines). The user, 11/21: "proceed with your
 * suggestions" (combination-feat boards with an active player near the top; live streak cards from the game notes).
 *
 * A board: { label, one (one game: "30-10-5 game"), short, min: { stat: n }, max?: { stat: n }, td?: true, since?,
 * rows: [{ name, id?, now, live?, atLeast? }] }. Its counts are Basketball-Reference's career game-finder results as the
 * user sent them (all of NBA history, regular season) plus the qualifying games in our box scores since; or (since:
 * "1993-94", 0.142.1) our own box scores, where a count marked atLeast may be short and is never passed, tied or placed. A card only when a game moves a player on the board: passing or tying a
 * name, or adding to a record he holds. A board with a ceiling (single-digit points) can be undone by more scoring, so
 * it is said only late, "as it stands", like the rare lines.
 *
 * A streak: { tests: ["dd" | "td" | "start" | { k, min }], n } for a player, or a team streak (see teamStake).
 */
export const FEAT_STEP = { pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 };   // how close counts as "on the verge"
export const FEAT_WORD = { pts: ["point", "points"], reb: ["rebound", "rebounds"], ast: ["assist", "assists"], fg3m: ["three", "threes"], stl: ["steal", "steals"], blk: ["block", "blocks"] };
const say = (k, n) => `${n} ${FEAT_WORD[k] ? FEAT_WORD[k][n === 1 ? 0 : 1] : k}`;
export const featOrd = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const isTd = (l) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(l[k]) || 0) >= 10).length >= 3;
const isDd = (l) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(l[k]) || 0) >= 10).length >= 2;

/** Does a line meet the board? */
export function qualifies(board, l) {
  for (const k in board.min || {}) if ((Number(l[k]) || 0) < board.min[k]) return false;
  for (const k in board.max || {}) if ((Number(l[k]) || 0) > board.max[k]) return false;
  return !board.td || isTd(l);
}

/** What a line still lacks: [[stat, more]], or null when it can't get there (a ceiling already passed). A triple-double
 *  board's missing third stat is the nearest of the others. */
export function shortOf(board, l) {
  for (const k in board.max || {}) if ((Number(l[k]) || 0) > board.max[k]) return null;
  const out = [];
  for (const k in board.min || {}) { const m = board.min[k] - (Number(l[k]) || 0); if (m > 0) out.push([k, m]); }
  if (board.td && !isTd(Object.assign({}, l, Object.fromEntries(out.map(([k, m]) => [k, (Number(l[k]) || 0) + m]))))) {
    const t = Object.assign({}, l); for (const [k, m] of out) t[k] = (Number(t[k]) || 0) + m;
    const tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, 10 - (Number(t[k]) || 0)]).filter((x) => x[1] > 0).sort((a, b) => a[1] - b[1]);
    const have = 5 - tens.length;
    for (const x of tens.slice(0, Math.max(0, 3 - have))) out.push(x);
  }
  return out;
}

/** Where a count puts a player on a board (others only): his place, who he passes going from `before` to `after`, who he
 *  ties, the leader. Rows are { name, now }. */
// A count marked atLeast is taken to be up to this much short (the archive misses about 13% of games in its worst seasons,
// and these feats come once in dozens of games): a lead or a place is said only when that couldn't change it.
export const LEAD_SLACK = 2;
export function standing(rows, me, before, after) {
  const others = rows.filter((r) => r.name !== me);
  // A count marked atLeast (games missing from our box scores) may be higher: never passed or tied, and if it is at or
  // below his, his place isn't known.
  const sure = others.filter((r) => !r.atLeast), unsure = others.filter((r) => r.atLeast);
  const place = 1 + others.filter((r) => r.now > after).length;
  const placeKnown = !unsure.some((r) => r.now <= after && r.now + LEAD_SLACK >= after);
  const passed = sure.filter((r) => r.now >= before && r.now < after).sort((a, b) => b.now - a.now);
  const tied = sure.filter((r) => r.now === after);
  const top = others.reduce((a, r) => (!a || r.now > a.now ? r : a), null);
  const next = others.filter((r) => r.now > after).sort((a, b) => a.now - b.now)[0] || null;
  const clear = (n) => !unsure.some((r) => r.now + LEAD_SLACK >= n);
  return { place, placeKnown, passed, tied, top, next, leading: place === 1 && !tied.length && clear(after), wasLeading: !!top && before > top.now && clear(before) };
}

const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
// Two names said; past that, "Larry Bird, Jason Kidd and three others".
const names = (L) => (L.length === 1 ? L[0].name : L.length === 2 ? `${L[0].name} and ${L[1].name}`
  : L.length === 3 ? `${L[0].name}, ${L[1].name} and ${L[2].name}` : `${L[0].name}, ${L[1].name} and ${WORDS[L.length - 2] || L.length - 2} others`);

/** What a qualifying game does: null unless it moves him (passes or ties a name, or adds to a record he holds). */
export function featMove(board, me, before) {
  const after = before + 1, s = standing(board.rows || [], me, before, after);
  if (!s.passed.length && !s.tied.length && !s.wasLeading) return null;
  // A board from our own box scores says "since 1993-94"; Basketball-Reference's boards are all of NBA history.
  const where = board.since ? `since ${board.since}` : "all-time", rec = board.since ? `the most since ${board.since}` : "the NBA record";
  const at = (p) => (p === 1 ? rec : s.placeKnown ? `${featOrd(p)} ${where}` : null);
  const nth = featOrd(after);
  let what;
  if (s.wasLeading) what = `adding to ${board.since ? `his lead since ${board.since}` : "his NBA record"}${s.top ? ` (${s.top.name} is next with ${s.top.now}${s.top.atLeast ? " or more" : ""})` : ""}`;
  else if (s.leading) what = `passing ${names(s.passed)} (${s.passed[0].now}) for ${rec}`;
  else if (s.tied.length && !s.passed.length) what = `tying ${names(s.tied)}${at(s.place) ? ` for ${at(s.place)}` : ""}`;
  else what = `passing ${names(s.passed)} (${s.passed[0].now})${s.tied.length ? `, level with ${names(s.tied)}` : ""}${at(s.place) ? ` for ${s.tied.length ? "a share of " : ""}${at(s.place)}` : ""}`;
  return { after, place: s.placeKnown ? s.place : null, record: s.place === 1 && s.placeKnown, passed: s.passed.map((r) => r.name), tied: s.tied.map((r) => r.name), top: s.top,
    what, text: `his ${nth} ${board.one || board.label}, ${what}`, s };
}

/** The pre-game line for a board player: what his next qualifying game would do, or null. */
export function featNext(board, row) {
  const m = featMove(board, row.name, row.now);
  return m ? { ...m, line: `${row.name}: his next ${board.one || board.label} would be his ${featOrd(m.after)}, ${m.what}` } : null;
}

/** Live: a hit (qualifies now and moves him) or a warning (one stat short by a step or less, and getting there would move
 *  him). `before` is his count entering tonight. -> { hit } | { warn: { k, more } } | null */
export function featLive(board, me, before, l) {
  if (qualifies(board, l)) { const m = featMove(board, me, before); return m ? { hit: m } : null; }
  const s = shortOf(board, l);
  if (!s || s.length !== 1 || s[0][1] > (FEAT_STEP[s[0][0]] || 0)) return null;
  if (board.max) return null;                         // a ceiling: only said once it stands
  const m = featMove(board, me, before);
  return m ? { warn: { k: s[0][0], more: s[0][1], now: Number(l[s[0][0]]) || 0, move: m } } : null;
}
// bridge v105 (the user's rule, in NBA Live's note of 12/21: no "N to go" on any card, in any wording): tonight's number and
// what the game would be, not the difference. Was "3 points from his 157th 30-10-5 game, tying Old Guard for 2nd all-time".
export const featWarnText = (board, w) => (w.now != null ? `at ${say(w.k, w.now)}: ${w.move.text}` : `${say(w.k, w.more)} from ${w.move.text}`);

// ---- streaks ----
/** Does a line meet a streak's tests? */
export function streakMet(tests, l) {
  return (tests || []).every((x) => (x === "dd" ? isDd(l) : x === "td" ? isTd(l) : x === "start" ? !!l.starter : (Number(l[x.k]) || 0) >= x.min));
}
/** What a line still lacks for a streak's tests (stat tests only): [[stat, more]]. */
export function streakShort(tests, l) {
  const out = [];
  for (const x of tests || []) {
    if (x && x.k) { const m = x.min - (Number(l[x.k]) || 0); if (m > 0) out.push([x.k, m]); }
    else if (x === "dd" || x === "td") {
      const need = x === "dd" ? 2 : 3, tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, 10 - (Number(l[k]) || 0)]).sort((a, b) => a[1] - b[1]);
      for (const t of tens.slice(0, need)) if (t[1] > 0) out.push(t);
    }
  }
  return out;
}
export const shortText = (L) => L.map(([k, m]) => say(k, m)).join(" and ");
/**
 * bridge v105 (NBA Live's note of 12/21, JJ's go: "drop the 'N short of' part and show tonight's numbers and what the streak
 * needs instead"): tonight's numbers in the stats a streak still needs, for the STREAK IN DANGER card. A stat test: that
 * stat. A double-double or triple-double: his two or three highest of points, rebounds, assists, steals and blocks.
 * -> [[stat, tonight's number]]; nowText words them ("12 points and 7 rebounds").
 */
export function streakNow(tests, l) {
  const out = [], seen = new Set(), add = (k) => { if (!seen.has(k)) { seen.add(k); out.push([k, Number(l[k]) || 0]); } };
  for (const x of tests || []) {
    if (x && x.k) { if ((Number(l[x.k]) || 0) < x.min) add(x.k); }
    else if (x === "dd" || x === "td") {
      const tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, Number(l[k]) || 0]).sort((a, b) => b[1] - a[1]);
      if (tens.filter((t) => t[1] >= 10).length < (x === "dd" ? 2 : 3)) for (const t of tens.slice(0, x === "dd" ? 2 : 3)) add(t[0]);
    }
  }
  return out;
}
export const nowText = (L) => L.map(([k, v]) => say(k, v)).join(" and ");

// ---- 0.370.125, bridge v120 (the user's decision of 12/24, in NBA Live's note: "the Command Center owns streak cards.
// NBA Live will remove its own once yours cover them"; his "Your picks are good" to the figure of the words): what NBA
// Live's own streak card carried and ours lacked. The season split and the record words are NBA Live's, as its chat
// sent them 12/24. ----
/** "last 4 of 2025-26 + 28 this season": a run's games by season, tonight's game added to this season's.
 *  seasons: [["2025-26", 4], ["2026-27", 27]], oldest first, the last one this season's; "" for a run of one season. */
export function splitText(seasons, plus = 1) {
  if (!Array.isArray(seasons) || seasons.length < 2) return "";
  const last = seasons.length - 1;
  // more than three seasons (Kevin Durant's 10+ points run crosses seven) is said as one count before this season
  if (seasons.length > 3) return `${seasons.slice(0, last).reduce((t, x) => t + x[1], 0)} from ${seasons[0][0]} through ${seasons[last - 1][0]} + ${seasons[last][1] + plus} this season`;
  return seasons.map(([s, n], i) => (i === last ? `${n + plus} this season` : i === 0 ? `last ${n} of ${s}` : `${n} in ${s}`)).join(" + ");
}
const yearsOf = (x) => { const a = String(x.start || "").slice(0, 4), b = String(x.end || "").slice(0, 4); return x.when ? ` (${x.when})` : a ? ` (${a}${b && b !== a ? "-" + b.slice(2) : ""})` : ""; };
/** A run of n1 against a mark of its own (20-5-5: 20, Luka Dončić, 2019, the longest since 1976; all-time 29, Oscar
 *  Robertson). From three games off: { title: "" | "RECORD TIED SINCE 1976" | "RECORD SINCE 1976", sub } or null. */
export function markWords(mark, n1) {
  if (!mark || !(mark.n > 0) || mark.n - n1 > 3) return null;
  const who = `${mark.n} · ${mark.name}${yearsOf(mark)}`, since = mark.since ? ` since ${mark.since}` : "";
  const all = mark.all ? ` · all-time ${mark.all.n}, ${mark.all.name}${yearsOf(mark.all)}` : "";
  if (n1 > mark.n) return { title: `RECORD${since.toUpperCase()}`, sub: `breaks ${who}${all}` };
  if (n1 === mark.n) return { title: `RECORD TIED${since.toUpperCase()}`, sub: `ties ${who}${all}` };
  return { title: "", sub: `record${since ? since + ":" : ""} ${who}${all}` };
}
/** Where a run of n1 stands against the top of an all-time list of runs, in NBA Live's record words.
 *  list: the other runs [{ name, n, start, end }]; was: its length before tonight. -> { title, sub } or null. */
export function listWords(list, n1, was) {
  const top = (list || []).slice().sort((a, b) => b.n - a.n)[0];
  if (!top || top.n - n1 > 3) return null;
  const who = `${top.n} · ${top.name}${yearsOf(top)}`;
  if (n1 > top.n) return { title: "RECORD", sub: was > top.n ? `extends his record · next best ${top.n}, ${top.name}${yearsOf(top)}` : `breaks ${who}` };
  if (n1 === top.n) return { title: "RECORD TIED", sub: `ties ${who}` };
  return { title: "", sub: `record ${who}` };
}
/** The back of a list-run card: the ten longest with him at tonight's length, and his own row when it is lower.
 *  -> [{ rank, n, name, years, me? }] */
export function listRows(list, name, n1, top = 10) {
  const L = (list || []).map((x) => ({ n: x.n, name: x.name, years: yearsOf(x).trim() })).concat([{ n: n1, name, years: "", me: true }])
    .sort((a, b) => b.n - a.n || (a.me ? -1 : b.me ? 1 : 0));
  const i = L.findIndex((r) => r.me), out = L.slice(0, top);
  if (i >= top) out.push(L[i]);
  return out.map((r) => ({ ...r, rank: L.filter((x) => x.n > r.n).length + 1 }));
}

// ---- 0.166.0: a player's runs, weighed by how rare their length is (the bars are worked out by the build:
// src/records/streakbars.js; a run: { tests, label, n, bar }) ----
/** How often a run past its bar is worth an "extended" card: every game where the bar is low (the feat is rare), every
 *  5th game for a middling bar, every 25th where runs are long (10+ points). Reaching the bar is always one. */
export const runStep = (bar) => (bar <= 12 ? 1 : bar < 40 ? 5 : 25);
// 0.168.0: a run marked everyGame (the league's longest active run of 10+ or 20+ points) is a mark every game.
export const runMark = (run, n1) => n1 >= run.bar && (n1 === run.bar || !!run.everyGame || n1 % runStep(run.bar) === 0);
/**
 * What, if anything, to say about one player's runs with tonight's line: one thing, the run furthest past its bar.
 *   fin: the game is over; late: the last minutes of a live game
 *   -> { kind: "ends" | "danger" | "extended", run, n1, short?, also: [run] } or null
 * "ends" and "danger" are for a run already at its bar that tonight's line doesn't meet; "extended" for a run that
 * reaches its bar or a round mark past it tonight. A run under its bar says nothing.
 */
export function runCard(runs, l, { fin = false, late = false, quiet = false } = {}) {
  const R = (runs || []).filter((r) => r && r.bar > 0 && Number.isFinite(r.bar)), far = (a, b) => b.n / b.bar - a.n / a.bar;
  const unmet = R.filter((r) => r.n >= r.bar && !streakMet(r.tests, l)).sort(far);
  // quiet (0.168.0; the user, 11/26, with "25+ points in 13 straight games" beside NBA Live's own "7 straight 30-point
  // games": "why two alerts?"): NBA Live already has a streak card up for him tonight, so an every-game "extended" card
  // of ours is not added to it. A round mark of a long run and the league leader's card are rare enough to keep.
  const marks = R.filter((r) => streakMet(r.tests, l) && runMark(r, r.n + 1) && (!quiet || r.everyGame || runStep(r.bar) > 1)).sort(far);
  if (fin && unmet.length) return { kind: "ends", run: unmet[0], n1: unmet[0].n, also: unmet.slice(1) };
  if (!fin && late && unmet.length) return { kind: "danger", run: unmet[0], n1: unmet[0].n + 1, short: streakShort(unmet[0].tests, l), now: streakNow(unmet[0].tests, l), also: unmet.slice(1) };
  if (marks.length) return { kind: "extended", run: marks[0], n1: marks[0].n + 1, also: marks.slice(1) };
  return null;
}
/** Does another card tell a run, any run, of games for this player? (v97, NBA Live's rerun of 12/18, 12/19: its PERSONAL RUN
 *  card, "Jayson Tatum (BOS) scored the team's last 9 consecutive pts", kept Tatum's 35+ card off all night, and ON FIRE,
 *  "Luka Doncic streak ended at 5 consecutive makes", took Luka's 21-game card down: "Neither is a run of games, so it may be
 *  worth counting only those.") A run inside one game (points, makes, shots, free throws, possessions) is not one. */
export function saysAnyRun(text, name) {
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), t = flat(text);
  const last = flat(name).replace(/\s+(?:jr\.?|sr\.?|ii|iii|iv)$/, "").split(" ").pop();
  if (!last || !t.includes(last)) return false;
  const inGame = /\b(?:straight|consecutive)\s+(?:[a-z0-9+-]+\s+){0,2}?(?:pts|points|makes|made|shots|field goals|free throws|fts|baskets|buckets|threes|3s|3-pointers|possessions|minutes|stops|trips)\b|\bmakes? in a row\b|\bpoints? in a row\b|\bshots? in a row\b|\bfree throws? in a row\b/;
  const games = /\b(?:straight|consecutive)\s+(?:[a-z0-9+-]+\s+){0,3}?(?:games?|starts|contests|outings|nights|double-doubles|triple-doubles|seasons)\b|\bgames? in a row\b|\b\d+-game\b|\b(?:straight|consecutive)\s+\d+-point games\b/;
  return games.test(t) && !(inGame.test(t) && !/\bgames?\b/.test(t));
}
/** Does another card's text already tell this run for this player ("21 straight double-doubles")? NBA Live has its own
 *  streak cards; where it has said a run, the bridge doesn't say it again. */
export function saysRun(text, name, tests) {
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), t = flat(text);
  const last = flat(name).replace(/\s+(?:jr\.?|sr\.?|ii|iii|iv)$/, "").split(" ").pop();
  if (!last || !t.includes(last) || !/\bstraight\b|\bconsecutive\b|\bin a row\b/.test(t)) return false;
  const WORD = { pts: "(?:points?|pts|-point)", reb: "(?:rebounds?|reb)", ast: "(?:assists?|ast)", stl: "(?:steals?|stl)", blk: "(?:blocks?|blk)", fg3m: "(?:threes?|3-?pointers?|3pm|3s)" };
  return (tests || []).every((x) => x === "dd" ? /double-double/.test(t) : x === "td" ? /triple-double/.test(t)
    : x && x.k && WORD[x.k] ? (x.min === 1 ? new RegExp(WORD[x.k]).test(t) : new RegExp("\\b" + x.min + "\\+?[ -]?" + WORD[x.k]).test(t)) : false);
}

/** A team streak at stake tonight? kind winVs (wins vs one opponent, home games only if home), ptsVs (points vs one
 *  opponent), winHolding (wins when holding the opponent to `max` or fewer). -> { atStake, met, ended, inDanger } */
export function teamStake(t, g) {
  const us = Number(g.us) || 0, them = Number(g.them) || 0;
  if ((t.kind === "winVs" || t.kind === "ptsVs") && (g.opp !== t.opp || (t.home && !g.home))) return { atStake: false };
  if (t.kind === "ptsVs") return { atStake: true, met: us >= t.min, ended: g.final && us < t.min, inDanger: !g.final && g.late && us < t.min };
  if (t.kind === "winVs") return { atStake: true, met: g.final && us > them, ended: g.final && us < them, inDanger: !g.final && g.late && us <= them };
  if (t.kind === "winHolding") {
    if (them > t.max) return { atStake: false, off: true };
    return { atStake: true, met: g.final && us > them, ended: g.final && us < them, inDanger: !g.final && g.late && us <= them };
  }
  return { atStake: false };
}
