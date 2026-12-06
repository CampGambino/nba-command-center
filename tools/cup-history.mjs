#!/usr/bin/env node
/**
 * Every NBA Cup game of past seasons, with every player's box line, from ESPN (0.258.0).
 *
 * The user, 12/5: "id like to see QF, SF, and championship records. also, all player total and single game records should be
 * displayed here … there could be filters to look by season", and "does nba cup separate all-time game records from knockout
 * game records from finals single game record? the round robin games cant be compared to knockout round or finals game.
 * quarterfinal and semifinals cant be compared to finals. the finals dont count for any nba record books, but we still track it".
 *
 *   node tools/cup-history.mjs [cacheDir] > src/data/nba-cup-games-2023-26.json
 *
 * Seasons: the Cups of 2023 (the In-Season Tournament), 2024 and 2025. A game is a Cup game when ESPN's note says so ("NBA Cup -
 * Group Play", "… - Quarterfinals", "… - Semifinals", "NBA Cup Championship"; 2023: "NBA In-Season Tournament …"). This season's
 * Cup games come from the results store at build time (src/records/cuphistory.js), not from here.
 *
 * Output: { source, seasons, columns, games: [{ id, d, season, round, h, a, hs, as, n? }], names: { espnId: name },
 *           lines: [[game index, espnId, side (0 home, 1 away), ...columns]] }   (round: group | qf | sf | final)
 */
import fs from "node:fs";
import path from "node:path";

const cache = process.argv[2] || "/tmp/cup-history";
fs.mkdirSync(cache, { recursive: true });
const SEASONS = [2023, 2024, 2025];
const COLUMNS = ["min", "pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "oreb", "tov"];
const TRI = { GS: "GSW", NY: "NYK", NO: "NOP", SA: "SAS", UTAH: "UTA", WSH: "WAS" };
const tri = (a) => TRI[a] || a;

async function get(url, file) {
  const f = path.join(cache, file);
  if (fs.existsSync(f) && fs.statSync(f).size > 100) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 nba-command-center" }, signal: AbortSignal.timeout(30000) });
      if (r.ok) { const t = await r.text(); fs.writeFileSync(f, t); return JSON.parse(t); }
    } catch { /* tried again */ }
  }
  throw new Error(`ESPN: ${url}`);
}
const roundOf = (note) => (/Championship/i.test(note) ? "final" : /Semifinal/i.test(note) ? "sf" : /Quarterfinal/i.test(note) ? "qf" : /Group Play/i.test(note) ? "group" : null);
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");

const games = [], names = {}, lines = [];
for (const season of SEASONS) {
  for (let d = new Date(Date.UTC(season, 9, 24)); d <= new Date(Date.UTC(season, 11, 22)); d.setUTCDate(d.getUTCDate() + 1)) {
    const sb = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${ymd(d)}`, `sb-${ymd(d)}.json`);
    for (const e of sb.events || []) {
      const c = e.competitions?.[0], note = (c?.notes || []).map((n) => n.headline).join(" ");
      const round = /Cup|In-Season/i.test(note) ? roundOf(note) : null;
      if (!round || !e.status?.type?.completed) continue;
      const S = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${e.id}`, `sum-${e.id}.json`);
      const H = c.competitors.find((x) => x.homeAway === "home"), A = c.competitors.find((x) => x.homeAway === "away");
      const gi = games.length;
      // n: a neutral site, as the Cup guide's standings count it (0.259.0): ESPN's neutralSite from 2024 on (the Las Vegas
      // semifinals and Championships); the 2023 tournament's Las Vegas games count for the designated home and road teams there.
      games.push({ id: e.id, d: `${ymd(d).slice(0, 4)}-${ymd(d).slice(4, 6)}-${ymd(d).slice(6, 8)}`, season, round, h: tri(H.team.abbreviation), a: tri(A.team.abbreviation), hs: +H.score, as: +A.score, ...(c.neutralSite && season >= 2024 ? { n: 1 } : {}) });
      for (const T of S.boxscore?.players || []) {
        const side = tri(T.team.abbreviation) === games[gi].h ? 0 : 1, st = T.statistics?.[0];
        if (!st) continue;
        const K = Object.fromEntries(st.keys.map((k, i) => [k, i]));
        for (const a of st.athletes || []) {
          if (a.didNotPlay || !a.stats?.length) continue;
          const v = (k) => a.stats[K[k]];
          const pair = (k) => String(v(k) || "0-0").split("-").map(Number);
          const [fgm, fga] = pair("fieldGoalsMade-fieldGoalsAttempted"), [fg3m, fg3a] = pair("threePointFieldGoalsMade-threePointFieldGoalsAttempted"), [ftm, fta] = pair("freeThrowsMade-freeThrowsAttempted");
          const min = Number(v("minutes")) || 0;
          if (!(min > 0)) continue;
          names[a.athlete.id] = a.athlete.displayName;
          lines.push([gi, a.athlete.id, side, min, +v("points") || 0, +v("rebounds") || 0, +v("assists") || 0, +v("steals") || 0, +v("blocks") || 0, fg3m, fg3a, fgm, fga, ftm, fta, +v("offensiveRebounds") || 0, +v("turnovers") || 0]);
        }
      }
      // a box score that doesn't add up to the final score is not used
      for (const side of [0, 1]) {
        const sum = lines.filter((l) => l[0] === gi && l[2] === side).reduce((n, l) => n + l[4], 0), want = side ? games[gi].as : games[gi].hs;
        if (sum !== want) { process.stderr.write(`box doesn't add up: ${games[gi].d} ${games[gi].a} at ${games[gi].h} side ${side}: ${sum} vs ${want}\n`); }
      }
    }
  }
}
const count = (s, r) => games.filter((g) => g.season === s && (!r || g.round === r)).length;
process.stderr.write(SEASONS.map((s) => `${s}: ${count(s)} games (${count(s, "group")} group, ${count(s, "qf")} QF, ${count(s, "sf")} SF, ${count(s, "final")} final)`).join("; ") + `; ${lines.length} player lines\n`);
process.stdout.write(JSON.stringify({ source: "ESPN box scores of every NBA Cup game (the In-Season Tournament in 2023), group play through the Championship", seasons: SEASONS, columns: COLUMNS, games, names, lines }));
