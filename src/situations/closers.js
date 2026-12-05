/**
 * A new closer as a line (0.251.0; the user, 12/5: "Good think on closing a game (which only matters if a key starter isn't
 * injured … Also only matters if the game is close enough for coach to warrant typical rotations to try to win game)").
 * From flowstats.json `closers` (src/gameflow/stats.js newClosers): a player who finished each of his team's last 3 close
 * games, after a third or fewer of the earlier ones, with every usual closer playing in all three and one of them finishing
 * one at most. Said on a night his team plays, while those games are recent (CLOSERS.days), and not when he is listed out.
 *   "Landry Shamet has closed each of the Knicks' last 3 close games, after 1 of the 5 before he played in; Josh Hart, who
 *    closed 4 of 5, played in all three and closed none"
 * (closed: on the floor for 90+ seconds of the last three minutes of a game within 5 in the last five.)
 */
import { nick } from "../text.js";

export const CLOSERS = { days: 21, score: 3.2 };
const poss = (t) => (/s$/.test(t) ? `${t}'` : `${t}'s`);
// out: "TRI|name" of players listed out; names compared without accents, punctuation or suffixes
export const nameKey = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.'\u2019]/g, "").replace(/-/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
const NUM = ["none", "one", "two", "three"];

export function closerLines({ flow, teams = new Set(), today, out = new Set() }) {
  const lines = [], outK = new Set([...out].map((x) => { const [t, ...n] = String(x).split("|"); return `${t}|${nameKey(n.join("|"))}`; }));
  for (const c of flow?.closers || []) {
    if (!teams.has(c.team) || outK.has(`${c.team}|${nameKey(c.name)}`)) continue;
    const last = c.dates[c.dates.length - 1];
    if (today && (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 864e5 > CLOSERS.days) continue;
    const n = c.dates.length, who = c.displaced.map((u, k) => (k === 0
      ? `${u.name}, who closed ${u.closed[0]} of ${u.closed[1]}, played in all ${NUM[n] || n} and closed ${NUM[u.recent] || u.recent}`
      : `${u.name} (${u.closed[0]} of ${u.closed[1]}) closed ${NUM[u.recent] || u.recent}`));
    lines.push({ kind: "role", team: c.team, player: c.name, key: `closer|${c.team}|${c.id}|${last}`,
      text: `${c.name} has closed each of the ${poss(nick(c.team))} last ${n} close games, after ${c.before[0]} of the ${c.before[1]} before he played in; ${who.join("; ")}`,
      score: CLOSERS.score });
  }
  return lines;
}
