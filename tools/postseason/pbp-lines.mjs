/**
 * A box score by period from ESPN's play-by-play (0.277.0).
 *
 * Why: ESPN has no box score for some games (the six play-in games of 2021), and no box score says what a player
 * did in one quarter or half, which is how the NBA's guides print many records. The plays say both.
 *
 *   periodLines(game) -> { players: { [id]: { id, name, side, per: { [period]: line }, game: line } },
 *                          teams: { home: { per, game, teamOnly }, away: { … } }, periods, lineupOk, heaves, notes }
 *   teams[side].per / .game are the players' lines added up; teamOnly[period] = { tov, fga, fg3a } is what the team is
 *   charged with and no player is (a team turnover; from 2025-26 a missed end-of-period heave).
 *   line: { sec, pts, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, reb, ast, tov, stl, blk, pf }
 *   game: a raw file kept by tools/postseason/pull-espn.mjs --plays ({ header, boxscore, plays })
 *
 * What counts as what (checked against every play-in game that does have a box score: tools/postseason/build-playin.mjs
 * prints how many player lines differ, stat by stat):
 *   a field goal try  a shooting play worth 2 or 3 (3 when ESPN's points attempted is 3 or the words say "three point")
 *   an assist         the second player named on a made field goal, when he is a teammate
 *   a block           the second player named on a missed field goal whose words say "blocks"
 *   a free throw      a shooting play worth 1, or a play typed "Free Throw …"
 *   a rebound         a play typed "Offensive Rebound" / "Defensive Rebound" with a player named (team rebounds name none)
 *   a turnover        a play whose type or words say "turnover", or typed as a violation with the ball (travelling,
 *                     double dribble, …), with a player named; "(X steals)" in the words gives X a steal
 *   a personal foul   a play typed "… Foul" or "Offensive Charge" that is not a technical and not the turnover that
 *                     goes with an offensive foul
 *   seconds played    who is on the floor is worked out as src/espn/pbp.js does it: on at a period's start if his first
 *                     event in it is anything but entering; substitutions after that. `lineupOk` is false when a side
 *                     doesn't have five at some moment: minutes are then not to be trusted (the counts still are).
 */
export const LINE_KEYS = ["sec", "pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "reb", "ast", "tov", "stl", "blk", "pf"];
const blank = () => Object.fromEntries(LINE_KEYS.map((k) => [k, 0]));
const clockSec = (s) => { const m = /^(\d+):(\d{1,2})(?:\.\d+)?$/.exec(String(s ?? "").trim()); if (m) return Number(m[1]) * 60 + Number(m[2]); const n = Number(s); return Number.isFinite(n) && String(s ?? "").trim() !== "" ? n : null; };
const isSub = (p) => /substitution/i.test(p.type) || / enters the game for /i.test(p.text);
const VIOLATION = /^(traveling|travelling|double dribble|palming|carrying|discontinue dribble|back ?court|offensive goaltending|illegal assist|basket from below|inbound|step out of bounds|punched ball|swinging elbows|[358][- ]second)/i;   // a kicked ball or a defender's lane violation is no turnover
const isTurnover = (p) => /turnover/i.test(p.type) || /\bturnover\b/i.test(p.text) || VIOLATION.test(p.type) || /\((.+) steals\)/i.test(p.text);
const isFoul = (p) => (/\bfoul\b/i.test(p.type) || /^offensive charge$/i.test(p.type)) && !/technical|turnover|defensive 3|delay/i.test(p.type);

export function periodLines(game) {
  const comp = game.header?.competitions?.[0] || {}, sideOfTeam = {};
  for (const c of comp.competitors || []) sideOfTeam[String(c.team?.id ?? c.id)] = c.homeAway;
  const who = {}, notes = [];
  for (const blk of game.boxscore?.players || []) {
    const side = sideOfTeam[String(blk.team?.id)];
    for (const a of blk.statistics?.[0]?.athletes || []) { const id = String(a.athlete?.id ?? ""); if (id) who[id] = { id, name: a.athlete?.displayName || null, side, per: {}, game: blank() }; }
  }
  const plays = game.plays || [];
  const line = (id, per) => (who[id].per[per] ||= blank());
  const add = (id, per, k, n = 1) => { if (!who[id]) return; line(id, per)[k] += n; who[id].game[k] += n; if (k === "oreb" || k === "dreb") { line(id, per).reb += n; who[id].game.reb += n; } };
  // on the floor at the start of each period
  const starters = {}, seen = {};
  for (const p of plays) {
    const per = p.per; starters[per] ||= new Set(); seen[per] ||= new Set();
    if (isSub(p)) { const [inId, outId] = p.who; if (outId && !seen[per].has(outId)) starters[per].add(outId); if (inId) seen[per].add(inId); if (outId) seen[per].add(outId); continue; }
    for (const id of p.who) if (who[id] && !seen[per].has(id)) { starters[per].add(id); seen[per].add(id); }
  }
  // what the team is charged with and no player is: a team turnover (a shot-clock violation), a missed heave (2025-26 on)
  const teamOnly = { home: {}, away: {} };
  const bump = (side, q, k) => { const t = (teamOnly[side][q] ||= { tov: 0, fga: 0, fg3a: 0 }); t[k]++; };
  let per = 0, clock = null, on = new Set(), lineupOk = true;
  const periods = new Set(), heaves = {};
  for (const p of plays) {
    const sec = clockSec(p.clock);
    if (p.per !== per) { per = p.per; on = new Set(starters[per] || []); clock = per >= 5 ? 300 : 720; }
    periods.add(per);
    if (sec != null && clock != null && clock > sec) {
      const h = [...on].filter((id) => who[id]?.side === "home").length, a = [...on].filter((id) => who[id]?.side === "away").length;
      if (h !== 5 || a !== 5) lineupOk = false;
      for (const id of on) add(id, per, "sec", clock - sec);
    }
    if (sec != null) clock = sec;
    if (isSub(p)) { const [inId, outId] = p.who; if (outId) on.delete(outId); if (inId) on.add(inId); continue; }
    const a = p.who[0], b = p.who[1];
    if (!a || !who[a]) { const side = sideOfTeam[String(p.team ?? "")]; if (side && isTurnover(p)) bump(side, per, "tov"); continue; }   // a team turnover: no player is charged
    const ft = /^free throw/i.test(p.type) || (p.shot && p.tried === 1);
    if (ft) { add(a, per, "fta"); if (p.score) { add(a, per, "ftm"); add(a, per, "pts", 1); } }
    else if (p.shot && (p.tried >= 2 || /makes|misses|blocks/i.test(p.text))) {
      // A three: a made shot worth 3; a miss ESPN marks as a 3-point try or calls a three in words. Before 2025 ESPN gives no
      // points attempted and leaves "three point" out of some misses ("misses 26-foot step back jumpshot"): there the distance
      // decides, 24 feet or more a three, and a miss from 22 or 23 feet with no word either way is counted a two and noted.
      const feet = Number((/(\d+)-foot/.exec(p.text) || [])[1]);
      const three = p.score ? p.value === 3 : p.tried === 3 || /three point/i.test(p.text) || (p.tried === 0 && feet >= 24 && !/two point/i.test(p.text));
      if (!p.score && p.tried === 0 && !three && (feet === 22 || feet === 23) && !/two point/i.test(p.text)) notes.push(`${who[a].name}: a miss from ${feet} feet with no word on two or three (Q${per} ${p.clock})`);
      // 2025-26 on: a missed heave at the end of a period is the team's try, not the player's (ESPN types it "Heave …").
      if (!p.score && /^heave/i.test(p.type)) { heaves[who[a].side] = (heaves[who[a].side] || 0) + 1; bump(who[a].side, per, "fga"); if (three) bump(who[a].side, per, "fg3a"); continue; }
      add(a, per, "fga"); if (three) add(a, per, "fg3a");
      if (p.score) { add(a, per, "fgm"); if (three) add(a, per, "fg3m"); add(a, per, "pts", three ? 3 : 2); if (b && who[b] && who[b].side === who[a].side) add(b, per, "ast"); }
      else if (b && who[b] && / blocks /i.test(p.text)) add(b, per, "blk");
    } else if (/^offensive rebound$/i.test(p.type)) add(a, per, "oreb");
    else if (/^defensive rebound$/i.test(p.type)) add(a, per, "dreb");
    else if (isTurnover(p)) { add(a, per, "tov"); if (b && who[b] && /steals\)/i.test(p.text)) add(b, per, "stl"); }
    else if (isFoul(p)) { add(a, per, "pf"); if (/double/i.test(p.type) && b && who[b]) add(b, per, "pf"); }
  }
  const teams = { home: { per: {}, game: blank() }, away: { per: {}, game: blank() } };
  for (const pl of Object.values(who)) {
    if (!pl.side) continue;
    for (const [q, l] of Object.entries(pl.per)) { const t = (teams[pl.side].per[q] ||= blank()); for (const k of LINE_KEYS) if (k !== "sec") t[k] += l[k]; }
    for (const k of LINE_KEYS) if (k !== "sec") teams[pl.side].game[k] += pl.game[k];
  }
  // the team's own line: its players' plus what only the team is charged with (kept apart as `teamOnly`, period by period)
  for (const side of ["home", "away"]) teams[side].teamOnly = teamOnly[side];
  return { players: who, teams, periods: [...periods].filter((q) => q > 0).sort((x, y) => x - y), lineupOk, heaves, notes };
}

/** A line over several periods (a half: [1, 2] or [3, 4]). */
export function sumLines(perLines, periods) {
  const out = blank();
  for (const q of periods) { const l = perLines[q]; if (l) for (const k of LINE_KEYS) out[k] += l[k]; }
  return out;
}
