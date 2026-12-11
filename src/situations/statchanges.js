// Stat changes after a game (0.319.0). The user, 12/11/26, on NBA Live's proposal ("each night, re-read ESPN's box
// score … compare it with what you stored … publish the changes in a file") and on the totals check and NBA.com's
// season totals as a second source: "Yes on both".
//
// What was wrong: a finished game was read again for 3 days and then kept. The overnight audit of 12/11 found 8 stored
// lines in 4 games that ESPN corrected later (Javonte Green's steals in ORL @ DET of 11/29, 3 then 2).
//
// Three parts:
//   1. diffRow: what changed in a stored game when it is read again (players, team totals, the final score).
//   2. totalsDiff: every player's season totals on ESPN's own list against the store's sums. No age limit: a player who
//      differs has his game log read, and the games that differ are read again (scripts/situations.js).
//   3. nbaFlags: the store's sums against NBA.com's season totals (history/nbacom/<season>/season-totals.json, written
//      by the 4:23 AM pull). A disagreement is flagged for the user and never applied: we store ESPN's box score.
// mergeChanges keeps docs/data/stat-changes.json, the file NBA Live reads (docs/NBA-LIVE.md has its fields).
import { PLAYER_BOX_KEYS, TEAM_BOX_KEYS } from "../espn/parse.js";

export const TOTALS_MAX = 40;                      // players looked into in one night (each is one game-log request); the rest wait a night
export const CHANGE_DAYS = 30;                      // a row stays this long after it was last seen changing
export const PLAYER_STATS = ["pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "pf"];
export const TOTAL_STATS = ["pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "pf"];   // what ESPN's all-players list and its game logs both carry
// ESPN's team ids (its teams list, read 12/11/26), by the NBA's three-letter code. NBA Live matches teams by these.
export const ESPN_TEAM_ID = { ATL: "1", BOS: "2", NOP: "3", CHI: "4", CLE: "5", DAL: "6", DEN: "7", DET: "8", GSW: "9", HOU: "10", IND: "11", LAC: "12", LAL: "13", MIA: "14", MIL: "15", MIN: "16", BKN: "17", NYK: "18", ORL: "19", PHI: "20", PHX: "21", POR: "22", SAC: "23", SAS: "24", OKC: "25", UTA: "26", WAS: "27", TOR: "28", MEM: "29", CHA: "30" };

const played = (row, id) => { const a = row.pl?.[id]; return !!a && (a[2] > 0 || (row.z || []).includes(id)); };
const statOf = (a, k) => (a ? a[3 + PLAYER_BOX_KEYS.indexOf(k)] || 0 : 0);

/** A stored game as it stood, to be laid against itself after a re-read. */
export const snapshot = (row) => (row && row.pl ? { hs: row.hs, as: row.as, hb: row.hb ? [...row.hb] : null, ab: row.ab ? [...row.ab] : null, pl: Object.fromEntries(Object.entries(row.pl).map(([id, a]) => [id, [...a]])) } : null);

/** What a re-read changed: rows for players, team totals and the final score. `names` is the store's id → name. */
export function diffRow(before, row, names = {}) {
  if (!before || !row) return [];
  const base = { game: String(row.id), date: row.d, away: row.a, home: row.h, away_id: ESPN_TEAM_ID[row.a] || null, home_id: ESPN_TEAM_ID[row.h] || null };
  const out = [];
  if (before.hs !== row.hs || before.as !== row.as) out.push({ scope: "game", ...base, away_pts: row.as, home_pts: row.hs, old_away_pts: before.as, old_home_pts: before.hs });
  for (const [team, was, now] of [[row.h, before.hb, row.hb], [row.a, before.ab, row.ab]]) {
    if (!was || !now) continue;
    TEAM_BOX_KEYS.forEach((k, i) => { if ((was[i] || 0) !== (now[i] || 0)) out.push({ scope: "team", ...base, team, team_id: ESPN_TEAM_ID[team] || null, stat: k, old: was[i] || 0, new: now[i] || 0 }); });
  }
  for (const id of new Set([...Object.keys(before.pl || {}), ...Object.keys(row.pl || {})])) {
    const was = before.pl?.[id], now = row.pl?.[id], side = (now || was)[0], team = side === 0 ? row.h : row.a;
    for (const k of PLAYER_STATS) {
      const o = statOf(was, k), n = statOf(now, k);
      if (o !== n) out.push({ scope: "player", ...base, player: String(id), name: names[id] || "", team, team_id: ESPN_TEAM_ID[team] || null, stat: k, old: o, new: n });
    }
  }
  return out;
}

const keyOf = (c) => [c.scope, c.game, c.player || c.team || "", c.stat || ""].join("|");

/**
 * The published file after this build. A row is one player (or team, or game), game and stat:
 *   - `old` is the value stored before the first change seen, and stays;
 *   - a second change updates `new` and adds `last` (the day it was seen);
 *   - a change that goes back keeps its row with `new` equal to `old`, so NBA Live can take its card back;
 *   - a row leaves CHANGE_DAYS days after it was last seen changing.
 */
export function mergeChanges(file, fresh, today, { through = null, generatedAt = null, flags = null } = {}) {
  const rows = new Map();
  for (const c of file?.changes || []) rows.set(keyOf(c), { ...c });
  for (const c of fresh || []) {
    const k = keyOf(c), had = rows.get(k);
    if (!had) { rows.set(k, { ...c, source: "espn-box", seen: today }); continue; }
    if (c.scope === "game") { if (had.away_pts === c.away_pts && had.home_pts === c.home_pts) continue; had.away_pts = c.away_pts; had.home_pts = c.home_pts; }
    else { if (had.new === c.new) continue; had.new = c.new; }
    had.last = today;
  }
  const cut = new Date(Date.parse(`${today}T12:00:00Z`) - CHANGE_DAYS * 864e5).toISOString().slice(0, 10);
  const changes = [...rows.values()].filter((c) => (c.last || c.seen) >= cut).sort((a, b) => (b.last || b.seen).localeCompare(a.last || a.seen) || b.date.localeCompare(a.date) || a.game.localeCompare(b.game) || keyOf(a).localeCompare(keyOf(b)));
  const was = new Map((file?.flags || []).map((f) => [`${f.player}|${f.stat}`, f]));
  const fl = flags === null ? file?.flags || [] : flags.map((f) => ({ ...f, seen: was.get(`${f.player}|${f.stat}`)?.seen || today }));
  return { v: 1, generatedAt, through, changes, flags: fl };
}

/** The store's season sums for every player who has played: { id: { team, gp, pts, … } } (team = his latest). */
export function storeTotals(games) {
  const P = {};
  for (const g of games) {
    if (g.hs == null || !g.pl) continue;
    for (const id of Object.keys(g.pl)) {
      if (!played(g, id)) continue;
      const a = g.pl[id], o = (P[id] ??= { gp: 0, last: "" });
      o.gp++;
      if (g.d >= o.last) { o.last = g.d; o.team = a[0] === 0 ? g.h : g.a; }
      for (const k of PLAYER_STATS) o[k] = (o[k] || 0) + statOf(a, k);
    }
  }
  return P;
}

/** ESPN's all-players list (statistics/byathlete), one page: { id: { gp, pts, … } }. */
export function readByAthlete(json) {
  const cats = Object.fromEntries((json?.categories || []).map((c) => [c.name, c.names || []]));
  const WANT = { general: { gamesPlayed: "gp", rebounds: "reb", fouls: "pf" }, offensive: { points: "pts", fieldGoalsMade: "fgm", fieldGoalsAttempted: "fga", threePointFieldGoalsMade: "fg3m", threePointFieldGoalsAttempted: "fg3a", freeThrowsMade: "ftm", freeThrowsAttempted: "fta", assists: "ast", turnovers: "tov" }, defensive: { steals: "stl", blocks: "blk" } };
  const players = {};
  for (const a of json?.athletes || []) {
    const id = String(a?.athlete?.id || ""), o = {};
    if (!id) continue;
    for (const c of a.categories || []) {
      const names = cats[c.name] || [], want = WANT[c.name];
      if (!want) continue;
      names.forEach((n, i) => { if (want[n]) { const v = Number(c.totals?.[i]); if (Number.isFinite(v)) o[want[n]] = v; } });
    }
    if (Number.isFinite(o.gp)) players[id] = o;
  }
  return { players, pages: Number(json?.pagination?.pages) || 1, count: Number(json?.pagination?.count) || 0 };
}

/**
 * Players whose season totals on ESPN's list differ from the store's sums. A player whose games played differ is left
 * for another night: ESPN's list runs behind its box scores for some hours after a game (seen 12/11: 101 of 150
 * players a game behind at 2 AM), and a game missing from one side is not a correction.
 */
export function totalsDiff(ours, espn) {
  const out = [];
  for (const [id, o] of Object.entries(ours)) {
    const e = espn[id];
    if (!e || e.gp !== o.gp) continue;
    const stats = TOTAL_STATS.filter((k) => Number.isFinite(e[k]) && e[k] !== (o[k] || 0));
    if (stats.length) out.push({ id, team: o.team, stats: stats.map((k) => ({ stat: k, ours: o[k] || 0, espn: e[k] })) });
  }
  return out;
}

/** The games of one player's ESPN game log whose line differs from the store's. */
export function logDiff(id, logGames, games) {
  const byId = new Map(games.map((g) => [String(g.id), g]));
  const out = [];
  for (const lg of logGames || []) {
    const row = byId.get(String(lg.id));
    if (!row || !played(row, id)) continue;
    if (TOTAL_STATS.some((k) => Number.isFinite(lg.stats?.[k]) && lg.stats[k] !== statOf(row.pl[id], k))) out.push(String(row.id));
  }
  return out;
}

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
export const NBA_COLS = ["id", "name", "team", "gp", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "pf"];

/**
 * Season totals where ESPN's box scores (the store) and NBA.com disagree, for the user to look at; never applied.
 * `nba` is season-totals.json: { asOf, cols: NBA_COLS, players: [[…]] }. Matched by name (ESPN and NBA.com share no
 * id); a name two players share, or one NBA.com doesn't have, is skipped. Only players whose games played agree: a
 * game on one side only is timing, not a disagreement.
 */
export function nbaFlags(ours, names, nba) {
  if (!nba || !Array.isArray(nba.players) || !Array.isArray(nba.cols)) return [];
  const I = Object.fromEntries(nba.cols.map((c, i) => [c, i])), by = new Map();
  for (const r of nba.players) { const k = norm(r[I.name]); by.set(k, by.has(k) ? null : r); }
  const seen = new Map();
  for (const id of Object.keys(ours)) { const k = norm(names[id]); seen.set(k, seen.has(k) ? null : id); }
  const out = [];
  for (const [id, o] of Object.entries(ours)) {
    const k = norm(names[id]), r = by.get(k);
    if (!k || !r || seen.get(k) !== id || r[I.gp] !== o.gp) continue;
    for (const s of PLAYER_STATS) if (Number.isFinite(r[I[s]]) && r[I[s]] !== (o[s] || 0)) out.push({ player: id, name: names[id], team: o.team, team_id: ESPN_TEAM_ID[o.team] || null, stat: s, espn: o[s] || 0, nba: r[I[s]], scope: "season" });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.stat.localeCompare(b.stat));
}
