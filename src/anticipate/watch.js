import { isMinorPass, isSiteOnlyPass } from "../records/notable.js";
import { trackMilestones } from "../registry/track.js";
import { makeSampler, simulate } from "./model.js";
import { importance, passPlace } from "./importance.js";
import { sameName } from "../notes/names.js";

/**
 * The Watch List for one team's notes: every live milestone with
 *   - how likely it is tonight, and within the next 3 / 5 games
 *   - the expected game and date it falls (median)
 *   - how much it matters (importance 0-100, with reasons)
 *   - whether it is publishable (status ok, sources agree, still live)
 *
 * Inputs it gathers (all through the ESPN client, cached):
 *   - this season's box scores for the team: recent form, starts, DNPs
 *   - last season's game log for players with few games this season
 *   - the league injury feed (Out -> 0%, Day-To-Day -> at most 60%)
 *   - the schedule: tonight and the next games, with dates
 *
 * Never throws: anything it can't compute is reported on the item.
 */

const HORIZON = 15;          // games ahead
const RECENT = 20;           // games of form used
const DTD_CAP = 0.6;         // Day-To-Day: chance of playing at most this
const MIN_LINES = 8;         // fewer recent games than this -> "low" confidence
const MAX_PLAY = 0.97;       // late scratches and early exits happen: never 100%

/** A DNP that counts against a player's chance to play: the coach's call (or no reason given), not an absence. */
export const isBenched = (reason) => !reason || /coach/i.test(reason);

const seasonEndYear = (iso) => { const [y, m] = iso.split("-").map(Number); return m >= 8 ? y + 1 : y; };

const STARTER_PLAY = 0.95;   // listed in tonight's starting five: very likely to play
const START_IF_LISTED = { Confirmed: 0.98, Expected: 0.85 };

/** Tonight's NBA injury report grade -> the most his chance to play tonight can be (0.141.2; the record chases use
 *  the same, src/records/guide.js TONIGHT_CAP). Probable and Available: no cap. */
export const REPORT_CAP = { Out: 0, Doubtful: 0.25, Questionable: 0.6 };

/** His row on tonight's NBA report for this team, if the report lists him. */
export function reportRow(report, team, player) {
  return (report?.rows || []).find((r) => r.team === team && sameName(r.name, player)) || null;
}

export async function buildWatch({ team, notesDate, milestones, espn, today, sims = 4000, nba = null, verified = null, guideBase = null, report = null, rivalOf = null }) {
  const tracked = await trackMilestones({ team, notesDate, milestones, espn, nba, today, verified, guideBase });
  const warnings = [...tracked.warnings], problems = [...tracked.problems];
  let tonightGame = null;
  const result = (items) => ({ team, today, notesDate, tonightGame, items, games: tracked.games, warnings, problems });

  const teams = await espn.teams();
  const espnTeam = teams.ok ? teams.data.ids[team] : null;
  const schedule = espnTeam ? await espn.schedule(espnTeam) : { ok: false, error: "no team" };
  if (!schedule.ok) { problems.push(`schedule unavailable: ${schedule.error}`); return result(tracked.milestones.map((m) => ({ ...base(m), note: "no schedule" }))); }

  const regular = schedule.data.games.filter((g) => g.seasonType === 2 && g.date);
  // 0.72.2: today's game stays "tonight" once it is final, and out of the form: the list is the pre-game view all day.
  const upcoming = regular.filter((g) => g.date >= today && (!g.final || g.date === today)).slice(0, HORIZON);
  const played = regular.filter((g) => g.final && g.date < today).slice(-RECENT);
  const tonight = upcoming[0]?.date === today ? upcoming[0] : null;
  if (tonight) tonightGame = { id: tonight.id, start: tonight.start, teams: tonight.teams, home: tonight.home, away: tonight.away };

  // This season's box scores (most recent first).
  const boxes = [];
  for (const g of [...played].reverse()) {
    const b = await espn.box(g.id);
    if (b.ok && b.data.final) boxes.push({ date: g.date, box: b.data });
    else warnings.push(`box score ${g.date} unavailable`);
  }
  // Tonight's starting lineups from NBA.com (Expected early, Confirmed near tip).
  let lineup = null;
  if (nba && tonight) {
    const lu = await nba.lineups(today);
    if (lu.ok) lineup = lu.data.games.map((g) => g.teams[team]).find(Boolean) || null;
    else warnings.push(`lineups unavailable: ${lu.error}`);
  }
  const inj = await espn.injuries();
  if (!inj.ok) warnings.push(`injury feed unavailable (${inj.error}); everyone assumed available`);
  const injuries = inj.ok ? inj.data.players : {};

  const lastSeason = seasonEndYear(today) - 1;
  const formCache = new Map();
  // Games he has played this season: the box scores read here cover the team's last 20; past that, his ESPN game log.
  const teamPlayed = regular.filter((g) => g.final && g.date < today).length;
  async function playedThisSeason(id) {
    const inBoxes = boxes.filter(({ box }) => box.players.find((p) => p.id === id)?.played).length;
    if (teamPlayed <= boxes.length) return inBoxes;
    const log = await (espn.gameLogNow || espn.gameLog)(id, seasonEndYear(today));
    if (!log.ok) return inBoxes;
    return log.data.types.filter((t) => /regular season/i.test(t.name) && !t.playIn).flatMap((t) => t.games).filter((g) => g.date == null || String(g.date).slice(0, 10) < today).length;
  }
  async function formOf(id) {
    if (formCache.has(id)) return formCache.get(id);
    const lines = [];
    for (const { box } of boxes) {
      const l = box.players.find((p) => p.id === id);
      if (l?.played) lines.push({ stats: l.stats, started: l.started });
    }
    let source = `${lines.length} games this season`;
    if (lines.length < RECENT) {
      const log = await espn.gameLog(id, lastSeason);
      if (log.ok) {
        const reg = log.data.types.filter((t) => /regular season/i.test(t.name) && !t.playIn).flatMap((t) => t.games);
        const extra = reg.slice(0, RECENT - lines.length).map((g) => ({ stats: g.stats, started: null }));
        if (extra.length) { lines.push(...extra); source += ` + ${extra.length} from ${lastSeason - 1}-${String(lastSeason).slice(2)}`; }
      }
    }
    // Box-score-only stats (dreb/oreb) for last season's games: share of rebounds from this season's games.
    const withSplit = lines.filter((l) => Number.isFinite(l.stats.dreb) && l.stats.reb > 0);
    const dShare = withSplit.length ? withSplit.reduce((a, l) => a + l.stats.dreb, 0) / withSplit.reduce((a, l) => a + l.stats.reb, 0) : null;
    for (const l of lines) {
      if (!Number.isFinite(l.stats.dreb) && dShare != null && Number.isFinite(l.stats.reb)) {
        l.stats = { ...l.stats, dreb: Math.round(l.stats.reb * dShare), oreb: l.stats.reb - Math.round(l.stats.reb * dShare) };
      }
    }
    // How often he has played in the team's recent games he was available for. Coach's decisions count against him;
    // games ESPN marks missed for an injury, illness, suspension or personal reason do not (0.141.1: Steven Adams
    // came back 11/15 after 8 games out with a soleus strain and was given 20% for "2 of 10").
    const recentTen = boxes.slice(0, 10);
    const avail = recentTen.map(({ box }) => box.players.find((p) => p.id === id)).filter((l) => l && (l.played || isBenched(l.dnpReason)));
    const playedTen = avail.filter((l) => l.played).length;
    const pBase = Math.min(MAX_PLAY, avail.length >= 3 ? Math.max(0.05, playedTen / avail.length) : 0.9);
    const f = { lines, source, pBase, sample: makeSampler(lines) };
    formCache.set(id, f);
    return f;
  }

  const items = [];
  for (const m of tracked.milestones) {
    const it = base(m);
    items.push(it);
    const t = m.tracking || {};
    if (!t.espnId || t.need == null) { it.note = t.status === "off-roster" ? "not live" : "can't project (no player match or no need)"; continue; }
    if (t.reached) {
      if (t.delta > 0) { it.reached = true; it.note = `reached in the ${t.gamesSince} game(s) since the notes`; }
      else if (t.corrected) { it.stale = true; it.note = `already passed: the notes' total was last season's (${t.corrected.from}); now ${t.current} vs ${t.target}`; }
      else { it.stale = true; it.note = `the notes list a mark he had already passed (${t.current} vs ${t.target})`; }
      continue;
    }
    if (!upcoming.length) { it.note = "no upcoming games"; continue; }
    // 0.244.0 (the user, 12/4: "he has played 21 games already this season. why is this displaying"): a list of a season's
    // first N games ("3FGM through 20 games") is a chase only while he has played fewer than N; after that his total on
    // it is frozen and nothing he does tonight counts.
    const windowN = gameWindow(m.qualifier);
    if (windowN != null) {
      const gp = await playedThisSeason(t.espnId);
      if (gp >= windowN) { it.stale = true; it.note = `the list counts a season's first ${windowN} games; he has played ${gp}`; continue; }
    }
    const f = await formOf(t.espnId);
    if (!f.lines.length) { it.note = "no recent games to project from"; continue; }
    const injury = injuries[t.espnId] || null;
    const listed = lineup ? lineup.find((p) => sameName(p.name, m.player)) : null;
    const lineupFinal = !!lineup?.length && lineup.every((p) => p.lineupStatus === "Confirmed");
    // Tonight: the NBA's report when today's has been read and lists his team's game; he is matched by name. Listed:
    // its grade caps him. Not listed: available, unless ESPN has him Out (a name the match missed, or a report that
    // left him off; Out stands). No report for his game: ESPN's feed, as before.
    const reportHasGame = !!report && tonight && report.rows.some((r) => r.team === team);
    const nbaRow = reportHasGame ? reportRow(report, team, m.player) : null;
    let pTonight;
    if (nbaRow) pTonight = REPORT_CAP[nbaRow.status] != null ? Math.min(f.pBase, REPORT_CAP[nbaRow.status]) : f.pBase;
    else if (reportHasGame && injury?.status !== "Out") pTonight = f.pBase;
    else pTonight = injury?.status === "Out" ? 0 : injury?.status === "Day-To-Day" ? Math.min(f.pBase, DTD_CAP) : f.pBase;
    // A listed starter plays, unless ESPN has him Out (then the conflict is shown, Out wins).
    // A projected ("Expected") lineup doesn't lift a cap the report put on him (it often lists a Questionable man by
    // default); a confirmed one does (0.141.2: Watson and Murphy, Questionable on the 7 PM report, went to 95% on a projection).
    if (listed && injury?.status !== "Out" && nbaRow?.status !== "Out" && (listed.lineupStatus === "Confirmed" || !(nbaRow && REPORT_CAP[nbaRow.status] != null)))
      pTonight = Math.max(pTonight, STARTER_PLAY);
    const pStartTonight = listed ? START_IF_LISTED[listed.lineupStatus] ?? null : lineupFinal ? 0.02 : null;
    // Out with a return date: 0 until then.
    const games = upcoming.map((g, i) => {
      let p = i === 0 ? pTonight : f.pBase;
      if (injury?.status === "Out" && injury.returnDate && g.date < injury.returnDate && !(i === 0 && nbaRow)) p = 0;   // tonight: the NBA's report, when it lists him
      return { date: g.date, pPlay: p, pStart: i === 0 && tonight ? pStartTonight : null };
    });
    // 0.146.0: the man being passed, when he is still adding to his total (src/anticipate/rivals.js). Tonight he adds only
    // if his team plays; after that, at his own rate in each of these games (as the record chases do).
    const rv = rivalOf ? rivalOf({ kind: m.kind, scope: m.scope, team, qualifier: m.qualifier, passing: m.passing, espnId: t.espnId }) : null;
    const rivals = rv ? [{ sample: rv.sample, games: games.map((g, i) => ({ pPlay: i === 0 && tonight ? rv.pTonight : rv.pPlay })) }] : [];
    const sim = simulate({ need: t.need, stat: m.stat, sample: f.sample, games, rivals, sims, seed: hash(`${m.player}|${m.stat}|${t.need}`) });
    if (sim.unknown) { it.note = `no game-by-game data for ${m.stat}`; continue; }
    // The card shows the NBA's grade when the report lists him (ESPN's return date kept), else ESPN's status, unless
    // the report has his game and leaves him off (then he is shown as no one's injury, as he will be treated).
    it.injury = nbaRow ? { status: nbaRow.status, comment: nbaRow.reason || null, returnDate: injury?.returnDate ?? null, from: "nba", asOf: report.asOf }
      : injury && !(reportHasGame && injury.status !== "Out") ? { status: injury.status, comment: injury.comment, returnDate: injury.returnDate, from: "espn" } : null;
    it.pPlayTonight = tonight ? games[0].pPlay : 0;
    if (listed) it.lineup = { status: listed.lineupStatus, position: listed.position };
    if (listed && injury?.status === "Out") it.note = `listed in tonight's starting five but ESPN has him Out`;
    if (listed?.nbaId) it.nbaId = listed.nbaId;
    if (rv) it.rivals = [{ name: rv.name, id: rv.id, team: rv.team, tonight: !!tonight && rv.tonight }];
    it.pTonight = tonight ? round(sim.byGame[0]) : 0;
    it.pNext3 = round(sim.byGame[Math.min(2, sim.byGame.length - 1)]);
    it.pNext5 = round(sim.byGame[Math.min(4, sim.byGame.length - 1)]);
    it.pHorizon = round(sim.byGame[sim.byGame.length - 1]);
    it.horizonGames = upcoming.length;
    if (sim.medianGame != null) it.eta = { game: sim.medianGame + 1, date: upcoming[sim.medianGame].date };
    it.form = { source: f.source, games: f.lines.length, pPlay: round(f.pBase) };
    it.confidence = f.lines.length < MIN_LINES ? "low" : "normal";
  }
  return result(items);

  function base(m) {
    const t = m.tracking || {};
    const imp = importance(m);
    const live = t.status !== "off-roster";
    // 0.168.0 (the user, 11/26, on "Brandon Miller — passes P.J. Washington Jr. in franchise history (3-pointers)":
    // "shouldn't this tell me what place is being passed?"): the Hornets' notes say "for seventh-most in franchise
    // history"; the place was kept as words only, so the card couldn't say it and the rule for which places get a card
    // (franchise: top 3) never saw it. The place is read from the words when no rank is printed.
    const passing = m.passing ? { player: m.passing.player, total: m.passing.total, rank: m.passing.rank ?? (m.kind === "pass" ? passPlace(m) : null), forWhat: m.passing.forWhat } : null;
    return {
      team: m.team, player: t.espnName || m.player, notesName: m.player, espnId: t.espnId || null, nbaId: t.nbaId || null, origin: m.origin || "notes", stat: m.stat, label: m.label, kind: m.kind, scope: m.scope,
      target: t.target ?? m.target, current: t.current ?? m.current, need: t.need ?? m.need,
      passing,
      ...(m.qualifier ? { qualifier: m.qualifier } : {}),   // 0.142.3: a subset list ("by a teen"); its label says so
      importance: imp.score, why: imp.reasons,
      status: m.status, checks: m.checks || [], tracking: t.status || null,
      publishable: live && m.status === "ok" && t.status !== "disagrees",
      source: m.sources?.[0]?.text || null,
      ...(isMinorPass({ kind: m.kind, scope: m.scope, stat: m.stat, passing }) || (m.kind === "round" && ATTEMPTS.has(m.stat)) ? { minor: true } : {}),   // 0.64; 0.227.0 attempts
      ...(isSiteOnlyPass({ kind: m.kind, scope: m.scope, stat: m.stat, passing }) ? { siteOnly: true } : {}),   // 0.142: points 51st-100th
    };
  }
}

const round = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
/** "through 20 games", "through the first 20 games", "first 20 games" -> 20; any other qualifier -> null. */
export function gameWindow(q) {
  const m = /\b(?:through (?:the |his )?(?:first )?|first )(\d+) games\b/i.exec(String(q || ""));
  return m ? +m[1] : null;
}
// 0.227.0 (the user, 12/3, of "Matas Buzelis: 2 field goal attempts from 1,750" under Likely tonight: "do field goal
// attempts matter? find out"): a round number of attempts or fouls counts tries, not something done. They came onto the
// list only because Chicago's, Boston's and Orlando's notes print them as columns of a career table; importance.js already
// weighted them 0.15 ("rarely news"), yet on a three-game night a 96% chance put one second. Like a minor pass it stays in
// the full list and off Likely tonight, Coming up and the storylines. A pass on an all-time attempts list is kept.
export const ATTEMPTS = new Set(["fga", "fta", "fg3a", "pf"]);
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Order for the page: tonight's likely ones by chance x importance, then the rest by when. */
export function rank(items) {
  const live = items.filter((i) => i.pHorizon > 0 || i.reached);
  const tonight = live.filter((i) => i.pTonight >= 0.05).sort((a, b) => b.pTonight * b.importance - a.pTonight * a.importance);
  const soon = live.filter((i) => !tonight.includes(i) && i.eta).sort((a, b) => a.eta.game - b.eta.game || b.importance - a.importance);
  return { tonight, soon };
}
