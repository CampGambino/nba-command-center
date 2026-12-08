/**
 * 0.290.0: a player's time on the floor after his last play of a kind in one game, from that game's Game Flow file.
 *
 * The user, 12/8, of "De'Aaron Fox hasn't had a steal in 6 straight games (183 minutes)": "he presumably didn't end the
 * game he last recorded a steal at the last second, so the minutes component could stretch even further … are we checking
 * for that or just going by box scores?" Box scores only, until now: the run's minutes were the whole games after his
 * last one. His last steal was in the 1st quarter on 11/19 (8:07 left), and he played 28 more minutes that night.
 *
 * afterLast(model, id, k, count) → { sec, t, n } or null
 *   model  flowModel(compact game file): the plays with their time from the tip (_t) and each player's stints
 *   id     his ESPN id; k one of PLAY_OF's keys; count his box score's number for the game
 *   sec    seconds on the floor after the last play (the stints after its time); t the play's time; n the plays found
 * null when the file's plays credited to him are not his box score's count (a play ESPN left out, or a file from before
 * steals and blocks were kept), or he has none: the run then keeps the box score's whole games, as before. Measured on the
 * season's 340 files (12/8): the count agreed for 98.8% (steals) to 99.9% (free throws) of player-games.
 * Browser-safe and pure.
 */
import { expandFeeds } from "./feeds.js";
import { buildStints } from "./model.js";

const SHOT = (a) => a.actionType === "2pt" || a.actionType === "3pt";
const is = (v, id) => v != null && String(v) === id;
export const PLAY_OF = {
  fta: (a, id) => a.actionType === "freethrow" && is(a.personId, id),
  fg3a: (a, id) => a.actionType === "3pt" && is(a.personId, id),
  ast: (a, id) => SHOT(a) && a.shotResult === "Made" && is(a.assistPersonId, id),
  reb: (a, id) => a.actionType === "rebound" && is(a.personId, id),
  tov: (a, id) => a.actionType === "turnover" && a.subType !== "Kicked Ball" && is(a.personId, id),   // a kicked ball is a violation, not a turnover (100 of ESPN's 101 this season were in no box score)
  stl: (a, id) => a.actionType === "turnover" && is(a.stealPersonId, id),
  blk: (a, id) => SHOT(a) && is(a.blockPersonId, id),
};
// Plays the box score may leave out: an end-of-quarter heave is in ESPN's plays and, some nights, not in the box score's
// attempts. Tried without them when the count is off.
const MAYBE = { fg3a: (a) => /heave/i.test(a.subType || "") };

/** The plays (each with _t, seconds from the tip) and the players' stints of a compact game file. */
export function flowModel(c) {
  const F = expandFeeds(c), G = buildStints(F.pbp, F.box);
  return { acts: G.acts, players: new Map(G.players.map((p) => [String(p.id), p])) };
}

export function afterLast(model, id, k, count) {
  const hit = PLAY_OF[k], pl = model?.players?.get(String(id));
  if (!hit || !pl || !(count > 0)) return null;
  let mine = model.acts.filter((a) => hit(a, String(id)));
  if (mine.length !== count && MAYBE[k]) mine = mine.filter((a) => !MAYBE[k](a));
  if (mine.length !== count) return null;
  const t = Math.max(...mine.map((a) => a._t));
  const sec = pl.stints.reduce((s, x) => s + Math.max(0, x.et - Math.max(x.st, t)), 0);
  return { sec: Math.round(sec), t, n: mine.length };
}
