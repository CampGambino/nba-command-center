/**
 * docs/data/nbalive.json: what NBA Live took from Hoops Junkie and now reads here first (0.370.29; NBA Live's ask and the
 * user's calls, pasted 12/19: "NBA game ids keyed by ESPN event id: yes", "Charges drawn: yes", "Technical fouls: leave
 * them out"). Each block carries its own date. Pure: the build hands in what it read.
 *   nbaIds:  { built, games: { <ESPN event id>: <NBA game id> } }  tonight's games, from NBA.com's daily lineups file
 *            (stats.nba.com/js/data/leaders/00_daily_lineups_<date>.json), paired by the two teams
 *   hustle:  { through, source, teams: [{ team, g, charges, chargesPg }] }  charges drawn, summed from NBA.com's hustle
 *            box scores (history/nbacom/<season>/g-<NBA id>.json, `hustle` rows, index 6), most first
 *   advanced: src/nba/advanced.js (0.370.30)
 *   offFouls: { through, source, teams: [{ team, g, offFouls, offFoulsPg }] }  offensive fouls committed, counted from
 *            ESPN's play-by-play (the Game Flow files, docs/data/flow/<year>/<ESPN id>.json): a play of class "foul"
 *            typed "Offensive Foul", given to the team the play names. ESPN writes the foul and its turnover as two
 *            plays; only the foul is counted. A charge, which ESPN types "Offensive Charge" under class "other", is an
 *            offensive foul and is in the count; `chargeFouls` says how many of them were charges (0.370.35).
 */
export const HUSTLE_CHARGES = 6;

/** games: [{ id, homeTri, awayTri }] (the Watch List's); lineups: NBA.com's daily lineups file as read. */
export function nbaIdsFor(lineups, games) {
  const byPair = new Map();
  for (const g of lineups?.games || []) {
    const h = g?.homeTeam?.teamAbbreviation, a = g?.awayTeam?.teamAbbreviation;
    if (g?.gameId && h && a) byPair.set(`${a}@${h}`, String(g.gameId));
  }
  const out = {}, missing = [];
  for (const g of games || []) {
    const id = byPair.get(`${g.awayTri}@${g.homeTri}`);
    if (id && g.id != null) out[String(g.id)] = id; else missing.push(`${g.awayTri}@${g.homeTri}`);
  }
  return { games: out, missing };
}

/** files: NBA.com game files [{ d, home, away, hustle: { TRI: [[id, name, min, c2, c3, deflections, charges, …]] } }]. */
export function teamCharges(files) {
  const T = {};
  let through = null;
  const missing = [];   // 0.370.35: games NBA.com had no hustle box score for when they were read (late games are often not up by the overnight pull)
  for (const f of files || []) {
    if (f?.d && !(f.hustle && Object.values(f.hustle).some((r) => Array.isArray(r) && r.length))) missing.push(`${f.d} ${f.away}@${f.home}`);
    if (!f?.hustle || !f.d) continue;
    for (const [tri, rows] of Object.entries(f.hustle)) {
      if (!Array.isArray(rows) || !rows.length) continue;
      const t = (T[tri] ??= { team: tri, g: 0, charges: 0 });
      t.g++;
      t.charges += rows.reduce((s, r) => s + (Number(r[HUSTLE_CHARGES]) || 0), 0);
      if (!through || f.d > through) through = f.d;
    }
  }
  const teams = Object.values(T).map((t) => ({ ...t, chargesPg: Math.round((100 * t.charges) / t.g) / 100 })).sort((a, b) => b.charges - a.charges || a.team.localeCompare(b.team));
  return { through, teams, missing: missing.sort() };
}

/** flows: Game Flow files as read ({ id, g: { time, status }, t: [{ tri }], d: [classes], s: [types], a: [[period, clock, team index, class, type, …]] }). Finals only. */
export function teamOffFouls(flows, dayOf = null) {   // dayOf(ESPN id): the game's day in the store (Eastern); a flow file's own time is UTC
  const T = {};
  let through = null;
  for (const j of flows || []) {
    if (!j?.a || !Array.isArray(j.t) || j.t.length !== 2 || !/^final/i.test(String(j.g?.status || ""))) continue;
    const day = (dayOf && dayOf(String(j.id))) || new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(j.g.time));
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
    for (const t of j.t) { const x = (T[t.tri] ??= { team: t.tri, g: 0, offFouls: 0, chargeFouls: 0 }); x.g++; }
    // 0.370.35 (NBA Live's comparison of 12/19: 1,326 against Hoops Junkie's 1,575, lower for all 30 teams): ESPN types a charge
    // "Offensive Charge" and files it under class "other", not "foul"; 0.370.31 looked only inside "foul" and so left every
    // charge out (248 of them). The type decides, whatever the class; the "Offensive Foul Turnover" beside each is still not counted.
    for (const r of j.a) { const ty = String(j.s?.[r[4]] || ""), t = j.t[r[2]]; if (!t || !/^offensive (?:foul|charge)$/i.test(ty)) continue; T[t.tri].offFouls++; if (/charge/i.test(ty)) T[t.tri].chargeFouls++; }
    if (!through || day > through) through = day;
  }
  const teams = Object.values(T).map((t) => ({ ...t, offFoulsPg: Math.round((100 * t.offFouls) / t.g) / 100 })).sort((a, b) => b.offFouls - a.offFouls || a.team.localeCompare(b.team));
  return { through, teams };
}
