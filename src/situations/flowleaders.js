/**
 * Game Flow's team counts as storylines (0.249.0; the user, 12/5, of NBA Communications' "Tonight marks the Hawks'
 * eighth win this season after trailing by double digits, an NBA high": "Was this tracked and identified in the command
 * center?" It was counted on the Game Flow page and said nowhere. "You can build all three suggested").
 *
 * From Game Flow's lead table (docs/data/flowstats.json leadTable: the counts and each one's games, games10) and the
 * history of the same counts since 1996-97 (docs/ref/team-flow-history.json, tools/quarters/flow-history.mjs):
 *   last night: "ATL won after trailing PHI by 13: its 8th win this season after trailing by double digits, the most in
 *                the NBA (next: DET, PHI, 7); tying PHX (2002-03) for the most through 22 games since 1996-97"
 *   tonight:    a team playing tonight with the NBA high, tied for it, or one behind; one line for both teams when the
 *               two near the top meet ("ATL and PHI, tied with DET for the most …, meet tonight")
 * Wire-to-wire wins have their own lines (wire.js); losses after leading by 10+ have tonight's line in tonight.js
 * (`led10`), so here they are last night's only.
 */
const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

export const FLOW_COUNTS = {
  comeback10: { what: "win this season after trailing by double digits", whats: "wins this season after trailing by double digits", short: "wins after trailing by 10+", min: 3, tonight: true, lastNight: (g, opp) => `won after trailing ${opp} by ${g[2]}` },
  blown10: { what: "loss this season after leading by double digits", whats: "losses this season after leading by double digits", short: "losses after leading by 10+", min: 3, tonight: false, lastNight: (g, opp) => `lost after leading ${opp} by ${g[2]}` },
  neverTrailed: { what: "game this season without trailing at any point", whats: "games this season without trailing at any point", short: "games without trailing", min: 3, tonight: true, lastNight: (g, opp) => `never trailed ${opp} (${g[3]})` },
  neverLed: { what: "game this season without leading at any point", whats: "games this season without leading at any point", short: "games without leading", min: 3, tonight: true, lastNight: (g, opp) => `never led ${opp} (${g[3]})` },
};
export const FLOW_LEAD = { base: 2.9, sole: 0.3, meet: 0.4, history: 0.4, lastNight: 3.2 };

/** Where n stands against the most through gp games since the history starts: "" or ", the most …" / ", tying …". */
export function historyNote(hist, key, n, gp) {
  const H = hist && hist[key], b = H && H.byGame && H.byGame[gp - 1];
  if (!b || !gp || n < b[0]) return { text: "", hit: false };
  const since = hist.since || "1996-97";
  if (n > b[0]) return { text: `, the most through ${gp} games since ${since} (was ${b[0]}, ${b[1]} ${b[2]})`, hit: true };
  return { text: `, tying ${b[1]} (${b[2]}) for the most through ${gp} games since ${since}`, hit: true };
}

/** flow: flowstats.json · hist: team-flow-history.json (or null) · since: last night's date · teams: Set of tonight's teams
 *  · games: tonight's [{ away, home }] -> { lastNight, tonight } */
export function flowLeaderLines({ flow, hist = null, since = null, teams = new Set(), games = [] }) {
  const T = (flow?.leadTable || []).filter((t) => t.games10);
  const lastNight = [], tonight = [];
  if (!T.length) return { lastNight, tonight };
  for (const [key, C] of Object.entries(FLOW_COUNTS)) {
    const n = (t) => t[key] || 0;
    const top = Math.max(...T.map(n));
    if (top < C.min) continue;
    const at = (v) => T.filter((t) => n(t) === v).map((t) => t.tri).sort();
    const standing = (t) => {
      const others = at(top).filter((x) => x !== t.tri);
      if (n(t) === top) return others.length ? `tied with ${others.join(", ")} for the most in the NBA` : `the most in the NBA${(() => { const nx = Math.max(...T.filter((o) => n(o) < top).map(n), 0); return nx ? ` (next: ${at(nx).join(", ")}, ${nx})` : ""; })()}`;
      return null;
    };
    // last night: the game that made the count, when it leaves the team at the top or tied for it
    if (since) for (const t of T) {
      const gs = [...(t.games10[key] || [])].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const g = gs.find((x) => x[0] === since);
      if (!g || n(t) !== top) continue;
      const h = historyNote(hist, key, n(t), t.gp);
      lastNight.push({ kind: "team", team: t.tri, key: `flow10|${key}|${t.tri}|${since}`, date: since,
        text: `${t.tri} ${C.lastNight(g, g[1])}: its ${ord(n(t))} ${C.what}, ${standing(t)}${h.text}`,
        score: Math.round((FLOW_LEAD.lastNight + (at(top).length === 1 ? FLOW_LEAD.sole : 0) + (h.hit ? FLOW_LEAD.history : 0)) * 100) / 100 });
    }
    if (!C.tonight) continue;
    // tonight: at the top, tied for it, or one behind; both teams of a game together when both are
    const near = (t) => t && n(t) >= C.min && n(t) >= top - 1;
    const byTri = Object.fromEntries(T.map((t) => [t.tri, t]));
    const done = new Set();
    for (const gm of games) {
      const A = byTri[gm.away], B = byTri[gm.home];
      if (near(A) && near(B)) {
        done.add(gm.away); done.add(gm.home);
        const both = [A, B].sort((x, y) => n(y) - n(x) || x.tri.localeCompare(y.tri));
        const leaders = at(top), others = leaders.filter((x) => x !== A.tri && x !== B.tri);
        const desc = n(A) === top && n(B) === top
          ? `${A.tri} and ${B.tri} are tied ${others.length ? `with ${others.join(", ")} ` : ""}for the most ${C.short} in the NBA (${top})`   // 0.353.0: no "meet tonight" (the user, 12/16)
          : `${both[0].tri} has ${n(both[0])} ${C.short} (${n(both[0]) === top ? (leaders.length > 1 ? "tied for the NBA high" : "the NBA high") : "one behind the NBA high"}) and ${both[1].tri} ${n(both[1])} (${n(both[1]) === top ? "tied for the NBA high" : "one behind"})`;
        // the words before 0.353.0, so the line keeps its first-seen date
        const was = n(A) === top && n(B) === top
          ? `${A.tri} and ${B.tri}, ${others.length ? `tied with ${others.join(", ")} for` : "tied for"} the most ${C.short} in the NBA (${top}), meet tonight`
          : `${both[0].tri} (${n(both[0])}, ${n(both[0]) === top ? (leaders.length > 1 ? "tied for the NBA high" : "the NBA high") : "one behind the NBA high"}) and ${both[1].tri} (${n(both[1])}${n(both[1]) === top ? ", tied for the NBA high" : ", one behind"}) in ${C.short} meet tonight`;
        tonight.push({ kind: "team", team: gm.home, key: `flow10|${key}|${gm.away}-${gm.home}`, standing: true, text: desc, was,
          score: Math.round((FLOW_LEAD.base + FLOW_LEAD.meet + (n(A) === top || n(B) === top ? FLOW_LEAD.sole : 0)) * 100) / 100 });
      }
    }
    for (const t of T) {
      if (!teams.has(t.tri) || done.has(t.tri) || !near(t)) continue;
      const h = historyNote(hist, key, n(t), t.gp);
      const st = standing(t);
      const text = st ? `${t.tri} has ${n(t)} ${C.whats}, ${st}${h.text}`
        : `${t.tri} has ${n(t)} ${C.whats}, one behind the NBA high (${at(top).join(", ")}, ${top})`;
      tonight.push({ kind: "team", team: t.tri, key: `flow10|${key}|${t.tri}`, standing: true, text,
        score: Math.round((FLOW_LEAD.base + (st && at(top).length === 1 ? FLOW_LEAD.sole : 0) + (h.hit ? FLOW_LEAD.history : 0) - (st ? 0 : 0.2)) * 100) / 100 });
    }
  }
  return { lastNight, tonight };
}
