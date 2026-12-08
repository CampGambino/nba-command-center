#!/usr/bin/env node
/**
 * The Play-In Tournament through the 2026 Play-In: every table of the NBA's Play-In guide, counted from the games (0.277.0).
 *
 *   node tools/postseason/build-playin.mjs <pull dir 2020-2025> <pull dir 2026> [--out src/data/nba-playin.json]
 *   (both pulled once with: node tools/postseason/pull-espn.mjs <dir> --dates … --plays; the pulls stay off the repo)
 *
 * The guide (src/data/nba-playin-guide-2026.json, read by parse-playin.py) is printed through the 2025 Play-In.
 * Nothing here is copied from it: every table is counted from ESPN's 37 play-in games, and then
 *   1. the count through 2025 is laid against the guide, table by table and row by row;
 *   2. the count through 2026 is laid against the NBA Guide 2026-27, which was printed after the 2026 Play-In
 *      (its Play-In record book, 128 records, and its Play-In career leaders, 18 lists);
 *   3. every difference is printed and kept in the file (`checks`), with what is known about it.
 * A player's game line is ESPN's box score where it has one (but for the rows in NBA_BOX, where the NBA's own box score
 * says otherwise), and is built from the play-by-play (pbp-lines.mjs)
 * for the six games of 2021, which ESPN lists without statistics. Halves and quarters always come from the plays.
 *
 * A line this tool cannot read stops the run.
 */
import fs from "node:fs";
import { periodLines, sumLines } from "./pbp-lines.mjs";
import { teamFromText, TEAMS } from "../../src/teams.js";
import { playinTables, pct3 } from "../../src/records/playin.js";

const args = process.argv.slice(2), flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const [histDir, newDir] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
const ROOT = new URL("../../", import.meta.url).pathname, read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const outPath = flag("--out"), VERBOSE = args.includes("--verbose");
if (!histDir || !newDir) { console.error("usage: build-playin.mjs <pull dir 2020-2025> <pull dir 2026> [--out file]"); process.exit(1); }
const stop = (m) => { console.error("STOP: " + m); process.exit(1); };

const guide = read(ROOT + "src/data/nba-playin-guide-2026.json");
const nbaBook = read(ROOT + "src/data/nba-record-book-2026-27.json").filter((r) => r.book === "Play-In");
const nbaCareers = read(ROOT + "src/data/nba-postseason-careers-2026-27.json").careers.playIn;
const history = read(ROOT + "src/data/nba-results-history.json").games;

// ---------------------------------------------------------------- names
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
/** A name as a guide prints it -> as ESPN has it. Each is a different spelling of one man, not a correction. */
const SAME_MAN = { herbjones: "herbertjones", nicolasclaxton: "nicclaxton", cjmccullum: "cjmccollum" };
const who = (name) => { const f = fold(name).replace(/(jr|sr|ii|iii|iv)$/, ""); return SAME_MAN[f] || f; };
const tri = (name) => teamFromText(String(name).replace(/^LA Lakers$/, "L.A. Lakers")) || stop(`no team for ${JSON.stringify(name)}`);
const city = (t) => (t === "LAL" ? "L.A. Lakers" : t === "LAC" ? "LA Clippers" : TEAMS[t].city);
const MONTHS = { jan: 1, feb: 2, mar: 3, march: 3, apr: 4, april: 4, aprl: 4, may: 5, jun: 6, june: 6, aug: 8, sep: 9, sept: 9, oct: 10 };
const iso = (s) => { const m = /^([A-Za-z]+)\.?,? (\d{1,2}), (\d{4})$/.exec(String(s).trim()); return m && MONTHS[m[1].toLowerCase()] ? `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };

// ---------------------------------------------------------------- the games
const STATS = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl", "blk", "tov", "pf"];
const plays = { boxed: 0, built: 0, lines: 0, differ: Object.fromEntries(STATS.map((k) => [k, 0])), examples: [], lineupBad: [], notes: [], minutesOff: { worst: 0, who: null } };
function load(dir) {
  return read(`${dir}/games.json`).games.filter((g) => g.type === "play-in").map((g) => {
    const L = periodLines(read(`${dir}/raw/gameplays-${g.id}.json`));
    const note = g.notes.join(" | ");
    const kind = /7th Place vs 8th Place/i.test(note) ? "7-8" : /9th Place vs 10th Place/i.test(note) ? "9-10" : /8th Seed Game/i.test(note) ? "8-seed" : /PLAY-IN - GAME 1/i.test(note) ? "2020" : stop(`${g.id}: no kind in ${note}`);
    const conf = /east/i.test(note) ? "East" : /west/i.test(note) ? "West" : stop(`${g.id}: no conference in ${note}`);
    const T = { away: tri(g.away.name), home: tri(g.home.name) };
    const boxed = g.players.filter((p) => p.played && p.pts != null);
    if (!L.lineupOk) plays.lineupBad.push(`${g.date} ${T.away}@${T.home}`);
    for (const n of L.notes) plays.notes.push(`${g.date} ${T.away}@${T.home}: ${n}`);
    let players;
    if (boxed.length) {
      plays.boxed++;
      players = boxed.map((p) => {
        const l = L.players[p.id]?.game; plays.lines++;
        if (!l) stop(`${g.id}: ${p.name} is in the box score and not in the plays`);
        for (const k of STATS) if (l[k] !== p[k]) { plays.differ[k]++; plays.examples.push(`${g.date} ${p.name}: ${k} ${p[k]} in the box score, ${l[k]} from the plays`); }
        if (Math.abs(l.sec / 60 - p.min) > plays.minutesOff.worst) plays.minutesOff = { worst: +Math.abs(l.sec / 60 - p.min).toFixed(2), who: `${g.date} ${p.name}: ${p.min} in the box score, ${(l.sec / 60).toFixed(2)} from the plays` };
        return { id: p.id, name: p.name, side: p.side, src: "box", min: p.min, sec: l.sec, ...Object.fromEntries(STATS.map((k) => [k, p[k]])), per: L.players[p.id].per };
      });
    } else {
      plays.built++;
      if (!L.lineupOk) stop(`${g.id}: no box score and the plays do not keep five on the floor: minutes cannot be had`);
      players = Object.values(L.players).filter((pl) => pl.side && pl.game.sec > 0).map((pl) => ({ id: pl.id, name: pl.name, side: pl.side, src: "plays", min: Math.round(pl.game.sec / 60), sec: pl.game.sec, ...Object.fromEntries(STATS.map((k) => [k, pl.game[k]])), per: pl.per }));
    }
    const teams = {};
    for (const side of ["away", "home"]) {
      const tt = g.teamTotals?.[g[side].abbr] || {}, two = (k) => String(tt[k] || "").split("-").map(Number), only = L.teams[side].teamOnly, sum = L.teams[side].game;
      const onlyAll = Object.values(only).reduce((a, x) => ({ tov: a.tov + x.tov, fga: a.fga + x.fga, fg3a: a.fg3a + x.fg3a }), { tov: 0, fga: 0, fg3a: 0 });
      const mine = players.filter((p) => p.side === side), add = (k) => mine.reduce((a, p) => a + p[k], 0);
      const game = tt.totalRebounds != null
        ? { pts: g[side].score, fgm: two("fieldGoalsMade-fieldGoalsAttempted")[0], fga: two("fieldGoalsMade-fieldGoalsAttempted")[1], fg3m: two("threePointFieldGoalsMade-threePointFieldGoalsAttempted")[0], fg3a: two("threePointFieldGoalsMade-threePointFieldGoalsAttempted")[1],
            ftm: two("freeThrowsMade-freeThrowsAttempted")[0], fta: two("freeThrowsMade-freeThrowsAttempted")[1], reb: +tt.totalRebounds, oreb: +tt.offensiveRebounds, dreb: +tt.defensiveRebounds, ast: +tt.assists, stl: +tt.steals, blk: +tt.blocks,
            tov: +tt.turnovers, teamTov: +tt.teamTurnovers, totTov: +tt.totalTurnovers, pf: +tt.fouls, src: "box" }
        : { pts: g[side].score, ...Object.fromEntries(["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"].map((k) => [k, add(k)])), teamTov: onlyAll.tov, totTov: add("tov") + onlyAll.tov, src: "plays" };
      if (game.src === "plays" && add("pts") !== g[side].score) stop(`${g.id} ${T[side]}: the plays add up to ${add("pts")} points, the score is ${g[side].score}`);
      const per = {};
      for (const q of L.periods) {
        const l = L.teams[side].per[q] || {}, o = only[q] || { tov: 0, fga: 0, fg3a: 0 };
        per[q] = { ...Object.fromEntries(["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"].map((k) => [k, l[k] || 0])), pts: g[side].q[q - 1], playsPts: l.pts || 0, teamTov: o.tov, totTov: (l.tov || 0) + o.tov };
        per[q].heaves = o.fga;   // a missed end-of-period heave (2025-26 on) is in no player's line, and the guides' team records do not count it either
      }
      teams[side] = { game, per, sum };
    }
    return { id: g.id, date: g.date, year: +g.date.slice(0, 4), conf, kind, neutral: !!g.neutral || kind === "2020", ot: g.periods - 4, away: T.away, home: T.home, awayPts: g.away.score, homePts: g.home.score,
             q: { away: g.away.q, home: g.home.q }, players: players.map((p) => ({ ...p, key: who(p.name), team: T[p.side], opp: T[p.side === "away" ? "home" : "away"] })), teams, heaves: L.heaves };
  });
}
const games = [...load(histDir), ...load(newDir)].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
// seeds: the home team is the higher seed; the 8-seed game is the loser of 7 against 8 at home to the winner of 9 against 10
for (const g of games) {
  if (g.kind === "7-8") [g.homeSeed, g.awaySeed] = [7, 8];
  if (g.kind === "9-10") [g.homeSeed, g.awaySeed] = [9, 10];
  if (g.kind === "2020") [g.homeSeed, g.awaySeed] = [8, 9];
}
for (const g of games.filter((x) => x.kind === "8-seed")) {
  const a = games.find((x) => x.year === g.year && x.conf === g.conf && x.kind === "7-8"), b = games.find((x) => x.year === g.year && x.conf === g.conf && x.kind === "9-10");
  if (!a || !b) stop(`${g.date}: an 8-seed game with no 7-8 or 9-10 game before it`);
  const loser = a.homePts > a.awayPts ? ["away", a.away] : ["home", a.home], winner = b.homePts > b.awayPts ? ["home", b.home] : ["away", b.away];
  if (g.home !== loser[1] || g.away !== winner[1]) stop(`${g.date}: ${g.away} at ${g.home} is not the loser of 7-8 (${loser[1]}) at home to the winner of 9-10 (${winner[1]})`);
  g.homeSeed = a[`${loser[0]}Seed`]; g.awaySeed = b[`${winner[0]}Seed`];
}
/**
 * Where the NBA's own box score differs from ESPN's, the NBA's number is used (the guides are counted from the NBA's).
 * Each row was read off NBA.com's box score. The run stops if ESPN no longer has the number written here.
 */
const NBA_BOX = [
  { date: "2024-04-17", team: "ATL", player: "Dejounte Murray", stat: "ast", espn: 6, nba: 7, source: "NBA.com's box score, the user's screenshot of 12/7/26" },
  { date: "2024-04-17", team: "ATL", player: "Clint Capela", stat: "ast", espn: 4, nba: 3, source: "NBA.com's box score, the user's screenshot of 12/7/26" },
];
const corrections = NBA_BOX.map((c) => {
  const g = games.find((x) => x.date === c.date && (x.away === c.team || x.home === c.team)) || stop(`NBA_BOX: no game for ${c.team} on ${c.date}`);
  const p = g.players.find((x) => x.team === c.team && x.key === who(c.player)) || stop(`NBA_BOX: ${c.player} is not in ${g.away} at ${g.home}, ${c.date}`);
  if (p[c.stat] !== c.espn) stop(`NBA_BOX: ESPN now has ${p[c.stat]} ${c.stat} for ${c.player} on ${c.date}, not ${c.espn}; look again`);
  p[c.stat] = c.nba;
  return { date: c.date, game: `${g.away} at ${g.home}`, player: p.name, team: c.team, stat: c.stat, espn: c.espn, nba: c.nba, source: c.source };
});
const upTo = (year) => games.filter((g) => g.year <= year);
const slim = (g) => ({ date: g.date, year: g.year, conf: g.conf, kind: g.kind, away: g.away, home: g.home, awayPts: g.awayPts, homePts: g.homePts, awaySeed: g.awaySeed, homeSeed: g.homeSeed, ot: g.ot, neutral: g.neutral, q: g.q });

// ---------------------------------------------------------------- what a record is counted over
const TEAM_TOV = "totTov";   // a team's turnovers in the guides include the ones charged to the team itself (a shot-clock violation), found by matching: 24 for Minnesota on 4/11/2023 is its players' 20 and 4 more
function units(list) {
  const U = { player: { game: [], half: [], quarter: [] }, team: { game: [], half: [], quarter: [] }, both: { game: [] }, lead: { 1: [], 2: [], 3: [] }, margin: [], comeback: { 1: [], 2: [], 3: [] } };
  for (const g of list) {
    for (const side of ["away", "home"]) {
      const o = side === "away" ? "home" : "away", base = { date: g.date, team: g[side], opp: g[o], where: side === "home" ? "home" : "road", ot: g.ot };
      for (const p of g.players.filter((x) => x.side === side)) {
        U.player.game.push({ ...base, name: p.name, who: p.key, line: p });
        for (const h of [1, 2]) U.player.half.push({ ...base, name: p.name, who: p.key, period: h, line: sumLines(p.per, h === 1 ? [1, 2] : [3, 4]) });
        for (const q of [1, 2, 3, 4]) if (p.per[q]) U.player.quarter.push({ ...base, name: p.name, who: p.key, period: q, line: p.per[q] });
      }
      const T = g.teams[side], addT = (qs) => { const out = {}; for (const q of qs) for (const [k, v] of Object.entries(T.per[q] || {})) out[k] = (out[k] || 0) + v; return out; };
      U.team.game.push({ ...base, line: T.game });
      for (const h of [1, 2]) U.team.half.push({ ...base, period: h, line: addT(h === 1 ? [1, 2] : [3, 4]) });
      for (const q of [1, 2, 3, 4]) U.team.quarter.push({ ...base, period: q, line: addT([q]) });
    }
    const A = g.teams.away.game, H = g.teams.home.game, bothLine = Object.fromEntries(Object.keys(A).filter((k) => k !== "src").map((k) => [k, A[k] + H[k]]));
    U.both.game.push({ date: g.date, team: g.home, opp: g.away, where: "home", ot: g.ot, both: true, line: bothLine, parts: { [g.away]: A, [g.home]: H } });
    const hw = g.homePts > g.awayPts, W = hw ? "home" : "away", Lz = hw ? "away" : "home", cum = (side, n) => g.q[side].slice(0, n).reduce((a, b) => a + b, 0);
    for (const n of [1, 2, 3]) {
      const a = cum("away", n), h = cum("home", n);
      if (a !== h) { const lead = a > h ? "away" : "home", o = lead === "away" ? "home" : "away"; U.lead[n].push({ date: g.date, team: g[lead], opp: g[o], where: lead === "home" ? "home" : "road", ot: g.ot, line: { v: Math.abs(a - h) }, led: `${Math.max(a, h)}-${Math.min(a, h)}`, end: `${lead === W ? "won" : "lost"} ${g[`${lead}Pts`]}-${g[`${o}Pts`]}` }); }
      const w = cum(W, n), l = cum(Lz, n);
      if (w < l) U.comeback[n].push({ date: g.date, team: g[W], opp: g[Lz], where: W === "home" ? "home" : "road", ot: g.ot, line: { v: l - w }, trailed: `${w}-${l}`, won: `${g[`${W}Pts`]}-${g[`${Lz}Pts`]}` });
    }
    U.margin.push({ date: g.date, team: g[W], opp: g[Lz], where: W === "home" ? "home" : "road", ot: g.ot, line: { v: Math.abs(g.homePts - g.awayPts) }, score: `${g[`${W}Pts`]}-${g[`${Lz}Pts`]}` });
  }
  return U;
}

/** What a record's title asks for. */
function specOf(title, side) {
  const t = title.toLowerCase().replace(/-/g, " ");
  const high = /^(most|highest|largest)/.test(t);
  if (/^largest lead at end of first quarter/.test(t)) return { pick: (U) => U.lead[1], value: (u) => u.line.v, high: true };
  if (/^largest lead at halftime/.test(t)) return { pick: (U) => U.lead[2], value: (u) => u.line.v, high: true };
  if (/^largest lead at end of third quarter/.test(t)) return { pick: (U) => U.lead[3], value: (u) => u.line.v, high: true };
  if (/^largest margin of victory/.test(t)) return { pick: (U) => U.margin, value: (u) => u.line.v, high: true };
  const cb = /^largest deficit at (end of first quarter|halftime|end of third quarter) overcome/.exec(t);
  if (cb) { const n = { "end of first quarter": 1, halftime: 2, "end of third quarter": 3 }[cb[1]]; return { pick: (U) => U.comeback[n], value: (u) => u.line.v, high: true }; }
  const scope = /quarter/.test(t) ? "quarter" : /\bhalf\b/.test(t) ? "half" : /\bgame\b/.test(t) ? "game" : null;
  if (!scope) return null;
  const both = /both teams/.test(t), pick = (U) => (both ? U.both.game : U[side][scope]);
  const min = /\(min\. (\d+) ([a-z0-9]+)/.exec(t), fam = /three point/.test(t) ? "fg3" : /field goal/.test(t) ? "fg" : /free throw/.test(t) ? "ft" : null;
  if (fam) {
    const m = `${fam}m`, a = `${fam}a`;
    if (/percentage/.test(t)) {
      const need = min ? { n: +min[1], of: /m$|made/.test(min[2]) ? m : a } : null;
      return { pick, high, pct: [m, a], value: (u) => (u.line[a] > 0 && (!need || u.line[need.of] >= need.n) ? u.line[m] / u.line[a] : null) };
    }
    if (/no misses/.test(t)) return { pick, high, value: (u) => (u.line[a] > 0 && u.line[m] === u.line[a] ? u.line[m] : null) };
    if (/none made/.test(t)) return { pick, high, value: (u) => (u.line[a] > 0 && u.line[m] === 0 ? u.line[a] : null) };
    const k = /attempts/.test(t) ? a : m;
    return { pick, high, value: (u) => u.line[k] ?? null };
  }
  const k = /offensive rebounds/.test(t) ? "oreb" : /defensive rebounds/.test(t) ? "dreb" : /rebounds/.test(t) ? "reb" : /assists/.test(t) ? "ast" : /steals/.test(t) ? "stl" : /blocked shots/.test(t) ? "blk"
    : /turnovers/.test(t) ? (side === "team" ? TEAM_TOV : "tov") : /personal fouls/.test(t) ? "pf" : /minutes/.test(t) ? "min" : /points/.test(t) ? "pts" : null;
  return k ? { pick, high, value: (u) => u.line[k] ?? null } : null;
}

/** A holder as printed -> who, where, when. */
const P_HOLD = /^(?<name>[^,]+), (?<team>[A-Z][\w. ]*?) (?<wh>vs[.,]|at) (?<opp>[A-Z][\w. ]*?)(?<comma>,?) (?<date>[A-Z][a-z]+\.?,? \d{1,2}, \d{4})(?<rest>.*)$/;
const T_HOLD = /^(?<team>[A-Z][\w. ]*?)(?: \((?<tp>\d+)\))? (?<wh>vs[.,]|at) (?<opp>[A-Z][\w. ]*?)(?: \((?<op>\d+)\))?(?<comma>,?) (?<date>[A-Z][a-z]+\.?,? \d{1,2}, \d{4})(?<rest>.*)$/;
function holderOf(text, side) {
  const m = (side === "player" ? P_HOLD : T_HOLD).exec(text.trim());
  if (!m) return null;
  const h = { name: m.groups.name || null, who: m.groups.name ? who(m.groups.name) : null, team: tri(m.groups.team), opp: tri(m.groups.opp), where: m.groups.wh === "at" ? "road" : "home", date: iso(m.groups.date), tp: m.groups.tp ? +m.groups.tp : null, op: m.groups.op ? +m.groups.op : null };
  if (!h.date) return null;
  // small slips of the print that change no fact: kept, not corrected
  h.odd = [m.groups.wh === "vs," ? 'a comma for the full stop in "vs."' : null, !m.groups.comma ? "no comma before the date" : null, /^[A-Za-z]+,/.test(m.groups.date) ? "a comma after the month" : null,
           m.groups.name && /^[A-Z] [a-z]/.test(m.groups.name) ? "a space inside the first name" : null].filter(Boolean);
  for (const tok of [...m.groups.rest.matchAll(/\(([^)]*)\)/g)].map((x) => x[1].trim())) {
    let x;
    if ((x = /^(\d)?OT$/.exec(tok))) h.ot = x[1] ? +x[1] : 1;
    else if ((x = /^(\d+)\/(\d+)$/.exec(tok))) h.frac = [+x[1], +x[2]];
    else if ((x = /^(\d) ?(st|nd|rd|th)$/.exec(tok))) h.period = +x[1];
    else if ((x = /^(\d+)-(\d+)$/.exec(tok))) h.score = tok;
    else if ((x = /^trailed (\d+-\d+); won (\d+-\d+)$/.exec(tok))) { h.trailed = x[1]; h.won = x[2]; }
    else if ((x = /^led (\d+-\d+); (won|lost) (\d+-\d+)$/.exec(tok))) { h.led = x[1]; h.end = `${x[2]} ${x[3]}`; }
    else return null;
  }
  if (m.groups.rest.replace(/\([^)]*\)/g, "").trim()) return null;
  return h;
}
const keyOf = (u) => (u.both ? `${u.date}|${[u.team, u.opp].sort().join("+")}|both` : `${u.date}|${u.team}|${u.who || ""}|${u.period || ""}`);
const show = (u, v) => `${u.name ? u.name + ", " : ""}${city(u.team)} ${u.where === "home" ? "vs." : "at"} ${city(u.opp)}, ${u.date}${u.period ? ` (period ${u.period})` : ""}${v != null ? `: ${v}` : ""}`;

/**
 * One record book against the games. For every record: each printed holder must have the printed value, and
 * everyone better than the list's last printed value must be printed. Ties at the last value may be cut by the
 * book; they are counted apart (`cut`), not called a difference.
 */
function checkBook(book, list, label) {
  const U = units(list), out = [];
  for (const r of book) {
    const spec = specOf(r.title, r.side), res = { side: r.side, title: r.title, printed: r.entries.length, diffs: [], odd: [], cut: 0 };
    out.push(res);
    if (!spec) stop(`${label}: no way to count ${JSON.stringify(r.title)}`);
    const fmt = (v) => (spec.pct ? (Math.round(v * 1000) / 1000).toFixed(3).replace(/^0/, "") : String(v));
    const num = (v) => (spec.pct ? Math.round(v * 1000) / 1000 : v);
    const cands = spec.pick(U).map((u) => ({ u, v: spec.value(u) })).filter((x) => x.v != null);
    const byKey = new Map(cands.map((x) => [keyOf(x.u), x]));
    const printedNums = [], seen = new Set();
    for (const e of r.entries) {
      if (/^by many$/i.test(e.holder.trim())) {
        const n = cands.filter((x) => fmt(x.v) === fmt(+e.value)).length;
        res.many = n; printedNums.push(+e.value);
        if (n < 2) res.diffs.push(`printed "${e.value} by many"; ${n} counted at ${e.value}`);
        for (const x of cands) if (fmt(x.v) === fmt(+e.value)) seen.add(keyOf(x.u));
        continue;
      }
      const h = holderOf(e.holder, r.side);
      if (!h) stop(`${label}: ${r.title}: holder not read: ${JSON.stringify(e.holder)}`);
      for (const o of h.odd) res.odd.push(`${e.holder}: ${o}`);
      printedNums.push(+e.value);
      h.both = /both teams/i.test(r.title);
      let c = byKey.get(keyOf(h));
      if (!c && !h.period && /quarter|\bhalf\b/i.test(r.title) && !/end of|halftime/i.test(r.title)) {
        // the quarter or half is not printed: if one period of his has the printed value, that is the one meant
        const fits = cands.filter((x) => x.u.date === h.date && x.u.team === h.team && (x.u.who || "") === (h.who || "") && fmt(x.v) === fmt(+e.value));
        if (fits.length === 1) { c = fits[0]; res.odd.push(`${e.holder}: the ${/quarter/i.test(r.title) ? "quarter" : "half"} is not printed (it was the ${["", "1st", "2nd", "3rd", "4th"][c.u.period]})`); }
      }
      const game = list.find((g) => g.date === h.date && (g.away === h.team || g.home === h.team));
      if (!game) { res.diffs.push(`printed ${e.value}—${e.holder}: no such game (${h.team} on ${h.date})`); continue; }
      const sideOf = game.home === h.team ? "home" : "road", oppOf = game.home === h.team ? game.away : game.home;
      if (oppOf !== h.opp) res.diffs.push(`printed ${e.holder}: the opponent that day was ${city(oppOf)}`);
      else if (sideOf !== h.where) res.diffs.push(`printed ${e.holder}: ${city(h.team)} was ${sideOf === "home" ? "at home (vs.)" : "on the road (at)"}`);
      if (h.ot != null && !game.ot) res.diffs.push(`printed ${e.holder}: the game had no overtime`);
      if (!c) { res.diffs.push(`printed ${e.value}—${e.holder}: counted nothing that qualifies for him there`); continue; }
      seen.add(keyOf(c.u));
      if (fmt(c.v) !== fmt(+e.value)) res.diffs.push(`printed ${e.value}—${e.holder}: counted ${fmt(c.v)}`);
      if (h.frac && spec.pct && (c.u.line[spec.pct[0]] !== h.frac[0] || c.u.line[spec.pct[1]] !== h.frac[1])) res.diffs.push(`printed (${h.frac.join("/")}) for ${e.holder}: counted ${c.u.line[spec.pct[0]]}/${c.u.line[spec.pct[1]]}`);
      if (h.tp != null && c.u.parts && (c.u.parts[h.team].pts !== h.tp || c.u.parts[h.opp].pts !== h.op)) res.diffs.push(`printed ${e.holder}: the score was ${city(h.team)} ${c.u.parts[h.team].pts}, ${city(h.opp)} ${c.u.parts[h.opp].pts}`);
      if (h.score && c.u.score && h.score !== c.u.score) res.diffs.push(`printed (${h.score}) for ${e.holder}: the score was ${c.u.score}`);
      if (h.led && (h.led !== c.u.led || h.end !== c.u.end)) res.diffs.push(`printed (led ${h.led}; ${h.end}) for ${e.holder}: counted led ${c.u.led}; ${c.u.end}`);
      if (h.trailed && (h.trailed !== c.u.trailed || h.won !== c.u.won)) res.diffs.push(`printed (trailed ${h.trailed}; won ${h.won}) for ${e.holder}: counted trailed ${c.u.trailed}; won ${c.u.won}`);
    }
    const floor = spec.high ? Math.min(...printedNums) : Math.max(...printedNums);
    for (const x of cands) {
      if (seen.has(keyOf(x.u))) continue;
      const v = num(x.v), better = spec.high ? v > floor : v < floor;
      if (better) res.diffs.push(`not printed: ${show(x.u, fmt(x.v))} (the list goes down to ${fmt(floor)})`);
      else if (v === num(floor)) res.cut++;
    }
  }
  return out;
}

// ---------------------------------------------------------------- 1. the guide, through 2025
const G25 = upTo(2025), T25 = playinTables(G25.map(slim)), diffs = [];
const D = (table, text) => diffs.push({ against: "Play-In guide", table, text });
// p. 4: results
for (const blk of guide.results) {
  const mine = G25.filter((g) => g.year === blk.year && g.conf === blk.conf);
  if (blk.none !== (mine.length === 0)) D("p4 results", `${blk.year} ${blk.conf}: printed ${blk.none ? "no games" : blk.games.length + " games"}, ESPN has ${mine.length}`);
  if (blk.games.length !== mine.length) D("p4 results", `${blk.year} ${blk.conf}: ${blk.games.length} games printed, ${mine.length} at ESPN`);
  for (const pg of blk.games) {
    const g = mine.find((x) => x.kind === pg.kind);
    if (!g) { D("p4 results", `${blk.year} ${blk.conf}: no ${pg.kind} game at ESPN`); continue; }
    const hw = g.homePts > g.awayPts, W = hw ? "home" : "away", Lz = hw ? "away" : "home";
    const want = { winner: g[W], winSeed: g[`${W}Seed`], winPts: g[`${W}Pts`], winnerHome: hw, loser: g[Lz], loseSeed: g[`${Lz}Seed`], losePts: g[`${Lz}Pts`], ot: g.ot, neutral: g.neutral };
    const got = { ...pg, winner: tri(pg.winner), loser: tri(pg.loser) };
    for (const k of Object.keys(want)) if (want[k] !== got[k]) D("p4 results", `${blk.year} ${blk.conf} ${pg.kind}: ${k} printed ${pg[k]}, ESPN ${want[k]}`);
  }
  const spots = mine.filter((g) => g.kind !== "9-10").map((g) => ({ team: g.homePts > g.awayPts ? g.home : g.away, seed: g.kind === "7-8" ? 7 : 8 })).sort((a, b) => a.seed - b.seed);
  if (JSON.stringify(spots) !== JSON.stringify(blk.spots.map((s) => ({ team: tri(s.team), seed: s.seed })))) D("p4 results", `${blk.year} ${blk.conf}: playoff spots printed ${JSON.stringify(blk.spots)}, from the games ${JSON.stringify(spots)}`);
}
// p. 5: final standings (the won-lost records from the repo's results history, ESPN's) and playoff seeds
const SEASON = (y) => (y === 2020 ? ["2019-10-01", "2020-09-30"] : y === 2021 ? ["2020-12-01", "2021-09-30"] : [`${y - 1}-10-01`, `${y}-09-30`]);
function seasonRecord(team, year) { const [a, b] = SEASON(year); let w = 0, l = 0; for (const [d, home, away, hs, as, type] of history) { if (type !== 2 || d < a || d > b || (home !== team && away !== team)) continue; (home === team ? hs > as : as > hs) ? w++ : l++; } return { w, l }; }
function yearBlock(year, conf, list) {
  const mine = list.filter((g) => g.year === year && g.conf === conf); if (!mine.length) return null;
  const seeds = {}; for (const g of mine) { seeds[g.homeSeed] = g.home; seeds[g.awaySeed] = g.away; }
  const final = Object.keys(seeds).map(Number).sort((a, b) => a - b).map((seed) => ({ seed, team: seeds[seed], ...seasonRecord(seeds[seed], year) }));
  const spots = mine.filter((g) => g.kind !== "9-10").map((g) => ({ seed: g.kind === "7-8" ? 7 : 8, team: g.homePts > g.awayPts ? g.home : g.away })).sort((a, b) => a.seed - b.seed);
  return { year, conf, final, spots };
}
for (const blk of guide.standings) {
  const mine = yearBlock(blk.year, blk.conf, G25);
  if (!mine) { if (!blk.none) D("p5 standings", `${blk.year} ${blk.conf}: printed, and no games at ESPN`); continue; }
  const want = JSON.stringify(mine.final), got = JSON.stringify(blk.final.map((r) => ({ seed: r.seed, team: tri(r.team), w: r.w, l: r.l })));
  if (want !== got) D("p5 standings", `${blk.year} ${blk.conf}: printed ${blk.final.map((r) => `${r.seed}. ${r.team} ${r.w}-${r.l}`).join(", ")}; from the games and ESPN's results ${mine.final.map((r) => `${r.seed}. ${r.team} ${r.w}-${r.l}`).join(", ")}`);
  if (JSON.stringify(mine.spots) !== JSON.stringify(blk.playoff.map((r) => ({ seed: r.seed, team: tri(r.team) })))) D("p5 standings", `${blk.year} ${blk.conf}: playoff seeds printed ${JSON.stringify(blk.playoff)}, from the games ${JSON.stringify(mine.spots)}`);
}
// p. 6: seed outcomes; the play-in teams' playoff results (from the results history: how many series a team played)
if (JSON.stringify(T25.seedOutcomes) !== JSON.stringify(guide.seedOutcomes)) D("p6 seed outcomes", `printed ${JSON.stringify(guide.seedOutcomes)}; counted ${JSON.stringify(T25.seedOutcomes)}`);
const EAST = new Set(["ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"]);
function playoffRun(team, year) {
  const [, b] = SEASON(year), start = games.filter((g) => g.year === year).map((g) => g.date).sort().pop(), opps = [];
  for (const [d, home, away, , , type] of history) if (type === 3 && d > start && d <= (year === 2020 ? "2020-10-31" : b) && (home === team || away === team)) { const o = home === team ? away : home; if (!opps.includes(o)) opps.push(o); }
  const conf = EAST.has(team) ? "East" : "West", last = opps[opps.length - 1];
  let w = 0, l = 0;   // the last series: won or lost
  for (const [d, home, away, hs, as, type] of history) if (type === 3 && d > start && d <= (year === 2020 ? "2020-10-31" : b) && ((home === team && away === last) || (away === team && home === last))) (home === team ? hs > as : as > hs) ? w++ : l++;
  return { series: opps.length, result: [null, `${conf} First Round`, `${conf} Semifinals`, `${conf} Finals`, "NBA Finals"][opps.length], last, wonLast: w > l, lastSeries: `${w}-${l}` };
}
const playoffRows = (list) => [...new Set(list.map((g) => `${g.year}|${g.conf}`))].flatMap((k) => { const [y, c] = k.split("|"); return yearBlock(+y, c, list).spots.map((s) => ({ year: +y, conf: c, team: s.team, seed: s.seed, ...playoffRun(s.team, +y) })); });
{
  const mine = playoffRows(G25);
  for (const r of guide.playoffResults) { const m = mine.find((x) => x.year === r.year && x.team === tri(r.team)); if (!m) D("p6 playoff results", `${r.year} ${r.team}: printed, not a 7 or 8 seed from the games`); else if (m.seed !== r.seed || m.result !== r.result) D("p6 playoff results", `${r.year} ${r.team}: printed ${r.seed} seed, ${r.result}; from the games and ESPN's results ${m.seed} seed, ${m.result}`); }
  for (const m of mine) if (!guide.playoffResults.some((r) => r.year === m.year && tri(r.team) === m.team)) D("p6 playoff results", `${m.year} ${m.team}: a ${m.seed} seed, not printed`);
}
// pp. 7-9: appearances, won-lost, trends
{
  const A = Object.fromEntries(T25.appearances.map((r) => [r.team, r.n])), P = Object.fromEntries(guide.appearances.map((r) => [tri(r.team), r.n]));
  for (const t of new Set([...Object.keys(A), ...Object.keys(P)])) if (A[t] !== P[t]) D("p7 appearances", `${t}: printed ${P[t] ?? "nothing"}, counted ${A[t] ?? "nothing"}`);
  for (const k of ["overall", "home", "road"]) {
    const M = Object.fromEntries(T25[k].map((r) => [r.team, r])), Pr = Object.fromEntries(guide.records[k].rows.map((r) => [tri(r.team), r]));
    for (const t of new Set([...Object.keys(M), ...Object.keys(Pr)])) { const m = M[t], p = Pr[t]; if (!m || !p || m.w !== p.w || m.l !== p.l) D(`p8 ${k}`, `${t}: printed ${p ? `${p.w}-${p.l}` : "nothing"}, counted ${m ? `${m.w}-${m.l}` : "nothing"}`); else if (pct3(m.w, m.l) !== p.pct) D(`p8 ${k}`, `${t}: ${p.w}-${p.l} printed as ${p.pct}, which is ${pct3(m.w, m.l)}`); }
    const tot = guide.records[k].total, mt = T25.totals[k === "overall" ? "overall" : k];
    if (tot.w !== mt.w || tot.l !== mt.l) D(`p8 ${k}`, `totals printed ${tot.w}-${tot.l}, counted ${mt.w}-${mt.l}`);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(guide.trends.bySeed.map(({ seed, w, l }) => ({ seed, w, l })), T25.bySeed)) D("p9 by seed", `printed ${JSON.stringify(guide.trends.bySeed)}; counted ${JSON.stringify(T25.bySeed)}`);
  for (const r of guide.trends.bySeed) if (pct3(r.w, r.l) !== r.pct) D("p9 by seed", `${r.seed} seed: ${r.w}-${r.l} printed as ${r.pct}, which is ${pct3(r.w, r.l)}`);
  if (!same(guide.trends.advance.map(({ seed, appearances, advanced }) => ({ seed, appearances, advanced })), T25.advance)) D("p9 advancement", `printed ${JSON.stringify(guide.trends.advance)}; counted ${JSON.stringify(T25.advance)}`);
  for (const r of guide.trends.advance) { const p = (100 * r.advanced) / r.appearances, s = Number.isInteger(p) ? `${p}%` : `${p.toFixed(1)}%`; if (s !== r.pct) D("p9 advancement", `${r.seed} seed: ${r.advanced} of ${r.appearances} printed as ${r.pct}, which is ${s}`); }
  if (!same(guide.trends.elimination, T25.elimination)) D("p9 elimination", `printed ${JSON.stringify(guide.trends.elimination)}; counted ${JSON.stringify(T25.elimination)}`);
  const kindOf = (s) => (/^7 vs\. 8/.test(s) ? "7-8" : /^9 vs\. 10/.test(s) ? "9-10" : /^8-Seed/.test(s) ? "8-seed" : /^2020/.test(s) ? "2020" : /^All Games/.test(s) ? "all" : stop(`p9: game type ${s}`));
  for (const k of ["homeByType", "higherByType"]) for (const r of guide.trends[k]) { const m = T25.byType.find((x) => x.kind === kindOf(r.type)); if (!m || m.w !== r.w || m.l !== r.l) D(`p9 ${k}`, `${r.type}: printed ${r.w}-${r.l}, counted ${m ? `${m.w}-${m.l}` : "nothing"}`); else if (pct3(r.w, r.l) !== r.pct) D(`p9 ${k}`, `${r.type}: ${r.w}-${r.l} printed as ${r.pct}, which is ${pct3(r.w, r.l)}`); }
}
// p. 10: team single-game highs
const TILE = { pts: "pts", fgm: "fgm", fga: "fga", fg3m: "fg3m", fg3a: "fg3a", ftm: "ftm", fta: "fta", reb: "reb", oreb: "oreb", dreb: "dreb", ast: "ast", stl: "stl", blk: "blk", fgPct: ["fgm", "fga", 0], fg3Pct: ["fg3m", "fg3a", 20], ftPct: ["ftm", "fta", 0] };
function teamHighs(list) {
  const U = units(list).team.game;
  return guide.teamHighs.map((t) => {
    const k = TILE[t.stat], val = (u) => (Array.isArray(k) ? (u.line[k[1]] >= Math.max(1, k[2]) ? u.line[k[0]] / u.line[k[1]] : null) : u.line[k]);
    const have = U.map((u) => ({ u, v: val(u) })).filter((x) => x.v != null), best = Math.max(...have.map((x) => x.v)), top = have.filter((x) => Math.abs(x.v - best) < 1e-12).sort((a, b) => a.u.date.localeCompare(b.u.date));
    return { stat: t.stat, title: t.title, value: Array.isArray(k) ? `${(100 * best).toFixed(1)}%` : String(best), detail: Array.isArray(k) ? `${top[0].u.line[k[0]]}-of-${top[0].u.line[k[1]]}` : null,
             holders: top.map((x) => ({ team: x.u.team, opp: x.u.opp, where: x.u.where, date: x.u.date, ot: x.u.ot })) };
  });
}
{
  const mine = teamHighs(G25);
  for (const t of guide.teamHighs) {
    const m = mine.find((x) => x.stat === t.stat), where = `p10 ${t.title}`;
    if (m.value !== t.value) D(where, `printed ${t.value}; counted ${m.value} (${m.holders.map((h) => show(h)).join("; ")})`);
    if (t.detail && m.detail.toUpperCase() !== t.detail) D(where, `printed ${t.detail}; counted ${m.detail}`);
    if (t.holders[0].multiple) { const last = m.holders[m.holders.length - 1], p = t.holders[0]; if (m.holders.length < 2) D(where, `printed "multiple teams"; counted ${m.holders.length}`); if (last.team !== tri(p.team) || last.date !== p.date) D(where, `most recent printed ${p.team} ${p.date}; counted ${show(last)}`); continue; }
    const pk = t.holders.map((h) => `${tri(h.team)}|${h.date}`).sort(), mk = m.holders.map((h) => `${h.team}|${h.date}`).sort();
    if (m.value === t.value && JSON.stringify(pk) !== JSON.stringify(mk)) D(where, `holders printed ${t.holders.map((h) => `${h.team} ${h.date}`).join(", ")}; counted ${m.holders.map((h) => show(h)).join("; ")}`);
    for (const h of t.holders) {
      const g = G25.find((x) => x.date === h.date && (x.home === tri(h.team) || x.away === tri(h.team)));
      if (!g) { D(where, `printed ${h.team} ${h.where === "home" ? "vs." : "at"} ${h.opp}, ${h.date}: no such game`); continue; }
      if ((g.home === tri(h.team) ? "home" : "road") !== h.where || (g.home === tri(h.team) ? g.away : g.home) !== tri(h.opp)) D(where, `printed ${h.team} ${h.where === "home" ? "vs." : "at"} ${h.opp}, ${h.date}: it was ${g.away} at ${g.home}`);
      if (!!h.ot !== !!g.ot) D(where, `${h.team} ${h.date}: overtime printed ${h.ot ? "yes" : "no"}, played ${g.ot ? "yes" : "no"}`);
      if (h.star !== (g.kind === "2020")) D(where, `${h.team} ${h.date}: the Walt Disney World mark is ${h.star ? "printed" : "missing"}`);
    }
  }
}
// pp. 11-13: player single-game highs
const HIGH_COLS = { pts: ["fgm", "ftm", "pts"], fgm: ["fgm", "fga"], ftm: ["ftm", "fta"], fg3m: ["fg3m", "fg3a"], reb: ["reb"], ast: ["ast"], stl: ["stl"], blk: ["blk"] };
const GUIDE_COL = { "3pm": "fg3m", "3pa": "fg3a" };
const highFloor = Object.fromEntries(Object.entries(guide.playerHighs).map(([k, rows]) => [k, Math.min(...rows.map((r) => r[k === "fg3m" ? "3pm" : k]))]));
function playerHighs(list) {
  const U = units(list).player.game, out = {};
  for (const [k, cols] of Object.entries(HIGH_COLS)) out[k] = U.filter((u) => u.line[k] >= highFloor[k]).sort((a, b) => b.line[k] - a.line[k] || a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    .map((u) => ({ name: u.name, team: u.team, opp: u.opp, where: u.where, date: u.date, ot: u.ot, ...Object.fromEntries(cols.map((c) => [c, u.line[c]])), ...(u.line.src === "plays" ? { fromPlays: true } : {}) }));
  return out;
}
{
  const mine = playerHighs(G25);
  for (const [k, rows] of Object.entries(guide.playerHighs)) {
    const where = `pp11-13 ${k}`, mk = new Map(mine[k].map((r) => [`${who(r.name)}|${r.date}`, r])), seen = new Set();
    for (const r of rows) {
      const m = mk.get(`${who(r.name)}|${r.date}`), tag = `${r.name}, ${r.team} ${r.where === "home" ? "vs." : "at"} ${r.opp}, ${r.date}`;
      if (!m) { D(where, `printed ${tag}: nobody of that name at or above ${highFloor[k]} that day`); continue; }
      seen.add(`${who(r.name)}|${r.date}`);
      for (const [c, v] of Object.entries(r)) { const mc = GUIDE_COL[c] || c; if (HIGH_COLS[k].includes(mc) && m[mc] !== v) D(where, `${tag}: ${c} printed ${v}, ESPN ${m[mc]}`); }
      if (tri(r.team) !== m.team || tri(r.opp) !== m.opp || r.where !== m.where) D(where, `printed ${tag}: it was ${m.team} ${m.where === "home" ? "vs." : "at"} ${m.opp}`);
      if (r.ot !== m.ot) D(where, `${tag}: overtime mark printed ${r.ot}, played ${m.ot}`);
      const g = G25.find((x) => x.date === m.date && (x.home === m.team || x.away === m.team));
      if (r.neutral !== (g.kind === "2020")) D(where, `${tag}: the Walt Disney World mark is ${r.neutral ? "printed" : "missing"}`);
    }
    for (const [key, m] of mk) if (!seen.has(key)) D(where, `not printed: ${m.name}, ${m.team} ${m.where === "home" ? "vs." : "at"} ${m.opp}, ${m.date}: ${m[k]} (the list goes down to ${highFloor[k]})`);
  }
}
// pp. 14-16: career leaders
const CAREER = {
  "HIGHEST SCORING AVERAGE": { key: "ppg", avg: ["pts", "gp"], need: ["gp", 4], cols: ["gp", "fgm", "ftm", "pts"], label: "Scoring average" },
  "HIGHEST FIELD GOAL PERCENTAGE": { key: "fgPct", pct: ["fgm", "fga"], need: ["fgm", 20], cols: ["fgm", "fga"], label: "Field goal percentage" },
  "HIGHEST 3-POINT FIELD GOAL PERCENTAGE": { key: "fg3Pct", pct: ["fg3m", "fg3a"], need: ["fg3m", 8], cols: ["fg3m", "fg3a"], label: "3-point percentage" },
  "HIGHEST FREE THROW PERCENTAGE": { key: "ftPct", pct: ["ftm", "fta"], need: ["ftm", 12], cols: ["ftm", "fta"], label: "Free throw percentage" },
  "HIGHEST REBOUNDING AVERAGE": { key: "rpg", avg: ["reb", "gp"], need: ["gp", 4], cols: ["gp", "reb"], label: "Rebounding average" },
  "HIGHEST ASSISTS AVERAGE": { key: "apg", avg: ["ast", "gp"], need: ["gp", 4], cols: ["gp", "ast"], label: "Assists average" },
  "HIGHEST BLOCKED SHOTS AVERAGE": { key: "bpg", avg: ["blk", "gp"], need: ["gp", 4], cols: ["gp", "blk"], label: "Blocks average" },
  "HIGHEST STEALS AVERAGE": { key: "spg", avg: ["stl", "gp"], need: ["gp", 4], cols: ["gp", "stl"], label: "Steals average" },
  "MOST GAMES PLAYED": { key: "gp", label: "Games" }, "MOST MINUTES PLAYED": { key: "min", label: "Minutes" }, "MOST POINTS": { key: "pts", label: "Points" },
  "MOST FIELD GOAL ATTEMPTS": { key: "fga", label: "Field goal attempts" }, "MOST FIELD GOALS MADE": { key: "fgm", label: "Field goals made" }, "MOST ASSISTS": { key: "ast", label: "Assists" },
  "MOST 3-PT. FIELD GOAL ATTEMPTS": { key: "fg3a", label: "3-point attempts" }, "MOST 3-PT. FIELD GOALS MADE": { key: "fg3m", label: "3-pointers made" }, "MOST FREE THROW ATTEMPTS": { key: "fta", label: "Free throw attempts" },
  "MOST FREE THROWS MADE": { key: "ftm", label: "Free throws made" }, "MOST REBOUNDS": { key: "reb", label: "Rebounds" }, "MOST OFFENSIVE REBOUNDS": { key: "oreb", label: "Offensive rebounds" },
  "MOST DEFENSIVE REBOUNDS": { key: "dreb", label: "Defensive rebounds" }, "MOST STEALS": { key: "stl", label: "Steals" }, "MOST BLOCKED SHOTS": { key: "blk", label: "Blocks" },
  "MOST PERSONAL FOULS": { key: "pf", label: "Personal fouls" }, "MOST TURNOVERS": { key: "tov", label: "Turnovers" }, "MOST DISQUALIFICATIONS": { key: "dq", label: "Disqualifications" },
};
const GUIDE_CAREER_COL = { g: "gp", fgm: "fgm", fga: "fga", ftm: "ftm", fta: "fta", pts: "pts", "3pm": "fg3m", "3pa": "fg3a", reb: "reb", ast: "ast", blk: "blk", stl: "stl" };
function careerTotals(list) {
  const by = new Map();
  for (const g of list) for (const p of g.players) {
    const t = by.get(p.id) || { id: p.id, name: p.name, key: p.key, gp: 0, sec: 0, min: 0, dq: 0, years: [], ...Object.fromEntries(STATS.map((k) => [k, 0])) };
    t.gp++; t.sec += p.sec; if (p.pf >= 6) t.dq++; for (const k of STATS) t[k] += p[k]; if (!t.years.includes(g.year)) t.years.push(g.year); t.name = p.name;
    by.set(p.id, t);
  }
  // minutes: the seconds a man was on the floor, added up and then rounded. Adding each game's rounded minutes (what a box score
  // shows) misses the guides by one for a third of their rows; the seconds match all twenty printed rows.
  for (const t of by.values()) t.min = Math.round(t.sec / 60);
  return [...by.values()];
}
const careerValue = (c) => (t) => { if (c.need && t[c.need[0]] < c.need[1]) return null; const [a, b] = c.avg || c.pct || []; return c.avg || c.pct ? (t[b] ? t[a] / t[b] : null) : t[c.key]; };
{
  const totals = careerTotals(G25), byKey = new Map();
  for (const t of totals) { if (byKey.has(t.key)) stop(`two players fold to the same name: ${t.name} and ${byKey.get(t.key).name}`); byKey.set(t.key, t); }
  for (const [title, tab] of Object.entries(guide.careers)) {
    const c = CAREER[title] || stop(`career table not known: ${title}`), where = `pp14-16 ${title}`, val = careerValue(c);
    const main = (r) => (c.avg ? r.avg : c.pct ? r.pct : r.value), printedVals = tab.rows.map(main), floor = Math.min(...printedVals);
    const dec = (r) => (c.avg ? (String(r.avgPrinted).split(".")[1] || "").length : 3), close = (a, b, d) => Math.abs(a - b) < 0.5 * 10 ** -d + 1e-9;
    const named = new Set();
    for (const r of tab.rows) {
      if (r.tied) { const n = totals.filter((t) => { const v = val(t); return v != null && (c.avg || c.pct ? close(v, main(r), dec(r)) : v === main(r)) && !tab.rows.some((x) => x.name && who(x.name) === t.key); }).length; if (n !== r.tied) D(where, `printed "${r.tied} tied" at ${main(r)}; counted ${n}`); continue; }
      const t = byKey.get(who(r.name));
      if (!t) { D(where, `printed ${r.name}: no player of that name in the games`); continue; }
      named.add(t.key);
      const v = val(t);
      if (v == null) D(where, `${r.name}: printed, and does not reach the minimum (${t[c.need[0]]} ${c.need[0]})`);
      else if (!(c.avg || c.pct ? close(v, main(r), dec(r)) : v === main(r))) D(where, `${r.name}: printed ${c.avg ? r.avgPrinted : c.pct ? r.pctPrinted : r.value}, ESPN ${c.avg || c.pct ? v.toFixed(3) : v}`);
      for (const [col, pv] of Object.entries(r)) { const k = GUIDE_CAREER_COL[col]; if (k && (tab.cols || []).map((x) => x.toLowerCase()).includes(col) && t[k] !== pv) D(where, `${r.name}: ${col.toUpperCase()} printed ${pv}, ESPN ${t[k]}`); }
    }
    const hasTied = tab.rows.some((r) => r.tied);
    for (const t of totals) { const v = val(t); if (v == null || named.has(t.key)) continue; const r3 = c.avg || c.pct; if (v > floor + (r3 ? 0.0005 : 0)) D(where, `not printed: ${t.name} ${r3 ? v.toFixed(3) : v} (the list goes down to ${floor})`); else if (!r3 && v === floor && !hasTied) D(where, `not printed: ${t.name} ${v}, level with the last printed row`); }
  }
}
// pp. 17-23: the record book
const book25 = checkBook(guide.book, G25, "Play-In guide");
for (const r of book25) for (const d of r.diffs) D(`pp17-23 ${r.side}: ${r.title}`, d);

// ---------------------------------------------------------------- 2. the NBA Guide 2026-27, through 2026
const diffs26 = [], D26 = (table, text) => diffs26.push({ against: "NBA Guide 2026-27", table, text });
const book26 = checkBook(nbaBook, games, "NBA Guide");
for (const r of book26) for (const d of r.diffs) D26(`record book ${r.side}: ${r.title}`, d);
{
  const totals = careerTotals(games), byKey = new Map(totals.map((t) => [t.key, t]));
  const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15 };
  for (const [k, rows] of Object.entries(nbaCareers)) {
    const where = `career leaders ${k}`, named = new Set(), floor = Math.min(...rows.map((r) => r.value));
    if (!(k in totals[0])) stop(`NBA Guide career list ${k}: not a total kept here`);
    let tiedRow = false;
    for (const r of rows) {
      const m = /^(\w+) tied$/i.exec(r.name);
      if (m) { tiedRow = true; const want = NUM[m[1].toLowerCase()] ?? +m[1], n = totals.filter((t) => t[k] === r.value && !rows.some((x) => who(x.name) === t.key)).length; if (n !== want) D26(where, `printed "${r.name}" at ${r.value}; counted ${n}`); continue; }
      const t = byKey.get(who(r.name));
      if (!t) { D26(where, `printed ${r.name}: no player of that name in the games`); continue; }
      named.add(t.key);
      if (t[k] !== r.value) D26(where, `${r.name}: printed ${r.value}, ESPN ${t[k]}`);
    }
    for (const t of totals) if (!named.has(t.key) && (t[k] > floor || (t[k] === floor && !tiedRow))) D26(where, `not printed: ${t.name} ${t[k]}${t[k] === floor ? ", level with the last printed row" : ` (the list goes down to ${floor})`}`);
  }
}

// ---------------------------------------------------------------- 3. the tables through 2026
const T26 = playinTables(games.map(slim));
const years = [...new Set(games.map((g) => g.year))].sort((a, b) => b - a).flatMap((y) => ["West", "East"].map((c) => yearBlock(y, c, games)).filter(Boolean));
const playoffs = playoffRows(games).map(({ year, conf, team, seed, result, last, wonLast, lastSeries }) => ({ year, conf, team, seed, result, last, wonLast, lastSeries }));
const highs26 = playerHighs(games), tiles26 = teamHighs(games), tiles25 = teamHighs(G25);
for (const rows of Object.values(highs26)) for (const r of rows) if (r.date >= "2026") r.new = true;
for (const t of tiles26) { const was = tiles25.find((x) => x.stat === t.stat); if (was.value !== t.value) t.was = was.value; for (const h of t.holders) if (h.date >= "2026") h.new = true; }
const tot25 = new Map(careerTotals(G25).map((t) => [t.id, t])), tot26 = careerTotals(games);
const careers = Object.entries(guide.careers).map(([title, tab]) => {
  const c = CAREER[title], val = careerValue(c), main = (r) => (c.avg ? r.avg : c.pct ? r.pct : r.value), floor = Math.min(...tab.rows.map(main)), rate = !!(c.avg || c.pct);
  // an average prints as the guide prints that table: one decimal (points, rebounds, assists) or two (blocks, steals)
  const dec = c.avg ? Math.max(...tab.rows.map((r) => (String(r.avgPrinted ?? "").split(".")[1] || "").length)) : 0;
  const fmt = (v) => (c.avg ? v.toFixed(dec) : c.pct ? v.toFixed(3).replace(/^0/, "") : v);
  const eps = c.avg ? 0.5 * 10 ** -dec : c.pct ? 0.0005 : 0;   // the last printed value is a rounded one: 5.25 prints as 5.3
  const rows = tot26.map((t) => ({ t, v: val(t) })).filter((x) => x.v != null && x.v >= floor - eps).sort((a, b) => b.v - a.v || a.t.name.localeCompare(b.t.name)).map(({ t, v }) => {
    const old = tot25.get(t.id), ov = old ? val(old) : null, row = { name: t.name, value: fmt(v), ...Object.fromEntries((c.cols || []).map((k) => [k, t[k]])) };
    if (ov == null || ov < floor - eps) row.new = true; else if (fmt(ov) !== fmt(v)) row.was = fmt(ov);
    return row;
  });
  // the same list as it stood after the 2025 Play-In (what the guide prints is checked against this; a man can fall off an average's list)
  const at2025 = [...tot25.values()].map((t) => ({ t, v: val(t) })).filter((x) => x.v != null && x.v >= floor - eps).sort((a, b) => b.v - a.v || a.t.name.localeCompare(b.t.name)).map(({ t, v }) => ({ name: t.name, value: fmt(v) }));
  const left = at2025.filter((r) => !rows.some((x) => x.name === r.name)).map((r) => r.name);
  return { key: c.key, title: c.label, min: tab.min, cols: c.cols || [], floor: rate ? fmt(floor) : floor, rows, at2025, left };
});

// ---------------------------------------------------------------- report
/**
 * What is known about a difference, typed in after each was looked at. `slip`: the guide's print is wrong, and something
 * besides this count says so. `open`: the NBA's books and ESPN disagree and nothing here settles it.
 */
const KNOWN = [
  [/^p10 Three-Point Field Goal Attempts/, "slip", "p. 10, team high for three-point attempts: the tile prints 45 (Boston in 2021, Atlanta in 2025). The guide's own record book (p. 21) prints 47 for Atlanta on April 18, 2025, and so does ESPN's box score"],
  [/^p10 Free Throw(s Made| Attempts)/, "slip", "p. 10, team highs for free throws made and attempted: the tiles date Portland's game April 15, 2020. It was Aug. 15, 2020, as pp. 4 and 20 print it"],
  [/^pp14-16 HIGHEST REBOUNDING AVERAGE/, "slip", "p. 14, rebounding average: the G column says 4 for Domantas Sabonis. 71 rebounds at the printed 14.2 a game is 5 games, which is what the assists table prints for him"],
  [/Shai Gilgeous-Alexander, Oklahoma City vs\. Minnesota/, "slip", "p. 18, most free throws made and attempted in a quarter: \"Oklahoma City vs. Minnesota\" for Shai Gilgeous-Alexander on April 14, 2023. Oklahoma City played at Minnesota; the NBA Guide 2026-27 prints \"at\""],
  [/Most rebounds, one half/, "slip", "p. 18, most rebounds in a half: 16 for Jonas Valančiūnas (May 19, 2021, first half). The NBA Guide 2026-27, printed after it, has 15, and the plays have 15 (9 in the first quarter, 6 in the second)"],
  [/\(124\/26\)/, "slip", "p. 21, highest free throw percentage by a team: \"(124/26)\" for Dallas on April 16, 2025. 24 of 26 is the printed .923"],
];
const explain = (list) => list.map((d) => { const k = KNOWN.find(([rx]) => rx.test(d.table) || rx.test(d.text)); return k ? { ...d, verdict: k[1], why: k[2] } : { ...d, verdict: "open", why: null }; });
// small slips of the print that change no fact (a comma for a full stop, a quarter left out), page by page
const printSlips = [
  ...guide.printNotes.map((n) => ({ page: `p. ${n.page}`, printed: n.printed, why: n.why })),
  ...book25.flatMap((r) => r.odd.map((o) => { const i = o.lastIndexOf(": "); return { page: "pp. 17-23", printed: `${r.title}: ${o.slice(0, i)}`, why: o.slice(i + 2) }; })),
  ...Object.entries(guide.careers).flatMap(([title, tab]) => tab.rows.filter((r) => r.name && fold(r.name) === "cjmccullum").map((r) => ({ page: "p. 15", printed: `${title}: ${r.name}`, why: "CJ McCollum's name is misspelled" }))),
];

// what the 2026 Play-In changed
const nice = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const facts = [];
{
  const g26 = games.filter((g) => g.year === 2026), hw = g26.filter((g) => g.homePts > g.awayPts).length;
  facts.push(`The 2026 Play-In: ${g26.length} games, home teams ${hw}-${g26.length - hw}. Through 2026 home teams are ${T26.totals.home.w}-${T26.totals.home.l} (${pct3(T26.totals.home.w, T26.totals.home.l)}); it was ${T25.totals.home.w}-${T25.totals.home.l} through 2025.`);
  for (const r of T26.bySeed) { const was = T25.bySeed.find((x) => x.seed === r.seed), adv = T26.advance.find((x) => x.seed === r.seed); facts.push(`${r.seed} seeds: ${r.w}-${r.l} (${was.w}-${was.l} through 2025); ${adv.advanced} of ${adv.appearances} reached the playoffs.`); }
  for (const t of tiles26.filter((x) => x.was)) facts.push(`Team high, ${t.title.toLowerCase()}: ${t.value} (${t.holders.map((h) => `${city(h.team)} ${h.where === "home" ? "vs." : "at"} ${city(h.opp)}, ${nice(h.date)}`).join("; ")}); it was ${t.was}.`);
  for (const c of careers) {
    const top = c.rows.filter((r) => r.value === c.rows[0].value).map((r) => r.name), olds = c.rows.filter((r) => !r.new).map((r) => ({ name: r.name, v: +(r.was ?? r.value) })).sort((a, b) => b.v - a.v), oldTop = olds.filter((r) => r.v === olds[0].v).map((r) => r.name);
    if (top.join("|") !== oldTop.join("|")) facts.push(`Career, ${c.title.toLowerCase()}: ${top.length > 1 ? `${top.join(" and ")} are level at` : `${top[0]} leads with`} ${c.rows[0].value}; ${oldTop.length > 2 ? `${oldTop.length} players were level at` : `${oldTop.join(" and ")} led through 2025 with`} ${olds[0].v}${oldTop.length > 2 ? " through 2025" : ""}.`);
  }
  const WORD = { pts: "points", fgm: "field goals", ftm: "free throws", fg3m: "3-pointers", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks" };
  for (const [k, rows] of Object.entries(highs26)) { const n = rows.filter((r) => r.new); if (n.length) facts.push(`Single-game ${WORD[k]} (${highFloor[k]} or more): ${n.map((r) => `${r.name} ${r[k]} (${city(r.team)}, ${nice(r.date)})`).join("; ")} joined the list.`); }
}
const bookSum = (b) => ({ records: b.length, same: b.filter((r) => !r.diffs.length).length, differ: b.filter((r) => r.diffs.length).length, entries: b.reduce((a, r) => a + r.printed, 0), tiesCut: b.reduce((a, r) => a + r.cut, 0) });
console.log(`${games.length} play-in games (${G25.length} through 2025); box scores for ${plays.boxed}, built from the plays for ${plays.built}`);
console.log(`minutes from the plays: furthest from a box score's whole minutes: ${plays.minutesOff.who}`);
console.log(`plays against the box scores: ${plays.lines} player lines; lines that differ, by stat: ${JSON.stringify(Object.fromEntries(Object.entries(plays.differ).filter(([, v]) => v)))}`);
if (plays.lineupBad.length) console.log(`five not kept on the floor at some moment: ${plays.lineupBad.join(", ")}`);
console.log(`\nPlay-In guide (through 2025): ${diffs.length} differences; record book ${JSON.stringify(bookSum(book25))}`);
for (const d of explain(diffs)) console.log(`  ${d.verdict.toUpperCase()} [${d.table}] ${d.text}`);
console.log(`\nNBA Guide 2026-27 (through 2026): ${diffs26.length} differences; record book ${JSON.stringify(bookSum(book26))}`);
for (const d of explain(diffs26)) console.log(`  ${d.verdict.toUpperCase()} [${d.table}] ${d.text}`);
console.log(`\nthe NBA's box score used over ESPN's (${corrections.length}):`); for (const c of corrections) console.log(`  ${c.date} ${c.game}: ${c.player} ${c.stat} ${c.espn} -> ${c.nba}`);
console.log(`\nsmall slips of the print (${printSlips.length}):`); for (const x of printSlips) console.log(`  ${x.page}: ${x.printed} — ${x.why}`);
console.log(`\nwhat 2026 changed:`); for (const f of facts) console.log(`  ${f}`);
if (VERBOSE) { for (const e of plays.examples) console.log("  plays:", e); for (const n of plays.notes) console.log("  note:", n); }

if (outPath) {
  const out = {
    source: "Counted from ESPN's play-in games by tools/postseason/build-playin.mjs; checked against the NBA's 2026 Play-In guide (through 2025) and the NBA Guide 2026-27 (through 2026)",
    through: "2026 Play-In", games: games.map(slim), years, playoffs, tables: T26, tables2025: { appearances: T25.appearances.map(({ team, n }) => ({ team, n })), bySeed: T25.bySeed, advance: T25.advance, elimination: T25.elimination, byType: T25.byType, totals: T25.totals },
    teamHighs: tiles26, playerHighs: highs26, playerHighFloors: highFloor, careers,
    checks: {
      plays: { boxed: plays.boxed, built: plays.built, lines: plays.lines, differ: plays.differ, examples: plays.examples, lineupNotFive: plays.lineupBad, minutesFurthestOff: plays.minutesOff.who },
      guide: { through: 2025, differences: explain(diffs), book: bookSum(book25) },
      nbaGuide: { through: 2026, differences: explain(diffs26), book: bookSum(book26) },
      corrections,
    },
    printSlips, facts,
    notCounted: [
      "A missed end-of-period heave (a 2025-26 rule) is in no player's line; the guides' team records leave it out as well, and so does this count.",
      "Halves and quarters are counted from ESPN's play-by-play. In the 31 games that have a box score the plays differ from it on " + Object.values(plays.differ).reduce((a, b) => a + b, 0) + " of " + plays.lines * STATS.length + " numbers.",
    ],
  };
  fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
  console.log(`\nwrote ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(0)} KB)`);
}
