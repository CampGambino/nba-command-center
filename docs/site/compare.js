/**
 * The parts every comparison table shares (0.370.107): a table that sets one group of games against another.
 *
 * The user, 12/23, of the Players vs the top teams page and of Scoring by type: "the vs top teams and defenses is slightly
 * better, but it also looks redundant. how can we preserve the complete data and highlight the important data without being
 * too redundant across the website? … it's not one that applies to one, it's one that applies to all within that category.
 * keep iterating and find ways to present the information that matters, understanding league average, standard deviation,
 * and past game logs or averages that elevate or tarnish the current state." Of the five figures of 12/23 (one table marked
 * in place and no Stands out box; the biggest gap first with the clearest a tap away; the tonight pages keep the sentence
 * and the table pages drop their copies): "Well go with your proposals".
 *
 * What is here, so every page of the category reads the same:
 *   yardstick(values)            the league's own row: how many, the average, and the spread (sample standard deviation)
 *   clarity(gap, sd, nA, nB, base)  how clear a gap between two sets of games is: the gap over what the player's (or
 *                                team's) own game-to-game spread gives by chance on that many games; CLEAR sets the words.
 *                                `base` (0.370.108) is what the gap is measured from: 0 for a player's own two sides, the
 *                                league's average gap for a team (every team is worse against the best teams, so a team's
 *                                split says something only past the league's)
 *   clarityHtml(c)               three dots and the word
 *   clarityP(p) · clarityOdds(n, beyond)   (0.370.113) the same four words for a chance the build worked out itself: a
 *                                one-sided chance p (the Splits' and the checkpoints' tests), or "1 in n" from a search
 *                                run on shuffled games (the Shifts; `beyond`: no shuffle showed it). The bars are CLEAR's
 *                                own, turned into chances by the normal curve, so a row reads the same on every page
 *   stripHtml({...})             the games themselves as dots on one axis, a tick at the usual, a band of the normal range;
 *                                with `games2` (0.370.112, home against road) two rows of dots on the one axis, the first
 *                                set filled on the top row and the second open on the bottom row, so the two sides are seen apart
 *   devHtml(z)                   (0.370.109) how far a number sits from the league's average, in the league's own spread: a
 *                                bar from the middle, right for more and left for fewer, coloured from DEV.far standard
 *                                deviations and grey inside it; DEV.full of them fill the half (DEV's numbers are Claude's)
 *   badgeHtml(text, kind)        "vs MEM tonight" / "out tonight" on a row (in place of a block of tonight's lines above)
 *   css()                        the styles, added to the page once
 *
 * CLEAR's numbers are Claude's (12/23), the user's to move: a gap twice its chance spread or more is "solid" and the row is
 * marked; three times is "strong"; under 1.3 times is "noise" and the row is grey. The spread used is over all of his games,
 * both sides together, which reads a real split as a little less clear than it is (the conservative side).
 *
 * A plain script, as site/standout.js: window.CCCompare.
 */
(function (root) {
  const CLEAR = { strong: 3, solid: 2, weak: 1.3 };
  const WORDS = ["noise", "weak", "solid", "strong"];
  const fin = (x) => x != null && x !== "" && Number.isFinite(Number(x));
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const spread = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
  const yardstick = (values) => { const v = (values || []).filter(fin).map(Number); return { n: v.length, mean: mean(v), sd: spread(v) }; };
  const rnd = (x) => (Math.round(Math.abs(Number(x)) * 10) / 10).toFixed(1);
  const f1 = (x) => (!fin(x) ? "–" : (Number(x) < 0 && Number(rnd(x)) !== 0 ? "−" : "") + rnd(x));
  const sg = (x) => (!fin(x) ? "–" : Number(rnd(x)) === 0 ? "0.0" : (Number(x) > 0 ? "+" : "−") + rnd(x));
  const escDef = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  /** How clear a gap is. sd: the spread of one game; nA, nB: the games on each side; base: what it is measured from. null when it cannot be said. */
  function clarity(gap, sd, nA, nB, base = 0) {
    if (!fin(gap) || !fin(base) || !(sd > 0) || !(nA > 0) || !(nB > 0)) return null;
    const chance = sd * Math.sqrt(1 / nA + 1 / nB), t = (gap - base) / chance, a = Math.abs(t);
    const level = a >= CLEAR.strong ? 3 : a >= CLEAR.solid ? 2 : a >= CLEAR.weak ? 1 : 0;
    return { t, chance, base, level, word: WORDS[level], clear: level >= 2, noise: level === 0 };
  }
  // The chance of landing k or more standard errors out, one side (the normal curve; Abramowitz and Stegun 26.2.17).
  const tail = (k) => { const t = 1 / (1 + 0.2316419 * k), d = 0.3989422804014327 * Math.exp(-k * k / 2); return d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); };
  const levelOf = (lvl, extra) => ({ t: null, chance: null, base: 0, level: lvl, word: WORDS[lvl], clear: lvl >= 2, noise: lvl === 0, ...extra });
  /** How clear, from a one-sided chance p that a build's own test gave (0 < p <= 1). null when there is none. */
  function clarityP(p) {
    if (!fin(p) || !(p > 0) || p > 1) return null;
    return levelOf(p <= tail(CLEAR.strong) ? 3 : p <= tail(CLEAR.solid) ? 2 : p <= tail(CLEAR.weak) ? 1 : 0, { p: Number(p) });
  }
  /** How clear, from "1 in n" either way (a search run again on shuffled games). beyond: no shuffle showed a change this big. */
  function clarityOdds(n, beyond = false) {
    if (!fin(n) || !(n >= 1)) return null;
    const p2 = 1 / n;
    return levelOf(beyond || p2 <= 2 * tail(CLEAR.strong) ? 3 : p2 <= 2 * tail(CLEAR.solid) ? 2 : p2 <= 2 * tail(CLEAR.weak) ? 1 : 0, { odds: Number(n), beyond: !!beyond });
  }
  // the multiple as the words are cut: never rounded up past a bar it is under (1.97 reads 1.9, and is "weak")
  const times = (t) => (Math.floor(Math.abs(t) * 10 + 1e-9) / 10).toFixed(1);
  function clarityHtml(c, o = {}) {
    if (!c) return `<span class="cc-sig cc-noise" title="Too few games to say">–</span>`;
    const tip = o.title || (c.t == null ? (c.p != null ? `About 1 in ${Math.max(2, Math.round(1 / c.p)).toLocaleString("en-US")} by chance` : c.odds != null ? (c.beyond ? "No shuffled order of his games showed a change this big" : `About 1 in ${Math.round(c.odds)} shuffled orders of his games show a change this big`) : "")
      : `The gap is ${times(c.t)} times what ${o.whose || "his"} own game-to-game spread gives by chance on this many games (±${rnd(c.chance)})${c.base ? `, measured from the league's average of ${sg(c.base)}` : ""}`);
    return `<span class="cc-sig cc-${c.word}" title="${escDef(tip)}"><span class="cc-dots">${"●".repeat(c.level)}${"○".repeat(3 - c.level)}</span> <small>${c.word}</small></span>`;
  }
  /**
   * The games as dots. games: [{ v, label }] · usual: the tick (his average in his other games) · sd: half the band's
   * width (his own spread) · min, max: the ends of the axis, the same for every row of a table so rows compare.
   * games2 (0.370.112): a second set on a row of its own under the first (home on top, road under it). With two sets no
   * dot is coloured: which row it is on is what the dot says.
   */
  function stripHtml({ games = [], games2 = null, usual = null, sd = null, min = 0, max = 50, esc = escDef } = {}) {
    const X = (v) => Math.max(0, Math.min(100, (100 * (v - min)) / (max - min || 1)));
    const lo = fin(usual) && sd > 0 ? usual - sd : null, hi = fin(usual) && sd > 0 ? usual + sd : null;
    const band = lo == null ? "" : `<i class="cc-band" style="left:${X(lo).toFixed(1)}%;width:${(X(hi) - X(lo)).toFixed(1)}%"></i>`;
    const tick = fin(usual) ? `<i class="cc-tick" style="left:${X(usual).toFixed(1)}%"></i>` : "";
    const two = Array.isArray(games2), said = (l) => l.map((g) => g.label).filter(Boolean).join(" · ");
    const dot = (g, cls) => `<i class="cc-dot${cls || (lo != null && g.v < lo ? " lo" : hi != null && g.v > hi ? " hi" : "")}" style="left:${X(g.v).toFixed(1)}%"></i>`;
    const dots = games.filter((g) => fin(g.v)).map((g) => dot(g, two ? " cc-a" : "")).join("") + (two ? games2.filter((g) => fin(g.v)).map((g) => dot(g, " cc-b")).join("") : "");
    return `<span class="cc-strip${two ? " cc-two" : ""}" title="${esc(two ? [said(games), said(games2)].filter(Boolean).join(" | ") : said(games))}">${band}${tick}${dots}</span>`;
  }
  const DEV = { far: 1, full: 2.5 };
  function devHtml(z, o = {}) {
    if (!fin(z)) return "";
    const a = Math.abs(Number(z)), w = Math.min(50, (a / DEV.full) * 50), cls = a < DEV.far ? "mid" : z > 0 ? "hi" : "lo";
    const tip = o.title || `${rnd(z)} standard deviation${rnd(z) === "1.0" ? "" : "s"} ${z >= 0 ? "above" : "below"} the league's average`;
    return `<span class="cc-dev" title="${escDef(tip)}"><i class="${cls}" style="left:${(z >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></i></span>`;
  }
  const badgeHtml = (text, kind = "tonight", esc = escDef) => `<em class="cc-badge cc-${kind}">${esc(text)}</em>`;
  // 0.370.128 (the user, 12/26: "does plays tonight check the injury report for anything but listed out? if a player is
  // doubful/questionable for the game tonight, that should be noted"): one reading of a report's status for every tonight
  // page. Out and Doubtful are not "playing tonight" (as before) and now read by their own word; Questionable still plays
  // and gets a second badge beside "plays tonight".
  const injStatus = (s) => { const m = String(s || "").match(/^(out|doubtful|questionable)/i); return m ? m[1].toLowerCase() : ""; };
  const injOut = (st) => st === "out" || st === "doubtful";
  const injBadge = (st, esc = escDef) => (st ? badgeHtml(`${st} tonight`, st === "questionable" ? "quest" : "out", esc) : "");

  const CSS = `
  .toggle[hidden] { display: none; }   /* a switch a page hides (Tonight only, on a day with no games) stays hidden: .toggle's own display had beaten the hidden attribute */
  .cc-lead { font-size: 15px; margin: 0 4px 10px; } .cc-lead b { font-weight: 700; } .cc-lead .small { color: var(--muted); font-size: 12.5px; }
  .cc-strip { position: relative; display: block; height: 16px; width: 190px; background: linear-gradient(var(--line), var(--line)) center / 100% 2px no-repeat; }
  .cc-strip .cc-band { position: absolute; top: 3px; height: 10px; background: color-mix(in srgb, var(--muted) 28%, transparent); border-radius: 3px; }
  .cc-strip .cc-tick { position: absolute; top: 0; width: 2px; height: 16px; margin-left: -1px; background: var(--text); }
  .cc-strip .cc-dot { position: absolute; top: 3px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: var(--muted); opacity: .9; }
  .cc-strip .cc-dot.lo { background: var(--bad); } .cc-strip .cc-dot.hi { background: var(--good); }
  .cc-strip.cc-two { height: 26px; background: linear-gradient(var(--line), var(--line)) 0 6px / 100% 2px no-repeat, linear-gradient(var(--line), var(--line)) 0 19px / 100% 2px no-repeat; }
  .cc-strip.cc-two .cc-band { top: 0; height: 26px; } .cc-strip.cc-two .cc-tick { height: 26px; }
  .cc-strip.cc-two .cc-dot { width: 9px; height: 9px; margin-left: -4.5px; box-sizing: border-box; }
  .cc-strip.cc-two .cc-dot.cc-a { top: 2px; } .cc-strip.cc-two .cc-dot.cc-b { top: 15px; background: var(--panel); border: 2px solid var(--muted); }
  .cc-sig { white-space: nowrap; } .cc-sig .cc-dots { letter-spacing: 1px; } .cc-sig small { font-size: 12px; }
  .cc-sig.cc-strong, .cc-sig.cc-solid { color: var(--accent); } .cc-sig.cc-weak { color: var(--muted); } .cc-sig.cc-noise { color: var(--faint); }
  .cc-dev { position: relative; display: inline-block; vertical-align: middle; width: 84px; height: 10px; margin-left: 8px; border-radius: 3px; background: color-mix(in srgb, var(--muted) 14%, transparent); }
  .cc-dev::after { content: ""; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--muted); }
  .cc-dev i { position: absolute; top: 0; height: 10px; border-radius: 3px; background: var(--muted); } .cc-dev i.hi { background: var(--good); } .cc-dev i.lo { background: var(--bad); }
  .cc-badge { font-style: normal; font-size: 11.5px; border-radius: 6px; padding: 1px 6px; margin-left: 6px; white-space: nowrap; }
  .cc-badge.cc-tonight { background: color-mix(in srgb, var(--warn) 22%, transparent); color: var(--warn); }
  .cc-badge.cc-out { background: color-mix(in srgb, var(--muted) 22%, transparent); color: var(--muted); }
  .cc-badge.cc-quest { background: transparent; color: var(--muted); border: 1px dashed color-mix(in srgb, var(--muted) 60%, transparent); }
  table.cc .so-bars { display: flex; flex-direction: column; gap: 2px; width: 110px; } table.cc .so-bars i { position: relative; display: block; height: 6px; background: var(--panel2); border-radius: 3px; }
  table.cc .so-bars u { position: absolute; top: 0; height: 6px; border-radius: 3px; background: #9aa3af; } table.cc .so-bars u.up { background: var(--good); } table.cc .so-bars u.down { background: var(--bad); }
  table.cc .so-bars.signed i::after { content: ""; position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; background: var(--muted); }
  table.cc tr.cc-lg td { font-style: italic; color: var(--muted); background: var(--panel2); }
  table.cc tr.cc-hot td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
  table.cc tr.cc-dim td, table.cc tr.cc-dim td b { color: var(--faint); font-weight: 500; }
  table.cc tr.cc-pick td { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  table.cc tr.cc-sep td { background: var(--panel2); color: var(--muted); font-size: 12px; padding-top: 4px; padding-bottom: 4px; }
  table.cc tr.cc-row { cursor: pointer; } table.cc tr.cc-log td { background: var(--panel2); font-size: 12.5px; color: var(--muted); white-space: normal; }
  table.cc td small { color: var(--muted); font-size: 11.5px; margin-left: 4px; font-weight: 400; } table.cc td .cc-tri { color: var(--muted); margin-left: 4px; }
  table.cc tr.cc-lg td { white-space: normal; } table.cc tr.cc-log td > div { position: sticky; left: 10px; max-width: min(calc(100vw - 64px), 760px); }
  @media (max-width: 600px) {
    table.cc td, table.cc th { padding-left: 6px; padding-right: 6px; } table.cc td:first-child { max-width: 136px; }
    table.cc td small { display: block; margin-left: 0; } .cc-strip { width: 150px; }
    table.cc td .cc-badge { display: block; width: fit-content; margin: 3px 0 0; }
    table.cc td .team { display: block; } table.cc td .team.pctv { display: none; } table.cc.cc-inline td .team { display: inline; }
    .cc-dev { display: block; width: 62px; margin: 3px 0 0 auto; }
    .scroll table.cc-inline { min-width: 0; } table.cc.cc-inline td, table.cc.cc-inline th { padding-left: 5px; padding-right: 5px; }
  }
  `;
  function css() {
    if (typeof document === "undefined" || document.getElementById("cc-compare-css")) return;
    const s = document.createElement("style"); s.id = "cc-compare-css"; s.textContent = CSS; document.head.appendChild(s);
  }

  root.CCCompare = { CLEAR, DEV, mean, spread, yardstick, clarity, clarityP, clarityOdds, tail, clarityHtml, stripHtml, devHtml, badgeHtml, injStatus, injOut, injBadge, css, f1, sg, times };
})(typeof window !== "undefined" ? window : globalThis);
