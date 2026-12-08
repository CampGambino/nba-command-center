#!/usr/bin/env node
/**
 * One-time pull of postseason games from ESPN (0.276.0): the day's list, then each game's box score.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/postseason/pull-espn.mjs <out dir> --from 2026-04-13 --to 2026-06-30
 *   NODE_USE_ENV_PROXY=1 node tools/postseason/pull-espn.mjs <out dir> --dates 2016-06-19,2013-06-20
 *
 * Keeps every game whose season type is 3 (playoffs) or 5 (play-in) on those days. Each ESPN answer is kept once
 * in <out dir>/raw (a day's list as day-YYYY-MM-DD.json, a game as game-<id>.json, reduced to the header, the box
 * score and the venue) and never asked for again. Writes <out dir>/games.json: one row a game with both teams,
 * the score by period, ESPN's notes (round and game number), and every player's line.
 *
 * --plays (0.277.0) also keeps each game's play-by-play, reduced to what a box score by period needs
 * (raw/gameplays-<id>.json; tools/postseason/pbp-lines.mjs reads it). ESPN has no box score for some games
 * (the six play-in games of 2021, 5/4/2013 Bulls @ Nets): their lines can only come from the plays.
 *
 * The raw files are not for the repo (only summary tables are); the tools that read them say what they keep.
 */
import fs from "node:fs";
import path from "node:path";
import { readBox, etDate } from "../../src/espn/parse.js";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const args = process.argv.slice(2);
const out = args[0];
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
if (!out) { console.error("usage: pull-espn.mjs <out dir> (--from D --to D | --dates D,D,…)"); process.exit(2); }
const raw = path.join(out, "raw");
fs.mkdirSync(raw, { recursive: true });

const days = [];
if (opt("--dates")) days.push(...opt("--dates").split(",").map((s) => s.trim()).filter(Boolean));
else {
  const a = new Date(opt("--from") + "T12:00:00Z"), b = new Date(opt("--to") + "T12:00:00Z");
  for (let d = a; d <= b; d = new Date(d.getTime() + 864e5)) days.push(d.toISOString().slice(0, 10));
}

let last = 0;
async function get(file, url, shrink = (j) => j) {
  const f = path.join(raw, file);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let tries = 0; ; tries++) {
    const wait = last + 300 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = shrink(await res.json());
      fs.writeFileSync(f + ".tmp", JSON.stringify(j)); fs.renameSync(f + ".tmp", f);
      return j;
    } catch (e) {
      if (tries >= 3) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 2000 * (tries + 1)));
    }
  }
}
const PLAYS = args.includes("--plays");
const keepPlay = (p) => ({ per: p.period?.number ?? 0, clock: p.clock?.displayValue ?? null, type: p.type?.text || "", text: p.text || "", score: p.scoringPlay === true, value: Number(p.scoreValue) || 0, shot: p.shootingPlay === true,
  tried: Number(p.pointsAttempted) || 0, team: p.team?.id != null ? String(p.team.id) : null, who: (p.participants || []).map((x) => String(x?.athlete?.id ?? "")).filter(Boolean), home: p.homeScore, away: p.awayScore });
const keepGame = (j) => ({ header: j.header, boxscore: j.boxscore, gameInfo: j.gameInfo ? { venue: j.gameInfo.venue, attendance: j.gameInfo.attendance } : null, ...(PLAYS ? { plays: (j.plays || []).map(keepPlay) } : {}) });
const keepDay = (j) => ({ events: (j.events || []).map((e) => ({ id: e.id, date: e.date, name: e.name, season: e.season, competitions: e.competitions })) });

const games = [];
const problems = [];
for (const d of days) {
  let day;
  try { day = await get(`day-${d}.json`, `${BASE}/scoreboard?dates=${d.replace(/-/g, "")}`, keepDay); } catch (e) { problems.push(String(e.message)); continue; }
  for (const e of day.events || []) {
    const type = e.season?.type;
    if (type !== 3 && type !== 5) continue;
    const c = e.competitions?.[0];
    if (c?.status?.type?.completed !== true) { problems.push(`${e.id} ${d}: not final (${c?.status?.type?.name})`); continue; }
    let g;
    try { g = await get(`${PLAYS ? "gameplays" : "game"}-${e.id}.json`, `${BASE}/summary?event=${e.id}`, keepGame); } catch (err) { problems.push(String(err.message)); continue; }
    if (PLAYS && !(g.plays || []).length) problems.push(`${e.id} ${d}: no plays`);
    const side = (h) => {
      const k = (c.competitors || []).find((x) => x.homeAway === h) || {};
      return { id: String(k.team?.id ?? ""), name: k.team?.displayName || null, abbr: k.team?.abbreviation || null, score: Number(k.score), q: (k.linescores || []).map((l) => Number(l.value)), winner: k.winner === true, seed: k.curatedRank?.current ?? null };
    };
    const box = readBox(g);
    // Which side each player was on, from the team ids (a team's name on an old game can be one ESPN no longer uses).
    const sideOf = new Map();
    for (const blk of g.boxscore?.players || []) {
      const k = (c.competitors || []).find((x) => String(x.team?.id) === String(blk.team?.id));
      for (const a of blk.statistics?.[0]?.athletes || []) sideOf.set(String(a.athlete?.id), k?.homeAway || null);
    }
    const teamTotals = {};
    for (const t of g.boxscore?.teams || []) teamTotals[t.team?.abbreviation] = Object.fromEntries((t.statistics || []).map((s) => [s.name, s.displayValue]));
    games.push({
      id: String(e.id), date: etDate(e.date), start: e.date, type: type === 5 ? "play-in" : "playoffs",
      notes: (c.notes || []).map((n) => n.headline).filter(Boolean),
      series: c.series ? { type: c.series.type, title: c.series.title, summary: c.series.summary, total: c.series.totalCompetitions, wins: (c.series.competitors || []).map((k) => [String(k.id), k.wins]) } : null,
      periods: c.status?.period ?? null, neutral: c.neutralSite === true, venue: g.gameInfo?.venue?.fullName || c.venue?.fullName || null,
      away: side("away"), home: side("home"),
      players: box.players.map((p) => ({ id: p.id, name: p.name, side: sideOf.get(p.id) || null, started: p.started, played: p.played, dnp: p.dnpReason, ...p.stats })),
      teamTotals, boxWarnings: box.warnings,
    });
  }
}
games.sort((a, b) => a.start.localeCompare(b.start));
for (const g of games) if (g.players.some((p) => !p.side)) problems.push(`${g.id} ${g.date}: a player with no side`);
fs.writeFileSync(path.join(out, "games.json"), JSON.stringify({ pulledAt: new Date().toISOString(), days: days.length, games }));
console.log(`${days.length} days, ${games.length} postseason games (${games.filter((g) => g.type === "play-in").length} play-in), ${problems.length} problems`);
for (const p of problems.slice(0, 20)) console.log("  problem:", p);
