#!/usr/bin/env node
/**
 * The largest deficit each game's winner overcame, from ESPN's plays (0.308.0).
 *
 *   node tools/postseason/comeback-check.mjs <pull dir> [<pull dir> …] [--floor 20] > src/data/boxchecks/playoff-comebacks-2026-12-09.json
 *
 * A pull dir is what tools/postseason/pull-espn.mjs --plays writes (games.json and raw/gameplays-<id>.json). The rule is
 * the Finals tab's (build-finals-facts.mjs): each team's score is taken as the most it has reached, so a play logged
 * out of order cannot widen a gap, and a game's plays are used only when they end on the box score's final.
 * Keeps one row a game whose winner was down --floor or more (default 20), and the counts of games read and usable.
 * build-playoffs-facts.py lays the Playoff Guide's p. 131 against it. The raw plays stay out of the repo.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const fi = args.indexOf("--floor");
const floor = fi >= 0 ? Number(args[fi + 1]) : 20;
const dirs = args.filter((a, i) => !a.startsWith("--") && (fi < 0 || i !== fi + 1));
if (!dirs.length) { console.error("usage: comeback-check.mjs <pull dir> [<pull dir> …] [--floor N]"); process.exit(2); }
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

const pulls = [], rows = [];
for (const dir of dirs) {
  const games = J(path.join(dir, "games.json")).games;
  let read = 0, usable = 0;
  const notUsable = [];
  for (const g of games) {
    const f = path.join(dir, "raw", `gameplays-${g.id}.json`);
    if (!fs.existsSync(f)) { notUsable.push(`${g.date} ${g.away.abbr} @ ${g.home.abbr}: no plays`); continue; }
    read++;
    const pts = (J(f).plays || []).filter((p) => p.home != null && p.away != null).map((p) => [Number(p.away), Number(p.home)]);
    const end = pts.at(-1), fits = !!end && end[0] === g.away.score && end[1] === g.home.score;
    const homeWon = g.home.score > g.away.score;
    let ma = 0, mh = 0, down = 0;
    for (const [a, h] of pts) { ma = Math.max(ma, a); mh = Math.max(mh, h); down = Math.max(down, homeWon ? ma - mh : mh - ma); }
    if (!fits) { notUsable.push(`${g.date} ${g.away.abbr} @ ${g.home.abbr}: plays end ${end ? end.join("-") : "nowhere"}, final ${g.away.score}-${g.home.score}; the winner is down ${down} at most in the plays there are`); continue; }
    usable++;
    if (down >= floor) rows.push({ date: g.date, type: g.type, winner: (homeWon ? g.home : g.away).name, loser: (homeWon ? g.away : g.home).name,
      score: homeWon ? `${g.home.score}-${g.away.score}` : `${g.away.score}-${g.home.score}`, site: homeWon ? "home" : "away", down, notes: (g.notes || []).join("; ") });
  }
  const days = games.map((g) => g.date).sort();
  pulls.push({ from: days[0], to: days.at(-1), games: games.length, withPlays: read, usable, notUsable });
}
rows.sort((a, b) => b.down - a.down || a.date.localeCompare(b.date));
process.stdout.write(JSON.stringify({
  _about: "The largest deficit a game's winner overcame, from ESPN's play-by-play (tools/postseason/comeback-check.mjs): one row a game whose winner was down " +
    `${floor} or more, among the postseason games of the days pulled. Each team's score is taken as the most it has reached; a game counts only when its plays end on the final score.`,
  floor, pulls, rows }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
