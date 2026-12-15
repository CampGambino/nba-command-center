/**
 * Who each team listed on the official injury report for each game date this season: the last
 * report of that date that still lists that date's games (the league posts one every 15 minutes; late
 * at night it can already have moved on to the next day, so earlier slots are tried).
 *
 * Why: ESPN's box scores leave inactive players out entirely, so a player who sat out the first
 * eight games and debuted on 11/4 (Kon Knueppel, 2026-27) looked like he joined the team on 11/4.
 * Being on a team's injury report for a game proves he was on that team that day.
 *
 * Kept in history/injuries/<YYYY-MM-DD>.json: { date, asOf, url, rows: [{ team, name, status, reason }] }.
 * Reports are published once and never change, so a date is fetched only once.
 */
import { slotsBackFrom, parseReport, nameKey, isoDate } from "./report.js";

/** Read the last report of an Eastern date. fetchPdf(url) -> pages ([[{ x, y, str }]]) or null. */
export async function finalReportFor(date, fetchPdf, { maxTries = 48 } = {}) {
  for (const url of slotsBackFrom(date, 23, 45).slice(0, maxTries)) {
    const pages = await fetchPdf(url);
    if (!pages) continue;
    const r = parseReport(pages);
    const rows = r.rows.filter((x) => isoDate(x.date) === date && x.name && x.status && x.status !== "Not yet submitted")
      .map(({ team, name, status, reason }) => ({ team, name, status, reason: reason || "" }));
    // Late at night the report can already have moved on to tomorrow's games: keep looking back.
    if (!rows.length) continue;
    return { date, asOf: r.asOf, url, rows };
  }
  return null;
}

/**
 * Match report names to player ids on each team (by name, accents and suffixes ignored).
 * report: { rows }, names: { id: name } (every player we know), teamIds: { TRI: Set(ids) } (ids seen
 * with that team in a box score). -> { TRI: [{ id, status, reason }] }; names we can't match (players
 * who haven't appeared in a box score yet) are skipped.
 */
export function listedIds(report, names, teamIds) {
  const out = {};
  if (!report) return out;
  const byKey = {};
  for (const [tri, ids] of Object.entries(teamIds)) for (const id of ids) if (names[id]) (byKey[tri] ??= {})[nameKey(names[id])] = id;
  for (const r of report.rows) {
    const id = byKey[r.team]?.[nameKey(r.name)];
    if (id) (out[r.team] ??= []).push({ id, status: r.status, reason: r.reason });
  }
  return out;
}

/**
 * 0.333.4 (the 12/14/26 review, finding 10: New Orleans's report was "Not yet submitted", and Karlo Matkovic, listed Out for
 * each of its last three games and not on the floor since 12/2, still had his own lines on the page). THE RULE: while a
 * team's report for tonight is not in, a player it listed Out for each of its last CARRY.games games, who played in none
 * of them, is counted as out. The report overrules this the moment it is in. Two games, not one, is Claude's bar: one
 * night off (rest on a back-to-back) is not a sign he sits again.
 *   notIn: the teams whose row tonight is "Not yet submitted" · games: { TRI: [{ d, pl: { id: [starter, min, …] }, z?, inj?: { id: status } }] }
 *   names: { id: name } -> [{ team, name, status: "Out", from (the first of those games), games }]
 */
export const CARRY = { games: 2 };
export function carriedOut({ notIn = [], games = {}, names = {}, today = null } = {}) {
  const out = [];
  for (const team of notIn) {
    const last = (games[team] || []).filter((g) => !today || g.d < today).sort((a, b) => a.d.localeCompare(b.d)).slice(-CARRY.games);
    if (last.length < CARRY.games || last.some((g) => !g.inj)) continue;   // a night with no report read: not known
    const played = (g, id) => Number(g.pl?.[id]?.[1]) > 0 || (g.z || []).includes(String(id));
    for (const id of Object.keys(last[0].inj)) {
      if (!names[id] || !last.every((g) => g.inj[id] === "Out" && !played(g, id))) continue;
      // how far back the same holds, for the words
      const all = (games[team] || []).filter((g) => !today || g.d < today).sort((a, b) => b.d.localeCompare(a.d));
      let n = 0; for (const g of all) { if (g.inj?.[id] === "Out" && !played(g, id)) n++; else break; }
      out.push({ team, name: names[id], status: "Out", from: all[n - 1].d, games: n });
    }
  }
  return out;
}
