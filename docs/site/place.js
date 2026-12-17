/**
 * A line's number on the home page's ranked list, for any page that shows that line (0.353.0).
 *
 * The user, 12/16, of the Player page: "for the one player everything, could you display which number each note is on the
 * command center. that would help me and better assist me in directing you on how to adjust these items".
 *
 * The number is the home page's own: the briefing's rank plus this page's lift (rule 12 in the project's START HERE), a line
 * about a player who is out tonight after everything else, and the same words under two games counted once. It was written
 * inside docs/index.html; it lives here so the home page and the Player page count the same way. A plain script (the
 * Player page is not a module): window.CCPlace.
 */
(function (root) {
  const GROUPS = [
    ["Records & milestones", ["record", "milestone", "pace", "era", "feat", "cup", "club", "unique", "awards", "clinch", "board", "count", "title", "recpace"]],
    ["Streaks", ["streak", "pstreak", "broken", "team", "turn", "beaten", "lead", "venue"]],
    ["Form & shifts", ["shift", "form", "shooting", "luck", "season", "span", "role", "fourth", "qtr", "split", "sit", "checkpoint", "month", "monthp", "rookie", "foul", "early", "paradox", "scarce", "brothers"]],
    ["Matchups", ["matchup", "vsopp", "defense", "defpos", "tv", "rest", "lineup", "trade"]],
    ["From the notes", ["history", "context"]],
    ["Injuries", ["injury"]],
  ];
  // 0.264.0 (the user, 12/6: "Start on all three"): Matchups get a lift too, a little under Streaks' ("Start slightly conservative")
  const LIFT = { "Records & milestones": 0.8, "Last night": 0.6, Streaks: 0.5, Matchups: 0.4, "Form & shifts": 0.2, Injuries: -0.5 };
  const groupOf = (l) => (l.from === "last" ? "Last night" : l.from === "find" || l.kind === "find" ? "Found in the numbers" : (GROUPS.find(([, ks]) => ks.includes(l.kind)) || ["Other"])[0]);
  // Importance for the home page: the briefing's rank, with outliers and milestones lifted and routine league-rank notes lines
  // ("T-4th in NBA in minutes") lowered (the user, 11/24: "the outliers and key milestones require a bigger spotlight").
  const tagOf = (l) => (l.kind === "history" ? (l.text.match(/^[A-Z]{3} notes(?: — [^:]+)?: ([^·]+) ·/) || [])[1] || "" : "");
  const pageLift = (l) => { const t = tagOf(l); return { group: LIFT[groupOf(l)] || 0,
    // 0.363.0: a place over a stretch is lifted as a place in the NBA is, and what he would become gets no lift of its own
    tag: /^Would be /.test(t) ? 0 : /NBA history|all-time|Only one/i.test(t) ? 0.6 : /(?:\d(?:st|nd|rd|th) in NBA|Leads NBA|Most in NBA)(?: over a stretch)?\s*$/.test(t) ? -1 : /team history/i.test(t) ? -0.3 : 0 }; };
  const imp = (l) => { const P = pageLift(l); return l.rank + P.group + P.tag; };
  const wordsOf = (l) => l.text.replace(/ · (?:questionable|probable|doubtful) tonight$/i, "");
  /**
   * stream: briefing.json's rows · isOut(line): he is out or doubtful tonight
   * -> { all0: every row with `imp` (out players last, marked outTonight), firsts: the list of every game (one row for each
   *      wording), place: Map(row of all0 -> its number), byText: Map(a row's words -> its number) }
   */
  function places(stream, isOut = () => false) {
    const ordered = (stream || []).map((l) => ({ ...l, imp: imp(l) })).sort((x, y) => y.imp - x.imp);
    // a line about a player out tonight is kept, after everything else, and never a tile
    const all0 = [...ordered.filter((l) => !isOut(l)), ...ordered.filter(isOut).map((l) => ({ ...l, outTonight: true }))];
    // 0.159.0: the same words under two of tonight's games are one line in the list of every game
    const saidAt = new Map();
    for (const l of all0) if (!saidAt.has(wordsOf(l))) saidAt.set(wordsOf(l), l);
    // a line's place is its place in the list of every game, whichever filter is on
    const firsts = all0.filter((l) => saidAt.get(wordsOf(l)) === l), placeOfFirst = new Map(firsts.map((l, i) => [l, i + 1]));
    const place = new Map(all0.map((l) => [l, placeOfFirst.get(saidAt.get(wordsOf(l)))]));
    const byText = new Map(all0.map((l) => [wordsOf(l), place.get(l)]));
    return { all0, firsts, place, byText };
  }
  root.CCPlace = { GROUPS, LIFT, groupOf, tagOf, pageLift, imp, wordsOf, places };
})(typeof window !== "undefined" ? window : globalThis);
