// The bridge under stress (0.267.0, from the 12/7 audit): tools/replay/bridge-replay.mjs with five more things it can do.
// A real night is replayed as there, and on top of it:
//   MUT=<file>          a module with games(GAMES, step, now) to spoil what NBA Live hands over, data(url, json) to spoil a file,
//                       fetchFail(url) to fail a download, and `repeat` (extra check cycles per step). tools/replay/mutations.mjs
//                       has the ones the audit used: MODE=statjump | statdip | rewind | smalldrop | junkplayers | noplays | ...
//                       and DMODE=<file>:null | empty | array | string | strip.
//   REFRESH=1           the bridge's 15-minute data refresh runs (it never does in bridge-replay.mjs)
//   SWITCH=<ISO>,<commit>   from that time the files are that commit's (the next day's files arriving after midnight)
//   FAILWIN=<ISO>,<ISO>     every download fails between the two times (FAILKIND=404 for an error page, else no network)
//   TAIL=<minutes>      keep going after the last final      NOHOLD=1  ?cchold=off      IDS=<espn ids>  games not yet in the store
//   OUT=<name>          the results go to $STRESS_OUT (default /tmp/bridge-stress) as <name>-<date>.json; one summary line is printed
//
//   NODE_USE_ENV_PROXY=1 REFRESH=1 TAIL=150 node tools/replay/bridge-stress.mjs 2026-12-02
//   MODE=statjump MUT=$PWD/tools/replay/mutations.mjs node tools/replay/bridge-stress.mjs 2026-12-02
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const ROOT = new URL("../..", import.meta.url).pathname.replace(/\/$/, ""), HERE = process.env.REPLAY_DIR || "/home/claude/replay";   // ESPN summaries and results are kept there, not in the repo
const D = process.argv[2], STEP = Number((process.argv.indexOf("--step") > 0 && process.argv[process.argv.indexOf("--step") + 1]) || 60);
const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });

// ---- the night's games (ESPN ids) ----
const { loadStore, allGames } = await import(ROOT + "/src/situations/results.js");
const rows = allGames(loadStore(path.join(ROOT, "history", "results"), fs)).filter((r) => r.d === D);
const ids = process.env.IDS ? process.env.IDS.split(",") : rows.map((r) => String(r.id));
const MUT = process.env.MUT ? (await import(process.env.MUT)) : {};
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
// v65 (0.254.0): a night before teamlive.json was published gets one made for it (TEAMLIVE_DIR/<date>.json, tools/replay/teamlive-for.mjs)
if (process.env.TEAMLIVE_DIR && fs.existsSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"))) DATA.teamlive = JSON.parse(fs.readFileSync(path.join(process.env.TEAMLIVE_DIR, D + ".json"), "utf8"));
DATA.bests = show("docs/ref/nba-single-game-bests.json");
for (const f of ["cupbests"]) DATA[f] = show(`docs/data/${f}.json`);
DATA.flowhist = show("docs/ref/team-flow-history.json");
// a second set of files, published later that night (SWITCH="<ISO time>,<commit>"): what the bridge's 15-minute refresh picks up
const SW = process.env.SWITCH ? process.env.SWITCH.split(",") : null, DATA_A = DATA, DATA_B = {};
if (SW) { const show2 = (f) => { try { return JSON.parse(git("show", `${SW[1]}:${f}`)); } catch (e) { return null; } };
  for (const f of ["watch", "tonight", "records", "flowstats", "teammarks", "oddlive", "linerare", "featlive", "combobook", "injuries", "teamlive", "cupbests"]) DATA_B[f] = show2(`docs/data/${f}.json`);
  DATA_B.bests = DATA.bests; DATA_B.flowhist = show2("docs/ref/team-flow-history.json"); }
const FAILWIN = process.env.FAILWIN ? process.env.FAILWIN.split(",").map((x) => Date.parse(x)) : null;   // every download fails between these two times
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
class SimDate extends Date { static now() { return now; } }   // the bridge's clock is the replay's
const cards = new Map(), firstAt = new Map(), history = []; let FIRES = 0; const DELS = []; const FIREKEYS = {}; const CYC = []; let STEPN = 0; const ENDS = [];
let GAMES = ids.map((id) => gameAt(id, t0 - 30 * 60e3));
const DNOW = () => (SW && now >= Date.parse(SW[0]) ? DATA_B : DATA_A);
let RELOAD = null, lastReload = 0, RELOADS = 0;
const pick = (u) => {
  u = String(u);
  for (const [k, f] of [["version.json", () => version], ["cupbests.json", "cupbests"], ["nba-single-game-bests.json", "bests"], ["tonight.json", "tonight"], ["records.json", "records"], ["flowstats.json", "flowstats"], ["teammarks.json", "teammarks"], ["oddlive.json", "oddlive"], ["linerare.json", "linerare"], ["featlive.json", "featlive"], ["combobook.json", "combobook"], ["injuries.json", "injuries"], ["teamlive.json", "teamlive"], ["single-game-bests", "bests"], ["cupbests.json", "cupbests"], ["team-flow-history", "flowhist"]])
    if (u.includes(k)) return typeof f === "function" ? f() : DNOW()[f];
  return DNOW().watch;
};
let now = t0 - 30 * 60e3;
const ctx = {
  URLSearchParams, URL, console: { log() {}, warn() {} }, Promise, Object, Number, String, Math, Array, Date: SimDate, JSON,
  location: { search: "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") + (process.env.NOHOLD ? "&cchold=off" : "") },
  document: { readyState: "complete", getElementById: () => ({ style: {}, textContent: "" }), createElement: () => ({ style: {}, textContent: "" }), body: { appendChild() {} } },
  fetch: async (u) => { if ((MUT.fetchFail && MUT.fetchFail(String(u))) || (FAILWIN && now >= FAILWIN[0] && now < FAILWIN[1])) { if (process.env.FAILKIND === "404") return { ok: false, json: async () => null, text: async () => "" }; throw new Error("net"); } const d = JSON.parse(JSON.stringify(pick(u) ?? null)); return { ok: true, json: async () => (MUT.data ? MUT.data(String(u), d) : d), text: async () => "" }; },
  setInterval(f) { RELOAD = f; }, setTimeout(f) { f && Promise.resolve().then(f); }, clearTimeout() {}, addEventListener() {},
  computeOnCourt: (g) => g._on || null,
  MILESTONE_LADDERS: {}, runAlertChecks: () => {}, activeDateYMD: () => D.replace(/-/g, ""),
  fmtAlertStatLine: (r) => r.map((x) => x.join(" ")).join(" · "),
  fireStory: (k, c) => { FIRES++; FIREKEYS[k] = (FIREKEYS[k] || 0) + 1; const was = cards.get(k); cards.set(k, c); if (!firstAt.has(k)) { firstAt.set(k, now); history.push({ k, c, t: now }); } else if (was && was.icon !== c.icon) history.push({ k, c, t: now, change: true }); },
  ALERT_STORIES: { get: (k) => (cards.has(k) ? { ...cards.get(k), el: { remove() {} } } : undefined), delete: (k) => { DELS.push({ k, t: now }); return cards.delete(k); }, has: (k) => cards.has(k) },
  endStory: (k, text) => { ENDS.push({ k, text, t: now }); cards.set(k, { ...cards.get(k), text, ended: true }); },
};
Object.defineProperty(ctx, "GAMES", { get: () => GAMES, configurable: true });
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const THROWN = [];
const flush = () => new Promise((r) => setTimeout(r, 20));
await flush(); await flush();
// pre-game, then every STEP seconds of wall time to the last final, then the finals once more
for (now = t0 - 30 * 60e3; now <= t1 + 60e3 + Number(process.env.TAIL || 0) * 60e3; now += (now < t0 ? 29 * 60e3 : STEP * 1000)) {
  if (process.env.REFRESH && RELOAD && now - lastReload >= 15 * 60e3) { lastReload = now; RELOADS++; RELOAD(); await flush(); await flush(); }
  GAMES = ids.map((id) => gameAt(id, now));
  if (MUT.games) GAMES = MUT.games(GAMES, STEPN, now) || GAMES;
  STEPN++;
  const a0 = performance.now();
  try { ctx.runAlertChecks(); } catch (e) { THROWN.push(String(e && e.stack || e).slice(0, 400)); }
  CYC.push(performance.now() - a0);
  if (MUT.repeat) for (let r = 0; r < MUT.repeat; r++) ctx.runAlertChecks();
  await flush();
}
const st = ctx.CC_BRIDGE && ctx.CC_BRIDGE.state;
const errors = st ? Object.keys(st).filter((k) => /Error$/.test(k) && st[k]).map((k) => k + ": " + st[k]) : [];

const bad = (c) => { const t = [c && c.text, c && c.sub, c && c.statLine, c && c.icon, c && c.backHtml].map((x) => (x == null ? "" : String(x))).join(" ¦ "); return /undefined|NaN|\[object|Infinity|\bnull\b/.test(t) || !String(c && c.text || "").trim() ? t.slice(0, 220) : null; };
const badCards = history.map((h) => ({ k: h.k, b: bad(h.c) })).filter((x) => x.b);
CYC.sort((a, b) => a - b);
const stSize = (() => { try { return JSON.stringify(st, (k, v) => (v instanceof Set ? [...v] : v)).length; } catch (e) { return -1; } })();
const out = { date: D, games: ids.length, steps: STEPN, distinct: firstAt.size, fires: FIRES, ends: ENDS.length, errors, thrown: THROWN.slice(0, 5), thrownN: THROWN.length, stateError: st && st.error, badCards: badCards.slice(0, 12), badN: badCards.length,
  cycMs: { med: +CYC[CYC.length >> 1].toFixed(2), p99: +CYC[Math.floor(CYC.length * 0.99)].toFixed(2), max: +CYC[CYC.length - 1].toFixed(2), sum: +CYC.reduce((a, b) => a + b, 0).toFixed(0) }, stateBytes: stSize,
  reloads: RELOADS, note: (ctx.CC_BRIDGE.state.noteText || ""), wrongNight: st && st.wrongNight,
  dels: DELS.length, boxSkips: st && st.boxSkips, badWords: st && st.badWords,
  topRefires: Object.entries(FIREKEYS).sort((a, b) => b[1] - a[1]).slice(0, 5), scoreSkips: st && st.scoreSkips };
fs.mkdirSync(process.env.STRESS_OUT || "/tmp/bridge-stress", { recursive: true });
fs.writeFileSync((process.env.STRESS_OUT || "/tmp/bridge-stress") + "/" + (process.env.OUT || "base") + "-" + D + ".json", JSON.stringify({ ...out, cards: history.map((h) => ({ k: h.k, t: new Date(h.t).toISOString(), change: !!h.change, icon: h.c.icon, text: h.c.text, sub: h.c.sub, statLine: h.c.statLine })), endsList: ENDS, delsList: DELS.map((x) => ({ k: x.k, t: new Date(x.t).toISOString() })), live: [...cards.keys()], final: Object.fromEntries([...cards].map(([k, c]) => [k, [c.icon, c.text, !!c.ended]])) }));
console.log(JSON.stringify(out));
