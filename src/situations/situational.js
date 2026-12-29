/**
 * Situational splits, players and teams (0.187.0; the user, 11/28: "it all matters if it is a drastic outlier or significant
 * departure from the norm, especially for the top players in the league. same for teams", and "build it").
 *
 * This season's games, cut four ways, each side against the other:
 *   home / road
 *   the second night of a back-to-back / every other game
 *   against teams over .500 (their record before that game) / against the rest
 *   without a teammate (one of his team's scorers, SIT.mateMin+ a game, out while he played) / with him
 * Players (SIT.ppg+ points a game): points a game and shooting. Teams: scoring margin a game and record.
 * A cut is kept when the gap is drastic (players: 6+ points and a quarter of his average, or 10+ points of FG% on 50+ shots
 * a side; teams: 10+ points of margin a game) and the chance that it is luck is 1 in 20 or less (a two-sample test). One
 * line a player or team, its strongest cut; ranked by that chance and how good the player or team is.
 *
 *   situationalLines({ rows, names, slate, teamOf, today }) -> [{ kind: "sit", team, player, id, key, text, score, cut, chance, tonight?, tonightNo?, alt? }]
 *   0.205.0: `tonight` = which side tonight is on, when the cut applies tonight; `tonightNo` = his strongest cut doesn't
 *   apply tonight (the page keeps it, the briefing doesn't); `alt` = the strongest cut that does apply (briefing only).
 */
import { normTail } from "./splits.js";

// 0.370.16 (the user, 12/18: "can drop 15 points a game to count as scorer to 12 points", "can drop to 2 back-to-back
// second nights"): ppg 12 (15 before, Claude's) and minB2B 2 (3 before, Claude's). `rankPpg` keeps a line's rank where it
// was: the lift for how much he scores is still measured from 15, so a 12-point scorer starts a little under a 15-point
// one and nobody already listed moves. A team's back-to-back split keeps 3 second nights (`teamMinB2B`): his words were
// about players.
export const SIT = { ppg: 12, rankPpg: 15, minSide: 4, minB2B: 2, teamMinB2B: 3, ptsGap: 6, ptsRel: 0.25, fgGap: 0.10, fgMin: 50, teamGap: 10, teamMin: 5, p: 0.05, mateMin: 15, mateMinOut: 3 };   // mateMin stays 15 (Claude's, not ruled): at 12 the 12/18 page gained "LaMelo Ball without Terrence Shannon Jr." at #8
const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const pct = (m, a) => (a ? `${r1((100 * m) / a)}%` : "n/a");
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
/** Welch's two-sample test on two lists of numbers: the one-sided chance of a gap this big. */
export function gapChance(a, b, floor = 3) {
  const va = Math.max(floor, sd(a)) ** 2 / a.length, vb = Math.max(floor, sd(b)) ** 2 / b.length;
  return normTail(Math.abs(mean(a) - mean(b)) / Math.sqrt(va + vb));
}
/** Two shooting rates: the one-sided chance of a gap this big (pooled two-proportion test). */
export function rateChance(m1, a1, m2, a2) {
  const p = (m1 + m2) / (a1 + a2), se = Math.sqrt(p * (1 - p) * (1 / a1 + 1 / a2));
  return se > 0 ? normTail(Math.abs(m1 / a1 - m2 / a2) / se) : 1;
}

// 0.316.0 (the user, 12/10: "are player home/road stats displayed anywhere on the command center? … and do we check all
// stats?", then "build those for home/road splits"): home against road in more than points and field-goal shooting, for
// every player the stat is a real part of (HR: his season average at least `min`), and every cut that passes kept, not only
// a player's strongest. Each bar is Claude's, set a little tight (his rule of 12/6 for new weights): `minSide` games a side,
// a gap of `gap` a game that is also `rel` of his average (threes: or `pctGap` of 3P% on `minAtt` tries a side; free throws:
// `gap` of FT% on `minAtt` tries a side), and a chance of `p` (1 in 50) or less, where points and FG% keep 1 in 20.
// `i` is the stat's place in a results row's player line; `stat` is the ranker's name for it (briefing.js ZERO_STAT).
// Where such a line ranks is set low to start (`base` 1.7 where a cut in points starts at 2.8): measured 12/10 at 2.8, a
// star's assists at home and away was 6th on the home page and six of these lines took pre-game card places in NBA Live.
// At 1.7 the first 50 are as they were. A line of this kind is also `listOnly`: on the ranked list and the Home / road page,
// never in a game's card (src/anticipate/tonight.js), so NBA Live's pre-game cards are untouched (card changes are the
// user's go).
export const HR = { minSide: 5, p: 0.02, base: 1.7, count: [
  { k: "reb", i: 10, words: "rebounds", min: 6, gap: 2.5, rel: 0.25, floor: 2, stat: "reb" },
  { k: "ast", i: 11, words: "assists", min: 4, gap: 2, rel: 0.25, floor: 1.5, stat: "ast" },
  { k: "stl", i: 13, words: "steals", min: 1.2, gap: 0.8, rel: 0.4, floor: 0.8, stat: "stl" },
  { k: "blk", i: 14, words: "blocks", min: 1.2, gap: 0.8, rel: 0.4, floor: 0.8, stat: "blk" },
  { k: "tov", i: 12, words: "turnovers", min: 2.5, gap: 1.2, rel: 0.3, floor: 1, stat: "tov" },
], threes: { k: "fg3", min: 1.5, gap: 1.2, rel: 0.3, floor: 1, pctGap: 0.12, minAtt: 40, stat: "fg3m" }, ft: { k: "ft", gap: 0.12, minAtt: 40, stat: "ftm" } };
// what the Home / road page's table holds for a side: games, minutes, then the box-score columns and plus-minus, as totals
export const HR_COLS = ["g", "min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "pm"];
// 0.370.112: a line's stat (`hr`) as the Home / road page names its stats (docs/homeroad.html `STATS`), for the link to a row
export const HR_PAGE = { reb: "reb", ast: "ast", stl: "stl", blk: "blk", tov: "tov", fg3: "fg3m", ft: "ftp" };
const HR_MD = (d) => `${Number(String(d).slice(5, 7))}/${Number(String(d).slice(8, 10))}`;
const HR_AT = { min: 2, pts: 3, reb: 10, ast: 11, stl: 13, blk: 14, tov: 12, fgm: 4, fga: 5, fg3m: 6, fg3a: 7, ftm: 8, fta: 9, pm: 18 };

/** One line a player or team: its strongest cut (and, on a slate night, the strongest that applies tonight). */
/** 0.370.127: are two shooting rates out of the noise for that many shots? 1.3 pooled standard errors: the pages' own line
 *  between noise and a gap worth showing (site/compare.js CLEAR.noise). Claude's bar, the lower of the two it could be. */
export const CMP_CLEAR = 1.3;
export function rateApart(m1, n1, m2, n2, z = CMP_CLEAR) {
  if (!(n1 > 0) || !(n2 > 0)) return false;
  const p = (m1 + m2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se > 0 && Math.abs(m1 / n1 - m2 / n2) / se >= z;
}
export function situationalLines(args) { return core(args).lines; }
/**
 * The same, with every cut that passes (`every`: lines with no "tonight" said; a player's or team's strongest among them
 * is the one `lines` has) and every player's home and road totals (`table`: [{ id, name, team, tonight, h, r }], h and r
 * in HR_COLS order; a neutral-site game is in neither).
 */
export function situationalAll(args) { return core(args); }
function core({ rows = [], names = {}, slate = [], teamOf = (id, t) => t, today = null } = {}) {
  const playing = new Set((slate || []).flatMap((g) => [g.home, g.away]));
  const games = [...rows].filter((g) => g.pl && g.hs != null).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  // each team's record before each game, its previous game's date (back-to-backs) and its games in order
  const rec = {}, prev = {}, ctx = new Map();
  const day = (d) => Date.parse(`${d}T12:00:00Z`) / 864e5;
  for (const g of games) {
    const c = {};
    for (const [t, o] of [[g.h, g.a], [g.a, g.h]]) {
      const ro = rec[o] || { w: 0, l: 0 };
      c[t] = { home: t === g.h && !g.n, road: t !== g.h && !g.n, b2b: prev[t] != null && day(g.d) - prev[t] === 1, oppAbove: ro.w + ro.l >= 5 ? ro.w > ro.l : null, opp: o };
    }
    ctx.set(g, c);
    const hw = g.hs > g.as;
    (rec[g.h] ??= { w: 0, l: 0 })[hw ? "w" : "l"]++; (rec[g.a] ??= { w: 0, l: 0 })[hw ? "l" : "w"]++;
    prev[g.h] = day(g.d); prev[g.a] = day(g.d);
  }
  // 0.205.0 (the user, 12/1, of "PHX on the second night of a back-to-back: 3-0": "this only makes sense to list if they are
  // playing on the second night of a back-to-back"): what tonight is for each team playing, so a cut is told on a night
  // it applies, and says which side tonight is on.
  const tonight = {};
  for (const g of slate || []) for (const [t, o] of [[g.home, g.away], [g.away, g.home]]) {
    const ro = rec[o] || { w: 0, l: 0 };
    tonight[t] = { home: g.neutral ? null : t === g.home, b2b: today != null && prev[t] != null && day(today) - prev[t] === 1, oppAbove: ro.w + ro.l >= 5 ? ro.w > ro.l : null, opp: o };
  }
  // a cut applies tonight when tonight falls on one of its sides (a back-to-back only on the second night; a teammate's
  // absence only when he missed the team's last game too, the nearest sign he is out tonight)
  // 0.370.60 (the 12/21 audit, finding 6; the 12/19 review's finding 13): the note counts the games. "(he missed the
  // last game)" stood on Ayo Dosunmu's line without Anthony Edwards on 12/21, when Edwards had missed Minnesota's last 25.
  const lastGame = {}, teamGames = {};
  for (const g of games) { lastGame[g.h] = g; lastGame[g.a] = g; (teamGames[g.h] ??= []).push(g); (teamGames[g.a] ??= []).push(g); }
  const missedRun = (t, m) => { const G = teamGames[t] || []; let n = 0; for (let k = G.length - 1; k >= 0 && !(G[k].pl[m] && G[k].pl[m][2] > 0); k--) n++; return n; };
  const applies = (cut, t) => {
    const n = tonight[t];
    if (!n) return { ok: false };
    if (cut === "home") return n.home == null ? { ok: false } : { ok: true, say: n.home ? "tonight: at home" : "tonight: on the road", side: n.home ? 0 : 1 };
    if (cut === "b2b") return n.b2b ? { ok: true, say: "tonight: the second night of a back-to-back", side: 0 } : { ok: false };
    if (cut === "above") return n.oppAbove == null ? { ok: false } : { ok: true, say: `tonight: ${n.opp}, ${n.oppAbove ? "over" : "at or under"} .500`, side: n.oppAbove ? 0 : 1 };
    if (cut.startsWith("without|")) { const m = cut.split("|")[1], lg = lastGame[t]; const miss = lg ? missedRun(t, m) : 0; return miss ? { ok: true, say: miss === 1 ? "he missed the last game" : `he has missed the last ${miss} games`, side: 0 } : { ok: false }; }
    return { ok: false };
  };
  const played = (g, id) => g.pl[id] && (g.pl[id][2] > 0 || (g.z || []).includes(id));
  // players' games: { d, team, pts, fgm, fga, c }
  const P = {};
  for (const g of games) for (const id of Object.keys(g.pl)) {
    if (!played(g, id)) continue;
    const r = g.pl[id], t = r[0] === 0 ? g.h : g.a;
    (P[id] ??= []).push({ g, team: t, pts: r[3], fgm: r[4], fga: r[5], c: ctx.get(g)[t], r });
  }
  const ppgOf = (id) => mean(P[id].map((x) => x.pts));
  const out = [], every = [], table = [];
  // 0.206.0: NYK "3-3 … 7-2" is 15 of its 20 games; the 5 against opponents who hadn't played 5 yet are said, so the two
  // sides don't read as the whole season
  const early = (cut, n) => (cut === "above" && n > 0 ? ` (${n} early game${n === 1 ? "" : "s"}, against teams that hadn't played 5 yet, in neither)` : "");
  // [cut, side A, side B]: a game in neither (a neutral site; an opponent with fewer than 5 games) counts on neither side
  const CUTS = [
    ["home", (x) => x.c.home, (x) => x.c.road, "at home", "on the road"],
    ["b2b", (x) => x.c.b2b, (x) => !x.c.b2b, "on the second night of a back-to-back", "in his other games"],
    ["above", (x) => x.c.oppAbove === true, (x) => x.c.oppAbove === false, "against teams over .500 (their record going in)", "against the rest"],
  ];
  for (const [id, list] of Object.entries(P)) {
    const tri = teamOf(id, list[list.length - 1].team) || list[list.length - 1].team, name = names[id] || id;
    {
      const tot = (l) => HR_COLS.map((k) => (k === "g" ? l.length : Math.round(l.reduce((s, x) => s + (Number(x.r[HR_AT[k]]) || 0), 0) * 10) / 10));
      const n = tonight[tri];
      table.push({ id, name, team: tri, tonight: n && n.home != null ? (n.home ? "home" : "road") : null, h: tot(list.filter((x) => x.c.home)), r: tot(list.filter((x) => x.c.road)) });
    }
    if (list.length < 8) continue;
    const ppg = ppgOf(id), scorer = ppg >= SIT.ppg;
    const cands = [], outGames = {};   // outGames (0.370.158): the games behind each "without|<teammate>" cut, for its table
    const judge = (cut, a, b, sayA, sayB, min = SIT.minSide) => {
      if (a.length < min || b.length < SIT.minSide) return;
      const pa = mean(a.map((x) => x.pts)), pb = mean(b.map((x) => x.pts));
      const fa = a.reduce((s, x) => [s[0] + x.fgm, s[1] + x.fga], [0, 0]), fb = b.reduce((s, x) => [s[0] + x.fgm, s[1] + x.fga], [0, 0]);
      const ptsBig = Math.abs(pa - pb) >= SIT.ptsGap && Math.abs(pa - pb) >= SIT.ptsRel * ppg;
      const fgBig = fa[1] >= SIT.fgMin && fb[1] >= SIT.fgMin && Math.abs(fa[0] / fa[1] - fb[0] / fb[1]) >= SIT.fgGap;
      if (!ptsBig && !fgBig) return;
      const chance = Math.min(ptsBig ? gapChance(a.map((x) => x.pts), b.map((x) => x.pts), 4) : 1, fgBig ? rateChance(fa[0], fa[1], fb[0], fb[1]) : 1);
      if (chance > SIT.p) return;
      // 0.202.0: both sides as numbers too, for the Splits table's columns
      const side = (l, f, label) => ({ label, g: l.length, pts: r1(mean(l.map((x) => x.pts))), fgm: f[0], fga: f[1] });
      cands.push({ cut, chance, small: Math.min(a.length, b.length) < SIT.minSide, sides: [side(a, fa, sayA), side(b, fb, sayB)], text: `${name} ${sayA}: ${r1(pa)} points a game on ${pct(fa[0], fa[1])} shooting (${a.length} games); ${sayB}: ${r1(pb)} on ${pct(fb[0], fb[1])} (${b.length})${early(cut, list.length - a.length - b.length)}` });
    };
    if (scorer) for (const [cut, a, b, sayA, sayB] of CUTS) judge(cut, list.filter(a), list.filter(b), sayA, sayB, cut === "b2b" ? SIT.minB2B : SIT.minSide);
    // 0.316.0: home against road in the other stats (HR, above), for any player the stat is a real part of
    {
      const a = list.filter((x) => x.c.home), b = list.filter((x) => x.c.road);
      if (a.length >= HR.minSide && b.length >= HR.minSide) {
        const col = (l, i) => l.map((x) => Number(x.r[i]) || 0), sum = (l, i) => col(l, i).reduce((s, v) => s + v, 0);
        const add = (h, chance, sides, text) => { if (chance <= HR.p) cands.push({ cut: "home", stat: h.stat, hr: h.k, chance, small: false, sides, text }); };
        for (const h of HR.count) {
          const va = col(a, h.i), vb = col(b, h.i), all = mean(col(list, h.i)), ma = mean(va), mb = mean(vb);
          if (all < h.min || Math.abs(ma - mb) < h.gap || Math.abs(ma - mb) < h.rel * all) continue;
          add(h, gapChance(va, vb, h.floor), [{ label: "at home", g: a.length, v: r1(ma) }, { label: "on the road", g: b.length, v: r1(mb) }],
            `${name} at home: ${r1(ma)} ${h.words} a game (${a.length} games); on the road: ${r1(mb)} (${b.length})`);
        }
        {
          const h = HR.threes, va = col(a, 6), vb = col(b, 6), all = mean(col(list, 6)), ma = mean(va), mb = mean(vb), ta = [sum(a, 6), sum(a, 7)], tb = [sum(b, 6), sum(b, 7)];
          const madeBig = all >= h.min && Math.abs(ma - mb) >= h.gap && Math.abs(ma - mb) >= h.rel * all;
          const pctBig = ta[1] >= h.minAtt && tb[1] >= h.minAtt && Math.abs(ta[0] / ta[1] - tb[0] / tb[1]) >= h.pctGap;
          if (madeBig || pctBig) add(h, Math.min(madeBig ? gapChance(va, vb, h.floor) : 1, pctBig ? rateChance(ta[0], ta[1], tb[0], tb[1]) : 1),
            [{ label: "at home", g: a.length, v: r1(ma), m: ta[0], a: ta[1] }, { label: "on the road", g: b.length, v: r1(mb), m: tb[0], a: tb[1] }],
            `${name} at home: ${r1(ma)} threes a game on ${pct(ta[0], ta[1])} from three (${a.length} games); on the road: ${r1(mb)} on ${pct(tb[0], tb[1])} (${b.length})`);
        }
        {
          const h = HR.ft, ta = [sum(a, 8), sum(a, 9)], tb = [sum(b, 8), sum(b, 9)];
          if (ta[1] >= h.minAtt && tb[1] >= h.minAtt && Math.abs(ta[0] / ta[1] - tb[0] / tb[1]) >= h.gap) add(h, rateChance(ta[0], ta[1], tb[0], tb[1]),
            [{ label: "at home", g: a.length, m: ta[0], a: ta[1] }, { label: "on the road", g: b.length, m: tb[0], a: tb[1] }],
            `${name} at home: ${pct(ta[0], ta[1])} at the line (${ta[0]}-${ta[1]}, ${a.length} games); on the road: ${pct(tb[0], tb[1])} (${tb[0]}-${tb[1]}, ${b.length})`);
        }
      }
    }
    // without a teammate: one of his team's scorers (SIT.mateMin+ a game) out of a game he played, for the same team
    const team = list[list.length - 1].team;
    const mates = !scorer ? [] : Object.keys(P).filter((m) => m !== id && P[m].some((x) => x.team === team) && ppgOf(m) >= SIT.mateMin);
    for (const m of mates) {
      const mine = list.filter((x) => x.team === team);
      const mateTeamGames = new Set(P[m].filter((x) => x.team === team).map((x) => x.g));
      if (!mateTeamGames.size) continue;
      const ds = [...mateTeamGames].map((g) => g.d).sort(), first = ds[0], lastD = ds[ds.length - 1];
      // only games while the teammate was on the team: from his first game for it to his last, or, while he is still on its
      // roster, through the team's latest game.
      // 0.285.0 (the 12/7 home page review, finding 1: "Pascal Siakam without Tyrese Haliburton … (15 games) … (he missed
      // the last game)" when it was 16; Haliburton was Out on 12/2 and that game, Siakam's latest, was in neither side;
      // the user, 12/8: "Proceed with what you would fix first"): the games he has missed since he last played are games
      // without him. A teammate who has left (teamOf puts him elsewhere, or his own latest game was for another team) still
      // ends at his last game for the team.
      const here = (teamOf(m, team) || team) === team && P[m][P[m].length - 1].team === team;
      const span = mine.filter((x) => x.g.d >= first && (here || x.g.d <= lastD));
      const without = span.filter((x) => !mateTeamGames.has(x.g)), withHim = span.filter((x) => mateTeamGames.has(x.g));
      if (without.length < SIT.mateMinOut) continue;
      outGames[`without|${m}`] = without;
      judge(`without|${m}`, without, withHim, `without ${names[m] || m}`, `with him`, SIT.mateMinOut);
    }
    if (!cands.length) continue;
    cands.sort((a, b) => a.chance - b.chance);
    // three games a side (back-to-backs, a teammate out) is a small sample: ranked a little lower
    // (0.316.0: a player under 15 a game can have a line now, on another stat; he ranks under a scorer by up to 0.4)
    const scoreOf = (c) => Math.round(((c.stat ? HR.base : 2.8) + Math.min(0.8, -Math.log10(c.chance) / 3) + Math.max(-0.4, Math.min(0.6, (ppg - SIT.rankPpg) / 20)) + (playing.has(tri) ? 0.2 : 0) - (c.small ? 0.3 : 0)) * 100) / 100;
    // 0.298.0: a "without" split names its teammate (`mate`), so tonight's injury report can say whether it applies
    // 0.370.28 (the user, 12/18 and 12/19, as in edges.js): home against road, and winning teams against the rest, as two
    // columns of numbers for the home page (`cmp`); the sentence is unchanged
    // 0.370.102 (the user, 12/23, of "Deni Avdija without Damian Lillard: 20.9 points a game on 40.1% shooting (11 games); with
    // him: 24.9 on 51.9% (16) (he has missed the last 11 games)": "something that can be shown similar to player's quarter
    // split or by opponent record"): a split without a teammate and a back-to-back split are drawn the same way. What the
    // sentence adds for tonight ("he has missed the last 11 games") is the graphic's small print.
    const CMP_HEAD = { home: ["home and road", "Home", "Road"], above: ["by the opponent's record", "vs. over .500", "The rest"], b2b: ["back-to-backs", "2nd night", "Other games"] };
    const cmpFor = (c, extra) => {
      const cut0 = c.cut.split("|")[0], mate = cut0 === "without" ? names[c.cut.split("|")[1]] : null;
      const H = mate ? [`without ${mate}`, "Without", "With"] : CMP_HEAD[c.cut], [a, b] = c.sides || [];
      if (!H || !a || !b) return null;
      const pn = (m, n) => (n ? Math.round((1000 * m) / n) / 10 : null);
      const rows = a.pts != null
        // 0.370.127 (the user, 12/26, of Anthony Davis's 54.3% against 55.1%: "is the anthony davis field goal percentage different
        // enough to display?"): no. The shooting row is there only when the two rates are clearly apart for that many shots
        // (1.3 pooled standard errors, CMP_CLEAR: out of the pages' "noise")
        ? [{ k: "pts", l: "Points a game", now: Number(a.pts), was: Number(b.pts) }, ...(rateApart(a.fgm, a.fga, b.fgm, b.fga) ? [{ k: "fg", l: "Field goal %", made: `${a.fgm}-${a.fga}`, now: pn(a.fgm, a.fga), was: pn(b.fgm, b.fga), pct: true }] : [])]
        : a.v != null && /: [\d.]+ ([a-z][a-z -]*?) a game/.test(c.text) ? [{ k: c.hr || "v", l: `${c.text.match(/: [\d.]+ ([a-z][a-z -]*?) a game/)[1].replace(/^./, (ch) => ch.toUpperCase())} a game`, now: Number(a.v), was: Number(b.v) }] : [];
      const ok = rows.filter((r) => Number.isFinite(r.now) && Number.isFinite(r.was));
      const say = mate && typeof extra?.tonight === "string" ? extra.tonight.replace(/^./, (ch) => ch.toUpperCase()) : "";
      return ok.length ? { head: `${name}, ${H[0]}`, now: `${H[1]} · ${a.g} G`, was: `${H[2]} · ${b.g} G`, sub: say, rows: ok } : null;
    };
    // 0.370.112 (the display rules, 12/23: "A fact has one home; the home page's line links to its row"; the user: "Well go
    // with your proposals", and "next" for this page, 12/24): tonight's home / road line carries his games this season on
    // tonight's side and the way to his one row among every player (homeroad.html, his row pinned, the line's stat chosen).
    const hrTable = (c, extra) => {
      if (c.cut !== "home" || typeof extra?.tonight !== "string") return null;
      const ap = applies("home", tri); if (!ap.ok) return null;
      const home = ap.side === 0, gs = list.filter((x) => (home ? x.c.home : x.c.road)), o = c.sides?.[home ? 1 : 0];
      if (!gs.length) return null;
      const h = c.hr ? HR.count.find((x) => x.k === c.hr) : null, lab = c.hr === "fg3" ? "3PT" : c.hr === "ft" ? "FT" : h ? String(h.words).replace(/^./, (ch) => ch.toUpperCase()) : null;
      const cellOf = (x) => (c.hr === "fg3" ? `${x.r[6]}-${x.r[7]}` : c.hr === "ft" ? `${x.r[8]}-${x.r[9]}` : h ? Number(x.r[h.i]) || 0 : null);
      const there = home ? "on the road" : "at home", what = h ? `${h.words} ` : c.hr === "fg3" ? "threes " : "";
      const other = o ? (o.pts != null ? `${o.pts} points a game in his ${o.g} ${there}` : o.v != null ? `${o.v} ${what}a game in his ${o.g} ${there}` : o.a ? `${o.m}-${o.a} in his ${o.g} ${there}` : "") : "";
      return { title: `${name} ${home ? "at home" : "on the road"} this season${other ? ` (${other})` : ""}`, cols: ["Date", "Game", "MIN", ...(lab ? [lab] : ["PTS", "FG"])],
        rows: gs.map((x) => [HR_MD(x.g.d), `${home ? "vs" : "@"} ${x.c.opp}`, Math.round(Number(x.r[2]) || 0), ...(lab ? [cellOf(x)] : [x.pts, `${x.fgm}-${x.fga}`])]),
        link: `homeroad.html?p=${encodeURIComponent(name)}${c.hr ? `&stat=${HR_PAGE[c.hr] || "pts"}` : ""}`, linkText: "His row among every player" };
    };
    // 0.370.158 (the user, 12/29/26, of Austin Reaves's two tiles side by side: "reaves has a table for games against 10 best
    // records but not without a teammate"): tonight's line without a teammate carries the games he played without him, as the
    // home / road line carries its games, and the way to every teammate's numbers without him (players.html).
    const mateTable = (c, extra) => {
      if (!c.cut.startsWith("without|") || typeof extra?.tonight !== "string") return null;
      const gs = outGames[c.cut], mate = names[c.cut.split("|")[1]];
      if (!gs?.length || !mate) return null;
      return { title: `${name} without ${mate} this season`, cols: ["Date", "Game", "MIN", "PTS", "FG"],
        rows: gs.map((x) => [HR_MD(x.g.d), `${x.c.home ? "vs" : x.c.road ? "@" : "neutral,"} ${x.c.opp}`, Math.round(Number(x.r[2]) || 0), x.pts, `${x.fgm}-${x.fga}`]),
        link: `players.html?team=${tri}&out=${encodeURIComponent(mate)}`, linkText: `Every ${tri} player without him` };
    };
    const line = (c, extra) => ({ kind: "sit", team: tri, player: name, id, key: `sit|${id}|${c.cut}${c.hr ? `|${c.hr}` : ""}`, ...(c.stat ? { stat: c.stat, hr: c.hr, listOnly: true } : {}), ...(c.cut.startsWith("without|") && names[c.cut.split("|")[1]] ? { mate: names[c.cut.split("|")[1]] } : {}), text: c.text, score: scoreOf(c), cut: c.cut.split("|")[0], chance: Number(c.chance.toPrecision(2)), sides: c.sides, rare: c.chance <= 0.001, ...(cmpFor(c, extra) ? { cmp: cmpFor(c, extra) } : {}), ...(hrTable(c, extra) || mateTable(c, extra) ? { table: hrTable(c, extra) || mateTable(c, extra) } : {}), ...extra });
    const push = (c, extra) => out.push(line(c, extra));
    // 0.316.0: his one line stays a cut in points or shooting when he has one (the strongest; tonight, the strongest that
    // applies); a cut in another stat is his line only when he has none, so no line the page had gives way to a new one
    cands.sort((a, b) => (a.stat ? 1 : 0) - (b.stat ? 1 : 0) || a.chance - b.chance);
    for (const c of cands) every.push(line(c, c === cands[0] ? { best: true } : {}));
    // the page's line is his strongest cut; tonight's is his strongest cut that applies tonight, told with tonight's side
    const best = cands[0], bestT = playing.has(tri) ? cands.find((c) => applies(c.cut, tri).ok) : null;
    if (bestT === best) push(best, { tonight: applies(best.cut, tri).say });
    else { push(best, { tonightNo: true }); if (bestT) push(bestT, { tonight: applies(bestT.cut, tri).say, alt: true }); }
    // 0.351.0 (told to the user 12/8: a player's line for tonight is his strongest split that applies, which is often "without
    // X" now that a teammate's absence counts, and his next split, Ty Jerome's 25.6 points at home against 19.8 on the road,
    // was then not shown; his "Build", 12/14): when tonight's line is a split without a teammate, his strongest other cut in
    // points or shooting that applies tonight is told too (`next`). It passed the same bar; only the one-line rule held it.
    if (bestT && bestT.cut.startsWith("without|")) {
      const next = cands.find((c) => c !== bestT && c !== best && !c.stat && !c.cut.startsWith("without|") && applies(c.cut, tri).ok);
      if (next) push(next, { tonight: applies(next.cut, tri).say, alt: true, next: true });
    }
  }
  // teams: margin a game
  const T = {};
  for (const g of games) for (const t of [g.h, g.a]) { const mine = t === g.h; (T[t] ??= []).push({ g, m: mine ? g.hs - g.as : g.as - g.hs, c: ctx.get(g)[t] }); }
  for (const [t, list] of Object.entries(T)) {
    const wp = list.filter((x) => x.m > 0).length / list.length, cands = [];
    const sayT = { home: ["at home", "on the road"], b2b: ["on the second night of a back-to-back", "in its other games"], above: ["against teams over .500 (their record going in)", "against the rest"] };
    for (const [cut, ta, tb] of CUTS) {
      const a = list.filter(ta), b = list.filter(tb), min = cut === "b2b" ? SIT.teamMinB2B : SIT.teamMin;
      if (a.length < min || b.length < SIT.teamMin) continue;
      const ma = mean(a.map((x) => x.m)), mb = mean(b.map((x) => x.m));
      if (Math.abs(ma - mb) < SIT.teamGap) continue;
      const chance = gapChance(a.map((x) => x.m), b.map((x) => x.m), 8);
      if (chance > SIT.p) continue;
      const wl = (l) => `${l.filter((x) => x.m > 0).length}-${l.filter((x) => x.m < 0).length}`, sg = (x) => (x >= 0 ? `+${r1(x)}` : `−${r1(-x)}`);
      const tside = (l, label) => ({ label, g: l.length, w: l.filter((x) => x.m > 0).length, l: l.filter((x) => x.m < 0).length, m: r1(mean(l.map((x) => x.m))) });
      cands.push({ cut, chance, sides: [tside(a, sayT[cut][0]), tside(b, sayT[cut][1])], text: `${t} ${sayT[cut][0]}: ${wl(a)}, ${sg(ma)} a game; ${sayT[cut][1]}: ${wl(b)}, ${sg(mb)}${early(cut, list.length - a.length - b.length)}` });
    }
    if (!cands.length) continue;
    cands.sort((a, b) => a.chance - b.chance);
    const scoreOf = (c) => Math.round((2.8 + Math.min(0.8, -Math.log10(c.chance) / 3) + Math.min(0.5, Math.max(0, wp - 0.4)) + (playing.has(t) ? 0.2 : 0)) * 100) / 100;
    // 0.370.112: a team's home / road line for tonight carries its games on tonight's side and the way to its row
    const hrTable = (c, extra) => {
      if (c.cut !== "home" || typeof extra?.tonight !== "string") return null;
      const ap = applies("home", t); if (!ap.ok) return null;
      const home = ap.side === 0, gs = list.filter((x) => (home ? x.c.home : x.c.road)), o = c.sides?.[home ? 1 : 0];
      if (!gs.length) return null;
      return { title: `${t} ${home ? "at home" : "on the road"} this season${o ? ` (${o.w}-${o.l} ${home ? "on the road" : "at home"})` : ""}`, cols: ["Date", "Game", "Result"],
        rows: gs.map((x) => { const mine = t === x.g.h; return [HR_MD(x.g.d), `${home ? "vs" : "@"} ${x.c.opp}`, `${x.m > 0 ? "W" : "L"} ${mine ? x.g.hs : x.g.as}-${mine ? x.g.as : x.g.hs}`]; }),
        link: `homeroad.html?t=${t}#teamsec`, linkText: "Their row among every team" };
    };
    const line = (c, extra) => ({ kind: "sit", team: t, player: null, id: `team:${t}`, key: `sit|${t}|${c.cut}`, text: c.text, score: scoreOf(c), cut: c.cut, chance: Number(c.chance.toPrecision(2)), sides: c.sides, teamLine: true, rare: c.chance <= 0.001, ...(hrTable(c, extra) ? { table: hrTable(c, extra) } : {}), ...extra });
    const push = (c, extra) => out.push(line(c, extra));
    for (const c of cands) every.push(line(c, c === cands[0] ? { best: true } : {}));
    const best = cands[0], bestT = playing.has(t) ? cands.find((c) => applies(c.cut, t).ok) : null;
    if (bestT === best) push(best, { tonight: applies(best.cut, t).say });
    else { push(best, { tonightNo: true }); if (bestT) push(bestT, { tonight: applies(bestT.cut, t).say, alt: true }); }
  }
  const home = {};
  for (const [t, n] of Object.entries(tonight)) if (n.home != null) home[t] = n.home ? "home" : "road";
  return { lines: out.sort((a, b) => b.score - a.score), every: every.sort((a, b) => a.chance - b.chance), table, tonight: home };
}
