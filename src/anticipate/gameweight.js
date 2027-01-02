/**
 * What tonight's game itself adds to a line's rank (0.370.169). Pure: no I/O.
 *
 * The user, 1/2/27, of the home page's order: "not all national tv games are created equal as well. a peacock game on a busy
 * night doesn't have the same impact as an ABC/ESPN primetime game. the best matchups are between the teams at the top of the
 * standings or those with individual player rivalries/return games against former teams."
 *
 *   tvWeights(nationalToday)            -> Map("AWAY@HOME" -> { w, why })   one entry for each national game of the day
 *   standingsWeights(games, standings)  -> Map("AWAY@HOME" -> { w, why })   only the games that earn something
 *   returnGames({ pg, names, games })   -> Map("TEAM|plain name" -> { w, from, left, first })
 *
 * Every number here is mine (put to him 1/2/27, his "those 4 sound fine") and his to move.
 *
 * National TV, by network and window (the part was a flat 0.25 for any national game):
 *   ABC (with or without ESPN)                                          TV.top
 *   ESPN, NBC or Prime Video, the only national game in its window      TV.solo
 *   ESPN, NBC or Prime Video with another national game in its window   TV.shared (the old number)
 *   no such network (Peacock alone, NBA TV), or a game that is not on ABC on a day with TV.busy national games or more   TV.low
 * A window: two games tip less than TV.window minutes apart (a 7:30 and a 10:00 are a doubleheader, two windows).
 *
 * The standings: both teams among the league's MATCHUP.top best records, or both among its MATCHUP.next best, each with
 * MATCHUP.minGames games played. A place is by winning percentage, and a tie shares the better place.
 *
 * A return game: a player facing a team he played for earlier this season. His first game against it since he left is worth
 * RETURN.first on his own lines, a later one RETURN.again. Only this season's moves are known here: the game logs on file for
 * earlier seasons carry the opponent and not the player's own team, so a player who changed teams in the summer is not found.
 * A rivalry between two players is a list of the user's, not made here.
 */
export const TV = { top: 0.5, solo: 0.35, shared: 0.25, low: 0.15, window: 120, busy: 3, topNets: ["ABC"], midNets: ["ESPN", "NBC", "Prime Video"] };
export const MATCHUP = { top: 6, next: 10, bothTop: 0.3, bothNext: 0.15, minGames: 15 };
export const RETURN = { first: 0.4, again: 0.15 };

const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").toLowerCase().trim();
export const gameKey = (g) => `${g.away}@${g.home}`;
/** "7:30 PM" -> minutes after midnight, or null */
export const tipMinutes = (t) => { const m = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i.exec(t || ""); return m ? ((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + +m[2] : null; };

export function tvWeights(nationalToday) {
  const nat = (nationalToday || []).filter((g) => g && g.away && g.home && g.status !== "dropped"), out = new Map();
  for (const g of nat) {
    const nets = g.networks || [];
    let w, why;
    if (nets.some((n) => TV.topNets.includes(n))) [w, why] = [TV.top, "ABC"];
    else if (!nets.some((n) => TV.midNets.includes(n))) [w, why] = [TV.low, `${nets.join(", ") || "no network named"} only`];
    else if (nat.length >= TV.busy) [w, why] = [TV.low, `one of ${nat.length} national games that day`];
    else {
      const t = tipMinutes(g.time), shared = t != null && nat.some((o) => o !== g && tipMinutes(o.time) != null && Math.abs(tipMinutes(o.time) - t) < TV.window);
      [w, why] = shared ? [TV.shared, "another national game in its window"] : [TV.solo, "the only national game in its window"];
    }
    out.set(gameKey(g), { w, why });
  }
  return out;
}

/** standings: docs/data/standings.json ({ East: [{ tri, w, l, pct }], West: [...] }) -> Map(tri -> { place, games }) */
export function leaguePlaces(standings) {
  const rows = [...(standings?.East || []), ...(standings?.West || [])].filter((r) => r && r.tri && Number.isFinite(r.w) && Number.isFinite(r.l) && r.w + r.l > 0);
  const pct = (r) => r.w / (r.w + r.l);
  return new Map(rows.map((r) => [r.tri, { place: 1 + rows.filter((o) => pct(o) > pct(r) + 1e-9).length, games: r.w + r.l }]));
}
export function standingsWeights(games, standings) {
  const P = leaguePlaces(standings), out = new Map();
  for (const g of games || []) {
    const a = P.get(g.away), h = P.get(g.home);
    if (!a || !h || a.games < MATCHUP.minGames || h.games < MATCHUP.minGames) continue;
    const worst = Math.max(a.place, h.place);
    if (worst <= MATCHUP.top) out.set(gameKey(g), { w: MATCHUP.bothTop, why: a.place === h.place ? `tied for the league's ${ord(a.place)}-best record` : `the league's ${ord(Math.min(a.place, h.place))} and ${ord(worst)} best records` });
    else if (worst <= MATCHUP.next) out.set(gameKey(g), { w: MATCHUP.bothNext, why: `two of the league's ${MATCHUP.next} best records` });
  }
  return out;
}
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/**
 * pg: { player id: this season's games in date order, each { d, team, opp } } (src/situations/trends.js playerGames)
 * names: { id: name } · games: tonight's [{ away, home }] · nowTeam(id): the team ESPN's roster has him on, when it has moved him
 */
export function returnGames({ pg = {}, names = {}, games = [], nowTeam = () => null } = {}) {
  const opp = new Map();
  for (const g of games) { opp.set(g.away, g.home); opp.set(g.home, g.away); }
  const out = new Map();
  for (const [id, gs] of Object.entries(pg)) {
    if (!names[id] || !gs?.length) continue;
    const now = nowTeam(id) || gs[gs.length - 1].team, o = opp.get(now);
    if (!o || o === now) continue;
    let last = -1;
    for (let i = gs.length - 1; i >= 0; i--) if (gs[i].team === o) { last = i; break; }
    if (last < 0) continue;   // he has not played for tonight's opponent this season
    const first = !gs.slice(last + 1).some((g) => g.opp === o);
    out.set(`${now}|${plain(names[id])}`, { w: first ? RETURN.first : RETURN.again, from: o, left: gs[last].d, first });
  }
  return out;
}
export const returnKey = (l) => `${l.team}|${plain(l.player)}`;
