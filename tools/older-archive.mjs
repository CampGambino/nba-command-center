#!/usr/bin/env node
/**
 * NBA.com's game logs of 1976-77 to 1992-93 (tools/fetch-older-logs.mjs) as archive files, beside the box-score archive's
 * (0.210.0; the user, 12/2: "do it"). Every reader of /home/claude/work/full (tools/odd-games/counted.mjs) then sees them.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/older-archive.mjs [--logs /home/claude/work/older] [--out /home/claude/work/full]
 *
 * Checks, team-game by team-game, NBA.com's player lines against its team line (and every team-season's record against the
 * NBA Guide's, src/data/nba-team-seasons-2026-27.json):
 *   - a team-game whose players' points, and minutes (or, where the old minutes are loose, rebounds and assists), don't add up
 *     to the team's (1984-85: 260 team-games short a player) is read
 *     again from NBA.com's box score (stats.nba.com boxscoretraditionalv2; cached in <logs>/box-<gameId>.json) and replaced
 *     when that adds up; one that still doesn't is left out, said, and the whole game with it
 *   - each column must add up to the team's: points, field goals and free throws (else the game is left out); rebounds and
 *     assists (else null for that team's players); steals, blocks, offensive rebounds and turnovers, which NBA.com has for
 *     some games only before 1983-84 (else null); threes before 1979-80 are 0 (no three-point line)
 * Writes f-old-<gameId>.json: { d, src: "nbacom", t: [{ t, home, s, known: { reb, ast, stl, blk, oreb, tov }, p: [[id, name, pos,
 * starter, min, pts, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, pm]] }] }. The id is ESPN's for a
 * player whose career reaches 1993-94 (matched by name and years, src/data/older-ids.json), else "n" + NBA.com's.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const NO_BOX = process.argv.includes("--no-box");
const LOGS = arg("--logs", "/home/claude/work/older"), OUT = arg("--out", "/home/claude/work/full"), FROM = +arg("--from", 1973), TO = +arg("--to", 1992);   // 0.215.0: 1973-74 on (the user, 12/2: "pull from 1973-74 to start")
const HEAD = { Referer: "https://www.nba.com/", Origin: "https://www.nba.com", Accept: "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const TRI = { 1610612737: "ATL", 1610612738: "BOS", 1610612739: "CLE", 1610612741: "CHI", 1610612742: "DAL", 1610612743: "DEN", 1610612744: "GSW", 1610612745: "HOU", 1610612746: "LAC", 1610612747: "LAL",
  1610612748: "MIA", 1610612749: "MIL", 1610612750: "MIN", 1610612751: "BKN", 1610612752: "NYK", 1610612753: "ORL", 1610612754: "IND", 1610612755: "PHI", 1610612756: "PHX", 1610612757: "POR",
  1610612758: "SAC", 1610612759: "SAS", 1610612760: "OKC", 1610612762: "UTA", 1610612764: "WAS", 1610612765: "DET", 1610612766: "CHA" };
const ids = JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")).espn;   // NBA.com id -> ESPN id
const official = JSON.parse(fs.readFileSync("src/data/nba-team-seasons-2026-27.json", "utf8")).teams;
const get = async (u) => { for (let k = 0; k < 4; k++) { try { const r = await fetch(u, { headers: HEAD, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } catch (e) { if (k === 3) return null; await new Promise((r) => setTimeout(r, 2000 * (k + 1))); } } };
const minOf = (m) => (m == null ? 0 : typeof m === "number" ? m : String(m).includes(":") ? +String(m).split(":")[0] + (+String(m).split(":")[1] >= 30 ? 1 : 0) : +m || 0);
const COLS = ["MIN", "PTS", "FGM", "FGA", "FG3M", "FG3A", "FTM", "FTA", "OREB", "DREB", "REB", "AST", "STL", "BLK", "TOV", "PF"];
fs.mkdirSync(OUT, { recursive: true });
const report = { seasons: {}, leftOut: [], refilled: 0, wl: [] };
const before = fs.existsSync(path.join(LOGS, "report.json")) ? JSON.parse(fs.readFileSync(path.join(LOGS, "report.json"), "utf8")) : null;   // a run over some seasons keeps the others' report
for (let y = FROM; y <= TO; y++) {
  const s = tag(y);
  const P = JSON.parse(fs.readFileSync(path.join(LOGS, `p-${s}.json`), "utf8")).resultSets[0], T = JSON.parse(fs.readFileSync(path.join(LOGS, `t-${s}.json`), "utf8")).resultSets[0];
  const pi = (k) => P.headers.indexOf(k), ti = (k) => T.headers.indexOf(k);
  const team = {}, rows = {}, wl = {};
  for (const r of T.rowSet) { team[`${r[ti("GAME_ID")]}|${r[ti("TEAM_ID")]}`] = r; const t = TRI[r[ti("TEAM_ID")]]; (wl[t] ??= [0, 0])[r[ti("WL")] === "W" ? 0 : 1]++; }
  for (const [t, [w, l]] of Object.entries(wl)) { const o = (official[t] || []).find((x) => x[0] === s); if (!o || o[1] !== w || o[2] !== l) report.wl.push(`${s} ${t} ${w}-${l} (Guide ${o ? `${o[1]}-${o[2]}` : "none"})`); }
  for (const r of P.rowSet) (rows[`${r[pi("GAME_ID")]}|${r[pi("TEAM_ID")]}`] ??= []).push(COLS.reduce((o, c) => ((o[c] = c === "MIN" ? minOf(r[pi(c)]) : r[pi(c)]), o), { id: r[pi("PLAYER_ID")], name: r[pi("PLAYER_NAME")] }));
  const sum = (L, c) => L.reduce((a, x) => a + (x[c] || 0), 0);
  // every player there: his points add up, and the minutes do too (or, where the old minutes are loose, rebounds and assists)
  const adds = (L, t) => sum(L, "PTS") === t[ti("PTS")] && (Math.abs(sum(L, "MIN") - t[ti("MIN")]) <= 3 || (sum(L, "REB") === t[ti("REB")] && sum(L, "AST") === t[ti("AST")]));
  const st = { teamGames: 0, refilled: 0, leftOut: 0, nulls: {} };
  const games = {};
  for (const [k, t] of Object.entries(team)) {
    st.teamGames++;
    let L = rows[k] || [];
    if (!adds(L, t)) {
      const gid = k.split("|")[0], f = path.join(LOGS, `box-${gid}.json`);
      let j = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
      // 0.242.0: --no-box skips the box-score request (1956-57 to 1972-73: NBA.com's box scores of those games carry no minutes
      // and the same missing rebounds and assists as the game logs; 597 tried, 101 had every rebound, 14 every assist)
      if (!j && !NO_BOX) { j = await get(`https://stats.nba.com/stats/boxscoretraditionalv2?GameID=${gid}&StartPeriod=0&EndPeriod=10&StartRange=0&EndRange=28800&RangeType=0`); if (j) fs.writeFileSync(f, JSON.stringify(j)); await new Promise((r) => setTimeout(r, 600)); }
      const b = j?.resultSets?.[0], bi = (x) => b?.headers.indexOf(x);
      const B = (b?.rowSet || []).filter((r) => String(r[bi("TEAM_ID")]) === k.split("|")[1] && r[bi("PLAYER_ID")]).map((r) => COLS.reduce((o, c) => ((o[c] = c === "MIN" ? minOf(r[bi(c)]) : r[bi(c)]), o), { id: r[bi("PLAYER_ID")], name: r[bi("PLAYER_NAME")] }));
      // 0.215.0: a team-game whose points add up but whose minutes are missing and whose rebounds or assists don't add up
      // (1973-74: 30 team-games, most of Atlanta's, Detroit's and Houston's early ones) is kept for its scoring: rebounds and
      // assists are marked unknown below, like any column that doesn't add up. Leaving it out cost its players a game of points.
      const scoring = (X) => X.length >= 5 && sum(X, "PTS") === t[ti("PTS")] && sum(X, "FGM") === t[ti("FGM")] && sum(X, "FTM") === t[ti("FTM")];
      if (B.length && adds(B, t)) { L = B; st.refilled++; report.refilled++; } else if (scoring(L)) { st.scoringOnly = (st.scoringOnly || 0) + 1; } else { st.leftOut++; report.leftOut.push(`${s} ${t[ti("GAME_DATE")]} ${t[ti("MATCHUP")]}: players ${sum(L, "PTS")} points in ${sum(L, "MIN")} minutes, team ${t[ti("PTS")]} in ${t[ti("MIN")]}`); games[k.split("|")[0]] = null; continue; }
    }
    const known = {};
    for (const [c, k2] of [["REB", "reb"], ["AST", "ast"], ["STL", "stl"], ["BLK", "blk"], ["OREB", "oreb"], ["TOV", "tov"]]) known[k2] = t[ti(c)] != null && sum(L, c) === t[ti(c)];
    if (sum(L, "FGM") !== t[ti("FGM")] || sum(L, "FTM") !== t[ti("FTM")]) { st.leftOut++; report.leftOut.push(`${s} ${t[ti("GAME_DATE")]} ${t[ti("MATCHUP")]}: field goals or free throws don't add up`); games[k.split("|")[0]] = null; continue; }
    for (const [k2, v] of Object.entries(known)) if (!v) st.nulls[k2] = (st.nulls[k2] || 0) + 1;
    const gid = k.split("|")[0];
    if (games[gid] === null) continue;
    const g = (games[gid] ??= { d: t[ti("GAME_DATE")].slice(0, 10), src: "nbacom", gid, t: [] });
    const nk = (c, k2, v) => (known[k2] ? v ?? 0 : null);
    g.t.push({ t: TRI[t[ti("TEAM_ID")]], home: / vs\. /.test(t[ti("MATCHUP")]) ? 1 : 0, s: t[ti("PTS")], known,
      p: L.map((x) => [ids[x.id] || `n${x.id}`, x.name, null, null, x.MIN, x.PTS || 0, x.FGM || 0, x.FGA || 0, y < 1979 ? 0 : x.FG3M || 0, y < 1979 ? 0 : x.FG3A || 0, x.FTM || 0, x.FTA || 0,
        nk("OREB", "oreb", x.OREB), nk("DREB", "oreb", x.DREB), nk("REB", "reb", x.REB), nk("AST", "ast", x.AST), nk("STL", "stl", x.STL), nk("BLK", "blk", x.BLK), nk("TOV", "tov", x.TOV), x.PF ?? null, null]) });
  }
  let n = 0;
  for (const [gid, g] of Object.entries(games)) { if (!g || g.t.length !== 2) continue; fs.writeFileSync(path.join(OUT, `f-old-${gid}.json`), JSON.stringify(g)); n++; }
  report.seasons[s] = { ...st, games: n };
  console.log(`${s}: ${n} games; ${st.refilled} team-games read again from the box score, ${st.scoringOnly || 0} kept for scoring only, ${st.leftOut} left out; unknown: ${Object.entries(st.nulls).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`);
}
if (before) { report.seasons = { ...before.seasons, ...report.seasons }; const mine = new Set(Object.keys(report.seasons).filter((s) => +s.slice(0, 4) >= FROM && +s.slice(0, 4) <= TO)); report.leftOut = [...(before.leftOut || []).filter((x) => !mine.has(x.slice(0, 7))), ...report.leftOut]; report.wl = [...(before.wl || []).filter((x) => !mine.has(x.slice(0, 7))), ...report.wl]; }
fs.writeFileSync(path.join(LOGS, "report.json"), JSON.stringify(report, null, 1));
console.log(`records against the Guide: ${report.wl.length ? report.wl.join("; ") : "every team-season matches"}; left out: ${report.leftOut.length}`);
for (const x of report.leftOut.slice(0, 20)) console.log(`  ${x}`);
