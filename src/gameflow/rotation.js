/**
 * 0.287.0: a game's rotation rebuilt from ESPN's play-by-play, to stand in for NBA.com's when that one is missing or
 * broken, and only when it equals a box score to the second.
 *
 * The user, 12/8/26, of the one line left in the home page's warning box (NBA.com's rotation for GSW @ NOP of 12/7 is
 * broken; "the nightly pull reads the game again through 12/14"): "ideally there wouldn't be any issue to resolve so
 * those wouldn't be needed. Run a complete check on the issue and how to resolve before it goes unfixed and requires a
 * warning."
 *
 * The check, that day: NBA.com's own box score for the game is whole (each team 240:00, 120-119), and Game Flow's stints
 * from ESPN's plays (src/gameflow/model.js buildStints) give all 23 players the box score's seconds and plus-minus. The
 * eight stints NBA.com's rotation still had right (Stephen Curry's six, Al Horford's two) are the rebuilt ones to the
 * tenth of a second. So the rebuilt stints stand in, for that game and for the next one like it: tools/fetch-rotations.mjs
 * does this itself when a rotation it reads is not whole, with NBA.com's box score as the check. It was done by hand once
 * before, with Basketball-Reference's box score sent by the user (MIL @ MIA 11/18, tools/fill-rotation-from-pbp.mjs).
 *
 * The standing rule holds: a number rebuilt from play-by-play is used only where it equals the box score. Equal means:
 *   - every player in the box score is in the plays, on that team, and has an NBA.com id;
 *   - his seconds are the box score's. The box prints whole seconds and the plays run to the tenth, so the rebuilt time
 *     must round to the box's: within half a second (Georges Niang, 12/7: 1,506.5 rebuilt, 25:07 printed);
 *   - his plus-minus is the box score's, exactly;
 *   - nobody the plays have on the floor is missing from the box score;
 *   - each team's stints pass the test NBA.com's own must pass (src/situations/played.js wholeRotation).
 * One failure and nothing is written; the differences are returned.
 *
 * 0.361.1: a box score counted on whole seconds. Basketball-Reference drops the tenths of the game clock before it adds up
 * minutes (a man in with 2.7 seconds left is in at 0:02), so a player who comes in or out in a last minute can be a second
 * or more from his time to the tenth: 8 of 21 in NOP @ BKN of 12/10/26, the box score the user sent 12/17. For a box file
 * that says `clock: "whole"` the rebuilt stints are counted the same way and must equal it EXACTLY, with no half second.
 * All 21 do, and all 24 of MIL @ MIA 11/18 (the other Basketball-Reference box on file). The stints written keep their
 * tenths. The nightly pull's check against NBA.com's own box score does not use this.
 */
import { wholeRotation, gameLength } from "../situations/played.js";

export const plainName = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\.?$/g, "").replace(/[^a-z]/g, "");
/** "25:07" (NBA.com also prints "25:60") or "PT25M07.00S" -> seconds. */
export const clockSeconds = (m) => { const iso = /^PT(\d+)M([\d.]+)S$/.exec(String(m)); if (iso) return Math.round(+iso[1] * 60 + +iso[2]); const [a, b] = String(m).split(":").map(Number); return a * 60 + (b || 0); };

/** Seconds played, counted from a game clock read without its tenths (a clock rounded down is a time gone by rounded up). */
export const wholeClockSeconds = (stints) => { const up = (t) => Math.ceil(t - 1e-6); return (stints || []).reduce((a, s) => a + up(s.et) - up(s.st), 0); };

/**
 * @param {object} G      buildStints(pbp, box): players [{ name, tri, played, calcMin, calcPM, stints: [{ st, et, pts, pm }] }]
 * @param {Object<string, Array<[string, number, number]>>} box   { TRI: [[name, seconds, plusMinus]] }: who played, as the box score has it
 * @param {Map<string, [string, string]>} nbaId   plainName -> [NBA.com person id, name as NBA.com writes it]
 * @param {string[]} [only]   the teams to rebuild (the others' rows are still checked, since a plus-minus is both teams')
 * @param {{ wholeClock?: boolean }} [how]   wholeClock: the box score dropped the clock's tenths (Basketball-Reference); seconds must then be equal exactly
 * @returns {{ rot: Object<string, Array>, bad: string[], n: number }}   rot rows are NBA.com's: [personId, name, in, out, pts, ptDiff], in tenths of a second
 */
export function rotationFromPlays(G, box, nbaId, only = null, { wholeClock = false } = {}) {
  const byName = new Map((G?.players || []).filter((p) => p.played).map((p) => [plainName(p.name), p]));
  const bad = [], rot = {}, inBox = new Set();
  for (const [tri, rows] of Object.entries(box || {})) {
    rot[tri] = [];
    for (const [name, sec, pm] of rows) {
      const k = plainName(name), p = byName.get(k), id = nbaId.get(k);
      inBox.add(k);
      if (!p) { bad.push(`${tri} ${name}: not in ESPN's play-by-play`); continue; }
      if (!id) { bad.push(`${tri} ${name}: no NBA.com id on file`); continue; }
      if (p.tri !== tri) bad.push(`${tri} ${name}: listed for ${p.tri} in ESPN's feed`);
      const whole = wholeClock ? wholeClockSeconds(p.stints) : null;
      if (wholeClock && whole !== sec) bad.push(`${tri} ${name}: ${whole} s rebuilt on a whole-second clock, ${sec} s in the box score`);
      if (!wholeClock && Math.abs(p.calcMin * 60 - sec) > 0.5 + 1e-6) bad.push(`${tri} ${name}: ${Math.round(p.calcMin * 600) / 10} s rebuilt, ${sec} s in the box score`);
      if (p.calcPM !== pm) bad.push(`${tri} ${name}: plus-minus ${p.calcPM} rebuilt, ${pm} in the box score`);
      for (const st of p.stints) rot[tri].push([+id[0], id[1], Math.round(st.st * 10), Math.round(st.et * 10), st.pts, st.pm]);
    }
    rot[tri].sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  }
  for (const [k, p] of byName) if (!inBox.has(k) && p.calcMin > 0) bad.push(`${p.tri} ${p.name}: on the floor in ESPN's play-by-play (${Math.round(p.calcMin * 60)} s), not in the box score`);
  const end = gameLength(rot);
  for (const tri of Object.keys(rot)) if (!wholeRotation(rot[tri], end)) bad.push(`${tri}: the rebuilt stints do not add up to five players for the whole game`);
  const n = Object.values(box || {}).flat().length;
  if (only) for (const tri of Object.keys(rot)) if (!only.includes(tri)) delete rot[tri];
  return { rot, bad, n };
}
