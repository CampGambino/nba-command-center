// A stand-in run with reloads (REFRESH=…) against the same day without: the words each card ends with.
//   REPLAY_DIR=<dir> node tools/replay/standin-reloads.mjs <TAG without> <TAG with reloads>
// a run with reloads against the same day without: the words each card ends with, and what each reload brought back
import fs from "node:fs";
import path from "node:path";
const HERE = process.env.REPLAY_DIR || "/tmp/replay", OUT = path.join(HERE, "standin");
const [a, b] = process.argv.slice(2), J = (t) => JSON.parse(fs.readFileSync(path.join(OUT, t + ".json"), "utf8")), A = J(a), B = J(b);
const end = (j) => new Map(j.end.map((c) => [c[0], `${c[3] ? "ENDED " : ""}${c[1]} | ${c[2]}`]));
const EA = end(A), EB = end(B); let same = 0; const diff = [];
for (const k of new Set([...EA.keys(), ...EB.keys()])) { if (EA.get(k) === EB.get(k)) same++; else diff.push(k); }
console.log(`${a} (no reload) against ${b}: standing at the end ${EA.size} / ${EB.size}; the same words: ${same}; differ: ${diff.length}`);
for (const k of diff) console.log(`  ${k}\n     no reload: ${(EA.get(k) || "(not there)").slice(0, 190)}\n     reloads:   ${(EB.get(k) || "(not there)").slice(0, 190)}`);
// every wording a Christmas card showed with reloads that it never showed without
const words = (j) => { const m = new Map(); for (const e of j.log) if (!e.gone) { if (!m.has(e.k)) m.set(e.k, new Set()); m.get(e.k).add(`${e.icon} | ${e.text}`); } return m; };
const WA = words(A), WB = words(B); let odd = 0;
for (const [k, set] of WB) for (const w of set) if (!(WA.get(k) && WA.get(k).has(w))) { odd++; if (/^cc-xmas/.test(k) || odd <= 6) console.log(`  ONLY WITH RELOADS ${k}: ${w.slice(0, 200)}`); }
console.log(`wordings seen only with reloads: ${odd}`);
const hm = (s) => new Date(B.t0 + s * 1000 - 5 * 3600e3).toISOString().slice(11, 16);
let i = 0; const L = B.log;
while (i < L.length) { if (L[i].k !== "(refresh)") { i++; continue; } const at = L[i].at; let gone = 0, back = 0, backX = 0; const goneK = new Set(), backK = new Set(); let j = i + 1; for (; j < L.length && L[j].at <= at + 60; j++) { if (L[j].gone) { gone++; goneK.add(L[j].k); } else { back++; backK.add(L[j].k); } } const lost = [...goneK].filter((k) => !backK.has(k)); console.log(`reload at ${hm(at)}: ${goneK.size} cards were up, ${[...goneK].filter((k) => backK.has(k)).length} back within a minute; not back: ${lost.length}${lost.length ? " (" + lost.slice(0, 6).join(", ") + ")" : ""}`); i = j; }
