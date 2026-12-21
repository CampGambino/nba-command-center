/**
 * Each player's CURRENT team, for the league-wide player lists (Clutch, 4th quarter, Streaks).
 * Without this, a player's team is the one in his last box score, so a traded player shows his old
 * team until he plays for the new one (Nique Clifford, SAC → OKC, 11/8, debuted 11/10).
 *
 * Evidence (the user's design, 11/12: NBA.com's official moves are the fallback that catches changes):
 *   - his newest official move on NBA.com (nba.com/players/transactions) dated on or after his last game,
 *     if it moves him (a trade or signing elsewhere → that team; waived → no team): that, even if ESPN
 *     hasn't caught up;
 *   - otherwise ESPN's team rosters, read on every build: the team that lists him now;
 *   - otherwise his last box score.
 * Only the resulting team code reaches the public site; no NBA.com text is published.
 *
 * Team-specific numbers (Team leaders, With / without, team files) stay with the team they were
 * made for: his Kings games stay Kings games.
 */
export const NBA_TEAM_ID = {
  1610612737: "ATL", 1610612738: "BOS", 1610612739: "CLE", 1610612740: "NOP", 1610612741: "CHI", 1610612742: "DAL",
  1610612743: "DEN", 1610612744: "GSW", 1610612745: "HOU", 1610612746: "LAC", 1610612747: "LAL", 1610612748: "MIA",
  1610612749: "MIL", 1610612750: "MIN", 1610612751: "BKN", 1610612752: "NYK", 1610612753: "ORL", 1610612754: "IND",
  1610612755: "PHI", 1610612756: "PHX", 1610612757: "POR", 1610612758: "SAC", 1610612759: "SAS", 1610612760: "OKC",
  1610612761: "TOR", 1610612762: "UTA", 1610612763: "MEM", 1610612764: "WAS", 1610612765: "DET", 1610612766: "CHA",
};
export const MOVES_URL = "https://stats.nba.com/js/data/playermovement/NBA_Player_Movement.json";
export const ESPN_ROSTER = (tri) => `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${tri.toLowerCase()}/roster`;

import { nameKey } from "../names.js";   // 0.255.0: the shared key
export { nameKey };

/**
 * NBA.com's movement file -> [{ d, type, team, from, key }], newest first, for player moves on or after `since`.
 * type: "to" (trade, signing, waiver claim) or "out" (waived). key: the player's name key (from the slug).
 */
export function readMoves(json, { since = "0000" } = {}) {
  const out = [];
  for (const r of json?.NBA_Player_Movement?.rows || []) {
    const d = String(r.TRANSACTION_DATE || "").slice(0, 10);
    if (d < since || !r.PLAYER_ID || !r.PLAYER_SLUG) continue;
    const team = NBA_TEAM_ID[Math.round(r.TEAM_ID)];
    if (!team) continue;
    const t = r.Transaction_Type;
    const type = t === "Waive" ? "out" : t === "Trade" || t === "Signing" || t === "AwardOnWaivers" ? "to" : null;
    if (!type) continue; // ContractConverted: same team
    out.push({ d, type, team, from: t === "Trade" ? NBA_TEAM_ID[Math.round(r.Additional_Sort)] || null : null, key: nameKey(String(r.PLAYER_SLUG).replace(/-/g, " ")) });
  }
  return out.sort((a, b) => b.d.localeCompare(a.d));
}

// 0.370.63 (the 12/21 audit, finding 9: with one roster failing, two position lines were wrong on the page and nothing
// said so; with NBA.com's moves file failing, the players known to have moved went from 9 to 1). A read that fails in
// passing is tried twice more; a roster that still fails is the last one a build read, when that is at most
// ROSTER_KEEP_DAYS old; official moves that cannot be read are the ones the last build had, for a player who has not
// played since. The waits, the days and the smallest roster taken as a roster are Claude's numbers.
export const ROSTER_WAITS = [1500, 4000], ROSTER_KEEP_DAYS = 3, ROSTER_MIN = 8;
const passingStatus = (status) => status >= 500 || status === 429 || status === 408;
/**
 * One download as JSON. Tried again after each wait when it fails in passing (the network, a timeout, a 5xx / 429 / 408,
 * a body that is not JSON, or one `valid` says is not the file); an answer the source means (404) is not.
 * valid(json) -> a reason, or null when the file is what was asked for.
 * -> { ok: true, json, tries } | { ok: false, error, tries }
 */
export async function readJson(url, { fetchImpl = fetch, waits = ROSTER_WAITS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), headers, timeoutMs = 15000, valid = null } = {}) {
  let error = "";
  for (let attempt = 0; ; attempt++) {
    let again = true;
    try {
      const r = await fetchImpl(url, { ...(headers ? { headers } : {}), signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) { error = `HTTP ${r.status}`; again = passingStatus(r.status); }
      else {
        let json = null, bad = null;
        try { json = await r.json(); } catch { bad = "the answer was cut off or is not JSON"; }
        if (!bad && valid) bad = valid(json);
        if (!bad) return { ok: true, json, tries: attempt + 1 };
        error = bad;
      }
    } catch (e) { error = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timed out" : `network: ${e?.message || e}`; }
    if (!again || attempt >= waits.length) return { ok: false, error, tries: attempt + 1 };
    await sleep(waits[attempt]);
  }
}
/** A roster answer with too few players to be a roster ("{}" with a 200 has none): the reason, or null. */
export const rosterValid = (json) => { const n = (json?.athletes || []).length; return n >= ROSTER_MIN ? null : `ESPN answered with ${n} player${n === 1 ? "" : "s"}`; };
/** NBA.com's movement file with no rows is not the file: the reason, or null. */
export const movesValid = (json) => (Array.isArray(json?.NBA_Player_Movement?.rows) && json.NBA_Player_Movement.rows.length ? null : "NBA.com answered with no moves");
const daysApart = (a, b) => Math.round((Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`)) / 864e5);
/**
 * The roster the last build kept for a team (rosters.json `teams`), when it was read at most `days` before today.
 * -> { players: [{ id, pos }], coach, asOf } | null
 */
export function keptRoster(prev, tri, today, days = ROSTER_KEEP_DAYS) {
  const t = prev?.teams?.[tri];
  if (!t || !Array.isArray(t.players) || t.players.length < ROSTER_MIN || !/^\d{4}-\d\d-\d\d$/.test(String(t.asOf))) return null;
  const age = daysApart(t.asOf, today);
  if (!(age >= 0 && age <= days)) return null;
  return { players: t.players.map(([id, pos]) => ({ id: String(id), pos: pos || null })), coach: t.coach || null, asOf: t.asOf };
}
/** What rosters.json keeps of the rosters in use: { TRI: { asOf, coach, players: [[id, pos]] } } (asOf: the day ESPN was last read for it). */
export function rosterBlock(espn, coaches, asOf) {
  return Object.fromEntries(Object.keys(espn).sort().map((tri) => [tri, { asOf: asOf[tri], coach: coaches[tri] || null, players: espn[tri].map((p) => [p.id, p.pos || null]) }]));
}
/**
 * The official moves the last build had (rosters.json `changes` with a move as their source), for the players who have
 * not played since: what stands in for NBA.com's file on a build that cannot read it.
 * players: { id: { team, d } } as for currentTeams. -> { id: { team, since, source } }, or null when the last file is
 * missing or older than `days` (nothing to go on).
 */
export function carryMoves(prev, players, today, days = ROSTER_KEEP_DAYS) {
  if (!prev || typeof prev.changes !== "object" || !prev.changes || !prev.generatedAt) return null;
  const age = daysApart(prev.generatedAt, today);
  if (!(age >= -1 && age <= days)) return null;   // generatedAt is UTC: a late build is "tomorrow"
  const out = {};
  for (const [id, c] of Object.entries(prev.changes)) {
    const p = players[id];
    if (!p || !c || !["trade", "signing", "waived"].includes(c.source) || !c.since) continue;
    if (p.team !== c.was || p.d > c.since) continue;   // he has played since, or his last box score is another team's
    out[id] = { team: c.team || null, since: c.since, source: c.source };
  }
  return out;
}

/** ESPN roster JSON -> [{ id, name, pos }] (pos: ESPN's position label, "G" | "F" | "C", or null; 0.117 for the odd lines). */
export const readEspnRoster = (json) => (json?.athletes || []).map((a) => ({ id: String(a.id), name: a.displayName || a.fullName, pos: a.position?.abbreviation || null }));

/**
 * players: { id: { name, team, d } } (team and date of his last box score).
 * espn: { TRI: [{ id, name }] } (teams that couldn't be read are left out). moves: readMoves() output.
 * kept: carryMoves() output, only when the moves file could not be read (0.370.63).
 * -> { id: { team, was, since, source } } for players whose current team isn't his last box-score team
 *    (team null = waived, no new team yet).
 */
export function currentTeams(players, espn, moves, kept = null) {
  const onEspn = {};
  for (const [tri, list] of Object.entries(espn || {})) for (const p of list) onEspn[p.id] = tri;
  const movesBy = {};
  for (const m of moves || []) (movesBy[m.key] ??= []).push(m); // newest first
  const out = {};
  for (const [id, p] of Object.entries(players)) {
    // 1. An official move on or after his last game (a trade the day after counts; one from before doesn't).
    // Only his newest move counts (waived, then re-signed by the same team = still there).
    const newest = (movesBy[nameKey(p.name)] || []).find((x) => x.d >= p.d);
    const m = newest && (newest.type === "out" ? newest.team === p.team : newest.team !== p.team) ? newest : null;
    if (m) { out[id] = { team: m.type === "out" ? null : m.team, was: p.team, since: m.d, source: m.type === "out" ? "waived" : m.from ? "trade" : "signing" }; continue; }
    // 2. ESPN's roster now (only when every team's roster was read, so "not listed" means something).
    const e = onEspn[id];
    // 0.370.63: on a build that could not read NBA.com's moves, the official move the last build had for him (carryMoves)
    // stands as in 1, unless ESPN lists him on a third team (something newer than the kept move).
    const k = kept && kept[id];
    if (k && !(e && e !== p.team && e !== k.team)) { out[id] = { team: k.team, was: p.team, since: k.since, source: k.source }; continue; }
    if (e && e !== p.team) out[id] = { team: e, was: p.team, since: null, source: "espn" };
  }
  return out;
}
