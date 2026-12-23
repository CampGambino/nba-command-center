// A stand-in day for a segment's dry run (12/22/26, the Christmas dry runs; in the repo since 0.370.89): real games of
// this season played one after another on another day's clock, through the bridge, every card's words logged.
//   REPLAY_DIR=<scratch dir> NODE_USE_ENV_PROXY=1 FAKE=2026-12-25 IDS=<ESPN ids in tip order> TAG=<name> node tools/replay/standin-day.mjs <a date whose data files to use> [--step 20]
//   BASE=<first tip, ISO>  GAP=<minutes between tips, 150>  DATA_AT=<ISO time: the last commit before it gives the data files>
//   REFRESH=<minutes after the first tip, comma separated>: NBA Live reloaded then, the bridge's kept storage carried over
//   BRIDGE=<another bridge file>  BV=<the version.json number to answer with>
// It writes REPLAY_DIR/standin/<TAG>.json (log: every change of every card's words; end: the cards standing at the end).
// standin-compare.mjs, standin-reloads.mjs and standin-show.mjs read two such files or one; standin-recount.mjs
// recounts a Christmas day from ESPN's final box scores. The first lines below are tools/replay/bridge-replay.mjs's.
// Replay a real night through the NBA Live bridge (docs/bridge/cc-bridge.js) in a stand-in NBA Live: every game's ESPN
// play-by-play advanced minute by minute on the wall clock (games overlap as they did), the box score rebuilt from the plays
// at each minute, the bridge's checks run each minute, and every distinct card it fires counted. The Command Center's data
// files are the ones published before that night's first tip (git history of docs/data).
//
//   node tools/replay/bridge-replay.mjs 2026-12-02 [--step 60]     (0.246.1; needs the repo history back to that night: git fetch --shallow-since=…; BRIDGE=<file> tries another bridge, OUT=<dir> keeps its results apart)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", ".."), FAKE = process.env.FAKE || null, ONLY = (process.env.ONLY || "").split(",").filter(Boolean), LOOP = process.env.LOOP || "new", HERE = process.env.REPLAY_DIR || "/tmp/replay";   // ESPN summaries and results are kept there, not in the repo
const D = process.argv[2], STEP = Number((process.argv.indexOf("--step") > 0 && process.argv[process.argv.indexOf("--step") + 1]) || 60);
const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });

// ---- the night's games (ESPN ids) ----
const { loadStore, allGames } = await import(ROOT + "/src/situations/results.js");
const ids = (process.env.IDS || "").split(",").filter(Boolean), TAG = process.env.TAG || "seq";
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
const realTip = (s) => Date.parse((s.plays || []).find((p) => p.wallclock)?.wallclock || 0);
const BASE = Date.parse(process.env.BASE || "2026-12-25T17:00:00Z"), GAP = Number(process.env.GAP || 150) * 60e3, SHIFT = {};
ids.forEach((id, i) => { SHIFT[id] = BASE + i * GAP - realTip(S[id]); });
const wc = (id, p) => Date.parse(p.wallclock) + SHIFT[id];
const tipOf = (id) => realTip(S[id]) + SHIFT[id];
const endOf = (id) => Date.parse([...(S[id].plays || [])].reverse().find((p) => p.wallclock)?.wallclock || 0) + SHIFT[id];
const t0 = Math.min(...ids.map((id) => tipOf(id))), t1 = Math.max(...ids.map((id) => endOf(id)));

// ---- the data published before the first tip ----
const commit = git("log", "-1", "--format=%H", `--before=${process.env.DATA_AT || "2026-12-21T22:00:00Z"}`, "origin/main", "--", "docs/data/watch.json").trim();
const show = (f) => { try { return JSON.parse(git("show", `${commit}:${f}`)); } catch (e) { return null; } };
const DATA = {};
for (const f of ["watch", "tonight", "records", "flowstats", "teammarks", "oddlive", "linerare", "featlive", "combobook", "injuries", "teamlive", "cupbests"]) DATA[f] = show(`docs/data/${f}.json`);
// 0.318.0: the two files the stand-in answered with watch.json, so no replay had ever run the Cup record cards (cupChecks) or the NBA single-game lists (listChecks)
DATA.bests = show("docs/ref/nba-single-game-bests.json");
// v65 (0.254.0): a night before teamlive.json was published gets one made for it (TEAMLIVE_DIR/<date>.json, tools/replay/teamlive-for.mjs)
if (process.env.TEAMLIVE_DIR && fs.existsSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"))) DATA.teamlive = JSON.parse(fs.readFileSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"), "utf8"));
DATA.bests = show("docs/ref/nba-single-game-bests.json");
// the stand-in Christmas: the night's files say it is FAKE, and christmas.json is the working tree's
if (FAKE) { for (const k of Object.keys(DATA)) if (DATA[k] && DATA[k].today === D) DATA[k].today = FAKE; DATA.xmas = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/data/christmas.json"), "utf8")); DATA.xmas.today = FAKE; DATA.xmas.played = []; }
const NBA3 = { GS: "GSW", NY: "NYK", SA: "SAS", NO: "NOP", UTAH: "UTA", WSH: "WAS" };
if (DATA.watch) DATA.watch.games = ids.map((id) => { const c = S[id].header.competitions[0].competitors, t = (ha) => { const a = c.find((x) => x.homeAway === ha).team; return [a.displayName, NBA3[a.abbreviation] || a.abbreviation]; }; return { id, start: new Date(Math.floor(tipOf(id) / 60e3) * 60e3 - 8 * 60e3).toISOString().replace(":00.000Z", "Z"), home: t("home")[0], away: t("away")[0], homeTri: t("home")[1], awayTri: t("away")[1] }; });
const version = process.env.BV ? { version: Number(process.env.BV) } : JSON.parse(fs.readFileSync(path.join(ROOT, "docs/bridge/version.json"), "utf8"));

// ---- ESPN -> NBA Live's game object at wall time t ----
const secs = (c) => { const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(String(c || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(c) || 0; };
const perLen = (n) => (n <= 4 ? 720 : 300);
function gameAt(id, t) {
  const s = S[id], comp = s.header.competitions[0];
  const side = {}; for (const c of comp.competitors) side[c.team.id] = c.homeAway;
  const tri = {}; for (const c of comp.competitors) tri[c.homeAway] = c.team.abbreviation;
  const plays = (s.plays || []).filter((p) => p.wallclock && wc(id, p) <= t);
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
      playerId: who[0] || null, playerOutId: ty === "Substitution" ? who[1] || null : undefined, desc: tx, text: tx, seqNum: Number(p.sequenceNumber), wallClock: wc(id, p) });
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
const cards = new Map(), firstAt = new Map(), history = [], wordsLog = [], wordsNow = new Map();
let GAMES = ids.map((id) => gameAt(id, t0 - 30 * 60e3));
const pick = (u) => {
  u = String(u);
  for (const [k, f] of [["version.json", () => version], ["christmas.json", "xmas"], ["cupbests.json", "cupbests"], ["nba-single-game-bests.json", "bests"], ["tonight.json", "tonight"], ["records.json", "records"], ["flowstats.json", "flowstats"], ["teammarks.json", "teammarks"], ["oddlive.json", "oddlive"], ["linerare.json", "linerare"], ["featlive.json", "featlive"], ["combobook.json", "combobook"], ["injuries.json", "injuries"], ["teamlive.json", "teamlive"], ["single-game-bests", "bests"]])
    if (u.includes(k)) return typeof f === "function" ? f() : DATA[f];
  return DATA.watch;
};
let now = t0 - 30 * 60e3;
const LS = {}, REFRESH = (process.env.REFRESH || "").split(",").filter(Boolean).map((m) => t0 + Number(m) * 60e3);
const makeCtx = () => ({
  localStorage: { getItem: (k) => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: (k) => { delete LS[k]; } },
  URLSearchParams, URL, console: { log() {}, warn() {} }, Promise, Object, Number, String, Math, Array, Date: SimDate, JSON,
  location: { search: "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") },
  document: { readyState: "complete", getElementById: () => ({ style: {}, textContent: "" }), createElement: () => ({ style: {}, textContent: "" }), body: { appendChild() {} } },
  fetch: async (u) => ({ ok: true, json: async () => JSON.parse(JSON.stringify(pick(u))), text: async () => "" }),
  setInterval() {}, setTimeout(f) { f && Promise.resolve().then(f); }, clearTimeout() {}, addEventListener() {},
  computeOnCourt: (g) => g._on || null,
  MILESTONE_LADDERS: {}, runAlertChecks: () => {}, activeDateYMD: () => (FAKE || D).replace(/-/g, ""),
  fmtAlertStatLine: (r) => r.map((x) => x.join(" ")).join(" · "),
  fireStory: (k, c) => { const was = cards.get(k); cards.set(k, c); if (!firstAt.has(k)) { firstAt.set(k, now); history.push({ k, c, t: now }); } else if (was && was.icon !== c.icon) history.push({ k, c, t: now, change: true }); },
  ALERT_STORIES: { get: (k) => (cards.has(k) ? { ...cards.get(k), el: { remove() {} } } : undefined), has: (k) => cards.has(k), delete: (k) => { if (TRACE && k.startsWith(TRACE) && cards.has(k)) trace.push({ t: new Date(now).toISOString(), k, deleted: true }); return cards.delete(k); } },
  endStory: (k, text) => cards.set(k, { ...cards.get(k), text, ended: true }),
});
let ctx = makeCtx();
// TRACE=<key prefix> (0.276.1): every change of a matching card (there or not, its icon, ended or not), with the time, in the
// output's `trace`: what NBA Live sees of one card over a night (its 40-point card stands down on `cc-feat-p40-`).
const TRACE = process.env.TRACE || "", trace = [], seen = new Map();
const traceStep = () => {
  if (!TRACE) return;
  for (const [k, c] of cards) { if (!k.startsWith(TRACE)) continue; const v = `${c.icon}|${!!c.ended}`; if (seen.get(k) !== v) { seen.set(k, v); trace.push({ t: new Date(now).toISOString(), k, icon: c.icon, ended: !!c.ended, text: c.text, statLine: c.statLine }); } }
  for (const k of [...seen.keys()]) if (!cards.has(k)) seen.delete(k);
};
const start = () => { Object.defineProperty(ctx, "GAMES", { get: () => GAMES, configurable: true }); ctx.window = ctx; vm.createContext(ctx); vm.runInContext(code, ctx); };
start();
const flush = () => new Promise((r) => setTimeout(r, 20));
await flush(); await flush();
// pre-game, then every STEP seconds of wall time to the last final, then the finals three times more (0.267.0: v68 sends a card on the second read that asks for it)
for (now = t0 - 30 * 60e3; now <= t1 + 180e3; now += (LOOP === "old" ? (now < t0 ? 29 * 60e3 : STEP * 1000) : (now + 29 * 60e3 < t0 ? 29 * 60e3 : STEP * 1000))) {
  GAMES = ids.map((id) => gameAt(id, now));
  if (REFRESH.length && now >= REFRESH[0]) { REFRESH.shift(); cards.clear(); wordsLog.push({ k: "(refresh)", gone: true, at: Math.round((now - t0) / 1000) }); ctx = makeCtx(); start(); await flush(); await flush(); }
  ctx.runAlertChecks();
  await flush();
  traceStep();
  for (const [k, c] of cards) { const v = `${c.icon}|${c.text}|${!!c.ended}`; if (wordsNow.get(k) !== v) { wordsNow.set(k, v); const g = GAMES.find((x) => String(x.id) === String(c.gameId)) || {}; wordsLog.push({ k, icon: c.icon, text: c.text, ended: !!c.ended, at: Math.round((now - t0) / 1000), per: g.period, clock: g.clock, game: g.away ? g.away.tricode + "@" + g.home.tricode : "" }); } }
  for (const k of [...wordsNow.keys()]) if (!cards.has(k)) { wordsNow.delete(k); wordsLog.push({ k, gone: true, at: Math.round((now - t0) / 1000) }); }
}
const st = ctx.CC_BRIDGE && ctx.CC_BRIDGE.state;
fs.mkdirSync(path.join(HERE, "standin"), { recursive: true });
fs.writeFileSync(path.join(HERE, "standin", TAG + ".json"), JSON.stringify({ D, FAKE, t0, games: ids.length, xmasErr: st && (st.xmasError || st.xmasCheckError) || null, hasXmas: !!(st && st.xmas && st.xmas.singleGame), today: st && st.data && st.data.today, log: wordsLog, end: [...cards].map(([k, c]) => [k, c.icon, c.text, !!c.ended]) }));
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
fs.writeFileSync(path.join(HERE, process.env.OUT || "out", TAG + ".json"), JSON.stringify({ date: D, games: ids.length, commit, firstTip: new Date(t0).toISOString(), ...(TRACE ? { trace, atEnd: [...cards].filter(([k]) => k.startsWith(TRACE)).map(([k, c]) => ({ k, icon: c.icon, ended: !!c.ended })) } : {}), cards: history.map((h) => ({ k: h.k, t: new Date(h.t).toISOString(), change: !!h.change, type: h.c.type, icon: h.c.icon, text: h.c.text, live: h.c.live, chase: h.c.chase })), errors, boxCheck: { players: n, off: bad } }, null, 1));
console.log(D, ids.length, "games; data from", commit.slice(0, 8), "; distinct cards", firstAt.size, "; box rebuilt off for", bad, "of", n, "players;", errors.length ? "errors: " + errors.join(" | ") : "no errors");
