/**
 * The data behind the feat boards and live streaks (0.142): docs/data/featlive.json, read by NBA Live through the bridge
 * (featChecks, streakChecks) and by the site's storylines. Pure: no I/O. The rules are src/records/featlive.js.
 *
 *   buildFeatLive({ file, pg, names, tonightTeams, notesFacts }) -> { v, asOf, through, boards, pre, streaks, teamStreaks, teamEnded, problems }
 *
 * file: src/data/feat-boards-<date>.json (the user's screenshots, counts through file.asOf), merged by the build with any
 * later such file (0.142.1: a board from our own box scores, `since` 1993-94, `from` "ours", its own `asOf`). pg: this season's games per
 * player (src/situations/trends.js playerGames, Cup final left out). A board row's count now = the screenshot's + his
 * qualifying games since file.asOf; `games` names those games so NBA Live never counts tonight's twice.
 */
import { qualifies, featNext, streakMet } from "./featlive.js";
import { strictKey } from "./guide.js";
import { noteStreak } from "../anticipate/prep.js";
import { TEAMS } from "../teams.js";
import { walkStreak, appeared } from "./gpstreak.js";
import { careerGames, longRuns, countable, testsKey, RUN_FEATS, runsDated, splitOf } from "./streakbars.js";

const SEASON_NOW = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7), s = m >= 8 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, "0")}`; };

export const HOLDS = { wide: 3 };   // games ahead of the next name at which one more is "adding to a record he holds by a wide margin" (Claude's number, 0.370.153)

export function buildFeatLive({ file, pg, names = {}, tonightTeams = null, notesFacts = null, games = null, gpBase = null, gpZero = null, logs = null, gpPast = null, nowTeam = null }) {
  const problems = [];
  const through = Object.values(pg).reduce((m, gs) => (gs.length && gs[gs.length - 1].d > m ? gs[gs.length - 1].d : m), "");
  const season = through ? SEASON_NOW(through) : null;
  // This season's players by name (two players with one name: neither is matched).
  const byKey = new Map();
  for (const id of Object.keys(pg)) { const k = strictKey(names[id] || id); byKey.set(k, byKey.has(k) ? null : id); }
  const idOf = (name) => byKey.get(strictKey(name)) ?? null;
  const teamOf = (id) => { const gs = pg[id] || []; return gs.length ? gs[gs.length - 1].team : null; };

  const boards = {}, pre = [];
  for (const [key, b] of Object.entries(file.boards || {})) {
    const asOf = b.asOf || file.asOf;   // 0.142.1: boards from more than one file, each through its own date
    const rows = (b.rows || []).map(([name, from, to, count, atLeast]) => {
      const id = idOf(name), gs = id ? pg[id] : null, al = atLeast ? { atLeast: true } : {};
      if (!gs) return { name, now: count, base: count, ...al };
      const q = gs.filter((g) => qualifies(b, g));
      const since = q.filter((g) => g.d > asOf);
      // The list's last season with such a game against our box scores: a misread count or filter shows here.
      const upTo = q.filter((g) => g.d <= asOf);
      if (upTo.length && to !== season) problems.push(`${key}: ${name} has ${upTo.length} such game${upTo.length > 1 ? "s" : ""} this season by ${asOf} but the list says his last was ${to}`);
      if (!upTo.length && to === season) problems.push(`${key}: ${name}'s last such game is this season on the list, none in our box scores by ${asOf}`);
      return { name, id, team: teamOf(id), live: true, base: count, now: count + since.length, games: since.map((g) => g.gameId), season: q.length, gp: gs.length, ...al };
    });
    boards[key] = { label: b.label, one: b.one, short: b.short, min: b.min, ...(b.max ? { max: b.max } : {}), ...(b.td ? { td: true } : {}), ...(b.caveat ? { caveat: b.caveat } : {}),
      asOf, ...(b.since ? { since: b.since } : {}), ...(b.from ? { from: b.from } : {}),
      complete: !!b.complete, floor: rows.length ? Math.min(...rows.map((r) => r.base)) : null, rows };
    // Pre-game: what his next one would do, for a player whose team plays tonight.
    for (const r of rows) {
      if (!r.live || (tonightTeams && !tonightTeams.has(r.team))) continue;
      const n = featNext(boards[key], r);
      // Worth a line: a count of 3 or more, and something he does now (a game like it this season), or a record.
      // 0.162.0 (the user, 11/25: "Why are those players without one this season displayed? It feels akin to saying a
      // players next 100 point game will be their first"): no longer "or the top 10". On a rare list three or four career
      // games is already the top 10, so nearly everyone on it had a line: LeBron James five on 11/25, none this season,
      // his last 3-steal, 3-block, 3-three game in 2014-15. NBA Live's live card reads the boards, not these lines.
      // 0.370.153 (the user, 12/28/26, of "Stephen Curry: his next 35-point game with 5+ threes would be his 160th, adding to
      // his NBA record (James Harden is next with 122)", 7th in its game: "he currently has the record and by a wide margin
      // that if he achieved it tonight, it wouldn't have a meaningful impact ... not impressive if they get another"): one
      // more for a holder who is HOLDS.wide or more ahead moves nobody, so it is not scored as a record (it keeps how often
      // he does it) and does not earn a line by itself when he has none this season. Taking or tying a record, and a
      // holder fewer than HOLDS.wide ahead, are scored as before. NBA Live's live card reads the boards, not these lines.
      const lead = n && n.s.wasLeading && n.top ? r.now - n.top.now : null, adds = lead != null && lead >= HOLDS.wide, rec = !!n && n.record && !adds;
      if (!n || n.after < 3 || !(r.season > 0 || rec)) continue;
      pre.push({ board: key, id: r.id, name: r.name, team: r.team, now: r.now, place: n.place, record: n.record, line: `${n.line} (${r.season ? `${r.season} of his ${r.gp} games this season` : `none in his ${r.gp} games this season`})`,
        // Scored with the storylines' other lines (a night's eighth is about 4.8): a record he holds and does often makes it;
        // a long shot (none this season) doesn't.
        ...(lead != null ? { lead } : {}),
        score: 3 + (rec ? (r.season ? 1.2 : 0.4) : adds || n.place == null ? 0 : n.place <= 5 ? 0.6 : n.place <= 10 ? 0.3 : 0) + Math.min(1, r.gp ? (r.season / r.gp) * 3 : 0) });
    }
  }

  // ---- streaks still going entering tonight ----
  const streaks = [];
  // (a) Lists of the longest runs (a made three; 0.370.125: 20+ points): a run that was going on the list's date is
  // carried on by our box scores, and (0.370.125, the user's decision of 12/24 that the Command Center owns streak cards;
  // NBA Live's own made-three card started at 70, the list's last row) a run that reaches the list after it was made is
  // a list run too, from our own count of his games. Each row stands at its length now: a run that ended since the
  // list's date keeps the games it added, and one that began and ended since is a row.
  const career = logs ? careerGames(logs, pg) : null;
  for (const [key, S] of Object.entries(file.streaks || {})) {
    const tests = [{ k: Object.keys(S.min)[0], min: Object.values(S.min)[0] }], asOf = S.asOf || file.asOf;
    const rows = S.rows.map(([name, team, n, start, end, active]) => ({ name, team, n, start, end, active }));
    const floor = Math.min(...rows.map((x) => x.n)), going = [], fromFile = new Set();
    for (const r of rows.filter((x) => x.active)) {
      const id = idOf(r.name), gs = id ? pg[id] : null;
      if (id) fromFile.add(String(id));
      if (!gs) { problems.push(`streak ${key}: ${r.name} not matched this season`); continue; }
      const lastIn = gs.filter((g) => g.d <= asOf).pop();
      if (lastIn && lastIn.d !== r.end) { problems.push(`streak ${key}: ${r.name}'s list run ends ${r.end}, his last game by ${asOf} is ${lastIn.d}`); continue; }
      const after = gs.filter((g) => g.d > asOf);
      const broke = after.findIndex((g) => !streakMet(tests, g));
      if (broke >= 0) { r.n += broke; if (broke) r.end = after[broke - 1].d; r.active = false; continue; }   // ended since the list: nothing live, its last games counted
      r.n += after.length; r.id = id; r.last = gs[gs.length - 1].d; going.push(r);
    }
    const table = rows.slice();
    if (career) for (const id of Object.keys(pg)) {
      if (fromFile.has(String(id))) continue;                        // his run is the list's own row
      for (const x of runsDated(career[id], tests)) {
        if (x.n < floor || !(x.end > asOf)) continue;                // on the list already, or not long enough for it
        const row = { name: names[id] || String(id), n: x.n, start: x.start, end: x.end, active: !!x.active, id: String(id), last: x.end, ours: true };
        table.push(row); if (x.active) going.push(row);
      }
    }
    for (const r of going) {
      const cg = career && career[r.id], sp = cg && cg.length >= r.n && cg[cg.length - r.n].d === r.start ? splitOf(cg, r.n) : null;
      streaks.push({ id: r.id, name: names[r.id] || r.name, team: teamOf(r.id), tests, label: S.label, n: r.n, source: "list", since: S.since,
        list: table.filter((x) => x !== r).map((x) => ({ name: x.name, n: x.n, start: x.start, end: x.end })), last: r.last,
        ...(S.ever ? { ever: true } : {}), ...(S.title ? { title: S.title } : {}), ...(S.foot ? { foot: S.foot } : {}), ...(sp ? { seasons: sp } : {}) });
    }
  }
  // (b) 0.166.0 (the user, 11/25, on "Kyle Kuzma — 10+ points in 6 straight games": "a six game streak of 10+ points
  // doesn't warrant an alert … sliding scale if you will"): every player's runs, weighed by how rare their length is
  // (src/records/streakbars.js: a run counts once it is as long as the 50th-longest of its kind since 2016-17). The count
  // runs across seasons (Karl-Anthony Towns's double-doubles: 20 entering 11/25, where this season alone gave 16 and a
  // second card beside NBA Live's own "21 straight, dating to last season"). A run a team's notes name is weighed the
  // same way, whatever its tests; one that can't be counted in the history (starts) gets no live card. Before 0.166.0
  // any notes run of three games was followed.
  const seen = new Set(streaks.map((s) => `${s.id}|${testsKey(s.tests)}`));
  const inFeats = new Set(RUN_FEATS.map((f) => testsKey(f.tests))), extra = [], unweighed = [];
  for (const [, facts] of Object.entries(notesFacts?.teams || {})) for (const f of facts || []) {
    const id = f.playerId && String(f.playerId), st = id && pg[id] ? noteStreak(f.text) : null;
    if (!st) continue;
    if (!countable(st.tests)) { unweighed.push(`${names[id] || f.player}: ${st.label}`); continue; }
    extra.push({ id, tests: st.tests, label: inFeats.has(testsKey(st.tests)) ? RUN_FEATS.find((x) => testsKey(x.tests) === testsKey(st.tests)).label : st.label, note: f.text });
  }
  const long = logs ? longRuns({ career: careerGames(logs, pg), pg, names, teamOf, extra }) : { runs: [], bars: {}, leaders: {} };
  for (const r of long.runs) { const key = `${r.id}|${testsKey(r.tests)}`; if (seen.has(key)) continue; seen.add(key); streaks.push({ ...r, name: names[r.id] || r.name }); }

  // (c) Team runs in the notes: wins over one opponent (home or not), 100+ points against one opponent, wins when holding
  // the opponent to N or fewer. The notes' count, carried on by this season's games since the date it is as of.
  const teamStreaks = [], teamEnded = [];
  const teamGames = teamGamesOf(pg);
  for (const [team, facts] of Object.entries(notesFacts?.teams || {})) for (const f of facts || []) {
    if (f.playerId) continue;
    const t = teamStreakOf(f.text, team);
    if (!t) continue;
    const asOf = t.asOf ? `${through.slice(0, 4)}-${t.asOf}` : f.firstSeen ? prevDay(f.firstSeen) : null;
    if (!asOf) continue;
    let n = t.n, ended = false;
    for (const g of (teamGames[team] || []).filter((g) => g.d > asOf)) {
      if ((t.kind === "winVs" || t.kind === "ptsVs") && (g.opp !== t.opp || (t.home && !g.home))) continue;
      if (t.kind === "winHolding" && g.them > t.max) continue;
        const ok = t.kind === "ptsVs" ? g.us >= t.min : g.us > g.them;
      if (ok) n++; else { ended = { d: g.d, us: g.us, them: g.them, opp: g.opp }; break; }
    }
    if (ended) { teamEnded.push({ team, label: t.label, n, ...ended }); continue; }   // over since the notes' count
    teamStreaks.push({ ...t, team, n, asOf, note: f.text });
  }
  // (d) 0.142.6: consecutive games played, every active player (the user, 11/23, with San Antonio's table: "maybe it can
  // be tested against the box scores to confirm the length"). Last season's runs (src/data/games-played-streaks-*.json)
  // carried through this season's games, DNPs included (`games`: the results store's rows).
  const ironman = games && gpBase ? gamesPlayedRuns(games, gpBase, season, gpZero, gpPast, nowTeam) : [];
  // (0.370.25: not while he is between teams: no game is his to play or miss until his first for the new one, so no live card)
  for (const r of ironman.slice(0, 12)) if (r.n >= 50 && !r.between && !streaks.some((x) => x.id === r.id && x.tests.includes("play")))
    streaks.push({ id: r.id, name: names[r.id] || r.name, team: r.team, tests: ["play"], label: "a game played", n: r.n, source: "gp", rank: r.rank,
      list: ironman.slice(0, 12).filter((x) => x.id !== r.id).map((x) => ({ name: names[x.id] || x.name, n: x.n })), last: r.last });
  return { v: 1, asOf: file.asOf, through, source: file.source, boards, pre: pre.sort((a, b) => b.score - a.score), streaks, bars: long.bars, leaders: long.leaders, unweighed, teamStreaks, teamEnded, ironman: ironman.slice(0, 25),
    // 0.146.0: every active run [espn id, games, last game], for checking the notes' own games-played lines (src/notes/facts.js)
    gpRuns: ironman.map((r) => [r.id, r.n, r.last]),
    // 0.331.0 (the user, 12/14: "Does command center have a table for longest active consecutive games played"; "Sure"): the
    // same runs for the Trends page's table, [espn id, name, team, games, the run's first game, his last missed game this
    // season (null: none), his last game]
    gpTable: ironman.map((r) => [r.id, names[r.id] || r.name, r.team, r.n, r.since || null, r.broke || null, r.last]), problems };
}

/**
 * Every player's current consecutive-games-played run: [{ id, name, team, n, rank, last, broke, since }], longest first.
 * 0.331.0: `since`, the first game of the run. A run is games he played with none missed between, so it is his n-th most
 * recent game: among this season's when the run began this season, else counted back through his earlier games
 * (gpPast(id): the dates of his regular-season games before this season, oldest first; null when they are not on hand).
 */
// 0.370.25: nowTeam(id), his team today when it is not the team of his last game (the build's roster read; "FA" for none).
// His run then stands as it was at his last game, under his team now, marked `between` (with `was`) until he plays for it.
// A player on no team is not listed (his run is still his if he signs).
export function gamesPlayedRuns(games, gpBase, season, gpZero = null, gpPast = null, nowTeam = null) {
  // 0.142.7: in for a few seconds with 0 minutes and nothing in the box still counts: the store's z, and for games read
  // before z existed, src/data/zero-minute-games-*.json ([gameId, date, team, id, name]).
  const zero = new Set((gpZero?.rows || []).map((r) => `${r[0]}|${r[3]}`));
  const base = new Map((gpBase.rows || []).map(([id, name, n, team]) => [String(id), { name, n, team }]));
  const teamGames = {}, apps = {};
  for (const g of [...games].filter((g) => g.hs != null && !g.cupFinal).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)))) {
    for (const t of [g.h, g.a]) (teamGames[`${t}|${season}`] ??= []).push({ d: g.d, gid: String(g.id) });
    for (const [id, v] of Object.entries(g.pl || {})) {
      if (!appeared(v[1], v[2], v.slice(3, 18), (g.z || []).includes(id) || zero.has(`${g.id}|${id}`))) continue;
      (apps[id] ??= []).push({ d: g.d, gid: String(g.id), team: v[0] === 0 ? g.h : g.a, season });
    }
  }
  const out = [];
  for (const [id, A] of Object.entries(apps)) {
    const b = base.get(id);
    const lastTeam = A[A.length - 1].team, now = nowTeam ? nowTeam(id) : null, left = !!now && now !== lastTeam;
    const { n, broke } = walkStreak(A, teamGames, { start: b ? b.n : 0, left });
    let since = null;
    if (n > 0 && n <= A.length) since = A[A.length - n].d;
    else if (n > A.length && gpPast) { const P = gpPast(id) || [], k = n - A.length; since = k <= P.length ? P[P.length - k] : null; }
    if (n > 0 && !(left && now === "FA")) out.push({ id, name: b?.name || id, team: left ? now : lastTeam, n, last: A[A.length - 1].d, broke, since, ...(left ? { between: true, was: lastTeam } : {}) });
  }
  out.sort((a, b) => b.n - a.n);
  out.forEach((r, i) => { r.rank = 1 + out.filter((x) => x.n > r.n).length; });
  return out;
}

function prevDay(d) { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); }

/** Each team's games this season from the player lines: { TRI: [{ d, gameId, opp, home, us, them }] } (final scores from the box). */
function teamGamesOf(pg) {
  const G = {};
  for (const gs of Object.values(pg)) for (const g of gs) {
    const k = `${g.team}|${g.gameId}`;
    const x = (G[k] ??= { team: g.team, d: g.d, gameId: g.gameId, opp: g.opp, home: g.home, us: 0, win: g.win });
    x.us += g.pts || 0;
  }
  const out = {};
  for (const x of Object.values(G)) (out[x.team] ??= []).push(x);
  for (const L of Object.values(out)) for (const x of L) { const o = (out[x.opp] || []).find((y) => y.gameId === x.gameId); x.them = o ? o.us : null; }
  for (const L of Object.values(out)) L.sort((a, b) => a.d.localeCompare(b.d));
  return out;
}

const MONTHS = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12" };
const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
/** A team run in a notes sentence, or null. Nicknames and cities name the opponent ("against Utah", "against the Rockets"). */
export function teamStreakOf(text, team) {
  const t = String(text || "");
  const num = (w) => (/^\d+$/.test(w) ? +w : NUM[String(w).toLowerCase()] ?? null);
  const opp = (w) => {
    const s = String(w || "").replace(/^the\s+/i, "").replace(/[.,;:]+$/, "").trim().toLowerCase();
    for (const [tri, T] of Object.entries(TEAMS)) if (tri !== team && (T.nick.toLowerCase() === s || T.city.toLowerCase() === s || `${T.city} ${T.nick}`.toLowerCase() === s)) return tri;
    return null;
  };
  const dm = /\b(?:on|as of|through)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(\d{1,2})\b/i.exec(t);
  const asOf = dm ? `${MONTHS[dm[1].toLowerCase()]}-${dm[2].padStart(2, "0")}` : null;
  let m = /\bwon (\w+) (?:consecutive|straight) (home )?games (?:against|vs\.?|over) ((?:the )?[A-Z][\w.]*(?: [A-Z][\w.]*)?)/.exec(t);
  if (m && num(m[1]) && opp(m[3])) return { kind: "winVs", n: num(m[1]), opp: opp(m[3]), home: !!m[2], asOf, label: `${m[2] ? "home " : ""}wins over the ${TEAMS[opp(m[3])].nick}` };
  m = /\bscored (\d+)\+ points in (\w+) (?:consecutive|straight) games (?:against|vs\.?) ((?:the )?[A-Z][\w.]*(?: [A-Z][\w.]*)?)/.exec(t);
  if (m && num(m[2]) && opp(m[3])) return { kind: "ptsVs", n: num(m[2]), min: +m[1], opp: opp(m[3]), asOf, label: `games with ${m[1]}+ points against the ${TEAMS[opp(m[3])].nick}` };
  m = /\bwon (\w+) (?:consecutive|straight) games when holding (?:opponents|their opponents|teams) to (\d+) points or (?:fewer|less)/.exec(t);
  if (m && num(m[1])) return { kind: "winHolding", n: num(m[1]), max: +m[2], asOf, label: `wins when holding the opponent to ${m[2]} or fewer` };
  return null;
}
