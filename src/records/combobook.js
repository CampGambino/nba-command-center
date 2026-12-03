/**
 * NBA Live's own "only player(s) ever" lines, checked against the box scores (0.224.0).
 *
 * The user, 12/2, of NBA Live's "🏛️ HISTORIC LINE … previously only Amar'e Stoudemire (2008)" for 45 points, 9 rebounds, 6
 * assists, 5 steals and a block, with a Basketball Reference search showing four others: "why was amare noted as only";
 * 12/3: "Makes sense to correct Wikipedia if we have more accurate data". That card is NBA Live's own: a list of lines
 * copied from Wikipedia (src/data/live-combos.json is the list as of nba-live_14.html), each with the holders Wikipedia
 * names. 38 of the 121 have someone else in the box scores since 1973-74.
 *
 * This names them. For each line: every game since 1973-74 that meets it (tools/combo-holders.mjs →
 * src/data/combo-holders-2025-26.json, and this season's games before today), less the players the list already names.
 * The bridge adds them to NBA Live's holder text (docs/data/combobook.json; bridge v54). Nothing is taken away: a holder
 * Wikipedia names from before 1973-74, or from a game whose steals and blocks we don't have, stays.
 *
 *   comboSig(req)                    -> "pts45-reb9-ast6-stl5-blk1"
 *   comboMeets(req, line)            -> does a line ({ pts, reb, ast, stl, blk, fg3m }) meet it
 *   comboAlso(wiki, hits)            -> { also: [[name, "2025"]], more, players }   (hits: [[name, date]])
 *   comboBook({ list, past, rows })  -> { lines: { sig: { also, more } } }
 */
export const COMBO = { show: 4 };   // names added to a card; the rest are counted ("2 more since 1973-74"). Mine.
export const COMBO_KEYS = ["pts", "reb", "ast", "stl", "blk", "tpm"];
const OURS = { tpm: "fg3m" };
export const comboSig = (req) => COMBO_KEYS.filter((k) => req[k] != null).map((k) => `${k}${req[k]}`).join("-");
export const comboKnown = (req) => Object.keys(req).every((k) => COMBO_KEYS.includes(k));
/** A stat that is not on file (null) can't meet a line. */
export const comboMeets = (req, l) => Object.keys(req).every((k) => { const v = l[OURS[k] || k]; return v != null && v >= req[k]; });
const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const last = (n) => plain(n).replace(/ (jr\.?|sr\.?|ii|iii|iv)$/, "").split(" ").at(-1);
/** Is this game's player one the list names? His full name, or his last name beside the game's year ("Fat Lever (1990)" for Lafayette Lever). */
function named(wiki, name, date) {
  const w = plain(wiki), ln = last(name), y = String(date).slice(0, 4);
  if (w.includes(plain(name))) return true;
  return w.split(" / ").some((seg) => (` ${seg} `).includes(` ${ln} `) && seg.includes(y));
}
export function comboAlso(wiki, hits) {
  const by = new Map();
  for (const [name, d] of [...hits].sort((a, b) => String(a[1]).localeCompare(String(b[1])))) {
    if (named(wiki, name, d)) continue;
    const k = plain(name), e = by.get(k) || { name, years: [], lastD: d }, y = String(d).slice(0, 4);
    if (plain(name) === name.toLowerCase()) e.name = name;   // ESPN's spelling, without accents: NBA Live looks for the name as its box score has it
    if (!e.years.includes(y)) e.years.push(y);
    e.lastD = d; by.set(k, e);
  }
  const all = [...by.values()].sort((a, b) => String(b.lastD).localeCompare(String(a.lastD)));
  return { also: all.slice(0, COMBO.show).map((e) => [e.name, e.years.join(", ")]), more: Math.max(0, all.length - COMBO.show), players: all.length };
}
/** list: live-combos.json's lines; past: { sig: [[name, date]] } (the archive); rows: this season's lines ({ name, d, pts, … }). */
export function comboBook({ list, past = {}, rows = [] }) {
  const lines = {};
  for (const [req, wiki] of list || []) {
    if (!comboKnown(req)) continue;
    const sig = comboSig(req), hits = [...(past[sig] || []), ...rows.filter((r) => comboMeets(req, r)).map((r) => [r.name, r.d])];
    const a = comboAlso(wiki, hits);
    if (a.players) lines[sig] = { also: a.also, ...(a.more ? { more: a.more } : {}) };
  }
  return { lines };
}
