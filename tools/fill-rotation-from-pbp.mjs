#!/usr/bin/env node
/**
 * A game's rotation rebuilt from ESPN's play-by-play, for a game whose NBA.com rotation is missing (0.156.0).
 *
 * NBA.com's gamerotation for MIL at MIA, 11/18/26 lists no MIL stints and 3 MIA stints, so the Lineups page left the game
 * out (0.151.0). The user sent Basketball-Reference's box score for it (11/24). Game Flow's stints from ESPN's
 * play-by-play (src/gameflow/model.js buildStints) are written in NBA.com's format only if EVERY player's seconds and
 * plus-minus equal the hand-read box score exactly; otherwise nothing is written and the differences are printed.
 *
 *   node tools/fill-rotation-from-pbp.mjs src/data/boxchecks/<file>.json [--write]
 * The box file: { espnId, nbaId, d, away, home, cols: [name, mp, ..., pm], teams: { TRI: [[name, "mm:ss", ..., pm]] } }
 * 0.361.1: add clock: "whole" for a box score that drops the game clock's tenths (Basketball-Reference): the rebuilt
 * seconds are then counted the same way and must be equal exactly (src/gameflow/rotation.js).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { expandFeeds } = await import("../src/gameflow/feeds.js");
const { buildStints } = await import("../src/gameflow/model.js");
const { SEASON } = await import("../src/season.js");
const file = process.argv[2], WRITE = process.argv.includes("--write");
const BX = JSON.parse(fs.readFileSync(file, "utf8"));
const year = String(+SEASON.slice(0, 4) + 1);
const F = expandFeeds(JSON.parse(fs.readFileSync(path.join(root, "docs", "data", "flow", year, `${BX.espnId}.json`), "utf8")));
const G = buildStints(F.pbp, F.box);
// 0.287.0: the rebuilding and the checks are src/gameflow/rotation.js (the nightly pull uses the same, with NBA.com's own
// box score). A box file names its source in `_about`; a file with only name, mp and pm columns is enough.
const { rotationFromPlays, plainName, clockSeconds } = await import("../src/gameflow/rotation.js");
// NBA.com person ids from this season's other rotation and hustle files
const rotDir = path.join(root, "history", "nbacom", SEASON), nbaId = new Map();
for (const f of fs.readdirSync(rotDir).filter((x) => /^g-\d+\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(path.join(rotDir, f), "utf8"));
  for (const part of [j.rot, j.hustle]) for (const rows of Object.values(part || {})) for (const r of rows) if (!nbaId.has(plainName(r[1]))) nbaId.set(plainName(r[1]), [String(r[0]), r[1]]);
}
const iMP = BX.cols.indexOf("mp"), iPM = BX.cols.indexOf("pm");
const box = Object.fromEntries(Object.entries(BX.teams).map(([tri, rows]) => [tri, rows.map((r) => [r[0], clockSeconds(r[iMP]), r[iPM]])]));
const { rot, bad, n } = rotationFromPlays(G, box, nbaId, null, { wholeClock: BX.clock === "whole" });
if (bad.length) { console.log(`not written: ${bad.length} difference${bad.length === 1 ? "" : "s"} among ${n} players\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`${BX.away} at ${BX.home} ${BX.d}: all ${n} players' seconds and plus-minus equal the box score; ${Object.entries(rot).map(([t, r]) => `${t} ${r.length} stints`).join(", ")}`);
if (!WRITE) { console.log("(dry run: --write to save)"); process.exit(0); }
const out = path.join(rotDir, `g-${BX.nbaId}.json`);
const J = JSON.parse(fs.readFileSync(out, "utf8"));
const was = Object.values(J.rot || {}).some((r) => r.length >= 5) ? "broken" : "missing";
J.rot = rot;
J.rotFrom = `ESPN play-by-play (Game Flow's stints), every player's seconds and plus-minus equal to ${path.relative(root, file)}; NBA.com's rotation for this game is ${was}`;
J.incomplete = (J.incomplete || []).filter((x) => !x.startsWith("rot "));
if (!J.incomplete.length) delete J.incomplete;
delete J.fillWhy;   // the pull's reason for not filling it: it is filled
fs.writeFileSync(out, JSON.stringify(J));
console.log(`written: ${path.relative(root, out)}`);
