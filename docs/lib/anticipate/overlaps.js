/**
 * 0.256.0 (the user, 12/5, on five kinds of lines that tell one story twice on the same night):
 *   "1 makes sense
 *    2 only if it's confirmed the stat from the double double streak is the same as the stat streak
 *    3 works
 *    4 are you sure that the overall mark and the recent streak are from the same opponent? It makes sense if the
 *      recent portion is a streak for the current filter
 *    5 sure"
 *
 * mergeOverlaps(lines) -> lines, with each pair below made one line. The kept line is the better-scored one's key and
 * kind (so the ranking and the ledger see it as before), its score the better of the two, `was` its old wording (so it
 * isn't shown as new for the merge alone) and `absorbed` the other's words (so the league list doesn't bring it back).
 *
 *   1. own + season: "his most <stat> through N games of any season" and the season line's career-high average of the
 *      same stat (career-low for "fewest points"), over the same N games.
 *   2. double-double streak + a 10+ rebounds / 10+ points (or 20+/25+/30+ points) streak: only when the two runs are the
 *      same games (same length, first and last game), so every double-double of the run had that stat. An 8+ assists run
 *      never merges (8 assists isn't half of a double-double).
 *   3. a streak + "has led <team> in <stat> N straight games": same stat, same N (both runs end with his last game).
 *   4. vs-opponent ("a double-double in 7 of his last 12 games vs. PHI") + the matchup box's streak against the same
 *      opponent: same opponent, same feat, and the streak is the recent part of that window (N straight ≤ the count).
 *   5. "has the most <stat> in the NBA" + "leads the NBA in <stat> (per game)": same player, same stat.
 */

const OWN_TO_SEASON = { pts: "ppg", reb: "rpg", ast: "apg" };
const DD_STATS = { reb10: "rebounds", pts10: "points", pts20: "points", pts25: "points", pts30: "points" };
const STREAK_STAT = { reb10: "rebounds", ast8: "assists", pts10: "points", pts20: "points", pts25: "points", pts30: "points", three: "3-pointers", threes3: "3-pointers" };
const FIND_STAT = { rebounding: "rebounds", rebounds: "rebounds", assists: "assists", scoring: "points", points: "points", steals: "steals", blocks: "blocks", "3-pointers": "3-pointers", threes: "3-pointers" };

const fam = (l) => String(l.key || "").split("|")[0];
const stop = (t) => String(t).replace(/\.\s*$/, "");

export function mergeOverlaps(lines) {
  const out = lines.slice(), gone = new Set();
  const live = (l) => !gone.has(l);
  // keep the better-scored of a and b, with the merged words
  const join = (a, b, text) => {
    const [keep, drop] = (b.score || 0) > (a.score || 0) ? [b, a] : [a, b];
    const i = out.indexOf(keep), j = out.indexOf(drop);
    if (i < 0 || j < 0) return;
    out[i] = { ...keep, text, score: Math.max(a.score || 0, b.score || 0), was: keep.was || keep.text, absorbed: [...(keep.absorbed || []), drop.text, ...(drop.absorbed || [])], merged: [...(keep.merged || []), drop.key || drop.kind] };
    gone.add(drop); out[j] = null;
    return out[i];
  };
  const find = (pred) => out.find((l) => l && live(l) && pred(l));

  // 1. own + season
  for (const o of out.filter((l) => l && fam(l) === "own")) {
    if (!live(o)) continue;
    const [, id, k] = String(o.key).split("|");
    const low = k === "ptsLow", sk = low ? "ppg" : OWN_TO_SEASON[k];
    const n = (/ through (\d+) games are his /.exec(o.text) || [])[1];
    if (!sk || !n) continue;
    const s = find((l) => fam(l) === "season" && String(l.key).split("|")[1] === id && String(l.key).split("|")[2].split(",").includes(sk));
    const m = s && /^(.+?) this season \((\d+) games\): (.+)$/.exec(s.text);
    if (!m || m[2] !== n) continue;
    const parts = m[3].split(/, (?=\d)/);
    const label = { ppg: "PPG", rpg: "RPG", apg: "APG" }[sk];
    const mine = parts.find((p) => new RegExp(`^[\\d.]+ ${label} \\(career-${low ? "low" : "high"}\\)$`).test(p));
    if (!mine) continue;
    const rest = parts.filter((p) => p !== mine);
    join(o, s, `${stop(o.text)}: ${mine.replace(/ \(career-(high|low)\)$/, ", a career $1")}${rest.length ? `; also ${rest.join(", ")}` : ""}`);
  }

  // streak lines carry their run (tonight.js streakLines: sr = { k, n, since, last, base })
  const streaks = () => out.filter((l) => l && live(l) && l.kind === "streak" && l.sr);
  // 2. a double-double run and a stat run over the very same games
  for (const d of streaks().filter((l) => l.sr.k === "dd")) {
    const x = streaks().find((l) => l !== d && l.player === d.player && l.team === d.team && DD_STATS[l.sr.k]
      && l.sr.n === d.sr.n && l.sr.since === d.sr.since && l.sr.last === d.sr.last);
    if (!x) continue;
    const label = x.text.slice(0, x.sr.base.length).replace(/^.*?: (.+?) in \d+ straight games.*$/, "$1");
    const extra = x.text.slice(x.sr.base.length).replace(/^;\s*/, "");
    const text = d.text.replace(/ in (\d+) straight games/, ` in $1 straight games, with ${label} in each`) + (extra ? `; as a ${label} run, ${extra}` : "");
    const k = join(d, x, text);
    if (k) k.sr = { ...d.sr };
  }
  // 3. a streak and the same run of leading his team in that stat
  for (const s of streaks()) {
    const word = STREAK_STAT[s.sr.k];
    const l = word && find((y) => y.kind === "lead" && y.player === s.player && y.team === s.team && y.stat === word && y.run === s.sr.n);
    if (!l) continue;
    const more = (l.more || []).length ? `; he has also led ${l.team} in ${l.more.join(", ")}` : "";
    join(s, l, `${s.text.replace(/ in (\d+) straight games/, ` in $1 straight games, leading ${l.team} in ${word} in each`)}${more}`);
  }

  // 4. vs-opponent window + the matchup box's streak against that opponent, same feat
  for (const v of out.filter((l) => l && fam(l) === "vsopp")) {
    if (!live(v)) continue;
    const vm = /^(.+?) (?:has|had) (.+?) in (\d+) of his last (\d+) games vs\. ([A-Z]{2,3})(.*)$/.exec(v.text);
    if (!vm) continue;
    const [, , feat, cnt, win, opp, tail] = vm;
    const s = find((l) => l.kind === "matchup" && l.player === v.player && new RegExp(`^Streak vs ${opp} · \\d+: .+? has ${feat.replace(/[+.]/g, "\\$&")} in (\\d+) straight games against `).test(l.text));
    if (!s) continue;
    const n = +/ in (\d+) straight games against /.exec(s.text)[1];
    if (n > +cnt || n > +win) continue;                    // the streak must be the recent part of the window
    const also = `, and in ${cnt} of his last ${win}`;
    join(v, s, `${stop(s.text)}${also}${tail.replace(/^\s*/, " ").replace(/^ \(/, " (")}`.replace(/\s+$/, ""));
  }

  // 5. "has the most <stat> in the NBA this season" + "leads the NBA in <stat> (per game)"
  for (const r of out.filter((l) => l && fam(l) === "find" && /^find\|rate\|/.test(l.key || ""))) {
    if (!live(r)) continue;
    const rm = /^(.+?) has the most ([\w-]+) in the NBA this season\.(?: He ranks (\d+\w\w) in minutes played)?/.exec(r.text);
    if (!rm || !FIND_STAT[rm[2]]) continue;
    const f = find((l) => l !== r && fam(l) === "find" && l.player === r.player && (() => {
      const m = /^.+? leads the NBA in ([\w-]+) \(([^)]+)\)/.exec(l.text);
      return m && FIND_STAT[m[1]] === FIND_STAT[rm[2]];
    })());
    if (!f) continue;
    const text = f.text.replace(/ leads the NBA in ([\w-]+) \(([^)]+)\)/, (all, w, p) => ` leads the NBA in ${w} (${p}; also the most ${rm[2]} in total${rm[3] ? `, though only ${rm[3]} in minutes played` : ""})`);
    join(f, r, text);
  }
  return out.filter(Boolean);
}
