/**
 * What a line from a team's notes says, read for meaning (0.48).
 *
 * readHistory (narrative.js) finds the lines worth keeping and who each is about. This reads each one for:
 *   type        club | rank | streak | race | matchup | alltime | franchise | other
 *   tag         a short label for the page and the digest ("1 of 2 this season", "Leads NBA", "Active streak · 176")
 *   why         one line on why it matters tonight
 *   rank / of   "third-longest" -> rank 3; "one of five players" -> of 5; "the only team" -> of 1
 *   thresholds  "averaging 25+ points, 10+ rebounds, 1+ steal and 1+ block per game" -> [{ stat: "pts", min: 25 }, ...]
 *   features    the signals the scorer weighs (src/data/fact-model.json: weights set by hand, tools/notes-scorer-weights.js)
 *
 * And readTables: the ranked tables printed beside the prose on infographic pages ("TOTAL ASSISTS LEADERS NBA,
 * SINCE 2018-19 SEASON RANK PLAYER ASSISTS 1 NIKOLA JOKIĆ 5,164 2 TRAE YOUNG 4,968 …"), so a line can say who is
 * next and by how much: the race.
 */
import { SEASON, SEASON_RE } from "../season.js";
// 0.141.6: "this season" by the season constant, not a typed "2026-27" (src/season.js; docs/SEASON.md).
const THIS_SEASON_RE = new RegExp(`\\bthis (?:season|year|campaign)\\b|\\bso far\\b|\\bcurrently\\b|\\b${SEASON_RE}\\b|\\bover the first \\d+ games of the season\\b|\\bwhich leads the league\\b`, "i");
import { blocks, dangling } from "./narrative.js";
import { recount } from "./recount.js";
import { TEAMS, teamFromText } from "../teams.js";
import { whenFeat, whenRun, boxSays, gameFits } from "./boxscore.js";
import { RANK_TEAM, careerCountClaim, careerCount, gamesOf, reachedClaim, whenReached, leagueRankClaim, leagueRank, sayGameYear, perGameRank, perGamePlaceAfter, monthTotalClaim, monthRank, careerHighAvgClaim, bestSeasonAvg, PER_GAME_SHARE, rankClaims, teamRank, pctRank, rankSay, rankSayBy, teamCountClaim, teamCount, shyClaim, lastNClaim, teamClubClaim, teamClub, playerClub, careerTotalClaim, pctFloorClaims, pctRankAt, thatManyClaim, solveThatMany, playerCountClaims, playerCount, teamStretchClaim, teamStretch, perGamePlaceClaim, careerHighPctClaim, seasonPcts, trailsClaim } from "./career.js";
import { whoFits } from "./verify.js";

const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const ordNum = (w) => ORD[w.toLowerCase()] ?? (/^\d+/.test(w) ? parseInt(w, 10) : null);
export const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const plain = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

const STAT = [
  ["pts", /^(?:points?|pts|ppg)$/i], ["reb", /^(?:rebounds?|rebs?|boards|rpg)$/i], ["ast", /^(?:assists?|asts?|apg)$/i],
  ["stl", /^(?:steals?|stls?|spg)$/i], ["blk", /^(?:blocks?|blks?|bpg|blocked shots)$/i], ["fg3m", /^(?:three-pointers|threes|3-pointers|3pm|3fgm)$/i],
  // 0.370.47 (the 12/18 review, finding 9: Detroit's "one of three players this season averaging 8+ rebounds, 5+ assists and
  // 2+ stocks (steals + blocks)" got "Stays in it tonight whatever he does" with four players at those marks): steals plus
  // blocks, a mark of its own
  ["stocks", /^(?:stocks?)$/i],
];
const statKey = (w) => STAT.find(([, re]) => re.test(w))?.[0] || null;

/** "averaging 25+ points, 10+ rebounds, 1+ steal and 1+ block per game" / "posting at least 18.0 points, 4.0 assists…". */
export function thresholds(text) {
  const t = plain(text);
  // 0.203.0: a sentence's own full stop is its end too ("…to average 23-plus points on 59.0% or better shooting from the field."
  // read as no thresholds at all, so the Pelicans' career line was never checked against this season)
  const m = t.match(/\b(?:averag\w*|to average|posting|post|put up|putting up)\s+(?:at least\s+)?((?:[^.;]|\.(?=\d))*?)\s*(?:per game|a game|per contest|this season|\(|,\s*(?:along with|joining|with)\b|\.?\s*$)/i);   // 0.200.0: \"19.0 PTS\" (a decimal point isn't the sentence's end)
  if (!m || !/per game|a game|averag|per contest/i.test(t)) return [];
  // 0.200.0: in a club ("the only players averaging 19.0 PTS, 6.0 REB and 3.0 3PM", "one of nine players averaging 22.0 …")
  // the numbers are floors even without a "+" (the Nets' notes, 11/30)
  const atLeast = /at least/i.test(m[0]) || /\b\d+-of-\d+\b|\bas the only\b|\bthe only (?:[\w-]+ ){0,2}(?:players?|rookies?)\b|\bone of (?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+) (?:[\w-]+ ){0,2}(?:players|rookies)\b/i.test(t);
  const out = [];
  for (const x of m[1].matchAll(/(\d+(?:\.\d+)?)(\+|-plus)?\s*(?:or more\s+)?((?:[a-z]|3(?=pm|fgm))[a-z0-9-]*(?:\s+shots)?)/gi)) {   // 0.200.0: \"3.0 3PM\"
    const k = statKey(x[3]);
    if (k && (x[2] || atLeast)) out.push({ stat: k, min: Number(x[1]) });
  }
  // 0.203.0: shooting floors: "on 59.0% or better shooting from the field", "while shooting 40% or better from three"
  for (const x of m[1].matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:or better|or higher|\+|-plus|or more)?\s*(?:shooting\s*)?(from (?:the field|the floor|three|3|deep|beyond the arc|the (?:free-throw |foul )?line)|(?:FG|field[- ]goal|3-?point|three-point|3P|free-throw|FT))?/gi)) {
    if (!/or better|or higher|\+|-plus|or more/i.test(x[0]) && !atLeast) continue;
    const w = (x[2] || "field").toLowerCase();
    const stat = /three|3|deep|arc/.test(w) ? "fg3pct" : /line|free|ft/.test(w) ? "ftpct" : "fgpct";
    out.push({ stat, min: Number(x[1]) });
  }
  return out;
}

// 0.370.163: the sentence a place sits in (". " ends one)
// (not after "Nov.", "vs.", "No.", "Jr.", a single initial: "Since Nov. 13, ranks …" is one sentence)
const sentAt = (t, at) => {
  if (at == null) return t;
  let a = 0, b = t.length;
  for (const m of t.matchAll(/(?<!\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|vs|No|St|Jr|Sr|Mr|Dr|[A-Z]))[.!?]["”’)]?\s+(?=["“(]?[A-Z0-9])/g)) { const e = m.index + m[0].length; if (e <= at) a = e; else { b = m.index + 1; break; } }
  return t.slice(a, b);
};
function rankOf(t) {
  // "tying Michael Jordan for the seventh-most", "the third-longest active streak", "ranks 4th in the NBA", "T-3rd"
  let m = t.match(/\b(T-)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,3}(?:st|nd|rd|th))[- ](?:most|highest|longest|best|fewest|lowest|least|largest|biggest|mark|in the (?:NBA|league)|among)\b/i);
  // 0.352.0 (the 12/14 review, finding 15: "tied with Keyonte George and Darius Garland for the second-most" tagged "2nd in NBA")
  if (m) return { rank: ordNum(m[2]), tie: !!m[1] || /\btying\b|\bti(?:ed|es|e) for\b|(?<!\b(?:breaking|broke|snapping|snapped) (?:his|her|their|a|the) )\bti(?:ed|es) with\b[^.;]{0,90}?\bfor (?:the )?$/i.test(t.slice(0, m.index)) || /\btying\b|\bti(?:ed|es|e) for\b/i.test(sentAt(t, m.index)), at: m.index };   // 0.163.0: "which ties for second in the NBA"; 0.370.163: in its own sentence
  m = t.match(/\b(?:rank(?:s|ed|ing)?\s+|for\s+|into\s+)(T-)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,3}(?:st|nd|rd|th))\b(?:\s+(?:all-time|on the|in (?:NBA|franchise|team|league) history|place))?/i);
  // 0.163.0: "…which ties for second in the NBA" is a tie (the Knicks' line of 11/25 was tagged "2nd in NBA")
  if (m) return { rank: ordNum(m[2]), tie: !!m[1] || (/^for/i.test(m[0]) && /\b(?:tie[sd]?|tying)\s+(?:(?:him|her|them|it)\s+)?$/i.test(t.slice(0, m.index))), at: m.index };
  m = t.match(/\b(T-)?(\d{1,3}(?:st|nd|rd|th)) in (?:NBA|league) history\b/i);   // 0.159.0: "…, 12th in NBA history"
  if (m && ordNum(m[2]) > 1) return { rank: ordNum(m[2]), tie: !!m[1], at: m.index };
  if (/\b(?:leads?|led|leading)\s+(?:all\s+|the\s+)?(?:NBA|league)\b|\blead(?:s)? the (?:NBA|league)\b|\b(?:owns|has|holds) the most\b|(?<!\bone of )(?<!\bamong )\bthe (?:most|highest|fewest|least|lowest|best)\b[^.;]{0,90}\b(?:in the (?:NBA|league)|of any (?:team|player))|\bblocked the least\b|\bwhich leads the league\b/i.test(t)) return { rank: 1, tie: false };
  return null;
}

function clubOf(t) {
  let m = t.match(/\bone of (two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+) (?:[\w-]+ ){0,2}(?:players|teams|guards|forwards|centers|rookies|duos|trios|Wizards|franchises)\b/i);
  if (m) return WORDNUM[m[1].toLowerCase()] ?? Number(m[1]);
  m = t.match(/\b\d+-of-(\d+) (?:[\w-]+ ){0,2}(?:players|teams|rookies|duos|trios)\b/i);   // 0.203.0: "1-of-2 NBA players this season"
  if (m) return Number(m[1]);
  // "joins Atlanta and Utah as the only teams" -> 3; "joining John Wall (574) as the only players" -> 2
  m = t.match(/\bjoin(?:s|ed|ing)?\s+(.{2,120}?)\s+as the only\b/i);
  if (m) return m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean).length + 1;
  if (/\bthe only (?:[\w-]+ ){0,2}(?:player|team|rookie|duo|trio|franchise)\b|\bis the only\b|\bonly (?:player|team) (?:in|to)\b/i.test(t)) return 1;
  return null;
}

/** The signals the scorer weighs. Text only, plus what readHistory knew (kind, a named player, the team, the opponent). */
export function features(text, meta = {}) {
  const t = plain(text);
  const club = clubOf(t), rk = rankOf(t), th = thresholds(t);
  const league = /\bin (?:the )?(?:NBA|league)\b|\bleague-wide\b|\bof any (?:team|player)\b|\bby any (?:team|player)\b|\b(?:leads?|led) all NBA\b|\bamong (?:all )?(?:NBA|qualified|active)\b|\bin league history\b|\bin NBA history\b|\bthe NBA\b/i.test(t);
  const history = /\bin (?:NBA|league) history\b|\ball-time\b|\bsince (?:the )?(?:19[5-9]\d)\b|\bever\b|\bsince \w+ (?:began|were) (?:being )?(?:officially )?tracked\b/i.test(t);
  // 0.352.0 (the 12/14 review, finding 15: "the Mavericks' 229 steals is the most the team has ever recorded" tagged "NBA history")
  const teamOnly = /\bby any [A-Z][a-z]+s? player\b|\bby a [A-Z][a-z]+s? player\b|\bon the team\b|\bamong (?:all )?(?:[A-Z][a-z]+s?|team) (?:players|rookies)\b|\bthe (?:most|fewest|best|highest|lowest) the (?:team|franchise|club) has ever\b|\bthe (?:team|franchise|club) has ever (?:recorded|had|posted|scored|allowed)\b/.test(t);
  const franchise = /\b(?:in|on) (?:the )?[A-Z][a-z]+(?:['’]s?)? all-time\b|\b[A-Z][a-z]+['’]s? (?:all-time|career|franchise) (?:list|leaders?)\b|\b(?:franchise|team|club) (?:history|annals)\b/.test(t) || /\b(?:team|franchise|club) (?:history|annals|record)\b|\b[A-Z][a-z]+ (?:history|annals)\b(?<!NBA history)|\bof a [A-Z][a-z]+ career\b|\bby an? [A-Z][a-z]+(?: rookie)? (?:in|since)\b|\b(?:first|only|\w+) [A-Z][a-z]+s? (?:rookie|duo|trio|player)s? (?:to|since|in)\b/.test(t) && !/\bin (?:NBA|league) history\b/i.test(t);
  const season = THIS_SEASON_RE.test(t);
  const streak = /\b\d{2,} (?:consecutive|straight) (?:[\w-]+ ){0,2}(?:games|starts|contests)\b|\bactive streak\b|\blongest active\b/i.test(t);
  const race = /\bonly\b[^.;]{0,80}\bmore\b[^.;]{0,60}\bthan\b|\bsecond only to\b|\bbehind only\b|\b(?:owns|has|holds) the most\b[^.;]{0,40}\b(?:since|in the NBA)\b/i.test(t);
  const f = {
    club: club != null ? 1 : 0,
    clubSmall: club != null && club <= 3 ? 1 : 0,
    league: league ? 1 : 0,
    history: history ? 1 : 0,
    franchise: franchise || teamOnly ? 1 : 0,
    season: season ? 1 : 0,
    rank1: rk && rk.rank === 1 ? 1 : 0,
    rankTop3: rk && rk.rank >= 2 && rk.rank <= 3 ? 1 : 0,
    rankTop10: rk && rk.rank >= 4 && rk.rank <= 10 ? 1 : 0,
    rankDeep: rk && rk.rank > 10 ? 1 : 0,
    streak: streak ? 1 : 0,
    race: race ? 1 : 0,
    matchup: meta.matchup ? 1 : 0,
    perGame: /\bper game\b|\baverag\w*\b|\bppg\b|\ba game\b/i.test(t) ? 1 : 0,
    combo: th.length >= 3 ? 1 : 0,
    singleGame: /\bon (?:\d{1,2}\/\d{1,2}|(?:Oct|Nov|Dec|Jan|Feb|Mar|Apr)\.? \d)|\bin a (?:game|half|quarter)\b|\bseason[- ]opener\b|\bdebut\b|\bfirst game with\b/i.test(t) ? 1 : 0,
    slice: /\brookies?\b|\bunder the age of\b|\baged \d+ or younger\b|\bto start (?:his|their) career\b|\bover (?:his|the) first \d+ (?:career )?games\b|\bthrough \w+ career seasons\b|\b(?:second|third|fourth)-years?\b|\b(?:second|third)-year players?\b/i.test(t) ? 1 : 0,
    since1973: /\bsince (?:at least )?(?:19[789]\d|20[01]\d)(?:-\d\d)?\b|\bbegan being tracked\b|\bofficially (?:began|tracked)\b/i.test(t) ? 1 : 0,
    vague: /\bamong the (?:leaders|best)\b|\bone of the top\b|\bamong the top\b/i.test(t) ? 1 : 0,
    bio: /\bselected to\b|\bnamed (?:to|the)\b|\broster\b|\bAll-Star Weekend\b|\bdraft\b|\bovert?all (?:pick|selection)\b/i.test(t) ? 1 : 0,
    team: meta.team ? 1 : 0,
    player: meta.player ? 1 : 0,
    forward: meta.kind === "pass" || meta.kind === "next" ? 1 : 0,
    live: meta.live ? 1 : 0,
    long: Math.min(1.5, t.length / 250),
    // 0.49, from the user's review of 11/13: closed past one-offs score low, rarity over a long span scores high.
    opener: /\bseason[- ]opener\b|\bopening night\b|\bin (?:his|their|the) opener\b|\b(?:NBA|career) debut\b|\b(?:first|opening) (?:two|three|four|five|six|\d) (?:career )?games\b|\beach of the first\b/i.test(t) ? 1 : 0,
    pastPass: /\b(?:passed|surpassed|moved past|eclipsed|overtook)\b[^.]{0,80}\bon (?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d|\d{1,2}\/\d)/i.test(t) ? 1 : 0,
    oneOff: /\btraveled to\b|\bfor the first time in (?:team|franchise) history to (?:face|play|visit|travel)\b|\b\d{1,3}(?:st|nd|rd|th) season in (?:franchise|team) history\b/i.test(t) ? 1 : 0,
    // 0.62, from the user's picks in the Rockets' and Blazers' notes (11/13): a stretch against the season, and a record when.
    stretch: /\b(?:past|last) (?:\d{1,2}|two|three|four|five|six) (?:games|GP|contests)\b|\bsince entering\b|\b\d{1,2} (?:straight|consecutive) games\b|\bin each of the (?:past|last)\b/i.test(t) ? 1 : 0,
    whenRecord: /\b\d{1,3}-\d{1,3} when\b|\bwhen (?:he|they|having|scoring|holding)\b[^.;]{0,50}\b\d{1,3}-\d{1,3}\b/i.test(t) ? 1 : 0,
    longSpan: (() => { const m = t.match(/\bsince\s+(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+)?((?:19|20)\d\d)/i); return m && new Date().getUTCFullYear() - Number(m[1]) >= 10 ? 1 : 0; })(),
  };
  return f;
}

export const FEATURES = Object.keys(features("x"));

/** The scorer: each signal's weight added up and squeezed to 0-1. The weights are set by hand (tools/notes-scorer-weights.js);
 *  nothing is fitted to picks or votes (0.262.0). */
export function score(f, model) {
  const w = model?.weights || {};
  let z = model?.bias ?? 0;
  for (const k of FEATURES) z += (w[k] || 0) * (f[k] || 0);
  return 1 / (1 + Math.exp(-z));
}

const ENTERING = /\b(?:enter(?:ed|ing|s)?|came into|coming into|heading into)\s+(?:the\s+)?(?:20\d\d-\d\d(?:\s+(?:season|campaign))?|this (?:season|year|campaign)|the season)\b/gi;
const lastName = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop();
/** True when the rank in the line is said of another named person: it sits in its own clause (after a dash or a
 *  semicolon), that clause names someone, and it doesn't name the line's player. */
/**
 * 0.338.0 (the 12/15/26 review, findings 4 and 10: "is 32 points away from tying Hakeem Olajuwon (26,946) for 15th-most points
 * in NBA history" tagged "T-15th all-time"; "He trails Bobby Jones (660) for seventh-most steals" tagged "7th in team history"):
 * a place he is chasing is not his. The place read from the sentence with the chase taken out, or null.
 */
// 0.352.0 (the 12/14 review, call 9: "Kevin Durant needs 510 points to pass Kobe Bryant for 4th on the all-time scoring list"
// tagged "4th all-time"; he is 5th): "needs N to pass X for Nth" and "N from passing X for Nth" are chases too
const CHASE = /\b(?:away from|shy of|short of|from)\s+(?:tying|passing|surpassing|catching|overtaking|moving (?:past|into))\b[^.;]*|\btrail(?:s|ing)?\s[^.;]*?\bfor\b[^.;]*|\bneeds?\s[^.;]{0,60}?\bto (?:pass|tie|catch|surpass|overtake|move (?:past|into))\b[^.;]*/gi;
function ownRank(t) {
  const r = rankOf(t);
  if (!r) return r;
  // 0.340.0 (the 12/15/26 review, finding 10: "The Trail Blazers' 141.8 clutch offensive rating leads the NBA and 98.5 clutch
  // defensive rating is ninth in the league", tagged "9th in NBA"): with two places in a sentence, the tag takes the better
  // 0.370.163 (the 12/30 home page review, finding 9: "Ranks fourth in the NBA in blocks (50), and leads the NBA in 3P% (.385) among
  // players with 50+ 3PA and 50+ blocks" tagged "Leads NBA"): a lead the same clause narrows to a group is that group's, not his place
  const lead0 = /\b(?:leads?|leading) (?:all of |the |all )?(?:NBA|league)\b/i.exec(t);
  const lead = lead0 && !/^(?:(?![.;]\s)[^;])*?\bamong (?:all )?(?:\w+ ){0,2}(?:players|teams|guards|forwards|centers|rookies|reserves|qualifiers|starters|those)\b(?:(?![.;]\s)[^;])*?\bwith\b/i.test(t.slice(lead0.index)) ? lead0 : null;
  const between = lead ? t.slice(Math.min(r.at, lead.index), Math.max(r.at, lead.index)) : "";
  if (r.rank > 1 && lead && !/\b(?:trails?|behind|one of|among)\b[^.;]{0,30}$/i.test(t.slice(0, lead.index)) && !/[.;](?=\s|$)|\b(?!NBA\b)[A-Z][a-z]+/.test(between.replace(/^\S+\s*/, ""))) return { rank: 1, tie: false, at: lead.index, lead: true };   // the same owner: no name between the two places
  for (const m of t.matchAll(CHASE)) if (r.at >= m.index && r.at < m.index + m[0].length) return rankOf(t.replace(CHASE, (x) => " ".repeat(x.length)));
  return r;
}
function othersRank(t, rk, player) {
  if (!rk || rk.at == null || typeof player !== "string" || !player) return false;
  const before = t.slice(0, rk.at), cut = Math.max(before.lastIndexOf("—"), before.lastIndexOf("–"), before.lastIndexOf(";"));
  if (cut < 0) return false;
  const clause = before.slice(cut + 1).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b[A-Z][\w'’.-]+ [A-Z][\w'’-]+/.test(clause) && !clause.includes(lastName(player));
}

/** The text without a sentence whose "only" belongs to another named person: the sentence opens with a full name that
 *  isn't the line's player (and doesn't name him), and it isn't the line's first sentence. */
function withoutOthersOnly(t, player) {
  if (typeof player !== "string" || !player) return t;
  const mine = lastName(player), flat = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const parts = t.split(/(?<=[.!?])\s+(?=[A-Z])/);
  if (parts.length < 2) return t;
  return parts.filter((p, i) => !(i > 0 && /^[A-Z][\w'’.-]+ [A-Z][\w'’-]+(?: (?:Jr\.?|Sr\.?|II|III|IV))? (?:is|was|remains|are|were) (?:still )?the only\b/.test(flat(p)) && !flat(p).includes(mine))).join(" ");
}
// 0.163.0 (the user, 11/25: "an NBA record comes before a franchise record"): the best mark in NBA history, said outright
const NBA_BEST = /(?<!one of )(?<!among )\bthe (?:most|highest|best|longest|fewest|lowest|youngest|oldest|fastest|largest)\b(?:(?!\b(?:franchise|team|club)\b)[^.;,]){0,80}\bin (?:NBA|league) history\b|\b(?:holds|owns|set|sets|broke|breaks) (?:the|an) (?:NBA|league)(?: all-time)? record\b/i;

/** Type, tag and a one-line why, for the page, the storylines and the digest. */
const STRETCH_RE = /\bsince (?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b(?!,? (?:19|20)\d\d)|\bsince \d{1,2}\/\d{1,2}\b(?!\/)|\bin that span\b|\bover that (?:span|stretch)\b|\b(?:over|in|during|across) (?:the|its|their|his|her) (?:last|past|previous) (?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|\d{1,2}-game) (?:games|contests|outings)\b/i;
export function describe(text, meta = {}) {
  const t = plain(text);
  const f = features(t, meta);
  // 0.163.0: an "only" said of someone else isn't this line's ("…Gobert became the 17th NBA player to register at least
  // 500 blocks with 2 different teams. Manute Bol is the only player to accomplish the feat with three teams." was "Only one")
  const club = clubOf(withoutOthersOnly(t, meta.player)), th = thresholds(t);
  // 0.159.0: a rank said of someone else isn't this line's ("Holiday is the second current Trail Blazer to crack the NBA's
  // all-time scoring top 100—Damian Lillard currently ranks 37th on the list" was tagged "37th all-time").
  const rk = othersRank(t, ownRank(t), meta.player) ? null : ownRank(t);
  const rkSent = rk && rk.at != null ? sentAt(t, rk.at) : t;
  // 0.159.0: "Entered 2026-27 as the only player…" is about before this season, not about it (it was "Only one this season").
  const seasonNow = f.season && THIS_SEASON_RE.test(t.replace(ENTERING, " "));
  // 0.159.0: first place shared is a tie ("tied with Boston for the most games in the NBA" was "Leads NBA").
  // 0.333.6 (the 12/14/26 review, finding 6: the Knicks' "tying for the most 20+ assist games in the NBA" was "Leads NBA")
  const tie1 = /\b(?:tied|tying|ties) (?:with [^.;,]{1,40} )?for (?:the )?(?:first|most|(?:league|NBA) lead|lead)\b|\bT-(?:1st|first)\b/i.test(t);
  const sinceYr = (t.match(/\bsince (?:the )?((?:19|20)\d\d(?:-\d\d)?)\b/i) || [])[1] || null;
  const streakN = t.match(/\b(\d{2,}) (?:consecutive|straight) (?:games|starts|contests)\b/i);
  // 0.238.0: "for seventh on the franchise's all-time ledger" (the 76ers' notes, 12/4, tagged "7th all-time") is the team's list
  // 0.340.0 (the 12/15/26 review, finding 10: "Denver is 16-2 all-time when Murray tallied that many threes or more", tagged "NBA
  // history"): a team's record when one of its players does something is the team's own book
  const teamScope = /\b(?:is|are|went|improved to|moved to|fell to) (?:now )?\d{1,3}-\d{1,3} all-time when\b/i.test(t) || /\b(?:franchise|team|club) (?:history|annals)\b|\b(?:franchise|team|club)['’]s (?:all-time|career)\b|\b[A-Z][a-z]+['’]s? (?:all-time|career|franchise)\b|\bby any [A-Z][a-z]+s? player\b/.test(t)
    || (/\b(?:the )?only (?!NBA\b)(?:[A-Z][a-z]+s|76ers)\b(?! in NBA history)|\b\d{1,2}(?:st|nd|rd|th) [A-Z][a-z]+ ever\b|\bone of \w+ (?!NBA\b|All\b)[A-Z][a-z]+ (?:rookies|players|guards|forwards|centers|reserves)\b|\bone of \w+ (?!NBA\b|All\b)(?:[A-Z][a-z]+s|76ers)\b(?! in NBA history)/.test(t) && !/\bin (?:NBA|league) history\b/i.test(t)); // "the only Raptors to…" (0.69), "one of three Maverick rookies" (0.71)
  // 0.370.163 (the 12/30 home page review, finding 9: "…second most in the NBA, and their 70.2 assist percentage is the team's highest
  // since the franchise moved to Detroit" tagged "2nd all-time"): a "since" the team's own move or arrival opens is not a league span
  const leagueSince = /\bsince\b(?! the (?:franchise|team|club) (?:moved|relocated|arrived|came)\b)/i.test(t);
  const scope = teamScope ? "franchise" : f.league ? (f.history || leagueSince && !f.season ? "nba-history" : "nba") : f.franchise ? "franchise" : null;
  let type = "other", tag = "Notes", why = "";
  // 0.170.0: a run measured against the whole league that names tonight's opponent only as its latest game ("In defeating
  // Memphis 104-95 on Nov. 21, the Wolves have now won 34 consecutive games when holding opponents to 105 points or fewer,
  // the longest active streak in the NBA", tagged "Series") is a streak; one counted against the opponent stays a series note.
  const leagueRun = f.streak && /\b(?:(?:second-|third-)?longest|only) active\b[^.;]{0,50}\bin the (?:NBA|league)\b|\bactive (?:such )?streak in the (?:NBA|league)\b/i.test(t)
    && !/\b(?:straight|consecutive)\b[^.;]{0,40}\b(?:against|vs\.?|versus|over) (?:the )?[A-Z]|\bmeetings?\b|\bseries\b/.test(t);
  // 0.370.134 (the 12/25/26 review, finding 10: "seven 10-point deficit comeback wins are tied for the third most in the NBA this
  // season" tagged "Series"): a place in the league with no opponent in the sentence is a place in the league
  const leaguePlace = !!rk && /\bin the (?:NBA|league)(?: this season)?\b/i.test(t) && !/\b(?:series|meetings?|matchups?|head-to-head|against|vs\.?|versus|all-time|over the)\b/i.test(t);
  if (f.matchup && !leagueRun && !leaguePlace) { type = "matchup"; tag = /\ball-time against\b[^.]*\bas a head coach\b/.test(t) ? "Coach vs. opponent" : "Series"; why = "The history with tonight's opponent."; }
  else if (f.race) { type = "race"; tag = rk && rk.rank > 1 && f.history && !sinceYr ? `${rk.tie ? "T-" : ""}${ordinal(rk.rank)} all-time` : "Race"; why = "A race on a leaderboard: both sides can move."; }   // 0.159.0: its place, when it says one
  else if (f.streak && !ABSENCE.test(t) && !closedSpan(t) && !/\bfrom (?:\w+\.? \d{1,2}|\d{1,2}\/\d{1,2})[^.]{0,30}\b(?:to|through|until) (?:\w+\.? \d{1,2},? (?:19|20)\d\d|\d{1,2}\/\d{1,2}\/\d{2,4})|\b(?:snapped|ended|came to an end)\b/i.test(t)) { type = "streak"; tag = streakN ? `Active streak · ${Number(streakN[1])}` : "Active streak"; why = "A live streak: it grows if he plays tonight."; }
  else if (club != null) {
    type = "club";
    // 0.159.0: "one of 23 players in the NBA … since the 2021-22 campaign" is since 2021-22, not "in NBA history"
    // 0.227.0 (the 12/3 review): "one of three Wizards under the age of 23 … since 1973-74" was "1 of 3 in NBA history": a
    // team's own span since a year is "on the team since" that year, not its history or the league's
    // 0.370.13 (the home page review of 12/17, finding 12: "one of seven teams in the West to force that many turnovers …"
    // was tagged "1 of 7 this season"): a club the sentence counts within one conference says so
    const conf = /\bone of \w+ (?:[\w-]+ ){0,2}(?:players|teams|guards|forwards|centers|rookies|duos|trios|franchises) in the (West|East)(?:ern Conference)?\b/i.exec(t) || /\bthe only (?:[\w-]+ ){0,2}(?:player|team|rookie|duo|trio|franchise) in the (West|East)(?:ern Conference)?\b/i.exec(t);
    // 0.370.76: "one of two players in NBA history to record 350+ PTS … He has made 64 3-pointers this season" (Brooklyn, 12/21) is
    // a club of NBA history whatever the next sentence says of this season
    const clubHistory = scope !== "franchise" && /\b(?:one of (?:only |just )?\w+|only) (?:[\w'-]+ ){1,3}in (?:NBA|league) history\b/i.test(t);
    const where = clubHistory ? " in NBA history" : conf ? ` in the ${conf[1][0].toUpperCase()}${conf[1].slice(1).toLowerCase()}` : scope === "franchise" ? (sinceYr ? ` on the team since ${sinceYr}` : " in team history") : seasonNow ? " this season" : sinceYr && !/\bin (?:NBA|league) history\b/i.test(t) ? ` since ${sinceYr}` : f.history ? " in NBA history" : scope === "nba-history" ? " in NBA history" : "";
    tag = club === 1 ? `Only one${where}` : `1 of ${club}${where}`;
    why = seasonNow && !clubHistory ? "Rare company this season, and every game moves the averages." : scope === "franchise" ? "A first for the franchise." : "Rare company in league history.";
  } else if (rk && scope === "franchise") {
    type = "franchise"; tag = `${rk.tie ? "T-" : ""}${ordinal(rk.rank)} ${sinceYr ? `on the team since ${sinceYr}` : "in team history"}`; why = "Team history.";   // 0.227.0: "since 1973-74" is the span said
  } else if (rk && scope !== "franchise" && (f.league || f.season)) {
    type = "rank";
    // 0.163.0: "leads the NBA in free throw percentage (.854) and is on pace to record the best … in NBA history" is a
    // lead held now ("Most in NBA" read as a count, and as history)
    const leadsNow = /\blead(?:s|ing)? (?:all )?(?:the )?(?:NBA|league)\b/i.test(t) && !sinceYr;
    tag = rk.rank === 1 ? (tie1 && !rk.lead ? "T-1st in NBA" : f.season || !f.history || leadsNow ? "Leads NBA" : "Most in NBA") : `${rk.tie ? "T-" : ""}${ordinal(rk.rank)} in NBA`;   // 0.340.0: a lead said outright is no tie
    // 0.159.0: "since the 2022-23 season" is a span too ("51 in that time, which ranks second in the NBA" was "2nd all-time")
    if ((f.history || /\bsince\b(?! the (?:franchise|team|club) (?:moved|relocated|arrived|came)\b)/i.test(rkSent)) && !(rk.rank === 1 && leadsNow && !tie1)) tag = rk.rank === 1 ? `Most since ${(t.match(/since (?:entering the league in |the )?((?:19|20)\d\d(?:-\d\d)?)/i) || [])[1] || "…"}`.replace(" since …", " in NBA") : `${rk.tie ? "T-" : ""}${ordinal(rk.rank)} ${sinceYr ? `since ${sinceYr}` : "all-time"}`;
    why = rk.rank === 1 ? "Best in the league right now." : rk.rank <= 3 ? "Top three in the league right now." : "Where he stands in the league.";
  } else if (scope !== "franchise" && (f.history || scope === "nba-history")) {
    const since = t.match(/\bsince (?:the )?((?:19|20)\d\d(?:-\d\d)?)\b/i);
    type = "alltime"; tag = rk ? `${rk.tie ? "T-" : ""}${ordinal(rk.rank)} ${since ? `since ${since[1]}` : "all-time"}` : since ? `Since ${since[1]}` : "NBA history"; why = "All-time company.";
  } else if (f.franchise || scope === "franchise") { type = "franchise"; tag = "Team history"; why = "Team history."; }   // 0.340.0: a team's own book said without the word "franchise"
  { const nb = NBA_BEST.exec(t);   // 0.163.0: before a franchise rank, and before a lower rank said after it
    if (nb && (type === "franchise" || (type === "rank" && rk && rk.rank > 1 && rk.at > nb.index))) {
      type = "alltime"; tag = /\b(?:tied|ties|tying|matched|matching|equal(?:l?ed|s))\b[^.;,]{0,25}$/i.test(t.slice(0, nb.index)) ? "Ties NBA record" : "NBA record"; why = "The best mark in league history."; } }
  // A ranking within a subset says so ("Amongst all NBA centers, Sharpe ranks fifth…" is "5th among centers", 0.65).
  // 0.203.0 (the user, 11/30, of "Is first among all NBA third-years with 17.9 points per game", tagged "Leads NBA":
  // "misinterpretation. he doesn't lead the NBA"): third-years and the like are a subset too
  const subset = t.match(/\bamong(?:st)? (?:all )?(?:NBA |qualified )?(centers|rookies|guards|forwards|reserves|bench players|point guards|power forwards|sophomores|teenagers|(?:first|second|third|fourth|fifth)-year(?: players)?s?|(?:first|second|third|fourth|fifth)-years)\b/i);
  if (subset && rk && rk.rank === 1 && /^(?:Leads NBA|Most in NBA)$/.test(tag)) tag = `Leads ${subset[1].toLowerCase()}`;
  if (subset && rk && / in (?:NBA|team history)$| all-time$/.test(tag)) tag = tag.replace(/ in NBA$| in team history$| all-time$/, (m) => ` among ${subset[1].toLowerCase().replace(/([^s])$/, "$1s")}${/team/.test(m) ? " (team)" : ""}`);
  // 0.158.0: a rank in a conference isn't a rank in the NBA ("Maxey ranks tied for second most 20-point games in the Eastern
  // Conference and tied for fourth most in the league" was tagged "T-2nd in NBA")
  { const conf = t.match(/\bin the (Eastern|Western) Conference\b/i), lg = t.search(/\bin the (?:NBA|league)\b/i);
    if (conf && / in NBA$/.test(tag) && (lg < 0 || conf.index < lg)) tag = tag.replace(/ in NBA$/, ` in the ${conf[1][0].toUpperCase()}${conf[1].slice(1, -3).toLowerCase()}`); }
  // 0.363.0 (the 12/16 home page review, finding 13: nine tags that said more than their sentence). THE RULE: a tag claims no
  // more than the words do. Each guard below is one way a tag overreached, by the review's own line.
  {
    const ordWord = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
    const place = rk ? `${rk.tie ? "T-" : ""}${ordinal(rk.rank)}` : null, near = rk && rk.at != null ? t.slice(rk.at, rk.at + 90) : "";
    // (a) "the third reserve center in Bulls history to …" is his place among those who did it, not a club of the names
    //     listed after it (it was "1 of 2 in team history")
    const nth = t.match(/\b(?:the |just the |only the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,2}(?:st|nd|rd|th)) (?:[\w'’-]+ ){0,5}?in (NBA|league|franchise|team|club|[A-Z][a-z]+s?|76ers) history to\b/);
    if (nth && type === "club") { const n = ordWord[nth[1].toLowerCase()] || parseInt(nth[1], 10), nba = /^(?:NBA|league)$/i.test(nth[2]);
      if (n > 1) { type = nba ? "alltime" : "franchise"; tag = `${ordinal(n)} ${nba ? "in NBA history" : "in team history"}`; why = nba ? "All-time company." : "Team history."; } }
    // (b) a place "on the team" is among his teammates now ("ranks second on the team in on/off point differential" was
    //     "2nd in team history")
    if (place && type === "franchise" && /^\S+(?: \S+){0,3} on the (?:team|roster|club|squad)\b/i.test(near.replace(/^(?:tied for |tying for )?/i, "")) && !/\b(?:history|all-time|ever)\b/i.test(near)) { tag = `${place} on the team`; why = "Where he stands on his team."; }
    // (c) a place "among all players this season" said before a franchise's own list belongs to the league
    //     ("the fourth-most among all players this season and the second most … among any rookie" was "4th in team history")
    else if (place && type === "franchise" && /\bamong all (?:NBA )?players\b/i.test(near) && !/\b(?:franchise|team|club) (?:history|annals)\b/i.test(near)) { type = "rank"; tag = rk.rank === 1 ? "Leads NBA" : `${place} in NBA`; why = "Where he stands in the league."; }
    // (d) a place among players of a height or an age is among them ("third in the NBA in blocks per game among players
    //     under 6'10\"" was "3rd in NBA"; "among players 6'10\" or taller" was "Most in NBA")
    const sized = t.match(/\bamong (?:all )?(?:NBA )?players ((?:listed at |standing )?(?:under |over |shorter than |taller than )?(?:\d['’-]\d{1,2}|\d-foot-\d{1,2})["”]?(?: or (?:taller|shorter))?|(?:under|over) (?:the age of )?\d{2}|age \d{2} or (?:younger|older)|\d{2} or (?:younger|older))/i);
    if (sized && place && /(?: in NBA| all-time)$|^(?:Leads|Most in) NBA$|^T-1st in NBA$/.test(tag)) tag = `${rk.rank === 1 ? "1st" : place} among players ${sized[1].replace(/[’]/g, "'").replace(/[”]/g, '"')}`;
    // (e) a place measured against a named group of teams is among them ("ranks first in wins per season … compared to the
    //     other 17 expansion or relocation teams" was "Leads NBA")
    const group = t.match(/\b(?:compared to|among) the (?:other )?(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) ((?:[a-z]+(?: or | and )?){1,3} teams)\b/);
    if (group && place && !/^(?:NBA|league) teams$/i.test(group[1]) && /(?: in NBA)$|^(?:Leads|Most in) NBA$|^T-1st in NBA$/.test(tag)) tag = `${rk.rank === 1 ? "1st" : place} among ${group[1]}`;
    // (f) a place over a stretch of the season is not the season's or history's ("making 15.4 3-pointers per game since Nov.
    //     25, which ranks fourth in the NBA" was "4th all-time"; "in the last eight games … leads the NBA … in that span"
    //     was "Leads NBA")
    const stretch = STRETCH_RE.test(t);
    // 0.370.142 (the 12/21, 12/23 reviews: "15.5 turnovers … in the last 11 contests, down from 17.1 per game on the season, third-most in the
    // league"): a place that follows the season's own number is the season's
    const seasonPlace = /\b(?:on|for|over) the season,? (?:which (?:is|ranks) )?(?:tied for )?(?:the )?(?:\w+-)?(?:most|fewest|highest|lowest|best|worst)\b/i.test(t);
    // 0.370.163 (the 12/30 home page review, finding 9: "Ranks third in the NBA in 3FG% (.461). Since Nov. 13, ranks tied for second …"
    // tagged "T-3rd in NBA over a stretch"): the stretch is read in the sentence the place is in
    if (stretch && rkSent !== t && !STRETCH_RE.test(rkSent)) { /* the stretch is another sentence's */ } else
    if (stretch && place && type === "rank" && !sinceYr && !seasonPlace) { const base = rk.rank === 1 ? (tie1 && !rk.lead ? "T-1st in NBA" : "Leads NBA") : `${place} in NBA`; if (/ all-time$| in NBA$|^(?:Leads|Most in) NBA$|^Most since /.test(tag)) tag = `${base} over a stretch`; }
    // 0.370.133 (the 12/26/26 review, finding 11): a pass told in steps ("Passed Dennis Scott (970) for 10th … and Shaquille O'Neal
    // (1,053) for ninth") is at its last one; a place among those "since he entered the NBA" or among "active Clippers" is not
    // the league's or history's; "lead all NBA guards and wings" is a lead among them; a club "since 2016-17" is of that span
    if (place && /^\s*passed\b/i.test(t) && /^(?:T-)?\d+\w\w in team history$/.test(tag)) { const steps = [...t.matchAll(/\bfor (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d{1,3}(?:st|nd|rd|th))\b/gi)].map((x) => ordWord[x[1].toLowerCase()] || parseInt(x[1], 10)); if (steps.length > 1) tag = `${ordinal(Math.min(...steps))} in team history`; }
    if (place && /\bsince (?:he|his|entering|joining)\b(?: (?:entered|joined|entry))?/i.test(near) && / all-time$| in NBA$/.test(tag)) tag = `${place} in NBA since his debut`;
    { const act = near.match(/\bamong active ([A-Z][a-z]+s|76ers)\b/); if (act && place && / in NBA$/.test(tag)) { tag = `${place} among active ${act[1]}`; why = "Where he stands on his team."; } }
    { const ld = t.match(/\bleads? all (?:NBA )?((?:guards|forwards|wings|centers|bigs)(?: and (?:guards|forwards|wings|centers|bigs))?)\b/i); if (ld && /^Leads NBA$/.test(tag)) tag = `Leads ${ld[1].toLowerCase()}`; }
    if (type === "club" && / this season$/.test(tag) && /\bsince ((?:19|20)\d\d-\d\d) through this season\b/.test(t)) tag = tag.replace(/ this season$/, ` since ${t.match(/\bsince ((?:19|20)\d\d-\d\d) through/)[1]}`);
    // 0.370.135 (the 12/8, 12/12, 12/18 and 12/21 reviews): a place he is chasing is not his ("6 3-pointers away from passing J.R. Smith
    // (1,930) for 25th" tagged "25th all-time"); "if the season were to end now" and "through 23 career games" say so; a club or a
    // place over a stretch ("over that time", "since Thanksgiving") is not history's; "in the East" is not the NBA
    if (rk && place && /(?: all-time| in NBA| in team history)$/.test(tag) && /\b(?:away|shy|short)\b[^.;]*\b(?:passing|surpassing|tying|matching)\b[^.;]*$|\bnearing (?:the )?$/i.test(t.slice(0, rk.at).replace(/\b([A-Z])\./g, "$1"))) { tag = `Chasing ${tag}`; why = "The place he would take."; }
    if (place && / all-time$/.test(tag) && /\bif the season (?:were to end|ended)\b/i.test(t)) tag = `${place} all-time if it held`;
    { const thru = t.match(/\bthrough (?:his first )?(\d{1,3}) career games\b/i); if (thru && place && / all-time$/.test(tag)) tag = `${place} all-time through ${thru[1]} games`; }
    if (type === "club" && / in NBA history$/.test(tag) && /\bover (?:that|this) (?:time|span|stretch)\b|\b(?:over|in) (?:his|her|their|the) (?:last|past) \w+ games\b/i.test(t) && !/\b(?:NBA|league) history\b/i.test(t)) tag = tag.replace(/ in NBA history$/, " over a stretch");
    if (place && / all-time$/.test(tag) && !sinceYr && /\bsince (?:Thanksgiving|Christmas|the (?:All-Star )?break)\b/i.test(t)) tag = `${place} in NBA over a stretch`;
    // 0.370.140: not the second place in "4th in the NBA in assists per game (1st in the East)" (0.370.135 had made it "4th in the East")
    { const side = near.match(/\bin the (East|West)\b(?!ern)/); if (side && place && / in NBA$/.test(tag) && !/\bin the (?:NBA|league)\b|\(/i.test(near.slice(0, side.index))) tag = `${place} in the ${side[1]}`; }
    // 0.370.140 (the 12/8 and 12/14 reviews): "one of only two players in the league over that time averaging …" over his last ten games is
    // not history; "the only Lakers with … in a game this season" is this season's; "one of four players in NBA history" is the NBA's
    if (/^NBA history$/.test(tag) && stretch && !/\b(?:NBA|league) history\b|\ball-time\b/i.test(t)) { const c = t.match(/\bone of (?:only |just )?(\w+) players in the (?:NBA|league) over (?:that|this) (?:time|span|stretch)\b/i); tag = c ? `1 of ${({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 })[c[1].toLowerCase()] ?? c[1]} over a stretch` : "Over a stretch"; }
    if (type === "club" && / in team history$/.test(tag) && /\bin a game this season\b/i.test(t) && !/\bhistory\b/i.test(t)) tag = tag.replace(/ in team history$/, " on the team this season");
    if (type === "club" && / in team history$/.test(tag) && /\bis one of (?:only |just )?\w+ players in (?:NBA|league) history\b/i.test(t)) tag = tag.replace(/ in team history$/, " in NBA history");
    // 0.370.134 (the 12/25/26 review, finding 10: "the third-most such games in a single-season of his career" tagged "3rd in NBA")
    if (place && /\b(?:season of his career|of his career|in his career)\b/i.test(near) && !/\bin the (?:NBA|league)\b/i.test(near) && / in NBA$| all-time$|^(?:Leads|Most in) NBA$/.test(tag)) { tag = `${place} of his career`; why = "Against his own seasons."; }
    // (g) what he would become is not what he is ("He would become the only player in franchise history to …" was "Only one
    //     in team history")
    if (type === "club" && /\b(?:would|could|can|will|may|might) (?:become|join|be)\b|\b(?:away|shy|short) (?:from|of) (?:becoming|joining)\b|\bhas a chance to (?:become|join)\b/i.test(t) && !/^Would be /.test(tag)) tag = `Would be ${tag[0].toLowerCase()}${tag.slice(1)}`;
  }
  return { type, tag, why, rank: rk?.rank ?? null, tie: rk?.tie ?? false, of: club, thresholds: th, streak: streakN ? Number(streakN[1]) : null, features: f };
}

/**
 * Ranked tables on the notes' pages: [{ page, title, scope, rows: [{ rank, tie, name, team, value, text }] }].
 * Infographic pages print "<TITLE> RANK <COLUMNS> 1 TRAE YOUNG WAS 100 2 DAVION MITCHELL MIA 93 …"; extra columns
 * ("SEASON(S) 2020-21", "DATE OPP. 10/21/26 VS. MIL") are allowed. A row is a rank, a name in capitals, then cells;
 * its value is its last number. The table ends at prose (a lower-case word) or at the next table's title.
 */
const TRI = new Set(["ATL","BOS","BKN","CHA","CHI","CLE","DAL","DEN","DET","GSW","HOU","IND","LAC","LAL","MEM","MIA","MIL","MIN","NOP","NYK","OKC","ORL","PHI","PHX","POR","SAC","SAS","TOR","UTA","WAS","GS","NO","NY","SA","UTAH","WSH","PHO","BRK","NOJ","SEA","NJN","VAN","CHH","NOH","NOK","KCK","BUF","SDC"]);
const isNum = (w) => /^(?:\d[\d,]*(?:\.\d+)?|\.\d+)%?$/.test(w);
const isRank = (w) => /^(?:T-)?\d{1,2}$/.test(w);
const isCapsWord = (w) => /^[A-Z][A-Z.'’\-]*,?$/.test(w) && /[A-Z]{2}|^(?:[A-Z]\.)+,?$/.test(w);
export function readTables(doc) {
  const out = [];
  for (const b of blocks(doc)) {
    const txt = plain(b.text).replace(/\s+/g, " ");
    const hre = /\b(?:RANK|RK\.?)\s+(?:PLAYER|TEAM|NAME)\b/g;
    let h;
    while ((h = hre.exec(txt))) {
      // Title: the run of capitals (and digits, %, punctuation) just before RANK.
      const before = txt.slice(Math.max(0, h.index - 200), h.index).trim().split(" ");
      const tt = [];
      for (let i = before.length - 1; i >= 0 && tt.length < 16; i--) { if (/[a-z]/.test(before[i])) break; tt.unshift(before[i]); }
      // The tail of the table before ("39 2 DENVER 42 3 LA CLIPPERS 44 TEAM, MOST POINTS…"): cut after its last number.
      if (tt.some((w, k) => k > 0 && isNum(tt[k - 1]) && isRank(w) && isCapsWord(tt[k + 1] || ""))) { let k = tt.length - 1; while (k >= 0 && !isNum(tt[k])) k--; tt.splice(0, k + 1); }
      while (tt.length && (/\.$/.test(tt[0]) && tt.length > 2 || /^@/.test(tt[0]))) tt.shift(); // "NBA." / "2024-25." ending the line before
      const title = tt.join(" ").replace(/^[,.\s]+/, "").trim();
      // Columns, then rows.
      const words = txt.slice(h.index + h[0].length).trim().split(" ");
      let i = 0;
      while (i < words.length && !(isRank(words[i]) && /^(?:T-)?1$/.test(words[i]) && isCapsWord(words[i + 1] || ""))) { if (/[a-z]/.test(words[i]) || i > 8) break; i++; }
      if (!/^(?:T-)?1$/.test(words[i] || "")) continue;
      const rows = [];
      let expect = 1;
      while (i < words.length && rows.length < 15) {
        const rk = words[i];
        if (!isRank(rk) || !isCapsWord(words[i + 1] || "")) break;
        const rank = Number(rk.replace("T-", ""));
        if (rank < expect - 1 || rank > expect + 3) break;
        let j = i + 1;
        const name = [];
        while (j < words.length && isCapsWord(words[j]) && !(TRI.has(words[j]) && name.length >= 1 && (name.length >= 2 || /\.$/.test(name[0]))) && name.length < 5) name.push(words[j++]);
        const cells = [];
        let endTable = false;
        while (j < words.length) {
          const w = words[j];
          if (/[a-z]/.test(w)) { endTable = true; break; }
          if (isRank(w) && isCapsWord(words[j + 1] || "") && cells.some(isNum) && Number(w.replace("T-", "")) >= rank && Number(w.replace("T-", "")) <= rank + 3) break; // next row
          // Two capital words in a row after the numbers: the next table's title.
          if (cells.some(isNum) && isCapsWord(w) && !TRI.has(w) && !/^(?:VS\.?|AT|@)$/.test(w) && isCapsWord(words[j + 1] || "") && !TRI.has(words[j + 1] || "")) { endTable = true; break; }
          cells.push(w); j++;
          if (cells.length > 8) break;
        }
        const nums = cells.filter(isNum);
        if (!name.length || !nums.length) break;
        const v = nums[nums.length - 1];
        rows.push({ rank, tie: rk.startsWith("T-"), name: name.join(" ").replace(/,$/, ""), team: cells.find((c) => TRI.has(c)) || null, value: Number(v.replace(/[,%]/g, "")), text: v });
        expect = rank + 1;
        i = j;
        if (endTable) break;
      }
      if (rows.length >= 2) out.push({ page: b.page, title, scope: /\bSINCE\b|ALL-TIME|HISTORY|CAREER/.test(title) ? "history" : /\b20\d\d-\d\d\b/.test(title) ? "season" : null, rows });
    }
  }
  return out;
}

/**
 * The race in a table for a subject (a player's or team's name): who is just above and below, and by how much.
 *   -> { rank, value, above: { name, gap }, below: { name, gap }, title } or null
 */
export function raceIn(table, names) {
  const up = (s) => plain(s).toUpperCase().replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim();
  const want = names.filter(Boolean).map(up).filter((n) => n.length >= 3);
  const i = table.rows.findIndex((r) => want.some((n) => up(r.name) === n || up(r.name).endsWith(` ${n}`) || n.endsWith(` ${up(r.name)}`)));
  if (i < 0) return null;
  const r = table.rows[i];
  const dp = Math.max(...table.rows.map((x) => (x.text.split(".")[1] || "").length));
  const gap = (a, b) => Number(Math.abs(a - b).toFixed(dp));
  const nice = (s) => (TRI.has(s) ? s : s.toLowerCase().replace(/(^|[\s'’\-.])([a-z])/g, (_, p, c) => p + c.toUpperCase()));
  return {
    rank: r.rank, value: r.value, valueText: r.text, title: table.title,
    above: i > 0 ? { name: nice(table.rows[i - 1].name), team: table.rows[i - 1].team, gap: gap(table.rows[i - 1].value, r.value), text: table.rows[i - 1].text } : null,
    below: i < table.rows.length - 1 ? { name: nice(table.rows[i + 1].name), team: table.rows[i + 1].team, gap: gap(table.rows[i + 1].value, r.value), text: table.rows[i + 1].text } : null,
  };
}

// ---------- Reading a team's lines together (0.48) ----------
const STOP = new Set("the a an of in on at to for and or with by is are has have his her their its this that as from be was were he she they it all any per game games season nba league player players team teams".split(" "));
const stem = (w) => w.replace(/(?:ies)$/, "y").replace(/(?:ing|ed|es|s)$/, "");
const SYN = [[/\bopp(?:onents?|\.)?(?=\s|$)/g, "opponent"], [/\b(?:3pt%?|3-?pt|three-point|3-point|threes|3pm|3fg%?)/g, "3p"], [/\b(?:2pt%?|two-point|twopointers?|two-pointers?|2pa)/g, "2p"],
  [/\bppg\b/g, "point"], [/\brpg\b/g, "rebound"], [/\bapg\b/g, "assist"], [/\bfgs?\b/g, "field goal"], [/\bslams?\b/g, "dunk"], [/\bba\b/g, "blocks against"]];
const bag = (t) => { let x = plain(t).toLowerCase(); for (const [re, w] of SYN) x = x.replace(re, w); return new Set(x.replace(/[^a-z0-9.%+ -]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w)).map(stem)); };
// Most of the shorter line's words are in the longer one (5+ shared): the same fact, told at two lengths.
const contained = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i >= 5 && i / Math.min(a.size, b.size) >= 0.7; };
const jaccard = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };
const sig = (th) => th.map((x) => `${x.stat}${x.min}`).sort().join(",");

/** The same fact printed twice (a player's page and an infographic page): keep the better-scored one. */
/** The longest run of characters two lines share, letters and digits only, case ignored. */
export function commonRun(a, b) {
  const A = plain(a).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), B = plain(b).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let best = 0, prev = new Uint16Array(B.length + 1);
  for (let i = 1; i <= A.length; i++) { const cur = new Uint16Array(B.length + 1); for (let j = 1; j <= B.length; j++) if (A[i - 1] === B[j - 1]) { cur[j] = prev[j - 1] + 1; if (cur[j] > best) best = cur[j]; } prev = cur; }
  return best;
}
export function dedupe(lines) {
  const out = [];
  // A box's heading put before its bullet ("Rockets Offense: …", "Rockets Defense: …") is not part of what the line says.
  const said = (l) => (l.topic && l.text.startsWith(`${l.topic}: `) ? l.text.slice(l.topic.length + 2) : l.text);
  for (const l of [...lines].sort((a, b) => (b.score || 0) - (a.score || 0))) {
    const d = l.facts || describe(l.text, l), b = bag(said(l)), who = l.player || (l.matchup ? "series" : "team");
    let kin = null, sameBest = false;
    const dup = out.find((o) => {
      // 0.158.0: the same sentence in two places with another opening, even filed under two players ("Hawkins’ effort
      // matched the most points by any Bulls reserve this season (other: …" and "His 19 points off the bench matched the
      // most points by any Bulls reserve this season (previous high: …", the second credited to Leonard Miller)
      // (and the same numbers: "…in eight-straight games from October 26 through November 10" and "…in nine-straight games
      // from October 26 through November 8" share as long a run and are two facts)
      { const A = said(l), B = said(o), na = numbersIn(A), nb = numbersIn(B), [sm, lg] = na.size <= nb.size ? [na, nb] : [nb, na];
        if (sm.size && [...sm].every((x) => lg.has(x)) && commonRun(A, B) >= 45) return true; }
      if ((o.player || (o.matchup ? "series" : "team")) !== who) return false;
      // 0.200.0 (the user, 11/30, of three Bucks lines on Kel'el Ware's career-high 30: "these are all variations of the same
      // thing"): one player's same personal best with the same number is one fact, however it is told; the telling with the
      // most numbers stays (below)
      { const sa = bests(said(l)), sb = bests(said(o)); if ([...sa].some((x) => sb.has(x))) { sameBest = true; return true; } }
      const od = o.facts, ob = bag(said(o));
      if (d.thresholds.length >= 2 && sig(d.thresholds) === sig(od.thresholds)) return true;
      if (d.streak && d.streak === od.streak) return true;
      const j = jaccard(b, ob);
      let shared = 0; for (const x of b) if (ob.has(x)) shared++;
      { const A = said(l), B = said(o), na = numbersIn(A).size, nb = numbersIn(B).size; if (na <= nb ? sameFact(A, B) : sameFact(B, A)) return true; }
      // 0.163.0: two bars are two facts ("pulled down 50+ rebounds for the sixth time this season, which ties for second
      // in the NBA" and "40+ rebounds as a team for the 13th time this season, tying for second in the NBA": the Knicks'
      // lines of 11/25 were kept apart only by the first one's tag missing its tie)
      const bars = (x) => [...plain(x).matchAll(/\b(\d+)(?:\+|-plus| or more)/g)].map((m) => m[1]).sort().join(), ba = bars(said(l)), bb = bars(said(o));
      // 0.340.0: two leads with no number in common are two stats ("lead the NBA in first-half 3-pointers (10.3 per game)" and
      // "lead the NBA in first-quarter scoring … 32.5 points per game", Brooklyn 12/10, made one once both were tagged "Leads NBA")
      const digits = (x) => new Set((plain(x).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((v) => v.replace(/,/g, "")));
      const nA = digits(said(l)), nB = digits(said(o)), oneNumber = !nA.size || !nB.size || [...nA].some((x) => nB.has(x));
      const twoBars = !!ba && !!bb && ba !== bb, alike = d.type === od.type && d.tag === od.tag && oneNumber && (j >= 0.35 || (d.rank === 1 && shared >= 4));
      if (alike && twoBars && j < 0.6) kin ??= o.text;   // kept apart from this line by its bars alone: scripts/tonight.js dates it like that line for the first days of the rule
      // 0.170.0: two career counts are two facts too ("at least one steal and one block in 107 career games, which is ranked
      // 4th in franchise history" and "three steals in 73 career games, which is ranked 4th in franchise history", New
      // Orleans: the second, read for the first time on 11/27, took the first one's place)
      const games = (x) => [...plain(x).matchAll(/\bin (\d[\d,]*) career games\b/g)].map((m) => m[1]).sort().join(), ga = games(said(l)), gb = games(said(o));
      if (ga && gb && ga !== gb) return false;
      return j >= 0.6 || (alike && !twoBars);
    });
    if (!dup) out.push({ ...l, facts: d, ...(kin ? { kin } : {}) });
    else if (sameBest && numbersIn(said(l)).size > numbersIn(said(dup)).size) out[out.indexOf(dup)] = { ...l, facts: d };
    // 0.77: the one that says more stays ("He ranks 11th in the NBA with 130 bench points" lost to "Wagner ranks 11 with
    // 130 bench points this season and is 8th in the NBA with a 58.4% FG"; the user, 11/16), whatever their scores.
    else if (numbersIn(said(l)).size > numbersIn(said(dup)).size && sameFact(said(dup), said(l))) out[out.indexOf(dup)] = { ...l, facts: d };
    // The same numbers both ways: the telling that opens with his name over one with a heading spliced on its front.
    else if (l.player && numbersIn(said(l)).size === numbersIn(said(dup)).size && sameFact(said(dup), said(l)) && opensWithName(l) && !opensWithName(dup)) out[out.indexOf(dup)] = { ...l, facts: d };
  }
  return out;
}

// "a career-high 30 points", "career-best 12 FGM", "his first career 30-point outing": the kind of best and its number
const bests = (x) => new Set([
  ...[...plain(x).toLowerCase().matchAll(/\b(career|season|franchise)[- ](?:high|best)(?:-tying)?\s+(?:of\s+)?(\d+)/g)].map((m) => `${m[1]}:${m[2]}`),
  ...[...plain(x).toLowerCase().matchAll(/\bfirst career (\d+)-point\b/g)].map((m) => `career:${m[1]}`),
]);
const opensWithName = (l) => { const t = plain(l.text), n = plain(l.player || "").split(" "); return !!l.player && (t.startsWith(n[0]) || t.startsWith(n[n.length - 1]) || (n.length > 2 && t.startsWith(n[n.length - 2]))); };
// ---------- The same fact told twice, at two lengths or in other words (0.77) ----------
const NUM_WORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
/** Every number a line states, as written or spelled ("five straight", "11th", "58.4%", "T-1st"). */
export function numbersIn(text) {
  const out = new Set();
  const t = plain(text).toLowerCase().replace(/\b(?:19|20)\d\d-\d\d\b/g, " ");
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(String(parseFloat(m[0].replace(/,/g, ""))));
  for (const m of t.matchAll(/[a-z]+/g)) if (NUM_WORD[m[0]] != null) out.add(String(NUM_WORD[m[0]]));
  return out;
}
const SAME_SYN = [[/\bconsecutive\b/g, "straight"], [/\b(?:contests|outings)\b/g, "games"], [/\bmin\./g, "minimum"], [/\b(\d+)(?:st|nd|rd|th)\b/g, "$1"], [/\b(?:owns|holds|has)\b/g, "has"], [/\b(?:franchise|team|club)[- ]record\b/g, "franchise longest"],
  [/\bestablish(?:es|ed)?\b/g, "is"], [/\b(?:which|that|also|well|now|currently)\b/g, " "]];
const sameBag = (t) => { let x = plain(t).toLowerCase(); for (const [re, w] of SAME_SYN) x = x.replace(re, w); return bag(x); };
/**
 * Is `short` the same fact as `long`, told in fewer or other words? Every number the shorter states is in the longer,
 * and most of its words are too (four or more shared, 60% of the shorter's).
 */
export function sameFact(short, long) {
  const a = numbersIn(short), b = numbersIn(long);
  if (!a.size) return false;
  for (const n of a) if (!b.has(n)) return false;
  const x = sameBag(short), y = sameBag(long);
  let shared = 0; for (const w of x) if (y.has(w)) shared++;
  return shared >= 4 && shared / Math.min(x.size, y.size) >= 0.6;
}

/** The ranked table printed with a line (same page or the next), by its subject's row and the words they share. */
export function tableFor(line, tables, subjectNames) {
  const b = bag(line.text);
  let best = null;
  for (const t of tables) {
    if (Math.abs(t.page - (line.page ?? t.page)) > 1) continue;
    const race = raceIn(t, subjectNames);
    if (!race) continue;
    const overlap = jaccard(b, bag(t.title));
    const numHit = new RegExp(`(?:^|[^\\d.,])${race.valueText.replace(/[.]/g, "\\.")}(?!\\d|,\\d)`).test(line.text) ? 0.5 : 0;
    const s = overlap + numHit;
    // The line's own rank ("sixth-most", "leads the league") must be the subject's row, or its number must be the row's value.
    const rankOk = line.facts?.rank != null ? line.facts.rank === race.rank : false;
    if (((numHit && (rankOk || overlap >= 0.1)) || (rankOk && overlap >= 0.1)) && (!best || s + (rankOk ? 0.3 : 0) > best.s)) best = { s: s + (rankOk ? 0.3 : 0), race, table: t };
  }
  return best ? { ...best.race, scope: best.table.scope } : null;
}

const fmt = (n, like = "") => (Number.isInteger(n) ? n.toLocaleString("en-US") : /^\./.test(like) ? n.toFixed(3).replace(/^0/, "") : String(n));
/** 0.370.155 (the review of 12/20, finding 9: "1 behind HOU (17.8)" printed without a decimal): a gap between two printed
 *  numbers is printed to their decimals, so a whole gap between tenths reads "1.0". Percentages written ".471" keep fmt's form. */
export const gapText = (g, ...texts) => { const d = Math.max(0, ...texts.map((t) => (/^-?[\d,]+\.(\d+)%?$/.exec(String(t ?? "").trim()) || [0, ""])[1].length)); return d && Number.isInteger(g) ? g.toFixed(d) : fmt(g, texts[0]); };
const WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", stocks: "stocks", fg3m: "threes", fgpct: "from the field", fg3pct: "from three", ftpct: "from the line" };

/**
 * "One of five players averaging 18+ points, 4+ assists…": what he needs tonight to still be averaging all of it
 * (averages print to one decimal, so 24.95 counts as 25.0). From this season's box scores.
 *   -> { games, ok: true|false, need: [{ stat, min, now, need }] }  (need 0 = safe whatever he does)
 */
/**
 * 0.315.2 (the user, 12/10, of Dallas's "He is the only player this season to average at least 25.0 points, 5.0 rebounds,
 * 5.0 assists and 2.0 steals through four NBA Cup Group Stage games. → Stays in it with 19+ points tonight.": "nba cup
 * games aren't tonight. the final is tomorrow, and we are well out of stage game").
 * Which NBA Cup games a line counts: "group" (group play), "knockout" (quarterfinals and semifinals), "cup" (every Cup game:
 * 0.333.3), or null. The rounds are separate books (his ruling of 12/5), and a line about one is about those games only.
 *
 * 0.333.3 (the 12/14/26 review, finding 9: Dallas's "He is the only player this season to average at least 30.0 points, 5.0
 * rebounds, 5.0 assists and 2.0 steals in the NBA Cup (min. 4 games played)" carried "No longer true: now 25.2 points a
 * game", his season average; in his five Cup games he averaged 30.0). THE RULE: a claim scoped to a part of the season is
 * checked on that part or not at all. "in the NBA Cup", "in NBA Cup play", "in Cup games" is the scope "cup"; a line about
 * the Cup's history or records is not (it is a list, not a stretch of games). Any other part of the season a club line
 * names (`partScope`) leaves it unchecked.
 */
export function cupScope(text) {
  const t = plain(text);
  if (/\bGroup (?:Stage|Play)\b/i.test(t) && /\bCup\b|\bIn-Season Tournament\b/i.test(t) || /\b(?:West|East) Group [A-C]\b/.test(t)) return "group";
  if (/\b(?:knockout (?:round|rounds|stage)|quarterfinals?|semifinals?)\b/i.test(t) && /\bCup\b|\bIn-Season Tournament\b/i.test(t)) return "knockout";
  if (/\b(?:in|during|through(?:out)?) (?:the )?(?:(?:19|20)\d\d )?(?:Emirates )?NBA Cup\b(?! (?:history|record|Championship|Final|title|era))|\b(?:NBA )?Cup (?:play|games|action|contests)\b/i.test(t) && !/\bCup (?:history|records?)\b/i.test(t)) return "cup";
  return null;
}
/**
 * 0.333.3: a part of the season a line's numbers are counted over, other than the Cup: a venue, a month, a result, a role,
 * a period, a stretch of games. A club line that names one is not checked against the whole season (`annotate`): nothing
 * here counts that part, and the whole season's averages are another claim. -> the words found, or null.
 */
/**
 * 0.362.0 (the 12/16 home page review, finding 5: Dejounte Murray's "One of three players across the NBA since 2016-17 through
 * this season with averages of 15+ PPG, 5+ RPG, 5+ APG and 1.5+ SPG" got "No longer true: now 10.3 points, 3.3 rebounds…", his
 * three games as a Sun): a club counted over several seasons ("since 2016-17", "over the last three seasons") is not this
 * season's club, and this season's box scores do not test it. -> the words found, or null.
 */
export function seasonsSpan(text) {
  const m = plain(text).match(/\bsince (?:the start of )?(?:the )?(?:19|20)\d\d(?:[-–]\d\d)?(?: season)?\b|\b(?:over|across|in|during) (?:the |his |her )?(?:last|past|previous) (?:\w+ )?seasons\b|\b(?:two|three|four|five|six|\d+) seasons combined\b/i);
  return m ? m[0] : null;
}
export function partScope(text) {
  const m = plain(text).match(/\b(?:at home|on the road|in road games|in home games|in wins|in losses|in (?:victories|defeats)|off the bench|as a (?:starter|reserve)|in (?:the )?(?:first|second|third|fourth|1st|2nd|3rd|4th) (?:quarters?|half|halves)|in (?:the )?clutch|in clutch time|in overtime|on the second (?:night|game) of|on zero days? rest|in (?:October|November|December|January|February|March|April)|(?:over|in|during|for|through|across) the months? of (?:October|November|December|January|February|March|April)|(?:over|in|across) (?:his|her|their|the) (?:last|past|previous|first) (?:\d+|two|three|four|five|six|seven|eight|nine|ten) (?:games|starts|contests|outings|appearances)|since (?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}|\d{1,2}\/\d{1,2})|against (?:the )?(?:Eastern|Western) Conference|(?:vs\.?|against) (?:East|West)(?:ern)? (?:Conference )?(?:teams|opponents)|in conference play|in division play)\b/i);
  return m ? m[0] : null;
}
/** The days a team plays (or played) Cup games of that kind, oldest first: its group games by the Cup's schedule
 *  (src/data/nba-cup-<season>.json `group`), and for the knockout round the round's nights the team has a game on. */
export function cupDays(cup, team, scope, box = null) {
  if (!cup || !team) return [];
  const group = (cup.group || []).filter((g) => g.away === team || g.home === team).map((g) => g.d).sort();
  if (scope === "group") return group;
  const nights = [...(cup.knockout?.quarterfinals || []), ...(cup.knockout?.semifinals || [])].sort(), played = new Set((box?.games || []).map((g) => g.d));
  const ko = nights.filter((d) => played.has(d));
  // every Cup game in the box scores. A knockout night counts once its game is in them, so on that night itself, and on
  // the Championship's (which never reaches them), such a line is left unchecked by cupNotTonight.
  return scope === "cup" ? [...group, ...ko].sort() : ko;
}
/**
 * A line about Cup games of one kind, on a night that is not one of them: null when it has no such scope or tonight is
 * such a game, else { scope, over, last }: `over` when the team has no game of that kind left (the stretch is closed, and
 * `last` is the day of its last one); not over, the stretch goes on another night, and only tonight is out of it.
 */
export function cupNotTonight(text, { cup = null, team = null, today = null, box = null } = {}) {
  const scope = cup && team && today ? cupScope(text) : null;
  if (!scope) return null;
  const days = cupDays(cup, team, scope, box);
  if (days.includes(today)) return null;
  const koLater = [...(cup.knockout?.quarterfinals || []), ...(cup.knockout?.semifinals || [])].some((d) => d > today);
  const before = days.filter((d) => d < today), later = scope === "group" ? days.some((d) => d > today) : scope === "cup" ? days.some((d) => d > today) || koLater || String(cup.knockout?.championship || "") >= today : koLater;
  return { scope, over: !later, last: before.length ? before[before.length - 1] : null };
}
/** 0.341.0: a club's numbers over a list of his games (career.js gamesOf): [{ stat, min, now, pct? }], one decimal; null when a stat can't be read. */
export function clubNow(thresholdsList, games) {
  if (!games?.length || !thresholdsList?.length) return null;
  const PCT = { fgpct: ["fgm", "fga"], fg3pct: ["fg3m", "fg3a"], ftpct: ["ftm", "fta"] }, out = [];
  for (const t of thresholdsList) {
    if (PCT[t.stat]) {
      const [mk, ak] = PCT[t.stat], made = games.reduce((a, g) => a + (g.v(mk) || 0), 0), att = games.reduce((a, g) => a + (g.v(ak) || 0), 0);
      if (!att || games.some((g) => g.v(ak) == null)) return null;
      out.push({ stat: t.stat, min: t.min, now: Math.round((1000 * made) / att) / 10, pct: true });
    } else {
      if (games.some((g) => g.v(t.stat) == null)) return null;
      out.push({ stat: t.stat, min: t.min, now: Math.round((10 * games.reduce((a, g) => a + g.v(t.stat), 0)) / games.length) / 10 });
    }
  }
  return out;
}
// ---------- "his Nth double-double of the season (Nth career)" (0.370.49) ----------
// The 12/18 review, finding 10: Minnesota's "Facing Utah on Dec. 14, McDaniels recorded 21 points … marking third double-double
// of the season (ninth career)" when the box scores make that game his 4th of the season and 14th of his career; its list of
// "wordings our checks miss": "Nth double-double of the season". Its rule (the user's 12/4 ruling 1): recount and show ours.
// Only a line that dates its game ("on Dec. 14") is checked, and only when that game was one: the count is through it.
const ORD_MORE = { eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
const ordOf = (w) => ORD_MORE[String(w).toLowerCase()] ?? ordNum(String(w));
const MON3 = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, oct: 10, nov: 11, dec: 12 };
/** -> { kind: "dd" | "td", season, career | null, md: "MM-DD" } */
export function nthDoubleClaim(text) {
  const t = plain(text);
  const m = t.match(/\b(\d{1,3}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth) (double|triple)-double of the season(?: \((\d{1,3}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth) career\))?/i);
  const d = t.match(/\bon (Jan|Feb|Mar|Apr|May|Jun|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b/i);
  if (!m || !d || /\blast season\b/i.test(t)) return null;
  const season = ordOf(m[1]), career = m[3] ? ordOf(m[3]) : null;
  if (!season) return null;
  return { kind: m[2].toLowerCase() === "double" ? "dd" : "td", season, career, md: `${String(MON3[d[1].toLowerCase()]).padStart(2, "0")}-${d[2].padStart(2, "0")}` };
}
/** Count his double-doubles (or triple-doubles) through the dated game: -> { season, career | null, d } | null */
export function nthDoubleCount(c, playerId, { box = null, cbox = null } = {}) {
  const now = gamesOf(playerId, { box }), before = cbox ? gamesOf(playerId, { cbox }) : null;
  if (!now.length) return null;
  const need = c.kind === "td" ? 3 : 2, is = (g) => ["pts", "reb", "ast", "stl", "blk"].filter((s) => (g.v(s) || 0) >= 10).length >= need;
  const game = now.find((g) => g.d.slice(5, 10) === c.md);
  if (!game || !is(game)) return null;
  const season = now.filter((g) => g.d <= game.d && is(g)).length;
  return { season, career: before ? before.filter(is).length + season : null, d: game.d };
}
export function stayInClub(thresholdsList, box, playerId) {
  if (!box || !playerId || !thresholdsList?.length) return null;
  const k0 = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  // 0.370.47: "stocks" is steals plus blocks, read through a column of its own past the box's last
  if (k0.stl != null && k0.blk != null && thresholdsList.some((t) => t.stat === "stocks")) box = { ...box, keys: [...box.keys, "stocks"], games: (box.games || []).map((g) => (g.pl?.[playerId] ? { ...g, pl: { ...g.pl, [playerId]: [...g.pl[playerId], (g.pl[playerId][k0.stl] || 0) + (g.pl[playerId][k0.blk] || 0)] } } : g)) };
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const g = (box.games || []).filter((x) => x.pl?.[playerId]?.[k.min] > 0 || (x.z || []).includes(String(playerId)));
  if (g.length < 3) return null;
  const PCT = { fgpct: ["fgm", "fga"], fg3pct: ["fg3m", "fg3a"], ftpct: ["ftm", "fta"] };
  const sum = (key) => g.reduce((a, x) => a + (x.pl[playerId]?.[k[key]] || 0), 0);
  const pct = thresholdsList.filter((t) => PCT[t.stat] && k[PCT[t.stat][0]] != null).map((t) => {
    const [mk, ak] = PCT[t.stat], made = sum(mk), att = sum(ak), now = att ? Math.round((1000 * made) / att) / 10 : 0;
    return { stat: t.stat, min: t.min, now, need: 0, pct: true };
  });
  const need = thresholdsList.filter((t) => !PCT[t.stat] && k[t.stat] != null).map((t) => {
    const tot = g.reduce((a, x) => a + x.pl[playerId][k[t.stat]], 0);
    const now = tot / g.length;
    return { stat: t.stat, min: t.min, now: Math.round(now * 10) / 10, need: Math.max(0, Math.ceil((t.min - 0.05) * (g.length + 1) - tot - 1e-9)) };
  });
  const all = [...need, ...pct];
  return { games: g.length, ok: all.every((n) => n.now >= n.min - 0.05), need: all };
}

/**
 * What tonight can change, in one line: the minimum to stay in a club, the gap on the list printed with the line,
 * the streak's next number. Null when the line has no live angle.
 */
export const REACH_LIST = /\b(?:FEWEST|LEAST) (?:GAMES|MINUTES|DAYS|SEASONS)\b|\b(?:FASTEST|QUICKEST|YOUNGEST|OLDEST)\b[^.]{0,60}\bTO\b/i;
export function hookFor(line, { race = null, stay = null } = {}) {
  const d = line.facts || describe(line.text, line);
  if (stay) {
    // 0.203.0 (the user, 11/30, of the Pelicans' "Zion is the only player in NBA history to average 23-plus points on 59.0%
    // or better": "this definitely isn't from this season"): a club line that doesn't say "this season", whose numbers
    // this season's box scores don't reach, is a career (or past-season) mark. It is kept, tagged as such, with this
    // season's numbers beside it; it isn't "no longer true".
    const say = (list) => list.map((n) => `${Number(n.now).toFixed(1)}${n.pct ? "%" : ""} ${WORD[n.stat]}`).join(", ");   // 0.341.0: one decimal (the 12/4 standing rule)
    if (stay.career && stay.careerNow) return { text: `Career mark: he's at ${say(stay.careerNow)} for his career (${say(stay.need)} this season).`, live: false };   // 0.341.0
    if (stay.career) return { text: `Career mark, not this season's: he's at ${say(stay.need)} this season.`, live: false };
    if (!stay.ok) {
      const off = stay.need.filter((n) => n.now < n.min - 0.05).map((n) => `${n.now}${n.pct ? "%" : ""} ${WORD[n.stat]}`);
      return { text: `No longer true: now ${off.join(", ")} a game.`, live: false, stale: true };
    }
    const tight = stay.need.filter((n) => n.need > 0).sort((a, b) => b.need / (b.min || 1) - a.need / (a.min || 1));
    if (!tight.length) return { text: "Stays in it tonight whatever he does.", live: false };
    return { text: `Stays in it with ${tight.map((n) => `${n.need}+ ${n.need === 1 ? WORD[n.stat].replace(/s$/, "") : WORD[n.stat]}`).join(", ")} tonight.`, live: true };
  }
  // 0.370.21 (the home page review of 12/18, finding 5: Washington's "Davis reached 500 double-doubles in his 831st career
  // game … the third-fastest active player to reach the milestone" got "89 behind Karl-Anthony Towns (742) for 2nd", marked
  // live, from the table "FEWEST GAMES TO REACH 500 DOUBLE-DOUBLES NBA, ACTIVE PLAYERS"; its rule: "No race hook on a
  // fewest-games or youngest list once the player has reached the mark"): everyone on a list of how soon a mark was
  // reached has reached it. His number there cannot change, so there is no race and nothing live about it.
  if (race && REACH_LIST.test(race.title || "")) race = null;
  if (race) {
    // Live: this season's lists, active streaks, and counting lists (100+) where the gap is a game's worth (10 or less).
    const single = /\b(?:IN A|DEBUT|OPENER|SEASON-?OPENER|OVER \d+ (?:CAREER )?GAMES)\b/.test(race.title || "");
    const live = (gap) => !single && (/ACTIVE/.test(race.title || "") || race.scope === "season" && !/20\d\d-\d\d/.test((race.title || "").replace(SEASON, "")) || race.value >= 100 && gap <= 10);
    if (race.rank === 1 && race.below) return race.below.gap === 0
      ? { text: `Tied with ${race.below.name} at ${race.valueText} on the list, listed first.`, live: live(0), race }
      : { text: `Leads ${race.below.name} by ${gapText(race.below.gap, race.valueText, race.below.text)} (${race.valueText} to ${race.below.text}).`, live: live(race.below.gap), race };
    if (race.above) return { text: race.above.gap === 0 ? `Tied with ${race.above.name} at ${race.valueText}.` : `${gapText(race.above.gap, race.valueText, race.above.text)} behind ${race.above.name} (${race.above.text}) for ${ordinal(race.rank - 1)}.`, live: live(race.above.gap), race };
  }
  if (d.type === "streak" && d.streak) {
    const t = plain(line.text);
    // 0.113: a team line. Its count is the notes' until checkStreaks has set it against the results; it used to read
    // "12 with tonight's game" on a streak that had ended two days before.
    if (!line.player) return { text: `The notes' count, not checked against the results.`, live: false, unchecked: true };
    // A games-played streak goes on if he plays; any other streak goes on only if he does it again.
    return /\b(?:appeared|played|games? played|starts|started|consecutive (?:games|starts)(?: played)?\b(?! with| of| in which))/.test(t) && !/\b(?:with (?:at least|a|an|\d)|recorded|scored|made|posted|registered|tallied)\b[^.]{0,40}\b(?:consecutive|straight)\b|\b\d+(?:\+|-plus)\s/.test(t)
      // 0.370.127 (the user, 12/26: "I don't need to be told doing it tonight will add to the total if it's active"): a live run
      // says nothing more; it read "13 if he plays tonight." / "13 if he does it again tonight."
      ? { text: "", live: true } : { text: "", live: true };
  }
  return null;
}

/**
 * A team's lines, read together: duplicates removed, each with type, tag, why, the table printed beside it,
 * the "stay in the club" check, a hook for tonight and the scorer's rating (src/data/fact-model.json).
 */
const ordinalWord = (n) => ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "10th", "11th", "12th"][n] || `${n}th`;
const NUMW = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
/**
 * When a "within his first N seasons" fact happened (0.71; the user, 11/15, on Luguentz Dort's "one of only three
 * undrafted players… to start 400 games within their first seven seasons": "it doesn't tell me… when it happened").
 * seasons: the player's NBA seasons before this one, oldest first ("2019-20", …). The fact was settled by his Nth.
 */
export function whenWithin(text, seasons) {
  const m = plain(text).match(/\b(?:within|in|over|through) (?:his|their|the) first (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:NBA )?seasons\b/i);
  if (!m || !Array.isArray(seasons) || !seasons.length) return null;
  const n = /\d/.test(m[1]) ? +m[1] : NUMW[m[1].toLowerCase()];
  if (!n || seasons.length < n) return null; // still in his first N: it can still happen this season
  return { n, season: seasons[n - 1] };
}

// 0.78: games missed in a row are not a streak he extends by playing ("returned to the court after missing 11 consecutive
// games due to a left knee contusion" was tagged "Active streak · 11 → 12 if he plays tonight"; the user, 11/16).
export const ABSENCE = /\b(?:miss(?:ed|ing|es)?|sat out|sitting out|sidelined|was out|been out|out for|inactive for|absent for|did not play in|unavailable for)\b[^.]{0,40}\b\d+ (?:consecutive|straight)\b|\b\d+ (?:consecutive|straight) (?:games|contests) (?:missed|out|on the sidelines)\b|\b(?:after|following) (?:a|an) \d+-game absence\b/i;
/**
 * 0.237.0, three more things to check against (src/notes/career.js):
 *   cbox    the team's players' games before this season (careerBox): career counts, the day a career mark was reached, and
 *           a one-game feat none of this season's games has
 *   league  every player's totals this season (leagueTotals): a league rank
 *   past    the team's games last season ([{ d, opp }]): a dated game that was last season's
 */
/**
 * 0.363.0 (the 12/16 home page review, finding 6: "Had 3 steals vs. New York on 12/14 after recording 8+ in each of the 4 games
 * prior (7.23 per overall; 14th in NBA with 8.55 in 2025-26)", shown as Fred VanVleet's; they are the Rockets' steals): a
 * per-game figure no player could have is a team's. -> the figure found ("7.23 steals a game"), or null.
 */
const TEAM_CEIL = { stl: 4.5, blk: 6.5, tov: 8.5, ast: 15.5, reb: 22, pts: 55, fg3m: 8.5 };
const TEAM_ABBR = { spg: "stl", bpg: "blk", tpg: "tov", apg: "ast", rpg: "reb", ppg: "pts" };
const TEAM_FIG_WORDS = [["stl", /\bsteals?\b/i], ["blk", /\bblocks?\b|\bblocked shots?\b/i], ["tov", /\bturnovers?\b/i], ["ast", /\bassists?\b/i], ["reb", /\brebounds?\b/i], ["fg3m", /\b3-pointers?\b|\bthrees\b|\b3fgm\b/i], ["pts", /\bpoints?\b/i]];
// ---------- 0.370.18: last season's lines shown as this season's (the home page review of 12/18, finding 2) ----------
const seasonTagOf = (d) => { const y = +d.slice(0, 4), late = +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31"); const a = late ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
const AVG_STAT = [["pts", "points|PPG|PTS"], ["reb", "rebounds|RPG|REB"], ["ast", "assists|APG|AST"], ["stl", "steals|SPG|STL"], ["blk", "blocks|BPG|BLK"]];
/**
 * Detroit's "Duren: Averaged a career-high 19.5 points and 10.5 rebounds per game." (12/18) is his 2025-26 season to the
 * decimal (70 games); he had played 3 games this season and the check answered "the box scores have 7 rebounds a game
 * this season, not 10.5". The review's rule: "An average that equals one past season of his exactly is dated to that season."
 * Two or more per-game numbers in one sentence that are not his averages now and are, each to the decimal printed, exactly
 * one earlier season of his (PAST_AVG.games or more games) -> { season, g, say } ; else null. One number alone is not
 * enough to say (Claude's bar), nor is a sentence about a stretch, a split, his career or a named year.
 */
export const PAST_AVG = { stats: 2, games: 20 };
export function pastSeasonAverages(text, { box = null, cbox = null, playerId = null } = {}) {
  if (!box || !cbox || !playerId) return null;
  const t = plain(text);
  if (!/\baverag/i.test(t) || /\bsince\b|\b(?:last|past|first|previous) (?:\w+ )?(?:games?|starts|outings|contests|seasons?|years?)\b|\bover (?:his|the|their)\b|\bin (?:October|November|December|January|February|March|April)\b|\bthis month\b|\bat home\b|\bon the road\b|\boff the bench\b|\bas a (?:starter|reserve)\b|\b(?:against|vs\.?|versus)\b|\bcareer averages?\b|\b(?:for|in|over) his career\b|\b(?:19|20)\d\d\b|\bper 36\b|\bplayoffs?\b|\bcollege\b|\bG League\b/i.test(t)) return null;
  const said = [];
  for (const m of t.matchAll(/(?<![\d.,\-/])(\d{1,2}\.\d)\s+(points|rebounds|assists|steals|blocks|PPG|RPG|APG|SPG|BPG|PTS|REB|AST|STL|BLK)\b/g)) {
    const stat = AVG_STAT.find(([, w]) => new RegExp(`^(?:${w})$`).test(m[2]))?.[0];
    if (stat && !said.some((x) => x.stat === stat)) said.push({ stat, n: +m[1], word: { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks" }[stat] });
  }
  if (said.length < PAST_AVG.stats) return null;
  const id = String(playerId), avg1 = (tot, g) => Math.round((10 * tot) / g) / 10;
  const tally = (B) => { const k = Object.fromEntries((B.keys || []).map((x, i) => [x, i])), by = {};
    if (k.min == null || said.some((x) => k[x.stat] == null)) return null;
    for (const g of B.games || []) { const r = g.pl?.[id]; if (!r || !(r[k.min] > 0)) continue; const S = (by[seasonTagOf(g.d)] ??= { g: 0 }); S.g++; for (const x of said) S[x.stat] = (S[x.stat] || 0) + (r[k[x.stat]] || 0); }
    return by; };
  const now = tally(box), past = tally(cbox);
  if (!now || !past) return null;
  const fits = (S) => S.g > 0 && said.every((x) => avg1(S[x.stat] || 0, S.g) === x.n);
  if (Object.values(now).some(fits)) return null;   // his averages now: this season's line
  const hits = Object.entries(past).filter(([, S]) => S.g >= PAST_AVG.games && fits(S));
  if (hits.length !== 1) return null;
  const [season, S] = hits[0];
  return { season, g: S.g, say: `his ${season} averages, ${S.g} games: ${said.map((x) => `${x.n.toFixed(1)} ${x.word}`).join(" and ")}` };
}
/**
 * Memphis's "Memphis also ended a streak of 60 straight home games scoring at least 100 points" (12/18): that run ended
 * 1/7/26, last season. The review's rule: an "ended a streak" line "is tested against last season's results".
 *   endedRunClaim(text) -> { n, venue: "home" | "road" | null, min } | null   (a team's run of games scoring `min` or more)
 *   whenRunEnded(claim, games) -> the game that ended such a run, by the results on file, or null. games: the team's
 *   regular-season games, last season's and this season's ([{ d, opp, home, pf }], any order). A game under `min` ends the
 *   run of games before it; it fits when that run is `n` or longer, or reaches back to the first game on file (so its
 *   length can't be said to be shorter). The latest game that fits.
 */
export function endedRunClaim(text) {
  const m = plain(text).match(/\bended (?:a|an|its|their|the|that)\s+(?:[\w-]+\s+)?(?:streak|run|string) of (\d{1,3}) (?:straight|consecutive) (home |road )?games (?:scoring|with|of) (?:at least |more than )?(\d{2,3})\+? points\b/i);
  return m ? { n: +m[1], venue: m[2] ? m[2].trim().toLowerCase() : null, min: +m[3] } : null;
}
export function whenRunEnded(claim, games) {
  const L = (games || []).filter((g) => g.pf != null && (!claim.venue || (claim.venue === "home") === !!g.home)).sort((a, b) => a.d.localeCompare(b.d));
  let run = 0, open = true, hit = null;
  for (const g of L) {
    if (g.pf >= claim.min) { run++; continue; }
    if (run >= claim.n || (open && run > 0)) hit = { d: g.d, opp: g.opp, home: g.home, pf: g.pf, run, open };
    run = 0; open = false;
  }
  return hit;
}
/**
 * San Antonio's "Before this season, the Spurs had not won five games in a row since 2019." (12/18): written last season,
 * when it was true. They won five or more in a row five times in 2025-26.
 *   notWonBeforeClaim(text) -> { n } | null;  winRuns(games, n) -> how many runs of n+ wins the games hold
 */
const RUN_WORD = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function notWonBeforeClaim(text) {
  const m = plain(text).match(/\b(?:Before|Prior to|Entering|Coming into|Heading into) this season,? [^.;]{0,60}?\bhad(?: not|n['’]t) won (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (?:(?:straight|consecutive) )?games(?: in a row)?\b/i);
  const n = m ? RUN_WORD[m[1].toLowerCase()] ?? +m[1] : null;
  return n >= 2 ? { n } : null;
}
export function winRuns(games, n) {
  let run = 0, runs = 0;
  for (const g of [...(games || [])].filter((g) => g.pf != null && g.pa != null).sort((a, b) => a.d.localeCompare(b.d))) { if (g.pf > g.pa) run++; else { if (run >= n) runs++; run = 0; } }
  return runs + (run >= n ? 1 : 0);
}
const mdy = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`;

export function teamFigure(text) {
  const t = plain(text), W = { stl: "steals", blk: "blocks", tov: "turnovers", ast: "assists", reb: "rebounds", pts: "points", fg3m: "threes" };
  for (const m of t.matchAll(/(?<![\d.])(\d{1,3}\.\d{1,2})\s*(spg|bpg|tpg|apg|rpg|ppg)\b/gi)) { const st = TEAM_ABBR[m[2].toLowerCase()]; if (+m[1] > TEAM_CEIL[st]) return `${m[1]} ${W[st]} a game`; }
  const first = TEAM_FIG_WORDS.map(([st, re]) => [st, t.search(re)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1])[0];
  if (!first) return null;
  const st = first[0];
  for (const m of t.matchAll(/(?<![\d.])(\d{1,3}\.\d{1,2}) per (?:overall|game)\b/gi)) if (+m[1] > TEAM_CEIL[st]) return `${m[1]} ${W[st]} a game`;
  const each = t.match(/\b(\d{1,2})\+? in each of (?:the |his |her |their )?(?:past |last |previous |first )?(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) games\b/i);
  if (each && +each[1] > TEAM_CEIL[st] && st !== "pts" && st !== "reb" && st !== "ast") return `${each[1]}+ ${W[st]} in each of several games`;
  return null;
}
/** 0.370.133 (the 12/26/26 review, finding 12): small damage of a PDF's layout: a word printed twice ("93 bench points points"), two
 *  full stops ("at 14.4.."), a number joined to its word ("1.43steals"), a figure from the margin at the start of a sentence ("the
 *  Heat. 143 The outing was …"), and two bullets run together ("in 3FG% (.468) Since Nov. 13, ranks …"). */
export function tidy(text) {
  return String(text)
    .replace(/\b(points|rebounds|assists|steals|blocks|games|threes|minutes|turnovers|season|career|the|has|of|in) \1\b/g, "$1")
    .replace(/(\d)\.\.(?=\s|$)/g, "$1.")
    // 0.370.136: "12 consecutive games of double-digit scoring off the bench during this span": the run is its own stretch
    .replace(/\b((?:\d{1,3}|\w+) (?:straight|consecutive) games\b[^.,;()]{0,60}?) (?:during|over|in) (?:this|that) (?:span|stretch)\b/gi, "$1")
    .replace(/(\d\.\d{1,2})(?=(?:points|rebounds|assists|steals|blocks|minutes|turnovers)\b)/g, "$1 ")
    .replace(/([a-z)]\.) \d{1,3} (?=(?:The|He|His|It|This) [a-z])/g, "$1 ")
    // 0.370.163 (the 12/30 home page review, finding 10): a stray number between a sentence and the next ("…to 2,278. 5 Hield needs
    // just five more…"); bullets run together ("…per game (9.0) One of two NBA players…"); two bullets joined by a dash ("(30) - Jalen
    // Brunson is tied…"); a line that opens on "X also" leans on the bullet before it, and reads the same without the word
    .replace(/(\d\.) \d{1,2} (?=[A-Z][a-z]+ (?:needs|has|is|was|ranks|became|recorded|scored|made)\b)/g, "$1 ")
    .replace(/(\d\)) (?=(?:One of|Ranks|Leads|Is the|Has |Became|Recorded|Averaging|Averages)\b)/g, "$1. ")
    .replace(/([a-z0-9)]) (?=One of (?:two|three|four|five|six|seven|eight|nine|ten|\d{1,2}) )/g, "$1. ")
    .replace(/(\)) - (?=[A-Z][\w'’.-]+ [A-Z][\w'’-]+ (?:is|has|ranks|leads|was)\b)/g, "$1. ")
    .replace(/^((?:[A-Z][\w'’.-]+ ){1,3})also (?=[a-z])/, "$1")
    .replace(/\s*\((?:consider|suggest)(?:ed)? cutting\)/gi, "").replace(/\),(?=\d+(?:st|nd|rd|th)\b)/g, "), ").replace(/\b(\d{1,2})- (?=(?:point|rebound|assist|steal|block|game)s?\b)/g, "$1-")
    .replace(/^(?:Lastly|Additionally|In addition|Furthermore|Moreover|On the other hand),\s+(\w)/, (_, c) => c.toUpperCase())
    .replace(/((?:^|[\s(])\.\d{3})%/g, "$1").replace(/\b(\d{2}),(\d)%/g, "$1.$2%")
    .replace(/\b(\d{1,3})of (?=(?:his|her|their|the|its)\b)/g, "$1 of ")
    .replace(/\b((?:Jan|Feb|Mar|Apr|May|Oct|Nov|Dec)[a-z]*\.? \d{1,2})\. (?=(?:19|20)\d\d\b)/g, "$1, ")
    .replace(/(?:\s[A-Z]){5,}\.?$/, "").replace(/([.!?)]) [‘'“"][A-Z][A-Z ]{3,}!?[’'”"]: ?(?=[A-Z]).*$/s, (m0, c, at) => (at >= 40 ? c : m0))
    .replace(/([%\w]\s*\([.\d]+%?\)) (?=Since (?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}, (?:ranks|leads|is|has)\b)/g, "$1. ")
    // 0.370.155 (the reviews of 12/18 #16, 12/19 #13, 12/20 #13, 12/21 #10 and 12/23 #11, the glitches still passing at the
    // count of 12/26): a typed double hyphen ("his 15th--making them"), a word broken at its hyphen by the line's end ("five
    // double- doubles", "2,000 3- pointers"), two full stops after a bracket ("(47.3 points).."), "last last 7 trips", a
    // heading set in spaced capitals inside a sentence ("P O I N T S", "F T %"), and a table's heading word joined to the
    // sentence under it ("Game Recap Bones Hyland scored 28", "Date Nikola Jokic posted 29 points"). Left alone: "has 3
    // 40-point games" is our own line's wording, and the fold of twin counts reads its digit (countOfLine).
    .replace(/([a-z\d)%])--(?=[a-z])/gi, "$1, ")
    .replace(/\b(double|triple|quadruple|three|free|\d{1,2})- (?=(?:doubles?|pointers?|throws?)\b)/gi, "$1-")
    .replace(/([)\]%])\.\.(?=\s|$)/g, "$1.").replace(/\blast last\b/gi, "last")
    .replace(/\b(?:[A-Z] ){3,}[A-Z]\b/g, (m) => m.replace(/ /g, "")).replace(/\bF T %/g, "FT%").replace(/\bF G %/g, "FG%")
    .replace(/^(?:Game Recap|Date) (?=[A-Z][\w'.-]+ [A-Z][\w'.-]+ (?:scored|posted|recorded|had|tallied|finished|notched|added|led)\b)/, "");
}
export function annotate(lines, { doc = null, tables = null, box = null, model = null, teamNames = [], careers = null, quarter = null, people = null, notesDate = null, flowOf = null, cbox = null, league = null, past = null, cup = null, comebacks = null, seenOf = null, dob = null, clutch = null, allTime = null, lastResults = null } = {}) {
  if (dob && notesDate) for (const l of lines || []) if (l.playerId && dob[l.playerId]) l.age = Math.floor((Date.parse(notesDate) - Date.parse(dob[l.playerId])) / 864e5 / 365.25);   // 0.370.142
  // 0.204.0: whose line is it? A line not named in its own sentence (a bio, a section, a heading, a box match) is checked
  // against the player it is credited to: his age, his seasons, the numbers in it (src/notes/verify.js). If he doesn't fit
  // and exactly one teammate does, it is that teammate's; if he doesn't fit and it can't be said whose it is, it is marked
  // (trimLines drops it). A line that names its player and calls him something he isn't (a teenager, a rookie) is flagged.
  // 0.363.0: a line credited to a player by its place on the page, with a figure only a team could have, is the team's
  for (const l of lines || []) {
    if (!l.playerId || !l.text || l.how === "named") continue;
    const fig = teamFigure(l.text);
    if (fig) { l.creditedFirst = l.player; l.teamFigure = fig; l.player = null; l.playerId = null; l.how = "team"; l.team = true; }
  }
  if (box) for (const l of lines || []) {
    if (!l.playerId || !l.text) continue;
    const v = whoFits({ text: l.text, box, people: people || {}, notesDate, flowOf, cbox });   // 0.208.1: flowOf, a half or quarter against its play-by-play
    if (!v.checks.length) continue;
    const mine = String(l.playerId), why = v.fails[mine];
    if (!why) { if (v.fits.includes(mine)) l.verified = v.checks; continue; }
    const person = why.some((w) => w !== "the numbers in it" && w !== "the run in it");
    // 0.205.0: a run of triple- or double-doubles "this season" that no teammate's box scores have is not this season's
    // (the Jazz's "Nurkic joins Nikola Jokic as the only other center to record three consecutive triple doubles this
    // season", printed after he had played two games: last season's notes)
    if (why.includes("the run in it") && v.runThisSeason && !v.fits.length) { l.notThisSeason = "no player on the team has that run in this season's box scores"; continue; }
    if (l.how === "named") { if (person) l.whoCheck = `the line calls him ${why.filter((w) => w !== "the numbers in it" && w !== "the run in it").join(" and ")}; he isn't`; continue; }
    if (v.fits.length === 1) { l.creditedFirst = l.player; l.player = box.names[v.fits[0]]; l.playerId = v.fits[0]; l.how = "checked"; l.verified = v.checks; continue; }
    if (person || v.fits.length > 1) l.wrongWho = `credited to ${l.player}, but ${why.join(" and ")} ${why.length > 1 ? "don't" : "doesn't"} fit him; ${v.fits.length ? `${v.fits.length} teammates fit` : "no teammate fits"}`;
  }
  // 0.370.76: what he did "in his first 24 career games" was done in his 24th (closedEvent); his last game when the notes
  // count one more than our box scores have
  if (box && cbox) for (const l of lines || []) {
    const m = l.playerId && l.text ? CAREER_WINDOW.exec(plain(l.text)) : null, gs = m ? gamesOf(l.playerId, { box, cbox }) : [];
    if (gs.length) l.careerGame = { n: +m[1], d: (gs[+m[1] - 1] || gs[gs.length - 1]).d };
  }
  // 0.203.0 (the user, 11/30): a table's header read into the line ("Rank PLAYER Cooper Flagg is tied third…") comes off,
  // and so does a leading "Also" with nothing before it to be "also" to ("Also tied a career-high with four steals.").
  for (const l of lines || []) {
    const t0 = l.text;
    // 0.363.0 (the 12/16 home page review, finding 6: "Dončić matched his career high with five steals and recorded his second
    // career game with at least 45 points and 15 rebounds. … (Dec. 2 at NOP)"; the box scores date it 11/1, and on 12/2 he had
    // 12 rebounds): a date in brackets at the end of a sentence that the box scores place on another day came from the next
    // item on the page, and comes off. Only when the box scores, not the paragraph alone, gave the line its date.
    { const tail = l.text.match(/\s*\((Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})(?:,? (?:at|vs\.?|@) [A-Z][\w. ]{1,20})?\)\.?\s*$/);
      if (tail && l.dated?.d && /box score/.test(l.dated.how || "")) {
        const mo = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, Oct: 10, Nov: 11, Dec: 12 }[tail[1][0].toUpperCase() + tail[1].slice(1, 3).toLowerCase()];
        if (mo !== +l.dated.d.slice(5, 7) || +tail[2] !== +l.dated.d.slice(8, 10)) { l.dateDropped = tail[0].trim(); l.text = `${l.text.slice(0, tail.index).replace(/[\s.]+$/, "")}.`; }
      } }
    l.text = l.text.replace(/^(?:(?:RANK|Rank|PLAYER|Player|TEAM|Team|GP|MIN|PTS|No\.|#)\s+){2,5}(?=[A-Z][a-z])/, "");
    l.text = l.text.replace(/^Also,?\s+([a-z])/, (_, c) => c.toUpperCase());
    l.text = tidy(l.text);
    // 0.205.0 (the user, 12/1, of the Bulls' Hield line running on into "3+ Since Nov. 13, Hield leads the NBA in with 34. 3 F G
    // M The Bulls bench is averaging…": "might be jumbled"): a table's cells read into a sentence (letters spaced out, "3 F G
    // M"; a word gone from between "in" and "with") end the line at the sentence before them
    { const junk = l.text.search(/(?:\b[A-Z0-9] ){2,}[A-Z]\b|\bin with\b|\s\d\+\s+(?=[A-Z])/);
      if (junk > 0) { const keep = l.text.slice(0, l.text.lastIndexOf(".", junk) + 1).trim(); if (keep.length >= 40) l.text = keep; } }
    // An undated one-game feat gets its game from the box scores, said in our words after the notes' own.
    // 0.370.18 (the 12/18/26 review, finding 2: Boston's "Queta is the first Celtic in the play-by-play era to have at least
    // 13 points, 11 rebounds and 2 blocks in a game", first read 11/16, was given "(Dec. 16 vs. WAS)" once he had such a
    // game this season; the game is 11/29/25; its rule: "A feat dated from the box scores must fall on or before the day
    // the line was first seen; if no game this season fits, try last season's"): the games looked through are those
    // before the day these words were first read (seenOf, from history/notes-facts; none for a line new today)
    const seenDay = seenOf ? seenOf(l.text) || seenOf(t0) : null;
    const boxThen = box && seenDay ? { ...box, games: (box.games || []).filter((g) => g.d < seenDay) } : box;
    let w = box && l.playerId ? whenFeat(boxThen, String(l.playerId), l.text, { quarter }) || whenRun(boxThen, String(l.playerId), l.text) : null;
    if (w?.d) { const g = (box.games || []).find((x) => x.d === w.d && (!w.opp || x.opp === w.opp)), r = g?.pl?.[String(l.playerId)]; if (!gameFits(l.text, g, r ? Object.fromEntries((box.keys || []).map((x, i) => [x, r[i]])) : null)) w = null; }   // 0.370.136, 0.370.140
    // 0.237.0 (the user, 12/4, of Harper's "youngest guard in NBA history to record a game with at least 20+ points, 5+
    // rebounds, 5+ assists and 0 turnovers": "you should be able to check the game logs if it was this season"): a one-game
    // feat none of his games this season has is looked for in his earlier seasons, and dated there
    // (a player who missed some of the team's games counts when every game he played this season was for this team)
    const onlyHere = () => { const me = league?.players?.[String(l.playerId)], k = Object.fromEntries((box.keys || []).map((x, i) => [x, i])); return !!me && me.gp === box.games.filter((g) => g.pl?.[String(l.playerId)]?.[k.min] > 0 || (g.z || []).includes(String(l.playerId))).length; };   // 0.285.0: a few-seconds game is a game, here as in leagueTotals
    const none = w?.none || (!w && cbox && box && l.playerId && onlyHere() && whenFeat(boxThen, String(l.playerId), l.text, { quarter, anyNone: true })?.none);
    const wp = none && cbox ? whenFeat(cbox, String(l.playerId), l.text) : null;
    if (wp?.d) { l.text = l.text.replace(/\.?\s*$/, ` (an earlier season's: ${sayGameYear(wp)}).`); l.feat = { d: wp.d, opp: wp.opp, past: true, say: sayGameYear(wp) }; }
    else if (w) { l.text = stampAt(l.text, w.say); l.feat = w.none ? { none: true } : { d: w.d, opp: w.opp }; }
    // 0.340.0 (the 12/15/26 review, finding 9: "Harden is also the 6th player age 37 or older to record a 50-ponit game", his 51
    // of 11/20, shown 25 days on because it prints no date; the user: "if we have the resources to check and confirm with
    // insanely high confidence"): "a 50-point game" is dated only when exactly one of his games this season has it and the
    // sentence names no other season, date or count of such games
    // 0.370.133: a date taken from the paragraph alone gives way to the one game of his that has the feat (Ejiofor's, read as 12/17, is 11/6)
    else if (box && l.playerId && (!l.dated?.d || (l.dated.how === "paragraph" && oneFeat(l.text)))) {
      const og = oneNGame(l.text), k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
      // 0.364.0 (the 12/16 home page review, finding 12: Sensabaugh's "40 points, 10 rebounds and 5 assists off the bench" of
      // 11/17 and Fears's "12th player in the NBA to post a triple-double this season" of 11/16, both still up a month on
      // because they print no date): a one-game feat told by two or more marks, or a triple-double, is dated the same way,
      // when exactly one of his games this season has it
      const of = og ? null : oneFeat(l.text);
      const test = og && k[og.stat] != null ? (r) => r[k[og.stat]] >= og.n : of && of.stats.every((x) => k[x] != null) ? (r) => of.test(r, k) : null;
      const his = test ? boxThen.games.filter((g) => { const r = g.pl?.[String(l.playerId)]; return r && r[k.min] > 0 && test(r); }) : [];
      if (his.length === 1) { const g = his[0]; l.text = stampAt(l.text, `${MON_SAY[+g.d.slice(5, 7) - 1]} ${+g.d.slice(8, 10)} ${g.home === false ? "at" : "vs."} ${g.opp}`); l.feat = { d: g.d, opp: g.opp }; l.dated = { d: g.d, how: `box score: his only ${og ? `${og.n}-${og.word} game` : of.what} this season` }; }
    }
    // 0.237.0 (the user, 12/4: "we have updated information. we can override if we know we are right"): a career count
    // against every game of his career ("now has 89 career games with 20+ points and multiple three-pointers": 93)
    if (cbox && l.playerId && !l.countCheck) {
      const cc = careerCountClaim(l.text), got = cc && careerCount(cc, gamesOf(l.playerId, { box, cbox }));
      if (got && got.have !== cc.said) l.countCheck = { said: cc.said, have: got.have, what: cc.what, career: true };
    }
    // 0.370.49: "his Nth double-double of the season (Nth career)" on a dated game, against his games through it
    if (box && l.playerId && !l.countCheck) {
      const nc = nthDoubleClaim(l.text), got = nc && nthDoubleCount(nc, l.playerId, { box, cbox });
      if (got && (got.season !== nc.season || (nc.career != null && got.career != null && got.career !== nc.career))) l.countCheck = { nth: true, kind: nc.kind, said: nc.season, have: got.season, saidCareer: nc.career, haveCareer: nc.career != null ? got.career : null, d: got.d };
    }
    // 0.333.7 (the 12/14/26 review, finding 7: "Is 7 rebounds shy of 750 for his career" at 745): a countdown to a round career
    // number against every game of his career. Said only when our total is the higher one (the notes are behind); a lower
    // total of ours is a difference between sources, not news, and is left alone.
    if (cbox && l.playerId && !l.countCheck) {
      const sc = shyClaim(l.text), gs = sc ? gamesOf(l.playerId, { box, cbox }) : null;
      if (gs?.length && gs.every((g) => g.v(sc.stat) != null)) {
        const total = gs.reduce((a, g) => a + g.v(sc.stat), 0), left = sc.target - total;
        if (left < sc.need) l.countCheck = { said: sc.need, have: left, shy: true, total, target: sc.target, stat: sc.stat };
      }
    }
    // 0.338.0 (the 12/15/26 review, finding 4; his ruling 1 of 12/4): a career total ("has 26,914 career points") and its
    // distance to a name ("32 points away from tying Hakeem Olajuwon (26,946)"), against every game of his career. Said only
    // when ours is higher, by no more than he has this season (the notes are behind, not counting another way). A franchise's
    // list only when every game of his career on file is with this team (none against it before this season).
    if (cbox && l.playerId && !l.countCheck) {
      const ct = careerTotalClaim(l.text), gs = ct ? gamesOf(l.playerId, { box, cbox }) : null;
      const past = ct ? gamesOf(l.playerId, { cbox }) : [], own = box?.team || null;
      const franchiseOk = !ct?.franchise || (own && past.length >= 40 && !past.some((g) => g.opp === own));
      if (gs?.length && franchiseOk && gs.every((g) => g.v(ct.stat) != null)) {
        const total = gs.reduce((a, g) => a + g.v(ct.stat), 0), season = gamesOf(l.playerId, { box }).reduce((a, g) => a + (g.v(ct.stat) || 0), 0);
        if (total > ct.said && total - ct.said <= season) {
          const away = ct.away && ct.said + (ct.away.how === "tie" ? ct.away.n : ct.away.n - 1) === ct.away.target ? { ...ct.away, have: ct.away.how === "tie" ? ct.away.target - total : ct.away.target - total + 1 } : null;
          l.countCheck = { said: ct.said, have: total, stat: ct.stat, careerTotal: true, away };
        }
      }
    }
    // 0.340.0 (the 12/15/26 review, finding 11; the user: "Provide the number if we can find and calculate"): a team's record
    // when he reaches a number the sentence leaves to the one before it; the number is the one threshold that gives that record
    // in every game of his career on file (regular season). Not found: the line points back to nothing shown (trimReason).
    if (cbox && l.playerId && /\bthat many\b/i.test(l.text)) {
      const tm = thatManyClaim(l.text), got = tm ? solveThatMany(tm, gamesOf(l.playerId, { box, cbox })) : null;
      if (got) { l.thatMany = { n: got.n, stat: tm.stat }; if (!l.countCheck) l.countCheck = { thatMany: true, n: got.n, word: tm.word, w: tm.w, l: tm.l }; }
    }
    // 0.285.0 (the 12/7 home page review, finding 7: "Ellis is averaging a career-high 0.6 blocks per game" with 0.8 a game
    // in 2024-25 on file): an average the line calls his career high, against his earlier seasons of 20+ games. Said only
    // when an earlier season is higher than the number printed, to the decimal the notes print.
    if (cbox && l.playerId && !l.countCheck) {
      const ch0 = careerHighAvgClaim(l.text), ch = ch0 && !otherSubjectBefore(l.text, plain(l.text).search(/\bcareer[- ](?:high|best)\b/i), l, box) ? ch0 : null;   // 0.370.4: a teammate's career high is not his
      const best = ch && bestSeasonAvg(cbox, l.playerId, ch.stat);
      if (best && best.avg > ch.said) l.countCheck = { said: ch.said, have: best.avg, what: `${ch.word} a game`, careerHigh: true, season: best.season, g: best.g, total: best.total };
    }
    // 0.370.18 (finding 2): averages that are exactly one earlier season of his, and a team's ended run or "before this
    // season" sentence that last season's results place there, are last season's lines (trimLines drops them, listed)
    if (cbox && box && l.playerId && !l.feat) { const ps = pastSeasonAverages(l.text, { box, cbox, playerId: l.playerId }); if (ps) { l.pastSeason = { why: `last season's line (${ps.say})`, season: ps.season }; delete l.countCheck; } }
    if (!l.playerId && past && box && past.some((g) => g.pf != null)) {
      const reg = past.filter((g) => g.reg !== false), er = endedRunClaim(l.text), nw = er ? null : notWonBeforeClaim(l.text);
      if (er) {
        const firstNow = (box.games || []).reduce((m, g) => (g.d < m ? g.d : m), "9999"), hit = whenRunEnded(er, [...reg, ...(box.games || [])]);
        if (hit && hit.d < firstNow) l.pastSeason = { why: `last season's line (the run ended ${mdy(hit.d)}: ${hit.pf} points ${hit.home ? "vs." : "at"} ${hit.opp})`, d: hit.d };
      } else if (nw) {
        const runs = winRuns(reg, nw.n);
        if (runs > 0) l.pastSeason = { why: `last season's sentence (the team won ${nw.n} or more in a row ${runs === 1 ? "once" : `${runs} times`} last season)` };
      }
    }
    // 0.237.0: a career mark said without its date ("to reach 2k boards", "and have 300+ blocks", "the fifth-most points
    // through 400 games") gets the game he got there; trimLines weighs its age like any dated line
    if (cbox && l.playerId && !w && !wp && !DATED.test(plain(l.text)) && !/\b(?:19|20)\d\d\b/.test(l.text)) {
      const rc = reachedClaim(l.text), g = rc && whenReached(rc, gamesOf(l.playerId, { box, cbox }));
      if (g) { const say = sayGameYear(g); l.reached = { d: g.d, say, kind: rc.kind }; l.text = l.text.replace(/\.?\s*$/, ` (${rc.kind === "games" ? `his ${ordinal(rc.n)} game: ` : "reached "}${say}).`); }
    }
    if (l.text !== t0) { l.printed = t0; l.facts = describe(l.text, l); }
    const bs = box && l.playerId && !w ? boxSays(box, String(l.playerId), l.text) : null;
    if (bs) l.boxSays = bs;
  }
  const T = tables || (doc ? readTables(doc) : []);
  for (const l of lines || []) {
    const w = l.player && careers ? whenWithin(l.text, careers[l.player]) : null;
    if (w && !/\(by (?:the end of )?his /.test(l.text)) l.text = l.text.replace(/\.?$/, ` (settled by the end of his ${ordinalWord(w.n)} season, ${w.season}).`);
  }
  // 0.71: "one of three rookies to record 10+ offensive rebounds" when the same notes say "one of three Maverick
  // rookies to record 10+ offensive rebounds" elsewhere: it's a team club; say so.
  const scoped = (lines || []).map((l) => plain(l.text).match(/\bone of (\w+) ([A-Z][a-z]+(?:er)?s?) (rookies|players|guards|forwards|centers|reserves)\b([^.,;]{0,60})/)).filter(Boolean);
  for (const l of lines || []) {
    const t = plain(l.text);
    const m = t.match(/\bone of (\w+) (rookies|players|guards|forwards|centers|reserves)\b([^.,;]{0,60})/);
    if (!m || /\b(?:NBA|league) history\b|\bin (?:the )?(?:NBA|league)\b/.test(t)) continue;
    const words = (x) => new Set(x.toLowerCase().match(/[a-z0-9+]{3,}/g) || []);
    const mine = words(m[3]);
    const hit = scoped.find((x) => x[1] === m[1] && x[3] === m[2] && [...words(x[4])].filter((w) => mine.has(w)).length >= 2);
    if (hit) { l.text = l.text.replace(new RegExp(`\\bone of ${m[1]} ${m[2]}\\b`), `one of ${m[1]} ${hit[2]} ${m[2]}`); l.facts = describe(l.text, l); }
  }
  return recount(checkListedLeaders(checkBehind(checkCareerPct(checkRankClaims(checkPerGameRanks(checkLeagueRanks(checkCounts(checkRanksAgree(box, checkRecordSaid(checkDates(notCalledActive(checkStreaks(checkClubWho(dedupe(lines), box).map((l) => {
    const d = l.facts;
    const names = l.player ? [l.player, l.player.split(" ").slice(-1)[0]] : teamNames;
    l.facts = d;
    const race = d.type === "rank" || d.type === "race" || d.type === "streak" || d.type === "alltime" || d.type === "club" ? tableFor(l, T, names) : null;
    // 0.315.2: a line about Cup group play (or the knockout round) on a night that is not such a game. Tonight cannot change
    // it, so it gets no "stays in it tonight" (that hook is worked from every game of the season, which the sentence is not
    // about); and once the team has no such game left it is a happening that ended with the last one: dated there by the
    // Cup's schedule, for closedEvent to age like any other.
    const cupOut = cupNotTonight(l.text, { cup, team: box?.team || l.team || null, today: notesDate, box });
    if (cupOut?.over) { l.cupOver = cupOut.scope; if (!l.dated && cupOut.last) l.dated = { d: cupOut.last, how: "cup schedule" }; }
    // On a night that is such a game, the hook is worked from those games alone, not the season's.
    const cupOn = !cupOut && cup && box ? cupScope(l.text) : null, cupOnDays = cupOn ? new Set(cupDays(cup, box.team || l.team, cupOn, box)) : null;
    const clubBox = cupOnDays ? { ...box, games: (box.games || []).filter((g) => cupOnDays.has(g.d)) } : box;
    // 0.333.3: a club counted over another part of the season (a venue, a month, a stretch) is not checked on the whole of it
    let stay = !cupOut && !(!cupOn && partScope(l.text)) && !seasonsSpan(l.text) && d.type === "club" && d.thresholds.length >= 2 && l.playerId ? stayInClub(d.thresholds, clubBox, l.playerId) : null;   // 0.362.0: nor one counted over several seasons
    if (stay && !stay.ok && !/\bthis (?:season|year|campaign)\b|\bso far\b|\bthrough \d+ games\b/i.test(l.text)) stay = { ...stay, career: true };
    // 0.341.0 (the user, 12/14, of Zion's "the only player in NBA history to average 23-plus points on 59.0% or better
    // shooting → Stays in it with 19+ points tonight": "even the note that he needs 19 points tonight is wrong"; his career is
    // 23.8 on 59.1%, this season 23.1 on 60.0%, so both fit). THE RULE: a club line in history's words ("in NBA history",
    // "all-time", "ever", "career") that doesn't say "this season" is tested on his career too; when his career fits, it is a
    // career mark and gets no "stays in it tonight" (one night can't move a career average).
    else if (stay && stay.ok && cbox && /\b(?:in (?:NBA|league) history|all-time|ever|career)\b/i.test(plain(l.text)) && !/\bthis (?:season|year|campaign)\b|\bso far\b|\bthrough \d+ games\b/i.test(l.text)) {
      const cn = clubNow(d.thresholds, gamesOf(l.playerId, { box: clubBox, cbox }));
      if (cn && cn.every((n) => n.now >= n.min - 0.05)) stay = { ...stay, career: true, careerNow: cn };
    }
    const hook = hookFor(l, { race, stay });
    const f = { ...d.features, live: hook?.live ? 1 : 0 };
    const p = model ? score(f, model) : null;
    if (l.whoCheck) return { ...l, features: f, type: d.type, tag: "Check", why: d.why, hook: { text: `Check: ${l.whoCheck}.`, live: false } };
    // The box score's number beside the notes' (0.203.0); with a hook of its own, the check goes after it (0.204.0).
    if (l.boxSays) return { ...l, features: f, type: d.type, tag: "Box check", why: d.why, hook: hook ? { ...hook, text: `${hook.text ? hook.text + " " : ""}${l.boxSays.text}` } : { text: l.boxSays.text, live: false } };
    return { ...l, features: f, type: d.type, tag: stay?.career ? `Career mark${d.tag && d.tag !== "Notes" ? ` · ${d.tag}` : ""}` : d.tag, why: d.why, race: race || undefined, stay: stay || undefined, hook: hook || undefined, model: p == null ? undefined : Math.round(p * 1000) / 1000 };
  }), box, cbox, past)), box, past, comebacks), box), league)), league), league, box), league, box), { box, cbox }), { box, league }), league), { box, cbox, league, today: notesDate, quarter, clutch, allTime, lastResults, seenOf, isStar: (id) => isStar(box, id) });   // 0.370.133: recount.js
}
/**
 * 0.237.0 (the user, 12/4, of the Mavericks' "Is fifth in the league in blocks with 32 (…)" when the box scores have him
 * sixth: "the mavs game notes are behind … we have the more accurate data, but it's still good to check and display the
 * correct information"): a player's league rank in a season total, from every team's box scores. The notes' words stay;
 * the tag and a note say the place now. A shared place counts as either end of it ("tied for 4th" with two on 47 is 4th
 * or 5th).
 */
export function checkLeagueRanks(lines, league) {
  if (!league?.players) return lines;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  for (const l of lines || []) {
    if (!l.playerId) continue;
    const c = leagueRankClaim(l.text);
    const r = c && leagueRank(league, l.playerId, c.stat);
    if (!r) continue;
    const shared = Object.values(league.players).filter((p) => p[c.stat] === r.total).length;
    // 0.285.0 (the 12/7 home page review, finding 9: Diabaté "leads the league" in total offensive rebounds with 90 when
    // Sabonis had 90 too): a place the sentence gives as his alone ("leads", "is first") that the box scores have shared
    // is said, with who shares it. A sentence that calls the place shared itself ("tied for first") stands.
    const soleTie = c.said === 1 && r.rank === 1 && shared > 1 && !c.tied;
    if (c.said >= r.rank && c.said <= r.rank + shared - 1 && !soleTie) continue;
    const place = `${shared > 1 ? "T-" : ""}${ordinal(r.rank)}`;
    l.leagueRank = { said: c.said, now: r.rank, tie: shared > 1, total: r.total, through: league.through || null };
    if (/^(?:T-)?\d+(?:st|nd|rd|th) in NBA$|^Leads NBA$/.test(l.tag || "")) l.tag = r.rank === 1 && shared === 1 ? "Leads NBA" : `${place} in NBA`;
    const ahead = r.ahead.slice(0, 8).map((a) => `${a.name} ${a.total}`).join(", ");
    const note = soleTie
      ? `Rank check: the box scores have him tied for 1st with ${r.total}${league.through ? ` through ${md(league.through)}` : ""} (with ${(r.level || []).slice(0, 4).join(", ")}${(r.level || []).length > 4 ? ", …" : ""}); the notes say he leads.`
      : `Rank check: the box scores have him ${shared > 1 ? "tied for " : ""}${ordinal(r.rank)} with ${r.total}${league.through ? ` through ${md(league.through)}` : ""}${ahead ? ` (ahead: ${ahead}${r.ahead.length > 8 ? ", …" : ""})` : ""}; the notes say ${ordinal(c.said)}.`;
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}
/**
 * 0.370.4 (found on the page of 12/18 while building the career-high percentage check: the Lakers' "Six-time All-Star
 * Dončić leads the NBA in scoring (35.9 PPG), while Reaves ranks 12th with a career-high 24.8 points per game", a line
 * filed under Dončić, got "the notes call 24.8 points a game a career high; the box scores have 33.9 in 2023-24", which
 * is Dončić's season set against Reaves's number): a claim in a sentence is the line's player's only when no teammate is
 * named after him and before it. -> the teammate's name when the last team name before `at` is another player's, else null.
 */
export function otherSubjectBefore(text, at, line, box) {
  if (!box?.names || !line?.playerId || !(at > 0)) return null;
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), head = flat(plain(text).slice(0, at));
  const sur = (n) => flat(n).replace(/\b(?:jr|sr|ii|iii|iv)\.?$/, "").trim().split(/\s+/).pop();
  let last = null;
  for (const [id, name] of Object.entries(box.names)) {
    const w = sur(name); if (!w || w.length < 3) continue;
    const re = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"); let m, i = -1;
    while ((m = re.exec(head))) i = m.index;
    if (i >= 0 && (!last || i > last.i || (i === last.i && String(id) === String(line.playerId)))) last = { i, id: String(id), name };
  }
  return last && last.id !== String(line.playerId) ? last.name : null;
}
/**
 * 0.370.4 (the 12/17 home page review, finding 3; his ruling 1 of 12/4, "it's still good to check and display the correct
 * information"): a player's place in the league said beside a per-game number, against our own per-game list (career.js
 * perGamePlaceClaim, perGameRank). A place is left alone when it fits the list at either floor the NBA's leaders could be
 * read at (70% of his team's games, ours since 0.285.0, or the NBA's own 58 of 82), so a place is said to be off only
 * when it is off both ways. The notes' words stay; the note says his place and average now, with the players just ahead,
 * and the tag follows. A line two of the notes' own lines already settled (rankCheck) is left as it is.
 */
export function checkPerGameRanks(lines, league, box = null) {
  if (!league?.players || !league.games) return lines;
  const thru = league.through ? `, through ${+league.through.slice(5, 7)}/${+league.through.slice(8, 10)}` : "";
  for (const l of lines || []) {
    if (!l.playerId || l.rankCheck || l.leagueRank) continue;
    // 0.370.66 (the 12/21 audit, finding 10): a teammate's place given later in the sentence ("…, while Reaves ranks 12th with
    // a career-high 24.8 points per game") is checked as his, by name, whoever the line is filed under
    { const c2 = perGamePlaceAfter(l.text), mate = c2 && box?.names ? otherSubjectBefore(l.text, c2.at, l, box) : null;
      const id2 = mate ? Object.entries(box.names).find(([, n]) => n === mate)?.[0] : null;
      const q = id2 ? perGameRank(league, id2, c2.stat) : null, q2 = q && perGameRank(league, id2, c2.stat, 58 / 82);
      const fits2 = (x) => !!x && c2.said >= x.rank && c2.said <= x.rank + x.shared - 1;
      if (q && !fits2(q) && !fits2(q2)) {
        const near = q.ahead.length > 8 ? q.ahead.slice(-4) : q.ahead, ahead = near.length ? ` (${q.ahead.length > 8 ? "just ahead" : "ahead"}: ${near.map((x) => `${x.name} ${x.avg}`).join(", ")})` : "";
        const note = `Rank check: the box scores have ${mate} ${q.shared > 1 ? "tied for " : ""}${ordinal(q.rank)} at ${q.avg} ${WORD[c2.stat] || c2.stat} a game, among players in ${Math.round(PER_GAME_SHARE * 100)}% of their team's games${thru}${ahead}; the notes say ${ordinal(c2.said)}${c2.avg !== q.avg ? ` at ${c2.avg}` : ""}.`;
        l.matePerGameRank = { id: String(id2), name: mate, stat: c2.stat, said: c2.said, now: q.rank, tie: q.shared > 1, avg: q.avg, saidAvg: c2.avg };
        if (new RegExp(`^(?:T-)?${c2.said}(?:st|nd|rd|th) in NBA$`).test(l.tag || "")) l.tag = `${q.shared > 1 ? "T-" : ""}${ordinal(q.rank)} in NBA`;
        l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
      } }
    const c = perGamePlaceClaim(l.text), r = c && perGameRank(league, l.playerId, c.stat), r2 = r && perGameRank(league, l.playerId, c.stat, 58 / 82);
    if (!r) continue;   // he is not on the list himself (under 70% of his team's games): no place of ours to set against it
    const fits = (x) => !!x && c.said >= x.rank && c.said <= x.rank + x.shared - 1;
    const soleTie = c.said === 1 && r.rank === 1 && r.shared > 1 && !c.tied;
    if ((fits(r) || fits(r2)) && !soleTie) continue;
    const place = `${r.shared > 1 ? "tied for " : ""}${ordinal(r.rank)}`, near = r.ahead.length > 8 ? r.ahead.slice(-4) : r.ahead;
    const ahead = near.length ? ` (${r.ahead.length > 8 ? "just ahead" : "ahead"}: ${near.map((x) => `${x.name} ${x.avg}`).join(", ")})` : "";
    const note = `Rank check: the box scores have him ${place} at ${r.avg} ${WORD[c.stat] || c.stat} a game, among players in ${Math.round(PER_GAME_SHARE * 100)}% of their team's games${thru}${ahead}; the notes say ${soleTie ? "he leads" : ordinal(c.said)}${c.avg !== r.avg ? ` at ${c.avg}` : ""}.`;
    l.perGameRank = { stat: c.stat, said: c.said, now: r.rank, tie: r.shared > 1, avg: r.avg, saidAvg: c.avg };
    if (/^(?:T-)?\d+(?:st|nd|rd|th) in NBA$|^Leads NBA$/.test(l.tag || "")) l.tag = r.rank === 1 && r.shared === 1 ? "Leads NBA" : `${r.shared > 1 ? "T-" : ""}${ordinal(r.rank)} in NBA`;
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}
/**
 * 0.370.4 (the same finding: "Jokić is shooting a career-high 89.4% from the free-throw line this season" at 86.8%, a hair
 * under his 2020-21): a shooting percentage the line calls his career high, against his makes and tries this season (the
 * team's box) and his earlier seasons of 20+ games (the career box). The note gives the percentage now when it is not the
 * one printed, and says when an earlier season is as high or higher. The notes' words stay.
 */
export function checkCareerPct(lines, { box = null, cbox = null } = {}) {
  if (!box?.games || !cbox?.games) return lines;
  const p1 = (x) => (Math.round(x * 1000) / 10).toFixed(1);
  for (const l of lines || []) {
    // 0.370.13 (the 12/17 review, finding 12; the user, 12/15: "Provide the number if we can find and calculate"): a total he
    // trails with no number of his own in the sentence gets his, from every game of his career on file. A franchise's list
    // only when every earlier game of his is with this team (none against it; the 0.338.0 rule), and only while he is
    // behind by no more than he has this season or still behind at all: a number far from the printed one is another count.
    if (l.playerId && !l.countCheck && !l.hook) {
      const tc = trailsClaim(l.text), all = tc ? gamesOf(l.playerId, { box, cbox }) : null, past = tc ? gamesOf(l.playerId, { cbox }) : [], own = box.team || null;
      const okList = tc && (!tc.franchise || (own && past.length >= 40 && !past.some((g) => g.opp === own)));
      if (okList && all?.length && all.every((g) => g.v(tc.stat) != null)) {
        const total = all.reduce((a, g) => a + g.v(tc.stat), 0), season = gamesOf(l.playerId, { box }).reduce((a, g) => a + (g.v(tc.stat) || 0), 0), gap = tc.target - total;
        if (gap > 0 && gap <= Math.max(150, season * 4)) { l.trails = { name: tc.name, target: tc.target, stat: tc.stat, have: total }; l.hook = { text: `He has ${total.toLocaleString("en-US")}: ${gap} behind.`, live: false }; }
        else if (gap <= 0 && -gap <= season) { l.trails = { name: tc.name, target: tc.target, stat: tc.stat, have: total, passed: true }; l.hook = { text: `The notes are behind: he has ${total.toLocaleString("en-US")} ${tc.word}, ${gap === 0 ? "level with" : "past"} ${tc.name} now.`, live: false }; }
      }
    }
    if (!l.playerId || l.countCheck) continue;
    const c = careerHighPctClaim(l.text), got = c && !otherSubjectBefore(l.text, plain(l.text).search(/\bcareer[- ](?:high|best)\b/i), l, box) && seasonPcts(box, cbox, l.playerId, c.stat);
    if (!got) continue;
    const now = p1(got.now.pct), off = now !== c.said.toFixed(1), b = got.best, notHigh = !!b && b.pct >= got.now.pct;
    if (!off && !notHigh) continue;
    const was = b ? `${p1(b.pct)}% in ${b.season} (${b.m}-for-${b.a})` : "";
    const note = `Count check: the box scores have ${now}% on ${c.word} this season (${got.now.m}-for-${got.now.a})${off ? `, not ${c.said.toFixed(1)}%` : ""}${notHigh ? `; not a career high now: he shot ${was}${p1(b.pct) === now ? ", a hair higher" : ""}` : b ? `; still above his best season before, ${was}` : ""}.`;
    l.careerPct = { stat: c.stat, said: c.said, have: +now, made: got.now.m, tried: got.now.a, best: b ? { season: b.season, pct: +p1(b.pct) } : null, high: !notHigh };
    if (off && +now < c.said) l.tag = "Count check";
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}
/**
 * 0.333.6 (the 12/14/26 review, findings 5 and 6; his ruling of 12/4: "we have the more accurate data, but it's still good to
 * check and display the correct information"): every place a notes sentence gives a team in the league this season (its
 * totals, per-game numbers, shooting and its opponents'), and a player in a percentage, against every team's box scores
 * (src/notes/career.js rankClaims, teamRank, pctRank). The notes' words stay; a note says the place now, a tie is named,
 * and the tag follows the sentence's first place when that is the one checked. A place the box scores bear out, or one in
 * a stat they do not hold (ratings, points off turnovers), gets no note.
 */
/**
 * 0.370.79 (the 12/22/26 review, finding 2: Detroit's "The Pistons rank 5th in the league this season in 3-point percentage at 37.0%,
 * while the Thunder sit at 35.6%, 15th." got a check of Detroit's place and none of Oklahoma City's, 14th; its rule: "a rank check
 * covers every team and place the sentence names"): another team's place in a "while …" clause. Its stat is the clause's own, else
 * the sentence's first. -> [{ team, said, tied, stat, mode, value, lead: false }]
 */
const ORD_WORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
export function otherTeamPlaces(text, claims = [], own = null) {
  const t = plain(text), out = [];
  for (const m of t.matchAll(/\b(?:while|whereas)\s+(?:the\s+)?([A-Z][A-Za-z0-9.]+(?:\s+[A-Z][A-Za-z0-9.]+)?)\s+(?:sits?|ranks?|are|is|comes? in|checks? in)\b((?:[^.;]|\.(?=\d))*)/g)) {
    const tri = teamFromText(m[1]), clause = m[2];
    if (!tri || tri === own || /\bamong\b|\b(?:East|West)(?:ern)?\b|\bconference\b|\bdivision\b|\btop[- ]\w+\b/i.test(clause)) continue;
    const pm = clause.match(new RegExp(`\\b(tied for |T-)?(\\d{1,2}(?:st|nd|rd|th)|${Object.keys(ORD_WORD).join("|")})\\b`, "i"));
    if (!pm) continue;
    const said = ORD_WORD[pm[2].toLowerCase()] ?? parseInt(pm[2], 10);
    const row = RANK_TEAM.find(([, re]) => re.test(clause)), base = row ? null : claims.find((c) => !c.team);
    const stat = row ? row[0] : base?.stat, kind = row ? row[2] : null;
    if (!stat) continue;
    const v = clause.match(/(\.\d{3}|\d{1,3}(?:,\d{3})?(?:\.\d{1,2})?)\s*(%| percent)?/), raw = v ? v[1].replace(/,/g, "") : null;
    const pctLike = (row ? kind : base.mode) === "pct";
    const mode = pctLike ? "pct" : kind === "pg" ? "pg" : !row ? base.mode : raw == null ? "either" : /\./.test(raw) ? "pg" : "tot";
    out.push({ team: tri, said, tied: !!pm[1], stat, mode, value: raw == null ? null : pctLike ? (/^\./.test(raw) ? +raw : +raw / 100) : +raw, lead: false });
  }
  return out;
}
export function checkRankClaims(lines, league, box = null) {
  if (!league?.teams && !league?.players) return lines;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, thru = league.through ? ` through ${md(league.through)}` : "";
  for (const l of lines || []) {
    const team = !l.playerId ? box?.team || (typeof l.team === "string" ? l.team : null) : null;
    if (!l.playerId && !team) continue;
    const own = rankClaims(l.text, l.playerId ? "player" : "team");
    const claims = [...own, ...(l.playerId ? pctFloorClaims(l.text) : otherTeamPlaces(l.text, own, team))], notes = [];   // 0.338.0: a place among players at the floor the sentence prints
    const tagPlace = /^Leads NBA$/.test(l.tag || "") ? 1 : +(/^(?:T-)?(\d+)(?:st|nd|rd|th) in NBA$/.exec(l.tag || "") || [])[1] || null;
    let tagHolds = false, tagNew = null;
    claims.forEach((c) => {
      // 0.370.79 (the 12/22/26 review, finding 2): a place with no number in a stat that is a total or a rate ("seventh in the NBA in
      // combined steals and blocks") holds when it is either; when it is neither, the note gives the place a game and by total
      const holds = (x) => x && c.said >= x.rank && c.said <= x.rank + x.shared - 1 && !(c.said === 1 && x.rank === 1 && x.shared > 1 && !c.tied);
      const tm = c.team || team;
      const byTot = c.mode === "either" && !l.playerId ? teamRank(league, tm, c.stat, "tot") : null;
      if (c.mode === "either") c = { ...c, mode: "pg" };
      const r = c.floor ? pctRankAt(league, l.playerId, c.stat, c.floor) : l.playerId ? pctRank(league, l.playerId, c.stat) : teamRank(league, tm, c.stat, c.mode);
      if (!r) return;
      if (byTot && holds(byTot)) { if (c.said === tagPlace) tagHolds = true; return; }
      const soleTie = c.said === 1 && r.rank === 1 && r.shared > 1 && !c.tied;
      if (c.said >= r.rank && c.said <= r.rank + r.shared - 1 && !soleTie) { if (c.said === tagPlace) tagHolds = true; return; }
      // the tag follows a place only when that place's own first stat is the one found off, and no other stat at it holds
      if (c.said === tagPlace && c.lead && !tagNew) tagNew = r.rank === 1 && r.shared === 1 ? "Leads NBA" : `${r.shared > 1 ? "T-" : ""}${ordinal(r.rank)} in NBA`;
      const who = l.playerId ? "him" : tm, of = (x) => `${x.team || x.name} ${x.raw != null && r.raw != null ? rankSayBy(c.mode, x.raw, r.raw) : rankSay(c.mode, x.value)}`;
      const what = `${r.label}${c.floor ? ` (at least ${c.floor.att} attempts${c.floor.gp ? ` and ${c.floor.gp} games` : ""})` : ""}${l.playerId ? "" : c.mode === "tot" ? " (total)" : c.mode === "pg" && /^(?:steals|blocks|assists|threes|bench points|steals plus blocks)$/.test(r.label) ? " a game" : ""}`;
      notes.push(soleTie
        ? `the box scores have ${who} tied for 1st in ${what} at ${rankSay(c.mode, r.value)}${thru} (with ${r.level.slice(0, 4).join(", ")}${r.level.length > 4 ? ", …" : ""}); the notes say ${l.playerId ? "he leads" : "it leads"}`
        : `the box scores have ${who} ${r.shared > 1 ? "tied for " : ""}${ordinal(r.rank)} in ${what} at ${r.raw != null && r.ahead.length && r.ahead[r.ahead.length - 1].raw != null ? rankSayBy(c.mode, r.raw, r.ahead[r.ahead.length - 1].raw) : rankSay(c.mode, r.value)}${thru}${r.ahead.length ? ` (ahead: ${r.ahead.slice(0, 6).map(of).join(", ")}${r.ahead.length > 6 ? ", …" : ""})` : ""}${byTot ? `, ${byTot.shared > 1 ? "tied for " : ""}${ordinal(byTot.rank)} by total (${byTot.value})` : ""}; the notes say ${ordinal(c.said)}`);
      (l.rankChecks ??= []).push({ stat: c.stat, mode: c.mode, said: c.said, now: r.rank, tie: r.shared > 1, value: r.value });
    });
    if (!notes.length) continue;
    if (tagNew && !tagHolds) l.tag = tagNew;
    const note = `Rank check: ${[...new Set(notes)].join("; ")}.`;
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}
/**
 * 0.333.7 (the 12/14/26 review, finding 7): two counts the box scores hold that no check read.
 * A team's games with N+ of a stat this season ("their 16th game with 25+ assists", "50+ rebounds for the sixth time"),
 * with the place given for it in the league; and a player's averages over his last N games. The notes' words stay; a note
 * gives the number now. A line that already carries a check of its own is left as it is.
 */
const MONTH_NAME = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/**
 * 0.370.79 (the 12/22/26 review, finding 2: Dallas's "Is fifth in the league in blocks with 40 (Victor Wembanyama, 96; Walker Kessler,
 * 55; Donovan Clingan, 52; Myles Turner, 43)" when the box scores have 105, 63 and 58; its rule: "recount every number in a leader
 * list"): the players a place is given among, each with his number in brackets. -> { stat, perGame, items: [{ name, said }] } or null.
 */
const LIST_STAT = [["blk", "blocks|blocked shots"], ["stl", "steals"], ["ast", "assists"], ["reb", "rebounds"], ["pts", "points"], ["fg3m", "3-pointers(?: made)?|three-pointers(?: made)?|threes(?: made)?|made threes"]];
export function listedLeaders(text) {
  const t = plain(text);
  const m = t.match(new RegExp(`\\bin (?:total )?(${LIST_STAT.map(([, w]) => w).join("|")})(?: per game)? with (\\d{1,4}(?:\\.\\d)?)(?: [a-z]+)?\\s*\\(([^()]+)\\)`, "i"));
  if (!m || PART_OF_SEASON.test(t)) return null;
  const stat = LIST_STAT.find(([, w]) => new RegExp(`^(?:${w})$`, "i").test(m[1]))?.[0], perGame = /\./.test(m[2]);
  const items = m[3].split(/\s*;\s*/).map((x) => x.match(/^([A-Z][\p{L}.'’ -]+?),\s*(\d{1,4}(?:\.\d)?)$/u)).filter(Boolean).map((x) => ({ name: x[1].trim(), said: +x[2] }));
  if (!stat || items.length < 2 || items.some((x) => /\./.test(String(x.said)) !== perGame)) return null;
  return { stat, perGame, items };
}
const PART_OF_SEASON = /\bsince\b|\b(?:over|in|across) (?:his|the|their) (?:last|past|previous|first)\b|\bin (?:October|November|December|January|February|March|April)\b|\bthis month\b|\bamong\b|\bat home\b|\bon the road\b|\bcareer\b|\blast season\b/i;
const foldName = (x) => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").replace(/\b(?:jr|sr|ii|iii|iv)\.?$/i, "").replace(/\s+/g, " ").trim().toLowerCase();
export function checkListedLeaders(lines, league) {
  if (!league?.players) return lines;
  const byName = new Map();
  for (const [id, p] of Object.entries(league.players)) { const k = foldName(p.name); byName.set(k, byName.has(k) ? null : { id, ...p }); }   // two players of one name: neither
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  for (const l of lines || []) {
    if (!l.playerId) continue;
    const c = listedLeaders(l.text);
    if (!c) continue;
    const off = c.items.map((x) => { const p = byName.get(foldName(x.name)); if (!p || !p.gp || p[c.stat] == null) return null; const now = c.perGame ? Math.round((10 * p[c.stat]) / p.gp) / 10 : p[c.stat]; return now === x.said ? null : { ...x, now }; }).filter(Boolean);
    if (!off.length) continue;
    const say = (v) => (c.perGame ? v.toFixed(1) : String(v));
    const note = `Count check: the box scores have ${off.map((x) => `${x.name} ${say(x.now)}`).join(", ")}${league.through ? ` through ${md(league.through)}` : ""}; the notes say ${off.map((x) => say(x.said)).join(", ")}.`;
    l.listedLeaders = off.map((x) => ({ name: x.name, said: x.said, now: x.now }));
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}
export function checkBehind(lines, { box = null, league = null } = {}) {
  const k = Object.fromEntries((box?.keys || []).map((x, i) => [x, i]));
  for (const l of lines || []) {
    if (l.countCheck || /check:|notes are behind/i.test(l.hook?.text || "")) continue;
    const add = (note) => { l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false }; };
    if (!l.playerId && league?.teams && (box?.team || typeof l.team === "string")) {
      const team = box?.team || l.team, c = teamCountClaim(l.text), got = c && teamCount(league, team, c.stat, c.min, c.under);
      // 0.333.8 (the 12/14/26 review, finding 1; his ruling 1 of 12/4): a club of teams recounted, and a date taken from the
      // paragraph moved up to the first game that has the feat
      const cc = c ? null : teamClubClaim(l.text), club = cc && teamClub(league, team, cc);
      if (club && club.mine) {
        if (club.have !== cc.said) { add(`Club check: the box scores have ${club.have} teams with ${cc.what} this season (${club.teams.slice(0, 12).join(", ")}${club.teams.length > 12 ? ", …" : ""}), not ${cc.said}.`); l.clubCount = { said: cc.said, have: club.have }; if (/^1 of \d+ this season$/.test(l.tag || "")) l.tag = `1 of ${club.have} this season`; }
        if (club.first && l.dated?.how === "paragraph" && l.dated.d < club.first) l.dated = { d: club.first, how: "box" };
      }
      // 0.364.0 (the 12/16 review, finding 7): a team's scoring over its last A games against the B games before: when the
      // last A are as printed and the number for the games before belongs to another count of games, the note says which
      { const ts = teamStretchClaim(l.text), have = ts && teamStretch(league, team, ts.a, ts.b);
        if (have && have.haveA === ts.saidA && have.before[ts.b] != null && have.before[ts.b] !== ts.saidB) {
          const fit = Object.entries(have.before).find(([, v]) => v === ts.saidB);
          add(fit ? `Count check: ${ts.saidB.toFixed(1)} is the ${fit[0]} games before those, not ${ts.b} (the ${ts.b} before average ${have.before[ts.b].toFixed(1)}).` : `Count check: the box scores have ${have.before[ts.b].toFixed(1)} points a game over the ${ts.b} games before those, not ${ts.saidB.toFixed(1)}.`);
          l.teamStretch = { said: ts.saidB, have: have.before[ts.b], games: fit ? +fit[0] : ts.b };
        } }
      if (got) {
        const what = c.stat === "opp" ? `games ${c.under ? `allowing under ${c.min}` : `allowing ${c.min}+`} points this season` : c.stat === "otov" ? `games forcing ${c.min}+ turnovers this season` : `games with ${c.min}+ ${WORD[c.stat] || { tov: "turnovers" }[c.stat] || c.stat} this season`;
        const placeNow = `${got.shared > 1 ? "tied for " : ""}${ordinal(got.rank)}`;
        const placeOff = c.place && !(c.place.said >= got.rank && c.place.said <= got.rank + got.shared - 1);
        if (got.have > c.said || (got.have === c.said && placeOff)) {
          // 0.370.66 (the 12/21 audit, finding 10): the teams ahead are named, and a tag that gave the place follows it
          const aheadT = c.place && placeOff && got.ahead?.length ? `; ahead: ${got.ahead.slice(0, 6).map((x) => `${x.team} ${x.n}`).join(", ")}${got.ahead.length > 6 ? ", …" : ""}` : "";
          add(`${got.have > c.said ? `The notes are behind: the box scores have ${got.have} ${what}, not ${c.said}` : `Rank check: the box scores have ${got.have} ${what}`}${c.place ? ` (${placeNow} in the NBA${aheadT}${placeOff ? `; the notes say ${c.place.tied ? "tied for " : ""}${ordinal(c.place.said)}` : ""})` : ""}.`);
          l.teamCount = { said: c.said, have: got.have, stat: c.stat, min: c.min, rank: got.rank, tie: got.shared > 1 };
          if (c.place && placeOff && /^(?:T-)?\d+(?:st|nd|rd|th) in NBA$|^(?:Leads|Most in) NBA$/.test(l.tag || "")) l.tag = got.rank === 1 && got.shared === 1 ? "Most in NBA" : `${got.shared > 1 ? "T-" : ""}${ordinal(got.rank)} in NBA`;
        } else if (got.have < c.said) {
          // 0.333.8 (finding 4: "the eighth time Phoenix has allowed under 100 points this season, moving 8-0" when it had
          // twice; the line is last January's): this season's box scores can't have produced the count, so the line is
          // another season's (trimLines), unless it names a game of this season
          l.tag = "Count check"; add(`Count check: the notes say ${c.said} ${what}; the box scores have ${got.have}.`);
          l.teamCount = { said: c.said, have: got.have, stat: c.stat, min: c.min, short: true };
        }
      }
    }
    // 0.363.0 (the 12/16 home page review, finding 7; his ruling 1 of 12/4, "it's still good to check and display the correct
    // information"): a player's count of games at one or two marks this season, and the place the sentence gives it in the
    // league, against every player's box scores. The notes' words stay; the note says the count and the place now.
    // 0.370.66 (the 12/21 audit, finding 10: Chicago's "Buzelis (17 blocks) ranks tied for second in the NBA in blocks in
    // December" at 18 and third; his ruling 1 of 12/4): a player's total in a named month of this season and its place in the
    // league, from every team's box scores. The notes' words stay; the note says the total and the place now.
    if (l.playerId && league?.teams) {
      const mc = monthTotalClaim(l.text), got = mc && monthRank(league, l.playerId, mc.stat, mc.month);
      if (got) {
        const mon = MONTH_NAME[mc.month - 1];
        const placeOff = mc.tied ? mc.said !== got.rank : !(mc.said >= got.rank && mc.said <= got.rank + got.shared - 1);
        const behind = mc.total != null && got.total > mc.total;
        if (behind || ((mc.total == null || got.total === mc.total) && placeOff)) {
          const ahead = got.ahead.slice(0, 5).map((a) => `${a.name} ${a.n}`).join(", "), thru = got.through ? ` through ${+got.through.slice(5, 7)}/${+got.through.slice(8, 10)}` : "";
          add(`${behind ? `The notes are behind: the box scores have ${got.total} ${WORD[mc.stat] || mc.stat} in ${mon}${thru}, not ${mc.total}` : `Rank check: the box scores have ${got.total} ${WORD[mc.stat] || mc.stat} in ${mon}${thru}`} (${got.shared > 1 ? "tied for " : ""}${ordinal(got.rank)} in the NBA${ahead ? `; ahead: ${ahead}${got.ahead.length > 5 ? ", …" : ""}` : ""}${placeOff ? `; the notes say ${mc.tied ? "tied for " : ""}${ordinal(mc.said)}` : ""}).`);
          l.monthRank = { stat: mc.stat, month: mc.month, said: mc.said, saidTotal: mc.total, total: got.total, rank: got.rank, tie: got.shared > 1 };
          if (placeOff && /^(?:T-)?\d+(?:st|nd|rd|th) in NBA$|^(?:Leads|Most in) NBA$|^T-1st in NBA$/.test(l.tag || "")) l.tag = got.rank === 1 && got.shared === 1 ? "Leads NBA" : `${got.shared > 1 ? "T-" : ""}${ordinal(got.rank)} in NBA`;
        } else if (mc.total != null && got.total < mc.total) { add(`Count check: the notes say ${mc.total} ${WORD[mc.stat] || mc.stat} in ${mon}; the box scores have ${got.total}.`); l.monthRank = { stat: mc.stat, month: mc.month, saidTotal: mc.total, total: got.total, short: true }; }
        continue;
      }
    }
    if (l.playerId && league?.teams) {
      // 0.370.75 (the 12/21/26 review, finding 1): each count in the sentence against its own part of the season: one said of a
      // month against that month, one said of the season against the season
      const claims = playerCountClaims(l.text), many = claims.length > 1, behind = [];
      for (const pc of claims) {
        const got = playerCount(league, l.playerId, pc.tests, pc.month);
        if (!got) continue;
        const thru = league.through ? ` through ${+league.through.slice(5, 7)}/${+league.through.slice(8, 10)}` : "";
        const what = `games with ${pc.tests.map((x) => `${x.min}+ ${WORD[x.stat] || x.stat}`).join(" and ")} ${pc.month ? `in ${MONTH_NAME[pc.month - 1]}${thru}` : "this season"}`;
        const placeNow = `${got.shared > 1 ? "tied for " : ""}${ordinal(got.rank)}`, ahead = got.ahead.slice(0, 5).map((a) => `${a.name} ${a.n}`).join(", ");
        // a place said as a tie is the tie's own place ("tied-fifth" with three players ahead is tied for 4th); a place said
        // alone fits anywhere in a tie (4th or 5th of two players level at 4th)
        const placeOff = pc.place && (pc.place.tied ? pc.place.said !== got.rank : !(pc.place.said >= got.rank && pc.place.said <= got.rank + got.shared - 1));
        // the tag is one of the sentence's places: with two counts, only the one it was made from moves it
        const tagIs = /^(?:Leads|Most in) NBA$|^T-1st in NBA$/.test(l.tag || "") ? 1 : +(/^(?:T-)?(\d+)(?:st|nd|rd|th) in NBA$/.exec(l.tag || "") || [])[1] || null;
        const stats = { said: pc.said, have: got.have, ...(pc.month ? { month: pc.month } : {}) };
        if (got.have > pc.said || (got.have === pc.said && placeOff)) {
          const where = pc.place ? ` (${placeNow} in the NBA${ahead ? `; ahead: ${ahead}${got.ahead.length > 5 ? ", …" : ""}` : ""}${placeOff ? `; the notes say ${pc.place.tied ? "tied for " : ""}${ordinal(pc.place.said)}` : ""})` : "";
          if (got.have > pc.said) behind.push(`${got.have} ${what}, not ${pc.said}${where}`); else add(`Rank check: the box scores have ${got.have} ${what}${where}.`);
          l.playerCount = { ...stats, rank: got.rank, tie: got.shared > 1 };
          if (pc.place && tagIs && (!many || tagIs === pc.place.said)) l.tag = got.rank === 1 && got.shared === 1 ? "Leads NBA" : `${got.shared > 1 ? "T-" : ""}${ordinal(got.rank)} in NBA`;
        } else if (got.have < pc.said) { l.tag = "Count check"; add(`Count check: the notes say ${pc.said} ${what}; the box scores have ${got.have}.`); l.playerCount = { ...stats, short: true }; }
      }
      if (behind.length) add(`The notes are behind: the box scores have ${behind.join(", and ")}.`);
    }
    // 0.333.8 (finding 1): "one of six players averaging …" against every player's season, when the sentence is about the
    // whole league and the whole season
    if (l.playerId && league?.players && l.type === "club" && l.facts?.thresholds?.length >= 2 && /\bthis season\b/i.test(l.text) && /\baverag/i.test(l.text)
      && !/\bamong\b|\brookies?\b|\bguards?\b|\bforwards?\b|\bcenters?\b|\breserves?\b|\bbench\b|\bsince\b|\b(?:last|past) \d+\b|\bunder (?:the age of )?\d\d\b|\bteenagers?\b|\b(?:East|West)(?:ern)?\b|\bmin(?:imum|\.)\b|%|\bpercent/i.test(l.text)) {
      const said = (/\bone of (?:only |just )?(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) players\b/i.exec(l.text) || [])[1], n = said ? ({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }[said.toLowerCase()] ?? +said) : null;
      // every mark in the sentence has to be one that was read ("2+ stocks (steals + blocks)" is not), and he has to be in
      // our own list: when he is not, our reading of the club is not the notes'
      const said2 = l.text.slice(l.text.search(/\baverag/i)).match(/\d+(?:\.\d+)?\+?\s+[A-Za-z3]/g) || [];
      const me = league.players[String(l.playerId)]?.name;
      const names = n && said2.length === l.facts.thresholds.length && !/\bcombined\b|\bor\b/i.test(l.text.replace(/\(steals \+ blocks\)/i, "")) ? playerClub(league, l.facts.thresholds) : null;
      // 0.370.134 (the 12/23/26 review, finding 1: "One of 10 players … averaging at least 22.0 PTS, 6.0 REB and 4.0 AST" got "the box
      // scores have 9, not 10", our 70% games floor having left out Scottie Barnes, 20 of 29): the notes' number is wrong only when it
      // is outside what the floor and no floor give
      const wide = names ? playerClub(league, l.facts.thresholds, 0).length : 0;
      if (names && names.length !== n && !(n > names.length && n <= wide) && me && names.includes(me)) { add(`Club check: the box scores have ${names.length} ${names.length === 1 ? "player" : "players"} at those marks this season (${names.slice(0, 8).join(", ")}${names.length > 8 ? ", …" : ""}), not ${n}.`); l.clubCount = { said: n, have: names.length }; }
    }
    if (l.playerId && box?.games && k.min != null) {
      const c = lastNClaim(l.text);
      const mine = c ? box.games.filter((g) => g.pl?.[String(l.playerId)]?.[k.min] > 0).sort((a, b) => a.d.localeCompare(b.d)).slice(-c.n).map((g) => g.pl[String(l.playerId)]) : [];
      // 0.338.0 (the 12/15/26 review, finding 5): a total over the stretch and a per-game abbreviation, each to the decimals printed
      // 0.370.51 (the 12/20 review, finding 2; "when a sentence gives two windows, check each number against its own window"):
      // a sentence with two windows is read apart from the one-window check below
      const two = c?.abbr && c.stats.some((s) => s.n && s.n !== c.n);
      if (two && c.stats.every((s) => k[s.stat] != null)) {
        const rowsOf = (id) => box.games.filter((g) => g.pl?.[id]?.[k.min] > 0).sort((a, b) => a.d.localeCompare(b.d)).map((g) => g.pl[id]);
        const over = (rows, s, w) => { const r = rows.slice(-w); if (r.length !== w) return null; const tot = r.reduce((a, x) => a + (x[k[s.stat]] || 0), 0), f = 10 ** s.dp; return s.kind === "tot" ? tot : Math.round((f * tot) / w) / f; };
        const read = (rows) => c.stats.map((s) => { const n = s.n || c.n, have = over(rows, s, n); return { ...s, n, have, fits: have === s.said, altFits: s.alt != null && over(rows, s, s.alt) === s.said }; });
        const his = rowsOf(String(l.playerId)), now = read(his);
        if (now.every((s) => s.have != null) && now.some((s) => !s.fits)) {
          const md = (x) => (x.dp ? x.have.toFixed(x.dp) : String(x.have));
          if (now.every((s) => s.fits || s.altFits)) {
            // every number is right for one of the sentence's own windows: the notes only print the wrong window beside it
            const a = now.find((s) => !s.fits), t0 = now.find((s) => s.kind === "tot" && s.stat === a.stat), short = over(his, { ...a, kind: "tot", dp: 0 }, a.n);
            add(`Window check: ${a.said.toFixed(a.dp)} ${a.word} a game is over his last ${a.alt} games (${t0.have} ${a.word}), which the box scores match; over his last ${a.n} they have ${short} (${md(a)} a game).`);
            l.lastN = { n: c.n, window: true, stats: now.map(({ stat, kind, said, have, n }) => ({ stat, kind, said, have, n })) };
          } else {
            const mates = l.how && l.how !== "named" ? Object.keys(box.names || {}).filter((id) => id !== String(l.playerId)).filter((id) => { const r = read(rowsOf(id)); return r.every((s) => s.have != null && (s.fits || s.altFits)); }) : [];
            // 0.370.75 (the 12/21/26 review, finding 1: Mitchell's "24 steals over his last 11 games and 2.00 steals a game over his
            // last 10, not 22 and 2.00"; its rule: "A number the hook doesn't change isn't listed as changed")
            const off = mates.length === 1 ? now : now.filter((s) => !s.fits);
            const say = off.map((s) => (s.kind === "tot" ? `${s.have} ${s.word} over his last ${s.n} games` : `${md(s)} ${s.word} a game over his last ${s.n}`)).join(" and "), was = off.map((s) => (s.kind === "tot" ? String(s.said) : s.said.toFixed(s.dp))).join(" and ");
            const high = now.some((s) => s.said > s.have);
            if (mates.length === 1) { add(`Whose line: the notes' ${was} are ${box.names[mates[0]]}'s last games in the box scores; for ${l.player} they have ${say}. The notes' "he" may be ${box.names[mates[0]]}.`); l.lastN = { n: c.n, mate: box.names[mates[0]], stats: now.map(({ stat, kind, said, have, n }) => ({ stat, kind, said, have, n })) }; }
            else { add(`${high ? "Count check" : "The notes are behind"}: the box scores have ${say}, not ${was}.`); if (high) l.tag = "Count check"; l.lastN = { n: c.n, stats: now.map(({ stat, kind, said, have, n }) => ({ stat, kind, said, have, n })) }; }
          }
        }
      } else if (c?.abbr && mine.length === c.n && c.stats.every((s) => k[s.stat] != null)) {
        const now = c.stats.map((s) => { const tot = mine.reduce((a, r) => a + (r[k[s.stat]] || 0), 0), f = 10 ** s.dp; return { ...s, have: s.kind === "tot" ? tot : Math.round((f * tot) / c.n) / f }; });
        if (now.some((s) => s.have !== s.said)) {
          const by = {}; for (const s of now) (by[s.stat] ??= {})[s.kind] = s;
          const offBy = Object.values(by).filter((o) => [o.tot, o.avg].some((x) => x && x.have !== x.said));   // 0.370.75: only a stat with a number that is off
          const say = (o) => o.tot && o.avg ? `${o.tot.have} ${o.tot.word} (${o.avg.have.toFixed(o.avg.dp)} a game)` : o.tot ? `${o.tot.have} ${o.tot.word}` : `${o.avg.have.toFixed(o.avg.dp)} ${o.avg.word} a game`;
          const was = (o) => o.tot && o.avg ? `${o.tot.said} (${o.avg.said.toFixed(o.avg.dp)})` : o.tot ? String(o.tot.said) : o.avg.said.toFixed(o.avg.dp);
          const over = now.some((s) => s.said > s.have);
          // 0.370.4 (the 12/17 review, finding 3: Gafford's "12 steals in his last four games" three days after the four
          // games that had 12): when one count is over ours and an earlier run of that many games this season had it,
          // the note says which, so the reader knows the line is an older stretch and not a miscount
          let earlier = "";
          const tots = now.filter((s) => s.kind === "tot");
          if (over && tots.length === 1 && now.length === 1) {
            const all = box.games.filter((g) => g.pl?.[String(l.playerId)]?.[k.min] > 0).sort((a, b) => a.d.localeCompare(b.d)), st = tots[0];
            for (let i = all.length - c.n - 1; i >= 0 && !earlier; i--) { const w = all.slice(i, i + c.n); if (w.reduce((a, g) => a + (g.pl[String(l.playerId)][k[st.stat]] || 0), 0) === st.said) earlier = ` He had ${st.said} in the ${c.n} games through ${+w[c.n - 1].d.slice(5, 7)}/${+w[c.n - 1].d.slice(8, 10)}.`; }
          }
          // 0.370.17 (the 12/18/26 review, finding 1: Donovan Mitchell's "a total of 21 STL over that stretch" filed under
          // Evan Mobley and "corrected" to Mobley's 6; its rule: "Hold the correction when another player on the team
          // matches the count exactly"): when he was not named in the sentence (a "He …" given to the paragraph's
          // player) and exactly one teammate's last games have every number the notes print, the line is not called
          // wrong. The note says whose numbers they are.
          let mate = null;
          if (over && l.how && l.how !== "named") {
            const fits = Object.keys(box.names || {}).filter((id) => id !== String(l.playerId)).filter((id) => {
              const gs = box.games.filter((g) => g.pl?.[id]?.[k.min] > 0).sort((a, b) => a.d.localeCompare(b.d)).slice(-c.n).map((g) => g.pl[id]);
              return gs.length === c.n && c.stats.every((st) => { const tot = gs.reduce((a, r) => a + (r[k[st.stat]] || 0), 0), f = 10 ** st.dp; return (st.kind === "tot" ? tot : Math.round((f * tot) / c.n) / f) === st.said; });
            });
            if (fits.length === 1) mate = fits[0];
          }
          if (mate) {
            add(`Whose line: over their last ${c.n} games the box scores have ${Object.values(by).map(was).join(" and ")} for ${box.names[mate]}, and ${Object.values(by).map(say).join(" and ")} for ${l.player}. The notes' "he" may be ${box.names[mate]}.`);
            l.lastN = { n: c.n, mate: box.names[mate], stats: now.map(({ stat, kind, said, have }) => ({ stat, kind, said, have })) };
          } else {
          add(`${over ? "Count check" : "The notes are behind"}: over his last ${c.n} games the box scores have ${offBy.map(say).join(" and ")}, not ${offBy.map(was).join(" and ")}.${earlier}`);
          if (over) l.tag = "Count check";
          l.lastN = { n: c.n, stats: now.map(({ stat, kind, said, have }) => ({ stat, kind, said, have })) };
          }
        }
      } else if (c && !c.abbr && mine.length === c.n) {
        const now = c.stats.map((s) => ({ ...s, have: Math.round((10 * mine.reduce((a, r) => a + (r[k[s.stat]] || 0), 0)) / c.n) / 10 }));
        if (now.some((s) => s.have !== s.said)) { add(`The notes are behind: over his last ${c.n} games the box scores have ${now.filter((s) => s.have !== s.said).map((s) => `${s.have.toFixed(1)} ${s.word}`).join(" and ")}.`); l.lastN = { n: c.n, stats: now.map(({ stat, said, have }) => ({ stat, said, have })) }; }
      }
    }
  }
  return lines;
}
// ---------- A game's date against the schedule (0.145.0) ----------
// The Wizards' notes, 11/24: "25 points … on 11/16 vs. HOU" and, two lines on, "25 points … on 11/15 vs. Houston". The
// game was 11/15. The text stays as printed (the user's rule, 11/16); the user wants every notes-vs-ESPN difference
// flagged, so the line says what the box scores have.
const TEAM_WORDS = Object.entries(TEAMS).flatMap(([tri, t]) => [[tri, tri], [tri, t.nick], ...(t.alt || []).map((a) => [tri, a]), ...(t.city === "LA" || t.city === "Los Angeles" ? [] : [[tri, t.city]])]);
const OPP_AT = new RegExp(`\\b(?:vs\\.?|versus|at|@|against)\\s+(?:the\\s+)?(${TEAM_WORDS.map(([, w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")})\\b`, "g");
const triOf = (w) => [...new Set(TEAM_WORDS.filter(([, x]) => x === w).map(([t]) => t))];
// "…in 22 consecutive games against Memphis": a run, then within a few words "against" and a team
const RUN_VS = new RegExp(`\\b(?:consecutive|straight)\\s+(?:[\\w+-]+\\s+){0,4}?(?:against|versus|vs\\.?)\\s+(?:the\\s+)?(${TEAM_WORDS.map(([, w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")})\\b`);
/** -> [{ said: "YYYY-MM-DD", opp }] for each date printed next to an opponent ("on 11/16 vs. HOU", "vs. BKN (11/8/26)"). */
const MON_N = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// 0.163.0: "On 11/23 in Phoenix, …" names the game by its city. Cities only (not "in Spurs history"), and never the
// team's own city: for the Suns, "in Phoenix" is a home game against somebody else.
const CITY_WORDS = Object.entries(TEAMS).filter(([, t]) => t.city && !/^(?:LA|Los Angeles)$/.test(t.city)).map(([tri, t]) => [tri, t.city]);
const IN_CITY = new RegExp(`\\bin\\s+(${CITY_WORDS.map(([, w]) => w).sort((x, y) => y.length - x.length).join("|")})\\b(?!\\s+(?:history|franchise|uniforms?|[A-Z]))`, "g");
// A date inside a list in parentheses ("…the third-highest paint-point total in the NBA this season (New Orleans: 80 points;
// Oct. 29 vs. Sacramento and Denver: 76 points; Nov. 4 vs. Toronto)") can be another team's game.
const inList = (t, at) => { const open = t.lastIndexOf("(", at), shut = t.lastIndexOf(")", at); if (open < 0 || shut > open) return false; const end = t.indexOf(")", at), inside = t.slice(open, end < 0 ? t.length : end); return /[;:]/.test(inside); };
export function datedGames(text, startYear, { own = null } = {}) {
  const t = plain(text), out = [];
  const opps = [...t.matchAll(OPP_AT)].map((m) => ({ at: m.index, end: m.index + m[0].length, tri: triOf(m[1]) })).filter((o) => o.tri.length === 1)
    .concat([...t.matchAll(IN_CITY)].map((m) => ({ at: m.index, end: m.index + m[0].length, tri: CITY_WORDS.filter(([, w]) => w === m[1]).map(([x]) => x) })).filter((o) => o.tri.length === 1 && o.tri[0] !== own));
  for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) {
    const mo = +m[1], d = +m[2];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    const yr = mo >= 8 ? startYear : startYear + 1;
    if (m[3] && +m[3].slice(-2) !== yr % 100) continue;   // another season
    // the nearest opponent within a few words either side
    const near = opps.map((o) => ({ o, gap: o.at >= m.index ? o.at - (m.index + m[0].length) : m.index - o.end })).filter((x) => x.gap <= 12).sort((a, b) => a.gap - b.gap)[0];
    if (near) out.push({ said: `${yr}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, opp: near.o.tri[0], listed: inList(t, m.index) });
  }
  // 0.159.0: a date written out ("in his first-career 20-point game versus Memphis (Nov. 24)", Charlotte's notes of 11/25;
  // the game was 11/23) is checked the same way.
  for (const m of t.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:[.,]?\s*((?:19|20)\d\d))?/gi)) {
    const mo = MON_N[m[1].slice(0, 3).toLowerCase()], d = +m[2];
    if (!mo || d < 1 || d > 31) continue;
    const yr = mo >= 8 ? startYear : startYear + 1;
    if (m[3] && +m[3] !== yr) continue;   // another season
    const near = opps.map((o) => ({ o, gap: o.at >= m.index ? o.at - (m.index + m[0].length) : m.index - o.end })).filter((x) => x.gap <= 12).sort((a, b) => a.gap - b.gap)[0];
    if (near) out.push({ said: `${yr}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, opp: near.o.tri[0], listed: inList(t, m.index) });
  }
  return out;
}
/** Lines naming a game on a date the box scores don't have against that opponent, when the team did play them a few days off. Mutates. */
export function checkDates(lines, box, past = null, comebacks = null) {
  const games = (box?.games || []).filter((g) => g.d && g.opp);
  if (!games.length) return lines;
  const startYear = Number([...games].sort((a, b) => (a.d < b.d ? -1 : 1))[0].d.slice(0, 4));
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  for (const l of lines || []) {
    for (const { said, opp, listed } of datedGames(l.text, startYear, { own: box?.team || null })) {
      if (games.some((g) => g.d === said && g.opp === opp)) continue;
      const real = games.filter((g) => g.opp === opp && days(g.d, said) <= 3).sort((a, b) => days(a.d, said) - days(b.d, said))[0];
      // 0.237.0 (the user, 12/4, of the Spurs' "Devin Vassell now ranks FOURTH in franchise history in made threes, passing
      // Matt Bonner on 11/26 in Portland": the Spurs were at Portland on 11/26/25; this season's game there was 11/25):
      // the team played that opponent on that very day last season and not this season: it is last season's game
      const prev = `${+said.slice(0, 4) - 1}${said.slice(4)}`, then = (past || []).find((g) => g.d === prev && g.opp === opp);
      if (then && !l.dateCheck && !listed) {
        const note = `Date check: the ${TEAMS[opp]?.nick || opp} game on ${md(said)} was last season's (${md(prev)}/${prev.slice(2, 4)})${real ? `; this season's was ${md(real.d)}` : ""}.`;
        l.dateCheck = { said, actual: real?.d || null, opp, otherSeason: true, lastSeason: prev };
        l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
        break;
      }
      if (!real) {
        // 0.163.0: the team played somebody else that day, and not this opponent within three days: the game is another
        // season's. San Antonio's notes of 11/25/26 still carried "On 11/23 in Phoenix, Julian Champagnie set a new career
        // high with 12 rebounds" from 2025-26 (on 11/23/26 the Spurs were in Sacramento; his high this season is 8).
        const that = games.find((g) => g.d === said);
        // 0.338.0 (the 12/15/26 review, finding 3: the Spurs' "a 24-point deficit vs. the Clippers on Dec. 3", a game of 12/13;
        // San Antonio didn't play on 12/3): no game that day, none last season on it, and one game against that opponent this
        // season before the line's date: that one is the game
        // When the sentence is a comeback ("from a 24-point deficit"), the game is the one Game Flow has with that deficit
        // against that opponent (docs/data/flowstats.json leads.<team>.comebacks), whatever the number of games against them.
        const vs = games.filter((g) => g.opp === opp), lastPlayed = games.reduce((a, g) => (g.d > a ? g.d : a), "");
        const down = +(/\b(?:back from|erased|overc(?:a|o)me|rall(?:y|ied|ying) from) (?:a |an )?(\d{1,2})-point (?:deficit|hole)\b|\btrail(?:ed|ing) by (\d{1,2})\b/i.exec(plain(l.text)) || []).slice(1).find(Boolean) || 0;
        const cb = down ? (comebacks || []).filter((c) => c.opp === opp && c.down === down && c.date) : [];
        const one = cb.length === 1 ? cb[0].date : vs.length === 1 && !down ? vs[0].d : null;
        if (!that && one && said < lastPlayed && !(past || []).some((g) => g.d === prev && g.opp === opp) && !l.dateCheck && !listed) {
          const note = `Date check: the box scores have the ${TEAMS[opp]?.nick || opp} game on ${md(one)}, not ${md(said)}.`;
          l.dateCheck = { said, actual: one, opp, only: true };
          l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
          break;
        }
        if (that && that.opp !== opp && !l.dateCheck && !listed) {
          const note = `Date check: on ${md(said)} this season the box scores have the ${TEAMS[that.opp]?.nick || that.opp}, not the ${TEAMS[opp]?.nick || opp}: this reads as an earlier season's game.`;
          l.dateCheck = { said, actual: null, opp, played: that.opp, otherSeason: true };
          l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
          break;
        }
        continue;
      }
      const note = `Date check: the box scores have the ${TEAMS[opp]?.nick || opp} game on ${md(real.d)}, not ${md(said)}.`;
      l.dateCheck = { said, actual: real.d, opp };
      l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
      break;
    }
  }
  return lines;
}

/**
 * 0.163.0: a team record said in passing that the results have moved past. Memphis's notes of 11/25/26: "Memphis moved to
 * 2-0 against Golden State this season and 12-4 overall, the team's best start since the 2014-15 season"; the Grizzlies
 * were 12-4 after 11/19 and are 13-5. The text stays as printed; the line says when that record was true and what it is
 * now, and that day is the line's date for the age rule. Only a record said as the whole season's ("12-4 overall",
 * "8-2 on the season") that the results show at exactly that many games, with games played since. Mutates.
 */
const REC_SAID = /\b(?:mov(?:ed|ing|es)|improv(?:ed|ing|es)|f(?:ell|alling|alls)|dropp?(?:ed|ing|s)|(?:ran|pushed|upped|evened) (?:its|their) record|(?:are|is) now)\b[^.;]{0,90}?(?<![\d-])(\d{1,2})-(\d{1,2})(?=\s+(?:overall|on the (?:season|year)|for the season)\b)/i;
/**
 * 0.170.0: one player's place in one stat, given two ways in the same notes ("Amongst all NBA centers, Sharpe currently
 * ranks seventh in APG (4.1)…" and "…a career-high 4.1 assists per game, which ranks 6th among NBA centers this season",
 * Brooklyn 11/27). Both lines stay as printed; each gets a note that the other says otherwise. Only when the two share
 * the group, the stat and the figure itself, so two different lists are never set against each other.
 */
const RANK_TAG = /^(?:T-)?(\d+)(?:st|nd|rd|th) (among [a-z]+|in NBA)$/;
const RANK_STATS = [["ast", /\bassists?\b|\bapg\b/i], ["reb", /\brebound|\brpg\b/i], ["pts", /\bpoints?\b|\bppg\b|\bscoring\b/i], ["stl", /\bsteals?\b|\bspg\b/i], ["blk", /\bblocks?\b|\bbpg\b/i],
  ["fg3", /\bthree|\b3-point|\b3pm\b|\b3fg/i], ["fg", /\bfield goal|\bfg%/i], ["ft", /\bfree throw|\bft%/i]];
export function checkRanksAgree(box, lines, league = null) {
  if (lines === undefined && Array.isArray(box)) { lines = box; box = null; }   // older callers: checkRanksAgree(lines)
  const seen = [];
  for (const l of lines || []) {
    const m = l.playerId && RANK_TAG.exec(l.tag || "");
    if (!m) continue;
    const t = plain(l.text), stats = RANK_STATS.filter(([, re]) => re.test(t)).map(([k]) => k);
    if (stats.length !== 1) continue;
    seen.push({ l, rank: +m[1], key: `${l.playerId}|${m[2]}|${stats[0]}`, figures: new Set(t.match(/\b\d{1,3}\.\d\b/g) || []) });
  }
  // 0.203.0 (the user, 11/30, of Day'Ron Sharpe's "6th among NBA centers" and "fifth in APG (4.1) and sixth in total assists
  // (77)": "are you not able to check the stats … if he currently has 77 assists, then that is the most recent"): which line
  // is current, from the box scores. Each line's figures are set against his numbers now (a game to one decimal, and in all);
  // the line that matches more of them is the current one, and only the other is flagged, as likely written earlier.
  const now = (id, stat) => {
    if (!box?.keys || !box.games) return null;
    const K = Object.fromEntries(box.keys.map((k, i) => [k, i])), key = { ast: "ast", reb: "reb", pts: "pts", stl: "stl", blk: "blk", fg3: "fg3m" }[stat];
    if (key == null || K[key] == null) return null;
    const mine = box.games.filter((g) => g.pl?.[id] && (g.pl[id][K.min] > 0 || (g.z || []).includes(String(id)))).map((g) => g.pl[id]);   // 0.285.0: a few-seconds game is a game played
    if (!mine.length) return null;
    const tot = mine.reduce((a, r) => a + (r[K[key]] || 0), 0);
    return { total: tot, avg: (Math.round((tot / mine.length) * 10) / 10).toFixed(1) };
  };
  const fresh = (x, stat) => { const n = now(x.l.playerId, stat); if (!n) return 0; const t = plain(x.l.text); return (x.figures.has(n.avg) ? 1 : 0) + (new RegExp(`\\(${n.total}\\)|\\b${n.total} (?:total|assists|rebounds|points|steals|blocks|threes)\\b`, "i").test(t) ? 1 : 0); };
  // 0.285.0 (the 12/7 home page review, finding 8: Indiana's "Ranks seventh in the NBA in assists with 7.5 per game." and
  // "He currently ranks eighth in the NBA this season with 7.5 assists per game.", each flagged by the other: "one claim is
  // said twice … so the reader gets no answer"): when neither line is the fresher one, the two say one number at two
  // places, and the place is settled by our own count: his place in the NBA's per-game list (players in 70% of their
  // team's games; career.js perGameRank), when the figure the lines share is his average now. The line that stays says
  // the other place and ours, and its tag is ours; a copy that adds no number of its own is marked (rankCheck.twin) and
  // trimLines lists it as trimmed. Only "in NBA" places: a place among a group (centers, rookies) has no list of ours to
  // settle it, and stays flagged both ways as before.
  const settled = new Set();
  const STAT_KEY = { ast: "ast", reb: "reb", pts: "pts", stl: "stl", blk: "blk", fg3: "fg3m" };
  if (league?.players && league.games) for (const a of seen) {
    if (settled.has(a)) continue;
    const b = seen.find((x) => x !== a && !settled.has(x) && x.key === a.key && x.rank !== a.rank && [...x.figures].some((f) => a.figures.has(f)));
    const [, group, stat] = a.key.split("|");
    if (!b || group !== "in NBA" || !STAT_KEY[stat] || fresh(a, stat) !== fresh(b, stat)) continue;
    const r = perGameRank(league, a.l.playerId, STAT_KEY[stat]);
    if (!r || !a.figures.has(r.avg) || !b.figures.has(r.avg)) continue;
    const fits = (x) => x.rank >= r.rank && x.rank <= r.rank + r.shared - 1;
    // Which line stays (the user, 12/2, of a note said in more than one place: "once is good for a note if it's duplicative
    // in more than one spot, but … we don't want to lose what could be impactful information"): a copy is dropped only
    // when every number it states, its own place aside, is in the other line. When each line has a number the other
    // lacks, both stay, and both carry the answer.
    const adds = (x, y) => { const mine = numbersIn(x.l.text), theirs = numbersIn(y.l.text); mine.delete(String(x.rank)); return [...mine].some((n) => !theirs.has(n)); };
    const aAdds = adds(a, b), bAdds = adds(b, a);
    const keep = !bAdds && !aAdds ? (fits(b) && !fits(a) ? b : a) : !bAdds ? a : !aAdds ? b : null;
    const place = `${r.shared > 1 ? "tied for " : ""}${ordinal(r.rank)}`, ahead = r.ahead.slice(0, 8).map((x) => `${x.name} ${x.avg}`).join(", ");
    const note = (other) => `Rank check: these notes also give this as ${ordinal(other.rank)}; the box scores have him ${place} at ${r.avg} a game, among players in ${Math.round(PER_GAME_SHARE * 100)}% of their team's games${league.through ? `, through ${+league.through.slice(5, 7)}/${+league.through.slice(8, 10)}` : ""}${ahead ? ` (ahead: ${ahead}${r.ahead.length > 8 ? ", …" : ""})` : ""}.`;
    const answer = (x, other) => {
      x.l.rankCheck = { said: x.rank, other: other.rank, current: null, ours: r.rank };
      x.l.hook = x.l.hook ? { ...x.l.hook, text: `${x.l.hook.text ? x.l.hook.text + " " : ""}${note(other)}` } : { text: note(other), live: false };
      if (!fits(x)) x.l.tag = `${r.shared > 1 ? "T-" : ""}${ordinal(r.rank)} in NBA`;
    };
    if (keep) { const drop = keep === a ? b : a; answer(keep, drop); drop.l.rankCheck = { said: drop.rank, other: keep.rank, current: null, ours: r.rank, twin: true }; }
    else { answer(a, b); answer(b, a); }
    settled.add(a); settled.add(b);
  }
  for (const a of seen) {
    if (settled.has(a)) continue;
    const b = seen.find((x) => x !== a && !settled.has(x) && x.key === a.key && x.rank !== a.rank && [...x.figures].some((f) => a.figures.has(f)));
    if (!b) continue;
    const stat = a.key.split("|")[2], fa = fresh(a, stat), fb = fresh(b, stat);
    if (fa > fb) continue;   // this one is the current one: the other line carries the flag
    const n = now(a.l.playerId, stat);
    const note = fb > fa && n
      ? `Rank check: another line in these notes has this at ${ordinal(b.rank)}, with his numbers now (${n.avg} a game, ${n.total} in all); this one looks older.`
      : `Rank check: another line in these notes has this at ${ordinal(b.rank)}, not ${ordinal(a.rank)}.`;
    a.l.rankCheck = { said: a.rank, other: b.rank, current: fb > fa ? b.rank : null };
    a.l.hook = a.l.hook ? { ...a.l.hook, text: `${a.l.hook.text ? a.l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}

export function checkRecordSaid(lines, box) {
  const games = (box?.games || []).filter((g) => g.d && g.pf != null && g.pa != null).sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!games.length) return lines;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, nick = TEAMS[box.team]?.nick || box.team || "team";
  const rec = (n) => { const w = games.slice(0, n).filter((g) => g.pf > g.pa).length; return [w, n - w]; };
  const [cw, cl] = rec(games.length);
  for (const l of lines || []) {
    const m = REC_SAID.exec(plain(l.text));
    if (!m) continue;
    const W = +m[1], L = +m[2], n = W + L;
    if (n < 1 || n >= games.length) continue;
    const [w, lo] = rec(n);
    if (w !== W || lo !== L) continue;
    const note = `Record check: the ${nick} were ${W}-${L} after ${md(games[n - 1].d)}; they are ${cw}-${cl} now.`;
    l.recordCheck = { said: `${W}-${L}`, asOf: games[n - 1].d, now: `${cw}-${cl}` };
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}

/**
 * 0.113: "Active streak" is said only of a count the box scores or the results agree with tonight. Every other
 * streak line keeps its number and is marked as the notes' own: "Streak · 176 (notes)".
 */
function notCalledActive(lines) {
  for (const l of lines) {
    if (l.type !== "streak" || !/^Active streak/.test(l.tag || "")) continue;
    const ok = (l.streakNow && l.streakNow.now === l.streakNow.said) || (l.teamStreakNow && l.teamStreakNow.now === l.teamStreakNow.said);
    if (!ok) l.tag = `${l.tag.replace(/^Active streak/, "Streak")} (notes)`;
  }
  return lines;
}

// ---------- A streak the notes count, against the box scores (0.76) ----------
// The user, 11/16: the Knicks' notes carried "his eighth consecutive double-double to start the season" and "a
// double-double in nine straight games to start the season" on a night Towns' streak stood at 12. Recaps of older
// games stay in the notes; the box scores know the count as of tonight.
const COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
const CNT = `(\\d{1,3}(?:st|nd|rd|th)?|${Object.keys(COUNT).join("|")})`;
const countOf = (w) => COUNT[w.toLowerCase()] ?? (parseInt(w, 10) || null);
const RUN = "(?:consecutive|straight)";
// 0.370.130 (the 12/26 review, item 9: Chicago's "Has scored 10-plus points in a career-long 14 consecutive games (11/23-12/23)"
// read as nothing to check): the run may be called career-long, season-long or a record before its count
const SPAN = `(?:each of )?(?:his |her |the |an? )?(?:(?:career|season)-(?:long|high|best|longest) |(?:franchise|team|club)-record )?(?:first |last |past )?${CNT} ${RUN} (?:games|contests|outings)`;
const STREAK_STAT = "(points?|rebounds?|assists?|steals?|blocks?|three-pointers|3-pointers|threes)";
const DOUBLES = [["dd", "double-doubles?", 2], ["td", "triple-doubles?", 3]];
// 0.145.0: "made three three-pointers for the third straight game", "recorded a double-double for the fifth consecutive
// game", "grabbed 10 rebounds in his fourth straight game", "… for the fourth game in a row".
const DID = "(?:made|hit|knocked down|drained|scored|recorded|posted|had|grabbed|pulled down|dished out|dished|handed out|tallied|logged|notched|registered|collected)";
const NTH_GAME = new RegExp(`\\b${DID}\\s+(?:at least\\s+|an?\\s+)?${CNT}?(?:\\+|-plus| or more)?\\s*(${STREAK_STAT.slice(1, -1)}|double-doubles?|triple-doubles?)\\s+(?:for|in)\\s+(?:the|a|his|her)\\s+${CNT}\\s+(?:${RUN}\\s+(?:game|contest|outing)|(?:game|contest|outing) in a row)\\b`, "i");
// A date, a weekday or "last night" in the line: it is about that night.
const DATED = /\b\d{1,2}\/\d{1,2}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\blast night\b/i;

// ---------- A games-played run the notes count, against ours (0.146.0) ----------
// The user, 11/24: the notes' own games-played lines should be held to the same count as the rest of the site ("using a
// selfcheck is one way to assure consistency"). Our count: src/records/featboards.js gamesPlayedRuns (0.142.6), every
// active run, in featlive.json's gpRuns as the last build left it (through last night, as the notes are).
const PLAYED = "(?:has|have)\\s+(?:now\\s+|also\\s+)?(?:played|appeared)\\s+in";   // present: "played in 179 … to start his career" (WAS, Carrington) is a closed run
const GP_SAID = [
  new RegExp(`\\b${PLAYED}\\s+(?:each of\\s+)?(?:his|the|a|an)?\\s*(?:last|past|first)?\\s*${CNT}\\s+${RUN}\\s+(?:regular[- ]season\\s+)?(?:games|contests)`, "i"),
  new RegExp(`\\b${CNT}\\s+${RUN}\\s+(?:regular[- ]season\\s+)?games\\s+played\\b`, "i"),
  new RegExp(`\\b${CNT}[- ]game\\s+(?:games[- ]played|iron[- ]?man|consecutive[- ]games(?:[- ]played)?)\\s+streak`, "i"),
];
/** 0.340.0: the run of starts a line states as current ("Has started 113 consecutive regular season games"): -> n or null. */
export function statedStartRun(text) {
  const t = plain(text);
  if (/\b(?:snapped|ended|came to an end|was halted|last season|in 20(?:0\d|1\d|2[0-5])-\d\d|to (?:start|open) (?:his|the) career)\b/i.test(t)) return null;
  const m = t.match(new RegExp(`\\b(?:has|have)\\s+(?:now\\s+)?started\\s+(?:each of\\s+)?(?:his|the)?\\s*(?:last|past)?\\s*${CNT}\\s+${RUN}\\s+(?:regular[- ]season\\s+)?(?:games|contests)\\b`, "i"));
  const n = m && countOf(m[1]);
  return n >= 2 ? n : null;
}
/** The games-played run a line states as current: -> n, or null (a run that ended, or another season's, is history). */
export function statedPlayedRun(text) {
  const t = plain(text);
  if (/\b(?:snapped|ended|came to an end|was halted|last season|in 20(?:0\d|1\d|2[0-5])-\d\d)\b/i.test(t)) return null;
  if (/\b(?:first|last|past)\s+\S+\s+(?:consecutive|straight)\b/i.test(t) && !/\b(?:played|appeared)\s+in\s+(?:each of\s+)?(?:his|the)\s+(?:last|past)\b/i.test(t)) return null;
  for (const re of GP_SAID) { const m = t.match(re); const n = m && countOf(m[1]); if (n >= 2) return n; }
  return null;
}
/** Lines whose games-played run differs from ours get a hook saying so; the line keeps the notes' words. runs: [[id, n, last]]. */
export function checkGamesPlayed(lines, runs) {
  if (!Array.isArray(runs) || !runs.length) return lines;
  const R = new Map(runs.map(([id, n, last]) => [String(id), { n, last }]));
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  for (const l of lines || []) {
    if (!l.playerId || l.guessed) continue;
    const said = statedPlayedRun(l.text);
    // 0.340.0 (the 12/15/26 review, finding 8: Portland's "Has started 113 consecutive regular season games" for Camara, who has
    // played 111 straight and started each, the game of 4/4/25 at Chicago missed: the user, with Basketball Reference): a run
    // of starts longer than his run of games played can't be; a shorter one can't be checked (no starts in the career logs)
    if (!said) {
      const st = statedStartRun(l.text), r = st ? R.get(String(l.playerId)) : null;
      if (st && r && st > r.n) {
        l.gpCheck = { said: st, now: r.n, last: r.last, starts: true };
        const note = `Games check: our box scores count ${r.n} straight games played through ${md(r.last)}, so not ${st} straight starts.`;
        l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
      }
      continue;
    }
    const r = R.get(String(l.playerId));
    const now = r ? r.n : 0;
    l.gpCheck = { said, now, last: r?.last || null };
    if (now === said) continue;
    const note = r ? `Games check: our box scores count ${now} straight games played through ${md(r.last)}, not ${said}.` : `Games check: our box scores have no current run of games played for him (the notes say ${said}).`;
    l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}` } : { text: note, live: false };
  }
  return lines;
}

/**
 * The streak a line counts, when it is one the box scores can count too: a double-double or triple-double streak,
 * or "N straight games with X+ points". -> { n, key, test(row, k) } or null. Only present-tense lines: a streak
 * that "ended" or "snapped", or one from another season, is history and is left as written.
 */
// 0.364.0 (the 12/16 home page review, finding 11: "From Oct. 30-Nov. 24, Desmond Bane made 3+ three-point field goals in 12
// consecutive games, setting a franchise record", tagged an active streak and told "It is longer now, or over" 18 days after
// it ended): a run or span printed with the date it ended is finished. It is a happening of that date, not a streak.
export const CLOSED_SPAN = /\bfrom (?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}|\d{1,2}\/\d{1,2})\s*(?:[-–]|to|through|until)\s*(?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? )?\d{1,2}(?:\/\d{1,2})?\b/i;
// 0.370.78 (the home page review of 12/22, finding 1: Toronto's "Made career-high 20 consecutive starts (Oct. 25 - Dec. 7)." for
// Ja'Kobe Walter, who came off the bench on 12/10, got "Streak · 20 (notes)" and "21 if he plays tonight"; its rule: "A dated span
// '(Mon. D - Mon. D)' closes a run"): a run told in the past with the span of dates it ran, in brackets, is over. A bracketed span
// beside a present-tense telling ("has scored 20+ in seven straight games (Nov. 20 - Dec. 10)") may end with his last game, and is
// left to the box scores.
const MON_DAY = "(?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\\.? \\d{1,2}|\\d{1,2}\\/\\d{1,2})";
export const PAREN_SPAN = new RegExp(`\\(\\s*${MON_DAY}(?:,? (?:19|20)\\d\\d)?\\s*(?:[-–]|to|through)\\s*(?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\\.? )?\\d{1,2}(?:\\/\\d{1,2}(?:\\/\\d{2,4})?)?(?:,? (?:19|20)\\d\\d)?\\s*\\)`, "i");
/** A finished run: "from Oct. 30-Nov. 24 …", or a past-tense telling with its dates in brackets. */
export const closedSpan = (t) => CLOSED_SPAN.test(t) || (PAREN_SPAN.test(t) && !PRESENT.test(t));
// 0.370.130 (the 12/26 review, item 9, the user of Tre Jones's "12 consecutive games of double-digit scoring off the bench
// during this span" beside 14 straight in his game log: "the this span in the note is hindering the total length of the
// streak"): a run "off the bench" or "as a starter" is a run over those games only (the Bulls count 12 across two starts),
// so it is counted there, it has its own key (it is not an older count of the plain run), and the line says both.
const RUN_BENCH = /\boff the bench\b|\bas a (?:reserve|sub(?:stitute)?)\b|\bin a (?:reserve|bench) role\b/i;
const RUN_STARTS = /\bas a starter\b|\bin (?:his|her) starts\b/i;
export function statedStreak(text) {
  const st = statedRun(text);
  if (!st) return st;
  // 0.370.135 (the 12/8/26 review, finding 1: "Made at least one three-pointer in 23 straight outings, and … 19 straight games off the
  // bench" was checked as 23 off the bench and called over): with two runs in a sentence, "off the bench" belongs to the one it follows
  const t0 = plain(text), at = [...t0.matchAll(new RegExp(`\\b${CNT} ${RUN}\\b`, "gi"))], mine = at.length > 1 ? at.findIndex((m) => countOf(m[1]) === st.n) : -1;
  const t = mine >= 0 ? t0.slice(mine ? at[mine].index : 0, at[mine + 1]?.index ?? t0.length) : t0, bench = RUN_BENCH.test(t), starts = RUN_STARTS.test(t);
  if (bench && starts) return null;   // both named: whose games the count is over can't be told
  if (bench) st.part = { key: "bench", say: "off the bench", test: (row, k) => k.starter != null && row[k.starter] !== 1 };
  if (starts) st.part = { key: "starts", say: "as a starter", test: (row, k) => k.starter != null && row[k.starter] === 1 };
  if (st.part) { st.key = `${st.key}|${st.part.key}`; st.label = `${st.label} ${st.part.say}`; }
  return st;
}
function statedRun(text) {
  // the 12/26/26 review, finding 6 ("at least 5+ rebounds in each of his last 10 games", 14 straight by then): "in each of his last
  // N games" is N straight games
  const t = plain(text).replace(new RegExp(`\\b(in each of (?:his|her) (?:last|past) ${CNT}) (?=(?:games|contests|outings)\\b)`, "i"), "$1 straight ");
  if (/\b(?:snapped|ended|came to an end|was halted|last season|in 20(?:0\d|1\d|2[0-5])-\d\d)\b/i.test(t) || closedSpan(t)) return null;
  // 0.145.0: "Made three three-pointers for the third straight game, tying the longest streak of his career." (WAS notes,
  // 11/24): no "has", no date, so it read as nothing to check and sat at #4 in the briefing a week after the run had
  // ended. A line with no date that says what he did "for the Nth straight game" is a claim about now. A dated one
  // ("… for the second game in a row on 11/20 at Chicago") is a recap of that night and is left as written.
  if (!DATED.test(t)) {
    const m = t.match(NTH_GAME);
    if (m) {
      const n = countOf(m[3]), word = m[2].toLowerCase();
      const dbl = DOUBLES.find(([, w]) => new RegExp(`^${w}$`, "i").test(word));
      if (n >= 2 && dbl) return { n, key: dbl[0], label: dbl[0] === "dd" ? "double-doubles" : "triple-doubles", test: (row, k) => ["pts", "reb", "ast", "stl", "blk"].filter((x) => row[k[x]] >= 10).length >= dbl[2] };
      const min = m[1] ? countOf(m[1]) : null;
      const stat = !dbl && statKey(/^3|three/i.test(word) ? "threes" : word.replace(/s$/, "") + "s");
      if (n >= 2 && min && stat) return { n, key: `${stat}${min}`, label: `games with ${min}+ ${WORD[stat]}`, test: (row, k) => row[k[stat]] >= min };
    }
  }
  if (!/\bto (?:start|open|begin) (?:the|this|his|a) (?:season|campaign|year)\b|\b(?:has|have) (?:now |also )?(?:recorded|posted|scored|registered|tallied|had|notched|logged|grabbed|made|hit|dished|knocked down|drained|connected on|converted|pulled down|handed out)\b|\bactive\b|\bthis season\b|\bcurrent\b|\b(?:recorded|posted|notched|registered|logged|tallied) (?:his|her)\b|\bextend(?:ed|s|ing)?\b|\bin (?:each of )?(?:his|the) (?:last|past)\b/i.test(t)) return null;
  for (const [key, word, need] of DOUBLES) {
    if (key === "dd" && /triple-double/i.test(t)) continue;
    const m = t.match(new RegExp(`\\b${CNT} ${RUN} (?:games? with (?:an? )?)?${word}`, "i")) || t.match(new RegExp(`\\b${word} in ${SPAN}`, "i"))
      || t.match(new RegExp(`\\b${CNT}-game ${word.replace("s?", "")} streak`, "i"))
      // 0.170.0: "recorded his 16th double-double to start the season" (the Knicks, 11/27, beside "a double-double in nine
      // straight games to start the season" on a night the run stood at 17): an ordinal, so it is the run's length
      || t.match(new RegExp(`\\b(?:his|her) (\\d{1,3}(?:st|nd|rd|th)|${Object.keys(COUNT).filter((w) => /(?:st|nd|rd|th)$/.test(w)).join("|")}) ${word} to (?:start|open|begin) (?:the|this|his|her) (?:season|campaign|year)\\b`, "i"));
    const n = m && countOf(m[1]);
    if (n) return { n, key, label: key === "dd" ? "double-doubles" : "triple-doubles", test: (row, k) => ["pts", "reb", "ast", "stl", "blk"].filter((x) => row[k[x]] >= 10).length >= need };
  }
  // 0.113: "both a block and a steal in 10 straight games"
  const bs = t.match(new RegExp(`\\b(?:both )?(?:a|at least one) (?:block|steal) and (?:a|at least one|one) (?:steal|block) in ${SPAN}`, "i"));
  if (bs && countOf(bs[1])) return { n: countOf(bs[1]), key: "blkstl", label: "games with a block and a steal", test: (row, k) => row[k.stl] >= 1 && row[k.blk] >= 1 };
  // 0.170.0: "at least one triple in 17 straight games" (Atlanta, 11/27): a made three every game, said without a number
  // 0.370.133: "has grabbed 2+ offensive rebounds in 11 straight games" (Brooklyn, 12/26), read as nothing to check
  const orb = t.match(new RegExp(`\\b(\\d{1,2})(?:\\+|-plus| or more) offensive (?:rebounds|boards) in ${SPAN}`, "i"));
  if (orb && countOf(orb[2])) return { n: countOf(orb[2]), key: `oreb${+orb[1]}`, label: `games with ${+orb[1]}+ offensive rebounds`, test: (row, k) => row[k.oreb] >= +orb[1] };
  const one3 = t.match(new RegExp(`\\b(?:at least (?:one|1|a)|a|one) (?:made )?(?:three-pointer|3-pointer|three|triple|trey|(?:3|three)-point field goal)s? in ${SPAN}`, "i"));
  if (one3 && countOf(one3[1])) return { n: countOf(one3[1]), key: "fg3m1", label: "games with a made three", test: (row, k) => row[k.fg3m] >= 1 };
  // 0.176.0: "Has knocked down consecutive triples in eight straight games" (Phoenix, 11/27, of Collin Gillespie, two
  // days after an 0-for-4): more than one made three every game. It read as nothing to check, so it carried no tag and
  // the user could not tell a checked line from a copied one. "Multiple", "two or more" and "2+" say the same.
  const many3 = t.match(new RegExp(`\\b(?:multiple|consecutive|back-to-back|two or more|two-plus|at least two|2\\+|2 or more) (?:made )?(?:three-pointers|3-pointers|threes|triples|treys|(?:3|three)-point field goals|3s) in ${SPAN}`, "i"));
  if (many3 && countOf(many3[1])) return { n: countOf(many3[1]), key: "fg3m2", label: "games with 2+ made threes", test: (row, k) => row[k.fg3m] >= 2 };
  // 0.370.135 (the 12/19 and 12/21 reviews: "extended his career-best streak of 30-point games to four", over since 12/19, read as nothing)
  const ext = t.match(new RegExp(`\\b(?:streak|run) of (\\d{1,2})(?:\\+|-plus)?-(point|rebound|assist) games to ${CNT}\\b`, "i"));
  if (ext && countOf(ext[3])) { const s = { point: "pts", rebound: "reb", assist: "ast" }[ext[2].toLowerCase()]; return { n: countOf(ext[3]), key: `${s}${+ext[1]}`, label: `games with ${+ext[1]}+ ${WORD[s]}`, test: (row, k) => row[k[s]] >= +ext[1] }; }
  // "30+ points in five straight games", "five straight games with at least 30 points", "five straight 30-point games"
  let m = t.match(new RegExp(`\\b(\\d{1,2})(?:\\+|-plus| or more) ${STREAK_STAT} in ${SPAN}`, "i"));
  let min = m && +m[1], word = m && m[2], n = m && countOf(m[3]);
  // 0.363.0 (the 12/16 review, finding 7: Garland's "six straight games with at least seven assists", seven by the box scores,
  // got no note): the mark may be a word ("at least seven assists")
  if (!m && (m = t.match(new RegExp(`\\b${CNT} ${RUN} (?:games|contests|outings) (?:with|scoring|of|recording) (?:at least )?(\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)(\\+|-plus| or more)? ${STREAK_STAT}`, "i"))) && (m[3] || /at least/i.test(m[0]))) { n = countOf(m[1]); min = countOf(m[2]); word = m[4]; }
  if (!n && (m = t.match(new RegExp(`\\b${CNT} ${RUN} (\\d{1,2})-(point|rebound|assist) games`, "i")))) { n = countOf(m[1]); min = +m[2]; word = m[3]; }
  // 0.159.0: "extending his 10+ point streak to all 14 games to start the season" (Minnesota, 11/23, by then 18)
  if (!n && (m = t.match(new RegExp(`\\b(\\d{1,2})(?:\\+|-plus)[- ](point|rebound|assist|steal|block)s? streak to (?:all )?${CNT} (?:${RUN} )?(?:games|contests)`, "i")))) { min = +m[1]; word = m[2]; n = countOf(m[3]); }
  // 0.370.130: "12 consecutive games of double-digit scoring", "scored in double figures in 12 straight games": 10+ points
  if (!n && ((m = t.match(new RegExp(`\\b${CNT} ${RUN} (?:games|contests|outings) (?:of|with) double-(?:digit|figure) scoring\\b`, "i"))) || (m = t.match(new RegExp(`\\b(?:scored|scoring|reached|finished) in double[- ](?:figures|digits) in ${SPAN}`, "i"))))) { n = countOf(m[1]); min = 10; word = "point"; }
  const stat = word && statKey(/^3|three/i.test(word) ? "threes" : word.replace(/s$/, "") + "s");
  if (!n || !min || !stat) return null;
  return { n, key: `${stat}${min}`, label: `games with ${min}+ ${WORD[stat]}`, test: (row, k) => row[k[stat]] >= min };
}

/** How long that streak is in the box scores, counted back from the player's last game. -> { now, last, all } */
/** "… in nine consecutive games against the Lakers": the team a player's run is told against, else null (0.370.45). */
const VS_RUN = /\bgames?\s+(?:in\s+a\s+row\s+)?(?:played\s+)?(?:against|versus|vs\.?)\s+(?:the\s+)?([A-Z][A-Za-z0-9.]+(?:\s+[A-Z][A-Za-z0-9.]+)?)/;
export function vsTeamOf(text) {
  const m = plain(text).match(VS_RUN);
  return m ? teamFromText(m[1]) : null;
}
/** His run against one team: his games against it, before this season (cbox) and this season (box), newest back. */
export function streakVs(playerId, stated, opp, { box = null, cbox = null } = {}) {
  const NAMES = ["min", "pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "fga", "fg3a", "ftm", "fta"], k = Object.fromEntries(NAMES.map((n, i) => [n, i]));
  const G = gamesOf(playerId, { box, cbox }).filter((g) => g.opp === opp);
  if (!G.length) return null;
  let now = 0;
  for (let i = G.length - 1; i >= 0 && stated.test(NAMES.map((n) => g0(G[i], n)), k); i--) now++;
  return { now, last: G[G.length - 1].d, all: now === G.length, games: G.length };
}
const g0 = (g, n) => g.v(n);

export function streakInBox(box, playerId, stated) {
  if (!box || !playerId || !stated) return null;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const played = (box.games || []).filter((g) => g.pl?.[playerId]?.[k.min] > 0 || (g.z || []).includes(String(playerId))).sort((a, b) => (a.d < b.d ? -1 : 1));   // 0.145.0: z
  if (!played.length) return null;
  // 0.370.130: a run over part of his games (off the bench, as a starter) is counted over those games, back from the last
  // of them; `whole` is the same run counted over every game he has played, and `from` its first night
  const of = stated.part ? played.filter((g) => g.pl?.[playerId] && stated.part.test(g.pl[playerId], k)) : played;
  if (!of.length) return null;
  const back = (G) => { let n = 0; for (let i = G.length - 1; i >= 0 && G[i].pl?.[playerId] && stated.test(G[i].pl[playerId], k); i--) n++; return n; };
  const now = back(of), whole = stated.part ? back(played) : null;
  return { now, last: of[of.length - 1].d, all: now === of.length, ...(stated.part ? { whole, wholeFrom: whole ? played[played.length - whole].d : null, wholeLast: played[played.length - 1].d } : {}) };
}

/**
 * Lines whose streak the box scores count higher get a hook saying so; the line keeps the notes' words.
 * Mutates and returns the lines. Each checked line carries streakNow: { key, said, now }.
 */
/**
 * 0.176.0: a player's count of games that the reader set against his box scores and found different (l.countCheck, from
 * src/notes/narrative.js). The line says "this season" and the box scores have fewer, or the notes are a game behind.
 */
/**
 * Who a club line is about, checked against the box scores (0.200.0; the user, 11/30, of "BKN notes — Drake Powell: 1 of 2
 * this season · Joins Luka Doncic as the only NBA players averaging 19.0 PTS, 6.0 REB and 3.0 3PM": "you have all the
 * stats. you should be able to confirm Drake Powell doesn't possess these markers and that his teammate, Michael Porter
 * Jr., is the correct name"). A club line ("averaging 19+ points, 6+ rebounds and 3+ threes") is pinned to a player by the
 * reader; when he isn't averaging all of it and the line doesn't print his name:
 *   one teammate is      the line is his (whoFixed records the change);
 *   none or several are  it says so ("Who check"), and nobody's name is put on it.
 * A line that prints the player's name keeps it, with the check said beside it.
 */
export function checkClubWho(lines, box) {
  if (!box?.names) return lines || [];
  for (const l of lines || []) {
    const d = l.facts;
    if (!d || d.type !== "club" || !(d.thresholds?.length >= 2) || !l.playerId || seasonsSpan(l.text)) continue;   // 0.362.0: a club over several seasons is not this season's
    const meets = (id) => stayInClub(d.thresholds, box, id)?.ok === true;
    const mine = stayInClub(d.thresholds, box, l.playerId);
    if (!mine || mine.ok) continue;
    const t = plain(l.text), last = plain(l.player || "").split(" ").filter((w) => !/^(?:jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0] || "";
    const printed = last && new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t);
    const who = Object.keys(box.names).filter((id) => id !== String(l.playerId) && meets(id));
    const his = mine.need.map((n) => `${n.now}${n.pct ? "%" : ""} ${WORD[n.stat]}`).join(", ");
    if (who.length === 1 && !printed) {
      l.whoFixed = { was: l.player, now: box.names[who[0]] };
      l.player = box.names[who[0]]; l.playerId = who[0];
      continue;
    }
    l.tag = "Who check";
    l.hook = { text: `Who check: ${l.player} is averaging ${his}, not all of this${who.length ? `; ${who.map((id) => box.names[id]).join(" and ")} ${who.length === 1 ? "is" : "are"}` : "; nobody on the team is"}.`, live: false };
  }
  return lines;
}
export function checkCounts(lines) {
  for (const l of lines || []) {
    const c = l.countCheck;
    if (!c || l.hook) continue;
    // 0.182.0: the team's record when he does something ("9-1 when he scores 10+ points")
    if (c.record) {
      if (c.behind) l.hook = { text: `The notes are behind: the box scores have the team ${c.have} ${c.what} this season, not ${c.said}.`, live: false };
      else { l.tag = "Count check"; l.hook = { text: `Count check: the notes say ${c.said} ${c.what}; the box scores have ${c.have} this season.`, live: false }; }
      continue;
    }
    // 0.370.49: his Nth double-double of the season on a dated game
    if (c.nth) {
      const w = c.kind === "td" ? "triple-double" : "double-double", md = `${+c.d.slice(5, 7)}/${+c.d.slice(8, 10)}`;
      const car = (x) => (x != null ? ` (${ordinal(x)} career)` : "");
      l.tag = "Count check";
      l.hook = { text: `Count check: the box scores make the ${md} game his ${ordinal(c.have)} ${w} of the season${car(c.haveCareer)}, not his ${ordinal(c.said)}${car(c.saidCareer)}.`, live: false };
      continue;
    }
    // 0.333.7: a countdown to a round career number the box scores have moved on from
    if (c.shy) { const w = WORD[c.stat] || c.stat, n = (x) => x.toLocaleString("en-US"); l.hook = { text: c.have > 0 ? `The notes are behind: the box scores have him at ${n(c.total)} career ${w}, ${c.have} shy of ${n(c.target)}, not ${c.said}.` : `The notes are behind: the box scores have him at ${n(c.total)} career ${w}, past ${n(c.target)}.`, live: false }; continue; }
    // 0.340.0: the number a team's record leaves to a sentence not shown, found from his games
    if (c.thatMany) { l.hook = { text: `That many: ${c.n}+ ${c.word} (the box scores have the team ${c.w}-${c.l} in his games with ${c.n} or more, regular season).`, live: false }; continue; }
    // 0.338.0: a career total, and the distance to the name it is chasing
    if (c.careerTotal) {
      const w = WORD[c.stat] || c.stat, n = (x) => x.toLocaleString("en-US"), a = c.away;
      const where = !a ? "" : a.have > 0 ? `, ${a.have} away from ${a.how === "tie" ? "tying" : "passing"} ${a.name} (${n(a.target)})` : a.have === 0 && a.how === "tie" ? `, level with ${a.name} (${n(a.target)})` : `, past ${a.name} (${n(a.target)})`;
      l.hook = { text: `The notes are behind: the box scores have him at ${n(c.have)} career ${w}${where}, not ${n(c.said)}${a ? ` and ${a.n}` : ""}.`, live: false };
      continue;
    }
    // 0.237.0: a career count, against every game of his career
    if (c.career) { l.hook = { text: `${c.have > c.said ? "The notes are behind" : "Count check"}: the box scores have ${c.have} ${c.what}, not ${c.said}.`, live: false }; if (!(c.have > c.said)) l.tag = "Count check"; continue; }
    // 0.285.0: an average the notes call a career high, with a higher earlier season on file
    if (c.careerHigh) { l.tag = "Count check"; l.hook = { text: `Count check: the notes call ${c.said.toFixed(1)} ${c.what} a career high; the box scores have ${c.have.toFixed(1)} in ${c.season} (${c.total} in ${c.g} games).`, live: false }; continue; }
    // 0.227.0: a season total or average (narrative.js, seasonTotals)
    // 0.285.0: for a number said of a part of his season (c.all), the whole season's number goes beside the part's
    const inAll = c.all != null ? ` (${c.all} in all his games)` : "";
    if (c.total) { l.hook = { text: `${c.have > c.said ? "The notes are behind" : "Count check"}: the box scores have ${c.have} ${c.what} this season${inAll}, not ${c.said}.`, live: false }; if (!(c.have > c.said)) l.tag = "Count check"; continue; }
    const what = c.what.replace(/^games with /, "games with ").replace(/(\d+)\+ (\w+)$/, (m, n, st) => `${n}+ ${({ pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes", oreb: "offensive rebounds" })[st] || st}`);
    if (c.said > c.have) { l.tag = "Count check"; l.hook = { text: `Count check: the notes say ${c.said} ${what}; the box scores have ${c.have} this season${inAll}.`, live: false }; }
    else l.hook = { text: `The notes are behind: the box scores have ${c.have} ${what} this season${inAll}, not ${c.said}.`, live: false };
  }
  return lines;
}
/**
 * 0.238.0: a run of a stat line told by its length so far ("at least 15-5-5-4-2 in back-to-back games", "… in three straight
 * games"): -> { said, now, first, last } when his latest games carry it and the run takes in the game the line dates (or the
 * line has no date). The dashed numbers follow the order the sentence names its stats in, else points-rebounds-assists-
 * steals-blocks.
 */
const PART_STATS = [["pts", /\bpoints?\b/i], ["reb", /\brebounds?\b/i], ["ast", /\bassists?\b/i], ["stl", /\bsteals?\b/i], ["blk", /\bblocks?\b/i]];
export function partRun(box, playerId, text) {
  const t = plain(text);
  const len = /\bin back-to-back (?:games|contests|outings|nights)\b/i.test(t) ? 2 : (() => { const m = new RegExp(`\\bin ${CNT} (?:straight|consecutive) (?:games|contests|outings)\\b`, "i").exec(t); return m ? countOf(m[1]) : null; })();
  const d = /\bat least (\d{1,2}(?:-\d{1,2}){2,4})\b/.exec(t);
  if (!len || !d || !box?.keys) return null;
  const nums = d[1].split("-").map(Number);
  const named = PART_STATS.map(([k, re]) => ({ k, at: t.search(re) })).filter((x) => x.at >= 0 && x.at < d.index).sort((a, b) => a.at - b.at).map((x) => x.k);
  const order = named.length === nums.length ? named : PART_STATS.slice(0, nums.length).map(([k]) => k);
  const k = Object.fromEntries(box.keys.map((x, i) => [x, i]));
  const played = (box.games || []).filter((g) => g.pl?.[playerId]?.[k.min] > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
  const ok = (g) => order.every((s, i) => g.pl[playerId][k[s]] >= nums[i]);
  let n = 0;
  for (let i = played.length - 1; i >= 0 && ok(played[i]); i--) n++;
  if (!n) return null;
  const run = played.slice(-n), dated = eventDate(text, { today: run[n - 1].d });
  if (dated && !run.some((g) => g.d === dated)) return null;
  return { said: len, now: n, first: run[0].d, last: run[n - 1].d, stats: order, min: nums };
}
const START_RUN = /\bto (?:start|open|begin) (?:a|the|this|his|her) (?:season|campaign|year)\b/i;
/** The first of his first `st.n` games this season that breaks the run: { game, d } or null (none does, or no games). */
export function firstMiss(box, playerId, st) {
  const k = Object.fromEntries((box?.keys || []).map((x, i) => [x, i]));
  if (k.min == null) return null;
  const played = (box.games || []).filter((g) => g.pl?.[playerId]?.[k.min] > 0 && (!st.part || st.part.test(g.pl[playerId], k))).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, st.n);   // 0.370.130: a part's run, over that part's games
  const i = played.findIndex((g) => !st.test(g.pl[playerId], k));
  return i < 0 ? null : { game: i + 1, d: played[i].d };
}
export function checkStreaks(lines, box, cbox = null, past = null) {
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  for (const l of lines || []) {
    if (!l.playerId) { if (!checkTeamStatRun(l, box, past)) checkTeamStreak(l, box); continue; }
    const st = statedStreak(l.text);
    // 0.237.0 (the user, 12/4, of Wembanyama's "a block and a steal in 10 straight games to start a season": "the start a
    // season is the giveaway, and if he didn't do it in any of the first 10 games this season, then it doesn't apply this
    // season"): a run "to start a season" is checked from this season's first game, not counted back from his last
    const first = st && START_RUN.test(plain(l.text)) && !/\blast season\b|\b20\d\d-\d\d\b/i.test(plain(l.text)) ? firstMiss(box, String(l.playerId), st) : null;
    if (first) {
      l.notThisSeason = `this season he didn't: the run broke in his ${ordinal(first.game)} game (${md(first.d)})`;
      l.tag = "Not this season";
      l.hook = { text: `Not this season: the notes say ${st.n} straight ${st.label.replace(/^games with /, "with ")} to start a season; this season the run broke in his ${ordinal(first.game)} game (${md(first.d)}).`, live: false };
      continue;
    }
    // 0.238.0 (the user, 12/4, of Flagg's "first player since Giannis Antetokounmpo to record at least 15-5-5-4-2 in
    // back-to-back games": "the note isn't wrong … but we can use this and display the information more accurately. it even
    // notes the date (11/30/26), anchoring the event"): a run told in part gets its length now from the box scores
    if (!st) {
      const pr = partRun(box, String(l.playerId), l.text);
      if (pr && pr.now > pr.said) {
        l.partRun = pr;
        const note = `Now ${pr.now} straight (${md(pr.first)} to ${md(pr.last)}) by the box scores.`;
        l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${note}`, live: true } : { text: note, live: true };
      }
      continue;
    }
    // 0.370.45 (the 12/18 review, finding 9: Ball's "multiple threes in nine consecutive games against the Lakers" was tagged
    // "Streak over" with "the box scores have 4", counted over his last games against everyone; its rule: "A streak 'against a
    // team' is counted over his games against that team"): a run against one team is counted over his games against it, this
    // season's and his career logs' (every regular-season game of his career)
    const vs = vsTeamOf(l.text);
    if (vs && st.part) continue;   // 0.370.130: a run off the bench against one team is not counted here; the line keeps the notes' count
    const at = st && (vs ? streakVs(String(l.playerId), st, vs, { box, cbox }) : streakInBox(box, String(l.playerId), st));
    if (!at) continue;
    // 0.370.130: the same run over every game he has played, when it is longer than the part's ("12 off the bench; 14 in all")
    const inAll = st.part && at.whole > at.now && at.wholeLast === at.last ? ` ${at.whole} straight in all games (${md(at.wholeFrom)} to ${md(at.wholeLast)}), ${st.part.key === "bench" ? "starts" : "games off the bench"} included.` : "";
    if (inAll) l.runInAll = { n: at.whole, from: at.wholeFrom };
    // 0.370.135 (the 12/8 and 12/12 reviews: "career-best 25 straight games" tagged "Streak over … the box scores have 23", the 23 being
    // every game this season): a run that is every game he has played this season goes on into his career logs
    if (!vs && at.all && cbox && at.now < st.n) { const kc = Object.fromEntries((cbox.keys || []).map((x, i) => [x, i])); let c = 0; for (const g of [...(cbox.games || [])].filter((x) => x.pl?.[String(l.playerId)]?.[kc.min] > 0).sort((a, b) => b.d.localeCompare(a.d))) { if (!st.test(g.pl[String(l.playerId)], kc) || (st.part && !st.part.test(g.pl[String(l.playerId)], kc))) break; c++; } if (c) { at.now += c; at.all = false; } }
    if (vs) st.label = `${st.label} against ${TEAMS[vs] ? `the ${TEAMS[vs].nick}` : vs}`;
    l.streakNow = { key: st.key, said: st.n, now: at.now, ...(vs ? { vs } : {}) };
    // 0.113: the box scores have it SHORTER than the notes: the streak is over (or the line is a recap of an older
    // night). It was left reading "Active streak" with "N+1 if he does it again tonight".
    if (at.now < st.n) {
      l.tag = "Streak over";
      // not "stale": what the line says happened did happen; it is the "active" that is wrong
      l.hook = { text: `Not active: the notes say ${st.n} straight ${st.label.replace(/^games with /, "with ")}; the box scores have ${at.now} through ${md(at.last)}.`, live: false };
      continue;
    }
    if (at.now === st.n) { if (inAll) l.hook = l.hook ? { ...l.hook, text: `${l.hook.text ? l.hook.text + " " : ""}${inAll.trim()}` } : { text: inAll.trim(), live: true }; continue; }
    const ranked = /\b(?:ranks?|tied|tying|longest|most|history|record)\b/i.test(plain(l.text));
    l.tag = `Now ${at.now} straight`;
    l.hook = { text: `The notes are behind: the box scores have it at ${at.now} straight ${st.label.replace(/^games with /, "with ")} through ${md(at.last)}${at.all ? " (every game he has played this season)" : ""}${ranked ? ", so where this line ranks it is out of date" : ""}.${inAll}`, live: true };
  }
  return lines;
}

// ---------- A team's winning or losing streak, against its results (0.113) ----------
// The user, 11/19, of "As of Nov. 13, San Antonio has won 11 straight games" tagged "Active streak · 11 → 12 with
// tonight's game" on a morning when the Spurs had won a 12th and then lost: "this nugget was misinterpreted. it was
// taken as factual without fact checking". A streak of wins or losses is the easiest thing in the notes to check.
const TEAM_RUN = [
  ["W", new RegExp(`\\b(?:has|have|had|having) (?:now )?won ${CNT} ${RUN}\\b`, "i")], ["W", new RegExp(`\\bwon ${CNT} in a row\\b`, "i")], ["W", new RegExp(`\\b${CNT}-game win(?:ning)? streak\\b`, "i")],
  ["L", new RegExp(`\\b(?:has|have|had|having) (?:now )?(?:lost|dropped) ${CNT} ${RUN}\\b`, "i")], ["L", new RegExp(`\\b(?:lost|dropped) ${CNT} in a row\\b`, "i")], ["L", new RegExp(`\\b${CNT}-game losing streak\\b`, "i")]];
// A streak over some of the games only (home games, against one team, in overtime) is not the plain run of results.
const SOME_GAMES = /\b(?:home|road|away|on the road|against|versus|vs\.?|overtime|division(?:al)?|conference|series|meetings?|matchups?|head-to-head|openers?|back-to-backs?|when|in (?:January|February|March|April|October|November|December)|on (?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)days?)\b/i;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, oct: 10, nov: 11, dec: 12 };
/** -> { kind: "W"|"L", n, plain, asOf: "MM-DD"|null } for a present-tense line about the team's own run, else null. */
export function statedTeamStreak(text) {
  const t = plain(text);
  if (/\b(?:snapped|ended|came to an end|was halted|last season|in 20(?:0\d|1\d|2[0-5])-\d\d)\b|\bfrom (?:\w+\.? \d{1,2}|\d{1,2}\/\d{1,2})[^.]{0,30}\b(?:to|through|until)\b/i.test(t)) return null;
  for (const [kind, re] of TEAM_RUN) {
    const m = t.match(re), n = m && countOf(m[1]);
    if (!n) continue;
    const sentence = t.split(/(?<=[.!?])\s+/).find((x) => x.includes(m[0])) || t;
    // 0.208.6 (the user's 12/1 review: Atlanta's "riding a six-game winning streak, …, with four of their six wins on the
    // road" was left unchecked): only the clause that holds the run can narrow it to some games; what follows a comma
    // describes the run ("four of their six wins on the road"), it doesn't make it a run of road games
    const at = sentence.indexOf(m[0]), from = Math.max(sentence.lastIndexOf(",", at), sentence.lastIndexOf(";", at)) + 1;
    const after = sentence.slice(at + m[0].length).search(/[,;]/), clause = sentence.slice(from, after < 0 ? sentence.length : at + m[0].length + after);
    const a = t.match(/\bas of (Jan|Feb|Mar|Apr|May|Jun|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b/i);
    return { kind, n, plain: !SOME_GAMES.test(clause), sub: subsetOf(clause), asOf: a ? `${String(MONTHS[a[1].toLowerCase()]).padStart(2, "0")}-${a[2].padStart(2, "0")}` : null };
  }
  return null;
}
/** 0.208.6: a run over one kind of game the results can sort out: against one team ("seven-game winning streak against
 *  Dallas") or holding the other team to N or fewer ("34 consecutive games when holding opponents to 105 points or
 *  fewer"). -> { opp } | { held, under } | null when the clause narrows the run any other way (or two ways). */
export function subsetOf(clause) {
  const c = String(clause || "").replace(/\bagainst any (?:opponent|other team|team)\b/gi, "");
  const held = c.match(/\bwhen (?:holding|they hold|it holds) (?:opponents|opposing teams|teams|the opposition|foes) (?:to )?(?:(\d+) (?:points )?or (?:fewer|less)|under (\d+)(?: points)?)\b/i);
  const vs = c.match(new RegExp(`\\b(?:against|versus|vs\\.?)\\s+(?:the\\s+)?(${TEAM_WORDS.map(([, w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((x, y) => y.length - x.length).join("|")})\\b`));
  const tri = vs ? triOf(vs[1]) : [];
  if (held && !vs) return SOME_GAMES.test(c.replace(held[0], "")) ? null : { held: +(held[1] || held[2]), under: !!held[2] };
  if (vs && !held && tri.length === 1) return SOME_GAMES.test(c.replace(vs[0], "")) ? null : { opp: tri[0] };
  return null;
}
/** The team's runs of wins and losses, oldest first, from its results (box.games: d, opp, pf, pa). */
export function teamRuns(box) {
  const gs = (box?.games || []).filter((g) => g.pf != null && g.pa != null && g.pf !== g.pa).sort((a, b) => (a.d < b.d ? -1 : 1)), runs = [];
  for (const g of gs) { const k = g.pf > g.pa ? "W" : "L", r = runs[runs.length - 1]; if (r && r.kind === k) { r.n++; r.to = g.d; } else runs.push({ kind: k, n: 1, from: g.d, to: g.d, after: null }); if (runs.length > 1 && runs[runs.length - 1].n === 1) runs[runs.length - 2].after = g; }
  return runs;
}
// ---------- A team's run of games at a mark (0.370.48) ----------
// The 12/18 review, finding 9: Miami's "dating back to last season, Miami has now done so in 29 consecutive games, the
// second-longest overall 100-point streak in team history" and Brooklyn's "made at least 10 3-pointers in a franchise-record
// 26 consecutive games" were both left "The notes' count, not checked against the results"; its rule: "A team's 100-point
// run is checked against this season's and last season's results." A team's run of games scoring N+ points or making N+
// threes is counted back from its last game: this season's box scores, then (points only, when the line goes back into last
// season) last season's results.
/** -> { stat: "pts" | "fg3m", min, n, back } for a team's run of games at a mark, else null. */
export function statedTeamStatRun(text) {
  const t = plain(text);
  if (/\b(?:snapped|ended|came to an end|was halted)\b|\ballow(?:ed|ing|s)?\b|\bheld\b|\bopponents?\b|\bhome\b|\broad\b|\baway\b|\bagainst\b|\bversus\b|\bvs\.?\s/i.test(t)) return null;
  const nM = t.match(new RegExp(`\\b${CNT} ${RUN} games\\b`, "i")), n = nM && countOf(nM[1]);
  if (!n || n < 3) return null;
  const pM = t.match(/\b(\d{2,3})(?:\+|-plus)?-point (?:streak|games?|run)\b/i) || t.match(/\b(?:scored|scoring|score|put up|posted|tallied|reached) (?:at least |(?:a minimum of )?)(\d{2,3})(?:\+|-plus| or more)? points\b/i);
  const tM = t.match(/\b(?:made|making|hit|hitting|knocked down|connected on|drained) (?:at least )?(\d{1,2})(?:\+|-plus| or more)? (?:3-pointers|three-pointers|threes|triples|3s)\b/i);
  if (!!pM === !!tM) return null;
  const thisOnly = /\bsince (?:Oct|Nov|Dec)[a-z]*\.? \d|\bthis season\b|\bto (?:start|open|begin) the season\b/i.test(t) && !/\blast season\b/i.test(t);
  return { stat: pM ? "pts" : "fg3m", min: +(pM || tM)[1], n, thisOnly, back: /\b(?:dating back to|since|going back to|including|from) last season\b|\bover (?:the )?(?:last )?two seasons\b/i.test(t) };
}
function checkTeamStatRun(l, box, past) {
  if (l.player || l.playerId || l.type !== "streak") return false;
  const st = statedTeamStatRun(l.text);
  if (!st || !box?.games?.length) return false;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const val = (g) => (st.stat === "pts" ? g.pf : k.fg3m == null ? null : Object.values(g.pl || {}).reduce((a, r) => a + (Number(r[k.fg3m]) || 0), 0));
  const games = box.games.filter((g) => g.pf != null && val(g) != null).sort((a, b) => a.d.localeCompare(b.d));
  if (!games.length) return false;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, word = st.stat === "pts" ? `${st.min}+ points` : `${st.min}+ threes`, lastD = games[games.length - 1].d;
  let tail = 0; for (let i = games.length - 1; i >= 0 && val(games[i]) >= st.min; i--) tail++;
  let before = 0, pastNote = "";
  const prior = st.stat === "pts" && tail === games.length && Array.isArray(past) ? past.filter((g) => g.reg !== false && g.pf != null).sort((a, b) => a.d.localeCompare(b.d)) : [];
  if (prior.length) { for (let i = prior.length - 1; i >= 0 && prior[i].pf >= st.min; i--) before++; pastNote = before ? ` and the last ${before} of last season` : ""; }
  const now = tail + before, thisPart = tail === games.length ? `all ${tail} this season` : `${tail}`;
  l.teamStatRun = { stat: st.stat, min: st.min, said: st.n, now };
  if (now === st.n) { l.tag = `Active streak · ${st.n}`; l.hook = { text: `Checked against the results: ${st.n} straight games with ${word} (${thisPart}${pastNote}, through ${md(lastD)}). ${st.n + 1} with ${word} tonight.`, live: true }; return true; }
  if (now > st.n) { l.tag = `Now ${now} straight`; l.hook = { text: `The notes are behind: the results have ${now} straight games with ${word} (${thisPart}${pastNote}, through ${md(lastD)}). ${now + 1} with ${word} tonight.`, live: true }; return true; }
  if (tail === games.length && !prior.length && !st.thisOnly) {
    l.tag = `Streak · ${st.n} (notes)`;
    l.hook = { text: `This season agrees: ${word} in all ${tail} games (through ${md(lastD)}); the rest of the count is from last season, not checked.`, live: false, unchecked: true };
    return true;
  }
  const end = tail < games.length ? games[games.length - 1 - tail] : null;
  l.tag = "Streak over";
  l.hook = { text: tail === 0 && end
    ? `No longer true: the run ended on ${md(end.d)} (${val(end)} ${st.stat === "pts" ? "points" : "threes"} vs. ${end.opp}).`
    : `Does not match the results: the notes say ${st.n} straight games with ${word}; the results have ${now}${!end && st.thisOnly ? `, every game this season` : ""}${end ? `, since ${val(end)} ${st.stat === "pts" ? "points" : "threes"} vs. ${end.opp} on ${md(end.d)}` : ""} (through ${md(lastD)}).`, live: false, stale: true };
  return true;
}
function checkTeamStreak(l, box) {
  if (l.player || l.type !== "streak") return;
  const st = statedTeamStreak(l.text), runs = st && teamRuns(box);
  const notes = () => { if (/^Active streak/.test(l.tag || "")) l.tag = `${l.tag.replace(/^Active streak/, "Streak")} (notes)`; };   // not checked: not called active
  if (!st || !runs.length) { if (l.hook?.unchecked) notes(); return; }
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, word = st.kind === "W" ? "won" : "lost", cur = runs[runs.length - 1];
  const played = (box.games || []).filter((g) => g.pf != null && g.pa != null).sort((a, b) => (a.d < b.d ? -1 : 1)), lastD = played[played.length - 1].d;
  if (!st.plain && st.sub) {
    // 0.208.6: a run over one kind of game (against one team, or holding the other team to N or fewer), set against this
    // season's games of that kind. A game of that kind that went the other way this season makes the count checkable (or
    // over); with none, this season's part agrees and the earlier seasons are not on file here.
    const sub = played.filter((g) => (st.sub.opp ? g.opp === st.sub.opp : st.sub.under ? g.pa < st.sub.held : g.pa <= st.sub.held) && g.pf !== g.pa);
    const isK = (g) => (st.kind === "W") === (g.pf > g.pa);
    let tail = 0; for (let i = sub.length - 1; i >= 0 && isK(sub[i]); i--) tail++;
    const kindWord = st.sub.opp ? `against the ${TEAMS[st.sub.opp]?.nick || st.sub.opp}` : `holding the other team to ${st.sub.under ? `under ${st.sub.held}` : `${st.sub.held} or fewer`}`;
    const thru = sub.length ? md(sub[sub.length - 1].d) : null;
    if (!sub.length) { l.tag = `Streak · ${st.n} (notes)`; l.hook = { text: `The notes' count, not checked: no game ${kindWord} this season yet.`, live: false, unchecked: true }; return; }
    if (tail === sub.length) {
      l.tag = `Streak · ${st.n} (notes)`;
      l.hook = { text: `This season agrees: ${word} ${tail === 1 ? "its only game" : `all ${tail} games`} ${kindWord} (through ${thru}); the rest of the count is from earlier seasons, not checked.`, live: false, unchecked: true };
      return;
    }
    if (tail === st.n) { l.tag = `Active streak · ${st.n}`; l.hook = { text: `Checked against the results (games ${kindWord}, through ${thru}).`, live: true }; return; }
    if (tail > st.n) { l.tag = `Now ${tail} straight`; l.hook = { text: `The notes are behind: the results have it at ${tail} straight ${kindWord} through ${thru}.`, live: true }; return; }
    const end = sub[sub.length - 1 - tail];
    l.tag = "Streak over";
    l.hook = tail === 0
      ? { text: `No longer true: the run ended on ${md(end.d)} (${end.pf > end.pa ? "beat" : "lost to"} ${end.opp} ${end.pf}-${end.pa})${st.sub.opp ? "" : `, a game ${kindWord}`}.`, live: false, stale: true }
      : { text: `Does not match the results: the notes say ${word} ${st.n} straight ${kindWord}; the results have ${tail}, since ${end.pf > end.pa ? "a win over" : "a loss to"} ${end.opp} ${end.pf}-${end.pa} on ${md(end.d)} (through ${thru}).`, live: false, stale: true };
    return;
  }
  if (!st.plain) {
    // some of the games only: the count cannot be set against the plain run, but its own date can be
    const since = st.asOf ? played.filter((g) => g.d.slice(5) > st.asOf).length : 0;
    l.tag = `Streak · ${st.n} (notes)`;
    l.hook = { text: `The notes' count, not checked${since ? `: it is dated ${+st.asOf.slice(0, 2)}/${+st.asOf.slice(3)} and the team has played ${since} game${since === 1 ? "" : "s"} since` : ""}.`, live: false, unchecked: true };
    return;
  }
  l.teamStreakNow = { kind: st.kind, said: st.n, now: cur.kind === st.kind ? cur.n : 0 };
  const next = (n) => `${n + 1} with a ${st.kind === "W" ? "win" : "loss"} tonight.`;
  if (cur.kind === st.kind && cur.n === st.n) { l.tag = `Active streak · ${st.n}`; l.hook = { text: `Checked against the results (through ${md(lastD)}). ${next(st.n)}`, live: true }; return; }
  if (cur.kind === st.kind && cur.n > st.n) { l.tag = `Now ${cur.n} straight`; l.hook = { text: `The notes are behind: the results have it at ${cur.n} straight through ${md(lastD)}. ${next(cur.n)}`, live: true }; return; }
  // over, or never as the notes say: the last run of that kind at least as long as the notes' count, and what ended it
  const was = [...runs].reverse().find((r) => r !== cur && r.kind === st.kind && r.n >= st.n) || (cur.kind === st.kind ? null : [...runs].reverse().find((r) => r.kind === st.kind && r.n >= st.n));
  const now = `the team has ${cur.kind === "W" ? "won" : "lost"} ${cur.n === 1 ? "its last game" : `${cur.n} straight`}`;
  l.tag = "Streak over";
  l.hook = was && was.after
    ? { text: `No longer true: the streak ended at ${was.n} on ${md(was.after.d)} (${was.after.pf > was.after.pa ? "beat" : "lost to"} ${was.after.opp} ${was.after.pf}-${was.after.pa})${was.after.d === lastD ? "" : `; ${now}`}.`, live: false, stale: true }
    : { text: `Does not match the results: the notes say ${word} ${st.n} straight; ${now} through ${md(lastD)}.`, live: false, stale: true };
}

/**
 * 0.113: a streak count the box scores cannot check, printed unchanged while games went by. A live count moves with
 * every game, so the same words after another game are out of date: the streak is longer now, or over. Not for a
 * streak over some of the games only (home games, one opponent), whose count can rightly stand still.
 * firstSeen: the day these exact words were first read (the notes for that day's game). Mutates and returns the line.
 */
export function staleCount(l, firstSeen, box) {
  if (!l || l.type !== "streak" || !firstSeen || !box || l.hook?.stale || l.streakNow || l.teamStreakNow || !/^(?:Active streak|Streak\b.*\(notes\)$)/.test(l.tag || "")) return l;
  const t = plain(l.text);
  if (SOME_GAMES.test(t)) return l;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const since = (box.games || []).filter((g) => g.d >= firstSeen && (l.playerId ? g.pl?.[String(l.playerId)]?.[k.min] > 0 || (g.z || []).includes(String(l.playerId)) : g.pf != null)).length;
  if (!since) return l;
  const who = l.playerId ? "he has" : "the team has", n = (l.tag.match(/\d+/) || [])[0];
  l.tag = n ? `Streak · ${n} (old count)` : "Streak (old count)";
  l.hook = { text: `Out of date: the notes have printed this count unchanged since ${+firstSeen.slice(5, 7)}/${+firstSeen.slice(8, 10)} and ${who} played ${since} game${since === 1 ? "" : "s"} since. It is longer now, or over.`, live: false, stale: true };
  return l;
}

/** Which list a rank line is about, coarsely: enough to tell a scoring list from an assists list. */
export function listStat(text) {
  const t = plain(text).toLowerCase();
  // A list with a condition on it ("30+ point games", "among one-franchise players", "by a center") is its own list.
  if (/\d\+|-plus\b|\bgames? with\b|-point games\b|\bquarters?\b|\bhal(?:f|ves)\b|\bamongs?t?\b(?! all)|\bby an? \w+|\bbefore turning\b|\bundrafted\b|\brookies?\b|\bbench\b|\bplayoffs?\b|\bpostseason\b|\bactive\b|\bsingle[- ]game\b|\bin a game\b|\bstreaks?\b|\bstraight\b|\bconsecutive\b/.test(t)) return `own:${t.slice(0, 40)}`;
  // Only a line about holding or taking a place: "passed…", "moved into…", "now ranks…".
  if (!/\bpass(?:ed|es|ing)?\b|\bsurpass|\bmov(?:ed|es|ing) (?:into|past|up|ahead)\b|\bclimb|\bovert(?:ook|ake)|\branks?\b|\bsits\b|\bis now\b/.test(t)) return `own:${t.slice(0, 40)}`;
  for (const [k, re] of [["td", /triple-double/], ["dd", /double-double/], ["fg3", /three|3-point|3fg|3pm|triples/], ["reb", /rebound/], ["ast", /assist/], ["stl", /steal/], ["blk", /block/], ["gp", /games played/], ["pts", /scor|points/]]) if (re.test(t)) return k;
  return "other";
}

// ---------- One count, the newest (0.208.6) ----------
/**
 * The user's 12/1 review of the home page: a team's notes keep older games' sections, so one count shows up several times
 * with different numbers ("The Knicks dished out 25+ assists for the 10th time", "…for the 11th time", "registered their 16th
 * game with 25+ assists"; "The Timberwolves currently rank second in the NBA, averaging 48.3% shooting" beside "…rank
 * fourth…, averaging 47.7% shooting"; "Siakam has scored 20+ points in 14 of his 19 appearances" beside "13 of his 18
 * games"). The standing rule (11/25): the most recent, usually higher, number is the one shown. Lines are grouped by what
 * they count: the same player (or the team), the same bar ("25+ assists", "under 40% shooting") and the same kind of count
 * (Nth game or time, N of his M games, a season average with its rank); the newest first-seen date stays, then the larger count.
 *   claimOf(text) -> { key, n } | null;  newestClaims(lines) -> { kept, dropped }  (lines carry firstSeen, score, player)
 */
const WORDN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
const numOf = (w) => (/^\d+/.test(w) ? parseInt(w, 10) : WORDN[w.toLowerCase()] ?? null);
const CNUMW = `(\\d+(?:st|nd|rd|th)?|${Object.keys(WORDN).join("|")})`;
export function claimOf(text) {
  const t = String(text || "");
  const bar = /\b(\d+)\+\s*(points?|rebounds?|assists?|steals?|blocks?|threes|3-pointers|three-pointers|3FGM|free throws)\b/i.exec(t)
    || /\bunder (\d+)(?:\.0)?% (?:shooting|from the field)\b/i.exec(t);
  if (bar) {
    const what = bar[0].replace(/\.0%/, "%").replace(/\s+/g, " ").toLowerCase().replace(/s$/, "");
    const m = /\b(\d+) of (?:his|their) (\d+) (?:games|appearances|starts|contests)\b/i.exec(t);
    if (m) return { key: `of|${what}`, n: +m[2] };
    const c = new RegExp(`\\b${CNUMW}\\s+(?:game|time)s?\\b`, "i").exec(t) || new RegExp(`\\b${CNUMW}\\s+games?\\b(?:\\s+this season)?\\s+(?:of|with)\\b`, "i").exec(t);
    if (c && numOf(c[1]) != null) return { key: `count|${what}`, n: numOf(c[1]) };
  }
  const avg = /\b(?:rank\w*|ranks?)\b[^.]{0,40}\baveraging (\d+(?:\.\d+)?)% shooting\b/i.exec(t);
  if (avg) return { key: "avg|fg%", n: 0 };
  return null;
}
export function newestClaims(lines) {
  const best = new Map(), keyOf = (l, c) => `${l.player || "team"}|${c.key}`;
  for (const l of lines || []) {
    const c = claimOf(l.text); if (!c) continue;
    const k = keyOf(l, c), b = best.get(k);
    const better = !b || (l.firstSeen || "") > (b.l.firstSeen || "") || ((l.firstSeen || "") === (b.l.firstSeen || "") && (c.n > b.n || (c.n === b.n && (l.score || 0) > (b.l.score || 0))));
    if (better) best.set(k, { l, n: c.n });
  }
  const keep = new Set([...best.values()].map((x) => x.l)), kept = [], dropped = [];
  for (const l of lines || []) { const c = claimOf(l.text); (c && !keep.has(l) ? dropped : kept).push(l); }
  return { kept, dropped };
}

// ---------- What to trim (0.49, from the user's review of the 11/13 slate) ----------
// The user's rule: keep what can still move — a streak, a club, a race, a count that grows, a rank this season, the
// series — and what is rare over a long span ("the most FTA in a regulation game since Dec. 12, 2014"). Trim what is a
// closed, past one-off (a season-opener total, a "first two games" fact, a pass made weeks ago, a trip to Mexico City)
// once the team has moved on, plus filler, a stat about the other venue, and lines garbled by the page layout.
// Not too strict: a team with few lines left gets its best trimmed ones back (up to 4 shown), and every trimmed line
// is listed on the page with its reason.
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const OPENER = /\b(?:season[- ]opener|season opener|opening night|opener)\b/i;
const DEBUT = /\b(?:NBA|career|team|Bulls|[A-Z][a-z]+) debut\b/;
const FIXED_WINDOW = /\b(?:first|opening) (?:two|three|four|five|six|seven|eight|nine|ten|\d{1,2}) (?:career )?games\b|\beach of the first (?:two|three|four|five|six|\d) games\b/i;
// 0.370.76 (found with the 12/21/26 review's finding 2: Brooklyn's "one of two players in NBA history to record 350+ PTS, 90+ AST and
// 60+ 3PM in their first 24 career games", his 24th on 12/20, was left off as "past one-off (61 days ago)", and Sacramento's
// "the first player since Michael Jordan to total at least 500 points through their first 20 career games" as 42 days old the
// week he did it; eleven such lines from 11/12 to 12/21): a player's first N career games end with his Nth, not on opening night
const CAREER_WINDOW = /\bfirst (\d{1,4}) career games\b/i;
const OPEN = /\b(?:active streak|consecutive|straight|in a row|has now|now has|now ranks|is now|career-best|this season|is averaging|averaging|leads? (?:the|all)|ranks? \w+ in the (?:NBA|league)|needs?|within|away from(?!\s+(?:the\s+)?(?:game|court|action|basketball|home))|on pace|on track|has recorded|has registered|has posted|has made|has scored|has appeared|has played|games? with)\b/i;

/** The latest date a line is about, ignoring a "since …" span and dates from other seasons ("most: 64 vs. PHI, 10/10/72"). */
// 0.370.135 (the 12/12 and 12/13 reviews, live again on 12/26: Trae Young's "276 assists over the first 31 games of the season,
// leading the league" cut as "66 days ago", Washington having played 31; "Since Nov. 23, Julius Randle is … 7th in the NBA with
// 347 total points" cut as 33 days old): the day after "since" opens a span that runs to now, and is not the day of the line; "the
// first N games of the season" end with the team's Nth game (`gameDays`), not on opening night
const SINCE_DAY = /\bsince (?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?!\d)|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/gi;
export function eventDate(text, { today, firstGame = null, gameDays = null } = {}) {
  const t = plain(text).replace(/\bsince\s+(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+)?(?:19|20)\d\d(?:-\d\d)?/gi, "").replace(SINCE_DAY, " ");
  const y = Number(today.slice(0, 4)), m0 = Number(today.slice(5, 7));
  const iso = (mo, d) => { const yr = mo > m0 + 1 ? y - 1 : y; return `${yr}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
  const out = [];
  for (const m of t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) {
    if (m[3] && !(Number(m[3].slice(-2)) === y % 100 || Number(m[3].slice(-2)) === (y - 1) % 100)) continue;
    if (Number(m[1]) <= 12 && Number(m[2]) <= 31) out.push(iso(Number(m[1]), Number(m[2])));
  }
  for (const m of t.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:[.,]?\s*((?:19|20)\d\d))?/gi)) {   // 0.160.0: "Nov. 9. 2022"
    if (m[3] && !(Number(m[3]) === y || Number(m[3]) === y - 1)) continue; // another season's date
    out.push(iso(MON[m[1].toLowerCase()], Number(m[2])));
  }
  const fw = !OPENER.test(t) && gameDays?.length ? /\b(?:first|opening) (two|three|four|five|six|seven|eight|nine|ten|\d{1,2}) (?:team )?games (?:of|this) (?:the |this )?season\b/i.exec(t) : null, fwN = fw ? (WORDN[fw[1].toLowerCase()] ?? +fw[1]) : 0;
  if (fwN) out.push(gameDays[Math.min(fwN, gameDays.length) - 1]);
  else if (firstGame && (OPENER.test(t) || FIXED_WINDOW.test(t))) out.push(firstGame);
  const ok = out.filter((d) => d <= today).sort();
  return ok.length ? ok[ok.length - 1] : null;
}

/**
 * 0.205.0 (the user, 12/1, of the Suns' "Recorded his 17,000th point on Dec. 1 at Lakers" shown on Dec. 1 before the game:
 * "he couldn't have set this mark today but in a previous season", and the Jazz's "three consecutive triple doubles (1/20-
 * 1/24)" when Nurkić had played two games): a line whose every date is before this season's first game, or is today or
 * later with no game played on it, is from another season. Not for a line that looks ahead ("tonight", "will"), and not for
 * a date after "since" (a reference point, not the feat).
 */
export function datedOutside(text, { today, first = null, played = new Set() } = {}) {
  if (!today || !first) return null;
  const t = plain(text).replace(/\bsince\s+(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:,\s+(?:19|20)\d\d)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/gi, "");
  if (/\btonight\b|\bwill\b|\bupcoming\b|\bnext\b|\benters?\b|\bentering\b/i.test(t)) return null;
  // a date after "the other time", "the last time", "previously" is the earlier one the line compares with
  const cmp = t.search(/\b(?:the other (?:time|one)|the (?:last|previous) time|previously|the other came)\b/i);
  // 0.333.3 (the 12/14/26 review, finding 8: Dallas's "Cooper Flagg joined Michael Jordan (1/2-1/7/88) as the only players in
  // NBA history to record … in three consecutive games (vs. ORL, 12/2/26)" was trimmed as "dated 01/02, before this
  // season's first game": the date read was the start of Jordan's range, and the line's own date, which carries its year,
  // was not read at all). THE RULES: (1) a date that carries a year is read with that year: this season's is the line's
  // own, any other is another season's and says nothing about this line; (2) a range takes the year its end carries
  // ("1/2-1/7/88" is two dates in 1988); (3) the dates in parentheses right after another player's name, after "joined",
  // "since", "after", "alongside" or "matching", are his, not the line's.
  const own0 = cmp > 0 ? t.slice(0, cmp) : t;
  const own = own0.replace(/\b([Jj]oined|[Jj]oining|[Jj]oins|[Ss]ince|[Aa]fter|[Aa]longside|[Mm]atching|[Mm]atched|[Bb]esides|[Oo]ther than)((?:\s+[A-Z][\w.'’-]+){1,4})\s*\([^()]*\d[^()]*\)/g, "$1$2")
    .replace(/\b(\d{1,2}\/\d{1,2})(\s*(?:-|–|to|through)\s*\d{1,2}\/\d{1,2}\/(\d{2,4}))\b/g, "$1/$3$2");
  const y = Number(today.slice(0, 4)), m0 = Number(today.slice(5, 7));
  // a month after this one is last calendar year's (December's notes saying "Jan. 20" mean last January)
  const iso = (mo, d) => `${mo > m0 ? y - 1 : y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const p2 = (n) => String(n).padStart(2, "0");
  const fullYear = (yy) => (String(yy).length > 2 ? +yy : +yy <= y % 100 ? 2000 + +yy : 1900 + +yy);
  // a week of leeway before the team's first game (a Player of the Week from Oct. 20 when its first game was 10/21)
  const before = new Date(Date.parse(`${first}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const ds = [], yeared = (yy, mo, d) => { const iso4 = `${fullYear(yy)}-${p2(mo)}-${p2(d)}`; if (iso4 >= before) ds.push(iso4); };
  for (const m of own.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) { if (!(+m[1] <= 12 && +m[2] <= 31)) continue; if (m[3]) yeared(m[3], +m[1], +m[2]); else ds.push(iso(+m[1], +m[2])); }
  for (const m of own.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:[,.]?\s*((?:19|20)\d\d))?/gi)) { if (m[3]) yeared(m[3], MON[m[1].toLowerCase()], +m[2]); else ds.push(iso(MON[m[1].toLowerCase()], +m[2])); }
  // 0.370.163 (the 12/29 and 12/30 home page reviews: Houston's "Rockets are 6-4 over the past 10 games after losing 10 of the
  // previous 12 games from 10/26/21-4/7/24" and "…from 1/10/21-12/28/21", shown as current): a span written as two dates that
  // both carry another season's year, in a line with no date of this season, is that season's line
  if (!ds.length) {
    const span = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*(?:-|–|to|through)\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(own0);
    return span && !/\blast (?:season|year)\b|\b(?:19|20)\d\d-\d\d\b/i.test(own0) && `${fullYear(span[6])}-${p2(span[4])}-${p2(span[5])}` < before ? `dated ${span[0].replace(/\s+/g, "")}, another season's span` : null;
  }
  const inSeason = ds.filter((d) => d >= first && d < today && played.has(d));
  if (inSeason.length) return null;
  // the 12/26/26 review, finding 3 (seven Orlando lines, "As of Dec. 26, ranks first in the NBA in three-point field goals made …",
  // trimmed on 12/26 as "a day with no game played yet: another season's"): "as of" the day of the notes, or a day before it, is
  // the day the numbers were taken, not the day something happened
  if (/\bas of (?:(?:Jan|Feb|Mar|Apr|May|Oct|Nov|Dec)[a-z]*\.? \d{1,2}|\d{1,2}\/\d{1,2})\b/i.test(own) && ds.length === 1 && ds[0] === today) return null;
  const late = ds.filter((d) => d >= today);
  // today or later counts only for a line that says it happened (a schedule note, "in Texas for back-to-back contests (Dec.
  // 1-2)", is about this week)
  const past = /\b(?:recorded|scored|became|posted|had|tallied|grabbed|dished|notched|set|reached|hit|made|finished|joined|tied|matched|totaled|went|was)\b/i.test(own);
  return late.length && late.length === ds.length && past ? `dated ${late[0].slice(5).replace("-", "/")}, a day with no game played yet: another season's`
    : ds.every((d) => d < before) ? `dated ${ds[0].slice(5).replace("-", "/")}, before this season's first game: another season's` : null;
}
/** 0.205.0 (the user, 12/1, of the Blazers' "Jrue Holiday ranks highly in several bench categories": "it leaves me having to
 *  do research instead of telling me"): a line with no number and no mark (first, only, most, record, career, history …). */
/** A sentence whose whole claim is a career or season high it gives no number, date or opponent for. */
export function highNoNumber(text) {
  const t = plain(text);
  return /\b(?:career|season)[- ](?:high|best|low)\b/i.test(t) && !/\d/.test(t) && !/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen)\b/i.test(t) && !/\b(?:vs\.?|against|at) (?:the )?[A-Z]/.test(t);
}
export function vagueLine(text) {
  const t = plain(text);
  return !/\d/.test(t) && !/\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|only|most|fewest|record|career|history|all-time|leads?|straight|consecutive|best|worst|highest|lowest|never|every|since|triple-double|double-double|once|twice|streak|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|hundred|thousand)\b/i.test(t);
}

/** Rare over a long span: "since 2014", "since 1985-86", "first time in 12 years". */
/** 0.227.0: rare over a long span, as a reason to keep an old line: the span, and the line a first, an only or a record on
 *  it, not a 2nd place or lower ("tied for the fourth-most … since 1973-74"). */
export const rareSpan = (text, today) => longSpan(text, today) && !(rankOf(plain(text))?.rank > 1);
export function longSpan(text, today) {
  const y = Number(today.slice(0, 4));
  const m = plain(text).match(/\bsince\s+(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+)?((?:19|20)\d\d)/i);
  if (m && y - Number(m[1]) >= 10) return true;
  const n = plain(text).match(/\b(?:in|over|more than|first time in)\s+(?:over\s+)?(\d{2,3})\s+years\b/i);
  return !!(n && Number(n[1]) >= 10);
}

/**
 * Why a line should be trimmed tonight, or null to keep it.
 *   { box, today, home: true|false|null (tonight's venue for this team) }
 */
/**
 * 0.78: a season total the box scores say this season can't hold yet ("Shot a career-high .671 (403-601 FG) from the
 * floor" in mid-November; "at least one steal in a career-high 42 games" after 14 games; the user, 11/16). Both were
 * last season's bullets under a header the reader didn't know. Returns the reason, or null.
 * Career totals and spans ("in his career", "since 2023-24", "all-time") are left alone.
 */
export function cantBeThisSeason(text, { box = null, playerId = null } = {}) {
  if (!box || !(box.games || []).length) return null;
  const t = plain(text);
  if (/\b(?:in|of|for|over) (?:his|her|their) career\b|\bcareer (?:totals?|games|starts|points|rebounds|assists)\b|\ball-time\b|\bsince\b|\b(?:last|past|previous) (?:\w+ )?(?:seasons?|years?)\b|\bhistory\b|\blast season\b/i.test(t)) return null;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const gp = box.games.length;
  const m = t.match(/\bcareer[- ](?:high|best) (\d{2,3}) (?:games|times|contests|starts)\b|\b(\d{2,3}) (?:games|times|contests|starts),? (?:a|his|which (?:is|was) a) career[- ](?:high|best)\b|\ba career[- ](?:high|best) (\d{2,3}) times\b/i);
  if (m) { const n = +(m[1] || m[2] || m[3]); if (n > gp) return `last season's count (${n} games; the team has played ${gp})`; }
  if (playerId) {
    const sum = (key) => box.games.reduce((a, g) => a + (g.pl?.[playerId]?.[k[key]] || 0), 0);
    for (const sh of t.matchAll(/\((\d{2,4})-(?:of-)?(\d{2,4})\s*(FGs?|3FGs?|3PT|3-PT|FTs?)\)/g)) {
      const att = +sh[2], key = /^3/.test(sh[3]) ? "fg3a" : /^FT/.test(sh[3]) ? "fta" : "fga";
      const have = sum(key);
      if (+sh[1] <= att && att >= 40 && att > have * 1.05) return `last season's total (${sh[1]}-${att}; he has ${have} ${key === "fga" ? "field goal attempts" : key === "fta" ? "free throw attempts" : "three-point attempts"} this season)`;
    }
    // 0.363.0 (the 12/16 home page review, finding 6: "Olivier-Maxence Prosper scored a career-high 31 points, but the Houston
    // Rockets … send the Memphis Grizzlies to their fifth straight loss", a game of 3/27/26; his high this season is 16): a
    // career high in one game that he has not had in any game this season is an earlier season's. Only for a player who
    // has been with the team since its first games (his games elsewhere this season are not in this box).
    const hi = t.match(/\bcareer[- ](?:high|best)(?:[- ]tying)? (\d{1,3}) (points|rebounds|assists|steals|blocks)\b/i) || t.match(/\b(\d{1,3}) (points|rebounds|assists|steals|blocks),? (?:a|his|her|for a|which (?:is|was) a) (?:new )?career[- ](?:high|best)\b/i);
    if (hi && !DATED.test(t) && box.games.slice(0, 5).some((g) => g.pl?.[playerId])) {   // a dated one is settled by its date
      const key = { points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk" }[hi[2].toLowerCase()], best = Math.max(0, ...box.games.map((g) => g.pl?.[playerId]?.[k[key]] || 0));
      if (k[key] != null && +hi[1] > best) return `an earlier season's game (a career-high ${hi[1]} ${hi[2].toLowerCase()}; his most this season is ${best})`;
    }
  }
  return null;
}

/**
 * 0.157.0 (the user, 11/25, on "Recorded multiple blocks in consecutive games (Nov. 2 and Nov. 4) for the first time in
 * his career" shown three weeks later: "there has to be a balance in time from note from game notes and how important it
 * is"): how many days a dated happening that is over keeps a place, by how big the claim is.
 *   - a first, an only or a record in NBA history: SHELF.nba days
 *   - the same in a team's history: SHELF.team days
 *   - everything else (a recap, a career or season high, a pass on a list): the rule since 0.49, two games or a week
 * A pass on a list ("passed Julius Erving for the 79th most points in NBA history") is a recap: the place he holds now
 * is the line (the user, 11/16). A player averaging SHELF.starPpg or more gets half as long again on the first two.
 * The lengths agree with what the user cut on 11/13: an NBA-history first at 23 days, a team-history first at 11.
 */
// 0.288.0 (the user, 12/8, on the 12/7 review's judgment call "Should a closed one-off that is 5 weeks old still rank?",
// of Golden State's win after trailing by 25 on 10/30, still ranked and marked New on 12/7, and the Bulls' 47 free throws
// in the opener; put to him as "off tonight's ranked list after 14 days, and never marked New": "that's fine"): a mark
// rare over ten years or more no longer keeps a closed one-off for good. It keeps its place SHELF.rare days (the 14 is
// Claude's, the same as a first in NBA history), losing rank as it ages like any other, and then it is trimmed. This
// takes back the exemption of 11/16 ("the most FTA in a regulation game since Dec. 12, 2014" stays) for a happening
// that is over; a line about something still going is not a closed one-off and is untouched.
export const SHELF = { nba: 14, team: 10, recap: 7, grace: 2, star: 1.5, starPpg: 20, penalty: 2.5, standing: 14, rare: 14 };
// 0.160.0: the dates in a line that are its own, not a comparison's: "(other: Leonard Miller - 19 points at MIL, 10/23)",
// "the other time coming from Feb. 26 to March 6", "(since 11/13)", "for the first time since 11/2" say when something
// else happened, or where a span starts.
export const ownDates = (text) => plain(text)
  .replace(/\((?:others?|previous(?:ly)?|prev\.?|last|most|record|high|career[- ]high|season[- ]high|franchise record|the other)\b[^)]*\)/gi, " ")
  .replace(/\bthe other (?:times?|instances?|occasions?)\b[^;]*/gi, " ")   // to the end: "Feb." would stop a sentence match
  .replace(/\bsince (?:the )?(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/gi, " ");
const LIST_PASS = /\b(?:pass(?:ed|ing|es)|surpass\w*|moved (?:past|into|up)|eclips\w*|overt(?:ook|ak\w*)|entered the top|climbed)\b/i;
const FIRST_OR_RECORD = /\b(?:first|only|youngest|oldest|fastest|records?)\b|\b(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)) (?:\w+ ){0,2}(?:players?|rookies?|guards?|forwards?|centers?|teams?|duos?|trios?|pairs?|reserves?|teammates|teenagers?|starters?)\b/i;
export function shelfLife(text, { star = false } = {}) {
  const t = plain(text);
  const big = FIRST_OR_RECORD.test(t) && !LIST_PASS.test(t);
  // a team's own history first ("in Bulls history", "the franchise record"), then the league's
  const teamScope = /\b(?:franchise|team|club)(?:['’]s)? (?:history|record|all-time)\b|\b[A-Z][A-Za-z]+(?:['’]s|s['’]) all-time\b|\bin (?!NBA\b)[A-Z][A-Za-z]+ history\b/.test(t);
  const nbaScope = !teamScope && /\b(?:NBA|league) history\b|\ball-time\b|\bNBA record\b/i.test(t);
  const [days, why] = big && nbaScope ? [SHELF.nba, "an NBA-history first"] : big && teamScope ? [SHELF.team, "a team-history first"] : [SHELF.recap, "a recap"];
  return { days: Math.round(days * (star && why !== "a recap" ? SHELF.star : 1)), why, recap: why === "a recap" };
}
const isStar = (box, playerId) => {
  if (!box || !playerId) return false;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  const rows = (box.games || []).map((g) => g.pl?.[String(playerId)]).filter((r) => r && r[k.min] > 0);
  return rows.length >= 5 && rows.reduce((a, r) => a + (r[k.pts] || 0), 0) / rows.length >= SHELF.starPpg;
};
// a run told in the past tense: "Recorded multiple blocks in consecutive games (Nov. 2 and Nov. 4)…"
const RUN_ANY = /\b(?:consecutive|straight|in a row)\b/i;
const PAST_VERBS = "recorded|tallied|posted|had|scored|notched|registered|made|grabbed|dished|blocked|finished|totaled|became|earned|reached|shot|hit|collected|handed out|pulled down|knocked down|logged|compiled|produced|put up|went";
const PAST_LEAD = new RegExp(`^(?:[A-Z][\\w.'’-]+ ){0,3}(?:${PAST_VERBS})\\b`, "i"), PAST_ANY = new RegExp(`\\b(?:${PAST_VERBS})\\b`, "i");
// words that say it is still going
const PRESENT = /\b(?:has|(?<!to )have|is|are|active|current(?:ly)?|now|averag\w+|leads?|ranks?|needs?|on pace|on track|within|away from)\b/i;   // "to have" is not "they have"

/**
 * A line about a dated happening that is over: { when, age (days), since (the team's games after it), days, why, recap },
 * or null for anything still going, undated, or rare over ten years or more.
 */
/**
 * 0.288.1: a team's run of wins is over once the team has lost: "the Warriors have had four consecutive comeback wins after
 * trailing by 10-or-more points" (Golden State's notes, 12/7; the run was Oct. 30 - Nov. 5, the sentence before it says)
 * reads as still going in the present perfect, and the box scores show a loss on 11/11. Only for a line the reader dated
 * (`dated`, the run's last game), so the loss is after the run.
 */
function runOver(line, t, box, today) {
  if (line.player || !line.dated?.d || !RUN_ANY.test(t) || !/\bwins\b|\bwon\b/i.test(t) || /\blos(?:s|ses|ing)\b/i.test(t)) return false;
  return (box?.games || []).some((g) => g.d > line.dated.d && g.d < today && g.pf != null && g.pf < g.pa);
}
/** 0.340.0: "to record a 50-point game" (a typo of "point" too): -> { n, stat, word } or null; not a count of them ("his 5th 40-point game") or another season's. */
const MON_SAY = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."];
const ONE_N_GAME = /\b(?:record|post|have|score|tally|log|put up|had|recorded|posted|scored|tallied|logged)(?:ed|s)? an? (\d{2})-(point|ponit|piont|pont|rebound|assist) (?:game|performance|outing)\b/i;
export function oneNGame(text) {
  const t = plain(text), m = ONE_N_GAME.exec(t);
  if (!m || /\b(?:career|this season|last season|in (?:19|20)\d\d|\d{1,2}\/\d{1,2}|(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2})\b|\b\d{1,3}(?:st|nd|rd|th) (?:career )?\d{2}-(?:point|rebound|assist)/i.test(t)) return null;
  const word = /^p/i.test(m[2]) ? "point" : m[2].toLowerCase();
  return { n: +m[1], stat: { point: "pts", rebound: "reb", assist: "ast" }[word], word };
}
/**
 * 0.364.0: a one-game feat a sentence tells without a date, by two or more marks after "to have / post / record …" ("to have
 * 40 points, 10 rebounds and 5 assists off the bench") or as "a triple-double". -> { what, stats, test(row, k) } or null.
 * Not a count of such games, an average, a stretch, a part of a game, a career or another season.
 */
export function oneFeat(text) {
  const t = plain(text).replace(/\bsince (?:the )?(?:19|20)\d\d(?:-\d\d)?\b(?:\s*\([^)]*\))?/gi, " ");
  if (/\bcareer\b|\blast season\b|\bin (?:19|20)\d\d\b|\b\d{1,2}\/\d{1,2}\b|\b(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b|\baverag|\bper game\b|\bstraight\b|\bconsecutive\b|\bin a row\b|\b(?:past|last|first) \w+ games\b|\bgames\b|\btimes\b|\bquarters?\b|\bhal(?:f|ves)\b|\bplayoffs?\b/i.test(t)) return null;
  // 0.370.133 (the 12/26/26 review, finding 8: Ejiofor's "10+ points, 5+ rebounds and 5+ assists in 15-or-fewer minutes" of 11/6): and
  // within the minutes the sentence gives
  const cap = (t.match(/\bin (?:just |only |under )?(\d{1,2})(?:-or-(?:fewer|less)| or (?:fewer|less))? minutes\b/i) || [])[1];
  const bench = /\boff the bench\b|\bas a reserve\b/i.test(t), sub = (r, k) => (!bench || (k.starter != null && r[k.starter] === 0)) && (!cap || (k.min != null && r[k.min] <= +cap));
  const m = t.match(/\bto (?:have|post|record|tally|register|produce|log|put up|notch|total|finish with|score)\s+((?:(?:at least\s+)?\d{1,2}\+?\s+(?:points|rebounds|assists|steals|blocks)(?:,\s*|\s+and\s+|,\s+and\s+)?){2,5})/i);
  if (m) {
    const marks = [...m[1].matchAll(/(\d{1,2})\+?\s+(points|rebounds|assists|steals|blocks)/gi)].map((x) => ({ stat: { points: "pts", rebounds: "reb", assists: "ast", steals: "stl", blocks: "blk" }[x[2].toLowerCase()], min: +x[1] }));
    if (marks.length >= 2) return { what: `game with ${marks.map((x) => `${x.min}+ ${WORD[x.stat]}`).join(", ")}${bench ? " off the bench" : ""}`, stats: marks.map((x) => x.stat), test: (r, k) => sub(r, k) && marks.every((x) => (r[k[x.stat]] || 0) >= x.min) };
  }
  if (/\b(?:a|his first|her first|his lone|the first) triple-double\b/i.test(t) && !/\btriple-doubles\b|\b(?:\d{1,3}(?:st|nd|rd|th)|second|third|fourth|fifth) (?:career )?triple-double\b/i.test(t))
    return { what: "triple-double", stats: ["pts", "reb", "ast", "stl", "blk"], test: (r, k) => sub(r, k) && ["pts", "reb", "ast", "stl", "blk"].filter((x) => (r[k[x]] || 0) >= 10).length >= 3 };
  return null;
}
/**
 * 0.370.140 (the 12/19 and 12/26 reviews: "He became the third player … in a single game, joining Tracy McGrady (six times) and Paolo
 * Banchero (Dec. 18 at BKN)", which is Suggs's game): the date we add stands beside the feat, before ", joining" the others who did it.
 */
export const stampAt = (text, say) => (/,\s+(?:joining|and joins|passing|surpassing|tying)\s+\p{Lu}/u.test(text) ? text.replace(/,(\s+(?:joining|and joins|passing|surpassing|tying)\s+\p{Lu})/u, ` (${say}),$1`) : text.replace(/\.?\s*$/, ` (${say}).`));
export { gameFits } from "./boxscore.js";
export function closedEvent(line, { box = null, today } = {}) {
  if (!today) return null;
  const t = plain(line.text), d = line.facts || describe(line.text, line);
  const games = (box?.games || []).filter((g) => g.d < today).map((g) => g.d).sort();
  // 0.288.1: a line with no date of its own takes the one the reader found for it (the sentence before it in the notes,
  // checked against the box scores, or the one game the box scores say it names: src/notes/boxscore.js datedFromNotes).
  // Only here, for a happening that is over: a standing line ("ranks third", "has 24 rebounds through …") is not aged by it.
  // When every date in the text is a comparison ("the other time coming from Feb. 26 to Mar. 3, 2023": ownDates drops it), the
  // found date is the line's.
  // Only a date the box scores back (the game the line names, his numbers that day, his Nth game) or a run of wins the box
  // scores show is over: a date from the sentence before alone would age standing lines the wording doesn't catch
  // ("Since Chris Finch took over …, the Wolves have held their opponents under 40.0% shooting 63 times, the third most":
  // Minnesota's notes of 11/10, a count as of that day, trimmed on its own day in the first try).
  const backed = line.dated?.d && (/box score|cup schedule/.test(line.dated.how || "") || runOver(line, t, box, today));
  const dated = backed && line.dated.d < today ? line.dated.d : null, careerDay = line.careerGame && CAREER_WINDOW.test(t) ? eventDate(line.text, { today }) || line.careerGame.d : null, inText = careerDay || eventDate(line.text, { today, firstGame: games[0] || null, gameDays: games });
  const when = (dated && inText && !eventDate(ownDates(line.text), { today }) ? null : inText) || dated;
  if (!when) return null;
  const since = games.filter((g) => g > when).length;
  // A stretch against the start of the season ("averaging 108.0 over the past 5 games after averaging 120.7 the first 7") is now.
  const stretch = /\b(?:past|last) (?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (?:games|GP|contests)\b|\bsince entering\b|\bper overall\b|\boverall this season\b|\b\d+ (?:straight|consecutive) games\b[^.]{0,40}\bthis season\b/i.test(t);
  const singleGame = (line.dated?.how || "").startsWith("box score: his only") || OPENER.test(t) || DEBUT.test(t) || /\bin (?:his|her|their) return\b|\breturn to play\b/i.test(t) || (FIXED_WINDOW.test(t) && !stretch) || /\bin a (?:single )?game\b|\btraveled to\b|\b(?:passed|surpassed|moved past|eclipsed|overtook)\b[^.]{0,80}\bon (?:\w+\.? \d|\d)/i.test(t);
  // 0.157.0: a run in the past tense whose last printed date the team has played past is over (or the count is old):
  // "consecutive" alone no longer makes it a live streak.
  // 0.158.0: the past-tense verb can come anywhere ("With 29 points … on Nov. 10th, he recorded his seventh consecutive
  // game with 20+ points and 5+ assists, the second longest streak this season": still shown 15 days later), and then
  // only a series line, a race or a live hook keeps it open.
  const closedRun = (since >= 1 && RUN_ANY.test(t) && PAST_ANY.test(t) && !PRESENT.test(t)) || runOver(line, t, box, today);
  // A happening led by a past-tense verb with its game's date ("Recorded his second game with 20+ points and 10+ assists
  // vs. LAL (11/4), becoming the sixth teenager in NBA history…", 21 days old): "game with" doesn't make it a growing count.
  // 0.159.0: the same when the game itself is the subject ("The Nov. 6 game marked Lyles' seventh career game with 3+
  // steals", shown 19 days later), and "career-best" or "this season" inside such a telling is that night's count too
  // ("Scored a career-high 18 points with a career-best 9 rebounds … on Nov. 19", "Logged his third game this season
  // with 15+ REB … at Atlanta (Nov. 20)"): a recap, kept two games or a week like any other.
  // 0.333.9 (the 12/14/26 review, finding 14: Dallas's "The 37-point victory marked Dallas' largest margin of victory this season
  // and its largest in franchise history against the Nets", from 11/8 and dated there by the box score, was one of its
  // three top notes lines 36 days on, on a night against another team): a sentence whose subject is the game itself ("The
  // win marked …", "The 37-point victory was …", "The loss snapped …") is that game's recap, with no date in its opening.
  const GAME_SUBJECT = /^The (?:\d{1,3}-point |[a-z]+-point |(?:road|home|overtime|comeback|wire-to-wire|blowout) )?(?:win|victory|loss|defeat|triumph|comeback) (?:marked|was|gave|made|moved|improved|snapped|ended|extended|dropped|pushed)\b/i;
  const pastTelling = since >= 1 && (PAST_LEAD.test(t) || GAME_SUBJECT.test(t) || /^(?:The )?(?:(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d{1,2}|\d{1,2}\/\d{1,2}) (?:game|win|loss|victory|contest) (?:marked|was|gave|made)\b/i.test(t)) && !PRESENT.test(t);
  const openWords = OPEN.test(pastTelling ? t.replace(/\bgames? (?:this season )?with\b|\bcareer-best\b|\bthis season\b/gi, " ") : t);
  const live = !!line.matchup || line.kind === "pass" || line.kind === "next" || !!line.hook?.live;
  // 0.370.81 (the 12/22/26 review, finding 3: Dallas's "Cooper Flagg joined Michael Jordan (1/2-1/7/88) as the only players in NBA
  // history to record … in three consecutive games (vs. ORL, 12/2/26)" was #11 on the page 20 days on; its rule: "a one-off feat
  // dated by its own game falls under the 14-day shelf"): a club told as the day he joined it ("joined …", "became …"), in the past
  // tense and with that game's date, is a happening of that date. A club told as standing ("is one of three players …") stays open.
  const joinedOn = d.type === "club" && !!when && /\b(?:joined|became)\b/i.test(t) && !PRESENT.test(t);
  const open = !singleGame && (closedRun || (joinedOn && since >= 1) ? live : stretch || openWords || /\branks? (?:t-)?\w+ in (?:the )?(?:NBA|league)\b/i.test(t) || d.type === "club" || d.type === "race" || d.type === "streak" || live);
  // 0.315.2: a line about Cup games of a kind the team has no more of is over, however it is worded ("is the only player
  // this season to average … through four NBA Cup Group Stage games" reads as a club still open)
  if (open && !line.cupOver) return null;
  const star = isStar(box, line.playerId), age = Math.round((Date.parse(today) - Date.parse(when)) / 864e5), life = shelfLife(t, { star });
  // 0.288.0: rare over a long span (0.227.0: a first, an only or a record on it) is a shelf life of SHELF.rare days, not an
  // exemption: never a recap's week, never shorter than what the line's own kind gives it, and half as long again for a
  // star, as every other shelf is (SHELF.star: Wembanyama's 50 points on 11/21, "the first player since 1973-74 to …",
  // was 17 days old on 12/8 and keeps its place 21)
  const rareDays = Math.round(SHELF.rare * (star ? SHELF.star : 1));
  if (rareSpan(t, today)) return { when, age, since, ...life, recap: false, days: Math.max(life.recap ? 0 : life.days || 0, rareDays), why: life.recap || !(life.days >= rareDays) ? "a mark rare over ten years or more" : life.why, rare: true };
  return { when, age, since, ...life };
}
// ---------- How far off a countdown is (0.159.0) ----------
// The page's own milestone lines are ranked by the chance it happens tonight, and dropped under 25%. A countdown printed
// in the notes had no such measure: "Is 21 assists short from the 1,000th of his career" (Bobby Portis, 1.4 a game: about
// fourteen games off) ranked 28th of 650 on 11/25, above Antetokounmpo's "46 points short from the 22,000th" (two games).
const REACH_STAT = [
  ["oreb", /^offensive (?:rebounds?|boards?)$/i], ["dreb", /^defensive (?:rebounds?|boards?)$/i], ["reb", /^(?:total )?(?:rebounds?|boards?)$/i],
  ["fg3m", /^(?:3-?pointers?|three-?pointers?|threes|triples|3-?pt field goals?|three-point field goals?|3PM|3FGM?|3-pointers? made)$/i],
  ["ftm", /^(?:free[- ]throws?|FTM?|made free throws?)$/i], ["fgm", /^(?:field goals?|FGM?|made field goals?)$/i],
  ["pts", /^points?$/i], ["ast", /^assists?$/i], ["stl", /^steals?$/i], ["blk", /^(?:blocks?|blocked shots?)$/i], ["gp", /^(?:games?|games? played|appearances?)$/i], ["w", /^(?:wins?|victories)$/i]];
const REACH_WORD = "((?:offensive |defensive |total |made |three-point |3-?pt )?[A-Za-z3][\\w-]*(?: (?:field goals?|throws?|shots?|played))?)(?: made)?";
const REACH_RE = [
  new RegExp(`\\b(\\d[\\d,]*) ${REACH_WORD} (?:short (?:of|from)|shy of|away from|from (?:tying|passing|reaching|becoming|moving|the\\b|his\\b|\\d))`, "i"),
  new RegExp(`\\bneeds? (?:just |only )?(\\d[\\d,]*) (?:more )?${REACH_WORD} (?:to|for)\\b`, "i")];
/**
 * 0.370.75 (the 12/21/26 review, finding 1: Cleveland's "He is also less than 300 points away from 30,000 for his career" got "he
 * had 22 points on 12/20 (vs UTA), so 278 to go"; Harden had 29,854, so 146; its rule: "A 'within N of a mark' hook counts
 * from our career total, never from the notes' rounded 'less than N'"): a countdown whose number is a round one ("less than",
 * "within", "about"), to a round career mark the sentence names. -> { said, stat, word, target } or null.
 * roundedLeft: what is left of it, from every game of his career on file: { total, left } or null when the career logs are
 * not there or do not agree with the sentence (he would have more left than it says). Not a franchise's mark.
 */
const ROUNDED = "(?:less than|fewer than|under|within|inside of|about|around|nearly|almost|roughly|approximately|just over|a little over|more than|over|some)";
const ROUND_RE = new RegExp(`\\b(${ROUNDED}) (\\d[\\d,]*) ${REACH_WORD} (?:short (?:of|from)|shy of|away from|from|of) (?:reaching )?(\\d{1,3}(?:,\\d{3})+|\\d{3,5})\\b`, "i");
export function roundedReach(text) {
  const t = plain(text), m = t.match(ROUND_RE), num = (x) => Number(x.replace(/,/g, "")), stat = m && REACH_STAT.find(([, re]) => re.test(m[3].trim()))?.[0];
  if (!stat || stat === "w" || !/\bcareer\b|\b(?:NBA|league) history\b|\ball-time\b/i.test(t)) return null;
  return { how: m[1].toLowerCase(), said: num(m[2]), stat, word: m[3].trim(), target: num(m[4]), franchise: /\b(?:franchise|team|club)\b|\bwith the [A-Z]|\bas an? [A-Z][a-z]+\b|\bin a [A-Z][a-z]+ uniform\b/.test(t) || /\b(?:postseason|playoffs?)\b/i.test(t) };
}
export function roundedLeft(l, { box = null, cbox = null } = {}) {
  const r = l?.playerId && box && cbox ? roundedReach(l.text) : null;
  if (!r || r.franchise) return null;
  const past = gamesOf(l.playerId, { cbox }), all = gamesOf(l.playerId, { box, cbox });
  if (!past.length || all.some((g) => r.stat !== "gp" && g.v(r.stat) == null)) return null;
  const total = r.stat === "gp" ? all.length : all.reduce((a, g) => a + g.v(r.stat), 0), left = r.target - total;
  return left > (/^(?:just over|a little over|more than|over)$/.test(r.how) ? 1.25 * r.said : /^(?:about|around|roughly|approximately|some)$/.test(r.how) ? 1.1 * r.said : r.said) ? null : { ...r, total, left };
}
/**
 * 0.182.0 (the user, 11/28, of "Brandon Miller is 3 3-pointers made away from passing P.J. Washington Jr. for seventh-most
 * in franchise history", from Charlotte's notes for 11/25, still up on 11/28: "miller passed washington in the previous
 * game"; he made 4 that night). A countdown from notes printed for a game that has since been played is set against the
 * box scores of that game and every one after it: what he needed, less what he has had. Covered: the line says it is
 * done, and it is out of date (off the Watch List; it stays on the team's list with the flag). Part of the way: the line
 * says what is left. The notes' words are not changed.
 * notesDate: the game date printed on the notes; only for notes of an earlier game. Mutates and returns the line.
 */
export function staleReach(l, notesDate, box, cbox = null) {
  if (!l || !notesDate || !box || !l.playerId || l.hook?.stale) return l;
  const t = plain(l.text);
  if (ROUND_RE.test(t)) return l;   // 0.370.75: "less than 300" is no number to subtract from; sayRounded has it from his career total
  let m = null; for (const re of REACH_RE) { m = t.match(re); if (m) break; }
  if (!m) return l;
  const need = Number(m[1].replace(/,/g, "")), stat = REACH_STAT.find(([, re]) => re.test(m[2].trim()))?.[0];
  if (!need || !stat || stat === "w") return l;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i])), id = String(l.playerId);
  if (stat !== "gp" && k[stat] == null) return l;
  const since = (box.games || []).filter((g) => g.d >= notesDate && (g.pl?.[id]?.[k.min] > 0 || (g.z || []).includes(id)));
  if (!since.length) return l;
  const got = stat === "gp" ? since.length : since.reduce((a, g) => a + (g.pl[id][k[stat]] || 0), 0);
  if (!got) return l;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, word = m[2].trim().replace(/\s+made$/i, ""), n = since.length;
  const one = n === 1 ? `on ${md(since[0].d)} (${since[0].home ? "vs" : "at"} ${since[0].opp})` : null;
  // what he has done since, in the notes' own word for it: "he had 4 3-pointers on 11/25 (vs CHI)", "he has played 2 games since"
  const did = stat === "gp" ? (one ? `he played ${one}` : `he has played ${n} games since`) : one ? `he had ${got} ${got === 1 ? word.replace(/s$/, "") : word} ${one}` : `he has had ${got} ${got === 1 ? word.replace(/s$/, "") : word} in ${n} games since`;
  l.reachNow = { need, got, left: Math.max(0, need - got), stat, since: n };
  if (got >= need) {
    l.tag = "Already done";
    l.hook = { text: `Out of date: these are the notes for ${md(notesDate)}. He needed ${need}, and ${did}: this is done.`, live: false, stale: true };
  } else if (!l.hook) l.hook = { text: `The notes are behind: ${did}, so ${need - got} to go.`, live: true };
  return l;
}
/** 0.370.75: a rounded countdown says his own number, in new notes and old ones alike; past the mark, it is done. Mutates and returns the line. */
export function sayRounded(l, { box = null, cbox = null } = {}) {
  const r = l && !l.hook?.stale ? roundedLeft(l, { box, cbox }) : null;
  if (!r) return l;
  const n = (x) => x.toLocaleString("en-US"), word = r.stat === "gp" ? "games" : r.word.replace(/\s+made$/i, "").replace(/^(?:total|made) /i, "");
  l.reachNow = { need: r.said, left: Math.max(0, r.left), stat: r.stat, total: r.total, target: r.target };
  if (r.left <= 0) { l.tag = "Already done"; l.hook = { text: `Out of date: the box scores have him at ${n(r.total)} career ${word}, past ${n(r.target)}.`, live: false, stale: true }; }
  else if (!l.hook) l.hook = { text: `The box scores have him at ${n(r.total)} career ${word}, ${n(r.left)} from ${n(r.target)}.`, live: true };
  return l;
}
/**
 * A countdown's distance: { need, stat, per (a game this season), games (need / per) }, or null when the line isn't one,
 * the stat isn't in the box scores, or he has played fewer than three games. A team's wins count against its record.
 */
export function reach(line, { box = null } = {}) {
  if (!box || !(box.games || []).length) return null;
  const t = plain(line.text);
  let m = null; for (const re of REACH_RE) { m = t.match(re); if (m) break; }
  if (!m) return null;
  // 0.370.75: a rounded countdown is as far off as his career total says ("less than 300", 146 left)
  const need = line.reachNow?.total ? line.reachNow.left : Number(m[1].replace(/,/g, "")), stat = REACH_STAT.find(([, re]) => re.test(m[2].trim()))?.[0];
  if (!need || !stat) return null;
  const k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
  let per;
  if (stat === "w") { if (line.playerId) return null; per = box.games.filter((g) => g.pf > g.pa).length / box.games.length; }
  else {
    if (!line.playerId) return null;
    const rows = box.games.map((g) => g.pl?.[String(line.playerId)]).filter((r) => r && r[k.min] > 0);
    if (rows.length < 3) return null;
    per = stat === "gp" ? rows.length / box.games.length : k[stat] == null ? null : rows.reduce((a, r) => a + (r[k[stat]] || 0), 0) / rows.length;
    if (per == null) return null;
  }
  const games = per > 0 ? need / per : Infinity;
  return { need, stat, per: Math.round(per * 100) / 100, games: Number.isFinite(games) ? Math.round(games * 10) / 10 : null };
}
/** What a countdown loses in rank for being far off: nothing within two games' reach, then half a point each time the
 *  distance doubles, 1.5 at most (four games 0.5, eight 1.0, sixteen or more 1.5). The line stays on the page. */
export const farShare = (r) => (!r ? 0 : r.games == null ? 1.5 : r.games <= 2 ? 0 : Math.min(1.5, Math.round(0.5 * Math.log2(r.games / 2) * 100) / 100));

/**
 * What a kept line loses in rank (× SHELF.penalty): 0 while fresh (SHELF.grace days), 1 at the end of its shelf life,
 * and slowly at first (the square of the way through). An NBA-history first three days old loses next to nothing; at
 * day 8 a quarter; at day 14 all of it.
 */
export const agedShare = (ev) => (!ev || ev.recap ? 0 : Math.max(0, Math.min(1, (ev.age - SHELF.grace) / Math.max(1, ev.days - SHELF.grace))) ** 2);

// "9-2 against the Pistons over their past 11 games": a record, a team, and the last N games or meetings
const SERIES_VS = new RegExp(`\\b\\d{1,2}-\\d{1,2} (?:against|versus|vs\\.?) (?:the )?(${TEAM_WORDS.map(([, w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")}) (?:over|in|across) (?:their|the|its) (?:last|past|previous) \\d{1,2} (?:games|meetings|matchups)\\b`);
export function trimReason(line, { box = null, today, home = null, opp = null, oppArena = null } = {}) {
  const t = plain(line.text);
  // 0.158.0: a sentence the next column cut off ("Only had more than 6 rebounds once over the past 6 games after.", Houston 11/25)
  if (/\b(?:after|before|and|or|the|of|with|to|for|while|when|than|by|from|a|an|as|but)\.?$/i.test(t.trim()) && !/\b(?:and|or) (?:more|counting|so on)\.?$/i.test(t.trim())) return "garbled (cut off mid-sentence)";
  { const cant = cantBeThisSeason(line.text, { box, playerId: line.playerId }); if (cant) return cant; }
  // 0.340.1 (the user, 12/15, of Portland's "Has started 113 consecutive regular season games" for Camara, who has played and
  // started 111 straight: "we know we have the correct answer, and that negates the incorrect game notes"): a notes run the box
  // scores show can't be (more straight starts than straight games played) is not shown; ours stands. A count that only
  // differs from ours keeps its line and its check.
  if (line.gpCheck?.starts && line.gpCheck.said > line.gpCheck.now) return `contradicted by the box scores (${line.gpCheck.now} straight games played, so not ${line.gpCheck.said} straight starts)`;
  // 0.340.0 (the 12/15/26 review, finding 11; his 12/3 rule: take the number from the sentence before, or don't show the line):
  // a line still pointing back to a number or a feat it doesn't say ("that many threes", "such games") after the reader and
  // the checks have looked for it
  if (!line.thatMany && dangling(line.text)) return "points back to a sentence not shown (the number isn't in it)";
  // 0.370.21 (the 12/18/26 review, finding 5: "Davis reached 400 three-pointers on Dec. 16 at Boston, making him the only
  // player on that list to record at least 400 threes", in the Spotlight under "Only one"; the list was a table the line
  // does not carry, of players with 19,500 points, 8,500 rebounds, 1,500 blocks and 1,000 steals; its rule: "A notes line
  // leaning on 'that list' is joined to the sentence it follows, or not shown"): a line whose first sentence says
  // "that list / group / club" names a list the reader cannot see, and is not shown
  { const lean = /\b(?:on|of|in|from|among|to|joins?|joined) that (?:list|group|club)\b/i.exec(t);
    if (lean && !/[.!?]["”’)]?\s+\p{Lu}/u.test(t.slice(0, lean.index))) return `leans on a list it does not show ("${lean[0].toLowerCase()}")`; }
  // 0.163.0: a game the box scores place in another season (checkDates), in a line that doesn't say it is about this one
  if (line.dateCheck?.otherSeason && !THIS_SEASON_RE.test(t)) return line.dateCheck.lastSeason ? `last season's game (${+line.dateCheck.lastSeason.slice(5, 7)}/${+line.dateCheck.lastSeason.slice(8, 10)}/${line.dateCheck.lastSeason.slice(2, 4)} vs. ${line.dateCheck.opp})` : `an earlier season's game (on ${+line.dateCheck.said.slice(5, 7)}/${+line.dateCheck.said.slice(8, 10)} this season the team played ${line.dateCheck.played}, not ${line.dateCheck.opp})`;
  // the 12/26/26 review, finding 12: a bio page's stat row ("FranceL 34:16 3-7 0-1 3-3 9 2 11 6"), a table's cells between bars
  // ("35 points | 7 rebounds | 13 assists"), a roster heading where the opponent was ("a career-high 45 vs.Guard/Forward")
  if (/\b\d{1,2}:\d\d \d{1,2}-\d{1,2} \d{1,2}-\d{1,2} \d{1,2}-\d{1,2}\b|\d+ \w+ \| \d+ \w+ \||\b(?:vs\.?|at) ?(?:Guard|Forward|Center)(?:\/(?:Guard|Forward|Center))?\b/.test(t)) return "garbled (a table read into it)";
  // 0.370.134 (the 12/23/26 review, finding 9: "It was also Orlando's largest regular season victory at Boston …", "This also ranks as
  // the team's longest losing streak to Cleveland"): a line that opens on "it was also" is about a game or a run the reader can't see
  // 0.370.163 (the 12/30 home page review, finding 8: "That 28.6 PPG average is Booker's highest scoring average against any opponent"
  // on a Suns-76ers night, the 28.6 his against the Knicks; "He now joins: LeBron James, … as the only eight players to accomplish
  // this in NBA history"): a line that opens on "that / this / those" and a number or a word for one, or that joins a list of
  // players in something it never names, points back to a sentence not shown
  if (/^(?:That|This|Those|These) (?:[\d.,%]+ )?(?:[A-Z]{2,4} )?(?:average|mark|number|total|figure|clip|rate|percentage|stretch|span|performance|effort|outing|run)\b/.test(t)) return "points back to a sentence not shown (which number it is isn't in it)";
  if (/^(?:He|She|They|[A-Z][\w'’.-]+) (?:now )?(?:joins?|joined)\b[^.]*\b(?:accomplish(?:ed)?|do(?:ne)?|achieve[d]?|record(?:ed)?) (?:this|that|the feat)\b/.test(t)) return "points back to a sentence not shown (what was done isn't in it)";
  if (/^(?:It|This|That) (?:(?:was|is|marks|marked|ranks|ranked) )?also\b/.test(t)) return "points back to a sentence not shown (what \"it\" is isn't in it)";
  if (/\b(?:games|performances|outings) of (?:this|that) (?:sort|kind)\b/i.test(t)) return "points back to a sentence not shown (which games it counts isn't in it)";
  // 0.370.135 (the 12/14, 12/21 and 12/26 reviews): a date left as a placeholder; a table of tracking numbers read as a sentence
  // 0.370.136 (the 12/8 to 12/25 reviews): a line about a stretch it never names ("fourth in the NBA in first-quarter scoring in this
  // span"), a win or a game told only as "the win" or "he was one point shy" with no date and no opponent
  { const sp = /\b(?:during|over|in) (?:this|that|the) (?:span|stretch)\b/i.exec(t);
    if (sp && !/\bsince\b|\b(?:last|past|first|previous) (?:\w+ )?(?:games?|seasons?|years?|months?|weeks?)\b|\bfrom\b[^.]*\b(?:to|through)\b|\b(?:19|20)\d\d\b|\b\d{1,2}\/\d{1,2}\b|\b[\w-]+[- ](?:game|day|week|month) (?:span|stretch)\b|\b(?:straight|consecutive) \w+/i.test(t.slice(0, sp.index))) return "points back to a sentence not shown (which stretch isn't in it)"; }
  if (!DATED.test(t) && !/\b(?:against|over|vs\.?|versus) (?:the )?[A-Z]/.test(t) && (/^The (?:win|loss|victory|defeat|outing|performance|double-double|triple-double) (?:was|marked|marks|gave|is|also)\b/.test(t) || /^(?:He|She) (?:was|finished|came|fell|ended) (?:up )?(?:just )?one (?:point|rebound|assist|steal|block|three|3-pointer)s? (?:shy|short|off)\b/.test(t))) return "points back to a sentence not shown (which game isn't in it)";
  // 0.370.142 (the 12/14 to 12/23 reviews): a run whose length is never given ("as long of a streak of six-plus FTM"); a man named only by his
  // college ("the USC product netted 16 points")
  if (/^(?:One|Two|Three|\d) (?:nights?|days?|games?) later\b/.test(t)) return "points back to a sentence not shown (which game isn't in it)";
  if (/\bas long of a (?:streak|run)\b/i.test(t)) return "points back to a sentence not shown (how long the run is isn't in it)";
  if (/\bthe [A-Z][\w.&' ]{1,24} (?:product|alum(?:nus)?|native)\b/.test(t) && !line.player) return "points back to a sentence not shown (who it is isn't in it)";
  if (/\bonly \d{1,2}\/\d{1,2}(?:\/\d{2,4})? [A-Z][a-z]+\b/.test(t)) return "garbled (a date read into the sentence)";
  // the season's first game, and a chase only a teenager can make, by a player who has turned 20 (Cooper Flagg, 12/21/26)
  if (today && /\b(?:season['’]s|Warriors['’]|their|its) first game is\b|\bopen (?:a|the) season (?:away|at home|on the road)\b/i.test(t) && (Date.parse(today) - Date.parse(`${+today.slice(5, 7) >= 8 ? today.slice(0, 4) : +today.slice(0, 4) - 1}-10-20`)) / 864e5 > 21) return "past one-off (the season's first game)";
  if (line.age >= 20 && /\bby a teenager\b/i.test(t) && /\b(?:shy|away|short|from (?:tying|passing|breaking)|needs?|would|could|one more)\b/i.test(t)) return "a chase that is over (he is no longer a teenager)";
  // another team's arena named on a home night (the 12/19 review, finding 8: "two of its last three meetings at United Center", at Dallas)
  if (home === true && oppArena && /\bmeetings? (?:at|in) /.test(t) && t.includes(oppArena) && !/\bat home\b/i.test(t)) return "a road stat, on a home night";
  if (/\[(?:DATE|TBD|XX+)\]/i.test(t)) return "garbled (a date left as a placeholder)";
  if (/\d miles \d{1,2}(?:st|nd|rd|th)\b/.test(t)) return "garbled (a table read into it)";
  // Layout damage: a bio-table row ("… on Virginia / USA 8th Season 10/21/26 vs UTA") or two columns read across.
  if (/\b[A-Z][a-z]+(?: [A-Z][a-z]+)? \/ [A-Z]{2,3}\b|\b\d{1,2}(?:st|nd|rd|th) Season\b/.test(t)) return "garbled (a table row)";
  if ((t.match(/\bjoining\b/g) || []).length >= 2 || /\b(?:of|in|to|the|for|and)\s+[A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+(?:Jr|Sr)\.?|\s+I{2,3})?\s+(?:notches|notched|records|recorded|becomes|became|scores|scored|posts|posted|tallies|tallied)\b/.test(t)) return "garbled (two columns read as one)";
  // 0.69 (the user, 11/15): a table read into the sentence ("DREB 92 times (@ CHI, 10 at DEN 1/9/26 Totaled…").
  // 0.76: a season list cut by the next column ("…(2018-19, 2021-22, 2022-5-of-19 over the past 4 games (…). 23).").
  if (/\b(?:19|20)\d\d-\d{1,2}-of-\d|\)\. \d{1,2}\)\.?$/.test(t)) return "garbled (two columns read as one)";
  if (/\b(?:DREB|OREB)\b|\(@ [A-Z]{2,4},|\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.? \d{1,2} (?:at|vs\.?) [A-Z][a-z]+:/.test(t)) return "garbled (a table read into it)";
  // Last season's text left in this season's notes: it says "this season" but every date in it is before this season
  // ("5+ blocks in 23 straight games from Jan. 17 to March 8, 2026, the longest streak in the NBA this season").
  const seasonStart = today ? `${+today.slice(5, 7) >= 8 ? today.slice(0, 4) : +today.slice(0, 4) - 1}-10-01` : null;
  const fullDates = [...t.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:\s*[-–]\s*\d{1,2})?,? ((?:19|20)\d\d)\b/g)].map((m) => `${m[2]}-${String("JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3 + 1).padStart(2, "0")}-15`)
    .concat([...t.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/g)].map((m) => `${m[3].length === 2 ? 2000 + +m[3] : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`));
  const curTag = seasonStart ? `${seasonStart.slice(0, 4)}-${String(+seasonStart.slice(0, 4) + 1).slice(2)}` : null;
  // 0.333.8 (the 12/14/26 review, finding 4): a team's "Nth time this season" that this season's box scores fall short of
  // (checkBehind: teamCount.short) is another season's line, unless it carries a date of this season
  if (line.teamCount?.short && !DATED.test(t)) return `another season's line (the notes say ${line.teamCount.said} this season; the box scores have ${line.teamCount.have})`;
  // 0.370.134 (the 12/14, 12/16 and 12/26 reviews: Booker's "Made his 1,000th-career three-point field goal in win at Minnesota on
  // Nov. 9, 2022", kept because its year was printed after a full stop): a happening told in the past tense whose every date is before
  // this season is an earlier season's (not one with a date that prints no year, or whose old date is the record it is set beside:
  // Chicago's "143 points at MIA (12/23) … (most: 155 points vs. PHX, 12/4/1990)")
  if (seasonStart && PAST_LEAD.test(t) && fullDates.length && fullDates.every((x) => x < seasonStart) && !/\b(?:since|other|previous|last time|until|most|high|record|best)\b[^.;]*\d{4}/i.test(t) && !/(?<![\d/])\d{1,2}\/\d{1,2}(?![\d/])|\b(?:Jan|Feb|Mar|Apr|May|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b(?!,? (?:19|20)\d\d)/.test(t) && !/\b(?:this season|so far|currently|now)\b/i.test(t)) return "an earlier season's happening (its dates are all before this season)";
  if (seasonStart && /\bthis season\b/i.test(t) && !t.includes(curTag) && fullDates.length && fullDates.every((x) => x < seasonStart)) return "last season's note (its dates are all before this season)";
  // 0.340.0 (the 12/15/26 review: the Spurs' "this is the fifth time in franchise history that the Spurs have multiple Rising
  // Stars selections in the same season", from 2025-26): All-Star weekend's selections are named in late January; before
  // then a line about this season's is another season's
  if (today && /\b(?:Rising Stars|All-Star (?:selections?|starters?|reserves?|nods?|berths?))\b/i.test(t) && /\b(?:this|same) (?:season|year)\b|\bthis is the\b/i.test(t) && (+today.slice(5, 7) >= 8 || today.slice(5) < "01-20")) return "another season's line (this season's Rising Stars and All-Star selections aren't named until late January)";
  // A title from past seasons ("Third consecutive NBA blocks champion"): background now, a storyline again from March,
  // when he could add another (the user, 11/15).
  if (/\b(?:champion|scoring title|blocks title|rebounding title|assists title)\b|\blead(?:s|ing)? the (?:league|NBA) in [^.]{0,40}\b(?:consecutive|straight) seasons\b/i.test(t) && !/\b(?:this season|on pace|currently|so far)\b/i.test(t)
    && today && +today.slice(5, 7) >= 8) return "a title from past seasons (back from March, when another is in reach)";
  // Filler about the franchise's age.
  if (!line.player && /\b\d{1,3}(?:st|nd|rd|th) season in (?:franchise|team) history\b/i.test(t) && t.length < 120) return "filler";
  // 0.77 (the user, 11/16, on "Bam Adebayo has now started eight season openers with Miami"): the opener is news for the
  // first three weeks of the season. A run that began on opening night ("in every game since the opener") is still going,
  // and a mark rare over ten years or more ("the most FTA in a regulation game since Dec. 12, 2014") stays, as before.
  {
    const first = (box?.games || []).map((g) => g.d).sort()[0] || seasonStart?.replace(/-10-01$/, "-10-20");
    const weeks = first && today ? (Date.parse(today) - Date.parse(first)) / 6048e5 : 0;
    if (weeks > 3 && /\bseason[- ]open(?:er|ers|ing)\b|\bopening[- ]night\b|\bopening[- ]day\b/i.test(t) && !/\b(?:since|every game since|dating back to)\b[^.]{0,30}\b(?:opener|opening)/i.test(t)) return "past one-off (season opener, over three weeks ago)";
  }
  // A recap written the night of an earlier game and left in ("Gobert had 10 rebounds through three quarters of tonight's
  // game, marking his 37th…", from Oct. 25, read on Nov. 16): "tonight" was that night, and its counts have moved since.
  if (/\b(?:of|in|during|through) tonight['’]s (?:game|contest|win|loss|victory|matchup)\b/i.test(t) && /\b(?:had|scored|recorded|tallied|finished|posted|grabbed|marking|marked|made|dished|notched)\b/i.test(t)) return "a recap from the night of an earlier game (its counts are as of that night)";
  // 0.158.0: the same with "today" ("Drummond’s double-double in the first half today was the third fastest…", still in
  // the Knicks' notes two games later).
  if (/\b(?:today|tonight) (?:was|were|marked|made|gave|moved|tied|set)\b|\b(?:in|during|of|through) (?:the )?(?:first|second|third|fourth|1st|2nd|3rd|4th) (?:half|quarter|period) (?:today|tonight)\b/i.test(t)) return "a recap from the night of an earlier game (its counts are as of that night)";
  // 0.370.136 (the 12/20, 12/21 and 12/25 reviews: "Tatum moved past Jaylen Brown into 7th place … tonight with the 685th of his career",
  // from 12/16, up nine days later at 689): something that has happened "tonight" was that night's
  { const did = /\b(?:moved|passed|surpassed|climbed|jumped|tied|became|recorded|reached|scored|notched|tallied|grabbed|dished|made)\b([^.]*?)\btonight\b(?!['’]s)/i.exec(t);
    if (did && !/\b(?:enters?|entered|entering|heads?|heading|into|ahead of|before|needs?|will|would|can|could|if|with a win|looks?|seeks?|available|plays?|faces?)\b(?=[^.]*\btonight\b)/i.test(t.slice(did.index).replace(/\binto (?:a tie|(?:sole possession of )?\w+ place)\b/gi, " ")) && !/^\s*tonight\b/i.test(t)) return "a recap from the night of an earlier game (its counts are as of that night)"; }
  // 0.158.0: a run "to start the season" whose printed dates ended over three weeks ago ("five consecutive 20+ point games
  // to start the season (10/21 - 10/29)", shown on 11/25). One still going prints no end date, or a recent one.
  if (/\bto (?:start|begin|open) (?:the|this|a) season\b/i.test(t) && today && !longSpan(t, today)) {
    const ended = eventDate(line.text, { today });
    const days = ended ? Math.round((Date.parse(today) - Date.parse(ended)) / 864e5) : 0;
    if (days > 21) return `past one-off (the start of the season, ${days} days ago)`;
  }
  // 0.158.0: a streak against a team that isn't tonight's opponent ("at least 10 threes in 22 consecutive games against
  // Memphis", in Minnesota's notes on a night at Oklahoma City): the last opponent's series note, left in.
  if (opp) {
    const m = t.match(RUN_VS);
    const other = m ? triOf(m[1]) : [];
    if (other.length === 1 && other[0] !== opp) return `a streak against another opponent (${m[1]}), not tonight's`;
    // 0.370.140 (the 12/8 review, finding 6: "Victor Wembanyama posted 19 points … as the San Antonio Spurs … defeated the Memphis
    // Grizzlies to win the season series", 3/25/26, up in December): a season series can't be won before two of its games are played
    if (/\bto (?:win|clinch|sweep|take) the season series\b/i.test(t) && box?.games && box.games.filter((g) => g.opp === opp).length < 2) return "an earlier season's happening (this season's series isn't decided)";
    // 0.333.8 (the 12/14/26 review, finding 4: Phoenix's "9-2 against the Pistons over their past 11 games", left in from the
    // night it played Detroit): a head-to-head record over the last N meetings with a team that isn't tonight's opponent
    const sv = t.match(SERIES_VS), so = sv ? triOf(sv[1]) : [];
    if (so.length === 1 && so[0] !== opp) return `a series note about another opponent (${sv[1]}), not tonight's`;
  }
  // The other venue: a home-only stat on a road night, and the reverse.
  // 0.370.41 (the 12/18/26 review, finding 9: two Miami lines cut as "a road stat, on a home night", "Miami is a perfect 18-0
  // when outrebounding their opponent by double-figures, with 10 of those on the road" and "Tonight is the final regular season
  // series game against the Clippers after already recording a … road win on November 4"; its rule: "A line is cut as a road
  // stat only when the stat itself is counted on the road"): a share of a larger count ("with 10 of those on the road") and
  // one dated game ("a road win on November 4") are not the line's stat, and a line about tonight's game is never the other venue's.
  const tv = /^\s*(?:tonight\b|tonight[’']s\b)/i.test(t) ? "" : t
    .replace(/,?\s*(?:with|including)\s+[\w-]+\s+of\s+(?:those|them|which|the\s+\w+)\b[^.;]*/gi, " ")
    .replace(/\b(?:home|road)\s+(?:wins?|loss(?:es)?|victor(?:y|ies)|defeats?)\s+(?:(?:over|against|at|vs\.?|versus)\s+[^.,;]{0,40}?\s+)?on\s+(?:[A-Z][a-z]{2,8}\.?\s+\d{1,2}|\d{1,2}\/\d{1,2})/g, " ");
  const homeStat = /\bhome (?:sellouts?|sellout streak|attendance|crowds?|games?|record|winning streak|win streak|losing streak|court)\b|\bsellouts?\b|\bat home\b/i.test(tv);
  const roadStat = /\bon the road\b|\broad (?:games?|record|trip|winning streak|win streak|losing streak|wins?|losses)\b|\baway from home\b/i.test(tv);
  if (home === false && homeStat && !roadStat) return "a home stat, on a road night";
  if (home === true && roadStat && !homeStat) return "a road stat, on a home night";
  // Closed, past one-offs: a recap after two games or a week, as before; a bigger claim after its shelf life (0.157.0).
  const ev = closedEvent(line, { box, today });
  if (!ev) {
    // 0.160.0 (the user, 11/25: "do you make rules across all teams so those issues don't continue to arise?"): the rules
    // above know an old line by its wording, and each round another wording got by ("is the first 76er … in three
    // consecutive games (10/28…)", 25 days old, stayed because it says "is"). This one doesn't read the wording: a line
    // whose own latest date is more than SHELF.standing days back (longer for a first with a longer shelf life) is past,
    // whatever tense it is told in, because what it counts or where it ranks is as of that date. Left alone: a countdown,
    // a series line, a streak the box scores still carry (a live hook), and anything rare over ten years or more.
    const live = !!line.matchup || line.kind === "pass" || line.kind === "next" || !!line.hook?.live;
    // 0.227.0 (the 12/3 review: Trae Young's 13 opening-night assists "tied for the fourth-most … since 1973-74", 43 days on,
    // and Davis's 11/9 game "tying Michael Jordan for the seventh-most since 1973-74"): a long span keeps a first, an only
    // or a record, not a 2nd place or lower on it
    const placed = rankOf(t)?.rank > 1;
    // 0.288.0: a long span no longer keeps a line whose own latest date is past its shelf (see SHELF.rare): `placed` is moot
    const own = today && !live ? eventDate(ownDates(line.text), { today }) || line.recordCheck?.asOf || null : null;   // 0.163.0: or the day its stated record was true
    if (!own) return null;
    const ageOwn = Math.round((Date.parse(today) - Date.parse(own)) / 864e5);
    const keep = Math.max(SHELF.standing, shelfLife(t, { star: isStar(box, line.playerId) }).days);
    return ageOwn > keep && !/^\s*tonight\b/i.test(t) ? `past one-off (its latest date is ${ageOwn} days old; what it counts is as of then)` : null;   // 0.370.41: a line about tonight's game names an older date as its background
  }
  const { age, since } = ev;
  // An event, not a stat (a trip, a first visit): over once it's past, and not brought back for a team with few lines.
  if (/\btraveled to\b|\bfor the first time in (?:team|franchise) history to (?:face|play|visit|travel)\b/i.test(t) && (since >= 1 || age > 3)) return `past event (${age} days ago)`;
  if (line.cupOver && (ev.recap ? since >= 2 || age > SHELF.recap : age > ev.days)) return `NBA Cup ${line.cupOver === "group" ? "group play" : line.cupOver === "cup" ? "play" : "knockout round"} is over for this team (its last such game was ${age} days ago, ${since} games since${ev.recap ? "" : `; ${ev.why} keeps its place ${ev.days} days`})`;
  if (/^\s*tonight\b/i.test(t)) return null;   // 0.370.41: a line about tonight's game is not a past one-off for the earlier game it mentions
  if (ev.recap ? since >= 2 || age > SHELF.recap : age > ev.days) return `past one-off (${OPENER.test(t) ? "season opener, " : ""}${age} days ago, ${since} games since${ev.recap ? "" : `; ${ev.why} keeps its place ${ev.days} days`})`;
  return null;
}

/**
 * 0.333.5 (the 12/14/26 review, judgment call 1: three Philadelphia lines back on the page because its notes had four, one of
 * them Simons's first of 10/28-10/31, 44 days old; the user, 12/14: "that's fine suggestion"). THE RULE: the few-lines
 * floor stays, but a past one-off older than BACK.days never comes back. 28 is Claude's (twice his 14-day shelf).
 * How old a trimmed past one-off is, from the reason it was trimmed with (each is written in trimReason with its days);
 * the season opener's reason carries no number and is dated from the team's first game. Null when it can't be told.
 */
export const BACK = { days: 28 };
export function pastAge(reason, { box = null, today = null } = {}) {
  const m = /(\d+) days (?:ago|old)/.exec(String(reason || ""));
  if (m) return +m[1];
  const first = (box?.games || []).map((g) => g.d).sort()[0];
  return /season opener/.test(String(reason || "")) && first && today ? Math.round((Date.parse(today) - Date.parse(first)) / 864e5) : null;
}
/**
 * Split a team's lines into kept and trimmed. A team left with fewer than `floor` lines gets its best trimmed
 * past one-offs back (never garbled, filler or wrong-venue ones; 0.333.5: never one older than BACK.days).
 */
export function trimLines(lines, { box = null, today, home = null, floor = 4, opp = null, oppArena = null } = {}) {
  let keep = [], trimmed = [];
  // The same streak counted at two points of the season (a recap from three games ago beside the latest): the
  // higher count is the one to read; the lower is listed as trimmed (0.76).
  const top = new Map();
  for (const l of lines) if (l.streakNow) { const k = `${l.playerId}|${l.streakNow.key}`; top.set(k, Math.max(top.get(k) || 0, l.streakNow.said)); }
  const older = (l) => (l.streakNow && l.streakNow.said < top.get(`${l.playerId}|${l.streakNow.key}`) ? `an older count of the same streak (${l.streakNow.said}; it is at ${Math.max(l.streakNow.now, top.get(`${l.playerId}|${l.streakNow.key}`))})` : null);
  // 0.77: a climb up one list told place by place ("passed Julius Erving for the 79th most points", "passed Tracy McGrady
  // for the 78th", "now ranks 77th"; the user, 11/16): the place he holds now is the line; the rungs below are trimmed.
  const rung = (l) => { const m = /^(?:T-)?(\d+)(?:st|nd|rd|th) (all-time|in team history)$/.exec(l.tag || ""); return m && l.playerId ? { n: +m[1], key: `${l.playerId}|${m[2]}|${listStat(l.text)}` } : null; };
  const rungs = new Map();
  for (const l of lines) { const r = rung(l); if (r) rungs.set(r.key, [...(rungs.get(r.key) || []), r.n]); }
  // A climb goes rung by rung: the place a line is measured against is the nearest better one within five, followed up
  // the ladder (79th -> 78th -> 77th). A place far above belongs to some other list that shares the wording.
  const topOf = (key, n) => { for (;;) { const up = (rungs.get(key) || []).filter((m) => m < n && n - m <= 5); if (!up.length) return n; n = Math.min(...up); } };
  const lower = (l) => { const r = rung(l); const top = r ? topOf(r.key, r.n) : null; return r && top < r.n ? `an earlier place on the same list (${ordinal(r.n)}; he is ${ordinal(top)} now)` : null; };
  // 0.164.0 (the user, 11/25: "Sellout streak can't be two different numbers unless it's two different stats"): the
  // Warriors' notes give the home sellout streak twice, "Entering the 2026-27 season, the Warriors had sold out 606
  // consecutive home games" and "…is at 614 consecutive games (8 sellouts in 2026-27)". One streak at two points in time:
  // the count now is the line. A count said as of the season's start goes when another line of the same owner counts
  // the same thing higher by no more than the games played since (the box scores' count; a few more allowed for the
  // preseason and play-in the notes may count).
  const startCount = (l) => { const t = plain(l.text); if (l.streakNow || !/\b(?:entering|coming into|heading into|prior to|before|at the start of) (?:the |this )?(?:\d{4}-\d{2} )?(?:season|campaign)\b/i.test(t)) return null; const m = /\b(\d{1,4}) (?:consecutive|straight)\b/.exec(t); return m ? +m[1] : null; };
  const nowCount = (l) => { const t = plain(l.text); const m = /\b(\d{1,4}) (?:consecutive|straight)\b/.exec(t) || /\bstreak\b[^.;]{0,60}?\b(?:at|to|reached|stands at) (\d{1,4})\b/i.exec(t); return m ? +m[1] : null; };
  const GENERIC = new Set("the a an of in at is are was were had has have and with to for their his its on by as that this it from consecutive straight game games streak streaks season seasons campaign entering currently regular".split(" "));
  const subject = (l) => new Set(plain(l.text).toLowerCase().replace(/\bsold[- ]out\b|\bsell[- ]?outs?\b/g, "sellout").replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !GENERIC.has(w)).map((w) => w.replace(/s$/, "")));
  const played = (box?.games || []).length;
  const passed = (l) => {
    const n = startCount(l); if (n == null) return null;
    const mine = subject(l);
    const now = lines.filter((o) => o !== l && (o.playerId || null) === (l.playerId || null) && startCount(o) == null).map((o) => ({ m: nowCount(o), shared: [...subject(o)].filter((w) => mine.has(w)).length }))
      .filter((x) => x.m != null && x.m > n && x.m <= n + played + 8 && x.shared >= 2).sort((a, b) => b.m - a.m)[0];
    return now ? `the count entering the season (${n}); the same streak is at ${now.m} in another line` : null;
  };
  // 0.204.0 (the user, 11/30): a line credited to someone it can't be about; a feat from a past season ("(not this season)":
  // "why does this matter for this season, this game, the upcoming games?"); a career mark ("past season info like this
  // doesn't need to be brought up during the season. maybe as we get close to end of season and he could do it again or
  // break his record"); a rank the notes give twice where the other one has his numbers now ("does this need to be
  // displayed at all?"). Each is listed as trimmed, not shown.
  const teamGames = (box?.games || []).length;
  const checked = (l) => {
    if (l.wrongWho) return `credited to the wrong player (${l.wrongWho})`;
    if (l.feat?.none) return "a past season's feat (not this season)";
    if (l.feat?.past) return `a past season's feat (${l.feat.say})`;
    if (l.pastSeason) return l.pastSeason.why;   // 0.370.18
    // 0.237.0: a career mark dated from the box scores, weighed like any dated line (SHELF.standing, longer for a first)
    if (l.reached && today) {
      const age = Math.round((Date.parse(today) - Date.parse(l.reached.d)) / 864e5), keep = Math.max(SHELF.standing, shelfLife(l.text, { star: isStar(box, l.playerId) }).days);
      if (age > keep) return `a mark reached ${age} days ago (${l.reached.say}); what it counts is as of then`;
    }
    if (l.notThisSeason) return `not this season (${l.notThisSeason})`;
    const dated = datedOutside(l.text, { today, first: box?.games?.length ? [...box.games].sort((a, b) => a.d.localeCompare(b.d))[0].d : null, played: new Set((box?.games || []).map((g) => g.d)) });
    if (dated) return dated;
    if (/^Career mark/.test(l.tag || "")) {
      const close = l.stay?.need?.every((n) => n.now >= n.min * 0.95);
      if (!(teamGames >= 60 && close)) return "a career mark, not this season's (back late in the season if he is on course to match it)";
    }
    if (l.rankCheck?.current != null) return `an older rank (${ordinal(l.rankCheck.said)}); another line in these notes has him ${ordinal(l.rankCheck.current)} with his numbers now`;
    // 0.285.0: one number given at two places in the same notes: the other copy is shown, with the place the box scores give
    if (l.rankCheck?.twin) return `the same number at another place (${ordinal(l.rankCheck.said)}); the line shown has it at ${ordinal(l.rankCheck.other)}, and the box scores have him ${ordinal(l.rankCheck.ours)}`;
    if (vagueLine(l.text)) return "says no number or mark (\"ranks highly in several bench categories\")";
    // 0.370.13 (the 12/17 review, finding 12: Atlanta's "Marked career-high for points in a single quarter.", no number and
    // no game; the 12/3 fix 1 rule: take the number from the sentence before, or don't show the line)
    if (highNoNumber(l.text)) return "names a career or season high and gives no number or game";
    return null;
  };
  for (const l of lines) { const why = checked(l) || older(l) || lower(l) || passed(l) || trimReason(l, { box, today, home, opp, oppArena }); (why ? trimmed : keep).push(why ? { ...l, trimmed: why } : l); }
  // The same fact told twice, once with its date and once without ("Wilson is the first rookie in Bulls history to…"):
  // when the dated telling is a past one-off, so is the other.
  const firstName = (l) => (l.player || "").split(" ").slice(-1)[0];
  keep = keep.filter((l) => {
    const twin = trimmed.find((x) => /^past/.test(x.trimmed) && (x.player && l.player ? firstName(x) === firstName(l) : !x.player && !l.player) && contained(bag(l.text), bag(x.text)));
    if (twin) trimmed.push({ ...l, trimmed: `${twin.trimmed.replace(/ \(.*$/, "")} (told again)` });
    return !twin;
  });
  if (keep.length < floor) {
    const back = trimmed.filter((l) => /^past one-off/.test(l.trimmed) && !(pastAge(l.trimmed, { box, today }) > BACK.days)).sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, floor - keep.length);
    for (const b of back) { keep.push({ ...b, trimmed: undefined, kept: "few lines tonight" }); trimmed.splice(trimmed.indexOf(b), 1); }
  }
  return { keep, trimmed };
}
