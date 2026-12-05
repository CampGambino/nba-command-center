// 0.242.0: the inputs build-feat-runs.mjs needs, made from the box-score archive instead of ESPN's
// scoreboards and summaries. The archive has NBA.com's box score wherever ESPN's is empty (patch-nbacom.mjs),
// so no team-season is blind (the Bulls and Pelicans of 2012-13 to 2017-18 were). One game per real game:
// ESPN's empty duplicate copies are skipped by the archive readers' own rule (counted.mjs).
//
//   node tools/feat-runs-from-archive.mjs --archive /home/claude/work/full --boards <out dir> --dir <out dir>
//   node tools/build-feat-runs.mjs --boards <same> --dir <same> --no-fetch
//   node tools/feat-runs-older.mjs
import fs from "node:fs";
import path from "node:path";
import { countedGame } from "./odd-games/counted.mjs";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ARCH = arg("--archive"), BOARDS = arg("--boards"), DIR = arg("--dir");
if (!ARCH || !BOARDS || !DIR) { console.error("usage: feat-runs-from-archive.mjs --archive <dir of f-*.json> --boards <out> --dir <out>"); process.exit(1); }
fs.mkdirSync(BOARDS, { recursive: true }); fs.mkdirSync(DIR, { recursive: true });

const by = {}, seen = new Set();
let n = 0;
for (const f of fs.readdirSync(ARCH).sort()) {
  if (!f.startsWith("f-") || f.startsWith("f-old")) continue; // f-old: 1973-93, added by feat-runs-older.mjs
  const g = JSON.parse(fs.readFileSync(path.join(ARCH, f), "utf8"));
  if (!countedGame(g, seen)) continue;
  const id = f.slice(2, -5);
  (by[g.d] ??= []).push({ id, type: 2, c: g.t.map((t) => ({ ha: t.home ? "home" : "away", a: t.t, s: t.s, ls: [0, 0, 0, 0] })) });
  // the player line build-feat-runs reads: [id, name, min, pts, reb, ast, stl, blk, fg3m]
  const p = g.t.map((t) => ({ t: t.t, id: null, p: t.p.map((r) => [r[0], r[1], r[4], r[5], r[14], r[15], r[16], r[17], r[8]]) }));
  fs.writeFileSync(path.join(DIR, `p-${id}.json`), JSON.stringify(p));
  n++;
}
for (const [d, ev] of Object.entries(by)) fs.writeFileSync(path.join(BOARDS, `ls-${d}.json`), JSON.stringify({ events: ev }));
console.log(n, "games,", Object.keys(by).length, "days");
