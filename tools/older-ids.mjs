#!/usr/bin/env node
/**
 * NBA.com's player ids against ESPN's (0.210.0), for the players whose careers run from before 1993-94 into the box-score
 * archive (Michael Jordan, Karl Malone, Hakeem Olajuwon …): one player, one id, across the two sources.
 *
 *   node tools/older-ids.mjs [--logs /home/claude/work/older] [--dir /home/claude/work/full]
 *     →  src/data/older-ids.json  { espn: { nbaId: espnId }, unmatched: [[nbaId, name, from, to, why]], pos: { id: "G"|"F"|"C" } }
 *
 * A player of NBA.com's logs (1976-77 to 1992-93) whose NBA.com career reaches 1993-94 (playerindex TO_YEAR) is matched to the
 * ESPN player of the archive (1993-94 on) with the same name (accents, punctuation and Jr./Sr./II/III aside) whose debut year
 * (src/data/birthdates.json) is within a year of NBA.com's FROM_YEAR, or, without one, whose first archive game is no later than
 * NBA.com's TO_YEAR. Only a single candidate on each side is a match; anything else is listed, not guessed.
 * pos: NBA.com's position label for every player of the older logs (G, F, C, G-F, F-C …), by either id.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const LOGS = arg("--logs", "/home/claude/work/older"), DIR = arg("--dir", "/home/claude/work/full");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
const seasonOf = (d) => { const y = +d.slice(0, 4); return +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; };
const DEBUT = JSON.parse(fs.readFileSync("src/data/birthdates.json", "utf8")).debut || {};

// NBA.com: who played 1976-77 to 1992-93, and each one's career years and position
const PI = JSON.parse(fs.readFileSync(path.join(LOGS, "playerindex.json"), "utf8")).resultSets[0], h = (k) => PI.headers.indexOf(k);
const info = new Map(PI.rowSet.map((r) => [r[h("PERSON_ID")], { name: `${r[h("PLAYER_FIRST_NAME")]} ${r[h("PLAYER_LAST_NAME")]}`, from: +r[h("FROM_YEAR")], to: +r[h("TO_YEAR")], pos: r[h("POSITION")] }]));
const older = new Map();
for (const f of fs.readdirSync(LOGS).filter((x) => /^p-\d{4}-\d\d\.json$/.test(x))) {
  const P = JSON.parse(fs.readFileSync(path.join(LOGS, f), "utf8")).resultSets[0], pi = (k) => P.headers.indexOf(k);
  for (const r of P.rowSet) if (!older.has(r[pi("PLAYER_ID")])) older.set(r[pi("PLAYER_ID")], r[pi("PLAYER_NAME")]);
}
// ESPN: each archive player's name and first season (the archive's own games only, not the older files)
const espn = new Map();
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-)?\d+\.json$/.test(x))) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d || seasonOf(g.d) > 1999) continue;   // a player whose career crosses 1993-94 is in the archive by 1999-00
  for (const t of g.t || []) for (const p of t.p) { const id = String(p[0]), s = seasonOf(g.d), e = espn.get(id); if (!e) espn.set(id, { name: p[1], first: s }); else if (s < e.first) e.first = s; }
}
const byName = new Map();
for (const [id, e] of espn) (byName.get(norm(e.name)) || byName.set(norm(e.name), []).get(norm(e.name))).push(id);
const out = { espn: {}, unmatched: [], pos: {} };
const crossers = [...older].filter(([nid]) => (info.get(nid)?.to ?? 0) >= 1993);
const claimed = new Map();
for (const [nid, name] of crossers) {
  const I = info.get(nid), C = (byName.get(norm(name)) || []).filter((id) => (DEBUT[id] != null ? Math.abs(DEBUT[id] - I.from) <= 1 : espn.get(id).first <= I.to));
  if (C.length === 1) { if (claimed.has(C[0])) { out.unmatched.push([nid, name, I.from, I.to, `ESPN ${C[0]} also fits NBA.com ${claimed.get(C[0])}`]); continue; } out.espn[nid] = C[0]; claimed.set(C[0], nid); }
  else out.unmatched.push([nid, name, I.from, I.to, C.length ? `${C.length} ESPN players fit (${C.join(", ")})` : "no ESPN player of that name and years"]);
}
// By hand (12/2, each checked by team: his last NBA.com team before 1993-94 against his first in the archive): ESPN's names for
// these differ (Tyrone Bogues, Fat Lever, Danny Schayes, Isaac Austin, Steve Bardo, Eddie A. Johnson, Charles J Jones, John S.
// Williams, Charles Daniel and Charles E. Smith, Michael A. Smith), or ESPN's debut counts the ABA (Moses Malone, 1974).
const BY_HAND = { 77449: "3776", 698: "3746", 7: "3613", 77376: "3763", 279: "3550", 78554: "3537", 177: "73", 293: "3491", 78179: "3492", 78197: "3495", 1134: "28", 76097: "3635" };
for (const [nid, eid] of Object.entries(BY_HAND)) { out.espn[nid] = eid; out.unmatched = out.unmatched.filter((u) => String(u[0]) !== String(nid)); }
// a pair claimed twice: neither is kept
for (const [, , , , why] of out.unmatched) if (/also fits NBA\.com (\d+)/.test(why)) delete out.espn[RegExp.$1];
// NBA.com's label as given ("G", "F-C" …): a hyphenated one is a swingman's, and morefeats-history treats it as no clear position
for (const [nid] of older) { const p = String(info.get(nid)?.pos || ""); if (/^[GFC](-[GFC])?$/.test(p)) out.pos[out.espn[nid] || `n${nid}`] = p; }
// NBA.com's position label for the archive's players too (1993-94 on), matched the same way (a name and a debut within a year,
// one candidate each side): the site says a position only where ESPN's labels and NBA.com's agree (morefeats-history.mjs).
const espnAll = new Map();
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-)?\d+\.json$/.test(x))) {
  let g; try { g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); } catch { continue; }
  if (!g?.d) continue;
  for (const t of g.t || []) for (const p of t.p) { const id = String(p[0]), s = seasonOf(g.d), e = espnAll.get(id); if (!e) espnAll.set(id, { name: p[1], first: s }); else if (s < e.first) e.first = s; }
}
const nbaByName = new Map();
for (const [nid, I] of info) if (I.to >= 1993) (nbaByName.get(norm(I.name)) || nbaByName.set(norm(I.name), []).get(norm(I.name))).push(nid);
out.posNba = {};
for (const [id, e] of espnAll) {
  const deb = DEBUT[id] ?? e.first, C = (nbaByName.get(norm(e.name)) || []).filter((nid) => Math.abs(info.get(nid).from - deb) <= 1);
  if (C.length === 1 && /^[GFC](-[GFC])?$/.test(String(info.get(C[0]).pos || ""))) out.posNba[id] = info.get(C[0]).pos;
}
for (const [nid, eid] of Object.entries(out.espn)) { const p = String(info.get(+nid)?.pos || ""); if (/^[GFC](-[GFC])?$/.test(p)) out.posNba[eid] = p; }
fs.writeFileSync("src/data/older-ids.json", JSON.stringify({ source: "stats.nba.com playerindex (Historical) and leaguegamelog 1976-77 to 1992-93, against the box-score archive's ESPN ids; tools/older-ids.mjs", ...out }));
console.log(`NBA.com positions for ${Object.keys(out.posNba).length} of the archive's ${espnAll.size} players`);
console.log(`${older.size} players in NBA.com's logs 1976-77 to 1992-93; ${crossers.length} play on into 1993-94: ${Object.keys(out.espn).length} matched to ESPN, ${out.unmatched.length} not`);
for (const u of out.unmatched) console.log(`  ${u.join(" | ")}`);
