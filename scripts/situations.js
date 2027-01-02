/**
 * Team situations for the site: records vs winning teams, in close games, when
 * trailing at half or after three, and so on, with league baselines.
 *
 *   node scripts/situations.js [--through YYYY-MM-DD] [--today YYYY-MM-DD]
 *
 * Results through yesterday (Eastern) are kept in history/results/ (a file per date), so later
 * runs only ask ESPN for new dates. Writes docs/data/situations.json, including
 * tonight's matchups.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { seasonFile, seasonNotice, SEASON } from "../src/season.js";   // 0.141.6: the season in one place (docs/SEASON.md)

// 0.87: the deep history is built for the streak watch and used again for the all-time series further down.
const deepShared = { deep: null, official: null, tried: false };
let lastTime = null;   // 0.89: { feats, watch } once the prep step has made them
// Built once, on first use (0.89: last night's "first since" lines need it before the streak watch does).
async function loadDeep() {
  if (deepShared.tried) return deepShared.deep;
  deepShared.tried = true;
  try {
    const zl = await import("node:zlib"); const { deepSeqs } = await import("../src/situations/deepseq.js");
    const sf = path.join(root, "src", "data", seasonFile("nba-team-seasons"));
    deepShared.official = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf, "utf8")).teams : null;
    const gz = (f) => { const p = path.join(root, "src", "data", f); return fs.existsSync(p) ? JSON.parse(zl.gunzipSync(fs.readFileSync(p))) : null; };
    // 0.228.0 (the user, 12/3: "we have data back to the 70s. why is this checking only until 1993-94. find where else that is the
    // case and rectify"): NBA.com's 1973-74 to 1992-93 results (tools/older-results.mjs), which the month records and the season
    // outcomes have had since 0.210.0. For those seasons they come before a guide's list (deepseq.js says why).
    const deep = deepSeqs({ older: gz("nba-results-older.json.gz"), guide: gz(seasonFile("guide-games", ".json.gz")), official: deepShared.official, nba: gz("nba-results-1973-93.json.gz") });
    const fr = {}; for (const [t, s] of Object.entries(deep.from)) (fr[s] ??= []).push(t);
    console.log(`deep history: every team from ${deep.league}; further back: ${Object.entries(fr).filter(([s]) => s < deep.league).sort().map(([s, ts]) => `${ts.join(", ")} from ${s}`).join("; ") || "none"}`);
    deepShared.deep = deep;
  } catch (e) { console.error(`deep history not used: ${e.message}`); deepShared.deep = null; }
  return deepShared.deep;
}

if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ["--no-warnings", ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
  process.exit(r.status ?? 1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { createEspn } = await import("../src/espn/client.js");
const { collectResults, allGames, loadStore, saveStore, recordCheck, diagnoseRecord, LOG_ONLY } = await import("../src/situations/results.js");
const { computeSituations } = await import("../src/situations/records.js");
const { clutchPlayerTotals, clutchTeamTotals } = await import("../src/situations/clutch.js");
const { playerGames, activeStreaks, teamStreaks, anomalies, careerHighs, careerHighsAllowed, seasonBests, seasonStanding, barDay } = await import("../src/situations/trends.js");
const { teamGames, gameLeaders, seasonLeaders, shooting, LEAD_STATS, LINES } = await import("../src/situations/leaders.js");

const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const etDay = (offset = 0) => new Date(Date.now() + offset * 864e5).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const today = opt("--today") || etDay(0);
const through = opt("--through") || new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);

const espn = createEspn({ dataDir: path.join(root, "data") });
const storeDir = path.join(root, "history", "results");
const latestData = (re) => { const f = fs.readdirSync(path.join(root, "src", "data")).filter((x) => re.test(x)).sort().pop(); return f ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", f), "utf8")) : null; };
const oldFile = path.join(root, "history", "results.json"); // single-file store before v0.14
let store = loadStore(storeDir, fs) ?? (fs.existsSync(oldFile) ? JSON.parse(fs.readFileSync(oldFile, "utf8")) : null);
const warnings = [];
// 0.173.0: the players' past games, read once and made whole (src/situations/logsource.js): the career logs' regular
// season with ESPN's playoff and play-in lines. Every reader below gets the same lines. Without the career file it is as
// before: ESPN's logs, with the Bulls and Pelicans fill for the readers that could take it (`logs`), without for the rest (`plain`).
let pastLogsOnce;
async function pastLogs() {
  if (pastLogsOnce) return pastLogsOnce;
  const zlib = await import("node:zlib"), { wholeLogs } = await import("../src/situations/logsource.js"), { withFill } = await import("../src/situations/logfill.js");
  const rd = (f) => { const p = path.join(root, "src", "data", f); return fs.existsSync(p) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p))) : null; };
  // 0.183.0: both files now also hold players who have not played this season (everyone from the last three seasons in
  // the career file; the veterans on a roster in ESPN's logs), so that a veteran's first game finds his past games here
  // (Jusuf Nurkić's did not, 11/27/26). The readers' "current players" are still the players in this season's box
  // scores, as they have been: the others are left out here, in the one place every reader loads from, and come in the
  // day they play.
  const cur = new Set(Object.keys(store.names || {}));
  const mine = (f) => (f?.players ? { ...f, players: Object.fromEntries(Object.entries(f.players).filter(([id]) => cur.has(id))) } : f);
  const espn = mine(rd("player-logs-history.json.gz")), career = mine(rd("player-logs-career.json.gz"));
  // 0.294.0: `careers`, every current player's whole regular-season career (from 2003-04), for the checkers that said "since
  // 2016-17" only because the ESPN logs start there (the user, 12/8: "Use 1973 for this outdated checkers")
  if (career) { const logs = wholeLogs(espn, career); return (pastLogsOnce = { logs, plain: logs, career, careers: wholeLogs(espn, career, { careers: true }) }); }
  const fill = rd("player-logs-fill.json.gz");
  return (pastLogsOnce = { logs: espn && fill ? withFill(espn, fill) : espn, plain: espn, career: null, careers: null });
}
// 0.141.5: tonight's NBA injury report, the newest posted one, read once here and used by the record chances and the
// injuries step below. Before, the record chances (which run first) used the copy the previous build saved: between
// the 5:30 PM and 12:15 AM builds, hours old.
// 0.141.6: the season check (src/season.js, docs/SEASON.md): from Aug 1 the calendar is in the next season, and a
// season needs its trade deadline and NBA Cup final on file. Said on the page and in the build log.
try {
  const { DEADLINE } = await import("../src/anticipate/seasonlong.js"), { CUP_TITLE_DATES } = await import("../src/situations/results.js");
  const y = SEASON.slice(0, 4);
  const n = seasonNotice(today, { keyDates: { "trade deadline": DEADLINE[SEASON], "NBA Cup final date": [...CUP_TITLE_DATES].find((d) => d.startsWith(`${y}-`)) } });
  if (n) { warnings.push(`season: ${n}`); console.log(`season: ${n}`); }
} catch (e) { warnings.push(`season check: ${e.message}`); }
let latestInj = null;
try {
  const { latestReport, reportClock } = await import("../src/injuries/report.js");
  const c = reportClock(today);
  latestInj = await latestReport(today, c.h, c.m);
} catch (e) { warnings.push(`injury report: ${e.message}`); }
const before = store ? Object.values(store.dates).filter((d) => d.complete).length : 0;
const seasonBefore = store?.season ?? null;
store = await collectResults({ espn, store, through, warnings });
if (seasonBefore && store.season && seasonBefore !== store.season) {
  // A new season: start the store over rather than mixing seasons.
  store = await collectResults({ espn, store: { season: store.season, dates: {} }, through, warnings });
}
// Stat corrections: recent games are re-read for a few days (src/situations/results.js RECHECK_DAYS).
if (store.corrected?.length) console.log(`stat corrections: ${store.corrected.length} recent game(s) changed on a re-read: ${store.corrected.join(", ")}`);
if (store.requartered?.length) console.log(`quarter scores: ${store.requartered.length} game(s) changed on a re-read: ${store.requartered.map((x) => `${x.d} ${x.a}@${x.h}`).join(", ")}`);
// 0.319.0 (the user, 12/11, "Yes on both"): stat changes after a game. What the re-reads above changed, the nightly
// check of every player's season totals against ESPN's own list (no age limit: a player who differs has his game log
// read and the games that differ read again), and NBA.com's season totals as a second source whose disagreements are
// flagged and never applied. All of it goes to docs/data/stat-changes.json, which NBA Live reads (docs/NBA-LIVE.md).
try {
  const SC = await import("../src/situations/statchanges.js");
  const scPath = path.join(root, "docs", "data", "stat-changes.json"), memoPath = path.join(root, "history", "statcheck.json");
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const prevFile = readJson(scPath);
  let memo = readJson(memoPath) || {};
  const fresh = [...(store.changes || [])];
  const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const seasonEnd = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);   // the year the season ends
  // Once for each day's games, and not before 6 AM ET: ESPN's list is behind its box scores in the hours after a game.
  if (memo.totals !== through && (etHour >= 6 || args.includes("--totals")) && espn.seasonTotals && !args.includes("--no-totals")) {
    const t = await espn.seasonTotals(seasonEnd);
    if (!t.ok) warnings.push(`stat changes: ESPN's season totals list could not be read (${t.error}); the totals check waits for the next build`);
    else {
      const games = allGames(store).filter((g) => g.d <= through), diff = SC.totalsDiff(SC.storeTotals(games), t.data.players);
      const force = new Set(), unplaced = {};
      for (const p of diff.slice(0, SC.TOTALS_MAX)) {
        const sig = p.stats.map((x) => `${x.stat}:${x.ours}:${x.espn}`).join(",");
        if (memo.unplaced?.[p.id] === sig) { unplaced[p.id] = sig; continue; }   // looked at before, no game found: ESPN's list and its box scores differ
        const lg = await espn.gameLogNow(p.id, seasonEnd);
        const ids = lg.ok ? SC.logDiff(p.id, lg.data.types.filter((x) => /regular season/i.test(x.name) && !x.playIn).flatMap((x) => x.games), games) : [];
        if (ids.length) ids.forEach((id) => force.add(id)); else unplaced[p.id] = sig;
      }
      if (force.size) { store = await collectResults({ espn, store, through, warnings, force }); fresh.push(...(store.changes || [])); }
      memo = { totals: through, differ: diff.length, reread: [...force].sort(), unplaced };
      fs.writeFileSync(memoPath, JSON.stringify(memo));
      console.log(`stat changes: season totals checked against ESPN's list for ${Object.keys(t.data.players).length} players; ${diff.length} differ, ${force.size} game(s) read again${Object.keys(unplaced).length ? `, ${Object.keys(unplaced).length} with no game found` : ""}`);
    }
  }
  const nbaTotals = readJson(path.join(root, "history", "nbacom", SEASON, "season-totals.json"));
  const flags = nbaTotals ? SC.nbaFlags(SC.storeTotals(allGames(store).filter((g) => g.d <= through)), store.names || {}, nbaTotals) : null;
  const file = SC.mergeChanges(prevFile, fresh, today, { through, generatedAt: new Date().toISOString(), flags });
  if (nbaTotals?.asOf) file.nbaAsOf = nbaTotals.asOf;
  fs.writeFileSync(scPath, JSON.stringify(file));
  if (fresh.length) console.log(`stat changes: ${fresh.length} line(s) changed on a re-read; ${file.changes.length} in stat-changes.json${file.flags.length ? `, ${file.flags.length} ESPN / NBA.com disagreement(s) flagged` : ""}`);
} catch (e) { warnings.push(`stat changes: ${e.message}`); }
// 0.154.0: only games through yesterday. The store holds every date read so far; a build for an earlier date (a
// re-run, or the replays of 11/24) would otherwise count games after it: PHI "14-4" on 11/2, when they were 6-1.
const rows = allGames(store).filter((g) => !g.d || g.d <= through);
if (!rows.length) { console.error(`no results collected${warnings.length ? `: ${warnings[0]}` : ""}`); process.exit(1); }
// 0.145.0: one spelling per player. ESPN's box scores write "Nikola Jokic"; the Guide and the records built from it "Nikola
// Jokić". Every line built here from the box scores uses the accented spelling where a reference file (src/data) has one
// (src/site/accents.js). The store keeps ESPN's; matching across sources ignores accents.
const { accentMap, withAccents } = await import("../src/site/accents.js");
const ACCENTS = accentMap(fs.readdirSync(path.join(root, "src", "data")).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(root, "src", "data", f), "utf8")));
const NAMES = withAccents(store.names || {}, ACCENTS);
// 0.181.0: read here, before anything counts a game, so the played check below can ask who was listed Out that night.
// Each game date's final injury report (history/injuries/<date>.json), fetched once: who was on each team's
// report that night. ESPN's box scores leave inactive players out, so this is how we know a player who
// hadn't debuted yet (or sat injured) was on the team for those games.
const injDir = path.join(root, "history", "injuries");
fs.mkdirSync(injDir, { recursive: true });
const injByDate = {};
{
  const { finalReportFor } = await import("../src/injuries/history.js");
  let pdfjs = null;
  const fetchPdf = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (!res || !res.ok) return null;
    pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await res.arrayBuffer()), verbosity: 0 }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) pages.push((await (await doc.getPage(p)).getTextContent()).items.map((it) => ({ x: it.transform[4], y: it.transform[5], str: it.str })));
    return pages;
  };
  const dates = [...new Set(rows.filter((g) => g.pl).map((g) => g.d))].sort();
  let fetched = 0, missing = 0;
  for (const d of dates) {
    const f = path.join(injDir, `${d}.json`);
    if (fs.existsSync(f)) { injByDate[d] = JSON.parse(fs.readFileSync(f, "utf8")); continue; }
    if (fetched >= 40) { missing++; continue; } // the rest on the next run
    try {
      const r = await finalReportFor(d, fetchPdf);
      fetched++;
      if (r) { fs.writeFileSync(f, JSON.stringify(r)); injByDate[d] = r; } else missing++;
    } catch (e) { missing++; warnings.push(`injury report ${d}: ${e.message}`); }
  }
  console.log(`injury reports by game date: ${Object.keys(injByDate).length} of ${dates.length} dates (${fetched} fetched now${missing ? `, ${missing} still missing` : ""})`);
}
// 0.145.0: the few-seconds appearances (0 minutes, not a DNP) of games read before the store kept them (row.z, 0.142.7) come
// from the file read by hand then (src/data/zero-minute-games-*.json), so every page counts them as games played. Until now
// only the games-played streaks read that file: AJ Green had 17 games on the award page and 16 everywhere else.
{
  const zf = latestData(/^zero-minute-games-\d{4}-\d\d\.json$/), byId = new Map(rows.map((g) => [String(g.id), g]));
  let added = 0;
  // 0.181.0: only for a game not yet read under the proof rule (row.zp, src/situations/results.js); a game read under it has its own answer.
  for (const [gid, , , pid] of zf?.rows || []) { const g = byId.get(String(gid)); if (g?.pl?.[pid] && !g.zp && !(g.pl[pid][2] > 0) && !(g.z || []).includes(String(pid))) { (g.z ??= []).push(String(pid)); added++; } }
  const total = rows.reduce((n, g) => n + (g.z?.length || 0), 0);
  console.log(`few-seconds appearances: ${total} this season (${added} from ${zf ? "the hand-read file" : "no file"})`);
}
// 0.181.0: a game counts for a player only if he played in it (src/situations/played.js). Every game of the season, on every
// build, against the league's injury report for that night and NBA.com's check-in times: a 0-minute game either one rules
// out is not a game, on any page. Said in the build log and on the status line.
try {
  const { auditPlayed } = await import("../src/situations/played.js"), { listedIds } = await import("../src/injuries/history.js");
  const nba = {}, nbaDir = path.join(root, "history", "nbacom", SEASON);
  if (fs.existsSync(nbaDir)) for (const f of fs.readdirSync(nbaDir).filter((x) => /^g-\d+\.json$/.test(x))) { try { const j = JSON.parse(fs.readFileSync(path.join(nbaDir, f), "utf8")); if (j.d) for (const tri of Object.keys(j.rot || {})) nba[`${j.d}|${tri}`] = j; } catch {} }   // 0.183.0: by the teams its check-in times are for, not its heading (one file's heading has no home team)
  const teamIdsAll = {};
  for (const g of rows) for (const [id, v] of Object.entries(g.pl || {})) (teamIdsAll[v[0] === 0 ? g.h : g.a] ??= new Set()).add(id);
  const outByDate = {};
  for (const [d, rep] of Object.entries(injByDate)) { const L = listedIds(rep, store.names || {}, teamIdsAll); outByDate[d] = Object.fromEntries(Object.entries(L).map(([tri, xs]) => [tri, new Set(xs.filter((x) => x.status === "Out").map((x) => x.id))])); }
  const a = auditPlayed({ rows, names: store.names || {}, nba, outByDate, today });
  console.log(`played check: ${a.checked.games} games (${a.checked.inj} with that night's injury report, ${a.checked.nba} with NBA.com's check-in times), ${a.checked.zero} 0-minute games looked at; ${a.dropped.length} taken out${a.dropped.length ? `: ${a.dropped.map((x) => `${x.name} ${x.game} (${x.why})`).join("; ")}` : ""}; ${a.added.length} added from NBA.com's check-in times${a.added.length ? `: ${a.added.map((x) => `${x.name} ${x.game} (${x.sec} seconds)`).join("; ")}` : ""}`);
  for (const x of a.added) warnings.push(`played check: ${x.name} is counted for ${x.game}: ESPN has him not playing, NBA.com has him on the floor for ${x.sec} seconds`);
  for (const x of a.dropped) warnings.push(`played check: ${x.name} is not counted for ${x.game}: 0 minutes and ${x.why}`);
  for (const w of a.warn) { warnings.push(`played check: ${w}`); console.log(`played check: ${w}`); }
} catch (e) { warnings.push(`played check: ${e.message}`); console.error(`played check failed: ${e.message}`); }

// 0.213.0: the tables from every box score since 1976-77 (tools/history76.mjs), read once
let h76 = undefined;
async function history76() {
  if (h76 !== undefined) return h76;
  const f = fs.readdirSync(path.join(root, "src", "data")).filter((x) => /^history76-\d{4}-\d\d\.json\.gz$/.test(x)).sort().pop();
  h76 = f ? JSON.parse((await import("node:zlib")).gunzipSync(fs.readFileSync(path.join(root, "src", "data", f)))) : null;
  return h76;
}
const sit = computeSituations(rows, { through });
const sb = await espn.scoreboard(today);
// 0.370.58 (the 12/21 audit, finding 3; the user, 12/21: "All in your preferred order"): a scoreboard that cannot be read
// no longer means "no games tonight". The client has tried three times by now (src/espn/client.js); the Watch List the
// first step wrote is the second source (src/situations/slate.js); with neither, nothing is written and the last
// published files stay. Handled here, so it goes to the log, not the box (rule 18).
const { slateFor } = await import("../src/situations/slate.js");
let watchNow = null;
try { watchNow = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "watch.json"), "utf8")); } catch { watchNow = null; }
const slate = slateFor({ sb, watch: watchNow, today });
if (!slate.games) {
  const { full } = await import("../src/site/complaint.js");
  console.error(full({ source: "ESPN", about: "tonight's schedule", what: slate.why, effect: "this build's team situations, matchup lines and records are not written; the last published ones stay", next: "the next build reads it again", you: false }));
  process.exit(1);
}
if (slate.from === "watch") console.log(`tonight's slate: ${slate.why}; the Watch List's ${slate.games.length} games are used (neutral sites and a Cup final are not known from it)`);
const tonight = slate.games;
// 0.72: the results store against ESPN's own team records (a game lost on a bad read would otherwise go unnoticed).
try {
  const off = sb.ok ? recordCheck(rows, sb.data.games.filter((g) => g.date === today)) : [];
  // 0.286.0: each difference is diagnosed before it is said (src/situations/results.js diagnoseRecord): our results
  // against themselves, ESPN's schedule against the record its scoreboard prints, then game by game. One line a team, in
  // the four parts of src/site/complaint.js; the second line that only repeated the records (11/21) is gone.
  if (off.length) {
    const { full } = await import("../src/site/complaint.js"), { teamFromText } = await import("../src/teams.js"), { nextForDays } = await import("../src/situations/results.js");
    const ids = (await espn.teams()).data?.ids || {}, md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
    for (const x of off) {
      let sched = null;
      try { const r = ids[x.team] ? await espn.schedule(ids[x.team]) : null; if (r?.ok) sched = r.data.games; } catch { sched = null; }
      const dx = diagnoseRecord(x, rows, sched, teamFromText), list = dx.games.map((g) => `${g.a} @ ${g.h}, ${md(g.d)} (${g.why})`).join("; ");
      console.log(`results check: ${x.team} ${x.espn} on ESPN's scoreboard, ${x.store} here${dx.sched ? `, ${dx.sched} by ESPN's schedule` : ""}: ${dx.fault === "espn" ? "ESPN's printed record is behind" : dx.fault === "ours" ? list : dx.why}`);
      warnings.push(dx.fault === "espn"
        ? full({ source: "ESPN", about: `${x.team}'s record`, what: `its scoreboard prints ${x.espn}; its own schedule adds up to ${dx.sched}, which is what our results have`, effect: "nothing; our results stand", next: "every build checks again", you: false })
        : dx.fault === "ours"
          ? full({ source: "Our results", about: `${x.team}'s record`, what: `${x.store} here, ${x.espn} on ESPN's scoreboard${dx.sched ? ` and ${dx.sched} by its schedule` : ""}. The game: ${list}`, effect: `the records, splits and streaks of the teams in that game are a game off`, ...nextForDays([...new Set(dx.games.map((g) => g.d))].sort(), (d) => fs.existsSync(path.join(root, "history", "results", `${d}.json`))) })
          : full({ source: "Our results and ESPN disagree", about: `${x.team}'s record`, what: `${x.store} here, ${x.espn} on ESPN's scoreboard. ${dx.why}`, effect: `${x.team}'s record, splits and streaks may be a game off`, next: "every build checks again", you: true }));
    }
  }
} catch (e) { console.error(`results check skipped: ${e.message}`); }

saveStore(storeDir, store, fs);
if (fs.existsSync(oldFile)) fs.rmSync(oldFile);
const out = { generatedAt: new Date().toISOString(), season: store.season, today, ...sit, tonight, warnings };
fs.writeFileSync(path.join(root, "docs", "data", "situations.json"), JSON.stringify(out));
// Current teams (src/rosters/current.js): a traded player shows his new team in the league-wide lists
// (Clutch, 4th quarter, Streaks) from the day it's official, before he plays for it. ESPN's 30 rosters,
// with NBA.com's official transactions as the fallback for changes ESPN hasn't caught up to.
const coachTeams = {}; // tri -> head coach's name, from ESPN's rosters (for the coaching records)
const rosterPos = {}; // espn id -> ESPN's position label, from the same rosters (0.117: the odd lines' position rules)
const rosterNames = new Set(); // 0.370.169: every name on an ESPN roster as read by this build (an injured player who has not played this season is still in the league: the legend tiers)
const rosterChanges = await (async () => {
  const { currentTeams, readMoves, readEspnRoster, ESPN_ROSTER, MOVES_URL, NBA_TEAM_ID, readJson, rosterValid, movesValid, keptRoster, rosterBlock, carryMoves, ROSTER_KEEP_DAYS } = await import("../src/rosters/current.js");
  const { full } = await import("../src/site/complaint.js");
  const TEAMS = Object.fromEntries(Object.values(NBA_TEAM_ID).map((t) => [t, true]));
  const season = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
  const ESPN_CODE = { GSW: "GS", NYK: "NY", SAS: "SA", NOP: "NO", UTA: "UTAH", WAS: "WSH" };
  const last = {};
  for (const g of [...rows].filter((x) => x.pl).sort((x, y) => x.d.localeCompare(y.d))) {
    for (const [id, v] of Object.entries(g.pl)) last[id] = { name: NAMES[id] || id, team: v[0] === 0 ? g.h : g.a, d: g.d };
  }
  // 0.370.63 (the 12/21 audit, finding 9): the file the last build wrote is what a failed read falls back on
  let prevRosters = null;
  try { prevRosters = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "rosters.json"), "utf8")); } catch { prevRosters = null; }
  const espn = {}, asOf = {}, keptTeams = [], lost = [];
  await Promise.all(Object.keys(TEAMS).map(async (tri) => {
    const r = await readJson(ESPN_ROSTER(ESPN_CODE[tri] || tri), { valid: rosterValid });
    if (r.ok) { espn[tri] = readEspnRoster(r.json); asOf[tri] = today; const c = r.json.coach?.[0]; if (c) coachTeams[tri] = `${c.firstName} ${c.lastName}`; return; }
    const k = keptRoster(prevRosters, tri, today);
    if (k) { espn[tri] = k.players; asOf[tri] = k.asOf; if (k.coach) coachTeams[tri] = k.coach; keptTeams.push(`${tri} (${r.error}; the roster read ${k.asOf} is used)`); }
    else lost.push([tri, r.error]);
  }));
  for (const list of Object.values(espn)) for (const p of list) { if (p.pos) rosterPos[p.id] = p.pos; if (p.name) rosterNames.add(p.name); }
  const problems = [...keptTeams.map((x) => `kept: ${x}`), ...lost.map(([tri, e]) => `${tri} ${e}`)];
  // Handled where it is raised (a kept roster) goes to the log; what could not be made good goes to the box (rule 18).
  if (lost.length) warnings.push(full({ source: "ESPN", about: lost.length === 1 ? `${lost[0][0]}'s roster` : `${lost.length} teams' rosters (${lost.map((x) => x[0]).join(", ")})`,
    what: `not read after three tries (${[...new Set(lost.map((x) => x[1]))].join("; ")}), and no roster read in the last ${ROSTER_KEEP_DAYS} days is on file to use instead`,
    effect: `this build takes a player's current team from NBA.com's moves and his last box score alone, and ${lost.length === 1 ? "that team's players have" : "those teams' players have"} no position, so a line that ranks defenses against a position can be off`,
    next: "the next build reads the rosters again", you: false }));
  // the user's position rulings (src/data/positions.json) win over ESPN's roster label, as they do in the history tables
  try { for (const [id, r] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, "src", "data", "positions.json"), "utf8")).ruled || {})) if (rosterPos[id]) rosterPos[id] = r.pos; }
  catch (e) { warnings.push(`positions.json: ${e.message}`); }
  let moves = [], movesNote = "", carried = null;
  const mr = await readJson(MOVES_URL, { headers: { Referer: "https://www.nba.com/", Accept: "application/json" }, timeoutMs: 30000, valid: movesValid });
  if (mr.ok) moves = readMoves(mr.json, { since: `${season - 1}-07-01` });
  else {
    carried = carryMoves(prevRosters, last, today);
    movesNote = carried ? `kept: NBA.com moves (${mr.error}; the ${Object.keys(carried).length} official moves the last build had are used)` : `NBA.com moves: ${mr.error}`;
    if (!carried) warnings.push(full({ source: "NBA.com", about: "the player moves file", what: `not read after three tries (${mr.error}), and no build of the last ${ROSTER_KEEP_DAYS} days left its moves to go on`,
      effect: "a player traded, signed or waived whom ESPN's rosters have not moved yet is under his old team this build", next: "the next build reads it again", you: false }));
  }
  // ESPN counts only if every roster is in hand, read or kept (otherwise "not listed" could just mean "not read").
  const changes = currentTeams(last, Object.keys(espn).length === 30 ? espn : {}, moves, carried);
  const named = Object.fromEntries(Object.entries(changes).map(([id, c]) => [id, { name: last[id].name, ...c }]));
  fs.writeFileSync(path.join(root, "docs", "data", "rosters.json"), JSON.stringify({ generatedAt: out.generatedAt, espnTeams: Object.keys(espn).length, espnKept: keptTeams.length, moves: moves.length, movesKept: carried ? Object.keys(carried).length : 0,
    problems: [...problems, movesNote].filter(Boolean), changes: named, teams: rosterBlock(espn, coachTeams, asOf) }));
  console.log(`current teams: ${Object.keys(espn).length}/30 ESPN rosters${keptTeams.length ? ` (${keptTeams.length} kept from an earlier build)` : ""}, ${mr.ok ? `${moves.length} NBA.com moves this season` : "NBA.com's moves not read"}; ${Object.keys(changes).length} players moved since their last game${problems.length || movesNote ? ` (${[...problems, movesNote].filter(Boolean).join("; ")})` : ""}`);
  return changes;
})();
/** A league-wide player line with his current team (and where he was, if moved). */
const nowTeam = (p) => { const c = rosterChanges[p.id]; return c ? { ...p, team: c.team || "FA", was: c.was, moved: c.since || null } : p; };
// 0.200.0: each player's totals in the same games as his clutch and 4th-quarter ones (every game on file), so the Clutch page can set a stretch
// against the rest of his games (the user, 11/30, of Draymond Green's 0 points in 77.6 4th-quarter minutes: "there has to
// be a weight formula for actual rotation players")
const seasonTot = (() => {
  const T = {}, K = ["min", "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "tov", "stl", "blk"], I = { min: 2, pts: 3, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, reb: 10, ast: 11, tov: 12, stl: 13, blk: 14 };
  for (const g of rows) if (g.pl && g.hs != null) for (const [id, r] of Object.entries(g.pl)) {
    if (!(r[2] > 0)) continue;
    const t = (T[id] ??= Object.fromEntries([["g", 0], ...K.map((k) => [k, 0])]));
    t.g++; for (const k of K) t[k] += r[I[k]] || 0;
  }
  for (const t of Object.values(T)) t.min = Math.round(t.min * 10) / 10;
  return T;
})();
const withSeason = (p) => (seasonTot[p.id] ? { ...p, season: seasonTot[p.id] } : p);
// Clutch-time player totals for the Clutch page.
// 0.370.154 (the user, 12/28/26: "Is nba.com clutch stats the standard?" ... "Ok. That works"): minutes and plus-minus are
// NBA.com's clutch table through its day plus our own count of the games since (src/nba/clutch.js); every other count is ours.
const nbaClutch = await (async () => {
  const { mergeNbaClutch } = await import("../src/nba/clutch.js");
  let file = null; try { file = JSON.parse(fs.readFileSync(path.join(root, "history", "nbacom", SEASON, "clutch.json"), "utf8")); } catch { /* no table yet: ours stand */ }
  const m = mergeNbaClutch(clutchPlayerTotals(rows, NAMES), file ? clutchPlayerTotals(rows.filter((g) => g.d > file.through), NAMES) : [], file, { season: SEASON, through });
  console.log(m.nba ? `clutch: minutes and plus-minus from NBA.com's table through ${m.nba.through} for ${m.nba.taken} players, ours for ${m.nba.kept}` : "clutch: no NBA.com table for this season; minutes and plus-minus are our own count");
  return m;
})();
const players = nbaClutch.players.map(nowTeam).map(withSeason);
const { stretchOddities, ODD: STRETCH_ODD } = await import("../src/situations/stretchodd.js");
const clutchOdd = stretchOddities(players, "clutch");
fs.writeFileSync(path.join(root, "docs", "data", "clutch-players.json"), JSON.stringify({ generatedAt: out.generatedAt, through, games: rows.filter((g) => g.cl).length, ...(nbaClutch.nba ? { nba: nbaClutch.nba } : {}), players, teams: clutchTeamTotals(rows, "cp"), odd: clutchOdd }));
// 4th-quarter player totals (same shape as clutch).
const q4 = clutchPlayerTotals(rows, NAMES, "q4").map(nowTeam).map(withSeason);
const q4Odd = stretchOddities(q4, "q4");
fs.writeFileSync(path.join(root, "docs", "data", "q4-players.json"), JSON.stringify({ generatedAt: out.generatedAt, through, games: rows.filter((g) => g.q4).length, players: q4, teams: clutchTeamTotals(rows, "q4"), odd: q4Odd }));
// and to tonight's notes (prep.lines, below): the Clutch page's oddities as lines for the player's team
// 0.228.0: the Clutch page's box takes clutch time at 1 in 100; the home page's lines stay at 1 in 1,000 for both
const stretchOddLines = [...q4Odd.map((o) => ({ ...o, mode: "q4" })), ...clutchOdd.filter((o) => o.chance <= STRETCH_ODD.p).map((o) => ({ ...o, mode: "clutch" }))]
  .map((o) => ({ kind: "split", team: o.team, player: o.name, id: o.id, key: `stretchodd|${o.id}|${o.mode}`, text: o.text, chance: o.chance, ...(o.zero ? { zero: o.zero } : {}), score: Math.round((3.2 + Math.min(0.8, (-Math.log10(Math.max(o.chance, 1e-9)) - 3) * 0.25)) * 100) / 100 }));
// Every player's game lines, one file per team, for "with / without a teammate"
// (computed in the browser). A file is rewritten only when that team has played.
const teamDir = path.join(root, "docs", "data", "teams");
fs.mkdirSync(teamDir, { recursive: true });
const perTeam = {};
for (const g of rows) {
  if (!g.pl) continue;
  for (const [side, tri] of [[0, g.h], [1, g.a]]) {
    const pl = Object.fromEntries(Object.entries(g.pl).filter(([, v]) => v[0] === side).map(([id, v]) => [id, v.slice(1)]));
    // 0.145.0: z = his players in the game for a few seconds (0 minutes, not a DNP), so every page counts that game played.
    const z = (g.z || []).filter((id) => g.pl[id]?.[0] === side);
    // 0.145.0: a neutral-site game (DEN-IND in Mexico City, 11/7) is n: 1 for both teams, home for neither; dh: 1 marks the
    // listed home team, so a game can still be matched to the schedule ("DEN @ IND"). Home and road splits leave it out.
    // 0.370.5 (the 12/17 review, findings 5 and 3): tt = [the team's turnovers, the opponent's] from the team box (hb / ab,
    // TEAM_BOX_KEYS "tov"). A team's turnovers are more than its players' (a shot-clock violation, five seconds: a team
    // turnover is no player's), in 433 of this season's first 796 team-games, so nothing counts a team's from `pl`.
    const TOV = 11, tt = Number.isFinite(g.hb?.[TOV]) && Number.isFinite(g.ab?.[TOV]) ? (side === 0 ? [g.hb[TOV], g.ab[TOV]] : [g.ab[TOV], g.hb[TOV]]) : null;
    (perTeam[tri] ??= []).push({ id: g.id, d: g.d, opp: side === 0 ? g.a : g.h, home: side === 0 && !g.n, pf: side === 0 ? g.hs : g.as, pa: side === 0 ? g.as : g.hs, pl, ...(tt ? { tt } : {}), ...(z.length ? { z } : {}), ...(g.n ? { n: 1, ...(side === 0 ? { dh: 1 } : {}) } : {}) });
  }
}
// Attach each game's injury-report listings for the team: inj: { id: "Out" | "Doubtful" | … }.
{
  const { listedIds } = await import("../src/injuries/history.js");
  const teamIds = Object.fromEntries(Object.entries(perTeam).map(([tri, games]) => [tri, new Set(games.flatMap((x) => Object.keys(x.pl)))]));
  const byDate = {};
  for (const [tri, games] of Object.entries(perTeam)) for (const g of games) {
    if (!injByDate[g.d]) continue; // no report for that night: unknown (no inj key)
    const L = (byDate[g.d] ??= listedIds(injByDate[g.d], store.names || {}, teamIds))[tri] || [];
    g.inj = Object.fromEntries(L.map((x) => [x.id, x.status])); // {} = report read, nobody listed
  }
}
const teamFiles = {};
for (const [tri, games] of Object.entries(perTeam)) {
  const ids = new Set(games.flatMap((x) => Object.keys(x.pl)));
  const names = Object.fromEntries([...ids].map((id) => [id, NAMES[id] || id]));
  const text = JSON.stringify({ team: tri, through: games[games.length - 1].d, keys: ["starter", "min", "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "tov", "stl", "blk", "oreb", "dreb", "pf", "pm"], names, games });
  const file = path.join(teamDir, `${tri}.json`);
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) fs.writeFileSync(file, text);
  teamFiles[tri] = JSON.parse(text);
}
// National TV vs other games (src/situations/national.js; the season's national schedule from the Tip-Off Guide).
{
  const { nationalIndex, nationalSplits, perGame, mergeNational, asAired } = await import("../src/situations/national.js");
  const season = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0); // the year the season ends
  const schedFile = path.join(root, "src", "data", `national-tv-${season - 1}-${String(season).slice(2)}.json`);
  if (fs.existsSync(schedFile)) {
    const guide = JSON.parse(fs.readFileSync(schedFile, "utf8"));
    // 0.65: ESPN's national listings for today and the next 20 days confirm, add or drop the guide's games (flexes).
    const espnDays = {};
    for (let i = 0; i <= 20; i++) {
      const d = new Date(Date.parse(`${today}T12:00:00Z`) + i * 864e5).toISOString().slice(0, 10);
      try { const r = await espn.scoreboard(d); if (r.ok) espnDays[d] = r.data.games.filter((g) => g.date === d && g.awayTri && g.homeTri && (g.seasonType == null || g.seasonType === 2)).map((g) => ({ away: g.awayTri, home: g.homeTri, tv: g.tv || [] })); } catch {}
    }
    const seenFile = path.join(root, "history", "national-tv-seen.json");
    const seenOld = fs.existsSync(seenFile) ? JSON.parse(fs.readFileSync(seenFile, "utf8")) : {};
    const merged = mergeNational(guide, espnDays, seenOld, today);
    fs.mkdirSync(path.dirname(seenFile), { recursive: true });
    fs.writeFileSync(seenFile, JSON.stringify(merged.seen));
    const sched = { ...guide, games: asAired(merged).games };
    const flex = merged.games.filter((g) => g.status === "added" || g.status === "dropped" || g.status === "changed");
    console.log(`national TV: ESPN read for ${Object.keys(espnDays).length} days; ${merged.games.filter((g) => g.status === "confirmed").length} confirmed, ${flex.length} flexed (${flex.map((g) => `${g.d} ${g.away}@${g.home} ${g.status}`).join(", ") || "none"})`);
    const split = nationalSplits(teamFiles, nationalIndex(sched), { currentTeam: (id) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : null) });
    const players = split.players.filter((p) => p.nat.gp >= 1 && p.nat.gp + p.other.gp >= 3)
      .map((p) => ({ id: p.id, name: p.name, team: p.team, nat: perGame(p.nat), other: perGame(p.other) }));
    // Every national game from today on (the guide's, as ESPN now lists them), with each one's status; the page shows
    // the next two weeks and counts the rest per team.
    const upcoming = merged.games.filter((g) => g.d >= today);
    const played = sched.games.filter((g) => g.d <= through).length;
    const espnThrough = Object.keys(espnDays).sort().pop() || null;
    fs.writeFileSync(path.join(root, "docs", "data", "national.json"), JSON.stringify({ generatedAt: out.generatedAt, through, networks: guide.networks, source: guide.source, played, total: sched.games.length, aired: split.aired, upcoming, espnThrough, flexed: merged.games.filter((g) => g.status === "added" || g.status === "dropped" || g.status === "changed"), teams: split.teams, players }));
    console.log(`national TV: ${played} of ${sched.games.length} national games played; ${players.length} players with a national game`);
  } else console.log(`national TV: no schedule file for ${season - 1}-${String(season).slice(2)} (src/data/)`);
}
// Career leaderboards and records (src/records/guide.js): the Tip-Off Guide's totals through last season
// plus this season's box scores; what's within reach, with chances from src/anticipate/model.js.
{
  const { currentRecords, addChances, strictKey } = await import("../src/records/guide.js");
  const { makeSampler, simulate } = await import("../src/anticipate/model.js");
  const season = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
  const guideFile = path.join(root, "src", "data", `tipoff-guide-${season - 1}-${String(season).slice(2)}.json`);
  if (fs.existsSync(guideFile)) {
    const guide = JSON.parse(fs.readFileSync(guideFile, "utf8"));
    const scorersFile = path.join(root, "src", "data", `nba-career-scorers-${season - 1}-${String(season).slice(2)}.json`);
    const scorers = fs.existsSync(scorersFile) ? JSON.parse(fs.readFileSync(scorersFile, "utf8")) : [];
    const coachesFile = path.join(root, "src", "data", `nba-coaches-${season - 1}-${String(season).slice(2)}.json`);
    const coachList = fs.existsSync(coachesFile) && Object.keys(coachTeams).length >= 25 ? JSON.parse(fs.readFileSync(coachesFile, "utf8")) : null;
    // The newest current career lists (src/data/career-leaders-<date>.json), if any.
    const curFile = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^career-leaders-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().pop();
    const current = curFile ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", curFile), "utf8")) : null;
    const streaksFile = path.join(root, "src", "data", `nba-franchise-streaks-${season - 1}-${String(season).slice(2)}.json`);
    const franchiseStreaks = fs.existsSync(streaksFile) ? JSON.parse(fs.readFileSync(streaksFile, "utf8")) : null;
    // 0.142: the points list deeper than the Guide's 68 (retired players, src/data/nba-career-points-deep-<date>.json) and
    // every active player's points through last season from the Guide's year-by-year pages, near or above its floor.
    let deepPoints = null, activeTotals = null;
    const deepFile = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-career-points-deep-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().pop();
    const yearsFile = path.join(root, "src", "data", `nba-career-seasons-${season - 1}-${String(season).slice(2)}.json`);
    if (deepFile && fs.existsSync(yearsFile)) {
      const D = JSON.parse(fs.readFileSync(path.join(root, "src", "data", deepFile), "utf8"));
      deepPoints = { asOf: D.asOf, floor: D.floor, rows: D.rows.map(([rank, name, pts]) => ({ rank, name, pts })) };
      const Y = JSON.parse(fs.readFileSync(yearsFile, "utf8")), ki = Object.fromEntries(Y.keys.map((k, i) => [k, i]));
      const last = `${season - 2}-${String(season - 1).slice(2)}`;
      // The file also carries each team's totals under its nickname in capitals (HAWKS, CELTICS…): players only.
      activeTotals = Object.entries(Y.players).filter(([name]) => /[a-z]/.test(name)).map(([name, rows]) => ({ name, stat: "pts", value: rows.filter((r) => r[ki.season] <= last).reduce((a, r) => a + r[ki.pts], 0) }))
        .filter((r) => r.value >= D.floor - 4000);
      console.log(`career points: ${deepPoints.rows.length} retired players from ${deepFile} (complete above ${D.floor.toLocaleString("en-US")}), ${activeTotals.length} active players within 4,000 of that`);
    }
    const extraLists = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^career-minutes-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-1)
      .map((f) => JSON.parse(fs.readFileSync(path.join(root, "src", "data", f), "utf8")));   // 0.257.0: Basketball-Reference's minutes list
    const rec = currentRecords({ guide, teamFiles, today, tonight, scorers, deepPoints, activeTotals, extraLists, coachList, coachTeams: coachList ? coachTeams : null, current, franchiseStreaks });
    const tonightTeams = new Set((tonight || []).flatMap((g) => [g.home, g.away]));
    // 0.141.1: tonight's injury report caps the chance to play tonight: Out 0, Doubtful 25%, Questionable 60%. 0.141.5:
    // the newest report (latestInj, read at the top); the last saved one only if none could be read.
    const tonightStatus = {};
    try {
      const { tonightRowsOf } = await import("../src/injuries/report.js");
      const ij = path.join(root, "docs", "data", "injuries.json"), saved = fs.existsSync(ij) ? JSON.parse(fs.readFileSync(ij, "utf8")) : null;
      const rep = latestInj && !latestInj.none ? { date: today, players: tonightRowsOf(latestInj, today) } : saved;
      if (rep?.date === today && Array.isArray(rep.players)) {
        const { listedIds } = await import("../src/injuries/history.js");
        const teamIds = Object.fromEntries(Object.entries(teamFiles).map(([tri, f]) => [tri, new Set(Object.keys(f.names || {}))]));
        for (const L of Object.values(listedIds({ rows: rep.players }, store.names || {}, teamIds))) for (const x of L) tonightStatus[x.id] = x.status;
      }
    } catch (e) { warnings.push(`records: tonight's injury report not read (${e.message})`); }
    addChances(rec.items, teamFiles, { makeSampler, simulate, tonightTeams, tonightStatus });
    // NBA Cup career lists (src/records/cup.js): the Cup media guide's leaders plus this season's Cup games.
    let cupOut = null;
    const cupFile = path.join(root, "src", "data", `nba-cup-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(cupFile)) {
      const { cupRecords } = await import("../src/records/cup.js");
      const cup = JSON.parse(fs.readFileSync(cupFile, "utf8"));
      const finalTonight = sb.ok ? sb.data.games.filter((g) => g.date === today && g.seasonType === "cup-final").map((g) => ({ id: g.id, away: g.awayTri, home: g.homeTri, start: g.start })) : [];
      // 0.332.5 (the user, 12/14: "were the cup standings updated? I don't see the 2026 championship records"): the title game
      // never reaches the results store, so it is read here by itself, for the Cup's lists and the Cup tab only
      let cupFinalRow = null, cupFinalGames = null;
      if (cup.knockout?.championship && cup.knockout.championship <= today) {
        const { readCupFinal, cupFinalTeamGames } = await import("../src/records/cupfinal.js");
        const f = await readCupFinal(espn, cup.knockout.championship);
        if (f.row) { cupFinalRow = f.row; cupFinalGames = cupFinalTeamGames(f.row); Object.assign(NAMES, { ...f.names, ...NAMES }); console.log(`NBA Cup Championship: ${f.row.a} ${f.row.as}, ${f.row.h} ${f.row.hs} (${f.row.d}), ${Object.keys(f.row.pl).length} player lines, for the Cup's tables only`); }
        else if (cup.knockout.championship < today) warnings.push(`NBA Cup Championship (${cup.knockout.championship}): not in the Cup's tables, ${f.why}`);
      }
      const c = cupRecords({ cup, teamFiles, tonight, today, finalTonight, finalGames: cupFinalGames });
      // Chances from his games this season (all of them: a Cup game is a regular game).
      addChances(c.items, teamFiles, { makeSampler, simulate, tonightTeams: new Set(c.tonight.flatMap((g) => [g.home, g.away])), tonightStatus });
      rec.items.push(...c.items);
      // Cup games vs the rest of the season, per player and team (src/records/cupform.js, moved from GameFlow in 0.57).
      const { cupVsSeason } = await import("../src/records/cupform.js");
      const vsSeason = cupVsSeason({ teamFiles, cup });
      console.log(`NBA Cup vs season: ${vsSeason.players.length} players with 2+ Cup games, ${vsSeason.teams.length} teams`);
      // 0.258.0 (the user, 12/5: "id like to see QF, SF, and championship records … filters to look by season"): every Cup game of
      // every season, by round, for the Cup tab's records and totals (src/records/cuphistory.js)
      try {
        const { cupHistory } = await import("../src/records/cuphistory.js");
        const pf = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-cup-games-\d{4}-\d{2}\.json$/.test(f)).sort().pop();
        const H = cupHistory({ past: pf ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", pf), "utf8")) : null, rows: [...allGames(store).filter((g) => g.pl && g.hs != null), ...(cupFinalRow ? [cupFinalRow] : [])], cup, season: season - 1, names: NAMES });
        fs.writeFileSync(path.join(root, "docs", "data", "cuphistory.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, ...H }));
        // 0.259.0: the single-game marks by round, for NBA Live's bridge (v66), and each season's standings for the Cup tab
        const { cupBests } = await import("../src/records/cuphistory.js");
        fs.writeFileSync(path.join(root, "docs", "data", "cupbests.json"), JSON.stringify({ ...cupBests(H), today }));
        console.log(`NBA Cup history: ${H.games.length} games over ${H.seasons.length} Cups (${H.seasons.map((y) => `${y}: ${H.games.filter((g) => g.season === y).length}`).join(", ")}), ${H.lines.length} player lines`);
      } catch (e) { warnings.push(`NBA Cup history: ${e.message}`); }
      cupOut = { vsSeason, played: c.cupGamesPlayed, tonight: c.tonight, boards: Object.fromEntries(Object.entries(c.boards).map(([k, rows]) => [k, rows.slice(0, 25).map(({ name, team, live, now, base, rank, preRank }) => ({ name, team, live, now, base, rank: rank ?? null, preRank: preRank ?? null }))])),
        schedule: cup.group.filter((g) => g.d >= today).slice(0, 15), standings: c.standings, problems: c.problems };
      console.log(`NBA Cup: ${c.cupGamesPlayed} Cup games played this season, ${c.items.length} Cup marks within reach, ${c.tonight.length} Cup games tonight`);
    }
    // Franchise history (src/records/franchise.js): every player's totals with each franchise, from the NBA
    // Guide's year-by-year team pages, plus his games for that team this season.
    let franchiseOut = null;
    const fcFile = path.join(root, "src", "data", `nba-franchise-careers-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(fcFile)) {
      const { franchiseRecords } = await import("../src/records/franchise.js");
      const f = franchiseRecords({ careers: JSON.parse(fs.readFileSync(fcFile, "utf8")), teamFiles, tonight });
      addChances(f.items, teamFiles, { makeSampler, simulate, tonightTeams, tonightStatus });
      // The Tip-Off Guide's franchise marks say the same thing: keep one of each (the history list's).
      const seen = new Set(f.items.map((i) => `${strictKey(i.who)}|${i.team}|${i.stat}|${i.target}`));
      rec.items = rec.items.filter((i) => i.kind !== "franchise" || !seen.has(`${strictKey(i.who)}|${i.team}|${i.stat}|${i.target}`));
      rec.items.push(...f.items);
      rec.problems.push(...f.problems);
      franchiseOut = f.boards;
      console.log(`franchise history: ${f.items.length} franchise marks within reach (${f.items.filter((i) => i.tonight).length} playing tonight)`);
    }
    // Each franchise's single-game records (29 team media guides), for NBA Live's live checks and the Records tab.
    let franchiseGameOut = null;
    const fgFile = path.join(root, "src", "data", `nba-franchise-single-game-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(fgFile)) franchiseGameOut = JSON.parse(fs.readFileSync(fgFile, "utf8"));
    // Franchise single-season records on pace (src/records/franchiseSeason.js).
    let seasonPaceOut = null;
    const fsFile = path.join(root, "src", "data", `nba-franchise-seasons-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(fsFile)) {
      const { seasonPace } = await import("../src/records/franchiseSeason.js");
      seasonPaceOut = seasonPace({ seasons: JSON.parse(fs.readFileSync(fsFile, "utf8")), teamFiles });
      console.log(`franchise season records: ${seasonPaceOut.length} on pace for a top-3 season (${seasonPaceOut.filter((x) => x.place === 1).length} for the record)`);
    }
    // Cross-check: the same totals in the teams' notes and ESPN's career stats (docs/data/watch.json).
    const checks = { same: 0, differ: [] };
    try {
      const watch = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "watch.json"), "utf8"));
      const byName = new Map(rec.players.filter((p) => p.id).map((p) => [strictKey(p.name), p]));
      const seen = new Set();
      for (const t of watch.teams || []) for (const i of t.items || []) {
        const p = byName.get(strictKey(i.player));
        if (!p || !p.totals[i.stat] || !(i.scope === "career" || i.scope === "nba") || i.current == null || i.reached || i.stale) continue;
        const k = `${p.name}|${i.stat}|${i.origin}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (p.totals[i.stat].now === i.current) checks.same++;
        else checks.differ.push({ player: p.name, stat: i.stat, ours: p.totals[i.stat].now, theirs: i.current, source: i.origin === "espn" ? "ESPN career" : `${t.team} notes (${t.notesDate})` });
      }
      // Franchise totals: the history lists against the notes' franchise figures (the player and the name ahead).
      if (franchiseOut) {
        checks.franchise = { same: 0, differ: [] };
        for (const t of watch.teams || []) for (const i of t.items || []) {
          if (i.scope !== "franchise" || i.current == null || i.reached || i.stale) continue;
          const b = franchiseOut[t.team]?.[i.stat] || [];
          const pairs = [[i.player, i.current, true], ...(i.passing?.player && i.passing.total != null ? [[i.passing.player, i.passing.total, false]] : [])];
          for (const [name, theirs, mustLive] of pairs) {
            const r = b.find((x) => strictKey(x.name) === strictKey(name) && (mustLive || !x.live));
            if (!r) continue;
            if (r.now === theirs) checks.franchise.same++;
            else checks.franchise.differ.push({ player: r.name, stat: i.stat, ours: r.now, theirs, source: `${t.team} notes (${t.notesDate})` });
          }
        }
      }
      // 0.197.0/0.198.0 (the user, 11/29: "why the disconnect?"; 11/30: "try to figure out why you were unable to discern the
      // correct placement"): a team's notes print the place of the player being passed; ours comes from the list NBA Live
      // counts (Basketball-Reference's, the standard). The two are compared for every milestone:
      //   the same: nothing to say;
      //   the notes' number is the player's place among active players only: ours is shown, theirs said as that;
      //   otherwise they disagree: ours is shown, the notes' number beside it as printed, and the disagreement goes on the
      //   Records page's problems, because one of the two lists is wrong and the build can't tell which. (0.197.0 decided
      //   Booker's case for our list with a guess — Kyrie Irving passing Randolph this season — when our list had Dolph
      //   Schayes one place too high; the disagreement itself was the signal, and it was explained away.)
      checks.ranks = { same: 0, active: [], differ: [] };
      // Our list as it stood when the notes were written: an active player's games from that day on come off (a build after
      // tonight's games has them in; the notes don't).
      const KEYS = ["starter", "min", "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "tov", "stl", "blk"];
      const gamesOf = new Map();
      for (const f of Object.values(teamFiles || {})) for (const g of f.games || []) for (const [id, v] of Object.entries(g.pl || {})) {
        const n = f.names?.[id]; if (!n) continue;
        const o = Object.fromEntries(KEYS.map((k, j) => [k, v[j] || 0]));
        o.td = [o.pts, o.reb, o.ast, o.stl, o.blk].filter((x) => x >= 10).length >= 3 ? 1 : 0;
        const k = strictKey(n); if (!gamesOf.has(k)) gamesOf.set(k, []); gamesOf.get(k).push({ d: g.d, ...o });
      }
      const asOf = (x, stat, day) => (x.live ? x.now - (gamesOf.get(strictKey(x.name)) || []).filter((g) => g.d >= day).reduce((a, g) => a + (g[stat] || 0), 0) : x.now);
      let undone = 0;
      const { subsetPlace } = await import("../src/anticipate/watch.js");
      for (const t of watch.teams || []) for (const i of t.items || []) {
        // 0.369.0: a subset list ("by a teen") has its own places; the all-time list says nothing about them (subsetPlace)
        const sub = subsetPlace(i);
        if (sub) { if (sub === "undone") undone++; continue; }
        if (i.kind !== "pass" || i.scope !== "nba" || !i.passing?.player || i.passing.rank == null || i.reached || i.stale) continue;
        const day = t.notesDate || today, board = (rec.boards[i.stat] || []).map((x) => ({ ...x, then: asOf(x, i.stat, day) }));
        const row = board.find((x) => strictKey(x.name) === strictKey(i.passing.player));
        if (!row?.rank) continue;
        const rankThen = 1 + board.filter((x) => x.rank && x.then > row.then).length;
        const printed = i.passing.printed ?? i.passing.rank;
        if (rankThen === printed) {
          checks.ranks.same++;
          // an earlier build's correction that no longer holds (0.197.0's Randolph No. 75) goes back to the printed place
          if (i.passing.printed != null) { if (Array.isArray(i.why)) i.why = i.why.map((w) => String(w).replace(`#${i.passing.rank})`, `#${printed})`)); i.passing.rank = printed; delete i.passing.printed; delete i.passing.printedBy; delete i.passing.printedActive; undone++; }
          continue;
        }
        const activeRank = row.live ? 1 + board.filter((x) => x.live && x.then > row.then).length : null;
        const entry = { player: i.player, passing: row.name, stat: i.stat, ours: rankThen, theirs: printed, source: `${t.team} notes (${t.notesDate})` };
        i.passing.printed = printed;
        i.passing.rank = rankThen;
        i.passing.printedBy = `${t.team} notes`;
        if (activeRank === printed) { i.passing.printedActive = true; checks.ranks.active.push(entry); }
        else checks.ranks.differ.push(entry);
        if (Array.isArray(i.why)) i.why = i.why.map((w) => String(w).replace(`#${printed})`, `#${rankThen})`));
      }
      if (undone || checks.ranks.active.length || checks.ranks.differ.length) fs.writeFileSync(path.join(root, "docs", "data", "watch.json"), JSON.stringify(watch));
      for (const d of checks.ranks.differ) rec.problems.push(`${d.passing}'s place in ${d.stat}: No. ${d.ours} on our list, No. ${d.theirs} in the ${d.source} (${d.player}'s milestone)`);
      console.log(`records: notes places: ${checks.ranks.same} agree, ${checks.ranks.active.length} are active-player places, ${checks.ranks.differ.length} disagree${checks.ranks.differ.length ? `: ${checks.ranks.differ.map((d) => `${d.passing} ours No. ${d.ours}, ${d.source} No. ${d.theirs}`).join("; ")}` : ""}`);
    } catch { /* no watch list yet */ }
    // 0.142: the points list to its floor (about 120 ranked names), for the top-100 lines and NBA Live's tier cards; the rest 40.
    const boards = Object.fromEntries(Object.entries(rec.boards).map(([stat, rows]) => [stat, rows.slice(0, stat === "pts" ? Math.max(40, rows.filter((r) => r.rank).length) : 40).map(({ name, team, live, now, base, rank, preRank }) => ({ name, team, live, now, base, rank: rank ?? null, preRank: preRank ?? null }))]));
    // Stat titles in context (src/records/titles.js), from the NBA Guide's yearly leaders.
    let titles = null, awards = {};
    const histFile = path.join(root, "src", "data", `nba-history-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(histFile)) {
      const history = JSON.parse(fs.readFileSync(histFile, "utf8"));
      const { titleRace } = await import("../src/records/titles.js");
      titles = titleRace({ history, teamFiles });
      // Award résumés for every name the page shows (players on the lists and items, coaches, title races).
      const { resumes } = await import("../src/records/awards.js");
      const { nameKey } = await import("../src/notes/names.js");
      const R = resumes(history);
      const names = new Set([...rec.items.map((i) => i.who), ...rec.items.map((i) => i.passing?.name).filter(Boolean).flatMap((n) => n.split(" and ")),
        ...Object.values(rec.boards).flatMap((rows) => rows.slice(0, 40).map((r) => r.name)), ...Object.values(coachTeams), ...(titles || []).flatMap((t) => t.rows.map((r) => r.name))]);
      for (const n of names) { const r = R.get(nameKey(n)); if (r) awards[n] = r; }
    }
    // This season against each player's career, season by season (src/records/yoy.js, the NBA Guide's year-by-year stats).
    let context = null;
    const csFile = path.join(root, "src", "data", `nba-career-seasons-${season - 1}-${String(season).slice(2)}.json`);
    if (fs.existsSync(csFile)) {
      const { careerContext } = await import("../src/records/yoy.js");
      context = careerContext({ seasons: JSON.parse(fs.readFileSync(csFile, "utf8")), teamFiles }).slice(0, 400);
      console.log(`career context: ${context.length} notes (e.g. ${context.find((c) => c.kind === "change")?.text || "none"})`);
    }
    // Outside confirmations (Basketball Reference pages the user checked) settle disagreements in the checks.
    let settledErrata = [];
    const vFile = path.join(root, "src", "data", "verified-totals.json");
    if (fs.existsSync(vFile)) {
      const { settleChecks, settleProblems } = await import("../src/records/verified.js");
      const verified = JSON.parse(fs.readFileSync(vFile, "utf8"));
      settleChecks(checks, verified, today);
      const s = settleProblems(rec.problems, rec.players, verified);
      rec.problems = s.problems; settledErrata = s.errata;
    }
    // 0.64: every pass (all-time, franchise history, NBA Cup) to a place not worth saying is flagged for the pages.
    { const { isMinorPass, isSiteOnlyPass } = await import("../src/records/notable.js"); for (const i of rec.items) { if (isMinorPass(i)) i.minor = true; else if (isSiteOnlyPass(i)) i.siteOnly = true; } }
    // 0.195.0 (the audit): the coach and award maps fill in whatever order the rosters arrive, so a build with nothing new still
    // rewrote records.json; written in name order
    const byKey = (o) => (o ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))) : o);
    const recordsOut = { titles, awards: byKey(awards), context,
      generatedAt: out.generatedAt, through: rec.through, today, source: guide.source, items: rec.items, boards, checks, problems: rec.problems, errata: [...(guide.errata || []), ...settledErrata],
      coaches: byKey(coachTeams), teamRecords: guide.teamRecords, cup: cupOut, franchise: franchiseOut, seasonPace: seasonPaceOut, franchiseGame: franchiseGameOut,
    };
    // 0.140: every chance tonight in the records (all-time and franchise passes, NBA Cup lists, season pace) is the same
    // simulation as a milestone's, so it gets the same recalibration (src/anticipate/calibrate.js); the raw one is kept.
    try {
      const { fitCalibration, readCalls, calibrate, PLAY_ONLY } = await import("../src/anticipate/calibrate.js");
      // 0.141.9: the record chases' own fit, from their own scored calls; the milestones' fit until there are enough of them.
      const cf = path.join(root, "history", "calls.jsonl"), callsText = fs.existsSync(cf) ? fs.readFileSync(cf, "utf8") : "";
      // Fitted on the calls where he played: before 0.141.1 the record chases ignored the injury report, so their misses
      // with a player out taught a flaw that's fixed (26 of 227 calls, 11/12-11/20). Held out (train through 11/16 or
      // 11/17): Brier 0.2093 -> 0.1969 and 0.2223 -> 0.2085 (raw -> fit).
      const recFit = fitCalibration(readCalls(callsText, { kind: "records" }).filter((c) => c.played !== false)), fit = recFit || fitCalibration(readCalls(callsText));
      console.log(`records: calibrated with ${recFit ? `their own fit (${recFit.n} scored record calls)` : "the milestones' fit (too few scored record calls)"}`);
      let n = 0;
      const walk = (o) => { if (!o || typeof o !== "object") return; if (Array.isArray(o)) { for (const x of o) walk(x); return; }
        if (typeof o.pTonight === "number" && !("pTonightRaw" in o) && !PLAY_ONLY.has(o.stat)) { o.pTonightRaw = o.pTonight; o.pTonight = calibrate(o.pTonight, fit); n++; }
        for (const v of Object.values(o)) walk(v); };
      if (fit) { walk(recordsOut); console.log(`records: ${n} chances tonight recalibrated`); }
    } catch (e) { console.error(`record chances not recalibrated: ${e.message}`); }
    // 0.145.0: one chance per chase. A records item that is also a milestone (same player, stat, target, total) publishes
    // the same number on both pages (src/anticipate/onechance.js); the one that gave way is kept as `own` for scoring.
    try {
      const { oneChance } = await import("../src/anticipate/onechance.js");
      const wf = path.join(root, "docs", "data", "watch.json");
      const w = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, "utf8")) : null;
      if (w && (!w.today || w.today === today)) {
        const r = oneChance(recordsOut, w);
        if (r.fromRecords) fs.writeFileSync(wf, JSON.stringify(w));
        console.log(`records: one chance per chase: ${r.matched} shared with the milestones (${r.fromMilestones} take the milestones' number, ${r.fromRecords} the records')`);
      }
    } catch (e) { console.error(`records: chances not shared with the milestones: ${e.message}`); }
    // 0.145.0: one spelling per player: the franchise and Cup lists spell "Nikola Jokic", the all-time lists "Nikola Jokić".
    try { const { accentRecords, withSurnames, canonNames } = await import("../src/site/accents.js"); const canon = canonNames(NAMES), map = withSurnames(ACCENTS); for (const k of ["items", "cup", "franchise", "seasonPace", "franchiseGame", "boards", "context"]) accentRecords(recordsOut[k], map, canon); } catch (e) { console.error(`records: names not unified: ${e.message}`); }
    fs.writeFileSync(path.join(root, "docs", "data", "records.json"), JSON.stringify(recordsOut));
    // 0.141.9: tonight's record chances kept for scoring (scripts/score.js --records, the morning after), as the milestones'
    // are: every item playing tonight with a chance, the raw chance (what the recalibration learns from), the chance to play.
    // A later build the same day replaces the file, so the last build before tip-off is what gets scored.
    try {
      const { tonightChances } = await import("../src/records/predictions.js");
      const keep = tonightChances(recordsOut);
      const zlib = await import("node:zlib");
      fs.writeFileSync(path.join(root, "history", `predictions-records-${today}.json.gz`), zlib.gzipSync(JSON.stringify({ today, items: keep }), { level: 9 }));
      console.log(`records: ${keep.length} chances tonight kept for scoring`);
    } catch (e) { console.error(`record chances not kept for scoring: ${e.message}`); }
    console.log(`records: ${rec.players.filter((p) => p.id).length} guide players playing this season, ${rec.items.length} within reach (${rec.items.filter((i) => i.tonight).length} playing tonight); vs notes/ESPN: ${checks.same} agree, ${checks.differ.length} differ${rec.problems.length ? `; ${rec.problems.length} problems` : ""}`);
  } else console.log(`records: no Tip-Off Guide file for ${season - 1}-${String(season).slice(2)} (src/data/)`);
}
// 0.142: career feat boards (the user's screenshots, plus our box scores since) and the streaks NBA Live follows live
// (src/records/featboards.js, rules in src/records/featlive.js) -> docs/data/featlive.json.
{
  // Every boards file, oldest first; a later file's board replaces one of the same key (0.142.1: our own 25-5-3 board).
  const ffs = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^feat-boards-\d{4}-\d\d-\d\d\.json$/.test(f)).sort(), ff = ffs.join(" + ");
  if (ffs.length) {
    try {
      const { buildFeatLive } = await import("../src/records/featboards.js");
      const nf = path.join(root, "docs", "data", "notes-facts.json");
      const notesFacts = fs.existsSync(nf) ? JSON.parse(fs.readFileSync(nf, "utf8")) : null;
      const files = ffs.map((f) => JSON.parse(fs.readFileSync(path.join(root, "src", "data", f), "utf8")));
      const file = { ...files[0], boards: {}, streaks: {} };
      for (const x of files) { for (const [k, b] of Object.entries(x.boards || {})) file.boards[k] = { asOf: x.asOf, ...b }; Object.assign(file.streaks, x.streaks || {}); }
      // 0.166.0: the box scores back to 2016-17, for runs that reach past this season and for each kind of run's bar
      let featLogs = null, gpCareer = null;
      try { const pl = await pastLogs(); featLogs = pl.logs; gpCareer = pl.career; }
      catch (e) { warnings.push(`feat boards: the history logs could not be read (${e.message}); no runs are followed live`); }
      const F = buildFeatLive({ file, pg: playerGames(rows.filter((g) => !g.cupFinal)), names: NAMES, logs: featLogs,
        // 0.331.0: the dates of his earlier games, to say when a run of games played began (the Trends page's table)
        gpPast: gpCareer?.players ? (id) => (gpCareer.players[id] || []).map((r) => r[0]).sort() : null,
        nowTeam: (id) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : null),   // 0.370.25: a traded player's run is not ended by his old team's games
        tonightTeams: new Set((tonight || []).flatMap((g) => [g.home, g.away])), notesFacts,
        // 0.142.6: consecutive games played, last season's runs carried through this season's games (DNPs included)
        games: rows, gpBase: latestData(/^games-played-streaks-\d{4}-\d\d\.json$/), gpZero: (() => { const zf = latestData(/^zero-minute-games-\d{4}-\d\d\.json$/), byId = new Map(rows.map((g) => [String(g.id), g])); return zf ? { ...zf, rows: (zf.rows || []).filter((r) => (byId.get(String(r[0]))?.z || []).includes(String(r[3]))) } : zf; })() });   // 0.181.0: only the hand-read rows the played check kept
      fs.writeFileSync(path.join(root, "docs", "data", "featlive.json"), JSON.stringify({ generatedAt: out.generatedAt, today, ...F }));
      for (const p of F.problems) warnings.push(`feat boards: ${p}`);
      console.log(`feat boards: ${Object.keys(F.boards).length} boards from ${ff} (through ${F.asOf}, plus our games to ${F.through}); ${F.pre.length} lines for tonight; streaks live: ${F.streaks.map((x) => `${x.name} ${x.n} (${x.label})`).join(", ") || "none"}; team: ${F.teamStreaks.map((x) => `${x.team} ${x.n} ${x.label}`).join(", ") || "none"}; games played: ${F.ironman.slice(0, 5).map((x) => `${x.name} ${x.n}`).join(", ")}${F.teamEnded.length ? ` (over since the notes: ${F.teamEnded.map((x) => `${x.team} ${x.label} at ${x.n}, ${x.d}`).join("; ")})` : ""}${F.problems.length ? `; ${F.problems.length} problems` : ""}`);
    } catch (e) { console.error(`feat boards not written: ${e.message}`); }
  }
}
// 0.253.0 (the user, 12/5: "I like option B"): season and career highs for NBA Live (src/records/highs.js)
let HIGHS_ALLOWED = null;   // 0.264.0: career highs in points given up, team by team (the ranked list's lines are made further down)
try {
  const zlib = await import("node:zlib"), { buildHighs } = await import("../src/records/highs.js");
  const cf = path.join(root, "src", "data", "player-logs-career.json.gz");
  const careerFile = fs.existsSync(cf) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(cf))) : null;
  const H = buildHighs({ rows, careerFile, names: NAMES, today, slate: (tonight || []).map((g) => ({ away: g.away, home: g.home })) });
  fs.writeFileSync(path.join(root, "docs", "data", "highs.json"), JSON.stringify({ generatedAt: out.generatedAt, today, ...H }));
  // 0.370.29: docs/data/nbalive.json (src/nba/livefile.js): tonight's NBA game ids by ESPN event id, and charges drawn by team.
  // A block that could not be read keeps the last file's copy (the user's call, 12/19: "If every try misses, publish nothing new").
  try {
    const { nbaIdsFor, teamCharges } = await import("../src/nba/livefile.js");
    const lf = path.join(root, "docs", "data", "nbalive.json");
    let prev = null; try { prev = JSON.parse(fs.readFileSync(lf, "utf8")); } catch { prev = null; }
    let wl = null; try { wl = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "watch.json"), "utf8")); } catch { wl = null; }
    let nbaIds = prev?.nbaIds && prev.nbaIds.date === today ? prev.nbaIds : null;
    if (wl?.today === today && (wl.games || []).length) {
      try {
        const r = await fetch(`https://stats.nba.com/js/data/leaders/00_daily_lineups_${today.replace(/-/g, "")}.json`, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center", Referer: "https://www.nba.com/" }, signal: AbortSignal.timeout(20000) });
        if (r.ok) { const I = nbaIdsFor(await r.json(), wl.games); if (Object.keys(I.games).length) nbaIds = { built: new Date().toISOString(), date: today, games: I.games, ...(I.missing.length ? { missing: I.missing } : {}) }; }
      } catch { /* NBA.com not reached: the last copy for today stands */ }
    }
    const dir = path.join(root, "history", "nbacom", SEASON), files = [];
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((f) => /^g-\d+\.json$/.test(f))) { try { files.push(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))); } catch { /* a broken file is not counted */ } }
    const C = teamCharges(files);
    const hustle = C.teams.length ? { through: C.through, source: "NBA.com hustle box scores (boxscorehustlev2), summed by team", teams: C.teams, ...(C.missing.length ? { missing: C.missing } : {}) } : prev?.hustle || null;
    // 0.370.30: the advanced block, from history/nbacom/<season>/advanced.json (src/nba/advanced.js); the last copy stands when it cannot be made
    let advanced = prev?.advanced || null;
    try { const { advancedBlock } = await import("../src/nba/advanced.js"); const af = path.join(dir, "advanced.json");
      if (fs.existsSync(af)) { const A = advancedBlock({ adv: JSON.parse(fs.readFileSync(af, "utf8")), rows, names: NAMES }); if (A && A.teams.length === 30 && A.players.length >= 100) advanced = A; } } catch { /* the last copy stands */ }
    // 0.370.31: offensive fouls by team, counted from ESPN's plays (the Game Flow files); the last copy stands when none can be read
    let offFouls = prev?.offFouls || null;
    try { const { teamOffFouls } = await import("../src/nba/livefile.js"); const fd = path.join(root, "docs", "data", "flow", String(Number(SEASON.slice(0, 4)) + 1)), fl = [];
      if (fs.existsSync(fd)) for (const f of fs.readdirSync(fd).filter((f) => /^\d+\.json$/.test(f))) { try { fl.push(JSON.parse(fs.readFileSync(path.join(fd, f), "utf8"))); } catch { /* a broken file is not counted */ } }
      const dayById = new Map((rows || []).map((g) => [String(g.id), g.d])); const O = teamOffFouls(fl, (id) => dayById.get(id) || null); if (O.teams.length === 30) offFouls = { through: O.through, source: "ESPN play-by-play: plays typed \"Offensive Foul\" or \"Offensive Charge\", by the team that committed them", teams: O.teams }; } catch { /* the last copy stands */ }
    fs.writeFileSync(lf, JSON.stringify({ generatedAt: new Date().toISOString(), today, through: hustle?.through || null, ...(nbaIds ? { nbaIds } : {}), ...(advanced ? { advanced } : {}), ...(hustle ? { hustle } : {}), ...(offFouls ? { offFouls } : {}) }));
    console.log(`nbalive.json: ${nbaIds ? Object.keys(nbaIds.games).length : 0} NBA game ids for ${today}; charges for ${hustle ? hustle.teams.length : 0} teams through ${hustle?.through || "n/a"}; advanced ${advanced ? `${advanced.teams.length} teams, ${advanced.players.length} players through ${advanced.through}` : "none"}`);
  } catch (e) { warnings.push(`nbalive.json could not be written (${e.message}); NBA Live falls back to its own source`); }
  // 0.370.37: docs/data/seasonlines.json, every player's line in every game he played this season (src/nba/livefile.js), for NBA Live's own rules
  try {
    const { seasonLines } = await import("../src/nba/livefile.js"), { playedIn } = await import("../src/situations/played.js");
    const SLN = seasonLines(rows, NAMES, playedIn);
    if (SLN.rows.length) { fs.writeFileSync(path.join(root, "docs", "data", "seasonlines.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, ...SLN })); console.log(`seasonlines.json: ${SLN.rows.length} lines in ${Object.keys(SLN.games).length} games through ${SLN.through}`); }
  } catch (e) { warnings.push(`seasonlines.json could not be written (${e.message}); NBA Live falls back to its own source`); }
  HIGHS_ALLOWED = H.allowed || null;
  if (HIGHS_ALLOWED) console.log(`career highs allowed: ${Object.entries(HIGHS_ALLOWED.teams).sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([t, x]) => `${t} ${x.n}${x.run >= 2 ? ` (${x.run} straight)` : ""}`).join(", ")}`);
  console.log(`highs: ${Object.keys(H.players).length} players through ${H.through}${careerFile ? "" : " (no career file: career highs are this season's)"}; NBA's best: ${H.best.player.pts?.[0]} points, ${H.best.player.reb?.[0]} rebounds, ${H.best.player.ast?.[0]} assists`);
} catch (e) { console.error(`highs not written: ${e.message}`); }
// Streaks and anomalies: active streaks, team streaks, unusual games on each of the last 7 game dates.
{
  const pg = playerGames(rows);
  const dates = [...new Set(rows.filter((g) => g.pl).map((g) => g.d))].sort().slice(-7);
  // Career highs before this season (the 2016-17 on back-fill, and the NBA Guide's yearly points highs).
  let careers = null, logsData = null, logsFull = null, logsCareers = null, seasonsData = null, seasonTag = null, keyFn = (n) => n, awardsData = null;
  let shiftAll = null;   // 0.121: every player's shifts, found once for the Watch List lines and the Shifts table
  try {
    const { strictKey } = await import("../src/records/guide.js");
    keyFn = strictKey;
    const ends = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
    const tag = `${ends - 1}-${String(ends).slice(2)}`;
    seasonTag = tag;
    const csFile = path.join(root, "src", "data", `nba-career-seasons-${tag}.json`);
    // 0.173.0: one set of past games for every reader (pastLogs above). 0.110 had given the Bulls and Pelicans games of
    // 2016-18 only to the readers that could use a floor; every line is whole now.
    ({ plain: logsData, logs: logsFull, careers: logsCareers } = await pastLogs());
    seasonsData = fs.existsSync(csFile) ? JSON.parse(fs.readFileSync(csFile, "utf8")) : null;
    careers = careerHighs({ logs: logsCareers || logsFull, seasons: seasonsData, names: NAMES, ids: Object.keys(pg), season: tag, nameKey: strictKey });
  } catch (e) { console.error(`career highs not read: ${e.message}`); }
  // 0.325.0: where reaching a round number would put a player among the fewest games and the youngest (src/records/pace.js).
  // Written onto the Watch List's own items (`pace`), so the card and the site read one thing.
  let PACE_CTX = null;   // 0.333.2: the same table and this season's crossings, for the "reached last night" lines (history76 milestoneLines)
  try {
    const wf = path.join(root, "docs", "data", "watch.json");
    const pf = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^milestone-pace-\d{4}-\d\d\.json$/.test(f)).sort().pop();
    const { career: careerLogs } = await pastLogs();
    if (pf && fs.existsSync(wf) && careerLogs?.players) {
      const { PACE_STATS, PACE_AHEAD, seasonCrossings, priorFromLogs, paceFor, paceSay } = await import("../src/records/pace.js");
      const { comboIndex, comboFor, comboSay } = await import("../src/records/combo.js");
      const { PLAYER_BOX_KEYS } = await import("../src/espn/parse.js");
      const table = JSON.parse(fs.readFileSync(path.join(root, "src", "data", pf), "utf8"));
      const born = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "birthdates.json"), "utf8"));
      // 0.327.0: the all-time lists, to say "the first time any player has reached" a mark only he is at
      const lf = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^career-leaders-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().pop();
      const sf = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-career-scorers-\d{4}-\d\d\.json$/.test(f)).sort().pop();
      const leadersNow = { lists: { ...(lf ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", lf), "utf8")).lists : {}), ...(sf ? { pts: JSON.parse(fs.readFileSync(path.join(root, "src", "data", sf), "utf8")).map((r) => [r.name, r.pts]) } : {}) } };
      const marks = Object.fromEntries(PACE_STATS.map((k) => [k, Object.keys(table.stats[k] || {}).map(Number).sort((x, y) => x - y)]));
      // a rookie: no earlier game in the career logs or ESPN's logs, and not in the NBA Guide's player lines (the rule the
      // finder's rookie lines use). Anyone else without career logs is left out: his earlier totals are not known here.
      const inGuide = new Set(Object.keys(seasonsData?.players || {}).map(keyFn));
      const isRookie = (id) => !!NAMES[id] && !(logsData?.players?.[id] || []).length && !inGuide.has(keyFn(NAMES[id]));
      const args = { names: NAMES, prior: priorFromLogs(careerLogs, isRookie), boxKeys: PLAYER_BOX_KEYS, dob: born.dob, marks: (k) => marks[k] };
      const played = rows.filter((g) => !g.cupFinal && g.pl && g.d > table.through);
      const all = seasonCrossings({ ...args, rows: played }), before = seasonCrossings({ ...args, rows: played.filter((g) => g.d < today) });
      PACE_CTX = { table, crossings: all.crossings };
      const w = JSON.parse(fs.readFileSync(wf, "utf8")), slate = new Set(w.today === today ? (w.games || []).flatMap((g) => [g.homeTri, g.awayTri]) : []);
      // 0.328.0: several round numbers at once (src/records/combo.js): the marks file, with this season's marks over it
      const mf = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^milestone-marks-\d{4}-\d\d\.json\.gz$/.test(f)).sort().pop();
      const cIndex = mf ? comboIndex(JSON.parse((await import("node:zlib")).gunzipSync(fs.readFileSync(path.join(root, "src", "data", mf)))), all.crossings) : null;
      let asked = 0, front = 0, back = 0, off = 0, combos = 0;
      for (const t of w.teams || []) for (const i of t.items || []) {
        delete i.pace; delete i.combo; delete i.chase;
        if (i.kind !== "round" || i.scope !== "career" || !PACE_STATS.includes(i.stat) || i.reached || !i.espnId) continue;
        const e = before.entering[i.espnId] || args.prior(String(i.espnId));   // no game yet this season: his earlier games alone
        if (!e) continue;
        asked++;
        // our own count has to be the item's (a point or two apart is a stat correction; further apart, his games are not known well enough)
        if (Math.abs((e.tot[i.stat] || 0) - Number(i.current)) > 2) { off++; continue; }
        // "tonight": his team plays and the model gives him a chance at it tonight (the card says "would be"). Otherwise the
        // game he is expected to get there in, when that is within PACE_AHEAD games ("on pace for"); further out, nothing:
        // a place counted in games moves with every game he misses or falls short in.
        const tonight = slate.has(t.team) && Number(i.pTonight) > 0, ahead = Number(i.eta?.game);
        if (!tonight && !(i.eta?.date && ahead >= 1 && ahead <= PACE_AHEAD)) continue;
        const date = tonight ? today : i.eta.date;
        const p = paceFor({ stat: i.stat, mark: Number(i.target), games: e.g + (tonight ? 1 : ahead), date, dob: born.dob[i.espnId] || null, name: i.player }, table, all.crossings, leadersNow?.lists?.[i.stat] || null);
        // a combination only when the single stat does not already have him first
        if (cIndex && !(p && (p.only || p.games?.place === 1 || p.age?.place === 1))) {
          const c = comboFor({ stat: i.stat, mark: Number(i.target), games: e.g + (tonight ? 1 : ahead), date, dob: born.dob[i.espnId] || null, name: i.player, totals: e.tot }, cIndex, table.fromBy || {});
          if (c) { i.combo = { when: tonight ? "tonight" : date, say: comboSay(c), need: c.need, n: c.n, from: c.from, games: c.games, age: c.age }; combos++; }
        }
        if (!p) continue;
        i.pace = { rule: p.rule, when: tonight ? "tonight" : date, say: paceSay(p), from: p.from, n: p.n, ...(p.thin ? { thin: p.thin } : {}), ...(p.only ? { only: p.only } : {}), games: p.games, age: p.age };
        if (p.rule === "front") front++; else back++;
      }
      // 0.330.0 (the user, 12/14: "yes to the chase list. i like it"): every first place a current player can still reach, with
      // its deadline (src/records/chase.js) -> docs/data/chase.json; and a line on tonight's item when the deadline is near
      try {
        const { buildChases, endedChases, chaseCalendar, chaseSay, CHASE_SOON } = await import("../src/records/chase.js");
        const teamNow = {}; for (const g of [...played].sort((x, y) => String(x.d).localeCompare(String(y.d)))) for (const [id, x] of Object.entries(g.pl || {})) teamNow[id] = x[0] === 0 ? g.h : g.a;
        const first = played.map((g) => g.d).sort()[0] || today, cal = chaseCalendar(first, `${Number(SEASON.slice(0, 4)) + 1}-04-12`);
        const cRows = buildChases({ players: Object.keys(before.entering).map((id) => ({ id, name: NAMES[id], team: teamNow[id] || null, dob: born.dob[id] || null, now: before.entering[id], prior: args.prior(id) })), table, crossings: all.crossings, index: cIndex, cal, today, todayTeams: slate });
        const cf = path.join(root, "docs", "data", "chase.json"), prev = fs.existsSync(cf) ? JSON.parse(fs.readFileSync(cf, "utf8")) : null;
        const ended = endedChases(prev, cRows, { today, state: (id) => all.entering[id] || null, crossings: all.crossings });
        fs.writeFileSync(cf, JSON.stringify({ today, generatedAt: new Date().toISOString(), from: table.from, fromBy: table.fromBy || null, rows: cRows.map((r) => ({ ...r, say: chaseSay(r) })), ended }));
        let near = 0;
        for (const t of w.teams || []) { if (!slate.has(t.team)) continue; for (const i of t.items || []) {
          if (i.kind !== "round" || i.scope !== "career" || i.reached) continue;
          const r = cRows.filter((x) => x.id === String(i.espnId) && x.stat === i.stat && x.mark === Number(i.target) && (x.by === "games" ? x.room : x.gamesEst) <= CHASE_SOON)[0];
          if (r) { i.chase = { say: chaseSay(r), status: r.status, by: r.by, key: r.key }; near++; }
        } }
        console.log(`chase list: ${cRows.length} chases (${cRows.filter((r) => r.kind === "combo").length} combinations) from ${new Set(cRows.map((r) => r.id)).size} players, ${ended.length} ended in the last week; ${near} on tonight's items`);
      } catch (e) { console.error(`chase list not written: ${e.message}`); }
      fs.writeFileSync(wf, JSON.stringify(w));
      console.log(`milestone pace: ${asked} round-number items asked, ${front} for the front, ${back} for the back, ${combos} with a combination${off ? `, ${off} left out (our count of his total is more than 2 from the item's)` : ""}; ${all.crossings.length} marks reached this season since ${table.through}`);
    }
  } catch (e) { console.error(`milestone pace not written: ${e.message}`); }

  // Prep stats (0.66): season vs career, spans, player streak watch, vs tonight's opponent, through N games.
  let featRuns = null, teamNicks = null;
  try {
    const { prepLines } = await import("../src/anticipate/prep.js");
    const wf = path.join(root, "docs", "data", "watch.json");
    const w = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, "utf8")) : { games: [] };
    // 0.264.0: a neutral-site game (a Cup semifinal, a game abroad) is marked, so no line says a home or road record or split
    // applies tonight (situational.js and records.js recordTonight both ask); the scoreboard says which games are
    const neutralHome = new Set((sb.ok ? sb.data.games : []).filter((g) => g.date === today && g.neutral).map((g) => g.homeTri));
    const slate = (w.today === today ? w.games : []).map((g) => ({ away: g.awayTri, home: g.homeTri, ...(neutralHome.has(g.homeTri) ? { neutral: true } : {}) }));
    // 0.106: every player's runs by franchise since 1993-94, so a streak line can say where a run stands in his team's history.
    try {
      const rf = path.join(root, "src", "data", seasonFile("player-feat-runs", ".json.gz"));
      const zlib = await import("node:zlib");
      if (fs.existsSync(rf)) { featRuns = JSON.parse(zlib.gunzipSync(fs.readFileSync(rf))); const { TEAMS: T } = await import("../src/teams.js"); teamNicks = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.nick])); }
    } catch (e) { console.error(`franchise runs not read: ${e.message}`); }
    // 0.141.15: the game notes' facts (written by tonight.js, earlier in the build), for streaks the notes were following.
    let notesFacts = null;
    try { const nf = path.join(root, "docs", "data", "notes-facts.json"); if (fs.existsSync(nf)) notesFacts = JSON.parse(fs.readFileSync(nf, "utf8")); } catch (e) { console.error(`notes facts not read for prep: ${e.message}`); }
    // 0.205.0: the awards lists, for how well known a player is (prep.js prominence)
    let awardsEarly = null;
    try { const hfa = path.join(root, "src", "data", `nba-history-${seasonTag}.json`); if (fs.existsSync(hfa)) awardsEarly = JSON.parse(fs.readFileSync(hfa, "utf8")).awards || null; } catch { /* no awards: this season's role alone */ }
    // 0.238.0: the career logs too (every game since 2003-04), for a player's own best and worst starts
    let careerEarly = null; try { careerEarly = (await pastLogs()).career; } catch { /* without it, the starts count from 2016-17 */ }
    // 0.350.0: this season's draft (tools/fetch-draft.mjs), for a top pick's standing in his first season
    let draftData = null; try { const df = path.join(root, "src", "data", `draft-${String(seasonTag || "").slice(0, 4)}.json`); if (fs.existsSync(df)) draftData = JSON.parse(fs.readFileSync(df, "utf8")); } catch { /* no draft file: no floor */ }
    // 0.370.159: who has been named to an All-NBA team (tools/fetch-all-nba.mjs), for whether career points make a name
    let allNbaData = null; try { allNbaData = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "all-nba.json"), "utf8")); } catch (e) { console.error(`All-NBA file not read (career points make no one a name): ${e.message}`); }
    // 0.370.121: the results of earlier seasons, so a home or road streak that ended last night is counted as the running line counted it
    let resHist = null; try { resHist = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-results-history.json"), "utf8")); } catch { resHist = null; }
    const prep = prepLines({ past: resHist, draft: draftData, allNba: allNbaData, pg, rows, logs: logsCareers || logsData, career: careerEarly, seasons: seasonsData, names: NAMES, nameKey: keyFn, season: seasonTag, games: slate, runs: featRuns, nicks: teamNicks, notesFacts, awards: awardsEarly });
    // 0.203.0: season totals against his own best season (src/records/seasontotals.js), for the Records page.
    try {
      const { seasonTotals, NEAR } = await import("../src/records/seasontotals.js");
      const st = seasonTotals({ pg, seasons: seasonsData, names: NAMES, nameKey: keyFn, season: seasonTag });
      fs.writeFileSync(path.join(root, "docs", "data", "seasontotals.json"), JSON.stringify({ generatedAt: new Date().toISOString(), through: rows.reduce((a, g) => (g.d > a ? g.d : a), ""), near: NEAR, rows: st }));
      console.log(`season totals: ${st.filter((r) => r.status === "passed").length} past their best season in fewer games, ${st.filter((r) => r.status === "near").length} at 85%+ of it (e.g. ${st[0]?.text || "none"})`);
    } catch (e) { console.error(`season totals not written: ${e.message}`); }
    // Season-long and morning-after lines (0.70): trades, starter/bench, vs MVP season, lineups, record turns, best
    // since Christmas, who has beaten the best teams, month ratings and totals, rookies, last night's unique lines.
    let lastNight = [], zeros = {};
    lastTime = null;
    try {
      const { seasonLongLines } = await import("../src/anticipate/seasonlong.js");
      const hf2 = path.join(root, "src", "data", `nba-history-${seasonTag}.json`);
      awardsData = fs.existsSync(hf2) ? JSON.parse(fs.readFileSync(hf2, "utf8")).awards : null;
      const brf = path.join(root, "src", "data", "brothers.json"), brothers = fs.existsSync(brf) ? JSON.parse(fs.readFileSync(brf, "utf8")) : null;
      const sl = seasonLongLines({ pg, rows, logs: logsData, careers: logsCareers, seasons: seasonsData, awards: awardsData, names: NAMES, nameKey: keyFn, season: seasonTag, slate, today, brothers, fullLogs: logsFull });
      const yday = new Date(Date.parse(`${today}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
      // 0.222.0: a short run that undoes weeks (seasonlong.js reversalLines) is last night's news when the team is off tonight;
      // when it plays, the line is in tonight's notes with the other turn lines
      const onSlate = new Set(slate.flatMap((g) => [g.away, g.home]));
      lastNight = sl.lines.filter((l) => (l.kind === "unique" || (String(l.key).startsWith("reverse|") && !onSlate.has(l.team))) && l.date >= yday).sort((a, b) => b.score - a.score);
      // 0.82: a first career game without a point, a rebound or an assist (the user, 11/16: Trae Young's first scoreless
      // game in 512). Last night's go to "From last night"; the players who have never had one go to NBA Live.
      try {
        const { zeroCareers, zeroWatch, zeroLines } = await import("../src/anticipate/zeros.js");
        const { plainName } = await import("../src/anticipate/finder.js");
        const pcf = path.join(root, "src", "data", `nba-postseason-careers-${seasonTag}.json`);
        const allStar = fs.existsSync(pcf) ? Object.fromEntries((JSON.parse(fs.readFileSync(pcf, "utf8")).allStarSelections || []).map((x) => [plainName(x.name), x.selections])) : null;
        const zargs = { pg, logs: logsCareers || logsFull || logsData, seasons: seasonsData, names: NAMES, nameKey: keyFn };
        const zl = zeroLines({ pg, careersBefore: zeroCareers({ ...zargs, before: yday }), since: yday, allStar, plainName });
        lastNight = [...zl, ...lastNight].sort((a, b) => b.score - a.score);
        zeros = zeroWatch(zeroCareers(zargs), new Set(slate.flatMap((g) => [g.away, g.home])));
        console.log(`firsts: ${zl.length} first game(s) without a point, rebound or assist last night; ${Object.keys(zeros).length} of tonight's players have never had one`);
      } catch (e) { prep.errors.push(`zeros: ${e.message}`); }
      // 0.89: "the first since…": the guides' last-time pages (three teams) counted forward, and every team's points
      // and margins from its own games. Last night's go to "From last night"; the rest feeds NBA Live and the Index.
      try {
        const { advance, scoreFeats, firstSince, watchList } = await import("../src/records/lasttime.js");
        const ltf = path.join(root, "src", "data", `last-time-${seasonTag}.json`), rhf = path.join(root, "src", "data", "nba-results-history.json");
        const feats = [...(fs.existsSync(ltf) ? advance(JSON.parse(fs.readFileSync(ltf, "utf8")), rows, NAMES) : []),
          ...scoreFeats({ deep: await loadDeep(), history: fs.existsSync(rhf) ? JSON.parse(fs.readFileSync(rhf, "utf8")) : null, rows })];
        // 0.90: each team's single-game marks from the same games (most and fewest points, largest win and loss).
        // 0.93: where a guide prints the mark (19 guides), the print is the mark through last season; the box-score marks
        // (rebounds, threes, a quarter's points, an opponent's) come from the same file.
        const { teamGameRecords, recordLines, boxRecordLines, boxTable, leagueRecordLines, withLeagueFirst, liveTeamMarks } = await import("../src/records/teamgame.js");
        // 0.107.9: an NBA record comes before a franchise one (the league's record book; a franchise line for the same mark folds into it)
        const lbf = path.join(root, "src", "data", `nba-record-book-${seasonTag}.json`), leagueBook = fs.existsSync(lbf) ? JSON.parse(fs.readFileSync(lbf, "utf8")) : null;
        const tgf = path.join(root, "src", "data", `team-game-records-${seasonTag}.json`), printed = fs.existsSync(tgf) ? JSON.parse(fs.readFileSync(tgf, "utf8")) : null;
        const teamGame = teamGameRecords({ deep: await loadDeep(), history: fs.existsSync(rhf) ? JSON.parse(fs.readFileSync(rhf, "utf8")) : null, rows, printed });
        const bl = printed ? boxRecordLines(printed, rows, yday, today) : [];
        const rl = withLeagueFirst(leagueBook ? leagueRecordLines({ book: leagueBook, rows, since: yday, today }) : [], [...bl, ...recordLines(teamGame, yday, today)]), setNow = new Set(rl.map((l) => `${l.team}|${l.date}`));
        // A team mark says it all: the "first since" line for the same team and night is dropped.
        const fl = firstSince(feats, yday, today).filter((l) => l.player || !setNow.has(`${l.team}|${l.date}`));
        lastNight = [...rl, ...fl, ...lastNight].sort((a, b) => b.score - a.score);
        lastTime = { feats, watch: watchList(feats, [...new Set(slate.flatMap((g) => [g.away, g.home]))], today) };
        fs.writeFileSync(path.join(root, "docs", "data", "lasttime.json"), JSON.stringify({ generatedAt: out.generatedAt, through, teamGame, teamBox: printed ? boxTable(printed) : [], teamBoxSeason: withLeagueFirst(leagueBook ? leagueRecordLines({ book: leagueBook, rows, since: `${Number(seasonTag.slice(0, 4))}-08-01`, today }) : [], [...(printed ? boxRecordLines(printed, rows, `${Number(seasonTag.slice(0, 4))}-08-01`, today) : []), ...recordLines(teamGame, `${Number(seasonTag.slice(0, 4))}-08-01`, today)]).sort((a, b) => (a.date < b.date ? 1 : -1)).map((l) => ({ date: l.date, team: l.team, text: l.text })), feats: feats.filter((f) => f.last), season: firstSince(feats, `${Number(seasonTag.slice(0, 4))}-08-01`, today).map((l) => ({ date: l.date, team: l.team, text: l.text })) }));
        // 0.109.0: the same marks for NBA Live's card (bridge v24), as they stand this morning, each with what backs its number
        if (printed) {
          const msf = path.join(root, "src", "data", "team-marks-sources.json"), tm = liveTeamMarks({ printed, rows, today, sources: fs.existsSync(msf) ? JSON.parse(fs.readFileSync(msf, "utf8")) : null, book: leagueBook });
          fs.writeFileSync(path.join(root, "docs", "data", "teammarks.json"), JSON.stringify({ generatedAt: out.generatedAt, ...tm }));
          const all = Object.values(tm.teams).flatMap((t) => t.m);
          console.log(`team marks for NBA Live: ${all.length} whole-game marks for ${Object.keys(tm.teams).length} teams, ${all.filter((m) => m.ok).length} with a second source for the number; ${Object.keys(tm.league).length} league marks`);
        }
        console.log(`last time: ${feats.length} feats on file; ${fl.length} first-since line(s) from last night`);
      } catch (e) { console.error(`last-time lines not made: ${e.message}`); }
      // 0.192.0 (the user, 11/29, from the season backfill of the buzz check: "1, 4, and birthdays are fine to start", and
      // Deandre Ayton's four straight games without a point): scoreless runs, team season highs and lows, teammates in the
      // same game, and age records (src/records/nightfeats.js). Last night's go to "From last night"; the runs still going
      // and a teenager's points chase go to tonight's notes.
      try {
        const { scorelessLines, teamMarkLines, mateLines, ageLines, teenChase } = await import("../src/records/nightfeats.js");
        const K = Object.fromEntries((seasonsData?.keys || []).map((c, i) => [c, i]));
        const guide = new Map(Object.entries(seasonsData?.players || {}).map(([n, r]) => [keyFn(n), r]));
        const careersBefore = {};
        for (const id of Object.keys(pg)) { const r = guide.get(keyFn(NAMES[id] || "")); if (r?.length) careersBefore[id] = { games: r.reduce((a, x) => a + (x[K.g] || 0), 0), pts: r.reduce((a, x) => a + (x[K.pts] || 0), 0) }; }
        const sc = scorelessLines({ pg, names: NAMES, careers: careersBefore, stars: prep.stars || {}, since: yday });
        // 0.193.0: teamnight (seasonlong.js, 0.79) already says the league's season high in a box stat; its number isn't said twice
        const records = lastNight.filter((l) => /^(teambox|teamgame|league|teamnight)\|/.test(String(l.key)));
        const tm = teamMarkLines({ rows, since: yday, records });
        const rdj = (f) => { const p = path.join(root, "src", "data", f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null; };
        const mates = mateLines({ rows, hist: rdj("teammates-history-2025-26.json"), names: NAMES, since: yday });
        const dob = rdj("birthdates.json")?.dob || null, ageHist = rdj("age-history-2025-26.json");
        const ages = ageLines({ pg, dob, hist: ageHist, names: NAMES, since: yday }), chase = teenChase({ pg, dob, hist: ageHist, names: NAMES, today });
        // 0.222.0: the company a young or an old player's whole line keeps ("no other teenager has had…"), and a player's own
        // back-to-back of something he almost never does (Jalen Brunson's two games without a free throw attempt)
        let combo = [], own = [], teenPairs = { tonight: [], last: [] };
        try {
          const { ageComboLines } = await import("../src/records/nightfeats.js"), cf = path.join(root, "src", "data", "age-combos-2025-26.json.gz");
          const { default: zlib } = await import("node:zlib");
          const older = rdj("older-ids.json")?.dob || {};
          const comboHist = fs.existsSync(cf) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(cf)).toString("utf8")) : null;
          if (comboHist) combo = ageComboLines({ pg, dob: { ...older, ...(dob || {}) }, hist: comboHist, names: NAMES, stars: prep.stars || {}, since: yday });
          // 0.349.0 (the user, 12/14: "it makes sense to track the teenage stuff"): a teenager's games of two round numbers at
          // once, his place and the leader since 1973-74: tonight's line, and last night's when the game moved him (left to
          // the age-group line when that already spoke for the game)
          if (comboHist) {
            const { teenPairLines } = await import("../src/records/nightfeats.js");
            teenPairs = teenPairLines({ pg, dob: { ...older, ...(dob || {}) }, hist: comboHist, names: NAMES, today, since: yday });
            const spoken = new Set(combo.map((l) => String(l.key).replace(/^agecombo\|/, "")));
            teenPairs.last = teenPairs.last.filter((l) => !spoken.has(String(l.key).replace(/^teenpair\|/, "")));
            console.log(`teen pairs: ${teenPairs.tonight.length} line(s) for tonight${teenPairs.tonight.length ? `: ${teenPairs.tonight.map((l) => l.text.slice(0, 140)).join("; ")}` : ""}; ${teenPairs.last.length} from last night`);
          }
          const { ownRunLines } = await import("../src/anticipate/ownrun.js"), careerLogs = (await pastLogs()).career;
          if (careerLogs) own = ownRunLines({ pg, career: careerLogs, names: NAMES, stars: prep.stars || {}, since: yday });
          // 0.224.0: the players a game away from such a run, for NBA Live's card (the stricter bar the user approved)
          if (careerLogs) { const { ownRunWatch } = await import("../src/anticipate/ownrun.js"); prep.ownLive = ownRunWatch({ pg, career: careerLogs, names: NAMES, stars: prep.stars || {}, today }); }
          console.log(`age groups: ${combo.length} line(s) from last night${combo.length ? `: ${combo.map((l) => l.text.slice(0, 90)).join("; ")}` : ""}; a player's own back-to-back: ${own.length}${own.length ? `: ${own.map((l) => l.text.slice(0, 90)).join("; ")}` : ""}`);
        } catch (e) { console.error(`age-group and own-run lines not made: ${e.message}`); }
        // 0.232.0 (the user, 12/4, of a post counting Cooper Flagg's games with 25+ points, 10+ assists, 5+ rebounds and 5+ steals:
        // "I'm not saying track this one specifically, but the concept of it"): how many times a player has had last night's
        // line and who has had it more, for a line rare in all (src/records/combocount.js). A player the age-group line already
        // spoke for is left to it.
        let counts = [];
        try {
          const { countComboLines } = await import("../src/records/combocount.js"), kf = path.join(root, "src", "data", "combo-lines-2025-26.json.gz");
          const { default: zlib } = await import("node:zlib");
          // 0.234.0: positions for a place by position: the history table's (rulings applied), then this season's newcomers by
          // tonight's roster label (a newcomer is never "?": one label), then the user's rulings again over both
          const mfp = path.join(root, "src", "data", "morefeats-history-2025-26.json.gz"), { posGroup } = await import("../src/situations/oddlines.js");
          const posMap = fs.existsSync(mfp) ? { ...(JSON.parse(zlib.gunzipSync(fs.readFileSync(mfp)).toString("utf8")).pos || {}) } : {};
          for (const [id, l] of Object.entries(rosterPos)) if (!posMap[id] && posGroup(l)) posMap[id] = posGroup(l);
          for (const [id, r] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, "src", "data", "positions.json"), "utf8")).ruled || {})) posMap[id] = r.pos;
          if (fs.existsSync(kf)) counts = countComboLines({ pg, hist: JSON.parse(zlib.gunzipSync(fs.readFileSync(kf)).toString("utf8")), names: NAMES, stars: prep.stars || {}, since: yday,
            skip: new Set(combo.map((l) => String(l.key).replace(/^agecombo\|/, ""))), pos: posMap });
          console.log(`a line's career count: ${counts.length} line(s) from last night${counts.length ? `: ${counts.map((l) => l.text.slice(0, 120)).join("; ")}` : ""}`);
        } catch (e) { console.error(`a line's career count, lines not made: ${e.message}`); }
        // 0.225.0: a team's k-th different player to reach a mark, against the game every team-season since 1973-74 got its k-th
        // (src/records/teamdepth.js; the user, 12/3, of six Timberwolves with a 30-point game: "is this something or nothing")
        let depth = [];
        try {
          const { teamDepthLines } = await import("../src/records/teamdepth.js"), df = path.join(root, "src", "data", "team-depth-2025-26.json");
          if (fs.existsSync(df)) depth = teamDepthLines({ pg, names: NAMES, hist: JSON.parse(fs.readFileSync(df, "utf8")), since: yday });
          console.log(`a team's different players: ${depth.length} line(s) from last night${depth.length ? `: ${depth.map((l) => l.text.slice(0, 110)).join("; ")}` : ""}`);
        } catch (e) { console.error(`a team's different players, lines not made: ${e.message}`); }
        lastNight = [...sc.last, ...tm, ...mates, ...ages, ...combo, ...teenPairs.last, ...counts, ...own, ...depth, ...lastNight].sort((a, b) => b.score - a.score);
        // 0.355.0 (the user, 12/16: "i like the stretch against history, which should be vast"): a player's last N games against
        // every N-game stretch since 1973-74 (src/situations/stretches.js; the table is tools/stretch-table.mjs's)
        let stretch = [];
        try { const sf = fs.readdirSync(path.join(root, "docs", "ref")).filter((f) => /^stretch-logs-\d{4}-\d\d\.json\.gz$/.test(f)).sort().pop();   // 0.356.0: in docs/ref, where the Stretches page reads it too
          if (sf) { const { decodeStretchTable, currentSeasons, stretchLines, packNow, stretchBoard, BOARD } = await import("../src/situations/stretches.js");
            const y = +today.slice(0, 4) - (+today.slice(5, 7) < 8 ? 1 : 0), sea = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
            const curS = currentSeasons(rows.filter((g) => g.d < today), NAMES, sea);
            const histS = decodeStretchTable(JSON.parse((await import("node:zlib")).gunzipSync(fs.readFileSync(path.join(root, "docs", "ref", sf))).toString("utf8")));
            stretch = stretchLines({ hist: histS, cur: curS, slate, today });
            // 0.370.104 (the user, 12/23: "the run of history should show me the stretches … i dont have the computing power to find
            // those stretches and id be guessing with the filters"): the page's two lists, this season's rarest runs of games and
            // calendar months, found here and carried in the page's own file (`board`). Its failure leaves the page its filters.
            let board = null;
            try { board = { ...stretchBoard({ hist: histS, cur: curS, today }), others: BOARD.others, monthG: BOARD.monthG }; console.log(`stretch board: ${board.runs.length} run(s) of games and ${board.months.length} calendar month(s) that ${BOARD.others} or fewer other players have matched`); }
            catch (e) { board = null; console.error(`stretch board not built: ${e.message}`); }
            // this season's games for the Stretches page (docs/stretches.html), beside the table it names
            fs.writeFileSync(path.join(root, "docs", "data", "stretch-now.json"), JSON.stringify({ ...packNow(curS, { table: sf, through: rows.filter((g) => g.d < today).map((g) => g.d).sort().pop() || null }), ...(board ? { board } : {}), generatedAt: new Date().toISOString() }));
            console.log(`stretches against history: ${stretch.length} line(s)${stretch.length ? `: ${stretch.map((l) => l.text.slice(0, 150)).join("; ")}` : ""}`); } } catch (e) { stretch = []; console.error(`stretches against history not built: ${e.message}`); }   // its own failure never takes the night's other lines with it
        // 0.361.0 (the user, 12/17: "The teenage one works"): a teenager one or two from the next name on a count, with the
        // games his team has left before he turns 20 (ESPN's schedule, read only for a team with such a line)
        let teenCounts = [];
        try {
          const { teenCountLines, isTeen } = await import("../src/records/nightfeats.js"), { teamFromText } = await import("../src/teams.js");
          const first = teenCountLines({ pg, dob, hist: ageHist, names: NAMES, today }), gamesLeft = {};
          if (first.length) {
            const tids = (await espn.teams()).data?.ids || {};
            for (const l of first) {
              try { const r = tids[l.team] ? await espn.schedule(tids[l.team]) : null;
                if (r?.ok) gamesLeft[l.id] = r.data.games.filter((g) => !g.final && g.date >= today && isTeen(dob[l.id], g.date)).sort((a, b) => (a.date < b.date ? -1 : 1))
                  .map((g) => { const home = teamFromText(g.home || "") === l.team, opp = teamFromText((home ? g.away : g.home) || ""); return { date: g.date, vs: `${home ? "vs" : "@"} ${opp || "?"}` }; });
              } catch { /* no schedule: the line goes without the games left */ }
            }
          }
          teenCounts = teenCountLines({ pg, dob, hist: ageHist, names: NAMES, today, gamesLeft });
          console.log(`teen counts: ${teenCounts.length} line(s) for tonight${teenCounts.length ? `: ${teenCounts.map((l) => l.text).join(" | ")}` : ""}`);
        } catch (e) { teenCounts = []; console.error(`teen counts not built: ${e.message}`); }
        prep.lines.push(...sc.prep, ...chase, ...teenPairs.tonight, ...teenCounts, ...stretch);
        const noDob = Object.keys(pg).filter((id) => dob && !dob[id]).map((id) => NAMES[id] || id);
        console.log(`night feats: ${sc.prep.length} scoreless run(s) going, ${sc.last.length} ended last night; ${tm.length} team season mark line(s); ${mates.length} teammate line(s); ${ages.length} age line(s), ${chase.length} teen chase; ${noDob.length} of this season's players without a birthdate${noDob.length ? ` (${noDob.slice(0, 8).join(", ")})` : ""}`);
      } catch (e) { prep.errors.push(`night feats: ${e.message}`); }
      // 0.193.0 (the user, 11/29, 4:52 PM: "#5 … #10 … All the medium stuff can be built too", and Giannis's first game off the
      // bench since December 2015): src/records/seasonfeats.js against src/data/season-history-2025-26.json.
      try {
        const F = await import("../src/records/seasonfeats.js");
        const hf = path.join(root, "src", "data", "season-history-2025-26.json");
        const hist = fs.existsSync(hf) ? JSON.parse(fs.readFileSync(hf, "utf8")) : null;
        // a rookie: no game in the archive, and no debut year before this season (ESPN's, src/data/birthdates.json)
        const debut = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, "src", "data", "birthdates.json"), "utf8")).debut || {}; } catch { return {}; } })();
        const known = new Set(hist?.ids || []), rookies = Object.keys(pg).filter((id) => hist && !known.has(id) && !(debut[id] < +seasonTag.slice(0, 4)));
        const st = F.startLines({ pg, names: NAMES, hist, since: yday, today });
        const rk = F.rookieLines({ pg, names: NAMES, hist, rookies, since: yday });
        const op = F.openLines({ pg, names: NAMES, hist, since: yday });
        const vn = F.venueLines({ rows, hist, since: yday });
        // 0.209.0: a career count's rank among guards, forwards or centers (src/records/morefeats.js posClause)
        const mf = path.join(root, "src", "data", "morefeats-history-2025-26.json.gz");
        const more = fs.existsSync(mf) ? JSON.parse((await import("node:zlib")).gunzipSync(fs.readFileSync(mf))) : null;
        const cr = F.careerLines({ pg, names: NAMES, hist: more ? { ...hist, pos: more.pos } : hist, since: yday });
        const px = F.prefixLines({ pg, names: NAMES, hist, since: yday });
        const rn = F.runLines({ rows, pg, names: NAMES, hist, today });
        const mo = F.monthLines({ rows, today });
        lastNight = [...st.last, ...rk, ...op, ...vn, ...cr.last, ...px, ...lastNight].sort((a, b) => b.score - a.score);
        prep.lines.push(...st.prep, ...cr.prep, ...rn, ...mo);
        prep.starts = st.table;
        // 0.194.0: every player's straight starts for the #lineups post (cloudflare/lineups.js outNotes): a starter out of the five
        fs.writeFileSync(path.join(root, "docs", "data", "starts.json"), JSON.stringify({ generatedAt: new Date().toISOString(), through: yday, note: "name: [straight starts in games played, first of them, last game off the bench (null: none since 1993-94), team]", players: st.all }));
        console.log(`season feats: ${st.last.length} off the bench after a long run, ${st.prep.length} starts line(s); ${rookies.length} rookies, ${rk.length} rookie line(s); ${op.length} opening run(s); ${vn.length} home/road start(s); ${cr.last.length} career count(s), ${cr.prep.length} for tonight; ${px.length} through-N line(s); ${rn.length} win-streak stretch(es); ${mo.length} month defence line(s)`);
        // 0.209.0 (the user, 12/2: fourteen old posts, "it's more of a concept"; "all nine work"): src/records/morefeats.js
        // against src/data/morefeats-history-2025-26.json.gz and the playoff results.
        try {
          const M = await import("../src/records/morefeats.js");
          const dob = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, "src", "data", "birthdates.json"), "utf8")).dob || {}; } catch { return {}; } })();
          const fn = M.firstNLines({ pg, names: NAMES, hist: more, rookies, since: yday });
          const mr = M.madeRunLines({ pg, names: NAMES, hist: more, since: yday });
          const tr = M.rareTrioLines({ pg, names: NAMES, hist: more, since: yday });
          const sc = M.seasonComboLines({ pg, names: NAMES, hist: more, since: yday });
          const pr = M.pairLines({ pg, names: NAMES, hist: more, since: yday });
          const ag = M.ageCutLines({ pg, dob, names: NAMES, hist: more, since: yday });
          const zlib = await import("node:zlib"), rd = (f) => { const p = path.join(root, "src", "data", f); return fs.existsSync(p) ? (f.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p))) : JSON.parse(fs.readFileSync(p, "utf8"))) : null; };
          const older0 = rd("nba-results-older.json.gz"), recent = rd("nba-results-history.json"), po = rd("nba-playoffs-older.json.gz"), r76 = rd("nba-results-1973-93.json.gz");
          const { PLAY_IN_DATES } = await import("../src/situations/results.js");
          // 0.210.0: NBA.com's 1976-77 to 1992-93 results and playoffs before ESPN's (tools/older-results.mjs)
          const older = r76 ? { columns: ["date", "home", "away", "homeScore", "awayScore"], games: [...r76.games.filter((g) => g[5] === 2).map((g) => g.slice(0, 5)), ...(older0?.games || [])] } : older0;
          const poGames = [...(r76?.games || []).filter((g) => g[5] === 3), ...(po?.games || []).map((g) => [...g, 3]), ...(recent?.games || []).filter((g) => g[5] === 3 && !PLAY_IN_DATES.has(g[0]))];
          const oc = M.outcomeLines({ rows, older, recent, playoffs: M.seriesOf(poGames), skip: po?.incomplete || [], since: yday, from: r76 ? String(r76.seasons || "1976-77").slice(0, 7) : undefined });
          const flowF = path.join(root, "docs", "data", "flowstats.json"), leads = fs.existsSync(flowF) ? JSON.parse(fs.readFileSync(flowF, "utf8")).leads || null : null;
          const nc = M.nightCountLines({ pg, hist: more, names: NAMES, leads, since: yday });
          // one player's night can set off several of these (Wembanyama's 50 on 11/21: three): each after his best ranks 0.4 lower
          // 0.213.0 (the user, 12/2: "yes to the six suggestion builds with 1976-77"): src/records/history76.js
          let since76 = [];
          try {
            const H = await import("../src/records/history76.js"), H76 = await history76();
            if (H76) {
              const fs76 = H.firstSinceLines({ pg, names: NAMES, hist: H76, since: yday });
              const sp = H.seasonPaceLines({ pg, rows, names: NAMES, hist: H76, stars: prep.stars || {}, today });
              const pm = H.playerMonthLines({ pg, names: NAMES, hist: H76, today });
              const ml = H.milestoneLines({ pg, names: NAMES, hist: H76, dob, rookies, since: yday, today, pace: PACE_CTX });
              since76 = [...fs76, ...ml.last];
              prep.lines.push(...sp, ...pm, ...ml.prep);
              console.log(`since ${H76.from}: ${fs76.length} first-since line(s), ${sp.length} season pace(s), ${pm.length} player month(s), ${ml.last.length} round number(s) reached, ${ml.prep.length} within reach`);
            }
          } catch (e) { prep.errors.push(`since 1976-77: ${e.message}`); }
          const fresh = [...fn, ...mr.last, ...tr, ...sc, ...pr, ...ag, ...oc, ...nc, ...since76].sort((a, b) => b.score - a.score), nth = {};
          for (const l of fresh) { const who = l.player || l.key; const i = (nth[who] = (nth[who] ?? -1) + 1); if (i) l.score = Math.round((l.score - 0.4 * i) * 100) / 100; }
          lastNight = [...fresh, ...lastNight].sort((a, b) => b.score - a.score);
          prep.lines.push(...mr.prep);
          prep.madeLive = mr.live;
          console.log(`more feats: ${fn.length} first-N count(s), ${mr.last.length} made-shot run(s) (${mr.prep.length} for tonight), ${tr.length} rare trio(s), ${sc.length} season combo count(s), ${pr.length} teammate pair(s), ${ag.length} age count(s), ${oc.length} what-happened-next, ${nc.length} one-night count(s)${more ? "" : "; no history file"}`);
        } catch (e) { prep.errors.push(`more feats: ${e.message}`); }
      } catch (e) { prep.errors.push(`season feats: ${e.message}`); }
      // 0.196.0 (the user, 11/29: "players like Stephen Curry, Ja morant, Caleb Wilson, Tyrese Haliburton have missed significant
      // time. tracking player numbers and team numbers could be an angle"): every key player's absences, his team with and
      // without him, and his numbers since a return (src/situations/absences.js) -> docs/data/absences.json, the Streaks page.
      try {
        const { absenceData } = await import("../src/situations/absences.js");
        const reports = {};
        const idir = path.join(root, "history", "injuries");
        if (fs.existsSync(idir)) for (const f of fs.readdirSync(idir).filter((x) => /^\d{4}-\d\d-\d\d\.json$/.test(x))) { try { reports[f.slice(0, 10)] = JSON.parse(fs.readFileSync(path.join(idir, f), "utf8")).rows || []; } catch {} }
        const K = Object.fromEntries((seasonsData?.keys || []).map((c, i) => [c, i]));
        const guide = new Map(Object.entries(seasonsData?.players || {}).map(([n, r]) => [keyFn(n), r]));
        const careers = {};
        for (const id of Object.keys(pg)) { const r = guide.get(keyFn(NAMES[id] || "")); if (r?.length) careers[id] = { games: r.reduce((a, x) => a + (x[K.g] || 0), 0), pts: r.reduce((a, x) => a + (x[K.pts] || 0), 0) }; }
        const ab = absenceData({ rows, names: NAMES, reports, careers, stars: prep.stars || {}, today, since: yday });
        lastNight = [...ab.last, ...lastNight].sort((a, b) => b.score - a.score);
        prep.lines.push(...ab.prep);
        fs.writeFileSync(path.join(root, "docs", "data", "absences.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, reports: Object.keys(reports).length, players: ab.players }));
        console.log(`absences: ${ab.players.length} key players (${ab.players.filter((x) => x.current?.n >= 3).length} out 3+ straight), ${ab.last.length} return(s) last night, ${ab.prep.length} since-return line(s); ${Object.keys(reports).length} nightly injury reports`);
      } catch (e) { prep.errors.push(`absences: ${e.message}`); }
      // 0.370.83 (the user, 12/22: "are there any players like Anthony Davis or Zion Williamson or Ja Morant who haven't played
      // more than 10 games in a row in a long time? that might be something to track depending on the name and how many years
      // they have gone with limited straight games played"; "build"): a name one game from his first run of 11 straight games
      // played in two years or more, tonight; and the morning after, that he played it or sat (src/records/gpwait.js).
      try {
        const { gpWaitLines, gpWaitTable, GPWAIT } = await import("../src/records/gpwait.js"), zlib = await import("node:zlib");
        const D = (f) => path.join(root, "src", "data", f), js = (f) => (fs.existsSync(D(f)) ? JSON.parse(fs.readFileSync(D(f), "utf8")) : null);
        const zf = latestData(/^zero-minute-games-\d{4}-\d\d\.json$/), byId = new Map(rows.map((g) => [String(g.id), g]));
        const GW = gpWaitLines({ rows, career: (await pastLogs()).career, history: js("nba-results-history.json"),
          older: fs.existsSync(D("nba-results-older.json.gz")) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(D("nba-results-older.json.gz")))) : null,
          zero: new Set((zf?.rows || []).filter((r) => (byId.get(String(r[0]))?.z || []).includes(String(r[3]))).map((r) => `${r[0]}|${r[3]}`)),
          names: NAMES, allStars: js("all-stars.json"), nowTeam: (id) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : null),
          teams: new Set(slate.flatMap((g) => [g.away, g.home])), today, yday });
        lastNight = [...GW.lastNight, ...lastNight].sort((a, b) => b.score - a.score);
        prep.lines.push(...GW.tonight);
        // 0.370.85 (the user, 12/22: "Sure"): the waits of a year or more, for the Trends page's table
        fs.writeFileSync(path.join(root, "docs", "data", "gpwait.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, bar: GPWAIT.bar, years: GPWAIT.years, floor: GPWAIT.table, names: GW.waits.length, rows: gpWaitTable(GW.waits) }));
        const long = GW.waits.filter((w) => w.years >= 2);
        console.log(`games-played waits: ${GW.waits.length} names, ${long.length} with no run of 11 straight in two years or more (${long.slice(0, 6).map((w) => `${w.name} ${w.years}y, now ${w.current}`).join("; ")}); ${GW.tonight.length} line(s) for tonight, ${GW.lastNight.length} from last night`);
      } catch (e) { prep.errors.push(`games-played waits: ${e.message}`); }
      // 0.199.0 (the user, 11/30: "I don't want to fix any of these to one number or one player"): the trackers from the user's
      // posts as concepts, every player, each line's bar set by his own numbers (src/situations/concepts.js). Tonight's teams'
      // go to the briefing; every line, and the season's usage rates, to docs/data/concepts.json (the Streaks page).
      try {
        const C = await import("../src/situations/concepts.js");
        const K = Object.fromEntries((seasonsData?.keys || []).map((c, i) => [c, i]));
        const guide = new Map(Object.entries(seasonsData?.players || {}).map(([n, r]) => [keyFn(n), r]));
        const careers = {};
        for (const id of Object.keys(pg)) { const r = guide.get(keyFn(NAMES[id] || "")); if (r?.length) careers[id] = Object.fromEntries(["min", "fta", "fg3a", "blk", "stl", "ast", "reb", "tov"].map((k) => [k, r.reduce((a, x) => a + (x[K[k]] || 0), 0)])); }
        // 0.233.0: a zero run is also set against every game of his career (the career-logs file; none without it)
        let careerFile = null; try { careerFile = (await pastLogs()).career; } catch { /* the lines are said without the career clause */ }
        // 0.290.0: a zero run's minutes count from his last one, read from that game's Game Flow file (src/gameflow/lastplay.js)
        const LP = await import("../src/gameflow/lastplay.js"), models = new Map(), flowDir = path.join(root, "docs", "data", "flow", String(store.season || ""));
        const after = (gid, pid, k, count) => {
          if (!models.has(gid)) { let mo = null; try { mo = LP.flowModel(JSON.parse(fs.readFileSync(path.join(flowDir, `${gid}.json`), "utf8"))); } catch { /* no file: whole games */ } models.set(gid, mo); }
          return LP.afterLast(models.get(gid), pid, k, count);
        };
        // 0.370.163: NBA.com's seconds a player-game, for a run at a minutes level (concepts.js atLeastMinutes)
        const secs = {};
        try { const LU = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "lineups.json"), "utf8"));
          for (const [pi, list] of Object.entries(LU?.secs || {})) { const espn = LU.players?.[pi]?.[2]; if (!espn) continue; for (const [gi, sec] of list) { const gid = LU.games?.[gi]?.[0]; if (gid) (secs[gid] ??= {})[String(espn)] = sec; } } } catch { /* ESPN's minutes stand */ }
        const args = { rows, names: NAMES, stars: prep.stars || {}, careers, career: careerFile, today, after, secs };
        const sets = { zero: [...C.zeroRunLines(args), ...C.quarterZeroLines(args)], usage: C.usageLines(args), markrec: C.markRecordLines(args), winloss: C.winLossLines(args), q4bench: C.q4BenchLines(args),
          minutes: C.minutesRunLines(args), astto: C.astToLines(args), teamlead: C.teamLeaderLines(args), since: C.sinceLeaderLines(args), trio: C.trioLines(args) };
        for (const L of Object.values(sets)) prep.lines.push(...L);
        fs.writeFileSync(path.join(root, "docs", "data", "concepts.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, through,
          lines: Object.fromEntries(Object.entries(sets).map(([k, L]) => [k, [...L].sort((a, b) => b.score - a.score).map(({ team, player, text, score, cols, chance }) => ({ team, player, text, score, cols, chance }))])),
          usage: C.usageData(args) }));
        console.log(`concepts: ${Object.entries(sets).map(([k, L]) => `${L.length} ${k}`).join(", ")}`);
      } catch (e) { prep.errors.push(`concepts: ${e.message}`); }
      prep.lines.push(...sl.lines.filter((l) => l.kind !== "unique"));
      // 0.208.16: a team's record in the month just ended against the same month of its past seasons (src/situations/monthrecords.js)
      try {
        const { monthRecordLines } = await import("../src/situations/monthrecords.js"), zlib = await import("node:zlib");
        const older = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "src", "data", "nba-results-older.json.gz"))).toString("utf8"));
        const recent = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-results-history.json"), "utf8"));
        // 0.210.0: and NBA.com's 1976-77 to 1992-93 (src/data/nba-results-1976-93.json.gz, tools/older-results.mjs)
        const f76 = path.join(root, "src", "data", "nba-results-1973-93.json.gz"), r76 = fs.existsSync(f76) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f76))) : null;
        const olderAll = r76 ? { columns: ["date", "home", "away", "homeScore", "awayScore"], games: [...r76.games.filter((g) => g[5] === 2).map((g) => g.slice(0, 5)), ...older.games] } : older;
        const mr = monthRecordLines({ rows, older: olderAll, recent, today, from: r76 ? String(r76.seasons || "1976-77").slice(0, 7) : undefined });
        prep.lines.push(...mr);
        if (mr.length) console.log(`month records: ${mr.map((l) => `${l.team} ${l.w}-${l.l}`).join(", ")}`);
      } catch (e) { prep.errors.push(`month records: ${e.message}`); }
      // 0.208.17: wire-to-wire wins (src/situations/wire.js), from Game Flow's lead table (the previous build's flowstats.json)
      try {
        const { wireLines } = await import("../src/situations/wire.js");
        const flowW = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "flowstats.json"), "utf8"));
        const since = new Date(Date.parse(`${today}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
        const W = wireLines({ flow: flowW, since, teams: new Set(slate.flatMap((g) => [g.away, g.home])) });
        // 0.208.19: last night's quarter or half among the season's 3 best (src/situations/bestperiods.js)
        const { bestPeriodLines } = await import("../src/situations/bestperiods.js");
        // 0.361.0: with the quarter's place since 1996-97 (src/data/big-quarters.json), when it is in that top five
        const bqf = path.join(root, "src", "data", "big-quarters.json");
        const BP = bestPeriodLines({ flow: flowW, since, nameOf: (id, n) => (id && NAMES[id]) || n, big: fs.existsSync(bqf) ? JSON.parse(fs.readFileSync(bqf, "utf8")) : null });
        // 0.249.0: Game Flow's team counts (src/situations/flowleaders.js): an NBA high made last night, and tonight's teams
        // at or near one, with where it stands since 1996-97 (docs/ref/team-flow-history.json)
        const { flowLeaderLines } = await import("../src/situations/flowleaders.js");
        const histF = path.join(root, "docs", "ref", "team-flow-history.json");
        const FL = flowLeaderLines({ flow: flowW, hist: fs.existsSync(histF) ? JSON.parse(fs.readFileSync(histF, "utf8")) : null, since,
          teams: new Set(slate.flatMap((g) => [g.away, g.home])), games: slate });
        if (FL.lastNight.length || FL.tonight.length) console.log(`flow leaders: ${[...FL.lastNight, ...FL.tonight].map((l) => l.text.slice(0, 70)).join("; ")}`);
        // 0.250.0: the league's top passer-to-scorer duos (src/situations/duos.js)
        const { duoLines } = await import("../src/situations/duos.js");
        const DU = duoLines({ flow: flowW, since, teams: new Set(slate.flatMap((g) => [g.away, g.home])) });
        prep.lines.push(...DU.tonight);
        if (DU.lastNight.length || DU.tonight.length) console.log(`duos: ${[...DU.lastNight, ...DU.tonight].map((l) => l.text.slice(0, 70)).join("; ")}`);
        // 0.251.0: a coach's new closer, with every usual closer playing (src/situations/closers.js)
        const { closerLines } = await import("../src/situations/closers.js");
        let outNow = new Set();
        try { const inj = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "injuries.json"), "utf8")); if (inj.date === today) outNow = new Set((inj.players || []).filter((p) => /^out$/i.test(p.status || "")).map((p) => `${p.team}|${p.name}`)); } catch { /* no report yet */ }
        const CL = closerLines({ flow: flowW, today, out: outNow, teams: new Set(slate.flatMap((g) => [g.away, g.home])) });
        prep.lines.push(...CL);
        if (CL.length) console.log(`closers: ${CL.map((l) => l.text.slice(0, 80)).join("; ")}`);
        lastNight = [...W.lastNight, ...BP, ...FL.lastNight, ...DU.lastNight, ...lastNight].sort((a, b) => b.score - a.score);
        prep.lines.push(...W.tonight, ...FL.tonight);
        // 0.250.0: on a Cup night, players and teams far from their usual selves in Cup games (src/situations/cupoutliers.js)
        const recF = path.join(root, "docs", "data", "records.json");
        const cupOut = fs.existsSync(recF) ? JSON.parse(fs.readFileSync(recF, "utf8")).cup : null;   // written by the records block above
        if (cupOut?.vsSeason) {
          const { cupOutlierLines, cupGamesTonight } = await import("../src/situations/cupoutliers.js");
          const yr = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
          const cupF = path.join(root, "src", "data", `nba-cup-${yr - 1}-${String(yr).slice(2)}.json`);
          const cupG = fs.existsSync(cupF) ? cupGamesTonight(slate, JSON.parse(fs.readFileSync(cupF, "utf8")), today) : [];
          const CO = cupOutlierLines({ vsSeason: cupOut.vsSeason, games: cupG });
          prep.lines.push(...CO);
          if (CO.length) console.log(`Cup vs season: ${CO.map((l) => l.text.slice(0, 60)).join("; ")}`);
        }
        if (W.lastNight.length || W.tonight.length) console.log(`wire to wire: ${[...W.lastNight, ...W.tonight].map((l) => l.text.slice(0, 60)).join("; ")}`);
      } catch (e) { prep.errors.push(`wire to wire: ${e.message}`); }
      // 0.333.0: after the NBA Cup Championship (src/records/cupafter.js; the user, 12/14: "track the performance of the spurs
      // and Celtics coming out of the cup championship at a team level. Compare past participants"). The table for Records →
      // NBA Cup every build; a line for a finalist playing tonight through his tenth game after the title game.
      try {
        const pastF = path.join(root, "src", "data", "cup-after.json");
        if (fs.existsSync(pastF)) {
          const { cupAfterTable, cupAfterView, cupAfterLines } = await import("../src/records/cupafter.js");
          const files = {};
          for (const f of fs.readdirSync(teamDir).filter((x) => x.endsWith(".json"))) files[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(teamDir, f), "utf8"));
          const CA = cupAfterTable(JSON.parse(fs.readFileSync(pastF, "utf8")), files, today);
          fs.writeFileSync(path.join(root, "docs", "data", "cupafter.json"), JSON.stringify({ generatedAt: out.generatedAt, today, ...cupAfterView(CA) }));
          const CAL = cupAfterLines(CA, slate);
          prep.lines.push(...CAL);
          if (CAL.length) console.log(`after the Cup: ${CAL.map((l) => l.text.slice(0, 70)).join("; ")}`);
        }
      } catch (e) { prep.errors.push(`after the Cup: ${e.message}`); }
      // 0.370.43: Christmas Day (src/records/christmas.js; the user, 12/19: "need alerts for Christmas Day games highs and record
      // and what not"). docs/data/christmas.json every build (the guide's book and every current player's Christmas line, for the
      // bridge); on 12/25 the slate's Christmas lines.
      try {
        const zlibX = await import("node:zlib");
        const { christmasCareers, seasonOf, christmasLines, christmasView, isChristmas, playedNow } = await import("../src/records/christmas.js");
        const { nameKey: nkX } = await import("../src/notes/names.js"), { TEAMS: TX } = await import("../src/teams.js");
        const bookX = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "christmas-guide-2026.json"), "utf8"));
        const careerLogsX = JSON.parse(zlibX.gunzipSync(fs.readFileSync(path.join(root, "src", "data", "player-logs-career.json.gz")))), careersX = christmasCareers(careerLogsX);
        const latestX = {}; for (const g of [...rows].filter((x) => x.pl).sort((x, y) => x.d.localeCompare(y.d))) for (const [id, v] of Object.entries(g.pl)) latestX[id] = v[0] === 0 ? g.h : g.a;
        const teamOfX = {}; for (const id of Object.keys(latestX)) teamOfX[id] = rosterChanges[id] ? rosterChanges[id].team || "FA" : latestX[id];
        const viewX = christmasView({ book: bookX, careers: careersX, rows, teamOf: teamOfX, names: NAMES, today, generatedAt: out.generatedAt, veterans: new Set(Object.keys(careerLogsX.players || {})) });
        fs.writeFileSync(path.join(root, "docs", "data", "christmas.json"), JSON.stringify(viewX));
        if (isChristmas(today)) {
          const fin = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-finals.json"), "utf8")).results?.[0];
          const champ = fin && Number(today.slice(0, 4)) === fin.year ? Object.entries(TX).find(([, v]) => `${v.city} ${v.nick}` === fin.winnerFranchise)?.[0] : null;
          // 0.370.124: today's games that are already final, read here for the lines alone. The results store stops at
          // yesterday, so without this read no Christmas game counted for the ones that tip after it. Nothing is stored, and
          // christmas.json is not changed (the bridge reads its `played`).
          const nowX = [];
          try {
            const { rowFromGame } = await import("../src/situations/results.js");
            const sbX = await espn.scoreboard(today);
            if (sbX.ok) for (const gX of sbX.data.games.filter((x) => x.seasonType === 2)) {
              const rowX = rowFromGame(gX); if (!rowX) continue;
              const dX = await espn.detail(rowX.id), pX = dX.ok && dX.data.final ? playedNow(rowX, dX.data.players) : null;
              if (pX) { nowX.push(pX); for (const [id, x] of Object.entries(dX.data.players)) if (x.name && !NAMES[id]) NAMES[id] = x.name; }
              else warnings.push(`Christmas: ${rowX.a} @ ${rowX.h} is final but its box score was not read; it counts for no later game on this build`);
            }
          } catch (e) { warnings.push(`Christmas, today's finished games: ${e.message}`); }
          const playedX = [...viewX.played.filter((g) => g.d === today), ...nowX.filter((g) => !viewX.played.some((p) => p.d === g.d && p.home === g.home))];
          const XL = christmasLines({ book: bookX, careers: careersX, season: seasonOf(rows.filter((g) => g.d < today)), slate, teamOf: teamOfX, names: NAMES, finalsWinner: champ, today, nameKey: nkX,
            // 0.370.86: the day's finished Christmas games count for the lines of the games that tip after them
            played: playedX, starts: Object.fromEntries((w.games || []).filter((g) => g.start).map((g) => [`${g.awayTri}@${g.homeTri}`, Date.parse(g.start)])) });
          prep.lines.push(...XL);
          console.log(`Christmas: ${XL.length} lines; ${playedX.length} of today's games finished${playedX.length ? ` (${playedX.map((g) => `${g.away} @ ${g.home}`).join(", ")})` : ""}`);
        }
      } catch (e) { prep.errors.push(`Christmas: ${e.message}`); }
      // 0.208.18: on/off (src/situations/onoff.js), from docs/data/lineups.json (NBA.com's rotations; the previous build's)
      try {
        const { onOffLines } = await import("../src/situations/onoff.js");
        const lf = path.join(root, "docs", "data", "lineups.json");
        if (fs.existsSync(lf)) {
          const LU = JSON.parse(fs.readFileSync(lf, "utf8")), tset = new Set(slate.flatMap((g) => [g.away, g.home])), nameOf = (id, n) => (id && NAMES[id]) || n;
          // 0.333.4: a player whose team now (ESPN's rosters and the NBA's transactions, else his latest box score) is another one
          const latest = {}; for (const g of [...rows].filter((x) => x.pl).sort((x, y) => x.d.localeCompare(y.d))) for (const [id, v] of Object.entries(g.pl)) latest[id] = v[0] === 0 ? g.h : g.a;
          const gone = (id, t) => { if (!id) return false; const now = rosterChanges[id] ? rosterChanges[id].team || "FA" : latest[id]; return Boolean(now) && now !== t; };
          const oo = onOffLines({ lineups: LU, teams: tset, nameOf, gone });
          // 0.208.19: five-man units and hustle leaders, from the same file (the coverage list's two lineups-page gaps)
          const { unitLines } = await import("../src/situations/onoff.js"), { hustleLines } = await import("../src/situations/hustle.js");
          const un = unitLines({ lineups: LU, teams: tset, nameOf, gone }), hu = hustleLines({ lineups: LU, teams: tset, nameOf });
          prep.lines.push(...oo, ...un, ...hu);
          if (un.length || hu.length) console.log(`units and hustle: ${[...un, ...hu].map((l) => l.text.slice(0, 70)).join("; ")}`);
          if (oo.length) console.log(`on/off: ${oo.map((l) => l.text.slice(0, 70)).join("; ")}`);
        }
      } catch (e) { prep.errors.push(`on/off: ${e.message}`); }
      prep.lines.push(...stretchOddLines);   // 0.200.0: a player's 4th quarters or clutch time against his own rest of the game
      prep.errors.push(...sl.errors);
    } catch (e) { prep.errors.push(`season-long: ${e.message}`); }
    // 0.72.7: a quarter far out of line with a team's other three, and tonight's opponent in that quarter.
    try { const { quarterLines } = await import("../src/situations/quarters.js"); prep.lines.push(...quarterLines(rows, slate)); } catch (e) { prep.errors.push(`quarters: ${e.message}`); }
    // 0.185.0 (the user, 11/28, of Kalshi's "Jayson Tatum in the 4th Quarter of his last 6 games: 3.7 PPG, 24.0 FG%…": "we have
    // all the data to be checking for this kind of dropoff for a star player"): a scorer's recent 4th quarters and clutch
    // time against his own before, this season's and last season's (src/data/q4-history-<last season>.json). Every line goes
    // to docs/data/splits.json (the Streaks page); tonight's teams' to the briefing.
    try {
      const { splitLines } = await import("../src/situations/splits.js");
      const y0 = +SEASON.slice(0, 4) - 1, hf = path.join(root, "src", "data", `q4-history-${y0}-${String(y0 + 1).slice(2)}.json`);
      const last = fs.existsSync(hf) ? JSON.parse(fs.readFileSync(hf, "utf8")) : null;
      const teamOf = (id, t) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : t);
      const sp = splitLines({ rows, names: NAMES, last, slate, teamOf });
      // 0.187.0 (the user, 11/28: "same for teams", "build it"): every quarter, both halves and clutch time, players and
      // teams; and home / road, back-to-backs, teams over .500 and without a teammate (src/situations/situational.js)
      const { situationalAll, HR, HR_COLS, SIT } = await import("../src/situations/situational.js");
      const sAll = situationalAll({ rows, names: NAMES, slate, teamOf, today }), si = sAll.lines;
      // 0.205.0: tonight's lines are the cuts that apply tonight, with tonight's side said; the page keeps each one's strongest
      prep.lines.push(...sp, ...si.filter((l) => l.tonight).map((l) => ({ ...l, text: `${l.text} (${l.tonight})` })));
      fs.writeFileSync(path.join(root, "docs", "data", "splits.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, through, lastSeason: last ? last.season : null, playing: [...new Set(slate.flatMap((g) => [g.home, g.away]))], lines: [...sp, ...si.filter((l) => !l.alt && !l.hr), ...sAll.every.filter((l) => !l.best && !l.hr)].sort((a, b) => b.score - a.score).map(({ table, ...l }) => l) }));   // 0.370.112: a line's table (its games, for the home page) is not the Splits page's
      // 0.316.0 (the user, 12/10: "build those for home/road splits … we may need to make it its own page"): the Splits page
      // lists every cut in points or shooting that passes (above: a player's or team's others, the ones without `best`), and the Home /
      // road page (docs/homeroad.html) has every home / road cut in every stat that passes and every player's two sides.
      try {
        fs.writeFileSync(path.join(root, "docs", "data", "homeroad.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, through, tonight: sAll.tonight, cols: HR_COLS,
          bars: { ppg: SIT.ppg, minSide: SIT.minSide, ptsGap: SIT.ptsGap, ptsRel: SIT.ptsRel, fgGap: SIT.fgGap, fgMin: SIT.fgMin, p: SIT.p, teamGap: SIT.teamGap, teamMin: SIT.teamMin, hr: HR },
          lines: sAll.every.filter((l) => l.cut === "home").map(({ best, score, rare, listOnly, ...l }) => l),
          players: sAll.table.map((x) => [x.id, x.name, x.team, x.h, x.r]) }));
      } catch (e) { prep.errors.push(`home / road: ${e.message}`); console.error(`home / road not written: ${e.message}`); }
      const by = (l, f) => l.filter(f).length;
      console.log(`splits: ${by(sp, (l) => l.player)} lines for ${new Set(sp.filter((l) => l.player).map((l) => l.id)).size} scorers (one a direction) and ${by(sp, (l) => !l.player)} teams with recent quarters, halves or clutch time well off their own (${by(sp, (l) => l.dir === "down")} down, ${by(sp, (l) => l.dir === "up")} up; ${["q1", "q2", "q3", "q4", "h1", "h2", "clutch"].map((w) => `${w} ${by(sp, (l) => l.stretch === w)}`).join(", ")}; ${rows.filter((g) => g.qp).length} of ${rows.length} games with every quarter)${last ? "" : "; no last-season file"}; situations: ${by(si, (l) => l.player)} players and ${by(si, (l) => !l.player)} teams (${["home", "b2b", "above", "without"].map((c) => `${c} ${by(si, (l) => l.cut === c)}`).join(", ")})`);
    } catch (e) { prep.errors.push(`splits: ${e.message}`); console.error(`splits not written: ${e.message}`); }
    // 0.206.0 (the Screwball list, the user's go 12/1): games-over-a-mark leaderboards, last night's counts with a rank, and
    // home/road streaks with the last time (src/situations/boards.js). Each line's table goes to docs/data/tables.json
    // (one copy of each table, by id); the line keeps the id (tb) so the page can open it.
    try {
      const { leaderLines, lastNightCounts, teamLeaderLines, venueStreaks } = await import("../src/situations/boards.js");
      const { hashKey } = await import("../src/anticipate/ledger.js");
      let pastRes = null; try { pastRes = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-results-history.json"), "utf8")); } catch { pastRes = null; }
      const teamOf = (id, t) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : t);
      const tables = {};
      const { slimTable } = await import("../src/anticipate/prep.js");   // 0.353.0: no Team column in a players' table
      const withTb = (l) => { if (!l.table) return l; const { table: t0, ...rest } = l; const table = slimTable(t0); if (!table) return rest; const id = hashKey(JSON.stringify(table)); tables[id] = table; return { ...rest, tb: id }; };
      const tonightB = [...leaderLines({ rows, names: NAMES, slate, teamOf }), ...teamLeaderLines({ rows, slate }), ...venueStreaks({ rows, slate, past: pastRes, deep: await loadDeep() })].map(withTb);
      const lastB = lastNightCounts({ rows, names: NAMES, teamOf }).map(withTb);
      // 0.370.121: last night's win that ended a run of losses to one opponent, or in its building (src/records/matchup.js)
      try { const { seriesEndedLines } = await import("../src/records/matchup.js"); const se = seriesEndedLines({ rows, history: pastRes, teamFiles }); prep.lines.push(...se); console.log(`series streaks ended: ${se.length} line(s)`); } catch (e) { prep.errors.push(`series ended: ${e.message}`); }
      // 0.206.1 (the user, 12/1: "were these rectified?"): the gaps named on 12/1 and the patterns asked about (src/situations/gaps.js)
      const GP = await import("../src/situations/gaps.js");
      let national = null; try { national = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "national.json"), "utf8")); } catch { national = null; }
      const seasonStart = rows.reduce((m, g) => (g.d && g.d < m ? g.d : m), "9999");
      // 0.370.7 (the 12/17 review, finding 6): career highs against one team are under tonight's game only when that team is
      // tonight's opponent; the morning after the latest one they are among last night's lines; on other days they wait
      const sameOpp = GP.sameOpponent({ rows, names: NAMES, career: logsFull, seasonStart, slate, teamOf }).map(({ tonight: vsTonight, last, ...l }) => ({ ...l, kind: "find", vsTonight, last }));
      const gapT = [...GP.noRuns({ rows, slate }), ...GP.longWindow({ rows, slate, told: prep.lines.filter((l) => /^turn\|/.test(l.key || "")) }), ...GP.reversals({ rows, slate }),   // 0.370.118: a team whose turn line tells the stretch gets no second line for it
        ...sameOpp.filter((l) => l.vsTonight).map(({ vsTonight, last, ...l }) => l), ...GP.networkRecord({ national, today })];
      const gapL = [...GP.periodLines({ rows }), ...GP.firstRuns({ rows }), ...sameOpp.filter((l) => !l.vsTonight && l.last === through).map(({ vsTonight, last, ...l }) => ({ ...l, date: last }))];   // 0.218.0 (the user, 12/2: "tieing a season-high doesn't matter much to me"): GP.seasonTies is no longer said
      prep.lines.push(...tonightB, ...gapT);
      lastNight = [...lastNight, ...lastB, ...gapL].sort((a, b) => b.score - a.score);
      console.log(`gaps: ${gapT.length} lines for tonight (no two-game runs, long windows, reversals, career highs against one team, network records), ${gapL.length} of last night's (quarter and half marks, a first two straight, career highs against one team)`);
      fs.writeFileSync(path.join(root, "docs", "data", "tables.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, tables }));
      console.log(`boards: ${tonightB.length} lines for tonight (leaders, team counts, home/road streaks), ${lastB.length} of last night's counts; ${Object.keys(tables).length} tables`);
    } catch (e) { prep.errors.push(`boards: ${e.message}`); console.error(`boards not written: ${e.message}`); }
    // 0.190.0 (the user, 11/28: "There are two checkpoints worth considering … GTA 6 was released November 19 … Wizards
    // fired coach Keefe after their loss on November 28. All team and player stats before and after are worth tracking"):
    // the season split at the dates in src/data/checkpoints.json (src/situations/checkpoints.js)
    try {
      const { checkpointData, debutCheckpoints } = await import("../src/situations/checkpoints.js");
      // 0.198.0: the dates the user named, then every rotation player's season debut (found in the box scores)
      const named = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "checkpoints.json"), "utf8")).checkpoints || [];
      // 0.200.0: careers before this season (the guides), for whose debut matters; a nickname finds its guide name ("Nic
      // Claxton" is the guide's "Nicolas Claxton") when exactly one guide player shares the last name and the first name starts the same
      const debutCareers = (() => {
        const K = Object.fromEntries((seasonsData?.keys || []).map((c, i) => [c, i])), entries = Object.entries(seasonsData?.players || {});
        const exact = new Map(entries.map(([n, r]) => [keyFn(n), r])), out = {};
        const parts = (n) => keyFn(n).split(" ").filter((w) => !/^(?:jr|sr|ii|iii|iv)$/.test(w));
        for (const [id, n] of Object.entries(NAMES)) {
          let r = exact.get(keyFn(n));
          if (!r) { const [f, ...rest] = parts(n), l = rest[rest.length - 1]; const hit = l ? entries.filter(([gn]) => { const [gf, ...gr] = parts(gn); return gr[gr.length - 1] === l && (gf.startsWith(f) || f.startsWith(gf)); }) : []; if (hit.length === 1) r = hit[0][1]; }
          if (r?.length) out[id] = { games: r.reduce((a, x) => a + (x[K.g] || 0), 0), pts: r.reduce((a, x) => a + (x[K.pts] || 0), 0) };
        }
        return out;
      })();
      const debuts = debutCheckpoints({ rows, names: NAMES, careers: debutCareers, stars: prep.stars || {} });
      // 0.199.0: and each team's latest starting-lineup change
      const { lineupCheckpoints } = await import("../src/situations/checkpoints.js");
      const list = [...named, ...debuts, ...lineupCheckpoints({ rows, names: NAMES })];
      const cpd = checkpointData({ rows, names: NAMES, list, today });
      prep.lines.push(...cpd.checkpoints.flatMap((c) => c.lines));
      fs.writeFileSync(path.join(root, "docs", "data", "checkpoints.json"), JSON.stringify({ generatedAt: new Date().toISOString(), today, through, ...cpd }));
      console.log(`checkpoints: ${cpd.checkpoints.map((c) => `${c.id} (${c.date}): ${c.players.length} players, ${c.lines.length} line(s)${c.record ? `, ${c.team} ${c.record.before.w}-${c.record.before.l} before, ${c.record.after.w}-${c.record.after.l} since` : ""}`).join("; ")}`);
    } catch (e) { prep.errors.push(`checkpoints: ${e.message}`); console.error(`checkpoints not written: ${e.message}`); }
    // 0.187.0 (the first buzz report, 11/28: three claims we had the games for and never checked): combined-line runs
    // (30-5-5), totals through a player's first N games and players in double figures in a game, each against every season
    // on file (src/data/onfile-history-<last season>.json, tools/onfile-history.mjs). A start line takes the place of the
    // same player's and stat's "pace" line (one number, one line).
    try {
      const { comboLines, startLines, depthLines } = await import("../src/situations/onfile.js");
      const y0 = +SEASON.slice(0, 4) - 1, of = path.join(root, "src", "data", `onfile-history-${y0}-${String(y0 + 1).slice(2)}.json`);
      const hist = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, "utf8")) : null;
      if (!hist) throw new Error(`${path.basename(of)} is missing`);
      const pgOn = playerGames(rows.filter((g) => !g.cupFinal));
      const co = comboLines({ pg: pgOn, names: NAMES, hist, season: SEASON, slate, today }), st = startLines({ pg: pgOn, names: NAMES, hist, season: SEASON, slate }), de = depthLines({ rows, hist, today });
      const startKeys = new Set(st.map((l) => `pace|${l.id}|${l.stat}`)), before = prep.lines.length;
      prep.lines = prep.lines.filter((l) => !(l.kind === "pace" && startKeys.has(l.key)));
      prep.lines.push(...co, ...st, ...de);
      console.log(`on file (${hist.from} to ${hist.through}, ${hist.games} games): ${co.length} combined-line runs, ${st.length} starts through N games, ${de.length} games with the most players in double figures${before - (prep.lines.length - co.length - st.length - de.length) ? `; ${before - (prep.lines.length - co.length - st.length - de.length)} pace line(s) replaced` : ""}`);
    } catch (e) { prep.errors.push(`on file: ${e.message}`); console.error(`on-file lines not written: ${e.message}`); }
    // 0.141 (audit step 5): luck (record vs point differential; shooting vs his career), paradox (30-point games his
    // team loses), scarcity ("one of 2 teams unbeaten on the road"), what a defense gives up to one position.
    try {
      const { detectorLines } = await import("../src/anticipate/detectors.js"), { posGroup } = await import("../src/situations/oddlines.js");
      const dl = detectorLines({ rows, pg, names: NAMES, seasons: seasonsData, nameKey: keyFn, positions: rosterPos, posGroup, slate, errors: prep.errors });
      prep.lines.push(...dl);
      const c = {}; for (const l of dl) c[l.kind] = (c[l.kind] || 0) + 1;
      console.log(`detectors: ${dl.length} lines (${Object.entries(c).map(([k, n]) => `${n} ${k}`).join(", ")})`);
    } catch (e) { prep.errors.push(`detectors: ${e.message}`); }
    // 0.80: standings with magic and elimination numbers; a line once a team's number is within five.
    try {
      const { standings, clinchLines } = await import("../src/situations/standings.js");
      const st = standings(rows.filter((g) => g.d < today));
      fs.writeFileSync(path.join(root, "docs", "data", "standings.json"), JSON.stringify({ generatedAt: out.generatedAt, through, ...st }));
      const tonightTeams = new Set(slate.flatMap((g) => [g.away, g.home]));
      prep.lines.push(...clinchLines(st, tonightTeams));
      // 0.189.0 (the user, 11/28: "information that is not considered or looked at for the home page when finding the
      // notes"): the Team situations page's unusual records (PHI 12-0 in clutch games) never reached the ranked list.
      // Tonight's teams' ones go in, ranked by how unlikely the record is for a team that good; a cut the situational
      // splits already say (home / road, teams over .500) stays theirs.
      try {
        const said = new Set(prep.lines.filter((l) => l.kind === "sit" && !l.player).map((l) => `${l.team}|${l.cut}`));
        const cutOf = { home: "home", road: "home", vsAbove: "above" };
        // 0.263.0: each says where it sits among the league's records in that situation, and whether tonight is one of
        // those games (src/situations/records.js recordTonight); the ranking reads both (briefing.js: applies, out)
        const { recordTonight, calendarFits, venueFits } = await import("../src/situations/records.js");
        const gameOf = (t) => { const g = slate.find((x) => x.away === t || x.home === t); if (!g) return null; const opp = g.away === t ? g.home : g.away, o = sit.teams[opp]?.splits?.all;
          return { opp, home: g.neutral ? null : g.home === t, oppRec: o ? { w: o.w, l: o.l } : null, topTeams: sit.topTeams, date: today }; };
        // 0.337.0 (the 12/2 fix list, item 4; the 12/15 review, finding 7): a weekday or month record only on a night it fits
        const ul = (sit.unusual || []).filter((u) => tonightTeams.has(u.team) && !said.has(`${u.team}|${cutOf[u.key] || u.key}`) && calendarFits(u.key, today) !== false && venueFits(u.key, gameOf(u.team)) !== false).map((u) => { const T = recordTonight(u, gameOf(u.team)); return {   // 0.370.40: and a home or road record only where the team plays tonight
          kind: "team", team: u.team, player: null, key: `unusual|${u.team}|${u.key}`, rare: u.p <= 0.02, ...(T.applies != null ? { applies: T.applies } : {}), ...(T.out ? { out: T.out } : {}),
          text: T.text, score: Math.round((3.2 + Math.min(1, Math.max(0, -Math.log10(u.p) - 1))) * 100) / 100 }; });
        prep.lines.push(...ul);
        // 0.264.0 (the user, 12/6: "the Spurs allowing the last two career-highs … if that becomes a pattern, then it's worth
        // at least flagging"): tonight's teams that keep giving up career highs in points (src/records/highs.js)
        try { const { allowedLines } = await import("../src/records/highs.js"); const al = allowedLines(HIGHS_ALLOWED, tonightTeams); prep.lines.push(...al);
          if (al.length) console.log(`career highs allowed: ${al.length} line(s) for tonight's teams (${al.map((l) => l.text.slice(0, 60)).join("; ")})`); } catch (e) { prep.errors.push(`career highs allowed: ${e.message}`); }
        console.log(`team situations: ${ul.length} unusual record(s) for tonight's teams in the ranked list${ul.length ? ` (${ul.map((l) => l.text.slice(0, 40)).join("; ")})` : ""}`);
      } catch (e) { prep.errors.push(`unusual situations: ${e.message}`); console.error(`unusual situations not added: ${e.message}`); }
      // 0.80: every franchise's season records since 1946-47 (the NBA Guide): record since a season, pace against its own history.
      const tsf = path.join(root, "src", "data", `nba-team-seasons-${seasonTag}.json`);
      if (fs.existsSync(tsf)) {
        const { teamSeasonLines } = await import("../src/situations/teamseasons.js");
        prep.lines.push(...teamSeasonLines(JSON.parse(fs.readFileSync(tsf, "utf8")), st, tonightTeams, { season: +seasonTag.slice(0, 4), today }));
      }
      // 0.91: points for and against a game by season, from each team's own games (and the Knicks' printed table
      // before theirs start): the most or fewest a team has scored or allowed in 15 seasons or more.
      try {
        const { scoringBySeason, scoringLines } = await import("../src/situations/teamscoring.js");
        const rhf = path.join(root, "src", "data", "nba-results-history.json"), kf = path.join(root, "src", "data", `knicks-team-seasons-${seasonTag}.json`);
        const printed = fs.existsSync(kf) ? { NYK: { ...JSON.parse(fs.readFileSync(kf, "utf8")), whole: true } } : null;
        const scoring = scoringBySeason({ deep: await loadDeep(), history: fs.existsSync(rhf) ? JSON.parse(fs.readFileSync(rhf, "utf8")) : null, rows: rows.filter((g) => g.d < today), printed });
        const sl2 = scoringLines(scoring, [...tonightTeams], { season: seasonTag, today });   // 0.285.0: today, for the March 1 rule
        prep.lines.push(...sl2);
        // 0.273.0: the table is no longer published as docs/data/teamscoring.json; nothing read it (the lines above carry it).
        console.log(`team scoring by season: ${sl2.length} line(s) for tonight's teams`);
      } catch (e) { prep.errors.push(`team scoring: ${e.message}`); }
    } catch (e) { prep.errors.push(`standings: ${e.message}`); }
    // 0.81: the finder: every player's season cut several ways, kept only where a cut is far out of line with the
    // league. Tonight's teams' findings are candidates; the league's most out-of-line few go to the page as suggestions.
    let finds = [];
    try {
      const { finderLines } = await import("../src/anticipate/finder.js");
      const ff = path.join(root, "docs", "data", "flowstats.json");
      const qsum = fs.existsSync(ff) ? JSON.parse(fs.readFileSync(ff, "utf8")).qsum || {} : {};
      const teamGp = {};
      for (const g of rows) { teamGp[g.h] = (teamGp[g.h] || 0) + 1; teamGp[g.a] = (teamGp[g.a] || 0) + 1; }
      // All-Star selections through last season's game (the NBA Guide), for "has never been an All-Star".
      let allStars = null;
      try { const { plainName } = await import("../src/anticipate/finder.js"); const pc = path.join(root, "src", "data", `nba-postseason-careers-${seasonTag}.json`);
        if (fs.existsSync(pc)) allStars = new Set((JSON.parse(fs.readFileSync(pc, "utf8")).allStarSelections || []).map((x) => plainName(x.name))); } catch { /* no list: that test is skipped */ }
      // 0.94: who has led the league before (the NBA Guide's yearly leaders), and who is a rookie (no game logs before this
      // season and no career line in the guide): a leader's line says what is new about him, and a rookie is never "not an All-Star".
      let leaders = null, rookies = null;
      try { const hf2 = path.join(root, "src", "data", `nba-history-${seasonTag}.json`); if (fs.existsSync(hf2)) leaders = JSON.parse(fs.readFileSync(hf2, "utf8")).leaders || null; } catch { /* the leader line is skipped */ }
      try { const careers = new Set(Object.keys(seasonsData?.players || {}).map(keyFn)); rookies = new Set(Object.keys(pg).filter((id) => NAMES[id] && !(logsData?.players?.[id] || []).length && !careers.has(keyFn(NAMES[id])))); } catch { /* no rookie list: nobody is treated as one */ }
      const F = finderLines({ pg, names: NAMES, qsum, teamGp, allStars, leaders, rookies, rows: rows.filter((g) => !g.cupFinal) }, new Set(slate.flatMap((g) => [g.away, g.home])), { top: 24, today, opp: new Map(slate.flatMap((g) => [[g.away, g.home], [g.home, g.away]])) });
      prep.lines.push(...F.lines);
      // 0.121: the strongest shifts on tonight's teams (src/situations/shifts.js), so the Watch List carries them.
      try {
        const { allShifts, shiftStoryLines } = await import("../src/situations/shifts.js");
        shiftAll = allShifts(pg, NAMES, (id, last) => nowTeam({ id, team: last }).team);
        const SL = shiftStoryLines(shiftAll, new Set(slate.flatMap((g) => [g.away, g.home])), { past: (logsFull || logsData)?.players || null });
        prep.lines.push(...SL);
        console.log(`shifts for the Watch List: ${SL.length} line(s) on tonight's teams`);
      } catch (e) { prep.errors.push(`shifts: ${e.message}`); }
      finds = F.league;
      console.log(`finder: ${F.n} finding(s) league-wide (${F.teamFinds} about teams), ${F.lines.length} about tonight's teams${Object.keys(qsum).length ? "" : " (no quarter scoring yet: the Game Flow step of the last build)"}`);
    } catch (e) { prep.errors.push(`finder: ${e.message}`); }
    const byKind = {};
    for (const l of prep.lines) byKind[l.kind] = (byKind[l.kind] || 0) + 1;
    console.log(`prep stats: ${prep.lines.length} lines (${Object.entries(byKind).map(([k, n]) => `${n} ${k}`).join(", ")})${prep.errors.length ? `; errors: ${prep.errors.join("; ")}` : ""}`);
    // 0.219.0: each player's seasons in the league and the stats he is producing outside his mold (src/anticipate/mold.js), for tonight.js noteCut
    let who = {}; const mileQ = {};
    try { const { whoTable } = await import("../src/anticipate/mold.js"); const H76w = await history76();
      who = whoTable({ pg, seasons: seasonsData, names: NAMES, nameKey: keyFn, season: seasonTag, logs: logsFull || logsData, careers: H76w?.careers });
      // the games it took half, and three quarters, of everyone who reached each round number since 1973-74 (history76 `milestones[].q`)
      for (const [k, m] of Object.entries(H76w?.milestones || {})) { const [stat, n] = k.split("|"); if (m.q && stat !== "td") (mileQ[stat] ??= []).push([+n, m.q[3], m.q[4]]); }
      for (const L of Object.values(mileQ)) L.sort((a, b) => a[0] - b[0]); console.log(`who: ${Object.keys(who).length} players; outside his mold: ${Object.entries(who).filter(([, v]) => v.length > 2).map(([n, v]) => `${n} (${v.slice(2).join(", ")})`).join("; ") || "nobody"}`); }
    catch (e) { console.error(`who table not made: ${e.message}`); }
    try { const { withoutWeakerRarity } = await import("../src/anticipate/seasonlong.js"); lastNight = withoutWeakerRarity(lastNight); } catch (e) { prep.errors.push(`weaker rarity: ${e.message}`); }   // 0.227.0
    // 0.347.0 (the user, 12/14: a line that is a streak against a team, a place on a list or a club of N opens to the rows
    // behind it): a line's own table (the games against tonight's opponent, the leaders since a date, a rank's list, a club's
    // members) goes to docs/data/tables.json once, by id, and the line keeps the id (tb), as the boards' tables do (0.206.0)
    try {
      const { hashKey } = await import("../src/anticipate/ledger.js");
      const tf = path.join(root, "docs", "data", "tables.json");
      let T = { generatedAt: new Date().toISOString(), today, tables: {} }; try { const r = JSON.parse(fs.readFileSync(tf, "utf8")); if (r.today === today) T = r; } catch { /* the first table today */ }
      let n = 0;
      const { slimTable } = await import("../src/anticipate/prep.js");
      const conv = (l) => { if (!l?.table) return l; const { table: t0, ...rest } = l; const table = slimTable(t0); if (!table) return rest; const id = hashKey(JSON.stringify(table)); T.tables[id] = table; n++; return { ...rest, tb: id }; };
      for (let i = 0; i < prep.lines.length; i++) prep.lines[i] = conv(prep.lines[i]);
      if (Array.isArray(finds)) for (let i = 0; i < finds.length; i++) finds[i] = conv(finds[i]);
      for (let i = 0; i < lastNight.length; i++) lastNight[i] = conv(lastNight[i]);   // 0.361.0: last night's too (a quarter's list since 1996-97)
      fs.writeFileSync(tf, JSON.stringify(T));
      console.log(`line tables: ${n} line(s) with a table; ${Object.keys(T.tables).length} tables today`);
    } catch (e) { prep.errors.push(`line tables: ${e.message}`); }
    // 0.350.0: each franchise's games played by the players on its career lists (the NBA Guide's, with this season's games for
    // its current players), for "passed No. 1 in fewer games than the holder" (tonight.js fewerGames)
    let franchiseGames = {};
    try {
      const FC = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-franchise-careers-2026-27.json"), "utf8"));
      const now = {}; for (const [id, gs] of Object.entries(pg)) for (const g of gs) if (g.min > 0 || g.cameo) ((now[g.team] ??= {})[NAMES[id]] = (now[g.team][NAMES[id]] || 0) + 1);
      for (const [tri, F] of Object.entries(FC.franchises || {})) {
        const T = {}; for (const r of F.top?.g || []) T[r[0]] = r[1];
        for (const [n, a] of Object.entries(F.active || {})) if (a?.g != null) T[n] = a.g;
        for (const [n, c] of Object.entries(now[tri] || {})) if (n && T[n] != null) T[n] += c;
        franchiseGames[tri] = T;
      }
    } catch (e) { prep.errors.push(`franchise games: ${e.message}`); }
    // 0.322.1: "Last night" is the night before today, for every detector (src/situations/lastnight.js)
    try { const { lastNightOnly } = await import("../src/situations/lastnight.js"); const LN = lastNightOnly(lastNight, today); lastNight = LN.keep;
      if (LN.old.length || LN.undated) console.log(`last night: ${LN.old.length} line(s) dated before yesterday left out${LN.old.length ? ` (${[...new Set(LN.old.map((l) => l.date))].sort().join(", ")}: ${LN.old.slice(0, 3).map((l) => l.text.slice(0, 60)).join("; ")})` : ""}; ${LN.undated} with no date kept`); }
    catch (e) { prep.errors.push(`last night only: ${e.message}`); }
    fs.writeFileSync(path.join(root, "docs", "data", "prep.json"), JSON.stringify({ generatedAt: out.generatedAt, today, through, lines: prep.lines, stars: prep.stars, fewThrees: prep.fewThrees || {}, franchiseGames, lastNight, finds, zeros, starts: prep.starts || [], madeLive: prep.madeLive || [], ownLive: prep.ownLive || [], who, mileQ }));
  } catch (e) { console.error(`prep stats not written: ${e.message}`); }
  // "Did we see it coming?" (0.67): the stats other accounts posted, against what we'd have said that morning.
  try {
    const { runChecks } = await import("../src/anticipate/flagcheck.js");
    const cf = path.join(root, "src", "data", "flag-checks.json");
    const hf = path.join(root, "src", "data", "nba-results-history.json");
    if (fs.existsSync(cf)) {
      const { flowStats } = await import("../src/gameflow/stats.js");
      const R = runChecks(JSON.parse(fs.readFileSync(cf, "utf8")).checks, { rows, logs: logsData, seasons: seasonsData, history: fs.existsSync(hf) ? JSON.parse(fs.readFileSync(hf, "utf8")) : null, names: NAMES, nameKey: keyFn, season: seasonTag, awards: awardsData, runs: featRuns, nicks: teamNicks,
        // 0.79: checks on lines made from the Game Flow files: this season's files as they stood before that morning.
        flowAt: (morning) => {
          const dir = path.join(root, "docs", "data", "flow", String(store.season));
          if (!fs.existsSync(dir)) return null;
          const byId = new Map(rows.map((r) => [String(r.id), r]));
          const entries = fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => ({ row: byId.get(f.replace(".json", "")), f })).filter((e) => e.row && e.row.d < morning)
            .map((e) => ({ row: e.row, c: JSON.parse(fs.readFileSync(path.join(dir, e.f), "utf8")) }));
          return flowStats(entries);
        } });
      fs.writeFileSync(path.join(root, "docs", "data", "flag-checks.json"), JSON.stringify({ generatedAt: out.generatedAt, ...R }));
      console.log(`flag checks: ${R.found} of ${R.total} seen coming${R.checks.filter((c) => c.found === false).length ? ` (missed: ${R.checks.filter((c) => c.found === false).map((c) => c.id).join(", ")})` : ""}`);
    }
  } catch (e) { console.error(`flag checks not run: ${e.message}`); }
  // 0.141.15: measured rarity (src/data/outlier-tails.json, tools/outlier-tails.mjs).
  const tailsFile = path.join(root, "src", "data", "outlier-tails.json"), tails = fs.existsSync(tailsFile) ? JSON.parse(fs.readFileSync(tailsFile, "utf8")) : null;
  const byDate = Object.fromEntries(dates.map((d) => [d, anomalies(pg, NAMES, { dates: [d], careers, tails })]));
  // Odd lines (0.117; the user, 11/19: "these are concepts worth tracking and flagging"): the shape of a line, graded by
  // how often it has happened in 33 seasons of box scores (src/data/odd-lines-history.json, tools/odd-games/build-history.mjs).
  let oddByDate = null, oddTally = null;
  try {
    const { oddNights } = await import("../src/situations/oddlines.js"), { LINE_IX } = await import("../src/situations/trends.js");
    const hf = path.join(root, "src", "data", "odd-lines-history.json"), history = fs.existsSync(hf) ? JSON.parse(fs.readFileSync(hf, "utf8")) : null;
    oddByDate = { from: history?.from || null, through: history?.through || null, games: history?.games || null, positions: Object.keys(rosterPos).length,
      nights: oddNights({ rows: rows.filter((g) => !g.cupFinal), history, names: NAMES, pos: rosterPos, dates, IX: LINE_IX }) };
    // 0.119: what the NBA Live bridge needs to judge a live line: each level's count (history plus this season), each
    // player's averages over his games so far (ODD.games or more), and ESPN's position labels. Rules: docs/lib/situations/oddlines.js.
    try {
      const { ODD } = await import("../src/situations/oddlines.js"), r2 = (v) => Math.round(v * 100) / 100, t = {}, avg = {};
      // Everything in this file is "before today": a game finished this afternoon must not count itself tonight.
      const before = rows.filter((g) => !g.cupFinal && g.d < today), pgBefore = playerGames(before);
      oddTally = {}; oddNights({ rows: before, history, names: NAMES, pos: rosterPos, dates: [], IX: LINE_IX, tally: oddTally });
      for (const [k, e] of Object.entries(history?.t || {})) {
        const mine = oddTally[k] || null, last = mine?.last || e.last?.[0] || null;
        // 0.142.4 (the user, 11/22: "make them clickable and provide list of names or dates on the reverse side"): the five
        // most recent, newest first (this season's, then the history's): [name, date, what he did].
        const recent = [...(mine?.recent || []), ...(e.last || [])].slice(0, 5).map((r) => [r[0], r[1], r[3]]);
        t[k] = [e.n + (mine?.n || 0), Math.round((e.l5 / ODD.recent) * 10) / 10, last ? last[0] : null, last ? last[1] : null, recent, e.from || history.from, e.seasons || history.seasons || 33];   // 0.228.0: [5] its first season, [6] the seasons counted
      }
      for (const [id, gs] of Object.entries(pgBefore)) { const n = gs.length; if (n >= ODD.games) avg[id] = [r2(gs.reduce((a, g) => a + g.pts, 0) / n), r2(gs.reduce((a, g) => a + g.reb, 0) / n), r2(gs.reduce((a, g) => a + g.ast, 0) / n), n]; }
      // 0.179.0: a player's own bar on a line he makes a habit of (Jokić's assists as a center), from every regular-season
      // game of his career (the career logs) and this season's games before today
      let own = {};
      try {
        const { ownBars, OWN_BAR } = await import("../src/situations/oddlines.js"), career = (await pastLogs()).career;
        if (career) {
          const games = {};
          for (const id of Object.keys(OWN_BAR.set)) {   // 0.180.0: the user's bars, by name; no rule
            const past = (career.players?.[id] || []).map((r) => ({ d: r[0], reb: r[7], ast: r[8], blk: r[10], fg3m: r[11] }));
            const now = (pgBefore[id] || []).map((g) => ({ d: g.d, reb: g.reb, ast: g.ast, blk: g.blk, fg3m: g.fg3m }));
            if (past.length + now.length) games[id] = [...past, ...now];
          }
          own = ownBars({ games });
          console.log(`odd lines, own bars: ${Object.keys(own).length} players (${Object.entries(own).slice(0, 12).map(([id, o]) => `${NAMES[id] || id} ${Object.entries(o).map(([k, v]) => `${k} ${v[0]}`).join(" ")}`).join("; ")})`);
        }
      } catch (e) { console.error(`odd lines, own bars: ${e.message}`); }
      // 0.180.0: every line with 4+ in all five columns, the history's and this season's before today, so the card counts
      // the games that match tonight's five numbers: [pts, reb, ast, stl, blk, name, date]
      const x5 = [...(history?.x5 || []).map((r) => r.slice(0, 7))];
      for (const [id, gs] of Object.entries(pgBefore)) for (const g of gs) if ([g.pts, g.reb, g.ast, g.stl, g.blk].every((v) => v >= 4)) x5.push([g.pts, g.reb, g.ast, g.stl, g.blk, NAMES[id] || id, g.d]);
      if (history) fs.writeFileSync(path.join(root, "docs", "data", "oddlive.json"), JSON.stringify({ v: 1, generatedAt: out.generatedAt, before: today, from: history.from, games: history.games, t, avg, pos: rosterPos, own, x5: history.x5 ? x5 : undefined }));
      console.log(`odd lines, live file: ${Object.keys(t).length} levels, averages for ${Object.keys(avg).length} players`);
    } catch (e) { console.error(`odd lines, live file: ${e.message}`); }
    // 0.141.17: rare combinations for NBA Live (src/situations/linerare.js; the user, 11/21: "flagging this stuff in real time",
    // "five or fewer"): the archive since 1993-94 plus this season's games before today.
    try {
      const { buildRare } = await import("../src/situations/linerare.js");
      const af = path.join(root, "src", "data", "line-rarity-archive.json.gz");
      if (fs.existsSync(af)) {
        const zlib = await import("node:zlib"), A = JSON.parse(zlib.gunzipSync(fs.readFileSync(af)));
        const before = rows.filter((g) => !g.cupFinal && g.d < today), pgB = playerGames(before), seasonRows = [];
        for (const [id, gs] of Object.entries(pgB)) for (const g of gs) seasonRows.push({ pts: g.pts, reb: g.reb, ast: g.ast, fg3m: g.fg3m, stl: g.stl, blk: g.blk, fga: g.fga, name: NAMES[id] || id, team: g.team, d: g.d, gid: g.gameId });
        const R = buildRare({ hist: A.hist, top: A.top, rows: seasonRows, before: today, from: A.from || "1993-94", big: A.big || null, bigFrom: A.bigFrom || null });
        // 0.211.0: each combination's own start (steals and blocks: 1983-84), for NBA Live's card ("since …"; bridge v47)
        for (const [id, f] of Object.entries(A.fromBy || {})) { if (R.combos[id]) R.combos[id].from = f; else if (id === "few" && R.few) R.few.from = f; }
        R.generatedAt = out.generatedAt; R.archive = { first: A.first, last: A.last, games: A.games };
        fs.writeFileSync(path.join(root, "docs", "data", "linerare.json"), JSON.stringify(R));
        console.log(`rare combinations, live file: ${seasonRows.length} of this season's lines added to ${A.playerLines} since ${A.first}; named games ${Object.entries(R.combos).map(([k, c]) => `${k} ${c.games.length}`).join(", ")}, few ${R.few.games.length}`);
      }
    } catch (e) { console.error(`rare combinations, live file: ${e.message}`); }
    // 0.224.0: NBA Live's own "only player(s) ever" lines with everyone the box scores since 1973-74 show has done them
    // (src/records/combobook.js; the user, 12/3: "Makes sense to correct Wikipedia if we have more accurate data"). Names as
    // ESPN's box scores spell them, which is how NBA Live looks a player up in a line's holders.
    try {
      const { comboBook } = await import("../src/records/combobook.js");
      const lf = path.join(root, "src", "data", "live-combos.json"), hf = path.join(root, "src", "data", "combo-holders-2025-26.json");
      if (fs.existsSync(lf) && fs.existsSync(hf)) {
        const list = JSON.parse(fs.readFileSync(lf, "utf8")).lines, H = JSON.parse(fs.readFileSync(hf, "utf8")), rowsB = [];
        for (const [id, gs] of Object.entries(playerGames(rows.filter((g) => !g.cupFinal && g.d < today)))) for (const g of gs) rowsB.push({ pts: g.pts, reb: g.reb, ast: g.ast, fg3m: g.fg3m, stl: g.stl, blk: g.blk, name: store.names?.[id] || NAMES[id] || id, d: g.d });
        const B = comboBook({ list, past: H.combos, rows: rowsB });
        fs.writeFileSync(path.join(root, "docs", "data", "combobook.json"), JSON.stringify({ v: 1, generatedAt: out.generatedAt, before: today, from: H.from, ...B }));
        console.log(`NBA Live's "only player" lines: ${Object.keys(B.lines).length} of ${list.length} have someone else in the box scores since ${H.from}`);
      }
    } catch (e) { console.error(`NBA Live's "only player" lines: ${e.message}`); }
    // 0.118: tonight's watch lists: who on the slate is a game short of a rare run or repeat, and who tends to produce which line.
    try {
      const { oddWatch } = await import("../src/situations/oddlines.js");
      const wf = path.join(root, "docs", "data", "watch.json"), w = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, "utf8")) : { games: [] };
      const games = w.today === today ? w.games || [] : [], vs = {};
      for (const g of games) { vs[g.homeTri] = `vs ${g.awayTri}`; vs[g.awayTri] = `@ ${g.homeTri}`; }
      const pf = path.join(root, "src", "data", "odd-lines-players.json"), players = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, "utf8")) : null;
      if (games.length) {
        const W = oddWatch({ rows: rows.filter((g) => !g.cupFinal), history, players, names: NAMES, pos: rosterPos, teams: new Set(Object.keys(vs)), vs, IX: LINE_IX,
          teamNow: (id, t) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : t) });
        oddByDate.tonight = { date: today, since: players?.since || null, runMin: history?.runMin || null, ...W };
        console.log(`odd lines to watch tonight: ${W.runs.length} run(s) or repeat(s) a game short, ${W.owners.length} player habit(s) on ${games.length} game(s)`);
      }
    } catch (e) { console.error(`odd lines, tonight: ${e.message}`); }
    const all = Object.values(oddByDate.nights).flat(), by = (g) => all.filter((o) => o.grade === g).length;
    console.log(`odd lines: ${all.length} over ${dates.length} dates (${by("rare")} rare, ${by("few")} a few a season, ${by("monthly")} monthly, ${by("common")} common); positions for ${Object.keys(rosterPos).length} players`);
  } catch (e) { console.error(`odd lines not run: ${e.message}`); }
  const ch = Object.values(byDate).flat().filter((a) => a.notes.some((n) => n.careerHigh)).length;
  console.log(`outliers: ${Object.values(byDate).flat().length} over ${dates.length} dates, ${ch} with a career high`);
  // Team streak watch (0.65): what tonight would make of each team's run, against the 2016-17 on history.
  let watchLines = [], cityOut = null;
  try {
    const { streakWatch } = await import("../src/situations/streakwatch.js");
    const hf = path.join(root, "src", "data", "nba-results-history.json");
    // 0.86: each team's games before 2016-17, as far back as its seasons add up to the franchise's record.
    const deep = await loadDeep();
    const histRes = fs.existsSync(hf) ? JSON.parse(fs.readFileSync(hf, "utf8")) : null;
    watchLines = streakWatch({ history: histRes, rows, today, deep });
    console.log(`team streak watch: ${watchLines.length} lines`);
    // 0.254.0: the NBA's team marks this season both ways, and the runs tonight's games can end, for NBA Live (bridge v65)
    try {
      const { teamSeqs } = await import("../src/situations/streakwatch.js"), { buildTeamLive } = await import("../src/records/teamlive.js");
      const seq = teamSeqs(histRes, rows);
      if (deep) for (const [t, older] of Object.entries(deep.seq || {})) if (seq[t]) seq[t] = [...older.filter((g) => g.d < seq[t][0].d), ...seq[t]];
      const TL = buildTeamLive({ rows, seq, slate: tonight, today, fromOf: (t) => deep?.from?.[t] || "2016-17" });
      fs.writeFileSync(path.join(root, "docs", "data", "teamlive.json"), JSON.stringify({ generatedAt: out.generatedAt, today, ...TL }));
      console.log(`team live: marks through ${TL.through}; runs tonight: ${TL.runs.map((r) => `${r.team} ${r.n} ${r.won ? "W" : "L"} ${r.kind}${r.kind === "vs" || r.kind === "at" ? " " + r.opp : ""}`).join(", ") || "none"}`);
    } catch (e) { console.error(`team live not written: ${e.message}`); }
    // 0.203.0: runs of games each in a different city from the last, from ESPN's team schedules (played and to come).
    try {
      const { cityRuns, cityLines } = await import("../src/situations/cities.js");
      const { teamFromText } = await import("../src/teams.js");
      const ids = (await espn.teams()).data?.ids || {};
      const schedules = {};
      const noSched = [];
      for (const [tri, id] of Object.entries(ids)) { const r = await espn.schedule(id); if (r.ok) schedules[tri] = r.data.games; else noSched.push([tri, String(r.error || "").replace(/^ESPN schedule-\d+: /, "")]); }
      // 0.370.63 (the 12/21 audit, finding 9): said, where it was silent. The client has tried three times by now.
      if (noSched.length) { const { full } = await import("../src/site/complaint.js");
        warnings.push(full({ source: "ESPN", about: noSched.length === 1 ? `${noSched[0][0]}'s schedule` : `${noSched.length} teams' schedules`, what: `not read (${[...new Set(noSched.map((x) => x[1]))].join("; ")})`,
          effect: `${noSched.length === 1 ? "that team has" : "those teams have"} no line about a run of games each in a different city this build`, next: "the next build reads them again", you: false })); }
      cityOut = cityRuns({ schedules, through, history: histRes, nameToTri: (n) => teamFromText(n || "") });
      let w = null; try { w = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "watch.json"), "utf8")); } catch { /* none */ }
      const slate2 = (w?.today === today ? w.games : []).map((g) => ({ away: g.awayTri, home: g.homeTri }));
      const cl = cityLines(cityOut, slate2);
      watchLines.push(...cl);
      console.log(`different-city runs: ${Object.keys(schedules).length} schedules; longest ${cityOut.teams.slice(0, 5).map((t) => `${t.team} ${t.n}`).join(", ")}; ${cl.length} lines tonight`);
    } catch (e) { console.error(`different-city runs: ${e.message}`); }
  } catch (e) { console.error(`team streak watch: ${e.message}`); }
  // 0.170.0: the Streaks page's runs, counted from the same box scores as the live cards (the Cup's title game and the play-in
  // left out, this season's too), with each kind's bar; the carry file is the fallback where the history can't be read.
  const pgRuns = playerGames(rows.filter((g) => !g.cupFinal));
  let runCarry = latestData(/^streak-carry-\d{4}-\d\d\.json$/);
  try {
    const { seasonCarry } = await import("../src/records/streakbars.js"), { STREAKS, STREAK_TESTS } = await import("../src/situations/trends.js");
    const hl = (await pastLogs()).logs;
    if (hl) runCarry = seasonCarry({ logs: hl, pg: pgRuns, streaks: STREAKS, tests: STREAK_TESTS, fallback: runCarry });
  } catch (e) { warnings.push(`streak carry: the history logs could not be read (${e.message}); the carry file is used`); }
  const streaksOut = activeStreaks(pgRuns, NAMES, { carry: runCarry, bars: runCarry?.bars || null, featlive: (() => { try { return JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "featlive.json"), "utf8")); } catch { return null; } })() }).map(nowTeam);
  // 0.370.171: this season's part of each run against every player's longest run of the kind within this season (tonight.js runStands)
  { const SB = seasonBests(pgRuns);
    for (const s of streaksOut) { const part = s.thisSeason ?? s.length, st = seasonStanding(SB, s.key, s.id, part); s.seasonPart = part; s.seasonAbove = st.atOrAbove; if (st.next) s.seasonNext = [NAMES[st.next[1]] || st.next[1], st.next[0]];
      const bd = barDay(pgRuns[s.id], part, s.bar); if (bd) s.barDay = bd; } }   // 0.370.172
  const teamStreaksOut = teamStreaks(rows);
  // 0.213.0: each run against every run since 1976-77 (src/records/history76.js; the tables: src/data/history76-<season>.json.gz)
  try {
    const H76 = await history76();
    if (H76) {
      const { streakClause, teamRunClause, STREAK: S76, TEAM_RUN: T76 } = await import("../src/records/history76.js");
      let n = 0, off = [];
      for (const s of streaksOut) {
        const c = streakClause(H76, s.key, s.length, s.id, NAMES); if (c) { s.hist = c.text; s.histRank = c.r; n++; }
        // 0.218.0: his own longest run of the kind before this one (history76 `own`: finished runs of 5+ through last season; this season's below)
        if (H76.own) s.ownBest = Math.max(H76.own[s.key]?.[s.id] || 0, s.prior || 0);
        const mine = H76.carry?.[s.key]?.[s.id]?.[0];
        if (s.carried && mine != null && mine !== s.carried) off.push(`${s.name} ${s.key}: ${s.carried} carried, the box scores since ${H76.from} have ${mine}`);
      }
      let m = 0;
      for (const v of Object.values(teamStreaksOut)) for (const k of Object.keys(H76.teamRuns || {})) { const c = teamRunClause(H76, k, v[k] || 0); if (c) { (v.hist ??= {})[k] = c.text; m++; } }
      console.log(`runs against ${H76.from} on: ${n} player run(s) among the ${S76.top} longest of their kind, ${m} team run(s) among the ${T76.top} longest in a season${off.length ? `; carried counts that differ: ${off.join("; ")}` : ""}`);
      for (const x of off) warnings.push(`streak carry: ${x}`);
    }
  } catch (e) { console.error(`runs against 1976-77 on: ${e.message}`); }
  fs.writeFileSync(path.join(root, "docs", "data", "trends.json"), JSON.stringify({ generatedAt: out.generatedAt, through, streaks: streaksOut, teams: teamStreaksOut, teamBest: teamStreaksOut._best, watch: watchLines, cities: cityOut, highsAllowed: careers ? careerHighsAllowed(pg, careers, NAMES) : null, anomalies: byDate, odd: oddByDate }));
  // Hot hand (src/situations/form.js, moved from GameFlow in 0.56): each player's game lines for the form section.
  try {
    const { formData } = await import("../src/situations/form.js");
    const F = formData(pg, NAMES, (id, last) => nowTeam({ id, team: last }).team);
    fs.writeFileSync(path.join(root, "docs", "data", "form.json"), JSON.stringify({ generatedAt: out.generatedAt, through, ...F }));
    console.log(`form: ${Object.keys(F.players).length} players with 8+ games`);
  } catch (e) { console.error(`form not written: ${e.message}`); }
  // Shifts (0.120; the user, 11/19: "shooting slumps or hot shooting stretches… player stats over a period of time to see how
  // stats are shifting"): each player's season in each stat cut where his numbers changed, the current stretch against the
  // one before, and how often a random order of the same games would show as much (src/situations/shifts.js).
  try {
    const { allShifts, pairsSearched, chanceCounts, SHIFT, SHIFT_STATS } = await import("../src/situations/shifts.js");
    const wf = path.join(root, "docs", "data", "watch.json"), w = fs.existsSync(wf) ? JSON.parse(fs.readFileSync(wf, "utf8")) : { games: [] };
    const tonight = w.today === today ? [...new Set((w.games || []).flatMap((g) => [g.homeTri, g.awayTri]))] : [];
    const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10), slim = (x) => ({ ...x, v: r1(x.v), min: r1(x.min) });
    const all = shiftAll || allShifts(pg, NAMES, (id, last) => nowTeam({ id, team: last }).team);
    const rowsS = all.filter((s) => s.odds >= SHIFT.keep).map((s) => ({ ...s, season: r1(s.season), now: slim(s.now), was: slim(s.was) }));
    fs.writeFileSync(path.join(root, "docs", "data", "shifts.json"), JSON.stringify({ generatedAt: out.generatedAt, through, today, tonight, pairs: pairsSearched(pg), shuffles: SHIFT.shuffles, found: all.length, chance: chanceCounts(pg),
      stats: SHIFT_STATS.map((t) => ({ k: t.k, label: t.label, kind: t.kind })), rows: rowsS }));
    console.log(`shifts: ${all.length} found in ${pairsSearched(pg)} player-and-stat pairs; ${rowsS.length} written (${rowsS.filter((s) => s.kind === "rate").length} shooting); 1 in 20 or rarer: ${rowsS.filter((s) => s.odds >= 20).length}`);
  } catch (e) { console.error(`shifts not written: ${e.message}`); }
}
// Team leaders: game-by-game leads, season-total leaders, and shooting lines (50 / 40 / 90).
{
  const names = NAMES;
  const tg = teamGames(rows);
  const used = new Set();
  const nm = (id) => { used.add(id); return id; };
  // Compact rows: [id, team, stat, led, sole, played, teamGames, run]
  const gameKeys = ["id", "team", "stat", "led", "sole", "played", "teamGames", "run"];
  const games = gameLeaders(tg).map((r) => { nm(r.id); return gameKeys.map((k) => r[k]); });
  const season = Object.fromEntries(Object.entries(seasonLeaders(tg)).map(([team, t]) => {
    const keep = new Set(Object.values(t.leaders).flatMap((l) => l.ids));
    const totals = Object.fromEntries([...keep].map((id) => [nm(id), t.totals[id]]));
    return [team, { teamGames: t.teamGames, leaders: t.leaders, totals, categories: t.categories }];
  }));
  // Compact rows: [id, team, games, teamGames, then per line: made, attempts, qualified 0/1, minMakes]
  const shootKeys = ["id", "team", "games", "teamGames", ...LINES.flatMap((L) => [`${L.key}.m`, `${L.key}.a`, `${L.key}.q`, `${L.key}.min`])];
  const shoot = Object.values(shooting(rows)).filter((p) => p.fga >= 20 || p.fg3a >= 10 || p.fta >= 10)
    .map((p) => { nm(p.id); return [p.id, p.team, p.games, p.teamGames, ...LINES.flatMap((L) => [p[L.key].m, p[L.key].a, p[L.key].qualified ? 1 : 0, p[L.key].minMakes])]; });
  fs.writeFileSync(path.join(root, "docs", "data", "leaders.json"), JSON.stringify({
    generatedAt: out.generatedAt, through, stats: LEAD_STATS, lines: LINES.map(({ key, label, pct, qualMakes }) => ({ key, label, pct, qualMakes })),
    names: Object.fromEntries([...used].map((id) => [id, names[id] || id])), gameKeys, games, season, shootKeys, shooting: shoot,
  }));
}
const INJURY_LATE_MIN = 90; // a report in use this far behind the clock (afternoon on) is a warning in the build log and on the page
// Injuries: the NBA's latest official injury report for tonight, and what each regular's absence
// means (team record and teammates with / without him). Read from the league's PDF, newest
// 15-minute slot first. If no report can be read, the last one written for tonight stays.
{
  const { isoDate } = await import("../src/injuries/report.js");
  const { injuryImpacts } = await import("../src/injuries/impact.js");
  const file = path.join(root, "docs", "data", "injuries.json");
  const etNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const etToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const h = today === etToday ? etNow.getHours() : 23;
  // 0.141.5: read once at the start of this script (latestInj, the newest posted report), shared with the record chances.
  let report = latestInj && !latestInj.none ? latestInj : null;
  const slots = { length: latestInj?.slotsTried ?? 0 };
  try {
    if (report && today === etToday && report.behind.minutes >= INJURY_LATE_MIN && h >= 13)
      warnings.push(`injury report: the newest one with players on it is ${report.asOf || report.url.split("/").pop()} (${report.behind.minutes} minutes back; ${report.behind.missing} slots not posted, ${report.behind.empty} empty or unreadable)`);
    if (!report && today === etToday && h >= 13) warnings.push(`injury report: none could be read in the last ${slots.length} slots; the last one written for today stays`);
  } catch (e) { warnings.push(`injury report: ${e.message}`); }
  if (report && report.rows.length) {
    const files = Object.fromEntries(Object.entries(perTeam).map(([tri, games]) => {
      const ids = new Set(games.flatMap((x) => Object.keys(x.pl)));
      return [tri, { team: tri, names: Object.fromEntries([...ids].map((id) => [id, NAMES[id] || id])), games }];
    }));
    // The report writes "11/02/2026" (zero-padded): compare as dates, not strings.
    const tonightRows = report.rows.filter((r) => isoDate(r.date) === today);
    const impact = injuryImpacts(report.rows, files, { date: today });
    // 0.72.6: two regulars out at once: the team's games without both, this season and last, and who steps up.
    try {
      const { comboAbsences } = await import("../src/injuries/impact.js");
      const { pastSeason } = await import("../src/anticipate/replay.js");
      const hf = path.join(root, "src", "data", "nba-results-history.json"), pastLall = await pastLogs(), pastL = pastLall.plain;
      const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 8 ? 1 : 0);
      const last = `${y - 1}-${String(y % 100).padStart(2, "0")}`;
      const prior = pastL && fs.existsSync(hf) ? pastSeason({ history: JSON.parse(fs.readFileSync(hf, "utf8")), logs: pastL, season: last }).pg : null;
      // 0.362.0: with the date of each player's first NBA game (the career logs), for who was already on the team while hurt
      const careerStart = (() => { try { const L = pastLall.careers, di = L.columns.indexOf("date"); return Object.fromEntries(Object.entries(L.players).filter(([, r]) => r.length).map(([id, r]) => [id, r.reduce((m, x) => (x[di] < m ? x[di] : m), r[0][di])])); } catch { return {}; } })();
      const combos = comboAbsences(impact, files, { prior, careerStart });
      impact.push(...combos);
      impact.sort((p, q) => q.score - p.score);
      if (combos.length) console.log(`two out at once: ${combos.map((c) => c.text).join(" | ")}`);
    } catch (e) { warnings.push(`combined absences: ${e.message}`); }
    // 0.333.4: a team whose report is not in: who it listed Out for each of its last two games and who played in neither
    // (`carried`; src/injuries/history.js). Not in `players`: the report has not said it. The lines read it (injuryStatus).
    let carried = [];
    try {
      const { carriedOut } = await import("../src/injuries/history.js");
      carried = carriedOut({ notIn: [...new Set(tonightRows.filter((r) => /not yet submitted/i.test(r.status || "")).map((r) => r.team))], games: perTeam, names: NAMES, today });
      if (carried.length) console.log(`injury report not in, counted as out from the last reports: ${carried.map((c) => `${c.team} ${c.name} (${c.games} games)`).join(", ")}`);
    } catch (e) { warnings.push(`carried absences: ${e.message}`); }
    fs.writeFileSync(file, JSON.stringify({ generatedAt: out.generatedAt, date: today, report: { url: report.url, asOf: report.asOf, behind: report.behind },
      players: tonightRows.map(({ team, name, status, reason, matchup, time }) => ({ team, name, status, reason, matchup, time })), ...(carried.length ? { carried } : {}), impact }));
    console.log(`injury report ${report.asOf}: ${tonightRows.length} entries tonight, ${impact.length} regulars listed out/doubtful/questionable`);
  } else {
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    if (!old || old.date !== today) fs.writeFileSync(file, JSON.stringify({ generatedAt: out.generatedAt, date: today, report: null, players: [], impact: [] }));
    console.log(`injury report: none found for ${today}${old?.date === today ? " (kept the last one)" : ""}`);
  }
}
// Award eligibility (0.144.0; the user, 11/23, with CBA Article XXIX, Section 6): every player's count toward the 65
// games MVP, DPOY, Most Improved, All-NBA and All-Defensive need, how many more he can miss, and Kalshi's price for him
// in those awards (history/kalshi/awards.json). ESPN rounds minutes, so its 20s and 15s are settled from Game Flow's
// play-by-play seconds (a game without its Game Flow file yet is "to check" until the next build).
try {
  const { eligibility, eligibilityLines, starsFor, keepListed } = await import("../src/situations/eligibility.js");
  const { listedIds } = await import("../src/injuries/history.js");
  const { expandFeeds } = await import("../src/gameflow/feeds.js");
  const { buildStints } = await import("../src/gameflow/model.js");
  const flowDir = path.join(root, "docs", "data", "flow", String(store.season || ""));
  const seconds = {}; let rebuilt = 0, noFile = 0;
  for (const g of rows) {
    const ids = Object.entries(g.pl || {}).filter(([, v]) => v[2] === 20 || v[2] === 15).map(([id]) => id);
    if (!ids.length) continue;
    const f = path.join(flowDir, `${g.id}.json`);
    if (!fs.existsSync(f)) { noFile++; continue; }
    try {
      const { pbp, box } = expandFeeds(JSON.parse(fs.readFileSync(f, "utf8"))), G = buildStints(pbp, box);
      const by = new Map(G.players.map((p) => [String(p.id), p]));
      seconds[g.id] = Object.fromEntries(ids.map((id) => { const p = by.get(id); return [id, p && p.played ? Math.round(p.calcMin * 60) : null]; }));
      rebuilt++;
    } catch (e) { seconds[g.id] = Object.fromEntries(ids.map((id) => [id, null])); }
  }
  const teamIds = Object.fromEntries(Object.entries(perTeam).map(([tri, games]) => [tri, new Set(games.flatMap((x) => Object.keys(x.pl)))]));
  const listings = Object.fromEntries(Object.entries(injByDate).map(([d, r]) => [d, listedIds(r, store.names || {}, teamIds)]));
  const rdOpt = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const awards = rdOpt(path.join(root, "history", "kalshi", "awards.json"));
  const cal = sb.ok ? sb.data.calendar : [];
  const checked = rdOpt(path.join(root, "src", "data", "minutes-checked.json")) || {};
  // 0.151.0: each player's exact seconds by game from NBA.com's rotations (docs/data/lineups.json, the last build's),
  // keyed like the rest: ESPN game id, then ESPN player id
  const nbaSeconds = {};
  { const LU = rdOpt(path.join(root, "docs", "data", "lineups.json"));
    if (LU?.secs) for (const [pi, list] of Object.entries(LU.secs)) { const espn = LU.players[pi]?.[2]; if (!espn) continue; for (const [gi, sec] of list) { const gid = LU.games[gi]?.[0]; if (gid) (nbaSeconds[gid] ??= {})[String(espn)] = sec; } } }
  const seasonEndYear = store.season || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
  const candPath = path.join(root, "history", "award-candidates.json"), candMemo = rdOpt(candPath);
  const E = eligibility({ rows, names: NAMES, current: rosterChanges, seconds, checked, nbaSeconds, listings, tonight: rdOpt(path.join(root, "docs", "data", "injuries.json")), awards, today, through,
    seasonEnd: cal.length ? cal[cal.length - 1] : null, tonightTeams: new Set(tonight.flatMap((g) => [g.home, g.away])),
    reports: Object.fromEntries(Object.entries(injByDate).map(([d, r]) => [d, r.rows || []])),
    // 0.320.0: the All-Stars of the last three seasons, and everyone listed so far this season
    stars: starsFor(rdOpt(path.join(root, "src", "data", "all-stars.json")), seasonEndYear), listed: (candMemo && candMemo.season === seasonEndYear ? candMemo.listed : {}) });
  { const next = keepListed(candMemo, E.players, today, seasonEndYear), text = JSON.stringify(next);
    if (!candMemo || JSON.stringify(candMemo) !== text) fs.writeFileSync(candPath, text); }
  // the Watch List's lines (src/anticipate/tonight.js reads `lines`; it imports nothing from here, so the page's copy works alone)
  const lines = eligibilityLines({ ...E, today }, new Set(tonight.flatMap((g) => [g.home, g.away])), today);
  fs.writeFileSync(path.join(root, "docs", "data", "eligibility.json"), JSON.stringify({ generatedAt: out.generatedAt, today, through, awardsAt: awards?.at || null, ...E, lines }));
  const cand = E.players.filter((p) => p.stake);
  console.log(`award eligibility: ${E.players.length} players; ${E.counts.candidates} award candidates (${cand.length} priced in a covered award on Kalshi${awards ? "" : ", no Kalshi award prices on file yet"}), ${E.counts.candidatesOut} of them out of reach of 65; borderline minutes: ${rebuilt} games rebuilt from play-by-play, ${noFile} without a Game Flow file yet, ${E.counts.toCheck} player-games still to check`);
} catch (e) { warnings.push(`award eligibility: ${e.message}`); console.error(`award eligibility: ${e.stack || e.message}`); }
// Tonight's matchups (src/records/matchup.js, 0.48): what's active or lopsided between the two teams and for each regular
// against tonight's opponent, from the 2016-17 to 2025-26 back-fill plus this season's box scores.
{
  const histFile = path.join(root, "src", "data", "nba-results-history.json");
  try {
    const { matchups } = await import("../src/records/matchup.js");
    const history = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, "utf8")) : null;
    // 0.172.0 (the user, 11/27: "I thought we had data goin back to 2003 and that nba.com covered the bulls and pelicans
    // missing games"): every current player's whole career from the box-score archive (tools/build-career-logs.mjs), which
    // has both. Failing that file, ESPN's player logs from 2016-17 with the Bulls and Pelicans games of 2016-18 put back
    // (src/situations/logfill.js), as in 0.171.0.
    const past = await pastLogs(), logs = past.career || past.logs;
    // 0.171.0: each player's first season, as the Guide's year-by-year pages have it, so "in his career" isn't read off the
    // date of his first game on file (a veteran who missed the start of 2016-17 looked like a rookie)
    let firstSeason = null;
    try {
      const csName = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-career-seasons-\d{4}-\d{2}\.json$/.test(f)).sort().pop();
      const { strictKey } = await import("../src/records/guide.js");
      const cs = csName ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", csName), "utf8")) : null, si = cs ? cs.keys.indexOf("season") : -1;
      if (cs && si >= 0) { const first = new Map(); for (const [n, rows] of Object.entries(cs.players)) { const y = rows.map((r) => r[si]).filter((x) => /^\d{4}-\d{2}$/.test(x)).sort()[0]; if (y) first.set(strictKey(n), y); } firstSeason = (n) => first.get(strictKey(n)) || null; }
    } catch (e) { console.error(`first seasons not read: ${e.message}`); }
    // 0.84: the all-time series each team's media guide prints (tools/parse-series-history.py), counted forward.
    const serName = fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-series-history-\d{4}-\d{2}\.json$/.test(f)).sort().pop();
    const series = serName ? JSON.parse(fs.readFileSync(path.join(root, "src", "data", serName), "utf8")) : null;
    // 0.90: the largest win each way as three guides print it, the check on the margins counted from the games.
    const sbf = path.join(root, "src", "data", seasonFile("series-bests")), seriesBests = fs.existsSync(sbf) ? JSON.parse(fs.readFileSync(sbf, "utf8")) : null;
    if (series) {
      try {
        const { seriesTable, countedPairs } = await import("../src/records/series.js");
        // 0.87: pairings that can be counted game by game settle some the two guides leave open.
        const svf = path.join(root, "src", "data", "series-verified.json");
        if (fs.existsSync(svf)) { const sv = JSON.parse(fs.readFileSync(svf, "utf8")); series.verified = sv.pairs; series.outside = sv.notes || []; }
        if (deepShared.deep && history) series.counted = countedPairs({ deep: deepShared.deep, history, official: deepShared.official, through: series.through });
        const sg = rows.filter((g) => !g.cupFinal && g.hs > 0 && g.as > 0).map((g) => ({ d: g.d, home: g.h, away: g.a, hs: g.hs, as: g.as, neutral: !!g.n }));
        const table = seriesTable(series, sg, today);
        // 0.88: each pairing's older games, where they are on file: the longest streak and largest win each way.
        if (deepShared.deep) {
          const { pairHistory, pairSummary } = await import("../src/records/pairs.js");
          const { meetings } = await import("../src/records/matchup.js");
          for (const r of table) {
            const past = pairHistory({ deep: deepShared.deep, official: deepShared.official, series, bests: seriesBests }, r.a, r.b);
            if (!past) continue;
            const sum = pairSummary([...past.games, ...meetings(history, teamFiles, r.a, r.b)].filter((m) => m.d < today), r.a, r.b, past.printed, past.whole);
            if (sum) r.hist = { from: past.from, whole: past.whole, exact: past.exact, ...sum };
          }
        }
        fs.writeFileSync(path.join(root, "docs", "data", "series.json"), JSON.stringify({ generatedAt: out.generatedAt, through, guidesThrough: series.through, guides: series.guides, pairs: table }));
        console.log(`series: ${table.length} of 435 pairings from ${Object.keys(series.guides || {}).length} team guides (${table.filter((r) => r.status === "confirmed" && !r.counted && !r.checked).length} confirmed by both guides, ${table.filter((r) => r.counted).length} by a count of the games, ${table.filter((r) => r.checked).length} by an outside check, ${table.filter((r) => r.status === "differs").length} where they differ)`);
      } catch (e) { console.error(`series not written: ${e.message}`); }
    }
    const m = matchups({ history, logs, teamFiles, tonight, today, series, deep: deepShared.deep, official: deepShared.official, bests: seriesBests , firstSeason });
    // 0.95 (the user, 11/17): what is lopsided between tonight's opponents by the type of scoring (paint, fast break,
    // second chance, off turnovers) and against the top defenses (src/situations/edges.js). The lines join each game's
    // matchup items (EDGE.perGame of them, the page shows them first); the whole table goes to docs/data/edges.json.
    try {
      const { edges, EDGE } = await import("../src/situations/edges.js");
      // 0.300.0 (ruling 8; the user, 12/8: "best case would be to get these stats straight from nba.com"): NBA.com's own
      // scoring by type (team and player paint, fast-break, off-turnover and second-chance points) wherever the pull has
      // read a game (history/nbacom, src/nba/scoring.js), ESPN's and the play-by-play count elsewhere. On copies of the rows,
      // so nothing NBA.com says is written into history/results.
      let erows = rows, nbaGames = 0;
      try {
        const { applyNbaScoring, readNbaFiles } = await import("../src/nba/scoring.js");
        erows = rows.map((r) => ({ ...r }));
        const A = applyNbaScoring(erows, readNbaFiles(path.join(root, "history", "nbacom", SEASON), fs), NAMES); nbaGames = A.rows;
        console.log(`scoring by type: NBA.com's for ${A.rows} of ${A.of} games${A.unmatched.length ? ` (${A.unmatched.length} player lines not matched to a box score: ${[...new Set(A.unmatched)].slice(0, 5).join(", ")})` : ""}`);
      } catch (e) { erows = rows; console.error(`NBA.com scoring not used: ${e.message}`); }
      // 0.370.19: who is listed Out today, so a team's edge does not name him (the review of 12/18, finding 3)
      let sittingOut = null;
      try { const inj = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "injuries.json"), "utf8")); const { outKeys, isOut } = await import("../src/names.js");
        if (inj.date === today) { const keys = outKeys(inj, today); sittingOut = (team, name) => isOut(keys, team, name); } } catch { /* no report on file: everyone is named */ }
      const E = edges({ rows: erows, names: NAMES, tonight, teamFiles, sitting: sittingOut });
      for (const g of m) {
        const mine = (E.games.find((x) => x.away === g.away && x.home === g.home)?.items || []).slice(0, EDGE.perGame);
        g.items = [...g.items, ...mine].sort((a, b) => b.score - a.score);
      }
      fs.writeFileSync(path.join(root, "docs", "data", "edges.json"), JSON.stringify({ generatedAt: out.generatedAt, today, through, ...E, nba: nbaGames }));
      console.log(`edges: ${E.covered} of ${E.total} games have scoring by type; ${E.table.length} teams ranked; ${E.games.reduce((a, g) => a + g.items.length, 0)} lopsided matchups tonight`);
    } catch (e) { console.error(`edges not written: ${e.message}`); }
    // 0.251.0 (the user, 12/5): shots within 5 feet, threes and corner threes, team and player against the defenses that
    // allow the most or the fewest, said only when this season's games against those defenses bear it out
    // (src/situations/shotmatch.js, from history/shotzones.json). Within 5 feet is the paint's matchup (the rest of the
    // paint barely carries over), so a points-in-the-paint edge for the same team or player gives way to it.
    try {
      const zf = path.join(root, "history", "shotzones.json");   // 0.273.0: kept between builds in history/, not published (no page read it)
      if (fs.existsSync(zf)) {
        const { shotMatchups } = await import("../src/situations/shotmatch.js");
        const SM = shotMatchups({ zones: JSON.parse(fs.readFileSync(zf, "utf8")), games: tonight.map((g) => ({ away: g.away, home: g.home })) });
        for (const g of m) {
          const mine = SM.find((x) => x.away === g.away && x.home === g.home)?.items || [];
          if (!mine.length) continue;
          const rim = new Set(mine.filter((i) => i.shot === "rim").map((i) => `${i.team}|${i.player || ""}`));
          g.items = [...g.items.filter((i) => !(i.cat === "paint" && rim.has(`${i.team}|${i.player || ""}`))), ...mine].sort((a, b) => b.score - a.score);
        }
        console.log(`shot matchups: ${SM.reduce((a, g) => a + g.items.length, 0)} tonight${SM.length ? ` (${SM.flatMap((g) => g.items).map((i) => i.tag).join("; ")})` : ""}`);
      }
    } catch (e) { console.error(`shot matchups not added: ${e.message}`); }
    // 0.251.0: a matchup line about a player listed Out on today's injury report goes (12/5: Cade Cunningham's line against
    // the top defenses stood while he was out)
    try {
      const inj = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "injuries.json"), "utf8"));
      const { outKeys, isOut } = await import("../src/names.js");   // 0.255.0: the shared Out filter
      if (inj.date === today) {
        const outP = outKeys(inj, today);
        let dropped = 0;
        for (const g of m) { const n0 = g.items.length; g.items = g.items.filter((i) => !(i.player && isOut(outP, i.team, i.player))); dropped += n0 - g.items.length; }
        if (dropped) console.log(`matchups: ${dropped} line${dropped === 1 ? "" : "s"} about players listed out dropped`);
      }
    } catch (e) { console.error(`matchups: injury report not read (${e.message})`); }
    // 0.370.140 (the 12/13 review, finding 1): and one about a player who is on another team now (Trey Murphy III under New Orleans)
    try {
      const { nameKey: nk } = await import("../src/names.js"), latest = {}, ids = {};
      for (const g of [...rows].filter((x) => x.pl).sort((x, y) => x.d.localeCompare(y.d))) for (const [id, v] of Object.entries(g.pl)) { latest[id] = v[0] === 0 ? g.h : g.a; if (NAMES[id]) (ids[`${latest[id]}|${nk(NAMES[id])}`] ??= id); }
      const gone = (i) => { const id = i.player && ids[`${i.team}|${nk(i.player)}`], now = id && (rosterChanges[id] ? rosterChanges[id].team || "FA" : latest[id]); return !!now && now !== i.team; };
      let n = 0; for (const g of m) { const n0 = g.items.length; g.items = g.items.filter((i) => !gone(i)); n += n0 - g.items.length; }
      if (n) console.log(`matchups: ${n} line${n === 1 ? "" : "s"} about players now on another team dropped`);
    } catch (e) { console.error(`matchups: moved players not read (${e.message})`); }
    // 0.206.0 (the user, 12/1): each team's active runs, in points, threes, rebounds, turnovers, free throws and assists,
    // what it does and what it allows, set against tonight's opponent's (src/situations/collide.js)
    try {
      const { collisions } = await import("../src/situations/collide.js");
      let pastRes = null; try { pastRes = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-results-history.json"), "utf8")); } catch { pastRes = null; }
      const C = collisions({ rows, tonight, past: pastRes });
      // the run tables join tables.json (written with the boards); an item keeps the table's id
      const { hashKey } = await import("../src/anticipate/ledger.js");
      const tf = path.join(root, "docs", "data", "tables.json");
      let T = { generatedAt: new Date().toISOString(), today, tables: {} }; try { const r = JSON.parse(fs.readFileSync(tf, "utf8")); if (r.today === today) T = r; } catch { /* first table today */ }
      const { slimTable } = await import("../src/anticipate/prep.js");
      const slimC = (i) => { const { table: t0, runs: _runs, ...rest } = i; if (!t0) return rest; const table = slimTable(t0); if (!table) return rest; const id = hashKey(JSON.stringify(table)); T.tables[id] = table; return { ...rest, tb: id }; };
      // 0.370.24: a matchup item's own table (a run against tonight's opponent: its games) goes the same way
      const ownTb = (i) => { if (!i.table) return i; const { table: t0, ...rest } = i; const table = slimTable(t0); if (!table) return rest; const id = hashKey(JSON.stringify(table)); T.tables[id] = table; return { ...rest, tb: id }; };
      // 0.206.1: both teams' records in games close in the last two minutes (Game Flow's l2m table), when far apart
      let l2m = null; try { l2m = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "flowstats.json"), "utf8")).l2m; } catch { l2m = null; }
      const { closeGames } = await import("../src/situations/gaps.js");
      const close = closeGames({ l2m, slate: tonight });
      for (const g of m) g.items = [...g.items.map(ownTb), ...(C.games.find((x) => x.away === g.away && x.home === g.home)?.items || []).map(slimC),
        ...close.filter((x) => x.key === `close|${g.away}|${g.home}`).map((x) => ({ ...x, tag: "Close games" }))].sort((a, b) => b.score - a.score);
      fs.writeFileSync(tf, JSON.stringify(T));
      console.log(`streak vs streak: ${C.games.reduce((a, g) => a + g.items.length, 0)} lines for tonight's games`);
    } catch (e) { console.error(`streak vs streak not written: ${e.message}`); }
    // 0.227.0 (the user, 12/2: "lamelo is out today, so his stats don't matter much unless we're talking teammate stats or
    // team stat with/without that are jarring"): a line about a player listed Out or Doubtful tonight leaves the matchups
    // list too (12/3: "Damian Lillard has averaged 25.8 points … against the 3 worst records" with Lillard out).
    try {
      const { injuryStatus } = await import("../src/anticipate/tonight.js");
      const injF = path.join(root, "docs", "data", "injuries.json");
      const st = injuryStatus(fs.existsSync(injF) ? JSON.parse(fs.readFileSync(injF, "utf8")) : null, today);
      let gone = 0;
      for (const g of m) { const n = g.items.length; g.items = g.items.filter((i) => !i.player || !/^(?:Out|Doubtful)$/.test(st(i.team, i.player) || "")); gone += n - g.items.length; }
      if (gone) console.log(`matchups: ${gone} line(s) about a player out or doubtful tonight left out`);
    } catch (e) { console.error(`matchups injury filter: ${e.message}`); }
    // 0.263.0: a player's run of wins or losses against tonight's opponent says where it sits among every active player's
    // (the list written below), and carries that place for the ranking (briefing.js: out)
    let vsRows = null;
    try {
      const { teamRunsVs, placeRun } = await import("../src/records/matchup.js");
      vsRows = logs ? teamRunsVs({ logs, teamFiles, names: NAMES, today, tonight, teamNow: (id, t) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : t), firstSeason }) : [];
      let placed = 0;
      // 0.370.8 (the 12/17 review, finding 7): who is listed Out or Doubtful tonight, so "anyone playing tonight" leaves them out
      let sitting = null;
      try { const { injuryStatus } = await import("../src/anticipate/tonight.js"); const injF = path.join(root, "docs", "data", "injuries.json"); const st = injuryStatus(fs.existsSync(injF) ? JSON.parse(fs.readFileSync(injF, "utf8")) : null, today); sitting = (r) => /^(?:Out|Doubtful)$/.test(st(r.team, r.name) || ""); } catch { sitting = null; }
      for (const g of m) for (const i of g.items) { const P = i.run ? placeRun(vsRows, i.run, { sitting }) : null; if (!P) continue; i.out = P.out; if (P.say) i.text = `${i.text.replace(/\.$/, "")}: ${P.say}.`; placed++; }
      if (placed) console.log(`matchups: ${placed} run(s) against tonight's opponent placed among ${vsRows.length} active runs`);
    } catch (e) { console.error(`matchups: runs not placed: ${e.message}`); }
    fs.writeFileSync(path.join(root, "docs", "data", "matchups.json"), JSON.stringify({ generatedAt: out.generatedAt, today, window: history?.seasons || null, games: m.map((g) => ({ ...g, items: [...g.items.slice(0, 12), ...g.items.slice(12).filter((i) => i.series || i.edge)] })) }));   // 0.85.1: the all-time series line is kept even on a game with more than twelve items
    console.log(`matchups: ${m.reduce((a, g) => a + g.items.length, 0)} items for ${m.length} games tonight${history ? "" : " (no results back-fill yet)"}${logs ? "" : " (no player logs back-fill yet)"}`);
    // 0.171.0: every current player's run of wins or losses against each team with him playing (the Streaks page's list)
    try {
      const { teamRunsVs, TEAM_RUN, careerMissing } = await import("../src/records/matchup.js");
      // a veteran new to this season's files since the career logs were built: his past games aren't in them yet
      const short = Object.entries(NAMES).filter(([id, n]) => careerMissing(logs, id, n, firstSeason)).map(([, n]) => n);
      if (short.length) { warnings.push(`career logs: ${short.length} player${short.length === 1 ? "" : "s"} with past seasons and no games on file (run tools/build-career-logs.mjs): ${short.slice(0, 8).join(", ")}`); console.log(`career logs: ${short.length} players with past seasons and no games on file`); }
      const vs = vsRows || (logs ? teamRunsVs({ logs, teamFiles, names: NAMES, today, tonight, teamNow: (id, t) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : t), firstSeason }) : []);
      fs.writeFileSync(path.join(root, "docs", "data", "vsruns.json"), JSON.stringify({ generatedAt: out.generatedAt, today, from: (/^\d{4}-\d{2}/.exec(String(logs?.seasons || "")) || ["2016-17"])[0], whole: Boolean(logs?.whole), min: TEAM_RUN.min, rows: vs }));
      console.log(`runs against a team: ${vs.length} of ${TEAM_RUN.min}+ games (longest: ${vs[0] ? `${vs[0].name} ${vs[0].res}${vs[0].n} vs ${vs[0].opp}` : "none"})`);
    } catch (e) { console.error(`runs against a team not written: ${e.message}`); }
  } catch (e) { console.error(`matchups not written: ${e.message}`); }
}
// Rest and back-to-backs (src/situations/rest.js, moved from GameFlow in 0.55): teams, players, and tonight's rest.
{
  try {
    const { restData } = await import("../src/situations/rest.js");
    const R = restData({ games: rows.filter((g) => g.hb && g.ab), teamFiles, tonight, today });
    fs.writeFileSync(path.join(root, "docs", "data", "rest.json"), JSON.stringify({ generatedAt: out.generatedAt, through, ...R }));
    const b2b = R.tonight.flatMap((g) => [g.awayRest === 0 ? g.away : null, g.homeRest === 0 ? g.home : null]).filter(Boolean);
    console.log(`rest: ${R.b2bGames} team-games on zero rest; ${R.players.filter((p) => p.flag).length} players with a clear back-to-back split; tonight on a back-to-back: ${b2b.join(", ") || "none"}`);
  } catch (e) { console.error(`rest not written: ${e.message}`); }
}
// Tonight's storylines per game (the Watch List cards and NBA Live's pre-game cards read this),
// from the published Watch List plus the trends and leaders data written above.
{
  const { tonightStorylines } = await import("../src/anticipate/tonight.js");
  const { preCards, countsDown } = await import("../src/anticipate/cardtext.js");   // 0.370.94: the pre-game cards' own words
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(root, "docs", "data", f), "utf8"));
  try {
    const watch = rd("watch.json");
    const injuries = fs.existsSync(path.join(root, "docs", "data", "injuries.json")) ? rd("injuries.json") : null;
    const facts = fs.existsSync(path.join(root, "docs", "data", "notes-facts.json")) ? rd("notes-facts.json") : null;
    const records = fs.existsSync(path.join(root, "docs", "data", "records.json")) ? rd("records.json") : null;
    const matchupData = fs.existsSync(path.join(root, "docs", "data", "matchups.json")) ? rd("matchups.json") : null;
    const opt = (f) => { try { return rd(f); } catch { return null; } };
    const args = { watch, trends: rd("trends.json"), leaders: rd("leaders.json"), injuries, facts, records, matchups: matchupData, national: opt("national.json"), rest: opt("rest.json"), form: opt("form.json"), fouls: opt("flowstats.json"), prep: opt("prep.json"), featlive: opt("featlive.json"), elig: opt("eligibility.json"), maxLines: 8,
      // 0.336.0: each player's games this season before today, for the average a countdown line says in place of its chance
      seasonGames: playerGames(rows.filter((g) => !g.cupFinal && g.d < today)) };
    // 0.333.4 (the 12/14/26 review, finding 10): each team's players now (for a notes line that names an out player by
    // surname) and, for each player, his last game for the team and the team's games since (for a run that is not going on)
    try {
      const { nameKey: nk } = await import("../src/names.js");
      const latest = {}; for (const g of [...rows].filter((x) => x.pl).sort((x, y) => x.d.localeCompare(y.d))) for (const [id, v] of Object.entries(g.pl)) latest[id] = v[0] === 0 ? g.h : g.a;
      const nowOf = (id) => (rosterChanges[id] ? rosterChanges[id].team || "FA" : latest[id]);
      args.rosters = {}; args.idle = {}; args.moved = {};   // 0.370.3: moved, everyone who played for a team this season and is on another now
      for (const [tri, gs0] of Object.entries(perTeam)) {
        const gs = [...gs0].sort((x, y) => x.d.localeCompare(y.d)), lastAt = {};
        gs.forEach((g, i) => { for (const [id, v] of Object.entries(g.pl)) if (Number(v[1]) > 0 || (g.z || []).includes(id)) lastAt[id] = i; });
        args.rosters[tri] = Object.keys(lastAt).filter((id) => NAMES[id] && nowOf(id) === tri).map((id) => NAMES[id]);
        for (const id of Object.keys(lastAt)) { const now = nowOf(id); if (NAMES[id] && now && now !== tri) args.moved[`${tri}|${nk(NAMES[id])}`] = now; }
        for (const [id, i] of Object.entries(lastAt)) if (NAMES[id] && i < gs.length - 1) args.idle[`${tri}|${nk(NAMES[id])}`] = { last: gs[i].d, sat: gs.length - 1 - i };
      }
    } catch (e) { console.error(`rosters and idle players not read: ${e.message}`); }
    // 0.188.0: each team's last three seasons, for reading a team line against the team (src/anticipate/weigh.js)
    try { const { pedigreeOf } = await import("../src/anticipate/weigh.js"); args.pedigree = pedigreeOf(JSON.parse(fs.readFileSync(path.join(root, "src", "data", "nba-team-seasons-2026-27.json"), "utf8")).teams); } catch (e) { console.error(`team pedigree not read: ${e.message}`); }
    const games = tonightStorylines(args)
      .map((g) => ({ ...g, lines: g.lines.map(({ kind, team, text, score, standing, siteOnly }) => ({ kind, team, text, score: Math.round(score * 100) / 100, ...(standing ? { bg: 1 } : {}), ...(siteOnly ? { siteOnly: 1 } : {}) })), cards: preCards(g.lines) }));
    // 0.71: 30- and 40-point games each defense has allowed, for NBA Live's "first one allowed" card (the user, 11/15: the Celtics).
    let defense = null;
    try { const { allowedCounts } = await import("../src/anticipate/seasonlong.js"); const C = allowedCounts({ pg: playerGames(rows), rows }); defense = { n30: C.n30, n40: C.n40, teams: Object.fromEntries(Object.entries(C.teams).map(([t, x]) => [t, { gp: x.gp, t30: x.t30, t40: x.t40 }])) }; } catch (e) { console.error(`defense counts not written: ${e.message}`); }
    // 0.79: rare game states with a record someone looked up (seeded-lists.json `situations`), for NBA Live to show when a
    // live game enters one. The playoff ones wait for the playoffs.
    // 0.370.162: `end`, what settles a situation (bridge v124 ends its card on it), goes through as written
    let situations = [];
    try { situations = (JSON.parse(fs.readFileSync(path.join(root, "src", "data", "seeded-lists.json"), "utf8")).situations || []).filter((x) => !x.playoffs).map(({ id, when, end, text, asOf }) => ({ id, when, ...(end ? { end } : {}), text, asOf })); } catch (e) { console.error(`situations not written: ${e.message}`); }
    // 0.72.8: the big names (prep stats' prominence, 0.6+), for NBA Live's milestone cards: a lesser round number gets a card only for them.
    let stars = null;
    try { const st = rd("prep.json").stars || {}; stars = Object.fromEntries(Object.entries(st).filter(([, v]) => v >= 0.6).map(([n, v]) => [n, Math.round(v * 100) / 100])); } catch { /* no prep stats: no exceptions */ }
    // 0.81: the most points by a player in each of tonight's buildings (a list the user sent 11/16, with this season's
    // box scores on top), for NBA Live's arena-record card. Neutral-site games are in no one's building.
    let arenas = {};
    try {
      const { arenaRecords, arenasTonight } = await import("../src/records/arena.js");
      const arenaData = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "arena-records.json"), "utf8"));
      const all = arenaRecords(arenaData, rows, NAMES);
      const neutral = new Set((sb.ok ? sb.data.games : []).filter((g) => g.neutral).map((g) => g.homeTri));
      arenas = arenasTonight(all, (watch.games || []).map((g) => g.homeTri).filter((t) => !neutral.has(t)));
      fs.writeFileSync(path.join(root, "docs", "data", "arenas.json"), JSON.stringify({ generatedAt: out.generatedAt, through, asOf: arenaData.asOf, arenas: all }));   // 0.83: for the Index page
      const fresh = Object.entries(all).filter(([, r]) => r.season);
      if (fresh.length) console.log(`arena records: set or tied this season in ${fresh.map(([t, r]) => `${t} (${r.pts})`).join(", ")}`);
    } catch (e) { console.error(`arena records not read: ${e.message}`); }
    // 0.83: how often a bench has outscored its own starters over a whole game, by team and league-wide, for NBA Live's
    // BENCH IMPACT card (the user, 11/16: "maybe there is a way to track if this is a common occurrence").
    let bench = null;
    try { const { benchOverStarters } = await import("../src/situations/bench.js"); bench = benchOverStarters(rows); } catch (e) { console.error(`bench counts not made: ${e.message}`); }
    // 0.217.0 (the user, 12/2: "maybe if it's significant based on previous data"): made-shot runs NBA Live can card.
    // madeRuns: straight games with 10+ (12+, 15+) made field goals or free throws whose next game would rank among the
    // longest in a season since 1973-74 (morefeats.js madeRunLines `live`). makeRuns: consecutive makes across games
    // (flowstats.json `shots`, this season's play-by-play: the only seasons on file) that a perfect night could carry into
    // reach of this season's longest (0.296.0: was its three longest; src/gameflow/makeruns.js).
    let madeRuns = [], makeRuns = [], ownRuns = [];
    try {
      const tn = new Set((watch.games || []).flatMap((g) => [g.homeTri, g.awayTri]));
      madeRuns = (rd("prep.json").madeLive || []).filter((r) => tn.has(r.team));
      ownRuns = (rd("prep.json").ownLive || []).filter((r) => tn.has(r.team));
      const { makeRunWatch } = await import("../src/gameflow/makeruns.js");
      makeRuns = makeRunWatch(opt("flowstats.json")?.shots, tn);
      console.log(`made-shot runs for NBA Live: ${madeRuns.map((r) => `${r.name} ${r.k} (${r.n}, ${r.r})`).join(", ") || "no game runs"}; ${makeRuns.map((r) => `${r.name} ${r.n} ${r.kind}`).join(", ") || "no makes in a row"}; a game from his own first back-to-back: ${ownRuns.map((r) => `${r.name} ${r.k}`).join(", ") || "no one"}`);
    } catch (e) { console.error(`made-shot runs for NBA Live not made: ${e.message}`); }
    // 0.216.0: season bests within one game, for NBA Live's card (src/records/seasontotals.js seasonBestWatch; bridge v49)
    let seasonBest = [];
    try {
      const { seasonBestWatch } = await import("../src/records/seasontotals.js");
      seasonBest = seasonBestWatch(rd("seasontotals.json").rows, { teams: new Set((watch.games || []).flatMap((g) => [g.homeTri, g.awayTri])), stars: rd("prep.json").stars || {} });
      console.log(`season bests within reach tonight (NBA Live): ${seasonBest.map((r) => `${r.name} ${r.need} ${r.label}`).join(", ") || "none"}`);
    } catch (e) { console.error(`season bests for NBA Live not made: ${e.message}`); }
    fs.writeFileSync(path.join(root, "docs", "data", "tonight.json"), JSON.stringify({ generatedAt: out.generatedAt, today: watch.today, games, defense, stars, situations, arenas, lasttime: lastTime?.watch || {}, zeros: args.prep?.zeros || {}, bench, seasonBest, madeRuns, makeRuns, ownRuns }));
    // The briefing (0.66): one ranking over every candidate line, with what was already shown on earlier days.
    try {
      const { tonightCandidates } = await import("../src/anticipate/tonight.js");
      const { briefing, withoutTonights, findsTonight, whoWeight, compactParts } = await import("../src/anticipate/briefing.js");
      // 0.256.0: the league list's two tellings of one lead ("has the most rebounds…" and "leads the NBA in rebounding…") made one
      if (Array.isArray(args.prep?.finds)) { const { mergeOverlaps } = await import("../src/anticipate/overlaps.js"); args.prep.finds = mergeOverlaps(args.prep.finds);
        // 0.370.136: a find about a player listed Out (findsTonight)
        try { const inj = JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "injuries.json"), "utf8")), { outKeys, isOut } = await import("../src/names.js");
          if (inj.date === today) { const keys = outKeys(inj, today), n0 = args.prep.finds.length; args.prep.finds = findsTonight(args.prep.finds, (l) => isOut(keys, l.team, l.player)); if (n0 > args.prep.finds.length) console.log(`finds: ${n0 - args.prep.finds.length} about players listed out dropped`); }
        } catch { /* no report on file */ } }
      const cand = tonightCandidates(args);
      if (cand.left?.length) console.log(`no longer on the team: ${cand.left.length} lines left off tonight's list (${[...new Set(cand.left.map((x) => `${x.name}, ${x.team} to ${x.to}`))].join("; ")})`);
      for (const l of cand.all) if (l.player) l.player = ACCENTS.get(l.player) || l.player;   // 0.145.0: one spelling per player (the line's text stays as built)
      // 0.370.170 (the user, 1/2/27: "return games should include players facing former teams, even ones they weren't on this season …
      // big names first game against former team in that team's city are of most importance"): a player against a team he has
      // played for (src/anticipate/gameweight.js returnGames; his teams through last season: src/data/team-stints-<season>.json),
      // and the storyline itself for a first game back, a site line
      let back = new Map();
      try {
        const { returnGames, returnLines } = await import("../src/anticipate/gameweight.js"), { TEAMS: TN } = await import("../src/teams.js");
        back = returnGames({ pg: playerGames(rows), stints: latestData(/^team-stints-.*\.json$/), career: (await pastLogs()).career, names: NAMES, stars: args.prep?.stars || {}, games: cand.games,
          nowTeam: (id) => (rosterChanges[id] ? rosterChanges[id].team || null : null) });
        const rl = returnLines(back, (t) => TN[t]?.nick || t);
        cand.all.push(...rl);
        console.log(`return games: ${[...back.values()].sort((x, y) => y.w - x.w).map((r) => `${r.player} (${r.team}) against ${r.from}, ${r.occasion === "city" ? "first game back in its city" : r.occasion === "first" ? "first game against it" : `met ${r.met} time${r.met === 1 ? "" : "s"} since${r.inCity ? ", in its city" : ""}`}, ${r.tenure} games for it, left ${r.left}: +${r.w}`).join("; ") || "none tonight"}; ${rl.length} line${rl.length === 1 ? "" : "s"}`);
      } catch (e) { console.error(`return games not found: ${e.message}`); }
      const seenFile = path.join(root, "history", "briefing-seen.json");
      // 0.157.0: record lines lost their "(4× MVP)"; the saved keys of lines seen with it are read without it, so those
      // lines aren't marked new again. (Keys last 30 days: this can go after 12/25/26.)
      const noAward = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/ \((?:#× )?(?:finals? )?(?:mvp|dpoy)\)(?=:)/, ""), v]));
      const seen = noAward(fs.existsSync(seenFile) ? JSON.parse(fs.readFileSync(seenFile, "utf8")) : {});
      const nat = new Set((args.national?.upcoming || []).filter((g) => g.d === watch.today && g.status !== "dropped").map((g) => `${g.away}@${g.home}`));
      // 0.67: the user's 👍/👎 from the Worker (a copy is kept in history/ in case the Worker can't be reached).
      // 0.261.0: no votes (the user, 12/6: "remove the voting. I don't use it because I think that you will receive the note and
      // then fixate on that one stat and apply to all stats when everything is situational"). Nothing was ever cast.
      // 0.70: what the news is about (the articles watcher's last 72 hours of headlines) moves those lines up.
      let buzz = null;
      try {
        const { buzzCounts } = await import("../src/anticipate/buzz.js");
        const r = await fetch("https://ncc-articles.dukie0813.workers.dev/headlines", { signal: AbortSignal.timeout(15000) });
        if (r.ok) {
          const hj = await r.json(), hs = hj.headlines || [], bySrc = {};
          for (const h of hs) bySrc[h.src || "?"] = (bySrc[h.src || "?"] || 0) + 1;
          // 0.370.169: which sources the count is made of, in the build's log (NBA.com's news page is new; a session cannot read the Worker)
          const nn = hj.sources?.["nba:news"];
          console.log(`headlines: ${hs.length} in the last ${hj.hours || 72} hours (${Object.entries(bySrc).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}); NBA.com's news page ${nn?.readAt ? `last read ${new Date(nn.readAt).toISOString()} (${nn.items} stories${nn.problem ? `; ${nn.problem}` : ""})` : nn?.problem ? `not read: ${nn.problem}` : "not read yet"}`);
          buzz = buzzCounts(hs, { players: cand.all.map((l) => l.player).filter(Boolean), teams: cand.games.flatMap((g) => [g.away, g.home]), league: Object.values(NAMES) });
        }
      } catch (e) { console.error(`headlines not read: ${e.message}`); }
      // 0.138: the ledger: one record per claim across every detector, with what was seen and shown on earlier days.
      const { buildLedger, markShown, pageKey, hashKey } = await import("../src/anticipate/ledger.js");
      const ledgerFile = path.join(root, "history", "ledger-seen.json");
      const ledgerSeen = noAward(fs.existsSync(ledgerFile) ? JSON.parse(fs.readFileSync(ledgerFile, "utf8")) : {});
      // 0.160.0: record lines now give the full name ("Brook Lopez: 6 points from…", was "Lopez: …"). A line seen under its
      // old wording keeps its first-seen date and its history, so it isn't new today. (Keys last 30 days: this can go
      // after 12/25/26, with noAward above.)
      { const { lineKey } = await import("../src/anticipate/briefing.js"); const { claimKeyOf } = await import("../src/anticipate/ledger.js");
        for (const l of cand.all) { if (!l.was) continue; const o = { ...l, text: l.was };
          if (!(lineKey(l) in seen) && lineKey(o) in seen) seen[lineKey(l)] = seen[lineKey(o)];
          if (!(claimKeyOf(l) in ledgerSeen) && claimKeyOf(o) in ledgerSeen) ledgerSeen[claimKeyOf(l)] = ledgerSeen[claimKeyOf(o)]; } }
      // 0.212.0: a line measured against a legend (Michael Jordan, not Dajuan Wagner) ranks higher (src/anticipate/legends.js)
      // 0.370.169 (the user, 1/2/27: "not all legends are equal"): by the tier of the name (legendTiers; LEGEND_W in briefing.js)
      try {
        const { legendTiers, legendBest, plain: plainName } = await import("../src/anticipate/legends.js");
        const rj = (f) => { const p = path.join(root, "src", "data", f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null; };
        const also = rj("legends-also.json") || {}, playing = new Set([...Object.values(NAMES), ...Object.keys(args.prep?.stars || {}), ...rosterNames].map(plainName));
        const tiers = legendTiers({ history: latestData(/^nba-history-.*\.json$/), scorers: latestData(/^nba-career-scorers-.*\.json$/), leaders: latestData(/^career-leaders-.*\.json$/), also: also.names || [], greats: also.greats || [], active: (k) => playing.has(k) });
        const n = { 1: 0, 2: 0, 3: 0 }; for (const l of cand.all) { const who = legendBest(l, tiers); if (who) { l.legend = who.name; l.legendTier = who.tier; n[who.tier]++; } }
        console.log(`legends: ${tiers[1].size} greats, ${tiers[2].size} others, ${tiers[3].size} more from the all-time lists; of ${cand.all.length} lines ${n[1]}, ${n[2]} and ${n[3]} are measured against one`);
      } catch (e) { console.error(`legends not marked: ${e.message}`); }
      // 0.370.169: the day a claim's numbers last moved, for claims the ledger saw before it kept that day (one-time seed, made from
      // the ledger's own history 12/22/26 to 1/2/27 by tools/ledger-moved-seed.mjs; a ledger key lasts 30 days, so it can go after 2/1/27)
      let movedSeed = null;
      try { const f = path.join(root, "src", "data", "ledger-moved-seed.json"); if (fs.existsSync(f)) movedSeed = JSON.parse(fs.readFileSync(f, "utf8")).moved || null; } catch (e) { console.error(`ledger seed not read: ${e.message}`); }
      // 0.370.169 (the user, 1/2/27): what the game itself is worth: national TV by network and window, both teams near the top of the
      // standings, a player against a team he left this season (src/anticipate/gameweight.js)
      let tvOf = null, topOf = null, backOf = null;
      try {
        const { tvWeights, standingsWeights, returnKey } = await import("../src/anticipate/gameweight.js");
        const natToday = (args.national?.upcoming || []).filter((g) => g.d === watch.today && g.status !== "dropped");
        const tv = tvWeights(natToday), top = standingsWeights(cand.games, JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "standings.json"), "utf8")));
        tvOf = new Map([...tv].map(([k, v]) => [k, v.w])); topOf = new Map([...top].map(([k, v]) => [k, v.w]));
        backOf = (l) => (l.player ? back.get(returnKey(l))?.w || 0 : 0);
        console.log(`game weights: national TV ${[...tv].map(([k, v]) => `${k} +${v.w} (${v.why})`).join(", ") || "none tonight"}; standings ${[...top].map(([k, v]) => `${k} +${v.w} (${v.why})`).join(", ") || "none"}; against a former team: ${back.size} player${back.size === 1 ? "" : "s"} (the line above)`);
      } catch (e) { console.error(`game weights not made (national TV keeps its flat 0.25): ${e.message}`); }
      const ledger = buildLedger(cand.all, { seen: ledgerSeen, today: watch.today, movedSeed });
      const b = briefing({ all: cand.all, games: cand.games, stars: args.prep?.stars || {}, nationalGames: nat, seen, today: watch.today, buzz, ledger, tvOf, topOf, backOf });
      fs.writeFileSync(seenFile, JSON.stringify(b.seen));
      // 0.208.10 (the user, 12/1: "Yes"): the game cards ranked like the home page. tonight.json was written above with the
      // detectors' own scores (kept if this step fails); its cards are now rebuilt from the same candidates with the briefing's rank.
      try {
        const tf = path.join(root, "docs", "data", "tonight.json"), T = JSON.parse(fs.readFileSync(tf, "utf8"));
        T.games = tonightStorylines({ ...args, candidates: cand, rankOf: b.rankOf })
          .map((g) => ({ ...g, lines: g.lines.map(({ kind, team, text, score, standing, siteOnly }) => ({ kind, team, text, score: Math.round(score * 100) / 100, ...(standing ? { bg: 1 } : {}), ...(siteOnly ? { siteOnly: 1 } : {}) })), cards: preCards(g.lines) }));
        for (const g of T.games) for (const c of g.cards) if (countsDown(c.text)) console.log(`a pre-game card still counts down (${g.away} @ ${g.home}): ${c.text.slice(0, 200)}`);
        T.covered = cand.covered || [];   // 0.227.0: notes lines another of tonight's lines says (index.html's notes section skips them)
        fs.writeFileSync(tf, JSON.stringify(T));
      } catch (e) { console.error(`game cards not re-ranked (the detectors' order kept): ${e.message}`); }
      const atTop = new Set([...b.top, ...b.deep].map((l) => l.claim).filter(Boolean));
      fs.writeFileSync(ledgerFile, JSON.stringify(markShown(ledger.seen, ledger.claims.filter((c) => atTop.has(c.key)), watch.today)));
      const ledgerFirstRun = !Object.keys(ledgerSeen).length;
      const status = (c) => (ledgerFirstRun ? "seen" : c.isNew ? "new" : c.changed ? "updated" : "seen");
      fs.writeFileSync(path.join(root, "docs", "data", "ledger.json"), JSON.stringify({ generatedAt: out.generatedAt, today: watch.today, lines: cand.all.length,
        claims: ledger.claims.sort((x, y) => (y.best.score || 0) - (x.best.score || 0)).map((c) => ({ key: c.key, team: c.team, player: c.player, game: c.game, kinds: c.kinds, sources: c.lines.length,
          text: c.best.text, score: Math.round((c.best.score || 0) * 100) / 100, first: c.first, status: status(c), shownStreak: c.shownStreak, top: atTop.has(c.key),
          pk: [...new Set(c.lines.map((l) => pageKey(l.team, l.text)))] })) }));
      // 0.138.1: the page's lookup table (page key -> claim id), small; the full ledger above is for research.
      const pk = {}, who = {}; for (const c of ledger.claims) { for (const l of c.lines) pk[hashKey(pageKey(l.team, l.text))] = hashKey(c.key); if (c.player) who[hashKey(c.key)] = c.player; }
      // 0.139: who each claim is about, so a storyline marked "used" teaches the ranking about the right player.
      fs.writeFileSync(path.join(root, "docs", "data", "ledger-index.json"), JSON.stringify({ generatedAt: out.generatedAt, today: watch.today, pk, who }));
      console.log(`ledger: ${cand.all.length} lines -> ${ledger.claims.length} claims (${ledger.claims.filter((c) => c.kinds.length > 1).length} found by two detectors); ${ledger.claims.filter((c) => status(c) === "new").length} new, ${ledger.claims.filter((c) => status(c) === "updated").length} updated`);
      const firstRun = !Object.keys(seen).length; // the first build has nothing to compare with: nothing is "new"
      const slimL = (l) => ({ key: l.key, claim: l.claim || null, status: ledgerFirstRun ? null : l.status || null, kind: l.kind, team: l.team, player: l.player || null, game: l.game, text: l.text, rank: l.rank, isNew: l.age === 0 && !firstRun, news: l.news || 0, headlines: l.news ? buzz?.titles?.[l.player] || [] : [], ...(l.folded?.length ? { folded: l.folded.map((f) => f.text) } : {}) });   // 0.334.0: the words of the lines folded into this one (0.335.0: shown behind a "+1 more" button, his pick 12/15)
      // 0.206.0: a line's table (docs/data/tables.json), found by the words it came with (tonight's copy may carry a tag or
      // a status in front or behind)
      // 0.370.129: a line made here with a table of its own (a run of made shots: this season's longest runs) puts it in
      // tables.json the same way, and is found by its words like the rest
      const candTb = [];
      { const { hashKey: hk9 } = await import("../src/anticipate/ledger.js"), { slimTable: st9 } = await import("../src/anticipate/prep.js"), tf9 = path.join(root, "docs", "data", "tables.json");
        let T9 = { generatedAt: new Date().toISOString(), today, tables: {} }; try { const r = JSON.parse(fs.readFileSync(tf9, "utf8")); if (r.today === today) T9 = r; } catch { /* first table today */ }
        for (const l of cand.all) { if (!l.table) continue; const table = st9(l.table); if (!table) continue; const id = hk9(JSON.stringify(table)); T9.tables[id] = table; candTb.push([l.text, id]); }
        if (candTb.length) fs.writeFileSync(tf9, JSON.stringify(T9)); }
      const tbSrc = [...[...(args.prep?.lines || []), ...(args.prep?.finds || []), ...(args.matchups?.games || []).flatMap((g) => g.items || [])].filter((l) => l.tb).map((l) => [l.text, l.tb]), ...candTb];   // 0.347.0: and the league finds
      const tbOf = (l) => (tbSrc.find(([t]) => l.text.includes(t)) || [])[1] || null;
      // 0.354.0: a line's bars (`cmp`, src/situations/splits.js), by its key, and only while the row still says the line's own words
      const cmpSrc = new Map((args.prep?.lines || []).filter((l) => l.cmp && l.key).map((l) => [l.key, l]));
      const plainT = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ · (?:questionable|probable|doubtful) tonight$/i, "");   // the list writes a name with its accents, and his status tonight after the line
      // 0.370.28: a matchup item's own comparison (a player against the top or bottom teams), found by its words as its table is
      const cmpTxt = (args.matchups?.games || []).flatMap((g) => g.items || []).filter((i) => i.cmp && i.text).map((i) => [plainT(i.text), i.cmp]);
      const cmpOf = (l) => { const s = cmpSrc.get(l.key); if (s && plainT(s.text) === plainT(l.text)) return { ...s.cmp, head: l.player && s.player ? s.cmp.head.replace(s.player, l.player) : s.cmp.head };
        const t = plainT(l.text), m = cmpTxt.find(([x]) => t.includes(x)); return m ? m[1] : null; };
      // 0.208.0: the ranked stream, named, so the coverage count (src/anticipate/coverage.js) reads exactly what the page shows
      const { foldTwins: foldLast0 } = await import("../src/anticipate/overlaps.js"), foldLast = (ls) => foldLast0(ls, (l) => l.score ?? 3);
      const { foldAcross, saidOnce } = await import("../src/anticipate/overlaps.js");
      const rowsTonight = [
          ...b.ranked.map((l) => ({ key: l.key, kind: l.kind, team: l.team, player: l.player || null, game: l.game, text: l.text, rank: l.rank, w: l.w, status: ledgerFirstRun ? null : l.status || null, from: "tonight", ...(tbOf(l) ? { tb: tbOf(l) } : {}), ...(cmpOf(l) ? { cmp: cmpOf(l) } : {}),
            // 0.335.0: the folded words ride on the stream's rows too (the home page's "+1 more" button reads them here)
            ...(l.folded?.length ? { folded: l.folded.map((f) => f.text) } : {}) }))];
          // 0.205.0: last night's lines and the league finds weighed by who they're about, as tonight's are (briefing.js whoWeight)
          // 0.339.0: last night's lines folded among themselves (BOS's 43 assists told by two finders; one league tie told by each team in it)
      const rowsLast = [
          ...foldLast(args.prep?.lastNight || []).map((l) => ({ key: l.key, kind: l.kind, team: l.team, player: l.player || null, game: "last night", text: l.text, ...(l.tb ? { tb: l.tb } : {}), ...(l.folded?.length ? { folded: l.folded.map((f) => f.text) } : {}),
            // 0.252.0: the pieces too (last night's: +0.3, and −0.45 as the league finds get)
            ...(() => { const P = { score: l.score ?? 3, who: whoWeight(l, l.player ? (args.prep?.stars?.[l.player] ?? 0.3) : 0.5), lastNight: 0.3, offSlate: -0.45 };
              return { rank: Math.round(Object.values(P).reduce((a, b) => a + b, 0) * 100) / 100, w: compactParts(P) }; })(), from: "last" }))];
      // 0.370.12 (the 12/17 review, finding 11): one league tie told by a team among last night's lines and by another among
      // tonight's is one row, the better-ranked, with the other's words under it
      // 0.370.134: saidOnce, a teammate's numbers in his own line and in the injury line
      // 0.370.163 (the 12/30 home page review, finding 1: "Darryn Peterson among rookies this season, by totals: …" with Peterson
      // Out): a league-wide find about a player listed Out or Doubtful tonight is about his own numbers, and leaves the page
      let sitOut = () => false;
      try { const { injuryStatus } = await import("../src/anticipate/tonight.js"); const injF = path.join(root, "docs", "data", "injuries.json"); const st = injuryStatus(fs.existsSync(injF) ? JSON.parse(fs.readFileSync(injF, "utf8")) : null, watch.today); sitOut = (l) => !!l.player && /^(?:Out|Doubtful)$/.test(st(l.team, l.player) || ""); } catch { /* no report: every find stays */ }
      const findsOn = withoutTonights(args.prep?.finds || [], b.ranked).filter((l) => !sitOut(l));
      const across = foldAcross(saidOnce(rowsTonight), rowsLast);
      const stream = [...across.a, ...across.b,
          // 0.159.0: a league-wide find about a team playing tonight is already in tonight's lines, under its game: it
          // was listed twice (17 lines on 11/25: "Myles Turner is tied for the 2nd most blocks…" at 226 and at 304).
          ...findsOn.map((l) => ({ key: l.key, kind: l.kind, team: l.team, player: l.player || null, game: "league", text: l.text, ...(l.tb ? { tb: l.tb } : {}),   // 0.347.0
            ...(() => { const P = { score: l.score, who: whoWeight(l, l.player ? (args.prep?.stars?.[l.player] ?? 0.3) : 0.5), offSlate: -0.45 };
              return { rank: Math.round(Object.values(P).reduce((a, b) => a + b, 0) * 100) / 100, w: compactParts(P) }; })(), from: "find" })),
      ].sort((x, y) => y.rank - x.rank);
      fs.writeFileSync(path.join(root, "docs", "data", "briefing.json"), JSON.stringify({ generatedAt: out.generatedAt, today: watch.today, candidates: cand.all.length, top: b.top.map(slimL), deep: b.deep.map(slimL),
        lastNight: (args.prep?.lastNight || []).slice(0, 6).map((l) => ({ key: l.key, kind: l.kind, team: l.team, player: l.player, text: l.text })),
        // 0.81: the finder's league list, ordered by surprise.
        // 0.208.6 (the user's 12/1 review of the home page): what tonight's lines already say (word for word, or a title line
        // for the same player and stat) is left out of this box too, as it is from the stream
        finds: findsOn.map((l) => ({ l, r: l.score })).sort((a, b) => b.r - a.r)
          .slice(0, 8).map(({ l }) => ({ key: l.key, kind: l.kind, team: l.team, player: l.player, text: l.text, game: "" })),
        // 0.147.0: the whole ranked stream for the Spotlight and "Everything else, ranked" (no caps; tonight's lines, last
        // night's lines and the finder's league list in one order).
        stream,
        news: buzz ? Object.entries(buzz.players).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => ({ name, n, titles: buzz.titles[name] || [] })) : null }));
      console.log(`briefing: ${cand.all.length} candidates -> top ${b.top.length}, deep cuts ${b.deep.length}; ${buzz ? `${Object.keys(buzz.players).length} players and ${Object.keys(buzz.teams).length} teams in the headlines` : "no headlines"}; ${(args.prep?.lastNight || []).length} lines from last night`);
      // 0.208.0: what reaches the ranked list, table by table (the handoff of 12/1: nothing built and left hidden)
      try {
        // 0.255.0: the weekly news scorecard (src/anticipate/scorecard.js), from the morning buzz check's files
        try {
          const { scorecard } = await import("../src/anticipate/scorecard.js"), bd = path.join(root, "history", "buzz");
          const SC = scorecard(fs.existsSync(bd) ? fs.readdirSync(bd).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(bd, f), "utf8"))) : []);
          fs.writeFileSync(path.join(root, "docs", "data", "scorecard.json"), JSON.stringify({ generatedAt: out.generatedAt, ...SC }));
          console.log(`news scorecard: ${SC.weeks.map((w) => `${w.from}: ${w.found} found, ${w.missed} missed (${w.rate}%)`).join("; ") || "no checks yet"}`);
        } catch (e) { console.error(`news scorecard not written: ${e.message}`); }
        const { coverage, LINE_HOMES } = await import("../src/anticipate/coverage.js");
        const C = coverage(stream);
        // 0.255.0: the families no table claims, with today's count and where their numbers are (or why nowhere)
        const fam = {}; for (const l of stream) { const k = String(l.key || l.kind || "").split("|")[0]; fam[k] = (fam[k] || 0) + 1; }
        const homes = Object.entries(LINE_HOMES).map(([k, h]) => ({ family: k, lines: fam[k] || 0, home: h.home || null, why: h.why || null, gap: !!h.gap }));
        fs.writeFileSync(path.join(root, "docs", "data", "coverage.json"), JSON.stringify({ generatedAt: out.generatedAt, today: watch.today, lines: stream.length, tables: C, homes }));
        const fed = C.filter((c) => c.lines), gaps = C.filter((c) => c.gap);
        console.log(`coverage: ${C.length} tables; ${fed.length} with lines on today's list; ${gaps.length} built and not on it (${gaps.map((c) => `${c.page}#${c.id}`).join(", ")})`);
      } catch (e) { console.error(`coverage not written: ${e.message}`); }
    } catch (e) { console.error(`briefing not written: ${e.message}`); }
  } catch (e) { console.error(`tonight's storylines not written: ${e.message}`); }
}
// Per-game box totals for the "vs top teams" page, which computes in the browser.
const slim = rows.filter((g) => g.hb && g.ab).map(({ id, d, h, a, hs, as, hb, ab, n }) => ({ id, d, h, a, hs, as, hb, ab, ...(n ? { n: 1 } : {}) }));   // 0.145.0: n = neutral site
fs.writeFileSync(path.join(root, "docs", "data", "games.json"), JSON.stringify({ generatedAt: out.generatedAt, through, games: slim }));
// The page's copy of the ratings code (kept identical to src; a test checks).
fs.mkdirSync(path.join(root, "docs", "lib", "situations"), { recursive: true });
for (const f of ["ratings.js", "withwithout.js", "leaders.js", "oddlines.js", "linerare.js"]) fs.copyFileSync(path.join(root, "src", "situations", f), path.join(root, "docs", "lib", "situations", f));
// The record book and single-game lists (static reference data) for the Records page.
fs.mkdirSync(path.join(root, "docs", "ref"), { recursive: true });
for (const f of fs.readdirSync(path.join(root, "src", "data")).filter((f) => /^nba-(record-book|single-game-bests|postseason-careers)-/.test(f))) fs.copyFileSync(path.join(root, "src", "data", f), path.join(root, "docs", "ref", f.replace(/-\d{4}-\d\d\.json$/, ".json")));
fs.copyFileSync(path.join(root, "src", "names.js"), path.join(root, "docs", "lib", "names.js"));   // 0.255.0: tonight.js imports it
fs.mkdirSync(path.join(root, "docs", "lib", "records"), { recursive: true });
fs.copyFileSync(path.join(root, "src", "records", "cuphistory.js"), path.join(root, "docs", "lib", "records", "cuphistory.js"));   // 0.258.0: the Cup tab's records by season and round
fs.copyFileSync(path.join(root, "src", "records", "game7.js"), path.join(root, "docs", "lib", "records", "game7.js"));   // 0.276.0: the Game 7s tab
fs.copyFileSync(path.join(root, "src", "data", "nba-game7.json"), path.join(root, "docs", "ref", "nba-game7.json"));
fs.copyFileSync(path.join(root, "src", "data", "nba-playin.json"), path.join(root, "docs", "ref", "nba-playin.json"));   // 0.277.0: the Play-In tab
fs.mkdirSync(path.join(root, "docs", "lib", "anticipate"), { recursive: true });
for (const f of ["tonight.js", "briefing.js", "buzz.js", "ledger.js", "weigh.js", "overlaps.js"]) fs.copyFileSync(path.join(root, "src", "anticipate", f), path.join(root, "docs", "lib", "anticipate", f));
fs.mkdirSync(path.join(root, "docs", "lib", "site"), { recursive: true });
for (const f of ["trim.js", "post.js"]) fs.copyFileSync(path.join(root, "src", "site", f), path.join(root, "docs", "lib", "site", f));   // 0.137/0.139: the Watch List's folding rules and post-ready wording
fs.mkdirSync(path.join(root, "docs", "lib", "espn"), { recursive: true });
for (const f of ["parse.js", "pbp.js", "misc.js"]) fs.copyFileSync(path.join(root, "src", "espn", f), path.join(root, "docs", "lib", "espn", f));
const after = Object.values(store.dates).filter((d) => d.complete).length;
const flags = Object.values(sit.teams).reduce((a, t) => a + t.flags.length, 0);
{ const rt = espn.retries(); if (rt.tried) console.log(`ESPN: ${rt.tried} second tries, ${rt.recovered} reads saved by one`); }
console.log(`situations through ${through}: ${rows.length} games (${after - before} new dates), ${Object.keys(sit.teams).length} teams, ${flags} flags, ${tonight.length} games tonight${warnings.length ? `; ${warnings.length} warnings` : ""}`);
// 0.132.0: each warning on its own line. A count alone ("1 warnings") hid a game with no box score for a day.
// 0.136.4 (the user, 11/20, with the banner): a game whose box score is kept while ESPN's plays don't add up is ESPN's gap,
// not a build problem, and nothing the reader can act on: it goes to the log and the diagnostic, not the build check.
// 0.206.1 (the user, 12/1, of the banner "ESPN lists Alex Karaban with a line of zeros … not counted as": "error"): a zero
// line that was handled (not counted as a game played) is a note for the log, not a problem for the home page's banner
// 0.287.1 (the user, 12/8: "i concur with your view"): ESPN's plays short in an early period, with the game counted, is a
// third note of that kind. The three are named in one place (src/situations/results.js LOG_ONLY).
for (const w of warnings) (LOG_ONLY.test(w) ? console.log : console.error)(w);   // ci.js names the step
