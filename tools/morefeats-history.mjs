#!/usr/bin/env node
// Tables from the box-score archive (1993-94 to 2025-26) for src/records/morefeats.js (0.209.0; the user, 12/2: "all nine work").
//
//   node --max-old-space-size=4000 tools/morefeats-history.mjs [--dir /home/claude/work/full]
//     →  src/data/morefeats-history-2025-26.json.gz
//
//   firstN        { kind: [for N = 1..82: [[count, id, season]] the FIRSTN.keep most through a player's first N career games] }:
//                 debuts from 1993-94 (the rule of tools/season-history.mjs: ESPN's debut year, or a first season from 1994-95)
//   runs          { kind: [[games, id, season, last date]] } the MADE_RUN.keep longest runs in a season, one a player-season
//   trios         { "pts-reb-ast": { h: [[x, y, z, n]], top: [[x, y, z, id, team, date]] } }: every line's cell (morefeats.js
//                 trioCell: each stat capped, 0 where not notable), only cells with 2+ notable stats; top: the games whose own
//                 count (games at least as big in all three) is RARE_MAX + 1 or fewer
//   seasonCombos  { kind: [[count, id, season]] } the SEASON_COMBO.keep most in a season
//   pairs         { kind: { top: [[count, "idA|idB"]] the PAIR.keep most, cur: { "idA|idB": count } (a player of 2024-25 or 2025-26) } }
//   ageCut        { kind: { N: [[count, id]] the AGE_CUT.keep most at N or younger }, cur: { kind: { id: { N: count } } } (born 1998 on) }
//   pos           { id: "G" | "F" | "C" }: the most common of ESPN's position labels in his games (G-F and F-C count half each)
//   nights        { date: [games, p50, p40, td, r20, a15, t8, p30] } (morefeats.js NIGHT_COLS)
//
// 0.210.0: --older adds NBA.com's 1976-77 to 1992-93 games (f-old-*.json, tools/older-archive.mjs; ids src/data/older-ids.json).
// `from` is then "1976-77"; a kind counts only seasons from its stats' first whole one (morefeats.js STAT_FROM: steals, blocks and
// offensive rebounds from 1983-84). A rookie before 1993-94 is one whose NBA.com debut is his first season here, and in 1976-77
// one drafted in 1976: the ABA's players joined the NBA that season (David Thompson, drafted 1975, had played 1975-76 in it).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { countedGame } from "./odd-games/counted.mjs";
import { CUP_TITLE_DATES } from "../src/situations/results.js";
import { FIRSTN_KINDS, FIRSTN, RUN_KINDS, MADE_RUN, TRIOS, trioId, trioCell, CAPS, RARE_MAX, SEASON_COMBOS, SEASON_COMBO, PAIR_KINDS, PAIR, pairKey,
  AGE_CUT_FEATS, AGE_CUTS, AGE_CUT, NIGHT_KINDS, NIGHT_COLS, years, STAT_FROM, statsOf } from "../src/records/morefeats.js";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), OLDER = process.argv.includes("--older"), FIRST = OLDER ? 1973 : 1993;
const OLD = fs.existsSync("src/data/older-ids.json") ? JSON.parse(fs.readFileSync("src/data/older-ids.json", "utf8")) : {};
if (!OLDER) for (const k of ["dob", "debut", "drafted", "pos"]) OLD[k] = {};   // NBA.com's positions (posNba) are used either way
const win = (stats) => Math.max(FIRST, ...stats.map((k) => STAT_FROM[k] ?? FIRST));   // the first season a kind counts
const ALIAS = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", VAN: "MEM", SEA: "OKC", NJ: "BKN", NOK: "NOP", NOH: "NOP", PHO: "PHX", CHH: "CHA" }, tri = (a) => ALIAS[a] || a;
const seasonOf = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const tag = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const B = JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8")), DEBUT = { ...(OLD.debut || {}), ...(B.debut || {}) }, DOB = { ...(OLD.dob || {}), ...(B.dob || {}) };

const games = [], seen = new Set(), NAME = {};
for (const f of fs.readdirSync(DIR).filter((x) => (OLDER ? /^f-(nba-|old-)?\d+\.json$/ : /^f-(nba-)?\d+\.json$/).test(x))) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (g?.d && countedGame(g, seen, CUP_TITLE_DATES)) games.push(g);
}
games.sort((a, b) => a.d.localeCompare(b.d));
const through = games[games.length - 1].d;

const P = {}, posN = {}, nights = {}, pairCount = {}, lines = [];
const GRP = { PG: "G", SG: "G", G: "G", SF: "F", PF: "F", F: "F", C: "C", "G-F": "GF", "F-G": "GF", "F-C": "FC", "C-F": "FC" };
for (const g of games) {
  const s = seasonOf(g.d), N = (nights[g.d] ??= Array(NIGHT_COLS.length).fill(0));
  N[0]++;
  for (const t of g.t) {
    const met = Object.fromEntries(PAIR_KINDS.map((k) => [k[0], []]));
    for (const p of t.p) {
      if (!(p[4] > 0 || p[5] > 0)) continue;
      const id = String(p[0]); if (p[1]) NAME[id] = p[1];
      const l = { pts: p[5] || 0, fgm: p[6] || 0, fg3m: p[8] || 0, ftm: p[10] || 0, oreb: p[12] || 0, reb: p[14] || 0, ast: p[15] || 0, stl: p[16] || 0, blk: p[17] || 0 };
      (P[id] ??= []).push([s, g.d, l]);
      lines.push([id, tri(t.t), g.d, l, s]);
      const gr = GRP[p[2]]; if (gr) { const o = (posN[id] ??= { G: 0, F: 0, C: 0 }); if (gr.length === 1) o[gr]++; else { o[gr[0]] += 0.5; o[gr[1]] += 0.5; } }
      NIGHT_KINDS.forEach(([k, test]) => { if (test(l)) N[NIGHT_COLS.indexOf(k)]++; });
      for (const [k, test] of PAIR_KINDS) if (test(l)) met[k].push(id);
    }
    for (const [k, ids] of Object.entries(met)) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const pk = pairKey(ids[i], ids[j]); (pairCount[k] ??= {})[pk] = (pairCount[k][pk] || 0) + 1; }
  }
}
const topK = (list, K) => list.sort((a, b) => b[0] - a[0]).slice(0, K);

// 1, 2, 4, 6: by player
const firstN = {}, runs = {}, seasonCombos = {}, ageCut = {}, ageCur = {};
const recent = new Set();
for (const [id, gs] of Object.entries(P)) {
  if (gs.some((x) => x[0] >= 2024)) recent.add(id);
  const deb = DEBUT[id], dr = OLD.drafted?.[id];
  const aba = gs[0][0] <= 1976 && id.startsWith("n") && dr !== gs[0][0];   // an ABA player's first NBA season, 1976-77
  if (!aba && (deb != null ? deb === gs[0][0] : gs[0][0] >= FIRST + 1)) {
    const c = {};
    gs.slice(0, 82).forEach((x, i) => { for (const [k, t] of FIRSTN_KINDS) { if (t(x[2])) c[k] = (c[k] || 0) + 1; if (c[k]) ((firstN[k] ??= [])[i] ??= []).push([c[k], id, tag(gs[0][0])]); } });
  }
  const bySeason = {};
  for (const x of gs) (bySeason[x[0]] ??= []).push(x);
  for (const [s, sg] of Object.entries(bySeason)) {
    for (const [k, t, , st] of RUN_KINDS) { if (+s < win(st)) continue; let n = 0, best = 0, end = null; for (const x of sg) { n = t(x[2]) ? n + 1 : 0; if (n > best) { best = n; end = x[1]; } } if (best >= 2) (runs[k] ??= []).push([best, id, tag(+s), end]); }
    const c = {}; for (const x of sg) for (const [k, t] of SEASON_COMBOS) if (+s >= win(statsOf(t)) && t(x[2])) c[k] = (c[k] || 0) + 1;
    for (const [k, v] of Object.entries(c)) (seasonCombos[k] ??= []).push([v, id, tag(+s)]);
  }
  const dob = DOB[id];
  if (dob) {
    const c = {};
    for (const x of gs) { const a = years(dob, x[1]); if (a > AGE_CUTS[AGE_CUTS.length - 1]) break; for (const [k, t] of AGE_CUT_FEATS) if (t(x[2])) for (const N of AGE_CUTS) if (a <= N) ((c[k] ??= {})[N] = (c[k][N] || 0) + 1); }
    for (const [k, byN] of Object.entries(c)) {
      for (const [N, v] of Object.entries(byN)) ((ageCut[k] ??= {})[N] ??= []).push([v, id]);
      if (dob >= "1998-01-01") (ageCur[k] ??= {})[id] = byN;
    }
  }
}
for (const k of Object.keys(firstN)) firstN[k] = firstN[k].map((L) => topK(L || [], FIRSTN.keep));
for (const k of Object.keys(runs)) runs[k] = topK(runs[k], MADE_RUN.keep);
for (const k of Object.keys(seasonCombos)) seasonCombos[k] = topK(seasonCombos[k], SEASON_COMBO.keep);
for (const k of Object.keys(ageCut)) for (const N of Object.keys(ageCut[k])) ageCut[k][N] = topK(ageCut[k][N], AGE_CUT.keep);
ageCut.cur = ageCur;

// 5: pairs
const pairs = {};
for (const [k, m] of Object.entries(pairCount)) {
  const all = Object.entries(m).map(([pk, c]) => [c, pk]);
  pairs[k] = { top: topK(all, PAIR.keep), cur: Object.fromEntries(Object.entries(m).filter(([pk]) => pk.split("|").some((id) => recent.has(id)))) };
}

// 3: trios
const trios = {};
for (const t of TRIOS) {
  const [A, Bc, C] = t.map((k) => CAPS[k]), ix = (x, y, z) => (x * (Bc + 1) + y) * (C + 1) + z, G = new Int32Array((A + 1) * (Bc + 1) * (C + 1));
  const cells = [];
  for (const [id, team, d, l, s] of lines) { if (s < win(t)) continue; const c = trioCell(t, l); if (c.filter((x) => x > 0).length < 2) continue; G[ix(...c)]++; cells.push([c, id, team, d]); }
  const h = [];
  for (let x = 0; x <= A; x++) for (let y = 0; y <= Bc; y++) for (let z = 0; z <= C; z++) if (G[ix(x, y, z)]) h.push([x, y, z, G[ix(x, y, z)]]);
  const S = Int32Array.from(G);
  for (let x = A; x >= 0; x--) for (let y = Bc; y >= 0; y--) for (let z = C; z >= 0; z--) {
    let v = S[ix(x, y, z)];
    if (x < A) v += S[ix(x + 1, y, z)]; if (y < Bc) v += S[ix(x, y + 1, z)]; if (z < C) v += S[ix(x, y, z + 1)];
    if (x < A && y < Bc) v -= S[ix(x + 1, y + 1, z)]; if (x < A && z < C) v -= S[ix(x + 1, y, z + 1)]; if (y < Bc && z < C) v -= S[ix(x, y + 1, z + 1)];
    if (x < A && y < Bc && z < C) v += S[ix(x + 1, y + 1, z + 1)];
    S[ix(x, y, z)] = v;
  }
  trios[trioId(t)] = { h, top: cells.filter(([c]) => S[ix(...c)] <= RARE_MAX + 1).map(([c, id, team, d]) => [...c, id, team, d]) };
}

// 7: position
const pos = {};
// 0.210.0: a clear position or "?": ESPN's labels one way 80%+ of his games (G-F and F-C count half each way), and NBA.com's
// label (players of 1976-77 to 1992-93) without a hyphen. Kobe Bryant is "?" (ESPN mostly F, NBA.com "F-G"): a swingman's
// rank by position isn't said, nor anyone's past him (src/records/morefeats.js posClause).
for (const [id, o] of Object.entries(posN)) { const tot = o.G + o.F + o.C, best = Object.entries(o).sort((a, b) => b[1] - a[1]); if (tot > 0) pos[id] = best[0][1] / tot >= 0.8 ? best[0][0] : "?"; }
for (const [id, p] of Object.entries({ ...(OLD.posNba || {}), ...(OLD.pos || {}) })) if (P[id]) { const c = p.includes("-") ? "?" : p; pos[id] = !pos[id] ? c : pos[id] !== c ? "?" : c; }
// the user's rulings win over both sources (src/data/positions.json; 12/4: "Magic is a guard and Marion is a forward")
for (const [id, r] of Object.entries(JSON.parse(fs.readFileSync("src/data/positions.json", "utf8")).ruled || {})) if (P[id]) pos[id] = r.pos;

const ids = new Set([...Object.values(firstN).flat(2).map((x) => x[1]), ...Object.values(runs).flat().map((x) => x[1]), ...Object.values(seasonCombos).flat().map((x) => x[1]),
  ...Object.values(pairs).flatMap((p) => [...p.top.flatMap((x) => x[1].split("|")), ...Object.keys(p.cur).flatMap((x) => x.split("|"))]),
  ...Object.entries(ageCut).filter(([k]) => k !== "cur").flatMap(([, byN]) => Object.values(byN).flat().map((x) => x[1])),
  ...Object.values(trios).flatMap((x) => x.top.map((r) => r[3]))]);
const out = { from: `${FIRST}-${String((FIRST + 1) % 100).padStart(2, "0")}`, through, source: (OLDER ? "NBA.com's game logs 1976-77 to 1992-93 (tools/older-archive.mjs) and " : "") + "ESPN box scores 1993-94 to 2025-26, NBA.com's where ESPN's are missing or don't add up (the archive, tools/odd-games/README.md); tools/morefeats-history.mjs",
  games: games.length, firstN, runs, trios, seasonCombos, pairs, ageCut, pos, nights, names: Object.fromEntries([...ids].filter((id) => NAME[id]).sort().map((id) => [id, NAME[id]])) };
const file = "src/data/morefeats-history-2025-26.json.gz", s = JSON.stringify(out);
fs.writeFileSync(file, zlib.gzipSync(s, { level: 9 }));
const size = (o) => (JSON.stringify(o).length / 1e6).toFixed(2);
console.log(`${games.length} games through ${through}; ${(s.length / 1e6).toFixed(1)} MB (${(fs.statSync(file).size / 1e6).toFixed(2)} MB gzipped): firstN ${size(firstN)}, runs ${size(runs)}, trios ${size(trios)}, seasonCombos ${size(seasonCombos)}, pairs ${size(pairs)}, ageCut ${size(ageCut)}, pos ${size(pos)}, nights ${size(nights)}`);
console.log(`trio top games: ${Object.entries(trios).map(([k, v]) => `${k} ${v.top.length}`).join(", ")}`);
