/**
 * What reaches tonight's ranked list, table by table (0.208.0).
 *
 * The user, 12/1: "the point of this command center was gather all the data and display the vital information"; the
 * handoff's open item: every data table either feeds tonight's ranked list or is listed as not doing so, so nothing
 * gets built and stays hidden.
 *
 * One entry for every <table id> on every page (tests/run.js checks that none is missing, so a new table has to say
 * which it is). An entry either names the line keys that carry its rows into the list (`feeds`: the key's first part,
 * which for a line built without its own key is its kind; `text`, when a key is shared with other tables, narrows the
 * count to this table's lines), or says why it doesn't (`why`). `when`: a table that feeds only at times (the Cup, a
 * round number). `gap: true`: built and not on the list, though it may belong there (the user's call).
 *
 *   coverage(stream) -> [{ page, id, title, feeds, why, when, gap, lines, best, top }]
 *   stream: briefing.json's stream (tonight's lines, last night's and the league finds, ranked)
 */
const STANDINGS = (page) => [
  { page, id: "all", title: "All teams (team situations)", feeds: ["unusual", "team", "close", "norun", "window", "scarce"] },
  { page, id: "stab", title: "Standings & magic numbers", feeds: ["clinch", "elim"], when: "when a team nears clinching or elimination (late in the season)" },
  { page, id: "rtab", title: "Rest & back-to-backs", why: "rest lines stay in each game's card (kind rest, kept out of the ranked list by design, 0.126)" },
  { page, id: "rtab2", title: "Rest & back-to-backs (second table)", why: "as above" },
];
export const COVERAGE = [
  // Storylines (trends.html)
  { page: "trends", id: "streaks", title: "Active player streaks", feeds: ["streak"] },
  { page: "trends", id: "vtab", title: "Against one team, with him playing", feeds: ["matchup"], text: /with him playing/ },
  { page: "trends", id: "sptab", title: "Splits: quarters, halves, clutch time, situations", feeds: ["split", "sit", "stretchodd"] },
  { page: "trends", id: "cptab", title: "Checkpoints: before and since a date", feeds: ["checkpoint"] },
  { page: "trends", id: "sttab", title: "Straight starts", feeds: ["starts"], when: "when his next start is a round number" },
  { page: "trends", id: "abtab", title: "Absences", feeds: ["absence", "sinceback", "return"] },
  { page: "trends", id: "cotab", title: "More trackers", feeds: ["zero", "zeroseason", "usage", "winloss", "q4bench", "teamlead", "since", "trio3", "trioP", "markrec", "minrun", "astto"] },
  { page: "trends", id: "ustab", title: "Usage rate", feeds: ["usage"] },
  { page: "trends", id: "ftab", title: "Hot and cold", feeds: ["form"] },
  { page: "trends", id: "htab", title: "Shifts: slumps and hot stretches", feeds: ["shift"] },
  { page: "trends", id: "citytab", title: "Games in a different city each time", why: "off the page and the menu on the user's word (12/1: \"I don't think this matters anymore\"); the data is still built" },
  { page: "trends", id: "teams", title: "Team streaks", feeds: ["team"], text: /straight|in a row/ },
  // Defenses
  { page: "defenses", id: "all", title: "Teams vs the top and bottom groups", feeds: ["matchup"], text: /top 5|bottom 5|top-5|bottom-5|5 worst|5 best/ },
  { page: "defenses", id: "ptab", title: "Players vs the top and bottom groups", feeds: ["matchup"], text: /top 5|bottom 5|top-5|bottom-5|5 worst|5 best/ },
  { page: "defenses", id: "ttab", title: "30-point games allowed", feeds: ["rev"], text: /point scorer/, when: "NBA Live's first-allowed card covers the live side" },
  { page: "defenses", id: "tgames", title: "Every 40-point game", feeds: ["find"], text: /40-point/, why: "a log of games; the counts reach the list through the finder" },
  { page: "defenses", id: "htab", title: "Career highs allowed", feeds: ["team"], text: /career-high scoring games/, when: "for the team that has allowed the most (3+), on its nights" },
  { page: "defenses", id: "hgames", title: "Every career high this season", feeds: ["highs"], when: "for a player who has raised his career high twice or more, on his nights" },
  { page: "defenses", id: "tytab", title: "Scoring types: teams", feeds: ["matchup"], text: /paint|fast-break|fast break|second-chance|second chance|off turnovers/i },
  { page: "defenses", id: "typl", title: "Scoring types: the league's leaders", feeds: ["matchup"], text: /paint|fast-break|fast break|second-chance|second chance|off turnovers/i },
  // Leaders
  { page: "leaders", id: "cats", title: "Most categories led", feeds: ["teamlead"] },
  { page: "leaders", id: "grid", title: "Team leaders, season totals", feeds: ["lead"] },
  { page: "leaders", id: "games", title: "Led his team, game by game", feeds: ["lead"] },
  { page: "leaders", id: "club", title: "50-40-90 watch", feeds: ["club"] },
  { page: "leaders", id: "shoot", title: "Shooting lines", feeds: ["shooting"] },
  // Lineups
  { page: "lineups", id: "t", title: "Lineups (two to five together)", feeds: ["unit", "onoff"] },   // 0.208.18-19: on/off and five-man units
  { page: "lineups", id: "h", title: "Hustle stats", feeds: ["hustle"], when: "when a leader is far ahead (1.25 times the next) and plays tonight" },   // 0.208.19
  // Players (with and without)
  { page: "players", id: "pt", title: "Two players: together and apart", why: "worked out in the browser for the two players picked; nothing to rank until a pair is chosen" },
  { page: "players", id: "pg", title: "Two players: game by game", why: "as above" },
  { page: "players", id: "t", title: "A team with and without a player", feeds: ["since"] },
  // Clutch
  { page: "clutch", id: "teams", title: "Clutch: teams", feeds: ["unusual", "close"], text: /clutch|within 3|within 5|3 or fewer|5 or fewer|final two minutes|close/i },
  { page: "clutch", id: "players", title: "Clutch and 4th quarters: players", feeds: ["fourth", "stretchodd", "split"], text: /4th|fourth|clutch/i },
  // National TV
  { page: "national", id: "players", title: "Players: national TV vs League Pass", why: "a player's national-TV split stays in his game's card (0.206.0)" },
  { page: "national", id: "teams", title: "Teams: record on national TV", feeds: ["tv", "net"] },
  // Records
  { page: "records", id: "items", title: "Marks within reach", feeds: ["record", "milestone"] },
  { page: "records", id: "board", title: "All-time lists, now", feeds: ["record", "milestone"], text: /all-time|NBA history/ },
  { page: "records", id: "fboard", title: "Franchise history, now", feeds: ["record", "milestone"], text: /franchise|team history/i },
  { page: "records", id: "fgame", title: "Franchise single-game records", why: "a single-game record is a live matter: NBA Live's bridge cards" },
  { page: "records", id: "pace", title: "Franchise season records, on pace", feeds: ["recpace"], when: "until March 1 only a big name (0.9+) or a pace 10%+ past the mark; then every record on pace (0.208.5, the user's call); the rest stay in each game's card" },
  { page: "records", id: "ctx", title: "This season vs his career", gap: true, why: "its lines go to each game's card only (kind context); prep's season-vs-career lines cover part of it (season, own, already)" },
  { page: "records", id: "stt", title: "Season totals vs his best season", feeds: ["seasontotal"] },
  { page: "records", id: "titles", title: "Stat title races, in history", feeds: ["title"], when: "until March 1 only on a night two races' leaders (or a leader and his runner-up) meet; then every leader on his nights (0.208.2, the user's call)" },
  { page: "records", id: "pbpt", title: "Best quarters and halves, this season", feeds: ["qmark", "pmark"], when: "the morning after a quarter or half among the season's 3 best" },   // 0.208.19: a player's too (pmark)
  { page: "records", id: "leadt", title: "Leads lost and comebacks (15+)", feeds: ["led10", "late15", "blown10", "back10"] },
  { page: "records", id: "cupst", title: "NBA Cup all-time standings", feeds: ["cup"], when: "on Cup nights" },
  { page: "records", id: "cvtab", title: "Cup games vs the rest of the season: players", feeds: ["cup"], when: "on Cup nights" },
  { page: "records", id: "cvteams", title: "Cup games vs the rest of the season: teams", feeds: ["cup"], when: "on Cup nights" },
  { page: "records", id: "book-t", title: "Record book", why: "all-time single-game records: a live matter (NBA Live's record cards)" },
  // Team situations, Standings, Tonight's matchups (one page template)
  ...STANDINGS("situations"), ...STANDINGS("standings"), ...STANDINGS("matchups"),
  // Awards
  { page: "awards", id: "tbl", title: "Award eligibility", feeds: ["elig"] },
];

const prefix = (key) => String(key || "").split("|")[0];

export function coverage(stream = [], list = COVERAGE) {
  return list.map((c) => {
    const mine = c.feeds ? stream.map((l, i) => ({ l, i })).filter(({ l }) => c.feeds.includes(prefix(l.key)) && (!c.text || c.text.test(l.text || ""))) : [];
    const best = mine.length ? mine[0].i + 1 : null;
    return { page: c.page, id: c.id, title: c.title, feeds: c.feeds || null, why: c.why || null, when: c.when || null, gap: !!c.gap, lines: mine.length, best,
      top: mine.slice(0, 2).map(({ l, i }) => ({ at: i + 1, text: l.text })) };
  });
}
