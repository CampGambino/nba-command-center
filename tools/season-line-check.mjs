#!/usr/bin/env node
/**
 * Why an ESPN season line and NBA.com's differ: the game, and a third count of it (0.332.0).
 *
 * The user, 12/14/26, of the 37 ESPN season lines that differ from NBA.com's by one or two (the overnight audit of
 * 12/11): "Does the system not have a mechanic to double and triple check why it is different and come to conclusion?"
 * It had none for a past season. This is it:
 *
 *   1. the game: ESPN's game log of the player's season against NBA.com's, game by game (for offensive and defensive
 *      rebounds, which ESPN's game log does not carry, ESPN's box score of each game);
 *   2. a third count: the stat counted again from ESPN's play-by-play of that game (tools/postseason/pbp-lines.mjs);
 *   3. a verdict for each game, and for the season line when its games add up to the whole difference.
 *
 * What a verdict is worth. "NBA.com" = settled for NBA.com's number: either ESPN's own plays give it (ESPN's box score is
 * the odd one), or no game differs and ESPN's own games add up to it (ESPN's season line is the odd one). "ESPN twice" =
 * ESPN's box and ESPN's plays agree with each other and NBA.com differs: one house twice, so NOT settled; it needs an
 * outside box score (the first run, 12/14/26: 8 of those 13 games were in a season's last six days, and the one with an
 * outside source, Myles Turner's blocks of 4/10/2017, was settled for NBA.com by Basketball Reference on 12/10/26, which
 * reads like stat corrections ESPN never took). "open" = the plays give neither number, or ESPN has no number at all.
 * A game where the recount cannot rebuild the player's other numbers from the plays (`rest`) is not used.
 * `right` is set only on an "NBA.com" line.
 *
 * An outside box score settles what ESPN's two cannot (0.332.3): `--outside <file>` gives numbers typed from a box score of
 * another house ({ by, rows: [{ espnId, date, pts, stats: { stat: value } }] }; src/data/boxchecks/season-lines-outside-*.json).
 * A game that is not already NBA.com's goes to whichever of the two the outside number equals (`withOutside`). On 12/14/26
 * the user sent Basketball Reference's box score of all 13 "ESPN twice" games: every one of the 19 numbers was NBA.com's.
 * A rebound split follows the total (`splitFollows`): when his rebounds are settled for NBA.com and the two houses agree on
 * the other half of the split, the half they differ on is settled with it.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/season-line-check.mjs <lines.json> <work dir> [--out <file>] [--outside <file>]
 *
 * <lines.json>: [{ espnId, name, season: "2016-17", stat, espn, nba }, …] (stat: gp pts reb oreb dreb ast stl blk tov
 * fgm fga fg3m fg3a ftm fta). <work dir> keeps every answer once (raw/), so a second run asks for nothing.
 * Requests: ESPN freely; stats.nba.com one `commonallplayers` and one `playergamelog` a player-season, 1.5 s apart
 * (the user's go, 12/14/26: "Sure to espn/nba checker"). No NBA.com play-by-play is read.
 * Raw answers are not for the repo; the summary this writes is.
 */
import fs from "node:fs";
import path from "node:path";
import { readGameLog, readBox, etDate } from "../src/espn/parse.js";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { periodLines } from "./postseason/pbp-lines.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const WEB = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba";
const NBA_HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" };
export const STATS = ["gp", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"];
const NBA_KEY = { pts: "PTS", reb: "REB", oreb: "OREB", dreb: "DREB", ast: "AST", stl: "STL", blk: "BLK", tov: "TOV", fgm: "FGM", fga: "FGA", fg3m: "FG3M", fg3a: "FG3A", ftm: "FTM", fta: "FTA" };
const ABBR = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", NJ: "NJN", PHO: "PHX", NOH: "NOH", SEA: "SEA" };   // ESPN's team codes that are not NBA.com's
const LOG_HAS = new Set(["pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]);   // ESPN's game log has no rebound split
const plain = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The verdict for one game and one stat (pure; tested).
 * espn, nba: the two box scores' numbers; plays: the recount (null when there are no plays);
 * rest: how many of the player's other counted numbers the recount rebuilt, { same, of }.
 */
export function verdictOf({ espn, nba, plays, rest }) {
  if (plays == null) return { verdict: "open", why: "ESPN has no plays for this game" };
  if (rest && rest.of >= 4 && rest.same < rest.of - 1) return { verdict: "open", why: `the plays rebuild only ${rest.same} of his ${rest.of} other numbers, so the recount is not used` };
  if (plays === nba && plays !== espn) return { verdict: "NBA.com", why: "ESPN's own plays give NBA.com's number" };
  if (plays === espn && plays !== nba) return { verdict: "ESPN twice", why: "ESPN's box score and its plays agree with each other and NBA.com differs: one house twice, so not settled" };
  return { verdict: "open", why: `the plays give ${plays}, neither number` };
}

/**
 * A game's verdict with an outside box score's number (pure; tested). A game ESPN's own plays already gave to NBA.com
 * keeps that verdict and notes the outside number; otherwise the outside number decides between the two, or settles nothing
 * when it is neither.
 */
export function withOutside(g, value, by) {
  if (value == null) return g;
  const out = { ...g, outside: value, outsideBy: by };
  if (value === g.nba && value !== g.espn) return { ...out, verdict: "NBA.com", why: g.verdict === "NBA.com" ? g.why : `${by} has NBA.com's number; ESPN's box score and plays have their own` };
  if (value === g.espn && value !== g.nba) return { ...out, verdict: "ESPN", why: `${by} has ESPN's number` };
  return { ...out, verdict: "open", why: `${by} gives ${value}, neither number` };
}

/**
 * A rebound split follows the total (pure; tested). line: an offensive or defensive rebounds line that is not settled;
 * reb: the same player-season's rebounds line; the two houses agree on the other half when ESPN's total minus its half
 * equals NBA.com's total minus its half. -> the settled line, or the line as it was.
 */
export function splitFollows(line, reb) {
  if (!line || !reb || line.verdict === "NBA.com" || !/^[od]reb$/.test(line.stat) || reb.verdict !== "NBA.com") return line;
  if (reb.espn - line.espn !== reb.nba - line.nba) return line;
  const other = line.stat === "dreb" ? "offensive" : "defensive";
  return { ...line, verdict: "NBA.com", right: line.nba, why: `his rebounds are settled at ${reb.nba} and both have ${reb.nba - line.nba} ${other} rebounds, so the rest is ${line.nba}` };
}

/** A season line's verdict from its games (pure; tested): settled only when the games found add up to the whole difference. */
export function lineVerdict(line, games) {
  const gap = line.espn - line.nba, found = games.reduce((a, g) => a + (g.espn - g.nba), 0);
  // No game differs and ESPN's own games add up to NBA.com's number: ESPN's season line is the odd one, against its own box scores.
  if (!games.length && line.noBox) return { verdict: "open", why: `no game differs where ESPN has a number; it has none for ${line.noBox.games} games` };
  if (!games.length && line.sumEspn === line.nba && line.sumNba === line.nba) return { verdict: "NBA.com", right: line.nba, why: `ESPN's own games add up to ${line.sumEspn}, NBA.com's number; only ESPN's season line says ${line.espn}` };
  if (!games.length) return { verdict: "open", why: `no game differs, and ESPN's games add up to ${line.sumEspn}, NBA.com's to ${line.sumNba}` };
  if (line.noBox && line.noBox.playsAgree !== line.noBox.games) return { verdict: "open", why: `ESPN has no box score for ${line.noBox.games} of his games, and its plays differ from NBA.com in ${line.noBox.games - line.noBox.playsAgree} of them` };
  if (line.sumEspn != null && line.sumEspn !== line.espn) return { verdict: "open", why: `ESPN's games add up to ${line.sumEspn}, its season line says ${line.espn}; ${games.length} game(s) differ from NBA.com` };
  if (found !== gap) return { verdict: "open", why: `the games found add up to ${found > 0 ? "+" : ""}${found}, the season lines differ by ${gap > 0 ? "+" : ""}${gap}` };
  const vs = new Set(games.map((g) => g.verdict));
  if (vs.size === 1 && !vs.has("open")) return { verdict: [...vs][0], ...([...vs][0] === "NBA.com" ? { right: line.nba } : [...vs][0] === "ESPN" ? { right: line.espn } : {}), why: games.length === 1 ? games[0].why : `all ${games.length} games` };
  return { verdict: "open", why: games.map((g) => `${g.date}: ${g.verdict}`).join("; ") };
}

async function main() {
  const args = process.argv.slice(2), [linesFile, work] = args, outAt = args.indexOf("--out"), osAt = args.indexOf("--outside");
  const OUTSIDE = osAt >= 0 ? JSON.parse(fs.readFileSync(args[osAt + 1], "utf8")) : null, outsideOdd = [];
  if (!linesFile || !work) { console.error("usage: season-line-check.mjs <lines.json> <work dir> [--out <file>]"); process.exit(2); }
  const raw = path.join(work, "raw"); fs.mkdirSync(raw, { recursive: true });
  const lines = JSON.parse(fs.readFileSync(linesFile, "utf8"));
  const count = { espn: 0, nba: 0 };
  let lastNba = 0;
  async function get(file, url, { nba = false, shrink = (j) => j } = {}) {
    const f = path.join(raw, file);
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
    for (let tries = 0; ; tries++) {
      if (nba) { const wait = lastNba + 1500 - Date.now(); if (wait > 0) await sleep(wait); lastNba = Date.now(); }
      try {
        const res = await fetch(url, { headers: nba ? NBA_HEAD : { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(nba ? 60000 : 30000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = shrink(await res.json()); count[nba ? "nba" : "espn"]++;
        fs.writeFileSync(f + ".tmp", JSON.stringify(j)); fs.renameSync(f + ".tmp", f);
        return j;
      } catch (e) { if (tries >= 3) throw new Error(`${url}: ${e.message}`); await sleep(2500 * (tries + 1)); }
    }
  }
  const keepPlay = (p) => ({ per: p.period?.number ?? 0, clock: p.clock?.displayValue ?? null, type: p.type?.text || "", text: p.text || "", score: p.scoringPlay === true, value: Number(p.scoreValue) || 0, shot: p.shootingPlay === true,
    tried: Number(p.pointsAttempted) || 0, team: p.team?.id != null ? String(p.team.id) : null, who: (p.participants || []).map((x) => String(x?.athlete?.id ?? "")).filter(Boolean) });
  const keepGame = (j) => ({ header: j.header, boxscore: j.boxscore, plays: (j.plays || []).map(keepPlay) });
  const game = (id) => get(`game-${id}.json`, `${SITE}/summary?event=${id}`, { shrink: keepGame });

  // NBA.com's id for each player, by name
  const all = await get("commonallplayers.json", "https://stats.nba.com/stats/commonallplayers?IsOnlyCurrentSeason=0&LeagueID=00&Season=2026-27", { nba: true });
  const rs = all.resultSets[0], H = rs.headers, byName = {};
  for (const r of rs.rowSet) (byName[plain(r[H.indexOf("DISPLAY_FIRST_LAST")])] ??= []).push({ id: r[H.indexOf("PERSON_ID")], from: Number(r[H.indexOf("FROM_YEAR")]), to: Number(r[H.indexOf("TO_YEAR")]) });
  // The site's own copy of ESPN's box scores (every regular-season game of a current player since 2003-04), for the games
  // ESPN's box score no longer has: on 12/14/26 ESPN's summary of many games before 2018-19 lists every player at 0.
  const arch = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "src", "data", "player-logs-career.json.gz")))), AC = arch.columns;
  const iso = (s) => { const t = Date.parse(`${s} 12:00 UTC`); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };

  const seasons = new Map();
  for (const l of lines) { const k = `${l.espnId}|${l.season}`; if (!seasons.has(k)) seasons.set(k, []); seasons.get(k).push(l); }
  const out = [];
  for (const [key, ls] of seasons) {
    const [espnId, season] = key.split("|"), name = ls[0].name, endYear = Number(season.slice(0, 4)) + 1;
    const pids = (byName[plain(name)] || []).filter((p, i, all) => all.length === 1 || (p.from <= endYear - 1 && p.to >= endYear - 1)).map((p) => p.id);   // a father and son of one name: the one playing that season
    if (pids.length !== 1) { for (const l of ls) out.push({ ...l, verdict: "open", why: `${pids.length} players named ${name} at NBA.com`, games: [] }); continue; }
    const eLog = readGameLog(await get(`espnlog-${espnId}-${endYear}.json`, `${WEB}/athletes/${espnId}/gamelog?season=${endYear}`));
    const eGames = eLog.types.filter((t) => /regular season/i.test(t.name) && !t.playIn).flatMap((t) => t.games);
    const nj = await get(`nbalog-${pids[0]}-${season}.json`, `https://stats.nba.com/stats/playergamelog?PlayerID=${pids[0]}&Season=${season}&SeasonType=Regular%20Season&LeagueID=00`, { nba: true });
    const g0 = nj.resultSets[0], h = g0.headers;
    const nGames = g0.rowSet.map((r) => ({ date: iso(r[h.indexOf("GAME_DATE")]), nbaGame: r[h.indexOf("Game_ID")], matchup: r[h.indexOf("MATCHUP")], min: r[h.indexOf("MIN")], stats: Object.fromEntries(Object.entries(NBA_KEY).map(([k, K]) => [k, r[h.indexOf(K)]])) }));
    // ESPN's game log is short for many past seasons (Anthony Davis 2017-18: 0 of 75 games). A game NBA.com has and the log
    // lacks is looked up on ESPN's scoreboard of that day and read from its box score.
    const fromBox = [], blank = [];
    {
      const have = new Set(eGames.map((g) => g.date));
      for (const n of nGames) {
        if (have.has(n.date)) continue;
        const m = /^(\w+) (?:vs\.|@) (\w+)$/.exec(n.matchup || ""), pair = m ? [m[1], m[2]] : [];
        const day = await get(`day-${n.date}.json`, `${SITE}/scoreboard?dates=${n.date.replace(/-/g, "")}`, { shrink: (j) => ({ events: (j.events || []).map((e) => ({ id: e.id, teams: (e.competitions?.[0]?.competitors || []).map((c) => c.team?.abbreviation) })) }) });
        const evs = day.events.filter((e) => e.teams.some((t) => pair.includes(ABBR[t] || t)));
        for (const e of evs.length ? evs : day.events) {
          const b = readBox(await game(e.id)).players.find((p) => p.id === String(espnId));
          if (!b) continue;
          if (b.played) { eGames.push({ id: String(e.id), date: n.date, stats: b.stats, src: "box" }); fromBox.push(n.date); break; }
          // listed, with no numbers: the site's copy of that box score, for the stats it keeps (no turnovers, no rebound split)
          const row = (arch.players[String(espnId)] || []).find((r) => r[0] === n.date && r[AC.indexOf("type")] === 2);
          const st = row ? Object.fromEntries(["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta"].map((k) => [k, row[AC.indexOf(k)]])) : {};
          eGames.push({ id: String(e.id), date: n.date, stats: st, src: row ? "site copy" : "none" }); blank.push(n.date); break;
        }
      }
    }
    const eBy = new Map(eGames.map((g) => [g.date, g])), nBy = new Map(nGames.map((g) => [g.date, g]));
    const needSplit = ls.some((l) => l.stat === "oreb" || l.stat === "dreb");
    // ESPN's rebound split, game by game, only when a line asks for it
    const split = new Map();
    if (needSplit) for (const g of eGames) { const b = g.src === "box" ? { stats: g.stats } : readBox(await game(g.id)).players.find((p) => p.id === String(espnId)); if (b) split.set(g.date, b.stats); }
    for (const l of ls) {
      const games = [], unknown = [];
      let sumEspn = 0, sumNba = 0;
      if (l.stat === "gp") {
        sumEspn = eGames.length; sumNba = nGames.length;
        for (const g of eGames) if (!nBy.has(g.date)) games.push({ date: g.date, espnGame: g.id, espn: 1, nba: 0 });
        for (const g of nGames) if (!eBy.has(g.date)) games.push({ date: g.date, nbaGame: g.nbaGame, matchup: g.matchup, espn: 0, nba: 1 });
      } else {
        // null: ESPN has no number for the game (its box score is blank and the site's copy does not keep this stat)
        const eVal = (g) => (g.src === "site copy" || g.src === "none" ? g.stats[l.stat] ?? null : (LOG_HAS.has(l.stat) ? g.stats[l.stat] : split.get(g.date)?.[l.stat]) ?? 0);
        for (const g of eGames) {
          const v = eVal(g), n = nBy.get(g.date);
          if (v == null) { unknown.push({ g, n }); continue; }
          sumEspn += v;
          if (n && v !== n.stats[l.stat]) games.push({ date: g.date, espnGame: g.id, nbaGame: n.nbaGame, matchup: n.matchup, espn: v, nba: n.stats[l.stat], ...(g.src ? { espnFrom: g.src } : {}) });
          if (!n && v) games.push({ date: g.date, espnGame: g.id, espn: v, nba: 0, only: "ESPN" });
        }
        for (const g of nGames) { sumNba += g.stats[l.stat] ?? 0; if (!eBy.has(g.date) && g.stats[l.stat]) games.push({ date: g.date, nbaGame: g.nbaGame, matchup: g.matchup, espn: 0, nba: g.stats[l.stat], only: "NBA.com" }); }
      }
      // the third count
      const lastDay = nGames.reduce((a, g) => (g.date > a ? g.date : a), "");
      for (const g of games) {
        g.daysToLast = Math.round((Date.parse(lastDay) - Date.parse(g.date)) / 864e5);   // days before his last game of that season
        if (!g.espnGame) { Object.assign(g, { verdict: "open", why: "ESPN's game log has no such game" }); continue; }
        const G = await game(g.espnGame), box = readBox(G).players.find((p) => p.id === String(espnId));
        const comp = G.header?.competitions?.[0] || {};
        g.game = (comp.competitors || []).map((c) => `${c.team?.abbreviation} ${c.score}`).join(", ");
        if (l.stat === "gp") {
          const inPlays = (G.plays || []).filter((p) => p.who.includes(String(espnId))).length;
          g.box = box ? { min: box.stats.min ?? null, played: box.played } : null; g.plays = inPlays;
          Object.assign(g, G.plays?.length ? (inPlays ? { verdict: "ESPN twice", why: `he is named in ${inPlays} of ESPN's plays: one house twice, so not settled` } : { verdict: "NBA.com", why: "ESPN's plays never name him" }) : { verdict: "open", why: "ESPN has no plays for this game" });
          continue;
        }
        const mine = box?.played ? box.stats : eBy.get(g.date)?.stats || {};   // his ESPN numbers for the game: the box score, or where that is blank, the game log or the site's copy
        if (box?.played && box.stats[l.stat] != null && box.stats[l.stat] !== g.espn) g.espnBoxNow = box.stats[l.stat];   // ESPN's box score and its game log differ
        const rec = (G.plays || []).length ? periodLines(G).players[String(espnId)]?.game : null;
        const others = ["pts", "fgm", "fga", "fg3m", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov"].filter((k) => k !== l.stat && !(l.stat === "reb" && /reb/.test(k)) && !(/^[od]reb$/.test(l.stat) && k === "reb") && mine[k] != null);
        const rest = rec ? { same: others.filter((k) => rec[k] === mine[k]).length, of: others.length } : null;
        g.plays = rec ? rec[l.stat] : null; g.rest = rest;
        Object.assign(g, verdictOf({ espn: g.espn, nba: g.nba, plays: g.plays, rest }));
        const o = (OUTSIDE?.rows || []).find((x) => String(x.espnId) === String(espnId) && x.date === g.date);
        if (o && o.stats?.[l.stat] != null) {
          if (o.pts != null && mine.pts != null && o.pts !== mine.pts) outsideOdd.push(`${name} ${g.date}: the outside line has ${o.pts} points, ESPN's ${mine.pts}; not used`);
          else Object.assign(g, withOutside(g, o.stats[l.stat], OUTSIDE.by));
        }
      }
      // Games ESPN has no number for: its plays are counted and laid against NBA.com's number.
      let noBox = null;
      if (unknown.length) {
        noBox = { games: unknown.length, playsAgree: 0, differ: [] };
        for (const { g, n } of unknown) {
          const G = await game(g.id), rec = (G.plays || []).length ? periodLines(G).players[String(espnId)]?.game : null;
          if (rec && n && rec[l.stat] === n.stats[l.stat]) noBox.playsAgree++; else noBox.differ.push({ date: g.date, espnGame: g.id, plays: rec ? rec[l.stat] : null, nba: n ? n.stats[l.stat] : null });
        }
      }
      const row = { ...l, sumEspn: unknown.length ? null : sumEspn, sumNba, ...(fromBox.length ? { espnFromBox: fromBox.length } : {}), ...(blank.length ? { espnBoxBlank: blank.length } : {}), ...(noBox ? { noBox } : {}), games };
      Object.assign(row, lineVerdict(row, games));
      if (sumNba !== l.nba) row.nbaLogSum = `NBA.com's game log adds up to ${sumNba}, its season line says ${l.nba}`;
      out.push(row);
      console.log(`${name} ${season} ${l.stat}: ESPN ${l.espn} (games ${row.sumEspn ?? "?"}${blank.length ? `, ${blank.length} box scores blank` : ""}), NBA.com ${l.nba} (games ${sumNba}) -> ${row.verdict}${row.right != null ? ` ${row.right}` : ""}: ${row.why}${games.length ? ` | ${games.slice(0, 4).map((g) => `${g.date} ESPN ${g.espn}, NBA.com ${g.nba}, plays ${g.plays ?? "-"}`).join("; ")}${games.length > 4 ? `; and ${games.length - 4} more` : ""}` : ""}`);
    }
  }
  for (const r of out) for (const g of r.games) { delete g.matchup; if (g.rest && g.rest.same === g.rest.of) delete g.rest; }
  // a rebound split follows the total
  for (let i = 0; i < out.length; i++) out[i] = splitFollows(out[i], out.find((r) => r.espnId === out[i].espnId && r.season === out[i].season && r.stat === "reb"));
  if (outsideOdd.length) console.log(`outside lines not used:\n  ${outsideOdd.join("\n  ")}`);
  const tally = {}; for (const r of out) tally[r.verdict] = (tally[r.verdict] || 0) + 1;
  console.log(`\n${out.length} lines: ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(", ")} | requests: ESPN ${count.espn}, stats.nba.com ${count.nba}`);
  if (outAt >= 0) fs.writeFileSync(args[outAt + 1], JSON.stringify({ asOf: new Date().toISOString().slice(0, 10), source: "tools/season-line-check.mjs: ESPN's and NBA.com's game logs, ESPN's box scores, and a recount from ESPN's play-by-play", verdicts: "NBA.com = settled for NBA.com's number (ESPN's own plays, ESPN's own games or an outside box score give it; `right` is the number); ESPN = settled for ESPN's by an outside box score; ESPN twice = ESPN's box and plays agree with each other, NBA.com differs: not settled, needs an outside box score; open = not settled",
    ...(OUTSIDE ? { outside: OUTSIDE.by } : {}), tally, lines: out }, null, 1) + "\n");
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
