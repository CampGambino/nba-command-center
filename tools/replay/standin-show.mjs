// Every Christmas card of a stand-in run in the order it appeared.   REPLAY_DIR=<dir> [FULL=1] [KEYS=1] node tools/replay/standin-show.mjs <TAG>
import fs from "node:fs";
import path from "node:path";
const HERE = process.env.REPLAY_DIR || "/tmp/replay", OUT = path.join(HERE, "standin");
const tag = process.argv[2], j = JSON.parse(fs.readFileSync(path.join(OUT, tag + ".json"), "utf8"));
console.log(`${tag}: today ${j.today}, Christmas file in ${j.hasXmas}, error ${j.xmasErr || "none"}, ${j.games} games, ${j.log.length} log rows`);
const hm = (s) => { const t = new Date(j.t0 + s * 1000 - 5 * 3600e3); return t.toISOString().slice(11, 16); };
const short = process.env.FULL ? 600 : 260;
let last = new Map();
for (const e of j.log) {
  if (!/^cc-xmas/.test(e.k)) continue;
  if (e.gone) { console.log(`${hm(e.at)} ---- taken down: ${e.k}`); continue; }
  console.log(`${hm(e.at)} ${e.game} Q${e.per} ${e.clock} | ${e.ended ? "ENDED " : ""}${e.icon} | ${e.text.slice(0, short)}${process.env.KEYS ? "  [" + e.k + "]" : ""}`);
}
console.log("standing at the end:", j.end.filter((c) => /^cc-xmas/.test(c[0])).length, "Christmas cards of", j.end.length);
