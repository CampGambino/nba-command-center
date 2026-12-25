// Replay a real night through the NBA Live bridge (docs/bridge/cc-bridge.js) in a stand-in NBA Live: every game's ESPN
// play-by-play advanced minute by minute on the wall clock (games overlap as they did), the box score rebuilt from the plays
// at each minute, the bridge's checks run each minute, and every distinct card it fires counted. The Command Center's data
// files are the ones published before that night's first tip (git history of docs/data).
//
//   AS=2026-12-25 ONLY=SAS,NYK,… node tools/replay/bridge-replay.mjs 2026-12-18 --step 20     (0.370.87: a real night as a stand-in
//   for another day: every data file of the night says it is AS, the games kept are those with one of ONLY's teams, and
//   christmas.json is the working tree's when the night's commit has none; before this the tool answered christmas.json
//   with watch.json, so no replay could run the Christmas cards)
//   node tools/replay/bridge-replay.mjs 2026-12-02 [--step 60]     (0.246.1; needs the repo history back to that night: git fetch --shallow-since=…; BRIDGE=<file> tries another bridge, OUT=<dir> keeps its results apart)
//
// 0.370.117 (the code audit of 12/24: the tool that proved bridge v114 to v120 was a copy kept outside the repo, so a new
// chat could not rerun those replays). These are that copy's modes, all read from the environment:
//   ROOT=<clone>             the repo to read the night's data files and rules from (default: this one)
//   REPLAY_DIR=<dir>         where ESPN's summaries are cached and results written (default /home/claude/replay)
//   FEATLIVE=<file>          answer featlive.json with this file: a run file built by other code than the night's (v120)
//   REFRESH_AT=<ISO,ISO>     the page is refreshed at these times: a new bridge on the same localStorage; the cards
//                            standing before and three reads after are kept in <date>-snaps.json
//   REFRESH_WIPE=1           with it, localStorage is emptied too: a browser that never read the game
//   LAG=<seconds>            the play-by-play runs this far behind the box score
//   BAD=<espnId@ISO@reads@d> a box score that is wrong for that many reads from that time (a stat d too high)
//   TRACE=<key prefix>       follow the cards whose key starts so, through every change of icon
//   TRACETEXT=1              with TRACE: through every change of words too
// Results: <REPLAY_DIR>/<OUT>/<date>.json (cards: each send whose key, title or words changed; subs: every icon and
// small print a streak card was sent with) and <date>-snaps.json (end: every card standing at the end with its times).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const ROOT = process.env.ROOT || new URL("../..", import.meta.url).pathname.replace(/\/$/, ""), HERE = process.env.REPLAY_DIR || "/home/claude/replay";   // ESPN summaries and results are kept there, not in the repo; ROOT is another clone or worktree (one with the history back to the night)
const D = process.argv[2], STEP = Number((process.argv.indexOf("--step") > 0 && process.argv[process.argv.indexOf("--step") + 1]) || 60);
const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });

// ---- the night's games (ESPN ids) ----
const { loadStore, allGames } = await import(ROOT + "/src/situations/results.js");
const rows = allGames(loadStore(path.join(ROOT, "history", "results"), fs)).filter((r) => r.d === D);
const AS = process.env.AS || null, ONLY = (process.env.ONLY || "").split(",").filter(Boolean);
const ids = rows.filter((r) => !ONLY.length || ONLY.includes(r.h) || ONLY.includes(r.a)).map((r) => String(r.id));
fs.mkdirSync(path.join(HERE, "espn"), { recursive: true });
const S = {};
for (const id of ids) {
  const f = path.join(HERE, "espn", id + ".json");
  if (!fs.existsSync(f)) {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`);
    fs.writeFileSync(f, await r.text());
  }
  S[id] = JSON.parse(fs.readFileSync(f, "utf8"));
}
const tipOf = (s) => Date.parse((s.plays || []).find((p) => p.wallclock)?.wallclock || 0);
const endOf = (s) => Date.parse([...(s.plays || [])].reverse().find((p) => p.wallclock)?.wallclock || 0);
const t0 = Math.min(...ids.map((id) => tipOf(S[id]))), t1 = Math.max(...ids.map((id) => endOf(S[id])));

// ---- the data published before the first tip ----
const commit = git("log", "-1", "--format=%H", `--before=${new Date(t0 - 10 * 60e3).toISOString()}`, "origin/main", "--", "docs/data/watch.json").trim();
const show = (f) => { try { return JSON.parse(git("show", `${commit}:${f}`)); } catch (e) { return null; } };
const DATA = {};
for (const f of ["watch", "tonight", "records", "flowstats", "teammarks", "oddlive", "linerare", "featlive", "combobook", "injuries", "teamlive", "cupbests"]) DATA[f] = show(`docs/data/${f}.json`);
// 0.318.0: the two files the stand-in answered with watch.json, so no replay had ever run the Cup record cards (cupChecks) or the NBA single-game lists (listChecks)
DATA.bests = show("docs/ref/nba-single-game-bests.json");
if (process.env.FEATLIVE) DATA.featlive = JSON.parse(fs.readFileSync(process.env.FEATLIVE, "utf8"));   // v120: a run file built by other code than the night's
// v65 (0.254.0): a night before teamlive.json was published gets one made for it (TEAMLIVE_DIR/<date>.json, tools/replay/teamlive-for.mjs)
if (process.env.TEAMLIVE_DIR && fs.existsSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"))) DATA.teamlive = JSON.parse(fs.readFileSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"), "utf8"));
DATA.bests = show("docs/ref/nba-single-game-bests.json");
DATA.xmas = show("docs/data/christmas.json");
if (AS) {
  for (const k of Object.keys(DATA)) if (DATA[k] && DATA[k].today === D) DATA[k].today = AS;
  if (!DATA.xmas) DATA.xmas = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/data/christmas.json"), "utf8"));
  DATA.xmas = { ...DATA.xmas, today: AS, played: [] };
}
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/bridge/version.json"), "utf8"));

// ---- ESPN -> NBA Live's game object at wall time t ----
const secs = (c) => { const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(String(c || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(c) || 0; };
const perLen = (n) => (n <= 4 ? 720 : 300);
function gameAt(id, t) {
  const s = S[id], comp = s.header.competitions[0];
  const side = {}; for (const c of comp.competitors) side[c.team.id] = c.homeAway;
  const tri = {}; for (const c of comp.competitors) tri[c.homeAway] = c.team.abbreviation;
  const plays = (s.plays || []).filter((p) => p.wallclock && Date.parse(p.wallclock) <= t);
  if (!plays.length) return { id, status: "pre", period: 0, clock: "", away: { tricode: tri.away, score: 0, linescores: [] }, home: { tricode: tri.home, score: 0, linescores: [] }, plays: [], boxscore: { away: [], home: [] }, countsForRecords: true };
  const done = plays.length === s.plays.filter((p) => p.wallclock).length;
  // players: everyone in ESPN's box, with what the plays add up to by t
  const P = {}, order = { away: [], home: [] };
  for (const tm of s.boxscore.players) {
    const ha = side[tm.team.id];
    for (const a of tm.statistics[0].athletes) {
      const pid = a.athlete.id;
      P[pid] = { id: pid, name: a.athlete.displayName, displayName: a.athlete.displayName, shortName: a.athlete.shortName, starter: !!a.starter, side: ha,
        min: 0, sec: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, to: 0, tov: 0, pf: 0, qtrPts: [] };
      order[ha].push(pid);
    }
  }
  const on = { away: new Set(order.away.filter((x) => P[x].starter)), home: new Set(order.home.filter((x) => P[x].starter)) };
  const line = { away: [], home: [] };
  let lastPer = 1, lastClock = 720;
  const nb = [];
  for (const p of plays) {
    const per = p.period.number, clk = secs(p.clock.displayValue), ty = p.type.text, tx = p.text || "";
    // minutes: time since the last play goes to whoever was on the floor
    const dt = per === lastPer ? lastClock - clk : (lastClock) + (perLen(per) - clk);
    if (dt > 0) for (const ha of ["away", "home"]) for (const x of on[ha]) if (P[x]) P[x].sec += per === lastPer ? dt : lastClock;
    if (per !== lastPer && perLen(per) - clk > 0) for (const ha of ["away", "home"]) for (const x of on[ha]) if (P[x]) P[x].sec += perLen(per) - clk;
    lastPer = per; lastClock = clk;
    const who = (p.participants || []).map((x) => x.athlete.id);
    const a = P[who[0]], b = P[who[1]];
    // a player in a play is on the floor (a change between periods has no substitution play)
    for (const x of [a, ty === "Substitution" ? null : b]) if (x && !on[x.side].has(x.id) && !/Technical|Ejection/i.test(ty)) { on[x.side].add(x.id); }
    if (ty === "Substitution") { if (b) on[b.side].delete(b.id); if (a) on[a.side].add(a.id); }
    for (const ha of ["away", "home"]) if (on[ha].size > 5) { const keep = [...on[ha]].slice(-5); on[ha] = new Set(keep); }
    if (p.scoringPlay && a) { a.pts += p.scoreValue; a.qtrPts[per - 1] = (a.qtrPts[per - 1] || 0) + p.scoreValue; line[a.side][per - 1] = (line[a.side][per - 1] || 0) + p.scoreValue; }
    if (/^Free Throw/.test(ty) && a) { a.fta++; if (p.scoringPlay) a.ftm++; }
    else if (p.shootingPlay && a) { a.fga++; if (p.pointsAttempted === 3) a.tpa++; if (p.scoringPlay) { a.fgm++; if (p.pointsAttempted === 3) a.tpm++; if (b && /assists\)/.test(tx)) b.ast++; } else if (b && /blocks/.test(tx)) b.blk++; }
    if (ty === "Offensive Rebound" && a) { a.reb++; a.oreb++; } else if (ty === "Defensive Rebound" && a) { a.reb++; a.dreb++; }
    if (/turnover/i.test(ty + " " + tx) && a && !/team turnover/i.test(tx)) { a.to++; a.tov++; if (b && /steals\)/.test(tx)) b.stl++; }
    if (/Foul/i.test(ty) && !/Technical|Turnover/i.test(ty) && a) a.pf++;
    const q = per <= 4 ? "Q" + per : "OT" + (per - 4);
    nb.push({ badge: ty === "Substitution" ? "sub" : /foul/i.test(ty) || /foul/i.test(tx) ? "foul" : p.scoringPlay ? "score" : "play", qtr: q, clock: p.clock.displayValue,
      playerId: who[0] || null, playerOutId: ty === "Substitution" ? who[1] || null : undefined, desc: tx, text: tx, seqNum: Number(p.sequenceNumber), wallClock: Date.parse(p.wallclock) });
  }
  const last = plays[plays.length - 1];
  const box = { away: [], home: [] };
  for (const ha of ["away", "home"]) for (const x of order[ha]) { const o = P[x]; o.min = Math.round(o.sec / 60); for (let k = 0; k < o.qtrPts.length; k++) o.qtrPts[k] = o.qtrPts[k] || 0; box[ha].push(o); }
  const sc = (ha) => (line[ha] || []).reduce((s2, v) => s2 + (v || 0), 0);
  for (const ha of ["away", "home"]) for (let k = 0; k < line[ha].length; k++) line[ha][k] = line[ha][k] || 0;
  return { id, status: done ? "final" : "live", period: last.period.number, clock: done ? "0:00" : last.clock.displayValue,
    away: { tricode: tri.away, score: sc("away"), linescores: line.away }, home: { tricode: tri.home, score: sc("home"), linescores: line.home },
    plays: nb, boxscore: box, countsForRecords: true, _on: done ? null : { away: new Set(on.away), home: new Set(on.home) } };
}

// ---- the stand-in NBA Live ----
const code = fs.readFileSync(process.env.BRIDGE || path.join(ROOT, "docs/bridge/cc-bridge.js"), "utf8");
class SimDate extends Date { static now() { return now; } }   // 0.267.0: the bridge's clock is the replay's (v68 waits 20 seconds for a second read of a game standing still)
const cards = new Map(), firstAt = new Map(), history = [];
let GAMES = ids.map((id) => gameAt(id, t0 - 30 * 60e3));
const pick = (u) => {
  u = String(u);
  for (const [k, f] of [["version.json", () => version], ["christmas.json", "xmas"], ["cupbests.json", "cupbests"], ["nba-single-game-bests.json", "bests"], ["tonight.json", "tonight"], ["records.json", "records"], ["flowstats.json", "flowstats"], ["teammarks.json", "teammarks"], ["oddlive.json", "oddlive"], ["linerare.json", "linerare"], ["featlive.json", "featlive"], ["combobook.json", "combobook"], ["injuries.json", "injuries"], ["teamlive.json", "teamlive"], ["single-game-bests", "bests"]])
    if (u.includes(k)) return typeof f === "function" ? f() : DATA[f];
  return DATA.watch;
};
let now = t0 - 30 * 60e3;
const LAG = Number(process.env.LAG || 0), BAD = (process.env.BAD || "").split(",").filter(Boolean).map((x) => { const [id, at, reads, d] = x.split("@"); return { id, at: Date.parse(at), reads: Number(reads) || 1, d: Number(d) || 1 }; }), sends = [];
const LS = {}, REFRESH = (process.env.REFRESH_AT || "").split(",").filter(Boolean).map((x) => Date.parse(x)), snaps = [];
const subsSeen = {};   // v120: every icon and small print a streak card was sent with
const makeCtx = () => ({
  localStorage: { getItem: (k) => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: (k) => { delete LS[k]; } },
  URLSearchParams, URL, console: { log() {}, warn() {} }, Promise, Object, Number, String, Math, Array, Date: SimDate, JSON,
  location: { search: "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") },
  document: { readyState: "complete", getElementById: () => ({ style: {}, textContent: "" }), createElement: () => ({ style: {}, textContent: "" }), body: { appendChild() {} } },
  fetch: async (u) => ({ ok: true, json: async () => JSON.parse(JSON.stringify(pick(u))), text: async () => "" }),
  setInterval() {}, setTimeout(f) { f && Promise.resolve().then(f); }, clearTimeout() {}, addEventListener() {},
  computeOnCourt: (g) => g._on || null,
  playToAbsT: (x) => { if (!x) return null; const q = /^OT/.test(String(x.qtr)) ? 4 + (Number(String(x.qtr).slice(2)) || 1) : Number(String(x.qtr).slice(1)); const left = secs(x.clock); return q <= 4 ? q * 720 - left : 2880 + (q - 4) * 300 - left; },   // NBA Live's own: a play's seconds from the tip
  MILESTONE_LADDERS: {}, runAlertChecks: () => {}, activeDateYMD: () => (AS || D).replace(/-/g, ""),
  fmtAlertStatLine: (r) => r.map((x) => x.join(" ")).join(" · "),
  fireStory: (k, c) => { if (/^cc-(run|streak)-/.test(k)) { const S = (subsSeen[k] ||= []), v = c.icon + ' :: ' + c.sub; if (!S.includes(v)) S.push(v); } if (/^cc-f[to]-/.test(k)) sends.push({ k, at: new Date(now).toISOString().slice(11, 19), text: c.text, t: c.t, wt: c.wt ? new Date(c.wt).toISOString().slice(11, 19) : null }); const was = cards.get(k); cards.set(k, c); if (!firstAt.has(k)) { firstAt.set(k, now); history.push({ k, c, t: now }); } else if (was && was.icon !== c.icon) history.push({ k, c, t: now, change: true }); },
  ALERT_STORIES: { get: (k) => (cards.has(k) ? { ...cards.get(k), el: { remove() {} } } : undefined), has: (k) => cards.has(k), delete: (k) => { if (TRACE && k.startsWith(TRACE) && cards.has(k)) trace.push({ t: new Date(now).toISOString(), k, deleted: true }); return cards.delete(k); } },
  endStory: (k, text) => cards.set(k, { ...cards.get(k), text, ended: true }),
});
let ctx = makeCtx();
// TRACE=<key prefix> (0.276.1): every change of a matching card (there or not, its icon, ended or not), with the time, in the
// output's `trace`: what NBA Live sees of one card over a night (its 40-point card stands down on `cc-feat-p40-`).
const TRACE = process.env.TRACE || "", trace = [], seen = new Map();
const traceStep = () => {
  if (!TRACE) return;
  for (const [k, c] of cards) { if (!k.startsWith(TRACE)) continue; const v = `${c.icon}|${!!c.ended}` + (process.env.TRACETEXT ? "|" + c.text : ""); if (seen.get(k) !== v) { seen.set(k, v); trace.push({ t: new Date(now).toISOString(), k, icon: c.icon, ended: !!c.ended, text: c.text, statLine: c.statLine }); } }
  for (const k of [...seen.keys()]) if (!cards.has(k)) seen.delete(k);
};
const start = () => { Object.defineProperty(ctx, "GAMES", { get: () => GAMES, configurable: true }); ctx.window = ctx; vm.createContext(ctx); vm.runInContext(code, ctx); };
start();
const flush = () => new Promise((r) => setTimeout(r, 20));
await flush(); await flush();
// pre-game, then every STEP seconds of wall time to the last final, then the finals three times more (0.267.0: v68 sends a card on the second read that asks for it)
for (now = t0 - 30 * 60e3; now <= t1 + 180e3; now += (now + 29 * 60e3 < t0 ? 29 * 60e3 : STEP * 1000)) {
  GAMES = ids.map((id) => { const g = gameAt(id, now); if (LAG && g.status !== "pre") g.plays = gameAt(id, now - LAG * 1000).plays; for (const b of BAD) if (now >= b.at && now < b.at + (b.reads || 1) * STEP * 1000) for (const sd of ["away", "home"]) for (const p of g.boxscore[sd] || []) if (String(p.id) === b.id) p.pf = Math.max(0, p.pf + b.d); return g; });
  if (REFRESH.length && now >= REFRESH[0]) {
    REFRESH.shift();
    const before = [...cards].map(([k, c]) => [k, c.icon, c.text, !!c.ended, c.t, c.wt]);
    if (process.env.REFRESH_WIPE) for (const k of Object.keys(LS)) delete LS[k];   // a browser that never read the game: a first open, not a refresh
    cards.clear(); firstAt.clear(); ctx = makeCtx(); start(); await flush(); await flush();
    snaps.push({ at: new Date(now).toISOString(), before, after: null, steps: 0 });
  }
  ctx.runAlertChecks();
  await flush();
  traceStep();
  for (const sn of snaps) if (sn.steps < 3 && ++sn.steps === 3) sn.after = [...cards].map(([k, c]) => [k, c.icon, c.text, !!c.ended, c.t, c.wt]);
}
fs.mkdirSync(path.join(HERE, process.env.OUT || "out"), { recursive: true });
fs.writeFileSync(path.join(HERE, process.env.OUT || "out", D + "-snaps.json"), JSON.stringify({ sends, snaps, end: [...cards].map(([k, c]) => [k, c.icon, c.text, !!c.ended, c.t, c.wt]), restored: ctx.CC_BRIDGE && ctx.CC_BRIDGE.state && [ctx.CC_BRIDGE.state.restoredCards, ctx.CC_BRIDGE.state.restoredLeftOut, ctx.CC_BRIDGE.state.restoreError] }));
const st = ctx.CC_BRIDGE && ctx.CC_BRIDGE.state;
const errors = st ? Object.keys(st).filter((k) => /Error$/.test(k) && st[k]).map((k) => k + ": " + st[k]) : [];
// check: the rebuilt box against ESPN's final box (points, rebounds, assists, minutes)
let bad = 0, n = 0;
for (const id of ids) {
  const g = gameAt(id, t1 + 60e3);
  for (const tm of S[id].boxscore.players) {
    const nm = tm.statistics[0].names || tm.statistics[0].labels;
    for (const a of tm.statistics[0].athletes) {
      if (a.didNotPlay || !a.stats || !a.stats.length) continue;
      const v = Object.fromEntries(nm.map((k, i) => [k, a.stats[i]]));
      const me = [...g.boxscore.away, ...g.boxscore.home].find((x) => x.id === a.athlete.id);
      n++;
      if (!me || me.pts !== +v.PTS || me.reb !== +v.REB || me.ast !== +v.AST || Math.abs(me.min - +v.MIN) > 3) bad++;
    }
  }
}
fs.mkdirSync(path.join(HERE, "out"), { recursive: true });
fs.writeFileSync(path.join(HERE, process.env.OUT || "out", D + ".json"), JSON.stringify({ date: D, games: ids.length, commit, firstTip: new Date(t0).toISOString(), ...(TRACE ? { trace, atEnd: [...cards].filter(([k]) => k.startsWith(TRACE)).map(([k, c]) => ({ k, icon: c.icon, ended: !!c.ended })) } : {}), cards: history.map((h) => ({ k: h.k, t: new Date(h.t).toISOString(), change: !!h.change, type: h.c.type, icon: h.c.icon, text: h.c.text, live: h.c.live, chase: h.c.chase, sub: h.c.sub, back: h.c.backHtml ? String(h.c.backHtml).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500) : undefined })), subs: subsSeen, errors, boxCheck: { players: n, off: bad } }, null, 1));
console.log(D, ids.length, "games; data from", commit.slice(0, 8), "; distinct cards", firstAt.size, "; box rebuilt off for", bad, "of", n, "players;", errors.length ? "errors: " + errors.join(" | ") : "no errors");
