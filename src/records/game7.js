/**
 * Game 7 lists, carried forward a season (0.276.0).
 *
 * The NBA's Game 7 Guide prints its lists through the playoffs before it. These functions add one postseason's
 * Game 7s to those lists by the guide's own rules, so the lists stay the guide's lists:
 *
 *   - A list keeps the guide's cut. The guide prints the top ten or so and stops at a value (the "floor"). Everyone
 *     at or above that value is on the list, so after a new season the list is still "everyone at or above it".
 *     Nothing is cut to ten again: who is 11th is not something the guide tells us.
 *   - A row the guide prints as "N tied" (no names) stays a count. A player who was one of the N and moved is taken
 *     out of the count; a player who lands exactly on that value joins it.
 *   - A row that changed carries `was` (what the guide printed). A row that is new carries `new: true`.
 *   - Equal values are ordered the way the guide orders them: by last name in the career and appearance lists,
 *     by date in the single-game lists.
 *
 * Every function is pure: it takes the guide's rows and what the new season's box scores say, and returns new rows
 * plus a list of plain-text notes on what changed. A problem (the box scores and the guide disagreeing about where
 * a player stood before) is returned, never thrown and never patched over.
 *
 * Browser-safe (copied to docs/lib/records/game7.js for the Records page).
 */

export const G7_STATS = ["pts", "fgm", "fg3m", "ftm", "reb", "ast", "stl", "blk"];
export const G7_STAT_LABEL = { pts: "Points", fgm: "Field goals", fg3m: "3-pointers", ftm: "Free throws", reb: "Rebounds", ast: "Assists", stl: "Steals", blk: "Blocks" };

const fold = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
/** The same player under the guide's spelling and a box score's ("Luka Dončić" / "Luka Doncic"); a suffix is part of the name ("Tim Hardaway" is not "Tim Hardaway Jr."). */
export const sameName = (a, b) => fold(a) === fold(b);
/** Sort key: last name first, as the guide orders equal rows ("Metta World Peace" under Peace, "Marcus Morris Sr." under Morris). */
export const lastNameKey = (n) => { const w = fold(n).replace(/ (jr|sr|ii|iii|iv)$/, "").split(" "); return `${w[w.length - 1]} ${w.slice(0, -1).join(" ")}`; };
const byName = (a, b) => lastNameKey(a.name || "~").localeCompare(lastNameKey(b.name || "~"));
const inOrder = (people) => [...people].sort(byName);   // the notes and the tied rows come out the same whatever order the box scores were read in

/** A tied row after a season: who left and who joined in name order (so the result doesn't depend on the order players came in), and no `was` when the count ended where it began. */
const tidy = (tie) => {
  if (!tie) return;
  for (const k of ["left", "added"]) if (Array.isArray(tie[k])) tie[k].sort((a, b) => lastNameKey(a.name || a).localeCompare(lastNameKey(b.name || b)));
  if (tie.was === tie.tied) delete tie.was;
};

/** One decimal, the way the guide prints an average (34.875 -> 34.9). */
export const avg1 = (total, g) => Math.round((total / g) * 10 + 1e-9) / 10;

/** Team records counted from a list of games: { [tri or name]: { w, l, homeW, homeL, roadW, roadL } }. */
export function teamRecords(games) {
  const out = {};
  const row = (k) => (out[k] ||= { w: 0, l: 0, homeW: 0, homeL: 0, roadW: 0, roadL: 0 });
  for (const g of games) {
    const hw = g.homePts > g.awayPts, h = row(g.homeTri || g.home), a = row(g.awayTri || g.away);
    if (hw) { h.w++; h.homeW++; a.l++; a.roadL++; } else { h.l++; h.homeL++; a.w++; a.roadW++; }
  }
  return out;
}

/**
 * Appearance lists (most played, most won, most won without a loss).
 *   rows:    the guide's [{ name, n }]
 *   people:  everyone who played in the new season's Game 7s: [{ name, before, after }] — his count for this list before
 *            and after (for the unbeaten list: wins if he has never lost, else null)
 *   floor:   the lowest count the guide prints
 */
export function addToCountList(rows, people, { floor = Math.min(...rows.map((r) => r.n)), label = "" } = {}) {
  const out = rows.map((r) => ({ ...r })), notes = [], problems = [];
  for (const p of inOrder(people)) {
    const i = out.findIndex((r) => sameName(r.name, p.name));
    if (i >= 0) {
      const r = out[i];
      if (r.n !== p.before) { problems.push(`${label}: the guide has ${r.name} at ${r.n}, the box scores at ${p.before} before this season`); continue; }
      if (p.after == null || p.after < floor) { out.splice(i, 1); notes.push(`${r.name} leaves the list (${r.n} before${p.after == null ? ", and now has a loss" : ""})`); }
      else if (p.after !== p.before) { r.was = r.n; r.n = p.after; notes.push(`${r.name} ${r.was} → ${r.n}`); }
    } else if (p.after != null && p.after >= floor) {
      if (p.before != null && p.before >= floor) { problems.push(`${label}: ${p.name} had ${p.before} before this season, at or above the guide's last value (${floor}), but the guide doesn't list him`); continue; }
      out.push({ name: p.name, n: p.after, new: true, was: p.before ?? 0 });
      notes.push(`${p.name} joins at ${p.after} (${p.before ?? 0} before)`);
    }
  }
  out.sort((a, b) => b.n - a.n || byName(a, b));
  return { rows: out, floor, notes, problems };
}

/**
 * A single-game list (most points in a Game 7, …).
 *   rows:  the guide's rows: named { name, value, team, where, opp, ot, date, round } and at most one { tied, value }
 *   lines: the new season's lines for this stat and scope: [{ name, value, team, where, opp, ot, date, round, season }]
 */
export function addToHighList(rows, lines, { label = "" } = {}) {
  const out = rows.map((r) => ({ ...r })), notes = [], problems = [];
  const named = out.filter((r) => r.name), tie = out.find((r) => r.tied);
  if (out.filter((r) => r.tied).length > 1) problems.push(`${label}: more than one tied row`);
  const floor = Math.min(...named.map((r) => r.value));
  if (tie && tie.value >= floor) problems.push(`${label}: the tied row (${tie.value}) is not below the named rows`);
  for (const l of [...lines].sort((a, b) => a.date.localeCompare(b.date))) {
    if (tie && l.value === tie.value) { tie.was ??= tie.tied; tie.tied++; (tie.added ||= []).push({ name: l.name, date: l.date, team: l.team, opp: l.opp }); notes.push(`${l.name} (${l.date}) makes it ${tie.tied} tied at ${tie.value}`); }
    else if (l.value >= floor || (tie && l.value > tie.value)) { out.push({ ...l, new: true }); notes.push(`${l.name} ${l.value} (${l.date}) joins the list`); }
  }
  out.sort((a, b) => b.value - a.value || (a.tied ? 1 : 0) - (b.tied ? 1 : 0) || String(a.date).localeCompare(String(b.date)) || byName(a, b));
  return { rows: out, floor: tie ? tie.value : floor, notes, problems };
}

/**
 * A career totals list (most points in Game 7s, …).
 *   rows:   the guide's rows: named { name, value, g } and at most one { tied, value, g? }
 *   people: everyone who played in the new season's Game 7s: [{ name, before: { total, g }, after: { total, g } }]
 */
export function addToCareerTotals(rows, people, { label = "" } = {}) {
  const out = rows.map((r) => ({ ...r })), notes = [], problems = [];
  const tie = out.find((r) => r.tied);
  const floor = Math.min(...out.map((r) => r.value));
  for (const p of inOrder(people)) {
    const r = out.find((x) => x.name && sameName(x.name, p.name));
    if (r) {
      if (r.value !== p.before.total || r.g !== p.before.g) { problems.push(`${label}: the guide has ${r.name} at ${r.value} in ${r.g}, the box scores at ${p.before.total} in ${p.before.g} before this season`); continue; }
      r.was = { value: r.value, g: r.g }; r.value = p.after.total; r.g = p.after.g;
      if (r.was.value !== r.value) notes.push(`${r.name} ${r.was.value} → ${r.value}`);
      continue;
    }
    const wasTied = !!tie && p.before.g > 0 && p.before.total === tie.value;
    if (wasTied && p.after.total !== p.before.total) { tie.was ??= tie.tied; tie.tied--; (tie.left ||= []).push(p.name); notes.push(`${p.name} was one of the ${tie.was} tied at ${tie.value}`); }
    if (!wasTied && p.before.total >= floor && p.before.g > 0) { problems.push(`${label}: ${p.name} had ${p.before.total} before this season, at or above the guide's last value (${floor}), but the guide doesn't list him`); continue; }
    if (wasTied && p.after.total === p.before.total) continue;   // still one of the tied
    if (p.after.total >= floor) {
      out.push({ name: p.name, value: p.after.total, g: p.after.g, new: !wasTied, was: { value: p.before.total, g: p.before.g } });
      notes.push(`${p.name} ${wasTied ? "moves up" : "joins"} at ${p.after.total} (${p.before.total} before)`);
    }
  }
  tidy(tie);
  const kept = out.filter((r) => !(r.tied === 0));
  kept.sort((a, b) => b.value - a.value || (a.tied ? 1 : 0) - (b.tied ? 1 : 0) || byName(a, b));
  return { rows: kept, floor, notes, problems };
}

/**
 * A career per-game list (two games minimum, the guide's rule).
 *   rows:   the guide's rows: named { name, avg, g, total } and at most one { tied, value }
 *   people: [{ name, before: { total, g }, after: { total, g } }]
 * Ranked by the exact average, printed to one decimal.
 */
export function addToCareerPerGame(rows, people, { label = "", minGames = 2 } = {}) {
  const out = rows.map((r) => ({ ...r })), notes = [], problems = [];
  const tie = out.find((r) => r.tied);
  const exact = (r) => (r.tied ? r.value : r.total / r.g);
  const floor = Math.min(...out.map(exact));
  const EPS = 1e-9;
  for (const p of inOrder(people)) {
    const before = p.before.g >= minGames ? p.before.total / p.before.g : null, after = p.after.g >= minGames ? p.after.total / p.after.g : null;
    const i = out.findIndex((x) => x.name && sameName(x.name, p.name));
    if (i >= 0) {
      const r = out[i];
      if (r.total !== p.before.total || r.g !== p.before.g) { problems.push(`${label}: the guide has ${r.name} at ${r.total} in ${r.g}, the box scores at ${p.before.total} in ${p.before.g} before this season`); continue; }
      if (after < floor - EPS) { out.splice(i, 1); notes.push(`${r.name} leaves the list (${r.avg.toFixed(1)} in ${r.g} before, ${avg1(p.after.total, p.after.g).toFixed(1)} in ${p.after.g} now)`); }
      else { r.was = { avg: r.avg, g: r.g, total: r.total }; r.total = p.after.total; r.g = p.after.g; r.avg = avg1(r.total, r.g); notes.push(`${r.name} ${r.was.avg.toFixed(1)} → ${r.avg.toFixed(1)}`); }
      continue;
    }
    const wasTied = !!tie && before != null && Math.abs(before - tie.value) < EPS;
    const stillTied = !!tie && after != null && Math.abs(after - tie.value) < EPS;
    if (!wasTied && before != null && before >= floor - EPS) { problems.push(`${label}: ${p.name} averaged ${before.toFixed(2)} in ${p.before.g} before this season, at or above the guide's last value (${floor.toFixed(2)}), but the guide doesn't list him`); continue; }
    if (wasTied && stillTied) continue;
    if (wasTied) { tie.was ??= tie.tied; tie.tied--; (tie.left ||= []).push(p.name); notes.push(`${p.name} was one of the ${tie.was} tied at ${tie.value.toFixed(1)} (${avg1(p.after.total, p.after.g).toFixed(1)} in ${p.after.g} now)`); }
    if (after == null) continue;
    if (stillTied) { tie.was ??= tie.tied; tie.tied++; (tie.added ||= []).push(p.name); notes.push(`${p.name} joins the tie at ${tie.value.toFixed(1)} (${p.after.total} in ${p.after.g})`); }
    else if (after >= floor - EPS) {
      out.push({ name: p.name, avg: avg1(p.after.total, p.after.g), g: p.after.g, total: p.after.total, new: true, was: before == null ? null : { avg: avg1(p.before.total, p.before.g), g: p.before.g, total: p.before.total } });
      notes.push(`${p.name} joins at ${avg1(p.after.total, p.after.g).toFixed(1)} (${p.after.total} in ${p.after.g})`);
    }
  }
  tidy(tie);
  const kept = out.filter((r) => !(r.tied === 0));
  kept.sort((a, b) => exact(b) - exact(a) || (a.tied ? 1 : 0) - (b.tied ? 1 : 0) || byName(a, b));
  return { rows: kept, floor, notes, problems };
}

/** The guide's opening facts, counted from a list of games (and so true for whatever seasons the list holds). */
export function game7Facts(games) {
  const home = games.filter((g) => g.homePts > g.awayPts).length;
  const finals = games.filter((g) => g.round === "NBA Finals");
  const by = (key) => { const m = new Map(); for (const g of games) m.set(key(g), (m.get(key(g)) || 0) + 1); return m; };
  const top = (m) => { const max = Math.max(...m.values()); return { n: max, keys: [...m].filter(([, v]) => v === max).map(([k]) => k) }; };
  const season = by((g) => g.season), day = by((g) => g.date), round = by((g) => `${g.season}|${g.round}`);
  const roadBySeason = new Map(); for (const g of games) if (g.awayPts > g.homePts) roadBySeason.set(g.season, (roadBySeason.get(g.season) || 0) + 1);
  const seasons = [...new Set(games.map((g) => g.season))].sort();
  const last = seasons[seasons.length - 1];
  const prev = (s) => { const y = Number(s.slice(0, 4)) - 1; return `${y}-${String((y + 1) % 100).padStart(2, "0")}`; };
  const streak = (ok) => { let n = 0; for (let s = last; ok(s); s = prev(s)) n++; return n; };
  const teams = teamRecords(games);
  const most = Object.entries(teams).map(([k, r]) => ({ team: k, played: r.w + r.l, ...r })).sort((a, b) => b.played - a.played)[0];
  return {
    games: games.length, homeW: home, homeL: games.length - home,
    finals: { games: finals.length, homeW: finals.filter((g) => g.homePts > g.awayPts).length, homeL: finals.filter((g) => g.homePts < g.awayPts).length, last: finals.length ? finals[finals.length - 1].date : null },
    first: games[0] ? { date: games[0].date, away: games[0].away, awayPts: games[0].awayPts, home: games[0].home, homePts: games[0].homePts } : null,
    mostInSeason: { n: top(season).n, seasons: top(season).keys },
    mostInRound: { n: top(round).n, rounds: top(round).keys.map((k) => ({ season: k.split("|")[0], round: k.split("|")[1] })) },
    mostInDay: { n: top(day).n, days: top(day).keys },
    mostRoadWinsInSeason: { n: Math.max(...roadBySeason.values()), seasons: [...roadBySeason].filter(([, v]) => v === Math.max(...roadBySeason.values())).map(([k]) => k) },
    seasonsInARowWith3: streak((s) => (season.get(s) || 0) >= 3),
    seasonsInARowWithRoadWin: streak((s) => (roadBySeason.get(s) || 0) >= 1),
    lastSeason: last, inLastSeason: season.get(last), roadWinsInLastSeason: roadBySeason.get(last) || 0,
    mostPlayed: most,
  };
}
