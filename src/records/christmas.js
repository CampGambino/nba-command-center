/**
 * Christmas Day (the user, 12/19/26: "I added a new pdf … It holds all Christmas Day game records. We'll need to read it and
 * save the relevant data to use to compare for games played on Christmas. Games played that day are also regular games so the
 * usual trackers and alerts will work but also need alerts for Christmas Day games highs and record and what not").
 *
 * The book is src/data/christmas-guide-2026.json (the NBA's 2026 Christmas Day Media Guide, through Christmas 2025). A current
 * player's Christmas career line is not the guide's: it is counted here from his career logs (every regular-season game of
 * every current player's career, src/data/player-logs-career.json.gz), which the tests hold equal to every current player the
 * guide names.
 */
export const XMAS = "12-25";
export const XMAS_STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm"];
export const isChristmas = (date) => typeof date === "string" && date.slice(5, 10) === XMAS;

/** career: { columns, players: { espnId: [row] } } -> { espnId: { g, w, l, pts, …, best: { stat: [value, date] }, games: [[date, opp, home, result, …stats]] } } */
export function christmasCareers(career) {
  const col = Object.fromEntries(career.columns.map((c, i) => [c, i])), out = {};
  for (const [id, rows] of Object.entries(career.players || {})) {
    for (const r of rows) {
      if (!isChristmas(r[col.date])) continue;
      const t = out[id] || (out[id] = { g: 0, w: 0, l: 0, best: {}, games: [], ...Object.fromEntries(XMAS_STATS.map((s) => [s, 0])) });
      t.g++; r[col.result] === "W" ? t.w++ : t.l++;
      for (const s of XMAS_STATS) {
        const v = Number(r[col[s]]) || 0;
        t[s] += v;
        if (!t.best[s] || v > t.best[s][0]) t.best[s] = [v, r[col.date]];
      }
      t.games.push([r[col.date], r[col.opp], r[col.home], r[col.result], ...XMAS_STATS.map((s) => Number(r[col[s]]) || 0)]);
    }
  }
  return out;
}

/** The guide's stat keys are the site's, bar threes: the guide's "3pm" is the logs' "fg3m". */
export const GUIDE_KEY = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", "3pm": "fg3m", fgm: "fgm", ftm: "ftm" };

const BOX = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "tov", "stl", "blk", "oreb", "dreb", "pf", "pm"];   // PLAYER_BOX_KEYS
const LIST_OF = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "3pm", fgm: "fgm", ftm: "ftm" };
const WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes", fgm: "field goals", ftm: "free throws" };
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const yrs = (n) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] || String(n);
const r2 = (x) => Math.round(x * 100) / 100;

/** This season's line for every player in the store's games: { id: { gp, pts, …, td } } (a game counts with minutes > 0). */
export function seasonOf(rows) {
  const out = {};
  for (const g of rows || []) for (const [id, v] of Object.entries(g.pl || {})) {
    if (!(v[2] > 0)) continue;
    const s = out[id] || (out[id] = { gp: 0, td: 0, ...Object.fromEntries(BOX.map((k) => [k, 0])) });
    s.gp++;
    BOX.forEach((k, i) => { s[k] += Number(v[3 + i]) || 0; });
    if (["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(v[3 + BOX.indexOf(k)]) || 0) >= 10).length >= 3) s.td++;
  }
  return out;
}

/**
 * The rules, Claude's (start slightly conservative, the user's 12/6 word for new parts); his to move.
 *  reach: a career-list row is in reach when what he needs is no more than his season average in that stat (one ordinary game)
 *  minGp: games this season before a season average counts
 *  teamHigh: a team's own Christmas mark is near when a player's season average is at least this share of it
 *  debutPpg: a Christmas debut line for a scorer at or above this average
 *  tdShare: a Christmas triple-double line for a player with one before and triple-doubles in at least this share of his games
 */
export const XMAS_RULES = { minGp: 5, teamHigh: 0.8, debutPpg: 25, tdShare: 0.2 };

/**
 * Pre-game lines for a Christmas slate. book: the guide file; careers: christmasCareers(); season: seasonOf(); slate: [{ away, home }];
 * teamOf: espnId -> team tonight; names: espnId -> name; finalsWinner: tri-code of the last champion; today: YYYY-12-25.
 * Every line: kind "record" (the page's Records & milestones), applies tonight, listOnly false, its facts as fields.
 */
export function christmasLines({ book, careers, season, slate, teamOf, names, finalsWinner, today, nameKey, played = [], starts = {} }) {
  if (!isChristmas(today) || !book || !slate?.length) return [];
  const out = [], key = nameKey || ((s) => String(s).toLowerCase());
  // 0.370.86 (the user, 12/22: "Go"; his words of 12/19 for the cards: "a mark set in an earlier 12/25 game counts for the
  // later ones"): what the players of today's finished Christmas games did, for the lines of the games that tip after
  // them. played: christmasView().played; starts: "AWAY@HOME" -> tip (ms). A game with no tip time on file counts for no one.
  const PL = { pts: 1, reb: 2, ast: 3, stl: 4, blk: 5, fg3m: 6, fgm: 7, ftm: 8 }, dayCache = {};
  const tipOf = (g) => (g ? starts[`${g.away}@${g.home}`] ?? null : null);
  const dayOf = (team) => {
    if (dayCache[team]) return dayCache[team];
    const mine = tipOf(slate.find((g) => g.away === team || g.home === team)), by = {};
    for (const g of played) {
      const t = tipOf(g);
      if (g.d !== today || g.home === team || g.away === team || mine == null || t == null || !(t < mine)) continue;
      for (const [pid, r] of Object.entries(g.pl || {})) {
        const nm = names[pid] || pid, e = by[key(nm)] || (by[key(nm)] = { id: pid, name: nm, td: 0 });
        for (const st of Object.keys(PL)) e[st] = (e[st] || 0) + (Number(r[PL[st]]) || 0);
        if (["pts", "reb", "ast", "stl", "blk"].filter((st) => (Number(r[PL[st]]) || 0) >= 10).length >= 3) e.td++;
      }
    }
    return (dayCache[team] = by);
  };
  // a printed career list as it stands at this team's tip: today's earlier numbers added to its names, and a current
  // player the list stops short of who has reached its last row today
  const listNow = (L0, st, team) => {
    const day = dayOf(team);
    if (!L0 || !Object.keys(day).length) return { L: L0, moved: new Set() };
    const moved = new Set(), on = new Set(L0.map((r) => key(r[1])));
    const L = L0.map((r) => { const add = day[key(r[1])]?.[st] || 0; if (add) moved.add(key(r[1])); return [r[0] + add, ...r.slice(1)]; });
    const floor = L0.length ? L0[L0.length - 1][0] : Infinity;
    for (const e of Object.values(day)) { const tot = (careers[e.id]?.[st] || 0) + (e[st] || 0); if (!on.has(key(e.name)) && e[st] > 0 && tot >= floor) { L.push([tot, e.name]); moved.add(key(e.name)); } }
    return { L: L.map((r, i) => [r, i]).sort((x, y) => y[0][0] - x[0][0] || x[1] - y[1]).map((x) => x[0]), moved };
  };
  const tonight = new Set(slate.flatMap((g) => [g.away, g.home]));
  const R = book.teamRecords.teams;
  const players = Object.entries(teamOf).filter(([id, t]) => tonight.has(t) && season[id] && season[id].gp >= XMAS_RULES.minGp);

  // 1. Christmas career lists (p. 12): the best row of the printed list he can pass or tie with an ordinary game of his
  for (const [id, team] of players) {
    const s = season[id], c = careers[id] || { g: 0 }, name = names[id] || id;
    for (const st of Object.keys(LIST_OF)) {
      const { L, moved } = listNow(book.career.lists[LIST_OF[st]], st, team);
      if (!L) continue;
      const mine = c[st] || 0, avg = s[st] / s.gp, others = L.filter((r) => key(r[1]) !== key(name));
      if (!others.length || mine <= 0 && st !== "pts") continue;
      const top = others[0][0];
      if (L.length && key(L[0][1]) === key(name) && mine >= top) continue;   // his record already: a game adds to it, no news
      const cand = others.filter((r) => r[0] >= mine && r[0] - mine + 1 <= Math.max(1, Math.round(avg)));
      if (!cand.length) continue;
      const r = cand[0], pass = r[0] - mine + 1, tie = r[0] - mine;
      const place = 1 + others.filter((x) => x[0] > r[0]).length, record = place === 1;
      const holders = others.filter((x) => x[0] === r[0]).map((x) => x[1]);
      const enter = place === others.length || (L.length >= 10 && r[0] === L[L.length - 1][0] && mine < r[0]);
      out.push({ kind: "record", team, player: name, stat: st, applies: true, key: `xmas|career|${id}|${st}`,
        score: r2(record ? 4.4 : place <= 3 ? 3.8 : enter ? 3.0 : 3.3),
        text: `${name} has ${mine} ${WORD[st]} on Christmas Day in ${c.g} game${c.g === 1 ? "" : "s"}; ${tie === 0 ? "level with" : tie + " behind"} ${holders.join(" and ")} (${r[0]}${holders.some((h) => moved.has(key(h))) ? ", with today's game" : ""})${record ? ", the Christmas record" : `, ${ord(place)} on the Christmas list`}: ${pass} tonight ${record ? "would set the record" : `would pass ${holders.length > 1 ? "them" : "him"}`} (he averages ${avg.toFixed(1)} this season)`,
        xmas: { list: "career", stat: st, mine, target: r[0], need: pass, place } });
    }
  }
  // 2. each team's own Christmas highs (pp. 5-9), when a player's season average is close to one
  for (const [id, team] of players) {
    const H = book.franchiseHighs[team], s = season[id], name = names[id] || id;
    if (!H) continue;
    for (const st of ["pts", "reb", "ast"]) {
      const rows = H[st]; if (!rows?.length) continue;
      const mark = rows[0][0], avg = s[st] / s.gp;
      if (rows.some((r) => key(r[1]) === key(name)) || avg < XMAS_RULES.teamHigh * mark) continue;
      const who = rows.map((r) => `${r[1]}, ${r[4]}`).join("; ");
      out.push({ kind: "record", team, player: name, stat: st, applies: true, key: `xmas|team|${team}|${id}|${st}`, score: 3.1,
        text: `The ${team} Christmas Day record for ${WORD[st]} in a game is ${mark} (${who}); ${name} averages ${avg.toFixed(1)} this season`,
        xmas: { list: "franchise", stat: st, target: mark } });
    }
  }
  // 3. a scorer's first Christmas: three players scored 40 in theirs (p. 4)
  for (const [id, team] of players) {
    const s = season[id], name = names[id] || id, ppg = s.pts / s.gp;
    if ((careers[id]?.g || 0) > 0 || ppg < XMAS_RULES.debutPpg) continue;
    const D = book.facts.fortyInDebut;
    out.push({ kind: "record", team, player: name, stat: "pts", applies: true, key: `xmas|debut|${id}`, score: 2.8,
      text: `${name} (${ppg.toFixed(1)} points a game) plays his first Christmas Day game; ${yrs(D.length)} players have scored 40 in their Christmas debut (${D.map((d) => `${d[0]} ${d[1]} in ${d[2]}`).join(", ")})`,
      xmas: { list: "debut" } });
  }
  // 4. a Christmas triple-double (p. 18) by a player who has one already and makes them often
  const TD = book.tripleDoubles.rows, tdBy = {};
  for (const r of TD) tdBy[key(r[1])] = (tdBy[key(r[1])] || 0) + 1;
  for (const [id, team] of players) {
    const s = season[id], name = names[id] || id, n = tdBy[key(name)] || 0;
    if (!n || s.td / s.gp < XMAS_RULES.tdShare) continue;
    // 0.370.86: with the triple-doubles of today's earlier games
    const dayTd = Object.values(dayOf(team)).filter((e) => e.td > 0), by = { ...tdBy };
    for (const e of dayTd) by[key(e.name)] = (by[key(e.name)] || 0) + e.td;
    const tdAll = TD.length + dayTd.reduce((a, e) => a + e.td, 0), tdWho = new Set(TD.map((r) => r[1])).size + dayTd.filter((e) => !(key(e.name) in tdBy)).length;
    const after = n + 1, above = Object.entries(by).filter(([k, v]) => v > after).length, level = Object.entries(by).filter(([k, v]) => v === after && k !== key(name)).length;
    const where = above === 0 ? (level ? "tie the record" : "be the most alone") : `put him ${level ? "tied for " : "alone in "}${ord(above + 1)}`;
    out.push({ kind: "record", team, player: name, applies: true, key: `xmas|td|${id}`, score: 3.4,
      text: `${name} has ${n} Christmas Day triple-double${n === 1 ? "" : "s"} (${tdAll} by ${tdWho} players${dayTd.length ? ", with today's" : ""}; Oscar Robertson has the most, 4); he has ${s.td} this season in ${s.gp} games. Another would ${where}`,
      xmas: { list: "td", have: n } });
  }
  // 5. the teams: Christmas records (p. 10), a running win streak (p. 11), the two teams' Christmas meetings (pp. 23-30), a Finals rematch (p. 19)
  const games = book.games.rows.filter((g) => !g.disputed);
  for (const g of slate) {
    for (const t of [g.away, g.home]) {
      const rec = R[t], streak = book.winningest.winStreaks.find((w) => w[1] === t && w[4]);
      if (!rec) { out.push({ kind: "record", team: t, applies: true, key: `xmas|first|${t}`, score: 2.6, text: `${t} play on Christmas Day for the first time` }); continue; }
      const [w, l] = rec.record.split("-").map(Number), hw = rec.home.split("-").map(Number);
      const homeFirst = t === g.home && hw[0] + hw[1] === 0;
      if (streak) {
        const longer = book.winningest.winStreaks.filter((x) => x[2] > streak[2] + 1), tied = book.winningest.winStreaks.filter((x) => x[2] === streak[2] + 1);
        out.push({ kind: "record", team: t, applies: true, key: `xmas|streak|${t}`, score: 3.6,
          text: `${t} have won ${streak[2]} straight on Christmas Day (${w}-${l} all-time, ${(w / (w + l)).toFixed(3).replace(/^0/, "")}); a win tonight would make ${streak[2] + 1}, ${longer.length ? `second only to ${longer.map((x) => `${x[1]}'s ${x[2]} (${x[3].replace("/", "-")})`).join(", ")}` : "the longest ever"}${tied.length ? `, level with ${tied.map((x) => x[1]).join(", ")}` : ""}`,
          xmas: { list: "streak", n: streak[2] } });
      }
      if (homeFirst) out.push({ kind: "record", team: t, applies: true, key: `xmas|homefirst|${t}`, score: 2.6,
        text: `${t} host a Christmas Day game for the first time (${w}-${l} on Christmas, all on the road)` });
    }
    const met = games.filter((x) => (x.homeTri === g.home && x.awayTri === g.away) || (x.homeTri === g.away && x.awayTri === g.home));
    const last = met[met.length - 1], wins = (t) => met.filter((x) => (x.homeTri === t) === (x.homePts > x.awayPts)).length;
    out.push({ kind: "record", team: g.home, applies: true, key: `xmas|meet|${g.away}|${g.home}`, score: met.length ? 2.4 : 2.7,
      text: met.length
        ? `${g.away} and ${g.home} meet on Christmas Day for the ${ord(met.length + 1)} time (${g.home} ${wins(g.home)}-${wins(g.away)}); last: ${last.date.slice(0, 4)}, ${last.homeTri} ${last.homePts}-${last.awayPts} ${last.awayTri}${last.ot ? ` (${last.ot})` : ""}`
        : `${g.away} and ${g.home} meet on Christmas Day for the first time`,
      xmas: { list: "meetings", n: met.length } });
    const FR = book.finalsRematches;
    if (finalsWinner && [g.away, g.home].includes(finalsWinner) && FR) {
      const n = FR.rows.length + 1;
      out.push({ kind: "record", team: finalsWinner, applies: true, key: `xmas|rematch|${g.away}|${g.home}`, score: 3.0,
        text: `A rematch of last season's Finals, the ${ord(n)} on Christmas Day; the defending champions (${finalsWinner}) ${FR.note.replace(/^Defending champions /, "").replace(/\.$/, "")}` });
    }
  }
  // 6. a coach on the winningest list whom the guide calls current (p. 4: Miami "under current head coach Erik Spoelstra (9-0)")
  for (const [t, coach] of Object.entries(book.facts.currentCoaches || {})) {
    if (!tonight.has(t)) continue;
    const C = book.winningest.coaches, row = C.find((c) => c[0] === coach);
    if (!row) continue;
    const best = C[0][1], atBest = C.filter((c) => c[1] === best && c[0] !== coach).map((c) => c[0]);
    out.push({ kind: "record", team: t, applies: true, key: `xmas|coach|${t}`, score: 2.9,
      text: `${coach} is ${row[1]}-${row[2]} on Christmas Day as a head coach; the most wins are ${best}, by ${atBest.join(" and ")}`,
      xmas: { list: "coach", wins: row[1] } });
  }
  return out;
}

/**
 * 0.370.124: a game of today that is already final, straight from ESPN's box score, in the shape of christmasView().played.
 * Results are kept through yesterday (scripts/situations.js `through`), so on 12/25 itself `played` was always empty and no
 * line of 0.370.86 could count the day's earlier games (seen 12/25/26: the 3:00 PM build, 13 minutes after SAS @ NYK's final,
 * logged "0 of today's games finished"). row: rowFromGame's; players: readGameDetail's ({ id: { side, min, s } }). null when
 * the box score does not add up to the final (a half-written box): it then counts for no one until the next build.
 */
export function playedNow(row, players) {
  if (!row || !players) return null;
  const pts = (side) => Object.values(players).filter((x) => x.side === side).reduce((a, x) => a + (Number(x.s?.[BOX.indexOf("pts")]) || 0), 0);
  if (pts("home") !== row.hs || pts("away") !== row.as) return null;
  return { d: row.d, home: row.h, away: row.a, hs: row.hs, as: row.as,
    pl: Object.fromEntries(Object.entries(players).filter(([, x]) => x.min > 0).map(([id, x]) => [id, [x.side === "home" ? row.h : row.a, ...["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm"].map((k) => Number(x.s[BOX.indexOf(k)]) || 0)]])) };
}
/**
 * docs/data/christmas.json, every build: what the bridge needs to tell a Christmas mark live (v96), and the record of this
 * season's 12/25 games once played. players: every current player with a Christmas game before this season, by ESPN id:
 * [games, wins, losses, pts, reb, ast, stl, blk, fg3m, fgm, ftm], his team now and his name; `played`: this season's Christmas
 * games so far (the store's box scores), so a mark set in the noon game is the mark for the later ones.
 */
export function christmasView({ book, careers, rows, teamOf, names, today, generatedAt, veterans }) {
  const players = {};
  for (const [id, c] of Object.entries(careers)) players[id] = { n: names[id] || null, t: teamOf[id] || null, c: [c.g, c.w, c.l, ...XMAS_STATS.map((s) => c[s])] };
  const played = (rows || []).filter((g) => isChristmas(g.d) && g.pl).map((g) => ({ d: g.d, home: g.h, away: g.a, hs: g.hs, as: g.as,
    pl: Object.fromEntries(Object.entries(g.pl).filter(([, v]) => v[2] > 0).map(([id, v]) => [id, [v[0] === 0 ? g.h : g.a, ...["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm"].map((k) => Number(v[3 + BOX.indexOf(k)]) || 0)]])) }));
  return { v: 1, generatedAt, today, source: book.source, through: book.through, cols: ["g", "w", "l", ...XMAS_STATS],
    singleGame: book.singleGame, singleGameCut: book.singleGameCut, rookie: book.rookie, teamGame: book.teamGame.lists, franchiseHighs: book.franchiseHighs,
    career: book.career.lists, careerCut: book.career.cut, tripleDoubles: book.tripleDoubles.rows, teamRecords: book.teamRecords.teams,
    winStreaks: book.winningest.winStreaks, fortyInDebut: book.facts.fortyInDebut, players, played,
    // a rookie: a player in this season's box scores with no game in the career logs (every current player's career through last season)
    rookies: veterans ? [...new Set((rows || []).flatMap((g) => Object.keys(g.pl || {})))].filter((id) => !veterans.has(id)).sort() : [] };
}
