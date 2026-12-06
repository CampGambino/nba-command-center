#!/usr/bin/env node
/**
 * The notes-line scorer's weights, set by hand (0.262.0).
 *
 *   node tools/notes-scorer-weights.js            -> src/data/fact-model.json
 *
 * From 0.48 to 0.261 these weights were a starting point that a fit to the user's picks then moved (66 labeled lines from
 * one evening, 11/13: five teams' notes). The user, 12/6, on learning from their picks: "you will receive the note and then
 * fixate on that one stat and apply to all stats when everything is situational"; asked to go back to the hand-set weights:
 * "2 is fine". So nothing is fitted any more. The fit had ranked unseen lines no better (0.742 against 0.732).
 *
 * src/data/fact-labels.json stays as a check, not as training: the lines the user sent as worth surfacing should, on the
 * whole, score above the ones they called obsolete or filler. A weight changes here only by a rule stated in words.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { features, FEATURES, score } from "../src/notes/facts.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WEIGHTS = {
  bias: -0.6,
  weights: { club: 0.8, clubSmall: 0.6, league: 0.5, history: 0.4, franchise: -0.1, season: 0.4, rank1: 0.8, rankTop3: 0.5, rankTop10: 0.1, rankDeep: -0.5,
    streak: 0.7, race: 0.6, matchup: 0.6, perGame: 0.1, combo: 0.3, singleGame: -0.3, slice: -0.1, since1973: 0.1, vague: -0.6, bio: -1.2,
    team: 0.1, player: 0.2, forward: 0.5, live: 0.6, long: -0.2,
    // From the user's review of 11/13: a closed one-off (opener, debut, "first two games", a pass made weeks ago, a trip,
    // the franchise's age) gives little to build on; rarity over 10+ years does.
    opener: -0.9, pastPass: -0.8, oneOff: -1.0, longSpan: 0.8,
    // From the user's picks of 11/13 (Rockets, Blazers, Jazz notes): stretches and records-when are worth a line.
    stretch: 0.5, whenRecord: 0.6 },
};

/** Ranking quality: the chance a pick scores above a line not picked (0.5 = coin flip, 1 = perfect). */
export function auc(labels, scores) {
  let n = 0, s = 0;
  labels.forEach((a, i) => labels.forEach((b, j) => { if (a.label === 1 && b.label === 0) { n++; s += scores[i] > scores[j] ? 1 : scores[i] === scores[j] ? 0.5 : 0; } }));
  return n ? Math.round((s / n) * 1000) / 1000 : null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const labels = JSON.parse(fs.readFileSync(path.join(root, "src", "data", "fact-labels.json"), "utf8")).labels;
  const picks = labels.filter((l) => l.label === 1).length;
  const check = auc(labels, labels.map((l) => score(features(l.text, l.meta || {}), WEIGHTS)));
  const out = { setAt: new Date().toISOString().slice(0, 10), handSet: true, learned: false,
    note: "Set by hand in tools/notes-scorer-weights.js; nothing is fitted to picks or votes (0.262.0).",
    check: { lines: labels.length, picks, picksAboveTheRest: check }, bias: WEIGHTS.bias, weights: { ...WEIGHTS.weights } };
  fs.writeFileSync(path.join(root, "src", "data", "fact-model.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(`notes scorer: hand-set weights written. On the ${labels.length} lines the user marked on 11/13 (${picks} wanted), a wanted line scores above an unwanted one ${Math.round(check * 1000) / 10}% of the time.`);
}
