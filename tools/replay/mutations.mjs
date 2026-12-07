// What tools/replay/bridge-stress.mjs can spoil (0.267.0, the 12/7 stress audit). MODE picks how the games are spoiled, DMODE which
// data file and how, FAIL a pattern of downloads to fail, SEED the random run. Every MODE lasts one read at a time unless it says otherwise.
const MODE = process.env.MODE || "";
let seed = Number(process.env.SEED || 7);
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const JUNK = [NaN, "12", -3, 9999, null, undefined, Infinity, "", {}, [], true];
const hist = new Map();   // id -> array of past states (for rewind)
const onHist = new Map(); // id -> who was on the floor at each past state (boxlag: NBA Live reads the floor from the plays, so it lags with them)
export const repeat = MODE === "repeat" ? 2 : 0;
export function games(G, n) {
  for (const g of G) { if (!hist.has(g.id)) hist.set(g.id, []); hist.get(g.id).push(JSON.stringify(g, (k, v) => (v instanceof Set ? undefined : v)));
    if (!onHist.has(g.id)) onHist.set(g.id, []); onHist.get(g.id).push(g._on || null); }
  if (MODE === "dropfields") {
    for (const g of G) if (rnd() < 0.12) {
      const k = pick(["as", "hs", "box", "boxa", "plays", "period", "clock", "status", "away", "id", "home.tricode", "lines"]);
      if (k === "as") delete g.away.score; else if (k === "hs") g.home.score = null; else if (k === "box") g.boxscore = null; else if (k === "boxa") g.boxscore.away = undefined;
      else if (k === "plays") g.plays = null; else if (k === "period") g.period = undefined; else if (k === "clock") g.clock = undefined; else if (k === "status") g.status = undefined;
      else if (k === "away") g.away = undefined; else if (k === "id") g.id = undefined; else if (k === "home.tricode") g.home.tricode = undefined; else g.away.linescores = null;
    }
  } else if (MODE === "junkplayers") {
    for (const g of G) for (const ha of ["away", "home"]) { const arr = g.boxscore && g.boxscore[ha]; if (!arr) continue;
      for (let i = 0; i < arr.length; i++) if (rnd() < 0.06) { const r = rnd(); if (r < 0.1) arr[i] = null; else if (r < 0.2) arr[i].id = pick([undefined, null, arr[0] && arr[0].id]); else if (r < 0.3) arr[i].name = arr[i].displayName = pick([undefined, null, 42]); else arr[i][pick(["pts", "reb", "ast", "min", "tpm", "fgm", "fga", "ftm", "fta", "stl", "blk", "pf", "to", "qtrPts", "starter", "oreb", "dreb"])] = pick(JUNK); } }
  } else if (MODE === "junkplays") {
    for (const g of G) if (g.plays && g.plays.length && rnd() < 0.3) { const i = Math.floor(rnd() * g.plays.length); const r = rnd(); if (r < 0.2) g.plays[i] = null; else g.plays[i][pick(["badge", "qtr", "clock", "playerId", "playerOutId", "desc", "text", "seqNum", "wallClock"])] = pick(JUNK); }
  } else if (MODE === "rewind") {
    for (let i = 0; i < G.length; i++) { const h = hist.get(G[i].id); if (n % 7 === 3 && h.length > 7 && G[i].status === "live") G[i] = JSON.parse(h[h.length - 7]); }
  } else if (MODE === "statusflap") {
    for (const g of G) { if (g.status === "final" && n % 9 === 0) g.status = "live"; else if (rnd() < 0.05) g.status = pick(["post", "halftime", "STATUS_FINAL", "pre", "postponed", "", null]); }
  } else if (MODE === "statdip") {
    for (const g of G) if (g.status === "live" && n % 5 === 2) { const arr = g.boxscore[pick(["away", "home"])].filter((p) => p.pts >= 8); if (!arr.length) continue; const p = pick(arr); const r = rnd();
      if (r < 0.4) { for (const k of ["pts", "reb", "ast", "tpm", "fgm", "fga", "ftm", "fta", "stl", "blk", "oreb", "dreb", "min", "pf"]) p[k] = 0; p.qtrPts = []; } else { const k = pick(["pts", "reb", "ast", "tpm", "stl", "blk"]); p[k] = Math.max(0, p[k] - 2); } }
  } else if (MODE === "statjump") {   // a wrong big number for one read (ESPN box glitch), then back
    for (const g of G) if (g.status === "live" && n % 11 === 4) { const arr = g.boxscore[pick(["away", "home"])].filter((p) => p.min >= 5); if (!arr.length) continue; const p = pick(arr); const k = pick(["pts", "reb", "ast", "tpm", "stl", "blk"]); p[k] += pick([10, 20, 40]); p._j = k; }
  } else if (MODE === "onebad") { if (G[0]) G[0].boxscore = null;
  } else if (MODE === "nullplayer") { if (G[0] && G[0].boxscore && G[0].boxscore.away) G[0].boxscore.away[0] = null;
  } else if (MODE === "noplays") { if (G[0]) G[0].plays = undefined;
  } else if (MODE === "strstats") { for (const g of G) for (const ha of ["away", "home"]) for (const p of (g.boxscore && g.boxscore[ha]) || []) for (const k of ["pts", "reb", "ast", "tpm", "stl", "blk", "min", "fgm", "fga", "ftm", "fta", "pf"]) p[k] = String(p[k]);
  } else if (MODE === "strscores") { for (const g of G) { g.away.score = String(g.away.score); g.home.score = String(g.home.score); g.period = String(g.period); }
  } else if (MODE === "strids") { for (const g of G) { for (const ha of ["away", "home"]) for (const p of (g.boxscore && g.boxscore[ha]) || []) p.id = Number(p.id); for (const pl of g.plays || []) { if (pl.playerId) pl.playerId = Number(pl.playerId); } }
  } else if (MODE === "stalebox") {   // the box score of 4 steps ago under the present score and clock, two reads running (NBA Live's audit, 12/7)
    for (const g of G) { const h = hist.get(g.id); if ((n % 9 === 3 || n % 9 === 4) && h.length > 5 && g.status === "live") g.boxscore = JSON.parse(h[h.length - 5]).boxscore; }
  } else if (MODE === "georgebox") {   // NBA Live's 12/7 case: MIL @ UTA (401937097), the box score from when Keyonte George had 18 points, under the score and clock of 5:00 to 4:20 left
    for (const g of G) { if (String(g.id) !== "401937097" || g.status !== "live" || Number(g.period) !== 4) continue;
      const m = /^(\d+):(\d+)/.exec(String(g.clock || "")), left = m ? +m[1] * 60 + +m[2] : null; if (left == null || left > 300 || left < 260) continue;
      const old = hist.get(g.id).map((x) => JSON.parse(x)).find((x) => (x.boxscore.home || []).concat(x.boxscore.away || []).some((p) => p && /Keyonte George/.test(p.name || p.displayName || "") && p.pts === 18));
      if (old) g.boxscore = old.boxscore; }
  } else if (MODE === "boxat" || MODE === "boxlag") {   // NBA Live 2026.12.07.1's boxAt. boxlag: the box score, plays and boxAt are one step older than the scoreboard, as with more than six live games
    for (const g of G) { const h = hist.get(g.id), old = MODE === "boxlag" && h.length > 1 ? JSON.parse(h[h.length - 2]) : g;
      if (old !== g) { g.boxscore = old.boxscore; g.plays = old.plays; g._on = onHist.get(g.id).at(-2) || null; }
      g.boxAt = { status: g.status === "final" && old.status !== "final" ? "live" : old.status, period: old.period, clock: old.clock, away: old.away.score, home: old.home.score }; }
  } else if (MODE === "dupes") {
    if (G.length) { G.push(JSON.parse(hist.get(G[0].id).at(-1))); G.push(null); G.push({}); G.push({ id: "x1" }); }
  } else if (MODE === "big") {
    const more = []; for (let r = 1; r <= 2; r++) for (const g of G) { const c = JSON.parse(hist.get(g.id).at(-1)); c.id = g.id + "x" + r; more.push(c); } G.push(...more);
  } else if (MODE === "periods") {
    for (const g of G) if (rnd() < 0.08) { g.period = pick([0, 9, -1, "4", 5.5, null]); g.clock = pick(["abc", "", "12:00", "0.0", ":05", 300, null]); }
  } else if (MODE === "swap") {   // away and home scores swapped for one read
    for (const g of G) if (g.status !== "pre" && n % 13 === 6) { const t = g.away.score; g.away.score = g.home.score; g.home.score = t; }
  } else if (MODE === "teamzero") {
    for (const g of G) if (g.status !== "pre" && n % 10 === 5) { g[pick(["away", "home"])].score = pick([0, null, undefined, ""]); }
  } else if (MODE === "smalldrop") {   // a team score 1-6 under the last read (inside v67's allowance)
    for (const g of G) if (g.status === "live" && n % 6 === 1) { const s = pick(["away", "home"]); g[s].score = Math.max(0, g[s].score - pick([2, 3, 5, 6])); }
  }
  return G;
}
const DM = process.env.DMODE || "";
export function data(u, d) {
  const f = (u.match(/([a-z-]+)\.json/) || [])[1];
  if (!DM) return d;
  const [which, how] = DM.split(":");
  if (which !== "all" && which !== f) return d;
  if (how === "null") return null; if (how === "empty") return {}; if (how === "array") return []; if (how === "string") return "oops"; if (how === "num") return 5;
  if (how === "strip") {   // remove or junk random fields all through the file
    let c = 0; const walk = (o, depth) => { if (!o || typeof o !== "object" || depth > 6) return; for (const k of Object.keys(o)) { if (rnd() < 0.04 && c < 4000) { c++; const r = rnd(); if (r < 0.5) delete o[k]; else o[k] = pick(JUNK); } else walk(o[k], depth + 1); } }; walk(d, 0); return d;
  }
  return d;
}
export const fetchFail = process.env.FAIL ? (u) => new RegExp(process.env.FAIL).test(u) : null;
