/**
 * Award eligibility: the games-played rule (0.144.0; the user, 11/23, with CBA Article XXIX, Section 6: "we'll need a
 * countdown for players who are tracking for awards who may not be eligible because of the games played rule").
 *
 * The rule, as written. MVP, Defensive Player of the Year, Most Improved Player, All-NBA (1st, 2nd, 3rd) and
 * All-Defensive (1st, 2nd) need either
 *   (1) 65 regular-season games played, or
 *   (2) 62 games, a "season-ending injury" (a physician picked by the NBA and the players' union says he likely can't play
 *       through May 31), and 85% of his team's games played before that injury.
 * A game counts when he plays 20 minutes. Up to two games a season count at 15 to 19:59.
 * Out of reach of 65 he can still get in two ways, never both in one season: an Award Eligibility Grievance (his team held
 * his games or minutes down to keep him out; only when an award would raise his maximum salary or allow a designated
 * veteran contract or extension; filed within 2 days of the day 65 became impossible, and by 11:59 PM ET the day after the
 * season ends), or an Extraordinary Circumstances Challenge (he'd have reached 65 with the games extraordinary
 * circumstances cost him, counted at 20 minutes each; filed from noon ET on the last day of the regular season to
 * 11:59 PM ET the next day).
 * Rookie of the Year, Sixth Man, Clutch Player and Coach of the Year are not covered.
 *
 * ESPN's box score rounds minutes to the nearest whole minute (measured 11/23 against play-by-play seconds: in 5,529
 * player-games the difference sat between -0.5 and +0.5 minute). So an ESPN "20" can be 19:30 and an ESPN "15" can be
 * 14:30: those two values are settled by the seconds Game Flow rebuilds from the substitutions (`seconds`), and a game
 * with no answer yet is "to check" (counted as ESPN shows it, and said).
 *
 *   classify(min, sec)                    -> { kind: "full" | "short" | "under", how: "box" | "pbp" | "check" }
 *   eligibility({ rows, names, ... })     -> { players: [...], teams: {...}, counts }
 *   eligibilityLines(file, teams, today)  -> Watch List lines for tonight's teams (kind "awards")
 */
import { nameKey } from "../injuries/report.js";
import { md } from "../text.js";

export const NEED = 65, ALT = 62, ALT_SHARE = 0.85, FULL_MIN = 20, SHORT_MIN = 15, SHORT_GAMES = 2, SEASON_GAMES = 82, GRIEVANCE_DAYS = 2;
export const AWARDS = ["mvp", "dpoy", "mip", "allnba", "alldef"];
export const AWARD_LABEL = { mvp: "MVP", dpoy: "DPOY", mip: "Most Improved", allnba: "All-NBA", alldef: "All-Defensive" };
// Kalshi series behind each award (history/kalshi/awards.json, written by scripts/kalshi.js); All-NBA and All-Defensive
// add up their teams: a player can make only one of them.
export const KALSHI_SERIES = { KXNBAMVP: "mvp", KXNBADPOY: "dpoy", KXNBAMIMP: "mip", KXNBA1STTEAM: "allnba", KXNBA2NDTEAM: "allnba", KXNBA3RDTEAM: "allnba", KXNBA1STTEAMDEF: "alldef", KXNBA2NDTEAMDEF: "alldef" };

const PBP_SLACK = 0.55;   // a rebuilt total further than this from ESPN's rounded minute is a reconstruction miss: not used

/** One player-game. min = ESPN's whole minute; sec = play-by-play seconds (undefined: no Game Flow file yet; null: no good answer). */
export function classify(min, sec) {
  const m = Number(min) || 0;
  const usable = Number.isFinite(sec) && Math.abs(sec / 60 - m) <= PBP_SLACK;
  if (m === FULL_MIN || m === SHORT_MIN) {
    if (usable) return { kind: sec >= FULL_MIN * 60 ? "full" : sec >= SHORT_MIN * 60 ? "short" : "under", how: "pbp", sec: Math.round(sec) };
    return { kind: m === FULL_MIN ? "full" : "short", how: "check", why: sec === undefined ? "nofile" : "miss" };
  }
  return { kind: m > FULL_MIN ? "full" : m > SHORT_MIN ? "short" : "under", how: "box" };
}

const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** The injury report's reason, sorted for the "missed" breakdown. */
export function reasonKind(reason) {
  const r = String(reason || "");
  if (/G League/i.test(r)) return "gleague";
  if (/Suspension/i.test(r)) return "suspension";
  if (/Rest\b/i.test(r)) return "rest";
  if (/Personal|Not With Team/i.test(r)) return "personal";
  if (/Injury|Illness|Concussion/i.test(r)) return "injury";
  return "other";
}

/** Kalshi's award prices, by player name: { key: { mvp, dpoy, mip, allnba, alldef } } in cents (chance in points). */
export function awardStakes(awardsFile) {
  const out = {};
  for (const [series, list] of Object.entries(awardsFile?.series || {})) {
    const a = KALSHI_SERIES[series]; if (!a) continue;
    for (const m of list || []) {
      if (!m?.name || !(m.p > 0)) continue;
      const k = nameKey(m.name), s = (out[k] ??= {});
      s[a] = Math.min(99, (s[a] || 0) + m.p);
    }
  }
  return out;
}

/**
 * rows:     the results store's games (each with pl, and z for 0-minute appearances), regular season only
 * names:    espn id -> name
 * current:  docs/data/rosters.json `changes` (a player whose team changed since his last game: { team | null, since })
 * seconds:  { gameId: { espnId: seconds | null } } for ESPN minutes of 20 and 15 (src/gameflow buildStints)
 * listings: { date: { TRI: [{ id, status, reason }] } } each night's final injury report, matched to ids
 * tonight:  { players: [{ team, name, status, reason }], date } today's injury report (docs/data/injuries.json)
 * awards:   history/kalshi/awards.json (or null)
 * tonightTeams: teams playing today
 * checked:  { gameId: { espnId: { sec, source } } } minutes checked against an outside box score (src/data/minutes-checked.json),
 *           used before the rebuilt seconds (0.144.2: Terrence Shannon Jr. 10/21, 19:43 by Basketball-Reference; ours missed by 2:16)
 * reports:  { date: [{ team, name, status, reason }] } each night's injury report rows, for a priced player with no game
 *           this season (0.144.1: Jimmy Butler III, out all season, had a Kalshi price and no row): his team and reasons
 */
export function eligibility({ rows, names = {}, current = {}, seconds = {}, checked = {}, nbaSeconds = null, listings = {}, tonight = null, awards = null, today, through, seasonEnd = null, tonightTeams = new Set(), reports = {}, stars = {}, listed = {} }) {
  const games = rows.filter((g) => g.pl && g.d <= through).sort((a, b) => a.d.localeCompare(b.d) || String(a.id).localeCompare(String(b.id)));
  const teamDates = {};            // tri -> [date of each game played]
  for (const g of games) for (const t of [g.h, g.a]) (teamDates[t] ??= []).push(g.d);
  const gpBy = (tri, d) => { const L = teamDates[tri] || []; let n = 0; while (n < L.length && L[n] <= d) n++; return n; };
  const P = {};
  for (const g of games) {
    const z = new Set(g.z || []);
    for (const [id, v] of Object.entries(g.pl)) {
      const min = v[2], zero = z.has(id);
      if (!(min > 0) && !zero) continue;                                  // DNP: listed, didn't play
      const team = v[0] === 0 ? g.h : g.a;
      // seconds checked by hand (Basketball-Reference) first, then NBA.com's rotations (exact, 0.151.0), then the rebuild
      const ref = checked[g.id]?.[id]?.sec, nba = nbaSeconds?.[g.id]?.[id];
      const pick = Number.isFinite(ref) ? [ref, "ref"] : Number.isFinite(nba) ? [nba, "nba"] : null;
      const c = zero ? { kind: "under", how: "box" } : pick && (min === FULL_MIN || min === SHORT_MIN || pick[1] === "ref") ? { kind: pick[0] >= FULL_MIN * 60 ? "full" : pick[0] >= SHORT_MIN * 60 ? "short" : "under", how: pick[1], sec: pick[0] } : classify(min, seconds[g.id]?.[id]);
      (P[id] ??= []).push({ d: g.d, id: g.id, team, opp: v[0] === 0 ? g.a : g.h, min, pts: v[3] || 0, ...c });
    }
  }
  const stakes = awardStakes(awards);
  const tonightBy = {};
  if (tonight && (!tonight.date || tonight.date === today)) for (const p of tonight.players || []) tonightBy[`${p.team}|${nameKey(p.name)}`] = { status: p.status, reason: p.reason || null };
  const listedOn = (d, tri, id) => (listings[d]?.[tri] || []).find((x) => x.id === id) || null;

  const players = [];
  for (const [id, apps] of Object.entries(P)) {
    const name = names[id] || id;
    let full = 0, short = 0, under = 0, check = 0, checkLater = 0, q = 0;
    const qAt = {};                                                      // date -> qualifying games through that date
    const border = [];
    for (const a of apps) {
      if (a.kind === "full") { full++; q++; }
      else if (a.kind === "short") { short++; if (short <= SHORT_GAMES) q++; }
      else under++;
      if (a.how === "check") { check++; if (a.why === "nofile") checkLater++; }
      if (a.how !== "box") border.push({ d: a.d, opp: a.opp, min: a.min, ...(a.sec != null ? { sec: a.sec } : {}), counted: a.kind === "full" || (a.kind === "short" && short <= SHORT_GAMES), how: a.how, ...(a.why ? { why: a.why } : {}) });
      qAt[a.d] = q;
    }
    const last = apps[apps.length - 1], moved = current[id];
    const team = moved ? moved.team || null : last.team;
    // team games: the games of each team he played for, from his first game with it to his last (his current team: through today)
    const stints = [];
    for (const a of apps) { const s = stints[stints.length - 1]; if (s && s.team === a.team) s.to = a.d; else stints.push({ team: a.team, from: a.d, to: a.d }); }
    if (team && stints[stints.length - 1].team === team) stints[stints.length - 1].to = through;
    let avail = 0; for (const s of stints) avail += (teamDates[s.team] || []).filter((d) => d >= s.from && d <= s.to).length;
    // games his team played that he didn't count in, and why (his first team's games before his first game count only
    // when he was on its injury report that night: before that he may not have been on the roster)
    const missed = { short: 0, injury: 0, rest: 0, personal: 0, suspension: 0, gleague: 0, other: 0, unlisted: 0 };
    const counted = new Set(); { let s = 0; for (const a of apps) { if (a.kind === "short") s++; if (a.kind === "full" || (a.kind === "short" && s <= SHORT_GAMES)) counted.add(`${a.team}|${a.d}`); } }
    const played = new Set(apps.map((a) => `${a.team}|${a.d}`));
    const span = stints.map((s, i) => ({ ...s, from: i === 0 ? "0000-00-00" : s.from }));
    let earlyListed = 0;
    for (const s of span) for (const d of teamDates[s.team] || []) {
      if (d < s.from || d > s.to || counted.has(`${s.team}|${d}`)) continue;
      const L = listedOn(d, s.team, id);
      if (d < stints[0].from && s === span[0]) { if (!L || /Available/i.test(L.status)) continue; earlyListed++; }
      if (played.has(`${s.team}|${d}`)) missed.short++;
      else if (L && !/Available/i.test(L.status)) missed[reasonKind(L.reason)]++;
      else missed.unlisted++;
    }
    const left = team ? Math.max(0, SEASON_GAMES - (teamDates[team] || []).length) : null;
    const need = Math.max(0, NEED - q);
    const canMiss = left == null ? null : left - need;
    const status = q >= NEED ? "in" : left == null ? "unsigned" : canMiss < 0 ? "out" : "alive";
    // the day 65 went out of reach: walk his team's dates (the team he was with on each date)
    let outSince = null;
    if (status === "out") {
      const dates = [...new Set(stints.flatMap((s) => (teamDates[s.team] || []).filter((d) => d >= (s === stints[0] ? "0000" : s.from) && d <= s.to)))].sort();
      let qq = 0, run = null;
      for (const d of dates) {
        if (qAt[d] != null) qq = qAt[d];
        const t = (stints.find((s) => d >= s.from && d <= s.to) || stints[0]).team;
        const out = qq + (SEASON_GAMES - gpBy(t, d)) < NEED;
        if (out && !run) run = d; else if (!out) run = null;
      }
      outSince = run;
    }
    const totalAvail = avail + earlyListed;
    const rate = totalAvail ? q / totalAvail : 0;
    const pace = left == null ? null : Math.min(q + left, Math.round(q + rate * left));
    const stake = stakes[nameKey(name)] || null;
    const best = stake ? AWARDS.filter((k) => stake[k]).sort((x, y) => stake[y] - stake[x])[0] : null;
    // 0.320.0: who is an award candidate (the rule is above WAYS_IN, below). He has played, or he would not be in P.
    const ppg = apps.length ? apps.reduce((n, a) => n + (a.pts || 0), 0) / apps.length : 0;
    const starYears = Array.isArray(stars[id]) ? stars[id] : [];
    const why = [...(starYears.length ? ["allstar"] : []), ...(marketBar({ stake }) ? ["market"] : []), ...(ppg >= SCORING_PPG && apps.length * 2 >= totalAvail ? ["scoring"] : [])];
    if (!why.length && listed[id]) why.push("listed");
    const inj = team ? tonightBy[`${team}|${nameKey(name)}`] || null : null;
    const row = {
      id, name, team, q, full, short, shortUsed: Math.min(short, SHORT_GAMES), under, check, checkLater, apps: apps.length, teamGames: totalAvail,
      left, need, canMiss, status, pace, rate: Math.round(rate * 1000) / 1000, missed,
      ...(outSince ? { outSince, grievanceBy: addDays(outSince, GRIEVANCE_DAYS) } : {}),
      // out of reach of 65: the 62-game path is open while 62 is still reachable
      ...(status === "out" ? { alt: q + left >= ALT, share: totalAvail ? Math.round((q / totalAvail) * 1000) / 1000 : null } : {}),
      ...(moved ? { was: moved.was || null, moved: moved.since || null } : {}),
      ...(stake ? { stake, best } : {}),
      cand: why.length ? 1 : 0,
      ...(why.length ? { why } : {}),
      ...(starYears.length ? { allStar: starYears } : {}),
      ...(why.includes("scoring") ? { ppg: Math.round(ppg * 10) / 10 } : {}),
      ...(why[0] === "listed" ? { listedAs: listed[id].label || "", listedSince: listed[id].since || null } : {}),
      ...(inj && !/Available/i.test(inj.status) ? { tonight: inj } : {}),
      ...(team && tonightTeams.has(team) ? { plays: 1 } : {}),
      border,
    };
    players.push(row);
  }
  // A player Kalshi prices who hasn't played this season: his team from the latest injury report that lists him; every one of
  // its games is a game he missed. Not on any report: still listed, with no team.
  const seen = new Set(players.map((p) => nameKey(p.name)));
  const dates = Object.keys(reports).filter((d) => d <= through).sort();
  const prettyName = {}; for (const list of Object.values(awards?.series || {})) for (const m of list || []) if (m?.name) prettyName[nameKey(m.name)] ??= m.name;
  for (const [k, stake] of Object.entries(stakes)) {
    if (seen.has(k) || !prettyName[k] || /^tie\b|co-?winners/i.test(prettyName[k])) continue;
    let team = null, name = prettyName[k];
    for (let i = dates.length - 1; i >= 0 && !team; i--) { const r = (reports[dates[i]] || []).find((x) => nameKey(x.name) === k); if (r) { team = r.team; name = r.name; } }
    const L = team ? teamDates[team] || [] : [];
    const missed = { short: 0, injury: 0, rest: 0, personal: 0, suspension: 0, gleague: 0, other: 0, unlisted: 0 };
    for (const d of L) { const r = (reports[d] || []).find((x) => x.team === team && nameKey(x.name) === k); if (r && !/Available/i.test(r.status)) missed[reasonKind(r.reason)]++; else missed.unlisted++; }
    const left = team ? SEASON_GAMES - L.length : null, canMiss = left == null ? null : left - NEED;
    const status = left == null ? "unsigned" : canMiss < 0 ? "out" : "alive";
    const outSince = status === "out" ? L[SEASON_GAMES - NEED] : null;   // the night his team played game 18 without him
    const best = AWARDS.filter((a) => stake[a]).sort((x, y) => stake[y] - stake[x])[0];
    const inj = team ? tonightBy[`${team}|${k}`] || null : null;
    players.push({ id: `kalshi:${k}`, name, team, q: 0, full: 0, short: 0, shortUsed: 0, under: 0, check: 0, checkLater: 0, apps: 0, teamGames: L.length,
      left, need: NEED, canMiss, status, pace: left == null ? null : 0, rate: 0, missed, noGames: 1, cand: 0,   // 0.320.0: no game this season, no place on the list
      ...(outSince ? { outSince, grievanceBy: addDays(outSince, GRIEVANCE_DAYS) } : {}),
      ...(status === "out" ? { alt: left >= ALT, share: L.length ? 0 : null } : {}),
      stake, best, ...(inj && !/Available/i.test(inj.status) ? { tonight: inj } : {}), ...(team && tonightTeams.has(team) ? { plays: 1 } : {}), border: [] });
  }
  const tier = (p) => (p.status === "out" ? 0 : p.status === "alive" ? 1 : 2);
  players.sort((a, b) => tier(a) - tier(b) || (a.canMiss ?? 99) - (b.canMiss ?? 99) || b.q - a.q);
  const teams = Object.fromEntries(Object.entries(teamDates).map(([t, L]) => [t, { gp: L.length, left: SEASON_GAMES - L.length }]));
  const cand = players.filter(isCandidate);
  return {
    players, teams, seasonEnd,
    challengeWindow: seasonEnd ? { from: `${seasonEnd} 12:00 PM ET`, to: `${addDays(seasonEnd, 1)} 11:59 PM ET` } : null,
    counts: { players: players.length, candidates: cand.length, candidatesOut: cand.filter((p) => p.status === "out").length, toCheck: players.reduce((n, p) => n + p.check, 0), toCheckLater: players.reduce((n, p) => n + p.checkLater, 0), borderline: players.reduce((n, p) => n + p.border.length, 0) },
  };
}

// A line is for an award candidate, and only once his margin is thin.
export const LINE_STAKE = 10, LINE_MVP = 3, LINE_MARGIN = 8, LINE_OUT_DAYS = 10;
/**
 * Who is an award candidate (0.320.0). Until 12/11/26 it was the market alone, and the page lost the players it is for:
 * Paolo Banchero counted down 2, 1, 0 unseen (his All-NBA price was 8, the bar 10), Kawhi Leonard was never listed, and
 * Stephen Curry fell off on 12/9 with five games to spare when a quote went from 18 to 5. The user, 12/11: "I want to keep
 * stars. Maybe incorporate anyone who was an all star the last two seasons?"; "we should also account for rookies this
 * season like cam boozer who wouldn't have been an allstar previous season and is battling for all nba"; "What about
 * anyone averaging 23 points per game"; and "Yes" to the rule as put to him:
 *   1. an All-Star in any of the last three seasons (src/data/all-stars.json; STAR_SEASONS), or
 *   2. the market's bar as before (MVP 3, any other covered award 10), or
 *   3. 23 or more points a game with at least half his team's games played (SCORING_PPG), and
 *   4. once listed this season by any of those he stays listed (history/award-candidates.json), and
 *   5. nobody is listed until he has played a game this season.
 * Three seasons, the half of his team's games and "stays listed" were Claude's, put to him in those words.
 */
export const SCORING_PPG = 23, STAR_SEASONS = 3;
export const marketBar = (p) => !!p?.stake && ((p.stake.mvp || 0) >= LINE_MVP || AWARDS.some((k) => (p.stake[k] || 0) >= LINE_STAKE));
export const isCandidate = (p) => (p.cand != null ? !!p.cand : marketBar(p));   // a file from before 0.320.0 has no `cand`
/** The All-Stars of the window for a season: { espn id: [years] } from src/data/all-stars.json. `seasonEnd` is the year the season ends. */
export function starsFor(file, seasonEnd) {
  const out = {};
  for (const [id, p] of Object.entries(file?.players || {})) { const y = (p.years || []).filter((x) => x < seasonEnd && x >= seasonEnd - STAR_SEASONS); if (y.length) out[id] = y; }
  return out;
}
/** The season's list of everyone listed so far, with today's new names: { season, listed: { id: { name, since, label } } }. */
export function keepListed(memo, players, today, seasonEnd) {
  const out = memo && memo.season === seasonEnd ? { ...memo, listed: { ...memo.listed } } : { season: seasonEnd, listed: {} };
  for (const p of players || []) if (p.cand && !out.listed[p.id]) out.listed[p.id] = { name: p.name, since: today, label: stakeText(p) };
  return out;
}
const pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// 0.164.0 (the user, 11/25: "I don't think Kalshi price is needed now"): the award he is in the running for, without the
// market's price. The prices were mostly not chances: on 11/25, 175 of the 204 award prices on file were last trades in
// markets with no live quote (Alex Caruso's "All-Defensive 90%": bid 0, ask 100, no volume), and none of the All-NBA or
// All-Defensive team prices was a live quote. The price still decides who is listed (isCandidate) and is on the Awards page.
// 0.320.0: for a candidate the market does not carry, what put him on the list.
export const stakeText = (p) => {
  if (p.best && (p.cand == null || marketBar(p))) return AWARD_LABEL[p.best];
  if (p.allStar?.length) return `All-Star ${Math.max(...p.allStar)}`;
  if (p.ppg != null && (p.why || []).includes("scoring")) return `${p.ppg.toFixed(1)} points a game`;
  return p.listedAs || (p.best ? AWARD_LABEL[p.best] : "");
};

/** Watch List lines for tonight's teams. */
export function eligibilityLines(file, teams, today) {
  if (!file?.players || (file.today && today && file.today !== today)) return [];
  const out = [];
  for (const p of file.players) {
    if (!p.team || !teams.has(p.team) || !isCandidate(p)) continue;
    const s = p.stake ? Math.max(...AWARDS.map((k) => p.stake[k] || 0)) / 100 : 0;   // 0.320.0: a candidate can have no price
    const sitting = p.tonight && /Out|Doubtful/i.test(p.tonight.status);
    const tn = p.tonight ? ` · ${p.tonight.status.toLowerCase()} tonight${p.tonight.reason ? ` (${p.tonight.reason.replace(/^Injury\/Illness - /, "")})` : ""}` : "";
    if (p.status === "alive" && p.canMiss <= LINE_MARGIN) {
      const after = sitting ? `; ${p.canMiss - 1 < 0 ? "out of reach" : `${p.canMiss - 1} after tonight`}` : "";
      out.push({ team: p.team, player: p.name, kind: "awards", key: `elig|${p.id}`,
        text: `${p.name} (${stakeText(p)}): ${p.canMiss === 0 ? "can't miss another game" : `can miss ${pl(p.canMiss, "more game")}`} and stay award-eligible under the 65-game rule (${p.q} of his team's ${p.teamGames} games counted, ${p.left} left)${tn}${after}`,
        score: Math.min(4.6, 2.4 + s + 0.18 * (LINE_MARGIN - p.canMiss) + (sitting ? 0.4 : 0)) });
    } else if (p.status === "out" && p.outSince && Date.parse(today) - Date.parse(p.outSince) <= LINE_OUT_DAYS * 864e5) {
      out.push({ team: p.team, player: p.name, kind: "awards", key: `elig|${p.id}`,
        text: `${p.name} (${stakeText(p)}) can no longer reach 65 games: out of award eligibility since ${md(p.outSince)} (${p.q} games counted, ${p.left} left)${p.alt ? "; the 62-game season-ending-injury path is still open" : ""}`,
        score: Math.min(4.8, 3.4 + s) });
    }
  }
  return out;
}
