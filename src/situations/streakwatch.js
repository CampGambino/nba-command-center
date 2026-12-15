/**
 * Team streak watch (0.65, the user 11/14): what tonight's game would make of a team's current run, with the history
 * behind it, before it happens.
 *
 *   "OKC loses 3-straight games for the first time since the 2023-24 season" (flagged by an account after the game):
 *     → before it: "OKC has lost 2 straight: a loss tonight would be its first 3-game losing streak since 2023-24".
 *   "The Pelicans have allowed 135+ in four straight; the third team in NBA history":
 *     → after two or three: "NOP has allowed 135+ in 3 straight; since 2016-17 one team has done it 4 straight (DAL, 2025-26)".
 *
 * The history is the ESPN back-fill (src/data/nba-results-history.json, regular season, 2016-17 on) plus this season's
 * results store, so every "since" and count is within that window and says so.
 *
 * 0.86: with `deep` (deepseq.js) each team's games reach further back, each as far as its seasons can be verified:
 * every team to 2000-01, Washington to 1987-88, Milwaukee to 1970-71, Golden State to 1962-63, the Lakers to their
 * first season. A team's own streaks and starts use all of its games and say its own window ("since at least 2000-01",
 * or "in franchise history" where the games reach the first season). Counts across the league use the window every
 * team shares.
 */
export const WINDOW = "2016-17";
// 0.200.0 raised this to five seasons; 0.201.0 put it back (the user, 11/30: "Revert the win/loss streaks to keep okc and
// Dallas visible as before the changes were made. I was pointing out the best start being the same.")
const GAP_GAMES = 150; // a W/L run is news when the team hasn't had one that long in about two seasons of games (0.69:
                       // "first 6-game winning streak since March 2025" is recent enough not to need an alert)

export const seasonOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 && !(d >= "2020-07-01" && d <= "2020-10-31") ? `${y}-${String((y + 1) % 100).padStart(2, "0")}` : `${y - 1}-${String(y % 100).padStart(2, "0")}`; };
const MON = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const monthYear = (d) => `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;

/** Each team's games in order: { d, pf, pa, opp }. History rows are [date, home, away, homeScore, awayScore, type]. */
export function teamSeqs(history, rows) {
  const seq = {};
  const add = (t, g) => (seq[t] ??= []).push(g);
  const seen = new Set();
  for (const r of history?.games || []) {
    if (r[5] !== 2) continue; // regular season (the Cup's group games included)
    // 0.333.2 (the 12/14/26 review, finding 3): a past game at a third site (r[6], tools/neutral-sites.mjs) is no one's home
    // game and no one's road game: `home` is null, so it is in neither run (`sub`)
    add(r[1], { d: r[0], pf: r[3], pa: r[4], opp: r[2], home: r[6] ? null : true });
    add(r[2], { d: r[0], pf: r[4], pa: r[3], opp: r[1], home: r[6] ? null : false });
    seen.add(`${r[0]}|${r[1]}|${r[2]}`);
  }
  for (const g of rows || []) {
    if (g.hs == null || g.as == null || seen.has(`${g.d}|${g.h}|${g.a}`)) continue;
    add(g.h, { d: g.d, pf: g.hs, pa: g.as, opp: g.a, home: g.n ? null : true });   // a neutral site is no one's home game, and (0.333.2) no one's road game
    add(g.a, { d: g.d, pf: g.as, pa: g.hs, opp: g.h, home: g.n ? null : false });
  }
  for (const s of Object.values(seq)) s.sort((a, b) => a.d.localeCompare(b.d));
  return seq;
}

/** Maximal runs of games meeting `test`: [{ start, end, n }] (indexes into the team's games). */
function runs(games, test) {
  const out = [];
  let s = -1;
  games.forEach((g, i) => {
    if (test(g)) { if (s < 0) s = i; }
    else if (s >= 0) { out.push({ start: s, end: i - 1, n: i - s }); s = -1; }
  });
  if (s >= 0) out.push({ start: s, end: games.length - 1, n: games.length - s });
  return out;
}

// Scoring and allowing runs worth a line: the highest bar he's on a 2+ run of, if few teams have gone one game further.
const BARS = [
  ...[150, 145, 140, 135, 130].map((x) => ({ key: `pa${x}`, fam: "pa", test: (g) => g.pa >= x, say: `allowed ${x}+` })),
  ...[150, 145, 140, 135, 130].map((x) => ({ key: `pf${x}`, fam: "pf", test: (g) => g.pf >= x, say: `scored ${x}+` })),
  ...[85, 90, 95].map((x) => ({ key: `held${x}`, fam: "held", test: (g) => g.pa < x, say: `held opponents under ${x}` })),
  ...[85, 90, 95].map((x) => ({ key: `low${x}`, fam: "low", test: (g) => g.pf < x, say: `scored under ${x}` })),
  // 0.72.5 (the user's post, 11/15: "Kings last 4 games: lost by 33, 14, 27, 31, all at home"): margins.
  ...[30, 25, 20, 15].map((x) => ({ key: `lostby${x}`, fam: "lostby", test: (g) => g.pa - g.pf >= x, say: `lost by ${x}+` })),
  ...[30, 25, 20, 15].map((x) => ({ key: `wonby${x}`, fam: "wonby", test: (g) => g.pf - g.pa >= x, say: `won by ${x}+` })),
  // 0.203.0 (the user, 11/30, of "Warriors have lost 5 straight road games by 20+, tied for 2nd-most in NBA history"): the
  // same margins over a team's road games alone, and its home games alone ("in N straight road games").
  ...["road", "home"].flatMap((where) => [
    ...[30, 25, 20, 15].map((x) => ({ key: `${where}lostby${x}`, fam: `${where}lostby`, where, test: (g) => g.pa - g.pf >= x, say: `lost by ${x}+`, games: `${where} games` })),
    ...[30, 25, 20, 15].map((x) => ({ key: `${where}wonby${x}`, fam: `${where}wonby`, where, test: (g) => g.pf - g.pa >= x, say: `won by ${x}+`, games: `${where} games` })),
  ]),
];
const sub = (games, where) => (where === "road" ? games.filter((g) => g.home === false) : where === "home" ? games.filter((g) => g.home === true) : games);
// Blowouts that aren't in a row: 25+ in three or more of a team's last five games of a season.
const SPAN = 5, BLOW = 25;
const blowouts = (games, sign) => games.map((g) => (sign * (g.pf - g.pa) >= BLOW ? Math.abs(g.pf - g.pa) : 0));
/** The most 25+ games (sign 1: wins, -1: losses) a team had in any SPAN straight games of each season: { season: n }. */
function spanMax(games, sign) {
  const bySeason = {};
  for (const g of games) (bySeason[seasonOf(g.d)] ??= []).push(g);
  const out = {};
  for (const [s, gs] of Object.entries(bySeason)) {
    const b = blowouts(gs, sign); let best = 0;
    for (let i = 0; i < b.length; i++) { let n = 0; for (let j = i; j < Math.min(b.length, i + SPAN); j++) if (b[j]) n++; if (n > best) best = n; }
    out[s] = best;
  }
  return out;
}
// Starts: from the 5th game to the season's midpoint. 0.200.0 (the user, 11/30, of PHX 9-10 "worst since 2019-20" and ATL 13-6
// "best since 2014-15 (13-6)": "what is the standard deviation that warrants a note? how many years apart does it register as
// noteworthy?"): a start is a line when it is 1.5+ standard deviations from .500 (what luck alone gives a .500 team over n
// games: sqrt(n)/2 wins; 13-6 is 1.6, 9-10 is 0.2) and the team hasn't had one as good (or as bad) in 10+ seasons, or ever in
// its games on file. A start that matches the one it is measured against says so ("when it was also 13-6").
export const START = { games: 5, until: 41, seasons: 10, z: 1.5 };
const RARE = 3; // at most this many team runs as long as tonight's would be, since 2016-17

/**
 * Lines for each team (all 30; the storylines keep tonight's).
 * -> [{ team, kind: "teamwatch", stat, n, text, score, then: { n, teams: [{ team, season }] } }]
 */
export function streakWatch({ history = null, rows = [], today = null, deep = null } = {}) {
  const seq = teamSeqs(history, rows);
  if (deep) for (const [t, older] of Object.entries(deep.seq || {})) if (seq[t]) seq[t] = [...older.filter((g) => g.d < seq[t][0].d), ...seq[t]];
  const fromOf = (t) => deep?.from?.[t] || WINDOW, wholeOf = (t) => !!deep?.whole?.[t];
  const LW = deep?.league || WINDOW;                                   // the window every team shares
  const shared = Object.fromEntries(Object.entries(seq).map(([t, games]) => [t, deep ? games.filter((g) => seasonOf(g.d) >= LW) : games]));
  const out = [];
  // League-wide runs for every bar, once.
  const league = {};
  for (const b of BARS) {
    league[b.key] = [];
    for (const [t, all] of Object.entries(shared)) { const games = sub(all, b.where); for (const r of runs(games, b.test)) league[b.key].push({ team: t, n: r.n, end: games[r.end].d, current: r.end === games.length - 1 }); }
  }
  const spans = { "-1": {}, "1": {} };
  for (const [t, games] of Object.entries(shared)) { spans["-1"][t] = spanMax(games, -1); spans["1"][t] = spanMax(games, 1); }
  // 0.80: every team's seasons, for starts compared across years.
  const bySeason = {};
  for (const [t, games] of Object.entries(seq)) { bySeason[t] = {}; for (const g of games) (bySeason[t][seasonOf(g.d)] ??= []).push(g); }
  const winsIn = (list, n) => (list.length >= n ? list.slice(0, n).filter((g) => g.pf > g.pa).length : null);
  // The longest run of seasons in a row a team opened n-0, with the season it ended in.
  const perfectRuns = (t, n, skip) => { let run = 0, best = 0; for (const s of Object.keys(bySeason[t]).sort()) { if (s === skip) continue; run = winsIn(bySeason[t][s], n) === n ? run + 1 : 0; best = Math.max(best, run); } return best; };
  for (const [team, games] of Object.entries(seq)) {
    if (!games.length) continue;
    const last = games[games.length - 1];
    if (today && seasonOf(last.d) !== seasonOf(today)) continue;
    // 4. The start of the season against the team's other starts (0.80): the best or worst through this many games
    //    in START.seasons or more, and an unbeaten start one win from matching last season's.
    {
      const cur = seasonOf(last.d), mine = bySeason[team][cur], n = mine.length, w = winsIn(mine, n);
      const prior = Object.keys(bySeason[team]).filter((x) => x < cur).sort().reverse();
      const zStart = (w - n / 2) / (Math.sqrt(n) / 2);
      if (n >= START.games && n <= START.until && prior.length >= START.seasons) {
        for (const side of ["best", "worst"]) {
          if (side === "best" ? zStart < START.z : zStart > -START.z) continue;
          const beat = (x) => { const pw = winsIn(bySeason[team][x], n); return pw != null && (side === "best" ? pw >= w : pw <= w); };
          const i = prior.findIndex(beat);
          if (i !== -1 && i < START.seasons) continue;
          const pw = i === -1 ? null : winsIn(bySeason[team][prior[i]], n);
          const when = i === -1 ? (wholeOf(team) ? `in franchise history (since ${prior[prior.length - 1]})` : `since at least ${prior[prior.length - 1]}`) : pw === w ? `since ${prior[i]}, when it was also ${pw}-${n - pw}` : `since ${prior[i]} (${pw}-${n - pw})`;
          out.push({ team, kind: "teamwatch", stat: `start-${side}`, n,
            text: `${team} is ${w}-${n - w}: its ${side} start through ${n} games ${when}`, score: 3.1 + Math.min(0.9, (i === -1 ? prior.length : i) * 0.08) });
        }
      }
      if (n >= 3 && w === n && n < START.until) {
        let k = 0;
        for (const x of prior) { if (winsIn(bySeason[team][x], n + 1) === n + 1) k++; else break; }
        if (k >= 1) {
          const others = Object.keys(seq).filter((t) => t !== team && perfectRuns(t, n + 1) >= k + 1).length + (perfectRuns(team, n + 1, cur) >= k + 1 ? 1 : 0);
          const ordK = `${k + 1}${k + 1 === 2 ? "nd" : k + 1 === 3 ? "rd" : "th"}`;
          out.push({ team, kind: "teamwatch", stat: "start-perfect", n,
            text: `${team} is ${n}-0: a win tonight makes it ${n + 1}-0 for the ${ordK} straight season${others ? "" : ` (no team has done that since ${LW})`}`, score: 3.6 + (others ? 0 : 0.5) });
        }
      }
    }
    // 1. Wins and losses.
    const won = last.pf > last.pa;
    const wl = runs(games, (g) => (g.pf > g.pa) === won);
    const cur = wl[wl.length - 1];
    if (cur && cur.end === games.length - 1) {
      const want = cur.n + 1;
      const prior = wl.slice(0, -1).filter((r) => r.n >= want).pop();
      const gap = prior ? cur.start - prior.end : Infinity;
      if (want >= 3 && gap >= GAP_GAMES) {
        const what = `${want}-game ${won ? "winning" : "losing"} streak`;
        const since = prior ? `since ${seasonOf(games[prior.end].d)} (${monthYear(games[prior.end].d)})` : wholeOf(team) ? `in franchise history (since ${fromOf(team)})` : `since at least ${fromOf(team)}`;
        out.push({ team, kind: "teamwatch", stat: won ? "W" : "L", n: cur.n,
          text: `${team} has ${won ? "won" : "lost"} ${cur.n} straight: a ${won ? "win" : "loss"} tonight would be its first ${what} ${since}`,
          score: 3 + Math.min(1.5, (prior ? gap / GAP_GAMES : 4) * 0.35) });
      }
    }
    // 2. Scoring and allowing: per family, the bar whose run is rarest one game further (then the longest run).
    for (const fam of ["pa", "pf", "held", "low", "lostby", "wonby", "roadlostby", "roadwonby", "homelostby", "homewonby"]) {
      let best = null;
      for (const b of BARS.filter((x) => x.fam === fam)) {
        const mine = sub(shared[team], b.where), r = runs(mine, b.test).pop();
        // A road (home) run is about the team's latest road (home) game; it is "current" only if no other kind of game came after
        // that broke it, which a home game between two road losses doesn't.
        if (!r || r.end !== mine.length - 1 || r.n < (b.where ? 3 : 2)) continue;
        const others = league[b.key].filter((x) => !(x.team === team && x.current));
        const atN = others.filter((x) => x.n >= r.n), atNext = others.filter((x) => x.n >= r.n + 1);
        if (atNext.length > RARE) continue;
        if (!best || atNext.length < best.atNext.length || (atNext.length === best.atNext.length && r.n > best.r.n)) best = { b, r, atN, atNext };
      }
      if (!best) continue;
      const { b, r, atN, atNext } = best;
      // The same run said for all games already (every game of it on the road): not again for the road alone.
      if (b.where && out.some((o) => o.team === team && o.stat === b.key.replace(b.where, "") && o.n >= r.n)) continue;
      const name = (list) => list.slice(-3).map((x) => `${x.team} ${seasonOf(x.end)}`).join(", ");
      const n1 = r.n + 1;
      const head = atN.length === 0 ? `no other team has done it since ${LW}`
        : `${atN.length === 1 ? "one other team" : `${atN.length} other teams`} since ${LW}${atN.length <= 3 ? ` (${name(atN)})` : ""}`;
      const tail = atN.length === 0 ? "" : atNext.length === atN.length ? "" : atNext.length ? `; only ${name(atNext)} went ${n1}+` : `; none went ${n1}`;
      // 0.208.6: `where` (home or road), so tonight's list keeps the run only when the team plays there tonight
      out.push({ team, kind: "teamwatch", stat: b.key, n: r.n, ...(b.where ? { where: b.where } : {}),
        text: `${team} has ${b.say} in ${r.n} straight${b.games ? ` ${b.games}` : ""}: ${head}${tail}`,
        score: 3.2 + (atNext.length === 0 ? 0.8 : 0) + (atN.length <= 1 ? 0.4 : 0), then: { n: n1, teams: atNext.map((x) => ({ team: x.team, season: seasonOf(x.end) })) } });
    }
    // 3. Blowouts in a short span (0.72.5): 25+ in three or more of the last five, the latest among them.
    for (const sign of [-1, 1]) {
      const cur = seasonOf(last.d);
      const mine = games.filter((g) => seasonOf(g.d) === cur).slice(-SPAN);
      const b = blowouts(mine, sign), k = b.filter(Boolean).length;
      if (k < 3 || !b[b.length - 1]) continue;
      const others = [];
      for (const [t, bySeason] of Object.entries(spans[String(sign)])) for (const [s, n] of Object.entries(bySeason)) if (!(t === team && s === cur)) others.push({ team: t, season: s, n });
      const atK = others.filter((x) => x.n >= k), atK1 = others.filter((x) => x.n >= k + 1);
      if (atK1.length > RARE) continue;
      const name = (list) => list.slice(-3).map((x) => `${x.team} ${x.season}`).join(", ");
      const head = atK.length === 0 ? `no other team has had ${k} in a ${SPAN}-game span since ${LW}`
        : `${atK.length === 1 ? "one other team has" : `${atK.length} other teams have`} had ${k} in a ${SPAN}-game span since ${LW}${atK.length <= 3 ? ` (${name(atK)})` : ""}`;
      const tail = atK1.length ? `; only ${name(atK1)} had ${k + 1}` : atK.length ? `; none had ${k + 1}` : "";
      out.push({ team, kind: "teamwatch", stat: sign < 0 ? "blown25" : "rout25", n: k,
        text: `${team} has ${sign < 0 ? "lost" : "won"} ${k} of its last ${mine.length} by ${BLOW}+ (by ${b.filter(Boolean).join(", ")}): ${head}${tail}`,
        score: 3.3 + (atK1.length === 0 ? 0.6 : 0) + (atK.length <= 1 ? 0.4 : 0), then: { n: k + 1, teams: atK1.map((x) => ({ team: x.team, season: x.season })) } });
    }
  }
  return out;
}
