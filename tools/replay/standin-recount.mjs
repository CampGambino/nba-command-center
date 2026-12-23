// A Christmas stand-in day recounted from ESPN's final box scores, against the cards standing at the end.
//   REPLAY_DIR=<dir> node tools/replay/standin-recount.mjs <TAG> <ESPN ids in tip order>
// The rules are the bridge's as of v108 (one player at a time); a card v109 or v110 no longer sends shows as MISSING.
// An independent recount of a composed Christmas: what the day's finals say each Christmas card should be, against what stood at the end.
import fs from "node:fs";
import path from "node:path";
const HERE = process.env.REPLAY_DIR || "/tmp/replay", OUT = path.join(HERE, "standin");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", ".."), tag = process.argv[2], ids = process.argv[3].split(",");
const X = JSON.parse(fs.readFileSync(process.env.XFILE || ROOT + "/docs/data/christmas.json", "utf8"));
const J = JSON.parse(fs.readFileSync(path.join(OUT, tag + ".json"), "utf8"));
const end = new Map(J.end.filter((c) => /^cc-xmas/.test(c[0])).map((c) => [c[0], c]));
const NBA3 = { GS: "GSW", NY: "NYK", SA: "SAS", NO: "NOP", UTAH: "UTA", WSH: "WAS" };
const XK = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "3pm", fgm: "fgm", ftm: "ftm" }, COL = { pts: 3, reb: 4, ast: 5, stl: 6, blk: 7, fg3m: 8, fgm: 9, ftm: 10 };
const PLACE_MIN = { blk: 7, fg3m: 8 }, TEAMK = ["pts", "reb", "ast", "fg3m", "stl", "blk"];
const rookies = new Set((X.rookies || []).map(String));
const games = ids.map((id) => {
  const s = JSON.parse(fs.readFileSync(path.join(HERE, "espn", id + ".json"), "utf8")), comp = s.header.competitions[0];
  const g = { id, teams: {}, players: [] };
  for (const c of comp.competitors) g.teams[c.homeAway] = { tri: NBA3[c.team.abbreviation] || c.team.abbreviation, pts: Number(c.score) };
  for (const tm of s.boxscore.players) {
    const tri = NBA3[tm.team.abbreviation] || tm.team.abbreviation, st = tm.statistics[0], nm = st.names || st.labels;
    for (const a of st.athletes) {
      if (a.didNotPlay || !a.stats || !a.stats.length) continue;
      const v = Object.fromEntries(nm.map((k, i) => [k, a.stats[i]])), m = (x) => Number(String(x || "0").split("-")[0]) || 0;
      if (!(Number(v.MIN) >= 1)) continue;
      g.players.push({ id: a.athlete.id, name: a.athlete.displayName, team: tri, pts: +v.PTS || 0, reb: +v.REB || 0, ast: +v.AST || 0, stl: +v.STL || 0, blk: +v.BLK || 0, fg3m: m(v["3PT"]), fgm: m(v.FG), ftm: m(v.FT) });
    }
  }
  for (const ha of ["away", "home"]) { const t = g.teams[ha]; for (const k of TEAMK) if (k !== "pts") t[k] = g.players.filter((p) => p.team === t.tri).reduce((n, p) => n + p[k], 0); }
  return g;
});
const expect = new Map(), notes = [];
const want = (k, what) => expect.set(k, what);
let tdSoFar = (X.tripleDoubles || []).length; const debuts = (X.fortyInDebut || []).length; let debutToday = 0;
games.forEach((g, i) => {
  const earlier = games.slice(0, i), A = g.teams.away, H = g.teams.home;
  console.log(`\n== game ${i + 1}: ${A.tri} ${A.pts} @ ${H.tri} ${H.pts} | ` + ["away", "home"].map((ha) => g.teams[ha].tri + " " + TEAMK.slice(1).map((k) => g.teams[ha][k] + " " + k).join(", ")).join(" | "));
  // team highs
  for (const ha of ["away", "home"]) for (const k of TEAMK) {
    const t = g.teams[ha], o = g.teams[ha === "away" ? "home" : "away"], L = X.teamGame[XK[k]]; if (!L || !L.length) continue;
    let top = Math.max(L[0][0], ...earlier.flatMap((e) => [e.teams.away[k], e.teams.home[k]]));
    if (o[k] > t[k] && o[k] > top) top = o[k];
    if (t[k] >= top) want(`cc-xmas-teamgame-${g.id}-${t.tri}-${k}`, `${t[k] > top ? "RECORD" : "TIES"} ${t[k]} ${k} (top ${top})`);
  }
  for (const p of g.players) {
    const me = X.players[p.id];
    // single-game lists
    for (const st of Object.keys(XK)) for (const which of ["all", "rookie"]) {
      const L = which === "all" ? X.singleGame[XK[st]] : rookies.has(p.id) && X.rookie ? X.rookie[XK[st]] : null, v = p[st];
      if (!L || !L.rows || !L.rows.length || v <= 0) continue;
      const B = L.rows.map((r) => r[0]).concat(which === "all" ? earlier.flatMap((e) => e.players.map((q) => q[st])) : []);
      const top = Math.max(...B), last = L.rows[L.rows.length - 1][0], place = 1 + B.filter((x) => x > v).length;
      const same = g.players.filter((q) => q.id !== p.id && q[st] > v && (which === "all" || rookies.has(q.id))).length;
      const key = `cc-xmas-${which}-${p.id}-${st}-made`;
      if (v > top) want(key, `RECORD ${v} ${st}`); else if (v === top) want(key, `TIES ${v} ${st}`);
      else if (which === "all" && v >= last && v >= (PLACE_MIN[st] || 0) && place <= Math.min(L.rows.length, 5)) want(key, `LIST ${v} ${st} place ${place}`);
      if (expect.has(key) && same) notes.push(`SAME GAME: ${p.name} ${v} ${st} has a card (${expect.get(key)}) while ${same} other player(s) in his game have more`);
    }
    // his team's own Christmas highs
    const FH = X.franchiseHighs[p.team];
    if (FH) for (const st of ["pts", "reb", "ast"]) {
      const mark = FH[st][0][0], v = p[st]; if (v < mark) continue;
      const allTop = Math.max(...X.singleGame[XK[st]].rows.map((r) => r[0]), ...earlier.flatMap((e) => e.players.map((q) => q[st])));
      if (v >= allTop) continue;
      want(`cc-xmas-team-${p.team}-${p.id}-${st}`, `${v > mark ? "TEAM RECORD" : "TIES TEAM"} ${v} ${st} (mark ${mark})`);
      const mates = g.players.filter((q) => q.id !== p.id && q.team === p.team && q[st] >= mark);
      if (mates.length) notes.push(`SAME GAME: ${p.name} (${p.team}) ${v} ${st} against the team mark ${mark}; teammate(s) also there: ${mates.map((q) => q.name + " " + q[st]).join(", ")}`);
    }
    // triple-double, debut
    if (["pts", "reb", "ast", "stl", "blk"].filter((k) => p[k] >= 10).length >= 3) { want(`cc-xmas-td-${p.id}`, `TD, the ${tdSoFar + 1}th by the bridge's count`); p.td = 1; }
    if (p.pts >= 40 && !(me && me.c[0] > 0)) { want(`cc-xmas-debut-${p.id}`, `40 IN DEBUT ${p.pts}`); debutToday++; if (debutToday > 1) notes.push(`TWO DEBUTS OF 40 TODAY: ${p.name} is the ${debuts + debutToday}th, the card counts ${debuts + 1}`); }
  }
  const tds = g.players.filter((p) => p.td);
  if (tds.length > 1) notes.push(`SAME GAME: ${tds.length} triple-doubles in ${A.tri} @ ${H.tri} (${tds.map((p) => p.name).join(", ")}): each card counts ${tdSoFar + 1}`);
  tdSoFar += tds.length;
  const big = g.players.filter((p) => p.pts >= 40 || p.reb >= 17 || p.ast >= 13 || p.stl >= 5 || p.blk >= 6 || p.fg3m >= 7).map((p) => `${p.name} ${p.pts}/${p.reb}/${p.ast} ${p.stl}s ${p.blk}b ${p.fg3m}x3`);
  if (big.length) console.log("   lines: " + big.join("; "));
});
console.log("\n-- the recount against the cards standing at the end (career cards and watches aside) --");
let ok = 0;
for (const [k, w] of expect) { const c = end.get(k); if (!c) console.log(`MISSING  ${k}: expected ${w}`); else { const t = c[1] + " | " + c[2]; const good = /RECORD|TIES|LIST|TD|DEBUT/.test(w) && ((/^RECORD|TEAM RECORD/.test(w) && / RECORD$/.test(c[1]) && !/TIES/.test(c[1])) || (/^TIES/.test(w) && /TIES/.test(c[1])) || (/^LIST/.test(w) && /LIST/.test(c[1])) || /^TD/.test(w) || /DEBUT/.test(w)); if (good) ok++; else console.log(`DIFFERS  ${k}: expected ${w}; card: ${t.slice(0, 200)}`); } }
for (const [k, c] of end) if (!expect.has(k) && !/-career-|-record$|-near$/.test(k)) console.log(`UNEXPECTED ${k}: ${c[1]} | ${c[2].slice(0, 200)}`);
console.log(`agree: ${ok} of ${expect.size}`);
console.log("watches still up after the last final: " + [...end.keys()].filter((k) => /-record$|-near$/.test(k)).length);
for (const [k, c] of end) if (/-career-/.test(k)) { const id = k.split("-")[3], st = k.split("-")[4], me = X.players[id]; const p = games.flatMap((g) => g.players).find((q) => q.id === id); console.log(`CAREER ${c[2].slice(0, 170)} || before ${me ? me.c[COL[st]] : 0} in ${me ? me.c[0] : 0} g, today ${p ? p[st] : "?"}; list: ${X.career[XK[st]].slice(0, 6).map((r) => r[0] + " " + r[1]).join(", ")}`); }
console.log(notes.length ? "\n" + notes.join("\n") : "\nno same-game overlaps on this day");
