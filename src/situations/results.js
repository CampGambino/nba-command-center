/**
 * Season results, one compact row per finished regular-season game, kept in a
 * store that survives between runs (history/results-<season>.json), so a run
 * only asks ESPN for dates it hasn't finished collecting.
 *
 * Store: { season, dates: { "YYYY-MM-DD": { complete, games: [row] } } }
 * Row:   { id, d, h, a, hs, as, hq: [pts by period], aq: [...], ot, n, hb, ab, cl, x }
 *        h/a = home/away tricode, hs/as = final score, ot = overtime periods,
 *        n = neutral site. From the game's summary (filled in once, x = 1):
 *        hb/ab = team box totals (see TEAM_BOX_KEYS in espn/parse.js),
 *        cl = [home, away] points in clutch time, or 0 if it had none,
 *        cp = clutch-time player lines (see espn/pbp.js; names in store.names),
 *        q4 = 4th-quarter player lines (same shape), pl = every player's box line.
 *        z = (0.142.7) players in the game with 0 minutes who weren't DNPs (a few seconds on the floor); none → no z.
 *        pq = (0.145.0) periods before the 4th whose plays don't add up to the line score (the game is still counted).
 *        A summary whose box doesn't add up to the final score is not used.
 *        0.95, scoring by type (espn/misc.js): m = [home, away], each [paint, fast break, off turnovers, second
 *        chance]; mp = { espnId: [0 home | 1 away, paint, second chance, off turnovers] } when the play-by-play
 *        count agrees with ESPN's paint totals (mq = 1), else no mp (mq = 0).
 *
 * A date is complete once every regular-season game on it is final (or it is
 * 3+ days old: a game still not final then was postponed). A date ESPN
 * can't answer is left out (not marked complete), so the next run asks again.
 *
 * Stat corrections (the user, 11/13: the league posts them within a day or two): a game's summary is read
 * again once a day for RECHECK_DAYS days after it was played (row.xd = the day it was last read). A failed
 * re-read keeps what we had. Changed games are listed in store.corrected (this run only).
 * 0.181.0: and on every build of the day after it was played (the first reading, minutes after the final, is the
 * least settled one).
 */
import { snapshot, diffRow } from "./statchanges.js";
export const RECHECK_DAYS = 7;   // 0.319.0: 3 until 12/11/26. Four games were corrected by ESPN after their last read (the overnight audit); ESPN says a league adjustment can show up to 7 days after a game
/**
 * 0.287.1: the notes about a game that were handled where they were raised, with nothing left for a reader to do. They
 * go to the build's log and the diagnostic (tools/diagnose.mjs), never to the home page's warning box. The user's
 * rulings, one a kind: 11/20 (0.136.4), of a game whose box score is kept while ESPN's plays don't add up: "ESPN's gap,
 * not a build problem"; 12/1 (0.206.1), of a zero line not counted as a game played: "error"; 12/8, of "ESPN's
 * play-by-play is short in period N" (the game is counted and its score set back on ESPN's own line score), when asked
 * whether it should move to the log "so the box only ever shows what could not be fixed": "i concur with your view".
 * scripts/situations.js sends a warning that matches to the log. A test holds each sentence below to it.
 */
export const LOG_ONLY = /box score kept|not counted as a game played|counted, the score set back on the line score at each period/;
export const QPV = 2, QPV_SWEEP = 60;   // 0.362.0: the reader's version on a row (2: missed heaves left out), and how many older rows a build reads again
export const QP_KEYS = 8;   // 0.187.0: sec, pts, fgm, fga, fg3m, fg3a, ftm, fta, for each of the 1st-3rd quarters (row.qp)
/**
 * 0.142.7: row.z = players who got in but logged 0 minutes (ESPN gave them a stat line, not a DNP); none → no z.
 * 0.181.0: only with proof he was on the floor (src/espn/parse.js readPlayerBox); row.zp = 1 says the row was read under
 * that rule. A row with a z and no zp was read before it and is read once more (collectResults). Returns the names of
 * the players ESPN listed with a line of zeros and nothing to show they played, for the build log.
 */
export function setZero(row, players) {
  const z = Object.entries(players || {}).filter(([, x]) => x.zero).map(([id]) => id);
  if (z.length) row.z = z; else delete row.z;
  row.zp = 1;
  return Object.entries(players || {}).filter(([, x]) => x.unproven).map(([id, x]) => x.name || id);
}
const notProven = (row, names, warnings) => { if (names.length) warnings.push(`game ${row.id} (${row.d} ${row.a} @ ${row.h}): ESPN lists ${names.join(", ")} with a line of zeros and no did-not-play mark, and nothing shows him on the floor (no number in his line, no play with his name): not counted as a game played`); };
export const QUARTER_DAYS = 10;
// 0.111: the NBA Cup's title game counts in no record or statistic. ESPN files it under the regular season; the reader
// (src/espn/parse.js isCupFinal) recognises it by ESPN's own label and gives it another season type, so it never gets
// here. This is the second lock, by date: no other game is played on the day of the final. 2026-12-11 was confirmed by
// the user (11/18/26) and is the one game ESPN's schedule lists that day, labelled "NBA Cup Championship".
export const CUP_TITLE_DATES = new Set(["2023-12-09", "2024-12-17", "2025-12-16", "2026-12-11"]);
/**
 * 0.166.0: the play-in tournament's dates. ESPN's game logs file these games as regular season (type 2), and so does
 * src/data/player-logs-history.json.gz; the NBA and Basketball-Reference count them in neither the regular season nor
 * the playoffs. Found 11/25/26 against Basketball-Reference's list of active 10+ point runs: Kevin Durant, Kawhi Leonard,
 * Darius Garland, Tyrese Maxey and Deni Avdija were each one game long, each with one play-in game inside his run. Only
 * play-in games are played on these days. Add each April's three dates when the schedule is out.
 */
export const PLAY_IN_DATES = new Set(["2020-08-15", "2021-05-18", "2021-05-19", "2021-05-20", "2021-05-21", "2022-04-12", "2022-04-13", "2022-04-15", "2023-04-11", "2023-04-12", "2023-04-14",
  "2024-04-16", "2024-04-17", "2024-04-19", "2025-04-15", "2025-04-16", "2025-04-18", "2026-04-14", "2026-04-15", "2026-04-17"]);
export function rowFromGame(g) {
  if (!g.final || g.seasonType !== 2 || !g.homeTri || !g.awayTri) return null;
  if (CUP_TITLE_DATES.has(g.date)) return null;
  if (g.homeScore == null || g.awayScore == null || g.homeScore === g.awayScore) return null;
  return {
    id: g.id, d: g.date, h: g.homeTri, a: g.awayTri, hs: g.homeScore, as: g.awayScore,
    hq: g.homeQ, aq: g.awayQ, ot: Math.max(0, (g.periods ?? 4) - 4), n: g.neutral || undefined,
  };
}

export async function collectResults({ espn, store, through, warnings = [], force = null }) {
  const out = store && store.dates ? store : { season: null, dates: {} };
  const probe = await espn.scoreboard(through);
  if (!probe.ok) { warnings.push(probe.error); return out; }
  out.season = probe.data.season ?? out.season;
  const dates = probe.data.calendar.filter((d) => d <= through);
  for (const d of dates) {
    if (out.dates[d]?.complete) continue;
    const sb = d === through ? probe : await espn.scoreboard(d);
    if (!sb.ok) { warnings.push(sb.error); continue; }
    const reg = sb.data.games.filter((g) => g.seasonType === 2);
    const rows = reg.map(rowFromGame).filter(Boolean);
    // A game never finished 3+ days later was postponed: the date is done anyway.
    const old = Date.parse(through) - Date.parse(d) >= 3 * 864e5;
    out.dates[d] = { complete: reg.every((g) => g.final) || old, games: rows };
  }
  // 0.78: the score by quarter is read again too. The first reading was kept for good, and ESPN moved three points of
  // GSW @ HOU (11/11) from the 3rd quarter to the 2nd afterwards (the user, 11/16: Houston "+111 in 2nd quarters" where
  // the league has +108). One scoreboard request a day covers that day's games: every day of the last QUARTER_DAYS on
  // each build, and the whole season once (out.qsweep).
  out.corrected = [];
  out.requartered = [];
  // 0.319.0: what each re-read changed (players, team totals, the final score), for docs/data/stat-changes.json.
  // `force` is a set of game ids to read again whatever their age (the season-totals check found a line that differs).
  out.changes = [];
  {
    const sweep = out.qsweep !== 1;
    let allOk = true;
    for (const d of Object.keys(out.dates).sort()) {
      if (d >= through || !out.dates[d].complete || !out.dates[d].games.length) continue;
      if (!sweep && Date.parse(through) - Date.parse(d) > QUARTER_DAYS * 864e5) continue;
      const sb = await espn.scoreboard(d);
      if (!sb.ok) { warnings.push(sb.error); allOk = false; continue; }
      for (const g of sb.data.games) {
        const row = out.dates[d].games.find((r) => r.id === g.id);
        const now = row && rowFromGame(g);
        if (!now || !Array.isArray(now.hq) || !Array.isArray(now.aq) || now.hq.length < 4 || now.aq.length !== now.hq.length) continue;
        const sum = (q) => q.reduce((a, b) => a + (b || 0), 0);
        if (sum(now.hq) !== now.hs || sum(now.aq) !== now.as) continue; // a half-updated line score: wait for the next read
        if (JSON.stringify([row.hq, row.aq, row.hs, row.as]) === JSON.stringify([now.hq, now.aq, now.hs, now.as])) continue;
        out.requartered.push({ id: row.id, d, h: row.h, a: row.a, was: [row.aq, row.hq], now: [now.aq, now.hq] });
        row.hq = now.hq; row.aq = now.aq; row.ot = now.ot;
        if (row.hs !== now.hs || row.as !== now.as) {   // a changed final: read the box again
          out.changes.push(...diffRow({ hs: row.hs, as: row.as, pl: {} }, { id: row.id, d: row.d, h: row.h, a: row.a, hs: now.hs, as: now.as, pl: {} }));
          row.hs = now.hs; row.as = now.as; row.x = 0;
        }
      }
    }
    if (sweep && allOk) out.qsweep = 1;
  }
  // Fill in box totals and clutch scoring for games that don't have them yet, and re-read recent ones.
  let swept = 0;
  for (const d of Object.keys(out.dates).sort()) {
    for (const row of out.dates[d].games) {
      // 0.181.0: last night's games (row.d === through) are read again on every build of the day, not left as first read
      // until tomorrow. ESPN's box score minutes after a final is not settled: on 11/27/26 it had Damian Lillard (out
      // injured) in GSW @ POR with a line of zeros, and a three in MIL @ DET on the wrong player, both put right within
      // the hour and both on the site as first read.
      const fresh = !!row.x && row.d === through;
      const recheck = fresh || (row.x && row.d < through && Date.parse(through) - Date.parse(row.d) <= RECHECK_DAYS * 864e5 && row.xd !== through);
      // 0.181.0: a row whose few-seconds marks (z) were set before they needed proof is read once more.
      // 0.187.0: and a row read before every quarter was kept (row.qpv) is read once more, to keep its 1st-3rd quarters.
      // 0.362.0: and a row read before a missed heave stopped counting as his attempt (qpv under QPV) is read once more,
      // QPV_SWEEP games a build, oldest first, so the clutch, 4th-quarter and quarter lines of the whole season agree with it.
      const old = !!(row.x && row.qpv && row.qpv < QPV && swept < QPV_SWEEP);
      if (old) swept++;
      const zsweep = !!(row.x && ((row.z && !row.zp) || !row.qpv || old));
      const forced = !!(row.x && force && force.has(String(row.id)));
      if (row.x && !recheck && !zsweep && !forced) continue;
      const prev = snapshot(row);   // 0.319.0: the game as stored, to say what this read changes
      const before = recheck || zsweep || forced ? JSON.stringify([row.hb, row.ab, row.pl, [...(row.z || [])].sort()]) : null;
      // 0.319.0: a re-read of an earlier night never takes the saved copy (the 7-day window no longer rests on the
      // saved copies being cleared first; a forced game can be any age)
      const r = await (((recheck && !fresh) || forced) && espn.detailFresh ? espn.detailFresh : espn.detail)(row.id);
      if (!r.ok) { warnings.push(r.error); continue; }
      const g = r.data;
      if (!g.final || !g.home || !g.away || !g.plays) { warnings.push(`game ${row.id} (${row.d} ${row.a} @ ${row.h}): summary incomplete`); continue; }   // 0.286.0: the game is named, not only its id
      if (pointsOf(g.home) !== row.hs || pointsOf(g.away) !== row.as) { warnings.push(`game ${row.id} (${row.d} ${row.a} @ ${row.h}): box totals ${pointsOf(g.home)}-${pointsOf(g.away)} don't match the final ${row.hs}-${row.as}`); continue; }
      // 0.132.0: a play-by-play that doesn't add up used to skip the whole game, box score included (NYK@MIN 11/19 sat
      // with no player lines for a day, so every season total and rank was one game short for 19 players). The box score
      // checks against the final on its own (above), so it is kept; only what the plays feed (clutch, 4th-quarter lines)
      // waits. row.x stays 0, so the game is read again on every build until the plays add up.
      if (!g.scoreOk && !g.tailOk) {
        warnings.push(`game ${row.id} (${row.d} ${row.a} @ ${row.h}): ESPN's play-by-play doesn't add up to the final score; box score kept, clutch and 4th-quarter lines not counted yet`);
        row.hb = g.home; row.ab = g.away;
        if (g.players) { row.pl = {}; for (const [id, x] of Object.entries(g.players)) { row.pl[id] = [x.side === "home" ? 0 : 1, x.starter ? 1 : 0, x.min, ...x.s]; if (x.name) (out.names ??= {})[id] = x.name; } notProven(row, setZero(row, g.players), warnings); }
        if (g.misc) setMisc(row, g.misc);
        out.changes.push(...diffRow(prev, row, out.names || {}));
        continue;
      }
      // 0.145.0: plays short a basket before the 4th quarter (NYK@MIN 11/19 sat out of every 4th-quarter and clutch table
      // for five days): the score is set back on the line score at each period, and the 4th quarter on is counted.
      if (!g.scoreOk && g.tailOk) { row.pq = g.badPeriods; warnings.push(`game ${row.id} (${row.d} ${row.a} @ ${row.h}): ESPN's play-by-play is short in period ${g.badPeriods.join(", ")} (not the 4th or overtime); counted, the score set back on the line score at each period`); }
      else delete row.pq;
      row.hb = g.home; row.ab = g.away;
      row.cl = g.clutch ? [g.clutch.home, g.clutch.away] : 0;
      // Clutch-time player lines: { ok: lineups were complete, p: { espnId: [0 home | 1 away, ...CLUTCH_KEYS] } }
      if (g.clutchPlayers) {
        row.cp = { ok: g.clutchPlayers.lineupOk ? 1 : 0, p: {} };
        for (const [id, x] of Object.entries(g.clutchPlayers.players)) {
          row.cp.p[id] = [x.team === "home" ? 0 : 1, ...x.s];
          if (x.name) (out.names ??= {})[id] = x.name;
        }
      }
      // 4th-quarter player lines (same shape as cp) and every player's box line:
      // pl = { espnId: [0 home | 1 away, starter 0/1, minutes, ...PLAYER_BOX_KEYS] }; minutes 0 = listed, didn't play,
      // except the ids in z (0.142.7): in the game for a few seconds, 0 minutes, ESPN didn't mark them DNP.
      // 0.187.0: the 1st, 2nd and 3rd quarters: qp = { p: { espnId: [0 home | 1 away, ...Q1, ...Q2, ...Q3] } }, each quarter
      // the first QP_KEYS of pbp.js's line (sec, pts, fgm, fga, fg3m, fg3a, ftm, fta). qpv = 1: read under this rule.
      if (g.periodPlayers) {
        row.qp = { p: {} };
        g.periodPlayers.forEach((w, k) => { for (const [id, x] of Object.entries(w.players)) { const r = (row.qp.p[id] ??= [x.team === "home" ? 0 : 1, ...Array(QP_KEYS * 3).fill(0)]); x.s.slice(0, QP_KEYS).forEach((v, i) => { r[1 + k * QP_KEYS + i] = v; }); } });
      } else delete row.qp;
      row.qpv = QPV;
      if (g.q4Players) {
        row.q4 = { ok: g.q4Players.lineupOk ? 1 : 0, p: {} };
        for (const [id, x] of Object.entries(g.q4Players.players)) {
          row.q4.p[id] = [x.team === "home" ? 0 : 1, ...x.s];
          if (x.name) (out.names ??= {})[id] = x.name;
        }
      }
      if (g.players) {
        row.pl = {};
        for (const [id, x] of Object.entries(g.players)) {
          row.pl[id] = [x.side === "home" ? 0 : 1, x.starter ? 1 : 0, x.min, ...x.s];
          if (x.name) (out.names ??= {})[id] = x.name;
        }
        notProven(row, setZero(row, g.players), warnings);
      }
      if (g.misc) setMisc(row, g.misc);
      row.x = 1;
      out.changes.push(...diffRow(prev, row, out.names || {}));
      if (recheck || zsweep || forced) { if (recheck) row.xd = through; if (JSON.stringify([row.hb, row.ab, row.pl, [...(row.z || [])].sort()]) !== before) out.corrected.push(row.id); }
      else row.xd = through;
    }
  }
  // 0.95: games read before scoring by type was kept get it from the same summary, MISC_BACKFILL a run (a summary is
  // ~450 KB), newest first so the season's ranks fill in from the games that matter most.
  let left = typeof espn.misc === "function" ? MISC_BACKFILL : 0;
  for (const row of allGames(out).filter((r) => r.x && !r.m).reverse()) {
    if (left-- <= 0) break;
    const r = await espn.misc(row.id);
    if (!r.ok) { warnings.push(r.error); continue; }
    if (r.data.final && r.data.misc) setMisc(row, r.data.misc);
  }
  return out;
}
export const MISC_BACKFILL = Number(globalThis.process?.env?.NCC_MISC_BACKFILL) || 130;
function setMisc(row, misc) {
  if (!misc.home || !misc.away || misc.home.slice(0, 3).some((v) => v == null) || misc.away.slice(0, 3).some((v) => v == null)) return;
  row.m = [misc.home, misc.away];
  row.mq = misc.ok ? 1 : 0;
  if (misc.ok && misc.players) row.mp = misc.players; else delete row.mp;
}

/** Points from box totals: 2 per field goal, 1 more per three, 1 per free throw. */
export const pointsOf = (b) => (b && b.every((v, i) => i > 5 || Number.isFinite(v)) ? 2 * b[0] + b[2] + b[4] : null);

export const allGames = (store) => Object.keys(store?.dates || {}).sort().flatMap((d) => store.dates[d].games);

/**
 * The store on disk: one file per date (history/results/<date>.json) plus
 * meta.json (season, player names). Finished dates never change, so a day's
 * commit adds a file or two instead of rewriting the whole season.
 * `fsImpl` is node:fs (passed in so this module stays browser-safe).
 */
export function loadStore(dir, fsImpl) {
  const meta = `${dir}/meta.json`;
  if (!fsImpl.existsSync(meta)) return null;
  const m = JSON.parse(fsImpl.readFileSync(meta, "utf8"));
  const dates = {};
  for (const f of fsImpl.readdirSync(dir)) {
    const d = f.match(/^(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
    if (d) dates[d] = JSON.parse(fsImpl.readFileSync(`${dir}/${f}`, "utf8"));
  }
  return { season: m.season ?? null, names: m.names || {}, qsweep: m.qsweep || undefined, dates };
}

/** Writes only files whose content changed; returns how many were written. */
export function saveStore(dir, store, fsImpl) {
  fsImpl.mkdirSync(dir, { recursive: true });
  let n = 0;
  const put = (file, text) => {
    if (fsImpl.existsSync(file) && fsImpl.readFileSync(file, "utf8") === text) return;
    fsImpl.writeFileSync(file, text);
    n++;
  };
  put(`${dir}/meta.json`, JSON.stringify({ season: store.season, names: store.names || {}, qsweep: store.qsweep || undefined }));
  for (const [d, v] of Object.entries(store.dates)) put(`${dir}/${d}.json`, JSON.stringify(v));
  return n;
}

/**
 * The store against ESPN's own records (0.72). A date is kept for good once ESPN calls its games final, so a short
 * or empty scoreboard answer on that one read would lose games without a sound. Every scoreboard game carries each
 * team's season record; for today's games not yet started it's the record through yesterday, for a final one it
 * includes that game. Returns [{ team, espn: "10-2", store: "9-2" }] for teams that differ.
 */
/**
 * 0.370.69 (the 12/21 audit, finding 15: with last night's scoreboard failing, the box said `history/results/2026-12-20.json`
 * "has to be deleted (Claude does this)" of a file that was never written; the next build reads such a day by itself).
 * The next step for a game our results lack or have wrong, by whether its day is stored: a stored day stays as it is
 * until its file is deleted; a day that is not stored is read by the next build, and nothing is needed from anyone.
 * days: the games' days. stored(day) -> boolean. -> { next, you } for complaint.js full().
 */
export function nextForDays(days, stored) {
  const file = (d) => `history/results/${d}.json`, kept = days.filter((d) => stored(d)), open = days.filter((d) => !stored(d));
  const del = kept.length ? `it stays until that day is read again: ${kept.map(file).join(", ")} ${kept.length === 1 ? "has" : "have"} to be deleted (Claude does this)` : "";
  const read = open.length ? `${open.map(file).join(", ")} ${open.length === 1 ? "is" : "are"} not stored yet, so the next build reads ${open.length === 1 ? "that day" : "those days"} by itself` : "";
  return { next: [del, read].filter(Boolean).join("; "), you: kept.length > 0 };
}

/**
 * 0.286.0: whose record is wrong, and which game. The user, 12/8/26, of the home page's warning box: "How do we fix the
 * error banner … so it is able to diagnose and find the right information?"; to "a check that compares two feeds tests
 * each feed first and names the one that fails … Next would be our results against ESPN's records": "Yes". Until now
 * recordCheck's finding was printed as "PHI is 13-3 on ESPN but 14-3 here (a game missing or extra; delete that date's
 * file in history/results to re-read it)" (11/21, with MIL beside it): no game, no telling which side was wrong.
 *
 *   our results against themselves   a game counted twice (one id twice, or the same two teams on one day)
 *   ESPN against itself              the finished regular-season games on its own schedule for the team against the
 *                                    record its scoreboard prints. When its schedule adds up to our record, the printed
 *                                    record is the one that is behind, and nothing here is wrong.
 *   then game by game                in our results and not finished on ESPN's schedule; finished there and not here;
 *                                    or in both with a different winner
 *
 * @param {{team, espn, store}} x   one finding of recordCheck
 * @param {object[]} rows           the store's games
 * @param {object[]|null} sched     ESPN's schedule for the team (readSchedule's games), null when it could not be read
 * @param {(name: string) => string|null} tri   a team's name as ESPN prints it -> our code
 * @returns {{ fault: "ours"|"espn"|null, sched: string|null, games: Array<{d, a, h, why}>, why?: string }}
 */
export function diagnoseRecord(x, rows, sched, tri) {
  const mine = (rows || []).filter((g) => (g.h === x.team || g.a === x.team) && g.hs != null && g.as != null);
  const seen = new Set(), twice = [];
  for (const g of mine) { const keys = [`id ${g.id}`, `${g.d}|${g.a}|${g.h}`]; if (keys.some((k) => seen.has(k))) twice.push({ d: g.d, a: g.a, h: g.h, why: "counted twice here" }); keys.forEach((k) => seen.add(k)); }
  if (twice.length) return { fault: "ours", sched: null, games: twice };
  if (!sched) return { fault: null, sched: null, games: [], why: "ESPN's schedule for the team could not be read, so the game is not named" };
  const fin = sched.filter((e) => e.final && e.seasonType === 2 && e.winner);
  const w = fin.filter((e) => tri(e.winner) === x.team).length, schedRec = `${w}-${fin.length - w}`;
  if (schedRec === x.store && schedRec !== x.espn) return { fault: "espn", sched: schedRec, games: [] };
  const byId = new Map(fin.map((e) => [String(e.id), e])), have = new Set(mine.map((g) => String(g.id)));
  const games = [
    ...mine.filter((g) => !byId.has(String(g.id))).map((g) => ({ d: g.d, a: g.a, h: g.h, why: "in our results, not a finished game on ESPN's schedule" })),
    ...fin.filter((e) => !have.has(String(e.id))).map((e) => ({ d: e.date, a: tri(e.away) || e.away, h: tri(e.home) || e.home, why: "finished on ESPN's schedule, not in our results" })),
    ...mine.filter((g) => { const e = byId.get(String(g.id)); return e && (tri(e.winner) === x.team) !== ((g.hs > g.as ? g.h : g.a) === x.team); }).map((g) => ({ d: g.d, a: g.a, h: g.h, why: "the winner here is not ESPN's" })),
  ].sort((p, q) => p.d.localeCompare(q.d));
  if (games.length) return { fault: "ours", sched: schedRec, games };
  return { fault: null, sched: schedRec, games: [], why: `ESPN's schedule adds up to ${schedRec} and no one game is in one and not the other` };
}

export function recordCheck(rows, games) {
  const W = {}, L = {};
  for (const g of rows) { if (g.hs == null || g.as == null) continue; const hw = g.hs > g.as; W[hw ? g.h : g.a] = (W[hw ? g.h : g.a] || 0) + 1; L[hw ? g.a : g.h] = (L[hw ? g.a : g.h] || 0) + 1; }
  const have = new Set(rows.map((g) => String(g.id)));
  const out = [];
  for (const g of games || []) {
    if (g.seasonType !== 2 || !g.homeTri || !g.awayTri) continue;
    const counted = have.has(String(g.id));
    for (const [tri, rec, won] of [[g.homeTri, g.homeRec, g.homeScore > g.awayScore], [g.awayTri, g.awayRec, g.awayScore > g.homeScore]]) {
      if (!rec) continue;
      let w = W[tri] || 0, l = L[tri] || 0;
      if (g.state === "in") continue;                       // mid-game: the printed record may or may not have moved
      if (g.final && !counted) { if (won) w++; else l++; }   // ESPN's record includes this game; the store doesn't yet
      if (!g.final && g.state !== "pre") continue;
      if (rec[0] !== w || rec[1] !== l) out.push({ team: tri, espn: `${rec[0]}-${rec[1]}`, store: `${w}-${l}` });
    }
  }
  return out;
}
