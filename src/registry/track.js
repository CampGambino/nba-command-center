import { nameKey, sameName } from "../notes/names.js";
import { standing } from "../nba/movement.js";

/**
 * Milestone tracking: bring the totals printed in a team's game notes up to
 * date, and check them against a second source.
 *
 * Game notes are written before a game ("entering tonight..."). Totals printed
 * in notes dated D therefore include everything before D. If D's game, or
 * later ones, have been played (stale notes on a back-to-back, or simply the
 * morning after), each player's lines from those box scores are added.
 *
 * Then, where ESPN publishes the same total (career, or seasons with this
 * franchise), the up-to-date number is compared with ESPN's. Agreement is
 * "confirmed"; any difference makes the milestone "review" with both numbers
 * shown. Neither source is assumed right: on 2026-11-09, 9 of 39 Charlotte
 * totals differed by 1-9 and the differences sat in past seasons, not in
 * this season (ESPN's 2026-27 rows matched its box scores exactly). The
 * tiebreaker is NBA.com's own career stats (stats.nba.com, PC collector).
 * Note: ESPN keeps play-in games out of its season rows, as the NBA does.
 *
 * Nothing here throws on bad data: a step that can't be done is reported in
 * `tracking.status` / `tracking.notes`, and the milestone keeps its notes values.
 */

const loose = (s) => nameKey(s).replace(/\./g, "").replace(/\b([a-z]) (?=[a-z]\b)/g, "$1");

/** "g10ast" -> { min: 10, stat: "ast" }; "g30pt" -> { min: 30, stat: "pts" } (the same reading as notes/stats.js). */
const gameCountStat = (key) => { const m = /^g(\d{1,2})(pt|reb|ast|stl|blk|fg3m)$/.exec(key || ""); return m ? { min: Number(m[1]), stat: m[2] === "pt" ? "pts" : m[2] } : null; };

/** One player's contribution to a stat in one box-score line. */
export function statFromLine(stat, line) {
  if (!line || !line.played) return 0;
  const s = line.stats || {};
  if (stat === "gp") return 1;
  if (stat === "gs") return line.started ? 1 : 0;
  const g = gameCountStat(stat); // "g30pt": 30-point games; "g10ast": games with 10+ assists
  if (g) return (s[g.stat] ?? 0) >= g.min ? 1 : 0;
  if (stat === "dd" || stat === "td") {
    const tens = ["pts", "reb", "ast", "stl", "blk"].filter((k) => (s[k] ?? 0) >= 10).length;
    return tens >= (stat === "dd" ? 2 : 3) ? 1 : 0;
  }
  return Number.isFinite(s[stat]) ? s[stat] : null; // null = this stat isn't in the box score
}

/** Stats ESPN's career tables carry as whole-career counts. */
const CAREER_STATS = new Set(["gp", "gs", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "tov", "pf"]);

/**
 * Today's finished game(s) for a team, and whether ESPN's career totals already hold them (0.72.2).
 *
 * The Watch List counts from what a player had entering today's game. ESPN adds a game to its career totals some time
 * after the final horn, so a build that runs after a matinee has to know which side of that moment it is on. Two of
 * today's players settle it: ESPN's season games played against the games in his game log other than today's.
 *
 * @returns {Promise<{ boxes: object[], inEspn: boolean|null, delta: (playerId, stat) => number|null }>}
 */
export async function todayPlayed({ team, espn, schedule, today }) {
  const out = { boxes: [], inEspn: null, delta: () => 0 };
  if (!today || !schedule?.ok) return out;
  const finals = schedule.data.games.filter((g) => g.date && g.date >= today && g.final && g.seasonType === 2);
  for (const g of finals) { const b = await espn.box(g.id); if (b.ok && b.data.final) out.boxes.push({ id: String(g.id), box: b.data }); }
  if (!out.boxes.length) return out;
  out.delta = (playerId, stat) => {
    let d = 0;
    for (const { box } of out.boxes) { const v = statFromLine(stat, box.players.find((p) => p.id === playerId)); if (v === null) return null; d += v; }
    return d;
  };
  if (!espn.career || !(espn.gameLogNow || espn.gameLog)) return out;
  const ids = new Set(out.boxes.map((b) => b.id));
  const season = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 8 ? 1 : 0);
  const mine = out.boxes.flatMap(({ box }) => box.players.filter((p) => p.team === team && p.played))
    .sort((a, b) => (b.stats?.min ?? 0) - (a.stats?.min ?? 0));
  const seen = new Set(), votes = [];
  for (const p of mine) {
    if (seen.has(p.id) || votes.length >= 2) continue;
    seen.add(p.id);
    const [c, log] = await Promise.all([espn.career(p.id), (espn.gameLogNow || espn.gameLog)(p.id, season)]);
    if (!c.ok || !log.ok || !c.data.rows.length) continue;
    const latest = c.data.rows[c.data.rows.length - 1].season;
    const gp = c.data.rows.filter((r) => r.season === latest).reduce((a, r) => a + (r.stats.gp ?? 0), 0);
    const reg = log.data.types.filter((t) => /regular season/i.test(t.name) && !t.playIn).flatMap((t) => t.games);
    if (!reg.length && gp > 1) continue;                       // an empty log says nothing
    const earlier = reg.filter((g) => !ids.has(String(g.id))).length;
    const todays = out.boxes.filter(({ box }) => box.players.some((x) => x.id === p.id && x.played)).length;
    if (gp === earlier + todays) votes.push(true); else if (gp === earlier) votes.push(false);
  }
  out.inEspn = votes.length && votes.every((v) => v === votes[0]) ? votes[0] : null;
  return out;
}

export const SMALL_DIFF = 2; // notes vs ESPN: the guide-plus-season count settles only a bigger difference than this

/**
 * @param {object} p
 * @param {string} p.team        our tricode (the notes' team)
 * @param {string} p.notesDate   YYYY-MM-DD the notes were written for
 * @param {object[]} p.milestones from parseNotes
 * @param {object} p.espn        createEspn(...) or a test double with the same methods
 * @returns {Promise<{ milestones, games, warnings, problems }>}
 */
export async function trackMilestones({ team, notesDate, milestones, espn, nba = null, today = null, verified = null, guideBase = null }) {
  const warnings = [], problems = [];
  const done = (status, note) => ({
    milestones: milestones.map((m) => ({ ...m, tracking: { status, notes: [note] } })),
    games: [], warnings, problems: [...problems, note],
  });

  if (!notesDate) return done("unavailable", "notes date unknown: can't tell which games came after them");
  const teams = await espn.teams();
  if (!teams.ok) return done("unavailable", teams.error);
  warnings.push(...teams.warnings);
  const espnTeam = teams.data.ids[team];
  if (!espnTeam) return done("unavailable", `no ESPN team for ${team}`);

  const [roster, schedule] = await Promise.all([espn.roster(espnTeam), espn.schedule(espnTeam)]);
  if (!roster.ok) return done("unavailable", roster.error);
  if (!schedule.ok) return done("unavailable", schedule.error);
  warnings.push(...roster.warnings, ...schedule.warnings);

  // Games after the notes were written: regular season, on/after the notes date, finished.
  // Regular season only (type 2): preseason (1), playoffs (3) and play-in (5) don't count, as on ESPN's own season rows.
  // 0.72.2: with `today` (the Watch List's day), today's own game is never added, final or not: the list's totals are
  // "entering today's game" all day. The 5 PM build on 11/15 ran after IND @ PHI (a matinee) and added it; NBA Live and
  // the page then added tonight's box score again (Jaylen Brown "reaches 2,000 assists" at 1,999), and LeBron James's
  // pass of Jason Kidd became "reached in the 1 game(s) since the notes", so no card showed for it.
  const before = (g) => !today || g.date < today;
  const since = schedule.data.games.filter((g) => g.date && g.date >= notesDate && g.final && g.seasonType === 2 && before(g));
  const pending = schedule.data.games.filter((g) => g.date && g.date >= notesDate && !g.final && /IN_PROGRESS|HALFTIME|END_PERIOD/.test(g.state || "") && before(g));
  const played = await todayPlayed({ team, espn, schedule, today });
  const boxes = [];
  let boxesComplete = true;
  for (const g of since) {
    const b = await espn.box(g.id);
    if (!b.ok || !b.data.final) { boxesComplete = false; problems.push(`box score for ${g.date} (${g.id}) unavailable: ${b.error || "not final"}`); continue; }
    warnings.push(...b.warnings);
    boxes.push({ game: g, box: b.data });
  }

  // Who plays for this team: ESPN's roster, plus anyone in its last few box
  // scores (ESPN rosters leave out two-way players, e.g. CLE's Nae'Qwan Tomlin).
  const people = [...roster.data.players];
  const recent = schedule.data.games.filter((g) => g.final && g.seasonType === 2).slice(-5);
  for (const g of recent) {
    const b = await espn.box(g.id);
    if (!b.ok) continue;
    for (const p of b.data.players) {
      if (p.team === team && !people.some((x) => x.id === p.id)) people.push({ id: p.id, name: p.name, fromBox: g.date });
    }
  }
  const byKey = new Map(people.map((p) => [loose(p.name), p]));
  const findPerson = (name) => {
    if (!name) return null;
    const exact = byKey.get(loose(name));
    if (exact) return exact;
    // "J. ALLEN" style: accept only a single unambiguous match.
    const hits = people.filter((p) => sameName(p.name, name));
    return hits.length === 1 ? hits[0] : null;
  };
  const deltaFor = (personId, stat) => {
    let d = 0;
    for (const { box } of boxes) {
      const v = statFromLine(stat, box.players.find((p) => p.id === personId));
      if (v === null) return null;
      d += v;
    }
    return d;
  };
  const careers = new Map();
  // NBA.com's transaction log: who left, who signed (evidence beside ESPN's roster).
  let movement = null;
  if (nba) {
    const mv = await nba.movement();
    if (mv.ok) { movement = mv.data; warnings.push(...mv.warnings); } else warnings.push(`transactions unavailable: ${mv.error}`);
  }
  const fmtMove = (st) => {
    const l = st.last;
    if (!l) return "";
    const what = l.type === "Trade" ? (st.status === "left" ? `traded to ${l.team || "another team"}` : `acquired by ${l.team}`)
      : l.type === "Waive" ? `waived by ${l.team}` : `signed by ${l.team}`;
    return `${what} on ${l.date} (NBA transactions)`;
  };

  const out = [];
  for (const m of milestones) {
    const t = { status: "unchecked", notes: [], gamesSince: boxes.length, through: boxes.length ? boxes[boxes.length - 1].game.date : null };
    out.push({ ...m, tracking: t });
    if (!m.stat || m.stat === "list" || (m.kind !== "round" && m.kind !== "pass")) { t.notes.push("not a counting milestone"); continue; }
    const player = findPerson(m.player);
    const st = movement ? standing(movement, m.player, team) : { status: null };
    if (st.nbaId) t.nbaId = st.nbaId;
    if (!player) {
      // Not on ESPN's roster nor in the team's recent box scores. The transaction
      // log says why when it can; ESPN's roster and the log can disagree.
      t.notes.push(`${m.player} is not on ESPN's ${team} roster or in its last 5 box scores`);
      if (st.status === "left") {
        t.moved = { type: st.last.type, date: st.last.date, to: st.to || null };
        t.notes.push(fmtMove(st));
        if (m.scope === "franchise") { t.status = "off-roster"; t.notes.push("his franchise total can't grow now: this chase is not live"); }
        else t.status = "unavailable";
      } else if (st.status === "with") {
        t.status = "unavailable";
        t.notes.push(`${fmtMove(st)}: the log still has him with ${team} (two-way, G League or injured?), so the chase stays live but can't be projected`);
      } else {
        t.notes.push(movement ? "no transaction explains it (spelling, or the log lags)" : "transactions not checked");
        if (m.scope === "franchise") { t.status = "off-roster"; t.notes.push("if he has left, his franchise total can't grow: this chase is not live"); }
        else t.status = "unavailable";
      }
      continue;
    }
    t.espnId = player.id;
    t.espnName = player.name; // full spelling for display ("J. Tatum" -> "Jayson Tatum")

    // 1. Roll forward from the notes.
    let delta = 0, unknown = false;
    for (const { box } of boxes) {
      const line = box.players.find((p) => p.id === player.id);
      const v = statFromLine(m.stat, line);
      if (v === null) unknown = true; else delta += v;
    }
    if (unknown) { t.status = "unavailable"; t.notes.push(`box scores don't carry ${m.stat}`); continue; }
    if (!boxesComplete) t.notes.push("some box scores since the notes couldn't be read; totals may be short");
    t.delta = delta;
    if (m.current != null) t.current = m.current + delta;
    // A teammate being chased plays in the same games: his total moves too.
    t.target = m.target;
    if (m.kind === "pass" && m.passing?.player) {
      const other = findPerson(m.passing.player);
      if (other && other.id !== player.id) {
        const od = deltaFor(other.id, m.stat);
        if (od === null) t.notes.push(`can't tell how far ${m.passing.player} has moved`);
        else if (m.target != null) { t.target = m.target + od; t.targetMoved = od; }
        else if (m.need != null) t.targetMoved = od;
      }
    }
    if (t.target != null && t.current != null) t.need = t.target - t.current;
    else if (m.need != null) t.need = m.need - delta + (t.targetMoved || 0); // narrative passes print only the gap
    if (t.need != null) {
      t.reached = t.need <= 0;
      if (m.kind === "pass" && m.tieAt != null) t.tied = t.need === 1;
    }
    if (pending.length) t.notes.push(`a game is in progress (${pending.map((g) => g.date).join(", ")}); its stats are not counted yet`);

    // 2. Cross-check against ESPN.
    const scope = m.kind === "round" ? (m.scope || "career") : m.scope;
    if (!CAREER_STATS.has(m.stat)) { t.status = boxesComplete ? "rolled" : "partial"; t.notes.push(`ESPN has no career total for ${m.stat}`); continue; }
    if (scope !== "career" && scope !== "nba" && scope !== "franchise") { t.status = boxesComplete ? "rolled" : "partial"; t.notes.push(`scope "${scope}" can't be cross-checked`); continue; }
    if (t.current == null) { t.status = boxesComplete ? "rolled" : "partial"; t.notes.push("notes give no current total to check"); continue; }
    if (!careers.has(player.id)) careers.set(player.id, await espn.career(player.id));
    const c = careers.get(player.id);
    if (!c.ok) { t.status = "partial"; t.notes.push(c.error); continue; }
    // No NBA games yet: ESPN has no totals table. Zero in the notes agrees with that.
    if (!c.data.rows.length && c.data.career == null) {
      if (t.current === 0) { t.espn = { value: 0, diff: 0, stale: c.stale }; t.status = boxesComplete ? "confirmed" : "partial"; t.notes.push("no NBA games yet on ESPN; notes also say 0"); }
      else { t.status = "disagrees"; t.espn = { value: 0, diff: -t.current, stale: c.stale }; t.notes.push(`notes say ${t.current}, but ESPN has no NBA games for ${m.player}`); }
      continue;
    }
    if (c.warnings.length) t.notes.push(...c.warnings);
    let espnValue;
    if (scope === "franchise") {
      const rows = c.data.rows.filter((r) => r.teamId === espnTeam);
      espnValue = rows.every((r) => r.stats[m.stat] != null) ? rows.reduce((a, r) => a + r.stats[m.stat], 0) : null;
      t.notes.push("franchise total = this player's ESPN seasons with this team ID (relocated franchises may differ)");
    } else {
      espnValue = c.data.career?.[m.stat] ?? null;
    }
    if (espnValue == null) { t.status = "partial"; t.notes.push(`ESPN career data has no ${m.stat}`); continue; }
    // Today's finished game may already be in ESPN's total: compare on what he had entering today.
    const td = played.boxes.length ? played.delta(player.id, m.stat) : 0;
    if (td > 0) {
      const inEspn = espnValue - td === t.current ? true : espnValue === t.current ? false : played.inEspn;
      if (inEspn) { t.notes.push(`ESPN's total (${espnValue}) already has today's game (${td}); entering today it was ${espnValue - td}`); espnValue -= td; }
    }
    t.espn = { value: espnValue, diff: espnValue - t.current, stale: c.stale };
    // Notes that were never updated this season: the notes' figure equals ESPN's total
    // through last season exactly (Boston's second milestone grid, 2026-11-10: 28 of 29
    // differences were exactly the player's 2026-27 total). Then both sources agree once
    // the season is added, and ESPN's up-to-date total is the current one.
    if (t.espn.diff !== 0) {
      const seasons = c.data.rows.map((r) => r.season).filter(Boolean);
      const latest = seasons.length ? seasons[seasons.length - 1] : null;
      const rowsNow = c.data.rows.filter((r) => r.season === latest && (scope !== "franchise" || r.teamId === espnTeam));
      // (espnValue is already without today's game when ESPN has it; the season rows then lose it too)
      const seasonNow = rowsNow.reduce((a, r) => a + (r.stats[m.stat] ?? 0), 0) - (td > 0 && played.inEspn ? td : 0);
      if (latest && seasonNow > 0 && espnValue - seasonNow === m.current) {
        t.corrected = { from: t.current, to: espnValue, season: latest, added: seasonNow };
        t.notes.push(`the notes' total (${m.current}) is through last season; with ${latest}'s ${seasonNow} it is ${espnValue}, matching ESPN`);
        t.current = espnValue;
        t.espn.diff = 0;
        if (t.target != null) { t.need = t.target - t.current; t.reached = t.need <= 0; }
        t.status = boxesComplete ? "corrected" : "partial";
        continue;
      }
    }
    if (t.espn.diff === 0) t.status = boxesComplete ? "confirmed" : "partial";
    else {
      // 0.72.4: an outside confirmation (src/data/verified-totals.json: Basketball Reference pages the user checked)
      // settles it while one of the two totals still equals its value. The user, 11/15: Anthony Davis, notes 8,751
      // rebounds, ESPN 8,752, Basketball Reference 8,752 before the game: the notes are one short, no count check needed.
      // 0.203.0 (the user, 11/30, of Anthony Davis's rebounds, notes 8,808, ESPN 8,809: "this continues to appear.
      // basketball reference has 8809"): every confirmation for the player and stat is looked at, not just the first one
      // in the file (his 11/14 row, 8,752, was found every night and never equalled ESPN's total again). A confirmation
      // that also wrote down the notes' number on that day settles later nights while the notes are off by the same amount.
      // 0.316.2 (the user, 12/10, LeBron James's steals: the 76ers' notes 2,435, ESPN and Basketball Reference 2,436). His
      // screenshot settled the "2,500 steals" item and not "10 from passing Gary Payton for 5th all-time", the same total: an
      // item on the NBA's all-time list has scope "nba", and both the confirmations and the NBA Guide's count asked for
      // "career". A player's place on the NBA's list is his career total, so both are looked up as career.
      const whole = scope === "nba" ? "career" : scope;
      const vs = (verified?.rows || []).filter((r) => r.stat === m.stat && r.scope === whole && (scope !== "franchise" || !r.team || r.team === team)
        && (nameKey(r.player) === nameKey(player.name) || nameKey(r.player) === nameKey(m.player))).sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)));
      // 0.324.1 (the user, 12/13, Ivica Zubac's rebounds: the Pacers' notes and Basketball Reference 5,440; ESPN, NBA.com's season
      // line and Yahoo's stat-corrections page, "Dec 10 · REB · 1", 5,441): a confirmation is not always Basketball Reference.
      // A row names its source in `by`; without one it is a Basketball Reference page, as every row before this one.
      const src = (r) => r?.by || "Basketball Reference";
      const v = vs.find((r) => r.value === espnValue) || (vs[0]?.notes != null && espnValue - t.current === vs[0].value - vs[0].notes ? { ...vs[0], value: espnValue, sameGap: true } : null);
      const vNotes = vs.find((r) => r.value === t.current);
      if (v && v.value === espnValue) {
        t.settled = { value: v.value, asOf: v.asOf, by: src(v), notes: t.current };
        t.notes.push(v.sameGap ? `the notes say ${t.current}, ESPN ${espnValue}: the notes have been ${espnValue - t.current} off since ${v.asOf}, when ${src(v)} agreed with ESPN` : `the notes say ${t.current}; ESPN and ${src(v)} (through ${v.asOf}) say ${espnValue}`);
        const shift = espnValue - t.current;
        t.current = espnValue;
        t.espn.diff = 0;
        if (t.target != null) t.need = t.target - t.current; else if (t.need != null) t.need -= shift;
        if (t.need != null) t.reached = t.need <= 0;
        t.status = boxesComplete ? "corrected" : "partial";
        continue;
      }
      // 0.316.3 (the user, 12/10, Myles Turner's blocks: the Bucks' notes 1,570, ESPN 1,571, sent with Basketball Reference's
      // 1,570: "here's turner's blocks"): a confirmation that has the notes' number settles it for the notes. Until now only a
      // confirmation of ESPN's number settled anything; one for the notes was written on the line and the item stayed in
      // Review with a count check every night. ESPN's career total is the one that is off (its 2016-17 line has 173, the
      // NBA's and Basketball Reference's 172), so the notes' number stays and the difference is kept on the item.
      if (vNotes) {
        t.settled = { value: t.current, asOf: vNotes.asOf, by: src(vNotes), notes: t.current, espn: espnValue, right: "the notes" };
        t.inconsistent = true;
        t.notes.push(`ESPN says ${espnValue}; the notes and ${src(vNotes)} (through ${vNotes.asOf}) say ${t.current}: the notes' number is used`);
        t.espn.diff = 0;
        t.status = boxesComplete ? "corrected" : "partial";
        continue;
      }
      // 0.80 (the user, 11/16: "have notes or espn been the correct choice every time? if one is always matching
      // basketball reference, then that is likely the right option. I'd still like to be notified of any
      // inconsistencies"). In every case with a Basketball Reference page so far, the NBA Guide's career total plus
      // this season's games gave Basketball Reference's number. So that count breaks the tie: whichever of the notes
      // and ESPN it equals is used, and the difference stays written on the item.
      // (0.316.2: for an item on the NBA's list our own count is asked only when the two totals are a correction apart. Far
      // apart, the notes' list is likely not his career total at all: Trae Young, 12/10, a list of his 513 of something read
      // as assists, would have been "corrected" to his 5,074 career assists and marked reached.)
      const gb = (scope === "career" || (scope === "nba" && Math.abs(espnValue - t.current) <= SMALL_DIFF)) && guideBase ? guideBase(player.name, m.stat) ?? guideBase(m.player, m.stat) : null;
      if (gb != null) {
        const seasons = c.data.rows.map((r) => r.season).filter(Boolean);
        const latest = seasons.length ? seasons[seasons.length - 1] : null;
        const seasonNow = c.data.rows.filter((r) => r.season === latest).reduce((a, r) => a + (r.stats[m.stat] ?? 0), 0) - (td > 0 && played.inEspn ? td : 0);
        const own = gb + seasonNow;
        t.guide = { base: gb, season: seasonNow, total: own };
        // A difference of one or two is not settled this way: a stat correction can sit in one source for a day or two
        // before the others have it (Sabonis, 11/12: our own count was one high, the notes were right). It stays in
        // Review, and the note says which of the two our count agrees with.
        // 0.208.15 (the user, 12/2, of Rudy Gobert's blocks, notes 1,861, ESPN 1,862, sent with Basketball Reference's 1,862:
        // "make it stay so i can send you the bball ref screenshot … so it doesnt have to appear again … you no longer need to
        // rely on game notes since you have all the box scores"): once a Basketball Reference page has confirmed a player's
        // total for this stat (any row in verified-totals.json), our own count is trusted from then on: when it equals ESPN's,
        // the difference is settled whatever its size, on every later night. A small difference still waits in Review (a
        // count check) until that first confirmation.
        const confirmedOnce = vs.length > 0;
        // 0.316.3: and on whichever side it lands. On a later night the confirmed number is long gone (he has blocked more
        // shots), ESPN is still one high, and our count equals the notes: that is settled for the notes the same way.
        if ((own === espnValue || own === t.current) && Math.abs(espnValue - t.current) <= SMALL_DIFF && !confirmedOnce) t.guide.backs = own === espnValue ? "ESPN" : "the notes";
        else if (own === espnValue || own === t.current) {
          const notesSay = t.current, espnRight = own === espnValue;
          t.settled = { value: own, by: confirmedOnce ? `our count (the NBA Guide's career total plus this season's box scores), confirmed by ${src(vs[0])} on ${vs[0].asOf}` : "the NBA Guide's career total plus this season", notes: notesSay, espn: espnValue, right: espnRight ? "ESPN" : "the notes" };
          t.inconsistent = true;
          t.notes.push(espnRight ? `the notes say ${notesSay}; ESPN says ${espnValue}, and so does the NBA Guide's total (${gb}) plus this season's ${seasonNow}: ESPN's number is used`
            : `ESPN says ${espnValue}; the notes say ${notesSay}, and so does the NBA Guide's total (${gb}) plus this season's ${seasonNow}: the notes' number is used`);
          if (espnRight) {
            const shift = espnValue - t.current;
            t.current = espnValue;
            if (t.target != null) t.need = t.target - t.current; else if (t.need != null) t.need -= shift;
            if (t.need != null) t.reached = t.need <= 0;
          }
          t.espn.diff = 0;
          t.status = boxesComplete ? "corrected" : "partial";
          continue;
        }
      }
      t.status = "disagrees";
      const lagging = boxes.length && t.espn.diff === -delta;
      t.notes.push(`notes${delta ? " + games since" : ""} say ${t.current}, ESPN says ${espnValue} (${t.espn.diff > 0 ? "+" : ""}${t.espn.diff})${lagging ? "; ESPN may not have added the latest game yet" : ""}${vNotes ? `; Basketball Reference (through ${vNotes.asOf}) agrees with the notes` : ""}${t.guide?.backs ? `; the NBA Guide's total plus this season's games (${t.guide.total}) agrees with ${t.guide.backs}, but a difference this small can be a stat correction that hasn't reached every source, so it stays in Review` : ""}`);
    }
  }

  // Notes pages that weren't updated for the last game or two before the notes
  // date (Brooklyn's 2026-11-08 milestone cards, a back-to-back: Randle's points
  // were short by exactly his 11/7 total). One coincidence proves nothing, so a
  // page is treated as stale only when most of its disagreements (at least 3)
  // are explained by the same number of missed games; then only those are
  // corrected, and anything else on the page still disagrees.
  const disagreeing = out.filter((m) => m.tracking.status === "disagrees" && m.tracking.espn?.diff > 0 && m.tracking.espnId);
  if (disagreeing.length >= 3) {
    const before = schedule.data.games.filter((g) => g.date && g.date < notesDate && g.final && g.seasonType === 2).slice(-3).reverse();
    const prior = [];
    for (const g of before) { const b = await espn.box(g.id); if (!b.ok || !b.data.final) break; prior.push({ game: g, box: b.data }); }
    const explainedBy = (m) => {
      let add = 0;
      for (let k = 0; k < prior.length; k++) {
        const v = statFromLine(m.stat, prior[k].box.players.find((p) => p.id === m.tracking.espnId));
        if (v === null) return null;
        add += v;
        if (add === m.tracking.espn.diff) return k + 1;
        if (add > m.tracking.espn.diff) return null;
      }
      return null;
    };
    const pages = new Map();
    for (const m of disagreeing) {
      const src = m.sources?.[0] || {};
      const key = `${src.format}|${src.page}`;
      if (!pages.has(key)) pages.set(key, []);
      pages.get(key).push({ m, k: explainedBy(m) });
    }
    for (const list of pages.values()) {
      const counts = new Map();
      for (const { k } of list) if (k) counts.set(k, (counts.get(k) || 0) + 1);
      const [k, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [null, 0];
      if (!k || n < 3 || n < list.length * 0.6) continue;
      const dates = prior.slice(0, k).map((p) => p.game.date).reverse();
      for (const { m, k: mk } of list) {
        if (mk !== k) continue;
        const t = m.tracking;
        t.corrected = { from: t.current, to: t.espn.value, gamesBefore: k, dates, added: t.espn.diff };
        t.notes.push(`this notes page was not updated for ${k === 1 ? "the game" : `the ${k} games`} on ${dates.join(", ")} (${n} of ${list.length} differences on it match exactly); with ${t.espn.diff} more it is ${t.espn.value}, matching ESPN`);
        t.current = t.espn.value;
        t.espn.diff = 0;
        if (t.target != null) { t.need = t.target - t.current; t.reached = t.need <= 0; }
        else if (m.need != null && t.need != null) { t.need -= t.corrected.added; t.reached = t.need <= 0; }
        t.status = boxesComplete ? "corrected" : "partial";
      }
    }
  }

  // Disagreement, or a chase that can no longer happen, never stays "ok".
  for (const m of out) {
    const t = m.tracking;
    if (t.status === "disagrees") {
      m.checks = [...(m.checks || []), `sources disagree: ${t.notes[t.notes.length - 1]}`];
      m.status = "review";
    } else if (t.status === "off-roster") {
      const why = t.moved ? `${t.moved.type === "Trade" ? `traded${t.moved.to ? ` to ${t.moved.to}` : ""}` : t.moved.type === "Waive" ? "waived" : "moved"} on ${t.moved.date}, per NBA transactions` : "per ESPN's roster";
      m.checks = [...(m.checks || []), `${m.player} is not with ${team} now (${why})`];
      m.status = "review";
    }
  }
  return { milestones: out, games: boxes.map((b) => ({ id: b.game.id, date: b.game.date })), warnings, problems };
}
