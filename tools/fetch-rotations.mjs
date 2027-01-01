#!/usr/bin/env node
/**
 * NBA.com's rotations and hustle stats for this season's games (0.151.0; the user, 11/24: "go for" the rotations and
 * lineups idea parked earlier the same day).
 *   - stats.nba.com gamerotation: every stint, each player's check-in and check-out to the tenth of a second (IN_TIME_REAL,
 *     OUT_TIME_REAL in tenths of a second from the opening tip), with his points and the score margin over the stint
 *   - stats.nba.com boxscorehustlev2: contested shots (2 and 3), deflections, charges drawn, screen assists (and the points
 *     from them), loose balls recovered, box-outs
 * One file a game in <out>/g-<gameId>.json: { id, d, home, away, rot: { TRI: [[personId, name, in, out, pts, ptDiff]] },
 * hustle: { TRI: [[personId, name, min, contested2, contested3, deflections, charges, screenAst, screenAstPts, looseBalls, boxOuts]] } }
 * 0.300.0 (ruling 8), two more a game, kept as counts in the same file:
 *   - stats.nba.com boxscoremiscv3: NBA.com's own points in the paint, on the fast break, off turnovers and second-chance
 *     points, for each team and player: misc: { TRI: { t: [paint, fb, pot, sc], p: [[personId, name, paint, fb, pot, sc]] } }
 *   - stats.nba.com shotchartdetail: every shot's distance and zone, counted for each player:
 *     shots: { TRI: [[personId, name, ...SHOT_COLS]] }, sv (made and tried: every shot, less than 5 feet, threes, corner threes, the
 *     restricted area, the paint)
 * Resumable (games already on file are skipped). 1.5 seconds between requests.
 *   NODE_USE_ENV_PROXY=1 node tools/fetch-rotations.mjs [--out history/nbacom/2026-27] [--season 2026-27] [--max N] [--quick]
 *     [--post] [--types r,pi,p]
 * Play-in and playoff games (0.156.0) are read from April through July, or with --post, into <out>/post/.
 */
import fs from "node:fs";
import path from "node:path";
import { SEASON as CURRENT } from "../src/season.js";
import { fileURLToPath } from "node:url";
import { wholeRotation, gameLength } from "../src/situations/played.js";   // 0.285.1: a rotation is whole, or the game is read again
import { rotationFromPlays, plainName, clockSeconds } from "../src/gameflow/rotation.js";   // 0.287.0: or it is rebuilt from the play-by-play
import { expandFeeds } from "../src/gameflow/feeds.js";
import { buildStints } from "../src/gameflow/model.js";
import { scoringOf, shotsOf, SHOTS_V } from "../src/nba/scoring.js";   // 0.300.0: NBA.com's scoring by type and shot chart, counted
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
// 0.154.0: the season comes from src/season.js (it was written in as "2026-27": the daily pull would have kept reading
// last season's list after the rollover and found nothing new, every day)
const SEASON = arg("--season", CURRENT), OUT = arg("--out", `history/nbacom/${SEASON}`), MAX = +arg("--max", "100000");
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUICK = process.argv.includes("--quick");   // the build's nightly pull: one try at the game list, then give up quietly
async function get(url, tries = 3) {
  for (let k = 1; k <= tries; k++) {
    try { const r = await fetch(url, { headers: HEAD, signal: AbortSignal.timeout(45000) }); if (r.ok) return await r.json(); console.log(`  HTTP ${r.status} (try ${k}) ${url.split("?")[0].split("/").pop()}`); }
    catch (e) { console.log(`  ${e.name} (try ${k})`); }
    await sleep(4000 * k);
  }
  return null;
}
const rows = (j, name) => { const rs = (j?.resultSets || []).find((x) => x.name === name) || (j?.resultSets || [])[0]; if (!rs) return []; const I = Object.fromEntries(rs.headers.map((h, i) => [h, i])); return rs.rowSet.map((r) => Object.fromEntries(Object.entries(I).map(([h, i]) => [h, r[i]]))); };
fs.mkdirSync(OUT, { recursive: true });
const log = await get(`https://stats.nba.com/stats/leaguegamelog?Counter=0&DateFrom=&DateTo=&Direction=ASC&LeagueID=00&PlayerOrTeam=T&Season=${SEASON}&SeasonType=Regular+Season&Sorter=DATE`, QUICK ? 1 : 3);
if (!log) { (QUICK ? console.log : console.error)("rotations: NBA.com's game list can't be read from here; nothing fetched"); process.exit(QUICK ? 0 : 1); }
// 0.156.0 (the user, 11/24: "should carry into the postseason as well"): from April through July, or with --post, the
// play-in and playoff games are read too. They go to <OUT>/post/, apart from the regular season, so the Lineups page,
// award eligibility and every season count read only regular-season files; each file says its type ("r", "pi", "p").
const todayMonth = +new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(5, 7);
const POST = process.argv.includes("--post") || (todayMonth >= 4 && todayMonth <= 7);
const logs = [[log, "r", OUT]];
if (POST) for (const [type, name] of [["pi", "PlayIn"], ["p", "Playoffs"]]) {
  const j = await get(`https://stats.nba.com/stats/leaguegamelog?Counter=0&DateFrom=&DateTo=&Direction=ASC&LeagueID=00&PlayerOrTeam=T&Season=${SEASON}&SeasonType=${name}&Sorter=DATE`, QUICK ? 1 : 3);
  await sleep(1500);
  if (j) logs.push([j, type, path.join(OUT, "post")]); else console.log(`rotations: NBA.com's ${name} list can't be read; skipped this run`);
}
const games = new Map(), triOf = {};
for (const [j, type, dir] of logs) for (const r of rows(j, "LeagueGameLog")) {
  triOf[r.TEAM_ID] = r.TEAM_ABBREVIATION;
  const g = games.get(r.GAME_ID) || { id: r.GAME_ID, d: r.GAME_DATE, home: null, away: null, type, dir, teams: [] };
  if (/ vs\. /.test(r.MATCHUP)) g.home = r.TEAM_ABBREVIATION; else g.away = r.TEAM_ABBREVIATION;
  g.teams.push(r.TEAM_ABBREVIATION);
  games.set(r.GAME_ID, g);
}
for (const [, , dir] of logs) fs.mkdirSync(dir, { recursive: true });
const fileOf = (g) => path.join(g.dir, `g-${g.id}.json`);
const [PK, PN] = arg("--part", "0/1").split("/").map(Number);   // --part k/n: every nth game from the kth (runs side by side)
// a neutral-site game lists both teams with "@" (Mexico City, 11/7): the other team is the "home" one here; the build
// matches such a game either way round (scripts/lineups.js)
for (const g of games.values()) if (!g.home || !g.away) { const both = g.teams; g.home ??= both.find((t) => t !== g.away); g.away ??= both.find((t) => t !== g.home); }
// 0.154.0: a game NBA.com hadn't finished posting is read again. POR-PHI 11/23 was read the next day with no hustle stats
// (NBA.com had none yet) and never again; MIL's rotation for 11/18 is missing on NBA.com. Such a file says what it lacks
// (`incomplete`) and is retried for RETRY_DAYS after the game, then left as it is.
const RETRY_DAYS = 7, todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const daysSince = (d) => Math.round((Date.parse(`${todayET}T12:00:00Z`) - Date.parse(`${String(d).slice(0, 10)}T12:00:00Z`)) / 864e5);
// 0.285.1 (GSW @ NOP 12/7: 12 stints for New Orleans, every one ending before it began, passed the old bar of "5 stints
// or more", so once the hustle stats arrived the game would never have been read again): a team's rotation is whole when
// its stints add up to five players for the whole game (src/situations/played.js wholeRotation). One that isn't is marked
// `rot <team>` and retried like a missing one, and a file already on disk with such a rotation counts as lacking too.
const notWhole = (rot, teams) => { const end = gameLength(rot); return teams.filter((t) => t && !wholeRotation(rot?.[t], end)); };
const lacking = (g) => { const f = fileOf(g); if (!fs.existsSync(f)) return "new";
  try { const j = JSON.parse(fs.readFileSync(f, "utf8")); return (j.incomplete?.length || notWhole(j.rot, [g.home, g.away]).length) && daysSince(j.d) <= RETRY_DAYS ? "again" : null; } catch { return "new"; } };
/**
 * 0.287.0 (the user, 12/8, of the warning box's one line: "ideally there wouldn't be any issue to resolve … Run a complete
 * check on the issue and how to resolve before it goes unfixed and requires a warning"): a rotation that is not whole is
 * rebuilt here, the night it is read, from ESPN's play-by-play (Game Flow's stints), and stands in only if it equals
 * NBA.com's own box score for the game: every player's seconds and plus-minus (src/gameflow/rotation.js). One more request
 * to NBA.com, for that game only. The box score is tested first: each team's minutes are five players for the game and
 * its points are the final score. -> { rot, from } or { why }.
 */
async function standIn(g, teams) {
  let row = null;
  try { row = JSON.parse(fs.readFileSync(path.join(root, "history", "results", `${g.d}.json`), "utf8")).games.find((x) => (x.h === g.home && x.a === g.away) || (x.h === g.away && x.a === g.home)); } catch { row = null; }
  if (!row) return { why: "the game is not in our results for that day" };
  const flowFile = path.join(root, "docs", "data", "flow", String(+SEASON.slice(0, 4) + 1), `${row.id}.json`);
  if (!fs.existsSync(flowFile)) return { why: "its play-by-play is not on file yet" };
  const bx = await get(`https://stats.nba.com/stats/boxscoretraditionalv3?GameID=${g.id}&StartPeriod=0&EndPeriod=10&StartRange=0&EndRange=28800&RangeType=0`); await sleep(1500);
  const B = bx?.boxScoreTraditional;
  if (!B?.homeTeam?.players?.length || !B?.awayTeam?.players?.length) return { why: "NBA.com's box score for it could not be read" };
  const box = {}, nbaId = new Map(), want = 5 * (2880 + 300 * (row.ot || 0));
  for (const T of [B.awayTeam, B.homeTeam]) {
    const tri = triOf[T.teamId] || T.teamTricode, rowsT = T.players.filter((p) => p.statistics?.minutes && clockSeconds(p.statistics.minutes) > 0);
    box[tri] = rowsT.map((p) => [`${p.firstName} ${p.familyName}`.trim(), clockSeconds(p.statistics.minutes), p.statistics.plusMinusPoints]);
    for (const p of rowsT) nbaId.set(plainName(`${p.firstName} ${p.familyName}`), [String(p.personId), `${p.firstName} ${p.familyName}`.trim()]);
    const sum = box[tri].reduce((a, r) => a + r[1], 0), pts = T.statistics?.points, final = tri === row.h ? row.hs : row.as;
    if (Math.abs(sum - want) > BOX_SLACK || pts !== final) return { why: `NBA.com's box score does not add up either (${tri}: ${Math.round(sum / 6) / 10} minutes where five players is ${want / 60}, ${pts} points where the final is ${final})` };
  }
  let G; try { G = buildStints(...(({ pbp, box: b }) => [pbp, b])(expandFeeds(JSON.parse(fs.readFileSync(flowFile, "utf8"))))); } catch (e) { return { why: `its play-by-play could not be read (${e.message})` }; }
  const r = rotationFromPlays(G, box, nbaId, teams);
  if (r.bad.length) {
    // 0.370.165 (the user, 1/1/27, of the two games this left in the build-check box for two weeks, OKC @ CHA 12/18 and
    // CHA @ ORL 12/23: "how do we fix these two?"; offered NBA.com's own play-by-play for such a game: "yes"). ESPN's plays
    // had a substitution wrong in each (one player 133 s short, two 50 s over). THE RULE: when ESPN's plays do not
    // reproduce NBA.com's box score, NBA.com's own play-by-play for that game is read (two more requests, its plays and
    // the box score in the plays' own format) and stands in on the same test: every player's seconds and plus-minus equal
    // to the box score. If it fails too, the reason on file is ESPN's, as before.
    const why = `the play-by-play differs from NBA.com's box score (${r.bad.length} difference${r.bad.length === 1 ? "" : "s"} among ${r.n} players: ${r.bad.slice(0, 2).join("; ")})`;
    const pb = await get(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${g.id}.json`); await sleep(1500);
    const lb = pb?.game?.actions?.length ? await get(`https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${g.id}.json`) : null; await sleep(1500);
    let G2 = null; try { if (lb?.game) G2 = buildStints(pb, lb); } catch (e) { console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com's own play-by-play could not be used (${e.message})`); }
    const r2 = G2 ? rotationFromPlays(G2, box, nbaId, teams) : null;
    if (!r2 || r2.bad.length) { console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com's own play-by-play ${r2 ? `differs from its box score too (${r2.bad.length}: ${r2.bad.slice(0, 2).join("; ").replace(/ESPN's/g, "NBA.com's")})` : "could not be read"}`); return { why }; }
    return { rot: r2.rot, n: r2.n, from: `NBA.com's own play-by-play (Game Flow's stints) for ${teams.join(" and ")}, every player's seconds and plus-minus equal to NBA.com's own box score (boxscoretraditionalv3, read ${todayET}); ESPN's play-by-play did not reproduce that box score` };
  }
  return { rot: r.rot, n: r.n, from: `ESPN play-by-play (Game Flow's stints) for ${teams.join(" and ")}, every player's seconds and plus-minus equal to NBA.com's own box score (boxscoretraditionalv3, read ${todayET})` };
}
const BOX_SLACK = 12;   // seconds: NBA.com's box prints each player's whole seconds, so a team's sum can miss five players by a few (mine; it was 0 on 12/7)
// --types r,pi,p: read only those kinds (a backfill or a test of the playoff path)
const TYPES = arg("--types", null)?.split(",");
// 0.370.165: `--fill <NBA.com game id>[,<id>…]` tries the stand-in again for games past their retry days, changes only
// the rotation in each game's file, and stops there (no other request of the pull is made).
const FILL = String(arg("--fill", "") || "").split(",").filter(Boolean);
if (FILL.length) {
  for (const g of [...games.values()].filter((x) => FILL.includes(String(x.id)))) {
    const prev = (() => { try { return JSON.parse(fs.readFileSync(fileOf(g), "utf8")); } catch { return null; } })();
    const lack = prev ? notWhole(prev.rot || {}, [g.home, g.away]) : [];
    if (!lack.length) { console.log(`  ${g.d} ${g.away}@${g.home}: ${prev ? "nothing is missing from its rotation" : "no file to fill"}`); continue; }
    const was = lack.map((t) => `${t} ${prev.rot?.[t]?.length ? "broken" : "missing"}`).join(", ");
    const s = await standIn(g, lack);
    if (!s.rot) { console.log(`  ${g.d} ${g.away}@${g.home}: not filled: ${s.why}`); continue; }
    const rot = { ...prev.rot, ...s.rot }, left = new Set(notWhole(rot, [g.home, g.away])), still = (prev.incomplete || []).filter((x) => !x.startsWith("rot ") || left.has(x.slice(4)));
    const { incomplete: _i, fillWhy: _f, ...rest } = prev;
    fs.writeFileSync(fileOf(g), JSON.stringify({ ...rest, rot, rotFrom: `${s.from}; NBA.com's rotation: ${was}`, ...(still.length ? { incomplete: still } : {}) }));
    console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com's rotation is ${was}; filled, equal to NBA.com's box score for all ${s.n} players${still.length ? `; still lacking ${still.join(", ")}` : ""}`);
  }
  process.exit(0);
}
const todo = [...games.values()].filter((g, i) => i % PN === PK && (!TYPES || TYPES.includes(g.type)) && lacking(g)).slice(0, MAX);
const again = todo.filter((g) => lacking(g) === "again").length;
const nPost = [...games.values()].filter((g) => g.type !== "r").length;
console.log(`${SEASON}: ${games.size} games played${nPost ? ` (${nPost} play-in and playoff)` : ""}, ${todo.length} to read${again ? ` (${again} read before with something missing, tried again)` : ""}`);
let n = 0, failed = 0;
for (const g of todo) {
  const rot = await get(`https://stats.nba.com/stats/gamerotation?GameID=${g.id}&LeagueID=00`); await sleep(1500);
  const hus = await get(`https://stats.nba.com/stats/boxscorehustlev2?GameID=${g.id}`); await sleep(1500);
  if (!rot) { failed++; continue; }
  const R = {};
  for (const side of ["AwayTeam", "HomeTeam"]) for (const r of rows(rot, side)) (R[triOf[r.TEAM_ID] || r.TEAM_ID] ??= []).push([String(r.PERSON_ID), `${r.PLAYER_FIRST} ${r.PLAYER_LAST}`.trim(), r.IN_TIME_REAL, r.OUT_TIME_REAL, r.PLAYER_PTS, r.PT_DIFF]);
  const H = {};
  if (hus?.boxScoreHustle) for (const side of ["homeTeam", "awayTeam"]) { const T = hus.boxScoreHustle[side]; for (const p of T?.players || []) { const x = p.statistics || {}; if (!p.personId) continue;
    (H[T.teamTricode] ??= []).push([String(p.personId), `${p.firstName} ${p.familyName}`.trim(), x.minutes || null, x.contestedShots2pt ?? 0, x.contestedShots3pt ?? 0, x.deflections ?? 0, x.chargesDrawn ?? 0, x.screenAssists ?? 0, x.screenAssistPoints ?? 0, x.looseBallsRecoveredTotal ?? 0, x.boxOuts ?? 0]); } }
  else for (const r of rows(hus, "PlayerStats")) (H[r.TEAM_ABBREVIATION] ??= []).push([String(r.PLAYER_ID), r.PLAYER_NAME, r.MINUTES || null, r.CONTESTED_SHOTS_2PT ?? 0, r.CONTESTED_SHOTS_3PT ?? 0, r.DEFLECTIONS ?? 0, r.CHARGES_DRAWN ?? 0, r.SCREEN_ASSISTS ?? 0, r.SCREEN_AST_PTS ?? 0, r.LOOSE_BALLS_RECOVERED ?? 0, r.BOX_OUTS ?? 0]);   // 0.154.0: loose balls fell back to box-outs
  // what NBA.com didn't have: a team whose stints don't add up to a whole game (none at all, or broken), or no hustle stats for a team
  const incomplete = [...notWhole(R, [g.home, g.away]).map((t) => `rot ${t}`), ...[g.home, g.away].filter((t) => !H[t]?.length).map((t) => `hustle ${t}`)];
  const prev = (() => { try { return JSON.parse(fs.readFileSync(fileOf(g), "utf8")); } catch { return null; } })();
  // a second read keeps whichever part the first read had and this one lacks (0.285.1: team by team, a whole rotation
  // already on file is kept over a new one that isn't)
  const rotOut = Object.keys(R).length ? { ...R } : prev?.rot || R, hustleOut = Object.keys(H).length ? H : prev?.hustle || null;
  for (const t of notWhole(R, [g.home, g.away])) if (prev?.rot?.[t] && wholeRotation(prev.rot[t], gameLength(prev.rot))) rotOut[t] = prev.rot[t];
  // 0.287.0: a stand-in already on file (rotFrom) stays with its rotation; a team still lacking one gets a stand-in now
  let rotFrom = prev?.rotFrom && [g.home, g.away].some((t) => t && rotOut[t] === prev.rot?.[t]) ? prev.rotFrom : null, fillWhy = null;
  let lack = new Set(notWhole(rotOut, [g.home, g.away]));
  if (lack.size) {
    const was = [...lack].map((t) => `${t} ${rotOut[t]?.length ? "broken" : "missing"}`).join(", ");
    const s = await standIn(g, [...lack]);
    if (s.rot) { Object.assign(rotOut, s.rot); rotFrom = `${s.from}; NBA.com's rotation: ${was}`; lack = new Set(notWhole(rotOut, [g.home, g.away])); console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com's rotation is ${was}; rebuilt from the play-by-play, equal to NBA.com's box score for all ${s.n} players`); }
    else { fillWhy = s.why; console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com's rotation is ${was}; not rebuilt from the play-by-play: ${s.why}`); }
  }
  const still = incomplete.filter((x) => (x.startsWith("rot") ? lack.has(x.slice(4)) : !hustleOut?.[x.slice(7)]?.length));
  fs.writeFileSync(fileOf(g), JSON.stringify({ id: g.id, d: g.d, home: g.home, away: g.away, ...(g.type !== "r" ? { type: g.type } : {}), rot: rotOut, hustle: hustleOut, ...(rotFrom ? { rotFrom } : {}), ...(still.length ? { incomplete: still } : {}), ...(fillWhy && lack.size ? { fillWhy } : {}) }));
  if (still.length) console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com lacks ${still.join(", ")} (tried again for ${RETRY_DAYS} days)`);
  if (++n % 20 === 0) console.log(`  ${n} read`);
}
console.log(`done: ${n} read, ${failed} not read`);

// 0.300.0 (ruling 8; the user, 12/8: "best case would be to get these stats straight from nba.com. right now I think we are
// fudging the numbers based on shot chart from players to place them in those areas ... i think we also calculated
// points within 5 feet, and that is entirely dependent on shot chart location"; then "try", 11:34 PM): each game on file
// gets NBA.com's scoring by type and its shot chart, counted. A game read before this (the season's first 340) gets them
// on the next run; one whose answer is empty or short is tried again for RETRY_DAYS, then left. --no-scoring skips it.
if (!process.argv.includes("--no-scoring")) {
  const SMAX = +arg("--scoring-max", "100000");
  const read = (g) => { try { return JSON.parse(fs.readFileSync(fileOf(g), "utf8")); } catch { return null; } };
  const needs = (j) => j && (!j.misc || !j.shots || j.sv !== SHOTS_V) && (!j.scoringTried || daysSince(j.d) <= RETRY_DAYS);
  const stodo = [...games.values()].filter((g, i) => i % PN === PK && (!TYPES || TYPES.includes(g.type)) && needs(read(g))).slice(0, SMAX);
  console.log(`scoring by type and shot charts: ${stodo.length} games to read`);
  let sn = 0, sfail = 0;
  for (const g of stodo) {
    const j0 = read(g);   // only what the file lacks is asked for
    const mj = j0?.misc ? null : await get(`https://stats.nba.com/stats/boxscoremiscv3?GameID=${g.id}&StartPeriod=0&EndPeriod=0&StartRange=0&EndRange=0&RangeType=0`); if (mj) await sleep(1500);
    const sj = j0?.shots && j0.sv === SHOTS_V ? null : await get(`https://stats.nba.com/stats/shotchartdetail?AheadBehind=&ClutchTime=&ContextFilter=&ContextMeasure=FGA&DateFrom=&DateTo=&EndPeriod=&EndRange=&GameID=${g.id}&GameSegment=&LastNGames=0&LeagueID=00&Location=&Month=0&OpponentTeamID=0&Outcome=&Period=0&PlayerID=0&PlayerPosition=&RangeType=&RookieYear=&Season=${SEASON}&SeasonSegment=&SeasonType=${{ r: "Regular+Season", pi: "PlayIn", p: "Playoffs" }[g.type] || "Regular+Season"}&StartPeriod=&StartRange=&TeamID=0&VsConference=&VsDivision=`); if (sj) await sleep(1500);
    const misc = mj ? scoringOf(mj) : null, shots = sj ? shotsOf(sj, triOf) : null;
    const j = read(g);
    if (!j) continue;
    const ok = (x) => x && [g.home, g.away].every((t) => x[t]);
    if (ok(misc)) j.misc = misc;
    if (ok(shots)) { j.shots = shots; j.sv = SHOTS_V; }
    if (!j.misc || !j.shots || j.sv !== SHOTS_V) { j.scoringTried = todayET; sfail++; console.log(`  ${g.d} ${g.away}@${g.home}: NBA.com has no ${[!j.misc && "scoring by type", !j.shots && "shot chart"].filter(Boolean).join(" or ")} yet`); }
    else delete j.scoringTried;
    fs.writeFileSync(fileOf(g), JSON.stringify(j));
    if (++sn % 20 === 0) console.log(`  ${sn} read`);
  }
  console.log(`scoring done: ${sn} read, ${sfail} still lacking`);
}

// 0.319.0 (the user, 12/11/26, to NBA.com's season totals as a nightly second source: "Yes on both"): every player's
// season totals in one request, kept as <OUT>/season-totals.json. The build lays the store's sums (ESPN's box scores)
// against it and lists the disagreements in docs/data/stat-changes.json `flags`; nothing is changed from it.
{
  const { NBA_COLS } = await import("../src/situations/statchanges.js");
  const Q = `College=&Conference=&Country=&DateFrom=&DateTo=&Division=&DraftPick=&DraftYear=&GameScope=&GameSegment=&Height=&ISTRound=&LastNGames=0&LeagueID=00&Location=&MeasureType=Base&Month=0&OpponentTeamID=0&Outcome=&PORound=0&PaceAdjust=N&PerMode=Totals&Period=0&PlayerExperience=&PlayerPosition=&PlusMinus=N&Rank=N&Season=${SEASON}&SeasonSegment=&SeasonType=Regular%20Season&ShotClockRange=&StarterBench=&TeamID=0&TwoWay=0&VsConference=&VsDivision=&Weight=`;
  const j = await get(`https://stats.nba.com/stats/leaguedashplayerstats?${Q}`, QUICK ? 1 : 3);
  const rs = rows(j, "LeagueDashPlayerStats");
  const F = { id: "PLAYER_ID", name: "PLAYER_NAME", team: "TEAM_ABBREVIATION", gp: "GP", pts: "PTS", reb: "REB", oreb: "OREB", dreb: "DREB", ast: "AST", stl: "STL", blk: "BLK", tov: "TOV", fgm: "FGM", fga: "FGA", fg3m: "FG3M", fg3a: "FG3A", ftm: "FTM", fta: "FTA", pf: "PF" };
  if (rs.length >= 100 && NBA_COLS.every((c) => F[c] in rs[0])) {
    fs.writeFileSync(path.join(OUT, "season-totals.json"), JSON.stringify({ asOf: new Date().toISOString(), season: SEASON, cols: NBA_COLS, players: rs.map((r) => NBA_COLS.map((c) => (c === "id" ? String(r[F[c]]) : r[F[c]]))) }));
    console.log(`season totals: ${rs.length} players from NBA.com`);
  } else console.log("season totals: NBA.com's list could not be read; the last copy stands");
  // 0.370.30 (the user's call through NBA Live's notes of 12/19: "yes to NBA.com's own numbers"; "Keep advanced and hustle
  // on it", the overnight run): NBA.com's Advanced dashboards, three requests, kept as <OUT>/advanced.json for the build's
  // docs/data/nbalive.json. tools/fetch-advanced.mjs --if-stale is the midday retry.
  try {
    const { fetchAdvanced } = await import("../src/nba/advanced.js");
    const A = await fetchAdvanced((u) => get(u, QUICK ? 1 : 3), Q, SEASON);
    if (A) { fs.writeFileSync(path.join(OUT, "advanced.json"), JSON.stringify(A)); console.log(`advanced: ${A.teams.rows.length} teams, ${A.players.rows.length} players from NBA.com`); }
    else console.log("advanced: NBA.com's dashboards could not be read; the last copy stands");
  } catch (e) { console.log(`advanced: ${e.message}; the last copy stands`); }
  // 0.370.154 (the user, 12/28/26, to minutes and plus-minus on the Clutch page from NBA.com, "one more request in the
  // nightly pull": "Ok. That works"): NBA.com's clutch table, one request, through the latest game day before today in New
  // York, kept as <OUT>/clutch.json for the build (src/nba/clutch.js).
  try {
    const { clutchQuery, clutchTable } = await import("../src/nba/clutch.js"), { etDay } = await import("../src/et.js");
    const today = etDay(Date.now()), through = rows(log, "LeagueGameLog").map((r) => r.GAME_DATE).filter((d) => d && d < today).sort().pop();
    const T = through ? clutchTable(rows(await get(`https://stats.nba.com/stats/leaguedashplayerclutch?${clutchQuery(SEASON, through)}`, QUICK ? 1 : 3), "LeagueDashPlayerClutch"), { season: SEASON, through }) : null;
    if (T) { fs.writeFileSync(path.join(OUT, "clutch.json"), JSON.stringify(T)); console.log(`clutch: ${T.players.length} players through ${through} from NBA.com`); }
    else console.log("clutch: NBA.com's table could not be read; the last copy stands");
  } catch (e) { console.log(`clutch: ${e.message}; the last copy stands`); }
}
