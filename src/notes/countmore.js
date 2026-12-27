/**
 * More of what a notes sentence says, counted again from the box scores (0.370.140): the findings of the daily reviews of 12/8 to 12/23
 * that would tell a reader something false and had no count of ours (`claude/findings-count-2026-12-26.md`). src/notes/recount.js calls
 * `more` on each line; a rule is for every team and player, and says nothing when the sentence and the box scores agree. His rulings: our
 * number is shown beside the notes' words (12/4); a place or a tie is called on the number as printed (0.370.84).
 *   -> { note, tag?, whole? } a note of ours, { past: why } a line of another season, or null
 */
import { gamesOf } from "./career.js";

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const num = (w) => NUM[String(w).toLowerCase()] ?? parseFloat(String(w).replace(/,/g, ""));
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const fmt = (n) => n.toLocaleString("en-US"), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const flat = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
const last = (n) => flat(n).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop();
const N = "\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve", ORDW = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d{1,2}(?:st|nd|rd|th)";
const STATS = [["fg3m", "3-pointers?|three-pointers?|threes|triples|3PM|3FGM", "threes"], ["oreb", "offensive rebounds?", "offensive rebounds"], ["pts", "points?|PTS", "points"], ["reb", "rebounds?|REB", "rebounds"], ["ast", "assists?|AST", "assists"], ["stl", "steals?|STL", "steals"], ["blk", "blocks?|BLK", "blocks"]];
const SW = STATS.map((x) => x[1]).join("|"), statOf = (w) => STATS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(String(w).trim()));
const placeIn = (vs, v) => ({ place: 1 + vs.filter((x) => x > v + 1e-9).length, level: vs.filter((x) => Math.abs(x - v) <= 1e-9).length });
const fits = (p, said) => said >= p.place && said <= p.place + p.level - 1;
const sayPlace = (p) => `${p.level > 1 ? "tied for " : ""}${ord(p.place)}`, tagPlace = (p, w = "in NBA") => (p.place === 1 && p.level === 1 && w === "in NBA" ? "Leads NBA" : `${p.level > 1 ? "T-" : ""}${ord(p.place)} ${w}`);
const round = (v, d = 1) => Math.round(v * 10 ** d + 1e-9) / 10 ** d;
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0] || "");
/** Each player's games this season, over all his teams: id -> { name, g: [row + d, team] }. */
function byPlayer(league) {
  const P = new Map();
  for (const [t, T] of Object.entries(league?.teams || {})) for (const r of T.rows || []) for (const p of r.pl || []) (P.get(p.id) || P.set(p.id, { name: p.name, g: [] }).get(p.id)).g.push({ ...p, d: r.d, team: t });
  return P;
}
/** "2+ steals and 2+ blocks", "30+ points, five-plus rebounds and five-plus assists" -> [{ stat, min, say }] */
export function marksOf(text) {
  return [...String(text).matchAll(new RegExp(`(${N})(?:\\+|-plus| or more)?\\s+(${SW})\\b`, "gi"))].map((m) => ({ stat: statOf(m[2]), min: num(m[1]) })).filter((x) => x.stat).map((x) => ({ stat: x.stat[0], min: x.min, say: `${x.min}+ ${x.stat[2]}` }));
}
const meets = (marks) => (p) => marks.every((m) => (p[m.stat] || 0) >= m.min);

/** The NBA Guide's record for threes made in a row, as our own run lines say it (src/anticipate/tonight.js SHOT_RECORDS.fg3; a test keeps the two alike). */
export const MADE_THREES_RECORD = [13, "Brent Price, Terry Mills and Shake Milton"];
const RULES = [
  // "McDaniels is one six players in the NBA this season with 2+ steals and 2+ blocks in three or more games"
  function gameClub(t, { P, thru }) {
    const m = new RegExp(`\\bone (?:of )?(?:only |just )?(${N}) players in the (?:NBA|league)(?: this season)? with ([^.;]{5,70}?) in (${N}) or more games\\b`, "i").exec(t), marks = m ? marksOf(m[2]) : [];
    if (!marks.length) return null;
    const have = [...P.values()].filter((x) => x.g.filter(meets(marks)).length >= num(m[3])).length;
    return have !== num(m[1]) ? { note: `Count check: ${have} players have ${list(marks.map((x) => x.say))} in ${num(m[3])} or more games this season${thru}, not ${num(m[1])}.`, tag: `1 of ${have} this season` } : null;
  },
  // "Ball also became the 10th player in the NBA to record 15+ assists in a game this season"
  function nthToRecord(t, { P, id }) {
    const m = new RegExp(`\\bthe (${ORDW}) player in the (?:NBA|league) to (?:record|have|post) ([^.;]{4,60}?) in a game this season\\b`, "i").exec(t), marks = m ? marksOf(m[2]) : [], me = P.get(String(id));
    if (!marks.length || !me) return null;
    const first = (x) => x.g.filter(meets(marks)).map((g) => g.d).sort()[0], mine = first(me);
    if (!mine) return null;
    const ds = [...P.values()].map(first).filter(Boolean), before = ds.filter((d) => d < mine).length, same = ds.filter((d) => d === mine).length, said = num(m[1]);
    return said <= before || said > before + same ? { note: `Count check: he was the ${ord(before + 1)} this season with ${list(marks.map((x) => x.say))} in a game (${md(mine)})${same > 1 ? ", with others the same night" : ""}, not the ${ord(said)}.` } : null;
  },
  // "recorded 15+ rebounds for the 134th time in his career"; "his 64 career 40-point performances"
  function timesInCareer(t, { games, season }) {
    let m = new RegExp(`\\b(\\d{1,2})\\+ (${SW}) for the (\\d{1,4})(?:st|nd|rd|th) time in (?:his|her) career\\b`, "i").exec(t), st, min, said;
    if (m) { st = statOf(m[2]); min = +m[1]; said = +m[3]; } else if ((m = /\b(?:his|her) (\d{1,3}) career (\d{2})-point (?:games|performances)\b/i.exec(t))) { st = statOf("points"); min = +m[2]; said = +m[1]; } else return null;
    if (!games.length) return null;
    const hit = (g) => (g.v(st[0]) || 0) >= min, have = games.filter(hit).length, now = season.filter(hit).length;
    return have > said && have - said <= now ? { note: `The notes are behind: the box scores have him at ${have} career games with ${min}+ ${st[2]} (${now} this season).` } : null;
  },
  // "Matas Buzelis recorded his 64th career game with multiple blocks", on a dated game
  function nthCareerGame(t, { games, dated }) {
    const m = new RegExp(`\\b(?:his|her) (\\d{1,3})(?:st|nd|rd|th) career game with multiple (${SW})\\b`, "i").exec(t), st = m && statOf(m[2]);
    if (!st || !games.length) return null;
    const G = games.filter((g) => (g.v(st[0]) || 0) >= 2), have = dated ? G.filter((g) => g.d <= dated).length : G.length;
    return have > +m[1] && have - +m[1] <= 3 ? { note: `Count check: the box scores have ${have} career games with 2+ ${st[2]}${dated ? ` through ${md(dated)}` : ""}, not ${+m[1]}.` } : null;
  },
  // "has tallied 584 points this season, which is ranked 16th in the NBA"; "has totaled 55 blocks, ranking second in the NBA"
  function seasonTotal(t, { P, id, thru, name }) {
    const m = new RegExp(`\\b(?:tallied|totaled|totalled|has|with) ([\\d,]{2,5}) (${SW})(?: this season| on the season)?,? (?:which (?:is|are|ranks?) )?(?:rank(?:ed|ing|s)? )?(?:tied for )?(${ORDW}) in the (?:NBA|league)\\b`, "i").exec(t), st = m && statOf(m[2]), me = P.get(String(id));
    if (!st || !me || /\boff the bench\b|\bin (?:the month of )?(?:October|November|December|January|February|March|April)\b|\bsince\b|\bclutch\b/i.test(t.slice(0, m.index + m[0].length + 25))) return null;
    const sum = (x) => x.g.reduce((a, g) => a + (g[st[0]] || 0), 0), have = sum(me), p = placeIn([...P.values()].map(sum), have), saidN = num(m[1]), said = num(m[3]);
    if (have < saidN || (have === saidN && fits(p, said))) return null;
    return { note: `${have > saidN ? "The notes are behind" : "Rank check"}: the box scores have ${last(name)} at ${fmt(have)} ${st[2]}, ${sayPlace(p)} in the NBA${thru}${have > saidN ? "" : `, not ${ord(said)}`}.`, tag: tagPlace(p) };
  },
  // "averaging 14.1 points per game, which ranks 3rd among all NBA bench players (min. 10 GP off the bench)"
  function benchAverage(t, { P, id, thru, name }) {
    const m = new RegExp(`\\baveraging ([\\d.]+) (points|rebounds|assists) per game, which ranks (?:tied for )?(${ORDW}|\\d{1,2}) among (?:all )?(?:NBA )?(?:bench players|reserves) \\(min\\. (\\d{1,2}) GP off the bench\\)`, "i").exec(t), me = P.get(String(id));
    if (!m || !me || [...P.values()].some((x) => x.g.some((g) => g.st == null))) return null;
    const k = statOf(m[2])[0], avg = (x) => { const b = x.g.filter((g) => !g.st); return b.length >= +m[4] ? round(b.reduce((a, g) => a + (g[k] || 0), 0) / b.length) : null; }, mine = avg(me);
    if (mine == null) return null;
    const vs = [...P.values()].map(avg).filter((v) => v != null), p = placeIn(vs, mine), said = num(m[3]);
    return Math.abs(mine - +m[1]) < 0.05 && fits(p, said) ? null : { note: fits(p, said) ? `The notes are behind: ${last(name)} is at ${mine.toFixed(1)} a game off the bench${thru}.` : `Rank check: ${last(name)} is ${sayPlace(p)} at ${mine.toFixed(1)} a game off the bench${thru} by the box scores (${m[4]}+ games off it), not ${ord(said)}.`, tag: tagPlace(p, "among bench players") };
  },
  // "averaging 114.3 points per game which is ranked 10th in the NBA"
  function teamScoring(t, { league, own, thru }) {
    const m = new RegExp(`\\baveraging ([\\d.]+) points per game,? which is (?:ranked )?(?:tied for )?(${ORDW}) in the (?:NBA|league)\\b`, "i").exec(t), T = league.teams;
    if (!m || !T[own]?.gp || +m[1] < 80) return null;
    const v = (x) => round(x.ptsFor / x.gp), mine = v(T[own]), p = placeIn(Object.values(T).filter((x) => x.gp).map(v), mine), said = num(m[2]);
    return Math.abs(mine - +m[1]) < 0.05 && fits(p, said) ? null : { note: `${Math.abs(mine - +m[1]) >= 0.05 ? "The notes are behind" : "Rank check"}: ${own} is at ${mine.toFixed(1)} a game, ${sayPlace(p)} in the NBA${thru}.`, tag: tagPlace(p) };
  },
  // "have scored an NBA-best 3,012 total points this season"; "totaled 921 points off the bench this season, the 10th best mark in the NBA"
  function teamPoints(t, { league, own, thru }) {
    const a = /\ban NBA-best ([\d,]+) total points\b/i.exec(t), b = a ? null : new RegExp(`\\btotaled ([\\d,]+) points off the bench this season, the (${ORDW})(?: |-)(?:best|highest|most)[^.;]{0,12} in the (?:NBA|league)\\b`, "i").exec(t), m = a || b, T = league.teams;
    if (!m || !T[own]?.gp) return null;
    const v = a ? (x) => x.ptsFor : (x) => x.bench, mine = v(T[own]), p = placeIn(Object.values(T).map(v), mine), said = a ? 1 : num(b[2]);
    if (mine === num(m[1]) && fits(p, said)) return null;
    const top = a && p.place > 1 ? Object.entries(T).sort((x, y) => v(y[1]) - v(x[1]))[0] : null;
    return { note: `${mine > num(m[1]) ? "The notes are behind" : "Rank check"}: ${own} has ${fmt(mine)} ${a ? "points" : "bench points"}, ${sayPlace(p)} in the NBA${thru}${top ? ` (${top[0]} has ${fmt(v(top[1]))})` : ""}.`, tag: tagPlace(p) };
  },
  // "Memphis scored 135+ points for the second straight game", games later
  function straightTeam(t, { league, own }) {
    const m = new RegExp(`\\bscored (\\d{2,3})\\+ points for the (${ORDW}) (?:straight|consecutive) game\\b`, "i").exec(t), R = [...(league.teams[own]?.rows || [])].sort((x, y) => x.d.localeCompare(y.d));
    if (!m || !R.length) return null;
    let n = 0; while (n < R.length && R[R.length - 1 - n].pts >= +m[1]) n++;
    const z = R[R.length - 1], said = num(m[2]);
    return n === said ? null : n > said ? { note: `The notes are behind: now ${n} straight through ${md(z.d)}.`, tag: `Now ${n} straight` } : { note: `Not active: ${own} scored ${z.pts} on ${md(z.d)}.`, tag: "Streak over" };
  },
  // "The Spurs now have SIX different 5+ game win streaks in the last two seasons …, most of any team in the NBA"
  function winStreaks(t, { league, own, lastResults }) {
    const m = new RegExp(`\\bhave (${N}) different (\\d{1,2})\\+ game win streaks in the last two seasons\\b[^;]*?\\bmost of any team\\b`, "i").exec(t);
    if (!m || !lastResults?.length || !league.teams[own]) return null;
    const runs = (ws) => { let n = 0, c = 0; for (const w of [...ws, false]) { if (w) c++; else { if (c >= +m[2]) n++; c = 0; } } return n; };
    const was = {}; for (const g of [...lastResults].sort((x, y) => String(x[0]).localeCompare(String(y[0])))) { if (g[5] != null && g[5] !== 2) continue; (was[g[1]] ??= []).push(g[3] > g[4]); (was[g[2]] ??= []).push(g[4] > g[3]); }
    const cnt = Object.fromEntries(Object.entries(league.teams).map(([k, T]) => [k, runs(was[k] || []) + runs([...T.rows].sort((x, y) => x.d.localeCompare(y.d)).map((r) => r.pts > r.opp))]));
    const have = cnt[own], up = Object.keys(cnt).filter((k) => k !== own && cnt[k] >= have);
    if (have === num(m[1]) && !up.length) return null;
    return { note: `Count check: by the results ${own} has ${have} regular-season runs of ${m[2]}+ wins in the two seasons${up.length ? `; ${list(up.map((k) => `${k} ${cnt[k]}`))}` : ", the most"}.`, ...(up.length ? { tag: up.some((k) => cnt[k] > have) ? "Count check" : "T-most in two seasons" } : {}) };
  },
  // "after passing Hakeem Olajuwon (26,964)": a retired player's points don't move
  function listTotal(t, { league, allTime }) {
    if (!allTime?.length || !/\bscoring\b|\bpoints\b/i.test(t) || !/\ball-time\b/i.test(t)) return null;
    const act = new Set(Object.values(league.players || {}).map((p) => flat(p.name))), off = [];
    for (const m of t.matchAll(/\b(?:passing|tying|passed|tied|and|behind) ([A-Z][\w'.-]+ [A-Z][\w'.-]+) \((\d{2},\d{3})\)/g)) { const p = allTime.find((x) => flat(x.name) === m[1]); if (p && !act.has(m[1]) && p.pts !== num(m[2]) && Math.abs(p.pts - num(m[2])) < 200) off.push(`${m[1]} has ${fmt(p.pts)} career points, not ${m[2]}`); }
    return off.length ? { note: `Count check: by the NBA Guide ${off.join("; ")}.` } : null;
  },
  // "rank 1st in the NBA in 3's per game (16.1)"
  function threesPerGame(t, { league, own, thru }) {
    const m = new RegExp(`\\brank (${ORDW}) in the NBA in (?:3's|threes|3-pointers)(?: made)? per game \\(([\\d.]+)\\)`, "i").exec(t), T = league.teams;
    if (!m || !T[own]?.gp) return null;
    const v = (x) => round(x.fg3m / x.gp), mine = v(T[own]), p = placeIn(Object.values(T).filter((x) => x.gp).map(v), mine);
    return Math.abs(mine - +m[2]) < 0.05 && fits(p, num(m[1])) ? null : { note: `Count check: ${own} makes ${mine.toFixed(1)} threes a game, ${sayPlace(p)} in the NBA${thru}, not ${m[2]}.` };
  },
  // "ranks eighth in APG (4.0) and fifth in total assists (104)"
  function inTotal(t, { P, id, thru, name }) {
    const m = new RegExp(`\\bin total (assists|rebounds|steals|blocks|points) \\(([\\d,]+)\\)`, "i").exec(t), st = m && statOf(m[1]), me = P.get(String(id));
    if (!st || !me) return null;
    const have = me.g.reduce((a, g) => a + (g[st[0]] || 0), 0);
    return have > num(m[2]) ? { note: `The notes are behind: the box scores have ${last(name)} at ${fmt(have)} ${st[2]}${thru}.` } : null;
  },
  // "30+ points and 5+ 3PM on 50% FG and 50% 3P in consecutive games … Only White and Deni Avdija have accomplished the feat this season"
  function onlyTwoInARow(t, { P, thru }) {
    const m = /\bto have ([^.;]{5,60}?) on (\d{2})% FG and (\d{2})% 3P in consecutive games\b[\s\S]*?\bOnly ([^.;]+?) (?:have|has) accomplished the feat this season\b/i.exec(t), marks = m ? marksOf(m[1]) : [];
    if (!marks.length) return null;
    const ok = (g) => meets(marks)(g) && g.fga > 0 && g.fg3a > 0 && g.fgm / g.fga >= +m[2] / 100 && g.fg3m / g.fg3a >= +m[3] / 100;
    const who = [...P.values()].filter((x) => { const G = [...x.g].sort((a, b) => a.d.localeCompare(b.d)); return G.some((g, i) => i && ok(g) && ok(G[i - 1])); }).map((x) => x.name), more = who.filter((n) => !flat(m[4]).includes(last(n)));
    return more.length ? { note: `Count check: ${list(more)} ${more.length > 1 ? "have" : "has"} done it this season too${thru}.` } : null;
  },
  // "one of only two players in the NBA to rank in the league's top eight in rebounds, offensive rebounds and blocks per game (Walker Kessler)"
  function topClub(t, { league, name }) {
    const m = new RegExp(`\\bone of (?:only |just )?(${N}) players in the NBA to rank in the league's top (${N}) in ([^.;(]+?) per game\\b`, "i").exec(t);
    if (!m) return null;
    const st = m[3].split(/,\s*(?:and\s+)?|\s+and\s+/).map((w) => statOf(w)), top = num(m[2]);
    if (st.length < 2 || st.some((x) => !x)) return null;
    const Q = Object.values(league.players || {}).filter((p) => p.gp >= 0.7 * (league.games?.[p.team] || 99)), v = (p, k) => round((p[k] || 0) / p.gp);
    const who = Q.filter((p) => st.every((x) => placeIn(Q.map((q) => v(q, x[0])), v(p, x[0])).place <= top)).map((p) => p.name);
    return who.length !== num(m[1]) && who.some((n) => flat(n) === flat(name)) ? { note: `Count check: ${who.length} players are in the top ${top} in all of them by the box scores (${list(who.filter((n) => flat(n) !== flat(name)))} too), not ${num(m[1])}.`, tag: `1 of ${who.length} this season` } : null;
  },
  // "Averaging 16.4 points (.486 FG/.471 3P) and 6.5 assists in 29.4 minutes in last 19 games"
  function lastShooting(t, { season, thru }) {
    const m = /^Averaging ([\d.]+) points \((\.\d{3}) FG\/(\.\d{3}) 3P\)[^;]{0,90}? in last (\d{1,2}) games\b/i.exec(t.trim());   // 0.370.141: [^.;] stopped at the "." of "6.5 assists"
    if (!m || season.length < +m[4]) return null;
    const of = (G) => { const s = (k) => G.reduce((a, g) => a + (g.v(k) || 0), 0); return s("fga") && s("fg3a") ? [round(s("pts") / G.length), round(s("fgm") / s("fga"), 3), round(s("fg3m") / s("fg3a"), 3)] : null; }, now = of(season.slice(-m[4]));
    if (!now) return null;
    const same = (x) => !!x && Math.abs(x[0] - +m[1]) < 0.05 && Math.abs(x[1] - +m[2]) < 0.0015 && Math.abs(x[2] - +m[3]) < 0.0015, [p, fg, f3] = now, pc = (x) => x.toFixed(3).replace(/^0/, "");
    return same(now) ? null : { note: `${season.length > +m[4] && same(of(season.slice(-m[4] - 1, -1))) ? "The notes are behind" : "Count check"}: over his last ${m[4]} games${thru} the box scores have ${p.toFixed(1)} points on ${pc(fg)} FG and ${pc(f3)} 3P.` };
  },
  // 0.370.142 (the 12/10 to 12/21 reviews): "is 8 games away from 500 career games played", "is 400 field goals away from 5,000 made field
  // goals": said only when the notes' number was ours one to three games ago, so a different count is never called an old one
  function awayFrom(t, { games, name }) {
    const m = /\bis (\d{1,3}) (games?|starts?|field goals?|free[- ]throws?|points?|rebounds?|assists?|steals?|blocks?|3-pointers?|threes) away from ([\d,]{3,7}) (?:career|made)\b/i.exec(t);
    if (!m || games.length < 5) return null;
    const w = m[2].toLowerCase(), k = /^game/.test(w) ? null : /^start/.test(w) ? "starter" : /^field/.test(w) ? "fgm" : /^free/.test(w) ? "ftm" : statOf(w)?.[0];
    if (k === undefined || (k && games.some((g) => g.v(k) == null))) return null;
    const v = (g) => (k ? +g.v(k) || 0 : 1), have = games.reduce((a, g) => a + v(g), 0), target = num(m[3]), said = target - +m[1];
    if (have <= said || ![1, 2, 3].some((n) => have - games.slice(-n).reduce((a, g) => a + v(g), 0) === said)) return null;
    return { note: have >= target ? `The notes are behind: ${last(name)} has ${fmt(have)}, past ${fmt(target)}.` : `The notes are behind: the box scores have ${last(name)} ${fmt(target - have)} away (${fmt(have)}).` };
  },
  // "Young holds a career average of 9.77 assists per game"
  function careerAverage(t, { games, season, thru }) {
    const m = new RegExp(`\\bholds a career average of (\\d{1,2}\\.\\d\\d) (${SW}) per game\\b`, "i").exec(t), k = m && statOf(m[2])?.[0];
    if (!k || games.length < 50 || !season.length || games.some((g) => g.v(k) == null)) return null;
    const avg = (G) => round(G.reduce((a, g) => a + g.v(k), 0) / G.length, 2), now = avg(games);
    return Math.abs(now - +m[1]) < 0.005 || ![1, 2, 3, 4].some((n) => Math.abs(avg(games.slice(0, -n)) - +m[1]) < 0.005) ? null : { note: `The notes are behind: ${now.toFixed(2)}${thru}.` };
  },
  // "Kevin Durant needs 584 points to pass Kobe Bryant for 4th on the all-time scoring list"
  function toPass(t, { games, allTime }) {
    const m = /\bneeds ([\d,]{1,5}) points to pass ([A-Z][\w'.-]+ [A-Z][\w'.-]+)/.exec(t), him = m && (allTime || []).find((x) => flat(x.name) === m[2]);
    if (!him || !games.length) return null;
    const need = (n) => him.pts + 1 - (n ? games.slice(0, -n) : games).reduce((a, g) => a + (g.v("pts") || 0), 0), said = num(m[1]), now = need(0);
    return now >= said || ![1, 2, 3, 4].some((n) => Math.abs(need(n) - said) <= 1) ? null : { note: now > 0 ? `The notes are behind: he needs ${fmt(now)}.` : `The notes are behind: he has passed him.` };
  },
  // two NBA records for one thing on one page (the 12/21 and 12/23 reviews): the notes' 14 straight threes (Patty Mills) and the NBA Guide's 13
  function madeRunRecord(t) {
    const m = /\bconsecutive (?:made )?3-pointers\b.*\bthe NBA record is (\d{1,2})[- ]straight\b/i.exec(t);
    return m && +m[1] !== MADE_THREES_RECORD[0] ? { note: `Record check: the NBA Guide has ${MADE_THREES_RECORD[0]} (${MADE_THREES_RECORD[1]}).` } : null;
  },
  // "Minnesota is now 10-1 when scoring 115+ points this season"; "the Timberwolves are now 8-2 on the road"; "moved to 5-2 when Kuminga
  // notches 15+ points and 5+ rebounds"
  function teamWhen(t, { box }) {
    const G = (box.games || []).filter((g) => g.pf != null), k = Object.fromEntries((box.keys || []).map((x, i) => [x, i]));
    let m = /\b(?:is|are) now (\d{1,2})-(\d{1,2}) when scoring (\d{2,3})(?:\+| or more|-plus) points this season\b/i.exec(t), L = null, what = "";
    if (m) { L = G.filter((g) => g.pf >= +m[3]); what = `when scoring ${m[3]}+`; }
    if (!m) { m = /\b(?:is|are) now (\d{1,2})-(\d{1,2}) on the road\b/i.exec(t); if (m) { L = G.filter((g) => g.home === false && !g.n); what = "on the road"; } }
    if (!m) { m = /\bmoved to (\d{1,2})-(\d{1,2}) when ([A-Z][\w'.-]+) (?:notches|has|scores|records|posts)\b(.*)/.exec(t); const id = m && Object.entries(box.names || {}).filter(([, n]) => last(n) === last(m[3])).map(([i]) => i), marks = m ? marksOf(m[4]) : [];
      if (m && id.length === 1 && marks.length && marks.every((x) => k[x.stat] != null)) { L = G.filter((g) => { const r = g.pl?.[id[0]]; return r && r[k.min] > 0 && marks.every((x) => (r[k[x.stat]] || 0) >= x.min); }); what = `when he has ${list(marks.map((x) => x.say))}`; } }
    if (!m || !L) return null;
    const w = L.filter((g) => g.pf > g.pa).length, l = L.length - w, said = +m[1] + +m[2];
    return L.length > said && w >= +m[1] && l >= +m[2] ? { note: `The notes are behind: ${w}-${l} ${what} now, not ${+m[1]}-${+m[2]}.` } : null;
  },
  // "logging his 10th straight game with at least 15 points and five rebounds" (12/6), a run that ended at 11 on 12/12
  function straightGames(t, { season, dated }) {
    const m = new RegExp(`\\bhis (\\d{1,2})(?:st|nd|rd|th) (?:straight|consecutive) game with (?:at least )?([^.;(]*)`, "i").exec(t), marks = m ? marksOf(m[2].split(/,? (?:establishing|the longest|marking|becoming|tying|which)\b/)[0]) : [];
    if (!marks.length || !dated || !season.length) return null;
    const hit = (g) => marks.every((x) => (g.v(x.stat) || 0) >= x.min), at = season.findIndex((g) => g.d === dated);
    if (at < 0 || !hit(season[at])) return null;
    let a = at, b = at; while (a > 0 && hit(season[a - 1])) a--; while (b < season.length - 1 && hit(season[b + 1])) b++;
    return b === season.length - 1 ? null : { note: `Not active: the run ended at ${b - a + 1} (${md(season[a].d)} to ${md(season[b].d)}).`, tag: "Streak over" };
  },
  // 0.370.141 (the 12/8 review, finding 6): another team's player and a game of his with no date, in this team's notes ("Victor Wembanyama posted
  // 19 points, 15 rebounds and seven blocks in 27 minutes, as the San Antonio Spurs … defeated the Memphis Grizzlies to win the season series",
  // Memphis, 3/25/26): when none of his games this season has that line, it is an earlier season's. Two numbers or more, each to the unit.
  function otherOldGame(t, { P, id, own }) {
    const m = /^([A-Z][\w'.-]+(?: [A-Z][\w'.-]+){1,2}?) (?:posted|recorded|tallied|had|scored|finished with|totaled|registered) ((?:at least )?[^.;]*?\bpoints\b[^.;]*)/.exec(t);
    if (!m || id || /\bat least\b|\d\+|-plus|\bor more\b|\baverag|\bper game\b|\b\d{1,2}\/\d{1,2}\b|\b(?:Jan|Feb|Mar|Apr|Oct|Nov|Dec)[a-z]*\.? \d|\bseason-high\b|\bthis season\b|\bgames\b/i.test(m[0])) return null;
    const him = [...P.values()].filter((x) => flat(x.name) === m[1]), marks = marksOf(m[2].split(/\bin \d+ minutes\b/)[0]);
    if (him.length !== 1 || !him[0].g.length || him[0].g.some((g) => g.team === own) || new Set(marks.map((x) => x.stat)).size < 2) return null;
    return him[0].g.some((g) => marks.every((x) => (g[x.stat] || 0) === x.min)) ? null : { past: `an earlier season's game (none of ${last(m[1])}'s games this season has that line)` };
  },
  // "Chicago is one of nine teams with multiple players who have each recorded four-plus steals in a game": in the same game (nine teams on
  // 12/26, the nine it names; the 12/23 review had read it as any two games, 29 teams, and was wrong)
  function teamsWithTwo(t, { league, thru }) {
    const m = new RegExp(`\\bone of (?:only |just )?(${N}) teams with multiple players who have (?:each )?recorded (${N})(?:-plus|\\+| or more) (${SW}) in a game\\b`, "i").exec(t), st = m && statOf(m[3]);
    if (!st) return null;
    const have = Object.values(league.teams).filter((T) => (T.rows || []).some((r) => (r.pl || []).filter((p) => (p[st[0]] || 0) >= num(m[2])).length >= 2)).length;
    return have !== num(m[1]) ? { note: `Count check: ${have} team${have === 1 ? " has" : "s have"} had two or more players with ${num(m[2])}+ ${st[2]} in one game this season${thru}, not ${num(m[1])}.`, tag: have === 1 ? "Only one this season" : `1 of ${have} this season` } : null;
  },
  // "Hyland's 17 three-pointers off the bench over his last three games", games later
  function lastFew(t, { season, name }) {
    const m = new RegExp(`\\b(\\d{1,3}) (${SW}) off the bench over (?:his|her) last (${N}) games\\b`, "i").exec(t), st = m && statOf(m[2]);
    if (!st) return null;
    const b = season.filter((g) => g.v("starter") === 0), n = num(m[3]), at = (i) => b.slice(i, i + n).reduce((a, g) => a + (g.v(st[0]) || 0), 0);
    if (b.length < n || at(b.length - n) === +m[1]) return null;
    for (let i = b.length - n - 1; i >= 0; i--) if (at(i) === +m[1]) return { note: `Not his last ${n} now: that was ${md(b[i].d)} to ${md(b[i + n - 1].d)}; ${last(name)} has ${at(b.length - n)} in his last ${n} off the bench.` };
    return null;
  },
  // "a .596 (2,425-1,636) historical winning percentage": the notes' own record says .597
  function winPct(t) {
    const m = /(?<!\d)(\.\d{3}) \((\d{1,3}(?:,\d{3})?|\d{4})-(\d{1,3}(?:,\d{3})?|\d{4})\)(?: historical| all-time)? winning percentage\b/i.exec(t);
    if (!m) return null;
    const w = num(m[2]), l = num(m[3]), p = w / (w + l);
    return Math.abs(p - +m[1]) > 0.00051 ? { note: `Count check: ${m[2]}-${m[3]} is ${p.toFixed(3).replace(/^0/, "")}, not ${m[1]}.` } : null;
  },
  // "averaging 36.4 points in his last seven games (Nov. 20 - Dec. 10) and leads the NBA in scoring in that stretch"
  function stretchLead(t, { P, id, league }) {
    const m = new RegExp(`\\baveraging ([\\d.]+) points in (?:his|her) last (${N}) games \\((\\w{3})\\w*\\.? (\\d{1,2}) ?[-–] ?(\\w{3})\\w*\\.? (\\d{1,2})\\) and leads the (?:NBA|league) in scoring in that stretch\\b`, "i").exec(t), me = P.get(String(id));
    if (!m || !me) return null;
    const M = { oct: "10", nov: "11", dec: "12", jan: "01", feb: "02", mar: "03", apr: "04" }, y = +league.through.slice(0, 4) - (+league.through.slice(5, 7) < 8 ? 1 : 0), day = (a, d) => (M[a.toLowerCase()] ? `${+M[a.toLowerCase()] >= 9 ? y : y + 1}-${M[a.toLowerCase()]}-${String(+d).padStart(2, "0")}` : null), a = day(m[3], m[4]), b = day(m[5], m[6]);
    if (!a || !b) return null;
    const tg = Object.fromEntries(Object.entries(league.teams).map(([k, T]) => [k, T.rows.filter((r) => r.d >= a && r.d <= b).length]));
    const rows = [...P.values()].map((x) => ({ x, g: x.g.filter((g) => g.d >= a && g.d <= b) })).filter((r) => r.g.length && r.g.length >= Math.ceil((2 / 3) * tg[r.g[r.g.length - 1].team])).map((r) => ({ name: r.x.name, me: r.x === me, v: round(r.g.reduce((s, g) => s + g.pts, 0) / r.g.length), n: r.g.length })).sort((p, q) => q.v - p.v), mine = rows.find((r) => r.me);
    if (!mine || rows[0].v <= mine.v) return null;
    const p = placeIn(rows.map((r) => r.v), mine.v);
    return { note: `Rank check: over those days ${rows[0].name} averaged ${rows[0].v.toFixed(1)} (${rows[0].n} games); ${last(me.name)} was ${sayPlace(p)}.`, tag: `${tagPlace(p)} over a stretch` };
  },
  // "have taken 50.3% of their shots from 3-point range, the highest share in the league"
  function shareOfThrees(t, { league, own, thru }) {
    const m = /\btaken ([\d.]+)% of their shots from (?:3-point range|three|beyond the arc), the highest share in the (?:league|NBA)\b/i.exec(t), T = league.teams;
    if (!m || !T[own]?.fga) return null;
    const v = (x) => round((100 * x.fg3a) / x.fga), mine = v(T[own]), p = placeIn(Object.values(T).filter((x) => x.fga).map(v), mine);
    return p.place > 1 ? { note: `Rank check: over the season ${own} is ${sayPlace(p)} at ${mine.toFixed(1)}%${thru}.`, tag: tagPlace(p) } : null;
  },
  // "ended with four triples to reach 100 on the season" when he has 52: last season's
  function reachedOnSeason(t, { season }) {
    const m = new RegExp(`\\b(?:${N}) (${SW}) to reach (\\d{2,4}) on the season\\b`, "i").exec(t), st = m && statOf(m[1]);
    if (!st || !season.length) return null;
    const have = season.reduce((a, g) => a + (g.v(st[0]) || 0), 0);
    return have < +m[2] ? { past: `an earlier season's (he has ${have} ${st[2]} this season, not ${m[2]})` } : null;
  },
  // "Brunson became the first Knick point guard to score 50": no such game this season
  function firstToScore(t, { season, games }) {
    const m = /\bbecame the first [^.;]{3,40}? to score (4\d|5\d|6\d)\b(?!\+? or| points in (?:his|a) (?:career|season))/i.exec(t);
    if (!m || !games.length || /\bthis season\b|\b\d{1,2}\/\d{1,2}\b(?! from\b)/.test(t) || season.some((g) => (g.v("pts") || 0) >= +m[1])) return null;
    const was = games.filter((g) => (g.v("pts") || 0) >= +m[1])[0];
    return was ? { past: `an earlier season's game (${md(was.d)}/${was.d.slice(2, 4)}; no game of ${m[1]} this season)` } : null;
  },
  // "tied fourth in the league for clutch points with 41"; only when our count has him at the same number, so the counting is the same
  function clutchPlace(t, { clutch, id, name }) {
    if (!clutch?.length || !/\bclutch points\b/i.test(t) || /\bper game\b|\blast month\b/i.test(t)) return null;
    const a = new RegExp(`\\b(${ORDW}|leads?)\\b[^.;]{0,30}\\b(?:league|NBA)\\b[^.;]{0,12}\\bclutch points\\b,?(?: with| totaling)? (\\d{1,3})\\b`, "i").exec(t), b = a ? null : new RegExp(`\\b(\\d{1,3}) clutch points (?:ranks? )?(leads?|${ORDW})\\b`, "i").exec(t), said = a ? a[1] : b?.[2], n = +(a ? a[2] : b?.[1]), me = clutch.find((p) => String(p.id) === String(id));
    if (!said || !me || me.pts !== n) return null;
    const p = placeIn(clutch.map((x) => x.pts), me.pts), s = /^lead/i.test(said) ? 1 : num(said);
    return fits(p, s) ? null : { note: `Rank check: ${last(name)} is ${sayPlace(p)} with ${n} by our count, not ${ord(s)}.`, tag: tagPlace(p) };
  },
  // "159 career 3-pointers, the 12th-most through 76 career games" for a player of 72 games
  function throughGames(t, { games, season }) {
    const m = new RegExp(`\\b([\\d,]+) career (${SW})\\b[^.;]{0,30}\\bthrough (\\d{2,4}) career games\\b`, "i").exec(t);
    return m && season.length && games.length && games.length < +m[3] ? { note: `Count check: the box scores have him at ${games.length} career games, not ${m[3]}.` } : null;
  },
  // "his fifth game with 30+ points, five-plus rebounds and five-plus assists, the fourth-most among all players this season"
  function comboPlace(t, { P, id, thru }) {
    const m = new RegExp(`\\bhis (${ORDW}) game with ([^.;]+?), the (${ORDW})-most among all (?:NBA )?players this season\\b`, "i").exec(t), marks = m ? marksOf(m[2]) : [], me = P.get(String(id));
    if (!marks.length || !me) return null;
    const c = (x) => x.g.filter(meets(marks)).length, mine = c(me), p = placeIn([...P.values()].map(c), mine);
    return mine >= num(m[1]) && !(mine === num(m[1]) && fits(p, num(m[3]))) ? { note: `${mine > num(m[1]) ? "The notes are behind" : "Rank check"}: he has ${mine} such games, ${sayPlace(p)} in the NBA${thru}.`, tag: tagPlace(p) } : null;
  },
  // "Dosunmu's four 20+ point halves this season"
  function halves(t, { box, id, quarter }) {
    const m = new RegExp(`\\b(${N}) (\\d{2})\\+ point halves this season\\b`, "i").exec(t);
    if (!m || !quarter || !id || !box?.games) return null;
    let have = 0, seen = 0;
    for (const g of box.games) { if (!g.pl?.[id]) continue; const q = [1, 2, 3, 4].map((k) => quarter(g, String(id), k)); if (q.every((x) => x == null)) return null; seen++; const s = (i) => q[i]?.[1] || 0; if (s(0) + s(1) >= +m[2]) have++; if (s(2) + s(3) >= +m[2]) have++; }
    return seen && have !== num(m[1]) ? { note: `Count check: the box scores have ${have} ${have === 1 ? "half" : "halves"} of ${m[2]}+ points this season, not ${num(m[1])}.` } : null;
  },
];
/** The first rule that has something to say of a line. ctx: { box, cbox, league, quarter, clutch, allTime, lastResults }. */
export function more(l, ctx, cache = {}) {
  const { box, cbox, league } = ctx;
  if (!league?.teams || !box) return null;
  const P = (cache.P ??= byPlayer(league)), id = l.playerId ? String(l.playerId) : null, t = flat(l.text);
  const dm = /(?:\(|\bon )(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/.exec(t), y = league.through ? +league.through.slice(0, 4) - (+league.through.slice(5, 7) < 8 ? 1 : 0) : null;
  const x = { ...ctx, P, id, own: box.team || null, name: l.player || "", thru: league.through ? ` through ${md(league.through)}` : "", dated: dm && y ? `${+dm[1] >= 9 ? y : y + 1}-${dm[1].padStart(2, "0")}-${dm[2].padStart(2, "0")}` : null };
  x.season = id ? gamesOf(id, { box }) : []; x.games = id && cbox ? gamesOf(id, { box, cbox }) : [];
  for (const f of RULES) { const r = f(t, x); if (r) return { ...r, rule: f.name }; }
  return null;
}
