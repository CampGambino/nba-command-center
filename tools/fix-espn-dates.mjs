#!/usr/bin/env node
// Puts NBA.com's day on the games ESPN files under the wrong day (src/data/espn-date-fixes.json), in every history file
// under src/data. 0.370.150 (the user, 12/28/26: "Fix the wrong dates"): three games of late February 2020 sat a day late
// in the career game logs, the results history and the files made from them; a fourth, GSW @ PHX, was right in the career
// logs and a day late in ESPN's own player logs. Found when every game from 2003-04 on was laid against NBA.com's game
// list (claude/who-played-archive-2026-12-28.md).
//
//   node tools/fix-espn-dates.mjs            what would change, file by file
//   node tools/fix-espn-dates.mjs --write    change the files
//
// Run it again (it changes nothing twice) after any tool rebuilds a history file from ESPN's dates.
// The rule, for a row (an array or object) that holds the wrong day: it is this game when it also names one of the two
// teams or one of the players in the game's box score, because neither team played anyone on the wrong day. The one
// exception is Golden State, which did play on 3/1/2020 (Washington): there the row must name Phoenix or a Suns player.
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."); const WRITE = process.argv.includes("--write");
const { games } = JSON.parse(fs.readFileSync(path.join(root, "src/data/espn-date-fixes.json")));
// only strings count: a team code, a player id and a name are strings in these files, and a number may be a score (136 is also Vince Carter's id)
const prims = (node) => (Array.isArray(node) ? node : Object.values(node)).filter((x) => typeof x === "string");
export function fixDates(j) {
  let changed = 0;
  const visit = (node, keys) => { if (!node || typeof node !== "object") return;
    const set = new Set(prims(node));
    for (const g of games) { if (!set.has(g.wrong)) continue;
      const has = (v) => set.has(v) || keys.includes(v); const busy = g.away === "GSW" && g.wrong === "2020-03-01"; // the one team with another game that day
      const people = g.players.filter((p) => !busy || p[2] === g.home);
      const team = busy ? has(g.home) : has(g.away) || has(g.home);
      if (!(team || people.some((p) => has(p[0]) || set.has(p[1])))) continue;
      if (Array.isArray(node)) node.forEach((x, i) => { if (x === g.wrong) { node[i] = g.right; changed++; } }); else for (const k of Object.keys(node)) if (node[k] === g.wrong) { node[k] = g.right; changed++; } }
    if (Array.isArray(node)) { // a list of rows that begin with their day and were in day order stays in day order
      const day = (r) => (Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(r[0]) ? r[0] : null), inOrder = () => node.every((r, i) => day(r) && (!i || day(node[i - 1]) <= day(r)));
      const was = node.length > 1 && inOrder(), before = changed; for (const x of node) visit(x, keys);
      if (was && changed > before && !inOrder()) { const at = new Map(node.map((r, i) => [r, i])); node.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : at.get(a) - at.get(b))); }
    } else for (const [k, v] of Object.entries(node)) visit(v, [...keys, k]); };
  visit(j, []); return changed;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const dir = path.join(root, "src/data"); let total = 0;
  for (const f of fs.readdirSync(dir).filter((f) => /\.json(\.gz)?$/.test(f) && f !== "espn-date-fixes.json").sort()) {
    const p = path.join(dir, f), gz = /\.gz$/.test(f); let raw; try { raw = gz ? zlib.gunzipSync(fs.readFileSync(p)).toString() : fs.readFileSync(p, "utf8"); } catch { continue; }
    if (!games.some((g) => raw.includes(g.wrong))) continue; let j; try { j = JSON.parse(raw); } catch { continue; }
    const n = fixDates(j); if (!n) continue; total += n; console.log(`${f}: ${n} date${n === 1 ? "" : "s"}`);
    if (WRITE) { const out = JSON.stringify(j) + (raw.endsWith("\n") ? "\n" : ""); fs.writeFileSync(p, gz ? zlib.gzipSync(out, { level: 9 }) : out); }
  }
  console.log(`${total} dates ${WRITE ? "changed" : "would change (run with --write)"}`);
}
