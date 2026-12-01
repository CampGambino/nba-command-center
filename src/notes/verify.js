/**
 * Whose line is it? A check of a notes line against the player it is credited to (0.204.0).
 *
 * The user, 11/30, of the Wizards' "Is one of eight teenagers in NBA history to post a 20-point, 10-rebound double-double
 * in back-to-back games", credited to Trae Young: "without even looking this up, I know it is wrongly assigned to Trae Young
 * and likely belongs to AJ Dybantsa. What happened to the rule earlier that was suppose to catch this infractions?" And of
 * the Bucks' line on Brayden Burries's page credited to Tyler Herro: "shouldn't you be able to check based on the game notes
 * which note belongs to the player?"
 *
 * What a line says about its player is checked against what is known of him: his age ("teenager", "under the age of 23"),
 * his NBA seasons ("rookie", "third-year"), and the numbers in it against his box scores (one game, or a run of games).
 *
 *   personChecks(text, notesDate) -> [{ kind, say, test(person) -> true | false | null }]   (null: nothing on file to say)
 *   whoFits({ text, box, people, notesDate }) -> { checks, fits: [ids], fails: { id: [reasons] } }
 */
import { checkLine } from "./boxscore.js";

const ORD = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const ageOn = (dob, d) => { if (!dob || !d) return null; const a = new Date(`${dob}T12:00:00Z`), b = new Date(`${d}T12:00:00Z`); let y = b.getUTCFullYear() - a.getUTCFullYear(); if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--; return y; };
// "rookie" about someone else's past ("since his rookie season", "as a rookie in 2019") isn't a claim that he is one now.
const PAST_ROOKIE = /\b(?:his|her|their) rookie (?:season|year|campaign|contract)\b|\bas a rookie\b|\brookie (?:season|year|campaign|contract|scale|deal)\b|\bsince (?:his )?rookie\b|\brookie[- ]record\b/i;

export function personChecks(text, notesDate) {
  const t = String(text || ""), out = [];
  if (/\bteen(?:ager|aged)?s?\b/i.test(t)) out.push({ kind: "teen", say: "a teenager", test: (p) => { const a = ageOn(p?.dob, notesDate); return a == null ? null : a <= 20; } });
  const u = t.match(/\bunder (?:the )?age (?:of )?(\d{2})\b|\byounger than (\d{2})\b/i);
  if (u) { const n = +(u[1] || u[2]); out.push({ kind: "age", say: `under ${n}`, test: (p) => { const a = ageOn(p?.dob, notesDate); return a == null ? null : a <= n; } }); }
  // His NBA seasons before this one: the NBA Guide's year by year (prior), else ESPN's experience, which is 0 for a rookie
  // but counts this season for everyone else (Sarr, in his third season, is 3), so it says only rookie or not.
  if (/\brookies?\b/i.test(t) && !PAST_ROOKIE.test(t)) out.push({ kind: "rookie", say: "a rookie", test: (p) => (p?.prior != null ? p.prior === 0 : p?.exp == null ? null : p.exp === 0) });
  const y = t.match(/\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)-year (?:players?|guards?|forwards?|centers?|pros?)\b/i);
  if (y && !/\bhis (?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)-year\b/i.test(t)) { const n = ORD[y[1].toLowerCase()]; out.push({ kind: "year", say: `in his ${y[1].toLowerCase()} season`, test: (p) => (p?.prior == null ? null : p.prior === n - 1) }); }
  return out;
}

/** Every player on the team who fits everything the line says (the numbers only when they can be checked). */
export function whoFits({ text, box = null, people = {}, notesDate = null, dates = [] }) {
  const checks = personChecks(text, notesDate);
  const ids = Object.keys(box?.names || {});
  const fails = {}, fits = [];
  let numeric = false;
  for (const id of ids) {
    const why = [];
    for (const c of checks) if (c.test(people[id]) === false) why.push(c.say);
    const r = box ? checkLine(box, text, { namedId: id, dates }) : null;
    if (r && r.named != null && (r.multi || r.claims.length >= 2 || dates.length)) { numeric = true; if (r.named === "no") why.push("the numbers in it"); }
    if (why.length) fails[id] = why; else fits.push(id);
  }
  return { checks: checks.map((c) => c.kind).concat(numeric ? ["numbers"] : []), fits, fails };
}
