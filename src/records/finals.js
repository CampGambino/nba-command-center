/**
 * The NBA Finals tables (0.284.0): what can be counted from the year-by-year results and from box scores, and how a
 * new Finals is added to the lists of the NBA's Finals Guide by the guide's own rules.
 *
 * The user, 12/7: "We are looking for baseline of playin playoff game 7 and finals stats prior to last season. Then we
 * need to find all the stats from last season." The baseline is src/data/nba-finals-guide-2026.json (the guide as
 * printed, through the 2025 Finals; tools/postseason/parse-finals.py); tools/postseason/build-finals.mjs adds 2026.
 * Pure: no I/O.
 */

/** A name as it is matched across the guide, ESPN and the NBA Guide: no accents, periods or apostrophes. */
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'.]/g, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/ (jr|sr|ii|iii|iv)$/, "");

const FRANCHISE = { Boston: "Boston Celtics", "L.A. Lakers": "Los Angeles Lakers", Minneapolis: "Los Angeles Lakers", "Golden State": "Golden State Warriors", "San Francisco": "Golden State Warriors",
  Syracuse: "Philadelphia 76ers", "San Antonio": "San Antonio Spurs", Detroit: "Detroit Pistons", "Fort Wayne": "Detroit Pistons", Miami: "Miami Heat", "New York": "New York Knicks",
  Houston: "Houston Rockets", Cleveland: "Cleveland Cavaliers", Milwaukee: "Milwaukee Bucks", Seattle: "Oklahoma City Thunder", "Oklahoma City": "Oklahoma City Thunder", "St. Louis": "Atlanta Hawks",
  Portland: "Portland Trail Blazers", Rochester: "Sacramento Kings", Dallas: "Dallas Mavericks", Denver: "Denver Nuggets", Toronto: "Toronto Raptors", Phoenix: "Phoenix Suns",
  "New Jersey": "Brooklyn Nets", Utah: "Utah Jazz", Orlando: "Orlando Magic", Indiana: "Indiana Pacers" };
/**
 * The franchise a Finals team belongs to, as the all-time standings name it. Four cities need the year: Philadelphia
 * was the Warriors' through 1956 and the 76ers' after; Chicago's 1947 team was the Stags; Washington's 1949 team was
 * the Capitols; Baltimore's 1948 team was the first Bullets, a franchise that folded (the 1971 Bullets are the Wizards).
 */
export function franchiseOf(team, year) {
  const t = String(team).replace(/^LA /, "L.A. ").replace(/^Ft\. /, "Fort ");
  if (t === "Philadelphia") return year <= 1956 ? "Golden State Warriors" : "Philadelphia 76ers";
  if (t === "Chicago") return year <= 1950 ? "Chicago Stags" : "Chicago Bulls";
  if (t === "Washington") return year <= 1951 ? "Washington Capitols" : "Washington Wizards";
  if (t === "Baltimore") return year <= 1954 ? "Baltimore Bullets" : "Washington Wizards";
  return FRANCHISE[t] || null;
}
export const INACTIVE = ["Baltimore Bullets", "Chicago Stags", "Washington Capitols"];

/** ".778", "1.000", ".000": a percentage as the guides print it. */
export const pct = (w, l) => { const p = w + l ? w / (w + l) : 0; return p === 1 ? "1.000" : p.toFixed(3).replace(/^0/, ""); };

/** How many Finals went four, five, six and seven games. */
export const byLength = (results) => { const o = {}; for (const r of results) { const n = r.games[0] + r.games[1]; o[n] = (o[n] || 0) + 1; } return o; };

/** Series and games won and lost by franchise, from the year-by-year results. */
export function seriesCount(results) {
  const o = {};
  const at = (f) => (o[f] ??= { series: [0, 0], games: [0, 0] });
  for (const r of results) {
    const w = at(franchiseOf(r.winner.team, r.year)), l = at(franchiseOf(r.loser.team, r.year));
    w.series[0]++; l.series[1]++;
    w.games[0] += r.games[0]; w.games[1] += r.games[1]; l.games[0] += r.games[1]; l.games[1] += r.games[0];
  }
  return o;
}

/** Every head coach's Finals games won and lost, from the year-by-year results. */
export function coachCount(results) {
  const o = {};
  for (const r of results) for (const [side, w, l] of [[r.winner, r.games[0], r.games[1]], [r.loser, r.games[1], r.games[0]]]) {
    const c = (o[norm(side.coach)] ??= { name: side.coach, w: 0, l: 0, series: 0, titles: 0 });
    c.w += w; c.l += l; c.series++; if (side === r.winner) c.titles++;
  }
  return Object.values(o);
}
/**
 * The guide's three coach lists: ten rows each; the percentage list needs `minGames` games. Equal numbers are in
 * order of the last name, as both NBA books print them (Cunningham before Hannum at .500; Kerr, Popovich, Spoelstra at 34 games).
 */
export function coachLists(results, { rows = 10, minGames = 15 } = {}) {
  const last = (c) => norm(c.name).split(" ").slice(1).join(" ") || norm(c.name);
  const C = coachCount(results).map((c) => ({ ...c, games: c.w + c.l, pct: pct(c.w, c.l) }));
  const top = (list, n) => [...list].sort((a, b) => n(b) - n(a) || last(a).localeCompare(last(b))).slice(0, rows);
  return { victories: top(C, (c) => c.w), pct: top(C.filter((c) => c.games >= minGames), (c) => Number(c.pct)), games: top(C, (c) => c.games) };
}

/**
 * ESPN's list of Finals games is used with care (found 12/8/26 by laying it against the guide):
 *   - before its box scores begin (the 1994 Finals) the two teams of a game can be on the wrong sides. The guide's
 *     result and its own rows show it in 1977 (ESPN's rows make it Philadelphia 4, Portland 2: Portland won 4-2),
 *     1990 (Portland 92 "at" Detroit 90 on 6/14, which makes Detroit 3-2: Detroit won 4-1), 1986 (6/5, where the guide
 *     has Olajuwon and Reid playing "vs. Boston") and 1987 (6/14, Magic Johnson "vs. Boston"). So from those years
 *     only the dates and the number of games are used, never who was at home;
 *   - 6/11/1995 has a second row for Game 3 with Miami as the home team (id 150611014): not a game, dropped;
 *   - ESPN has no record of Games 1-4 of the 2001 Finals, and no box score for Game 4 of 1995.
 */
export const ESPN_FINALS = { boxesFrom: 1994, drop: ["150611014"], wrongSides: ["1977", "1986", "1987", "1990"], missing: ["2001 Finals, Games 1-4 (June 6, 8, 10 and 13)"], noBox: ["1995 Finals, Game 4 (June 14)"] };
export const mendEspn = (games) => games.filter((g) => !ESPN_FINALS.drop.includes(String(g.id)));
/** Is ESPN's team the guide's team of that Finals? ("L.A. Lakers" is ESPN's "Los Angeles Lakers".) */
export const sameTeam = (espnName, guideTeam) => norm(espnName).startsWith(norm(guideTeam.replace(/^L\.?A\.? /, "Los Angeles ")));

/**
 * A single-game list with a new Finals added: every new line at or above the list's last value goes in (the list keeps
 * the guide's cut; it is never cut to a round number again). Among equal values the guide's all-players lists run
 * oldest first and its rookie and debut lists newest first (`newestFirst`); a new game goes where that order puts it.
 * -> { rows, added }
 */
export function addToGameList(rows, lines, stat, { newestFirst = false } = {}) {
  if (!rows.length) return { rows, added: [] };
  const cut = rows[rows.length - 1][stat];
  const added = lines.filter((x) => x[stat] >= cut).map((x) => ({ ...x, new: true })).sort((a, b) => (newestFirst ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  const all = newestFirst ? [...added, ...rows] : [...rows, ...added];
  const out = all.map((r, i) => [r, i]).sort((a, b) => b[0][stat] - a[0][stat] || a[1] - b[1]).map((x) => x[0]);
  return { rows: out, added };
}

/**
 * A career list ("most" or an average) with new totals: `key` is the list's own number. A player on the list takes his
 * new number (`was` keeps the old one); a player at or above the last value joins; a row printed as "N tied" is left
 * as it is and named in `tiedRows` when a new total lands on its value. The list is not cut back to ten.
 */
export function addToCareerList(rows, totals, { key, name = "name", min = () => true, digits = null } = {}) {
  const val = (r) => r[key];
  const cut = Math.min(...rows.filter((r) => r[name]).map(val));
  const out = rows.map((r) => ({ ...r })), changed = [], joined = [], tiedRows = [];
  for (const t of totals) {
    if (!min(t)) continue;
    const v = digits == null ? t[key] : Number(t[key].toFixed(digits));
    const at = out.find((r) => r[name] && norm(r[name]) === norm(t[name]));
    if (at) { if (val(at) !== v) { at.was = val(at); Object.assign(at, t, { [key]: v }); changed.push(at); } continue; }
    const tie = out.find((r) => r.tied && val(r) === v);
    if (tie) { tiedRows.push({ name: t[name], value: v }); continue; }
    if (v >= cut) { const row = { ...t, [key]: v, new: true }; out.push(row); joined.push(row); }
  }
  out.sort((a, b) => val(b) - val(a));
  return { rows: out, changed, joined, tiedRows };
}
