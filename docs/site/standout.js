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
  const f1 = (x) => Number(x).toFixed(1), sg1 = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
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
    return { who, sub, k: main.k, signed, up: main.a > main.b, flat: main.a === main.b,
      head: main.say(main.a) + (next ? `, ${next.say(next.a)}` : ""), was: `${main.was(main.b)} ${wasWord}`,
      now: bar(main.a), before: bar(main.b) };
  }

  // the box's rows; `lines` in the order they are numbered. esc: the page's own escaper; odds(l): its "1 in N" words.
  function splitRowsHtml(lines, { esc, odds }) {
    return lines.map((l, i) => {
      const r = splitRow(l);
      if (!r) return `<div class="so-row" title="${esc(l.text || "")}"><div class="so-who"><b>${i + 1}. ${esc(l.player || l.team || "")}</b></div><div class="so-num"><span>${esc(l.text || "")}</span></div></div>`;
      const b = (x, cls) => `<i><u class="${cls}" style="left:${x.left}%;width:${x.width}%"></u></i>`;
      return `<div class="so-row" title="${esc(`${odds ? `${odds(l)} by chance. ` : ""}${l.text || ""}`)}">`
        + `<div class="so-who"><b>${i + 1}. ${esc(r.who)}</b><span>${esc(r.sub)}</span></div>`
        + `<div class="so-bars${r.signed ? " signed" : ""}" aria-hidden="true">${b(r.now, r.flat ? "was" : r.up ? "up" : "down")}${b(r.before, "was")}</div>`
        + `<div class="so-num"><b>${esc(r.head)}</b><span>${esc(r.was)}</span></div></div>`;
    }).join("");
  }
  root.CCStand = { STAND, splitRow, splitRowsHtml };
})(typeof window !== "undefined" ? window : globalThis);
