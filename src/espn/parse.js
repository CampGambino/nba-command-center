import { teamFromText } from "../teams.js";
import { clutchPlayers, windowPlayers, WINDOWS } from "./pbp.js";
import { readGameMisc } from "./misc.js";

/**
 * Pure readers for ESPN's public JSON (site.api.espn.com / site.web.api.espn.com).
 * No network here: every function takes the parsed JSON and returns plain data,
 * so tests run on saved copies. Unknown shapes return empty results plus a
 * `warnings` entry rather than throwing: ESPN changes these feeds without notice.
 */

/** Calendar date in New York for an ISO timestamp. ESPN stamps a 7 PM ET game as the next day in UTC. */
export function etDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** /teams -> { CHA: "30", GSW: "9", ... } keyed by our tricodes (ESPN uses GS, NO, NY, SA, UTAH, WSH). */
export function readTeams(json) {
  const out = {}, warnings = [];
  const list = json?.sports?.[0]?.leagues?.[0]?.teams || [];
  for (const { team } of list) {
    const tri = teamFromText(team?.displayName || "");
    if (tri && team?.id) out[tri] = String(team.id);
    else warnings.push(`unmapped ESPN team ${team?.displayName}`);
  }
  if (Object.keys(out).length !== 30) warnings.push(`expected 30 teams, mapped ${Object.keys(out).length}`);
  return { ids: out, warnings };
}

/** /teams/:id/roster -> [{ id, name }] */
export function readRoster(json) {
  return (json?.athletes || [])
    .filter((a) => a?.id && (a.fullName || a.displayName))
    // 0.204.0: birth date, NBA seasons before this one (ESPN's experience: 0 for a rookie) and position, to check what a
    // notes line says about the player it is credited to ("one of eight teenagers…", "the third Wizards rookie…").
    .map((a) => ({ id: String(a.id), name: a.fullName || a.displayName, ...(a.dateOfBirth ? { dob: String(a.dateOfBirth).slice(0, 10) } : {}),
      ...(a.experience?.years != null ? { exp: a.experience.years } : {}), ...(a.position?.abbreviation ? { pos: a.position.abbreviation } : {}) }));
}

/**
 * The NBA Cup championship game counts in neither the standings nor season or career stats
 * (group games, quarterfinals and semifinals do). ESPN lists it as a regular-season game, with
 * competition type "CC" (id 39, "Commissioner's Cup") and the note "NBA Cup Championship"
 * (checked on the 12/16/25 final, scoreboard and team schedule). Such a game gets seasonType
 * CUP_FINAL, so everything that counts only seasonType 2 (team records, milestone tracking,
 * predictions, scoring) leaves it out.
 */
export const CUP_FINAL = "cup-final";
export function isCupFinal(c) {
  return c?.type?.abbreviation === "CC" || String(c?.type?.id ?? "") === "39" ||
    (c?.notes || []).some((n) => /NBA Cup Championship|In-Season Tournament Championship/i.test(n?.headline || ""));
}

/** /teams/:id/schedule -> regular-season games with ET date and whether final. */
export function readSchedule(json) {
  const out = [];
  for (const e of json?.events || []) {
    const c = e?.competitions?.[0];
    if (!c || !e.id) continue;
    out.push({
      id: String(e.id),
      date: etDate(e.date || c.date),
      start: e.date || c.date || null,
      final: c.status?.type?.completed === true,
      state: c.status?.type?.name || null,
      seasonType: isCupFinal(c) ? CUP_FINAL : e.seasonType?.type ?? c.season?.type ?? null,
      teams: (c.competitors || []).map((k) => k.team?.displayName).filter(Boolean),
      home: (c.competitors || []).find((k) => k.homeAway === "home")?.team?.displayName || null,
      away: (c.competitors || []).find((k) => k.homeAway === "away")?.team?.displayName || null,
      winner: (c.competitors || []).find((k) => k.winner === true)?.team?.displayName || null,   // 0.286.0: for the record check's own check of ESPN (results.js diagnoseRecord)
      // 0.203.0: where it is played (the city, and a neutral site), for the runs of games in a different city
      city: c.venue?.address?.city || null,
      neutral: c.neutralSite === true,
    });
  }
  return out;
}

// Map ESPN stat keys to ours. Combined "made-attempted" keys are split.
const BOX_KEYS = {
  minutes: ["min"], points: ["pts"], rebounds: ["reb"], totalRebounds: ["reb"], assists: ["ast"],
  turnovers: ["tov"], steals: ["stl"], blocks: ["blk"], offensiveRebounds: ["oreb"],
  defensiveRebounds: ["dreb"], fouls: ["pf"],
  "fieldGoalsMade-fieldGoalsAttempted": ["fgm", "fga"],
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"],
};

function readStatRow(keys, values) {
  const s = {};
  keys.forEach((k, i) => {
    const ours = BOX_KEYS[k];
    if (!ours) return;
    const parts = String(values?.[i] ?? "").split("-");
    ours.forEach((o, j) => {
      const n = Number(parts[j]);
      if (parts[j] !== undefined && parts[j] !== "" && Number.isFinite(n)) s[o] = n;
    });
  });
  return s;
}

/**
 * /summary?event=:id -> { final, date, players: [{ id, name, team, started, played, stats }] }
 * `played` is false for DNPs and for rows with no minutes. `dnpReason` is ESPN's reason for a DNP ("COACH'S DECISION",
 * "RIGHT SOLEUS STRAIN", "SUSPENDED BY LEAGUE"…), null when he played or ESPN gives none.
 */
export function readBox(json) {
  const header = json?.header?.competitions?.[0];
  const players = [];
  const warnings = [];
  for (const side of json?.boxscore?.players || []) {
    const team = teamFromText(side?.team?.displayName || "") || side?.team?.abbreviation || null;
    const block = side?.statistics?.[0];
    const keys = block?.keys || [];
    if (!keys.length) { warnings.push(`no stat keys for ${team}`); continue; }
    for (const a of block.athletes || []) {
      const stats = readStatRow(keys, a.stats);
      const played = !a.didNotPlay && Array.isArray(a.stats) && a.stats.length > 0 && (stats.min ?? 0) > 0;
      const dnpReason = played ? null : (typeof a.reason === "string" && a.reason.trim()) || null;
      players.push({ id: String(a.athlete?.id), name: a.athlete?.displayName, team, started: a.starter === true, played, dnpReason, stats });
    }
  }
  return {
    id: json?.header?.id ? String(json.header.id) : null,
    date: header?.date ? etDate(header.date) : null,
    final: header?.status?.type?.completed === true,
    players,
    warnings,
  };
}

const CAREER_KEYS = {
  gamesPlayed: ["gp"], gamesStarted: ["gs"],
  "fieldGoalsMade-fieldGoalsAttempted": ["fgm", "fga"],
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"],
  offensiveRebounds: ["oreb"], defensiveRebounds: ["dreb"], totalRebounds: ["reb"],
  assists: ["ast"], blocks: ["blk"], steals: ["stl"], fouls: ["pf"], turnovers: ["tov"], points: ["pts"],
};

function readCareerRow(names, values) {
  const s = {};
  names.forEach((k, i) => {
    const ours = CAREER_KEYS[k];
    if (!ours) return;
    const parts = String(values?.[i] ?? "").replace(/,/g, "").split("-");
    ours.forEach((o, j) => {
      const n = Number(parts[j]);
      if (parts[j] !== undefined && parts[j] !== "" && Number.isInteger(n)) s[o] = n;
    });
  });
  return s;
}

/**
 * /athletes/:id/stats -> regular-season career.
 *   rows:   one per season per team (traded seasons have several), never the
 *           "YYYY-YY Totals" summary rows, so rows can be summed safely
 *   career: ESPN's own career totals line
 * Counting stats come from the "totals" table; games played/started (whole
 * numbers) from the "averages" table, matched by season + team, not position.
 */
export function readCareer(json) {
  const warnings = [];
  const cats = json?.categories || [];
  const totals = cats.find((c) => c.name === "totals");
  const avgs = cats.find((c) => c.name === "averages");
  if (!totals) return { rows: [], career: null, warnings: [] }; // no NBA regular-season games yet
  const key = (s) => `${s?.season?.year ?? s?.season?.displayName}|${s?.teamId ?? s?.teamSlug}`;
  const isSummary = (s) => !s?.teamId || /totals/i.test(String(s?.teamSlug || ""));
  const gpBy = new Map();
  for (const s of avgs?.statistics || []) {
    const r = readCareerRow(avgs.names || [], s.stats);
    gpBy.set(key(s), { gp: r.gp, gs: r.gs });
  }
  const rows = [];
  for (const s of totals.statistics || []) {
    if (isSummary(s)) continue;
    const r = readCareerRow(totals.names || [], s.stats);
    const g = gpBy.get(key(s));
    if (g?.gp != null) r.gp = g.gp;
    if (g?.gs != null) r.gs = g.gs;
    rows.push({ season: s.season?.displayName || null, teamId: String(s.teamId), team: s.teamSlug || null, stats: r });
  }
  const career = readCareerRow(totals.names || [], totals.totals);
  if (avgs?.totals) {
    const g = readCareerRow(avgs.names || [], avgs.totals);
    if (g.gp != null) career.gp = g.gp;
    if (g.gs != null) career.gs = g.gs;
  }
  // Internal consistency: the per-team rows must add up to ESPN's own career line.
  for (const k of ["pts", "reb", "ast", "gp"]) {
    const sum = rows.reduce((a, r) => a + (r.stats[k] || 0), 0);
    if (career[k] != null && sum !== career[k]) warnings.push(`ESPN season rows add to ${sum} ${k} but its career line says ${career[k]}`);
  }
  return { rows, career, warnings };
}

const LOG_KEYS = {
  minutes: ["min"], totalRebounds: ["reb"], assists: ["ast"], blocks: ["blk"], steals: ["stl"],
  fouls: ["pf"], turnovers: ["tov"], points: ["pts"],
  "fieldGoalsMade-fieldGoalsAttempted": ["fgm", "fga"],
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"],
};

/**
 * /athletes/:id/gamelog?season=YYYY -> games grouped by ESPN season type
 * ("Regular Season", "Play In Regular Season", "Postseason", "Preseason").
 * Play-in games are their own type here and are NOT in ESPN's season rows
 * (checked 2026-11-09 against three players' 2025-26 rows). No offensive or
 * defensive rebounds or starts in game logs.
 */
export function readGameLog(json) {
  const names = json?.names || [];
  const events = json?.events || {};
  const types = [];
  for (const st of json?.seasonTypes || []) {
    const games = [];
    for (const c of st.categories || []) {
      for (const e of c.events || []) {
        // 0.145.1: ESPN files the All-Star games under "Regular Season" (Curry's two on 2/16/25, "NBA All-Star - Semifinals"
        // and "- Championship"): they made his made-three run 104 here, 102 on Basketball-Reference. Not NBA games: left out.
        if (/all-star|rising stars/i.test(events[e.eventId]?.eventNote || "")) continue;
        const s = {};
        names.forEach((k, i) => {
          const ours = LOG_KEYS[k];
          if (!ours) return;
          const parts = String(e.stats?.[i] ?? "").split("-");
          ours.forEach((o, j) => { const n = Number(parts[j]); if (parts[j] !== undefined && parts[j] !== "" && Number.isFinite(n)) s[o] = n; });
        });
        games.push({ id: String(e.eventId), date: etDate(events[e.eventId]?.gameDate), stats: s });
      }
    }
    types.push({ name: st.displayName || "", playIn: /play.?in/i.test(st.displayName || ""), games });
  }
  return { types };
}

/**
 * /injuries -> Map-like object { [athleteId]: { name, team, status, comment, returnDate, updated } }.
 * ESPN's statuses are "Out" and "Day-To-Day" (no Questionable/Probable grades;
 * the NBA's official injury report has those).
 */
export function readInjuries(json) {
  const out = {};
  for (const t of json?.injuries || []) {
    for (const i of t.injuries || []) {
      const href = (i.athlete?.links || []).map((l) => l.href).find((h) => /\/id\/\d+/.test(h || "")) || "";
      const id = (/\/id\/(\d+)/.exec(href) || [])[1] || (i.athlete?.id ? String(i.athlete.id) : null);
      if (!id) continue;
      out[id] = {
        name: i.athlete?.displayName || null,
        team: teamFromText(i.athlete?.team?.displayName || t.displayName || ""),
        status: i.status || null,
        comment: i.shortComment || null,
        returnDate: i.details?.returnDate || null,
        updated: i.date || null,
      };
    }
  }
  return { players: out };
}

/** /scoreboard?dates=YYYYMMDD -> the day's games with both teams as our tricodes. */
export function readScoreboard(json) {
  const games = [];
  for (const e of json?.events || []) {
    const c = e?.competitions?.[0];
    if (!c || !e.id) continue;
    const comp = (h) => c.competitors?.find((k) => k.homeAway === h);
    const side = (h) => comp(h)?.team?.displayName || null;
    const home = side("home"), away = side("away");
    const score = (h) => { const v = Number(comp(h)?.score); return Number.isFinite(v) ? v : null; };
    const quarters = (h) => (comp(h)?.linescores || []).map((l) => Number(l.value)).filter(Number.isFinite);
    const rec = (h) => { const m = /^(\d+)-(\d+)$/.exec((comp(h)?.records || []).find((r) => r.type === "total")?.summary || ""); return m ? [+m[1], +m[2]] : null; };
    games.push({
      id: String(e.id), date: etDate(e.date || c.date), start: e.date || c.date || null,
      home, away, homeTri: teamFromText(home || ""), awayTri: teamFromText(away || ""),
      seasonType: isCupFinal(c) ? CUP_FINAL : e.season?.type ?? null, state: c.status?.type?.state || null,
      // Results (for team situations): final score and points by period, OT periods included.
      final: c.status?.type?.completed === true, periods: c.status?.period ?? null, neutral: c.neutralSite === true,
      homeScore: score("home"), awayScore: score("away"), homeQ: quarters("home"), awayQ: quarters("away"),
      // Each team's season record as ESPN prints it (after the game once it's final): the results store is checked against it (0.72).
      homeRec: rec("home"), awayRec: rec("away"),
      // National broadcasts as ESPN lists them (0.65: flex tracking).
      tv: [...new Set([...(c.broadcasts || []).filter((b) => String(b.market).toLowerCase() === "national").flatMap((b) => b.names || []),
        ...(c.geoBroadcasts || []).filter((b) => String(b.market?.type).toLowerCase() === "national" && (b.type?.shortName || "TV") === "TV").map((b) => b.media?.shortName).filter(Boolean)])],
    });
  }
  // Every date with games this season (preseason included), as Eastern dates.
  const calendar = (json?.leagues?.[0]?.calendar || []).map((d) => (typeof d === "string" ? d : d?.startDate || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  return { games, calendar, season: json?.leagues?.[0]?.season?.year ?? null };
}

/**
 * One finished game, reduced to what team situations and ratings need:
 * each side's team box totals, and the clutch-time scoring.
 *
 * Box: [fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf].
 * Clutch time (the NBA's definition): the last 5 minutes of the 4th quarter or
 * overtime with the score within 5 points. A play counts when the score before
 * it was within 5. `clutch` is null when the game never had clutch time (or
 * when scoreOk is false: the play-by-play doesn't add up to the final score),
 * else the points each side scored in it.
 */
export const TEAM_BOX_KEYS = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];
const TEAM_STAT = {
  "fieldGoalsMade-fieldGoalsAttempted": ["fgm", "fga"], "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"], offensiveRebounds: ["oreb"], defensiveRebounds: ["dreb"],
  assists: ["ast"], steals: ["stl"], blocks: ["blk"], totalTurnovers: ["tov"], fouls: ["pf"],
};
export function clockSeconds(s) {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const m = t.match(/^(\d+):(\d{1,2})(?:\.\d+)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
/** The score at the start of each period from the line score, when it adds up to the final: { [period]: [home, away], lines }. */
export function periodStarts(home, away, finalH, finalA) {
  const lineOf = (c) => (c?.linescores || []).map((l) => Number(l.displayValue ?? l.value));
  const lh = lineOf(home), la = lineOf(away);
  const sum = (xs) => xs.reduce((s, x) => s + x, 0);
  if (lh.length < 4 || lh.length !== la.length || !lh.every(Number.isFinite) || !la.every(Number.isFinite) || sum(lh) !== finalH || sum(la) !== finalA) return null;
  const out = { lines: { h: lh, a: la } };
  for (let n = 1; n <= lh.length; n++) out[n] = [sum(lh.slice(0, n - 1)), sum(la.slice(0, n - 1))];
  return out;
}
export function readGameDetail(json) {
  const header = json?.header?.competitions?.[0];
  const sideOf = (homeAway) => header?.competitors?.find((c) => c.homeAway === homeAway);
  const box = {};
  for (const t of json?.boxscore?.teams || []) {
    const v = {};
    for (const s of t.statistics || []) {
      const keys = TEAM_STAT[s.name];
      if (!keys) continue;
      String(s.displayValue ?? "").split("-").forEach((x, i) => { if (keys[i]) v[keys[i]] = Number(x); });
    }
    const ha = t.homeAway || (String(t.team?.id) === String(sideOf("home")?.team?.id) ? "home" : "away");
    box[ha] = TEAM_BOX_KEYS.map((k) => (Number.isFinite(v[k]) ? v[k] : null));
  }
  // The running score is rebuilt from scoring plays (points and team), not read
  // from each play's score fields: ESPN's play scores can jump back and forth
  // (Minnesota at Cleveland, 10/26, overtime: 113-116, 113-113, 113-116...),
  // which made 55 "clutch points" out of nothing. The rebuilt score must end at
  // the final score, or the game's clutch numbers are not used (scoreOk false).
  const homeId = String(sideOf("home")?.team?.id ?? ""), awayId = String(sideOf("away")?.team?.id ?? "");
  const finalH = Number(sideOf("home")?.score), finalA = Number(sideOf("away")?.score);
  // 0.145.0: the line score, when it adds up to the final, sets the score at the start of each period. ESPN's plays can be
  // short a basket (NYK at MIN, 11/19: a Minnesota 2 missing in the 1st quarter); then only that period is off, and a
  // game whose 4th quarter and overtimes add up still has its clutch and 4th-quarter lines (tailOk).
  // Only when the plays never reach the final: a basket the plays log a period late (POR at LAL, 11/6: a Portland 2 in the 1st
  // quarter's line score that the plays only reach by the end of the 3rd) catches up by itself, and resetting there would count it twice.
  let rawH = 0, rawA = 0;
  for (const p of json?.plays || []) {
    const pts = p?.scoringPlay ? Number(p.scoreValue) || 0 : 0, team = String(p?.team?.id ?? "");
    if (pts > 0) { if (team === homeId) rawH += pts; else if (team === awayId) rawA += pts; }
  }
  const reaches = rawH === finalH && rawA === finalA;
  const starts = reaches ? null : periodStarts(sideOf("home"), sideOf("away"), finalH, finalA);
  let clutch = null, h = 0, a = 0, seen = 0, per0 = 0;
  const byPer = {};
  for (const p of json?.plays || []) {
    const per = p?.period?.number ?? 0;
    if (per !== per0) { per0 = per; if (starts?.[per]) [h, a] = starts[per]; }
    const sec = clockSeconds(p?.clock?.displayValue);
    const pts = p?.scoringPlay ? Number(p.scoreValue) || 0 : 0;
    const team = String(p?.team?.id ?? "");
    const inClutch = per >= 4 && sec != null && sec <= 300 && Math.abs(h - a) <= 5;
    if (inClutch) clutch ??= { home: 0, away: 0 };
    if (pts > 0 && (team === homeId || team === awayId)) {
      if (inClutch) clutch[team === homeId ? "home" : "away"] += pts;
      const b = (byPer[per] ??= [0, 0]);
      if (team === homeId) { h += pts; b[0] += pts; } else { a += pts; b[1] += pts; }
    }
    seen++;
  }
  const scoreOk = seen > 0 && reaches;
  // Periods whose plays add up to the line score; the game's tail (4th quarter on) is usable when every one of them does.
  const lines = starts ? starts.lines : null;
  const badPeriods = lines ? lines.h.map((_, i) => i + 1).filter((n) => (byPer[n]?.[0] ?? 0) !== lines.h[n - 1] || (byPer[n]?.[1] ?? 0) !== lines.a[n - 1]) : null;
  const tailOk = !scoreOk && seen > 0 && !!badPeriods && badPeriods.length > 0 && badPeriods.every((n) => n < 4);
  const usable = scoreOk || tailOk;
  return {
    id: json?.header?.id ? String(json.header.id) : null,
    final: header?.status?.type?.completed === true,
    home: box.home || null, away: box.away || null,
    plays: seen, clutch: usable ? clutch : null, scoreOk, tailOk, badPeriods: badPeriods && badPeriods.length ? badPeriods : null,
    // Player lines in clutch time (see pbp.js); only when the game had clutch time.
    clutchPlayers: usable && clutch ? clutchPlayers(json, { homeId, awayId }, { starts }) : null,
    q4Players: usable ? windowPlayers(json, { homeId, awayId }, WINDOWS.q4, { starts }) : null,
    // 0.187.0 (the user, 11/28: "build it", of every quarter per player): the 1st, 2nd and 3rd quarters, only when every
    // period's plays add up (a period short a basket would give someone's quarter wrong).
    periodPlayers: scoreOk ? [1, 2, 3].map((k) => windowPlayers(json, { homeId, awayId }, { inPeriod: (per) => per === k, cap: () => 720, close: false }, { starts })) : null,
    players: readPlayerBox(json, homeId),
    // 0.95: scoring by type (misc.js): paint, fast break, off turnovers, second chance.
    misc: readGameMisc(json),
  };
}

/**
 * Every player listed in the box score: { id: { side, name, starter, min, dnp, s } }
 * s = [pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, ast, tov, stl, blk, oreb, dreb, pf, pm]
 * (PLAYER_BOX_KEYS). A player listed but not used (DNP) has min 0 and dnp true.
 *
 * 0.181.0, a game counts only if he played in it. ESPN's box score right after a final can list a player who sat out
 * with a line of zeros and no did-not-play mark (Damian Lillard, GSW @ POR 11/27/26: out with a calf injury, read at
 * 12:49 AM as "in the game, 0 minutes", and shown as his first scoreless game in 598; ESPN marked him DNP later).
 * Two more had been counted the same way since October (Pacome Dadiet 10/23, Nique Clifford 11/25: minutes "--").
 * So a line with 0 minutes is a game played (zero) only with proof he was on the floor from the same summary: a
 * number in his line (the plus-minus included), or his name in a substitution play (in or out). Without it he did not
 * play (dnp, with unproven set so the build can say so). Every real few-seconds game this season has that proof.
 * 0.184.0: a substitution, not any play. A player on the bench can be named in a technical foul or an ejection (Chris
 * Paul, 1/19/07: 0 minutes, a technical and an ejection, no substitution) and that is not a game. Joe Ingles, 11/15/24, in
 * to inbound the ball and out with nothing in his line, is one (the user, 11/28: "those games count as played").
 */
/** The ids of every player named in a substitution play, coming in or going out. */
export function playersInPlays(json) {
  const out = new Set();
  for (const p of json?.plays || []) {
    if (!/substitution/i.test(p?.type?.text || "") && !/ enters the game for /.test(p?.text || "")) continue;
    for (const x of p?.participants || []) { const id = String(x?.athlete?.id ?? ""); if (id) out.add(id); }
  }
  return out;
}
export const PLAYER_BOX_KEYS = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "tov", "stl", "blk", "oreb", "dreb", "pf", "pm"];
const PLAYER_STAT = {
  points: ["pts"], "fieldGoalsMade-fieldGoalsAttempted": ["fgm", "fga"], "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["fg3m", "fg3a"],
  "freeThrowsMade-freeThrowsAttempted": ["ftm", "fta"], rebounds: ["reb"], assists: ["ast"], turnovers: ["tov"], steals: ["stl"], blocks: ["blk"],
  offensiveRebounds: ["oreb"], defensiveRebounds: ["dreb"], fouls: ["pf"], plusMinus: ["pm"],
};
export function readPlayerBox(json, homeId) {
  const out = {}, inPlays = playersInPlays(json);
  for (const side of json?.boxscore?.players || []) {
    const home = String(side?.team?.id ?? "") === String(homeId);
    for (const st of side?.statistics || []) {
      const keys = st.keys || [];
      for (const a of st.athletes || []) {
        const id = String(a?.athlete?.id ?? "");
        if (!id || out[id]) continue;
        const v = {};
        let min = 0;
        (a.stats || []).forEach((raw, i) => {
          const k = keys[i];
          if (k === "minutes") { min = Number(raw) || 0; return; }
          const into = PLAYER_STAT[k];
          if (!into) return;
          String(raw).replace(/^\+/, "").split("-").forEach((x, j) => {
            if (into[j]) v[into[j]] = Number(x);
          });
          if (k === "plusMinus") v.pm = Number(String(raw).replace(/^\+/, ""));
        });
        const listed = !(a.didNotPlay === true || !(a.stats || []).length);          // ESPN gives him a line
        const proof = min > 0 ? "minutes" : PLAYER_BOX_KEYS.some((k) => Number.isFinite(v[k]) && v[k] !== 0) ? "line" : inPlays.has(id) ? "plays" : null;
        const dnp = !listed || !proof;
        out[id] = {
          side: home ? "home" : "away", name: a?.athlete?.displayName || null, starter: a.starter === true,
          min: dnp ? 0 : min, dnp, zero: !dnp && !(min > 0), s: PLAYER_BOX_KEYS.map((k) => (dnp ? 0 : Number.isFinite(v[k]) ? v[k] : 0)),
        };
        if (listed && !proof) out[id].unproven = true;                                // a line of zeros, nothing shows him on the floor
      }
    }
  }
  return out;
}
