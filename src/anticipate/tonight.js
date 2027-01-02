/**
 * Tonight's storylines per game, from data the site already publishes (pure, browser-safe).
 *
 *   tonightStorylines({ watch, trends, leaders, injuries?, facts?, records?, matchups?, national?, maxLines? }) -> [{ id, away, home, start, lines: [{ kind, team, text, score }] }]
 *
 * Used by the Discord digest (scripts/notify.js, 6 lines a game) and the Watch List page
 * (docs/lib/anticipate/tonight.js, a copy kept identical by the build).
 *
 * Inputs are the parsed docs/data files: watch.json, trends.json, leaders.json.
 * Every line is something that can happen or end TONIGHT:
 *   milestone  a publishable round number or pass, importance 20+, with a 25%+ chance tonight
 *   streak     an active player streak (5+ games and notable), on the line tonight; only the
 *              biggest of a family per player (30+ points beats 25+ and 20+)
 *   lead       a run of 5+ straight games leading his team in a stat
 *   shooting   a qualified shooter one or two shots from crossing 50 / 40 / 90 either way
 *   tv         tonight's national TV game: a player clearly better or worse on national TV than in his other games;
 *              at most 2 a game
 *   form       hot hand: a regular's last 5 games 1+ SD above or below his own normal in points; at most 2 a game
 *   rest       a team on the 2nd night of a back-to-back, and its regulars whose scoring moves on no rest; at most 2 a game
 *   club       50-40-90 watch: qualified on all three lines and at all three, or within 1 point of them added up
 *   team       a team win or loss streak of 4+
 *   history    a line from tonight's team notes (docs/data/notes-facts.json): what the team's PR staff
 *              wrote about history made or in reach, verbatim; new-today lines first; at most 2 a game
 *   record     career leaderboards and records kept current from the Tip-Off Guide (docs/data/records.json,
 *              src/records/guide.js): passing a numbered all-time name, a round career number, a franchise
 *              record, with a 25%+ chance tonight; a coach's milestone or a team's place in the NBA's streak
 *              and best-start lists that tonight's game decides. Where the notes already carry the same
 *              milestone, theirs is kept; a notes history line about the same pass gives way to this one.
 *   context    this season against his own career (records.json "context", src/records/yoy.js, from the NBA Guide's
 *              year-by-year stats): a big swing from last season or a career low / high ("Harden: 16.7 points a game,
 *              down 6.9 from 23.6 in 2025-26; his lowest since 2023-24"). Not an event tonight, so ranked low:
 *              at most 1 a game, shown when there's room.
 *   injury     a regular listed out / doubtful / questionable on the official injury report, with the
 *              team's record and teammates' numbers without him (src/injuries/impact.js); at most 2 a game.
 *              The report also removes every other line about a player listed Out or Doubtful, and
 *              marks a Questionable player's lines.
 * Lines are ranked by `score` (rough newsworthiness) and capped per game.
 */
import { weigh, squash } from "./weigh.js";
import { cushion, needed } from "../situations/leaders.js";
import { formRows } from "../situations/form.js";
import { nameKey } from "../names.js";
import { mergeOverlaps, foldTwins } from "./overlaps.js";
import { bothSidesLines } from "./bothsides.js";
import { TEAMS } from "../teams.js";
import { lineRank, promOf } from "./briefing.js";
import { sameChase } from "./cardtext.js";

const SCOPE = { nba: "in NBA history", franchise: "in franchise history", career: "career", season: "this season" };
const STREAK_WEIGHT = { pts10: 0.4, three: 0.4, pts20: 1.2, threes3: 1.5, reb10: 1.5, ast8: 1.8, dd: 1.8, pts25: 2, pts30: 3 };
const STAT_WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "3-pointers" };
const plural = (n, w) => (n === 1 ? w.replace(/s$/, "") : w);
const pct = (p) => `${Math.round(p * 100)}%`;
/**
 * 0.336.0 (the user, 12/15, of "(57% tonight)" on a countdown line: "my question is why is it included, and how accurate is
 * it? what is the number based off?"; shown how it is made and scored, and offered his average in its place: "ill take
 * that"): a countdown says his average this season, not the model's chance. The chance still decides whether the line is
 * made (25%+) and adds to its rank, and the Watch List cards keep it. A count of games ("triple-doubles", "40-point games")
 * says how many of his games this season had one; a count of games played says nothing. His games this season before today,
 * from the results store (`seasonGames`: ESPN id -> games, src/situations/trends.js playerGames); none on file, nothing said.
 */
const AVG_STATS = new Set(["pts", "reb", "ast", "stl", "blk", "fg3m", "ftm", "fgm", "oreb", "dreb", "fga", "fta"]);
const tens = (g) => [g.pts, g.reb, g.ast, g.stl, g.blk].filter((v) => v >= 10).length;
const GAME_KIND = { dd: (g) => tens(g) >= 2, td: (g) => tens(g) >= 3 };
export function seasonSay(stat, games) {
  const gs = games || [], n = gs.length;
  if (!n) return "";
  if (AVG_STATS.has(stat)) return `; averaging ${(gs.reduce((a, g) => a + (g[stat] || 0), 0) / n).toFixed(1)} this season`;
  const m = /^g(\d+)(pt|reb|ast)$/.exec(String(stat || "")), key = m ? { pt: "pts", reb: "reb", ast: "ast" }[m[2]] : null;
  const test = GAME_KIND[stat] || (m ? (g) => (g[key] || 0) >= +m[1] : null);
  return test ? `; ${gs.filter(test).length} in ${n} game${n === 1 ? "" : "s"} this season` : "";
}
export const MAX_LINES = 6;
export const MIN_IMPORTANCE = 20; // stricter than NBA Live's cards (15): these go to a phone
const FAMILY = { pts10: "pts", pts20: "pts", pts25: "pts", pts30: "pts", three: "fg3", threes3: "fg3" };

/**
 * 0.350.0 (the user, 12/14, of "Baylor Scheierman: 8 points from 700 career points": "something i barely care about due to
 * name and threshold"). THE RULE: a small round number by a player who is no name sinks; either a name or a real mark keeps
 * it. A real mark: 1 or 5 and zeros (500, 1,000, 5,000, 10,000) or a multiple of 5,000. A name: standing 0.6 or more.
 * The cut (ROUND.sink) is Claude's.
 */
export const ROUND = { sink: 1, name: 0.6 };
export const realMark = (n) => { const v = +n; if (!(v > 0)) return false; if (v % 5000 === 0) return true; const lead = v / 10 ** Math.floor(Math.log10(v)); return lead === 1 || lead === 5; };
/**
 * 0.350.0 (the user, 12/14, of Booker's "nearing the most career field goal makes in franchise history", ranked #81: "i think
 * it's combination of Booker and franchise record. it could be even more inflated depending on how many fewer games he needed
 * than the top spot"). THE RULE: a line for passing No. 1 on a franchise or league list ranks above the same line for a lower
 * place, and rises again by how many fewer games he needed than the holder. A notes countdown to the top of a list ("nearing
 * the most … in franchise history", "N away from the franchise record") -> { scope, bump, fewer }; fg: prep.json
 * franchiseGames ({ TEAM: { name: games for the franchise } }). Sizes are Claude's, conservative.
 */
export const NO1 = { franchise: 0.6, league: 1, games: 0.6, gamesMax: 0.4 };
const NEARING = /\b(?:nearing|away from|shy of|short of|from (?:passing|tying|surpassing|becoming|matching|breaking))\b/i;
const TOP_OF = /\bthe most (?:career |all-time |total )*[a-z0-9' -]{3,45}? in (franchise|team|club|NBA|league) history\b|\b(franchise|team|club|NBA|league)(?:'s)? (?:all-time )?(?:leader|record|lead)\b|\b(franchise|team|club|NBA|league)(?:'s)? all-time leading\b/i;
export function fewerGames(fg, team, who, holder) {
  const T = fg?.[team]; if (!T || !who || !holder) return null;
  const key = (n) => String(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), byKey = Object.fromEntries(Object.entries(T).map(([n, g]) => [key(n), g]));
  const mine = byKey[key(who)], his = byKey[key(holder)];
  return mine && his && mine < his ? { fewer: his - mine, of: his, bump: Math.round(Math.min(NO1.gamesMax, (NO1.games * (his - mine)) / his) * 100) / 100 } : null;
}
export function topOfList(f, team, fg = null) {
  const t = String(f?.text || "");
  if (!NEARING.test(t)) return null;
  const m = TOP_OF.exec(t); if (!m) return null;
  const scope = /NBA|league/i.test(m[1] || m[2] || m[3]) ? "league" : "franchise";
  const holder = (/(?:surpassing|passing|tying|matching|breaking) ([A-Z][\w.'’-]+(?: (?:[A-Z][\w.'’-]+|Jr\.|Sr\.|II|III|IV)){1,3})/.exec(t) || [])[1] || null;
  const g = scope === "franchise" ? fewerGames(fg, team, f.player, holder) : null;
  return { scope, bump: Math.round((NO1[scope] + (g?.bump || 0)) * 100) / 100, ...(g ? { fewer: g.fewer } : {}) };
}
// 0.370.144: an unconfirmed milestone gets a line at this chance tonight or better; it ranks a little under a confirmed one;
// a milestone that would be a first tonight (fewest games, youngest) ranks a little higher. Claude's numbers.
export const UNVERIFIED = { p: 0.5, sink: 0.3, first: 0.4 };
function milestoneLines(watch, teams, seasonGames = null, stars = null) {
  const out = [];
  for (const t of watch.teams || []) {
    if (!teams.has(t.team)) continue;
    for (const i of t.items || []) {
      if ((i.kind !== "round" && i.kind !== "pass") || i.reached || i.stale || i.minor) continue;
      const p = i.pTonight || 0;
      // 0.370.144 (the user, 12/27, of Karl-Anthony Towns 3 points from 17,000 with a 96% chance: "was this in the command
      // center? I don't think I see it, and it would have been nice to know ahead of time, especially if he was close"): a
      // milestone our sources could not confirm had no line here, only a card in the Milestones part at the foot of the
      // page. One that is likely tonight now has its line, saying whose count it is. It is a site line (siteOnly): no
      // NBA Live card is made of it. UNVERIFIED's numbers are Claude's.
      const unsure = !i.publishable;
      if (unsure && !((i.tracking === "confirmed" || i.tracking === "disagrees") && p >= UNVERIFIED.p)) continue;
      if (p < 0.25 || (i.importance || 0) < MIN_IMPORTANCE) continue;
      if (i.injury && /out/i.test(String(i.injury.status || i.injury))) continue;
      const label = i.label || i.stat;
      const what = i.kind === "pass"
        ? `passing ${i.passing?.player ?? "the next player"}${i.passing?.rank ? ` (No. ${i.passing.rank}${i.passing.printed != null && i.passing.printed !== i.passing.rank ? (i.passing.printedActive ? `; No. ${i.passing.printed} among active players in the ${i.passing.printedBy || "team's notes"}` : `; the ${i.passing.printedBy || "team's notes"} say No. ${i.passing.printed}`) : ""})` : ""} ${SCOPE[i.scope] || ""}`.trim()
        : i.scope === "career" || i.scope === "season"
          ? `${Number(i.target).toLocaleString("en-US")} ${i.scope} ${label}`
          : `${Number(i.target).toLocaleString("en-US")} ${label} ${SCOPE[i.scope] || ""}`.trim();
      const differ = unsure ? /notes say ([\d,]+), ESPN says ([\d,]+)/.exec((i.review || []).join(" ")) : null;
      const whose = !unsure ? "" : i.differs ? ` (ESPN's count is ${Number(i.differs.espn).toLocaleString("en-US")}, NBA.com's ${Number(i.differs.nba).toLocaleString("en-US")})` : differ ? ` (the team's notes say ${Number(differ[1].replace(/,/g, "")).toLocaleString("en-US")}, ESPN ${Number(differ[2].replace(/,/g, "")).toLocaleString("en-US")})` : i.origin === "espn" ? " (by ESPN's count; not in the team's notes)" : " (not confirmed)";
      // 0.370.144: and what reaching it tonight would be a first for (watch.json `combo`, `pace`: the fewest games, the
      // youngest), which only the card at the foot of the page said
      const first = (i.combo?.when === "tonight" && i.combo.say) || (i.pace?.rule === "front" && i.pace.when === "tonight" && i.pace.say) || "";
      const said = `${i.player}: ${i.need} ${plural(i.need, label)} from ${what}`;   // 0.336.0: `was`, the wording with the chance, so it isn't new today
      // 0.350.0: a small round number by a player who is no name sinks (ROUND)
      const small = i.kind === "round" && i.scope === "career" && stars && !realMark(i.target) && (stars[i.player] ?? 0) < ROUND.name;
      out.push({ team: t.team, player: i.player, kind: "milestone", text: `${said}${whose}${first ? `; tonight it would be ${first}` : ""}${seasonSay(i.stat, seasonGames?.[i.espnId])}`, was: `${said} (${pct(p)} tonight)`, score: (i.importance || 0) / 10 + p - (small ? ROUND.sink : 0) - (unsure ? UNVERIFIED.sink : 0) + (first ? UNVERIFIED.first : 0), stat: i.stat, target: i.target, passing: i.passing?.player || null,
        // 0.370.94: what a card needs to say where he stands (cardtext.js); a pass's target is one more than the man's total
        chase: { need: i.need, now: i.current, label, stat: i.stat, target: i.target, ...(i.kind === "pass" ? { name: i.passing?.player || null, mark: i.target != null ? i.target - 1 : null } : {}) }, ...(small ? { smallRound: true } : {}), ...(i.siteOnly || unsure ? { siteOnly: true } : {}), ...(unsure ? { unverified: true } : {}) });
    }
  }
  return out;
}

/**
 * 0.154.0: a streak's score grows with its length up to 4 and then levels off below 6, the top of what records and
 * milestones score. It grew without limit (length × weight / 5): on 11/24 "Tatum: 10+ points in 142 straight games"
 * ranked 13.5, the next line 7.9; a replay of 11/2 put four 10+ point runs above everything (Durant's at 29).
 * A long run of a routine line is worth a mention near the top, not the whole top.
 */
export const streakScore = (x) => { const s0 = x / 5; return s0 <= 4 ? s0 : 4 + 2 * (1 - 4 / s0); };
/**
 * 0.170.0: a run is weighed against how long runs of its kind get (the user, 11/25, on NBA Live's cards: "a six game streak
 * of 10+ points doesn't warrant an alert… maybe when they approach 75 or 100 straight games… sliding scale if you will";
 * the bars: src/records/streakbars.js, in trends.json as each streak's `bar`). The page's own lines still scored a run by
 * its length alone: on 11/27 fourteen "10+ points in N straight games" lines, 31 to 221 long, and four of them (77, 67, 54
 * and 82 games) among a game's three best lines. At its bar a run scores 4.6, about a night's tenth line; past it the score
 * climbs toward 6; short of it the score falls away faster than the length (half the bar is 1.6). Nothing is left out: a
 * shorter run is further down the list. The curve's numbers are mine.
 */
export const BAR_SCORE = { at: 4.6, top: 6, fall: 1.5 };
export const barScore = (length, bar) => { const r = length / bar; return r >= 1 ? BAR_SCORE.at + (BAR_SCORE.top - BAR_SCORE.at) * (1 - 1 / r) : BAR_SCORE.at * r ** BAR_SCORE.fall; };
const seasonOfDay = (d) => { const y = +d.slice(0, 4), a = +d.slice(5, 7) >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, "0")}`; };
/**
 * 0.170.0: where a carried run goes back to. Every one said "going back to last season": Dončić's 221 straight with 10+
 * points began on 1/30/23, Tatum's 143 on 1/13/24, Lillard's made threes on 11/20/24 (he did not play in 2025-26).
 * Last season when it began there; otherwise the season it began in ("at least" when it reaches the first game on file).
 */
export function runBack(s) {
  if (!s.since || !s.last) return "last season";
  const from = seasonOfDay(s.since), now = seasonOfDay(s.last), prev = `${+now.slice(0, 4) - 1}-${now.slice(2, 4)}`;
  return from >= prev ? "last season" : `${s.atLeast ? "at least " : ""}${from}`;
}
/**
 * 0.370.170 (the user, 1/2/27, 1:32 AM, of "Damian Lillard: made a three in 66 straight games" at 10th on the home page: "is that
 * impressive compared to league records? if it's something that has been done several times already, it's wrongly elevated
 * since it's nowhere near the record and not really an outlier … we are checking against history, against a player's past,
 * against the league, and against the league average to see how rare an item is"). On file, 27 made-three runs since 1973-74
 * are 66 games or longer, the record is 268, and his own longest is 150. THE RULE: a standing run past its bar keeps its full
 * score only when it stands out against one of the three it can be measured against: history (among the ten longest such
 * runs on file: it has a history clause), his own past (the longest run of his career), or the league now (the longest active
 * run of its kind). A run that is none of these has been done before, by him and by others, and scores STANDS.none of its
 * bar score (the number is mine). Nothing is left out; the run is further down the list. With no history read (no `ownBest`)
 * nothing is marked down.
 */
export const STANDS = { none: 0.7, season: 3 };
/**
 * 0.370.171 (the user, 1/2/27, 2:22 AM: "is doncic's contained to this season while lillard's goes back three seasons? that's what
 * I was getting at if it was contained to this season, then the feat has more import despite not matching the previous streaks for
 * doncic"): a fourth thing a run can stand out against, the league THIS SEASON. The part of the run played this season
 * (s.seasonPart) is set against every player's longest run of the kind within this season (s.seasonAbove: how many players
 * are at that length or longer, him included; the build's seasonStanding). It stands when that part is itself past the bar and
 * no more than STANDS.season players are there (the number is mine). Dončić's 20+ points in all 27 of his games: two players
 * (Gilgeous-Alexander 30). Lillard's made three in 66 straight has 19 this season, and five players have a longer one.
 */
// 0.370.173 (the user, 1/2/27, 10:10 AM, of the two 20+ runs at 68th and 73rd after 0.370.172 had taken them from 6th and 7th:
// "60s and 70s are too low"): a run that stands this way is one that no more than three players in the league have this season,
// which is what the rank's "rare" part is for, so its line carries the flag (+0.3, the part's own number). With the age of an
// old story and that part, the two lines sit in the 40s, and in the 30s on a day the run has moved (the ledger's +0.25).
export const seasonStands = (s) => s.seasonAbove != null && s.seasonAbove <= STANDS.season && s.bar != null && (s.seasonPart ?? 0) >= s.bar;
export const runStands = (s, longestActive) => Boolean(s.hist) || (s.ownBest != null && s.length > s.ownBest) || (longestActive != null && s.length >= longestActive) || seasonStands(s);
function streakLines(trends, teams) {
  const out = [];
  const best = {};
  const longest = {};   // the longest active run of each kind, in the whole league
  for (const s of trends.streaks || []) if (!(longest[s.key] >= s.length)) longest[s.key] = s.length;
  for (const s of trends.streaks || []) {
    const f = FAMILY[s.key];
    if (!f) continue;
    const k = `${s.id}|${f}`, w = STREAK_WEIGHT[s.key] ?? 1;
    if (!best[k] || s.length * w > best[k]) best[k] = s.length * w;
  }
  for (const s of trends.streaks || []) {
    // only a player's strongest run of a family is said (10+ points over 20+ points), except a second one that stands out against
    // the league this season (0.370.171: Dončić's 20+ points in every game of his season was not a line beside his 232 straight with 10+)
    // Such a second line is on the ranked list only (listOnly, as a home / road cut is since 0.316.0): on 1/2/27, as a line of its
    // game, Dončić's took the place of his record chase on the Lakers' card and a pre-game card went with it. No NBA Live card
    // is made of it without the user's word.
    // 0.370.172 (the user, 1/2/27, 9:44 AM: "I think Doncic 20+ and Shai 20+ are too high"; they stood 6th and 7th, over each
    // player's own 10+ run at 13th and 19th): such a line was "new today" (+0.35) on the day the rule was made, while every
    // other standing run on the page is marked down as an old story (−1). It now dates from the day the run reached its bar
    // (s.barDay), so it ages like the run beside it. Its score is unchanged.
    const second = Boolean(FAMILY[s.key]) && (STREAK_WEIGHT[s.key] ?? 1) * s.length < best[`${s.id}|${FAMILY[s.key]}`];
    if (second && !seasonStands(s)) continue;
    if (!teams.has(s.team) || s.length < 5) continue;
    const w = STREAK_WEIGHT[s.key] ?? 1;
    if (s.length * w < 6) continue; // notable enough: e.g. 10+ points needs 15 straight, 20+ points 5
    // 0.145.0: a run carried over from last season says so (trends.js activeStreaks: thisSeason, carried).
    // 0.341.0 (the user, 12/14, of Durant's "10+ points in 353 straight games, going back to 2020-21 (every game this season,
    // 25)": "the every game this season is redundant. they should have done it in every game this season for the streak to
    // be alive"): a run from before this season says where it began and nothing about this season's count.
    const every = s.carried ? `, going back to ${runBack(s)}` : s.length === s.ofGames ? ", every game this season" : "";
    const head = `${s.name}: ${s.label.toLowerCase()} in ${s.length} straight games`, old = s.carried ? `${head}, going back to ${runBack(s)} (every game this season, ${s.thisSeason})` : null;
    // `was`: the wording before 0.170.0, so a line that only names its season now isn't shown as new
    // 0.213.0: his run against every run since 1976-77 (s.hist: the build's clause, src/records/history76.js streakClause)
    const hist = s.hist || "", up = s.histRank ? (s.histRank <= 3 ? 0.4 : s.histRank <= 10 ? 0.25 : 0.1) : 0;
    // 0.218.0 (the user, 12/2: "do some research and see how common it is for that player and for the league. I don't think a
    // made three in less than 30 straight games is uncommon anymore … scoring 10+ points in less than 50 games seems common
    // too"): counted over 2018-19 to 2025-26, a made three in 30 straight is reached by 29 players a season and 10+ points in
    // 50 straight by 24. A run's bar (s.bar, src/records/streakbars.js: 50 threes, 82 for 10+ points) is about where ten
    // players a season get. Under its bar a run is said only with a place among every run since 1973-74, or as the longest
    // of his own career once it is half the bar (s.ownBest: his longest before).
    const mine = !hist && s.bar && s.length < s.bar && s.ownBest != null && s.length > s.ownBest && s.length >= s.bar / 2 ? `; the longest run of his career${s.ownBest >= 5 ? ` (his longest before: ${s.ownBest})` : ""}` : "";
    if (s.bar && s.length < s.bar && !hist && !mine) continue;
    out.push({ team: s.team, player: s.name, kind: "streak", ...(second ? { siteOnly: true, listOnly: true, ...(s.barDay ? { firstSeen: s.barDay } : {}) } : {}), ...(seasonStands(s) ? { rare: true } : {}), text: `${head}${every}${hist}${mine}`, sr: { k: s.key, n: s.length, since: s.since || null, last: s.last || null, base: `${head}${every}` }, ...(old ? { was: `${old}${hist}${mine}` } : hist || mine ? { was: `${head}${every}` } : {}), score: (s.bar ? barScore(s.length, s.bar) * (s.length >= s.bar && s.ownBest != null && !runStands(s, longest[s.key]) ? STANDS.none : 1) : streakScore(s.length * w)) + up });
  }
  return out;
}

/**
 * 0.370.170 (the user, 1/2/27, of "Karl-Anthony Towns: has led NYK in rebounds 30 straight games" at 2nd on the home page, over
 * his 36 straight double-doubles (tied for the 10th-longest run since 1973-74) and Luka Dončić 3 points from 16,000: "towns 36
 * straight double-doubles are more important that his 30 straight games leading the knicks in rebounding, and doncic's 3
 * points from milestone with fastest on the line is more impressive than 30 straight rebound games from towns"). A run of
 * leading his own team is measured against his teammates, not against history, his own past or the league, and its score was
 * the one run left that grew without limit (a game is a quarter point: 30 games 7.5, over anything a record or a milestone
 * scores). It now levels off the way every other run has since 0.154.0: unchanged up to LEAD_RUN.flat games, then toward
 * LEAD_RUN.top, which it never reaches (30 games 4.93). The numbers are mine.
 */
export const LEAD_RUN = { per: 4, flat: 16, top: 6 };
export const leadScore = (run) => { const s0 = run / LEAD_RUN.per, at = LEAD_RUN.flat / LEAD_RUN.per; return s0 <= at ? s0 : at + (LEAD_RUN.top - at) * (1 - at / s0); };
function leadLines(leaders, teams) {
  const out = [];
  const K = Object.fromEntries((leaders.gameKeys || []).map((k, i) => [k, i]));
  for (const r of leaders.games || []) {
    const team = r[K.team], run = r[K.run];
    if (!teams.has(team) || run < 5) continue;
    const id = r[K.id], stat = r[K.stat], played = r[K.played];
    const every = run === played ? ", every game he's played" : "";
    out.push({ team, player: leaders.names?.[id] || id, kind: "lead", run, stat: STAT_WORD[stat] || stat, text: `${leaders.names?.[id] || id}: has led ${team} in ${STAT_WORD[stat] || stat} ${run} straight games${every}`, score: leadScore(run) });
  }
  // 0.218.0 (the user, 12/2: "these can be merged if its the same player like Luka"): one line a player, his longest run first
  const by = new Map();
  for (const l of out) (by.get(`${l.team}|${l.player}`) || by.set(`${l.team}|${l.player}`, []).get(`${l.team}|${l.player}`)).push(l);
  return [...by.values()].map((L) => {
    L.sort((a, b) => b.run - a.run);
    if (L.length === 1) return L[0];
    const rest = L.slice(1).map((l) => `${l.stat} ${l.run} straight`);
    return { ...L[0], more: rest, was: L[0].text, text: `${L[0].player}: has led ${L[0].team} in ${L[0].stat} ${L[0].run} straight games, ${rest.length > 1 ? `${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}` : rest[0]}`, score: Math.round((L[0].score + 0.2 * (L.length - 1)) * 100) / 100 };
  });
}

// 0.218.0: no longer said (the user, 12/2: "disregard those unless it helps them or removes them from 50/40/90 clubs"; clubLines says those). Kept for the day a line is wanted again.
// eslint-disable-next-line no-unused-vars
function shootingLines(leaders, teams) {
  const out = [];
  const K = Object.fromEntries((leaders.shootKeys || []).map((k, i) => [k, i]));
  for (const r of leaders.shooting || []) {
    const team = r[K.team];
    if (!teams.has(team)) continue;
    const name = leaders.names?.[r[K.id]] || r[K.id];
    for (const L of leaders.lines || []) {
      const m = r[K[`${L.key}.m`]], a = r[K[`${L.key}.a`]], q = r[K[`${L.key}.q`]] === 1;
      if (!q || !a) continue;
      const c = cushion(m, a, L.pct), n = needed(m, a, L.pct);
      const p = ((100 * m) / a).toFixed(1);
      const what = L.key === "fg" ? "from the field" : L.key === "fg3" ? "on threes" : "from the line";
      if (n > 0 && n <= 2) out.push({ team, player: name, kind: "shooting", text: `${name}: ${n === 1 ? "1 make" : `${n} straight makes`} from ${L.pct}% ${what} (${p}%, ${m}-${a})`, score: 1.2 });
      else if (c === 0) out.push({ team, player: name, kind: "shooting", text: `${name}: one miss drops him below ${L.pct}% ${what} (${p}%, ${m}-${a})`, score: 1.2 });
    }
  }
  return out;
}

/**
 * 50-40-90 watch on the Watch List: a player qualified on all three lines who is at all three (and how
 * close he is to losing one), or within a point of them added up (Dosunmu, 0.3 short on 11/13). Few
 * players get here, so it ranks above a single line.
 */
export const CLUB_SHORT = 1.0;
function clubLines(leaders, teams) {
  const out = [];
  const K = Object.fromEntries((leaders.shootKeys || []).map((k, i) => [k, i]));
  const word = { fg: "from the field", fg3: "on threes", ft: "from the line" };
  for (const r of leaders.shooting || []) {
    const team = r[K.team];
    if (!teams.has(team)) continue;
    const L = (leaders.lines || []).map((l) => {
      const m = r[K[`${l.key}.m`]], a = r[K[`${l.key}.a`]];
      return { ...l, m, a, q: r[K[`${l.key}.q`]] === 1, p: a ? (100 * m) / a : 0, need: a ? needed(m, a, l.pct) : 0, cush: a ? cushion(m, a, l.pct) : 0 };
    });
    if (L.length !== 3 || !L.every((l) => l.q && l.a)) continue;
    const short = L.reduce((x, l) => x + Math.max(0, l.pct - l.p), 0);
    if (short > CLUB_SHORT) continue;
    const name = leaders.names?.[r[K.id]] || r[K.id];
    const line = L.map((l) => l.p.toFixed(1)).join(" / ");
    let text;
    if (short === 0) {
      const edge = L.filter((l) => l.cush === 0).map((l) => word[l.key]);
      text = `${name}: shooting 50-40-90 (${line})${edge.length ? `; one miss ${edge.join(" or ")} takes him off it` : ""}`;
    } else {
      const under = L.filter((l) => l.p < l.pct);
      text = `${name}: ${short.toFixed(1)} short of 50-40-90 (${line}); ${under.map((l) => `${l.need === 1 ? "1 make" : `${l.need} straight makes`} ${word[l.key]}`).join(" and ")} gets him there`;
    }
    out.push({ team, player: name, kind: "club", text, score: short === 0 ? 2.2 : 1.8 });
  }
  return out;
}

/**
 * National TV tonight: a player in tonight's national game whose national-TV games differ clearly from his
 * other (local / League Pass) games. Fair cutoff: 3+ national and 3+ other games, 20+ minutes a game in both,
 * and a points gap of 4+ that is also 20%+ of his other-games average. The injury report removes him as it
 * does every line (Out / Doubtful). national: docs/data/national.json.
 */
export const TV_MIN_GP = 3, TV_MIN_MIN = 20, TV_GAP = 4, TV_REL = 0.2, TV_TEAM_GP = 5, TV_TEAM_GAP = 0.35;
function tvLines(national, teams, today) {
  const out = [];
  const games = (national?.upcoming || []).filter((g) => g.d === today && g.status !== "dropped" && teams.has(g.away) && teams.has(g.home));
  for (const g of games) {
    const game = `${g.away}${g.neutral ? " vs " : " @ "}${g.home} on ${g.networks.join(" / ")}`;
    // 0.206.0 (the user, 12/1, of the National TV table: "knicks have the most losses and worst records on national tv, yet
    // that fact isn't mentioned on the home page"): a team in tonight's national game whose national record is far from its
    // other games' (TV_TEAM_GP+ a side, a gap of TV_TEAM_GAP in win share), or the best or worst national record in the NBA
    const pctOf = (r) => (r.w + r.l ? r.w / (r.w + r.l) : null);
    const ranked = Object.entries(national.teams || {}).filter(([, r]) => r.nat && r.nat.w + r.nat.l >= TV_TEAM_GP).map(([t, r]) => ({ t, p: pctOf(r.nat), l: r.nat.l, w: r.nat.w }));
    for (const t of [g.away, g.home]) {
      const r = national.teams?.[t]; if (!r?.nat || !r?.other) continue;
      const n = r.nat, o = r.other, pn = pctOf(n), po = pctOf(o);
      if (n.w + n.l < TV_TEAM_GP || o.w + o.l < TV_TEAM_GP) continue;
      const worst = ranked.every((x) => x.t === t || x.p > pn || (x.p === pn && x.l < n.l)), best = ranked.every((x) => x.t === t || x.p < pn || (x.p === pn && x.w < n.w));
      // 0.238.0 (the 12/4 review: "the best national-TV record in the NBA" for PHI at 6-2 while MIN was 4-0): a team below the
      // TV_TEAM_GP floor that is better (worse) is named with the floor said, as "one of N" lines do since 0.227.0
      const all = Object.entries(national.teams || {}).filter(([x, r]) => x !== t && r.nat && r.nat.w + r.nat.l > 0).map(([x, r]) => ({ t: x, p: pctOf(r.nat), w: r.nat.w, l: r.nat.l }));
      const under = worst ? all.filter((x) => x.p < pn) : best ? all.filter((x) => x.p > pn) : [];
      const floor = under.length ? ` among teams with ${TV_TEAM_GP}+ national games` : "", named = under.filter((x) => x.w + x.l >= 3).sort((a, b) => (best ? b.p - a.p : a.p - b.p) || (b.w + b.l) - (a.w + a.l)),
        fewer = named.length ? `; ${named.map((x) => `${x.t} is ${x.w}-${x.l}`).join(", ")} in fewer` : "";   // a team with 3+ national games is named
      const ends = worst ? `the worst national-TV record in the NBA${floor}` : best ? `the best national-TV record in the NBA${floor}` : null;
      const mostL = ranked.every((x) => x.t === t || x.l < n.l), mostW = ranked.every((x) => x.t === t || x.w < n.w);
      const also = [ends, worst && mostL ? "the most losses" : best && mostW ? "the most wins" : null].filter(Boolean).join(", ") + (ends ? fewer : "");
      if (Math.abs(pn - po) < TV_TEAM_GAP && !ends) continue;
      out.push({ team: t, player: null, kind: "tv", score: Math.round((2.6 + Math.min(0.8, Math.abs(pn - po)) + (ends ? 0.3 : 0)) * 100) / 100,
        text: `The ${TEAMS[t]?.nick || t} are ${n.w}-${n.l} on national TV this season${also ? ` (${also})` : ""} and ${o.w}-${o.l} in their other games · ${game}` });
    }
    for (const p of national.players || []) {
      if (p.team !== g.away && p.team !== g.home) continue;
      const n = p.nat, o = p.other;
      if (!n || !o || n.gp < TV_MIN_GP || o.gp < TV_MIN_GP || n.min < TV_MIN_MIN || o.min < TV_MIN_MIN) continue;
      const gap = n.pts - o.pts;
      if (Math.abs(gap) < TV_GAP || Math.abs(gap) < TV_REL * o.pts) continue;
      const ts = n.tsPct != null && o.tsPct != null ? `; TS% ${n.tsPct.toFixed(0)} vs ${o.tsPct.toFixed(0)}` : "";
      out.push({ team: p.team, player: p.name, kind: "tv", score: 1.3 + Math.min(1, Math.abs(gap) / 10),
        text: `${p.name} on national TV: ${n.pts.toFixed(1)} points a game in ${n.gp} national games vs ${o.pts.toFixed(1)} in his other ${o.gp}${ts}${/* 0.370.136: "TS% 74 vs 74 (worse in the spotlight)" */ ts && Math.sign(Math.round(n.tsPct) - Math.round(o.tsPct)) !== Math.sign(gap) ? "" : ` (${gap > 0 ? "better" : "worse"} in the spotlight)`} · ${game}` });
    }
  }
  return out;
}

/**
 * Rest tonight (docs/data/rest.json, src/situations/rest.js): a team on the second night of a back-to-back, with what no rest
 * has meant for it this season, and its regulars whose scoring clearly moves on no rest (the user, 11/13). At most 2 a game.
 */
function restLines(rest, teams, today) {
  if (!rest || (rest.today && today && rest.today !== today)) return [];
  const out = [], sg = (x) => (x == null ? "–" : `${x > 0 ? "+" : ""}${x.toFixed(1)}`);
  for (const g of rest.tonight || []) {
    for (const [tri, r, opp, or] of [[g.away, g.awayRest, g.home, g.homeRest], [g.home, g.homeRest, g.away, g.awayRest]]) {
      if (r !== 0 || !teams.has(tri)) continue;
      const t = (rest.teams || []).find((x) => x.tri === tri), z = t?.by?.[0];
      const so = z && z.n ? ` (${z.w}-${z.l} on no rest this season, margin ${sg(z.marg)} vs ${sg(t.rest?.marg)} rested)` : " (its first this season)";
      out.push({ team: tri, kind: "rest", text: `${tri}: second night of a back-to-back${or != null && or > 0 ? `; ${opp} had ${or >= 3 ? "3+ days" : or === 1 ? "a day" : `${or} days`} off` : ""}${so}`, score: 2.0 + (z && z.n && t.gap != null ? Math.min(1, Math.abs(t.gap) / 10) : 0) });
      for (const p of (rest.players || []).filter((p) => p.tri === tri && p.flag)) {
        out.push({ team: tri, player: p.name, kind: "rest", text: `${p.name} on no rest: ${p.b2b.pts.toFixed(1)} points in ${p.b2bGp} back-to-back games vs ${p.rest.pts.toFixed(1)} otherwise (${p.b2b.min.toFixed(0)} minutes vs ${p.rest.min.toFixed(0)})`, score: 1.4 + Math.min(1, Math.abs(p.gap) / 10) });
      }
    }
  }
  return out;
}

/**
 * Hot hand (docs/data/form.json, src/situations/form.js): a regular playing tonight whose last 5 games are a clear 1+ SD above
 * (or below) his own normal in points, with the median agreeing (GameFlow's "real" test), 15+ points on the side that matters,
 * 20+ minutes every game, and his latest game within 10 days. At most 2 a game.
 */
export const FORM_LEN = 5, FORM_Z = 1.0, FORM_FLOOR = 15, FORM_MIN = 20;
function formLines(form, teams, today) {
  if (!form?.players) return [];
  const fresh = (d) => !today || (Date.parse(today) - Date.parse(d)) / 864e5 <= 10;
  const out = [];
  for (const dir of ["up", "down"]) {
    for (const r of formRows(form.players, { len: FORM_LEN, key: "pts", dir, floor: FORM_FLOOR, minMinutes: FORM_MIN })) {
      if (!teams.has(r.team) || !r.real || (dir === "up" ? r.z < FORM_Z : r.z > -FORM_Z) || !fresh(r.last)) continue;
      const n = dir === "up" ? r.above : r.below, why = formWhy(form.players, r, dir);
      out.push({ team: r.team, player: r.name, kind: "form", score: 1.4 + Math.min(1.2, (Math.abs(r.z) - 1) * 0.8), ...(why.minutes ? { minutes: why.minutes } : {}),
        text: `${r.name} is ${dir === "up" ? "hot" : "cold"}: ${r.recentAvg.toFixed(1)} points over his last ${FORM_LEN} vs ${r.baseAvg.toFixed(1)} in his ${r.baseN} games before (${r.z > 0 ? "+" : ""}${r.z.toFixed(1)} SD; ${n} of ${FORM_LEN} ${dir === "up" ? "above" : "below"} normal)${why.text}` });
    }
  }
  return out;
}

/**
 * Why a hot or cold stretch may not be his shooting (0.255.0; the system audit, 12/5: 11 of 31 hot lines were mostly a
 * minutes jump, Isaiah Joe 15.0 -> 29.4, and the line didn't say so; the user: "Start with … 3"):
 *   minutes: his minutes a game moved FORM_WHY.minutes or more the same way (hot with more, cold with fewer);
 *   out (hot only): a regular teammate (FORM_WHY.regular+ minutes a game in the games they shared before the stretch,
 *        together in most of them) who missed FORM_WHY.missed or more of the stretch's games.
 * -> { text: " — his minutes went from 15.0 to 29.4 a game, with Jalen Brunson out for 4 of the 5", minutes: [15.0, 29.4] }
 */
export const FORM_WHY = { minutes: 0.2, regular: 25, together: 0.8, missed: 3 };
export function formWhy(players, r, dir) {
  const me = players?.[r.id], out = { text: "" };
  if (!me?.g?.length) return out;
  const recent = me.g.slice(-FORM_LEN), base = me.g.slice(0, -FORM_LEN), mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const rm = mean(recent.map((x) => x[1])), bm = mean(base.map((x) => x[1]));
  const parts = [];
  if (bm > 0 && (dir === "up" ? rm >= bm * (1 + FORM_WHY.minutes) : rm <= bm * (1 - FORM_WHY.minutes))) {
    parts.push(`his minutes went from ${bm.toFixed(1)} to ${rm.toFixed(1)} a game`); out.minutes = [Math.round(bm * 10) / 10, Math.round(rm * 10) / 10];
  }
  if (dir === "up") {
    const rDates = new Set(recent.map((x) => x[0])), bDates = new Set(base.map((x) => x[0]));
    const gone = [];
    for (const [id, p] of Object.entries(players)) {
      if (id === r.id || p.team !== r.team || !p.g?.length) continue;
      const shared = p.g.filter((x) => bDates.has(x[0]));
      if (shared.length < FORM_WHY.together * base.length || mean(shared.map((x) => x[1])) < FORM_WHY.regular) continue;
      const missed = [...rDates].filter((d) => !p.g.some((x) => x[0] === d)).length;
      if (missed >= FORM_WHY.missed) gone.push({ name: p.name, missed, min: mean(shared.map((x) => x[1])) });
    }
    gone.sort((a, b) => b.min - a.min);
    if (gone.length) parts.push(`with ${gone.slice(0, 2).map((g) => `${g.name} out for ${g.missed === FORM_LEN ? `all ${FORM_LEN}` : `${g.missed} of the ${FORM_LEN}`}`).join(" and ")}`);
  }
  if (parts.length) out.text = ` — ${parts.join(", ")}`;
  return out;
}

/**
 * Foul watch (docs/data/flowstats.json fouls + rotation, src/gameflow/stats.js; the user's pick, 11/13): a regular playing tonight
 * (5+ games, starts at least half) who has been in early foul trouble (more fouls than the period number) in half his games or
 * more. At most 2 a game.
 */
export const FOUL_SHARE = 0.5, FOUL_MIN_GP = 5;
function foulLines(flow, teams) {
  if (!flow?.fouls) return [];
  const out = [];
  for (const [id, f] of Object.entries(flow.fouls)) {
    const r = flow.rotation?.[id];
    if (!teams.has(f.team) || !r || f.gp < FOUL_MIN_GP || (r.starts || 0) < f.gp / 2 || f.trouble < FOUL_SHARE * f.gp) continue;
    out.push({ team: f.team, player: f.name, kind: "foul", score: 1.1 + Math.min(0.8, (f.trouble / f.gp - FOUL_SHARE) * 2),
      text: `${f.name}: in early foul trouble in ${f.trouble} of ${f.gp} games this season${f.out ? `, fouled out ${f.out === 1 ? "once" : `${f.out} times`}` : ""} (2 fouls in the 1st, 3 by the half…)` });
  }
  return out;
}

/**
 * Left early (docs/data/flowstats.json leftEarly; 0.60): a starter on tonight's teams who left a game in the last 3 days
 * in the first half and never came back (not a foul-out), when he usually plays the second half. Status news more often
 * than not.
 * 0.370.77 (the 12/21/26 review, finding 4: "Brandon Ingram left 12/18 vs MIA at Q1 3:27 and didn't return" on 12/21, after 30
 * minutes and 22 points on 12/20; its rule: "only while that game is his team's latest, or he hasn't played since"): once he
 * has played again it is no news. seasonGames: each player's games before today ({ id: [{ d }] }, a few-seconds game too).
 */
export const EARLY_DAYS = 3;
function earlyLines(flow, teams, today, seasonGames = null) {
  if (!flow?.leftEarly) return [];
  const at = (t) => { const q = Math.floor(t / 720) + 1, left = q * 720 - t; return `Q${q} ${Math.floor(left / 60)}:${String(Math.round(left % 60)).padStart(2, "0")}`; };
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const back = (e) => (seasonGames?.[e.id] || []).some((g) => g.d > e.date && (!today || g.d < today));
  return flow.leftEarly.filter((e) => teams.has(e.team) && e.date && !back(e) && (!today || ((Date.parse(today) - Date.parse(e.date)) / 864e5 <= EARLY_DAYS && e.date < today)))
    .map((e) => ({ team: e.team, player: e.name, kind: "early", score: 2.6,
      text: `${e.name} left ${md(e.date)} vs ${e.opp} at ${at(e.out)} and didn't return (${e.min} min, ${e.pts} pts); he usually plays the second half` }));
}

/**
 * Fourth quarters (docs/data/flowstats.json `fourth`; 0.72.6, the user 11/15: "fourth quarter minutes for starters to see
 * which ones are getting benched"; the posts: "he's sat out the 4th quarter in 7 of 13 games"). Two different stories:
 *   rest     a scorer who hasn't played in the 4th in 3+ of his starts (30%+), with his team's record in those games;
 *   benched  a starter not on the floor to finish his team's last 3+ close games when he used to be, or one who
 *            finishes a quarter or fewer of the close games he starts (5+).
 * Close = within 5 in the last five minutes of regulation; finishing = on the floor for half of the last three.
 * 0.112: the two are different windows, and the line named only the first, so a starter who played most of the last
 * five minutes and was taken out for the final 1:33 read as if he had missed the close of the game altogether (Josh
 * Hart, 11/11/26; the user asked). The line now says "at the end", when he left in the latest one, and both rules.
 */
export const FOURTH = { sat: 3, share: 0.3, ppg: 18, miss: 3, close: 5, rarely: 0.25 };
function fourthLines(flow, teams) {
  if (!flow?.fourth) return [];
  const out = [];
  const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  // The latest close game he did not finish: when he left it, and how many of the run he sat the whole 4th of.
  const sat = (q, e) => (q.satIn || []).includes(e.gameId) || e.gone >= 720;
  const latest = (q) => { const e = q.ends[q.ends.length - 1]; if (!e || e.fin || !(sat(q, e) || e.gone > 0)) return "";
    return `, most recently ${+e.date.slice(5, 7)}/${+e.date.slice(8, 10)} vs ${e.opp} (${sat(q, e) ? "didn't play in the 4th" : `out for the last ${Math.floor(e.gone / 60)}:${String(e.gone % 60).padStart(2, "0")}`})`; };
  const satRun = (q) => { const run = q.ends.slice(-q.miss), n = run.length === q.miss ? run.filter((e) => sat(q, e)).length : 0; return n >= 2 ? `; he sat the whole 4th in ${n} of them` : ""; };
  const RULE = "close: within 5 in the last five minutes; at the end: on the floor for half of the last three";
  for (const q of Object.values(flow.fourth)) {
    if (!teams.has(q.team)) continue;
    const before = q.close - q.miss, beforeFin = q.closed;                    // close games before the current run, and those he finished
    if (q.miss >= FOURTH.miss && before >= 2 && beforeFin / before >= 0.5) {
      out.push({ team: q.team, player: q.name, kind: "fourth", score: 3.7 + Math.min(0.5, 0.1 * q.miss),
        text: `${q.name} started but wasn't on the floor at the end of ${q.team}'s last ${q.miss} close games${latest(q)}${satRun(q)}; he had finished ${beforeFin} of ${before} before (${RULE})` });
    } else if (q.close >= FOURTH.close && q.closed / q.close <= FOURTH.rarely) {
      out.push({ team: q.team, player: q.name, kind: "fourth", score: 2.7 + (q.closed === 0 ? 0.3 : 0),
        text: `${q.name} has ${q.closed === 0 ? "not finished any" : `finished ${q.closed}`} of the ${q.close} close games he has started for ${q.team} (${RULE})` });
    } else if (q.sat >= FOURTH.sat && q.sat / q.gs >= FOURTH.share && q.satPts / q.sat >= FOURTH.ppg) {
      const m = q.satMargin / q.sat;
      const how = q.satMin >= 15 ? `every one decided by ${Math.floor(q.satMin / 5) * 5}+` : `${m >= 0 ? "+" : ""}${r1(m)} a game`;
      out.push({ team: q.team, player: q.name, kind: "fourth", score: 3.1 + Math.min(0.6, q.sat / q.gs),
        text: `${q.name} hasn't played in the 4th quarter in ${q.sat} of his ${q.gs} starts: ${q.team} ${q.satW}-${q.sat - q.satW} in those (${how}), and he averages ${r1(q.satPts / q.sat)} points in them` });
    }
  }
  return out;
}

/**
 * The final two minutes (flowstats.json `l2m`; 0.72.7): games within 3 at some point in the last two minutes of the 4th
 * or overtime, the window of the league's Last Two Minute reports. A team at either end of the record in them (4+
 * games), and the league's top scorers in those stretches (15+ points).
 */
function lastTwoLines(flow, teams) {
  const L = flow?.l2m;
  if (!L) return [];
  const out = [];
  for (const t of Object.values(L.teams || {})) {
    if (!teams.has(t.team) || t.games < 4) continue;
    const share = t.w / t.games;
    if (share > 0.2 && share < 0.8) continue;
    out.push({ team: t.team, kind: "fourth", score: 3.0 + Math.min(0.6, Math.abs(share - 0.5)) + (t.games >= 6 ? 0.2 : 0),
      text: `${t.team} is ${t.w}-${t.l} in games within 3 in the final two minutes, ${t.pts >= t.opp ? "outscoring opponents" : "outscored"} ${t.pts >= t.opp ? `${t.pts}-${t.opp}` : `${t.opp}-${t.pts}`} in those two-minute stretches` });
  }
  // 0.333.2 (the 12/14/26 review, finding 13: Nickeil Alexander-Walker's 28 were "3rd-most in the NBA" with Zion Williamson
  // also at 28): a place is counted by points, a tie is named, and every player level with third place is in it.
  const top = L.top || [];
  top.forEach((p) => {
    const place = 1 + top.filter((x) => x.pts > p.pts).length, tied = top.some((x) => x !== p && x.pts === p.pts);
    if (place > 3 || !teams.has(p.team) || p.pts < 15) return;
    out.push({ team: p.team, player: p.name, kind: "fourth", score: 3.1 - 0.1 * (place - 1),
      text: `${p.name} has ${p.pts} points in the final two minutes of close games (${tied ? "tied for " : ""}${place === 1 ? "the most" : place === 2 ? "2nd-most" : "3rd-most"} in the NBA): ${p.fgm}-${p.fga} FG, ${p.ftm}-${p.fta} FT in ${p.gp} games (within 3 in the last two minutes)` });
  });
  return out;
}

/**
 * 0.79 (posts the user sent, 11/16), all from the Game Flow files, every team and player:
 *  - games lost after leading by 10+ in a row ("blown a double-digit lead in 3 straight games"): from two, with what a
 *    loss tonight would make it against the season's longest run;
 *  - the record when leading by 10+ ("4-5 when leading by 10+ points… 1 of 5 teams with a losing record"): a losing
 *    record, or among the three teams with the most such losses;
 *  - shots to tie or take the lead in the last 90 seconds of the 4th or overtime: the league's three with the most makes;
 *  - a full half or a full game ("players who play full halves (rare) and full games (almost never)"): anyone who did
 *    it in his team's last game, with how often it has happened this season.
 */
export const BY10 = { run: 2, losses: 3, swingMakes: 3, fullDays: 4 };
/**
 * 0.340.0 (the 12/15/26 review: "#230 ends 'Catch…' (loses the 59 threes), #254 ends 'Contested Shots Per…', #173 ends
 * 'This…'"; the 12/14 review, finding 17): a long notes line is cut where a sentence or a list item ends, not inside one. Up to
 * NOTE_CUT.slack over the cap it is kept whole; past that, the last whole sentence or list item inside the cap (none: a word,
 * with "…" as before).
 * 0.370.74 (the 12/21/26 review, finding 3: "…six blocks and three steals on December 20 vs." lost "Sacramento, becoming the
 * first player in HEAT history…"; on the page 12/22: "Posted fourth career 40-5-5 game vs." lost "CHI (12/19/26), surpassing
 * LeBron James (3) for the most such games by a teen in NBA history"): the period of "vs.", a month, "No.", "St.", "Def." or an
 * initial ends no sentence. "Jr." and "Sr." are not on that list: before a capital they do end one ("…Luka Doncic and Darius
 * Acuff Jr. He made four…", the only such line of 4,001 this season). A line of up to 320 characters is kept whole (280
 * before; the user's go, 12/22): with the first rule alone the cut fell back a sentence and lost the 40-5-5 mark whole.
 */
export const NOTE_CUT = { cap: 240, slack: 80, least: 100 };
const NOT_AN_END = /\b(?:[A-Z]|vs|No|St|Mt|Dr|Mr|Ms|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|Def|Off|Pct|Reb|Opp)\.$/;
export const ONE_OFF_DAYS = 14;   // 0.340.0: his shelf for a one-off game (12/8 ruling 4)
export function cutNotes(text) {
  const t = String(text || "");
  if (t.length <= NOTE_CUT.cap + NOTE_CUT.slack) return t;
  const head = t.slice(0, NOTE_CUT.cap);
  const ends = [...head.matchAll(/[.!?](?=\s+[A-Z"“])|;(?=\s)/g)].map((m) => ({ at: m.index, list: m[0] === ";" })).filter((x) => x.at >= NOTE_CUT.least && (x.list || !NOT_AN_END.test(head.slice(0, x.at + 1))));
  const e = ends[ends.length - 1];
  if (e) return e.list ? `${t.slice(0, e.at)}; …` : t.slice(0, e.at + 1);
  return t.slice(0, NOTE_CUT.cap - 3).replace(/\s+\S*$/, "") + "…";
}
export function flowTeamLines(flow, teams, today = null) {
  const out = [], B = flow?.by10 || {}, md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const tris = Object.keys(B);
  const seasonLongest = tris.reduce((m, t) => Math.max(m, B[t].longest || 0), 0);
  const losing = tris.filter((t) => B[t].upL > B[t].upW);
  const lossRank = (n) => tris.filter((t) => B[t].upL > n).length + 1;
  for (const t of tris) {
    if (!teams.has(t)) continue;
    let x = B[t]; const n = x.run.length;
    // 0.370.14 (the home page review of 12/17, judgment call 5: "DAL has won its last 2 games after trailing by 10+ (…); a third
    // straight tonight would leave it short of the season's longest (4)"; put to the user as "tells you nothing would
    // happen. Drop lines like that?", 12/18: "you can drop lines like that"): a run whose next game would neither tie nor
    // pass the season's longest is no line, lost leads and comebacks alike.
    if (n >= BY10.run && n + 1 >= seasonLongest) {
      const next = n + 1;
      out.push({ team: t, kind: "team", key: `blown10|${t}`, rare: next > seasonLongest, score: 3.2 + 0.4 * (n - 2) + (next > seasonLongest ? 0.3 : 0),
        text: `${t} has lost its last ${n} games after leading by 10+ (${x.run.map((g) => `${g.lead} vs ${g.opp} ${md(g.d)}`).join(", ")}); a ${ordinalWord(next)} straight tonight would ${next > seasonLongest ? "be the longest such run in the NBA this season" : next === seasonLongest ? `tie the season's longest (${seasonLongest})` : `leave it short of the season's longest (${seasonLongest})`}` });
    }
    // 0.82: games in a row won after trailing by 10+ (the Warriors' notes: four straight, 10/30 to 11/5).
    if ((x.backRun || []).length >= BY10.run) {
      const nb = x.backRun.length, best = tris.reduce((m, o) => Math.max(m, B[o].longestBack || 0), 0);
      if (nb + 1 >= best) out.push({ team: t, kind: "team", key: `back10|${t}`, rare: nb >= 3, score: 3.2 + 0.4 * (nb - 2) + (nb + 1 > best ? 0.3 : 0),
        text: `${t} has won its last ${nb} games after trailing by 10+ (${x.backRun.map((g) => `${g.down} down to ${g.opp} ${md(g.d)}`).join(", ")}); a ${ordinalWord(nb + 1)} straight tonight would ${nb + 1 > best ? "be the longest such run in the NBA this season" : nb + 1 === best ? `tie the season's longest (${best})` : `leave it short of the season's longest (${best})`}` });   // 0.170.0: "a third straight tonight would tie the season's longest (4)"

    }
    // 0.81: a lead of 15+ held in the 4th quarter and lost (or won back), with the league's record in such games.
    // 0.340.0 (the 12/15/26 review: Denver's comeback from 19 down on 10/24 and Portland's on 11/29 shown weeks on; his 14-day
    // shelf for one-offs, 12/8 ruling 4): a game in these lines is said for 14 days; with none left, no line (the league's
    // record in such games still counts every one)
    const fresh = (gs) => (today ? (gs || []).filter((g) => g.d && (Date.parse(today) - Date.parse(g.d)) / 864e5 <= ONE_OFF_DAYS) : gs || []);
    const W = tris.reduce((a, o) => a + (B[o].lateW || 0), 0), L = tris.reduce((a, o) => a + (B[o].lateLost || []).length, 0);
    x = { ...x, lateLost: fresh(x.lateLost), lateWon: fresh(x.lateWon) };
    if ((x.lateLost || []).length || (x.lateWon || []).length) {
      const fmt = (g, k) => `${g[k]} ${k === "lead" ? "up on" : "down to"} ${g.opp} ${md(g.d)}`;
      if (x.lateLost.length) out.push({ team: t, kind: "team", key: `late15|${t}|lost`, rare: true, score: 3.3 + 0.3 * (x.lateLost.length - 1),
        text: `${t} has lost ${x.lateLost.length === 1 ? "a game" : `${x.lateLost.length} games`} it led by 15+ in the 4th quarter (${x.lateLost.map((g) => fmt(g, "lead")).join(", ")}); teams with such a lead are ${W}-${L} this season` });
      if (x.lateWon.length) out.push({ team: t, kind: "team", key: `late15|${t}|won`, rare: true, score: 3.3 + 0.3 * (x.lateWon.length - 1),
        text: `${t} has won ${x.lateWon.length === 1 ? "a game" : `${x.lateWon.length} games`} it trailed by 15+ in the 4th quarter (${x.lateWon.map((g) => fmt(g, "down")).join(", ")}); teams that far behind in a 4th quarter are ${L}-${W} this season` });
    }
    if (x.upL >= BY10.losses && (x.upL > x.upW || lossRank(x.upL) <= 3)) {
      const others = losing.filter((o) => o !== t);
      const more = tris.filter((o) => B[o].upL > x.upL), same = tris.filter((o) => o !== t && B[o].upL === x.upL);
      out.push({ team: t, kind: "team", key: `led10|${t}`, score: 2.9 + (x.upL > x.upW ? 0.3 : 0) + 0.1 * Math.min(4, x.upL - 3),
        text: `${t} is ${x.upW}-${x.upL} when leading by 10+ this season` + (x.upL > x.upW ? `: ${others.length ? `one of ${others.length + 1} teams with a losing record in those games (with ${others.join(", ")})` : "the only team with a losing record in those games"}`
          : `; ${more.length ? `only ${more.join(" and ")} ${more.length === 1 ? "has" : "have"} lost more such games` : same.length ? `tied with ${same.join(", ")} for the most such losses in the NBA` : "the most such losses in the NBA"}`) });
    }
  }
  (flow?.swing || []).slice(0, 3).forEach((p, i) => {
    if (!teams.has(p.team) || p.m < BY10.swingMakes) return;
    // 0.362.0 (the 12/16 home page review, finding 4: Julius Randle's 3 makes "2nd-most" and Keyonte George's 3 "3rd-most",
    // both behind Scottie Barnes's 4): the place is one more than the players with more makes, and a tie is said at any place
    const tied = flow.swing.filter((o) => o.m === p.m).length > 1, place = 1 + flow.swing.filter((o) => o.m > p.m).length;
    out.push({ team: p.team, player: p.name, kind: "fourth", key: `swing|${p.id}`, score: 3.0 + 0.15 * (p.m - 3) + (p.m / p.a >= 0.6 ? 0.2 : 0),
      text: `${p.name} is ${p.m}-for-${p.a} on shots to tie or take the lead in the final 90 seconds of the 4th or overtime this season (${place === 1 ? (tied ? "tied for the most makes" : "the most makes") : `${tied ? "tied for the " : ""}${ordinal(place)}-most makes`} in the NBA)` });
  });
  const F = flow?.full;
  if (F && today) {
    const recent = (d) => d && (Date.parse(today) - Date.parse(d)) / 864e5 <= BY10.fullDays;
    const nH = F.halves.length, nG = F.games.length, games = flow.games || 0;
    for (const g of F.games) if (teams.has(g.team) && recent(g.date))
      out.push({ team: g.team, player: g.name, kind: "season", key: `fullgame|${g.id}|${g.gameId}`, rare: true, score: 4,
        text: `${g.name} played every second of ${g.team}'s last game (${g.min} minutes${g.ot ? `, ${g.ot === 1 ? "an overtime" : `${g.ot} overtimes`} included` : ""}, ${md(g.date)} vs ${g.opp}): ${nG === 1 ? "the only full game by any player" : `one of ${nG} full games`} this season (${games} games)` });
    for (const h of F.halves) if (teams.has(h.team) && recent(h.date) && !F.games.some((g) => g.id === h.id && g.gameId === h.gameId))
      out.push({ team: h.team, player: h.name, kind: "season", key: `fullhalf|${h.id}|${h.gameId}`, rare: nH <= 3, score: 3.3,
        text: `${h.name} played the entire ${h.h === 1 ? "first" : "second"} half on ${md(h.date)} vs ${h.opp} (${h.min} minutes in the game): ${nH === 1 ? "the only full half by any player" : `one of ${nH} full halves`} this season (${games} games); ${nG ? `${nG} full game${nG > 1 ? "s" : ""}` : "nobody has played a full game"}` });
    for (const f of F.fives) if (teams.has(f.team) && recent(f.date))
      out.push({ team: f.team, kind: "team", key: `fullfive|${f.team}|${f.gameId}`, rare: true, score: 3.8,
        text: `${f.team} played the same five for the entire ${f.h === 1 ? "first" : "second"} half on ${md(f.date)} vs ${f.opp} (${f.names.join(", ")}): ${F.fives.length === 1 ? "the only time a team has done it" : `one of ${F.fives.length} times`} this season` });
  }
  return out;
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
/**
 * 0.370.158 (the user, 12/29/26, of a ten-row list under a line: "in a case like this, top five should be fine ... but i think
 * i mentioned last time that it also matters the spread between each order. example is if the top three have 94, 88, 85 and
 * then 4 and 5 are like 44 and 42, then top three stands out more than a top 5 list"). THE RULE: a ranked list under a line
 * shows its top LEAD.top; when one drop inside those is the list's break (at least LEAD.drop of the number above it, and at
 * least LEAD.clear times every other drop among them) it shows only the rows above the break. `vals` are the list's numbers,
 * largest first. The 5 is his; LEAD.drop and LEAD.clear are Claude's, and so is not splitting a tie at the cut.
 */
export const LEAD = { top: 5, drop: 0.25, clear: 2 };
export function leadCut(vals) {
  const v = (vals || []).slice(0, LEAD.top).map(Number), n = v.length;
  let at = 0, big = 0; const drops = [];
  for (let k = 1; k < n; k++) { const d = v[k - 1] - v[k]; drops.push(d); if (d > big) { big = d; at = k; } }
  if (at && big >= LEAD.drop * v[at - 1] && drops.every((d, i) => i === at - 1 || big >= LEAD.clear * d)) return at;
  // a tie is not split at the cut: four players level for 5th to 8th are left for the full list, and the rows above them shown
  // (when the leaders themselves are all level there is nothing above, and the five stand)
  if (n === LEAD.top && Number(vals[n]) === v[n - 1]) { const k = v.indexOf(v[n - 1]); if (k > 0) return k; }
  return n;
}
const ordinalWord = (n) => ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][n] || ordinal(n);

/**
 * Shots across games (flowstats.json `shots`; 0.75, the user 11/15): makes in a row, misses in a row, court time without
 * a made field goal, and court time without a free-throw attempt, for players on tonight's teams whose run is still
 * going (he played in the last 6 days). Each is measured against this season's longest, and the makes against the NBA
 * marks once they are a third of the way there. Thresholds come from this season's scale (11/15, 188 games: the longest
 * runs were 13 field goals, 7 threes and 51 free throws; 75 minutes without a field goal; 252 without a free throw).
 */
export const SHOTS = { fg: 10, fg3: 6, ft: 30, fgMiss: 10, fg3Miss: 12, dryFgMin: 40, dryFgFga: 8, dryFtMin: 50, dryFtFtaPg: 4, dryFtLongMin: 100, dryFtLongFga: 40, dryFtLongPg: 1.5, days: 6, fg3Games: 10, minorProm: 0.25, minor: { fgMiss: 4, fg3Miss: 4, dryFgFga: 4 } };
export const SHOT_RECORDS = { fg: [35, "Wilt Chamberlain, 1967"], fg3: [13, "Brent Price, Terry Mills and Shake Milton"], ft: [97, "Micheal Williams, 1993"] };
function shotLines(flow, teams, today, stars = null, few = null) {
  const S = flow?.shots;
  if (!S?.players) return [];
  const out = [];
  const md = (d) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "");
  const WORD = { fg: "field goals", fg3: "3-pointers", ft: "free throws" };
  const scale = (k, n, who = null) => {
    const top = (S.best?.[k] || [])[0], level = who ? [...new Set((S.best?.[k] || []).filter((r) => r.n === n && r.name !== who).map((r) => r.name))] : [];
    const rec = SHOT_RECORDS[k];
    // 0.370.135 (the 12/21/26 review, finding 5: Salaun's 9 in a row, "the longest run this season", with Mike Conley at 9 too)
    const season = !top || n >= top.n ? (level.length ? `level with the longest run this season (${level.slice(0, 2).join(" and ")})` : "the longest run this season") : `this season's longest is ${top.n} (${top.name})`;
    return `${season}${n * 3 >= rec[0] ? `; the NBA record is ${rec[0]} (${rec[1]})` : ""}`;
  };
  // 0.370.129 (the user, 12/26, of "Jerami Grant has made 8 3-pointers in a row … this season's longest is 11 (Tidjane Salaun);
  // the NBA record is 13": "could you have a table of either all-time list of consecutive makes or consectuive makes record from
  // this season?"): this season's longest runs of that shot (flowstats.json `shots.best`), his own run marked (and put in its
  // place when the list does not have it), and the NBA record as the last row. No all-time list is on file, only the record.
  const runTable = (k, p) => {
    const L = (S.best?.[k] || []).map((r) => ({ n: r.n, name: r.name, team: r.team, from: r.from }));
    let at = L.findIndex((r) => r.name === p.name && r.n === p[k] && r.from === p[`${k}From`]);
    if (at < 0) { L.push({ n: p[k], name: p.name, team: p.team, from: p[`${k}From`] }); L.sort((x, y) => y.n - x.n || (x.from < y.from ? -1 : 1)); at = L.findIndex((r) => r.name === p.name && r.n === p[k]); }
    // 0.370.158 (the user, 12/29, of this table ten rows long under Gilgeous-Alexander's 41 free throws: "top five should be
    // fine while also including the nba record ... it also matters the spread between each order"): the leaders shown are
    // leadCut's; his own row follows them with its place when it is further down; the NBA record is still the last row.
    const keep = leadCut(L.map((r) => r.n)), shown = L.slice(0, keep), mine = L[at];
    if (at >= keep) shown.push({ ...mine, name: `${mine.name} (${ordinal(1 + L.filter((r) => r.n > mine.n).length)})` });
    return { title: `This season's longest runs of made ${WORD[k]}`, cols: ["Made", "Player", "Team"], hi: Math.min(at, keep),
      rows: [...shown.map((r) => [r.n, r.name, r.team]), [SHOT_RECORDS[k][0], `NBA record: ${SHOT_RECORDS[k][1]}`, ""]] };   // the label is in the name's cell: the table's slimmer drops the Team column on the page
  };
  for (const p of Object.values(S.players)) {
    if (!teams.has(p.team) || !p.last || (today && (Date.parse(today) - Date.parse(p.last)) / 864e5 > SHOTS.days)) continue;
    // 0.78 (the user, 11/16, on "Dru Smith has gone 33 minutes without a made field goal (0-for-8…)" ranked 4th: such runs
    // matter "especially for the top players"). With prominence known (prep stats, 0-1), a miss run or drought counts
    // more for a bigger name, and a player who barely shoots needs a longer one (SHOTS.minor).
    const prom = stars ? stars[p.name] ?? 0 : null, minor = prom != null && prom < SHOTS.minorProm;
    const line = (score, text, key, extra = {}) => out.push({ ...extra, team: p.team, player: p.name, kind: "pstreak", score: Math.round((score + (prom == null ? 0 : /Miss|dry/.test(key) ? 0.8 * prom - (minor ? 0.4 : 0) : 0.3 * prom)) * 100) / 100, text, key: `shots|${p.name}|${key}`, ...(/Miss|dry/.test(key) ? { zero: { stat: key === "fg3Miss" ? "fg3m" : key === "dryFt" ? "fta" : "fgm" } } : {}) });   // 0.207.0: a miss run or drought is a zero (briefing.js WHO.zero); 0.208.2: which stat
    // 0.348.0 (the user, 12/14, of Daniel Gafford's run: "considering gafford's history of not taking three pointers, this is
    // much more notable"): a run of threes by a player who had made few before this season says so, and counts for more
    const fw = few?.[p.name], fewSay = (k) => (k === "fg3" && fw ? `; he had made ${fw.fg3m === 0 ? "no" : fw.fg3m} three${fw.fg3m === 1 ? "" : "s"} in his ${fw.seasons} season${fw.seasons === 1 ? "" : "s"} before this one` : "");
    for (const k of ["fg", "fg3", "ft"]) if (p[k] >= SHOTS[k]) line(3.2 + Math.min(1, p[k] / SHOT_RECORDS[k][0]) * 1.5 + (k === "fg3" && fw ? 0.5 : 0), `${p.name} has made ${p[k]} ${WORD[k]} in a row (since ${md(p[`${k}From`])}): ${scale(k, p[k], p.name)}${fewSay(k)}`, k, { table: runTable(k, p) });
    // 0.81 (the user, 11/16: a time limit "disregards players who are injured for weeks at a time between games"):
    // the run counts attempts, and it is a line when it fits in SHOTS.fg3Games of his own games or fewer, however
    // far apart those games were. A player who takes a three every other game never gets there; a shooter back
    // from three weeks out carries his run with him.
    if (p.fg3Miss >= SHOTS.fg3Miss + (minor ? SHOTS.minor.fg3Miss : 0) && (p.fg3MissGames || 1) <= SHOTS.fg3Games) line(3.0 + Math.min(0.6, (p.fg3Miss - SHOTS.fg3Miss) / 10), `${p.name} has missed his last ${p.fg3Miss} 3-point attempts (${p.fg3MissGames > 1 ? `over his last ${p.fg3MissGames} games, ` : ""}since ${md(p.fg3MissFrom)})`, "fg3Miss");
    const d = p.dryFg, m = Math.round(d.sec / 60);
    if (m >= SHOTS.dryFgMin && d.fga >= SHOTS.dryFgFga + (minor ? SHOTS.minor.dryFgFga : 0)) {
      const top = (S.best?.dryFg || [])[0];
      line(2.9 + Math.min(0.8, d.fga / 20), `${p.name} has gone ${m} minutes on the floor without a made field goal (0-for-${d.fga} since ${md(d.from)}${d.games > 1 ? `, over ${d.games} games` : ""})${top && top.sec > d.sec ? `; this season's longest is ${Math.round(top.sec / 60)} minutes (${top.name}, 0-for-${top.fga})` : ": the longest this season"}`, "dryFg");
    } else if (p.fgMiss >= SHOTS.fgMiss + (minor ? SHOTS.minor.fgMiss : 0)) line(3.0, `${p.name} has missed his last ${p.fgMiss} shots (since ${md(p.fgMissFrom)})`, "fgMiss");
    const f = p.dryFt, fm = Math.round(f.sec / 60), perGame = p.gp ? p.fta / p.gp : 0;
    // A player who is at the line 4+ times a game, from 50 minutes; one who gets there at all (1.5+), from 100 minutes and
    // 40 shots; and whoever holds the season's longest such run while it is still going. (A shooter at 0.2 a game going
    // 150 minutes without one is his normal.)
    const longest = (S.best?.dryFt || [])[0];
    if ((fm >= SHOTS.dryFtMin && perGame >= SHOTS.dryFtFtaPg) || (fm >= SHOTS.dryFtLongMin && f.fga >= SHOTS.dryFtLongFga && perGame >= SHOTS.dryFtLongPg) || (longest?.active && longest.name === p.name && fm >= SHOTS.dryFtLongMin))
      line(3.0 + Math.min(0.8, f.fga / 80) + (perGame >= SHOTS.dryFtFtaPg ? 0.4 : 0), `${p.name} has played ${fm} minutes without a free-throw attempt (${f.fga} shots in that time, since ${md(f.from)}${f.games > 1 ? `, over ${f.games} games` : ""}); he averages ${(Math.round(perGame * 10) / 10).toFixed(1)} a game`, "dryFt");
  }
  return out;
}

/**
 * A list from a team's notes, counted forward (0.76): where a player on tonight's slate stands on it, and what the
 * next one does. Said only when the next one changes his place (tied with someone, or within two of the name above).
 * flow.seeded: src/gameflow/stats.js seededCounts().
 */
// 0.304.0: on a whole count, the places a line is said for, and how many tied names it writes out (Claude's numbers).
export const SEED_TOP = 10, SEED_NAMES = 3;
export function seededLines(flow, teams) {
  const out = [];
  const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  for (const L of flow?.seeded || []) {
    L.rows.forEach((r) => {
      if (!r.team || !teams.has(r.team)) return;
      // 0.163.0 (the user, 11/25, on next-game lines: "It feels akin to saying a players next 100 point game will be their
      // first"): "the next one…" is said of a player who has one this season. On 11/25 it ran for LeBron James (no 40-point
      // game this season), and for Devin Booker, James Harden and Damian Lillard (no 20-point quarter this season).
      if (r.season === 0) return;
      const place = L.rows.filter((x) => x.n > r.n).length + 1;
      // 0.304.0: a whole count (every player since 1996-97, not a notes list's five) speaks only of the top places
      if (L.whole && place > SEED_TOP) return;
      const tied = L.rows.filter((x) => x !== r && x.n === r.n);
      const above = L.rows.filter((x) => x.n > r.n).sort((a, b) => a.n - b.n)[0] || null;
      if (!tied.length && !(above && above.n - r.n <= 2)) return;
      const names = tied.map((x) => x.name), who = tied.length > SEED_NAMES ? `${tied.length} others` : names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join(" and ");
      const where = tied.length ? `tied with ${who} for ${place === 1 ? "the most" : ord(place)}` : place === 1 ? "the most" : `${ord(place)}-most`;
      const next = tied.length ? `the next one puts him alone in ${place === 1 ? "first" : ord(place)}` : above.n - r.n === 1 ? `the next one ties ${above.name} (${above.n})` : `two more tie ${above.name} (${above.n})`;
      const tail = L.whole ? "" : `. From the ${L.source.replace(/ game notes.*$/, "")}' notes, counted forward here from ${Number(L.through.slice(5, 7))}/${Number(L.through.slice(8, 10))}`;
      out.push({ team: r.team, player: r.name, kind: "era", score: 2.8 + (L.min >= 25 ? 0.2 : 0) + (tied.length || above.n - r.n === 1 ? 0.3 : 0), key: `seed|${L.id}|${r.name}`,
        text: `${r.name} has ${r.n} ${L.what}${L.since ? ` since ${L.since}` : ""}${L.whole ? " (regular season)" : ""}, ${where}; ${next}${tail}` });
    });
  }
  return out;
}

function teamLines(trends, teams, venue = null) {
  // 0.65: the streak watch says what tonight would make of a run ("a loss tonight would be OKC's first 3-game losing
  // streak since 2023-24", "NOP has allowed 135+ in 4 straight…"); it replaces the bare "lost N straight".
  // 0.208.6 (the user, 12/1, of NBA Live's pre-game card "GSW has lost by 20+ in 5 straight road games" before the Warriors'
  // home game: "the warriors have a home game, so this note doesn't matter today"): a run over a team's road games alone, or
  // its home games alone, is a line only on a night it plays there.
  const out = (trends.watch || []).filter((w) => teams.has(w.team) && (!w.where || !venue?.has(w.team) || venue.get(w.team) === w.where))
    .map((w) => ({ team: w.team, kind: "team", text: w.text, score: w.score }));
  const wl = new Set((trends.watch || []).filter((w) => w.stat === "W" || w.stat === "L").map((w) => w.team));
  // 0.65: a defense that has let the most opponents set career highs this season (3+, veterans only).
  const HT = (trends.highsAllowed?.teams || []).filter((t) => t.vets >= 3);
  const most = HT.length ? Math.max(...HT.map((t) => t.vets)) : 0;
  // 0.238.0 (the 12/4 review: SAS and DAL each "the most in the NBA" with 4, on the night they met): a tie is said, and
  // tied teams that both play tonight share one line
  const tied = HT.filter((t) => t.vets === most), said = new Set();
  const lastOf = (t) => { const g = t.games.filter((x) => !x.rookie)[0]; return g ? `${g.name} ${g.pts}, ${+g.d.slice(5, 7)}/${+g.d.slice(8, 10)}` : null; };
  for (const t of tied) {
    if (!teams.has(t.tri) || said.has(t.tri)) continue;
    const here = tied.filter((x) => teams.has(x.tri)), away = tied.filter((x) => !teams.has(x.tri)).map((x) => x.tri);
    const others = away.length ? `, tied with ${away.join(" and ")}` : "";
    if (here.length > 1) {
      here.forEach((x) => said.add(x.tri));
      out.push({ team: t.tri, kind: "team", score: 2.5, text: `${here.map((x) => x.tri).join(" and ")} have each allowed ${t.vets} career-high scoring games this season, ${away.length ? `tied with ${away.join(" and ")} ` : "tied "}for the most in the NBA (latest: ${here.map((x) => `${lastOf(x) || "—"} vs ${x.tri}`).join("; ")})` });
      continue;
    }
    said.add(t.tri);
    const last = lastOf(t);
    out.push({ team: t.tri, kind: "team", score: 2.4, text: `${t.tri} has allowed ${t.vets} career-high scoring games this season, the most in the NBA${others}${last ? ` (latest: ${last})` : ""}` });
  }
  // 0.78: anyone past his rookie season who keeps raising his career high (twice or more this season), on the nights
  // he plays; the league's count of such players comes with it.
  const RH = (trends.highsAllowed?.repeat || []).filter((r) => !r.rookie);
  const rhMax = RH.length ? RH[0].n : 0;
  const times = (n) => (n === 2 ? "twice" : `${n} times`);
  for (const r of RH) {
    if (!teams.has(r.team)) continue;
    const same = RH.filter((x) => x.n >= r.n && x.id !== r.id), more = RH.filter((x) => x.n > r.n);
    out.push({ team: r.team, player: r.name, kind: "season", key: `highs|${r.id}`, rare: !more.length && same.length <= 1,
      score: Math.round((2.8 + 0.4 * (r.n - 2) + (r.n === rhMax ? 0.2 : 0)) * 100) / 100,
      text: `${r.name} has raised his career high ${times(r.n)} this season (${r.steps.filter((v) => v != null).join(" → ")}, the latest on ${+r.last.slice(5, 7)}/${+r.last.slice(8, 10)}): ${!same.length ? "the only player past his rookie season to do it more than once" : more.length ? `${more.length === 1 ? `only ${more[0].name} has` : `${more.length} players have`} done it more often (rookies aside)` : `one of ${same.length + 1} players past their rookie season to do it ${times(r.n)} (with ${same.slice(0, 3).map((x) => x.name).join(", ")}${same.length > 3 ? "…" : ""})`}` });
  }
  for (const [team, t] of Object.entries(trends.teams || {})) {
    if (!teams.has(team) || !t.streak || t.streak.n < 4 || wl.has(team)) continue;
    out.push({ team, kind: "team", text: `${team}: ${t.streak.type === "W" ? "won" : "lost"} ${t.streak.n} straight`, score: t.streak.n / 3 });
  }
  // 0.191.0 (the user, 11/29: "I like team streak beyond points"): runs in the team box (30+ assists, 15+ threes, 50%
  // shooting, 50+ rebounds; opponents under 45% or under 10 threes), and 120+ points, for tonight's teams: 3+ in a row,
  // said against the longest in the NBA this season
  const BOX_SAY = { ast30: "had 30+ assists", fg3m15: "made 15+ threes", fg50: "shot 50% or better", reb50: "grabbed 50+ rebounds", oppFg45: "held its opponent under 45% shooting", oppFg3m10: "held its opponent under 10 threes", scored120: "scored 120+" };
  const tb = trends.teamBest || {};
  for (const [team, t] of Object.entries(trends.teams || {})) {
    if (!teams.has(team)) continue;
    for (const [k, say] of Object.entries(BOX_SAY)) {
      const n = t[k] || 0; if (n < 3) continue;
      const top = tb[k], longest = top && top.n <= n, other = top && top.team !== team && top.n > n ? `; the NBA's longest this season: ${top.n}, ${((xs) => (xs.length > 2 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs.join(" and ")))([top.team, ...(top.also || [])])}` : "";   // 0.227.0: ties named; 0.370.163: "DET, BOS and SAS", not "DET and BOS and SAS"
      // 0.213.0: against the longest such runs in a season since 1976-77 (t.hist: the build's clause, history76.js teamRunClause)
      // 0.362.0 (the 12/16 home page review, finding 4: "MIL has made 15+ threes in 7 straight games: the longest such run in
      // the NBA this season" when Memphis had 7 straight in November; the team first in the list was told as alone): a tie
      // at the top is a tie for every team in it, and the others are named
      const sharing = longest ? [top.team, ...(top.also || [])].filter((x) => x !== team) : [];
      const base = `${team} has ${say} in ${n} straight games${longest ? (sharing.length ? `: tied for the longest in the NBA this season (with ${sharing.join(" and ")})` : ": the longest such run in the NBA this season") : other}`, hist = t.hist?.[k] || "";
      out.push({ team, kind: "team", key: `teamrun|${team}|${k}`, rare: !!longest && n >= 5,
        text: `${base}${hist}`, ...(hist ? { was: base } : {}),
        score: Math.round((2.9 + 0.25 * (n - 3) + (longest ? 0.5 : 0) + (hist ? 0.3 : 0)) * 100) / 100 });
    }
  }
  return out;
}

// Names compared across sources (accents, punctuation, suffixes, hyphens ignored): src/names.js (0.255.0)

function injuryLines(injuries, teams, today) {
  if (!injuries || (injuries.date && today && injuries.date !== today)) return [];
  // 0.126: who the line is about, his status and how many straight games he has already missed, for the briefing
  // (a star's absence can be a top line; one he has been out for a while is old news). No `player` field on purpose:
  // the one-line-a-player rules elsewhere do not apply to an absence.
  const missedOf = Object.fromEntries((injuries.impact || []).filter((x) => x.name).map((x) => [x.name, x.missedInARow ?? 0]));
  return (injuries.impact || []).filter((x) => teams.has(x.team)).map((x) => {
    const who = x.names || (x.name ? [x.name] : []);
    return { team: x.team, kind: "injury", text: x.text, score: x.score, who, status: x.status || (x.names ? "Out" : null), missed: who.length ? Math.min(...who.map((n) => missedOf[n] ?? 0)) : 0 };
  });
}

/**
 * 0.216.0 (the user, 12/2, of Julian Champagnie questionable with 207 straight games played, the second-longest active run:
 * "it should also be notable when a player near the top of the list is questionable … I don't really see it on the main
 * page"): a player among the IRON.top longest active runs of games played (featlive.json `ironman`, our own count through
 * last night), IRON.min games or more, who is listed questionable, doubtful or out tonight. Its own line, not a suffix on
 * another, and kept when he is out (the run ending is the story). IRON's numbers are Claude's.
 */
export const IRON = { top: 10, min: 82 };
export function ironLines(featlive, listed, teams, today) {
  if (!featlive || (featlive.today && today && featlive.today !== today)) return [];
  const L = (featlive.ironman || []).filter((x) => !x.broke), out = [];
  for (const x of L) {
    if (x.rank > IRON.top || x.n < IRON.min || !teams.has(x.team)) continue;
    const st = listed.get(`${x.team}|${nameKey(x.name)}`);
    if (!/^(?:Out|Doubtful|Questionable)$/.test(st || "")) continue;
    const n = Number(x.n).toLocaleString("en-US"), top = L.find((y) => y.rank === 1), next = L.find((y) => y.rank > x.rank);
    const place = x.rank === 1 ? `the longest active run in the NBA${next ? ` (next: ${next.name}, ${Number(next.n).toLocaleString("en-US")})` : ""}` : `the ${ordinal(x.rank)}-longest active run in the NBA (longest: ${top.name}, ${Number(top.n).toLocaleString("en-US")})`;
    out.push({ team: x.team, player: x.name, kind: "streak", key: `iron|${x.id}`, rare: true, iron: st,
      text: st === "Out" ? `${x.name} is out tonight: his ${n} straight games played, ${place}, end` : `${x.name} is ${st.toLowerCase()} tonight: he has played ${n} straight games, ${place}`,
      score: Math.round(((x.rank === 1 ? 6 : x.rank <= 3 ? 5.5 : 4.6) + (st === "Questionable" ? 0 : 0.2)) * 100) / 100 });
  }
  return out;
}

/** 0.163.0: a matchup line under its label, said once. "Playoff rematch: Playoff rematch: the Spurs beat…" (the text already
 *  opens with its label) is the text alone; "vs top-5 records · Bam Adebayo: Bam Adebayo has averaged…" (the label ends
 *  with the name the text opens with) is "vs top-5 records: Bam Adebayo has averaged…". */
export function labelled(tag, text) {
  const t = String(text || ""), g = String(tag || "");
  if (!g) return t;
  // 0.370.135 (the 12/21 to 12/26 reviews: "All-time series: All-time: the Hawks lead the Hornets 76-68")
  if (/^All-time series/.test(g) && t.startsWith("All-time: ")) return `${g}: ${t.slice(10)}`;
  if (t.toLowerCase().startsWith(`${g.toLowerCase()}:`) || t.toLowerCase().startsWith(`${g.toLowerCase()} `)) return t;
  const cut = g.lastIndexOf(" · "), name = cut > 0 ? g.slice(cut + 3) : null;
  if (name && t.startsWith(name)) return `${g.slice(0, cut)}: ${t}`;
  return `${g}: ${t}`;
}
// Tonight's matchups (records/matchup.js via docs/data/matchups.json): the series, and players against tonight's opponent.
function matchupLines(matchups, teams, today) {
  if (!matchups || (matchups.today && today && matchups.today !== today)) return [];
  const out = [];
  for (const g of matchups.games || []) {
    if (!teams.has(g.away) && !teams.has(g.home)) continue;
    // 0.206.0: 12 a game (was 6), so tonight's matchup lines reach the ranking and the ranking decides
    for (const i of (g.items || []).slice(0, 12)) { const text = labelled(i.tag, i.text), old = `${i.tag}: ${i.text}`;
      out.push({ team: i.team, player: i.player || null, kind: "matchup", game: `${g.away}@${g.home}`, text, ...(text !== old ? { was: old } : {}), ...(i.edge ? { edge: true } : {}), ...(i.l2m ? { l2m: i.l2m } : {}), ...(i.pop ? { pop: true } : {}), ...(Array.isArray(i.dates) ? { dates: i.dates } : {}), ...(i.out ? { out: i.out } : {}), ...(i.applies === false ? { applies: false } : {}), ...(i.collide && typeof i.stat === "string" ? { stat: i.stat } : {}), score: Math.min(4.2, (i.score || 1) + (i.active ? 0.3 : 0)) }); }   // 0.217.0: pop marks an obvious split (edges.js POP), scored 3.5 to 4.0 there
  }
  return out;
}

/**
 * 0.218.0 (the user's 12/2 review of the lines Claude would cut): which notes lines are not worth tonight's list.
 *   - a league rank outside the top NOTE.rank ("don't need da silva ranked 33rd in three-point percentage … aim for top 10
 *     but expand for big names"): kept to NOTE.starRank for a 0.9 name, and whenever the sentence sets one rank against
 *     another over time ("30th to start the year but 12th over the last ten"). "The 12th player to post a triple-double"
 *     is a count, not a rank, and is not touched (the notes mark a rank as type "rank").
 *   - a round number coming up ("needs 30 points for 3000 career points") unless the name or the number is big: the number
 *     has to be NOTE.big for the stat, 60% of it for a 0.6 name, 30% for a 0.9 name.
 *   - a season high or career high from a game NOTE.days or more ago, or with no date ("recorded a season-high 24 points
 *     … on Nov. 19"; "made 11 free throws, which tied his career high"), unless the sentence says more (a first, a record).
 * NOTE's numbers are Claude's. Not built: "a player who usually doesn't fit the mold of that stat"; seasons in the league.
 */
export const NOTE = { rank: 10, starRank: 20, days: 7, big: { points: 10000, rebounds: 5000, assists: 3000, "field goals": 4000, "3-pointers": 1000, threes: 1000, steals: 1000, blocks: 1000, games: 800 },
  // 0.219.0 (the user, 12/2, 7:55 PM: "Can't cut a player because it's [his] second year. Figure a way to scale player year with
  // number of stat and stat"): a round number is worth saying when it is NOTE.share of a starter's pace for his seasons in
  // the league (pace: a typical starter's season in the stat), or NOTE.big whoever he is. 1,500 points in a second season
  // passes (1,440); 3,000 in a sixth doesn't (4,320). A name lowers it as before.
  pace: { points: 1200, rebounds: 450, assists: 300, "field goals": 450, "3-pointers": 140, threes: 140, steals: 80, blocks: 60, games: 70 }, share: 0.6 };
// the stat a notes rank is about, as mold.js names it ("Check against that for not fitting the mold")
const RANK_STAT = [[/three-point (?:field goal )?(?:percentage|pct)|3-point percentage|3P%|from three|from 3-point/i, "fg3Pct"], [/field goal (?:percentage|pct)|FG%/i, "fgPct"], [/free throw (?:percentage|pct)|FT%/i, "ftPct"],
  [/three-pointers|3-pointers|threes|3-point field goals|three-point field goals made/i, "fg3m"], [/steals/i, "stl"], [/blocks|blocked shots/i, "blk"], [/rebound/i, "reb"], [/assists/i, "ast"], [/points|scoring/i, "pts"]];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// 0.220.0: the games by which a share of everyone who reached n in a stat had got there (mileQ[stat]: [[n, half, three quarters]],
// from the box scores since 1973-74), between two marks by a straight line and under the first in proportion
const MILE_STAT = { points: "pts", rebounds: "reb", assists: "ast", "3-pointers": "fg3m", threes: "fg3m", steals: "stl", blocks: "blk" };
function gamesFor(tbl, n, col) {
  if (!tbl?.length || n > tbl[tbl.length - 1][0]) return null;
  if (n <= tbl[0][0]) return (tbl[0][col] * n) / tbl[0][0];
  const i = tbl.findIndex((r) => r[0] >= n), a = tbl[i - 1], b = tbl[i];
  return a[col] + ((b[col] - a[col]) * (n - a[0])) / (b[0] - a[0]);
}
export function noteCut(f, stars = {}, today = null, who = {}, mileQ = {}) {
  const star = f.player ? stars[f.player] ?? 0 : 0, t = f.text || "";
  const rk = f.type === "rank" ? /(\d+)(?:st|nd|rd|th) in NBA/.exec(f.tag || "") : null;
  if (rk && +rk[1] > NOTE.rank) {
    const ords = new Set((t.match(/\b\d+(?:st|nd|rd|th)\b/g) || []));
    const overTime = ords.size >= 2 && /\b(?:over (?:the|his|their) last|since|to start|through the first|in (?:the|his|their) last)\b/i.test(t);
    // outside his mold: the rank is in a stat he is producing well above anything before (mold.js), so it is news to NOTE.starRank
    const after = (new RegExp(`\\b${rk[1]}(?:st|nd|rd|th)\\b(.{0,80})`).exec(t) || [])[1] || t, stat = (RANK_STAT.find(([re]) => re.test(after)) || RANK_STAT.find(([re]) => re.test(t)) || [])[1];
    const odd = !!(f.player && stat && (who[f.player] || []).slice(2).includes(stat));
    if (!overTime && !(f.player && (star >= 0.9 || odd) && +rk[1] <= NOTE.starRank)) return "rank";
  }
  const nx = /\bneeds? [\d,]+ (?:more )?([a-z0-9 -]+?) \([\d,]+\) (?:for|to reach) ([\d,]+) career/i.exec(t);
  if (nx) {
    const stat = Object.keys(NOTE.big).find((k) => nx[1].toLowerCase().includes(k)), n = +nx[2].replace(/,/g, "");
    const [years = null, games = null] = f.player ? who[f.player] || [] : [];
    // 0.220.0 (the user, 12/2, 9:55 PM: "second year player getting to 1,000 points is notable depending on when they did it … it
    // might be a games issue instead of a years in season issue"): by games. He gets there sooner than half of everyone who
    // has since 1973-74 (than three quarters of them for a 0.6 name; a 0.9 name's is always said). 1,000 points: half took 128
    // games or fewer; 3,000: 280; 1,000 assists: 335. A stat with no such table, or a player with no career games on file,
    // falls back to seasons (0.219.0).
    const lim = games != null ? gamesFor(mileQ[MILE_STAT[stat]], n, star >= 0.6 ? 2 : 1) : null;
    if (n >= (NOTE.big[stat] ?? Infinity) * (star >= 0.9 ? 0.3 : star >= 0.6 ? 0.6 : 1)) return null;
    if (lim != null) { if (star < 0.9 && games + 1 > lim) return "round number"; }
    else if (n < (years && NOTE.pace[stat] ? NOTE.pace[stat] * years * NOTE.share : Infinity) * (star >= 0.9 ? 0.3 : star >= 0.6 ? 0.6 : 1)) return "round number";
  }
  if (/\b(?:season|career)[- ](?:high|best)\b/i.test(t) && !/\b(?:first|only|record|history|youngest|oldest|fastest|since \d{4}|consecutive|straight)\b/i.test(t) && today) {
    const d = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b/.exec(t) || null, num = /\((\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\)/.exec(t);
    const mo = d ? MONTHS[d[1].toLowerCase()] : num ? +num[1] : null, day = d ? +d[2] : num ? +num[2] : null;
    const y = +today.slice(0, 4), when = mo ? `${mo > +today.slice(5, 7) + 1 ? y - 1 : y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}` : f.firstSeen || null;
    if (when && (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${when}T12:00:00Z`)) / 864e5 >= NOTE.days) return "old high";
  }
  return null;
}
function historyLines(facts, teams, today, stars = {}, who = {}, mileQ = {}, fg = null) {
  if (!facts || (facts.today && today && facts.today !== today)) return [];
  const out = [];
  for (const [team, list] of Object.entries(facts.teams || {})) {
    if (!teams.has(team)) continue;
    // Readable on its own: names a player, or names the team / says "team" / "franchise".
    for (const f of list) {
      if (!f.player && !/\b(?:team|franchise|club)\b/i.test(f.text) && !new RegExp(`\\b${team}\\b`).test(f.text) && /^(?:He|His|She|They|It|With|Became|Recorded|Notched|Has|Is)\b/.test(f.text)) continue;
      // A line that doesn't name its player ("He can become…", "Logged his 39th…") carries the name in front.
      const last = f.player ? f.player.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop() : null;
      // 0.370.127 (the user, 12/26, of "CHI notes: … Jones has also tallied 12 consecutive games …": "the Jones Bulls note doesn't
      // tell me which Jones"): he is named in front unless the sentence itself has his whole name (it was: unless it has his surname)
      const bare = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""), whole = f.player ? bare(f.player).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "") : null;
      const who = last && !bare(f.text).includes(whole) ? ` — ${f.player}:` : ":";
      const whoWas = last && !bare(f.text).includes(last) ? ` — ${f.player}:` : ":";   // the wording until 0.370.127, so a line renamed today keeps its first day (`was`, 0.160.0)
      if (f.hook?.stale) continue; // a club the box scores say he has left since the notes were written
      if (noteCut(f, stars, today, who, mileQ)) continue;   // 0.218.0 to 0.220.0
      // 0.203.0: a long line loses a parenthetical aside before it is cut ("…in clutch situations (score margin within five
      // five-or-fewer minutes left)." read "…in clutch…" with the point gone).
      const lean = f.text.length > 240 ? f.text.replace(/\s*\([^()]{20,}\)(?=[.;]?\s*$)/, "") : f.text;
      const body = cutNotes(lean);
      // The tag up front ("1 of 2 this season"), the hook behind ("Stays in it with 18+ points tonight").
      const tag = f.tag && f.tag !== "Notes" ? `${f.tag} · ` : "";
      // 0.125: a streak the box scores say is over ("Streak over") is history, not tonight's storyline: it keeps its place
      // in the notes list and ranks 1.5 lower here (it was #1 in the briefing on 11/19). firstSeen is the notes' own first
      // day for the sentence, so a new tag or check in front of an old sentence does not make it "new today".
      const ended = f.tag === "Streak over";
      const no1 = ended ? null : topOfList(f, team, fg);   // 0.350.0: a countdown to No. 1 on a franchise or league list
      out.push({ team, player: f.player, kind: "history", text: `${team} notes${who} ${tag}${body}${f.hook?.text ? ` → ${f.hook.text}` : ""}`, ...(whoWas !== who || f.printed ? { was: `${team} notes${whoWas} ${tag}${f.printed && body === f.text ? f.printed : body}${f.hook?.text ? ` → ${f.hook.text}` : ""}` } : {}), score: squash(f.score) - (ended ? 1.5 : 0) - (/^Career mark/.test(f.tag || "") ? 0.5 : 0) + (no1?.bump || 0), ...(no1 ? { no1: no1.scope } : {}), ...(f.reach ? { reach: f.reach } : {}), isNew: f.isNew, ...(ended ? { ended: true } : {}), ...(f.firstSeen ? { firstSeen: f.firstSeen } : {}), ...(f.aged ? { agedDays: f.aged.age } : {}) });   // 0.370.13: agedDays, a dated happening already losing rank for its age
    }
  }
  return out;
}

const surname = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop().toLowerCase();

// 0.157.0 (the user, 11/25: "no need to include the accolades in the text. it takes up space"): a record line no longer
// carries the player's headline award ("Brunson (Finals MVP): 28 points from…" is "Brunson: 28 points from…").
// 0.160.0 (the user, 11/25: "Unless you can choose the right first name every time, go with what is provided"): a record
// line gives the full name, as every other line does. The name is the record's own (`who`, the same record its last
// name comes from), so it is never a guess; an item with no full name on file keeps its text. On 11/25 "Mitchell:" could
// be Donovan or Davion, "George:" Paul or Keyonte, "Brown:" Jaylen or the Knicks' coach. `was` is the old wording, so the
// build doesn't take a renamed line for a new one (scripts/situations.js).
export const fullNamed = (i) => (i.last && i.who && i.who !== i.last && String(i.text).startsWith(`${i.last}:`) ? `${i.who}${i.text.slice(i.last.length)}` : i.text);
// 0.370.94: a record item's numbers, for its card's words (cardtext.js)
const chaseFacts = (i) => ({ need: i.need, now: i.now, label: i.label, stat: i.stat, target: i.target, ...(i.passing ? { name: i.passing.name, mark: i.passing.value } : {}) });
function recordLines(records, teams, today, milestones, seasonGames = null, fg = null) {
  if (!records || (records.today && today && records.today !== today)) return [];
  const out = [];
  for (const i of records.items || []) {
    if (!i.tonight || !teams.has(i.team) || i.minor) continue;   // 0.64: a place not worth saying
    if (i.kind === "pass" || i.kind === "round" || i.kind === "franchise" || i.kind === "cup") {
      const p = i.pTonight || 0;
      if (p < 0.25) continue;
      // The notes' own version of the same milestone wins (same player and stat, same mark or same name passed).
      const dup = milestones.some((m) => m.team === i.team && m.stat === i.stat && nameKey(m.player) === nameKey(i.who)
        && (m.target === i.target || m.target === i.target - 1 || (m.passing && i.passing && i.passing.name.split(" and ").some((n) => surname(n) === surname(m.passing)))));
      if (dup) continue;
      const said = fullNamed(i);
      // 0.170.0: the man being passed plays tonight too, so the gap can move ("Dončić: 2 3-pointers from passing Damian
      // Lillard (67) for the NBA Cup record", with Lillard at Golden State the same night). The chance already counts his
      // game (src/records/guide.js rivals); the line now says he plays.
      const also = (i.rivals || []).filter((r) => r.tonight).map((r) => String(r.name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop());
      const plays = also.length ? `; ${also.join(" and ")} ${also.length > 1 ? "play" : "plays"} tonight too` : "";
      // 0.336.0: his average this season in place of the chance; `was` is the wording with it, so the line isn't new today
      // 0.350.0: passing No. 1 on a franchise list in fewer games than the holder needed rises by it (NO1.games); the place
      // itself is already in the score (src/records/guide.js: No. 1 scores 4, a lower place 2.5)
      const quick = i.kind === "franchise" && i.rank === 1 ? fewerGames(fg, i.team, i.who, i.passing?.name) : null;
      out.push({ team: i.team, player: i.who, kind: "record", text: `${said}${seasonSay(i.stat, seasonGames?.[i.id])}${plays}`, was: `${said} (${pct(p)} tonight${plays})`, score: i.score + p + (quick?.bump || 0), passing: i.passing?.name || null, chase: chaseFacts(i), ...(i.siteOnly ? { siteOnly: true } : {}) });
    } else if (i.need === 1) {
      const reword = (t) => (i.kind === "coach" ? (i.stat === "games" ? t.replace(/: 1 game from passing/, ": coaches tonight to pass") : t.replace(/: 1 win from passing/, ": a win tonight passes")) : t);
      const text = reword(fullNamed(i)), was = reword(i.text);
      out.push({ team: i.team, kind: "record", text, ...(was !== text ? { was } : {}), score: i.score, chase: chaseFacts(i) });
    }
  }
  return out;
}

// 0.142: career feat boards (docs/data/featlive.json `pre`): what a player's next 30-10-5 game (and the like) would do on
// the all-time list. Only lines where the next one passes or ties a name, or adds to a record he holds.
function featLines(featlive, teams, today) {
  if (!featlive || (featlive.today && today && featlive.today !== today)) return [];
  return (featlive.pre || []).filter((p) => teams.has(p.team)).map((p) => ({ team: p.team, player: p.name, kind: "feat", text: p.line, score: p.score }));
}

function contextLines(records, teams, today, stars = null) {
  if (!records || !Array.isArray(records.context) || (records.today && today && records.today !== today)) return [];
  // Regulars only (24+ minutes a game last season), points / rebounds / assists; a swing from last season first.
  return records.context.filter((c) => teams.has(c.team) && c.games >= 8 && (c.lastMin ?? 0) >= 24 && ["pts", "reb", "ast"].includes(c.stat)
    && (c.kind === "change" || (c.since === null && c.last >= ({ pts: 15, reb: 7, ast: 5 })[c.stat])))
    .map((c) => ({ team: c.team, player: c.name, kind: "context", text: c.text, score: Math.min(1.7, 0.8 + c.score / 5 + (c.kind === "change" ? 0.2 : 0) + (c.stat === "pts" ? 0.1 : 0)) }))
    // 0.71: shooting career highs (or lows) in three or more of FG%, 3P%, 2P%, FT% (Camara, 11/15).
    .concat(records.context.filter((c) => teams.has(c.team) && c.stat === "pct" && c.games >= 8 && (c.lastMin ?? 0) >= 20)
      .map((c) => ({ team: c.team, player: c.name, kind: "context", text: c.text, score: 1.6 })))
    // A franchise single-season record on pace (src/records/franchiseSeason.js): only the record itself. 0.208.5: the ones that
    // reach the ranked list (recordPace) go there instead of here.
    .concat((records.seasonPace || []).filter((x) => x.place === 1 && teams.has(x.team) && !(records.seasonPace || []).some((y) => y.team === x.team && y.who === x.who && y.stat === x.stat && recordPace(y, stars, today)))
      .map((x) => ({ team: x.team, player: x.who, kind: "context", text: fullNamed(x), was: x.text, score: Math.min(1.9, x.score - 0.2 + (["pts", "reb", "ast"].includes(x.stat) ? 0.1 : 0)) })));
}
/**
 * 0.208.5 (the user, 12/1: "for names like doncic and kobe, those are superstars and it makes sense to know about that. in most
 * cases, I'd say wait until the end of the year. most pace stuff should wait until close to end of season unless it's a big
 * name or the pace is significantly better than the previous mark"): a franchise single-season record on pace (place 1)
 * becomes a ranked line (kind recpace) when the player is a big name (prominence PACE.star or more), when his pace beats the
 * mark by PACE.margin or more (per game, or the season total he is on pace for), or from TITLE's late date (March 1) on.
 * The rest stay context lines in their game's card. One line a player and stat: the larger margin.
 */
export const PACE = { star: 0.9, margin: 1.1 };
const paceMargin = (x) => { const v = x.kind === "total" ? x.pace : x.avg, r = x.record?.value; return v > 0 && r > 0 ? v / r : null; };
const lateSeason = (today) => { const y = +String(today || "").slice(0, 4), m = +String(today || "").slice(5, 7); return !!today && today >= `${m >= 8 ? y + 1 : y}-${String(TITLE.lateMonth).padStart(2, "0")}-${String(TITLE.lateDay).padStart(2, "0")}`; };
function recordPace(x, stars, today) {
  if (x.place !== 1) return false;
  const m = paceMargin(x);
  return lateSeason(today) || (stars?.[x.who] ?? 0) >= PACE.star || (m != null && m >= PACE.margin);
}
function recordPaceLines(records, teams, stars, today) {
  if (!records || !Array.isArray(records.seasonPace) || (records.today && today && records.today !== today)) return [];
  const best = new Map();
  for (const x of records.seasonPace) {
    if (!teams.has(x.team) || !recordPace(x, stars, today)) continue;
    const k = `${x.team}|${x.who}|${x.stat}`, m = paceMargin(x) ?? 1;
    if (!best.has(k) || m > best.get(k).m) best.set(k, { x, m });
  }
  return [...best.values()].map(({ x, m }) => ({ team: x.team, player: x.who, kind: "recpace", key: `recpace|${x.team}|${x.who}|${x.stat}`, rare: true, text: fullNamed(x), was: x.text,
    score: Math.round((3.4 + Math.min(0.6, Math.max(0, m - 1) * 2) + (["pts", "reb", "ast"].includes(x.stat) ? 0.2 : 0) + (lateSeason(today) ? 0.3 : 0)) * 100) / 100 }));
}

/**
 * The injury report as a lookup: (team, player name) -> "Out" / "Doubtful" / "Questionable" / … or undefined.
 * Only a report for tonight's date counts.
 */
/**
 * 0.333.4 (the 12/14/26 review, finding 10): `carried` is who a team with no report in yet listed Out for each of its last
 * two games and who played in neither (src/injuries/history.js carriedOut). He is Out here until the report is in; a row
 * of the report itself always wins.
 */
// 0.370.163 (the 12/30 home page review, finding 1: Anthony Davis, moved to GSW by ESPN's roster and listed Out "Not With Team"
// under WAS, had his own splits in HOU @ GSW's card unmarked, and Draymond Green the same in WAS @ TOR's): a player missing under
// the line's team is looked up by his name across the whole report, when that name is listed once
class Listed extends Map {
  get(k) {
    const v = super.get(k);
    if (v !== undefined || !this.byName) return v;
    const n = String(k).slice(String(k).indexOf("|") + 1);
    return this.byName.get(n) ?? undefined;
  }
}
export function listedMap(injuries, today) {
  const listed = new Listed();
  if (!injuries || !(!injuries.date || !today || injuries.date === today)) return listed;
  for (const p of injuries.players || []) listed.set(`${p.team}|${nameKey(p.name)}`, p.status);
  listed.byName = new Map();
  for (const p of injuries.players || []) { const n = nameKey(p.name); if (!n) continue; listed.byName.set(n, listed.byName.has(n) ? null : p.status); }
  const notIn = new Set((injuries.players || []).filter((p) => /not yet submitted/i.test(p.status || "")).map((p) => p.team));
  for (const c of injuries.carried || []) { const k = `${c.team}|${nameKey(c.name)}`; if (notIn.has(c.team) && !listed.has(k)) listed.set(k, "Out"); }
  return listed;
}
export function injuryStatus(injuries, today) {
  const listed = listedMap(injuries, today);
  return (team, player) => (player ? listed.get(`${team}|${nameKey(player)}`) : undefined);
}

/**
 * Prep stats (0.66, src/anticipate/prep.js → docs/data/prep.json): season vs career, spans (since a teammate went
 * out, over a winning streak), player streak watch, vs tonight's opponent, through N games.
 */
// 0.70 (src/anticipate/seasonlong.js): trade and starter/bench splits, lineups, record turns and "since Christmas",
// who has beaten the best teams, month ratings and totals, rookies.
const PREP_KINDS = new Set(["broken", "luck", "paradox", "scarce", "defpos", "season", "span", "pstreak", "vsopp", "pace", "trade", "role", "lineup", "turn", "brothers", "beaten", "month", "monthp", "rookie", "defense", "cup", "era", "qtr", "clinch", "find", "shift", "split", "sit", "team", "checkpoint", "board", "venue", "tv", "recpace", "milestone"]);   // 0.213.1: "recpace", "milestone" (src/records/history76.js: a season on pace against every season; a round number within reach)
//   // 0.206.0: "board", "venue" (src/situations/boards.js). 0.189.0: "team": the Team situations page's unusual records
export function prepStoryLines(prep, teams, games, today) {
  if (!prep || !Array.isArray(prep.lines) || (prep.today && today && prep.today !== today)) return [];
  const opp = new Map();
  for (const g of games) { opp.set(g.away, g.home); opp.set(g.home, g.away); }
  return prep.lines.filter((l) => PREP_KINDS.has(l.kind) && teams.has(l.team) && (l.kind !== "vsopp" || opp.get(l.team) === l.opp))
    .map((l) => ({ team: l.team, player: l.player, kind: l.kind, text: l.text, score: l.score, key: l.key, rare: !!l.rare, ...(l.zero ? { zero: l.zero } : {}), ...(l.needs ? { needs: l.needs } : {}), ...(l.standing ? { standing: true } : {}), ...(l.every ? { every: l.every } : {}), ...(l.was ? { was: l.was } : {}),
      // 0.263.0: what the ranking's two new parts read (briefing.js): the line's condition is met by tonight's game (a
      // situational split says which side tonight is on: `tonight`), and where its mark sits among the league's
      ...(l.applies === true || (l.kind === "sit" && typeof l.tonight === "string") ? { applies: true } : l.applies === false ? { applies: false } : {}), ...(l.out ? { out: l.out } : {}),
      ...(l.kind === "vsopp" && l.opp ? { opp: l.opp } : {}), ...(l.near ? { near: l.near } : {}),   // 0.370.133: two checkpoints of one team a few days apart (overlaps.js rule R)
      ...(l.mate ? { mate: l.mate } : {}),   // 0.298.0: the teammate a "without" split is about, for tonight's injury report
      ...(l.listOnly ? { listOnly: true } : {}),   // 0.316.0: on the ranked list only, never in a game's card (tonightStorylines)
      ...(typeof l.stat === "string" ? { stat: l.stat } : {}) }));   // 0.264.0: the stat it is about, where the detector names one   // 0.208.6: was, so a reworded line keeps its first-seen date
}
/**
 * 0.208.6 (the user's 12/1 review of the home page): one fact, said once, across detectors.
 *   - a title race (kind title) and the finder's "X leads the NBA in Y … he has never led" for the same player and stat
 *     ("Josh Giddey leads the NBA in assists (9.2 assists a game): he has never led…" beside "Josh Giddey is 1st in
 *     assists…: it would be his first assists title"): the title line stays
 *   - "has <a double-double> in N of his last M games vs. X" beside "has <a double-double> in K straight games against the
 *     X" for the same player (Joel Embiid's 10 of 11 and 8 straight against Memphis): the straight run stays
 *   - "Last meeting: P had …  on M/D" when another line about P already gives that game ("Jalen Brunson has scored 30+
 *     against CHI both times this season (38 on 10/28, 33 on 11/4)" beside "Last meeting: Jalen Brunson had 33 points … on
 *     11/4"): the other line stays
 */
/**
 * 0.216.0 (the user, 12/2, asked whether a pace that is both a franchise record and a top season since 1973-74 should be
 * one line or two: "can merge both if impressive"): the all-seasons line (history76.js, key seasonpace|id|stat|tot or avg)
 * takes on the franchise line's claim (recordPaceLines, key recpace|TEAM|player|stat) when both are about the same player,
 * stat and measure (a total with a total, a per-game average with an average), and the franchise line goes.
 */
export function mergePace(lines) {
  const gone = new Set(), out = [];
  for (const l of lines) {
    const m = /^seasonpace\|[^|]+\|(\w+)\|(tot|avg)$/.exec(l.key || "");
    if (!m || !l.player) { out.push(l); continue; }
    const f = lines.find((x) => x !== l && !gone.has(x) && x.key === `recpace|${x.team}|${l.player}|${m[1]}` && (m[2] === "tot") === /: on pace for /.test(x.text));
    const tail = f ? /(?:which|that) would be (the (?:most|best|highest|fewest|lowest)\b.*)$/.exec(f.text) : null;
    if (!tail) { out.push(l); continue; }
    gone.add(f);
    out.push({ ...l, text: `${l.text}, and ${tail[1]}`, score: Math.round((Math.max(l.score || 0, f.score || 0) + 0.2) * 100) / 100, rare: true, merged: f.key });
  }
  return out.filter((l) => !gone.has(l));
}
/**
 * 0.227.0 (the 12/3 review; the user, 12/2: "once is good for a note if it's duplicative in more than one spot, but
 * understand some notes may have partial notes outside of the duplicative note, and we don't want to lose what could be
 * impactful information"; and 12/3: "be careful when trying to overdo merges that you aren't losing the essence of each
 * note… will we be able to search by player and receive the same information"). Only lines that make the SAME claim are
 * merged; the kept line takes the other's extra part, and keeps its team and player, so a search finds it the same way.
 * Lines that share a number over the same games but are about different things (a team's record since a teammate went
 * out, and who scores more without him) are not touched.
 *   1. a team's streak and a turn line whose "since" part is that same unbroken run ("CLE has lost 4 straight…" and "CLE
 *      went 9-8 in its first 17 games; 0-4 since (11/23 on). Since then: 28th in net rating…"): the streak line, with the
 *      record before and the ranks;
 *   2. a notes line and a finder line with the same distinctive number about the same player or team (Clingan's nine games
 *      of 3+ blocks; Giddey's 178 assists; Chicago's 30.1 4th-quarter points): the notes line, with the finder's angle after
 *      an arrow, as a hook is;
 *   3. two notes lines of one team with the same tag and the same decimal number (CLE's 117.0 PPG, twice): the longer;
 *   4. our home (road) run and a notes line about the same run ("won 7 straight at home" / "won seven-straight at home"):
 *      the notes line, with ours ("their longest since …") after an arrow;
 *   5. a series streak and "a win tonight would be the Nth straight" for the same team: one line; and a series streak with
 *      "W-L in the last M meetings" of the same team: one line;
 *   6. a span line ("12-3 in their last 15 games (since 10/30)") within 3 days of a turn line's start for the same team:
 *      the turn line (it has the ranks).
 */
/**
 * The count a found line or a season line is about: "has 10 games with 10+ assists in 21 games this season", "has 6
 * 40-point games this season", "has the most blocks in the NBA this season (80)" -> { n, what }, else null.
 * 0.297.0 (ruling 5; the user, 12/8, of Davion Mitchell's "10 games with 10+ assists" told against last season at #25 and
 * against 27 teams at #258: "if the core stats match, then it makes sense to merge"): a count of "games with N+ <stat>" is
 * read too. It wasn't (one or two words only), so that pair stayed two lines.
 */
export function countOfLine(l) {
  const t = l.text; let m = /\bhas (\d[\d,]*) (games with \d+\+ [\w-]+(?: [\w-]+)?|[\w+-]+(?: [\w+-]+)?) (?:in \d+ games )?this season\b/.exec(t);
  if (m) return { n: m[1].replace(/,/g, ""), what: m[2].replace(/ games$/, "") };
  m = /\bhas the (?:\d+(?:st|nd|rd|th) )?most ([\w+-]+(?: [\w+-]+)?) in the NBA this season \((\d[\d,]*)\)/.exec(t); return m ? { n: m[2].replace(/,/g, ""), what: m[1] } : null;
}
const NUMWORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const digits = (t) => String(t || "").replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b(?=[- ](?:straight|games?|consecutive))/gi, (w) => String(NUMWORD[w.toLowerCase()]));
const STATW = /\b(point|rebound|assist|block|steal|three|3-pointer|turnover|minute)s?\b/gi;
// 0.342.0: a notes sentence with its dates taken out ("On Dec. 13 vs" / "on 12/13/25" / "December 13, 2025"), so a day is never read as a count
const DATE_RE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? \d{1,2}(?:st|nd|rd|th)?(?:, \d{4})?\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g;
const undated = (t) => digits(t).replace(DATE_RE, " ");
const statsIn = (t) => new Set([...String(t || "").toLowerCase().matchAll(STATW)].map((m) => m[1].replace("3-pointer", "three")));
export function mergeSameClaims(lines) {
  const out = lines.slice(), gone = new Set(), at = new Map(lines.map((l, i) => [l, i]));
  const folded = new Set();
  const fold = (keep, extra, from = null) => {
    const i = at.get(keep); if (i == null) return; const k = out[i], x = extra.replace(/^\s*[;,:]\s*/, "").replace(/\.?$/, "");
    const text = folded.has(i) ? `${k.text.replace(/\.?\s*$/, "")}; ${x}.` : `${k.text.replace(/\.?\s*$/, "")} → ${x.replace(/^./, (c) => c.toUpperCase())}.`;
    folded.add(i);
    // `absorbed`: the merged line's own words, so the league-wide list (briefing.js withoutTonights) doesn't bring it back
    out[i] = { ...k, text, was: k.was || lines[i].text, ...(from ? { absorbed: [...(k.absorbed || []), from.text] } : {}) };
  };
  // 1. a team streak and a turn line over the same unbroken run
  for (const tl of lines.filter((l) => l.kind === "turn" && /^turn\|/.test(l.key || ""))) {
    const m = /^(\w{2,3}) went (\d+-\d+) in its first (\d+) games; (\d+)-(\d+) since \((\d+\/\d+) on\)\.?(?: Since then: (.*))?$/.exec(tl.text);
    if (!m || (+m[4] && +m[5])) continue;
    const n = +m[4] + +m[5], word = +m[4] ? "won" : "lost";
    const st = lines.find((l) => l.kind === "team" && l.team === tl.team && new RegExp(`^${tl.team} has ${word} ${n} straight\\b`).test(l.text));
    if (!st) continue;
    fold(st, `${m[2]} before the run${m[7] ? `; since ${m[6]}: ${m[7]}` : ""}`, tl);
    gone.add(tl);
  }
  // 2. a notes line and a finder line with the same distinctive number
  const notes = lines.filter((l) => l.kind === "history");
  for (const f of lines.filter((l) => l.kind === "find" && !gone.has(l))) {
    const t = f.text, nums = [...t.matchAll(/(?<![\d.,])(\d{1,3}\.\d)(?![\d])|\((\d{2,4})\)|\bhas (\d{1,2}) games with\b/g)].map((x) => x[1] || x[2] || x[3]);
    if (!nums.length) continue;
    const st = statsIn(t);
    // 0.342.0 (the 12/15 site check: the Spurs' "On Dec. 13 vs, the Clippers, Victor Wembanyama recorded 46 points … 3 blocks"
    // took "→ 13 games with 3+ blocks this season" from the finder, its 13 matched by the date). THE RULE: a number in a date
    // ("Dec. 13", "12/13") is not the finder's number; and a finder's count of games ("has 13 games with 3+ blocks") is the
    // notes' number only when the notes count games or times with it ("13 games", "13 times", "nine such games").
    const count = (/\bhas (\d{1,2}) games with\b/.exec(t) || [])[1];
    const has = (h, v) => new RegExp(`(?<![\\d.,])${v.replace(".", "\\.")}(?![\\d.])`).test(undated(h.text));
    const counts = (h, v) => new RegExp(`(?<![\\d.,])${v}\\+? (?:[\\w+-]+ ){0,3}?(?:games|times|contests|outings|nights|occasions)\\b`, "i").test(undated(h.text));
    const n = notes.find((h) => !gone.has(h) && h.team === f.team && (f.player ? h.player === f.player : !h.player) && nums.some((v) => has(h, v) && (v !== count || counts(h, v))) && [...st].some((w) => statsIn(h.text).has(w)));
    if (!n) continue;
    // the finder's own angle: after its number's parenthesis, or after its first colon
    const tail = (/\bhas (\d{1,2} games with .+)$/.exec(t) || /\)\.?\s+(He .+)$/.exec(t) || /\)(?: points a game\))?,\s+(.+)$/.exec(t) || /\) and (.+)$/.exec(t) || /:\s+(.+)$/.exec(t) || [])[1];
    if (!tail) continue;
    fold(n, tail, f);
    gone.add(f);
  }
  // 3. two notes lines of one team, same tag, same decimal number
  for (const a of notes) for (const b of notes) {
    if (a === b || gone.has(a) || gone.has(b) || a.team !== b.team || a.player !== b.player) continue;
    const tagOf = (l) => (/^\w{2,3} notes(?: — [^:]+)?: ([^·]+) · /.exec(l.text) || [])[1];
    const dec = (l) => new Set([...l.text.matchAll(/(?<![\d.])(\d{1,3}\.\d)(?!\d)/g)].map((x) => x[1]));
    const da = dec(a), db = dec(b);
    if (!tagOf(a) || tagOf(a) !== tagOf(b) || !da.size || ![...da].some((x) => db.has(x))) continue;
    gone.add(a.text.length >= b.text.length ? b : a);
  }
  // 4. our home/road run and the notes' telling of it
  for (const v of lines.filter((l) => l.kind === "venue" && !gone.has(l))) {
    const m = /\b(won|lost) (\d+) straight (at home|on the road)\b(?:\s*\([^)]*\))?,?\s*(.*)$/.exec(v.text);
    if (!m) continue;
    const n = notes.find((h) => !gone.has(h) && h.team === v.team && new RegExp(`\\b(?:${m[1]}|winning|losing)?\\s*(?:their |its )?(?:next )?${m[2]}[- ](?:straight|consecutive)(?: games)? ${m[3]}\\b`, "i").test(digits(h.text)));
    if (!n) continue;
    if (m[4]) fold(n, `${m[2]} straight ${m[3]}: ${m[4]}`, v);
    gone.add(v);
  }
  // 5. series lines of one team
  for (const s of lines.filter((l) => l.kind === "matchup" && /^Series streak · \d+:/.test(l.text) && !gone.has(l))) {
    const rec = lines.find((l) => l !== s && !gone.has(l) && l.kind === "matchup" && l.team === s.team && /^Series record: A win tonight would be/.test(l.text));
    if (rec) { fold(s, rec.text.replace(/^Series record: /, ""), rec); gone.add(rec); }
    const n = +/^Series streak · (\d+)/.exec(s.text)[1], won = / have won \d+ straight /.test(s.text);
    const last = lines.find((l) => l !== s && !gone.has(l) && l.kind === "matchup" && l.team === s.team && /^Last (\d+) · \d+-\d+:/.test(l.text));
    const lm = last && /^Last (\d+) · (\d+)-(\d+): .*?\(since ([\d/]+)\)/.exec(last.text);
    if (lm && won && n <= +lm[1]) { fold(s, `${lm[2]}-${lm[3]} in the last ${lm[1]} meetings (since ${lm[4]})`, last); gone.add(last); }
  }
  // 6. a span line next to a turn line of the same team
  const dayOf = (md, ref) => { const [mo, d] = md.split("/").map(Number); const y = +String(ref || "2026").slice(0, 4); return Date.UTC(mo >= 8 ? y : y + 1, mo - 1, d); };
  for (const sp of lines.filter((l) => l.kind === "span" && /^window\|/.test(l.key || "") && !gone.has(l))) {
    const a = /\(since (\d{1,2}\/\d{1,2})\)/.exec(sp.text);
    // 0.370.118: the turn line's LATEST stretch is the one compared. In "NYK is 3-9 since 11/27; it went 10-2 in the 12 games
    // before that (11/2 on)" the date in "(… on)" is the stretch before, so the span "3-9 in their last 12 games (since
    // 11/27)" stood beside the turn line that says the same. And a turn that began inside the span tells the span's games
    // more exactly ("5-2 since 12/10" inside "8-12 in their last 20"), so the span gives way to it too.
    const turnStart = (t) => (/\bis \d+-\d+ since (\d{1,2}\/\d{1,2})/.exec(t) || /\((\d{1,2}\/\d{1,2}) on\)/.exec(t))?.[1];
    const tl = a && lines.find((l) => l.kind === "turn" && /^turn\|/.test(l.key || "") && l.team === sp.team && !gone.has(l) && turnStart(l.text));
    const b = tl && turnStart(tl.text);
    if (b && dayOf(b) >= dayOf(a[1]) - 3 * 864e5) gone.add(sp);
  }
  // ---- 0.238.0 (the 12/4 review; the user: "fix them all"): more of the same claim said twice ----
  const WN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
  const SW = "points|rebounds|assists|steals|blocks|threes|3-pointers|three-pointers|turnovers";
  const toks = (t) => [...String(t).matchAll(new RegExp(`\\b(\\d{1,3}|${Object.keys(WN).join("|")}) (?:[\\w-]+ )?(${SW})\\b`, "gi"))]
    .map((m) => ({ k: `${WN[m[1].toLowerCase()] ?? +m[1]} ${m[2].toLowerCase().replace(/^three-pointers$|^3-pointers$/, "threes")}`, say: m[0] }));
  const MONS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const days = (t) => new Set([...String(t).matchAll(/(?<!since )\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b|(?<!since )(?<![\d/])\b(\d{1,2})\/(\d{1,2})\b(?!\/)/g)]
    .map((m) => (m[1] ? `${MONS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1}/${+m[2]}` : `${+m[3]}/${+m[4]}`)));
  const body = (t) => String(t).replace(/^\w{2,3} notes(?: — [^:]+)?: (?:[^·]+ · )?/, "").replace(/\s*\((?:score margin|clutch time)[^)]*\)/gi, "");
  // 7. two notes lines of one team about one player's same dated game, sharing two or more of its numbers (the 76ers' two
  //    tellings of Tacko Fall's 12/2): the longer, with what only the other had ("three blocks")
  for (const a of notes) for (const b of notes) {
    if (a === b || gone.has(a) || gone.has(b) || a.team !== b.team || !a.player || a.player !== b.player) continue;
    const da = days(a.text), db = days(b.text);
    if (!da.size || ![...da].some((d) => db.has(d))) continue;
    const ta = toks(a.text), tb = toks(b.text), kb = new Set(tb.map((x) => x.k));
    if (ta.filter((x) => kb.has(x.k)).length < 2) continue;
    const [keep, drop] = a.text.length >= b.text.length ? [a, b] : [b, a];
    const have = new Set(toks(keep.text).map((x) => x.k)), extra = toks(drop.text).filter((x) => !have.has(x.k)).map((x) => x.say);
    if (extra.length) fold(keep, `also ${extra.join(", ")}`, drop);
    gone.add(drop);
  }
  // 8. a team's record in close games said in its luck line's brackets and in a line of its own (PHI's 5-0 in games decided
  //    by 5 or fewer, twice): the luck line, with the other's angle ("one of 2 teams unbeaten …")
  for (const sc of lines.filter((l) => l.kind === "scarce" && !gone.has(l))) {
    const m = /^(\w{2,3}) is (\d+-\d+) (in [^:]+): (.+)$/.exec(sc.text);
    const lk = m && lines.find((l) => l.kind === "luck" && l.team === sc.team && !gone.has(l) && l.text.includes(`(${m[2]} ${m[3]})`));
    if (!lk) continue;
    fold(lk, m[4], sc);
    gone.add(sc);
  }
  // 9. a clutch split and the notes' clutch line over the same shots (Flagg's 15-19 in his 8 clutch games, and the notes'
  //    "third in the league in clutch points … 15-of-19"): the split (it compares with last season), with the notes' words
  for (const sp of lines.filter((l) => l.kind === "split" && /^split\|[^|]+\|clutch\|/.test(l.key || "") && l.player && !gone.has(l))) {
    const f = /\b(\d{1,3})-(\d{1,3}) FG\b/.exec(sp.text);
    const n = f && notes.find((h) => !gone.has(h) && h.player === sp.player && /\bclutch\b/i.test(h.text) && new RegExp(`\\b${f[1]}-(?:of-)?${f[2]}\\b`).test(h.text));
    if (!n) continue;
    fold(sp, `${n.team} notes: ${body(n.text)}`, n);
    gone.add(n);
  }
  // 10. "Last meeting" beside a notes line about that game, its date written out ("Nov. 4 vs. DAL"): the notes line, with
  //     the last meeting's line
  for (const lm of lines.filter((l) => l.kind === "matchup" && l.player && /^Last meeting: /.test(l.text) && !gone.has(l))) {
    const m = /^Last meeting: .*? had (.+) against the .+ on (\d{1,2}\/\d{1,2}) \((won|lost)\)\.?$/.exec(lm.text);
    const n = m && notes.find((h) => !gone.has(h) && h.player === lm.player && days(h.text).has(m[2].replace(/^0/, "")));
    if (!n) continue;
    fold(n, `last meeting: ${m[1]} (${m[3]})`, lm);
    gone.add(lm);
  }
  // 11. one player's same count in two found lines ("has 6 40-point games this season: more than 28 of the other 29
  //     teams…" and "…already more than in all of last season"; "has 80 blocks this season…: more than 3 whole teams" and
  //     "has the most blocks in the NBA this season (80). He ranks 48th in minutes played"): the stronger, with the other's angle
  const countOf = countOfLine;
  const angle = (t) => (/\)\.\s+(He .+)$/.exec(t) || /:\s+(.+)$/.exec(t) || [])[1];
  const counted = lines.filter((l) => (l.kind === "find" || l.kind === "season") && l.player && !gone.has(l)).map((l) => ({ l, c: countOf(l) })).filter((x) => x.c);
  for (const x of counted) {
    if (gone.has(x.l)) continue;
    const twins = counted.filter((y) => y !== x && !gone.has(y.l) && y.l.player === x.l.player && y.c.n === x.c.n && y.c.what === x.c.what);
    if (!twins.length) continue;
    const all = [x, ...twins].sort((p, q) => (q.l.score || 0) - (p.l.score || 0)), keep = all[0];
    for (const y of all.slice(1)) { const a = angle(y.l.text); if (a) fold(keep.l, a, y.l); gone.add(y.l); }
  }
  // 12. a player's "teams have won N straight against X with him playing" over games all inside his team's series streak
  //     (the user, 12/4: "they are only the same if the player was on the team for those games"; the dates say so: a team
  //     plays one game a day): folded into the series line, every name kept
  for (const s of lines.filter((l) => l.kind === "matchup" && /^Series streak · \d+:/.test(l.text) && Array.isArray(l.dates) && !gone.has(l))) {
    const won = / have won \d+ straight /.test(s.text);
    const with_ = lines.filter((l) => l.kind === "matchup" && l.player && Array.isArray(l.dates) && l.dates.length && !gone.has(l) && l.team === s.team
      && (won ? /'s teams have won \d+ straight /.test(l.text) : /'s teams have lost \d+ straight /.test(l.text)) && l.dates.every((d) => s.dates.some((x) => Math.abs(Date.parse(x) - Date.parse(d)) <= 864e5)));   // a day either way: some files date a late game by UTC
    if (!with_.length) continue;
    const byN = new Map();
    for (const l of with_) { const k = l.dates.length; byN.set(k, [...(byN.get(k) || []), `${l.player}${/, every game in his career/.test(l.text) ? " (every game of his career)" : ""}`]); }
    const say = [...byN].sort((a, b) => b[0] - a[0]).map(([k, ns]) => `${ns.length > 1 ? `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}` : ns[0]} ${k === s.dates.length ? `in all ${k}` : `in ${k}`}`).join("; ");
    fold(s, `with him playing: ${say}`, with_[0]);
    for (const l of with_) gone.add(l);
  }
  const kept = out.filter((_, i) => !gone.has(lines[i]));
  // the notes lines and matchup lines another line now says (the page's notes and Matchups sections skip them too)
  Object.defineProperty(kept, "covered", { value: lines.filter((l) => gone.has(l) && (l.kind === "history" || l.kind === "matchup")).map((l) => (l.kind === "matchup" ? l.text.replace(/^[^:]{1,40}: /, "") : l.text)) });
  return kept;
}

export function withoutRepeats(lines0) {
  const lines = mergePace(lines0);
  const titled = new Set(lines.filter((l) => l.kind === "title" && l.key).map((l) => `${l.player}|${l.key.split("|")[1]}`));
  const mosts = lines.filter((l) => l.player && l.kind === "find").map((l) => ({ p: l.player, m: / has the most (\w+) in the NBA this season \((\d+)\)/.exec(l.text) })).filter((x) => x.m).map((x) => ({ p: x.p, stat: x.m[1], n: x.m[2] }));
  // 0.213.1: a round number within reach said with how fast he'd get there (history76.js milestoneLines, key
  // mile76next|id|stat|N) replaces the notes' line about the same number ("3 3-pointers from 1,000 career 3-pointers")
  const fast = new Set(lines.filter((l) => l.player && /^mile76next\|/.test(l.key || "")).map((l) => { const k = l.key.split("|"); return `${nameKey(l.player)}|${k[2]}|${k[3]}`; }));
  return lines.filter((l) => {
    if (l.kind === "milestone" && !l.key && l.player && l.stat && !l.passing && fast.has(`${nameKey(l.player)}|${l.stat}|${Number(l.target)}`)) return false;
    const f = /^find\|first\|[^|]+\|(\w+)$/.exec(l.key || "");
    if (f && titled.has(`${l.player}|${f[1]}`)) return false;
    // 0.208.12 (the user, 12/1, of "Moussa Diabaté has a double-double in 5 of his last 11 games vs. WAS" beside "… in 5
    // straight games against the Wizards": "these are not the same thing"): a rate over his last games against a team and a
    // run against it are both kept (0.208.6 had dropped the rate)
    // 0.208.6: a notes line that he leads the league in a stat ("ATL notes: Daniels leads the league with 57 total steals")
    // goes when the finder's line says the same lead with the same number ("Dyson Daniels has the most steals in the NBA this
    // season (57). He ranks 51st in minutes played"), which adds the angle
    const ld = l.player && l.kind === "history" ? /\bleads the (?:league|NBA) with (\d+) (?:total )?(\w+)/.exec(l.text) : null;
    if (ld && mosts.some((m) => m.p === l.player && m.n === ld[1] && m.stat === ld[2])) return false;
    const lm = l.player ? /^Last meeting: .* on (\d{1,2}\/\d{1,2}) \(/.exec(l.text) : null;
    // 0.208.12: the other line has to be about that game ("33 on 11/4"), not merely mention the date (Bam Adebayo's "… since
    // 11/13" dropped his "Last meeting … on 11/13" in a replay of 11/29)
    if (lm && lines.some((o) => o !== l && o.player === l.player && new RegExp(`\\bon ${lm[1].replace("/", "\\/")}\\b`).test(o.text))) return false;
    return true;
  });
}
/** 0.164.0: one run, said once. A line that he has had it in each of his last N games against tonight's opponent goes
 *  when a matchup line says the same run for the same player at least as long ("…a double-double in 23 straight games
 *  against the 76ers"): the higher, current count is the one kept. */
export function withoutSaidRuns(lines) {
  const runs = lines.filter((l) => l.kind === "matchup" && l.player).map((l) => ({ player: l.player, m: / has (.+?) in (\d+) straight games against /.exec(l.text) })).filter((x) => x.m);
  return lines.filter((l) => !(l.kind === "vsopp" && l.every && runs.some((r) => r.player === l.player && r.m[1] === l.every.label && +r.m[2] >= l.every.n)));
}

/**
 * 0.170.0: one stretch, said once. Four finders can describe the same hot or cold spell: the shift ("is shooting 64.3% from
 * three over his last 5 games (18-for-28, since 11/13), up from 33.9%…"), the slump ("is 18-for-28 from three over his last
 * 5 games (64.3%, since 11/13); he had shot 33.3% for his career…"), the shots run ("has missed his last 17 3-point
 * attempts" beside "is 0-for-16 from three over his last 5 games") and, for points, the five-game hot hand ("is hot: 26.0
 * points over his last 5…" beside "is averaging 30.3 points over his last 3 games…"). Avdija's and Mamukelashvili's were each
 * on the home page twice on 11/27. For one player, one stat and one direction, the best-scored line is the one kept.
 */
export function withoutSameStretch(lines) {
  const fam = (l) => {
    const k = String(l.key || "");
    let m;
    if ((m = /^shift\|[^|]+\|(\w+)$/.exec(k))) return { stat: m[1], dir: /, up from /.test(l.text) ? "hot" : "cold" };
    if ((m = /^slump\|[^|]+\|(\w+)\|(hot|cold)$/.exec(k))) return { stat: m[1], dir: m[2] };
    if ((m = /^shots\|[^|]+\|(fg3|fg|ft)Miss$/.exec(k))) return { stat: m[1], dir: "cold" };
    if (l.kind === "form" && (m = / is (hot|cold): [\d.]+ points over /.exec(l.text))) return { stat: "pts", dir: m[1] };
    return null;
  };
  const best = new Map();
  for (const l of lines) { const f = l.player && fam(l); if (!f) continue; const k = `${l.player}|${f.stat}|${f.dir}`; if (!best.has(k) || (l.score || 0) > (best.get(k).score || 0)) best.set(k, l); }
  // 0.200.0 (the user, 11/30, of the Rockets' "Jabari Smith Jr.: Over the past 5 games, averaging 16.2 ppg (62.5% FGs) after
  // averaging 11.0 (31.7% FGs) the 5 games prior" beside our "…62.5% from the field over his last 5 games…, up from 28.0% over
  // the 4 games before": "I don't want both versions present"): a notes line on a player's recent stretch gives way to ours
  // on any stat it covers, the same way. Ours stays because its stretches are where his numbers changed (shifts.js), not a
  // window picked for the note.
  const said = (l) => l.player && l.kind === "history" ? notesStretch(l.text) : null;
  return lines.filter((l) => {
    const n = said(l);
    if (n) return !n.stats.some((st) => best.has(`${l.player}|${st}|${n.dir}`));
    const f = l.player && fam(l); return !f || best.get(`${l.player}|${f.stat}|${f.dir}`) === l;
  });
}
/** A notes line about a recent stretch against the one before: the stats it covers and which way ({ stats, dir }), or null. */
export function notesStretch(text) {
  const t = String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!/\b(?:over|in) (?:the|his|their) (?:past|last) (?:\w+ )?(?:games|contests|outings)\b|\blast (?:\w+|\d+) games\b/i.test(t)) return null;
  const parts = t.split(/\b(?:after averaging|after|compared to|compared with|up from|down from|prior to that|before that)\b/i);
  if (parts.length < 2) return null;
  const first = (x) => { const m = x.match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };
  const a = first(parts[0].replace(/\b(?:past|last) (?:\d+|\w+) games\b/i, "")), b = first(parts[1]);
  if (a == null || b == null || a === b) return null;
  const stats = [];
  if (/\bppg\b|\bpoints\b|\bpts\b/i.test(t)) stats.push("pts");
  if (/\bFGs?\b|\bFG%|from the field|field goal/i.test(t)) stats.push("fg");
  if (/\b3P|from three|from 3|three-point|3-point/i.test(t)) stats.push("fg3");
  if (/\brpg\b|\brebounds\b/i.test(t)) stats.push("reb");
  if (/\bapg\b|\bassists\b/i.test(t)) stats.push("ast");
  return stats.length ? { stats, dir: a > b ? "hot" : "cold" } : null;
}

/**
 * NBA Cup all-time records on a Cup night (0.71; the user, 11/15: "the Magic are the only undefeated team at home…
 * worth noting in the watch list the next time they have a home NBA Cup game"). From records.json cup.standings
 * (the Cup guide's all-time records plus this season's games) and cup.tonight.
 */
/**
 * Stat title races (0.208.2; the user, 12/1, of Karl-Anthony Towns (1st in rebounding) and Josh Giddey (1st in assists) on a
 * night the Knicks play the Bulls: "i like the stat title race because they are playing each other tonight. but on the
 * whole, you can save those for closer to the end of the season"). From the records page's races (records.json `titles`,
 * src/records/titles.js): a race's leader (a tie for 1st included) gets a line on a night his team plays the team of
 * another race's leader or of his own race's runner-up; from TITLE.lateMonth/TITLE.lateDay of the season's second year,
 * every leader on his team's nights.
 */
export const TITLE = { lateMonth: 3, lateDay: 1 };
function titleLines(records, watch, teams, today) {
  const R = records?.titles;
  if (!Array.isArray(R) || !R.length || (records.today && today && records.today !== today)) return [];
  const opp = new Map();
  for (const g of watch?.games || []) { opp.set(g.homeTri, g.awayTri); opp.set(g.awayTri, g.homeTri); }
  const y = +String(today || "").slice(0, 4), m = +String(today || "").slice(5, 7);
  const late = !!today && today >= `${m >= 8 ? y + 1 : y}-${String(TITLE.lateMonth).padStart(2, "0")}-${String(TITLE.lateDay).padStart(2, "0")}`;
  const first = (t) => (t.rows || []).filter((r) => t.rows[0] && (r.avg ?? r.perGame) === (t.rows[0].avg ?? t.rows[0].perGame));   // 0.208.6: unrounded
  const leaders = R.flatMap((t) => first(t).map((r) => ({ t, r })));
  const out = [];
  for (const { t, r } of leaders) {
    if (!teams.has(r.team) || !opp.has(r.team)) continue;
    const vs = opp.get(r.team);
    const met = leaders.filter((x) => x.r.team === vs && x.r.name !== r.name);
    const ru = t.rows[first(t).length], second = ru && ru.team === vs ? [ru] : [];   // his own race's runner-up, on tonight's opponent
    if (!late && !met.length && !second.length) continue;
    const ties = first(t).filter((x) => x !== r);
    const where = ties.length ? `tied for 1st in ${t.label} with ${ties.map((x) => x.name).join(" and ")}` : `1st in ${t.label}`;
    const faces = met.length ? ` Tonight he faces ${met.map((x) => `${x.r.name}, 1st in ${x.t.label}`).join(" and ")}.` : second.length ? ` Tonight he faces ${second[0].name}, 2nd (${second[0].perGame}).` : "";
    const firstTitle = r.titles === 0, old = r.teamLast?.season && y - +r.teamLast.season.slice(0, 4) >= 20;
    out.push({ kind: "title", team: r.team, player: r.name, key: `title|${t.stat}|${r.name}`,
      score: Math.round((3.3 + (firstTitle ? 0.2 : 0) + (old ? 0.3 : 0) + (met.length || second.length ? 0.3 : 0) + (late ? 0.4 : 0)) * 100) / 100,
      text: `${r.name} is ${where} (${r.perGame} a game, ${r.gp} games): it ${r.note}.${faces}` });
  }
  return out;
}
function cupLines(records, teams, today) {
  const C = records?.cup;
  if (!C || !Array.isArray(C.standings) || !Array.isArray(C.tonight) || !C.tonight.length || (records.today && today && records.today !== today)) return [];
  const S = Object.fromEntries(C.standings.map((x) => [x.team, x]));
  const rec = (r) => `${r[0]}-${r[1]}`;
  const out = [];
  const perfect = (k) => C.standings.filter((x) => x[k] && x[k][0] >= 3 && x[k][1] === 0).map((x) => x.team);
  const winless = (k) => C.standings.filter((x) => x[k] && x[k][1] >= 3 && x[k][0] === 0).map((x) => x.team);
  const pct = (r) => (r[0] + r[1] ? r[0] / (r[0] + r[1]) : 0);
  const best = [...C.standings].filter((x) => x.overall && x.overall[0] + x.overall[1] >= 8).sort((a, b) => pct(b.overall) - pct(a.overall));
  for (const g of C.tonight) {
    for (const [t, where, k] of [[g.home, "at home", "home"], [g.away, "on the road", "road"]]) {
      const x = S[t];
      if (!x || !teams.has(t)) continue;
      const P = perfect(k), W = winless(k);
      if (P.includes(t)) out.push({ kind: "cup", team: t, text: `${t} is ${rec(x[k])} ${where} in NBA Cup games all-time: ${P.length === 1 ? "the only team unbeaten" : `one of ${P.length} teams unbeaten`} ${where}; tonight is a ${k === "home" ? "home" : "road"} Cup game`, score: 3.6 + (P.length === 1 ? 0.5 : 0), rare: P.length === 1 });
      if (W.includes(t)) out.push({ kind: "cup", team: t, text: `${t} is ${rec(x[k])} ${where} in NBA Cup games all-time: ${W.length === 1 ? "the only team without a win" : `one of ${W.length} teams without a win`} ${where}`, score: 3.2 });
    }
    for (const t of [g.away, g.home]) {
      const i = best.findIndex((x) => x.team === t);
      if (i === 0 && teams.has(t)) out.push({ kind: "cup", team: t, text: `${t} has the best all-time record in NBA Cup games: ${rec(S[t].overall)}`, score: 3.1 });
    }
  }
  return out;
}

// 0.144.0: award eligibility under the 65-game rule (docs/data/eligibility.json `lines`, made by src/situations/eligibility.js).
// These stay when the player is listed out tonight: sitting is the story.
function awardLines(elig, teams, today) {
  if (!elig || (elig.today && today && elig.today !== today)) return [];
  return (elig.lines || []).filter((l) => teams.has(l.team)).map((l) => ({ ...l, siteOnly: true }));
}

/** Every candidate line for tonight, after the injury report (shared by the per-game storylines and the briefing). */
/**
 * 0.333.4 (the 12/14/26 review, finding 10: Washington's notes line "Tatum's 51 points against Washington are the most by a
 * Celtics player in a single game in series history" on a night Jayson Tatum was Out). A notes line that carries no
 * player of its own team and opens with the name of a player on either team in the game who is Out or Doubtful is his
 * line, and goes as his other lines do. The surname has to be one player's among both teams (`rosters`: { TRI: [names] });
 * with no rosters nothing is matched. A line that is about his absence stays ("Without Tatum, …", "Tatum has missed …").
 */
export function outSubject(line, { listed, rosters = null, opp = null } = {}) {
  if (!rosters || line.player || line.kind !== "history") return null;
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const body = flat(line.text).replace(/^[A-Z]{2,3} notes(?: — [^:]+)?: /, "").replace(/^[^·→]{1,40} · /, "");
  if (/\b(?:without|absence|absent|missed|misses|sidelined|out (?:for|with|since)|injur(?:y|ed)|returns?|returned)\b/i.test(body)) return null;
  const both = [line.team, opp].filter(Boolean), names = both.flatMap((t) => (rosters[t] || []).map((n) => ({ t, n })));
  for (const { t, n } of names) {
    const st = listed.get(`${t}|${nameKey(n)}`);
    if (st !== "Out" && st !== "Doubtful") continue;
    const sn = surname(n), full = flat(n).toLowerCase(), b = body.toLowerCase();
    const opens = b.startsWith(`${full} `) || b.startsWith(`${full}'s `) || b.startsWith(`${full}’s `)
      || ((b.startsWith(`${sn} `) || b.startsWith(`${sn}'s `) || b.startsWith(`${sn}’s `)) && names.filter((x) => surname(x.n) === sn && nameKey(x.n) !== nameKey(n)).length === 0);
    if (opens) return { team: t, name: n, status: st };
  }
  return null;
}
/**
 * 0.333.4 (finding 10: "Royce O'Neale has gone 3 straight games without a point … since 11/23", a run whose last game was
 * 11/28; he had sat all five Charlotte games since and was not on the injury report). `idle`: { "TRI|namekey": { last, sat } }
 * (the build's: his last game for the team and the team's games since). A player's run is shelved when his last game is
 * IDLE.days or more back or he has sat IDLE.sat straight team games (the review's numbers): it is not going on.
 */
export const IDLE = { days: 14, sat: 3, kinds: new Set(["pstreak", "streak"]) };
export function idleRun(line, idle, today) {
  if (!idle || !line.player || !IDLE.kinds.has(line.kind)) return null;
  const x = idle[`${line.team}|${nameKey(line.player)}`];
  if (!x) return null;
  const days = today && x.last ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${x.last}T12:00:00Z`)) / 864e5) : 0;
  return days >= IDLE.days || x.sat >= IDLE.sat ? { ...x, days } : null;
}
/**
 * 0.370.3 (the home page review of 12/17, finding 2: "Aaron Gordon hasn't scored in the 2nd quarter in 5 straight games he
 * played in it", his usage rate and his season line under ATL @ DEN the night after Denver traded him to the Clippers; the
 * site's own roster file had the trade). Some finders left a traded player out and some did not, so this is one check
 * over every line of tonight's list, as the injury report's is: a line about a player (or a group with him in it) whose
 * team now is not the line's team goes. `moved`: { "TRI|namekey": his team now, "FA" for none } (the build's: everyone
 * who played for TRI this season and is elsewhere by ESPN's rosters and the NBA's transactions, else by his latest box
 * score). A line that names him without being his (a teammate's "without Gordon" split) is not this check's.
 */
export function movedAway(line, moved) {
  if (!moved || !line?.team) return null;
  for (const n of [line.player, ...(line.needs || [])]) { const to = n && moved[`${line.team}|${nameKey(n)}`]; if (to) return { name: n, to }; }
  return null;
}
export function tonightCandidates({ watch, trends = {}, leaders = {}, injuries = null, facts = null, records = null, matchups = null, national = null, rest = null, form = null, fouls = null, prep = null, featlive = null, elig = null, pedigree = null, rosters = null, idle = null, moved = null, seasonGames = null }) {
  const games = (watch.games || []).map((g) => ({ id: g.id, away: g.awayTri, home: g.homeTri, start: g.start }));
  const teams = new Set(games.flatMap((g) => [g.away, g.home])), oppOf = new Map(games.flatMap((g) => [[g.away, g.home], [g.home, g.away]]));
  // The injury report overrules the rest: a player listed Out or Doubtful loses his other lines
  // (no "54% tonight" for a man who isn't playing); a Questionable one is marked.
  const listed = listedMap(injuries, watch.today);   // 0.333.4: with the players carried as out for a team whose report is not in
  // 0.298.0: whose report is in (a team not yet submitted has one row saying so)
  const reportOn = injuries && (!injuries.date || !watch.today || injuries.date === watch.today) && (injuries.report || (injuries.players || []).length);
  const notIn = new Set((injuries?.players || []).filter((p) => /not yet submitted/i.test(p.status || "")).map((p) => p.team));
  const reportIn = (t) => Boolean(reportOn) && !notIn.has(t);
  const miles = milestoneLines(watch, teams, seasonGames, prep?.stars || null);
  const recs = recordLines(records, teams, watch.today, miles, seasonGames, prep?.franchiseGames || null);
  // A notes history line about a pass this record line already carries (both names in it) gives way.
  const covered = [];   // 0.227.0: notes lines another line here says (the notes section on the page skips them too)
  let hist = historyLines(facts, teams, watch.today, prep?.stars || {}, prep?.who || {}, prep?.mileQ || {}, prep?.franchiseGames || null).filter((h) => !(recs.some((r) => r.player && r.passing && r.team === h.team
    && new RegExp(`\\b${surname(r.player)}\\b`, "i").test(h.text.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
    && r.passing.split(" and ").some((n) => new RegExp(`\\b${surname(n)}\\b`, "i").test(h.text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) && covered.push(h.text)));
  // 0.370.96 (the user, 12/23, of the home page's first two lines, "James Harden: 5 assists from passing Isiah Thomas (No. 10) in NBA
  // history; averaging 6.6 this season" and "CLE notes: NBA history · Harden (9,057 AST) is 5 AST shy of passing Isiah Thomas
  // (9,061 AST) for 10th on the NBA's all-time assists list.": "the top two notes are the same thing"): a notes countdown that
  // one of tonight's milestone lines tells (the same player, the man passed or the number reached, the stat: sameChase) gives way
  hist = hist.filter((h) => !(miles.some((m) => sameChase(h, m)) && covered.push(h.text)));
  const others0 = [...hist, ...miles, ...recs, ...streakLines(trends, teams), ...leadLines(leaders, teams), ...clubLines(leaders, teams), ...teamLines(trends, teams, new Map((watch.games || []).flatMap((g) => [[g.homeTri, "home"], [g.awayTri, "road"]]))), ...contextLines(records, teams, watch.today, prep?.stars || null), ...recordPaceLines(records, teams, prep?.stars || null, watch.today), ...matchupLines(matchups, teams, watch.today), ...tvLines(national, teams, watch.today), ...restLines(rest, teams, watch.today), ...formLines(form, teams, watch.today), ...foulLines(fouls, teams), ...earlyLines(fouls, teams, watch.today, seasonGames), ...fourthLines(fouls, teams), ...lastTwoLines(fouls, teams), ...shotLines(fouls, teams, watch.today, prep?.stars || null, prep?.fewThrees || null), ...flowTeamLines(fouls, teams, watch.today), ...seededLines(fouls, teams), ...prepStoryLines(prep, teams, games, watch.today), ...cupLines(records, teams, watch.today), ...titleLines(records, watch, teams, watch.today), ...featLines(featlive, teams, watch.today)];
  // 0.238.0 (the 12/4 review: "Cooper Flagg is 35 points from 2,000 career points…" in the Spotlight and the Mavericks' "needs
  // 35 points (1,965) to reach 2,000 career points" in the notes section): a notes countdown that a milestone line here says
  // for the same player and number is covered, whether or not the notes line made tonight's list
  for (const ls of Object.values(facts?.teams || {})) for (const h of ls || []) {
    const m = h.player ? /\bneeds? (\d[\d,]*) (?:more )?[a-z][\w-]*(?: [a-z][\w-]*)? (?:\([\d,]+\) )?to (?:reach|get to|hit) ([\d,]+)/i.exec(h.text) : null;
    if (m && others0.some((o) => o.kind === "milestone" && o.player && nameKey(o.player) === nameKey(h.player) && /\bfrom\b/.test(o.text) && o.text.includes(m[2]))) covered.push(h.text);
  }
  // 0.297.0 (ruling 5): a league-wide find whose count one of tonight's lines also tells (same player, same count of the
  // same thing) joins tonight's lines, so mergeSameClaims makes them one. It stayed in the league list when tonight's own
  // finder list (its top 24) left it out, which is how Wembanyama's 40-point games and Sengun's triple-doubles (11/25 to
  // 12/4) and Mitchell's ten 10-assist games (12/7) were each said twice on the page.
  const twinOf = (l) => { const c = l.player && (l.kind === "find" || l.kind === "season") ? countOfLine(l) : null; return c ? `${l.player}|${c.n}|${c.what}` : null; };
  const haveKey = new Set(others0.map((l) => l.key)), counts = new Set(others0.map(twinOf).filter(Boolean));
  others0.push(...(prep?.finds || []).filter((l) => teams.has(l.team) && !haveKey.has(l.key) && counts.has(twinOf(l))));
  const merged = mergeSameClaims(others0);
  covered.push(...(merged.covered || []));
  // 0.256.0: five kinds of lines that tell one story twice, made one (src/anticipate/overlaps.js)
  // 0.334.0 (the user, 12/15: "yes to folding"): one claim told twice is one line (src/anticipate/overlaps.js foldTwins)
  const twins = foldTwins(withoutRepeats(withoutSameStretch(withoutSaidRuns(mergeOverlaps(merged)))), (l) => lineRank(l, { prom: promOf(l, prep?.stars || {}) }));
  covered.push(...(twins.covered || []));
  const left = [];   // 0.370.3: lines dropped for a player who has changed teams (the build's log says them)
  const others = twins
    .flatMap((l) => {
      const mv = movedAway(l, moved);   // 0.370.3: a player who is no longer on the line's team
      if (mv) { left.push({ text: l.text, team: l.team, ...mv }); return []; }
      const st = l.player ? listed.get(`${l.team}|${nameKey(l.player)}`) : null;
      if (st === "Out" || st === "Doubtful") return [];
      // 0.333.4: the same for a notes line that opens with an out player's name (either team's), and a run of a player who
      // has not played lately
      if (outSubject(l, { listed, rosters, opp: oppOf.get(l.team) }) || idleRun(l, idle, watch.today)) return [];
      // 0.208.6 (the user's 12/1 review: "CHI is 1-7 with Norman Powell, Jalen Smith, Matas Buzelis, Josh Giddey, Caleb Wilson
      // starting" with Powell and Wilson out): a line about a group (a starting five) goes when any of them is out tonight
      if (l.needs?.some((n) => /^(?:Out|Doubtful)$/.test(listed.get(`${l.team}|${nameKey(n)}`) || ""))) return [];
      // 0.298.0 (ruling 1; the user, 12/8, of Siakam without Haliburton on a night Haliburton played): a "without" split
      // applies only when the teammate is Out or Doubtful on tonight's report. The detector's sign (he missed the team's
      // last game) is the fallback for a team whose report isn't in.
      if (l.kind === "sit" && l.mate && l.applies === true && reportIn(l.team)) {
        const ms = listed.get(`${l.team}|${nameKey(l.mate)}`);
        if (ms !== "Out" && ms !== "Doubtful") l = { ...l, applies: false };
      }
      return [st === "Questionable" ? { ...l, text: `${l.text} · questionable tonight`, ...(l.was ? { was: `${l.was} · questionable tonight` } : {}), score: l.score * 0.8 } : l];
    });
  // 0.188.0 (the user, 11/28: "continue to assess and calibrate the importance of each and where they land in the pile"):
  // each line weighed beyond its detector's score (src/anticipate/weigh.js); the game cards and the ranked list both read it
  // 0.339.0: two injury lines with one record without the same player (the review's Holiday pair) are one line
  // 0.340.1 (the 12/15/26 review, finding 8: Camara's "played 111 straight games" and Portland's "Has started 113 consecutive",
  // corrected to 111, stayed two lines): the games-played runs join the fold pass with the lines already through it
  // 0.344.0 (the user, 12/14, with Underdog's 50/40/90 post on Golden State at Memphis: "i want to be told about these from
  // my command center"): a small club with players or teams on both sides of tonight's game is one matchup line, the
  // sides' own lines folded under it (src/anticipate/bothsides.js). After the out filter, so nobody out tonight is in one.
  const both = bothSidesLines(others, games, { leaders, flow: fouls, today: watch.today });
  covered.push(...[...both.drop].filter((l) => l.kind === "history" || l.kind === "matchup").map((l) => (l.kind === "matchup" ? l.text.replace(/^[^:]{1,40}: /, "") : l.text)));
  const ironFold = foldTwins([...ironLines(featlive, listed, teams, watch.today), ...others.filter((l) => !both.drop.has(l)), ...both.lines], (l) => lineRank(l, { prom: promOf(l, prep?.stars || {}) }));
  covered.push(...(ironFold.covered || []));
  const weighed = [...foldTwins(injuryLines(injuries, teams, watch.today), (l) => l.score || 0), ...ironFold, ...awardLines(elig, teams, watch.today)].map((l) => {
    const w = weigh(l, { pedigree });
    return w.adj ? { ...l, score: Math.round(((l.score || 0) + w.adj) * 100) / 100, weighed: w.why } : l;
  });
  // 0.194.0 (the audit, 11/29): the same sentence from two teams' detectors ("TOR and UTA are the only teams that haven't held
  // an opponent under 18 in a quarter", once for each) is one line: the best-scored copy, with the other teams in `also`, so
  // each team's game card still finds it
  const at = new Map(), all = [];   // in the order built; a better-scored copy takes the first copy's place
  for (const l of weighed) {
    if (!at.has(l.text)) { at.set(l.text, all.length); all.push(l); continue; }
    const i = at.get(l.text), first = all[i], [keep, drop] = (l.score || 0) > (first.score || 0) ? [l, first] : [first, l];
    const also = [...new Set([...(first.also || []), ...(l.also || []), drop.team].filter((t) => t && t !== keep.team))];
    all[i] = also.length ? { ...keep, also } : keep;
  }
  return { games, all, covered, left };
}

// 0.208.10 (the user, 12/1, "Yes" to ranking the game cards like the home page): a card is its game's best lines by the home
// page's rank (briefing.js lineRank), at most CARD_CAP.kind of one kind and CARD_CAP.player about one player, so neither one
// detector nor one star fills the card (ranked that way, Giannis Antetokounmpo had 6 of the 8 Hawks-Heat lines on 12/1, Luka
// Dončić 6 of the Lakers-Grizzlies 8 on 11/29). The per-kind table this replaces (1 or 2 of each of 40 kinds) was mine.
// (the user, 12/1: "3 is fine. it might need to be loosened on nights with less than 4 games"): 4 about one player then.
/**
 * 0.208.13: a line about a chase into the all-time top 5 that one big stretch can finish: the notes' "Klay Thompson … just
 * eight three-point field goals made short from tying Ray Allen (2,973) for third place on the NBA's all-time …" or our
 * "Thompson: 9 3-pointers from passing Ray Allen (2,973) for 3rd all-time". Within CHASE5 of the stat (about two big
 * games: 20 threes, 90 points …); Kevin Durant's "needs 658 points to pass Kobe Bryant for 4th" is weeks away and ranks
 * like any other line.
 */
export const CHASE5 = { fg3m: 20, pts: 90, reb: 40, ast: 30, stl: 12, blk: 14 };
const NUMW5 = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
export function topChase(l) {
  const t = String(l?.text || "");
  if (!/\b(?:1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth)(?: place)?\b[^.·]{0,40}?\b(?:all-time|in NBA history)/i.test(t)) return false;
  if (/franchise|team history|in [A-Z][a-z]+ history/.test(t)) return false;
  const m = t.match(/\b(\d{1,3}|[a-z]+)\s+(three-point field goals?(?: made)?|3-pointers?|threes?|points?|rebounds?|assists?|steals?|blocks?)\b[^.]{0,40}?\b(?:from|short|away|to pass|to tie|shy)/i);
  if (!m) return false;
  const n = /^\d+$/.test(m[1]) ? +m[1] : NUMW5[m[1].toLowerCase()];
  const stat = /three|3-point/i.test(m[2]) ? "fg3m" : /point/i.test(m[2]) ? "pts" : /rebound/i.test(m[2]) ? "reb" : /assist/i.test(m[2]) ? "ast" : /steal/i.test(m[2]) ? "stl" : "blk";
  return !!n && n <= CHASE5[stat];
}
export const CARD_CAP = { kind: 3, player: 3, smallNight: 4, playerSmallNight: 4 };
const KEEP_KINDS = ["club", "tv", "awards", "title"];   // 0.208.3: a title race on the night its leaders meet (the user, 12/1: "i like the stat title race because they are playing each other tonight")
export function tonightStorylines(args) {
  const maxLines = args.maxLines ?? MAX_LINES;
  const { games, all } = args.candidates || tonightCandidates(args);   // 0.208.10: the build passes the briefing's own candidates
  // the build passes the briefing's own rank (with each line's age, the news and the ledger); without it, the
  // same formula from what is at hand (who the line is about, rare, the matchup edge)
  const stars = args.prep?.stars || {};
  const starOut = (l) => (l.kind === "injury" && /^(out|doubtful)$/i.test(l.status || "") ? Math.max(0, ...(l.who || []).map((nm) => stars[nm] ?? 0)) : 0);
  const rankOf = args.rankOf || ((l) => lineRank(l, { prom: promOf(l, stars, starOut(l)) }));
  const R = new Map(all.map((l) => [l, rankOf(l)]));
  const perPlayer = games.length < CARD_CAP.smallNight ? CARD_CAP.playerSmallNight : CARD_CAP.player;
  return games.map((g) => {
    const n = {}, np = {};
    // 0.316.0: a line marked listOnly (a home / road cut in a stat other than points, src/situations/situational.js) is on
    // the ranked list and its own page and takes no place in a game's card, so the pre-game cards NBA Live reads don't change
    const pool = all.filter((l) => !l.listOnly && [l.team, ...(l.also || [])].some((t) => t === g.away || t === g.home) && (l.kind !== "matchup" || l.game === `${g.away}@${g.home}`)).sort((a, b) => R.get(b) - R.get(a));
    const ranked = pool
      .filter((l) => {
        if ((n[l.kind] || 0) >= CARD_CAP.kind || (l.player && (np[l.player] || 0) >= perPlayer)) return false;
        n[l.kind] = (n[l.kind] || 0) + 1; if (l.player) np[l.player] = (np[l.player] || 0) + 1;
        return true;
      });
    // The user asked for these on the Watch List: the best of each keeps a place even on a crowded night, taking the place
    // of the lowest line that isn't one of them (0.144.0: award eligibility, the user's countdown, joins club and TV).
    const lines = ranked.slice(0, maxLines);
    // 0.208.13 (the user, 12/2, "proceed", after a five-night replay: the absence kept for each team held card places for
    // long absences and fringe players (Curry "after missing 7 straight", Mo Bamba) while better lines sat out, and the user
    // 12/1: "I don't think a role player out ranks a player making 9 threes in a row"): absences compete by rank like every
    // other line (a star's ranks high on its own: Wembanyama's #3 on 11/30), and a kept line may take an absence's place.
    // A chase into the all-time top 5 (CHASE5) keeps a place, as club, TV, award and title lines do: Klay Thompson's of Ray
    // Allen left the Heat's card on 11/25, 11/27 and 11/29 (the user, 12/1: "for milestones like this one, i should be
    // notified earlier").
    const kept = (l) => KEEP_KINDS.includes(l.kind) || topChase(l);
    // picked before the caps (the Heat's three notes lines on 11/29 had taken the kind's places, Klay's chase a fourth)
    for (const best of [pool.find(topChase), ...KEEP_KINDS.map((k) => pool.find((l) => l.kind === k))]) {
      if (!best || lines.includes(best) || !lines.length) continue;
      let i = lines.length - 1; while (i >= 0 && kept(lines[i])) i--;
      if (i >= 0) lines[i] = best;
    }
    return { ...g, lines };
  });
}

export { discordDigest } from "./discord-digest.js";
