/**
 * A "Stands out" box row with the point first and one stat drawn (0.366.0).
 *
 * The user, 12/16, of eleven screenshots: "a lot of these pages should be intuitive, easy to digest the main takeaways,
 * and simple … where are ways to improve the ability to glean the importance aspects of each table? maybe think of ways to
 * better illustrate the point"; of the mock-up of this row: "im good with the stands out box proposal".
 *
 * The box was a sentence a row with every number at the same weight and "1 in 111,111" at the end. A row is now: its
 * number (the box is in order of how rare the gap is), who and which split; two thin bars, now over before, for the one
 * stat that moved most; that stat in bold with the next most-moved beside it, and the "before" number under it. The chance
 * and the full sentence are the row's tooltip (and stay in the table under the box).
 *
 * Which stat is drawn (STAND): for a player, points or FG%, whichever is further from his own before, as a share of the
 * larger number (points on a tie). A team's row draws its points when the split is about its scoring and its margin when it
 * is about its margin. 3PT is never drawn (a stretch's attempts are few) but can be the second number, as makes-attempts,
 * from STAND.min3 attempts. A second number is shown only when it moved by STAND.second of the larger side.
 *
 * A margin can be negative, so its bars start at the middle of the track; every other bar starts at the left.
 * A plain script (the Trends page's own code is not a module): window.CCStand. Used by docs/trends.html (Splits).
 */
(function (root) {
  const STAND = { second: 0.1, min3: 5, fill: 0.9, half: 45 };
  const PLURAL = { q1: "1st quarters", q2: "2nd quarters", q3: "3rd quarters", q4: "4th quarters", h1: "First halves", h2: "Second halves", clutch: "Clutch time" };
  // rounded as the build rounds (half up on the size), so a number here reads as the same line does elsewhere
  const rnd = (x) => (Math.round(Math.abs(Number(x)) * 10) / 10).toFixed(1);
  const f1 = (x) => (Number(x) < 0 && Number(rnd(x)) !== 0 ? "−" : "") + rnd(x), sg1 = (x) => `${x >= 0 ? "+" : "−"}${rnd(x)}`;
  const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
  const pct = (m, a) => (a ? (100 * m) / a : null);
  const rel = (a, b) => { const m = Math.max(Math.abs(a), Math.abs(b)); return m ? Math.abs(a - b) / m : 0; };
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  const bare = (s) => String(s || "").replace(/\s*\([^)]*\)/g, "").trim();
  // one stat of a row: k, its two numbers, how each reads, and whether it may be the one drawn
  const stat = (k, a, b, say, was, draw = true) => (a == null || b == null ? null : { k, a, b, gap: rel(a, b), say, was, draw });

  function splitRow(l) {
    if (!l) return null;
    const W = l.window, B = l.before, N = l.nums, S = l.sides, who = l.player || l.team || "";
    let sub = "", stats = [], signed = false, wasWord = "before";
    if (W && B && W.g && B.g) {
      sub = `${PLURAL[l.stretch] || l.stretch || ""}, last ${l.n}`;
      stats = [stat("pts", W.pts / W.g, B.pts / B.g, (v) => `${f1(v)} points`, (v) => `${f1(v)} points`),
        stat("fg", pct(W.fgm, W.fga), pct(B.fgm, B.fga), (v) => `${f1(v)}% FG`, (v) => `${f1(v)}% FG`),
        W.fg3a >= STAND.min3 ? stat("fg3", pct(W.fg3m, W.fg3a), pct(B.fg3m, B.fg3a), () => `${W.fg3m}-${W.fg3a} 3PT`, (v) => `${f1(v)}% 3PT`, false) : null];
    } else if (N) {
      sub = `${PLURAL[l.stretch] || l.stretch || ""}, last ${l.n}`;
      const pts = stat("pts", num(N.pf), num(N.bPf), (v) => `${f1(v)} points`, (v) => `${f1(v)} points`);
      const mg = stat("mg", num(N.mg), num(N.bMg), (v) => `${sg1(v)} margin`, (v) => `${sg1(v)}`);
      // the split says which it is about; the other can only be the second number
      if (N.byPts === false) { stats = [mg && { ...mg, say: (v) => `${sg1(v)} a game` }, pts && { ...pts, draw: false }]; signed = true; }
      else stats = [pts, mg && { ...mg, draw: false }];
    } else if (S && S.length === 2 && S[0].w != null) {
      sub = cap(bare(S[0].label)); wasWord = bare(S[1].label); signed = true;
      const rec = `${S[0].w}-${S[0].l}`;
      stats = [stat("mg", num(S[0].m), num(S[1].m), (v) => `${sg1(v)} a game, ${rec}`, (v) => `${sg1(v)}`)];
    } else if (S && S.length === 2) {
      sub = `${cap(bare(S[0].label))}, ${S[0].g} game${S[0].g === 1 ? "" : "s"}`; wasWord = bare(S[1].label);
      stats = [stat("pts", num(S[0].pts), num(S[1].pts), (v) => `${f1(v)} points`, (v) => `${f1(v)} points`),
        stat("fg", pct(S[0].fgm, S[0].fga), pct(S[1].fgm, S[1].fga), (v) => `${f1(v)}% FG`, (v) => `${f1(v)}% FG`)];
    } else return null;
    stats = stats.filter(Boolean);
    const can = stats.filter((s) => s.draw);
    if (!can.length) return null;
    const main = can.reduce((m, s) => (s.gap > m.gap ? s : m));                // the first listed wins a tie
    const next = stats.filter((s) => s !== main && s.gap >= STAND.second).sort((x, y) => y.gap - x.gap)[0] || null;
    const top = Math.max(Math.abs(main.a), Math.abs(main.b));
    const bar = (v) => {
      if (!top) return { left: 0, width: 0 };
      if (!signed) return { left: 0, width: +(100 * STAND.fill * Math.max(0, v) / top).toFixed(1) };
      const w = +(STAND.half * Math.abs(v) / top).toFixed(1);
      return { left: v >= 0 ? 50 : +(50 - w).toFixed(1), width: w };
    };
    return { who, sub, k: main.k, signed, up: main.a > main.b, flat: main.a === main.b, gap: signed && Math.abs(main.a) + Math.abs(main.b) ? Math.abs(main.a - main.b) / (Math.abs(main.a) + Math.abs(main.b)) : main.gap,   // gap (0.370.113): the drawn stat's move as a share of the larger number; a margin's (it can change sign) as a share of the two sizes together, so it tops out at 1 as the others do
      head: main.say(main.a) + (next ? `, ${next.say(next.a)}` : ""), was: `${main.was(main.b)} ${wasWord}`,
      now: bar(main.a), before: bar(main.b) };
  }

  // the two bars of a row, now over before (0.370.113: also a cell of the Splits table, where every row is drawn)
  function splitBarsHtml(r) {
    if (!r) return "";
    const b = (x, cls) => `<i><u class="${cls}" style="left:${x.left}%;width:${x.width}%"></u></i>`;
    return `<div class="so-bars${r.signed ? " signed" : ""}" aria-hidden="true">${b(r.now, r.flat ? "was" : r.up ? "up" : "down")}${b(r.before, "was")}</div>`;
  }
  // the box's rows; `lines` in the order they are numbered. esc: the page's own escaper; odds(l): its "1 in N" words.
  function splitRowsHtml(lines, { esc, odds }) {
    return lines.map((l, i) => {
      const r = splitRow(l);
      if (!r) return `<div class="so-row" title="${esc(l.text || "")}"><div class="so-who"><b>${i + 1}. ${esc(l.player || l.team || "")}</b></div><div class="so-num"><span>${esc(l.text || "")}</span></div></div>`;
      return `<div class="so-row" title="${esc(`${odds ? `${odds(l)} by chance. ` : ""}${l.text || ""}`)}">`
        + `<div class="so-who"><b>${i + 1}. ${esc(r.who)}</b><span>${esc(r.sub)}</span></div>`
        + splitBarsHtml(r)
        + `<div class="so-num"><b>${esc(r.head)}</b><span>${esc(r.was)}</span></div></div>`;
    }).join("");
  }
  /**
   * A team checkpoint's own numbers, drawn (0.370.0).
   *
   * The user, 12/16, of a team checkpoint's page: "do these team specific before/since trackers also track team
   * performance? stats and net rating and compared to the rest of the league for that time span?"; of the first drawing:
   * "the checkpoint one could use some work. it looks like 106.3-114.5 in the example"; of the second, 12/18: "look like a
   * good pivot for now. we can tinker as needed".
   *
   * It was a sentence: "WAS: 7-13 before (109.7-116.2 a game); 2-5 since (107.4-115.1)". Now: two tiles (record and
   * margin, the "before" under each), then four pairs of bars, since over before: points scored, points allowed,
   * offensive rating and defensive rating, the ratings with the team's place among the teams that played over the same
   * days. Scored and allowed are rows of their own, so nothing reads as a score.
   *
   * Every bar is on one scale (STRIP.scale points a game or per 100 possessions), so scored and allowed can be compared
   * by eye. A "since" number is green or red only when it is STRIP.gap or more from the "before" one (Claude's bar:
   * a tenth of a point is no change); for points allowed and defensive rating lower is the better.
   * teamParts(c) -> the numbers and words (pure, tested); teamStripHtml(c, { esc }) -> the HTML, "" when the team has no
   * game since.
   */
  const STRIP = { scale: 125, gap: 1 };
  const ordinal = (n) => { const v = n % 100, s = ["th", "st", "nd", "rd"]; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const mdOf = (d) => { const m = /^\d{4}-(\d\d)-(\d\d)$/.exec(d || ""); return m ? `${+m[1]}/${+m[2]}` : ""; };
  function teamParts(c) {
    const t = c && c.record, a = t && t.after, b = t && t.before;
    if (!c || c.scope !== "team" || !a || !b || !a.g) return null;
    const word = c.closed ? "Then" : "Since";
    // which way a number moved, as the reader should take it: "up" better, "down" worse, "" no change worth a colour
    const way = (now, was, lowerBetter) => (now == null || was == null || Math.abs(now - was) < STRIP.gap ? "" : (now > was) !== !!lowerBetter ? "up" : "down");
    const w = (v) => +Math.max(0, Math.min(100, (100 * v) / STRIP.scale)).toFixed(1);
    // the day the checkpoint counts from is c.date; the words say the day it names (c.say ends "(11/28)") when it has one
    const day = (/\((\d{1,2}\/\d{1,2})(?: to [^)]*)?\)\s*$/.exec(c.say || "") || [])[1] || mdOf(c.date);
    const place = (r, k) => (r && r[k] ? `${ordinal(r[k])} of ${r.of} ${c.closed ? "over those days" : `since ${day}`}` : "");
    const pair = (label, now, was, lowerBetter, note) => (now == null || was == null ? null : { label, note: note || "", now: f1(now), was: f1(was), way: way(now, was, lowerBetter), wNow: w(now), wWas: w(was) });
    return {
      title: `${c.team}: its ${a.g} game${a.g === 1 ? "" : "s"} ${c.closed ? "in that stretch" : "since"} against the ${b.g} before`,
      word,
      tiles: [{ label: `Record ${word.toLowerCase()}`, now: `${a.w}-${a.l}`, was: `${b.w}-${b.l} before`, way: "" },
        { label: `Margin a game ${word.toLowerCase()}`, now: sg1(a.mg), was: `${sg1(b.mg)} before`, way: way(a.mg, b.mg, false) }],
      bars: [pair("Points scored a game", a.pf, b.pf, false), pair("Points allowed a game", a.pa, b.pa, true, "lower is better"),
        a.rate && b.rate ? pair("Offensive rating", a.rate.ortg, b.rate.ortg, false, place(a.rate, "orank")) : null,
        a.rate && b.rate ? pair("Defensive rating", a.rate.drtg, b.rate.drtg, true, [place(a.rate, "drank"), "lower is better"].filter(Boolean).join("; ")) : null].filter(Boolean),
    };
  }
  function teamStripHtml(c, { esc }) {
    const P = teamParts(c);
    if (!P) return "";
    const tile = (t) => `<div class="cs-tile"><span>${esc(t.label)}</span><b${t.way ? ` class="${t.way === "up" ? "hi" : "lo"}"` : ""}>${esc(t.now)}</b><span>${esc(t.was)}</span></div>`;
    const row = (lab, wd, v, cls, bold) => `<div class="cs-row"><span>${esc(lab)}</span><i><u class="${cls}" style="width:${wd}%"></u></i><${bold ? "b" : "em"}>${esc(v)}</${bold ? "b" : "em"}></div>`;
    const bar = (x) => `<div class="cs-bar"><div class="cs-lab"><b>${esc(x.label)}</b>${x.note ? ` <span>${esc(x.note)}</span>` : ""}</div>${row(P.word, x.wNow, x.now, x.way || "flat", true)}${row("Before", x.wWas, x.was, "was", false)}</div>`;
    return `<div class="cstrip"><div class="cs-title">${esc(P.title)}</div><div class="cs-grid"><div class="cs-tiles">${P.tiles.map(tile).join("")}</div><div class="cs-bars">${P.bars.map(bar).join("")}</div></div></div>`;
  }
  root.CCStand = { STAND, splitRow, splitRowsHtml, splitBarsHtml, STRIP, teamParts, teamStripHtml };
})(typeof window !== "undefined" ? window : globalThis);
