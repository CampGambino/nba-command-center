import fs from "node:fs";
import path from "node:path";
import { readTeams, readRoster, readSchedule, readBox, readCareer, readGameLog, readInjuries, readScoreboard, readGameDetail } from "./parse.js";
import { readGameMisc } from "./misc.js";
import { readByAthlete } from "../situations/statchanges.js";
import { applySeasonLineFixes } from "./linefixes.js";

/**
 * ESPN client with an on-disk cache under <dataDir>/espn/.
 *
 * - Never throws: every call returns { ok, data, error, warnings, fromCache, stale }.
 * - Fresh cache is used without a request. If ESPN can't be reached, an older
 *   cached copy is returned marked `stale` with a warning, so a PC that wakes
 *   up offline still has yesterday's numbers (and says so).
 * - A final box score never changes, so it is cached forever.
 * - Requests are spaced (default 250 ms) to stay polite.
 */
const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba";
const HOUR = 3600e3;

// What is kept of each feed (logos, links and play-by-play are dropped).
export const SHRINK = {
  box: (d) => ({ header: d?.header, boxscore: d?.boxscore }),
  gameLog: (d) => ({
    names: d?.names,
    events: Object.fromEntries(Object.entries(d?.events || {}).map(([k, e]) => [k, { gameDate: e?.gameDate, ...(e?.eventNote ? { eventNote: e.eventNote } : {}) }])),
    seasonTypes: (d?.seasonTypes || []).map((t) => ({ displayName: t.displayName, categories: (t.categories || []).map((c) => ({ events: (c.events || []).map((e) => ({ eventId: e.eventId, stats: e.stats })) })) })),
  }),
  injuries: (d) => ({
    injuries: (d?.injuries || []).map((t) => ({
      displayName: t.displayName,
      injuries: (t.injuries || []).map((i) => ({
        status: i.status, date: i.date, shortComment: i.shortComment, details: { returnDate: i.details?.returnDate },
        athlete: { displayName: i.athlete?.displayName, team: { displayName: i.athlete?.team?.displayName }, links: (i.athlete?.links || []).filter((l) => /\/id\/\d+/.test(l.href || "")).slice(0, 1).map((l) => ({ href: l.href })) },
      })),
    })),
  }),
};

// 0.332.4: ESPN season lines settled as wrong (src/data/espn-season-line-fixes.json), read once.
let FIXES = null;
const lineFixesOnFile = () => {
  if (FIXES) return FIXES;
  try { FIXES = JSON.parse(fs.readFileSync(new URL("../data/espn-season-line-fixes.json", import.meta.url), "utf8")).fixes || []; } catch { FIXES = []; }
  return FIXES;
};

// 0.370.58 (the 12/21 audit, findings 3 and 9): a read that fails for a passing reason (the network, a timeout, a
// server error, a body cut off) is tried twice more before it counts as failed. One failed scoreboard read stopped a
// build's first step on 12/17, and a second in the next step would have published a page with no matchup lines. Not
// tried again: an answer ESPN means (404 and the like). At most RETRY_BUDGET second tries a run, so an outage cannot
// hold a build past its time limit (scripts/ci.js LIMIT_MIN): after that each read is tried once, as before. The waits
// and the budget are Claude's numbers. A client given its own fetch (the tests) does not retry unless asked.
export const RETRY_WAITS = [1500, 4000], RETRY_BUDGET = 12;
const passing = (status) => status >= 500 || status === 429 || status === 408;

export function createEspn({ dataDir, fetchImpl = fetch, now = () => Date.now(), spacingMs = 250, timeoutMs = 20000, lineFixes = null,
  retryWaits = fetchImpl === globalThis.fetch ? RETRY_WAITS : [], retryBudget = RETRY_BUDGET, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last = 0, budget = retryBudget, retried = 0, recovered = 0;
  const dir = path.join(dataDir, "espn");

  async function getJson(key, url, maxAgeMs, shrink = (d) => d) {
    const file = path.join(dir, `${key}.json`);
    let cached = null;
    try { cached = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* none or damaged: refetch */ }
    if (cached && (maxAgeMs === Infinity || now() - cached.fetchedAt < maxAgeMs)) {
      return { ok: true, data: cached.data, fromCache: true, stale: false, warnings: [] };
    }
    const wait = last + spacingMs - now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = now();
    let error;
    for (let attempt = 0; ; attempt++) {
      let again = true;
      error = undefined;
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), timeoutMs);
        let res, body;
        // The timeout covers the whole transfer, not just the headers.
        try {
          res = await fetchImpl(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 nba-command-center" } });
          if (res.ok) body = await res.text();
        } finally { clearTimeout(t); }
        if (!res.ok) { error = `HTTP ${res.status}`; again = passing(res.status); }
        else {
          const data = shrink(JSON.parse(body));
          try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const tmp = `${file}.${process.pid}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify({ fetchedAt: now(), url, data }));
            fs.renameSync(tmp, file);
          } catch { /* cache is best-effort */ }
          if (attempt) recovered++;
          return { ok: true, data, fromCache: false, stale: false, warnings: [] };
        }
      } catch (e) {
        error = e?.name === "AbortError" ? "timed out" : `network: ${e?.message || e}`;
      }
      if (!again || attempt >= retryWaits.length || budget <= 0) break;
      budget--; retried++;
      await sleep(retryWaits[attempt]);
      last = now();
    }
    if (cached) {
      const age = Math.round((now() - cached.fetchedAt) / HOUR);
      return { ok: true, data: cached.data, fromCache: true, stale: true, warnings: [`ESPN unreachable (${error}); using a copy from ${age}h ago`] };
    }
    return { ok: false, data: null, error: `ESPN ${key}: ${error}`, warnings: [] };
  }

  const wrap = async (key, url, maxAge, reader, shrink) => {
    const r = await getJson(key, url, maxAge, shrink);
    if (!r.ok) return r;
    try {
      const parsed = reader(r.data);
      return { ...r, data: parsed, warnings: [...r.warnings, ...(parsed?.warnings || [])] };
    } catch (e) {
      return { ok: false, data: null, error: `ESPN ${key}: unreadable (${e.message})`, warnings: r.warnings };
    }
  };

  return {
    /** 0.370.58: how many second tries this client has made, and how many reads they saved. */
    retries: () => ({ tried: retried, recovered }),
    teams: () => wrap("teams", `${BASE}/teams`, 7 * 24 * HOUR, readTeams),
    roster: (espnTeamId) => wrap(`roster-${espnTeamId}`, `${BASE}/teams/${espnTeamId}/roster`, 12 * HOUR, (j) => ({ players: readRoster(j) })),
    schedule: (espnTeamId) => wrap(`schedule-${espnTeamId}`, `${BASE}/teams/${espnTeamId}/schedule`, 1 * HOUR, (j) => ({ games: readSchedule(j) })),
    // A box score is only cached forever once it is final.
    // Only the header and box score are kept (the full summary with play-by-play is ~400 KB a game).
    box: async (eventId) => {
      const shrink = SHRINK.box;
      const r = await wrap(`box-${eventId}`, `${BASE}/summary?event=${eventId}`, Infinity, readBox, shrink);
      // A cached copy of an unfinished game is refreshed (overwritten, never deleted).
      if (r.ok && !r.data.final && r.fromCache) return wrap(`box-${eventId}`, `${BASE}/summary?event=${eventId}`, 60e3, readBox, shrink);
      return r;
    },
    // A finished game reduced to team box totals and clutch-time scoring (a few
    // hundred bytes kept, not the ~450 KB summary). Ask only for final games.
    detail: async (eventId) => {
      // 0.187.0: detail2- (the reduced copy now keeps the 1st-3rd quarters; an older copy has none)
      const r = await wrap(`detail2-${eventId}`, `${BASE}/summary?event=${eventId}`, Infinity, (d) => d, readGameDetail);
      if (r.ok && !r.data.final && r.fromCache) return wrap(`detail2-${eventId}`, `${BASE}/summary?event=${eventId}`, 60e3, (d) => d, readGameDetail);
      return r;
    },
    // 0.319.0: the same, never from the saved copy: a finished game read again for corrections (src/situations/results.js)
    detailFresh: (eventId) => wrap(`detail2-${eventId}`, `${BASE}/summary?event=${eventId}`, 0, (d) => d, readGameDetail),
    // 0.319.0: every player's season totals in one list (10 pages of 50 on 12/11/26), for the nightly check of the
    // store's sums (src/situations/statchanges.js). `season` is the ending year.
    seasonTotals: async (season) => {
      const players = {}, warnings = [];
      for (let page = 1, pages = 1; page <= pages && page <= 30; page++) {
        const r = await wrap(`totals-${season}-${page}`, `${WEB}/statistics/byathlete?region=us&lang=en&contentorigin=espn&isqualified=false&page=${page}&limit=50&sort=offensive.avgPoints%3Adesc&season=${season}&seasontype=2`, 3 * HOUR, readByAthlete, (j) => ({ pagination: j.pagination, categories: (j.categories || []).map((c) => ({ name: c.name, names: c.names })), athletes: (j.athletes || []).map((a) => ({ athlete: { id: a.athlete?.id }, categories: (a.categories || []).map((c) => ({ name: c.name, totals: c.totals })) })) }));
        if (!r.ok) return { ok: false, data: null, error: r.error, warnings };
        Object.assign(players, r.data.players); pages = r.data.pages; warnings.push(...(r.warnings || []));
      }
      return { ok: true, data: { players }, warnings };
    },
    // 0.95: scoring by type for a game whose detail was kept before that was read (the same summary, its own cache
    // key: a cached detail is the reduced one and has no play-by-play left to read again).
    misc: (eventId) => wrap(`misc-${eventId}`, `${BASE}/summary?event=${eventId}`, Infinity, (d) => d, (j) => ({ final: j?.header?.competitions?.[0]?.status?.type?.completed === true, misc: readGameMisc(j) })),
    scoreboard: (isoDate) => wrap(`scoreboard-${isoDate}`, `${BASE}/scoreboard?dates=${isoDate.replace(/-/g, "")}`, 10 * 60e3, readScoreboard),
    injuries: () => wrap("injuries", `${BASE}/injuries`, 1 * HOUR, readInjuries, SHRINK.injuries),
    // Past seasons don't change: cache for a week. `season` is the ending year (2026 = 2025-26).
    // 0.145.1: log2- so week-old cached logs (kept without eventNote) are read again and the All-Star games can be left out
    gameLog: (athleteId, season) => wrap(`log2-${athleteId}-${season}`, `${WEB}/athletes/${athleteId}/gamelog?season=${season}`, 7 * 24 * HOUR, readGameLog, SHRINK.gameLog),
    // This season's log, fresh: whether today's finished game has reached ESPN's totals yet (src/registry/track.js, todayPlayed).
    gameLogNow: (athleteId, season) => wrap(`lognow-${athleteId}-${season}`, `${WEB}/athletes/${athleteId}/gamelog?season=${season}`, 10 * 60e3, readGameLog, SHRINK.gameLog),
    // 0.332.4 (the user, 12/14: "you can fix the corrected season lines if they are correct"): a season line settled as
    // wrong is corrected here, on the way out, while ESPN still shows it (src/espn/linefixes.js). The saved copy stays ESPN's.
    career: async (athleteId) => {
      const r = await wrap(`career-${athleteId}`, `${WEB}/athletes/${athleteId}/stats`, 6 * HOUR, readCareer);
      return r.ok ? { ...r, data: applySeasonLineFixes(r.data, athleteId, lineFixes || lineFixesOnFile()) } : r;
    },
  };
}
