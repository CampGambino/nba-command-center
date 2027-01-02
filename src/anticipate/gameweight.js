/**
 * What tonight's game itself adds to a line's rank (0.370.169). Pure: no I/O.
 *
 * The user, 1/2/27, of the home page's order: "not all national tv games are created equal as well. a peacock game on a busy
 * night doesn't have the same impact as an ABC/ESPN primetime game. the best matchups are between the teams at the top of the
 * standings or those with individual player rivalries/return games against former teams."
 *
 *   tvWeights(nationalToday)            -> Map("AWAY@HOME" -> { w, why })   one entry for each national game of the day
 *   standingsWeights(games, standings)  -> Map("AWAY@HOME" -> { w, why })   only the games that earn something
 *   returnGames({ pg, stints, career, names, stars, games })   -> Map("TEAM|plain name" -> { w, from, left, occasion, … })
 *   returnLines(back, nick)             -> the storyline for a first game back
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
 * A return game: a player facing a team he has played for, this season or before (0.370.170; the rule is beside returnGames).
 * A rivalry between two players is a list of the user's, not made here.
 */
export const TV = { top: 0.5, solo: 0.35, shared: 0.25, low: 0.15, window: 120, busy: 3, topNets: ["ABC"], midNets: ["ESPN", "NBC", "Prime Video"] };
export const MATCHUP = { top: 6, next: 10, bothTop: 0.3, bothNext: 0.15, minGames: 15 };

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
 * 0.370.170 (the user, 1/2/27, 1:32 AM: "return games should include players facing former teams, even ones they weren't on this
 * season. for example, jaylen brown facing the celtics. it's more of a storyline when the player is returning to the town of the
 * former team, so a sixers/celtics game in boston carries more wieight for jaylen brown while their matchup in philadelphia
 * matters more for paul george. but it also matters more for the first game, so denadre jordan playing the clippers doesn't
 * matter as much at this point in his career given amount of games he's played since leaving the clippers. same for al horford
 * and hawks. so big names first game against former team in that team's city are of most importance in comparison to all the
 * permutations.")
 *
 * THE RULE: a player facing a team he has played for. What it adds to his own lines is RETURN.max times four factors, each
 * between 0 and 1 (the numbers are mine):
 *   the occasion   his first regular-season game in that team's city since he left: 1 · his first game against it anywhere,
 *                  not in its city: RETURN.first · a later game: RETURN.laterCity in its city, RETURN.later elsewhere, divided
 *                  by one more than the games he has played against it since he left (DeAndre Jordan and the Clippers)
 *   the name       his standing as a name (prep's `stars`, 0 to 1)
 *   the tenure     his regular-season games for that team: RETURN.full games or more counts whole, fewer in proportion, never
 *                  under RETURN.short (a player traded after 13 games)
 * Under RETURN.floor nothing is added. Playoff meetings are not on file (the logs are regular season), so "first" is the first
 * regular-season game, and the line says so. Two teams that share a city (the Lakers and the Clippers) are told as a road game.
 *
 * pg: { player id: this season's games in date order, each { d, team, opp, home, neutral? } } (src/situations/trends.js playerGames)
 * stints: src/data/team-stints-<season>.json (tools/team-stints.mjs): { players: { id: [[team, first day, last day, games]] } }
 * career: src/data/player-logs-career.json.gz ({ columns, players: { id: rows } }; date, opp and home are read)
 * names: { id: name } · stars: { name: 0..1 } · games: tonight's [{ away, home, neutral? }] · nowTeam(id): ESPN's roster team when it has moved him
 * -> Map("TEAM|plain name" -> { w, id, player, team, from, left, occasion: "city" | "first" | "later", inCity, met, metThere, tenure, span })
 */
export const RETURN = { max: 0.8, first: 0.6, laterCity: 0.4, later: 0.25, full: 82, short: 0.4, floor: 0.03, lineGames: 20, lineBase: 2, lineSpan: 3.5 };
const CITY = { ATL: "Atlanta", BOS: "Boston", BKN: "Brooklyn", CHA: "Charlotte", CHI: "Chicago", CLE: "Cleveland", DAL: "Dallas", DEN: "Denver", DET: "Detroit", GSW: "San Francisco", HOU: "Houston", IND: "Indianapolis", LAC: "Los Angeles", LAL: "Los Angeles", MEM: "Memphis", MIA: "Miami", MIL: "Milwaukee", MIN: "Minneapolis", NOP: "New Orleans", NYK: "New York", OKC: "Oklahoma City", ORL: "Orlando", PHI: "Philadelphia", PHX: "Phoenix", POR: "Portland", SAC: "Sacramento", SAS: "San Antonio", TOR: "Toronto", UTA: "Salt Lake City", WAS: "Washington" };
const seasonTag = (d) => { const y = +d.slice(0, 4), a = +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
export function returnGames({ pg = {}, stints = null, career = null, names = {}, stars = {}, games = [], nowTeam = () => null } = {}) {
  const tonight = new Map();
  for (const g of games) { tonight.set(g.away, { opp: g.home, away: true, neutral: !!g.neutral }); tonight.set(g.home, { opp: g.away, away: false, neutral: !!g.neutral }); }
  const C = Object.fromEntries((career?.columns || []).map((k, i) => [k, i]));
  const out = new Map();
  for (const [id, gs] of Object.entries(pg)) {
    if (!names[id] || !gs?.length) continue;
    const now = nowTeam(id) || gs[gs.length - 1].team, T = tonight.get(now);
    if (!T || T.opp === now) continue;
    // his teams in order: the seasons on file, then this season's games
    const all = (stints?.players?.[id] || []).map((x) => [...x]);
    for (const g of gs) { const last = all[all.length - 1]; if (last && last[0] === g.team) { last[2] = g.d; last[3] += 1; } else all.push([g.team, g.d, g.d, 1]); }
    const there = all.filter((x) => x[0] === T.opp);
    if (!there.length) continue;   // he has never played for tonight's opponent
    const left = there[there.length - 1][2], tenure = there.reduce((a, x) => a + x[3], 0);
    const since = [...(career?.players?.[id] || []).filter((r) => r[C.date] > left && r[C.opp] === T.opp).map((r) => ({ away: !r[C.home] })),
      ...gs.filter((g) => g.d > left && g.opp === T.opp && g.team !== T.opp).map((g) => ({ away: !g.home && !g.neutral }))];
    const met = since.length, metThere = since.filter((x) => x.away).length, inCity = T.away && !T.neutral;
    const occasion = inCity && !metThere ? "city" : !met ? "first" : "later";
    const occ = occasion === "city" ? 1 : occasion === "first" ? RETURN.first : (inCity ? RETURN.laterCity : RETURN.later) / (1 + met);
    const name = Math.max(0, Math.min(1, stars[names[id]] ?? 0.2)), ten = tenure >= RETURN.full ? 1 : Math.max(RETURN.short, tenure / RETURN.full);
    const share = occ * name * ten, w = Math.round(RETURN.max * share * 100) / 100;
    if (w < RETURN.floor) continue;
    const from0 = seasonTag(there[0][1]), to0 = seasonTag(left);
    out.set(`${now}|${plain(names[id])}`, { w, share, id, player: names[id], team: now, from: T.opp, left, occasion, inCity, met, metThere, tenure, name, span: from0 === to0 ? from0 : `${from0} to ${to0}` });
  }
  return out;
}
/**
 * The storyline itself, for a first game back (in the city, or anywhere) after RETURN.lineGames games or more for that team.
 * A site line (siteOnly: no NBA Live card is made of it without the user's word). nick(tri) -> "Celtics". Its own score runs
 * from RETURN.lineBase to lineBase + lineSpan by the same three factors (a star's first game back in the city of a team he
 * played years for: 5.2; on the 1/2/27 slate a first measure at 3 + 2.5 × the name alone put Collin Sexton's return to
 * Chicago, 26 games a Bull, 4th on the page).
 */
export function returnLines(back, nick = (t) => t) {
  const out = [];
  for (const r of back?.values?.() || []) {
    if (r.occasion === "later" || r.tenure < RETURN.lineGames) continue;
    const them = nick(r.from), shared = CITY[r.from] && CITY[r.from] === CITY[r.team];
    const what = r.occasion === "city" ? (shared || !CITY[r.from] ? `his first regular-season road game against the ${them}` : `his first regular-season game in ${CITY[r.from]} against the ${them}`) : `his first regular-season game against the ${them}`;
    out.push({ kind: "trade", team: r.team, player: r.player, id: r.id, key: `return|${r.id}|${r.from}`, siteOnly: true, back: r.occasion,
      text: `${r.player}: ${what} since leaving them (${r.tenure.toLocaleString("en-US")} game${r.tenure === 1 ? "" : "s"} for them, ${r.span})`,
      score: Math.round((RETURN.lineBase + RETURN.lineSpan * r.share) * 100) / 100 });
  }
  return out;
}
export const returnKey = (l) => `${l.team}|${plain(l.player)}`;
