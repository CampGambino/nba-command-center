import fs from "node:fs";
const HERE = process.env.REPLAY_DIR || "/home/claude/replay", nights = process.argv.slice(2);   // node tools/replay/count-cards.mjs 2026-11-18 2026-11-23 …
const fam = (x) => {
  let i = (x.icon || "").replace(/ · AS IT STANDS/, "").replace(/ · RECORD/, "");
  i = i.replace(/(📈|🎯) PASSING .*/, "$1 PASSING …").replace(/^(📈|🎯) [\d,]+ .*/, "$1 ROUND NUMBER").replace(/^(🔥|🎯|🔁) \d+ STRAIGHT (GAMES|MAKES)/, "$1 # STRAIGHT $2")
    .replace(/🕰️ FIRST SINCE \d+/, "🕰️ FIRST SINCE …").replace(/🛡️ FIRST \d+ ALLOWED/, "🛡️ FIRST # ALLOWED").replace(/🎉 [\d,]+$/, "🎉 REACHED").replace(/🎉 TOP \d+/, "🎉 TOP #").replace(/^↩️ .*/, "↩️ TAKEN BACK / CAUGHT UP");
  return i;
};
const T = {}, tot = {}, games = {};
for (const d of nights) {
  const R = JSON.parse(fs.readFileSync(`${HERE}/out/${d}.json`, "utf8"));
  games[d] = R.games;
  for (const c of R.cards) {
    if (c.change) continue;
    const pre = /^cc-(pre|foulwatch)-/.test(c.k) || c.live === false && /Pre-game/.test(c.k);
    const f = (pre ? "pre-game · " : "") + fam(c);
    (T[f] ??= {})[d] = (T[f][d] || 0) + 1; tot[d] = (tot[d] || 0) + 1;
  }
}
const rows = Object.entries(T).map(([f, o]) => [f, nights.map((d) => o[d] || 0)]).sort((a, b) => b[1].reduce((s, v) => s + v, 0) - a[1].reduce((s, v) => s + v, 0));
console.log("card | " + nights.map((d) => d.slice(5)).join(" | ") + " | per night | per game");
for (const [f, v] of rows) { const s = v.reduce((a, b) => a + b, 0); console.log(`${f} | ${v.join(" | ")} | ${(s / nights.length).toFixed(1)} | ${(s / nights.reduce((a, d) => a + games[d], 0)).toFixed(2)}`); }
console.log("TOTAL | " + nights.map((d) => tot[d]).join(" | ") + " | " + (nights.reduce((a, d) => a + tot[d], 0) / nights.length).toFixed(1));
console.log("games | " + nights.map((d) => games[d]).join(" | "));
