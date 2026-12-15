/**
 * On/off (0.208.18; the user, 12/2: "start on the bigger builds", the Screwball list's "On/off net rating and PER
 * (Wemby, Lendeborg)"). From docs/data/lineups.json (NBA.com's rotations with the play-by-play's score: every stretch
 * with the same five on the floor, its points for and against): a team's point margin per 48 minutes with a player on
 * the floor and with him off it. No possessions on file, so it is per 48 minutes, not per 100 possessions.
 *
 *   "SAS is +25.5 per 48 minutes with Victor Wembanyama on the floor and −10.3 without him: a 35.8-point swing, the NBA's
 *    largest (400+ minutes on, 150+ off)"
 *
 * ONOFF (my numbers): 400+ minutes on the floor and 150+ off for his team; lines for the league's 3 largest swings and the
 * 2 widest the other way, when the player plays tonight.
 */
export const ONOFF = { minOn: 400, minOff: 150, top: 3, bottom: 2 };
const TICK = 600, PER48 = 48 * 60 * 10;   // the file's times are tenths of a second
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const sgn = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;

/** -> [{ id (lineups index), espnId, name, team, on, off, swing, minOn, minOff }] sorted by swing, largest first */
export function onOffTable(lineups) {
  const G = lineups?.games || [], P = lineups?.players || {}, on = new Map(), tot = new Map();
  for (const r of lineups?.iv || []) {
    const [g, home, t0, t1, p1, p2, p3, p4, p5, pf, pa] = r, game = G[g];
    if (!game) continue;
    const team = home === 1 ? game[2] : game[3], sec = t1 - t0;
    const T = tot.get(team) || tot.set(team, { s: 0, pf: 0, pa: 0 }).get(team);
    T.s += sec; T.pf += pf; T.pa += pa;
    for (const p of [p1, p2, p3, p4, p5]) {
      const k = `${p}|${team}`, x = on.get(k) || on.set(k, { p, team, s: 0, pf: 0, pa: 0 }).get(k);
      x.s += sec; x.pf += pf; x.pa += pa;
    }
  }
  const out = [];
  for (const x of on.values()) {
    const T = tot.get(x.team), offS = T.s - x.s;
    if (x.s < ONOFF.minOn * TICK || offS < ONOFF.minOff * TICK) continue;
    const onM = ((x.pf - x.pa) / x.s) * PER48, offM = ((T.pf - x.pf - (T.pa - x.pa)) / offS) * PER48;
    const [name, , espnId] = P[x.p] || [];
    out.push({ id: x.p, espnId: espnId || null, name, team: x.team, on: onM, off: offM, swing: onM - offM, minOn: Math.round(x.s / TICK), minOff: Math.round(offS / TICK) });
  }
  return out.sort((a, b) => b.swing - a.swing);
}

/**
 * lineups: lineups.json · teams: Set of tonight's teams · nameOf: (espnId, name) -> the site's spelling -> lines
 * 0.333.4 (the 12/14/26 review, finding 11: "PHX's Booker–Brooks–Bridges–Green–Ighodaro unit is −19.5 per 48 minutes in 167
 * minutes together, the NBA's worst five" when Jalen Green had been a Pelican for three games): `gone(espnId, team)` says
 * a player is no longer on that team. THE RULE: a five with such a player, and his own on/off line for that team, are
 * not lines, and the places said ("the NBA's worst five") are among the fives and players still together.
 */
export function onOffLines({ lineups, teams = new Set(), nameOf = (id, n) => n, gone = () => false }) {
  const T = onOffTable(lineups).filter((x) => !gone(x.espnId, x.team)), lines = [], qual = `${ONOFF.minOn}+ minutes on, ${ONOFF.minOff}+ off`;
  T.slice(0, ONOFF.top).forEach((x, i) => {
    if (!teams.has(x.team)) return;
    const name = nameOf(x.espnId, x.name);
    lines.push({ kind: "lineup", team: x.team, player: name, key: `onoff|${x.team}|${x.espnId || x.id}|top`, score: Math.round((3.6 - 0.25 * i) * 100) / 100,
      text: `${x.team} is ${sgn(x.on)} per 48 minutes with ${name} on the floor and ${sgn(x.off)} without him: a ${x.swing.toFixed(1)}-point swing, the NBA's ${i ? `${ord(i + 1)}-largest` : "largest"} (${qual})` });
  });
  T.slice(-ONOFF.bottom).reverse().forEach((x, i) => {
    if (!teams.has(x.team) || x.swing >= 0) return;
    const name = nameOf(x.espnId, x.name);
    lines.push({ kind: "lineup", team: x.team, player: name, key: `onoff|${x.team}|${x.espnId || x.id}|bottom`, score: Math.round((3.2 - 0.2 * i) * 100) / 100,
      text: `${x.team} is ${sgn(x.on)} per 48 minutes with ${name} on the floor and ${sgn(x.off)} without him: a ${Math.abs(x.swing).toFixed(1)}-point swing the other way, the NBA's ${i ? `${ord(i + 1)}-widest` : "widest"} (${qual})` });
  });
  return lines;
}

/**
 * 0.208.19: five-man units (the coverage list's "Lineups (two to five together)", a table that fed no line). From the same
 * stretches: each five's minutes together and its margin per 48 minutes. UNIT (my numbers): units with 100+ minutes; a
 * line for tonight's teams among the league's 2 best and its worst.
 *   "DEN's Gordon–Jokić–Murray–Johnson–Braun unit is +15.1 per 48 minutes in 290 minutes together, the NBA's best five
 *    (100+ minutes)"
 */
export const UNIT = { minMin: 100, top: 2, bottom: 1 };
const last = (n) => { const w = String(n || "").split(" ").filter((x) => !/^(?:Jr\.?|Sr\.?|II|III|IV)$/i.test(x)); return w[w.length - 1] || n; };
export function unitTable(lineups) {
  const G = lineups?.games || [], U = new Map();
  for (const r of lineups?.iv || []) {
    const [g, home, t0, t1, p1, p2, p3, p4, p5, pf, pa] = r, game = G[g];
    if (!game) continue;
    const team = home === 1 ? game[2] : game[3], ps = [p1, p2, p3, p4, p5].sort((a, b) => a - b), k = `${team}|${ps.join(",")}`;
    const u = U.get(k) || U.set(k, { team, ps, s: 0, pf: 0, pa: 0 }).get(k);
    u.s += t1 - t0; u.pf += pf; u.pa += pa;
  }
  return [...U.values()].filter((u) => u.s >= UNIT.minMin * TICK).map((u) => ({ ...u, min: Math.round(u.s / TICK), m48: ((u.pf - u.pa) / u.s) * PER48 })).sort((a, b) => b.m48 - a.m48);
}
export function unitLines({ lineups, teams = new Set(), nameOf = (id, n) => n, gone = () => false }) {
  const P = lineups?.players || {}, out = [], T = unitTable(lineups).filter((u) => !u.ps.some((p) => gone(P[p]?.[2] || null, u.team)));
  const five = (u) => u.ps.map((p) => last(nameOf(P[p]?.[2], P[p]?.[0]))).join("–");
  const say = (u, tail) => `${u.team}'s ${five(u)} unit is ${sgn(u.m48)} per 48 minutes in ${u.min} minutes together, ${tail} (${UNIT.minMin}+ minutes)`;
  // 0.340.0 (the 12/15/26 review: San Antonio's Fox–Vassell–Wembanyama–Castle–Harper five shown with Fox out): the five's
  // names go with the line (`needs`), so a five with a player out tonight is not said (tonight.js, the group rule of 0.208.6)
  const needs = (u) => ({ needs: u.ps.map((p) => nameOf(P[p]?.[2], P[p]?.[0])).filter(Boolean) });
  T.slice(0, UNIT.top).forEach((u, i) => { if (teams.has(u.team) && u.m48 > 0) out.push({ kind: "lineup", team: u.team, ...needs(u), key: `unit|${u.team}|${u.ps.join(",")}|top`, score: Math.round((3.3 - 0.25 * i) * 100) / 100, text: say(u, `the NBA's ${i ? `${ord(i + 1)}-best` : "best"} five`) }); });
  T.slice(-UNIT.bottom).forEach((u) => { if (teams.has(u.team) && u.m48 < 0 && T.length > 1) out.push({ kind: "lineup", team: u.team, ...needs(u), key: `unit|${u.team}|${u.ps.join(",")}|bottom`, score: 3.0, text: say(u, "the NBA's worst five") }); });
  return out;
}
