/**
 * 0.256.0 (the user, 12/5, on five kinds of lines that tell one story twice on the same night):
 *   "1 makes sense
 *    2 only if it's confirmed the stat from the double double streak is the same as the stat streak
 *    3 works
 *    4 are you sure that the overall mark and the recent streak are from the same opponent? It makes sense if the
 *      recent portion is a streak for the current filter
 *    5 sure"
 *
 * mergeOverlaps(lines) -> lines, with each pair below made one line. The kept line is the better-scored one's key and
 * kind (so the ranking and the ledger see it as before), its score the better of the two, `was` its old wording (so it
 * isn't shown as new for the merge alone) and `absorbed` the other's words (so the league list doesn't bring it back).
 *
 *   1. own + season: "his most <stat> through N games of any season" and the season line's career-high average of the
 *      same stat (career-low for "fewest points"), over the same N games.
 *   2. double-double streak + a 10+ rebounds / 10+ points (or 20+/25+/30+ points) streak: only when the two runs are the
 *      same games (same length, first and last game), so every double-double of the run had that stat. An 8+ assists run
 *      never merges (8 assists isn't half of a double-double).
 *   3. a streak + "has led <team> in <stat> N straight games": same stat, same N (both runs end with his last game).
 *   4. vs-opponent ("a double-double in 7 of his last 12 games vs. PHI") + the matchup box's streak against the same
 *      opponent: same opponent, same feat, and the streak is the recent part of that window (N straight ≤ the count).
 *   5. "has the most <stat> in the NBA" + "leads the NBA in <stat> (per game)": same player, same stat.
 */

const OWN_TO_SEASON = { pts: "ppg", reb: "rpg", ast: "apg" };
const DD_STATS = { reb10: "rebounds", pts10: "points", pts20: "points", pts25: "points", pts30: "points" };
const STREAK_STAT = { reb10: "rebounds", ast8: "assists", pts10: "points", pts20: "points", pts25: "points", pts30: "points", three: "3-pointers", threes3: "3-pointers" };
const FIND_STAT = { rebounding: "rebounds", rebounds: "rebounds", assists: "assists", scoring: "points", points: "points", steals: "steals", blocks: "blocks", "3-pointers": "3-pointers", threes: "3-pointers" };

const fam = (l) => String(l.key || "").split("|")[0];
const stop = (t) => String(t).replace(/\.\s*$/, "");

export function mergeOverlaps(lines) {
  const out = lines.slice(), gone = new Set();
  const live = (l) => !gone.has(l);
  // keep the better-scored of a and b, with the merged words
  const join = (a, b, text) => {
    const [keep, drop] = (b.score || 0) > (a.score || 0) ? [b, a] : [a, b];
    const i = out.indexOf(keep), j = out.indexOf(drop);
    if (i < 0 || j < 0) return;
    out[i] = { ...keep, text, score: Math.max(a.score || 0, b.score || 0), was: keep.was || keep.text, absorbed: [...(keep.absorbed || []), drop.text, ...(drop.absorbed || [])], merged: [...(keep.merged || []), drop.key || drop.kind] };
    gone.add(drop); out[j] = null;
    return out[i];
  };
  const find = (pred) => out.find((l) => l && live(l) && pred(l));

  // 1. own + season
  for (const o of out.filter((l) => l && fam(l) === "own")) {
    if (!live(o)) continue;
    const [, id, k] = String(o.key).split("|");
    const low = k === "ptsLow", sk = low ? "ppg" : OWN_TO_SEASON[k];
    const n = (/ through (\d+) games are his /.exec(o.text) || [])[1];
    if (!sk || !n) continue;
    const s = find((l) => fam(l) === "season" && String(l.key).split("|")[1] === id && String(l.key).split("|")[2].split(",").includes(sk));
    const m = s && /^(.+?) this season \((\d+) games\): (.+)$/.exec(s.text);
    if (!m || m[2] !== n) continue;
    const parts = m[3].split(/, (?=\d)/);
    const label = { ppg: "PPG", rpg: "RPG", apg: "APG" }[sk];
    const mine = parts.find((p) => new RegExp(`^[\\d.]+ ${label} \\(career-${low ? "low" : "high"}\\)$`).test(p));
    if (!mine) continue;
    const rest = parts.filter((p) => p !== mine);
    join(o, s, `${stop(o.text)}: ${mine.replace(/ \(career-(high|low)\)$/, ", a career $1")}${rest.length ? `; also ${rest.join(", ")}` : ""}`);
  }

  // streak lines carry their run (tonight.js streakLines: sr = { k, n, since, last, base })
  const streaks = () => out.filter((l) => l && live(l) && l.kind === "streak" && l.sr);
  // 2. a double-double run and a stat run over the very same games
  for (const d of streaks().filter((l) => l.sr.k === "dd")) {
    const x = streaks().find((l) => l !== d && l.player === d.player && l.team === d.team && DD_STATS[l.sr.k]
      && l.sr.n === d.sr.n && l.sr.since === d.sr.since && l.sr.last === d.sr.last);
    if (!x) continue;
    const label = x.text.slice(0, x.sr.base.length).replace(/^.*?: (.+?) in \d+ straight games.*$/, "$1");
    const extra = x.text.slice(x.sr.base.length).replace(/^;\s*/, "");
    const text = d.text.replace(/ in (\d+) straight games/, ` in $1 straight games, with ${label} in each`) + (extra ? `; as a ${label} run, ${extra}` : "");
    const k = join(d, x, text);
    if (k) k.sr = { ...d.sr };
  }
  // 3. a streak and the same run of leading his team in that stat
  for (const s of streaks()) {
    const word = STREAK_STAT[s.sr.k];
    const l = word && find((y) => y.kind === "lead" && y.player === s.player && y.team === s.team && y.stat === word && y.run === s.sr.n);
    if (!l) continue;
    const more = (l.more || []).length ? `; he has also led ${l.team} in ${l.more.join(", ")}` : "";
    join(s, l, `${s.text.replace(/ in (\d+) straight games/, ` in $1 straight games, leading ${l.team} in ${word} in each`)}${more}`);
  }

  // 4. vs-opponent window + the matchup box's streak against that opponent, same feat
  for (const v of out.filter((l) => l && fam(l) === "vsopp")) {
    if (!live(v)) continue;
    const vm = /^(.+?) (?:has|had) (.+?) in (\d+) of his last (\d+) games vs\. ([A-Z]{2,3})(.*)$/.exec(v.text);
    if (!vm) continue;
    const [, , feat, cnt, win, opp, tail] = vm;
    const s = find((l) => l.kind === "matchup" && l.player === v.player && new RegExp(`^Streak vs ${opp} · \\d+: .+? has ${feat.replace(/[+.]/g, "\\$&")} in (\\d+) straight games against `).test(l.text));
    if (!s) continue;
    const n = +/ in (\d+) straight games against /.exec(s.text)[1];
    if (n > +cnt || n > +win) continue;                    // the streak must be the recent part of the window
    const also = `, and in ${cnt} of his last ${win}`;
    join(v, s, `${stop(s.text)}${also}${tail.replace(/^\s*/, " ").replace(/^ \(/, " (")}`.replace(/\s+$/, ""));
  }

  // 5. "has the most <stat> in the NBA this season" + "leads the NBA in <stat> (per game)"
  for (const r of out.filter((l) => l && fam(l) === "find" && /^find\|rate\|/.test(l.key || ""))) {
    if (!live(r)) continue;
    const rm = /^(.+?) has the most ([\w-]+) in the NBA this season\.(?: He ranks (\d+\w\w) in minutes played)?/.exec(r.text);
    if (!rm || !FIND_STAT[rm[2]]) continue;
    const f = find((l) => l !== r && fam(l) === "find" && l.player === r.player && (() => {
      const m = /^.+? leads the NBA in ([\w-]+) \(([^)]+)\)/.exec(l.text);
      return m && FIND_STAT[m[1]] === FIND_STAT[rm[2]];
    })());
    if (!f) continue;
    const text = f.text.replace(/ leads the NBA in ([\w-]+) \(([^)]+)\)/, (all, w, p) => ` leads the NBA in ${w} (${p}; also the most ${rm[2]} in total${rm[3] ? `, though only ${rm[3]} in minutes played` : ""})`);
    join(f, r, text);
  }
  return out.filter(Boolean);
}

/**
 * 0.334.0: one claim told twice is one line.
 *
 * The user, 12/14, of two Wizards notes lines on Trae Young's 9.73 assists a game: "i believe this trae young note is listed
 * twice under separate notes"; of Draymond Green's scoreless fourth quarters: "another interesting detail, but it's noted
 * twice". The 12/14 review's finding 18 listed about 35 such pairs. Shown the 15 groups this rule finds on the 12/14 list
 * (claude/duplicates-before-after-2026-12-15.md), 12/15: "yes to folding and we can keep workshopping how to display the
 * information completely. I don't care about percentage of something happening tonight on a note card. it's meaningless".
 *
 * THE RULE. Two lines are one claim when they share WHO (the same player, or the same team for a line with no player),
 * WHAT (the same stat), THE SAME NUMBER and THE SAME GAMES (the season, his career, his last N games, a run of N games).
 * A shared number alone is not a claim (his rulings of 12/3 and 12/14: lines that say different things stay), so none of
 * these is ever matched: a part of a game (a half, a quarter, the clutch), a condition (without a teammate, against a
 * team, at home, off the bench), a club's marks ("at least 17.0 points", "one of two rookies"). Also one claim: a series
 * streak and the run of season series it is made of; a countdown to the same round number, or to passing the same player.
 * Two lines that print the same shooting percentages are NOT one claim (a 50-40-90 chase and a season line's career highs).
 *
 * The better-ranked line stays (`rankOf`: the home page's rank without the night's parts; its score when none is given), word for word (no "% tonight" is carried over from a folded countdown: his word). The
 * folded lines' words go on it as `folded` (and `absorbed`, so the league list doesn't bring them back): nothing is shown
 * of them yet, and how to show them is his to settle (0.335.0: a "+1 more" button). Card-only and report lines (context,
 * injury, rest, TV, awards) are left alone, except an injury line's record without a player (0.339.0, D below). -> the lines, with `covered` (the folded notes and Matchups lines, for the page's own sections).
 */
const TW_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
const twN = (w) => TW_NUM[String(w).toLowerCase()] ?? parseInt(String(w).replace(/,/g, ""), 10);
const TW_STAT = [["pts", /^(?:points?|ppg|scoring)$/i], ["reb", /^(?:rebounds?|rpg|boards)$/i], ["ast", /^(?:assists?|apg|helpers)$/i], ["stl", /^(?:steals?|spg)$/i], ["blk", /^(?:blocks?|bpg)$/i], ["fg3m", /^(?:threes|3-pointers?|three-pointers?|3pm|3fgm|triples)$/i], ["fta", /^(?:free throws|free-throw attempts)$/i]];
const twStat = (w) => TW_STAT.find(([, re]) => re.test(w.trim()))?.[0] || null;
const TW_WORDS = "points?|PPG|scoring|rebounds?|RPG|assists?|APG|helpers|steals?|blocks?|threes|3-pointers?|three-pointers?|3PM|free throws|free-throw attempts";
const twFlat = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’]/g, "'");
const ORDZ = "\\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth";
const twLast = (name) => twFlat(name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop().toLowerCase();
export const TWIN_SKIP = new Set(["context", "injury", "rest", "tv", "awards"]);
/** A line's claims, each as one string: who | kind | what | number | games. `who`: the player's surname the caller found for it, or null. */
export function claimSigs(l, sur = null) {
  // 0.336.0: a countdown's own average or count this season ("; averaging 23.8 this season") is not a claim of its own
  const t = twFlat(l.text).replace(/→.*$/, "").replace(/; (?:averaging \d+\.\d|\d+ in \d+ games?) this season\b/, ""), out = new Set(), who = l.player || sur ? `p:${l.team}:${l.player ? twLast(l.player) : sur}` : `t:${l.team}`;
  const season = /\bthis season\b|\bcareer-high\b|\bcareer high\b|\bon the season\b|\bthrough \d+ games\b/i.test(t), career = /\ball-time\b|\bcareer average\b|\bNBA history\b|\bin (?:his|her) career\b/i.test(t);
  const lastN = t.match(/\b(?:over|in|across) (?:his|her|their|the|its) (?:last|past) (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) games\b|\bin (\d{1,2}) games\b(?=[,;)]| since|, up)|\b(\d{1,2}) games\b(?=; next)/i);
  const N = lastN ? twN(lastN[1] || lastN[2] || lastN[3]) : null;
  const period = /\b(?:first|second|1st|2nd) half|\b(?:1st|2nd|3rd|4th|first|second|third|fourth) quarter|\bclutch\b|\bfinal two minutes\b/i.test(t);
  const cond = /\bwithout\b|\bwhen\b|\bagainst\b|\bvs\.?\b|\bat home\b|\bon the road\b|\bin wins\b|\bin losses\b|\boff the bench\b|\bas a starter\b|\bamong (?:rookies|guards|forwards|centers|reserves|teenagers)\b|\bone of\b|\bat least\b|\bonly (?:player|rookie|guard|center|forward)\b/i.test(t);
  const perGame = /\ba game\b|\bper game\b|\bPPG\b|\bRPG\b|\bAPG\b|\bover the season\b/i.test(t);
  // an average with one or two decimals, over the season, a career or his last N games
  if (!period) {
    for (const m of t.matchAll(new RegExp(`(?<![\\d.])(\\d{1,2}\\.\\d{1,2})\\s+(${TW_WORDS})\\b`, "gi"))) { const s = twStat(m[2]), scope = N ? `last${N}` : cond ? null : career ? "career" : season || perGame ? "season" : null; if (s && scope) out.add(`${who}|avg|${s}|${(+m[1]).toFixed(2)}|${scope}`); }
    if (!cond && !N) for (const m of t.matchAll(new RegExp(`\\b(${TW_WORDS}) per game (?:at|of) (\\d{1,2}\\.\\d{1,2})\\b`, "gi"))) { const s = twStat(m[1]); if (s) out.add(`${who}|avg|${s}|${(+m[2]).toFixed(2)}|${career ? "career" : "season"}`); }
  }
  // a run of N games, whatever bar each line puts on it ("50+ rebounds in 4 straight", "46+ in each of their last 4")
  for (const m of t.matchAll(new RegExp(`\\b\\d{1,3}\\+\\s+(${TW_WORDS})\\b[^.;]{0,30}?\\b(?:in|for) (?:each of (?:his|her|their|its) last )?(\\d{1,2})(?: straight| consecutive)?(?: games)?\\b`, "gi"))) { const s = twStat(m[1]); if (s && /straight|consecutive|each of/i.test(m[0])) out.add(`${who}|run|${s}|${+m[2]}`); }
  for (const m of t.matchAll(/\b(?:scored|allowed) (?:under )?(\d{2,3})\+? in (?:each of (?:his|her|their|its) last )?(\d{1,2})(?: straight)?/gi)) if (/straight|each of/i.test(m[0])) out.add(`${who}|run|${/allowed/i.test(m[0]) ? "opp" : "pts"}|${+m[2]}`);
  // a count: double-doubles this season or in his career, N-point games
  let m = t.match(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) (?:career )?(double-doubles?|triple-doubles?)\b/i);
  if (m && (season || career) && !/\bone of\b|\bat least\b|\bwithout\b|\bwhen\b/i.test(t)) out.add(`${who}|count|${/triple/i.test(m[2]) ? "td" : "dd"}|${twN(m[1])}|${career && !season ? "career" : "season"}`);
  // a countdown: to passing a player, or to a round number
  m = t.match(new RegExp(`\\b(\\d{1,3}|one) (?:made )?(?:field goals?|${TW_WORDS})\\b[^.;]{0,12}?\\b(?:from|away from|shy of|short of) (?:passing|surpassing|tying) ([A-Z][\\w'.-]+ [A-Z][\\w'.-]+)`, "i")) || t.match(/\b(\d{1,3}|one) away from (?:passing|surpassing) ([A-Z][\w'.-]+ [A-Z][\w'.-]+)/i);
  if (m) out.add(`${who}|pass|${twLast(m[2])}|${twN(m[1])}`);
  m = t.match(new RegExp(`\\b(\\d{1,3}|one) (${TW_WORDS})\\b[^.;]{0,12}?\\b(?:from|away from|shy of|short of) (\\d{1,2},?\\d{3}|\\d{3})\\b`, "i"));
  if (m && twStat(m[2])) out.add(`${who}|reach|${twStat(m[2])}|${twN(m[3])}`);
  // NOT a claim: two lines that print the same shooting percentages. "0.8 short of 50-40-90 (50.7 / 44.5 / 89.2); 10 straight
  // makes from the line gets him there" and "this season: 50.7% FG (career-high), 44.5% 3PT (career-high)" say different
  // things with the same numbers (Jamal Murray, 12/15: the first try folded the chase into the season line).
  // 0.346.0: one player's 30-point games against tonight's opponent, told as a rate against his own (vsopp…|pts30) and as a
  // count or run (rep30): one claim, the better-ranked telling stays
  if (l.kind === "vsopp" && l.opp && (/^rep30\|/.test(l.key || "") || /\|pts30$/.test(l.key || ""))) out.add(`${who}|vs30|${l.opp}`);
  // one team's run over another: the series streak and the run of season series it is made of
  m = l.kind === "matchup" && /^(?:Series streak|Season series)/.test(t) ? t.match(/\bhave won \d{1,2} straight (?:season series )?against the ([A-Z][\w]+)/) : null;
  if (m) out.add(`${who}|series|${m[1].toLowerCase()}`);
  // 0.339.0 (the 12/15/26 review, finding 12; shown to the user as round 2 of claude/duplicates-before-after-2026-12-15.md,
  // 12/15: "ship the six. agreed on assisted pairs. leave the three different facts as their own claim"). Not one claim, by
  // his word: two teams' lines about two of tonight's games (the assisted duos), and different facts about one game.
  // A. a shooting percentage both lines call his career high ("a career-best .392 3FG%"; "39.2% 3PT (career-high)")
  const PK = (w) => (/^(?:3PT|3P|3FG)%?$/i.test(w) ? "fg3" : /^FG%?$/i.test(w) ? "fg" : /^FT%?$/i.test(w) ? "ft" : null);
  for (const x of t.matchAll(/(?<![\d.])(\d{2}\.\d)% (FG|3PT|3P|FT)\b \((?:career-high|career high|career-best)\)/gi)) if (PK(x[2])) out.add(`${who}|pctHigh|${PK(x[2])}|${(+x[1] / 100).toFixed(3)}`);
  for (const x of t.matchAll(/(?<![\d])(\.\d{3}) (3FG%|3PT%|3P%|FG%|FT%)[^.;]{0,40}?\bcareer[- ](?:high|best)\b|\bcareer[- ](?:high|best) (\.\d{3}) (3FG%|3PT%|3P%|FG%|FT%)/gi)) { const v = x[1] || x[3], k = PK(x[2] || x[4]); if (k) out.add(`${who}|pctHigh|${k}|${(+v).toFixed(3)}`); }
  // B. one team's number in one game on one date ("BOS had 43 assists vs. WAS (12/14)"; "BOS had 43 assists on 12/14")
  m = !l.player ? t.match(/^([A-Z]{2,3}) had (\d{1,3}) (points|rebounds|assists|steals|blocks|threes|3-pointers)\b[^;]{0,30}?(?:\(|\bon )(\d{1,2}\/\d{1,2})\b/) : null;
  if (m && twStat(m[3])) out.add(`t:${l.team}|game|${twStat(m[3])}|${m[2]}|${m[4]}`);
  // C. one league tie told from each team in it ("BOS never trailed WAS …: its 4th game … tied with DEN, MIA, MIN for the most")
  m = t.match(/^([A-Z]{2,3}) never trailed\b[^:]*: its (\d{1,2})(?:st|nd|rd|th) game this season without trailing at any point, tied with ([A-Z]{2,3}(?:(?:, | and |, and )[A-Z]{2,3})*) for the most\b/);
  if (m) out.add(`league|nevertrailed|${m[2]}|${[m[1], ...m[3].split(/,\s*(?:and\s+)?|\s+and\s+/)].map((x) => x.trim()).filter(Boolean).sort().join(",")}`);
  // 0.370.12 (the 12/17 review, finding 11: Houston's line of last night and Denver's of tonight, one five-team tie): the same
  // tie as a team with a game tonight tells it ("DEN has 4 games this season without trailing at any point, tied with BOS, HOU,
  // MIA, MIN for the most in the NBA")
  m = t.match(/^([A-Z]{2,3}) has (\d{1,2}) games this season without trailing at any point, tied with ([A-Z]{2,3}(?:(?:, | and |, and )[A-Z]{2,3})*) for the most\b/);
  if (m) out.add(`league|nevertrailed|${m[2]}|${[m[1], ...m[3].split(/,\s*(?:and\s+)?|\s+and\s+/)].map((x) => x.trim()).filter(Boolean).sort().join(",")}`);
  // D. a team's record without a player, told once for him and once for him with a teammate, the same record in the same number
  // of games (a smaller set of games with the same count is the same games)
  m = t.match(/^(.+?) OUT\b[^:]*: ([A-Z]{2,3}) (\d{1,2}-\d{1,2}) without him\b/);
  if (m) out.add(`t:${l.team}|without|${twLast(m[1])}|${m[3]}`);
  // 0.362.0 (the 12/16 review, finding 16: "Fox and Johnson both out: SAS 2-0 in 2 games without both" beside "Johnson OUT:
  // SAS 2-0 without him" stayed two lines; the words "both out" were not read, only "both out or doubtful")
  m = t.match(/^(.+?) and (.+?) both out(?: or doubtful)?: ([A-Z]{2,3}) (\d{1,2}-\d{1,2}) in \d{1,2} games without both\b/);
  if (m) for (const n of [m[1], m[2]]) out.add(`t:${l.team}|without|${twLast(n)}|${m[4]}`);
  // 0.340.0 (the 12/15/26 review, finding 8: "he has played 111 straight games" and Portland's "Has started 113 consecutive
  // regular season games", which the box scores rule out): one current run of games, played or started, at one length; a
  // notes count our games check corrected is read at our number
  { const fix = /Games check: our box scores count (\d{1,4}) straight games played\b/.exec(twFlat(l.text));
    const run = t.match(/\b(?:has |have )?(?:played|started|appeared) (?:in )?(\d{2,4}) (?:straight|consecutive) (?:regular[- ]season )?games\b/i);
    if (run && !/\b(?:last|past|first)\s+\d/i.test(t) && !/\b(?:snapped|ended|last season)\b/i.test(t)) out.add(`${who}|gprun|${fix ? +fix[1] : +run[1]}`); }
  // E. a team's net rating over the same stretch ("1-4 since (12/1 on). Since then: 28th in net rating (-10.8)"; "in December so far … (-10.8)")
  const net = t.match(/\bnet rating \(([+-]?\d{1,2}\.\d)\)/), from = /\bin (January|February|March|April|October|November|December) so far\b/.exec(t) ? `${({ October: 10, November: 11, December: 12, January: 1, February: 2, March: 3, April: 4 })[/\bin (\w+) so far\b/.exec(t)[1]]}/1` : (t.match(/\((\d{1,2}\/\d{1,2}) on\)/) || [])[1];
  if (net && from && !l.player) out.add(`t:${l.team}|net|${net[1]}|${from}`);
  // 0.352.0 (the 12/14/26 review, finding 18: the pairs the first two rounds did not catch; the user, 12/16: "go for what's
  // next"). Each is the rule above (who, what, the same number, the same games) for a wording it could not read.
  // F. a team's record in games within 3 in the final two minutes: the game's "Close games" line names both teams' records,
  //    and each team's own line says the same record with the score of those stretches
  if (l.l2m) for (const [tm, rec] of Object.entries(l.l2m)) out.add(`t:${tm}|l2m|${rec}`);
  m = !l.player ? t.match(/^([A-Z]{2,3}) is (\d{1,2}-\d{1,2}) in games within 3 in the final two minutes\b/) : null;
  if (m) out.add(`t:${m[1]}|l2m|${m[2]}`);
  // G. a team's margin a game in one quarter over the season ("outscored by 166 in 2nd quarters (−6.4 a game …)"; "are
  //    outscored by 6.4 points in 2nd quarters alone"). The same quarter on both lines: a quarter is never matched to a game.
  { const QN = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4 };
    const a = !l.player ? t.match(/^([A-Z]{2,3}) has (been outscored by|outscored opponents by) \d{1,4} in (1st|2nd|3rd|4th|first|second|third|fourth) quarters \([+−-]?(\d{1,2}\.\d) a game\b/) : null;
    const b = !l.player ? t.match(/^([A-Z]{2,3}) (?:are|is) (outscored|outscoring opponents|outscore opponents) by (\d{1,2}\.\d) points in (1st|2nd|3rd|4th|first|second|third|fourth) quarters alone\b/) : null;
    if (a) out.add(`t:${a[1]}|qmargin|${QN[a[3].toLowerCase()]}|${/been/.test(a[2]) ? "-" : "+"}${a[4]}`);
    if (b) out.add(`t:${b[1]}|qmargin|${QN[b[4].toLowerCase()]}|${/^outscored$/.test(b[2]) ? "-" : "+"}${b[3]}`); }
  // H. a player's count in the clutch this season, a number or a word, with the stat before or after it ("has made six
  //    3-pointers in the clutch", "six clutch 3-pointers made"; "clutch points with 41", "41 points in the clutch")
  if ((l.player || sur) && !career && (season || /\bin the (?:NBA|league)\b/i.test(t))) {   // a place in the league is a season count
    const NW = "\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve", CS = "points|3-pointers?|three-pointers?|threes|3PM";
    const c = t.match(new RegExp(`\\b(${NW}) (?:made )?(${CS})(?: made)? in (?:the clutch|clutch situations)\\b`, "i")) || t.match(new RegExp(`\\b(${NW}) clutch (${CS})\\b`, "i"));
    const d = c ? null : t.match(new RegExp(`\\bclutch (${CS})(?: made)? with (\\d{1,3})\\b`, "i"));
    if (c && twStat(c[2])) out.add(`${who}|clutch|${twStat(c[2])}|${twN(c[1])}`);
    if (d && twStat(d[1])) out.add(`${who}|clutch|${twStat(d[1])}|${+d[2]}`);
  }
  // J. a team's record over its latest games, said as "5-3 over its last eight games" and as "went 3-13 in its first 16
  //    games; 5-3 since": the same record over the same number of games up to now is the same games
  if (!l.player) {
    const a = t.match(/\b(\d{1,2})-(\d{1,2}) (?:over|in) (?:its|their|the) (?:last|past) (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) games\b(?! (?:against|vs|at home|on the road|without|when|with)\b)/i);
    const b = t.match(/^([A-Z]{2,3}) went \d{1,2}-\d{1,2} in its first \d{1,2} games; (\d{1,2}-\d{1,2}) since\b/);
    if (a && +a[1] + +a[2] === twN(a[3])) out.add(`t:${l.team}|lastrec|${a[1]}-${a[2]}`);
    if (b) out.add(`t:${b[1]}|lastrec|${b[2]}`);
  }
  // K. one game's final score: a notes line whose whole claim is who won a meeting ("Boston won the first game of the season
  //    series, 131-116, on Nov. 24") and the series line that ends on that game ("(last: 131-116 on 11/24)"). A player's or a
  //    team's line that only mentions a score is a different fact about the game (his ruling of 12/15) and is not read.
  { const MON = { jan: 1, feb: 2, mar: 3, apr: 4, oct: 10, nov: 11, dec: 12 };
    const a = l.kind === "history" && !l.player ? t.match(/\bwon the (?:first|second|third|last|most recent|previous) (?:game|meeting|matchup)(?: of the season series)?,? (\d{2,3})-(\d{2,3}),? on (?:(Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})|(\d{1,2})\/(\d{1,2}))\b/i) : null;
    // the season series line only at 1-0, when that one game is all it says ("lead the season series 2-1" says more than the last score)
    const b = l.kind === "matchup" && (/^Series streak/.test(t) || /^Season series: [^(]*\b1-0 \(/.test(t)) ? t.match(/\((?:last: )?(?:[A-Z][\w]+ )?(\d{2,3})-(\d{2,3}) on (\d{1,2})\/(\d{1,2})\)/) : null;
    if (a) out.add(`result|${Math.max(+a[1], +a[2])}-${Math.min(+a[1], +a[2])}|${a[3] ? `${MON[a[3].toLowerCase()]}/${+a[4]}` : `${+a[5]}/${+a[6]}`}`);
    if (b) out.add(`result|${Math.max(+b[1], +b[2])}-${Math.min(+b[1], +b[2])}|${+b[3]}/${+b[4]}`); }
  // 0.362.0 (the 12/16 home page review, finding 16: the pairs still told twice). Each is the rule above (who, what, the
  // same number, the same games) for a wording it could not read.
  // L. a team's current run of wins or losses: the bare streak line ("MIL: lost 4 straight") and a line that tells the same
  //    run with more ("MIL is 0-4 since 12/6 …", "BOS has won 6 straight"). Not a run against one team, at home or on the road.
  if (!l.player && !/\bagainst\b|\bvs\.?\b|\bat home\b|\bon the road\b|\bhome games\b|\broad games\b|\bseries\b|\bwhen\b|\bwithout\b/i.test(t)) {
    m = t.match(/^([A-Z]{2,3}): (won|lost) (\d{1,2}) straight$/) || t.match(/^([A-Z]{2,3}) (?:has |have )?(won|lost) (\d{1,2}) straight(?: games)?\b/);
    if (m) out.add(`t:${l.team}|run|${m[2] === "won" ? "W" : "L"}|${+m[3]}`);
    m = t.match(/^([A-Z]{2,3}) is (\d{1,2})-(\d{1,2}) since \d{1,2}\/\d{1,2}\b/);
    if (m && (+m[2] === 0) !== (+m[3] === 0)) out.add(`t:${l.team}|run|${+m[3] === 0 ? "W" : "L"}|${Math.max(+m[2], +m[3])}`);
    // 0.370.12 (the 12/17 review, finding 11: "PHI: lost 4 straight" beside "PHI went 18-5 in its first 23 games; 0-4 since
    // (12/4 on) …"): the turn line's record since, when it is all wins or all losses, is the same run
    m = t.match(/^([A-Z]{2,3}) went \d{1,2}-\d{1,2} in its first \d{1,2} games; (\d{1,2})-(\d{1,2}) since\b/);
    if (m && (+m[2] === 0) !== (+m[3] === 0)) out.add(`t:${l.team}|run|${+m[3] === 0 ? "W" : "L"}|${Math.max(+m[2], +m[3])}`);
  }
  // M. a player scoreless in one quarter all season, told as a run of games and as minutes ("hasn't scored in the 4th
  //    quarter in 15 straight games he played in it (98 minutes…" and "has no points in 98.4 4th-quarter minutes this season
  //    (15 games…"); the user, 12/14, of the pair: "noted twice"
  m = t.match(/\bhasn't scored in the (\d)(?:st|nd|rd|th) quarter in (\d{1,2}) straight games\b/) || (t.match(/\bhas no points in [\d.]+ (\d)(?:st|nd|rd|th)-quarter minutes this season \((\d{1,2}) games\b/));
  if (m) out.add(`${who}|qzero|${m[1]}|${+m[2]}`);
  // N. a countdown to a round career number, ours and the notes' ("12 points from 6,000 career points"; "12 points away from
  //    reaching 6,000 points for his NBA career")
  m = t.match(/\b(\d{1,3}) (points|rebounds|assists|steals|blocks|threes|3-pointers) (?:from|away from|shy of|short of)(?: reaching| hitting)? (\d{1,2},\d{3}|\d{3,5})(?: career)? (?:points|rebounds|assists|steals|blocks|threes|3-pointers)?\b/i);
  if (m && twStat(m[2]) && /\bcareer\b/i.test(t)) out.add(`${who}|to|${twStat(m[2])}|${+m[3].replace(/,/g, "")}|${+m[1]}`);
  // O. one team's record since one date told for two players' moves into the lineup on that date ("Since Jared McCain moved
  //    back into the starting lineup (12/6): OKC is 2-1 in his 3 starts, +7.0 a game"; the same for Alex Caruso)
  m = t.match(/^Since .+? \((\d{1,2}\/\d{1,2})\): ([A-Z]{2,3}) is (\d{1,2}-\d{1,2}) in (?:his|her) \d{1,2} starts, ([+-]?\d{1,2}\.\d) a game\b/);
  if (m) out.add(`t:${m[2]}|since|${m[1]}|${m[3]}|${m[4]}`);
  // 0.370.12 (the home page review of 12/17, finding 11: the pairs still told twice; the user, 12/18: "fix the 12/17 findings").
  // P. the most a team scored or allowed in a quarter of one game, told as the season's mark ("The Timberwolves allowed 49 in
  //    the 1st quarter vs LAL, the most they've allowed in a quarter this season") and as the franchise's ("LAL had 49 points
  //    in a quarter against MIN on 12/16: tying the most by an opponent in a quarter in franchise history"): the franchise's
  //    mark is the season's too, so the second says nothing the first does not, bar which quarter and the old season high.
  //    The same team, the same side and the same number; the other team's own mark for that quarter is its own line.
  if (!l.player) {
    m = t.match(/^The [A-Z][\w .'-]+? (allowed|scored) (\d{1,3}) in the (?:1st|2nd|3rd|4th) quarter vs [A-Z]{2,3}, (?:the most they've allowed|their most) in a quarter this season\b/);
    if (m) out.add(`t:${l.team}|qmost|${m[1] === "allowed" ? "against" : "for"}|${+m[2]}`);
    m = t.match(/^[A-Z]{2,3} had (\d{1,3}) points in (?:a|the (?:1st|2nd|3rd|4th)) quarter against ([A-Z]{2,3}) on \d{1,2}\/\d{1,2}: (?:tying )?the most by an opponent in a quarter\b/);
    if (m) out.add(`t:${m[2]}|qmost|against|${+m[1]}`);
    m = t.match(/^([A-Z]{2,3}) had (\d{1,3}) points in (?:a|the (?:1st|2nd|3rd|4th)) quarter on \d{1,2}\/\d{1,2} \([A-Z]{2,3}\): (?:tying )?the most in a quarter\b/);
    if (m) out.add(`t:${m[1]}|qmost|for|${+m[2]}`);
  }
  // The home page review of 12/26/26, finding 7 (the user, 12/26: "start fixing now"): the pairs still told twice.
  // R. one player's (or the team's) split at two checkpoints of his team a few days apart (checkpoints.js `near`)
  if (l.kind === "checkpoint" && l.near) out.add(`${l.player ? who : `t:${l.team}`}|near|${l.near}`);
  if (l.player) {
    // S. his teams' record against tonight's opponent, all wins or all losses, and the run that is every one of those games
    //    ("have won 11 straight against the Bulls with him playing, every game in his career"; "are 11-0 against the Bulls")
    m = t.match(/'s teams have (won|lost) (\d{1,2}) straight against the ([A-Z][\w ]+?) with him playing, every game in his career\b/);
    if (m) out.add(`${who}|vsall|${m[3]}|${m[1] === "won" ? "W" : "L"}|${+m[2]}`);
    // his teams' record against them and their run inside it (12/18 and 12/23 reviews: Hartenstein, Smart, Suggs)
    m = t.match(/'s teams have (?:won|lost) \d{1,2} straight against the ([A-Z][\w ]+?) with him playing\b/) || t.match(/'s teams are \d{1,2}-\d{1,2} against the ([A-Z][\w ]+?) in games he's played\b/);
    if (m) out.add(`${who}|vsrec|${m[1]}`);
    // his games without a free-throw attempt, by minutes and by games (12/21 review)
    m = t.match(/\bminutes without a free-throw attempt \(.*\bover (\d{1,2}) games\)/) || t.match(/\bhasn't attempted a free throw in (\d{1,2}) straight games\b/);
    if (m) out.add(`${who}|nofta|${+m[1]}`);
    m = t.match(/'s teams are (\d{1,2})-(\d{1,2}) against the ([A-Z][\w ]+?) in games he's played in his career\b/);
    if (m && (+m[1] === 0) !== (+m[2] === 0)) out.add(`${who}|vsall|${m[3]}|${+m[2] === 0 ? "W" : "L"}|${Math.max(+m[1], +m[2])}`);
    // T. his average against tonight's opponent over the same number of games, in his window of last games and in his career
    //    there ("in 8 of his last 11 games vs. POR …; 31.5 PPG"; "has averaged 31.5 points in 11 games against the Trail Blazers")
    m = l.kind === "vsopp" ? t.match(/ of his last (\d{1,2}) games vs\. [A-Z]{2,3}\b.*?; (\d{1,2}(?:\.\d)?) PPG\b/) : null;
    if (m) out.add(`${who}|vsavg|${+m[1]}|${(+m[2]).toFixed(1)}`);
    m = t.match(/\bhas averaged (\d{1,2}(?:\.\d)?) points in (\d{1,2}) games against the [^.]*? in his career\b/);
    if (m) out.add(`${who}|vsavg|${+m[2]}|${(+m[1]).toFixed(1)}`);
    // U. a double-double in every game of the season and 10+ rebounds in as many games: the 12/5 rule's "very same games",
    //    here because both are every game he has played ("29 straight double-doubles to open the season"; "10+ rebounds for the
    //    29th time this season")
    m = t.match(/\bhas (\d{1,2}) straight (?:double-doubles|10-rebound games) to open the season\b/) || t.match(/: (?:10\+ rebounds|a double-double) for the (\d{1,2})(?:st|nd|rd|th) time this season\b/) || t.match(/\b(\d{1,2})(?:st|nd|rd|th) (?:consecutive |straight )?double-double to (?:start|open|begin) (?:the|this|his) season\b/);
    if (m) out.add(`${who}|opendd|${+m[1]}`);
    // V. his points a game over his last N games, from the league's total since a date and from a team checkpoint ("Since 12/5
    //    … total points (280 in 9 games"; "Since the Suns traded … (12/2): Devin Booker, 31.1 points a game in 9 games"): the
    //    same average over the same number of games up to now
    m = t.match(/^Since \d{1,2}\/\d{1,2}, .+? leads the league in total points \((\d{2,4}) in (\d{1,2}) games\b/);
    if (m) out.add(`${who}|sincepts|${+m[2]}|${(+m[1] / +m[2]).toFixed(1)}`);
    m = l.kind === "checkpoint" ? t.match(/^Since [^:]+: .+?, (\d{1,2}\.\d) points a game in (\d{1,2}) games\b/) : null;
    if (m) out.add(`${who}|sincepts|${+m[2]}|${m[1]}`);
  }
  // X. his number over his last N games told as an average and as a run in every one of them ("averaging 3.7 threes over his last 6
  //    games"; "3+ threes in 6 straight games"; "hasn't committed a turnover in 5 straight games"; "averaging 0.0 turnovers over his
  //    last 5 games"): the same stat over the same games up to now (12/23, 12/25 and 12/26 reviews)
  if (l.player && (l.kind === "shift" || l.kind === "streak" || l.kind === "pstreak" || l.kind === "zero" || l.kind === "form")) {
    const WS = "points|rebounds|assists|steals|blocks|threes|turnovers", key = (w) => (/turnover/i.test(w) ? "tov" : twStat(w));
    m = t.match(new RegExp(`\\baveraging \\d{1,2}\\.\\d (${WS}) over his last (\\d{1,2}) games\\b`)) || (l.kind === "streak" ? t.match(new RegExp(`: \\d{1,2}\\+ (${WS}) in (\\d{1,2}) straight games\\b`)) : null);
    if (m) out.add(`${who}|lastgames|${key(m[1])}|${+m[2]}`);
    m = t.match(/\bhasn't committed a turnover in (\d{1,2}) straight games\b/);
    if (m) out.add(`${who}|lastgames|tov|${+m[1]}`);
  }
  // W. a player's run off the bench whose note gives the run in all his games, and the notes' own line of that run (Tre Jones's
  //    "12 consecutive games of double-digit scoring off the bench → 14 straight in all games" beside "10-plus points in a career-long
  //    14 consecutive games"; the user, 12/26, asked for the two numbers on one line)
  if (l.kind === "history" && l.player) {
    m = /\bdouble-(?:digit|figure) scoring\b|\b10(?:\+|-plus) points\b/i.test(t) ? twFlat(l.text).match(/→.*?\b(\d{1,3}) straight in all games \(/) : null;
    if (m) out.add(`${who}|runall|pts10|${+m[1]}`);
    m = t.match(/\b10(?:\+|-plus) points in (?:an? |his )?(?:career-(?:long|high|best) )?(\d{1,3}) (?:consecutive|straight) games\b/i);
    if (m) out.add(`${who}|runall|pts10|${+m[1]}`);
  }
  // Y. his total and its place in the league, told in the text of the notes and again under his name ("Since Nov. 23, Julius
  //    Randle is 3rd in the Eastern Conference and 7th in the NBA with 347 total points"; "Ranks 3rd in the East and 7th in the
  //    NBA with 347 points over the past month"): one total at one place is one set of games
  if (l.kind === "history" && (l.player || sur) && (m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th) in the (?:NBA|league) with (\\d{2,4}) (?:total )?(${TW_WORDS})\\b`, "i"))) && twStat(m[3])) out.add(`${who}|total|${twStat(m[3])}|${+m[2]}|${+m[1]}`);
  // Z. 0.370.136: the pairs the daily reviews of 12/7 to 12/26 list as still told twice (12/7 #15, #23, #24; 12/14 to 12/25), measured over the notes of those days. Each is the rule at the top: who, what,
  //    the same number, the same games.
  // 0.370.142: more of the pairs in the count of 12/26 (claude/findings-count-2026-12-26.md)
  // a run of N games with M+ of a stat, however its length and mark are written ("30+ points in career-high four straight games"; "17 or
  // more 3-pointers in six straight games"), as rule "a run of N games" above; not one with a condition on it
  if (l.kind === "history" && !cond && !period) for (const x of t.matchAll(new RegExp(`\\b\\d{1,3}(?:\\+|-plus| or more) (${TW_WORDS})\\b in (?:an? |his )?(?:career-(?:high|long|best) |season-(?:high|long) )?(\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:straight|consecutive) games\\b`, "gi"))) if (twStat(x[1])) out.add(`${who}|run|${twStat(x[1])}|${twN(x[2])}`);
  if (l.kind === "history" && (l.player || sur)) {
    m = /\bleading (?:their )?team in\b/i.test(t) ? t.match(/\bone of (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) players in (?:the )?NBA leading\b/i) : null;
    if (m) out.add(`${who}|leadteam|${twN(m[1])}`);
    m = t.match(new RegExp(`\\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d{1,2}(?:st|nd|rd|th)) game with (\\d{1,2})\\+ (${TW_WORDS}) this season\\b`, "i")) || t.match(new RegExp(`\\bhis (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d{1,2}(?:st|nd|rd|th)) time (?:making|with|scoring|recording) at least (\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (${TW_WORDS}|triples) this season\\b`, "i"));
    if (m && twStat(m[3])) out.add(`${who}|nthgame|${twStat(m[3])}|${twN(m[2])}|${twN(m[1])}`);
    if (/\bassists per game by a center\b/i.test(t) && /\bfranchise\b/i.test(t)) out.add(`${who}|centerast`);
    m = t.match(/\bsurpass(?:ed|ing) ([A-Z][\w'.-]+ [A-Z][\w'.-]+) \([\d,]+\)(?: on \w+)?(?: for the most career (?:field goal makes|FGM)| with his)/);
    if (m) out.add(`${who}|passedfor|${twLast(m[1])}`);
    m = t.match(/\bhis (\d{1,3})(?:st|nd|rd|th) career (\d{2})\+? point quarter\b/i);
    if (m) out.add(`${who}|quarters|${m[2]}|${m[1]}`);
  }
  if (l.player && l.kind !== "history") {
    m = t.match(/\bhas (\d{1,3}) quarters of (\d{2})\+ points since\b/);
    if (m) out.add(`${who}|quarters|${m[2]}|${m[1]}`);
    // his 30-point games against tonight's opponent, as a run in the Matchups' words too (Acuff: "all 3 times this season", "Streak vs NOP · 3")
    m = l.kind === "matchup" ? t.match(/^Streak vs ([A-Z]{2,3}) · \d+: .+? has 30\+ points in \d+ straight games\b/) : null;
    if (m) out.add(`${who}|vs30|${m[1]}`);
    // his lead of the league in one average since a date, from his last games and from the date (Flagg's 11.8 assists)
    m = t.match(new RegExp(`\\bis averaging (\\d{1,2}\\.\\d) (${TW_WORDS}) over his last \\d{1,2} games\\b.*, the most in the NBA since\\b`, "i")) || null;
    if (m && twStat(m[2])) out.add(`${who}|lgsince|${twStat(m[2])}|${m[1]}`);
    m = t.match(new RegExp(`^Since \\d{1,2}/\\d{1,2}, .+? leads the league in (${TW_WORDS}): \\d+ total and (\\d{1,2}\\.\\d) a game\\b`, "i"));
    if (m && twStat(m[1])) out.add(`${who}|lgsince|${twStat(m[1])}|${m[2]}`);
  }
  // one team's career highs allowed, by two counts (highs.js: 20+ points by a player with 100+ games; tonight.js: every one but a rookie's)
  if (!l.player && l.kind === "team") { m = t.match(/^([A-Z]{2,3}) has allowed (?:a career high in points in \d+|\d+ career highs in points this season|\d+ career-high scoring games this season)\b/); if (m) out.add(`t:${m[1]}|challowed`); }
  const AVG_CLUB = /\bone of\b|\bonly\b|\bat least\b|\bjoin/i;
  if (l.kind === "history" && (l.player || sur)) {
    // his place in the league in one per-game average, whatever the number was when each was written (Nembhard: "eighth in the NBA
    // in assists with 7.2 per game"; "ranks eighth in the NBA this season with 7.5 assists per game")
    m = !AVG_CLUB.test(t) && !cond && !period && !/\bsince\b|\b(?:last|past|first) \w+ games\b|\bin (?:October|November|December|January|February|March|April)\b|\b(?:East|West)/i.test(t)
      ? t.match(new RegExp(`\\b(${ORDZ}) in the (?:NBA|league) in (${TW_WORDS}) with \\d{1,2}\\.\\d per game\\b`, "i")) || t.match(new RegExp(`\\b(${ORDZ}) in the (?:NBA|league)(?: this season)? with \\d{1,2}\\.\\d (${TW_WORDS}) per game\\b`, "i")) : null;
    if (m && twStat(m[2])) out.add(`${who}|pgplace|${twStat(m[2])}|${twN(m[1])}`);
    // his place on the all-time scoring list (Curry, 15th, told three times on 12/20 and 12/25)
    m = t.match(new RegExp(`\\b(${ORDZ})(?: place)? on the (?:NBA(?:'s)? )?all-time (scoring|assists?|rebound(?:s|ing)?|steals?|blocks?|3-point|three-point)`, "i"));
    if (m) out.add(`${who}|alltime|${m[2].toLowerCase().slice(0, 4)}|${twN(m[1])}`);
    // passing one man on one all-time list, once it is done (Klay Thompson and Ray Allen, 12/3)
    m = t.match(/\bpassed ([A-Z][\w'.-]+ [A-Z][\w'.-]+) for (?:the )?(\w+)(?:-most| place)\b/i);
    if (m) out.add(`${who}|passed|${twLast(m[1])}|${twN(m[2])}`);
    // a career high in one game on one date (Gafford's 6 assists at GSW, 12/22)
    m = t.match(new RegExp(`\\bcareer[- ](?:high|best)(?: with| of)? (\\d{1,2}) (${TW_WORDS})\\b`, "i"));
    { const d = t.match(/\((?:at |vs\.? ?|@ ?)?(?:[A-Z]{2,3},? )?(\d{1,2}\/\d{1,2})\b/); if (m && d && twStat(m[2])) out.add(`${who}|gamehigh|${twStat(m[2])}|${+m[1]}|${d[1]}`); }
    // his N-point games in one month ("four 30+ point games in December")
    m = t.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (\d{2})\+? point games in (?:the month of )?(October|November|December|January|February|March|April)\b/i);
    if (m) out.add(`${who}|month|${m[2]}|${twN(m[1])}|${m[3].toLowerCase()}`);
  }
  if (!l.player) {
    // a home (road) run now, ours and the notes' ("has currently won 11-straight in Miami, the most … after losing …"; "The Heat have
    // won 11 straight at home")
    m = t.match(/^The [A-Z][\w ]+? have (won|lost) (\d{1,2}) straight (at home|on the road)\b/) || t.match(/\bcurrently (won|lost) (\d{1,2}|[a-z]+)[- ]straight (at home|on the road|in [A-Z]\w+)\b/);
    if (m && twN(m[2])) out.add(`t:${l.team}|venuerun|${m[1]}|${twN(m[2])}|${/road/.test(m[3]) ? "road" : "home"}`);
    // wins with N+ threes this season (Minnesota's 13, on one page of its notes)
    m = t.match(/\b(\d{1,2}) wins when making (\d{1,2})\+ (?:three-pointers|3-pointers|threes)\b/i) || t.match(/\b(?:is|are) (\d{1,2})-\d{1,2} when making (\d{1,2})\+ (?:three-pointers|3-pointers|threes)\b/i);
    if (m && !/\ball-time\b/i.test(t)) out.add(`t:${l.team}|threeswins|${m[2]}|${+m[1]}`);
    // N+ threes in every one of a run of games (the Nets' 26, a franchise record told twice)
    m = t.match(/\bat least (\d{1,2}) (?:3-pointers|three-pointers|threes) in (?:a franchise-record )?(\d{1,2}) (?:consecutive|straight) games\b/i) || t.match(/\bstreak of games with (\d{1,2})\+ (?:3PM|threes|3-pointers) in (?:franchise|team) history \((\d{1,2})\)/i);
    if (m) out.add(`t:${l.team}|threesrun|${+m[1]}|${+m[2]}`);
    // the all-time series, ours and the notes' ("lead the Warriors in the all-time regular-season series, 97-87")
    m = l.kind === "matchup" ? t.match(/^All-time series: (?:All-time: )?the [\w ]+? lead the [\w ]+? (\d{1,3}-\d{1,3}) in the regular season\b/) : l.kind === "history" ? t.match(/\ball-time (?:regular[- ]season )?series,? (?:by )?(\d{1,3}-\d{1,3})\b/i) : null;
    if (m) out.add(`t:${l.team}|allseries|${m[1]}`);
    // the season series ("The season series is tied up at 1-1 after …"; "Season series: The season series is tied 1-1.")
    m = l.kind === "matchup" ? t.match(/^Season series: .*?\btied (\d-\d)\b/) : l.kind === "history" ? t.match(/\bseason series is (?:currently )?(?:tied|even)(?: up)?(?: at)? (\d-\d)\b/i) : null;
    if (m) out.add(`t:${l.team}|sertied|${m[1]}`);
  }
  // Q. a teenager's count of N-point games, ours and the notes' ("has 19 30-point games as a teenager, the 2nd-most since
  //    1973-74: one more ties LeBron James (20)"; "has now totaled 19 career games with 30+ points, one game shy from tying
  //    LeBron James (20) for the most 30-point games by a teenager")
  if (l.player || sur) {
    for (const x of t.matchAll(/\b(\d{1,3}) (\d{2})-point games as a teenager\b/g)) out.add(`${who}|teen|pts${x[2]}|${+x[1]}`);
    m = /\bby a teenager\b|\bas a teenager\b/i.test(t) ? t.match(/\b(\d{1,3}) (?:career )?games with (\d{2})\+ points\b/i) : null;
    if (m) out.add(`${who}|teen|pts${m[2]}|${+m[1]}`);
  }
  return out;
}
/**
 * 0.370.12 (the 12/17 review, finding 11: one five-team tie for the most games without trailing, told by Houston among last
 * night's lines and by Denver among tonight's; the two lists were each folded alone, 0.334.0 and 0.339.0). Rows of two
 * lists that share a signature `only` lets through become one row: the better-ranked stays where it is, with the other's
 * words under it (`folded`, the "+1 more" button). Only a league tie told by the teams in it crosses the lists for now
 * (rule C): a team's or a player's own claim in both lists is left as it is.
 *   rows: [{ text, team, player, kind, rank, folded?: [text] }] -> { a, b }
 */
export function foldAcross(a, b, { only = /^league\|/, rankOf = (l) => l.rank ?? 0 } = {}) {
  const A = a.slice(), B = b.slice(), sigsOf = (l) => [...claimSigs(l)].filter((x) => only.test(x));
  const at = new Map();
  A.forEach((l, i) => { if (l) for (const x of sigsOf(l)) if (!at.has(x)) at.set(x, i); });
  B.forEach((l, j) => {
    const hit = sigsOf(l).map((x) => at.get(x)).find((i) => i != null && A[i]);
    if (hit == null) return;
    const mine = A[hit], words = (keep, drop) => ({ ...keep, folded: [...(keep.folded || []), drop.text, ...(drop.folded || [])] });
    if (rankOf(l) > rankOf(mine)) { B[j] = words(l, mine); A[hit] = null; for (const x of sigsOf(l)) at.delete(x); }
    else { A[hit] = words(mine, l); B[j] = null; }
  });
  return { a: A.filter(Boolean), b: B.filter(Boolean) };
}
/**
 * 0.370.134: a teammate's numbers without a player, told by his own line and again inside the injury line ("Cedric Coward without
 * Ty Jerome: 22.1 points a game … with him: 14.9" and "Ty Jerome OUT …; C. Coward 14.9 → 22.1 pts, C. Spencer 4.6 → 8.2 ast without
 * him"; "Cooper Flagg since Kyrie Irving last played … 33.8 PPG, 8.8 RPG, 10.8 APG" and "Irving and Washington both out …; Cooper Flagg
 * 33.8 PPG …"). Found by six daily reviews (12/16 to 12/26). On the ranked list the injury line leaves out the teammate whose own
 * line says it; the game's card and Discord keep it whole. `whole` is the line as it was, so the page still knows it for the same line.
 */
export function saidOnce(rows) {
  const own = rows.filter((l) => l.kind === "sit" || /^absence\|/.test(l.key || "")), name = (n) => twFlat(n).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").toLowerCase();
  // 0.370.136 (the 12/8 and 12/26 reviews: "WAS has the NBA's 3rd-worst record since 2004-05 (733-1066); CHA is last at 706-1084"
  // beside "CHA has the NBA's worst record since 2004-05 (706-1084)"): the first (last) team's record is said in its own line only
  const eraOwn = new Set(rows.map((r) => (r.kind === "era" ? /^([A-Z]{2,3}) has the NBA's (?:best|worst) record since (\d{4}-\d\d) \((\d+-\d+)\)$/.exec(r.text) : null)).filter(Boolean).map((m) => `${m[1]}|${m[2]}|${m[3]}`));
  return rows.map((r) => {
    if (r.kind === "era") { const m = /^(.* record since (\d{4}-\d\d) \(\d+-\d+\)); ([A-Z]{2,3}) is (?:first|last) at (\d+-\d+)$/.exec(r.text); return m && eraOwn.has(`${m[3]}|${m[2]}|${m[4]}`) ? { ...r, text: m[1], whole: r.text } : r; }
    if (r.kind !== "injury") return r;
    const both = /^(.*? both out(?: or doubtful)?: [^;]*); (.+?) (\d+\.\d PPG, \d+\.\d RPG, \d+\.\d APG) in them \([^)]*\)$/.exec(r.text);
    if (both) return own.some((l) => l.team === r.team && l.player && name(l.player) === name(both[2]) && l.text.includes(both[3])) ? { ...r, text: both[1], whole: r.text } : r;
    const m = /^((.+?) OUT\b.*?); ([A-Z]\. .+) without him(?: \((\d+) games?(?: each)?\))?$/.exec(r.text);
    if (!m) return r;
    const segs = m[3].split(/, (?=[A-Z]\. )/), keep = segs.filter((s) => {
      const x = /^[A-Z]\. (.+?) (\d+\.\d) → (\d+\.\d) pts\b/.exec(s);
      return !(x && own.some((l) => { const a = /^(.+?) since (.+?) last played\b.*?: (\d+\.\d) PPG\b/.exec(l.text);   // 0.370.135: his numbers since the player went out, the same games
        if (a) return l.team === r.team && name(a[2]) === name(m[2]) && name(a[1]).endsWith(name(x[1])) && a[3] === x[3];
        const o = /^(.+?) without (.+?): (\d+\.\d) points a game\b.*?; with him: (\d+\.\d)\b/.exec(l.text); return o && l.team === r.team && name(o[2]) === name(m[2]) && name(o[1]).endsWith(name(x[1])) && o[3] === x[3] && o[4] === x[2]; }));
    });
    if (keep.length === segs.length) return r;
    return { ...r, whole: r.text, text: keep.length ? `${m[1]}; ${keep.join(", ")} without him${m[4] ? ` (${m[4]} games${keep.length > 1 ? " each" : ""})` : ""}` : m[1] };
  });
}
export function foldTwins(lines, rankOf = (l) => l.score || 0) {
  // a notes line that names its player only in its words: the surname it opens with, when a line here is about that player
  const known = new Set(lines.filter((l) => l.player).map((l) => `${l.team}:${twLast(l.player)}`));
  const surOf = (l) => { if (l.player || l.kind !== "history") return null; const first = twFlat(l.text).replace(/^[A-Z]{2,3} notes(?: — [^:]+)?: /, "").replace(/^[^·→]{1,40} · /, "").split(/[\s']/)[0].toLowerCase(); return known.has(`${l.team}:${first}`) ? first : null; };
  const bySig = new Map(), parent = lines.map((_, i) => i), find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  // 0.339.0: an injury line takes part only through its record without a player (D)
  lines.forEach((l, i) => { if (l.siteOnly || (TWIN_SKIP.has(l.kind) && l.kind !== "injury")) return; for (const s of claimSigs(l, surOf(l))) if (!TWIN_SKIP.has(l.kind) || /\|without\|/.test(s)) (bySig.get(s) || bySig.set(s, []).get(s)).push(i); });
  for (const ix of bySig.values()) for (let k = 1; k < ix.length; k++) parent[find(ix[k])] = find(ix[0]);
  const groups = new Map(); lines.forEach((_, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(i); });
  const out = lines.slice(), gone = [];
  for (const ix of groups.values()) {
    if (ix.length < 2) continue;
    const keep = ix.reduce((a, i) => (rankOf(lines[i]) > rankOf(lines[a]) ? i : a), ix[0]), rest = ix.filter((i) => i !== keep).map((i) => lines[i]);
    out[keep] = { ...lines[keep], absorbed: [...(lines[keep].absorbed || []), ...rest.flatMap((r) => [r.text, ...(r.absorbed || [])])], folded: [...(lines[keep].folded || []), ...rest.map((r) => ({ kind: r.kind, text: r.text }))], merged: [...(lines[keep].merged || []), ...rest.map((r) => r.key || r.kind)] };
    for (const i of ix) if (i !== keep) { out[i] = null; gone.push(lines[i]); }
  }
  const kept = out.filter(Boolean);
  Object.defineProperty(kept, "covered", { value: gone.filter((l) => l.kind === "history" || l.kind === "matchup").map((l) => (l.kind === "matchup" ? l.text.replace(/^[^:]{1,40}: /, "") : l.text)) });
  return kept;
}
