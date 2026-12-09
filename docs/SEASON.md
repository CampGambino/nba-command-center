# Season rollover checklist

The Command Center is set up for one season at a time: `SEASON` in `src/season.js` (now `2026-27`). From **August 1** the calendar is in the next season, and two things say so until the rollover is done:

- every build adds a "season:" warning to the page and the build log;
- the check "the calendar is still in 2026-27" fails on every test run, so no code change can publish until this list is done.

The new guides come out in the fall, so do the steps in order as each source appears. Change `SEASON` last: with it changed and a file missing, the build fails loudly instead of reading last season's.

## 1. Key dates (from the league's announced calendar)

- [ ] **Trade deadline:** add the new season to `DEADLINE` in `src/anticipate/seasonlong.js` (`"2027-28": "YYYY-MM-DD"`).
- [ ] **NBA Cup final:** add its date to `CUP_TITLE_DATES` in `src/situations/results.js`. Cup title games count in no regular-season record; this is the only list, since `scripts/tonight.js` reads it too.

The build warns when either is missing for the season in `SEASON`.

## 2. Reference files (from the new guides), one per row

Each is rebuilt from the new season's source with its tool, then saved under the new season's name (`…-2027-28.json`). Keep last season's file until the new one has passed its checks.

| File (`src/data/…-SEASON.json`) | Source | Tool |
|---|---|---|
| `nba-record-book`, `nba-single-game-bests` | NBA Guide (record book, single-game lists) | `python3 tools/record-book-lines.py <guide.pdf> > lines.txt` (the record book's pages by word position, column by column), then `python3 tools/parse-record-book.py lines.txt > src/data/nba-record-book-<season>.json` and copy it to `docs/ref/nba-record-book.json`; `tools/parse-single-game-bests.py`, `tools/record-book-md.py`. Check the page numbers at the top of `record-book-lines.py` (198-268 in 2026-27). The tests want every list's values in order and the "by series type" lists equal to the two postseason guides' but for the newest postseason (`src/data/nba-series-type-notes.json` lists every other difference; a new one fails the test until it is looked at and written there) |
| `nba-guide-reference`, `nba-history`, `nba-coaches`, `nba-postseason-careers`, `nba-career-scorers` | NBA Guide | `parse-guide-reference.py`, `parse-history.py` / `parse-yearly-leaders.py`, `parse-coaches.py`, `parse-postseason-careers.py`, `parse-career-scorers.py` |
| `nba-career-seasons` | career lines through last season | `build-career-seasons.py` |
| `tipoff-guide`, `national-tv` | Tip-Off Guide (incl. the national TV schedule) | `parse-tipoff-guide.py`, `parse-national-tv.py` |
| `nba-cup` | NBA Cup media guide | `parse-cup-guide.py` |
| `nba-franchise-careers`, `nba-franchise-seasons`, `nba-franchise-streaks`, `nba-franchise-single-game`, `team-game-records`, `nba-series-history`, `series-bests`, `last-time`, `guide-games` | the 30 team media guides | `build-franchise-careers.py`, `build-franchise-seasons.py`, `parse-franchise-streaks.py`, `parse-series-bests.py`, `parse-last-time.py`, `guide_games.py`; team marks: `sweep-team-marks.mjs` then `mark-sources.mjs` |
| `nba-team-seasons` | every franchise's season records | `build-team-seasons.py`, `fetch-older-results.mjs` |
| `player-feat-runs` (`.json.gz`) | box scores through last season | `node tools/build-feat-runs.mjs --through 2026-27 --out src/data/player-feat-runs-2027-28.json.gz` |
| `knicks-team-seasons` | the Knicks' team stats (the brothers angle) | `parse-knicks-team-stats.py` |
| `big-quarters.json` (one file, not named by season: its `through` must be the season before `SEASON`, and a test fails until it is) | every regular-season quarter of 20+ points since 1996-97, from NBA.com's play-by-play; last season's games are added by fetching them whole | `NODE_USE_ENV_PROXY=1 node tools/quarters/fetch-pbp.mjs --from 2026 --to 2026 --out <pbp>` (from a session; NBA.com doesn't answer GitHub), `node tools/quarters/build-quarters.mjs --in <pbp> --season 2026-27 --out <data/quarters on the PC>`, then `node tools/quarters/quarter-counts.mjs --in <data/quarters> --through 2026-27 --out src/data/big-quarters.json`. Without it the 20+ and 25+ quarter lists lose last season, since the Game Flow files hold only the current one |

`career-leaders-<date>.json` is dated, not seasonal: replace it when a new list is sent.

### Postseason guides (spring, not fall)

The NBA posts a guide before each postseason event. Each is read once, and the postseason that follows is added from ESPN's box scores, so the lists are current until the next guide comes out. The next guide is then the check: its lists should equal ours.

| File | Source | Tool |
|---|---|---|
| `nba-series-type-guides-<year>.json` | the records "by series type" as the Finals guide and the Playoff guide print them (through the postseason before) | `python3 tools/postseason/parse-series-type.py <Finals guide.pdf> <Playoff guide.pdf> > src/data/nba-series-type-guides-<year>.json` (page numbers are in the tool's `SETS`; stops on any line it can't read and if the two guides' Finals lists differ). `nba-series-type-notes.json` is kept by hand: what the newest postseason changed and every other difference from the NBA Guide's record book, each with its reason |
| `nba-game7-guide-<year>.json` | the NBA's Game 7 Guide (through the playoffs before it) | `python3 tools/postseason/parse-game7.py <pdf> src/data/nba-game7-guide-<year>.json` (stops on any line it can't read; lists the guide's own slips) |
| `nba-game7.json` | the guide plus that year's Game 7s | `node tools/postseason/pull-espn.mjs <dir> --dates <the guide's Game 7 dates>`, `node tools/postseason/pull-espn.mjs <dir> --from <play-in> --to <Finals>`, then `node tools/postseason/build-game7.mjs <first dir> <second dir>` (the season, the year and the Game 7 head coaches are set at the top of the build tool) |

| `nba-playin-guide-<year>.json` | the NBA's Play-In Tournament Information Guide (through the Play-In before it) | `python3 tools/postseason/parse-playin.py <pdf> src/data/nba-playin-guide-<year>.json` (by word position; stops on any line it can't read) |
| `nba-playin.json` | every table of that guide, counted from ESPN's play-in games through the newest Play-In | `node tools/postseason/pull-espn.mjs <dir> --dates <every play-in date before this year> --plays`, `node tools/postseason/pull-espn.mjs <dir2> --dates <this year's play-in dates> --plays`, then `node tools/postseason/build-playin.mjs <dir> <dir2> --out src/data/nba-playin.json`. The guide is the check on the count through its own year; the NBA Guide's Play-In record book and career leaders are the check on the newest year. What is known about each difference is typed into `KNOWN` at the foot of the build tool; a new difference prints as OPEN |
| `nba-finals-guide-<year>.json` | the "Finals history" pages of the NBA's Finals Guide (results, single-game bests for all players, rookies and debuts, career leaders, team standings, coach rankings; through the Finals before it) | `python3 tools/postseason/parse-finals.py <Finals guide.pdf> > src/data/nba-finals-guide-<year>.json` (pages 17-30 in the 2026 guide; by word position; stops on any line it can't read) |
| `nba-finals-nbaguide-<season>.json` | the same tables as the NBA Guide prints them after the Finals: results, career averages, team records, coaching rankings | `python3 tools/postseason/parse-finals-after.py <NBA Guide.pdf> > src/data/nba-finals-nbaguide-<season>.json` (pages 179-180, 185, 187, 188 in 2026-27) |
| `nba-finals.json` | the guide plus that year's Finals | `node tools/postseason/pull-espn.mjs <dir> --dates <every day of every Finals from 1951, from the guide's dates>`, the postseason pull above as `<dir2>`, then `node tools/postseason/build-finals.mjs <dir> <dir2> --out src/data/nba-finals.json` and copy it to `docs/ref/`. It stops on any difference that is not written in the tool (the guide's slips, where the two NBA books differ, what ESPN lacks). The year, the rookies' cut-off date and the expected ESPN slips are in the tool and in `src/records/finals.js` |
| `nba-playoffs-guide-<year>.json` | the "Playoff history" pages of the NBA's Playoff Guide (single-game bests for all players, rookies and playoff debuts; career leaders; team standings; coach rankings; pp. 37-49 in 2026; through the playoffs before it) | `python3 tools/postseason/parse-playoffs.py <Playoff guide.pdf> > src/data/nba-playoffs-guide-<year>.json` (by word position, with parse-finals.py's reader; stops on a line it can't read) |
| `nba-playoffs-nbaguide-<season>.json` | the same tables as the NBA Guide prints them after the playoffs: career scoring, averages and percentages, the three lists at the foot of the averages page, team records, coaching rankings (pp. 174-178 in the 2026-27 Guide) | `python3 tools/postseason/parse-playoffs-after.py <NBA Guide.pdf> > src/data/nba-playoffs-nbaguide-<season>.json` |
| `nba-playoffs.json` | the guide plus that year's playoffs, checked against NBA.com's play-by-play and the NBA Guide | the postseason pull above as `<dir>`; the quarter box scores on the PC (`data/quarters`, with that year's playoffs added by `tools/quarters/fetch-pbp.mjs` and `build-quarters.mjs`); `node tools/postseason/pull-espn.mjs <dir2> --dates <the days of the guide's rows from 1994 to 1996>`; then `node tools/postseason/build-playoffs.mjs <dir> <quarters folder> <dir2> --out src/data/nba-playoffs.json` (copy to `docs/ref/`). It stops on any difference not written in it (errata, typed facts) |
| `nba-playoff-results-<season>.json` | every playoff series and game since 1946-47 as the NBA Guide's season reviews print them ("<season> Review: Playoffs", RESULTS), mended from NBA.com's and ESPN's box scores (30 mends in 2026-27, each with its source; differences with one other source are listed, not mended) | `python3 tools/postseason/parse-playoff-results.py <NBA Guide.pdf> > printed.json` (by word position, two columns; stops on a line it can't read), then `python3 tools/postseason/fix-playoff-results.py printed.json <quarters folder> <the postseason pull's games.json> > src/data/nba-playoff-results-<season>.json` (stops if a series no longer adds up) |
| `nba-playoffs-facts-guide-<year>.json` | the Playoff Guide's "Facts & figures" (pp. 107-168 in 2026) as printed: quick facts, appearances, seeds, upsets, scenarios, comebacks, Game 7s, players' bests, the Finals year by year (result and MVP only) | `python3 tools/postseason/parse-playoffs-facts.py <Playoff guide.pdf> > src/data/nba-playoffs-facts-guide-<year>.json` (stops on a line it can't read) |
| `nba-playoffs-facts.json` | those tables counted again from the results, the NBA Guide's standings and register and the box scores, and brought through that year's playoffs | `python3 tools/postseason/build-playoffs-facts.py <quarters folder> <the postseason pull's games.json> > src/data/nba-playoffs-facts.json` (copy to `docs/ref/`); it names every difference from a printed row |
| `nba-playoff-guide-records-check.json` | the Playoff Guide's record pages (pp. 78-87, 98-105) laid against the NBA Guide's record book, and its Finals history (pp. 51-64) against the Finals Guide | `python3 tools/postseason/check-playoff-guide-records.py <Playoff guide.pdf> > src/data/nba-playoff-guide-records-check.json` (copy to `docs/ref/`; needs qpdf) |
| `nba-finals-facts-guide-<year>.json` | the Finals Guide's facts and figures (pp. 51-72 in 2026: 52 tables, through the Finals before it; some pages already name the finalists) | `python3 tools/postseason/parse-finals-facts.py <Finals guide.pdf> > src/data/nba-finals-facts-guide-<year>.json` (each table is a region of a page with its columns' left edges; a row that doesn't fit stops it; the page numbers and regions are in the tool and move when the guide's layout does) |
| `nba-coach-seasons-<season>.json` | every head coach's NBA seasons from the NBA Guide's team-by-team year-by-year records (ABA seasons left out) | `pdftotext -layout <NBA Guide.pdf> guide.txt`, then `python3 tools/postseason/coach-seasons.py guide.txt > src/data/nba-coach-seasons-<season>.json` (stops if a club's page is missing) |
| `nba-finals-facts.json` | those 52 tables checked and brought through that year's Finals | the two pulls `build-finals.mjs` reads, plus `node tools/postseason/pull-espn.mjs <dir3> --dates <every day of every Finals from 2002, and this year's> --plays` (the comebacks), then `node tools/postseason/build-finals-facts.mjs <dir> <dir2> <dir3> --out src/data/nba-finals-facts.json` and copy it to `docs/ref/`. It reads `nba-finals.json`, so build that first. It stops on any difference that is not written in the tool (the guide's slips, ESPN's gaps); the year's changes print as "What the Finals changed" |

The pulls are ESPN's box scores and play-by-play and stay off the repo (the PC keeps a copy under `data/postseason-espn/`).

## 3. One-off tools that name the season's files

These run only by hand, so they aren't covered by `SEASON`: change their file names when you next use them. `tools/check-league-book-vs-guides.mjs`, `check-team-records.mjs`, `check-team-marks.mjs`, `check-period-points.mjs`, `check-period-marks.mjs`, `check-series-outside.mjs`, `sweep-team-marks.mjs`, `mark-sources.mjs`, `fetch-older-results.mjs`, `build-feat-runs.mjs` (its default output).

## 4. Switch

- [ ] Set `SEASON` in `src/season.js` to the new season. The notes readers' "this season" and "an older season" follow it (`src/notes/facts.js`, `src/notes/narrative.js`), as do the file names the build loads (`scripts/situations.js`, `src/site/build.js`) and franchise lists' "still playing" season (`src/records/franchise.js`).
- [ ] Run the full tests locally with the new season's notes in `samples/` (the snapshots in `tests/expected/` are last season's teams: review the differences, then `node tests/run.js --update`).
- [ ] Run a full local build, read `docs/data/health.json` and the Watch List, then push to `dev`.
- [ ] Update the page footers that name a guide's season (`docs/records.html`, `docs/national.html`).
- [ ] Update the README's counts and this checklist's "now".
