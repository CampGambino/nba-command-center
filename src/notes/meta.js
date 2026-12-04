import { teamFromText, teamFromCode, TEAMS } from "../teams.js";

/**
 * What game these notes are for: the date and the opponent, read from the
 * front pages. Used to decide whether a downloaded file is *tonight's* notes or
 * a stale copy still sitting at the team's URL.
 */
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON3 = MONTHS.map((m) => m.slice(0, 3));

export function readMeta(doc, team) {
  const front = doc.pages.slice(0, 2).flatMap((p) => p.lines.map((l) => l.text));
  const text = front.join("\n");
  const dates = [];

  // "Monday, November 9th, 2026", "SATURDAY, NOVEMBER 7,2026", "Tuesday , Nov. 10– 7:30",
  // "Tuesday, November 10 — Golden 1 Center" (no year: taken from the season, e.g. "2026-27")
  for (const m of text.matchAll(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\s*[,\s•|·—-]+([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,\s*(20\d\d))?/gi)) {
    const mi = monthIndex(m[1]);
    if (mi < 0) continue;
    const y = m[3] ? +m[3] : seasonYear(text, mi + 1);
    dates.push({ iso: y ? iso(y, mi + 1, +m[2]) : null, month: mi + 1, day: +m[2], how: m[0].trim(), yearFromSeason: !m[3] });
  }
  // "11/09/26 @ CHARLOTTE"
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\s*(?:@|vs\.?|at)\s/gi)) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    dates.push({ iso: iso(y, +m[1], +m[2]), how: m[0].trim() });
  }
  // "NOV 9 VS. SPURS" (no year: filled in by the caller's season context)
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})\s+(?:vs\.?|@|at)\s+([A-Za-z. ]{3,20})/gi)) {
    const mi = monthIndex(m[1]);
    if (mi >= 0) dates.push({ iso: null, month: mi + 1, day: +m[2], how: m[0].trim() });
  }

  // "GAME NOTES VS. HOU - 11/9/26" (Denver: date after the opponent)
  for (const m of text.matchAll(/\b(?:vs\.?|@|at)\s+[A-Z]{2,3}\s*[-–—]\s*(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/gi)) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    dates.push({ iso: iso(y, +m[1], +m[2]), how: m[0].trim() });
  }
  // "November 9, 2026 — American Airlines Center" (Indiana), "NOVEMBER 10, 2026 *7:30 P.M ET"
  // (New York), "GAME NOTES – NOVEMBER 10, 2026 at NEW YORK" (Milwaukee). Lowest priority:
  // front pages also carry other full dates (draft days, signings).
  for (const m of text.matchAll(/\b([A-Za-z]+)\.?\s+(\d{1,2}),\s*(20\d\d)\b/gi)) {
    const mi = monthIndex(m[1]);
    if (mi >= 0) dates.push({ iso: iso(+m[3], mi + 1, +m[2]), how: m[0].trim(), weak: true });
  }

  const gameDate = (dates.find((d) => d.iso && !d.weak) || dates.find((d) => d.iso))?.iso ?? null;

  const opp = readOpponent(doc, team, gameDate);
  return {
    team, teamName: team && TEAMS[team] ? `${TEAMS[team].city} ${TEAMS[team].nick}` : null,
    gameDate, opponent: opp.opponent, opponentEvidence: opp.evidence, dateEvidence: dates.slice(0, 4),
  };
}

/**
 * Opponent: the other team on a "vs." / "@" / "at" cell of the front pages.
 * Scored per cell, not per line, because front pages put a schedule sidebar on
 * the same visual row as the header and body text (Cleveland p.1:
 * "CAVS QUICK FACTS  12/12 vs. Warriors" - the own-team word and the
 * schedule row are different cells and must not add up).
 *   +3  the cell names both teams (the game header)
 *   +2  the cell carries tonight's date ("11/09/26 @ CHARLOTTE", "NOV 9 VS. SPURS")
 *   +1  in the first six lines
 * Ties go to the earlier cell.
 */
const TIME_AT = /(?:@|\bat)\s*(?=\d{1,2}(?::\d\d)?\s*(?:[ap]\.?\s?m\b|[ap]\b|o'clock))/gi;   // "AT 9:30 P.M.", "@ 7pm", "at 7:30 p"
function readOpponent(doc, team, gameDate) {
  const own = team && TEAMS[team] ? [TEAMS[team].nick, TEAMS[team].city, ...(TEAMS[team].alt || [])].map((w) => w.toLowerCase()) : [];
  let dateRe = null;
  const gameYear = gameDate ? +gameDate.slice(0, 4) : null;
  if (gameDate) {
    const [y, m, d] = gameDate.split("-").map(Number);
    const yy = String(y).slice(2);
    dateRe = new RegExp(`(?:^|[^\\d/])0?${m}/0?${d}(?:/(?:20)?${yy})?(?![\\d/])|\\b${MON3[m - 1]}[a-z]*\\.?\\s+0?${d}(?!\\d)`, "i");
  }
  const lines = doc.pages.slice(0, 2).flatMap((p) => p.lines);
  let best = { opponent: null, score: -1, evidence: null };
  const cellsOf = (line) => (line.cells?.length ? line.cells : [{ text: line.text }]);
  const ownIn = (lower) => own.some((w) => new RegExp(`(?:^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`).test(lower));
  lines.forEach((line, i) => {
    for (const cell of cellsOf(line)) {
      let t = cell.text;
      // 0.124 (11/19/26, the Knicks at Minnesota): the game header split over two lines, "NEW YORK KNICKS (8-6) at" and,
      // two lines down, "MINNESOTA TIMBERWOLVES (11-4)". A cell that names the own team and ends on the connector is
      // joined to the first cell below (three lines at most) that is a team's name and record and nothing else.
      if (/(?:\bvs\.?|@|\bat)\s*$/i.test(t) && ownIn(t.toLowerCase())) {
        const next = lines.slice(i + 1, i + 4).flatMap(cellsOf).map((c) => c.text.trim())
          .find((x) => { const tri = teamFromText(x); return !!tri && tri !== team && bareTeam(x, tri); });
        if (next) t = `${t.trim()} ${next}`;
      }
      // 0.124 (the same night, Minnesota's notes): "TIMBERWOLVES (11-4) VS.NEW YORK KNICKS (8-6)" has no space after
      // "VS.", so the header was skipped and "LAST GAME STARTERS: NOVEMBER 17 VS. PORTLAND" was read as tonight's game.
      // 0.235.1 (12/4/26, the diagnostic: Minnesota's 12/2 notes at the Clippers read as vs. LAL): "INTUIT DOME (LOS ANGELES,
      // CA) • WEDNESDAY, DECEMBER 2, 2026 AT 9:30 P.M. CT • … RADIO: …/WOLVES APP" is the venue line. Its "AT" is the
      // tip-off time's, the own-team word is the radio app's and the date is tonight's, so it outscored the game header and
      // the arena's city was read as the opponent. An "at" or "@" in front of a clock time joins no teams.
      t = t.replace(TIME_AT, " ");
      if (!/(\bvs\.\s*|\bvs\s|@|\bat\s)/i.test(t)) continue;
      // 0.72: "November 15, 2012: Knicks ride a 27-11 rally… over the Spurs at…" is an "on this date" line, not
      // tonight's game (the Knicks' 11/15/26 notes were read as vs. SAS and set aside as a conflict).
      if (gameYear && [...t.matchAll(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s*((?:19|20)\d\d)\b|\b\d{1,2}\/\d{1,2}\/((?:19|20)\d\d)\b/gi)].some((m) => +(m[1] || m[2]) !== gameYear)) continue;
      const parts = t.split(/\bvs\.\s*|\bvs\s|@|\bat\s/i);
      let tri = teamFromText(parts.slice(1).join(" ")) || teamFromCode(parts[1]); // "VS. HOU - 11/9/26"
      // "CLEVELAND CAVALIERS @ CHARLOTTE HORNETS" in Charlotte's own notes.
      if (!tri || tri === team) tri = teamFromText(parts[0]);
      if (!tri || tri === team) continue;
      const lower = t.toLowerCase();
      // Whole words only: "nets" is inside "Hornets" (Brooklyn read as playing Charlotte).
      const score = (ownIn(lower) ? 3 : 0) + (dateRe && dateRe.test(t) ? 2 : 0) + (i < 6 ? 1 : 0);
      if (score > best.score) best = { opponent: tri, score, evidence: t.slice(0, 80) };
    }
  });
  return best;
}

/** "MINNESOTA TIMBERWOLVES (11-4)", "LA Clippers", "Trail Blazers": a team's name, an optional record, and no other word. */
function bareTeam(text, tri) {
  const info = TEAMS[tri]; if (!info) return false;
  const known = new Set([info.city, info.nick, ...(info.alt || []), "LA", "Los Angeles"].join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const words = String(text).replace(/\(\d+-\d+\)\s*$/, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.length > 0 && words.length <= 4 && words.every((w) => known.has(w));
}

/** Year for a month from the season printed in the notes ("2026-27": Aug-Dec -> 2026, Jan-Jul -> 2027). */
function seasonYear(text, month) {
  const m = /\b(20\d\d)-(?:20)?(\d\d)\b/.exec(text);
  if (m && (+m[2] === (+m[1] + 1) % 100)) return month >= 8 ? +m[1] : +m[1] + 1;
  return null;
}

// A month name or its abbreviation only ("Nov", "Sept"): not any word starting "mar"/"jun" ("Marcus").
function monthIndex(s) {
  const t = String(s).toLowerCase();
  const i = MONTHS.indexOf(t);
  if (i >= 0) return i;
  if (t === "sept") return 8;
  return MON3.indexOf(t);
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * 0.158.0: whose notes a file is, by the players it names. A team's own notes name nearly all of its roster and a
 * handful of the opponent's; the other team's file is the reverse.
 *   doc: readPdf's { pages: [{ lines: [{ text }] }] }; own, opp: each roster's full names
 * -> { own, opp, wrong }: how many of each roster are named at least once; wrong when the opponent's file was served.
 */
export function whoseNotes(doc, own, opp) {
  const plain = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ");
  const text = ` ${plain((doc?.pages || []).flatMap((p) => p.lines.map((l) => l.text)).join(" "))} `;
  const named = (names) => new Set(names.map((n) => plain(n).replace(/ (?:jr|sr|ii|iii|iv)$/, "").trim()).filter((n) => n.includes(" ") && text.includes(` ${n} `))).size;
  const a = named(own), b = named(opp);
  return { own: a, opp: b, wrong: b >= 8 && a * 3 <= b };
}
