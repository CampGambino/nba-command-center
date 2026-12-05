// Quarter box scores, step 2: each player's line in each period, rebuilt from the plays fetch-pbp.mjs saved,
// and checked against NBA.com's own full-game line (leaguegamelog). A game "adds up" when every player's
// period lines sum to his full-game line in every stat kept.
//
//   node tools/quarters/build-quarters.mjs --in /home/claude/work/pbp --season 1996-97 [--out <dir>]
//
// Out: <out>/quarters-<season>.json.gz:
//   { season, cols, games: { <gameId>: { d, type: "reg"|"po", home, away, score: [[h,a] per period],
//       ok, p: { <playerId>: { t: team, off?: [stats that don't add up], q: [[period, ...cols], ...] } } } }, names, check }
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg("--in"), SEASON = arg("--season"), OUT = arg("--out", IN);
export const COLS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov", "oreb"];
const CHECK = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "tov", "oreb"];
const LOGK = { pts: "PTS", reb: "REB", ast: "AST", stl: "STL", blk: "BLK", fg3m: "FG3M", fg3a: "FG3A", fgm: "FGM", fga: "FGA", ftm: "FTM", fta: "FTA", tov: "TOV", oreb: "OREB" };
// players NBA.com now lists under a later name, while the old plays still use the earlier one
const RENAMED = { kanter: "freedom", poltl: "poeltl" };
// suffixes come and go ("Martin Jr." in the plays, "KJ Martin" in the log), so names are compared without them
const SUFFIX = /,?\s+(Jr|Sr|II|III|IV)\.?\s*$/i;
const bare = (s) => norm(String(s || "").replace(SUFFIX, ""));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/gi, "").toLowerCase();

const dir = path.join(IN, SEASON);
const box = {}, names = {}, meta = {};
for (const k of ["reg", "po"]) {
  const f = path.join(dir, `log-${k}.json`); if (!fs.existsSync(f)) continue;
  const L = JSON.parse(fs.readFileSync(f, "utf8")), h = Object.fromEntries(L.headers.map((x, i) => [x, i]));
  for (const r of L.rows) {
    const g = r[h.GAME_ID], pid = String(r[h.PLAYER_ID]), team = r[h.TEAM_ABBREVIATION];
    (box[g] ??= {})[pid] = { team, ...Object.fromEntries(CHECK.map((c) => [c, r[h[LOGK[c]]] ?? 0])) };
    names[pid] = r[h.PLAYER_NAME];
    const m = (meta[g] ??= { d: r[h.GAME_DATE], type: k });
    const mu = r[h.MATCHUP]; // "BOS vs. CHI" (home) or "BOS @ CHI" (away)
    if (mu.includes(" vs. ")) { m.home = team; m.away = mu.split(" vs. ")[1]; } else if (mu.includes(" @ ")) { m.away = team; m.home = mu.split(" @ ")[1]; }
  }
}

const games = {}, miss = {}; let ok = 0, n = 0, missing = 0, unresolved = 0;
for (const g of Object.keys(meta).sort()) {
  const f = path.join(dir, "g", `${g}.json.gz`);
  if (!fs.existsSync(f)) { missing++; continue; }
  const P = JSON.parse(zlib.gunzipSync(fs.readFileSync(f))), ix = Object.fromEntries(P.cols.map((c, i) => [c, i]));
  const roster = box[g] || {};
  const teamOf = {}; for (const [pid, b] of Object.entries(roster)) teamOf[pid] = b.team;
  // surnames as the plays write them, per team
  const seenName = {};
  for (const a of P.a) if (a[ix.personId] && a[ix.playerName]) seenName[String(a[ix.personId])] = a[ix.playerName];
  const line = {}; // pid -> period -> stats
  const add = (pid, per, k, v = 1) => { pid = String(pid); const L = ((line[pid] ??= {})[per] ??= Object.fromEntries(COLS.map((c) => [c, 0]))); L[k] += v; };
  const astCount = {};
  const lastReb = {};
  const score = {};
  for (const a of P.a) {
    const per = a[ix.period], pid = a[ix.personId], desc = a[ix.description] || "", type = a[ix.actionType], team = a[ix.teamTricode];
    if (a[ix.scoreHome] !== "" && a[ix.scoreHome] != null) score[per] = [+a[ix.scoreHome], +a[ix.scoreAway]];
    const isP = pid && roster[String(pid)];
    if (type === "Made Shot" && isP) {
      const three = /3PT/.test(desc);
      add(pid, per, "fgm"); add(pid, per, "fga"); add(pid, per, "pts", three ? 3 : 2);
      if (three) { add(pid, per, "fg3m"); add(pid, per, "fg3a"); }
      const m = desc.match(/\(([^()]+?) (\d+) AST\)/);
      if (m) {
        // "Longley", or "B. Thompson" when two teammates share the surname
        // "Jo. Howard", "Da. Jones": more letters of the first name when one isn't enough; "Yao": family name first
        const ini = m[1].match(/^([A-Z][a-z]*)\. (.+)$/), num = +m[2];
        const want = RENAMED[norm(ini ? ini[2] : m[1])] || norm(ini ? ini[2] : m[1]);
        const words = (q) => String(names[q] || "").split(/\s+/).map(norm);
        const mates = Object.keys(roster).filter((q) => teamOf[q] === teamOf[String(pid)] && q !== String(pid) && (!ini || norm(names[q]).startsWith(norm(ini[1]))));
        // closest match first: the name the plays use for him, then the end of his full name, then any word of it
        const wantBare = bare(ini ? ini[2] : m[1]);
        let cands = [(q) => norm(seenName[q]) === want, (q) => norm(names[q]).endsWith(want), (q) => bare(seenName[q]) === wantBare, (q) => bare(names[q]).endsWith(wantBare), (q) => words(q).includes(want)].map((f) => mates.filter(f)).find((c) => c.length) || [];
        // "Mark Morris" / "Marc Morris": the twins, told apart by the start of the first name, no period
        const two = !ini && !cands.length || cands.length > 1 ? m[1].match(/^([A-Z][a-z]+) (.+)$/) : null;
        if (two) { const c3 = Object.keys(roster).filter((q) => teamOf[q] === teamOf[String(pid)] && q !== String(pid) && norm(names[q]).startsWith(norm(two[1])) && words(q).includes(norm(two[2]))); if (c3.length) cands = c3; }
        if (cands.length > 1) { const c2 = cands.filter((q) => (astCount[q] || 0) + 1 === num); if (c2.length) cands = c2; }
        if (cands.length === 1) { add(cands[0], per, "ast"); astCount[cands[0]] = (astCount[cands[0]] || 0) + 1; } else { unresolved++; if (process.env.QDEBUG) console.log("assist?", g, m[1], teamOf[String(pid)], cands.map((q) => names[q]).join("/")); }
      }
    } else if (type === "Missed Shot" && isP) {
      add(pid, per, "fga"); if (/3PT/.test(desc)) add(pid, per, "fg3a");
    } else if (type === "Free Throw" && isP) { // a made one carries his running points; a bare "Free Throw 1 of 1" doesn't count
      add(pid, per, "fta"); if (!/^MISS /.test(desc) && /\(\d+ PTS\)/.test(desc)) { add(pid, per, "ftm"); add(pid, per, "pts"); }
    } else if (type === "Rebound" && isP) {
      add(pid, per, "reb");
      const m = desc.match(/Off:(\d+) Def:(\d+)/);
      // offensive ones from his running count: the count can jump by 2 on one row and repeat on the next
      if (m) { const was = lastReb[pid] || [0, 0]; if (+m[1] > was[0]) add(pid, per, "oreb", +m[1] - was[0]); lastReb[pid] = [Math.max(+m[1], was[0]), Math.max(+m[2], was[1])]; }
    } else if (type === "Turnover" && isP) {
      add(pid, per, "tov");
    } else if (isP && / STEAL \(\d+ STL\)/.test(desc)) add(pid, per, "stl");
    else if (isP && / BLOCK \(\d+ BLK\)/.test(desc)) add(pid, per, "blk");
  }
  // check against the full-game line
  let good = true; const offBy = {};
  for (const [pid, b] of Object.entries(roster)) {
    const tot = Object.fromEntries(COLS.map((c) => [c, 0]));
    for (const L of Object.values(line[pid] || {})) for (const c of COLS) tot[c] += L[c];
    for (const c of CHECK) if (tot[c] !== b[c]) { good = false; miss[c] = (miss[c] || 0) + 1; (offBy[pid] ??= []).push(c); if (process.env.QDEBUG) console.log(g, names[pid], c, "plays", tot[c], "box", b[c]); }
  }
  n++; if (good) ok++;
  const m = meta[g];
  const pers = Object.keys(score).map(Number).sort((a, b) => a - b);
  games[g] = {
    d: m.d, type: m.type, home: m.home, away: m.away, ok: good,
    score: pers.map((p, i) => { const s = score[p], prev = i ? score[pers[i - 1]] : [0, 0]; return [s[0] - prev[0], s[1] - prev[1]]; }),
    // per player: t team; off: the stats whose period lines don't sum to his full-game line (don't use those); q: [period, ...cols]
    p: Object.fromEntries(Object.entries(line).filter(([pid]) => roster[pid]).map(([pid, byPer]) => [pid, { t: teamOf[pid], ...(offBy[pid] ? { off: offBy[pid] } : {}), q: Object.entries(byPer).map(([per, L]) => [+per, ...COLS.map((c) => L[c])]) }])),
  };
}
const check = { games: n, addUp: ok, missingPlays: missing, unresolvedAssists: unresolved, playerGamesOffBy: miss };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `quarters-${SEASON}.json.gz`), zlib.gzipSync(JSON.stringify({ season: SEASON, cols: ["period", ...COLS], games, names, check })));
console.log(SEASON, JSON.stringify(check));
