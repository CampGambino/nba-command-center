/**
 * NBA.com's own scoring by type and shot chart (0.300.0; ruling 8, the user, 12/8: "best case would be to get these stats
 * straight from nba.com. right now I think we are fudging the numbers based on shot chart from players to place them in
 * those areas. the paint shouldn't have any different definitions: it's the painted area below and around the free throw
 * line. i think we also calculated points within 5 feet, and that is entirely dependent on shot chart location, which in
 * itself is faulty"; his "try", 11:34 PM).
 *
 * Until now these were counted here from ESPN: a player's paint, second-chance and off-turnover points from ESPN's
 * play-by-play (src/espn/misc.js: a made two inside a box drawn on ESPN's whole-foot coordinates), and shots within 5 feet
 * from the play text's distance or those coordinates (src/gameflow/stats.js zoneOf). tools/fetch-rotations.mjs now reads
 * NBA.com's answers for each game (boxscoremiscv3, shotchartdetail) into history/nbacom/<season>/g-<id>.json, and the
 * build takes NBA.com's numbers wherever a game has them.
 *
 *   scoringOf(json)        boxscoremiscv3 -> { TRI: { t: [paint, fb, pot, sc], p: [[personId, name, paint, fb, pot, sc]] } }
 *   shotsOf(json, triOf)   shotchartdetail -> { TRI: [[personId, name, ...SHOT_COLS]] }
 *   matchFiles(rows, files)          each results row's NBA.com file (same teams, in date order, each file once)
 *   applyNbaScoring(rows, files, names)   NBA.com's numbers on the rows' m / mp (what edges.js reads)
 *   nbaZones(rows, files, names)     the shot zones (history/shotzones.json's shape) from NBA.com's charts
 *
 * How they compare with what was counted here (the season's first 340 games, read 12/9): team totals equal ESPN's in 654
 * of 678 team-games for the paint and 606 for second-chance points (0.09 and 0.20 a game apart on average); NBA.com's
 * players add up to its team totals in all 678; a player's paint points equal the play-by-play count in 5,703 of 5,894
 * player-games. Zion Williamson's 15.5 a game in the paint (the 12/7 notes: "2nd") is 15.5 both ways.
 */
// made and tried: every shot (to hold the chart against the box score), less than 5 feet, threes, corner threes, the
// restricted area, the paint. SHOTS_V marks a file's shots as counted this way (a file with another is read again).
export const SHOT_COLS = ["fgM", "fgA", "lt5M", "lt5A", "fg3M", "fg3A", "c3M", "c3A", "raM", "raA", "paintM", "paintA"], SHOTS_V = 2;

/** boxscoremiscv3 -> { TRI: { t: [paint, fb, pot, sc], p: [[personId, name, paint, fb, pot, sc]] } } or null. */
export function scoringOf(j) {
  const B = j?.boxScoreMisc; if (!B) return null;
  const out = {}, four = (x) => [x?.pointsPaint, x?.pointsFastBreak, x?.pointsOffTurnovers, x?.pointsSecondChance];
  for (const side of ["homeTeam", "awayTeam"]) {
    const T = B[side]; if (!T?.teamTricode || !T.statistics) continue;
    const t = four(T.statistics); if (t.some((v) => typeof v !== "number")) continue;
    out[T.teamTricode] = { t, p: (T.players || []).filter((p) => p.personId && p.statistics?.minutes).map((p) => [String(p.personId), `${p.firstName} ${p.familyName}`.trim(), ...four(p.statistics).map((v) => v ?? 0)]) };
  }
  return Object.keys(out).length ? out : null;
}

/** shotchartdetail -> { TRI: [[personId, name, ...SHOT_COLS]] } or null. "Less than 5 feet" is NBA.com's own bucket
 *  (SHOT_DISTANCE, whole feet rounded down, under 5); the zones are NBA.com's SHOT_ZONE_BASIC. */
export function shotsOf(j, triOf = {}) {
  const rs = (j?.resultSets || []).find((x) => /shot_chart_detail/i.test(x.name)); if (!rs) return null;
  const I = Object.fromEntries(rs.headers.map((h, i) => [h, i])), P = {};
  for (const r of rs.rowSet) {
    const tri = triOf[r[I.TEAM_ID]]; if (!tri) continue;
    const k = `${tri}|${r[I.PLAYER_ID]}`, row = P[k] || (P[k] = [tri, String(r[I.PLAYER_ID]), r[I.PLAYER_NAME], ...SHOT_COLS.map(() => 0)]);
    const made = r[I.SHOT_MADE_FLAG] ? 1 : 0, z = r[I.SHOT_ZONE_BASIC], three = /3PT/.test(r[I.SHOT_TYPE]);
    const add = (c) => { row[3 + c * 2 + 1]++; row[3 + c * 2] += made; };
    add(0);
    if (!three && r[I.SHOT_DISTANCE] < 5) add(1);
    if (three) add(2);
    if (z === "Left Corner 3" || z === "Right Corner 3") add(3);
    if (z === "Restricted Area") add(4);
    if (z === "Restricted Area" || z === "In The Paint (Non-RA)") add(5);
  }
  const out = {};
  for (const [tri, ...row] of Object.values(P)) (out[tri] ??= []).push(row);
  return Object.keys(out).length ? out : null;
}

const norm = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\.?$/g, "").replace(/[^a-z]/g, "");
const DAY = 864e5, daysApart = (a, b) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY);
/** A file's two teams: its home and away, or the teams its numbers are filed under (a neutral-site game has no home team
 *  on NBA.com's list: Mexico City, 11/7/26). */
const teamsOf = (f) => (f.home && f.away ? [f.home, f.away] : [...new Set([f.home, f.away, ...Object.keys(f.misc || {}), ...Object.keys(f.shots || {})].filter(Boolean))]);

/**
 * Each results row's NBA.com file: Map(row -> file). A file is one game's, so it is given to one row.
 *
 * 0.370.2 (the home page review of 12/17, finding 1): this took, for each row, the first file of the same two teams
 * within a day, so the second night of a back-to-back between the same two teams (POR-OKC 11/10 and 11/11, POR-MIN
 * 11/16 and 11/17) got the first night's file: Portland's 25 points off turnovers on 11/11 were counted as the 11 of
 * 11/10, and the second file was never used. Now the games between two teams and their files are paired in date order,
 * each file once: the pairing with the most games paired, then the fewest days apart, a pair never more than a day
 * apart (ESPN's day and NBA.com's have not differed in this season's 398 games; the day either way stays for a late
 * game filed under the next day).
 */
export function matchFiles(rows, files) {
  const key = (t) => t.slice().sort().join("|"), by = new Map(), add = (k, at, x) => { const g = by.get(k) || by.set(k, { R: [], F: [] }).get(k); g[at].push(x); };
  for (const f of files) { const t = teamsOf(f); if (t.length === 2) add(key(t), "F", f); }
  for (const r of rows) add(key([r.h, r.a]), "R", r);
  const got = new Map(), byDate = (a, b) => String(a.d).localeCompare(String(b.d));
  for (const { R, F } of by.values()) {
    if (!R.length || !F.length) continue;
    const Rs = R.slice().sort(byDate), Fs = F.slice().sort(byDate);
    // best[i][j]: rows from i and files from j on -> [pairs, days apart, the pairs]; in date order, so two games never swap files
    const memo = new Map(), better = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] < b[1]);
    const go = (i, j) => {
      if (i >= Rs.length || j >= Fs.length) return [0, 0, null];
      const k = i * 1000 + j; if (memo.has(k)) return memo.get(k);
      let best = go(i + 1, j); const skip = go(i, j + 1); if (better(skip, best)) best = skip;
      const gap = daysApart(Rs[i].d, Fs[j].d);
      if (gap <= 1) { const t = go(i + 1, j + 1), c = [t[0] + 1, t[1] + gap, [Rs[i], Fs[j], t[2]]]; if (better(c, best) || (c[0] === best[0] && c[1] === best[1])) best = c; }
      memo.set(k, best); return best;
    };
    for (let p = go(0, 0)[2]; p; p = p[2]) got.set(p[0], p[1]);
  }
  // in the rows' own order, as before (nbaZones takes a player's team from his latest row)
  const out = new Map(); for (const r of rows) if (got.has(r)) out.set(r, got.get(r));
  return out;
}

/** One side's NBA.com player -> ESPN id, by name among the row's players on that side (then by surname and first letter). */
function idsBySide(r, side, names) {
  const ids = Object.entries(r.pl || {}).filter(([, p]) => p[0] === side).map(([id]) => id);
  // a name the two sites write in other orders ("Yang Hansen" on ESPN, "Hansen Yang" on NBA.com) is found either way
  const flip = (n) => String(n || "").trim().split(/\s+/).reverse().join(" ");
  const full = new Map(ids.flatMap((id) => [[norm(names[id]), id], [norm(flip(names[id])), id]]));
  const short = new Map(); for (const id of ids) { const w = String(names[id] || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\.?$/g, "").trim().split(/\s+/); const k = `${w[0]?.[0]}|${w.at(-1)}`; short.set(k, short.has(k) ? null : id); }
  return (name) => { const f = full.get(norm(name)); if (f) return f; const w = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\.?$/g, "").trim().split(/\s+/); return short.get(`${w[0]?.[0]}|${w.at(-1)}`) || null; };
}

/**
 * NBA.com's scoring by type on the results rows that have it: m = [home, away] team totals [paint, fb, pot, sc] (MISC_KEYS
 * order), mp = { espnId: [side, paint, sc, pot, fb] } (MISC_PLAYER_KEYS order, then fast break, which ESPN's play-by-play
 * never gave), mq = 1, ms = "nba". A row without an NBA.com file keeps ESPN's numbers. Changes the rows in place.
 * -> { rows: n with NBA.com's, of, unmatched: ["TRI name"] }
 */
export function applyNbaScoring(rows, files, names = {}) {
  const M = matchFiles(rows, files), unmatched = []; let n = 0;
  for (const [r, f] of M) {
    const H = f.misc?.[r.h], A = f.misc?.[r.a];
    if (!H || !A) continue;
    const mp = {};
    [[H, 0], [A, 1]].forEach(([T, side]) => { const id = idsBySide(r, side, names); for (const p of T.p) { const e = id(p[1]); if (e) mp[e] = [side, p[2], p[5], p[4], p[3]]; else unmatched.push(`${side ? r.a : r.h} ${p[1]}`); } });
    r.m = [H.t.slice(), A.t.slice()]; r.mp = mp; r.mq = 1; r.ms = "nba"; n++;
  }
  return { rows: n, of: rows.length, unmatched };
}

/**
 * The shot zones from NBA.com's charts, in history/shotzones.json's shape (src/gameflow/stats.js zones): teams[tri] =
 * [[date, opp, lt5M, lt5A, fg3M, fg3A, c3M, c3A, then the opponent's six]], players[espnId] = { name, team, g: [[date,
 * opp, six]] }. Only a game whose chart has every shot the box score has (each team's tries equal its box score's) is
 * used. -> { teams, players, games: [espnGameId], short: ["date TRI chart/box"] }
 */
export function nbaZones(rows, files, names = {}) {
  const M = matchFiles(rows, files), teams = {}, players = {}, games = [], short = [];
  const six = (x) => [x[4], x[5], x[6], x[7], x[8], x[9]];   // lt5, fg3, c3 (made, tried) from a shots row's counts
  for (const [r, f] of M) {
    if (f.sv !== 2 || !f.shots?.[r.h] || !f.shots?.[r.a]) continue;
    const sum = (t) => f.shots[t].reduce((a, p) => { SHOT_COLS.forEach((_, k) => (a[k] += p[2 + k])); return a; }, SHOT_COLS.map(() => 0));
    const SH = sum(r.h), SA = sum(r.a);
    if (SH[1] !== r.hb?.[1] || SA[1] !== r.ab?.[1]) { short.push(`${r.d} ${r.h} ${SH[1]}/${r.hb?.[1]} ${r.a} ${SA[1]}/${r.ab?.[1]}`); continue; }
    games.push(r.id);
    const t6 = (S) => [S[2], S[3], S[4], S[5], S[6], S[7]];
    (teams[r.h] ??= []).push([r.d, r.a, ...t6(SH), ...t6(SA)]);
    (teams[r.a] ??= []).push([r.d, r.h, ...t6(SA), ...t6(SH)]);
    [[r.h, r.a, 0], [r.a, r.h, 1]].forEach(([t, o, side]) => {
      const id = idsBySide(r, side, names), shot = new Map(f.shots[t].map((p) => [id(p[1]), p]));
      // every player who played, with or without a shot
      for (const [e, pl] of Object.entries(r.pl || {})) {
        if (pl[0] !== side || !(pl[2] > 0)) continue;
        const p = shot.get(e), P = (players[e] ??= { name: names[e] || e, team: t, g: [] });
        P.team = t; P.g.push([r.d, o, ...(p ? six(p) : [0, 0, 0, 0, 0, 0])]);
      }
    });
  }
  for (const L of Object.values(teams)) L.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  for (const P of Object.values(players)) P.g.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return { teams, players, games, short };
}

/**
 * The season's zones with NBA.com's games in place of the play-by-play's (`espn`: src/gameflow/stats.js zones; `nba`:
 * nbaZones): a team's or player's game that NBA.com's chart covers is NBA.com's, any other stays ESPN's. Players are then
 * kept as stats.js keeps them: the `keep` with the most made a game in each zone, 10+ games.
 */
export function mergeZones(espn, nba, keep = 40) {
  const teams = {}, players = {};
  for (const t of new Set([...Object.keys(espn?.teams || {}), ...Object.keys(nba?.teams || {})])) {
    const m = new Map((espn?.teams?.[t] || []).map((g) => [`${g[0]}|${g[1]}`, g]));
    for (const g of nba?.teams?.[t] || []) m.set(`${g[0]}|${g[1]}`, g);
    teams[t] = [...m.values()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  }
  for (const id of new Set([...Object.keys(espn?.players || {}), ...Object.keys(nba?.players || {})])) {
    const E = espn?.players?.[id], N = nba?.players?.[id], m = new Map((E?.g || []).map((g) => [g[0], g]));
    for (const g of N?.g || []) m.set(g[0], g);
    players[id] = { name: N?.name || E?.name, team: N?.team || E?.team, g: [...m.values()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))) };
  }
  const ZK = ["rim", "fg3", "c3"], zp = Object.entries(players).filter(([, x]) => x.g.length >= 10), kept = new Set();
  ZK.forEach((k, z) => zp.map(([id, x]) => [id, x.g.reduce((a, g) => a + g[2 + z * 2], 0) / x.g.length]).sort((a, b) => b[1] - a[1]).slice(0, keep).forEach(([id]) => kept.add(id)));
  return { keys: ZK, cols: ["date", "opp", "rimM", "rimA", "fg3M", "fg3A", "c3M", "c3A"], teams, players: Object.fromEntries([...kept].map((id) => [id, players[id]])), from: { nba: (nba?.games || []).length } };
}

/** The NBA.com game files of a season's folder (history/nbacom/<season>), regular season only. I/O through `fs`. */
export function readNbaFiles(dir, fs) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^g-\d+\.json$/.test(f)).map((f) => { try { return JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")); } catch { return null; } }).filter((j) => j && (j.misc || j.shots));
}
