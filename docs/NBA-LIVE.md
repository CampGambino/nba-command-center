# For NBA Live: what the Command Center gives it, and what it needs back

NBA Live is the user's own live tracker. It stays on his PC and is never published. Two parts of this site run inside it:
the **bridge**, which adds the Command Center's cards to NBA Live's alerts, and **Game Flow**, shown in a frame. NBA Live
also reads one of the site's files itself: **`data/highs.json`** (section 3). This page is
the reference for whoever works on NBA Live. It is checked against the code on every test run (`tests/run.js`), so what it
lists is what the code does.

- This page: https://github.com/CampGambino/nba-command-center/blob/main/docs/NBA-LIVE.md
- As plain text: https://raw.githubusercontent.com/CampGambino/nba-command-center/main/docs/NBA-LIVE.md
- Every change, newest first: https://github.com/CampGambino/nba-command-center/blob/main/CHANGES.md

**Asks still go through the user.** This page saves him carrying the details, not the decisions: a change to the bridge, to a
card, or to anything below is made on his word only.

## 1. The bridge

One line in NBA Live, just before `</body>`:

```html
<script src="https://campgambino.github.io/nba-command-center/bridge/cc-bridge.js"></script>
```

- NBA Live loads it once, when its page loads. A newer bridge is picked up on a refresh of NBA Live.
- The running version is `window.CC_BRIDGE.version`. The newest published one is the `version` number in
  https://campgambino.github.io/nba-command-center/bridge/version.json . The bridge's note says when the two differ.
- `?cc=off` on NBA Live's address switches the bridge off. `?cc=<address>` points it at another `watch.json`, and is taken only
  for an https address under this site or a relative `.json` path.
- The bridge downloads data only, never code.

### What the bridge needs from NBA Live

**Required.** Without all three the bridge's note reads "not connected" and it does nothing:

| Name | What the bridge does with it |
|---|---|
| `fireStory(key, card)` | Sends its cards through it. Also wraps it, to add two fields to NBA Live's own quarter card and to remember what NBA Live's cards say about runs, so its own cards don't repeat them. A failure in the wrapper passes the card through untouched. |
| `runAlertChecks()` | Wraps it: NBA Live's own checks run first, the bridge's after, and an error in the bridge's cannot stop NBA Live's. Since v76 the bridge also calls it once itself, each time its files finish loading while no game on the slate has started (see pre-game cards); NBA Live's word (12/8) is that an extra pass before a tip is safe. |
| `GAMES` | NBA Live's top-level list of games (an array). |

**Used when present.** Each is tested for before use; without one, the cards that depend on it say less or are not made:

`fmtAlertStatLine`, `isPlayoffSlate`, `endStory`, `ALERT_STORIES`, `computeOnCourt`, `playToAbsT`,
`teamOfficialTotal`, `NBA_TEAM_QUARTER_PTS`, `localStorage` (the browser's, for v95's card times and v97's kept cards), `NBA_SITUATIONAL_RECORDS`, `NBA_COMBO_RECORDS`

`ALERT_STORIES` is read as a Map keyed by a card's key (`has`, `get`, `delete`). The bridge takes down a card of its own with
its own function (named `dropCard` inside the bridge; NBA Live has no top-level function of that name and needs none): it
removes the entry's `el` from the page and deletes the key from `ALERT_STORIES`. It only does this to keys it fired itself.

Renaming or removing any name in this section changes or switches off the bridge's cards. Say so to the user first.

### What it reads from each game in `GAMES`

`id`, `status`, `home`, `away`, `period`, `clock`, `plays`, `boxscore`, `countsForRecords`, and `boxAt` when present

A game's `id` is ESPN's game id, the same id Game Flow takes in `?game=`.

Inside a game (added 0.267.0; a rename of any of these changes or switches off cards just as a top-level one does):

| Where | Fields |
|---|---|
| `away`, `home` (a team) | `tricode`, `score`, `linescores` (points by period), `biggestLead` (used when present; without it the bridge measures a lead from the scores it has read) |
| `boxscore.away`, `boxscore.home` (a list of players) | `id`, `name`, `starter`, `min`, `qtrPts` (his points by period), and the stats `pts`, `reb`, `oreb`, `dreb`, `ast`, `stl`, `blk`, `tpm`, `tpa`, `fgm`, `fga`, `ftm`, `fta`, `pf`, `to` or `tov` |
| `plays` (a list) | `badge` (`sub` for a substitution), `qtr`, `clock`, `playerId`, `playerOutId` (on a substitution), `text` or `desc`, `wallClock` |

`displayName` and `shortName` are not asked of NBA Live: the bridge reads them only as backups when a player has no `name`
(`p.name || p.displayName || p.shortName`), and NBA Live always sets `name`.

**`boxAt` (v72, v73; NBA Live 2026.12.07.1).** `game.boxAt = { status, period, clock, away, home }`: the moment the box score
and plays are from, taken from the same summary answer. `null` until a game's first summary answer; `away` and `home` are
numbers, or `null` before tip-off; `status` is never "final" before the game's own. With it the bridge:
- checks each side's players' points against `boxAt`'s score for that side (v69's check), not the scoreboard's;
- times every card built on the players' or the teams' box-score numbers by `boxAt`'s `status`, `period` and `clock`
  (milestones, records, odd and rare lines, feats, streaks, team marks). At the final those cards wait for the final box
  score (`boxAt.status` "final"), 90 seconds at most, then go by the scoreboard. Seen once on a live night (12/7, CHA @
  TOR, NBA Live's watch on v74): the scoreboard went final about 2 minutes before the summary did, and the final feat
  card ("24 offensive rebounds") showed about 2 minutes after the final, with the number ESPN's final box has. Which of
  the two let it through was not seen (NBA Live's samples are 20 seconds apart). Seen on the next watch (12/8, v76 to
  v78): BOS @ ATL's `boxAt` went final on the same read as the scoreboard, and the three final cards came with it; SA @
  MEM's went final 120 to 140 seconds after the scoreboard, and no card was due at that final. So the 90-second wait
  running out has still not been seen on a live night. To tell next time:
  `CC_BRIDGE.state.finalAt[<game id>]` is when the wait began, and `boxAt.status` on the read where the card shows is
  "final" if the box did it;
- counts a new `boxAt` (or a new play) as the new read for the second-read rule on those cards.
- v73: times the cards read from the players' rows and the plays the same way: foul trouble, fouling out, the rotation
  watch ("STILL ON THE BENCH", "HASN'T CHECKED IN", "NOT OUT FOR THE 3RD") and full halves and games. `computeOnCourt`
  is called with the copy described below, so who is on the floor is asked as of `boxAt`'s period and clock.
The cards built on the score alone (quarters and halves, leads, a lead lost or won back) keep the scoreboard's score and
clock. Without `boxAt`, or with `?ccboxat=off`, everything is timed by the scoreboard, as before v72. The bridge reads
the game through a shallow copy (`Object.assign({}, game)`) with those fields swapped in, and writes nothing onto it. It
relies on a game being a plain object, and on `computeOnCourt` and `teamOfficialTotal` only reading the game they are
given (NBA Live's session, 12/7: both hold, and it will say before either changes).

**What the bridge does not trust (v67, v68, v80).** NBA Live's own check comes first; these are the bridge's:

- **A score the game can't have is not read** (v67): an update with a missing score, one side at 0 past the opening
  minutes, or a score 7 or more below one already seen is skipped whole, and the next good update is read as usual.
- **A stat card waits for a second read** (v68): a card built on the box score, a change of its headline, and a "no longer…"
  line are sent once two reads of the game in a row say the same. A read is new when the game's status, period, clock,
  score or number of plays has changed; for a game standing still, 20 seconds on. Fouls, the rotation cards, pre-game
  cards and lead cards (a lead slipping, since v78) don't wait. `?cchold=off` on NBA Live's address switches the wait off.
- **A box score that doesn't add up to the score is not used** (v69): when a side's players' points are 5 or more away
  from that side's `score`, the two are from different moments, and nothing built on the box is sent, changed, greyed or
  taken down on that read. Only for a game whose box has added up exactly at least once. Fouls, rotation, pre-game and
  lead cards carry on. `?cchold=off` switches this off too. Why it can happen: NBA Live's score and clock come
  from ESPN's scoreboard answer and its box score and plays from a separate summary answer, read in turns when more than
  6 games are live (about every 20 seconds), so the box can be one read older than the clock, or older still when a
  summary answer is rejected. Measured by NBA Live's side on a live recording (12/5, 630 checks of a side's box against
  its score): equal 91% of the time, 1 to 3 behind 8%, 4 behind once, never 5 or more.
- **A clock minutes past the newest play is not believed, and a rotation card the clock no longer supports comes down**
  (v80; NBA Live's watch of 12/8, SA @ MEM: both ESPN answers read "Q2 2:41" for 20 to 40 seconds during the break after
  the 1st quarter, two "STILL ON THE BENCH" cards went up before the 2nd quarter began, and they stayed when the clock
  went back). When a live game's clock is more than 180 seconds of game time past the newest play in `plays` (each
  play's `qtr` and `clock`; a play stamped 0.0 in the quarter the clock is in is left out), none of the cards that
  measure the clock against the plays is made or reworded on that read: "STILL ON THE BENCH", "HASN'T CHECKED IN", "NOT
  OUT FOR THE 3RD", the bench note on a foul card, and the cards for a player or a five that hasn't sat. Cards already up
  stay, and a card still ends when he checks in or comes out. And on every read, one of the three rotation cards whose
  own moment (his usual return plus the wait, and so on) is more than 30 seconds after the clock as it now reads is
  taken down; it can come again in its time. The rotation cards still do not wait for a second read: the false clock
  stood for 20 to 40 seconds, so two reads 20 seconds apart could both have had it. NBA Live 2026.12.08.4 holds such a
  read before the bridge sees it (a scoreboard clock more than 2 minutes ahead of real time since the last good read and
  more than 3 minutes of game time past the newest play, and a summary answer whose header clock did the same, so
  `boxAt` never carries it), so this sees only what gets past that. `CC_BRIDGE.state.clockSkips` counts the reads not
  believed (`clockSkip` is the last: the clock, the newest play, the seconds ahead) and `clockDrops` the cards taken
  down. `?ccclock=off` switches both off. In the play lists of 147 finished games the longest stretch of game time from
  one play to the next is 58 seconds.
- **A card with "undefined", "NaN", "Infinity" or "null" in its words is not sent** (v68).
- **No rotation card for a game with no play list** (v68), and a lead is not measured from a read in which a side has
  fewer points than it has already shown.
- **NBA Live's own holds on a summary answer** (NBA Live 2026.12.10; its note of 12/10/26, after replaying the season's
  48 nights and 20 bad-data runs on bridge v80). A summary answer with no plays, for a game that already has plays, is not
  kept: the score and clock keep coming from the scoreboard and the next read asks again; three empty answers in a row are
  taken, so a real outage of the play-by-play does not freeze the box. So `boxAt` does not run ahead of the plays NBA Live
  holds because of an empty answer. Before this NBA Live kept the old plays and took the new box and `boxAt`, and the
  bridge's rotation check put up false "STILL ON THE BENCH" cards (Dillon Brooks, Miles Bridges and John Collins in the
  bad-data replays of 12/2). And a final read that changes who won is held: taken at once when the summary has the same
  final score, otherwise after three reads (one bad answer had swapped a finished game's two scores). Not covered: a play
  list that lags the box by less than 30 seconds; in the bad-data replay of 11/13 that put up one "STILL ON THE BENCH"
  card (Peyton Watson), which turned to "is back in" on the next read. The rotation cards do not wait for a second read
  (above), and plays in a real game can be up to 58 seconds apart, so the bridge cannot tell such a lag from a quiet
  stretch. No bridge field or name changed for either hold, and nothing in the bridge changed.
- **ESPN's season lines that are wrong** (NBA Live 2026.12.10.2; its note of 12/10/26, pasted by the user). ESPN's career
  page can carry an old season line that is one off from the NBA's count, and its career total then stays one off for good:
  Myles Turner's blocks, 173 in 2016-17 where Basketball Reference and the Bucks' notes have 172 (ESPN 1,571, right 1,570).
  NBA Live counts its ladders from ESPN's total, so it reached each of his blocks marks one block early. NBA Live 2026.12.10.2
  keeps its own list of such lines and takes the difference off: one line per error (the player's ESPN id, the season, the
  stat, ESPN's number, the right number). A correction applies only while ESPN still shows the wrong number for that
  season, so if ESPN mends its line NBA Live is back on ESPN's total by itself. It does not read
  `src/data/verified-totals.json`: that file is not on the site, its rows are totals as of one day, and only some carry
  ESPN's number. **What this side owes:** when a count is settled for the notes against ESPN (a Basketball Reference page
  the user sent agrees with the notes, 0.316.3), find the season where ESPN's line differs and give the user those five
  things for NBA Live's chat. The bridge sends no COUNT CHECK card for a settled count, so until NBA Live has the line its
  ladder is the only thing still wrong. In NBA Live so far: Turner's blocks (2026.12.10.2) and Kyrie Irving's assists (2026.12.10.3: ESPN id 6442,
  2015-16, ESPN 250, right 249; ESPN's career total is one high, 4,365 through 2025-26 where Basketball Reference has
  4,364; on 12/10 ESPN's 4,454 read 4,453 in NBA Live). No name the bridge uses changed. **Irving's is coming out of NBA Live on the user's ruling of 12/13** (pasted 12/14: "JJ chose ESPN and NBA.com's 250 for
  2015-16. NBA Live is removing its Basketball Reference correction; Turner's stays."). This side follows from 0.329.0:
  the confirmations row now holds ESPN's count, and the Mavericks' notes read one fewer than it.
  **12/14 (NBA Live 2026.12.14.3 and 2026.12.14.4; its notes, pasted by the user; this side 0.332.4).** NBA Live took 14 more
  lines from this side's check of 37 (`src/data/boxchecks/season-lines-2026-12-14.json`): the ones in stats it reads from
  ESPN's career page (points, rebounds, steals, blocks, free throws made, games played). It takes a line only when it makes
  ESPN's career total wrong, not only the season's line, so DeAndre Jordan's 2011-12 blocks are out (134 is right for the
  season, but his career 1,581 is ESPN's, the NBA Guide's and Basketball Reference's: another season offsets it) and so are
  Anthony Davis's 2017-18 rebounds. **The user's rule (12/14): when sources disagree, two beat one, one vote an
  organization (the NBA for NBA.com and the Guide; ESPN; Basketball Reference).** ESPN and Basketball Reference agree on
  Davis's 832, so ESPN's 8,874 stands on both sides. A season split between teams is checked against ESPN's team rows
  added up, never its "Totals" row (Jevon Carter's 2022-23: the Totals row says 81 games and 651 points, the rows add a
  Boston game of 2 points he did not play). **This side now corrects the same way** (0.332.4, `src/espn/linefixes.js`,
  `src/data/espn-season-line-fixes.json`: 34 lines applied where ESPN's career page is read, while ESPN still shows the
  wrong number; 3 held with their reason). Format for a new line, unchanged: ESPN id, player, season, stat, ESPN's
  number, right number. Nothing the bridge uses changed.
- **The user's rulings of 12/13 (NBA Live's note, pasted 12/14), as they bear on this side.** (1) A game that does not
  count (Cup final, play-in, preseason, All-Star or exhibition) is out of season and career numbers, and its records
  belong to games of the same kind; NBA Live stands its season, career, streak, milestone and record cards down for
  them. This side already counts only regular-season games (`seasonType` 2; the Cup final has its own type,
  `src/espn/parse.js`), and the Cup lists compare a Championship with earlier Championships. (2) Irving, above. (3) No
  next-day STAT CORRECTION card: `stat-changes.json` keeps this side's totals and lists right, and NBA Live may read it
  quietly, with no card, to lower a mark it stored (pending his answer). (4) Cards that arrive or change after a final
  stay live two minutes, and "MOST / TIES / FEWEST ... THIS SEASON" cards are trimmed last: NBA Live's next version,
  nothing here.
- **NBA Live 2026.12.14 (its note, pasted 12/14), what this side has to keep.** (a) **The key
  `cc-makes-<game id>-<player id>-fg-<tier>`** (tiers `near`, `tied`, `longest`): NBA Live's own ON FIRE stands down while
  a card whose key starts `cc-makes-<game id>-<player id>-fg-` is up and not ended. "Please tell us before renaming that
  key." A test pins it (0.330.1). The threes and free-throw runs have `-fg3-` and `-ft-` there, which that start does not
  match. (b) **Just-final grace:** a card first sent, or whose text or icon changes, within 3 minutes of its game going
  final stays live 2 minutes, `cc-` cards included; an ended `cc-` card whose words change in that window comes back
  live; after the 2 minutes it is ended through `endStory` with `ended: true`, as before; the same words re-sent, or
  anything later than 3 minutes, ends as now; a correction inside the grace takes the card away. (c) A game that does
  not count gets no season or career comparison card from NBA Live, as the bridge has done since v82. (d) Irving: NBA
  Live is back on ESPN's career total (4,454 through 12/10), as this side is since 0.329.0.
- **When the data files are for a later night than the one NBA Live shows** (v68), nothing new is said about that
  night's games: the files' season counts already hold them. The cards already up stay, and the bridge's note says so.
- **A failed download keeps the files read before** (v68).

### The cards it sends

- Every key the bridge uses starts with `cc-`.
- **A card is sent when it is new or one of its fields has changed** (v70), not on every cycle. Any field counts,
  `chase`, `backHtml` and `ended` included. A card NBA Live no longer has is sent again, unless it had ended there: an
  ended card NBA Live has trimmed stays gone. A card the bridge itself ends or takes down can come back as a new one.
  `?ccsend=all` on NBA Live's address goes back to sending every standing card each cycle. This rests on NBA Live not
  expiring a card that isn't sent again, on a story in `ALERT_STORIES` carrying `ended` once it has ended, and (v71) on
  NBA Live's `endStory` sending the card through `fireStory` with `ended: true`: the bridge's wrapper notes it there, so a
  card NBA Live ends and trims in one pass, before the bridge's checks run, is not sent again. If any of the three
  changes, say so first.
- **Pre-game cards** (`cc-pre-<date>-<away>-<home>-<n>`, `gameScore` "Pre-game"): each game's storylines from
  `data/tonight.json` (since v114 its `cards`, each `{ kind, text }` in a card's words, no countdown; `lines`, the page's
  sentences, only when a file has no `cards`), best first, leaving out `bg` and `siteOnly` lines, all taken down when the night's first game tips.
  How many a game (v75, the user's request of 12/8): a budget of 24 a night shared across every game on the slate, rounded
  up, at least 3 and at most 8: 1 to 3 games 8 each, 4 games 6, 5 games 5, 6 or 7 games 4, 8 or more 3 (3 a game until
  v75). Rounded up, five games make 25 and seven make 28. `tonight.json` holds 8 lines a game, `siteOnly` ones included, so a
  game with a `siteOnly` line has at most 7. `CC_BRIDGE.prePerGame(n)` gives the number for a slate of `n` games.
  When they go up (v76, NBA Live's finding of 12/8: on a fresh page NBA Live's first pass ran before the bridge's files were
  in, and before tip-off NBA Live sleeps until 5 minutes before the first game, so a page opened at 4 PM showed them only from
  6:55 PM): each time the bridge's files finish loading (on the page's first load, then every 15 minutes) and `GAMES` has
  games and none is live or final, the bridge calls `runAlertChecks()` once. Cards already up are not sent again (v70), so a
  later load puts up only lines new in `tonight.json`. `CC_BRIDGE.state.prePasses` counts these passes; `?ccprepass=off`
  switches them off.
- Fields on a card: `icon`, `text`, `statLine`, `sub`, `live`, `gameId`, `gameTag`, `gameScore`, and on some cards `backHtml`
  (the flip side), `chase` (below), `hold`, `t` and `wt` (where in the game it happened).
  **v91 (0.368.0; the user, 12/17):** a chase on a subset list ("by a teen", "by a rookie") has a back. A Watch List item
  with a `qualifier` can carry a new field of `data/watch.json`, `board` (`{ from, me, rows: [[name, total]] }`: the rows
  its team's notes print, the place of the first row, and which row is his); the back is those rows with him at tonight's
  total. NBA Live reads nothing new; a card's `backHtml` was empty for these before. No new card or key.
  **v90 (0.365.0; the user, 12/17):** a quarter's place since 1996-97 on the live quarter cards. The bridge's season-best
  quarter card (`cc-sq-<player>-<quarter>`) and the line it adds to NBA Live's own quarter card (`qexp-…`, the `sub`) end
  with "; tied for the 2nd-most in a 1st quarter since 1996-97; tied for the 5th-most in any quarter" when the quarter is
  in that list's top five. The lists through last season are a new field of `data/flowstats.json`, `quarterTop`
  (`{ since, through, q: { 1..4: [[pts, name, date, opp]] }, any: [...] }`); NBA Live reads nothing new. No new card, key or field on a card.
  **v89 (0.359.0; the user, 12/16 and 12/17):** two guards no longer hold a game's cards until NBA Live is refreshed. A box
  score that keeps changing and stays 5 or more from the score is read again after 60 seconds (one standing still is held
  as before); a score read far too high stops shutting out the true, lower score once that score has kept moving for 60
  seconds; a read the box guard skips no longer restarts the wait for a second read. `CC_BRIDGE.state.boxLets`,
  `scoreLets`, `boxLet` and `scoreLet` count and describe each time a guard stood down. No new field, nothing on screen.
  **v88 (0.358.0; the user, 12/16):** a season-best quarter or half card (`cc-sq-`, `cc-sh-`, `cc-tq-`) for a period that is
  over keeps the `gameScore` it first showed and the time it first fired, so the running score no longer sends it again; ten
  minutes after its words last changed it is sent once more with `type` "streak" in place of "milestone". No new field.
  **v87 (0.357.0; the user, 12/16):** a list card says "ties" (the 🤝 TIED banner) only for a tie made tonight; a player
  who came in level and has added nothing reads "came into tonight level with …" under the 📈 PASSING banner. No new field.
  **v86 (0.333.1; the user, 12/14): the flip side of a list card** (a franchise or all-time list, a season's list) shows
  everyone level with its last row, ten level rows at most and then "and N more at V", and writes "…" only when rows are
  left out between the list and the player's own row. Before, a player level with the fifth name pushed that name off
  (Scottie Barnes and Antonio Davis, both 405 blocks for Toronto), and the dots stood before a player who was simply next.
  Only `backHtml` changes: no key, type or field NBA Live reads is different.
- **`chase`** (v60). Every card counting down to a mark carries `chase: { stat, need, name }` when its stat is one of
  `pts`, `reb`, `ast`, `3pm`, `stl`, `blk`: `need` is how many more he needs, a whole number above 0, and `name` is the
  player's name as NBA Live's box score has it (`p.name`). The card loses the field once the mark is reached. NBA Live
  uses it to keep a chase card on top while the player is on the floor and the need is small. `need` is measured from
  the same box score the card is built on.
  **v92 (0.370.22; the user, 12/18: "the dosunmu alert doesn't need to be locked at the top. treat it as normal"):** a Watch
  List card for a round number of importance under 50 ("nearing 500 3-pointers career", importance 26) is sent without
  `chase`, so NBA Live places it by time like any card. A pass, a game feat's verge card and a milestone of importance 50
  or more carry it as before. Nothing NBA Live reads has changed: the field is simply absent on those cards.
  **v93 (0.370.26; the user's go through NBA Live's note of 12/18, 11:53 PM: "team record cards are yours"):** a team's
  single-game record cards, `cc-tm-<ESPN game id>-<team>-most-<stat>-<nba|broke|tied|near>`, now tell the NBA record
  too, and `NBA_TEAM_RECORDS` is no longer read. A card that covers the NBA record for that team and stat carries
  `nba: true` (NBA Live 2026.12.18.1 keeps its own card for that team and stat off the panel while it is up): the watch
  ("👀 NBA RECORD WATCH", opening this far under the record: pts 8, reb 5, ast 5, stl 4, blk 3, fg3m 4, fg3a 6, fgm 5,
  ftm 4, fta 4, oreb 3, dreb 4, tov 3), the tie and the break ("🏆 TIES NBA RECORD", "🏆 NBA RECORD"), and a franchise
  record card past its own mark and inside that window. When the franchise mark is the NBA record's number it is one
  card that says both. A card about the franchise mark alone has no `nba`. A watch carries
  `chase: { stat, need, team }` (stat one of pts, reb, ast, 3pm, stl, blk; `need` is what is left to tie the nearest
  mark; no `name`). `<stat>` is the bridge's own (pts, fgm, fga, fg3m, fg3a, ftm, fta, reb, oreb, dreb, ast, stl, blk,
  tov, pf); `nba` is set only for the thirteen NBA Live named (not fga, pf, nor any "fewest"). Not in v93: `wt` and `t`
  on every card.
  **v98 (0.370.54; the user, 12/20, of Devin Booker's 35 at Memphis, 73rd to 70th in all-time points with no card:
  "booker clearly moved up the all time scoring list but I can't find an alert", and his "yes" to one live card a player
  a game for any pass inside the top 100):** a pass made tonight to 51st-100th in all-time points is now a card, the same
  `cc-rec-<player id>-pts-pass` key and "🎉 PASSED" icon as a top-50 pass, with every name he passes tonight and his place
  from tonight's totals ("Devin Booker (PHX) — passes Kyrie Irving, Isiah Thomas and Chet Walker (18,831) for 70th
  all-time · 18,849 points"), also on a page opened after the final. Still none before he passes: no pre-game card and
  no "📈 PASSING" chase card for those places (a `siteOnly` item). A pass that leaves him level with the next name says
  so ("passes Kyrie Irving (18,821) and ties Isiah Thomas for 71st all-time"), on every list's pass card.
  **v99 (0.370.55; the user, 12/20, 10:07 PM, after NBA Live's replay of Christmas 2025 on v97: "Christmas cards should
  be all time records and subtle game records similar to nba cup. Games on Christmas are the same as any other game so
  the normal alerts should fire but we need to lace in any game or career marks."):** on a 12/25 slate, a place is said
  only in the first five, as in the Cup's books. (1) `cc-xmas-all-<player id>-<stat>-made` as a 🎄 CHRISTMAS LIST card,
  and the place on a record watch: only 1st to 5th on the printed Christmas single-game list (it was any printed row,
  to 10th in points and threes). (2) `cc-xmas-career-<player id>-<stat>`: only a place in the top five of a Christmas
  career list in points, rebounds and assists, the top three in steals, blocks, threes, field goals and free throws,
  first being the most ever (NBA Live counted 17 career-list cards in its replay, some "a share of 10th"; the user's
  pick, 10:41 PM, after the five Christmases 2021-2025 were replayed at five and at three).
  Records, ties, record watches, team and rookie cards are unchanged. **No usual card stands down on Christmas:** the
  📜 ALL-TIME LIST card (`cc-list-<player id>-<stat>-made`) and the ODD LINE card still fire beside a Christmas card.
  (3) **A key NBA Live reads: `cc-xmas-td-<ESPN player id>`**, the 🎄 CHRISTMAS TRIPLE-DOUBLE card (NBA Live's ask of
  12/20, for its own TRIPLE-DOUBLE card to stand down as it does for `cc-feat-p40-…`; the user's yes, 10:41 PM: the
  bridge's card has the same line and adds the Christmas count). Keep the key as it is. No new fields.
  **v100 (0.370.56; the 12/21 audit's finding 1, the user's "All in your preferred order"):** `cc-xmas-career-<player
  id>-<stat>` reads a Christmas career list as it stands on the day. A list holder's numbers in a 12/25 game that tipped
  before this one (final or still live), and in this game, are part of his total; a name level with the player at the
  tip is passed once he is above it; a game that tips later never changes an earlier game's card. The tip times are the
  Watch List's own (`watch.json` `games[].start`), not a field of `GAMES`; without them a finished game counts as
  earlier. Same key, same icons, no new field asked of NBA Live. On a stand-in 12/25 v99 had said "Stephen Curry (GSW) —
  34 3-pointers … passes LeBron James (32), the most ever" after James had made three that afternoon.
  **v101 (0.370.57; the 12/21 audit's findings 2 and 5, the user's "Next"):** (1) NBA Live shows a night until 6 AM
  Eastern and the Command Center's files move to the next day from about 12:10 AM. On a page refreshed in between
  (`state.wrongNight` set, the files ahead), the bridge now puts back its kept cards of the night on screen
  (`cc-bridge-cards`, v97), each as it stood, with its time, ended if it had ended; it still says nothing new about
  that night (v68). Before, none came back. `state.wrongNight` and the note's words are unchanged. (2) A kept
  `cc-in-…`, `cc-ret-…` or `cc-ft-…` card that had not ended is read against the game as it now stands before it goes
  back: a player the substitutions show coming in gets the ended words ("checked in, Q4 2:57 · …", "is back in, Q2
  6:49 · …"); a reserve with minutes and no substitution to time them, and a foul count the box score no longer has,
  are not put back; a finished game's foul card loses "on the bench since …". (3) With the page open, the time on an
  ended rotation card is the substitution's own (`plays`: `badge` "sub", `playerId`, `qtr`, `clock`, fields already
  read), not the clock of the read that noticed it; a substitution at 12:00 reads "to open the 2nd quarter". No new
  field, no new key.
  **v102 (0.370.59; the 12/21 audit's finding 4):** 🔄 HASN'T CHECKED IN (`cc-in-…`) is not made for a reserve who did
  not play in his team's last two games or more (`flowstats.json` rotation `sat`, the Command Center's own file; two is
  Claude's number, the user's to move). Fewer cards of that kind; no new key, no new field.
  **v103 (0.370.62; the 12/21 audit's finding 8):** a milestone or record card says "↩️ TAKEN BACK" only for a mark
  whose 🎉 card had gone to NBA Live. A mark that one wrong read reached, and the second-read wait never sent, goes
  back to its chase words when the right line returns. Fewer cards of that kind; no new key, no new field.
  **v104 (0.370.67; the user's report of 12/21, "mitchell passed garland the previous game"):** a notes milestone or
  pass the Watch List has as reached before tonight makes no `cc-<ESPN player id>-<game>-watch` card, and a kept
  "🎉" card of a mark not reached in this game is not put back after a refresh. No new key, no new field.
  **v105 (0.370.70; NBA Live's note of 12/21 with JJ's go):** no card counts down in any wording. ⚠️ STREAK IN DANGER
  says tonight's numbers and what the streak needs ("Jayson Tatum (BOS) — 25 points, needs 35+ points for 4 straight
  games, 3:53 left in the 4th"; "; also at risk: …" for a second run). The two 👀 ON THE VERGE cards say "at N …" and
  the game or line it would be ("at 4 blocks: his 65th 5-block game, tying …"; "at 11 assists: 34 points, 19 rebounds
  and 13 assists has been done once since 1973-74"). A stat line's word is singular for a count of 1 ("1 STEAL
  TONIGHT", "1 3-POINTER TONIGHT"). Words only: same keys, same icons, `chase` unchanged, no new field.
  **v106 (0.370.71; the 12/21 audit's finding 12):** when a team's own record and the opponent's mark are the same
  game (the same number on the same day in both guides), `cc-tm-<game>-<team>-<most|fewest>-<stat>-opp` is not sent;
  the team's `…-tied` or `…-broke` card adds "; also the most by an opponent against the <Team>". One card fewer; no
  new key, no new field. NBA Live reads, by its note of 12/22: the keys `cc-feat-p40-`, `cc-makes-…-fg-`, `cc-tm-`
  with `nba: true`, `cc-xmas-td-`, `cc-xmas-all-`; the icons 🎯 / 👀 and WATCH, PACE, ON THE VERGE in an icon;
  `chase`; and the player's name before " (TRI)" when `chase` has no name. It reads no card's other words.
  **v107 (0.370.72; the 12/21 audit's finding 13, and NBA Live's note of 12/22):** (a) no card changes from this part:
  the records' check against the notes reads only that player's rows, sorted once a cycle (a 12-game night's cycle
  went from 220 ms to 58 on the replay). (b) `cc-makes-<game id>-<player id>-<kind>-near`: "N more ties the longest run
  in the NBA this season (14, Brandin Podziemski)" is "chasing the longest run in the NBA this season (14, Brandin
  Podziemski)"; words only, same key, icon and tiers. (c) The single-game list card's `…-near` branch ("N from the …
  single-game list", "👀 N FROM THE LIST", "N to make it" on the back) is deleted; it could not show since 0.63.
  `cc-list-…-made` and `cc-list-…-record` are as they were.
  **v108 (0.370.73; the 12/21 audit's finding 14):** no new key, field or word. (a) What the browser holds under
  `cc-bridge-stamps`, `cc-bridge-cards` or `cc-bridge-ownruns` is an empty store unless it is a plain object (a text
  there stopped the bridge as it loaded). (b) After a refresh a kept card goes back only if it has words that pass the
  check every new card passes. (c) A slot of `boxscore.away` / `boxscore.home` that is not a player's row (null, a
  text, a list) is left out on the bridge's own copy of the game (`GAMES` is not changed), and that side's team total
  makes no "fewest" claim on that read.
  **v120 (0.370.125; the user's decision of 12/24, in NBA Live's note: "the Command Center owns streak cards. NBA Live
  will remove its own once yours cover them"):** (a) **The two hold-backs are gone.** A `cc-run` card is no longer left
  short of a run that one of NBA Live's own cards tells (v36), and an every-game card of ours goes up whatever streak
  card NBA Live has for the player (v37). Until NBA Live's own streak cards are removed, its card and ours can stand
  side by side for one run. (b) **No key changed.** `cc-run-<ESPN player id>-<ESPN game id>`,
  `cc-streak-<ESPN player id>-<ESPN game id>` and `cc-streak-gp-<ESPN player id>-<ESPN game id>` are as before, each
  with `gameId`. (c) **Words.** A STREAK EXTENDED card's `sub` is now his line when the card went up, then the season
  split of a run that crosses seasons, in NBA Live's words ("22 pts, 15 reb, 3 ast · last 4 of 2025-26 + 28 this
  season"), then record words when the run is within three games of the top of its all-time list or of a mark of its
  own ("record 126 · Wilt Chamberlain (1961-63)", "ties …", "breaks …", "extends his record · next best …"). On the
  game that ties or passes, its `icon` reads "🏆 STREAK EXTENDED — RECORD TIED" or "🏆 STREAK EXTENDED — RECORD"
  ("… SINCE 1976" for 20-5-5, whose mark of 20 is the longest since the merger; the all-time 29 is named beside it).
  A list-run card has `backHtml`: the ten longest runs with his at tonight's length. A run level with a row of its
  list reads "tied for the 6th-longest". (d) **Runs.** 30+ points is carded from 3 straight games (it was 5); "a
  20-5-5 game" is a run, carded from 10; a made-three run that reaches 70 after the list was made is a list run on
  `cc-streak`; a second all-time list is on file, 20+ points (NBA Live's own rows, a Stathead query of 11/25/2026), so
  a 20-point run of 52 or more is on `cc-streak` with its place. (e) The line under a STREAK EXTENDED card (the start of
  its `sub`) is the box score's on every read, so it follows the game to the final, as NBA Live's own card's stat line
  did; the card is sent again with the new `sub` and the same key, icon, text, `t` and `wt` (a card's time goes by its
  icon and text). Nothing about the line is kept in the browser (the first build of v120, which NBA Live checked as
  e99db111, kept the line of the first read under `cc-bridge-runline`; that name is gone). **NBA Live's side, by its note of 12/24: its
  `streak-<game>-<player>-<rule>` cards, the stand-down for `cc-streak`, its read of `state.feat.streaks` and the
  career downloads behind them go once it has checked this version. Until NBA Live says they are gone, everything
  under "The streak card, a key NBA Live relies on" stands.** Not in v120: on a playoff night the bridge sends no
  streak card.
  **v123 (0.370.139; the user, 12/26: "I don't need a full line for an extended streak"):** the `sub` of a STREAK
  EXTENDED card (`cc-run`, `cc-streak`) carries only the numbers the run is about ("Command Center · 4 stl"); a
  double-double or triple-double run keeps points, rebounds and assists. Nothing else on the card changes.
  Also in v123 (the user, 12/26): `cc-ret-<player>-<game>-h1` (STILL ON THE BENCH) is ended through `endStory` once
  the plays reach the 3rd quarter, and `-h2` (NOT OUT FOR THE 3RD) once they reach the 4th, each with its own words.

  **v122 (0.370.137; the user, 12/26, 6:09 PM: "Please add a back to the streak card for 30-point games"):**
  `cc-run-<player>-<game>` carries `backHtml` when its first run is 30+ points, 35+ or 40+ and the run file has the
  run's games: a title ("🔥 5 straight games with 30+ points"), tonight's row in bold with his points as they stand
  (the card is sent again, in place, when they change; its time, key, title and words do not), then the earlier games
  newest first (points, date, "vs" or "@" the opponent), nine at most, then "+ N more". The same back is on the
  ⚠️ STREAK IN DANGER and 🧊 STREAK ENDS forms of the card (title: the streak as it stood; on STREAK ENDS tonight's row
  ends "the streak ends"). A `cc-run` card for any other run has no `backHtml`, as before; `cc-streak` cards keep the
  back they had. These cards pass `backHint: "the streak's games"` (NBA Live's ask, 12/26), and `cc-ft` passes `backHint: "tonight's fouls"` (the user, 12/26): the bridge's first uses of that field. A neutral-site game in the list reads "vs" (`games` row's last number is 2). New in `featlive.json`: `streaks[].games` on those runs, `[date, points, opponent, 1 home / 0 away]`.
  Also in v122 (the user, 12/26, 6:58 PM: a 3-foul card still live in the 4th quarter "no longer applies"):
  `cc-ft-<player>-<game>` is ended through `endStory` when his fouls no longer outrun the period (3 fouls once the 3rd
  quarter starts, 4 once the 4th does), with the text "<name> (<team>) — foul trouble over: 3 fouls in the 3rd quarter".
  If a later foul outruns the period again, the same key is sent again as a live card with the new foul.

  **v121, two more changes in the same version (the user, 12/26, 2:05 PM: "move the alerts to 3 fouls baseline"; and his
  "A it is" of 12/25 with NBA Live's three answers of 12/26):** (1) `cc-ft-<player>-<game>`, ⚠️ FOUL TROUBLE, is not sent
  under 3 fouls; from 3 it goes up as before (fouls above the period, 4 at most). Same key, icon, words and back; the
  season's count in its small print and the pre-game ⚠️ FOUL WATCH card keep their rule (2 fouls in the 1st quarter still
  count there). A starter sitting on 2 fouls past his usual first-half return gets no card of ours. (2) A card first made
  on a game that is already final, when the game's latest play is more than 5 minutes old, takes that play's time as its
  `wt`: the largest `wallClock` over `game.plays`. When a final game has no plays yet the card waits for them, a minute at
  most, then goes out with the moment it was made, as before. A final watched live is stamped as before. The bridge now
  reads `wallClock` on any play of a final game, not only on a foul's.

  **v121 (0.370.132; the user, 12/25, of a milestone card's "Command Center · pre-game 27% · importance 26 · verified":
  "i don't need extra text in the alerts like this", and "i like keeping command center text for alerts from command
  center. i dont need a hint to look for injury"):** only a card's `sub` changed; no key, icon, `text`, `statLine`,
  `backHtml`, `chase` or time did. Every card's `sub` starts with "Command Center" (a STREAK EXTENDED card's line now
  follows it: "Command Center · 15 pts, 10 reb, 1 ast · last 4 of 2025-26 + 29 this season"). Gone from it: "pre-game
  N%", "importance N" and "verified" ("review: …" stays on an item that is not verified); where a number came from
  ("Game Flow", "NBA Guide", "career records (all-time), live: everyone's totals tonight", "results on file", a team's
  media guide, "number checked against ESPN's box score"); how a rule works; "a DNP or injury may follow" and "worth a
  look for an injury". Kept: counts and caveats ("11 of 23 games this season", "About 11 a season", "done 3 times
  before", "stands only if the game ends here", "guide only: not checked against a box score", "Also: …", "Before: …"),
  and a limit on a claim, shortened ("since 1973-74", "in the Nuggets' NBA years (since 1976-77)", "through 2025-26").
  NBA Live's panel reads a chase card's target from `sub` with `/(?:record|best)[^\d]{0,20}([\d,]+)/i`: no `sub` the
  bridge writes on its own now matches that pattern (before, "career records (all-time), live: …" gave it a comma and
  "a record looked up on 6/9/26, not counted since" a 6; that card now reads "looked up 6/9/26, not counted since"); a
  streak card's record words ("record 126 · Wilt Chamberlain (1961-63)") are as in v120.
  **v119 (0.370.111; NBA Live's note of 12/24 on v118, point 5, pasted by the user):** no key, field or word of a card
  changed. The box-score minutes the bridge has read for a player with a run, and the game time it first read them
  at, are kept in `localStorage` under `cc-bridge-seenmin`
  (`{ "<ESPN game id>|<ESPN player id>": [minutes, game seconds, wall time] }`; a day and a half; an empty store
  unless it is a plain object, like the other `cc-bridge-…` keys). After a refresh a streak-in-danger card therefore
  says " · has not played since …" on its first read; on v118 a refresh took the words off and the card waited six
  game minutes again, which the last six minutes of a game do not have. Minutes above the kept ones start the watch
  again. A browser that has never read the game (a page first opened late) still waits six game minutes.
  **v118 (0.370.110; NBA Live's notes of 12/24, pasted by the user):** (a) The streak card
  `cc-streak-<ESPN player id>-<ESPN game id>` is no longer held back or taken down when one of NBA Live's own cards tells
  the same run: NBA Live 2026.12.24.2 holds its own "N STRAIGHT" card while that key is in `ALERT_STORIES` (see "The
  streak card, a key NBA Live relies on", below). (b) **A key changed:** the games-played card ("N straight games
  played", "his run of N straight games played ends") is `cc-streak-gp-<ESPN player id>-<ESPN game id>`; until v117 it
  was on the stat run's key, where a player with both would have had one card replace the other. (c) A streak-in-danger
  card (`cc-run-…` and `cc-streak-…`) ends with " · has not played since Q1 4:25" while every one of these holds on the
  read: `computeOnCourt` has him off the floor; his latest substitution out in `game.plays` (by game time, whatever the
  list's order) is six minutes of game time or more ago; none of his plays comes after it; his box-score minutes are no
  more than the game had run at that exit, plus one; and those minutes have not gone up for six game minutes as this
  page has read them (so after a refresh the words wait six game minutes). The words go when any of them stops
  holding: the card's text is sent again on every read, as before. A clock in a quarter's last minute ("1.3") is
  written "0:01". (Darius Garland, 12/23: out from Q1 4:25, his card ran through the 4th without saying so.) The words
  read `game.plays[].badge === "sub"`, `playerOutId`, `playerId`, `qtr`, `clock`, and `boxscore[].min`. No field
  changed.
  **v117 (0.370.106; NBA Live's note of 12/23 on v116, points 4 and 5):** no new key or field. A foul card
  (`cc-ft-<player>-<game>`) whose foul count the box score has taken back stands on the first read with the lower count
  and, on the second such read in a row, is taken down (`ALERT_STORIES.delete`), or sent again with the lower count
  when that is still foul trouble. The `t` / `wt` and the clock kept for the foul it told are forgotten then, so a later
  foul of that number is a new card with its own time. A foul-out card (`cc-fo-…`) comes down the same way when the box
  score goes back under six, and after a refresh a kept one waits a read like a kept foul card. `?cchold=off` acts on
  the first read.
  **v116 (0.370.98; NBA Live's note of 12/23, point 6):** no new key or field. (a) A foul card (`cc-ft-<player>-<game>`)
  and a foul-out card (`cc-fo-…`) carry one `t` / `wt` for as long as they tell the same foul: the time of the first
  send. Before, a card first sent on a read whose box score had the foul and whose plays did not went out with that
  read's time and was sent again, once the play came in, with the play's own time, and a refresh put it back with the
  second. His next foul is a new time. With no play for the foul, the clock in its words ("3rd foul, Q2 8:00") is also
  kept across a refresh. (b) After a refresh, a kept foul card whose foul the box score does not have on the first read
  is not thrown away: it waits for the game's next read, and goes back as it stood if the foul is there, or is left out
  if a second read in a row has fewer fouls (`?cchold=off` drops it on the first read, as before).
  **v115 (0.370.95; NBA Live's note of 12/23, point 5):** no new key or field. `cc-ret-<player>-<game>-h1` (STILL ON THE
  BENCH) is timed from the starter's own exit when he went out later than usual: his usual rest (usual return less usual
  first exit) after the substitution that took him out, then the 4:30 wait. When his exit moved the time by more than a
  minute the card says "usually back after about N minutes (median of M starts)" where it said "usually returns by Q1
  0:47 (median of M starts)", live and in its ended words; a foul card's bench note says "(usually back after about N
  minutes)" the same way. With no substitution logged for his exit the card is as before.
  **v114 (0.370.94; NBA Live's notes of 12/23):** no new key. (a) The pre-game cards (`cc-pre-…`) no longer count down: their
  words are the site's own, `cards` in `data/tonight.json` ("Trae Young (12,995 points): nearing 13,000 career points", "James
  Harden (9,057 assists): chasing Isiah Thomas (9,061) for 10th in NBA history"), and a notes card whose chase another card
  of the same game tells is not made. (b) A card with a `stage` keeps its time when only its icon changes (`cc-flowhigh-…`:
  NBA HIGH to TIES NBA HIGH; `cc-sm-…`: MOST THIS SEASON to ON TRACK). A stamp stored by v113 or earlier for such a card is
  read as new once.
  **v113 (0.370.93; NBA Live's note of 12/23, point 3):** no new key or field. `cc-duo-…`, `cc-flowhigh-…` and the
  season team marks (`cc-sm-…`) carry a `stage` made of the card's own number, so a change in another game's count
  changes their words but not their time (`wt`, `t`).
  **v112 (0.370.91):** no new key or field. `cc-xmas-td-<ESPN player id>` is taken down when a correction puts the
  player back under a triple-double (it stayed up until he reached it again), and comes back when he does.
  **v111 (0.370.90; the reload replays of 12/22):** no new card key or field. The bridge keeps each game's biggest
  leads and the lead card's own state in the browser under `cc-bridge-leads` (one day's worth, like its other
  `cc-bridge-…` keys) and reads them back after a reload, so a lead card ends in the final's words and the
  losses-after-a-lead card is made. It still takes `away.biggestLead` / `home.biggestLead` when they are above zero;
  NBA Live 2026.12.22.2 sends 0 there (it asks ESPN for "biggestLead"; ESPN's stat is `largestLead`, "Largest Lead").
  **v110 (0.370.88; the same-day sweep of 12/22):** no new key or field. Four cards now count the night's other games:
  (a) `cc-duo-<game>-<passer>-<scorer>` reads every game NBA Live shows for the other pairs' assisted baskets; its words
  name the other pair's count as it stands ("…, 60, 2 tonight") and the card is taken down when that pair catches it.
  (b) `cc-flowhigh-<game>-<team>-<key>` and (c) the lead card's "(the most in the NBA)" count the other teams' results
  in tonight's other finals, so (b) can change between NBA HIGH and TIES NBA HIGH after another final, or be taken down.
  (d) A season team mark (`cc-sm-…`) reads a game still going on for the most of a counting stat.
  (e) Christmas debuts: `cc-xmas-debut-<player>` now also comes as "🎄 CHRISTMAS DEBUT RECORD" and "🎄 TIES CHRISTMAS
  DEBUT RECORD" and gives its place among the 40-point debuts; a new key, `cc-xmas-debut-<player>-watch`
  ("👀 CHRISTMAS DEBUT WATCH", `live`, no `chase`), is up from 35 points in a first Christmas game while it is on, and
  is taken down at 40 or at the final.
  **v109 (0.370.87; the 12/22 stand-in Christmas):** no new key or field. (a) The Christmas team cards
  (`cc-xmas-teamgame-<game>-<team>-<stat>` and its `-near` watch) read the guide's rows together with the totals of
  today's games that tipped earlier and the other team in the same game; a record card whose number another team has
  passed comes down and the watch takes its place. (b) The 40-point Christmas debut card says "the 4th player to score
  40 in his Christmas debut (after …)". (c) A player's card for his team's own Christmas high
  (`cc-xmas-team-<team>-<player>-<stat>`) is read against his teammates in the same game: one a teammate has passed is
  taken down, and a number two teammates share says so ("level with … today"). (d) Two triple-doubles in one game are
  counted one after the other (`cc-xmas-td-<ESPN player id>`, key and `gameId` unchanged). (e) A list-place card
  (`cc-xmas-all-<player>-<stat>-made`) is taken down while that player's record watch (`…-record`) stands, and comes
  back at the final or when he leaves the watch's window.
  **v97 (0.370.50; NBA Live's note of 12/19 on its replay of 12/18 with refreshes at 10:00 and 10:41 PM):** (a) a card
  that becomes held keeps NBA Live's time across a refresh: when a held card keeps NBA Live's `t` / `wt`, that time is
  written into `cc-bridge-stamps` under the card's label (its icon, digits aside), which is what a held card is matched
  by after a refresh. (b) After a refresh a card whose moment has passed comes back: each card as last sent, and the
  words it ended with, is kept in `localStorage` (`cc-bridge-cards`, a day and a half); on the first pass with the
  night's files in, a kept card of the night's games that the bridge has not built again and NBA Live does not have is
  sent as it stood, then ended with its own words if it had ended. A card the bridge takes down is forgotten; pre-game
  cards (and FOUL WATCH) are not kept, and a cleared one is forgotten. Also in v97, after NBA Live's rerun on it: a
  season-high card that became its final words takes, on a fresh page, the time the browser kept for it and writes it
  under the final words (BOS "MOST THIS SEASON" took the first refresh's time on the second); what NBA Live's own cards
  said about runs is kept in `localStorage` (`cc-bridge-ownruns`), so a refresh holds back the same run cards as before;
  and only a run of games counts as NBA Live telling a run ("scored the team's last 9 consecutive pts" and "5
  consecutive makes" no longer hold back or take down a run-of-games card). Not changed: finished cards are ordered by
  NBA Live.
  **v96 (0.370.44; the user, 12/19: "Games played that day are also regular games so the usual trackers and alerts will
  work but also need alerts for Christmas Day games highs and record and what not"):** on a slate whose Watch List date is
  12/25, and only then, the bridge reads `data/christmas.json` and adds Christmas cards beside the usual ones:
  "🎄 CHRISTMAS RECORD" / "🎄 TIES THE CHRISTMAS RECORD" / "🎄 CHRISTMAS LIST" (a place on the guide's printed list; blocks
  from 7 and threes from 8, where the printed list may stop short) / "👀 CHRISTMAS RECORD WATCH" (with `chase`, built by
  `chaseOf`) for a player's points, rebounds, assists, steals, blocks, threes, field goals and free throws
  (`cc-xmas-all-<player id>-<stat>-made` and `-record`); the same for a rookie against the rookie lists
  ("🎄 CHRISTMAS ROOKIE RECORD", `cc-xmas-rookie-…`, no place card); "🎄 TEAM CHRISTMAS RECORD" / "🎄 TIES TEAM CHRISTMAS
  RECORD", a player's points, rebounds or assists against his team's own Christmas high, not beside the Christmas record
  (`cc-xmas-team-<team>-<player id>-<stat>`); "🎄 CHRISTMAS CAREER RECORD" / "🎄 CHRISTMAS CAREER LIST", his Christmas
  career total passing or tying a row of the guide's career lists (`cc-xmas-career-<player id>-<stat>`); "🎄 CHRISTMAS
  TRIPLE-DOUBLE" (`cc-xmas-td-<player id>`); "🎄 40 IN A CHRISTMAS DEBUT" (`cc-xmas-debut-<player id>`); and for a team,
  "🎄 CHRISTMAS TEAM RECORD" / "🎄 TIES CHRISTMAS TEAM RECORD" / "👀 CHRISTMAS TEAM RECORD WATCH" (with v93's
  `chase: { stat, need, team }`) against the guide's team highs in points, rebounds, assists, threes, steals and blocks
  (`cc-xmas-teamgame-<game id>-<team>-<stat>`, the watch `-near`). A game that finished earlier the same day (NBA Live's
  own box score, else `christmas.json`'s `played`) is part of the book. None of these carry `nba`.
  **v95 (0.370.39; the user, 12/18: "I don't know if the events are appearing in chronological order based on real
  time"; NBA Live's notes of 12/18: "send wt and t on every card, with the same values on every re-send"):** every card
  for a game that is live or final now carries `t` (game seconds from the tip) and `wt` (epoch ms), unless it already
  had its own. They are the moment the card's present words were first seen by the bridge, kept in the browser's
  `localStorage` (`cc-bridge-stamps`, a day and a half), so a card re-sent after a refresh has the time it had before.
  New words are a new moment and a new time. A final's card has `t` at the game's end. Pre-game cards carry neither.
  The "⏳ STREAK ON THE LINE" card is re-timed only when the clock passes 2:00, 1:00 and 0:30, when overtime starts
  and when the lead changes hands, so it comes back up as the clock runs down and not on every tick.
  **v94 (0.370.27; NBA Live's note of 12/19, pasted by the user: "keep your card at the final as an ended card"):** a team
  that finishes inside the NBA record's window keeps its `…-near` card at the final ("BOS — 28 threes at the final; the
  NBA record for a game, also the Celtics record, is 29 (…)"), with `nba: true`, `live: false` and no `chase`; NBA Live
  ends it. A watch on the franchise mark alone still comes down at the final.
  **Also v92 (the user, 12/18, of two cards for Stephen Curry passing Hakeem Olajuwon: "that defeats the purpose"):** a
  pass on the all-time list or a franchise's list is told by one card, `cc-rec-<player id>-<stat>-<kind>` (the records'
  card, on tonight's live totals), whenever `records.json` holds that list's board and a pass of his on it. The Watch
  List's card for the same list (`cc-<ESPN id>-<game id>-watch`) no longer carries that pass. A subset list ("by a teen")
  is unchanged. No key, icon or field is new.
- **The 40-point card, a key NBA Live relies on** (the user, 12/7: "the 40 pt radar can stand down"; then his call in
  NBA Live 2026.12.07.5, its session's words: "when your 40-point-game card is up, NBA Live shows no 40-point card of its
  own for that player"). NBA Live's own card is `pts40-<game id>-<player id>`: RADAR at 35-36 points, WATCH at 37-39,
  GAME at 40 to 46. From 47 it is a 50-PT WATCH, which the bridge's card does not cover and which shows.
  - **35 to 39 points:** NBA Live's card is held while the bridge's `cc-feat-p40-<player id>-<game id>` is in
    `ALERT_STORIES` and has not ended, and put back at NBA Live's next pass once the bridge's card has ended or gone.
  - **40 to 46 points** (2026.12.07.5): NBA Live's 40-PT GAME card is held while that key is in `ALERT_STORIES`, ended or
    not, so the bridge's "CAREER FEAT" stands alone during the game and after the final. If the key is deleted during
    the game, NBA Live's card comes back at its next alert pass.
  - **After the final, a trimmed key takes the 40-point game out of the panel** (NBA Live's session, 12/7, the 12/2
    replay on v74 with the panel filled past its 120-card cap). The ended `cc-feat-p40-3945274-401910081` was trimmed
    and left `ALERT_STORIES`. NBA Live's `pts40-401910081-3945274` did not come back, at the trim or in 12 more alert
    cycles: NBA Live drops its held copy once the game is final, because its 40-point check no longer fires for a
    finished game. The bridge did not send its card again either, and will not: an ended card NBA Live has trimmed
    stays gone (v70, v71; sending it again is what made one card go out 5 times in 36 seconds before v71). So with
    more than 120 cards on screen after a final, no card marks that 40-point game. Nothing is planned for it on
    either side; the user has been told.
  - NBA Live takes its card out after the bridge's checks, before the browser paints. The match is by key only (not by
    `chase`, which a career chase carries too): a key of the shape `cc-feat-p<number>-<player id>-<game id>`, so a `p50`
    board, if the site ever has one, would hold the 50-PT WATCH with no change on NBA Live's side. The bridge's other
    points boards have letters after the number (`p30a10`, `p35t5`, `p30r10`, `p25r10a5`, `p30r10a5`, `p25t5b3`) and
    must not match.
  - **When the bridge's card is there.** Only for a player on the site's 40-point-games board (26 names; nine still
    playing on 12/7) whose 40-point game tonight would pass or tie a name on the board or add to a record he holds. On
    12/7 that is six of the nine (James, Curry, Dončić, Antetokounmpo, Embiid, Davis); Harden's, Durant's and Lillard's
    next one moves them nowhere, so they get no card, like every player off the board. Never in the playoffs or in a
    game that counts for no record (the Cup Championship). "ON THE VERGE" from the third quarter within 5 points of 40;
    "CAREER FEAT" from 40 points, at any time in the game.
  - **One key throughout.** The verge card and the feat card are the same key. The verge card carries `chase`; the feat
    card never does (`tests/bridge.js` holds both).
  - **The bridge deletes the key in one case only:** a verge card whose player is no longer within 5 of 40 and never
    got there (a scoring change). A 40-point game taken back is written on the same key ("no longer a 40-point game
    (39 pts)") and ended, not deleted; if he scores again the card is sent afresh.
  - **The wait.** Each of the two cards waits for a second read that agrees (v68). So on the read where he reaches 40
    the key still carries the verge words, and CAREER FEAT comes one read later. For that one read NBA Live's GAME card
    is held by the key and neither card says 40. Where no verge card was up (a 40-point first half), NBA Live's card
    shows alone for a read or two until the bridge's arrives. Measured by NBA Live's session on the 12/2 replay
    (Dončić, 45 points): its WATCH at update 44 (37 points), the bridge's ON THE VERGE at 45, 40 points at 47, CAREER
    FEAT at 48, so update 47 had no card saying 40. That read stays as it is: closed 12/7 with no change, on the
    user's rule as NBA Live's session gave it ("when your 40-point-game card covers a player, NBA Live shows nothing
    for him"). NBA Live's rule stays as 2026.12.07.5 made it (2026.12.07.6, a fix to how NBA Live reads a box score at the
    start of a quarter, left it alone) and goes by the key only. Seen on a live night, 12/7 (NBA Live's watch, v74): Curry's
    card under the key and NBA Live's points cards were never on screen together from 37 to 46 points. A rule that looked at `chase` (hold the GAME
    card only when the card under the key has none) was put forward 12/7 and is not built, so NBA Live depends on
    nothing about `chase` here, and a 40-point game taken back and reached again needs nothing either.
  - **What NBA Live depends on:** that key, with the player id as on NBA Live's box score; `ended: true` on the story
    once it ends; and, from 2026.12.07.5, that the key stays in `ALERT_STORIES` from 40 points through the final. The
    bridge will say before the key is renamed, a plain `p<number>` board is added or removed, or a feat card starts
    being deleted.
- **The streak card, a key NBA Live relies on** (NBA Live 2026.12.24.2, its session's words of 12/24: "my
  three-pointer streak card stands down"; "'Up' means the key is in ALERT_STORIES at all, ended or not"; "Both orders
  work"; "What I rely on from you, please keep or tell me first"). Tell NBA Live's chat before changing any of this.
  - **The key:** `cc-streak-<ESPN player id>-<ESPN game id>`, with `gameId` on the card. Since v118 it is only ever the
    run of a stat from an all-time list (on 12/24: one list, made threes, with one active run). While it is in
    `ALERT_STORIES`, NBA Live shows no "N STRAIGHT" card of its own for that run, and takes its own down if that went up
    first. Since v118 the bridge sends this card whichever went up first.
  - **The run is named in the card's text**, which is how NBA Live knows the two cards tell one run: "a made three in N
    straight games, …" (extended), "his run of N straight games with a made three ends (…)" (ends), "needs a made three
    for N straight games, … left in the 4th" (in danger). NBA Live looks for "three", "20+ points", "30+ points",
    "double-double" and "triple-double". Since v120 two can be on this key: a made three (a run of 70 or more) and 20+
    points (a run of 52 or more, the second list's last row). The other three are runs counted from box scores, on
    `cc-run-<ESPN player id>-<ESPN game id>`, a card that gave way to NBA Live's own until v120 (v36, v37) and no
    longer does.
    A new all-time list would carry the label "20+ points", "30+ points", "a double-double" or "a triple-double".
  - **The games-played card is not on this key** (v118): it is `cc-streak-gp-<ESPN player id>-<ESPN game id>`, "N
    straight games played", and NBA Live's own card stays for it.
  - **`state.feat.streaks[]`**, the bridge's copy of `data/featlive.json`'s `streaks`: NBA Live reads `id` (the ESPN
    player id), `source` ("list", "box", "gp") and `tests` (an array of `{ k, min }`, or of the words "dd", "td", "play",
    "start") so that a new card of its own waits one read for the bridge's. `state.feat` is null until the file has
    loaded, and NBA Live's card then does not wait.
- **A foul card's bench note** (v74): "⚠️ FOUL TROUBLE … · on the bench since Q1 5:05 (usually back by Q2 10:53)" is
  added when a starter with 2+ fouls is 4:30 past his usual first-half return (the user's wait), and comes off when he
  is back in or the half is over.
- **The most or fewest by any team this season: one card, one key** (v81; the user, 12/11, after two of these went grey
  at the final and the final card came up as a second card: "I can't find the alert … no reverse side showing me the
  season highs", then "go"). The key is `cc-sm-<game id>-<team>-<most|fewest>-<stat>` for the heads-up in the last 2:30
  and for the final card. The `-ontrack` key of v65 to v80 is no longer sent.
  - **During the game.** A count already past the mark reads "📊 MOST THIS SEASON · LAL — 19 steals with 0:09 left:
    already the most steals by any team this season (was 18, NOP 10/29 vs SAC)". A tie, a percentage, a margin and
    every "fewest" read "👀 ON TRACK: …", since the rest of the game can still undo them.
  - **At the final** the bridge sends the final words ("LAL — 19 steals: the most steals by any team this season (was
    18, …)") to the same key, with the `t` and `wt` the story had in `ALERT_STORIES`. NBA Live has ended the card by
    then (it ends a finished game's cards before the bridge's checks), so this is an update to an ended story.
    **What NBA Live does with it** (its answer, pasted by the user 12/11): `fireStory` on an ended key of a final game
    replaces `text`, `icon`, `statLine`, `sub`, `backHtml` and the tap hint and redraws the card; the card stays ended
    (NBA Live never un-ends a card once its game is final) and can still be flipped; it takes the `t` and `wt` sent,
    and its last-update time becomes now, so it moves to the top of the ended cards (they are ordered by last update)
    and does not keep its exact place. The bridge depends on that replacing. Where the heading does not change
    ("already the most" to the final words) the final words go on the read the box goes final; where it does
    ("ON TRACK" to the final heading) they wait for a second read. With the wait for a final box (up to 90 seconds)
    that can be about two minutes after the scoreboard's final.
  - **If NBA Live has trimmed the ended heads-up before the final words arrive**, the bridge sends them as a new card
    under the same key (the change-only rule keeps back only a card equal to the one last sent, and the final words
    differ), which NBA Live then ends like any card of a finished game. Once that card is trimmed it stays gone.
  - **If the story still has the heads-up words one pass after the final words were sent**, the bridge deletes the key
    once and sends the final card as a new one (the count is `smRetries` in the bridge's state). By NBA Live's answer
    this should never happen.
  - **The back** (`backHtml`): the season's list for that stat from `teamlive.json` `lists` (about eight games and
    ties), tonight's finished games that belong on it, and this game's line in its place, bold. A `teamlive.json`
    without `lists` gives a card with no back.
- **The NBA Cup Championship is no season game** (v82; the user, 12/11: "Cup championship should not be treated like a
  regular season game. The only single game stat comparisons should be to previous nba cup championships.").
  - **How the bridge knows:** `game.countsForRecords === false` (NBA Live's own flag), or today's `records.json` lists
    the game in `cup.tonight` with `round: "final"` (matched by game id or by the two teams). Either is enough, so the
    bridge does not depend on NBA Live setting the flag.
  - **What stands down for that game:** every card that counts the game into a season, career or franchise number or
    sets it beside one: milestones, career and franchise record chases, the NBA's single-game lists, team and
    franchise game records, odd and rare lines, career feats, streaks (a player's and a team's), season highs, the top
    duo, the season's team marks, the season-best quarter and half, ALMOST NEVER, and the lead cards.
  - **What stays:** the Cup's own cards, the Cup's career lists (`records.json` items of kind `cup`), FOUL TROUBLE,
    FOULED OUT, the rotation cards and the hasn't-sat cards. FOULED OUT and the hasn't-sat cards lose their closing
    clause ("his 2nd foul-out this season", "3 full games this season").
  - **The Cup's own cards in the Championship** (`cc-list-cup-…`) are measured against earlier Championships only:
    "🏆 CUP CHAMPIONSHIP RECORD", "🏆 TIES THE CUP CHAMPIONSHIP RECORD", "👀 CUP RECORD WATCH … chasing the Cup
    Championship record (41, …)", "🏆 CUP LIST … the 2nd-most in a Cup Championship game". They no longer name the
    record of every Cup game, and the back lists Championship games only. Group-play and knockout-round games are as
    before.
  - **For every Cup book (v82):** a chase card starts within a quarter of the record or the list's usual reach,
    whichever is smaller, never under one (2 steals for a record of 3, 35 points for 41); a place in a round's book
    is said only while fewer than 3 earlier lines sit level with it.
  - **Seen live (NBA Live's watch of the 2026 Championship, SAS vs BOS, 12/11, NBA Live 2026.12.10.3 on v82; its note,
    pasted 12/12):** 575 samples, 0 page errors, 0 held reads, `boxAt` final on the scoreboard's own read. Only the Cup
    history, Cup list, Cup record watch, foul trouble, fouled out and still-on-the-bench cards came through, each with
    the "does not count" note; nothing about the season, a career, a streak, a run or a lead. NBA Live's watch does not
    record `CC_BRIDGE.state`, so `clockSkips`, `clockDrops` and `smRetries` were not measured.
- **An ended rotation card says one thing** (v83; from the same watch: an ended STILL ON THE BENCH card read "Jordan
  Walsh (BOS) is back in, Q2 0:03 · hasn't come back in · usually returns by Q2 6:08", "with both phrases at once").
  When he checks in, the card ends as "<name> (<team>) is back in, Q2 0:03 · usually returns by Q2 6:08 (median of N
  starts)": the words "hasn't come back in" (and a foul count beside them) are dropped, as is "out since …". A reserve
  whose card was HASN'T CHECKED IN ends as "<name> (<team>) checked in, Q3 5:00 · usually checks in by Q1 4:43 (median
  of N games off the bench)", not "is back in". A NOT OUT FOR THE 3RD card is unchanged ("is back in, Q3 9:30 · didn't
  start the 3rd quarter · he opened the 3rd in 10 of 10 starts this season"). Keys, icons and when a card ends are as
  before; only the ended card's words differ.
- **A round number that would be among the fewest games or the youngest says so** (v84; the user, 12/13, of the "nearing
  5,000 points" card for Victor Wembanyama: "is this a record or close to it? whether games played or age?"). The site
  works it out (`watch.json`, an item's `pace`) and decides who gets it: a place in the top 5 by games or by age, at a mark
  of 1,000 or more (250 or more in threes, steals and blocks) or at any tracked mark in points; a smaller mark in another
  stat only when he is first. The bridge words it on the milestone card (`cc-<player id>-<game id>-watch`), only when the
  place was worked out for tonight:
  - before: "Darius Acuff Jr. (SAC) — nearing 600 points career · would be the fewest games since 1973-74 (24, with
    David Thompson)"; by age: "· would be the 2nd-youngest since 1973-74 (19y 348d)"; both: "the 3rd-fewest games since
    1983-84 (143) · 2nd-youngest (22y 9d)";
  - after: "… — reaches 600 points career · the fewest games since 1973-74 (24, with David Thompson)";
  - the back has the list or lists ("⏱️ Fewest games to 600 points · since 1973-74", "🎂 Youngest to …"), the first five
    and his own line, his marked "(if tonight)", the others with the year;
  - 6th to 10th: the lists on the back, nothing on the front.
  - 0.327.0 (the user, 12/13, of the rerun of the last three seasons: "Both changes are good"; no bridge change): **threes
    go on the front only when he is first**, 2nd to 10th is the back. **A mark fewer than 30 players have reached** is no
    longer silent: a first or second place comes as a place like any other (v84 words it "the 2nd-fewest games since
    1973-74 (1,198)"; the item's `pace.thin` is how many players that is among, which v84 does not say), and a lower place
    there comes as null. **A mark only he has reached** (LeBron James's next 500 points; `pace.only`) has no place at all,
    so v84 puts nothing on the card for it; the site's line says "the first time any player has reached 43,500 points".
    Wording that on the card is a bridge change, and waits for the user's go.
  - 0.328.0 (no bridge change): an item can also carry `combo`, a first place at several round numbers at once ("the
    fewest games to 14,000 points and 4,000 assists since 1973-74 (485; next LeBron James, 575)"; `docs/DATA.md`). The
    site's home page tells it. v84 does not read it, so it is not on the card; putting it there waits for the user's go.
  - **v85** (the user, 12/14, of the plan's "the combination line on the milestone card, plus 'the first time any
    player has reached' for a mark only he has reached": "yep"). Same card, same key (`cc-<player id>-<game id>-watch`),
    only when worked out for tonight:
    - a combination: "… — nearing 4,000 assists career · would be the fewest games to 14,000 points and 4,000 assists
      since 1973-74 (485; next LeBron James, 575)"; after: "… — reaches 4,000 assists career · the fewest games to …".
      The words are the site's (`combo.say`). Beside a single-stat place it follows it ("· would be the 3rd-fewest games
      since 1973-74 (143) · the youngest to …"); when the single-stat place is for the back only, the combination is
      alone on the front and the lists stay on the back. A combination has no list for the back.
    - a mark only he has reached: "… — nearing 43,500 points career · would be the first time any player has reached it
      (game 1,630, 41y 355d)"; when the all-time lists cannot say, "the first to reach it since 1973-74 (…)".
    - **Who words which mark (NBA Live 2026.12.14.1, its note pasted 12/14).** This card is the bridge's own, and it
      stands down, as it always has, for a round number NBA Live's own ladder chases. From 2026.12.14.1 NBA Live words
      those itself, on its ladder card (the WATCH, the card once reached, and the one after the final), the same way
      `paceBits` / `paceOne` do. So no mark gets the words twice and none goes without:
      - **NBA Live's ladder (`MILESTONE_LADDERS`, regular season; the WATCH shows within "reach"):** points every 1,000
        from 10,000 (reach 10); 3-pointers every 500 from 1,000 (reach 3); rebounds every 1,000 from 5,000 (reach 4);
        assists every 1,000 from 3,000 (reach 4); steals every 500 from 1,000 (reach 3); blocks every 500 from 1,000
        (reach 3). No ladder for turnovers, field goals or free throws, and nothing below the first rung.
      - **The bridge's card:** every other round number the site tracks: points below 10,000 (the 100s to 1,000 and
        the 1,000s to 9,000), threes below 1,000 and the 250s between rungs (1,250, 1,750), rebounds below 5,000,
        assists below 3,000, steals and blocks below 1,000 and the 250s between rungs.
      - Playoffs (`PLAYOFF_MILESTONE_LADDERS`): points every 500 from 1,000; 3-pointers every 100 from 100; rebounds
        and assists every 250 from 500; steals and blocks every 100 from 100. The site's `pace` and `combo` are
        regular-season only, and NBA Live words them in the regular season only.
    - **What NBA Live reads for it, so tell its chat through the user before any of it changes** (a test holds the
      names, 0.330.2): `watch.json` itself every 15 minutes; the file's `today` (it words only when that is the night
      on screen); an item by `espnId`, `stat` (`fg3m` for 3-pointers) and `target`; `pace.when` ("tonight" only),
      `pace.rule` ("front" for the front; the lists for "front" and "back"), `pace.from`, `pace.only` ("ever" or
      "since"), `pace.games` (`value`, `place`, `tied`, `rows`), `pace.age` (`text`, `place`, `rows`); `combo.when`,
      `combo.say` (used as it is, after the pace words).
    - `chase` on an item (0.330.0, the chase list) is the site's; the bridge does not read it.
  The key, icon, stat line and `chase` are as before; a card whose front gains these words is sent again once (its words
  changed). **How far back a place reaches is on the item (`pace.from`) and in the words** (0.326.0; no bridge change):
  points, rebounds and assists since 1973-74; threes since 1979-80, the first season of the line; steals and blocks since
  1983-84, the first season NBA.com has them for every game. Counted from every regular-season box score in those
  seasons, for players whose whole NBA career is in them: a player who debuted before 1973-74 (Chamberlain, Abdul-Jabbar)
  is not, and a player from the ABA is counted from his first NBA game. Under 0.325.0, for one evening, every place said
  "since 1996-97"; Wembanyama's 5,000 points in 205 games was 5th by that count and is 11th by this one.
- Its status note is the element with id `cc-bridge-note`.
- It does not repeat a card NBA Live already makes, and no card says "N to go".

### The files it downloads

All under https://campgambino.github.io/nba-command-center/ . Each is optional except `data/watch.json`; without one, the
cards built on it are not made. The fields read from each are in [DATA.md](DATA.md).

| File | For |
|---|---|
| `data/watch.json` | Chases and passes from the teams' game notes (the main file) |
| `data/tonight.json` | Each game's storylines before tip-off (`lines` for the page, `cards` for the pre-game cards); the big names |
| `data/records.json` | Career records: all-time lists, round numbers, franchise and NBA Cup marks |
| `data/flowstats.json` | This season's best quarters and halves, foul trouble, leads lost; `quarterTop`, the best quarters since 1996-97 through last season (v90) |
| `data/teammarks.json` | Each franchise's single-game team marks |
| `data/teamlive.json` | The NBA's team marks this season with the list behind each (`lists`, v81: the back of a season-mark card), and the runs tonight's games can end |
| `data/cupbests.json` | The NBA Cup's single-game marks, by round |
| `data/christmas.json` | Christmas Day (v96): the NBA's Christmas guide's lists through last Christmas, every current player's Christmas line, this season's 12/25 box scores once played; the bridge uses it on a 12/25 slate only |
| `data/oddlive.json` | Odd stat lines: the counts |
| `data/linerare.json` | Rare stat combinations |
| `data/featlive.json` | Career feat boards and live streaks |
| `data/combobook.json` | NBA Live's "only player" lines, with everyone the box scores show has done them |
| `data/injuries.json` | Tonight's injury report: who can't check in. Since 0.333.4 the file can carry `carried` (players a team with no report in yet listed Out for each of its last two games and who played in neither); the bridge reads `players` only, as before |
| `ref/team-flow-history.json` | Leads lost and comebacks since 1996-97 |
| `ref/nba-single-game-bests.json` | The NBA's all-time single-game lists |
| `bridge/version.json` | The newest bridge's version number |

A test kit that captures the Command Center's files for a replay needs all fifteen.


### `data/nbalive.json` (0.370.29; NBA Live's ask and the user's calls, 12/19)

What NBA Live took from Hoops Junkie and reads here first. Built by every site build; each block has its own date, and a
block that could not be read keeps the last copy, so a block can be older than `generatedAt`.

- `generatedAt`, `today` (the slate's date, Eastern), `through` (the hustle block's last game day).
- `nbaIds`: `{ built, date, games: { "<ESPN event id>": "<NBA game id>" }, missing? }`. Tonight's games, paired by the two
  teams with NBA.com's daily lineups file. **NBA.com posts that file on the day of the games (on 12/19 it was not there at
  1:14 AM ET), so the block is absent or yesterday's until a build after it is posted; check `date === today`.** `missing`
  lists a game NBA.com's file does not have ("UTA@BOS").
- `hustle`: `{ through, source, teams: [{ team, g, charges, chargesPg }] }`, charges drawn from NBA.com's hustle box
  scores, most first; `g` is the games with a hustle box score. Through the night before (the overnight pull).
- `advanced`: `{ through, asOf, source, computed: { teams: [...], players: [...] }, teams: [...], players: [...] }`
  (0.370.30). From NBA.com's Advanced dashboards, read by the overnight run (about 4:25 AM ET) and by one retry about
  12:30 PM ET when the morning's file is missing. `asOf` is when NBA.com was read; `through` is the game day the numbers
  run to (the day our game counts equal NBA.com's; null when they do not line up). **Every percentage is per 100** (58.1).
  - `teams` (30, by code): `team, gp, pace, offRtg, defRtg, netRtg, tsPct, efgPct, rebPct, orebPct, astPct, tovPct, astTo,
    fg3aRate, ftRate, rank: { the same names }`. Ranks are NBA.com's own, but `rank.fg3aRate` and `rank.ftRate` are ours
    (1 = highest of the 30).
  - `players` (most minutes first): `nbaId, espnId, name, team, gp, mpg, offRtg, defRtg, netRtg, tsPct, efgPct, usgPct,
    astPct, rebPct, stlPct, blkPct, tovPct, astTo, per`. No ranks. Ratings are on-court. `espnId` is matched by name
    (the two sites share no id): the whole name first, then the name without a generational suffix (0.370.38: "Bobby
    Portis Jr." is ESPN's "Bobby Portis") when that is one man on each side; null for a name two players share.
  - `computed` names what is worked out here from box totals and not NBA.com's: teams `fg3aRate` (FG3A/FGA x 100) and
    `ftRate` (FTA/FGA x 100); players `per` (Hollinger's, league average 15 by minutes, a traded player measured against
    his team now), `stlPct` and `blkPct` (Basketball Reference's forms).
- `offFouls`: `{ through, source, teams: [{ team, g, offFouls, chargeFouls, offFoulsPg }] }` (0.370.31; charges
  counted since 0.370.35). Offensive fouls committed, most first, counted from ESPN's play-by-play: every play ESPN
  types "Offensive Foul" or "Offensive Charge" (ESPN files a charge under its class "other", not "foul"), given to the
  team that committed it; `chargeFouls` is how many of them were charges. The "Offensive Foul Turnover" ESPN writes
  beside each is not counted. `g` is that team's finished games with plays on file; `through` is the last of them. It
  can run a day ahead of `hustle`.
- `hustle.missing` (0.370.35), only when there is one: games NBA.com had no hustle box score for when they were read,
  as "2026-12-18 OKC@CHA". Late games are often not up by the overnight pull; they are read again on the next pull.
  `g` is the games counted, so compare it with games played.
- Not in the file: technical fouls (the user, 12/19: rescinded ones would make some totals wrong).

**What NBA Live reads from this file (NBA Live 2026.12.19.1, its note of 12/19; tell its chat through the user before
changing any of it; held by a test):**
- `advanced`: `through`, `asOf`, `computed`; `teams`: `team, gp, pace, offRtg, defRtg, netRtg, tsPct, efgPct, rebPct,
  astPct, tovPct, astTo` and `rank` under the same names; `players`: `nbaId, espnId, name, team, gp, mpg, offRtg, defRtg,
  netRtg, tsPct, efgPct, usgPct, astPct, rebPct, stlPct, blkPct, tovPct, astTo, per`. It uses these numbers when
  `advanced.through` is last night or later; when it is older or null it also asks Hoops Junkie and takes whichever counted
  more games (a tie goes to this file). Its Leaders > Advanced list keeps players with 70% of their team's games and 15+
  minutes a game, so `gp` and `mpg` decide who is listed. Not used in the playoffs.
- `hustle`: `through`; `teams`: `team, g, charges, chargesPg`.
- `nbaIds`: `date`, `games` (used only for a game on that date).
- `offFouls` (read since NBA Live 2026.12.19.2, its note of 12/19, 1:58 PM): `through`; `teams`: `team, g, offFouls,
  offFoulsPg`.
- Not read (nothing in NBA Live shows them; ours to keep or drop): `chargeFouls`, `hustle.missing`, and a team's
  `orebPct`, `fg3aRate`, `ftRate`.
- From the bridge: `window.CC_BRIDGE.state.connected` (true once the bridge has found NBA Live's functions and games)
  and `window.CC_BRIDGE.state.wrongNight` (null, or the date of the files when they are another night's). NBA Live's own
  team record card waits one read while the bridge is connected and on tonight's files. Keep both names.
- From the bridge, since NBA Live 2026.12.20.2 (its note of 12/19, 9:42 PM): `window.CC_BRIDGE.state.xmas`, the
  `data/christmas.json` file as read (null when it isn't there or isn't valid: `v === 1`, `singleGame` and `players`),
  and in it `singleGame[stat].rows` for `pts`, `3pm`, `reb`, `ast`, `stl` and `blk`. On a 12/25 slate NBA Live's six
  Christmas single-game record cards step aside for the bridge's `cc-xmas-all-…` cards when `state.connected` is true,
  `state.wrongNight === null` (strictly: it is undefined until the first read with the files) and that stat's rows
  are there; otherwise NBA Live's own card shows. Keep `state.xmas` the file as read, and these keys.
- From the bridge, on a 12/25 slate (NBA Live's ask of 12/20, agreed): the card key `cc-xmas-td-<ESPN player id>`
  (one a player, no game id in it). NBA Live's own TRIPLE-DOUBLE card stands down while that key is in
  `ALERT_STORIES`. Keep the key. Since NBA Live 2026.12.20.6 (its note, pasted 12/21): it stands down for that game
  only, ended or not, and comes back if the card goes; it reads the card's `gameId` (the game's ESPN id, as on every
  live card of the bridge's), so the card keeps `gameId`. Seen in its replay of Christmas 2025 on this code: the two
  never showed together (331 updates).

### `data/seasonlines.json` (0.370.37; NBA Live's ask with the user's go, 12/19)

Every player's box-score line in every game he played this season, so NBA Live runs its own "only player", "most X
without Y" and situational rules over them and need not read every player's Hoops Junkie game log. Written by every
site build from the store (ESPN's box scores with the corrections applied). **Tell NBA Live's chat through the user
before changing a field or the order of `cols`; held by a test.**

`{ generatedAt, today, through, games, players, cols, rows }`
- `through`: the last game day in the file.
- `games`: `{ "<ESPN game id>": [date, away, home, awayScore, homeScore] }`.
- `players`: `{ "<espnId>": name }`.
- `cols`: `["espnId", "game", "team", "starter", "min", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf",
  "pm", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]`; `rows`: one array in that order for each player in each game he
  played, games in date order.
- `team` is the site's code (as in `nbalive.json`); `starter` is 1 or 0; **`min` is ESPN's whole minutes** (the store
  keeps no seconds); `pm` is plus-minus.
- "Played" is the store's rule: minutes, or proof he was on the floor in a 0-minute line (30 such rows on 12/19). A
  DNP has no row.
- The regular season only: Cup group and knockout games count, the Cup Championship is not in the store. Each team's
  players' points add up to the score in every game (checked 12/19, 410 games).

## 2. Game Flow in a frame (the embed)

NBA Live opens:

```
https://campgambino.github.io/nba-command-center/gameflow.html?game=<ESPN game id>&date=<YYYY-MM-DD>&embed=1&from=nba-live
```

Only `embed=1` turns the embed on. Without it the page is the full site page, and `date=` is not read.

**What shows.** One game, drawn as NBA Live's own copy drew it (nba-live 2026.11.25.2; 0.279.0 and 0.281.0; the user, 12/7:
"the display needs to replicate the original substitution pattern … too narrow with all the extra columns and list of fouls
next to the name", then, with the frame beside the copy, "it still looks slight different than the original"): a name and a
track for each player, the lineup, runs and biggest-swing rows, the score-margin chart and the legend. Not shown inside the
frame: the MIN / PTS / +/- columns, the foul count beside a name (fouls are the ticks on the bars), and the row of controls
(the runs rule is always "unanswered", there is no "shade by +/-", and the refresh is NBA Live's `gf-refresh`). The table
of quarters under the legend is not shown either: the copy ended at the legend. The site header, menu, search, section tabs,
the season, team and game pickers and the footnote are hidden. Dark, on #0a0c10.

- **Colours (0.281.0).** A bar is ESPN's colour for the team, mixed toward white until it reads on the dark lane, as the copy
  did it: Golden State is gold, New Orleans' navy comes out a slate. The copy read ESPN's list of teams each time it loaded;
  the frame carries that list as it stood on 12/7/26 (`ESPN_COL` in `docs/gameflow.js`), so it asks ESPN for nothing more.
  The margin chart is filled with the colour unlifted, as in the copy. Two things are not the copy's: the square by a
  team's name and the legend's swatch show the bar's colour (the copy showed the unlifted one, which is all but invisible
  for a navy or black team), and two teams with one colour at ESPN (Detroit and New York) are told apart by the home team's
  alternate.
- **A game in progress (0.281.0)** is charted to its last play and the header says "in progress — charted to the last play
  (Q4 3:13)". Until 0.281.0 the page took every game as final and drew a game in progress out to the end of regulation.
  A play ESPN stamps 0.0 at the start of a quarter is not taken as the last play (0.282.0; NBA Live's watch saw the stamp
  on BKN @ CHI, 12/7, for 20 to 40 seconds): the chart ends at the game's own clock, or at the latest play that can be
  believed when there is none. The clock is the summary's `status.displayClock` and `status.period`, as NBA Live reads
  them for `boxAt`, with the status line ("11:57 - 2nd Quarter") as the backup (0.282.1). Seen again on NBA Live's watch
  of 12/8 (BOS @ ATL, the start of the 4th quarter): the newest play was stamped "Q4 0.0" for three minutes while
  `header.competitions[0].status.type.detail` read "11:58 - 4th Quarter" down to "9:42 - 4th Quarter" (`shortDetail`
  "11:58 - 4th"), the form the backup reads.
- **Runs (0.281.0).** Inside the frame a run is 10 or more unanswered points, the copy's rule; on the site's own page it is
  8. A run's box is never narrower than its label.

**`date=`.** The game's day. It picks which season's list to look in (October on belongs to the season that ends the next
year), so a game from an earlier season opens.

**Messages.** Only in the embed, and only with the window that holds the frame.

| Direction | Message | When, and what happens |
|---|---|---|
| out | `{ type: "gf-ready" }` | Once, after the season's list of games has loaded. Wait for it before sending anything. |
| out | `{ type: "gf-height", height }` | Whenever the page's height changes. `height` is a number of pixels, sent as measured: the page holds it to no range. Expect a small value while a game loads, then the full one. NBA Live accepts a height from 40 to 8000 px (the floor was 200 until NBA Live 2026.12.08) and ignores any other (under 40, over 8000, not a number): the frame keeps the height it has, which is 900 px when the frame is first made or the last height in range (its session, 12/7 and 12/8). The page's smallest state is taken now: when it has only words to show (a game that isn't in the list: 60 px, measured 12/7), the frame closes down to the words instead of keeping its last height. |
| in | `{ type: "gf-select", gameId, date }` | Switches to that game with no reload. A date in another season loads that season's list in the same page (a few seconds). |
| in | `{ type: "gf-refresh", gameId }` | Reads the game again and redraws. Acted on only when `gameId` is the game on screen, and at most once in 30 seconds. If the read fails, the drawing stays. |

- Outgoing messages are posted to `window.parent` with target `"*"`.
- Incoming messages are taken only when `event.source === window.parent`. The origin is not checked, because NBA Live is
  opened as a file and its origin reads "null".
- A game that is not on the season's list gets a short message in words. The embed never shows a different game in its place.
- A `gf-select` for another season's game sent before `gf-ready` is not honored.
- Nothing in the page stops it being shown in a frame.

These names and fields are fixed. A change to one is made on the user's word and written here in the same release.

## 3. The highs file NBA Live reads itself (`data/highs.json`)

https://campgambino.github.io/nba-command-center/data/highs.json , rebuilt by every build. NBA Live downloads it on its own
(the bridge does not read it) and takes its season highs, career highs and the NBA's season bests from it (the user's choice
of 12/5/26). The cards made from it are NBA Live's. Until 0.283.0 the file was on neither this page nor [DATA.md](DATA.md).

| Field | What it holds |
|---|---|
| `v` | `1` |
| `generatedAt`, `today`, `through` | When it was built; the day it was built for; the last game day in it. Every game in the file was played before `today` |
| `stats`, `careerStats`, `teamStats` | The stat keys of the season, career and team blocks |
| `players[<ESPN player id>]` | `n` name, `t` team, `gp` and `gpE` games (the NBA's count, ESPN's count), `last`, `rk` (1 = rookie), `cgp`; `s[stat]` and `c[stat]` = `[high, times reached, latest date, opponent]` for the season and the career; `vs[opponent][stat]` = `[high, times, latest date]` for players on tonight's teams; `lo.pts`, `lo.reb` = `[low, latest date, opponent]` |
| `best.player[stat]`, `best.rookie[stat]` | `[value, [[player id, name, team, date, opponent], …]]`: the NBA's best single game this season and everyone who has it |
| `best.team[stat]` | `[value, [[team, date, opponent], …]]` |
| `top.player[stat]` | (0.283.0) `[[value, player id, name, team, date, opponent], …]` |
| `top.team[stat]` | (0.283.0) `[[value, team, date, opponent], …]` |
| `allowed` | Career highs in points each team has given up, made for the site's ranked list |

Stat keys: `pts`, `reb`, `ast`, `stl`, `blk`, `fg3m`, `fgm`, `fga`, `fg3a`, `ftm`, `fta`, `tov`, `oreb`, `dreb`, `min` for players
(`stats`); a team has the same without `min`, plus `margin` (`teamStats`). Team codes are the NBA's (GSW, NYK, NOP, SAS, UTA,
WAS). A date is the game's day in Eastern time.

**`top`: the season's best single games, in order** (0.283.0; NBA Live's ask, the user's go 12/8/26). Before it the file
carried only `best`, the one top value, and NBA Live filled the lines under it from the box scores its page had watched, so a
night's 33 points could read as the season's 3rd-best game.

- The same stat keys and the same games as `best`: this season's regular-season games played before `today`, the NBA Cup
  Championship left out.
- High to low. Ten rows, plus every game tied with the tenth (`TOP_N` in `src/records/highs.js`). On 12/7/26 the lists ran
  from 10 rows to 31 (steals, where 23 games are tied at 5).
- A row is one game, so a player or a team can be on a list more than once.
- Among equal values the latest game is first. The rows at the top value are `best`'s holders, in `best`'s order. `best` is
  unchanged.
- A player's row is never a zero. Minutes are rounded to the whole minute, as in `best`.
- **A row does not say home or road** (neither does `best`): the opponent is a team code and nothing more. "vs" or "@" can't
  be written from it. NBA Live needs no such mark: a line of its season lists shows the value and the name (its session, 12/8).
- **Every game at or above a list's last value is in the list.** That is how a list is cut, and NBA Live may rely on it to
  show a list as it stood before an earlier night: leave out the rows dated on or after that night, and what is left is every
  game before it at or above the list's last value. A list cut that way can be shorter than ten rows, and it says nothing
  about games under that value. Checked 12/8/26 on the published file against the site's per-game team files
  (`data/teams/<team>.json`, 8,950 player lines): all 15 player lists, 230 rows, the same; a test repeats it on every run.
- **How NBA Live reads it** (its session's notes, pasted by the user 12/8/26; NBA Live 2026.12.08.2). It takes the block as
  it is and ignores it if the rows are not high to low, a date is after `through`, or a list's first value is not `best`'s
  (2026.12.08.1). It reads every row of a list; until 2026.12.08.2 it stopped at 40. Nothing here caps a list's length (the
  ties with the tenth are all listed). With no `highs.json` and no Hoops Junkie scan it fires no season-best card.
- **A past night.** When `through` is on or after the night on screen, NBA Live uses `top` and
  leaves out the rows dated that night or later. It checks a list's first value against `best` on the whole block before
  cutting. That night's own games come from the box scores, and it lists nothing below the block's last value. If no row is
  left after the cut, it takes no list from the file. Team lists are cut the same way; no card shows them.
- **What that rests on here.** NBA Live's own list (12/8/26). A change to any of the four is
  told to NBA Live's chat, through the user, before it is made.
  1. Every game at or above a list's last value is in the list (above).
  2. A list's first value is `best`'s: the rows at the top value are `best`'s holders.
  3. A row's date is the game's day on ESPN's scoreboard, in Eastern time. It is the Eastern day of the tip-off (`etDate` in
     `src/espn/parse.js`), for player and team rows alike. Checked 12/8/26 with `tools/check-top-espn.mjs --slates`, which
     reads ESPN's scoreboard for each day a row is dated: 435 rows on 46 days, every one a game on that day's scoreboard.
     NBA Live's session checked the player rows it uses the same morning (157, all there).
  4. `through` is the date of the latest game in the file. No row is dated after it. Every regular-season game that is
     final and dated before `today` is in the file (each build checks every team's record against ESPN's, `recordCheck` in
     `src/situations/results.js`, and says a game it lacks); of the games dated on `through`, the file has those that had
     finished when it was built (the midnight roll, below).

  The tests hold all four on the published file on every run: the dates and `through` against the site's per-game team
  files, the first values against `best`, and the games before 12/4/26 against what ESPN's game logs had.
- None of tonight's games are in the file, so the box scores NBA Live watches tonight still have to be added to a list.
- **The file moves to the next day at the first build after midnight Eastern** (12/8/26: built 12:07 AM, `today` 2026-12-08,
  `through` 2026-12-07). From then it holds the night's games that had finished by that build, while a late game can still be
  in progress. NBA Live 2026.12.08 keeps the earlier copy in memory and uses it for the night it fits; a page opened fresh
  after the roll has no such copy.
- Checked 12/8/26 against ESPN's game logs for every player on a list (`tools/check-top-espn.mjs`; 13 of the 15 stats, ESPN's
  log has no offensive or defensive rebounds): 208 rows, 92 players, none different, no game missing. The team lists were not
  checked against a second source; they come from the same box scores as `best.team`.

These names and row orders are fixed like the rest of this page: a change is made on the user's word and written here in the
same release.

### `data/stat-changes.json`: stat lines that changed after a game (0.319.0)

The user, 12/11, on NBA Live's proposal: "Yes on both". **From NBA Live 2026.12.14 (its note, pasted 12/14) there is no
STAT CORRECTION card** (the user's ruling of 12/13): NBA Live reads this file at load and every 30 minutes, with no
cards; a change that lowers a number lowers its season-best ledger and takes back record-book marks that game set; each
change is used once. **It relies on:** `v`, `changes[].scope`, `game`, `player`, `name`, `team`, `stat`, `old`, `new`,
and on a game row `away_pts`, `home_pts`, `old_away_pts`, `old_home_pts`; it maps this side's GSW, SAS, NOP, NYK, UTA
and WAS to ESPN's codes. Those names are pinned by a test (0.330.1). Two things about a row that "used once" has to
allow for, sent to its chat 12/14: a second change moves `new` in the same row and sets `last`, and a change taken back
leaves the row with `new` equal to `old`. Agreed field by field with NBA Live's session on
12/11; tell its chat through the user before a field changes.

```
{ "v": 1, "generatedAt": "…", "through": "2026-12-10", "nbaAsOf": "…",
  "changes": [
    { "scope": "player", "game": "401910055", "date": "2026-11-29", "away": "ORL", "home": "DET", "away_id": "19", "home_id": "8",
      "player": "<ESPN id>", "name": "Javonte Green", "team": "DET", "team_id": "8", "stat": "stl", "old": 3, "new": 2,
      "source": "espn-box", "seen": "2026-12-11" },
    { "scope": "team", "game": "…", "date": "…", "away": "…", "home": "…", "away_id": "…", "home_id": "…",
      "team": "DET", "team_id": "8", "stat": "stl", "old": 9, "new": 8, "source": "espn-box", "seen": "…" },
    { "scope": "game", "game": "…", "date": "…", "away": "…", "home": "…", "away_id": "…", "home_id": "…",
      "away_pts": 112, "home_pts": 108, "old_away_pts": 112, "old_home_pts": 110, "source": "espn-box", "seen": "…" } ],
  "flags": [ { "player": "<ESPN id>", "name": "…", "team": "CHI", "team_id": "4", "stat": "reb", "espn": 56, "nba": 55, "scope": "season", "seen": "…" } ] }
```

- **What a row is:** a line of a finished game that ESPN's box score now shows differently from what the site had
  stored. `old` is the value stored before the first change seen; `new` is ESPN's now. The site's own season totals
  and lists already use `new`.
- **`"scope": "player"`:** one row per player, game and stat. Stats: pts, reb, oreb, dreb, ast, stl, blk, tov, fgm,
  fga, fg3m, fg3a, ftm, fta, pf.
- **`"scope": "team"`:** one row per team, game and stat, for the 13 team totals the site stores (fgm, fga, fg3m,
  fg3a, ftm, fta, oreb, dreb, ast, stl, blk, tov, pf). No player field. **What a team row holds** (counted on 710
  team-games, 12/11): the rebound totals are the players' rebounds added up and do not include team rebounds; the
  turnover total does include team turnovers (it is above the players' sum in 392 of the 710). So the team-only share
  can be had for turnovers (team row minus player rows) and not for rebounds. A team row can be missing when ESPN
  changed a player's line and not its own team total.
- **`"scope": "game"`:** only when a final score changes: both new scores and both old ones.
- **Teams:** `team`, `away` and `home` are the NBA's three-letter codes (GSW, SAS, NOP, NYK, UTA, WAS, PHX); every
  row carries ESPN's team ids (`team_id`, `away_id`, `home_id`). Match a game by `game`, ESPN's game id.
- **A row that changes again** keeps `old`, updates `new` and gains `last`, the Eastern date of the latest change.
  **A change that goes back keeps its row with `new` equal to `old`**, so a card can be taken back.
- **`seen`** is the Eastern date the build first noticed the change, not the date the league made it.
- **A row stays 30 days** after `seen` (or `last`).
- **`flags`:** season totals where ESPN's box scores and NBA.com disagree, for the user to look at. They are never
  applied: the site stores ESPN's number. `espn` is the site's sum of ESPN's box scores, `nba` is NBA.com's total as
  of `nbaAsOf` (read once a night). Only players whose games played agree on both sides are compared.
- **How a change is found:** every finished game is read again once a day for 7 days (3 until 0.319.0); and once a
  day every player's season totals on ESPN's own list are laid against the stored games, with no age limit (a player
  who differs has his game log read, and the games that differ are read again). Last night's games are also read
  again on every build of the day, so a change in the first hours after a final appears here too; NBA Live skips the
  ones it already showed.
- **What it does not hold:** a wrong line in an earlier season, and a line where ESPN and NBA.com still disagree in
  one game (that shows only as a season `flag`).

## 4. What is not here

- NBA Live's own cards, records and lists are NBA Live's. The Command Center does not change them, except the two fields the
  bridge adds to the quarter card and the "only player" lines it corrects from `data/combobook.json`.
- Nothing on this site reads NBA Live's file.
