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
  // 0.331.0: the table is new; its line is 0.216.0's (tonight.js ironLines)
  { page: "trends", id: "gwtab", title: "Longest waits for 11 straight games", feeds: ["gpwait"], when: "the night a name two years or more from his last run of 11 can play his 11th straight, and the morning after" },   // 0.370.85
  { page: "trends", id: "gptab", title: "Consecutive games played", feeds: ["streak"], text: /straight games played|played [\d,]+ straight games/, when: "when a player among the ten longest runs (82 games or more) is listed questionable, doubtful or out tonight" },
  { page: "trends", id: "abtab", title: "Absences", feeds: ["absence", "sinceback", "return"] },
  { page: "trends", id: "cotab", title: "More trackers", feeds: ["zero", "zeroseason", "qzero", "usage", "winloss", "q4bench", "teamlead", "since", "trio3", "trioP", "markrec", "minrun", "astto"] },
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
  // 0.292.0: each shot to tie or take the lead late, on the Clutch page (it was the Index's t-swing table)
  { page: "clutch", id: "swTab", title: "Shots to tie or take the lead, shot by shot", feeds: ["fourth"], text: /to tie or take the lead/ },
  // National TV
  { page: "national", id: "players", title: "Players: national TV vs League Pass", why: "a player's national-TV split stays in his game's card (0.206.0)" },
  { page: "national", id: "teams", title: "Teams: record on national TV", feeds: ["tv", "net"] },
  // 0.316.0: the Home / road page. Its lines are the `sit` detector's home / road cuts (a player's one line tonight comes from them)
  { page: "homeroad", id: "lines", title: "Home / road: what stands out", feeds: ["sit"] },
  { page: "stretches", id: "stt", title: "Stretches: any run of games against history", why: "a lookup: the stretches rare enough to tell are the home page's stretch lines (0.355.0)" },
  { page: "homeroad", id: "players", title: "Every player: home and road", why: "the whole table is a lookup; the gaps that pass a bar are the lines above it (0.316.0)" },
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
  // 0.343.0: Scoring highs by season (moved from Game Flow): this season's best quarters and halves already reach the list
  // through the table above; past seasons are history, read on the page
  { page: "records", id: "hq", title: "Scoring highs by season: top 20 quarters", feeds: ["qmark", "pmark"], when: "this season's, through the table above; earlier seasons are history" },
  { page: "records", id: "hh", title: "Scoring highs by season: top 20 halves", feeds: ["qmark", "pmark"], when: "this season's, through the table above; earlier seasons are history" },
  { page: "records", id: "hot", title: "Scoring highs by season: overtime periods", why: "an overtime period's points are not a line of their own (five minutes against a quarter's twelve); the table is for looking up" },
  { page: "records", id: "leadt", title: "Leads lost and comebacks (15+)", feeds: ["led10", "late15", "blown10", "back10"] },
  { page: "records", id: "cupp", title: "NBA Cup single-game records by round: players", feeds: [], why: "a reference table; the bridge checks the Cup's single-game book live" },
  { page: "records", id: "cupt", title: "NBA Cup single-game records by round: teams", feeds: [], why: "a reference table" },
  { page: "records", id: "cuptot", title: "NBA Cup totals, all-time", feeds: [], why: "the career totals' marks within reach are Cup lines (kind cup)" },
  { page: "records", id: "cupst", title: "NBA Cup standings, all-time or by season", feeds: ["cup"], when: "on Cup nights" },
  { page: "records", id: "catab", title: "After the Championship: the finalists before and after the title game", feeds: ["cupafter"], when: "when a finalist of this season's Cup plays, through his tenth game after the title game" },
  // 0.255.0: the Cup lines are keyed cupform (0.250.0), not cup (the Cup records' chases): today's two showed as 0
  { page: "records", id: "cvtab", title: "Cup games vs the rest of the season: players", feeds: ["cupform"], when: "on Cup nights" },
  { page: "records", id: "cvteams", title: "Cup games vs the rest of the season: teams", feeds: ["cupform"], when: "on Cup nights" },
  { page: "records", id: "book-t", title: "Record book", why: "all-time single-game records: a live matter (NBA Live's record cards)" },
  // Game 7s (0.276.0): the NBA's 2026 Game 7 Guide plus 2026. Nothing is built from them yet: there is no Game 7 before the 2027 playoffs.
  // The Finals (0.284.0): the NBA's 2026 Finals Guide, "Finals history", plus the 2026 Finals. Nothing is built from them yet: there is no Finals game before June 2027.
  { page: "records", id: "fnchg", title: "Finals: what the last Finals changed", why: "a look back at the last Finals; no line is built from it" },
  { page: "records", id: "fnres", title: "Finals year by year", why: "history: champions, coaches and Finals MVPs; the other Finals tables are counted from it" },
  { page: "records", id: "fnhigh", title: "Finals single-game bests: all players, rookies, first Finals game", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "fncar", title: "Finals career leaders", gap: true, why: "no Finals game until June 2027; on the day of one a career mark within reach could be a line (the user's call)" },
  { page: "records", id: "fnteam", title: "Teams in the Finals", gap: true, why: "no Finals game until June 2027; on the day of one a team's Finals record could be a line (the user's call)" },
  { page: "records", id: "fncoach", title: "Coaches in the Finals", gap: true, why: "no Finals game until June 2027; on the day of one a coach's Finals record could be a line (the user's call)" },
  // The playoffs (0.305.0): the NBA's 2026 Playoff Guide, "Playoff history" (pp. 37-49), plus the 2026 playoffs. History until April 2027.
  { page: "records", id: "pochg", title: "Playoffs: what the last playoffs changed", why: "a look back at the last playoffs; no line is built from it" },
  { page: "records", id: "pohigh", title: "Playoff single-game bests: all players, rookies, first playoff game", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "pocar", title: "Playoff career leaders", gap: true, why: "no playoff game until April 2027; on the day of one a career mark within reach could be a line (the user's call)" },
  { page: "records", id: "poteam", title: "Teams in the playoffs", gap: true, why: "no playoff game until April 2027; on the day of one a team's playoff record could be a line (the user's call)" },
  { page: "records", id: "pocoach", title: "Coaches in the playoffs", gap: true, why: "no playoff game until April 2027; on the day of one a coach's playoff record could be a line (the user's call)" },
  // The Playoff Guide's facts and figures (0.306.0): pp. 107-168 checked and brought through 2026. History; nothing is built from them.
  { page: "records", id: "pofchg", title: "Playoff facts and figures: what the last playoffs changed", why: "a look back at the last playoffs; no line is built from it" },
  { page: "records", id: "poftab", title: "Playoff facts and figures (appearances, seeds, upsets, scenarios, comebacks, Game 7s, players' bests)", why: "history; the series scenarios and seed records could feed a line during the playoffs (no playoff game until April 2027)" },
  // The Finals Guide's facts and figures (0.302.0): pp. 51-72 checked and brought through 2026. History; nothing is built from them.
  { page: "records", id: "fnfchg", title: "Finals facts and figures: what the last Finals changed", why: "a look back at the last Finals; no line is built from it" },
  { page: "records", id: "fnftab", title: "Finals facts and figures (52 tables: titles, seeds, scenarios, comebacks, Game 7s, players, coaches, MVPs)", why: "history; the series scenarios could feed a line during a Finals (no Finals game until June 2027)" },
  { page: "records", id: "pichg", title: "Play-In: what the last Play-In changed", why: "a look back at the last Play-In; no line is built from it" },
  { page: "records", id: "piyr", title: "Play-In year by year", why: "reference: the games, standings and seeds the other Play-In tables are counted from" },
  { page: "records", id: "piteam", title: "Teams in the Play-In", gap: true, why: "no play-in game until April 2027; on the day of one a team's Play-In record could be a line (the user's call)" },
  { page: "records", id: "piseed", title: "Play-In records by seed", gap: true, why: "no play-in game until April 2027; on the day of one what a seed has done could be a line (the user's call)" },
  { page: "records", id: "pitype", title: "Play-In home records by game", gap: true, why: "no play-in game until April 2027; on the day of one the home team's record in that kind of game could be a line (the user's call)" },
  { page: "records", id: "pihigh", title: "Play-In single-game highs: players", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "pithigh", title: "Play-In single-game highs: teams", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "picar", title: "Play-In career leaders", gap: true, why: "no play-in game until April 2027; on the day of one a career mark within reach could be a line (the user's call)" },
  { page: "records", id: "g7chg", title: "Game 7s: what the last playoffs changed", why: "a look back at the last postseason; no line is built from it" },
  { page: "records", id: "g7team", title: "Team records in Game 7", gap: true, why: "no Game 7 until the 2027 playoffs; on the day of one a team's record could be a line (the user's call)" },
  { page: "records", id: "g7app", title: "Most Game 7s played, coached and won", gap: true, why: "no Game 7 until the 2027 playoffs; on the day of one a player or coach reaching a list could be a line (the user's call)" },
  { page: "records", id: "g7high", title: "Game 7 single-game highs: players", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "g7thigh", title: "Game 7 single-game highs: teams", why: "all-time single-game highs: a live matter, like the record book" },
  { page: "records", id: "g7car", title: "Game 7 career leaders", gap: true, why: "no Game 7 until the 2027 playoffs; on the day of one a career mark within reach could be a line (the user's call)" },
  { page: "records", id: "g7pl", title: "Every player's Game 7s, from the box scores", gap: true, why: "no Game 7 until the 2027 playoffs; what a player has done in Game 7s could go on his game's card that day (the user's call)" },
  { page: "records", id: "g7game", title: "Every Game 7", why: "reference: the list of games the other Game 7 tables are counted from" },
  // Team situations, Standings, Tonight's matchups (one page template)
  ...STANDINGS("situations"), ...STANDINGS("standings"), ...STANDINGS("matchups"),
  // Awards
  { page: "awards", id: "tbl", title: "Award eligibility", feeds: ["elig"] },
  // 0.255.0 (the user, 12/5, "Start with 1"): the Game Flow page draws its sections in the browser, so the <table id> check
  // never saw them (it is how "the Hawks' 8th win after trailing by double digits" sat on the page and nowhere else). One
  // entry per section file (docs/gameflow/sec-*.js; tests/run.js checks).
  { page: "gameflow", id: "assists", title: "Assist network", feeds: ["duo"] },
  { page: "gameflow", id: "cup", title: "The NBA Cup against the rest of the season", feeds: ["cupform"], when: "on Cup nights" },
  { page: "gameflow", id: "highs", title: "Scoring highs (quarters and halves)", feeds: ["qmark", "pmark"] },
  { page: "gameflow", id: "hothand", title: "Hot hand", feeds: ["form"] },
  { page: "gameflow", id: "lead", title: "Leads: held, lost, wire to wire", feeds: ["flow10", "wire", "led10", "late15", "blown10", "back10"] },
  { page: "gameflow", id: "outliers", title: "Outliers, the assist leaderboard and records boards", why: "drawn in the browser for the team and games picked; the box-score outliers reach the list as the Trends outliers and the night's feats" },
  { page: "gameflow", id: "pairs", title: "With and without a teammate", why: "worked out in the browser for the pair picked (as Players: two players); a team's record without a player is Players' table t" },
  { page: "gameflow", id: "profile", title: "3PT range and shot charts", feeds: ["matchup"], text: /within 5 feet|threes a game|corner threes/ },
  { page: "gameflow", id: "rest", title: "Rest and back-to-backs", why: "rest lines stay in each game's card (kind rest, kept out of the ranked list by design, 0.126)" },
  { page: "gameflow", id: "rotation", title: "Season rotation heatmap", feeds: ["closer"], when: "when a coach changes who closes close games (NBA Live's HASN'T CHECKED IN reads the same rotations)" },
  { page: "gameflow", id: "topdef", title: "Against the top defenses", feeds: ["matchup"], text: /defenses|defensive rating/ },
  // The player page: one player's view of lines and tables listed on their own pages (section ids in docs/player.html).
  ...["tonight", "notes", "milestones", "streaks", "vs", "awards", "named"].map((id) => ({ page: "player", id, title: `Player page: ${id}`, why: "one player's view of lines and tables listed under their own pages" })),
];

/**
 * 0.255.0 (the user, 12/5, "Start with 1"; the system audit found 89 of the code's 134 line families claimed by no table):
 * every line family the code writes either feeds a table above or is here, with the table that shows its numbers (`home`)
 * or why no table does (`why`; `gap: true` where one may belong — the user's call). tests/run.js checks that a new family
 * can't be added without saying which.
 */
const NOTES = "from the team's game notes and the box scores; no table shows it (the notes are on the game cards)";
const ONEOFF = "a one-night feat, said once; the night's feats are on the Records page's lists";
export const LINE_HOMES = {
  // 0.370.43: Christmas Day lines (src/records/christmas.js), from the NBA's Christmas guide; no page of their own yet
  xmas: { why: "Christmas Day only: the guide's lists are in docs/data/christmas.json; a page for them has not been asked for" },
  // the box scores, against his own seasons (Records: This season vs his career)
  season: { home: "records#ctx" }, own: { home: "records#ctx" }, start: { home: "records#ctx" }, already: { home: "records#ctx" }, mvp: { home: "records#ctx" }, tie: { home: "records#ctx" },
  pace: { home: "records#stt" }, seasonpace: { home: "records#pace" },
  // streaks and runs
  pstreak: { home: "trends#streaks" }, combo: { home: "trends#streaks" }, madeRun: { home: "trends#streaks" }, madeRunNext: { home: "trends#streaks" }, ownrun: { home: "trends#streaks" },
  scoreless: { home: "trends#streaks" }, shots: { home: "trends#streaks" }, open: { home: "trends#streaks" }, nbroken: { home: "trends#streaks" }, broken: { home: "trends#streaks" }, winrun: { home: "trends#streaks" },
  teamrun: { home: "trends#teams" }, venue: { home: "trends#teams" }, tbroken: { home: "trends#teams" }, iron: { home: "trends#cotab" },
  slump: { home: "trends#htab" }, run: { why: "a player's numbers over his team's current streak; no table", gap: true },
  // against one opponent
  vsopp: { home: "trends#vtab" }, rep30: { home: "trends#vtab" }, sameopp: { home: "defenses#hgames" }, beaten: { home: "situations#all" }, defense: { home: "defenses#all" },
  defpos: { why: "opponents' scoring by position against a team; no table", gap: true },
  allowed: { why: "career highs in points a team has given up (0.264.0); the counts are in highs.json, no table yet", gap: true },
  // records and history
  career: { home: "records#items" }, careernext: { home: "records#items" }, mile76: { home: "records#board" }, mile76next: { home: "records#items" }, month30: { home: "records#items" },
  teambox: { home: "records#fgame" }, teamgame: { home: "records#fgame" }, league: { home: "records#book-t" },
  agecut: { why: ONEOFF }, age: { why: ONEOFF }, agecombo: { why: ONEOFF }, firstn: { why: ONEOFF }, firstsince: { why: ONEOFF }, mates: { why: ONEOFF }, teenpts: { why: ONEOFF }, teencount: { why: ONEOFF }, teenpair: { why: ONEOFF }, stretch: { why: ONEOFF },
  trio: { why: ONEOFF }, pair: { why: ONEOFF }, night: { why: ONEOFF }, prefix: { why: ONEOFF }, seasoncombo: { why: ONEOFF }, outcome: { why: ONEOFF }, unique: { why: ONEOFF }, bench: { why: ONEOFF },
  teammark: { why: "last night's team marks (the most or fewest this season, the team's own or any team's); NBA Live has them live (bridge v65)" },
  lasttime: { why: "the last time something happened, from the history files; no table", gap: true },
  combocount: { why: "the finder's league-wide counts (find.html builds its tables in the browser)" }, count: { why: "as above" }, board: { why: "as above" },
  // teams over a season
  era: { why: "a team's record over a stretch of seasons; no table", gap: true }, luck: { home: "situations#all" }, paradox: { why: "a team's record in a player's big games; no table", gap: true },
  turn: { home: "situations#all" }, reverse: { home: "situations#all" }, teamnight: { why: ONEOFF }, odd: { why: ONEOFF },
  month: { why: "a team's or player's month so far; no table", gap: true }, monthp: { why: "as above", gap: true }, month76: { why: "a month's average against every month since 1973-74; no table", gap: true },
  monthrec: { why: "a team's best or worst month on file; no table", gap: true }, qtr: { why: "a team's quarter-by-quarter totals this season; Game Flow shows them game by game, no season table", gap: true },
  depth: { why: "players in double figures, from the box scores; no table", gap: true },
  // players' roles
  role: { why: "as a starter and off the bench; no table", gap: true }, lineup: { home: "lineups#t" }, trade: { why: "since a trade; no table" }, rookie: { why: "the rookie class's leaders; no table", gap: true },
  bro: { why: "brothers' numbers side by side; no table" }, swing: { home: "clutch#swTab" }, check: { why: NOTES }, of: { why: NOTES }, seed: { why: "the play-in and playoff seeding picture, late in the season" },
  fullfive: { why: "a lineup that played a whole half; tonight's games only" }, fullgame: { why: "as above" }, fullhalf: { why: "as above" },
  // 0.250.0–0.251.0 lines whose sections feed through Game Flow above
};

const prefix = (key) => String(key || "").split("|")[0];

export function coverage(stream = [], list = COVERAGE) {
  return list.map((c) => {
    const mine = c.feeds ? stream.map((l, i) => ({ l, i })).filter(({ l }) => c.feeds.includes(prefix(l.key)) && (!c.text || c.text.test(l.text || ""))) : [];
    const best = mine.length ? mine[0].i + 1 : null;
    return { page: c.page, id: c.id, title: c.title, feeds: c.feeds || null, why: c.why || null, when: c.when || null, gap: !!c.gap, lines: mine.length, best,
      top: mine.slice(0, 2).map(({ l, i }) => ({ at: i + 1, text: l.text })) };
  });
}
