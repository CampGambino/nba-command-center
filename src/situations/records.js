/**
 * Team records by game situation, with league baselines and flags for the
 * unusual ones. Pure: takes result rows (see results.js), returns plain data.
 *
 * Situations (each a W-L record):
 *   all, home, road
 *   vsAbove   vs teams over .500 now      vs500  vs teams at exactly .500 now      vsBelow   vs teams under .500 now
 *   vsAboveThen / vs500Then / vsBelowThen   the same by the opponent's record GOING INTO that game
 *             (the user's request, 11/12; games against a 0-0 team fall in none of these). Shown with
 *             colors, but not flagged or listed as unusual: they're the same games as the "now" splits.
 *   vsTop3 / vsTop4 / vsTop5   vs the teams with the 3 / 4 / 5 best records now
 *             (by win %; teams tied at the cutoff are all included, so "top 5"
 *             can be 6 teams; a team never counts as its own opponent)
 *   clutch    games with clutch time: the last 5 minutes of the 4th or OT
 *             with the score within 5 (the NBA's definition); only games
 *             whose play-by-play has been read
 *   close     decided by 3 or fewer       ot        went to overtime
 *   ten       decided by 10 or more
 *   trailHalf / leadHalf / tiedHalf       score after two quarters
 *   trail3 / lead3 / tied3                score after three quarters
 *
 * Baseline: how often any team wins in that situation, league-wide this season
 * (for "close" that is .500 by construction; for "vsAbove" it is below .500,
 * since those are the better teams).
 *
 * Expected: that baseline adjusted for how good the team is, on the log-odds
 * scale: logit(expected) = logit(baseline) + logit(team strength), where team
 * strength is its record with 5-5 added (so 2-0 isn't treated as perfect). A
 * 1-10 team going 0-8 in 10-point games is just a bad team; the same team
 * winning 4 of 5 when trailing after three would be news.
 *
 * Flag: a record at least that far from expected would happen 1% of the time
 * or less (exact binomial tail), over at least 4 games. 1%, not 5%: with 30
 * teams and 13 situations, a 5% bar would raise about 20 flags by luck alone;
 * at 1% about 4.
 */
export const SITUATIONS = [
  ["all", "Overall"], ["home", "Home"], ["road", "Road"],
  ["vsAbove", "vs teams over .500"], ["vs500", "vs teams at .500"], ["vsBelow", "vs teams under .500"],
  ["vsAboveThen", "vs teams over .500 at the time"], ["vs500Then", "vs teams at .500 at the time"], ["vsBelowThen", "vs teams under .500 at the time"],
  ["vsTop3", "vs top-3 records"], ["vsTop4", "vs top-4 records"], ["vsTop5", "vs top-5 records"], ["clutch", "Clutch games"],
  ["close", "Decided by 3 or fewer"], ["ot", "Overtime"], ["ten", "Decided by 10+"],
  ["vsEast", "vs East"], ["vsWest", "vs West"], ["vsDiv", "vs own division"],
  // 0.80 (the user, 11/16: "these are nice to have in case anything stands out"): by day of the week and by month.
  ...["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => [`dow${i}`, `${d}s`]),
  ...[["10", "October"], ["11", "November"], ["12", "December"], ["01", "January"], ["02", "February"], ["03", "March"], ["04", "April"]].map(([m, n]) => [`mon${m}`, n]),
  ["leadHalf", "Leading at half"], ["tiedHalf", "Tied at half"], ["trailHalf", "Trailing at half"],
  ["lead3", "Leading after 3"], ["tied3", "Tied after 3"], ["trail3", "Trailing after 3"],
];
const LABEL = Object.fromEntries(SITUATIONS);
// Conferences and divisions (0.76; Milwaukee's notes print the record against each: the user, 11/16).
export const DIVISIONS = {
  Atlantic: ["BOS", "BKN", "NYK", "PHI", "TOR"], Central: ["CHI", "CLE", "DET", "IND", "MIL"], Southeast: ["ATL", "CHA", "MIA", "ORL", "WAS"],
  Northwest: ["DEN", "MIN", "OKC", "POR", "UTA"], Pacific: ["GSW", "LAC", "LAL", "PHX", "SAC"], Southwest: ["DAL", "HOU", "MEM", "NOP", "SAS"],
};
const DIV_OF = Object.fromEntries(Object.entries(DIVISIONS).flatMap(([d, ts]) => ts.map((t) => [t, d])));
const EAST = new Set(["Atlantic", "Central", "Southeast"]);
// Phrases for flags ("... when trailing at half").
const PHRASE = {
  home: "at home", road: "on the road", vsAbove: "against teams over .500", vs500: "against teams at .500", vsBelow: "against teams under .500",
  vsAboveThen: "against teams over .500 at the time", vs500Then: "against teams at .500 at the time", vsBelowThen: "against teams under .500 at the time",
  vsTop3: "against the 3 best records", vsTop4: "against the 4 best records", vsTop5: "against the 5 best records",
  clutch: "in clutch games (within 5 in the last 5 minutes)",
  vsEast: "against the East", vsWest: "against the West", vsDiv: "against its own division",
  ...Object.fromEntries(["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"].map((d, i) => [`dow${i}`, `on ${d}`])),
  ...Object.fromEntries([["10", "October"], ["11", "November"], ["12", "December"], ["01", "January"], ["02", "February"], ["03", "March"], ["04", "April"]].map(([m, n]) => [`mon${m}`, `in ${n}`])),
  close: "in games decided by 3 or fewer", ot: "in overtime games", ten: "in games decided by 10 or more",
  leadHalf: "when leading at half", tiedHalf: "when tied at half", trailHalf: "when trailing at half",
  lead3: "when leading after 3 quarters", tied3: "when tied after 3 quarters", trail3: "when trailing after 3 quarters",
};
const MIN_GAMES = 4;
const ALPHA = 0.01;
const CAL_P = 0.02; // a weekday or month record is listed as unusual only below this
const PRIOR = 5; // wins and losses added to a team's record for strength
const logit = (p) => Math.log(p / (1 - p));
const expit = (x) => 1 / (1 + Math.exp(-x));

const sum = (a, n) => (a || []).slice(0, n).reduce((x, y) => x + y, 0);

/** Each game seen from each team's side. */
export function teamGames(rows) {
  const out = [];
  for (const g of rows) {
    for (const home of [true, false]) {
      const us = home ? g.h : g.a, them = home ? g.a : g.h;
      const pf = home ? g.hs : g.as, pa = home ? g.as : g.hs;
      const q = home ? g.hq : g.aq, oq = home ? g.aq : g.hq;
      const hasQ = q?.length >= 3 && oq?.length >= 3;
      out.push({
        id: g.id, date: g.d, team: us, opp: them, home: home && !g.n, road: !home && !g.n, win: pf > pa, margin: pf - pa, pf, pa, ot: g.ot > 0,
        // Clutch: true / false once the play-by-play is read; null before.
        clutch: g.x ? !!g.cl : null, clutchNet: g.x && g.cl ? (home ? g.cl[0] - g.cl[1] : g.cl[1] - g.cl[0]) : 0,
        q4: q?.length >= 4 && oq?.length >= 4 ? [q[3], oq[3]] : null,
        half: hasQ ? sum(q, 2) - sum(oq, 2) : null, after3: hasQ ? sum(q, 3) - sum(oq, 3) : null,
      });
    }
  }
  return out;
}

function binomTail(k, n, p, upper) {
  // P(X >= k) if upper, else P(X <= k), X ~ Binomial(n, p).
  let c = 1, total = 0;
  for (let i = 0; i <= n; i++) {
    if (i > 0) c = (c * (n - i + 1)) / i;
    const pr = c * p ** i * (1 - p) ** (n - i);
    if (upper ? i >= k : i <= k) total += pr;
  }
  return Math.min(1, total);
}

const rec = () => ({ w: 0, l: 0 });
const add = (r, win) => { if (win) r.w++; else r.l++; };
const pct = (r) => (r.w + r.l ? r.w / (r.w + r.l) : null);

/**
 * 0.263.0: an unusual record told with where it sits in the league and whether tonight's game is one of those games.
 *   u: an item of computeSituations().unusual (team, key, short, text, league)
 *   game: { opp, home (true / false / null at a neutral site), oppRec: { w, l }, topTeams: { 3: [...], 4, 5 } } or null
 * -> { text, applies, out } : applies only for a situation known before the game (the venue, the opponent's record, its
 *    conference or division); a clutch, close, overtime or halftime record can't be known to apply. Calendar splits
 *    (a weekday, a month) are left out on purpose: they "say nothing about tonight" (0.80).
 */
/**
 * 0.337.0 (the user's 12/2 fix list, item 4: "Day-of-week and month splits only on a night they fit (\"DEN 0-5 on Mondays\"
 * on a Wednesday)"; the 12/15/26 review, finding 7, saw it on a Tuesday): whether a weekday or month record fits the night
 * of `date` (YYYY-MM-DD, the slate's day). null for any other record.
 */
export function calendarFits(key, date) {
  const d = /^dow(\d)$/.exec(key || ""), m = /^mon(\d\d)$/.exec(key || "");
  if (!d && !m) return null;
  if (!date) return false;
  return d ? new Date(`${date}T12:00:00Z`).getUTCDay() === +d[1] : date.slice(5, 7) === m[1];
}
/**
 * 0.370.40 (the 12/18/26 review, finding 8: "ORL is 2-8 at home, tied for the 3rd-worst such record in the NBA…" with Orlando
 * at Brooklyn; the user's rule of 12/1: a home-only or road-only line shows only when the team plays there tonight): whether
 * a home or a road record fits tonight's game. null for any other record; false at a neutral site or with no game.
 */
export function venueFits(key, game) {
  if (key !== "home" && key !== "road") return null;
  return !!game && game.home === (key === "home");
}
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function recordTonight(u, game = null) {
  const L = u.league, word = u.direction === "worse" ? "worst" : "best", ordW = (n) => (n === 2 ? "2nd-" : n === 3 ? "3rd-" : "");
  let place = "";
  const enough = (u.w ?? 0) + (u.l ?? 0) >= LEAGUE_SAY;
  if (L && enough && L.place <= 3 && L.of >= 10) {
    const same = L.next.length && L.next.every((r) => r.w === L.next[0].w && r.l === L.next[0].l);
    const nx = !L.next.length ? "" : same ? `${L.next.length > 2 ? `${L.next.slice(0, -1).map((r) => r.team).join(", ")} and ${L.next.at(-1).team}` : L.next.map((r) => r.team).join(" and ")}, ${L.next[0].w}-${L.next[0].l}` : L.next.map((r) => `${r.team} ${r.w}-${r.l}`).join(", ");
    // 0.370.136 (the 12/18 review, finding 11: "tied for the worst such record" named no team): the teams level with it
    const lv = L.level || [], lvSay = lv.length && lv.length <= 3 ? `with ${lv.map((r) => `${r.team} ${r.w}-${r.l}`).join(", ").replace(/, ([^,]*)$/, " and $1")}` : lv.length ? `with ${lv.length} teams` : "", tail = [lvSay, L.place === 1 && nx ? `next: ${nx}` : ""].filter(Boolean).join("; ");
    place = `, ${L.tied ? "tied for " : ""}the ${ordW(L.place)}${word} such record in the NBA${tail ? ` (${tail})` : ""}`;
  }
  let on = null;
  if (game && game.opp) {
    const o = game.oppRec, rec = o ? `${game.opp}, ${o.w}-${o.l}` : game.opp, k = u.key;
    const top = /^vsTop(\d)$/.exec(k);
    if (k === "home") on = game.home === true ? "is at home tonight" : null;
    else if (k === "road") on = game.home === false ? "is on the road tonight" : null;
    else if (k === "vsAbove") on = o && o.w > o.l ? `plays one tonight (${rec})` : null;
    else if (k === "vs500") on = o && o.w === o.l && o.w + o.l > 0 ? `plays one tonight (${rec})` : null;
    else if (k === "vsBelow") on = o && o.w < o.l ? `plays one tonight (${rec})` : null;
    else if (top) on = (game.topTeams?.[top[1]] || []).includes(game.opp) ? `plays one tonight (${rec})` : null;
    else if (k === "vsEast" || k === "vsWest") on = DIV_OF[game.opp] && EAST.has(DIV_OF[game.opp]) === (k === "vsEast") ? `plays ${k === "vsEast" ? "an East" : "a West"} team tonight (${game.opp})` : null;
    else if (k === "vsDiv") on = DIV_OF[game.opp] && DIV_OF[game.opp] === DIV_OF[u.team] ? `plays a division game tonight (${game.opp})` : null;
    else if (/^dow\d$/.test(k) && calendarFits(k, game.date)) on = `plays tonight, a ${WEEKDAY[+k.slice(3)]}`;
  }
  // 0.370.96 (the user, 12/23, of "PHX is 5-0 against the East … A team this good would win about 2.7 of 5 (league-wide, teams
  // win 52% of those)": "the suns part doesnt need the chances of it happening"; 12/15: "it's meaningless"): the line is the
  // record, its place and tonight. What a team this good would be expected to win stays on the Team situations page.
  const head = `${u.team} is ${u.short}${place}${on ? `${place ? "," : ""} and ${on}` : ""}`;
  // 0.298.0 (ruling 2): a situation known before the game that tonight is not (a road record at home, a record against
  // the best teams against a team that isn't one) says so: applies false, which the ranking weighs down (briefing.js
  // APPLY.no). A clutch, close or overtime record stays unknown (null).
  const known = game && game.opp && (/^(?:home|road|vsAbove|vs500|vsBelow|vsEast|vsWest|vsDiv)$/.test(u.key) || /^vsTop\d$/.test(u.key));
  const cal = game && game.date ? calendarFits(u.key, game.date) : null;   // 0.337.0: a month record in its month applies too
  return { text: head, applies: on || cal ? true : known || cal === false ? false : null, out: L && enough ? { place: L.place, of: L.of } : null };
}

/**
 * Games a team needs in a situation for its own place among the league's records to be found. 0.333.2 (the 12/14/26 review,
 * finding 13: "BOS is 15-3 against the East, the 3rd-best such record in the NBA" with LAL 6-0, GSW 4-0 and PHX 2-0 ahead
 * of it): the floor only decides who gets a place. Every team with a game there is counted in everyone's place.
 */
export const LEAGUE_MIN = 3;
/** Games a team needs in a situation before its place among the league's is said or counted (3-0 is too few to be "the best"). */
export const LEAGUE_SAY = 5;
/**
 * Where a team's record in one situation sits among every team's (0.263.0). The worst is the lowest winning percentage; among
 * winless teams, the one with the most losses (0-11 is worse than 0-8), and the same at the other end for unbeaten ones.
 *   -> { place, of, tied, next: [{ team, w, l }] } (place 1 = the worst when direction is "worse", the best when "better";
 *      next: the team or tied teams just behind it; of: every team with a game there), or null when the team has under
 *      LEAGUE_MIN games there.
 */
export function leaguePlace(teams, key, team, direction) {
  const rows = Object.entries(teams).map(([t, x]) => ({ team: t, w: x.splits?.[key]?.w ?? 0, l: x.splits?.[key]?.l ?? 0 })).filter((r) => r.w + r.l >= 1);
  const me = rows.find((r) => r.team === team);
  if (!me || me.w + me.l < LEAGUE_MIN) return null;
  const worse = direction === "worse", pct = (r) => r.w / (r.w + r.l);
  // more extreme first: by percentage, then (only at 0 or 1, where the percentage can't separate them) by games
  const cmp = (a, b) => (worse ? pct(a) - pct(b) : pct(b) - pct(a)) || ((pct(a) === 0 || pct(a) === 1) ? (b.w + b.l) - (a.w + a.l) : 0);
  const ahead = rows.filter((r) => cmp(r, me) < 0).length, level = rows.filter((r) => r !== me && cmp(r, me) === 0).sort((a, b) => b.w + b.l - (a.w + a.l) || a.team.localeCompare(b.team)).map(({ team: t, w, l }) => ({ team: t, w, l })), tied = level.length;
  const behind = rows.filter((r) => cmp(r, me) > 0).sort(cmp), next = behind.filter((r) => cmp(r, behind[0]) === 0).map(({ team: t, w, l }) => ({ team: t, w, l }));
  return { place: ahead + 1, of: rows.length, tied, level, next };
}

export function computeSituations(rows, { through = null } = {}) {
  const tg = teamGames(rows).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const overall = {};
  for (const g of tg) add((overall[g.team] ??= rec()), g.win);
  // Over, at or under .500: "above" / "even" / "below" (null for 0-0).
  const side = (r) => (!r || r.w + r.l === 0 ? null : r.w > r.l ? "above" : r.w === r.l ? "even" : "below");
  const KEY = { above: "vsAbove", even: "vs500", below: "vsBelow" };
  // Each opponent's record going into the game (games before that date; no team plays twice in a day).
  const thenRec = new Map(), run = {};
  const dates = [...new Set(tg.map((g) => g.date))].sort();
  for (const d of dates) {
    const day = tg.filter((g) => g.date === d);
    for (const g of day) thenRec.set(g, { ...(run[g.opp] || rec()) });
    for (const g of day) add((run[g.team] ??= rec()), g.win);
  }
  // Best records now: rank by win %, then wins; ties at the cutoff are all in.
  const ranked = Object.keys(overall).sort((x, y) => pct(overall[y]) - pct(overall[x]) || overall[y].w - overall[x].w);
  const topSet = (n) => {
    if (ranked.length < n) return new Set(ranked);
    const cut = pct(overall[ranked[n - 1]]);
    return new Set(ranked.filter((t) => pct(overall[t]) >= cut));
  };
  const tops = { 3: topSet(3), 4: topSet(4), 5: topSet(5) };

  const keysOf = (g) => {
    const k = ["all"];
    if (g.home) k.push("home");
    if (g.road) k.push("road");
    k.push(KEY[side(overall[g.opp])]);
    const then = side(thenRec.get(g));
    if (then) k.push(`${KEY[then]}Then`);
    for (const n of [3, 4, 5]) if (tops[n].has(g.opp)) k.push(`vsTop${n}`);
    if (g.clutch) k.push("clutch");
    if (Math.abs(g.margin) <= 3) k.push("close");
    if (g.ot) k.push("ot");
    if (Math.abs(g.margin) >= 10) k.push("ten");
    if (DIV_OF[g.opp]) k.push(EAST.has(DIV_OF[g.opp]) ? "vsEast" : "vsWest");
    if (DIV_OF[g.opp] && DIV_OF[g.opp] === DIV_OF[g.team]) k.push("vsDiv");
    if (g.date) { k.push(`dow${new Date(`${g.date}T12:00:00Z`).getUTCDay()}`); k.push(`mon${g.date.slice(5, 7)}`); }
    if (g.half != null) k.push(g.half > 0 ? "leadHalf" : g.half < 0 ? "trailHalf" : "tiedHalf");
    if (g.after3 != null) k.push(g.after3 > 0 ? "lead3" : g.after3 < 0 ? "trail3" : "tied3");
    return k;
  };

  const teams = {}, league = {};
  for (const g of tg) {
    const t = (teams[g.team] ??= { splits: {}, games: [], byKey: {} });
    for (const k of keysOf(g)) {
      add((t.splits[k] ??= rec()), g.win);
      (t.byKey[k] ??= []).push(g);
      add((league[k] ??= rec()), g.win);
    }
    t.games.push(g);
  }
  const baseline = Object.fromEntries(Object.entries(league).map(([k, r]) => [k, { w: r.w, l: r.l, pct: pct(r) }]));

  const tests = [];
  for (const [team, t] of Object.entries(teams)) {
    const res = t.games.map((g) => (g.win ? "W" : "L"));
    let n = 0; const last = res[res.length - 1];
    for (let i = res.length - 1; i >= 0 && res[i] === last; i--) n++;
    t.streak = last ? `${last}${n}` : null;
    const ten = res.slice(-10);
    t.last10 = { w: ten.filter((x) => x === "W").length, l: ten.filter((x) => x === "L").length };
    const all = t.splits.all;
    t.strength = (all.w + PRIOR) / (all.w + all.l + 2 * PRIOR);
    t.expected = {};
    t.luck = {}; // per situation: chance of a record at least this far from expected
    t.clutchGames = t.games.filter((g) => g.clutch !== null).length; // games whose play-by-play was read
    t.clutchNet = t.games.reduce((a, g) => a + g.clutchNet, 0);
    // 4th quarter: points for and against in period 4 (overtime not included).
    t.q4 = t.games.reduce((acc, g) => { if (g.q4 != null) { acc.games++; acc.pf += g.q4[0]; acc.pa += g.q4[1]; if (g.q4[0] > g.q4[1]) acc.won++; else if (g.q4[0] < g.q4[1]) acc.lost++; } return acc; }, { games: 0, pf: 0, pa: 0, won: 0, lost: 0 });
    t.flags = [];
    for (const [k, r] of Object.entries(t.splits)) {
      if (k === "all" || !PHRASE[k]) continue;
      const n = r.w + r.l, p0 = baseline[k]?.pct;
      if (p0 == null || p0 <= 0 || p0 >= 1) continue;
      const pe = expit(logit(p0) + logit(t.strength));
      t.expected[k] = Math.round(pe * n * 10) / 10;
      if (n < 3) continue;
      const hi = r.w / n > pe;
      const tail = binomTail(r.w, n, pe, hi);
      t.luck[k] = { p: tail, direction: hi ? "better" : "worse" };
      if (k.endsWith("Then")) continue; // shown, not flagged: the same games as the "now" splits
      const item = {
        team, key: k, w: r.w, l: r.l, baseline: p0, expectedPct: pe, expectedWins: t.expected[k], p: tail, direction: hi ? "better" : "worse",
        text: `${r.w}-${r.l} ${PHRASE[k]}: a team this good would win about ${t.expected[k]} of ${n} (league-wide, teams win ${Math.round(p0 * 100)}% of those)`,
        // 0.65 (the user: "incorporate the actual games… so I can see when and where"): the short line and its games.
        short: `${r.w}-${r.l} ${PHRASE[k]}`,
        list: (t.byKey[k] || []).map((g) => ({ d: g.date, opp: g.opp, home: g.home, road: g.road, w: g.win, pf: g.pf, pa: g.pa, ot: g.ot })),
      };
      // Calendar splits (0.80) say nothing about tonight and add 14 more chances of a fluke: they are listed only when
      // they clear a bar five times stricter than the others.
      const cal = /^(?:dow|mon)/.test(k);
      if (cal) { item.cal = true; if (tail <= CAL_P) tests.push(item); } else tests.push(item);
      if (n < MIN_GAMES || tail > (cal ? ALPHA / 2 : ALPHA)) continue;
      t.flags.push({
        key: k, w: r.w, l: r.l, baseline: p0, expectedPct: pe, expectedWins: t.expected[k], p: tail, direction: hi ? "better" : "worse",
        text: `${r.w}-${r.l} ${PHRASE[k]}: a team this good would win about ${t.expected[k]} of ${n} (league-wide, teams win ${Math.round(p0 * 100)}% of those)`,
      });
    }
    t.flags.sort((a, b) => a.p - b.p);
    t.games = undefined;
    t.byKey = undefined;
  }
  // The most unusual records league-wide, flagged or not: early in the season
  // few reach the 1% bar, and these are the ones closest to it. Each carries
  // its chance of happening by luck, so the page can say how strong it is.
  const unusual = tests.filter((x) => x.p < 0.1).sort((a, b) => a.p - b.p).slice(0, 20);
  // 0.263.0 (the user, 12/6, of "LAC is 0-11 against teams over .500": "it's clearer the worst mark of any team given the
  // data"): where each of these records sits among every team's in the same situation (the team itself needs LEAGUE_MIN games; every team with a game is counted).
  for (const u of unusual) u.league = leaguePlace(teams, u.key, u.team, u.direction);
  const topTeams = Object.fromEntries([3, 4, 5].map((n) => [n, [...tops[n]]]));
  return { through, games: rows.length, baseline, teams, unusual, topTeams, labels: LABEL };
}
