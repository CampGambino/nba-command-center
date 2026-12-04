/**
 * Each team's games before the main back-fill, as far back as they can be trusted (0.86).
 *
 * The user, 11/17, on lines ending "since at least 2016-17": "I think these can be more accurate now that the full
 * season game-by-game records are mostly known."
 *
 * Three sources reach behind 2016-17 (the third from 0.228.0):
 *   older   ESPN's regular-season results, 1993-94 to 2015-16 (src/data/nba-results-older.json.gz), all teams
 *   guide   every game the team media guides list, by season or against each opponent
 *           (src/data/guide-games-2026-27.json.gz): four guides in 0.86, twenty-two in 0.87
 *   nba     NBA.com's regular-season results, 1973-74 to 1992-93 (src/data/nba-results-1973-93.json.gz), all teams.
 *           It takes the five teams with no guide list (Detroit, Houston, New York, Oklahoma City, San Antonio) and the
 *           league-wide counts from 1993-94 back to 1973-74. For those twenty seasons it is tried FIRST, before a guide's
 *           list. Measured 12/3: all 18,777 of its results that have a box score on file match it, with the players'
 *           points adding up to both scores; the guides' lists for the same seasons have 90 games on a date NBA.com has
 *           no such game (59 of them in the Cavaliers' list, which was read from page images) and 177 with another
 *           score. Of all 30 teams' six marks, one changed: Cleveland's 148-80 over Miami moved from 1/21/92 to the day
 *           it was played, 12/17/91.
 *
 * A season is used only if its wins and losses equal the franchise's record (src/data/nba-team-seasons-2026-27.json),
 * from either source, ESPN first. A team's games then start at the earliest season from which every season since is
 * right: one bad season (ESPN's 1999-00, the Bucks' missing 1969-70) is where "since at least" has to stop.
 *
 *   deepSeqs({ older, guide, official }) -> { seq: { TRI: [{ d, pf, pa, opp, h }] }, from: { TRI: "2000-01" },
 *                                             whole: { TRI: true|false }, league: "2000-01" }
 * `whole`: the games reach the franchise's first season, so "in franchise history" can be said.
 * `league`: the season from which every team is covered (or did not exist yet): the window for league-wide counts.
 */
import { seasonOf } from "./streakwatch.js";

const END = "2016-17"; // the main back-fill starts here
// 0.88: where a game was played, from the team's side: true at home, false on the road, null at a third site.
const at = (site) => (site === "H" ? true : site === "A" ? false : null);
const flip = (h) => (h == null ? null : !h);

export function deepSeqs({ older = null, guide = null, official = null, nba = null } = {}) {
  const out = { seq: {}, from: {}, whole: {}, league: END };
  if (!official) return out;
  const nbaBy = {}; // team -> season -> games from NBA.com (regular season only: type 2, or no type)
  for (const [d, h, a, hs, as, type] of nba?.games || []) {
    if (type != null && type !== 2) continue;
    const s = seasonOf(d);
    if (s >= END) continue;
    (((nbaBy[h] ??= {})[s] ??= [])).push({ d, pf: hs, pa: as, opp: a, h: true }); (((nbaBy[a] ??= {})[s] ??= [])).push({ d, pf: as, pa: hs, opp: h, h: false });
  }
  out.nba = {}; // team -> seasons taken from NBA.com
  const cand = {}; // team -> season -> [[games from ESPN], [games from the guide]]
  const put = (t, s, k, g) => ((((cand[t] ??= {})[s] ??= [[], []])[k]).push(g));
  for (const [d, h, a, hs, as] of older?.games || []) {
    const s = seasonOf(d);
    if (s >= END) continue;
    put(h, s, 0, { d, pf: hs, pa: as, opp: a, h: true }); put(a, s, 0, { d, pf: as, pa: hs, opp: h, h: false });
  }
  // A guide's result is settled by its running record; where the printed score says the opposite (a misprint or the
  // two numbers in the other order, a handful of games) the score is turned to agree with the result.
  for (const [t, gs] of Object.entries(guide?.teams || {})) for (const [d, , opp, site, won, pf0, pa0] of gs) {
    const s = seasonOf(d);
    if (s >= END) continue;
    let pf = pf0, pa = pa0;
    if (!!won !== pf > pa) { [pf, pa] = [pa, pf]; if (pf === pa) { if (won) pf++; else pa++; } }
    put(t, s, 1, { d, pf, pa, opp, h: at(site) });
  }
  // A game ESPN lacks may be in one of the four guides' lists (it is the other team's game too). Where a team's ESPN
  // season does not add up on its own, it is tried again with such games added: this mends 1999-00 for the teams
  // whose missing games were against those four.
  const extra = {};
  const have = new Set((older?.games || []).map(([d, h, a]) => `${d}|${[h, a].sort().join("|")}`));
  const first = (older?.games || []).length ? seasonOf(older.games[0][0]) : END;
  for (const [t, gs] of Object.entries(guide?.teams || {})) for (const [d, , opp, site, won, pf0, pa0] of gs) {
    const s = seasonOf(d), k = `${d}|${[t, opp].sort().join("|")}`;
    if (!opp || s < first || s >= END || have.has(k)) continue;
    // A day either side is the same game filed under another time zone's date.
    if (Number.isNaN(Date.parse(d))) continue;          // a misprinted date
    const near = [-1, 1].some((o) => have.has(`${new Date(Date.parse(d) + o * 864e5).toISOString().slice(0, 10)}|${[t, opp].sort().join("|")}`));
    if (near) continue;
    have.add(k);
    let pf = pf0, pa = pa0;
    if (!!won !== pf > pa) { [pf, pa] = [pa, pf]; if (pf === pa) { if (won) pf++; else pa++; } }
    (((extra[t] ??= {})[s] ??= [])).push({ d, pf, pa, opp, h: at(site) }); (((extra[opp] ??= {})[s] ??= [])).push({ d, pf: pa, pa: pf, opp: t, h: flip(at(site)) });
  }
  // 0.87: twenty-two guides now print their games, so most games are listed twice, once by each team. A season that
  // does not add up from one source is built opponent by opponent instead: against each opponent, whichever source
  // lists the most games is used (ESPN, the team's own guide, or that opponent's guide), which mends a game one guide
  // left out or a date it misprinted. Like every other route it only counts if the wins and losses come out to the
  // franchise's record. Teams whose own guide prints no games (New York, Houston, Cleveland, Oklahoma City, Detroit,
  // Toronto) are built this way from their opponents' lists alone, where those cover every opponent.
  const mirror = {}; // team -> season -> opponent -> games, as the opponent's guide lists them
  for (const [t, gs] of Object.entries(guide?.teams || {})) for (const [d, , opp, site, won, pf0, pa0] of gs) {
    const s = seasonOf(d);
    if (!opp || s >= END) continue;
    let pf = pf0, pa = pa0;
    if (!!won !== pf > pa) { [pf, pa] = [pa, pf]; if (pf === pa) { if (won) pf++; else pa++; } }
    ((((mirror[opp] ??= {})[s] ??= {})[t] ??= [])).push({ d, pf: pa, pa: pf, opp: t, h: flip(at(site)) });
  }
  const byOpp = (gs) => { const o = {}; for (const g of gs) (o[g.opp ?? ""] ??= []).push(g); return o; };
  // `most`: against each opponent, the source listing the most games. Otherwise the first source in `order` that lists
  // any (which drops a game one guide filed against the wrong opponent).
  const merged = (t, s, order, most) => {
    const [espn = [], own = []] = cand[t]?.[s] || [];
    const src = { espn: byOpp(espn), own: byOpp(own), other: mirror[t]?.[s] || {} };
    const out = [];
    for (const o of new Set(order.flatMap((k) => Object.keys(src[k])))) {
      if (o === "") { out.push(...(src.own[""] || [])); continue; } // a franchise that no longer exists: only the team's own guide has it
      let best = [];
      for (const k of order) if ((src[k][o] || []).length > best.length && (most || !best.length)) best = src[k][o];
      out.push(...best);
    }
    return out;
  };
  out.mended = {}; // team -> seasons that only add up when built opponent by opponent
  for (const [t, rows] of Object.entries(official)) {
    const record = Object.fromEntries(rows.map(([s, w, l]) => [s, [w, l]]));
    const seasons = rows.map((r) => r[0]).filter((s) => s < END).sort().reverse(); // newest first
    const good = [];
    const fits = (gs, s) => gs.length && gs.filter((g) => g.pf > g.pa).length === record[s][0] && gs.filter((g) => g.pf < g.pa).length === record[s][1] && gs.length === record[s][0] + record[s][1];
    for (const s of seasons) {
      const [espn = [], own = []] = cand[t]?.[s] || [];
      const fromNba = fits(nbaBy[t]?.[s] || [], s);
      let pick = fromNba ? nbaBy[t][s] : [espn, own, extra[t]?.[s] ? [...espn, ...extra[t][s]] : []].find((gs) => fits(gs, s));
      if (fromNba) (out.nba[t] ??= []).push(s);
      if (!pick) {
        const orders = [["espn", "own", "other"], ["espn", "other", "own"], ["own", "other", "espn"], ["other", "own", "espn"]];
        pick = [...orders.map((o) => [o, true]), ...orders.map((o) => [o, false])].map(([o, most]) => merged(t, s, o, most)).find((gs) => fits(gs, s));
        if (pick) (out.mended[t] ??= []).push(s);
      }
      if (!pick) break;
      good.push([s, pick]);
    }
    if (!good.length) { out.from[t] = END; out.whole[t] = rows.every((r) => r[0] >= END); continue; }
    out.seq[t] = good.reverse().flatMap(([, gs]) => [...gs].sort((x, y) => x.d.localeCompare(y.d)));
    out.from[t] = good[0][0];
    out.whole[t] = good[0][0] === rows[0][0];
  }
  // League-wide counts need every team that existed: the latest start among teams whose history is not whole.
  const cut = Object.keys(out.from).filter((t) => !out.whole[t]).map((t) => out.from[t]).sort().pop();
  out.league = cut || Object.values(out.from).sort()[0] || END;
  return out;
}
