/**
 * One way to match a name across sources (0.255.0; the system audit, 12/5: name matching was written about 45 times, and the
 * Game Flow seeded lists' key kept suffixes, so "P.J. Washington" in a team's notes never met "P.J. Washington Jr." in the
 * box scores; the user: "Start with … 5"). Accents, periods, apostrophes, hyphens and Jr./Sr./II–V ignored. This was
 * src/injuries/report.js's key, which the rosters and the injury lines already shared. The NBA Live bridge keeps a copy
 * (docs/bridge/cc-bridge.js nameKey; tests/run.js checks that the two agree).
 * Pure, browser-safe (copied to docs/lib/names.js).
 */
export const nameKey = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[.'\u2019]/g, "").replace(/-/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();

/** Who is listed Out on an injury report for `today` (a report for another day says nothing): a Set of "TEAM|nameKey". */
export function outKeys(injuries, today = null) {
  if (!injuries || !Array.isArray(injuries.players) || (today && injuries.date && injuries.date !== today)) return new Set();
  return new Set(injuries.players.filter((p) => /^out$/i.test(String(p.status || ""))).map((p) => `${p.team}|${nameKey(p.name)}`));
}
export const isOut = (keys, team, name) => !!keys && keys.has(`${team}|${nameKey(name)}`);
