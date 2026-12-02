/**
 * Games in a different city each time (0.203.0).
 *
 * The user, 11/30, of a post ("most consecutive games in different cities: CLE 25, MIN 20, MEM 18, UTA 16, ORL 16, includes
 * Cup games"): "something else that you could be tracking without my input." A team's run of games, in schedule order, where
 * each is in a different city from the one before it (a home game, then a road game; two road games in two cities). The
 * run counts the season's whole schedule, games played and to come, as the post did (Orlando's 16 is 11/3 to 12/15, with 13
 * played through 11/29). The city is ESPN's for the arena (a neutral site has its own: Mexico City, Las Vegas).
 *
 *   cityRuns({ schedules: { TRI: [{ date, final, city, neutral, home, away }] }, through, history, nameToTri })
 *     -> { teams: [{ team, n, from, to, played, left, current, nextCity }], since: { window, longest: [{ team, n, season, end }] } }
 *   cityLines(result, slate) -> briefing lines for tonight's teams in their season's longest run, when it ranks.
 *
 * History (src/data/nba-results-history.json, 2016-17 on) has no venues: a game's city there is the home team's, so a
 * neutral-site game counts as the home team's city.
 */
const r1 = (x) => Math.round(x * 100) / 100;
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? `${y}-${String((y + 1) % 100).padStart(2, "0")}` : `${y - 1}-${String(y % 100).padStart(2, "0")}`; };

/** Maximal runs over a list of city keys: [{ start, end, n }]. */
function runsOf(keys) {
  const out = [];
  let s = 0;
  for (let i = 1; i <= keys.length; i++) if (i === keys.length || keys[i] === keys[i - 1]) { out.push({ start: s, end: i - 1, n: i - s }); s = i; }
  return out;
}

export function cityRuns({ schedules = {}, through = null, history = null, nameToTri = (n) => n } = {}) {
  const teams = [];
  for (const [team, games] of Object.entries(schedules)) {
    const gs = (games || []).filter((g) => g.city && g.date && (g.seasonType ?? 2) === 2).sort((a, b) => String(a.start || a.date).localeCompare(String(b.start || b.date)));
    if (gs.length < 2) continue;
    const R = runsOf(gs.map((g) => g.city.toLowerCase()));
    const best = R.reduce((a, r) => (r.n > a.n ? r : a));
    const played = (r) => gs.slice(r.start, r.end + 1).filter((g) => g.final || (through && g.date <= through)).length;
    // The run tonight's game (the first not played yet) is part of, if any.
    const nextI = gs.findIndex((g) => !(g.final || (through && g.date <= through)));
    const cur = nextI < 0 ? null : R.find((r) => r.start <= nextI && r.end >= nextI);
    const row = (r) => ({ n: r.n, from: gs[r.start].date, to: gs[r.end].date, played: played(r), left: r.n - played(r) });
    teams.push({ team, ...row(best), current: !!cur && cur === best, now: cur ? { ...row(cur), game: nextI - cur.start + 1 } : null,
      next: nextI < 0 ? null : { date: gs[nextI].date, city: gs[nextI].city, opp: nameToTri(gs[nextI].home) === team ? nameToTri(gs[nextI].away) : nameToTri(gs[nextI].home), home: nameToTri(gs[nextI].home) === team } });
  }
  teams.sort((a, b) => b.n - a.n);
  // Since 2016-17, from the results (home team's city; LAC and LAL shared an arena until 2024-25).
  const longest = [];
  if (history?.games) {
    const seq = {};
    const key = (tri, d) => (tri === "LAC" && seasonOf(d) < "2024-25" ? "LAL" : tri);
    for (const r of history.games) {
      if (r[5] !== 2) continue;
      (seq[r[1]] ??= []).push({ d: r[0], c: key(r[1], r[0]) });
      (seq[r[2]] ??= []).push({ d: r[0], c: key(r[1], r[0]) });
    }
    for (const [team, gs] of Object.entries(seq)) {
      gs.sort((a, b) => a.d.localeCompare(b.d));
      const bySeason = {};
      for (const g of gs) (bySeason[seasonOf(g.d)] ??= []).push(g);
      for (const [season, list] of Object.entries(bySeason)) for (const r of runsOf(list.map((g) => g.c))) if (r.n >= 12) longest.push({ team, n: r.n, season, end: list[r.end].d });
    }
    longest.sort((a, b) => b.n - a.n);
  }
  return { teams, since: { window: "2016-17", longest: longest.slice(0, 40) } };
}

/** Tonight's teams in a run that is the season's longest so far (or within two of it), ranked against 2016-17 on. */
export function cityLines(res, slate = []) {
  const playing = new Set(slate.flatMap((g) => [g.home, g.away]));
  const top = res?.teams?.[0]?.n || 0, out = [];
  for (const t of res?.teams || []) {
    const c = t.now;
    if (!playing.has(t.team) || !c || c.n < 10 || c.n < top - 2) continue;
    const longer = (res.since?.longest || []).filter((x) => x.n > c.n), same = (res.since?.longest || []).filter((x) => x.n === c.n);
    const rank = c.n === top ? "the longest of any team this season" : `${top - c.n === 1 ? "one" : "two"} short of the season's longest (${res.teams.filter((x) => x.n === top).map((x) => x.team).join(", ")}, ${top})`;
    const hist = longer.length === 0 ? `; no team had one as long from 2016-17 to last season${same.length ? ` but ${same.slice(0, 3).map((x) => `${x.team} ${x.season}`).join(", ")}` : ""}`
      : longer.length <= 3 ? `; longer since 2016-17: ${longer.map((x) => `${x.team} ${x.season} (${x.n})`).join(", ")}` : "";
    out.push({ team: t.team, kind: "teamwatch", stat: "cities", n: c.n,
      text: `${t.team} is in a run of ${c.n} straight games each in a different city from the last (${md(c.from)} to ${md(c.to)}, schedule included); tonight${t.next ? ` in ${t.next.city}` : ""} is game ${c.game} of it, ${rank}${hist}`,
      score: r1(2.6 + (c.n === top ? 0.5 : 0) + (longer.length === 0 ? 0.6 : 0)) });
  }
  return out;
}
