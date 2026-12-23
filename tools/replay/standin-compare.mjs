// Two stand-in runs of one day, card by card: the words each card showed, in order.
//   REPLAY_DIR=<dir> node tools/replay/standin-compare.mjs <TAG a> <TAG b>
import fs from "node:fs";
import path from "node:path";
const HERE = process.env.REPLAY_DIR || "/tmp/replay", OUT = path.join(HERE, "standin");
const [a, b] = process.argv.slice(2), J = (t) => JSON.parse(fs.readFileSync(path.join(OUT, t + ".json"), "utf8")), A = J(a), B = J(b);
const seq = (o) => { const m = new Map(); for (const e of o.log) { if (!m.has(e.k)) m.set(e.k, []); m.get(e.k).push(e.gone ? "(taken down)" : `${e.ended ? "ENDED " : ""}${e.icon} | ${e.text}`); } return m; };
const SA = seq(A), SB = seq(B); let same = 0; const diff = [];
for (const k of new Set([...SA.keys(), ...SB.keys()])) { const x = SA.get(k), y = SB.get(k); if (x && y && JSON.stringify(x) === JSON.stringify(y)) same++; else diff.push([k, x, y]); }
console.log(`${a} against ${b}: cards ever ${SA.size} / ${SB.size}; the same words all the way: ${same}; differ: ${diff.length}; errors ${A.xmasErr || "none"} / ${B.xmasErr || "none"}`);
const tail = (x) => (x || ["(never)"]).slice(-3).map((t) => t.slice(0, 175)).join("\n          → ");
for (const [k, x, y] of diff) console.log(`  ${k}\n     before: ${tail(x)}\n     after:  ${tail(y)}`);
