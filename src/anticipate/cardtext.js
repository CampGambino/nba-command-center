/**
 * 0.370.94, bridge v114: the words of NBA Live's pre-game cards (docs/data/tonight.json, each game's `cards`).
 *
 * The user's rule for every card: no "N to go", in any wording. The bridge printed the Watch List's own sentences
 * ("Trae Young: 5 points from 13,000 career points", cc-pre-2026-12-22-TOR-WAS-0; NBA Live's note of 12/23, point 4).
 * A card says where he stands and the mark, as the cards during a game have since bridge v60 ("chasing Otis Thorpe
 * (17,600) for 97th all-time", "nearing 23,000 career points"). The page keeps its sentence, the notes' as printed.
 *
 * The user's "Go", 12/23: a notes card whose chase another card of the same game already tells is not made (its place goes
 * to the game's next line); a notes countdown with no twin is reworded on the card only.
 *
 * What a next game would DO ("one more tonight would make him the third Celtics player …", "his next 35-point game would
 * be his 160th") says no distance and is left as it is.
 */
const WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty";
const N = `(?:\\d[\\d,]*(?:\\.\\d+)?|${WORDS})(?![\\w-]*\\d|\\+)`;
const ADV = "(?:(?:now|just|only|currently|still) )*";
const STAT = "((?: (?!away\\b|shy\\b|short\\b|from\\b|to\\b|for\\b|and\\b)[\\w-]+){0,6})";          // " made three-point field goals"
const GAP = "(?:(?: away| shy| short)? (?:from|of))";
const PASS = "(?:passing|surpassing|tying|matching|overtaking|catching|breaking)";
const num = (s) => { const i = WORDS.split("|").indexOf(String(s).toLowerCase()); return i >= 0 ? i + 1 : Number(String(s).replace(/,/g, "")); };
const say = (n) => Number(n).toLocaleString("en-US");
const ord = (n) => { const v = n % 100; return n + (v > 10 && v < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); };

/** Does a sentence still count down? (The build logs a card that does; the tests hold the season's wordings to it.) */
const LEFT = [
  new RegExp(`\\b${N}${STAT}(?: away| shy| short)? (?:from|of) ${PASS}\\b`, "i"),
  new RegExp(`\\b${N}${STAT} (?:away|shy|short) (?:from|of) (?!home\\b)`, "i"),
  new RegExp(`: ${N}${STAT} from [\\d,]+`),
  new RegExp(`\\bneeds? ${N}${STAT}(?: \\([\\d,]+\\))?[^.·]{0,30}? (?:to|for) `, "i"),
  new RegExp(`\\b(?:${N} more|the next one)${STAT} (?:ties?|match(?:es)?|pass(?:es)?)\\b`, "i"),
  /; [\d,]+ (?:ties|tie) him\b/, /\bto go(?=[.,;·)]|$)/, /\bmakes? .{0,60}gets? him there\b/,
];
export const countsDown = (t) => LEFT.some((re) => re.test(String(t || "")));

const many = (w) => (/s$/.test(w) ? w : `${w}s`);

/** Our own sentence ("Name: 5 assists from passing …", "Name is 35 points from 2,000 career points; …"). `c`: what the line
 *  knows (now, mark, need); his total and the passed man's are said only when the two agree with the sentence. */
function ours(t, c) {
  const m = new RegExp(`^([^:·]{3,40}?)(: | is )(${N}) ([\\w3-][\\w -]*?) from (passing )?(.+)$`).exec(t);
  if (!m) return t;
  const [, who, , n, label, passing, rest0] = m;
  if (!passing && !/^[\d,]+ /.test(rest0)) return t;                                   // "6 straight makes from the field"
  const know = c && Number.isFinite(c.now) && c.need === num(n), plural = c?.label || label;
  const head = know ? `${who} (${say(c.now)} ${c.now === 1 ? label : plural}): ` : `${who}: `;
  let rest = rest0.replace(/; [\d,]+ (?:ties|tie) him\b/, "");
  if (!passing) return `${head}nearing ${rest}`;
  const mark = know && Number.isFinite(c.mark) ? c.mark : null;
  // the Watch List's own form: "Isiah Thomas (No. 10; the team's notes say No. 11) in NBA history"
  rest = rest.replace(/ \(No\. (\d+)(?:;[^)]*)?\) (in (?:NBA|franchise) history)/, (_, r, where) => `${mark != null ? ` (${say(mark)})` : ""} for ${ord(+r)} ${where}`);
  if (mark != null && !rest.includes(`(${say(mark)})`)) rest = rest.replace(/ (?=in (?:NBA|franchise) history)/, ` (${say(mark)}) `);
  // with no total to carry it, the stat is said with the mark: "chasing Anthony Davis (35 blocks) for 2nd in NBA Cup history"
  if (!know) rest = /\([\d,]+\)/.test(rest) ? rest.replace(/\(([\d,]+)\)/, (_, v) => `(${v} ${many(label)})`) : rest.replace(/ (?=for |in (?:NBA|franchise) history)/, ` in ${many(label)} `);
  return `${head}${mark != null && mark === c.now ? "level with" : "chasing"} ${rest}`;
}

/** A team's notes, reworded only where they count down. A stat only the count named ("eight three-point field goals made short
 *  from tying Ray Allen (2,973) for third place on the NBA's all-time list") is said after the name. */
function notes(t) {
  const out = reword(t);
  const m = out !== t && new RegExp(`\\b${N}(?: more)?${STAT}(?:${GAP} ${PASS}| (?:on [A-Z][a-z]+ )?to (?:pass|surpass|tie|match|overtake|catch|break)) `, "i").exec(t);
  const stat = m && m[1].trim(), key = stat && statIn(stat);
  if (!key || STATS.find(([k]) => k === key)[1].test(out)) return out;
  return out.replace(/\b(chasing .{3,60}?)(?= for )/, `$1 in ${many(stat.replace(/ made$/, ""))}`);
}
function reword(t) {
  const re = (s, f = "i") => new RegExp(s, f);
  return t
    // "making him six shy from tying Alex…"; "one game shy from tying LeBron James (20)"; ", 3 away from surpassing Jason Kidd (655)"
    .replace(re(`,? making him ${ADV}${N}${STAT}${GAP} ${PASS} `), ", chasing ")
    .replace(re(`, ${ADV}${N}${STAT}${GAP} ${PASS} `), ", chasing ")
    // "enters tonight's game just eight three-point field goals made short from tying Ray Allen"
    .replace(re(`(enters (?:tonight|today)['’]s game) ${ADV}${N}${STAT}${GAP} ${PASS} `), "$1 chasing ")
    // "enters tonight's game just four made three-point field goals short from the 3,000th of his career"
    .replace(re(`(enters (?:tonight|today)['’]s game) ${ADV}${N}${STAT}${GAP} the ([\\d,]+)(?:st|nd|rd|th) of his career`), (_, a, stat, k) => `${a} nearing ${k} career${stat}`)
    // "is 61 assists shy of passing …"; "is now 14 three-point field goals made away from tying …"
    .replace(re(`\\b(is|are) ${ADV}${N}${STAT}${GAP} ${PASS} `), (_, v) => `${v} chasing `)
    // "Is 3 FTM short of shooting at least 50% FGs …"
    .replace(re(`\\b(is) ${ADV}${N}${STAT}${GAP} (?=(?:shooting|averaging|having|becoming|reaching|joining) )`), (_, v) => `${v} close to `)
    // "needs 446 points to pass Kobe Bryant"; "Needs 1 steal on Sunday to surpass Jason Kidd (655)"
    .replace(re(`\\bneeds? ${ADV}${N}(?: more)?${STAT}(?: \\([\\d,]+\\))? to (?:pass|surpass|tie|match|overtake|catch|break) `), (m) => `${/^N/.test(m) ? "Is" : "is"} chasing `)
    // "needs 61 assists (4,439) to reach 4,500 career assists"
    .replace(re(`\\bneeds? ${ADV}${N}(?: more)?${STAT}(?: \\(([\\d,]+)\\))? (?:to (?:reach|get to|hit)|for) ([\\d,]+(?: career)?(?: (?!and\\b|as\\b|in\\b|for\\b)[\\w-]+){0,4})`), (m, stat, at, goal) => `${/^N/.test(m) ? "Is" : "is"} nearing ${goal}${at ? ` (at ${at})` : ""}`)
    // "Currently 24 points away from 1,000 in his career"; "is now 36 boards away from 1,000 in his career"; "one 3-pointer away from 1,000 3PM"
    .replace(re(`\\b(Currently |is ${ADV})${N}${STAT}${GAP} ([\\d,]{3,})(?= ([\\w-]+)|\\b)`), (m, v, stat, goal, next) => `${/^is/i.test(v) ? `${v.slice(0, 2)} nearing` : "Nearing"} ${goal}${/^(?:in|for|on|as|this)$/i.test(next || "in") ? stat : ""}`);
}

/** Every other line: a run of games, a series, a season's count, the 50-40-90 watch. */
function others(t) {
  const run = /\bin (\d+) straight games/.exec(t);
  return t
    .replace(new RegExp(`; (${N}) more ties? ([A-Z][^;(]*)$`), (m, n, nm) => (run ? `; next: ${nm}, ${+run[1] + num(n)}` : m))
    .replace(new RegExp(`\\b(?:${N} more|the next one)(?: [a-z]+)? (?:ties?|passes) (?=[^;(]{3,40} \\(\\d)`, "g"), "next: ").replace(/: next: /g, "; next: ")
    .replace(/: one more matches all of last season \(([^)]*)\)/, " (last season: $1)")
    .replace(/; two more (?:wins|losses) tie the franchise record \(/, "; the franchise record is ").replace(/(the franchise record is [^;]*)\)$/, "$1")
    .replace(/, one short of the longest streak by either team in the series \((\d+), ([^)]*)\)/, "; the longest by either team in the series is $1 ($2)")
    .replace(/^([^:]+): [\d.]+ short of 50-40-90 \(([^)]*)\); .*? gets? him there/, "$1: nearing 50-40-90, shooting $2")
    .replace(/^([^:]+): (?:1 make|\d+ straight makes) from (\d+%) (from the field|on threes|from the line)/, "$1: nearing $2 $3");
}

/** A line's words on a card. */
export function cardText(l) {
  const t = String(l?.text || "");
  return l?.kind === "history" ? notes(t) : others(ours(t, l?.chase));
}

// ---- one chase, one card ----
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const last = (s) => plain(s).replace(/[.,]/g, "").replace(/ (?:jr|sr|ii|iii|iv)$/, "").split(" ").pop();
const STATS = [["td", /triple-doubles?/i], ["dd", /double-doubles?/i], ["fg3m", /3-pointers?|threes?\b|three-point|3pm|3fgm/i], ["oreb", /offensive (?:rebounds?|boards?)/i], ["dreb", /defensive (?:rebounds?|boards?)/i],
  ["ftm", /free throws?|\bftm\b/i], ["fgm", /field goals?|\bfgm\b/i], ["reb", /rebounds?|boards?|\breb\b/i], ["ast", /assists?|\bast\b/i], ["stl", /steals?|\bstl\b/i], ["blk", /blocks?|\bblk\b/i], ["pts", /points?|\bpts\b|scoring/i]];
const statIn = (t) => (STATS.find(([, re]) => re.test(t)) || [null])[0];
/** Is a notes line the same chase as one of our own lines? The same player, the man passed or the number reached, the stat. */
export function sameChase(note, own) {
  const c = own?.chase;
  if (!c || note?.kind !== "history" || own.team !== note.team || !countsDown(note.text)) return false;
  const t = plain(note.text), word = (w) => !!w && new RegExp(`(?<![\\w-])${w.replace(/[^\w ,-]/g, ".")}(?![\\w-])`).test(t);
  if (!word(last(own.player))) return false;
  if (c.name ? !c.name.split(" and ").some((n) => word(last(n))) : !new RegExp(`(?<![\\d,])${say(c.target)}(?![\\d,]*\\d)`).test(note.text)) return false;
  // the stat is read from the clause that counts down, not from the whole note
  const at = Math.min(...LEFT.map((re) => { const m = re.exec(note.text); return m ? m.index : Infinity; }));
  const s = statIn(note.text.slice(at, at + 90));
  return !s || !c.stat || s === c.stat || !STATS.some(([k]) => k === c.stat);
}

export const CARDS_MAX = 8;   // the most the bridge takes for a game (its PRE.max)
/**
 * One game's pre-game cards, best first: tonight.json's lines without the page-only and standing ones, a notes line whose
 * chase one of our own lines tells left out, each in a card's words. Our line takes the better of the two places, so leaving
 * the notes line out never costs the chase its card.
 */
export function preCards(lines) {
  const L = (lines || []).filter((l) => !l.standing && !l.bg && !l.siteOnly);
  for (let i = 0; i < L.length; i++) {
    const j = L.findIndex((o) => sameChase(L[i], o));
    if (j < 0) continue;
    if (j > i) { L[i] = L[j]; L.splice(j, 1); } else { L.splice(i, 1); i--; }
  }
  return L.slice(0, CARDS_MAX).map((l) => ({ kind: l.kind, text: cardText(l) }));
}
