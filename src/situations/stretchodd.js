/**
 * A player's 4th quarters or clutch time against the rest of his own games (0.200.0).
 *
 * The user, 11/30, of the Clutch page's 4th-quarter table, where Draymond Green had 0 points in 77.6 minutes and the "Stands
 * out" box didn't say so: "there has to be a weight formula for actual rotation players when determining if their stats are
 * noteable so that I don't have to search for it and find it on happenstance."
 *
 * For each player and stat: what he would have in the stretch at his own rate outside it, in the minutes he played in it,
 * times the league's own shift between the stretch and the rest (everyone shoots more free throws late), and the chance of
 * what he has. Minutes are the weight: 0 points in 6 minutes is nothing; 0 in 77 is a story.
 *   counts       Poisson; points in units of a basket (2.2) and free throws in pairs, so their natural swings aren't read as
 *                rarer than they are; his rate outside pulled toward the league's by ODD.prior minutes
 *   percentages  binomial on his attempts in the stretch at his rate outside it
 * Kept at a chance of ODD.p or less with a gap that matters (3+ and 40% of what was expected). One a player, his rarest.
 *
 *   stretchOddities(players, mode) -> [{ id, name, team, stat, chance, text, short }]
 *   players: clutch-players / q4-players rows, each with `season` (his totals in every game on file); mode "q4" | "clutch"
 */
// 0.228.0 (the user, 12/3, of the Clutch page's box: "i remember trae young used to be in the stand out section. 2-15 FG is
// pretty bad. reed sheppard taking 5 free throws in 4 minutes is pretty miniscule."). Two faults. A count far above a rate of
// about zero is "rare" on any minutes, so 5 free throw attempts in 4.2 clutch minutes led the box: a stretch now needs
// ODD.ofMedian of the median minutes among players with 2+ games in it (clutch 11.0, 4th quarters 60.6 on 12/3). And clutch
// time is a small sample (a regular has about 25 minutes of it by December), so nothing real reached 1 in 1,000 and the box
// fell back to that one line: clutch time is held to ODD.pClutch (1 in 100) for the page. The home page's lines keep ODD.p
// for both (scripts/situations.js). Both numbers are mine.
export const ODD = { p: 0.001, pClutch: 0.01, ofMedian: 0.75, restMin: 150, att: 10, prior: 100 };
const COUNT = [["pts", "points", 2.2], ["reb", "rebounds", 1], ["ast", "assists", 1], ["stl", "steals", 1], ["blk", "blocks", 1], ["fg3m", "threes", 1], ["fta", "free throw attempts", 2], ["tov", "turnovers", 1]];
const RATE = [["fgm", "fga", "from the field"], ["fg3m", "fg3a", "from three"], ["ftm", "fta", "at the line"]];
const lnFact = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
export const poisLE = (x, mu) => { let s = 0; for (let k = 0; k <= x; k++) s += Math.exp(-mu + k * Math.log(Math.max(mu, 1e-12)) - lnFact(k)); return Math.min(1, s); };
export const binLE = (k, n, p) => { let s = 0; for (let i = 0; i <= k; i++) s += Math.exp(lnFact(n) - lnFact(i) - lnFact(n - i) + i * Math.log(p) + (n - i) * Math.log(1 - p)); return Math.min(1, s); };
const p1 = (x) => (x * 100).toFixed(1);
const one = (w) => w.replace(/s$/, "");

export function stretchOddities(players = [], mode = "q4") {
  const where = mode === "clutch" ? "clutch" : "4th-quarter", inS = mode === "clutch" ? "clutch time" : "4th quarters", rest = mode === "clutch" ? "outside the clutch" : "the rest of the game";
  const restOf = (p) => (p.season ? Object.fromEntries(Object.keys(p.season).map((k) => [k, Math.max(0, p.season[k] - (p[k] || 0))])) : null);
  const tot = (f) => players.reduce((a, p) => { const R = restOf(p); return R ? a + f(p, R) : a; }, 0);
  const lgMin = tot((p) => p.min || 0), lgRestMin = tot((p, R) => R.min);
  if (!lgMin || !lgRestMin) return [];
  const lg = Object.fromEntries(COUNT.map(([k]) => { const a = tot((p) => p[k] || 0) / lgMin, b = tot((p, R) => R[k]) / lgRestMin; return [k, { rest: b, shift: b > 0 ? a / b : 1 }]; }));
  const out = [], bar = mode === "clutch" ? ODD.pClutch : ODD.p;
  const mins = players.filter((p) => p.gp >= 2 && p.min > 0).map((p) => p.min).sort((a, b) => a - b), floorMin = mins.length ? ODD.ofMedian * mins[Math.floor(mins.length / 2)] : 0;
  for (const p of players) {
    const R = restOf(p);
    if (!R || !(p.min > 0) || R.min < ODD.restMin || p.min < floorMin) continue;
    const m = p.min.toFixed(1);
    for (const [k, w, u] of COUNT) {
      const mu = ((R[k] + ODD.prior * lg[k].rest) / (R.min + ODD.prior)) * lg[k].shift * p.min, x = Math.round(p[k] || 0);
      if (Math.abs(x - mu) < Math.max(3, 0.4 * mu)) continue;
      const xu = Math.round(x / u), mu_ = mu / u, low = poisLE(xu, mu_), high = xu > 0 ? 1 - poisLE(xu - 1, mu_) : 1, chance = Math.min(low, high);
      if (chance > bar) continue;
      const what = x === 0 ? `no ${w}` : `${x} ${x === 1 ? one(w) : w}`, fg = k === "pts" ? `, ${p.fgm}-${p.fga} FG` : "";
      out.push({ id: p.id, name: p.name, team: p.team, stat: k, chance, ...(x === 0 ? { zero: { stat: k, chance } } : {}), short: `${what} in ${m} ${where} minutes (${p.gp} games${fg}); at his rate ${rest}, about ${Math.round(mu)}`,
        text: `${p.name} has ${what} in ${m} ${where} minutes this season (${p.gp} games${fg}); at his rate ${rest}, about ${Math.round(mu)}` });
    }
    for (const [mk, ak, w] of RATE) {
      if ((p[ak] || 0) < ODD.att || (R[ak] || 0) < 3 * ODD.att) continue;
      const r = R[mk] / R[ak];
      if (!(r > 0 && r < 1)) continue;
      const low = binLE(p[mk], p[ak], r), high = p[mk] > 0 ? 1 - binLE(p[mk] - 1, p[ak], r) : 1, chance = Math.min(low, high);
      if (chance > bar) continue;
      out.push({ id: p.id, name: p.name, team: p.team, stat: mk, chance, ...(p[mk] === 0 ? { zero: { stat: mk, chance } } : {}), short: `${p[mk]}-${p[ak]} ${w} in ${inS} (${p1(p[mk] / p[ak])}%); ${p1(r)}% ${rest}`,
        text: `${p.name} is ${p[mk]}-${p[ak]} ${w} in ${inS} this season (${p1(p[mk] / p[ak])}%); ${p1(r)}% ${rest}` });
    }
  }
  const seen = new Set();
  return out.sort((a, b) => a.chance - b.chance).filter((o) => !seen.has(o.id) && seen.add(o.id)).map((o) => ({ ...o, chance: Number(o.chance.toPrecision(2)) }));
}
