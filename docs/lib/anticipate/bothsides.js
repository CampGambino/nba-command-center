/**
 * Both sides of tonight's game in one small club (0.344.0).
 *
 * The user, 12/14/26, 6:57 PM, with Underdog NBA's "Players shooting 50/40/90 this season (min. 100 FGM): Stephen Curry,
 * Cam Spencer. End of list." on the night Golden State played at Memphis: "this is something we track. the warriors and
 * grizzlies are playing tonight. I don't see even a hint of these in the notes section. i want to be told about these from
 * my command center and not rely on twitter accounts … there are plenty more matchup variations that could be highlighted
 * … because the players are facing each other or even the teams." His ruling (`claude/rulings-2026-12-14-review.md`, 6),
 * in Claude's words, told to him: when a claim the site already makes is true of players, or of teams, on both sides of
 * tonight's game, and few in the league share it, it is said once as a matchup line naming both and how many in the league
 * are in it. Rarity is counted over the whole league, not tonight's teams. How few is "few" is Claude's and starts
 * conservative (BOTH).
 *
 * The claims, each with its whole-league count:
 *   club     50-40-90: qualified on all three lines and at all three (leaders.json, as clubLines counts it)
 *   led10    a losing record when leading by 10+ (at most BOTH.teams teams have one), or both among the three teams with
 *            the most losses after leading by 10+ (flowstats.json by10, as flowTeamLines counts it)
 *   late15   both have lost a game they led by 15+ in the 4th quarter (or won one they trailed by 15+), and at most
 *            BOTH.teams teams have; counted all season, said only while one of the two sides' games is inside the 14-day shelf
 *   stated   two lines, one a side, that each say "one of N players/teams …" with the same N and the same words after it
 *            (any finder's or notes line), N at most BOTH.players (players) or BOTH.teams (teams)
 * A side's own line for the claim, when tonight has one, is folded under the matchup line (the "+1 more" button).
 * Pure: -> { lines, drop } (drop: the source lines folded in).
 */
// players / teams: the most in the league for a club to count as small. Its score: the better side's own line + bump, at
// least base + step for each place under five ("the only two": 3.6; one of five: 3.0). All Claude's, conservative.
export const BOTH = { players: 5, teams: 4, bump: 0.3, base: 3.0, step: 0.2 };
const WORDN = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const SAY = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const say = (n) => SAY[n] || String(n);
const joinAnd = (xs) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const plain = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Every qualified player at 50-40-90 league-wide: [{ id, team, name, line }] (clubLines' test with no shortfall). */
export function fiftyFortyNinety(leaders) {
  const K = Object.fromEntries((leaders?.shootKeys || []).map((k, i) => [k, i])), out = [];
  for (const r of leaders?.shooting || []) {
    const L = (leaders.lines || []).map((l) => { const m = r[K[`${l.key}.m`]], a = r[K[`${l.key}.a`]]; return { pct: l.pct, q: r[K[`${l.key}.q`]] === 1, a, p: a ? (100 * m) / a : 0 }; });
    if (L.length !== 3 || !L.every((l) => l.q && l.a && l.p >= l.pct)) continue;
    out.push({ id: String(r[K.id]), team: r[K.team], name: leaders.names?.[r[K.id]] || String(r[K.id]), line: L.map((l) => l.p.toFixed(1)).join(" / ") });
  }
  return out;
}

/** "one of three players this season to …" -> { n, group, rest } (rest: the words after the group, plain, numbers kept). */
export function statedClub(text) {
  const m = /\bone of (two|three|four|five|[2-5]) (players|teams|rookies|guards|forwards|centers|duos|pairs)\b([^.;→]{0,160})/i.exec(plain(text));
  if (!m) return null;
  const n = WORDN[m[1].toLowerCase()] ?? Number(m[1]);
  // what the club is: its own words, without a parenthesis that names the others ("(with MIL, UTA)")
  const rest = m[3].replace(/\s*\((?:with|along with|joining)[^)]*\)/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
  return rest.length >= 8 ? { n, group: m[2].toLowerCase(), rest } : null;
}

export function bothSidesLines(lines, games, { leaders = null, flow = null, today = null, shelf = 14 } = {}) {
  // late15 rests on single games: at least one of them inside his 14-day shelf for one-off games (his 12/8 ruling 4; the 12/15
  // review dropped Denver's and Portland's old comebacks), or the line would bring them back as news
  const fresh = (gs) => !today || (gs || []).some((x) => x.d && (Date.parse(today) - Date.parse(x.d)) / 864e5 <= shelf);
  const out = [], drop = new Set();
  const mk = (g, text, sources, tag, n) => {
    for (const s of sources) drop.add(s);
    const best = sources.reduce((m, s) => Math.max(m, s.score || 0), 0);
    // 0.353.0 (the user, 12/16: "if the point of the note is their matchup tonight, then no need to mention they are meeting
    // tonight"): the line no longer ends ", and they meet tonight"; `was` keeps the old words so its first-seen date stays
    out.push({ kind: "matchup", team: g.away, also: [g.home], game: `${g.away}@${g.home}`, tag, both: true, text, was: `${text}, and they meet tonight`,
      score: Math.round(Math.max(BOTH.base + BOTH.step * Math.max(0, 5 - n), best + BOTH.bump) * 100) / 100,
      ...(sources.length ? { folded: sources.map((s) => ({ kind: s.kind, text: s.text })), absorbed: sources.flatMap((s) => [s.text, ...(s.absorbed || [])]), merged: sources.map((s) => s.key || s.kind) } : {}) });
  };
  // club: 50-40-90, the players with tonight's own club line (so nobody who is out tonight)
  const C = fiftyFortyNinety(leaders);
  if (C.length && C.length <= BOTH.players) {
    for (const g of games) {
      const at = (t) => C.filter((p) => p.team === t).map((p) => ({ p, l: lines.find((l) => l.kind === "club" && l.team === t && plain(l.text).startsWith(`${plain(p.name)}: shooting 50-40-90`)) })).filter((x) => x.l);
      const A = at(g.away), H = at(g.home);
      if (!A.length || !H.length) continue;
      const mine = [...A, ...H], rest = C.filter((p) => !mine.some((x) => x.p.id === p.id));
      const who = joinAnd(mine.map((x) => `${x.p.name} (${x.p.team}, ${x.p.line})`));
      const n = C.length;
      mk(g, `${who} ${n === mine.length ? `are the only ${say(n)} qualified players shooting 50-40-90 this season` : `are ${say(mine.length)} of the ${say(n)} qualified players shooting 50-40-90 this season (also ${joinAnd(rest.map((p) => `${p.name}, ${p.team}`))})`}`, mine.map((x) => x.l), "Both sides · 50-40-90", n);
    }
  }
  // led10 and late15: the league's table (flowstats.json by10)
  const B = flow?.by10 || {}, tris = Object.keys(B);
  if (tris.length) {
    const losing = tris.filter((t) => B[t].upL > B[t].upW);
    const rank = (t) => tris.filter((o) => B[o].upL > B[t].upL).length + 1;
    const lostLate = tris.filter((t) => (B[t].lateLost || []).length), wonLate = tris.filter((t) => (B[t].lateWon || []).length);
    const lateN = tris.reduce((a, t) => a + (B[t].lateLost || []).length, 0);
    for (const g of games) {
      const [a, h] = [g.away, g.home];
      if (!B[a] || !B[h]) continue;
      const own = (t, k) => lines.filter((l) => l.team === t && String(l.key || "").startsWith(`${k}|${t}`));
      const rec = (t) => `${t} ${B[t].upW}-${B[t].upL}`;
      if (losing.includes(a) && losing.includes(h) && losing.length <= BOTH.teams) {
        const others = losing.filter((t) => t !== a && t !== h);
        mk(g, `${rec(a)} and ${rec(h)} when leading by 10+ this season: ${losing.length === 2 ? "the only two teams with a losing record in those games" : `two of the ${say(losing.length)} teams with a losing record in those games (also ${others.join(", ")})`}`, [...own(a, "led10"), ...own(h, "led10")], "Both sides · leading by 10+", losing.length);
      } else if (B[a].upL >= 3 && B[h].upL >= 3 && rank(a) <= 3 && rank(h) <= 3 && tris.filter((t) => rank(t) <= 3).length <= BOTH.teams) {
        const top = tris.filter((t) => rank(t) <= 3), others = top.filter((t) => t !== a && t !== h);
        mk(g, `${a} has lost ${B[a].upL} games after leading by 10+ this season and ${h} ${B[h].upL}: two of the ${say(top.length)} teams with the most such losses${others.length ? ` (also ${others.map((t) => `${t} ${B[t].upL}`).join(", ")})` : ""}`, [...own(a, "led10"), ...own(h, "led10")], "Both sides · leading by 10+", top.length);
      }
      if (lostLate.includes(a) && lostLate.includes(h) && lostLate.length <= BOTH.teams && (fresh(B[a].lateLost) || fresh(B[h].lateLost))) {
        const na = B[a].lateLost.length, nh = B[h].lateLost.length;
        mk(g, `${a} and ${h} have ${say(na + nh)} of the league's ${say(lateN)} losses after leading by 15+ in the 4th quarter this season (${a} ${na}, ${h} ${nh})`, [...own(a, "late15").filter((l) => /\|lost$/.test(l.key)), ...own(h, "late15").filter((l) => /\|lost$/.test(l.key))], "Both sides · 15+ leads lost", lostLate.length);
      }
      if (wonLate.includes(a) && wonLate.includes(h) && wonLate.length <= BOTH.teams && (fresh(B[a].lateWon) || fresh(B[h].lateWon))) {
        const na = B[a].lateWon.length, nh = B[h].lateWon.length;
        mk(g, `${a} and ${h} have ${say(na + nh)} of the league's ${say(lateN)} wins after trailing by 15+ in the 4th quarter this season (${a} ${na}, ${h} ${nh})`, [...own(a, "late15").filter((l) => /\|won$/.test(l.key)), ...own(h, "late15").filter((l) => /\|won$/.test(l.key))], "Both sides · 15+ comebacks", wonLate.length);
      }
    }
  }
  // stated: two lines that name the same small club in their own words
  const said = new Set();
  for (const g of games) {
    const side = (t) => lines.filter((l) => l.team === t && !drop.has(l) && !l.both).map((l) => ({ l, c: statedClub(l.text) })).filter((x) => x.c);
    for (const x of side(g.away)) for (const y of side(g.home)) {
      if (x.c.n !== y.c.n || x.c.group !== y.c.group || x.c.rest !== y.c.rest || x.c.n > (x.c.group === "teams" ? BOTH.teams : BOTH.players)) continue;
      const who = [x.l.player || x.l.team, y.l.player || y.l.team];
      if (who[0] === who[1] || said.has(`${g.away}@${g.home}|${x.c.rest}`)) continue;
      said.add(`${g.away}@${g.home}|${x.c.rest}`);
      const restWords = (/\bone of (?:two|three|four|five|[2-5]) (?:players|teams|rookies|guards|forwards|centers|duos|pairs)\b([^.;→]{0,160})/i.exec(plain(x.l.text)) || [])[1] || "";
      const clean = restWords.replace(/\s*\((?:with|along with|joining)[^)]*\)/gi, "").replace(/\s+/g, " ").trim();
      mk(g, `${who[0]} (${x.l.team}) and ${who[1]} (${y.l.team}) are ${x.c.n === 2 ? `the only ${x.c.group}` : `two of the ${say(x.c.n)} ${x.c.group}`} ${clean}`, [x.l, y.l], "Both sides", x.c.n);
    }
  }
  return { lines: out, drop };
}
