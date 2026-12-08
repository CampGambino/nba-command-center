/**
 * 0.286.0: what the home page's warning box says, line by line.
 *
 * The user, 12/8/26, of the box that morning ("ESPN gives Bryce McGowens 15 minutes, but he is no check-in in NBA.com's
 * rotations: kept (look at this one)", five times, when ESPN was right and NBA.com's file was broken): "How do we fix the
 * error banner at top of command center homepage so it is able to diagnose and find the right information?" Put to him:
 * "Every line says four things in full: whose data is at fault, which game or player, what it changes on the site, and
 * whether you need to act." His answer: "Yes".
 *
 * Until now the box printed whatever sentence a build step complained with. Every published build since 11/18 was read
 * (389): lines that gave a game id and no teams, an instruction only a developer could follow, a line cut at 220
 * characters in mid-sentence on ten builds. So a complaint has a shape, and nothing reaches the box without it:
 *
 *   <whose data> · <the game, player or part>: <what is wrong>. On the site: <what it changes>. Next: <what happens>.
 *   Needs a look. | Nothing needed from you.
 *
 * full(parts)           writes that sentence. New code calls it where the complaint is raised.
 * present(check, text)  turns a line of the older kind into it: by the self-check's kind, or for a step's own words
 *                       ("said") by the rules below. A step's message with no rule of its own is read as a part of the
 *                       build that did not finish; the cause is told from the error (a feed that did not answer, a file,
 *                       or the site's own code), and what it changes is said only as far as it is known.
 * isFull(text)          the shape, for the tests: every line the self-check returns has it.
 * Nothing is cut: a sentence is shown whole (SAID_MAX in selfcheck.js is a guard against a stack trace, not a length).
 */
// ESPN prints whole minutes: a team's box score is taken as adding up within this many of five players for the game (mine).
// No import here: scripts/ci.js runs in a bare folder in the tests, with only src/site copied.
export const ESPN_MIN_SLACK = 6;
export const NEEDS = "Needs a look.", NONE = "Nothing needed from you.";
const tidy = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/[.;:,\s]+$/, "");
export function full({ source, about, what, effect, next, you = false }) {
  return `${tidy(source)} · ${tidy(about)}: ${tidy(what)}. On the site: ${tidy(effect)}. Next: ${tidy(next)}. ${you ? NEEDS : NONE}`;
}
export const isFull = (t) => /^[^·]{2,80} · [\s\S]+?: [\s\S]+\. On the site: [\s\S]+\. Next: [\s\S]+\. (?:Needs a look\.|Nothing needed from you\.)$/.test(String(t));

const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}`;
const game = (d, g) => `${g}, ${md(d)}`;
const DAY = "(\\d{4}-\\d\\d-\\d\\d)", GAME = "(\\w+ @ \\w+)";

/** Why a part of the build did not finish, told from its error. */
export function cause(msg) {
  const m = String(msg);
  if (/fetch failed|HTTP \d{3}|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|timed? ?out|socket hang up|network|aborted|unreachable|not answer/i.test(m))
    return { source: "A feed that did not answer", next: "the next build asks again", you: false };
  if (/ENOENT|no such file|Unexpected (?:token|end)|not valid JSON|could not be read|unreadable/i.test(m))
    return { source: "A file the build reads", next: "it fails the same way until the file is put right", you: true };
  return { source: "The site's own code", next: "it fails the same way on every build until the code is fixed", you: true };
}

/**
 * A step's own words. Each rule: the sentence as the code writes it, and the four parts. Order matters: the last rule
 * takes any "label: message" a step prints when one of its parts fails (scripts/situations.js has about sixty of them).
 */
const RULES = [
  // ---- the played check (src/situations/played.js; scripts/situations.js puts "played check: " in front) ----
  [new RegExp(`^played check: ${DAY} ${GAME}: NBA\\.com's check-in times for (.+?) (are broken \\(stints end before they begin\\)|are missing part of the game) and are not used; the box score stands\\. (?:A stand-in from the play-by-play was not made: (.+?)\\. )?(?:The nightly pull reads the game again through (\\S+)|Not fixed by (\\S+), the pull's last read \\(look at this one\\))$`),
    // 0.287.0: the pull rebuilds such a rotation from the play-by-play itself; this line is left for a game where it could not, with its reason
    (m) => ({ source: "NBA.com", about: game(m[1], m[2]), what: `its check-in times for ${m[3]} ${m[4]}${m[5] ? `, and a stand-in from the play-by-play was not made: ${m[5]}` : ""}`,
      effect: `ESPN's box score stands. Lineups for that game are missing or short for ${m[3]}`,
      next: m[6] ? `the nightly pull reads the game again, and tries the stand-in again, through ${m[6]}` : `NBA.com had not fixed it by ${m[7]}, the pull's last read. It stays until the rotation is filled by hand from the play-by-play, which needs that game's box score from Basketball-Reference`, you: !m[6] })],
  // ESPN's box score against the injury report and NBA.com's rotation. NBA.com's rotation has passed its own test to be
  // used at all (played.js wholeRotation); ESPN's gets one here: the team's minutes against five players for the game.
  [new RegExp(`^played check: ${DAY} ${GAME}: ESPN gives (.+?) (\\d+) minutes, but he is (.+?)(?: \\(ESPN's minutes for (\\w+) add up to (\\d+); five players for the game is (\\d+)\\))?: kept \\(look at this one\\)$`),
    (m) => {
      const inj = /injury report/.test(m[5]), nba = /NBA\.com/.test(m[5]), other = inj && nba ? "the league's injury report and NBA.com" : inj ? "the league's injury report" : "NBA.com";
      const says = [inj && "the league's injury report listed him Out that night", nba && "NBA.com's rotation has no check-in for him"].filter(Boolean).join(", and ");
      const off = m[7] ? Math.abs(+m[7] - +m[8]) > ESPN_MIN_SLACK : null;
      return { source: off ? "ESPN" : `ESPN and ${other} disagree`, about: `${m[3]}, ${game(m[1], m[2])}`,
        what: `ESPN's box score gives him ${m[4]} minutes; ${says}${m[7] ? `. ESPN's minutes for ${m[6]} add up to ${m[7]}, and five players for the game is ${m[8]}${off ? ": its box score does not add up" : ", so its box score adds up too"}` : ""}`,
        effect: "his game is counted, as ESPN has it", next: off ? "ESPN's games are read again for 3 days; if its box score still does not add up after that, it stays" : `it stays as it is${m[7] ? `; ESPN's box score adds up${nba ? " and NBA.com's rotation passed its own test" : ""}, so` : ";"} which is wrong has to be read from the game`, you: true };
    }],
  [new RegExp(`^played check: ${DAY} ${GAME}: NBA\\.com has (.+?) on the floor for (\\d+) seconds, and the injury report had him Out: not counted \\(look at this one\\)$`),
    (m) => ({ source: "NBA.com and the league's injury report disagree", about: `${m[3]}, ${game(m[1], m[2])}`, what: `NBA.com has him on the floor for ${m[4]} seconds; the injury report had him Out, and ESPN gives him no minutes`,
      effect: "the game is not counted as one he played", next: "it stays as it is; which of them is wrong has to be read from the game", you: true })],
  [new RegExp(`^played check: ${DAY} ${GAME}: (.+?) \\(0 minutes\\) is not in NBA\\.com's rotations under that name, and NBA\\.com has (.+) unmatched: kept, not confirmed$`),
    (m) => ({ source: "NBA.com (a name it spells another way)", about: `${m[3]}, ${game(m[1], m[2])}`, what: `his few-seconds game could not be matched to a check-in; NBA.com has ${m[4]} with no match on ESPN's side`,
      effect: "the game is counted as one he played, unconfirmed", next: "it stays as it is", you: false })],
  [new RegExp(`^played check: (.+?) is counted for ${DAY} ${GAME}: ESPN has him not playing, NBA\\.com has him on the floor for ([\\d.]+) seconds$`),
    (m) => ({ source: "ESPN", about: `${m[1]}, ${game(m[2], m[3])}`, what: `its box score has him not playing; NBA.com has him on the floor for ${m[4]} seconds`,
      effect: "the game is counted as one he played", next: "settled", you: false })],
  [new RegExp(`^played check: (.+?) is not counted for ${DAY} ${GAME}: 0 minutes and (.+)$`),
    (m) => ({ source: "ESPN", about: `${m[1]}, ${game(m[2], m[3])}`, what: `its box score lists him with 0 minutes and no did-not-play mark; he was ${m[4].replace(/^no check-in in/, "given no check-in in").replace(/;\s*/g, ", and ")}`,
      effect: "the game is not counted as one he played", next: "settled", you: false })],
  // ---- ESPN's summary of one game (src/situations/results.js) ----
  [new RegExp(`^game \\d+ \\(${DAY} ${GAME}\\): summary incomplete$`),
    (m) => ({ source: "ESPN", about: game(m[1], m[2]), what: "its summary of the game is not whole yet (the final, a team's box score or the plays are missing)",
      effect: "the score counts; no player's line from that game is on any page yet", next: "every build reads the game again until it is whole", you: false })],
  [new RegExp(`^game \\d+ \\(${DAY} ${GAME}\\): box totals (\\d+-\\d+) don't match the final (\\d+-\\d+)$`),
    (m) => ({ source: "ESPN", about: game(m[1], m[2]), what: `its box score adds up to ${m[3]} (home-away) and its own scoreboard has the final at ${m[4]}`,
      effect: "the score counts; no player's line from that game is on any page yet", next: "every build reads the game again until the two agree", you: false })],
  [new RegExp(`^game \\d+ \\(${DAY} ${GAME}\\): ESPN's play-by-play is short in period ([\\d, ]+) \\(not the 4th or overtime\\); counted, the score set back on the line score at each period$`),
    (m) => ({ source: "ESPN", about: game(m[1], m[2]), what: `its play-by-play is short of its own line score in period ${m[3]}`,
      effect: "the game counts in every table; its running score before the 4th quarter is set from the line score", next: "every build reads the game again for 3 days", you: false })],
  // ---- the league's injury report ----
  [/^injury report: the newest one with players on it is (.+?) \((.+)\)$/,
    (m) => ({ source: "The league's injury report", about: "tonight's report", what: `the newest one with players on it is ${m[1]} (${m[2]})`,
      effect: "who is out tonight is as of that report", next: "every build looks for a newer one", you: false })],
  [/^injury report: none could be read in the last (\d+) slots; the last one written for today stays$/,
    (m) => ({ source: "The league's injury report", about: "tonight's report", what: `none could be read in the last ${m[1]} slots`,
      effect: "who is out tonight is as of the last report that was read", next: "every build looks again", you: false })],
  [/^(?:injury report(?: \d{4}-\d\d-\d\d)?: (.+)|records: tonight's injury report not read \((.+)\)|matchups: injury report not read \((.+)\))$/,
    (m) => ({ source: "The league's injury report", about: "a report the build asked for", what: `it could not be read (${m[1] || m[2] || m[3]})`,
      effect: "lines that turn on who is out may be behind", next: "the next build asks again", you: false })],
  // ---- a file the build wrote and could not read back (scripts/ci.js) ----
  [/^(\S+\.json) is not valid JSON$/,
    (m) => ({ source: "The site's build", about: m[1], what: "this build wrote it and it cannot be read back", effect: "the pages that read it show nothing or fail", next: "the next build writes it again", you: true })],
  // ---- more complaints than the health note holds (scripts/ci.js NOTE_MAX) ----
  [/^and (\d+) more: /,
    (m, step) => ({ source: "The site's build", about: `the ${STEP_NAME[step] || step || "build"} step`, what: `${m[1]} more complaint${m[1] === "1" ? "" : "s"} from this step did not fit here`, effect: "not known from here", next: "they are in that build's log on GitHub", you: true })],
  // ---- the career file ----
  [/^career logs: (\d+) players? with past seasons and no games on file \(run tools\/build-career-logs\.mjs\): (.+)$/,
    (m) => ({ source: "The site's career file", about: m[2], what: `${m[1] === "1" ? "he has" : `${m[1]} players have`} past seasons and no games on file: new to this season's box scores since the file was built`,
      effect: "counts over his career leave his earlier seasons out", next: "it stays until the career file is built again (tools/build-career-logs.mjs; Claude runs it)", you: true })],
  // ---- any other part of a step that did not finish: "label: message" ----
  [/^(.{3,90}?): ([\s\S]+)$/,
    (m, step) => { const c = cause(m[2]); return { source: c.source, about: `the ${step ? `${STEP_NAME[step] || step} step, ` : ""}"${m[1]}"`, what: m[2],
      effect: "that part is missing from this build's pages, or shows the last build's version", next: c.next, you: c.you }; }],
];
const STEP_NAME = { tonight: "notes and milestones", situations: "results and storylines", flow: "Game Flow", lineups: "lineups", "fetch-rotations": "rotations", score: "scoring" };

/** The self-check's own kinds (src/site/selfcheck.js): the sentence it writes, split into the four parts. */
const KIND = {
  stale: (t) => {
    let m = /^(\S+\.json) was not rebuilt by this build: it is from (.+?), so /.exec(t);
    if (m) return { source: "The site's build", about: m[1], what: `this build did not write it again; the copy is from ${m[2]}`, effect: "the pages that read it show older data", next: "the next build writes it if the step that makes it runs; that step's own line says why it did not", you: true };
    m = /^(\S+\.json) is from (.+?): (.+?) has not written a new one in (\d+) hours$/.exec(t);
    if (m) return { source: m[3].replace(/^the /, "The "), about: m[1], what: `no new copy in ${m[4]} hours; the one on the site is from ${m[2]}`, effect: "the page that reads it shows older data", next: "its next scheduled run writes a new one, or it is run by hand", you: true };
    return null;
  },
  day: (t) => ({ source: "The site's build", about: "two files for different days", what: t, effect: "pages that read both are a day apart", next: "it stays until a build writes both for the same day", you: true }),
  out: (t) => { const m = /^(.+?) is about (.+?), who is listed (\w+) tonight: "([\s\S]*)"$/.exec(t); return m && { source: "A storyline against the league's injury report", about: m[2], what: `${m[1]} is about him, and he is listed ${m[3]} tonight ("${m[4]}")`, effect: "the line is showing there now", next: "it stays until a build ranks tonight's lines without it", you: true }; },
  ended: (t) => { const m = /^(.+?) is about a streak the box scores say is over: "([\s\S]*)"$/.exec(t); return m && { source: "A team's game notes against the box scores", about: m[1], what: `it is about a streak the box scores say is over ("${m[2]}")`, effect: "the line is showing there now", next: "it stays until a build ranks tonight's lines without it", you: true }; },
  junk: (t) => ({ source: "The site's own code", about: "a broken value in print", what: t, effect: "those lines read wrong on the page", next: "it stays until the code that writes them is fixed", you: true }),
  empty: (t) => ({ source: "The site's build", about: "tonight's storylines", what: t, effect: "a game or the briefing shows fewer lines than it should, or none", next: "it stays until a build fills them", you: true }),
  conflict: (t) => { const m = /^(\w+)'s notes are set aside: ([\s\S]+?)\. Twice this has been a misread header, so read the first lines of the PDF$/.exec(t); return m && { source: `${m[1]}'s game notes`, about: "tonight's notes", what: m[2], effect: `none of ${m[1]}'s notes lines or the milestones from them are used`, next: "twice this has been a misread header, so the first lines of the PDF have to be read", you: true }; },
  copies: (t) => ({ source: "The site's own code", about: "a copy the pages read", what: t, effect: "the pages and NBA Live read an older copy of that code", next: "it stays until the copy is made again", you: true }),
  bridge: (t) => ({ source: "The site's own code", about: "the bridge's version number", what: t, effect: "bridge/version.json names another version than the bridge that is running", next: "it stays until the two are set alike", you: true }),
  agree: (t) => ({ source: "The site's own code", about: "one fact printed twice", what: t, effect: "two places on the site give different numbers for the same thing", next: "it stays until both are made from one count", you: true }),
};

/** A self-check line as the box prints it. `check` is its kind; a line already in the shape passes through. */
export function present(check, text) {
  const t = String(text ?? "").trim();
  if (isFull(t)) return t;
  let parts = null, step = null, body = t;
  if (check === "said") {
    const m = /^([a-z][a-z-]*): ([\s\S]+)$/.exec(t);
    if (m && (STEP_NAME[m[1]] || /^[a-z-]+$/.test(m[1]))) { step = m[1]; body = m[2].replace(new RegExp(`^${m[1]}: `), ""); }   // "situations: situations: …" was printed on 11/20
    if (isFull(body)) return body;
    for (const [re, make] of RULES) { const x = re.exec(body); if (x) { parts = make(x, step); break; } }
  } else if (KIND[check]) parts = KIND[check](t);
  if (!parts) parts = { source: step ? `The build's ${STEP_NAME[step] || step} step` : "The site's build", about: "a message with no rule of its own", what: `"${body}"`, effect: "not known from the message", next: "not known from the message", you: true };
  return full(parts);
}
