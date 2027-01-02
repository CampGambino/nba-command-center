/*
 * NBA Command Center -> NBA Live bridge.                                  version 12
 *
 * Add ONE line to NBA Live, just before </body>:
 *   <script src="https://campgambino.github.io/nba-command-center/bridge/cc-bridge.js"></script>
 *
 * What it does
 *   Loads the Command Center's Watch List (watch.json) and, every time NBA Live runs its
 *   alert checks, fires cards through NBA Live's own fireStory() for what NBA Live does
 *   not already cover:
 *     - chases and passes from the teams' game notes (franchise / NBA history),
 *     - stats outside NBA Live's career ladders (defensive rebounds, games, starts, ...),
 *     - a count note where the team's notes and ESPN disagree on a total NBA Live chases.
 *   Each card carries the pre-game chance and whether the item is verified or "review".
 *   Before tip-off (v2): each game's top 3 storylines from tonight.json (streaks on the line,
 *   runs leading the team, shooters near 50/40/90, team streaks, milestones in reach): the
 *   same lines as the Command Center's Watch List and the 3 PM Discord digest.
 *   During games (v3):
 *     - career records kept current by the Command Center (records.json): passing a name on the
 *       all-time lists (to 40th; points to 68th), round career numbers, franchise records, NBA Cup
 *       career marks on Cup nights; worded "for 26th all-time", "for the NBA Cup record";
 *     - the NBA's all-time single-game lists (ref/nba-single-game-bests.json): a player nearing or
 *       making a list (57+ points, 11+ threes, 38+ rebounds, ...), with his place among every game
 *       on it; on Cup nights also the Cup's own lists. NBA Live's own record cards (the top mark)
 *       are left to NBA Live;
 *     - (v4) each franchise's single-game records from its media guide (records.json franchiseGame):
 *       "6 from the Suns record (70, Devin Booker at Boston 3/24/17)", "ties/breaks the Suns record".
 *     - (v5) this season, from the Game Flow files (data/flowstats.json):
 *       a quarter or half among the season's 10 best by a player ("19 in the 3rd: the 4th-most in a quarter
 *       this season"), a team quarter among the 5 best;
 *       foul trouble (more fouls than the period number: 2 in the 1st, 3 by the half ...) and foul-outs, with
 *       how often it has happened to him this season;
 *       a starter still on the bench 3+ minutes after his usual return, or not out for the 3rd quarter when he
 *       nearly always is (worth a look for an injury);
 *       a 15-point lead with the season's record of leads lost and comebacks, and a 15-point lead lost;
 *       (0.59.1) a regular reserve 3+ minutes past his usual first check-in, and before tip-off a "foul watch" card for
 *       starters in early foul trouble in half their games or more.
 *     - (v12, 0.75.1; the user, 11/15: "did the importance factor get overlooked or am I running an older version of
 *       the program?") the status note ends with the running version, and when a newer bridge has been published
 *       (bridge/version.json, looked at with each data refresh) it says so and asks for a refresh: NBA Live loads this
 *       file once, when its page loads, so cards fired by an older copy stay until then.
 *     - (v11, 0.72.8; the user, 11/15, on "Will Riley — 14 points from 800 points career · importance 25": "maybe below
 *       30 doesn't make the cut. big names are exceptions, but I doubt i need to know when someone gets to 2,000 made
 *       baskets") a round number needs importance 30 for a card (was 15). A big name (tonight.json `stars`) gets one
 *       from 25, in points, rebounds, assists, steals, blocks and threes only. A round number from the career records in
 *       any other stat needs a club of 10 or fewer (4,000 offensive rebounds: nine players ever).
 *     - (v10, 0.72.4; the user, 11/15: "start checking around 20 points leads, and as the lead balloons, increase the
 *       check… it shouldn't actually show if no lead was lost at that amount. a 15-point lead is pretty common place")
 *       lead context starts at a 20-point lead and is measured in steps of 5 on the biggest lead of the game: up 25 it
 *       is about 25-point leads lost (and comebacks from 25 down), up 30 about 30. No card when nothing that size has
 *       been lost or won back this season, and a card from a smaller step is taken down.
 *     - (v9, 0.72.3; the user, 11/15: "make this clickable and flip over to see the list of top players this season
 *       while also accounting for any records that were also broken the same day… one of the alerts should be trimmed
 *       but both versions should still be tracked") the season cards flip to the season's list, with tonight's quarters
 *       from every game NBA Live shows in it, and the all-time record under it; places count tonight's too. While NBA
 *       Live's own QUARTER EXPLOSION card is up for a quarter, the season place and list are added to that card (its
 *       all-time list stays) and the separate season card is not fired; it shows only where NBA Live has no card.
 *       This is the one place the bridge adds to a card of NBA Live's: two fields, on its way through fireStory.
 *     - (v46, 0.208.9; the user, 12/1, of the chase rules: "For any other chase, move blocks and steals to 3 and threes and
 *       assists to 5") a chase's card shows within 3 steals or blocks (was 2) and 5 threes or assists (was 3 and 4), for
 *       passes and round numbers alike (NEAR_LEFT and REACH). Points (10) and rebounds (5; 4 for a lesser round number)
 *       are unchanged.
 *     - (v47, 0.211.0; the user, 12/2: "I am comfortable moving the year on the cards for more accuracy"): the rare-line
 *       cards' counts reach 1976-77 (NBA.com's game logs before the box-score archive); each combination says its own start
 *       ("since 1976-77", or "since 1983-84" for one with steals or blocks), and the back says "box scores", not "ESPN box scores".
 *     - (v48, 0.212.0; the user, 12/2, shown the season replayed with them: "yes to the nba live cards"): the rare-line card
 *       checks all twenty threes of points, rebounds, assists, threes, steals and blocks (was five), so "15 rebounds, 8
 *       threes and 5 steals" is carded. One card a player as before; the rules are linerare.js's (bundled below).
 *     - (v45, 0.208.8; the user, 12/1, of Klay Thompson's chase of Ray Allen for 3rd in threes: "for milestones like this
 *       one, i should be notified earlier. it's a top-5 all-time mark, so waiting until he's 3 away doesn't offer much
 *       prep") a pass into the top 5 of an all-time list in the six main stats (EARLY_PLACE) shows from the start of his
 *       game (a starter at tip-off, anyone else once he checks in), however far off and whatever the pre-game chance,
 *       and ranks above the night's other chases, when one big game can get him there (EARLY_REACH: 10 threes, 45 points,
 *       20 rebounds, 15 assists, 6 steals, 7 blocks; LeBron James's 12 steals from Gary Payton's 5th waits). Every other
 *       chase still waits until it is near (v43, v44).
 *     - (v44, 0.208.7; the user, 12/1, with Klay Thompson 6-for-11 from three in the 3rd quarter, 3 from passing Ray Allen
 *       for 3rd all-time: "i dont see the alert for klay thompson about to pass ray allen in career threepointers") the
 *       pre-game chance (MIN_CHANCE) no longer holds back a mark the player has come within NEAR_LEFT of: it was 0.2%
 *       before tip-off (9 threes) and was never looked at again. Further out, it still keeps long shots off the board. A
 *       mark in reach ranks as if even odds (NEAR_RANK), so a surprise night isn't cut by the per-game cap. On an
 *       all-time, franchise or Cup board, tying the next name is its own card ("ties Ray Allen (2,973) for 3rd
 *       all-time · 1 more passes him").
 *     - (v42, 0.180.0; the user, 11/28: "start Jokic alert at 16. keep hart, giddey and doncic at 15"; and of Cooper
 *       Flagg's 34-7-8 with 5 steals and 4 blocks, "About 1.6 a season": "why werent steals and blocks considered") the
 *       own bars are the user's by name (Jokić 16; no rule). An odd line's stat row adds STL, BLK and 3PM when the line
 *       names them. A line with 4+ in all five columns is counted as HIS line (the games with at least his five
 *       numbers, oddlive.json `x5`), not as the rule's floor.
 *     - (v41, 0.179.0; the user, 11/28, of "Nikola Jokic — 15 assists by a center · The 39th since 1993-94": "jokic is
 *       the outlier for center assist odd line … recalibrate where to start the alert for jokic") an out-of-role odd line
 *       a player makes a habit of starts at his own bar (oddlive.json `own`, from the build): Jokić's at 18 assists.
 *       The small print is then his own count ("his 6th game of 18+ (career high 19)").
 *     - (v40, 0.178.0; the user, 11/27, of Trey Murphy III's 6 steals as "CUP LIST … tied for the 4th-most" and
 *       "1 FROM THE CUP RECORD": "these are the same thing") a game that is on the Cup's or the playoffs' single-game
 *       list AND inside the countdown to its record is one card, the countdown, with his place on the list in it and
 *       the list on its back. The list card comes alone only when he is not that close, or once he ties or passes.
 *     - (v39, 0.175.0; the user, 11/27: "because these alerts only show pregame and are for the games tonight, no need
 *       to display the text for tonight's storyline and (pre-game)") a pre-game card's small print is "Command Center" only.
 *     - (v38, 0.169.0; the user, 11/26: "Top 5 for franchise should work") a pass on a franchise list gets a card to
 *       5th place in points, rebounds, assists, steals, blocks and threes (it was 3rd); other stats stay at the top 2.
 *       The card names the place: "passes P.J. Washington Jr. (#5) in franchise history".
 *     - (v37, 0.168.0; the user, 11/26, with "25+ points in 13 straight games" beside NBA Live's own "7 straight 30-point
 *       games": "why two alerts? and the explainer text in the top alert isn't needed"; "the leaders for 20+ points and
 *       10+ points should get updated when they extend the streak"; "made three streak can start at 50. double-double
 *       at 10. 30+ points at 5 and each game after"; "Keep curry at each game") STREAKS: while one of NBA Live's own
 *       streak cards is up for a player in a game, the bridge adds no every-game "extended" card for him (a round mark
 *       of a long run, the league leader's card, "in danger" and "ends" still show). The league's longest active run of
 *       10+ points and of 20+ points is carded every game it grows, from half the kind's bar, and says it is the longest
 *       active run. The bars for a made three (50), a double-double (10) and 30+ points (5) are the user's. The card's small
 *       print is "Command Center" and no more.
 *     - (v36, 0.166.0; the user, 11/25, with two cards for Karl-Anthony Towns's double-doubles and one for "Kyle Kuzma —
 *       10+ points in 6 straight games": "why did I receive both alerts?", "a six game streak of 10+ points doesn't
 *       warrant an alert … maybe when they approach 75 or 100 straight games … very notable if a player is close to not
 *       extending the number late in the game … sliding scale if you will") STREAKS ON A SLIDING SCALE. A run gets a
 *       card only once it is as long as the 50th-longest run of its kind in the box scores since 2016-17 (featlive.json
 *       gives each run its bar: 82 games for 10+ points, 41 for 15+, 21 for 20+, 6 for 30+, 11 for a double-double).
 *       Every player's runs are followed, across seasons, not only the ones the notes name. From the bar on: "in danger"
 *       in the last 6 minutes while tonight's line is short, "ends" at the final, and "extended" when it reaches the bar
 *       or a round mark past it (every game where the bar is 12 or under, every 5th to 39, every 25th above). One card
 *       a player: the run furthest past its bar, the others in the small print. Where NBA Live's own card already tells
 *       the run ("21 straight double-doubles"), the bridge says nothing. A notes run with no bar is not carded.
 *     - (v35, 0.150.0; the user, 11/24: "you can remove the odd-line card disclaimer if there isn't any concern") the
 *       odd-line card's back no longer ends "… of games not on file": every regular-season game since 1993-94 is on file.
 *     - (v34, 0.142.7; the user, 11/23: "i dont need a javonte green alert for passing active list … they all move up one
 *       game at a time") Games played: no pass cards, a card on every 50th game only. A few seconds on the floor with 0
 *       minutes and an empty line counts as a game when the play-by-play shows him, so "ends" doesn't fire on it.
 *     - (v33, 0.142.6; the user, 11/23, with San Antonio's consecutive-games table: "maybe it can be tested against the box
 *       scores to confirm the length") Games played: the longest active runs from our box scores (Bridges was one short
 *       until 0.142.7: his debut, 0 minutes). "Ends" at the final when he didn't play.
 *     - (v32, 0.142.4; the user, 11/22: "the explanation has way too much text … make them clickable and provide list of
 *       names or dates on the reverse side for the odd line alerts") Odd lines: the front says how often in a few words
 *       ("About 23 a season", "The 10th since 1993-94"; the grade words are gone); the back has the count, the five
 *       latest (date, name, what he did) and what the count rests on.
 *     - (v31, 0.142.3; the user, 11/22: "cooper flagg is in his second year") A list limited to a kind of player ("MOST
 *       REBOUNDS BY A TEEN, NBA HISTORY") says so on its card ("rebounds by a teen") and never shows the all-time board on
 *       its back. NBA Live had said Flagg "passes Andrew Bynum (#5) in NBA history (rebounds)".
 *     - (v30, 0.142.1; the user, 11/22: "Sure") A board from our own box scores: 25 points, 5 threes and 3 blocks since
 *       1993-94 (Wembanyama 15). Its counts can be short where our box scores miss games ("8+" on the card's back); the
 *       rules never pass, tie or place a player against such a count. The card names its source per board.
 *     - (v29, 0.142.0; the user, 11/21: "proceed with your suggestions") CAREER FEATS: the all-time boards the user sent
 *       (30-10-5, 25-10-5, 30-10 both ways, 40-point games, 30-point triple-doubles, 35 points with 5 threes, 5-block
 *       games, 15-15-15 and four more; Basketball-Reference through 11/19 plus our box scores since, featlive.json). A card
 *       when tonight's line qualifies and moves the player on the list (passes or ties a name, or adds to his record);
 *       "on the verge" from the 3rd quarter when one stat is a step short. A board with a ceiling (10-10 with single-digit
 *       points) only late, as it stands. STREAKS: runs the teams' notes name and our box scores confirm (Towns's
 *       double-doubles, Garland's 5+ assists), and Curry's made-three run on the all-time list: extended, in danger in the
 *       last 6 minutes, ended at the final. Team runs from the notes (wins over one opponent, 100+ against one, wins when
 *       holding a team to N or fewer) the same way. All-time points: a card for a place in the top 50 and for entering
 *       the top 100, 75, 50 or 25 (51st-100th otherwise is a site line only, never a card here).
 *     - (v28, 0.141.18; NBA Live's security check, 11/21) ?cc= is taken only when it is "off", an https address under
 *       the Command Center site or a relative .json path; any other is refused (said in the note) and the site is used.
 *       The odd-line and rare-combination rules are compiled into this file (tools/bundle-bridge-rules.mjs) instead of
 *       being downloaded from beside the ?cc= address and run with new Function: the bridge downloads data only.
 *     - (v27, 0.141.17; the user, 11/21: "flagging this stuff in real time in the nba live app", "should warn ahead of
 *       time", "five or fewer") RARE COMBINATIONS: a player's line that, in every column of a combination (points /
 *       rebounds / assists; points / threes / assists; rebounds / blocks / points; steals / blocks / points; assists /
 *       steals / points), has been matched or beaten in 4 or fewer regular-season games since 1993-94, so tonight's is one
 *       of five or fewer: "🦄 ONE OF ONE … 52 points and 24 rebounds: no one else has done that since 1993-94", with who
 *       did it before. Only the stats that matter are named; a line rare in one stat alone is left to the single-game
 *       lists. Points on few shots can be undone by a miss, so it waits for the final five minutes ("as it stands") and is
 *       greyed if undone. "👀 ON THE VERGE" while live when a small step would get there (5 points, 2 rebounds or
 *       assists, 1 three, steal or block); the card replaces it, and it is taken down if the game ends first. The counts
 *       are linerare.json, the rules lib/situations/linerare.js (read as text). Not in the playoffs.
 *       (v54, the user, 12/3: "Whole line check if it makes the line rarer": four or more notable stats are also counted
 *       together at his own numbers, and lead the card when that is rarer than any three. Also v54: a player's own
 *       back-to-back, 🔁, from tonight.json `ownRuns`; and NBA Live's own "only player" lines get the players the box
 *       scores add, from combobook.json. See each function.)
 *     - (v56, 0.229.0; the user, 12/3, of "James Harden — 2 60-point games from passing Damian Lillard (#3)" in the first
 *       minute of his game: "this is defintely way too early to display this. yes he is one game away, but it's also 60 points
 *       in a game and he needs to do it twice. let me know once he's about to pass him, meaning he's one game away and at about
 *       55 points in that game") a mark counted in games of a feat (60-point games, 10-assist games, triple-doubles, games
 *       played) gets a card only when tonight's game is the one that gets him there and his line is a step from the feat
 *       (GAME_STEP: 5 points, 2 rebounds or assists, 1 three, steal or block: the 👀 ON THE VERGE distances). The card then
 *       says how far his line is from the feat. Two or more games away it waits for another night.
 *     - (v65, 0.254.0; the user, 12/5: "do the worst or best for any team this season: similar to player best this
 *       season. Team streaks ending is fine. I prefer a heads up if these are alert cards. Maybe on track display in the
 *       last 2:30 if current marks meet the criteria"). From data/teamlive.json (src/records/teamlive.js):
 *       📊 the most or fewest by any team this season in a game (points, rebounds, assists, steals, blocks, threes, field
 *       goals, free throws, offensive rebounds, turnovers, field-goal and 3-point percentage, margin of victory): 👀 ON
 *       TRACK in the last 2:30 of the 4th or an overtime when tonight's number already passes or ties the mark, the card at
 *       the final. Tonight's finished games count toward the mark. Not where a franchise or NBA record card (ours or NBA
 *       Live's) has the same stat for the same team.
 *       (v81, 0.317.0; the user, 12/11, after two of these on a 13-game night: "did this not fire correctly? … I can't find
 *       the alert … there is no reverse side showing me the season highs", then "go"): the heads-up and the final card
 *       are ONE card under one key (cc-sm-<game>-<team>-<most|fewest>-<stat>; the "-ontrack" key is gone), changed in
 *       place at the final and kept where it went up; a count already past the mark says "already the most …" under
 *       📊, not 👀 ON TRACK; and the back lists the season's best with tonight's line in its place (teamlive.json `lists`).
 *       🧊 TEAM STREAK ENDS for a team's winning or losing streak (5+), home or road streak (6+), streak against tonight's
 *       opponent (6+) or the road team's streak in tonight's building (5+), with ⏳ STREAK ON THE LINE in the last 2:30 when
 *       the score says it would end. One card a team; a head-to-head streak told once, by the team ending it; not where
 *       the game notes' streak card (v29) has the same one. The heads-up comes down if the streak survives.
 *     - (v64, 0.250.0; the user, 12/5, of Game Flow's assist network: "No need for round number on assist network but
 *       the rest reads good"): 🤝 TOP DUO when a passer-to-scorer pair takes the NBA lead in assisted baskets during a
 *       game (flowstats.json `duos`, the season's top pairs from the Game Flow files, plus tonight's assists read from
 *       the play-by-play text, "(Name assists)", matched to his team's box score by name). Not for a tie, not for a pair
 *       already in front.
 *     - (v63, 0.249.0; the user, 12/5, of NBA Communications' "Tonight marks the Hawks' eighth win this season after
 *       trailing by double digits, an NBA high": "Was this tracked and identified in the command center?" It was only
 *       counted on the Game Flow page. "You can build all three suggested"): at the final, a win after trailing by 10+ or a
 *       loss after leading by 10+ that gives a team the NBA high in Game Flow's count, or ties it: "🏆 NBA HIGH · ATL won
 *       after trailing PHI by 13: its 8th win this season after trailing by double digits, the most in the NBA (next: DET,
 *       PHI, 7)", with where it stands since 1996-97 (ref/team-flow-history.json): "tying PHX (2002-03) for the most
 *       through 22 games since 1996-97". The margins are NBA Live's (the biggest lead each side had, as the lead cards).
 *     - (v62, 0.248.0; the user, 12/5: "Anyone on the injury report as out shouldn't appear as has checked on because
 *       they wouldn't be able to", and 17+ minutes; "I like the suggestion for foul trouble of spot starts don't count but
 *       regular starters do"): 🔄 HASN'T CHECKED IN only for a reserve averaging 17+ minutes, and never for one tonight's
 *       injury report (data/injuries.json, the newest report) lists as Out. ⚠️ FOUL TROUBLE counts a player who starts half
 *       his games or averages 25+ minutes; starting tonight alone no longer makes him a regular. On five 10+ game nights:
 *       HASN'T CHECKED IN 29.6 a night to about 5.8, FOUL TROUBLE 20.6 to about 16.8.
 *     - (v61, 0.247.0; the user, 12/5, on how often each card fires: "Can wait 4.5 minutes. Meet in the middle"):
 *       🔄 STILL ON THE BENCH (and a starter sitting on fouls) waits 4:30 past his usual return, was 3:00 (on five 10+
 *       game nights: 14.2 cards a night to 6.4). 🔄 HASN'T CHECKED IN keeps 3:00 (LATE_IN).
 *     - (v60, 0.246.0; NBA Live v2026.12.05 asked, for the user's League Alerts: "1. Chase cards … add a field … chase:
 *       { stat, need, name } … NBA Live keeps a chase card on top only while that player is on the floor and the need is
 *       within 10 pts / 5 reb / 4 ast / 3 threes / 2 stl or blk. 2. Then … drop the 'N TO GO' wording … The user's rule
 *       is no 'N to go' text on any card. Show tonight's number and the mark instead"): every card counting down to a
 *       mark carries `chase` (career passes and round numbers, the notes' chases, a career feat or rare line on the
 *       verge, the NBA Cup/playoff, arena and team single-game records) when its stat is one of the six; the headline
 *       names the mark ("📈 PASSING J.R. SMITH", "📈 23,000 POINTS", "👀 ARENA RECORD WATCH") and the stat line gives
 *       tonight, the total and the mark ("2 3-POINTERS TONIGHT · 1,926 CAREER · 1,930 J.R. SMITH (25TH)"). "N short of"
 *       (STREAK IN DANGER) and "N more … would make it" (on the verge) are left as they were.
 *   v105 (NBA Live's note of 12/21 with JJ's go: "no 'N to go' on any card, in any wording, and that includes your cards"):
 *       those three now say tonight's number and the mark too: STREAK IN DANGER "12 points and 7 rebounds, needs a
 *       double-double for 16 straight games"; the feat ON THE VERGE "at 27 points: his 157th 30-10-5 game, tying …"; the
 *       odd-line ON THE VERGE "at 11 assists: 34 points, 19 rebounds and 13 assists has been done once since 1973-74". A
 *       stat line's word is singular for a count of 1 ("1 STEAL TONIGHT", "1 3-POINTER TONIGHT").
 *   v107: one more that v105 missed, the made-shots run ("🎯 13 STRAIGHT MAKES … 1 more ties the longest run in the NBA
 *       this season (14, …)") now says "chasing the longest run in the NBA this season (14, …)"; and the single-game
 *       list card's "N from the … list" branch, which could not show since 0.63, is deleted (NBA Live, 12/22).
 *     - (v59, 0.245.1; the user, 12/4: "disregard the wiggins alert that didn't spawn. that belongs to the nba live
 *       tracker"): v58's card for a player outscoring the other team in a quarter or half is taken out; NBA Live will have
 *       its own. The counts stay on the site for it: ref/quarter-outscored.json and flowstats.json `outscored`.
 *     - (v57, 0.231.0; the user, 12/4, of "Darryn Peterson (UTA) — 6 blocks by a guard · The 19th since 1993-94": "we have
 *       data from 1973. we should be checking across the board instead of limiting us to 1993") a line that needs a
 *       position counts from its stat's first season: a guard's blocks from 1983-84, a guard's rebounds and a center's
 *       assists from 1973-74, a center's threes from 1979-80. Only the bundled rules and the data changed; lines that
 *       need a starter, a turnover or a 0-minute entry still say 1993-94 (NBA.com's older box scores lack them).
 *     - (v55, 0.228.0; the user, 12/3: "we have data back to the 70s. why is this checking only until 1993-94. find where
 *       else that is the case and rectify") an odd-line card counts from its line's own first season on file, 1973-74 at
 *       the earliest, and says that season (oddlive.json: each level's sixth and seventh entries; the rules' shortNote
 *       and note read them). Lines that need a position, a starter, a turnover or a 0-minute entry still say 1993-94.
 *     - (v26, 0.123; on the user's go, 11/19) the odd-line card's last words say what its count rests on, per kind of
 *       line: "ESPN and pbpstats box scores, under 1% of games not on file", or, for the six lines that need a turnover
 *       or a foul, "ESPN box scores, about 3% of games not on file" as before. Nothing else about the card changes.
 *     - (v25, 0.119; the user, 11/19: "the depending on zero is a good one to flag in the final five minutes… if it
 *       doesn't ping until the end of the game, it could get lost if it's immediately deactivated. The others seem fine")
 *       ODD LINES: a player's line with an odd shape (30 points and no free throw attempt, no field goal on 10 shots, a
 *       guard with 15 rebounds, 5 blocks and no rebound…), with how often it has happened since 1993-94. A line that can
 *       only grow fires the moment it is true. A line one play can undo fires in the final five minutes of the 4th
 *       quarter (any time in overtime) as "AS IT STANDS", is greyed if it is undone, and stays at the final. (v53, the
 *       user, 12/3: "yes wait": "in the box score without a minute played" is said at the final only; it is true of
 *       anyone who has just checked in.) The rules
 *       are the Command Center's own (lib/situations/oddlines.js, read as text); the counts are oddlive.json. Not in
 *       the playoffs or a game that counts toward no book. One card a player (his rarest line leads; others follow in the
 *       small print). Where NBA Live has its own card for the same thing (a no-make or no-miss streak near a record,
 *       turnovers) this one stands aside, and a number far above his own average is left to NBA Live's high cards.
 *     - (v24, 0.109; the user, 11/18: "you may proceed with team record cards, but I am concerned that not all of the stats
 *       are factual given the errors already spotted") each team's single-game TEAM marks from its media guide
 *       (teammarks.json): a team total that ties or passes its franchise mark (most, live; fewest, at the final), one that
 *       is close to a "most", and the most or fewest by an opponent. An NBA record is said first, and where NBA Live has
 *       its own card for that league mark the franchise card only notes it. The small print says what backs the number:
 *       a second source by name, or "guide only".
 *     - (v22, 0.104; the user, 11/18) a foul's time no longer counts ESPN's "offensive foul turnover" line as a foul
 *       (Luka Doncic's 4th foul was shown at the time of his 3rd), and the back of the foul trouble card no longer
 *       prints the rule ("more fouls than the period number…").
 *     - (v8, 0.72.2; the user, 11/15) foul trouble only for tonight's starters, players who start half their games or
 *       more, and players averaging 25.0 minutes or more ("no need to send foul trouble alert for a player coming off
 *       the bench unless they are typically a starter or average at least 25.0 minutes per game": Josh Green, 4 starts
 *       in 11 games); and a milestone or record card that a later stat change undoes says so ("TAKEN BACK") instead of
 *       quietly going back to a countdown, or staying up as reached once the game is final.
 *     - (v7, 0.72.1; the user, 11/15: Thybulle and Miles Bridges opened the 3rd, sat at 6:53 and were carded "didn't
 *       start the 3rd") "not out for the 3rd" only for a starter the play-by-play hasn't shown on the floor in the 3rd at
 *       all, and "still on the bench" only for one who hasn't been back since he first sat.
 *     - (v6, 0.71) a defense's first 30-point game allowed this season, when it's the only team (or one of three) that
 *       hadn't allowed one (the user, 11/15: the Celtics); the same for 40 when two teams or fewer hadn't. From
 *       tonight.json's defense counts.
 *
 * What it never does
 *   - change NBA Live's own checks or data, or its cards beyond the one addition above (v9);
 *   - throw: if NBA Live's hooks (fireStory, runAlertChecks, GAMES) are missing or renamed,
 *     it shows a small "Command Center: not connected" note and stays idle.
 *
 * Options (URL): ?cc=<watch.json address under the Command Center site, or a relative .json path>   ?cc=off  (disable)
 *                ?ccboxat=off (v72: don't use NBA Live's game.boxAt; time the box-score cards by the scoreboard, as before v72)
 *                ?ccsend=all  (v70: send every standing card to NBA Live on every cycle, as before v70)
 *                ?ccprepass=off (v76: no pass of NBA Live's checks when the files load before the first tip)
 *                ?ccclock=off (v80: don't mind a clock that is minutes past the newest play, nor one that has gone back)
 *                ?cchold=off  (v68: don't wait for a second read before a stat card or a retraction; v69: nor mind a
 *                              box score that doesn't add up to the score)
 */
(function () {
  "use strict";
  var VERSION = 128;
  // v124 (the user, 12/30, of a card's back with his row in bold among ten names: "I need a differentiator for the player for
  // whom the card is about. otherwise, they blend into all the other names and its not obvious"; shown gold with a bar and a
  // tinted band: "the image suggested changes are good"): one style for his row on every back.
  var ME_ROW = "font-weight:700;color:#f2c14e;background:rgba(242,193,78,.13);box-shadow:inset 3px 0 0 #f2c14e;padding-left:8px";
  // v125 (the user, 12/31, of "25. Donovan Mitchell · 1,930" in gold under the top five and the dots: "I don't need a golden
  // highlight for the active player if they are not in the main list. the example I asked for before was because the active
  // player blended in with the rest of the list. in this example, the elipses partitions the main list from the active
  // player"): a row the dots set apart is bold only, as before v124; gold is for a row among the list's rows.
  var ME_APART = "font-weight:700";
  var COUNT_REACH = 0.05;   // v125: a COUNT CHECK card needs this chance of the milestone tonight (Claude's), or half of what he needs already in hand
  var DEFAULT_URL = "https://campgambino.github.io/nba-command-center/data/watch.json";
  var REFRESH_MS = 15 * 60 * 1000;
  // Editorial gate, in NBA Live's spirit ("a rung nobody celebrates produces a card nobody wants"):
  var SETTLED_MS = 10 * 60 * 1000;   // v88: how long a settled season-best card stays in the top tier (NBA Live's own hold is 10 minutes)
  var MIN_CHANCE = 0.10;      // pre-game chance tonight needed to take a card while live
  // v43: how close to a mark a player has to be before its card shows while live (3 for threes, the user's number; the
  // rest scaled to how often each stat comes in a game).
  // v46 (the user, 12/1: "move blocks and steals to 3 and threes and assists to 5")
  var NEAR_LEFT = { fg3m: 5, stl: 3, blk: 3, ast: 5, reb: 5, oreb: 3, dreb: 4, pts: 10, fgm: 4, ftm: 4, tov: 2 };
  function nearLeft(stat) { return NEAR_LEFT[stat] != null ? NEAR_LEFT[stat] : 3; }
  // v44: inside NEAR_LEFT a mark is in play whatever its pre-game chance was, and ranks as if even odds
  var NEAR_RANK = 0.5;
  // v45: a pass into the all-time top 5 in a main stat is worth knowing from the start of his game (the user: "prep")
  var EARLY_PLACE = 5;
  // ...when one big game can get him there (a great night, not the record: LeBron James's 12 steals from Gary Payton waits)
  var EARLY_REACH = { pts: 45, reb: 20, ast: 15, stl: 6, blk: 7, fg3m: 10 };
  function earlyMark(kind, scope, stat, place, left) { return kind === "pass" && (scope || "nba") === "nba" && !!MAJOR[stat] && place != null && place <= EARLY_PLACE && left != null && left <= EARLY_REACH[stat]; }
  function inReach(need, v, stat) { return need - v <= nearLeft(stat); }
  // v56: marks counted in games. `need` is in games, and one game adds at most one, so "2 from passing" cannot happen tonight
  // and "1 from passing" is only news once his line is near the feat. GAME_STEP is featlive.js FEAT_STEP (the 5 points are
  // the user's "at about 55" of 60; the rest were already the 👀 ON THE VERGE card's).
  var GAME_STEP = { pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 };
  var GAME_FIELD = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "tpm" };
  var GAME_WORD = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "3-pointers" };
  /** "g60pt" -> { k: "pts", n: 60 }; "dd" / "td" -> { tens: 2 | 3 }; "gp" / "gs" -> { play: true }; any other stat -> null. */
  function gameFeat(stat) {
    var m = /^g(\d{1,2})(pt|reb|ast|stl|blk|fg3m)$/.exec(stat || "");
    if (m) return { k: m[2] === "pt" ? "pts" : m[2], n: Number(m[1]) };
    return stat === "dd" ? { tens: 2 } : stat === "td" ? { tens: 3 } : stat === "gp" || stat === "gs" ? { play: true } : null;
  }
  /** How far tonight's line is from the feat, in steps (1 = one GAME_STEP in one stat); 0 when it has it. */
  function gameSteps(f, p) {
    var val = function (k) { return Number(p && p[GAME_FIELD[k]]) || 0; };
    if (f.k) return Math.max(0, f.n - val(f.k)) / (GAME_STEP[f.k] || 1);
    if (f.tens) return Object.keys(GAME_STEP).filter(function (k) { return k !== "fg3m"; }).map(function (k) { return Math.max(0, 10 - val(k)) / GAME_STEP[k]; })
      .sort(function (a, b) { return a - b; }).slice(0, f.tens).reduce(function (a, b) { return a + b; }, 0);
    return 0;
  }
  /** May a not-yet-reached mark show now? Always for a stat that isn't a count of games (the other rules decide). */
  function gameMarkNear(stat, need, p) {
    var f = gameFeat(stat);
    if (!f) return true;
    return need === 1 && gameSteps(f, p) <= 1;
  }
  function chanceNow(pre, need, v, stat) { return inReach(need, v, stat) ? Math.max(pre || 0, NEAR_RANK) : (pre || 0); }
  var MIN_IMPORTANCE = 30;    // round numbers below this never get a card (passes always can). 15 until v11 (the user, 11/15)
  var STAR_IMPORTANCE = 25;   // ...except a big name's, in the six main stats
  var SMALL_CLUB = 10;        // a career-records round number in any other stat: only a club this small
  var MAX_PER_GAME = 6;       // in-play cards per game, best first (reached ones always show)
  // v75 (the user's request through NBA Live's session, 12/8: "scale the pre-game card cap to the slate"; it was 3 a game,
  // so a two-game night had 6 cards while tonight.json held 8 lines a game): a budget of 24 a night shared across every game
  // on the slate, at least 3 and at most 8 a game, rounded up: 1-3 games 8 each, 4 games 6, 5 games 5, 6-7 games 4, 8 or
  // more 3 (as before). Rounded up, five games make 25 and seven make 28. src/site/selfcheck.js checks the same lines.
  var PRE = { budget: 24, min: 3, max: 8 };
  function prePerGame(n) { return Math.max(PRE.min, Math.min(PRE.max, Math.ceil(PRE.budget / Math.max(1, n || 0)))); }
  var ICON = { find: "🔎 FOUND IN THE NUMBERS", history: "📜 FROM THE NOTES", injury: "🩹 INJURY", milestone: "🎯 IN REACH", streak: "🔥 STREAK", lead: "👑 TEAM LEADER", shooting: "🏹 50/40/90", team: "📈 TEAM STREAK", feat: "📊 CAREER FEAT", record: "🏛️ RECORD WATCH", context: "📊 CAREER CONTEXT", foul: "⚠️ FOUL WATCH", early: "🔄 LEFT EARLY LAST TIME", fourth: "⏳ 4TH QUARTER", qtr: "🕒 BY QUARTER", clinch: "🔒 CLINCH WATCH", season: "📊 THIS SEASON", span: "🧩 IN THAT SPAN", pstreak: "🔥 STREAK WATCH", vsopp: "🆚 VS TONIGHT'S OPPONENT", pace: "⏱️ PACE", trade: "🔁 SINCE THE TRADE", role: "🪑 STARTER VS BENCH", lineup: "🖐️ STARTING FIVE", turn: "↪️ RECORD TURN", beaten: "⚔️ WHO'S BEATEN THEM", month: "🗓️ THIS MONTH", monthp: "🗓️ THIS MONTH", rookie: "🌱 ROOKIES", era: "📆 SINCE THEN", defense: "🛡️ DEFENSE WATCH", cup: "🏆 NBA CUP" };

  // ESPN abbreviations NBA Live shows -> Command Center tricodes.
  var TRI = { GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", PHO: "PHX", BRK: "BKN", CHO: "CHA" };
  var tri = function (t) { t = String(t || "").toUpperCase(); return TRI[t] || t; };

  // Command Center stat -> NBA Live box-score field.
  var FIELD = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "tpm", ftm: "ftm", fgm: "fgm", dreb: "dreb", oreb: "oreb", min: "min" };
  // NBA Live's own ladders (MILESTONE_LADDERS): those round numbers are already its cards.
  var NBA_LIVE_STAT = { pts: "pts", fg3m: "tpm", reb: "reb", ast: "ast", stl: "stl", blk: "blk" };

  var state = { data: null, items: [], tonight: null, records: null, recItems: [], bests: null, flow: null, ftShown: {}, ftNote: {}, maxLead: {}, topScore: {}, firstAt: {}, done: {}, hit: {}, merged: {}, decorated: {}, reads: {}, stamp: {}, pending: {}, pendEnd: {}, shown: {}, boxOff: {}, boxAgreed: {}, boxRun: {}, boxLets: 0, scoreLets: 0, goodReads: {}, boxSkips: 0, clockSkips: 0, clockSkip: null, clockDrops: 0, boxStamp: {}, finalAt: {}, useBox: false, sent: {}, sends: 0, loadedAt: 0, error: null, connected: false, fired: 0, keys: {} };
  window.CC_BRIDGE = { version: VERSION, state: state, prePerGame: prePerGame };

  // v28: the odd-line and rare-combination rules are part of the bridge (they were downloaded and run with new Function).
  // ===== BUNDLED RULES: generated by tools/bundle-bridge-rules.mjs from src/situations/oddlines.js, linerare.js and src/records/featlive.js. Edit those, then run the tool. =====
  var ODD_RULES = (function () {
/**
 * Odd stat lines (0.117.0; pure). The user, 11/19, with thirteen posts of odd lines: "these are concepts worth
 * tracking and flagging" and "you don't need to check for these players specifically, nor these stats exactly".
 *
 * A template is a rule about the SHAPE of one player's line in one game (one column against another, or against his
 * own average or his position), kept at several levels. The same rules are run over 33 seasons of box scores by
 * tools/odd-games/build-history.mjs (-> src/data/odd-lines-history.json) and over this season's games here, so
 * "how rare" is counted with the rule that flags it.
 *
 * Seven families (claude/odd-games-study.md):
 *   1 all from one source · 2 volume without result, or result without a miss · 3 one column and nothing else ·
 *   4 out of role (position, or his own average) · 5 too much in too little · 6 coincidence lines ·
 *   7 far from his own scoring average.
 *
 * Nothing is cut for being common: every hit is listed, and the grade says how rare it is NOW (per season over the
 * history's last five seasons): rare = at most 1 a season, few = at most 5, monthly = at most 15, common = more.
 *
 * A line: { min, pts, fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, reb, ast, stl, blk, tov, pf, starter }.
 * Context x: { pos: "G" | "F" | "C" | null, avg: { pts, reb, ast } | null } where avg is his average in his OTHER
 * games that season and is null unless he has ODD.games of them.
 */
const ODD = { games: 10, rare: 1, few: 5, monthly: 15, recent: 5, list: 3, nth: 60 };
const GRADES = ["rare", "few", "monthly", "common"];
const FAMILY = { 1: "All from one source", 2: "Volume without result", 3: "One column and nothing else", 4: "Out of role", 5: "Too much in too little", 6: "Coincidence", 7: "Far from his average" };

const other = (l) => l.reb + l.ast + l.stl + l.blk;
const five = (l) => [l.pts, l.reb, l.ast, l.stl, l.blk];
const tens = (l) => [l.reb, l.ast, l.stl, l.blk].filter((v) => v >= 10).length;
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const WORDS = [["reb", "rebound"], ["ast", "assist"], ["stl", "steal"], ["blk", "block"]];
// "one assist and no rebound, steal or block" for a line with a single entry in those four columns
const oneOther = (l) => { const has = WORDS.find(([k]) => l[k] > 0), rest = WORDS.filter(([k]) => !(l[k] > 0)).map(([, w]) => w); return `one ${has[1]} and no ${rest.slice(0, -1).join(", ")} or ${rest[rest.length - 1]}`; };
const shot = (l) => `${l.fgm}-for-${l.fga}`;
const L = (k, what, test, say) => ({ k, what, test, say });
// One template at rising levels of one number: steps(["30", "35", "40"], (n) => what, (l, n) => test, say)
const steps = (ns, what, test, say) => ns.map((n) => L(String(n), what(n), (l, x) => test(l, n, x), say));

const TEMPLATES = [
  // 1. All from one source
  { id: "noft", f: 1, levels: steps([30, 35, 40], (n) => `${n}+ points without a free throw attempt`, (l, n) => l.pts >= n && l.fta === 0, (l) => `${l.pts} points without a free throw attempt`) },
  { id: "ftshare", f: 1, levels: [
    L("60", "15+ points, 60% or more of them free throws", (l) => l.pts >= 15 && l.ftm >= 0.6 * l.pts, (l) => `${l.ftm} of his ${l.pts} points were free throws (${shot(l)} from the field)`),
    L("75", "15+ points, three-quarters or more of them free throws", (l) => l.pts >= 15 && l.ftm >= 0.75 * l.pts, (l) => `${l.ftm} of his ${l.pts} points were free throws (${shot(l)} from the field)`),
    L("2fg", "20+ points on two field goals or fewer", (l) => l.pts >= 20 && l.fgm <= 2, (l) => `${l.pts} points on ${l.fgm === 1 ? "one field goal" : `${l.fgm} field goals`} (${l.ftm}-of-${l.fta} at the line)`),
  ] },
  { id: "nofg", f: 1, levels: steps([8, 10, 12], (n) => `${n}+ points without a field goal`, (l, n) => l.pts >= n && l.fgm === 0, (l) => `${l.pts} points without a field goal (0-for-${l.fga}, ${l.ftm}-of-${l.fta} at the line)`) },
  { id: "all3", f: 1, levels: steps([25, 30, 40], (n) => `${n}+ points with every basket a three`, (l, n) => l.pts >= n && l.fgm > 0 && l.fgm === l.fg3m, (l) => `${l.pts} points without a two-point basket (${l.fg3m} threes, ${l.ftm} free throws)`) },
  { id: "fta", f: 1, levels: steps([20, 25, 30], (n) => `${n}+ free throw attempts`, (l, n) => l.fta >= n, (l) => `${l.fta} free throw attempts (made ${l.ftm})`) },
  // 2. Volume without result, and result without a miss
  { id: "ofg", f: 2, levels: steps([8, 10, 12], (n) => `no field goal on ${n}+ attempts`, (l, n) => l.fgm === 0 && l.fga >= n, (l) => `0-for-${l.fga} from the field`) },
  { id: "o3", f: 2, levels: steps([8, 10, 12], (n) => `0-for-${n} or worse from three`, (l, n) => l.fg3m === 0 && l.fg3a >= n, (l) => `0-for-${l.fg3a} from three`) },
  { id: "brick", f: 2, levels: steps([15, 20, 25], (n) => `${n}+ shots at 20% or worse`, (l, n) => l.fga >= n && l.fgm <= 0.2 * l.fga, (l) => `${shot(l)} from the field`) },
  { id: "ftmiss", f: 2, levels: steps([8, 10, 12], (n) => `${n}+ free throws missed`, (l, n) => l.fta - l.ftm >= n, (l) => `missed ${l.fta - l.ftm} free throws (${l.ftm}-of-${l.fta})`) },
  { id: "perfg", f: 2, levels: steps([8, 10, 12], (n) => `${n}+ field goals without a miss`, (l, n) => l.fgm >= n && l.fgm === l.fga, (l) => `${l.fgm}-for-${l.fga} from the field`) },
  { id: "perft", f: 2, levels: steps([14, 16, 18], (n) => `${n}+ free throws without a miss`, (l, n) => l.ftm >= n && l.ftm === l.fta, (l) => `${l.ftm}-of-${l.fta} at the line`) },
  // 3. One column and nothing else
  { id: "empty", f: 3, levels: [
    L("20near", "20+ points with one rebound, assist, steal or block at most", (l) => l.pts >= 20 && other(l) <= 1, (l) => `${l.pts} points with ${other(l) ? oneOther(l) : "no rebound, assist, steal or block"}`),
    ...steps([15, 20, 25, 30], (n) => `${n}+ points with no rebound, assist, steal or block`, (l, n) => l.pts >= n && other(l) === 0, (l) => `${l.pts} points with no rebound, assist, steal or block`),
  ] },
  { id: "ast0", f: 3, levels: steps([8, 10, 12, 15], (n) => `${n}+ assists and no points`, (l, n) => l.pts === 0 && l.ast >= n, (l) => `${l.ast} assists and no points (0-for-${l.fga})`) },
  { id: "reb0", f: 3, levels: steps([12, 15, 20], (n) => `${n}+ rebounds and no points`, (l, n) => l.pts === 0 && l.reb >= n, (l) => `${l.reb} rebounds and no points (0-for-${l.fga})`) },
  { id: "min0", f: 3, levels: steps([30, 36, 42], (n) => `${n}+ minutes and no points`, (l, n) => l.pts === 0 && l.min >= n, (l) => `${l.min} minutes without a point (0-for-${l.fga})`) },
  { id: "noshot", f: 3, levels: steps([24, 30, 36], (n) => `${n}+ minutes without attempting a shot`, (l, n) => l.fga === 0 && l.min >= n, (l) => `${l.min} minutes without attempting a field goal`) },
  { id: "noshotbig", f: 3, levels: [L("1", "15+ rebounds, 10+ assists, 4+ steals or 5+ blocks without attempting a shot", (l) => l.fga === 0 && (l.reb >= 15 || l.ast >= 10 || l.stl >= 4 || l.blk >= 5),
    (l) => `${l.reb >= 15 ? `${l.reb} rebounds` : l.ast >= 10 ? `${l.ast} assists` : l.stl >= 4 ? `${l.stl} steals` : `${l.blk} blocks`} without attempting a field goal`)] },
  { id: "tov0", f: 3, levels: steps([5, 7], (n) => `${n}+ turnovers and no points`, (l, n) => l.pts === 0 && l.tov >= n, (l) => `${l.tov} turnovers and no points`) },
  { id: "pts0reb", f: 3, levels: steps([30, 40], (n) => `${n}+ points and no rebound`, (l, n) => l.reb === 0 && l.pts >= n, (l) => `${l.pts} points without a rebound`) },
  { id: "blk0reb", f: 3, levels: steps([4, 5], (n) => `${n}+ blocks and no rebound`, (l, n) => l.reb === 0 && l.blk >= n, (l) => `${l.blk} blocks without a rebound`) },
  { id: "nothing", f: 3, levels: steps([12, 15, 20], (n) => `${n}+ minutes with nothing in the box score`, (l, n) => l.min >= n && l.pts + l.fga + l.fta + l.reb + l.ast + l.stl + l.blk + l.tov + l.pf === 0, (l) => `${l.min} minutes with nothing in the box score: no shot, rebound, assist, steal, block, turnover or foul`) },
  // 4. Out of role: by position (ESPN's label for the player), and by his own average
  { id: "greb", f: 4, levels: steps([15, 18, 20], (n) => `a guard with ${n}+ rebounds`, (l, n, x) => x.pos === "G" && l.reb >= n, (l) => `${l.reb} rebounds by a guard`) },
  { id: "cast", f: 4, levels: steps([12, 15], (n) => `a center with ${n}+ assists`, (l, n, x) => x.pos === "C" && l.ast >= n, (l) => `${l.ast} assists by a center`) },
  { id: "gblk", f: 4, levels: steps([5, 6], (n) => `a guard with ${n}+ blocks`, (l, n, x) => x.pos === "G" && l.blk >= n, (l) => `${l.blk} blocks by a guard`) },
  { id: "c3", f: 4, levels: steps([6, 8], (n) => `a center with ${n}+ threes`, (l, n, x) => x.pos === "C" && l.fg3m >= n, (l) => `${l.fg3m} threes by a center`) },
  { id: "reb3x", f: 4, levels: [L("1", "15+ rebounds at three times his average", (l, x) => !!x.avg && x.avg.reb >= 2 && l.reb >= 15 && l.reb >= 3 * x.avg.reb, (l, x) => `${l.reb} rebounds (averages ${r1(x.avg.reb)})`)] },
  { id: "ast3x", f: 4, levels: [L("1", "12+ assists at three times his average", (l, x) => !!x.avg && x.avg.ast >= 1.5 && l.ast >= 12 && l.ast >= 3 * x.avg.ast, (l, x) => `${l.ast} assists (averages ${r1(x.avg.ast)})`)] },
  // 5. Too much in too little
  { id: "quick", f: 5, levels: [
    L("25in20", "25+ points in 20 minutes or fewer", (l) => l.pts >= 25 && l.min <= 20, (l) => `${l.pts} points in ${l.min} minutes`),
    L("20in15", "20+ points in 15 minutes or fewer", (l) => l.pts >= 20 && l.min <= 15, (l) => `${l.pts} points in ${l.min} minutes`),
    L("15in10", "15+ points in 10 minutes or fewer", (l) => l.pts >= 15 && l.min <= 10, (l) => `${l.pts} points in ${l.min} minutes`),
  ] },
  { id: "foulout", f: 5, levels: [12, 8].map((n) => L(String(n), `fouled out in ${n} minutes or fewer`, (l) => l.pf >= 6 && l.min <= n, (l) => `fouled out in ${l.min} minutes`)) },
  { id: "zeromin", f: 5, levels: [L("1", "a box-score entry in 0 minutes", (l) => l.min === 0 && l.pts + l.reb + l.ast + l.stl + l.blk + l.tov + l.pf + l.fga + l.fta > 0,
    (l) => `in the box score without a minute played: ${[[l.pts, "point"], [l.reb, "rebound"], [l.ast, "assist"], [l.stl, "steal"], [l.blk, "block"], [l.tov, "turnover"], [l.pf, "foul"], [l.fga, "shot"], [l.fta, "free throw attempt"]].filter(([v]) => v > 0).map(([v, w]) => `${v} ${w}${v === 1 ? "" : "s"}`).join(", ")}`)] },
  { id: "tov", f: 5, levels: steps([8, 10, 12], (n) => `${n}+ turnovers`, (l, n) => l.tov >= n, (l) => `${l.tov} turnovers`) },
  // 6. Coincidence lines
  { id: "ones", f: 6, levels: [
    L("5", "exactly one point, rebound, assist, steal and block", (l) => five(l).every((v) => v === 1), () => "exactly one point, rebound, assist, steal and block"),
    L("6", "exactly one point, rebound, assist, steal, block and turnover", (l) => five(l).every((v) => v === 1) && l.tov === 1, () => "exactly one point, rebound, assist, steal, block and turnover"),
    L("2s", "exactly two points, rebounds, assists, steals and blocks", (l) => five(l).every((v) => v === 2), () => "exactly two points, rebounds, assists, steals and blocks"),
  ] },
  { id: "x5", f: 6, levels: steps([4, 5], (n) => `${n} or more points, rebounds, assists, steals and blocks`, (l, n) => five(l).every((v) => v >= n), (l) => `${l.pts} points, ${l.reb} rebounds, ${l.ast} assists, ${l.stl} steals and ${l.blk} blocks`) },
  { id: "lowpts", f: 6, levels: [
    L("ra", "10+ rebounds and 10+ assists with under 10 points", (l) => l.reb >= 10 && l.ast >= 10 && l.pts < 10, (l) => `${l.reb} rebounds and ${l.ast} assists with ${l.pts} points`),
    L("ra5", "10+ rebounds and 10+ assists with 5 points or fewer", (l) => l.reb >= 10 && l.ast >= 10 && l.pts <= 5, (l) => `${l.reb} rebounds and ${l.ast} assists with ${l.pts} points`),
    L("dd2", "a double-double with 2 points or fewer", (l) => l.pts <= 2 && tens(l) >= 2, (l) => `a double-double with ${l.pts} points (${l.reb} rebounds, ${l.ast} assists)`),
    L("td", "a triple-double with under 10 points", (l) => l.pts < 10 && tens(l) >= 3, (l) => `a triple-double with ${l.pts} points (${l.reb} rebounds, ${l.ast} assists, ${l.stl} steals, ${l.blk} blocks)`),
  ] },
  { id: "pair", f: 6, levels: [
    L("3oreb6", "6+ threes with 6+ offensive rebounds", (l) => l.fg3m >= 6 && l.oreb >= 6, (l) => `${l.fg3m} threes and ${l.oreb} offensive rebounds`),
    L("3oreb8", "6+ threes with 8+ offensive rebounds", (l) => l.fg3m >= 6 && l.oreb >= 8, (l) => `${l.fg3m} threes and ${l.oreb} offensive rebounds`),
    L("astoreb", "12+ assists with 8+ offensive rebounds", (l) => l.ast >= 12 && l.oreb >= 8, (l) => `${l.ast} assists and ${l.oreb} offensive rebounds`),
    L("astblk10", "10+ assists with 5+ blocks", (l) => l.ast >= 10 && l.blk >= 5, (l) => `${l.ast} assists and ${l.blk} blocks`),
    L("astblk12", "12+ assists with 5+ blocks", (l) => l.ast >= 12 && l.blk >= 5, (l) => `${l.ast} assists and ${l.blk} blocks`),
    L("blk3", "5+ blocks with 5+ threes", (l) => l.blk >= 5 && l.fg3m >= 5, (l) => `${l.blk} blocks and ${l.fg3m} threes`),
    L("blk36", "5+ blocks with 6+ threes", (l) => l.blk >= 5 && l.fg3m >= 6, (l) => `${l.blk} blocks and ${l.fg3m} threes`),
    L("reb3", "15+ rebounds with 6+ threes", (l) => l.reb >= 15 && l.fg3m >= 6, (l) => `${l.reb} rebounds and ${l.fg3m} threes`),
    L("stlblk", "5+ steals with 5+ blocks", (l) => l.stl >= 5 && l.blk >= 5, (l) => `${l.stl} steals and ${l.blk} blocks`),
  ] },
  { id: "bench", f: 6, levels: [
    ...steps([35, 40], (n) => `${n}+ points off the bench`, (l, n) => l.starter === 0 && l.pts >= n, (l) => `${l.pts} points off the bench`),
    L("reb18", "18+ rebounds off the bench", (l) => l.starter === 0 && l.reb >= 18, (l) => `${l.reb} rebounds off the bench`),
    L("reb20", "20+ rebounds off the bench", (l) => l.starter === 0 && l.reb >= 20, (l) => `${l.reb} rebounds off the bench`),
  ] },
  // 7. Far from his own scoring average (his other games that season; ODD.games of them)
  { id: "dud", f: 7, levels: [
    L("half", "a 25-point scorer under half his average in 28+ minutes", (l, x) => !!x.avg && x.avg.pts >= 25 && l.min >= 28 && l.pts < 0.5 * x.avg.pts, (l, x) => `${l.pts} points in ${l.min} minutes (averages ${r1(x.avg.pts)}; ${shot(l)})`),
    L("25", "a 25-point scorer held to 9 or fewer in 28+ minutes", (l, x) => !!x.avg && x.avg.pts >= 25 && l.min >= 28 && l.pts <= 9, (l, x) => `${l.pts} points in ${l.min} minutes (averages ${r1(x.avg.pts)}; ${shot(l)})`),
    L("20", "a 20-point scorer held to 5 or fewer in 28+ minutes", (l, x) => !!x.avg && x.avg.pts >= 20 && l.min >= 28 && l.pts <= 5, (l, x) => `${l.pts} points in ${l.min} minutes (averages ${r1(x.avg.pts)}; ${shot(l)})`),
    L("nofg", "a 20-point scorer without a field goal in 25+ minutes", (l, x) => !!x.avg && x.avg.pts >= 20 && l.min >= 25 && l.fgm === 0, (l, x) => `no field goal in ${l.min} minutes (0-for-${l.fga}; averages ${r1(x.avg.pts)} points)`),
    L("zero", "a 20-point scorer scoreless in 10+ minutes", (l, x) => !!x.avg && x.avg.pts >= 20 && l.min >= 10 && l.pts === 0, (l, x) => `scoreless in ${l.min} minutes (averages ${r1(x.avg.pts)})`),
  ] },
  { id: "erupt", f: 7, levels: [
    L("3x", "25+ points at three times an average under 10", (l, x) => !!x.avg && x.avg.pts < 10 && l.pts >= 25 && l.pts >= 3 * x.avg.pts, (l, x) => `${l.pts} points (averages ${r1(x.avg.pts)})`),
    L("25", "25 or more above his average", (l, x) => !!x.avg && l.pts >= x.avg.pts + 25, (l, x) => `${l.pts} points (averages ${r1(x.avg.pts)})`),
    L("u8", "30+ points by a player averaging under 8", (l, x) => !!x.avg && x.avg.pts < 8 && l.pts >= 30, (l, x) => `${l.pts} points (averages ${r1(x.avg.pts)})`),
    L("30", "30 or more above his average", (l, x) => !!x.avg && l.pts >= x.avg.pts + 30, (l, x) => `${l.pts} points (averages ${r1(x.avg.pts)})`),
  ] },
];

/**
 * 0.121.0, widened in 0.122.0. ESPN has no player numbers for the Bulls' and Pelicans' games of 2012-13 to 2017-18; pbpstats
 * has them. The user's five Basketball Reference box scores (11/19/26) matched pbpstats for all 102 players in every
 * column it has: points, shots, rebounds, assists, steals, blocks, minutes. It has no turnovers and no fouls.
 *   TOV_PF: what cannot be counted for those games: the templates (and the one level) that need a turnover or a foul.
 *   NO_TOV_PF: of those, the two a missing (zero) turnover or foul could make TRUE by mistake; the history drops them
 *   for a filled line. The others simply cannot fire without turnovers or fouls.
 * Tested: for every other template, changing turnovers and fouls never changes whether it matches.
 * (0.121.0 counted these games for eleven shooting-only templates; the user: "I thought we grabbed and filed all of the
 * bulls and pelicans stats. why are the not being included in some searches?")
 */
const TOV_PF = ["tov", "tov0", "foulout", "nothing", "zeromin", "ones.6"];

/**
 * 0.228.0 (the user, 12/3, of "15+ points, 60% or more of them free throws in 2 straight games has happened 9 times on file
 * since 1993-94": "we have data back to the 70s. why is this checking only until 1993-94. find where else that is the case
 * and rectify"). The history was ESPN's box scores alone. NBA.com's game logs for 1973-74 to 1992-93 are on file too, but
 * not with every column, so each template now counts from the first season every game on file has what it reads:
 *   READS: what a template (or one level, "id.k") reads beyond points, field goals made and free throws, which every
 *          game from 1973-74 has.
 *   FIRST: the first season (the year it began) each of those is whole. Measured over the 18,777 older games (12/3):
 *          rebounds, assists, fouls and shot attempts 1973-74 (a team-game without one is left out by itself); minutes
 *          1976-77 (4 to 7% of lines have none before); threes made 1979-80, the line's first season; three-point attempts,
 *          steals, blocks and offensive rebounds 1983-84; turnovers 1993-94 (8 to 14% of team-games lack them as late as
 *          1990-93); starters and a line's seconds (a box-score entry in 0 minutes) are ESPN's, 1993-94 (NBA.com's old box
 *          scores name no starters). 0.231.0 (the user, 12/4, of "6 blocks by a guard · The 19th since 1993-94": "we have data
 *          from 1973. we should be checking across the board"): a position no longer holds a level at 1993-94. An older
 *          game's player takes ESPN's position when his career reaches 1993-94, else NBA.com's (src/data/older-ids.json
 *          `pos`; a two-position label counts as the first, mine), so a position level starts with its stat.
 * An average (`avg`) is his other games that season with minutes, so it starts with the minutes.
 */
const ODD_FIRST = { base: 1973, fga: 1973, reb: 1973, ast: 1973, pf: 1973, min: 1976, avg: 1976, fg3m: 1979, fg3a: 1983, stl: 1983, blk: 1983, oreb: 1983, tov: 1993, pos: 1973, starter: 1993, sec: 1993 };
const FIVE = ["reb", "ast", "stl", "blk"];
const ODD_READS = {
  noft: [], ftshare: [], nofg: [], all3: ["fg3m"], fta: [], ofg: ["fga"], o3: ["fg3m", "fg3a"], brick: ["fga"], ftmiss: [], perfg: ["fga"], perft: [],
  empty: FIVE, ast0: ["ast"], reb0: ["reb"], min0: ["min"], noshot: ["fga", "min"], noshotbig: ["fga", ...FIVE], tov0: ["tov"], pts0reb: ["reb"], blk0reb: ["blk", "reb"],
  nothing: ["min", "fga", "pf", "tov", ...FIVE], greb: ["pos", "reb"], cast: ["pos", "ast"], gblk: ["pos", "blk"], c3: ["pos", "fg3m"], reb3x: ["avg", "reb"], ast3x: ["avg", "ast"],
  quick: ["min"], foulout: ["pf", "min"], zeromin: ["sec"], tov: ["tov"], ones: FIVE, "ones.6": [...FIVE, "tov"], x5: FIVE,
  lowpts: ["reb", "ast"], "lowpts.dd2": FIVE, "lowpts.td": FIVE,
  "pair.3oreb6": ["fg3m", "oreb"], "pair.3oreb8": ["fg3m", "oreb"], "pair.astoreb": ["ast", "oreb"], "pair.astblk10": ["ast", "blk"], "pair.astblk12": ["ast", "blk"],
  "pair.blk3": ["blk", "fg3m"], "pair.blk36": ["blk", "fg3m"], "pair.reb3": ["reb", "fg3m"], "pair.stlblk": ["stl", "blk"],
  bench: ["starter"], dud: ["avg", "min"], erupt: ["avg"],
};
/** What "id.k" reads: the level's own entry, or its template's. */
const readsOf = (key) => ODD_READS[key] || ODD_READS[String(key).split(".")[0]] || null;
/** The year the first season counted for "id.k" began (1973 for 1973-74). An unlisted template counts from ESPN's first. */
const firstYearOf = (key) => { const r = readsOf(key); return r ? Math.max(ODD_FIRST.base, ...r.map((k) => ODD_FIRST[k] ?? 1993)) : 1993; };
const NO_TOV_PF = ["nothing", "zeromin"];

/**
 * 0.127: a short name for each template whose line a later play can undo (LATE), for the "does it hold" table
 * (src/data/odd-lines-hold.json, tools/odd-games/late). The levels' own wording names a number; this names the shape.
 */
const LATE_NAMES = {
  noft: "Points without a free throw attempt", ftshare: "Most of his points from the line", nofg: "Points without a field goal", all3: "Every basket a three",
  ofg: "No field goal on 8+ attempts", o3: "0-for-8 or worse from three", brick: "15+ shots at 20% or worse", perfg: "8+ field goals without a miss", perft: "14+ free throws without a miss",
  empty: "Points and next to nothing else", ast0: "Assists and no points", reb0: "Rebounds and no points", min0: "Long minutes and no points", noshot: "Long minutes without a shot",
  noshotbig: "A big rebound, assist, steal or block night without a shot", tov0: "Turnovers and no points", pts0reb: "30+ points and no rebound", blk0reb: "Blocks and no rebound",
  quick: "A scoring burst in few minutes", ones: "Exactly one (or two) of everything", lowpts: "Double figures in rebounds and assists, few points", dud: "A scorer far under his average",
  nothing: "Minutes with nothing in the box score", zeromin: "A box-score entry in 0 minutes",
};

/** ESPN's position label -> "G" | "F" | "C" | null (anything else, or none). */
const posGroup = (p) => (p === "G" || p === "PG" || p === "SG" ? "G" : p === "C" ? "C" : p === "F" || p === "SF" || p === "PF" ? "F" : null);

/** Every template level this line passes: [{ key: "id.k", id, k, f, what, say }]. */
function matchLine(l, x = {}) {
  const cx = { pos: x.pos ?? null, avg: x.avg ?? null }, out = [];
  for (const t of TEMPLATES) for (const lv of t.levels) if (lv.test(l, cx)) out.push({ key: `${t.id}.${lv.k}`, id: t.id, k: lv.k, f: t.f, what: lv.what, say: lv.say(l, cx) });
  return out;
}

/** Per season over the history's last five seasons; the grade that follows. */
const rateOf = (h) => (h ? h.l5 / ODD.recent : 0);
const gradeOf = (rate) => (rate <= ODD.rare ? "rare" : rate <= ODD.few ? "few" : rate <= ODD.monthly ? "monthly" : "common");

const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}/${d.slice(2, 4)}`;
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
// With a history entry before without; then the lower recent rate; then the fewer ever.
const rarer = (a, b) => ((a.grade == null) !== (b.grade == null) ? b.grade == null : a.rate !== b.rate ? a.rate < b.rate : a.before < b.before);
const lineOf = (v, IX) => { const l = {}; for (const [k, i] of Object.entries(IX)) if (i >= 1) l[k] = v[i] || 0; return l; };
/**
 * 0.118.0: ESPN lists no starters at all for 447 team-games (mostly 2001-02, 2004-05 and 2005-06), which made every
 * player in them look like a reserve (Dwyane Wade's 40 on 3/8/06 counted as "off the bench"). A side's starter flags
 * are used only when exactly five are marked; otherwise `starter` is null and the bench and starter rules say nothing.
 */
const STARTERS = 5;
function linesOf(g, IX) {
  const n = [0, 0];
  for (const v of Object.values(g.pl)) if (v[IX.starter]) n[v[IX.side] === 0 ? 0 : 1]++;
  return Object.entries(g.pl).map(([id, v]) => { const l = lineOf(v, IX); if (n[v[IX.side] === 0 ? 0 : 1] !== STARTERS) l.starter = null; return [id, v, l]; });
}

/**
 * The odd lines on each of `dates`, rarest first.
 *   rows: this season's results rows with `pl` (id -> array indexed by IX; see trends.js LINE_IX)
 *   history: src/data/odd-lines-history.json ({ t: { "id.k": { n, l5, last: [[name, d, team, text]] } }, from, through })
 *   names: { id: name } · pos: { id: ESPN position label } · tally: optional {} filled with this season's { n, last } for every level
 * -> { date: [{ id, name, team, opp, home, win, d, min, box, grade, rate, hits: [{ key, f, what, say, grade, rate, before, last, note, text }] }] }
 * One hit a template: the rarest level the line passes (lowest recent rate, then fewest ever).
 * `before` counts the history plus this season's earlier nights (same-night lines do not count each other).
 */
function oddNights({ rows = [], history = null, names = {}, pos = {}, dates = [], IX, tally = null }) {
  const H = history?.t || {}, want = new Set(dates), played = [...rows].filter((g) => g.pl && /^\d{4}-\d\d-\d\d$/.test(g.d || "")).sort((a, b) => a.d.localeCompare(b.d));
  // his average in his other games this season
  const sum = {};
  for (const g of played) for (const [id, v] of Object.entries(g.pl)) { if (!(v[IX.min] > 0) && !(g.z || []).includes(id)) continue; const s = (sum[id] ??= { n: 0, pts: 0, reb: 0, ast: 0 }); s.n++; s.pts += v[IX.pts] || 0; s.reb += v[IX.reb] || 0; s.ast += v[IX.ast] || 0; }
  const ctx = (id, l) => {
    const s = sum[id], mine = l.min > 0 ? 1 : 0, n = (s?.n || 0) - mine;
    return { pos: posGroup(pos[id]), avg: n >= ODD.games ? { pts: (s.pts - mine * l.pts) / n, reb: (s.reb - mine * l.reb) / n, ast: (s.ast - mine * l.ast) / n, n } : null };
  };
  const seen = {}, out = Object.fromEntries(dates.map((d) => [d, []]));   // seen: key -> [[name, d, team, text]] this season, oldest first
  let i = 0;
  while (i < played.length) {
    const d = played[i].d, tonight = [];
    for (; i < played.length && played[i].d === d; i++) {
      const g = played[i];
      for (const [id, v, l] of linesOf(g, IX)) {
        const x = ctx(id, l), hits = matchLine(l, x);
        if (!hits.length) continue;
        const home = v[IX.side] === 0;
        tonight.push({ id, g, home, l, x, hits });
      }
    }
    if (want.has(d)) {
      for (const { id, g, home, l, hits } of tonight) {
        const best = {};
        for (const h of hits) {
          const hist = H[h.key] || null, mine = seen[h.key] || [], rate = rateOf(hist), before = (hist?.n || 0) + mine.length;
          const lastOne = mine.length ? mine[mine.length - 1] : hist?.last?.[0] || null;
          const cand = { ...h, rate: Math.round(rate * 10) / 10, grade: hist ? gradeOf(rate) : null, before, last: lastOne, ...(hist?.from ? { from: hist.from } : {}) };
          const cur = best[h.id];
          if (!cur || rarer(cand, cur)) best[h.id] = cand;
        }
        const list = Object.values(best).map((h) => ({ ...h, note: note(h, history), text: sentence(h, history) })).sort((a, b) => GRADES.indexOf(a.grade ?? "common") - GRADES.indexOf(b.grade ?? "common") || a.rate - b.rate || a.before - b.before);
        out[d].push({ id, name: names[id] || id, team: home ? g.h : g.a, opp: home ? g.a : g.h, home: home && !g.n, win: home ? g.hs > g.as : g.as > g.hs, d, min: l.min,
          box: `${l.pts} pts, ${l.reb} reb, ${l.ast} ast, ${l.stl} stl, ${l.blk} blk, ${l.fgm}-${l.fga} FG, ${l.fg3m}-${l.fg3a} 3PT, ${l.ftm}-${l.fta} FT, ${l.tov} TO in ${l.min} min`,
          grade: list[0].grade, rate: list[0].rate, hits: list });
      }
      out[d].sort((a, b) => GRADES.indexOf(a.grade ?? "common") - GRADES.indexOf(b.grade ?? "common") || a.rate - b.rate || a.hits[0].before - b.hits[0].before || a.name.localeCompare(b.name));
    }
    for (const { id, g, home, hits } of tonight) for (const h of hits) (seen[h.key] ??= []).push([names[id] || id, d, home ? g.h : g.a, h.say]);
  }
  if (tally) for (const [k, v] of Object.entries(seen)) tally[k] = { n: v.length, last: v[v.length - 1], recent: v.slice(-5).reverse() };   // 0.142.4: for the card's back
  return out;
}

/**
 * How rare the class is, for a hit: "40+ points off the bench: the 56th on file since 1993-94 (last: X, 1/14/26, 43 points
 * off the bench)." or "8+ turnovers: about 42 a season over the last five seasons (last: …)." "On file": the history
 * leaves out the games ESPN has no player numbers for.
 */
function note(h, history) {
  if (h.grade == null) return "";
  const since = h.from || history?.from || "1993-94", cls = `${h.what[0].toUpperCase()}${h.what.slice(1)}`;   // 0.228.0: the level's own first season
  const last = h.last ? ` (last: ${h.last[0]}, ${md(h.last[1])}${h.last[3] && h.last[3] !== h.say ? `, ${h.last[3]}` : ""})` : "";
  if (h.before === 0) return `${cls}: the first on file since ${since}.`;
  if (h.before <= ODD.nth) return `${cls}: the ${ord(h.before + 1)} on file since ${since}${last}.`;
  return `${cls}: about ${h.rate >= 10 ? Math.round(h.rate) : h.rate} a season over the last five seasons${last}.`;
}
const sentence = (h, history) => `${h.say}. ${note(h, history)}`.trim();
/** 0.142.4 (the user, 11/22: "the explanation has way too much text"): the card's few words; the rest is on its back.
 *  "about 23 a season" · "the 10th since 1993-94" · "the first since 1993-94" */
function shortNote(h, from0 = "1993-94") {
  const from = h.from || from0;   // 0.228.0: the level's own first season, when the hit carries one
  if (h.own) return `his ${ord(h.own.times + 1)} game of ${h.own.start}+${h.own.high ? ` (career high ${h.own.high})` : ""}`;
  if (h.whole) return h.whole.n === 0 ? `no one else has matched all five since ${from}` : `the ${ord(h.whole.n + 1)} game matching all five since ${from}`;
  if (h.grade == null) return "";
  if (h.before === 0) return `the first since ${from}`;
  if (h.before <= ODD.nth) return `the ${ord(h.before + 1)} since ${from}`;
  return `about ${h.rate >= 10 ? Math.round(h.rate) : h.rate} a season`;
}

/* ---------------------------------------------------------------------------------------------------------------
 * 0.118.0: tonight's watch lists (step 2 of the study's order; the user, 11/19 1:00 PM: "keep going").
 *
 * RUNS: a bad night repeated. A run is counted over a player's games of RUN_MIN minutes or more within one season
 * (shorter games neither extend nor break it), with his average taken from his other games that season.
 * AGAIN: the same template level in consecutive games he played.
 * The history of both ("a third straight has happened 21 times") is counted by tools/odd-games/build-history.mjs
 * with `runLengths` below, the same function the site uses on this season.
 * ------------------------------------------------------------------------------------------------------------- */
const RUN_MIN = 20;
const RUN_MAX = 6;
// 0.228.0: what each run reads (ODD_FIRST), as ODD_READS for the templates
const RUN_READS = { half: ["avg", "min"], seventy: ["avg", "min"], st0: ["starter", "min"], cold: ["avg", "min", "fga"] };
const runFirstYear = (id) => Math.max(ODD_FIRST.base, ...(RUN_READS[id] || ["sec"]).map((k) => ODD_FIRST[k] ?? 1993));
const RUNS = [
  { id: "half", what: "a 20-point scorer under half his average", test: (l, x) => !!x.avg && x.avg.pts >= 20 && l.pts < 0.5 * x.avg.pts, say: "under half his scoring average" },
  { id: "seventy", what: "a 22-point scorer under 70% of his average", test: (l, x) => !!x.avg && x.avg.pts >= 22 && l.pts < 0.7 * x.avg.pts, say: "under 70% of his scoring average" },
  { id: "st0", what: "a starter scoreless in 20+ minutes", test: (l) => l.starter === 1 && l.pts === 0, say: "scoreless as a starter" },
  { id: "cold", what: "an 18-point scorer at 30% or worse on 10+ shots", test: (l, x) => !!x.avg && x.avg.pts >= 18 && l.fga >= 10 && l.fgm <= 0.3 * l.fga, say: "at 30% or worse on 10+ shots" },
];
/** Template levels that make no sense as "the same again" (a line with no minutes is not a game played). */
const NOT_AGAIN = new Set(["zeromin.1"]);

/**
 * One player's season, in date order: games = [{ l, x, d }] (x: his context for that game).
 * -> { runs: { id: [length after each qualifying game…] }, again: { key: [length…] }, now: { runs: { id: k }, again: { key: k } }, hits: [[keys] per game] }
 * `runs[id]` lists the length the run had reached at each game that extended it (so "reached 3" is a 3 in the list);
 * `now` is the run still standing after his latest game of that kind.
 */
function runLengths(games) {
  const runs = {}, again = {}, cur = {}, curA = {}, hits = [];
  for (const g of games) {
    // g.skip (0.228.0, the history's older games): the levels and runs ("run.id") this game cannot be counted for
    if (g.l.min >= RUN_MIN) for (const r of RUNS) { if (r.test(g.l, g.x) && !(g.skip && g.skip.has(`run.${r.id}`))) { cur[r.id] = (cur[r.id] || 0) + 1; (runs[r.id] ??= []).push(cur[r.id]); } else cur[r.id] = 0; }
    if (g.l.min > 0) {
      const ks = matchLine(g.l, g.x).map((h) => h.key).filter((k) => !NOT_AGAIN.has(k) && !(g.skip && g.skip.has(k))); hits.push(ks);
      for (const k of Object.keys(curA)) if (!ks.includes(k)) curA[k] = 0;
      for (const k of ks) { curA[k] = (curA[k] || 0) + 1; (again[k] ??= []).push(curA[k]); }
    } else hits.push([]);
  }
  const live = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0));
  return { runs, again, now: { runs: live(cur), again: live(curA) }, hits };
}

const nthWord = (n) => ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh"][n] || ord(n);
const times = (n) => (n === 0 ? "has not happened" : n === 1 ? "has happened once" : `has happened ${n} times`);

/**
 * Tonight's watch lists for the players on tonight's teams.
 *   rows, history, names, pos, IX as in oddNights · players: src/data/odd-lines-players.json (each player's counts over the
 *   last seasons) · teams: Set of tonight's teams · vs: { TRI: "vs BOS" | "@ BOS" } · teamNow: (id, lastTeam) => his team today
 * -> { runs: [{ id, name, team, vs, kind: "run" | "again", key, length, next, n, grade, rate, d, text }],
 *      owners: [{ id, name, team, vs, key, f, what, n, season, games, league, last, grade, rate, text }] }
 * runs: he is `length` games into something; `next` more would be the (length+1)th, which has happened `n` times on file.
 * owners: he has done this `n` times since the players' table starts (at least OWN.min), `season` of them this season.
 */
const OWN = { min: 2 };
function oddWatch({ rows = [], history = null, players = null, names = {}, pos = {}, teams = new Set(), vs = {}, teamNow = (id, t) => t, IX }) {
  const played = [...rows].filter((g) => g.pl && /^\d{4}-\d\d-\d\d$/.test(g.d || "")).sort((a, b) => a.d.localeCompare(b.d));
  const sum = {}, seq = {}, lastTeam = {};
  for (const g of played) for (const [id, v, l] of linesOf(g, IX)) {
    lastTeam[id] = v[IX.side] === 0 ? g.h : g.a; (seq[id] ??= []).push({ l, d: g.d });
    if (l.min > 0) { const s = (sum[id] ??= { n: 0, pts: 0, reb: 0, ast: 0 }); s.n++; s.pts += l.pts; s.reb += l.reb; s.ast += l.ast; }
  }
  const H = history?.t || {}, since = history?.from || "1993-94", out = { runs: [], owners: [] };
  const leagueSeason = {}, mine = {};
  for (const [id, gs] of Object.entries(seq)) {
    const s = sum[id];
    for (const g of gs) { const me = g.l.min > 0 ? 1 : 0, n = (s?.n || 0) - me; g.x = { pos: posGroup(pos[id]), avg: n >= ODD.games ? { pts: (s.pts - me * g.l.pts) / n, reb: (s.reb - me * g.l.reb) / n, ast: (s.ast - me * g.l.ast) / n } : null }; }
    const R = runLengths(gs), cnt = {}, lastD = {};
    R.hits.forEach((ks, i) => { for (const k of ks) { cnt[k] = (cnt[k] || 0) + 1; lastD[k] = gs[i].d; leagueSeason[k] = (leagueSeason[k] || 0) + 1; } });
    mine[id] = { R, cnt, lastD, gp: s?.n || 0, gs };
  }
  const lastOf = (e) => (e?.last ? ` (last: ${e.last[0]}, ${md(e.last[1])})` : "");
  for (const [id, m] of Object.entries(mine)) {
    const team = teamNow(id, lastTeam[id]); if (!teams.has(team)) continue;
    const name = names[id] || id, base = { id, name, team, vs: vs[team] || "" };
    // runs he is in
    for (const r of RUNS) {
      const k = m.R.now.runs[r.id] || 0; if (!k || k >= RUN_MAX) continue;
      const e = history?.runs?.[r.id]?.[k + 1] || null, n = e?.n || 0, rate = e ? Math.round((e.l5 / ODD.recent) * 10) / 10 : 0;
      const lastG = [...m.gs].reverse().find((g) => g.l.min >= RUN_MIN);
      out.runs.push({ ...base, kind: "run", key: r.id, length: k, n, rate, grade: history?.runs ? gradeOf(rate) : null, d: lastG?.d || null,
        text: `${name} ${k === 1 ? "was" : "has been"} ${r.say} in ${k === 1 ? "his last game" : `${k} straight games`} of ${RUN_MIN}+ minutes (${lastG.l.pts} points on ${lastG.l.fgm}-for-${lastG.l.fga} on ${md(lastG.d)}${lastG.x.avg ? `; averages ${r1(lastG.x.avg.pts)}` : ""}). A ${nthWord(k + 1)} straight for ${r.what} ${times(n)} on file since ${history?.runsFrom?.[r.id] || since}${lastOf(e)}.` });
    }
    // the same odd line again: the rarest level of each template that his latest game passed
    const best = {};
    for (const [key, k] of Object.entries(m.R.now.again)) {
      const [tid] = key.split("."), hist = H[key] || null, cand = { key, k, rate: rateOf(hist), before: hist?.n || 0, grade: hist ? "x" : null };
      if (!best[tid] || rarer(cand, best[tid])) best[tid] = cand;
    }
    const latest = [...m.gs].reverse().find((g) => g.l.min > 0);
    for (const c of Object.values(best)) {
      if (c.k >= RUN_MAX) continue;
      const e = history?.again?.[c.key]?.[c.k + 1] || null, n = e?.n || 0, rate = e ? Math.round((e.l5 / ODD.recent) * 10) / 10 : 0;
      const hit = matchLine(latest.l, latest.x).find((h) => h.key === c.key);
      out.runs.push({ ...base, kind: "again", key: c.key, length: c.k, n, rate, grade: history?.again ? gradeOf(rate) : null, d: latest.d,
        text: `${name}: ${hit.say} on ${md(latest.d)}${c.k > 1 ? `, his ${nthWord(c.k)} straight game with ${H[c.key]?.what || hit.what}` : ""}. ${hit.what[0].toUpperCase()}${hit.what.slice(1)} in ${c.k + 1} straight games ${times(n)} on file since ${H[c.key]?.from || since}${lastOf(e)}.` });
    }
    // what he tends to do: his count since the players' table starts, plus this season
    const P = players?.p?.[id] || null, ownBest = {};
    for (const key of new Set([...Object.keys(P?.k || {}), ...Object.keys(m.cnt)])) {
      const past = P?.k?.[key]?.[0] || 0, now = m.cnt[key] || 0, n = past + now; if (n < OWN.min) continue;
      const [tid] = key.split("."), hist = H[key] || null, cand = { key, n, now, rate: rateOf(hist), before: hist?.n || 0, grade: hist ? "x" : null };
      if (!ownBest[tid] || rarer(cand, ownBest[tid])) ownBest[tid] = cand;
    }
    for (const c of Object.values(ownBest)) {
      const hist = H[c.key], league = (players?.league?.[c.key] || 0) + (leagueSeason[c.key] || 0), games = (P?.g || 0) + m.gp;
      const last = [P?.k?.[c.key]?.[1], m.lastD[c.key]].filter(Boolean).sort().pop() || null, rate = Math.round(c.rate * 10) / 10;
      out.owners.push({ ...base, key: c.key, f: TEMPLATES.find((t) => t.id === c.key.split(".")[0])?.f, what: hist?.what || c.key, n: c.n, season: c.now, games, league, last, rate, grade: hist ? gradeOf(c.rate) : null,
        text: `${name}: ${hist?.what || c.key}, ${c.n === 2 ? "twice" : `${c.n} times`} in ${games} games since ${players?.since || "this season began"}${c.now ? ` (${c.now} this season)` : ""}${league ? `; the league has ${league}` : ""}${last ? `. Last: ${md(last)}` : ""}.` });
    }
  }
  const gi = (g) => GRADES.indexOf(g ?? "common");
  out.runs.sort((a, b) => gi(a.grade) - gi(b.grade) || a.rate - b.rate || a.n - b.n || b.length - a.length || a.name.localeCompare(b.name));
  out.owners.sort((a, b) => gi(a.grade) - gi(b.grade) || (b.league ? b.n / b.league : 0) - (a.league ? a.n / a.league : 0) || b.n - a.n || a.name.localeCompare(b.name));
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------
 * 0.119.0: live, for the NBA Live bridge (the user, 11/19 2:48 PM: "the depending on zero is a good one to flag in the
 * final five minutes… if it doesn't ping until the end of the game, it could get lost if it's immediately deactivated.
 * The others seem fine to me").
 *
 * GROW: a line that, once true, stays true however long he plays (every condition is "at least N" of something that
 * only goes up; a player who has fouled out is finished). It can be said the moment it happens.
 * LATE: a line that one more basket, free throw, rebound or minute can undo (it rests on a zero, a ratio, an exact
 * number, a low total, or few minutes). It is said in the final five minutes while it stands, and at the final.
 * FINAL (0.222.0): the LATE lines said at the final only (below).
 * Every template is in exactly one list (tested), and no line that only grows can undo a GROW template (tested).
 * This file has no imports: the bridge reads its published copy as text.
 * ------------------------------------------------------------------------------------------------------------- */
const GROW = ["fta", "ftmiss", "greb", "cast", "gblk", "c3", "reb3x", "ast3x", "foulout", "tov", "x5", "pair", "bench", "erupt"];
const LATE = ["noft", "ftshare", "nofg", "all3", "ofg", "o3", "brick", "perfg", "perft", "empty", "ast0", "reb0", "min0", "noshot", "noshotbig", "tov0", "pts0reb", "blk0reb", "nothing", "quick", "zeromin", "ones", "lowpts", "dud"];
const LATE_SECS = 300;
// 0.222.0 (the user, 12/2, of two "in the box score without a minute played" cards at two minutes to go, on players who
// had just checked in and finished with 2 minutes each: "how odd are these lines really?"; 12/3, asked whether it should
// wait for the final: "yes wait"). FINAL: a LATE line that is true of every player in his first seconds on the floor, so
// "as it stands" says nothing. It is said at the final only.
const FINAL = ["zeromin"];
const liveKind = (id) => (GROW.includes(id) ? "grow" : FINAL.includes(id) ? "final" : "late");

/* ---------------------------------------------------------------------------------------------------------------
 * A player's own bar on an out-of-role line he makes a habit of.
 *
 * 0.179.0 (the user, 11/28, of "Nikola Jokic (DEN) — 15 assists by a center · The 39th since 1993-94": "jokic is the
 * outlier for center assist odd line. i think the alerts start around 12 for a center. recalibrate where to start the
 * alert for jokic"): he had 37 of the 38 before it. I made it a rule from each player's last three seasons (a line
 * reached more than 6 times starts where he has been 6 times or fewer), which put Jokić at 18 and also moved Josh
 * Hart, Luka Dončić, Josh Giddey and Naz Reid.
 * 0.180.0 (the user, 12:38 AM: "i think scale back a little bit on the changes. start Jokic alert at 16. keep hart,
 * giddey and doncic at 15"): no rule. The bars are the user's, by name, and only those: OWN_BAR.set. Everyone else
 * starts where the line does (Naz Reid's threes as a center are back at 6).
 *   games: { id: [{ d, reb, ast, blk, fg3m }] } every regular-season game of his career
 * -> { id: { cast: [start, times he has reached it in his career, his career high] } } for the players in OWN_BAR.set
 */
const OWN_BAR = { by: { greb: "reb", cast: "ast", gblk: "blk", c3: "fg3m" },
  set: { "3112335": { cast: 16 } } };   // Nikola Jokić, a center's assists: 16 (the user, 11/28)
function ownBars({ games = {} } = {}) {
  const out = {};
  for (const [id, bars] of Object.entries(OWN_BAR.set)) {
    const gs = Array.isArray(games[id]) ? games[id] : [];
    for (const [tid, start] of Object.entries(bars)) {
      const stat = OWN_BAR.by[tid];
      if (!stat || !(start > 0)) continue;
      (out[id] ??= {})[tid] = [start, gs.filter((g) => g[stat] >= start).length, gs.reduce((a, g) => Math.max(a, g[stat] || 0), 0)];
    }
  }
  return out;
}

/**
 * 0.180.0 (the user, 11/28, of "Cooper Flagg (DAL) — 34 points, 7 rebounds, 8 assists, 5 steals and 4 blocks · About 1.6 a
 * season" with only PTS, REB and AST printed under it: "why werent steals and blocks considered when determining odd
 * lines. or even three-pointers?"). They were: the line carded because he had 4 or more in all five columns. But the
 * count on the card was the rule's floor (anyone with 4, 4, 4, 4 and 4: 119 since 1993-94), not his line.
 * This counts HIS line: the games on the list of every such line that have at least his number in each of the five.
 *   list: [[pts, reb, ast, stl, blk, name, date], …] (oddlive.json's `x5`: the history's and this season's before today)
 * -> { n, names: [[name, date, "34 points, 7 rebounds, …"], … newest first, 5 at most] }
 */
function wholeLine(l, list) {
  const mine = [l.pts, l.reb, l.ast, l.stl, l.blk], hit = (list || []).filter((g) => mine.every((v, i) => (g[i] || 0) >= v));
  hit.sort((a, b) => String(b[6]).localeCompare(String(a[6])));
  return { n: hit.length, names: hit.slice(0, 5).map((g) => [g[5], g[6], `${g[0]} points, ${g[1]} rebounds, ${g[2]} assists, ${g[3]} steals and ${g[4]} blocks`]) };
}

/**
 * For one live line: one hit a template (the rarest level it passes), with how rare the class is.
 *   table: docs/data/oddlive.json's `t`: { "id.k": [times before today, per season lately, last name, last date, the five
 *          most recent, its first season (0.228.0), the seasons counted] }
 * -> [{ id, key, f, live: "grow" | "late", what, say, grade, rate, before, last, from, note }], rarest first.
 */
function liveHits(l, x, table, from = "1993-94", own = null, x5 = null) {
  const best = {};
  for (const h of matchLine(l, x)) {
    // 0.179.0: a line this player makes a habit of starts at his own bar (see ownBars)
    const bar = own && own[h.id] && OWN_BAR.by[h.id] ? own[h.id] : null;
    if (bar && !(l[OWN_BAR.by[h.id]] >= bar[0])) continue;
    if (bar) h.own = { start: bar[0], times: bar[1], high: bar[2] };
    const e = table?.[h.key] || null, cand = { ...h, rate: e ? e[1] : 0, before: e ? e[0] : 0, grade: e ? gradeOf(e[1]) : null, last: e && e[2] ? [e[2], e[3]] : null, recent: e && Array.isArray(e[4]) ? e[4] : [], from: (e && e[5]) || from };
    if (!best[h.id] || rarer(cand, best[h.id])) best[h.id] = cand;
  }
  // 0.180.0: a line with 4+ in all five columns is counted as HIS line (wholeLine), and ranked by that count
  if (best.x5 && Array.isArray(x5)) { const w = wholeLine(l, x5); const per = Math.round((w.n / ((table?.[best.x5.key] || [])[6] || 33)) * 10) / 10;   // a season, over the seasons counted (33 before 0.228.0)
    best.x5 = { ...best.x5, whole: w, what: `at least ${l.pts} points, ${l.reb} rebounds, ${l.ast} assists, ${l.stl} steals and ${l.blk} blocks`, before: w.n, rate: per, grade: gradeOf(per), recent: w.names, last: w.names[0] ? [w.names[0][0], w.names[0][1]] : null }; }
  return Object.values(best).map((h) => ({ ...h, live: liveKind(h.id), note: note(h, { from: h.from || from }) }))
    .sort((a, b) => GRADES.indexOf(a.grade ?? "common") - GRADES.indexOf(b.grade ?? "common") || a.rate - b.rate || a.before - b.before);
}
    return { ODD, GRADES, FAMILY, TEMPLATES, TOV_PF, ODD_FIRST, ODD_READS, readsOf, firstYearOf, NO_TOV_PF, LATE_NAMES, posGroup, matchLine, rateOf, gradeOf, STARTERS, oddNights, note, sentence, shortNote, RUN_MIN, RUN_MAX, RUN_READS, runFirstYear, RUNS, runLengths, OWN, oddWatch, GROW, LATE, LATE_SECS, FINAL, liveKind, OWN_BAR, ownBars, wholeLine, liveHits };
  })();
  var RARE_RULES = (function () {
/**
 * Rare combinations (0.141.17; the user, 11/21: "I'm more concerned about flagging this stuff in real time in the nba live
 * app", "should warn ahead of time", "five or fewer"). A player's line that, in every column of a combination, has been
 * matched or beaten in 4 or fewer regular-season games since 1993-94, so tonight's would be one of five or fewer: Victor
 * Wembanyama's 52 points and 24 rebounds (no one else), Nikola Jokić's 56-16-15.
 *
 * No imports: the NBA Live bridge reads this file as text (docs/lib/situations/linerare.js, a copy the build keeps) and
 * the build imports it (scripts/situations.js → docs/data/linerare.json). One set of rules for both.
 *
 * The published file holds, per combination, a boundary and a short list:
 *   zmin[x][y]  the smallest value of the third stat at which 4 or fewer games since 1993-94 are at least (x, y, z) in
 *               all three. The count only falls as z rises, so "4 or fewer" is z >= zmin[x][y]. (Few shots: per points
 *               total, the most shots at which 4 or fewer games had at least those points on at most those shots.)
 *   games       every game whose own count is 5 or fewer. Any game at least as big as tonight's line in every column
 *               has a count no bigger than tonight's, so when tonight's is 4 or fewer every such game is on this list:
 *               counting the list gives the exact number, and names them.
 */
const RARE_MAX = 4;   // games before tonight: tonight's would be the 5th or fewer
const COMBOS = [
  { id: "pra", keys: ["pts", "reb", "ast"], caps: [100, 40, 30] },
  { id: "p3a", keys: ["pts", "fg3m", "ast"], caps: [100, 16, 30] },
  { id: "rbp", keys: ["reb", "blk", "pts"], caps: [40, 15, 100] },
  { id: "sbp", keys: ["stl", "blk", "pts"], caps: [12, 15, 100] },
  { id: "asp", keys: ["ast", "stl", "pts"], caps: [30, 12, 100] },
  // 0.212.0 (the user, 12/2, after a replay of the season: one more card in 41 nights, warnings 3 -> 9: "yes to the nba live
  // cards"): the other fifteen threes of the six counting stats, so every combination is checked (Luka Dončić's 15 rebounds,
  // 8 threes and 5 steals, 11/1/26). The first five keep their ids and their place: on a tie the older combination leads.
  { id: "prt", keys: ["pts", "reb", "fg3m"], caps: [100, 40, 16] },
  { id: "prs", keys: ["pts", "reb", "stl"], caps: [100, 40, 12] },
  { id: "pab", keys: ["pts", "ast", "blk"], caps: [100, 30, 15] },
  { id: "pts3", keys: ["pts", "fg3m", "stl"], caps: [100, 16, 12] },
  { id: "ptb", keys: ["pts", "fg3m", "blk"], caps: [100, 16, 15] },
  { id: "rat", keys: ["reb", "ast", "fg3m"], caps: [40, 30, 16] },
  { id: "ras", keys: ["reb", "ast", "stl"], caps: [40, 30, 12] },
  { id: "rab", keys: ["reb", "ast", "blk"], caps: [40, 30, 15] },
  { id: "rts", keys: ["reb", "fg3m", "stl"], caps: [40, 16, 12] },
  { id: "rtb", keys: ["reb", "fg3m", "blk"], caps: [40, 16, 15] },
  { id: "rsb", keys: ["reb", "stl", "blk"], caps: [40, 12, 15] },
  { id: "ats", keys: ["ast", "fg3m", "stl"], caps: [30, 16, 12] },
  { id: "atb", keys: ["ast", "fg3m", "blk"], caps: [30, 16, 15] },
  { id: "asb", keys: ["ast", "stl", "blk"], caps: [30, 12, 15] },
  { id: "tsb", keys: ["fg3m", "stl", "blk"], caps: [16, 12, 15] },
];
const FEW = { id: "few", minPts: 30, capPts: 100, capFga: 60 };   // points on few shots: can be undone by a miss
const WORD = { pts: ["point", "points"], reb: ["rebound", "rebounds"], ast: ["assist", "assists"], fg3m: ["three", "threes"], stl: ["steal", "steals"], blk: ["block", "blocks"] };
const ORDER = ["pts", "reb", "ast", "fg3m", "stl", "blk"];
const STEP = { pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 };   // how close counts as "on the verge"
// A stat counts toward a combination only when it is notable on its own: "50 points, 23 rebounds and 1 block" is rare only
// because of the 1 block, which no one would say. Below these it is left out (set to 0) before anything is counted.
const NOTABLE = { pts: 20, reb: 10, ast: 10, fg3m: 5, stl: 4, blk: 4 };
function notable(keys, l) { const t = Object.assign({}, l); for (const k of keys) if ((Number(t[k]) || 0) < (NOTABLE[k] || 0)) t[k] = 0; return t; }
// 0.224.0 (the user, 12/3, of Luka Dončić's 45 points, 12 rebounds, 11 assists and 5 steals, carded as "11 assists, 7 threes
// and 5 steals": "Whole line check if it makes the line rarer. Sometimes only a few stats increase the rarity."). The
// combinations above are three stats at a time. WHOLE: when four or more of his stats are notable, the same count is taken
// over all of them at his own numbers, from a list of every line with WHOLE.min notable stats (594 since 1973-74). It is
// said only when that count is lower than every three's, and with the fewest stats that give it.
const WHOLE = { id: "all", min: 4 };
const WCOL = { pts: 0, reb: 1, ast: 2, fg3m: 3, stl: 4, blk: 5 };
/** A line as a row of the whole-line list, or null when fewer than WHOLE.min of its stats are notable. -1: not on file. */
function wholeRow(r) {
  const v = ORDER.map((k) => (r[k] == null ? -1 : Math.floor(Number(r[k]) || 0)));
  return ORDER.filter((k, i) => v[i] >= NOTABLE[k]).length >= WHOLE.min ? [...v, r.name, r.team, r.d, r.gid || null] : null;
}
function subsets(keys, min) {
  const out = [];
  for (let m = 1; m < 1 << keys.length; m++) { const sub = keys.filter((_, i) => m & (1 << i)); if (sub.length >= min) out.push(sub); }
  return out.sort((a, b) => a.length - b.length || a.map((k) => ORDER.indexOf(k)).join("").localeCompare(b.map((k) => ORDER.indexOf(k)).join("")));
}
/** Games before tonight at least his line in every stat of `keys` (steals and blocks: from their first whole season). */
function wholeCount(data, keys, l, exclude) {
  const W = data && data.whole;
  if (!W || !Array.isArray(W.games)) return null;
  const late = keys.includes("stl") || keys.includes("blk"), start = late && W.sb ? `${String(W.sb).slice(0, 4)}-08-01` : "";
  return W.games.filter((g) => String(g[8]) >= start && keys.every((k) => g[WCOL[k]] >= (Number(l[k]) || 0)) && !(exclude && g[9] && String(g[9]) === String(exclude)));
}

// ---------- build side ----------
/** Histogram of lines: Map key "x,y,z" -> count, capped. */
function cell(r, c) { return c.keys.map((k, i) => Math.min(c.caps[i], Math.max(0, Math.floor(Number(r[k]) || 0)))); }
/**
 * hist: { pra: [[x,y,z,n],…], …, few: [[pts,fga,n],…] } (the archive's counts), rows: this season's player lines
 * ({ pts, reb, ast, fg3m, stl, blk, fga }), top: { pra: [[x,y,z,name,team,date],…], … } (the archive's games whose own
 * count is small), season: the same for this season's rows (name, team, date, gid on each). -> the published object.
 */
function buildRare({ hist, top, rows, from = "1993-94", before = null, big = null, bigFrom = null }) {
  const out = { v: 1, from, before, max: RARE_MAX, combos: {}, few: null };
  // 0.224.0: every line with WHOLE.min notable stats, the archive's and this season's (the whole-line count)
  if (Array.isArray(big)) out.whole = { from: (bigFrom && bigFrom.base) || from, sb: (bigFrom && bigFrom.sb) || from, games: [...big, ...rows.map(wholeRow).filter(Boolean)] };
  for (const c of COMBOS) {
    const [A, B, C] = c.caps, ix = (x, y, z) => (x * (B + 1) + y) * (C + 1) + z, G = new Int32Array((A + 1) * (B + 1) * (C + 1));
    for (const [x, y, z, n] of hist[c.id] || []) G[ix(x, y, z)] += n;
    for (const r of rows) { const [x, y, z] = cell(r, c); G[ix(x, y, z)]++; }
    for (let x = A; x >= 0; x--) for (let y = B; y >= 0; y--) for (let z = C; z >= 0; z--) {
      let v = G[ix(x, y, z)];
      if (x < A) v += G[ix(x + 1, y, z)]; if (y < B) v += G[ix(x, y + 1, z)]; if (z < C) v += G[ix(x, y, z + 1)];
      if (x < A && y < B) v -= G[ix(x + 1, y + 1, z)]; if (x < A && z < C) v -= G[ix(x + 1, y, z + 1)]; if (y < B && z < C) v -= G[ix(x, y + 1, z + 1)];
      if (x < A && y < B && z < C) v += G[ix(x + 1, y + 1, z + 1)];
      G[ix(x, y, z)] = v;
    }
    const zmin = [];
    for (let x = 0; x <= A; x++) { const row = []; for (let y = 0; y <= B; y++) { let z = 0; while (z <= C && G[ix(x, y, z)] > RARE_MAX) z++; row.push(z); } zmin.push(row); }
    const count = (x, y, z) => G[ix(x, y, z)];
    const games = [];
    for (const g of top[c.id] || []) if (count(g[0], g[1], g[2]) <= RARE_MAX + 1) games.push(g);
    for (const r of rows) { const [x, y, z] = cell(r, c); if (count(x, y, z) <= RARE_MAX + 1) games.push([x, y, z, r.name, r.team, r.d, r.gid || null]); }
    out.combos[c.id] = { keys: c.keys, caps: c.caps, zmin, games };
  }
  // Few shots: count(points >= p, shots <= f)
  {
    const P = FEW.capPts, F = FEW.capFga, H = new Int32Array((P + 1) * (F + 1)), ix = (p, f) => p * (F + 1) + f;
    for (const [p, f, n] of hist.few || []) H[ix(p, f)] += n;
    for (const r of rows) H[ix(Math.min(P, r.pts | 0), Math.min(F, r.fga | 0))]++;
    for (let p = P; p >= 0; p--) for (let f = 0; f <= F; f++) { let v = H[ix(p, f)]; if (p < P) v += H[ix(p + 1, f)]; if (f > 0) v += H[ix(p, f - 1)]; if (p < P && f > 0) v -= H[ix(p + 1, f - 1)]; H[ix(p, f)] = v; }
    const fmax = [];
    for (let p = 0; p <= P; p++) { let f = -1; if (p >= FEW.minPts) while (f + 1 <= F && H[ix(p, f + 1)] <= RARE_MAX) f++; fmax.push(f); }
    const games = [];
    for (const g of top.few || []) if (H[ix(g[0], g[1])] <= RARE_MAX + 1) games.push(g);
    for (const r of rows) { const p = Math.min(P, r.pts | 0), f = Math.min(F, r.fga | 0); if (p >= FEW.minPts && H[ix(p, f)] <= RARE_MAX + 1) games.push([p, f, r.name, r.team, r.d, r.gid || null]); }
    out.few = { fmax, games };
  }
  return out;
}

// ---------- live side (the bridge) ----------
function cap(v, c) { return Math.min(c, Math.max(0, Math.floor(Number(v) || 0))); }
/** Games before tonight at least (x, y, z), or null when more than RARE_MAX. exclude: tonight's game id, if a build already has it. */
function pastCount(data, id, vals, exclude) {
  const c = data && data.combos && data.combos[id];
  if (!c) return null;
  const v = c.keys.map((k, i) => cap(vals[k], c.caps[i]));
  if (v[2] < c.zmin[v[0]][v[1]]) return null;
  const who = c.games.filter((g) => g[0] >= v[0] && g[1] >= v[1] && g[2] >= v[2] && !(exclude && g[6] && String(g[6]) === String(exclude)));
  return who.length <= RARE_MAX ? who : null;
}
function fewCount(data, pts, fga, exclude) {
  const F = data && data.few;
  if (!F) return null;
  const p = cap(pts, FEW.capPts), f = cap(fga, FEW.capFga);
  if (p < FEW.minPts || f > F.fmax[p]) return null;
  const who = F.games.filter((g) => g[0] >= p && g[1] <= f && !(exclude && g[5] && String(g[5]) === String(exclude)));
  return who.length <= RARE_MAX ? who : null;
}
const n2 = (k, v) => `${v} ${WORD[k][v === 1 ? 0 : 1]}`;
function phrase(keys, l) {
  const ks = ORDER.filter((k) => keys.includes(k)), parts = ks.map((k) => n2(k, l[k]));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
}
/** The stats of a combination that matter: one whose removal (set to 0) leaves the count the same is left out. */
function needed(data, c, l, n, exclude) {
  let keys = c.keys.slice();
  for (const k of c.keys) {
    if (keys.length <= 1) break;
    const t = Object.assign({}, l); for (const o of c.keys) if (!keys.includes(o) || o === k) t[o] = 0;
    const w = pastCount(data, c.id || COMBO_ID(c), t, exclude);
    if (w && w.length === n) keys = keys.filter((x) => x !== k);
  }
  return keys;
}
const COMBO_ID = (c) => COMBOS.find((x) => x.keys.join() === c.keys.join()).id;
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const mdY = (d) => { const [y, m, dd] = String(d).split("-"); return `${+m}/${+dd}/${String(y).slice(2)}`; };
const who = (g, i) => `${g[i]} ${mdY(g[i + 2])}`;
/**
 * A live line -> { hits: [...], warn: [...] }. hit: { id, keys, say, n (games before tonight), before: [names], live: "grow" | "late" }.
 * warn: { id, stat, more, say } — a step of STEP[stat] or less would make a growing line a hit.
 */
function liveRare(data, l, { exclude = null } = {}) {
  const hits = [], warn = [];
  if (!data || !data.combos) return { hits, warn };
  for (const c0 of COMBOS) {
    const c = Object.assign({ id: c0.id }, data.combos[c0.id] || {});
    if (!c.zmin) continue;
    const ln = notable(c0.keys, l);
    if (c0.keys.filter((k) => ln[k] > 0).length < 2 && !c0.keys.some((k) => (Number(l[k]) || 0) + (STEP[k] || 0) >= NOTABLE[k] && !(ln[k] > 0))) continue;
    const w = c0.keys.filter((k) => ln[k] > 0).length >= 2 ? pastCount(data, c0.id, ln, exclude) : null;
    if (w) {
      const keys = needed(data, c, ln, w.length, exclude);
      hits.push({ id: c0.id, keys, n: w.length, live: "grow", line: phrase(keys, ln),
        before: w.slice().sort((a, b) => String(b[5]).localeCompare(String(a[5]))).map((g) => who(g, 3)) });
      continue;
    }
    for (const k of c0.keys) {
      for (let d = 1; d <= (STEP[k] || 0); d++) {
        const t = notable(c0.keys, Object.assign({}, l, { [k]: (Number(l[k]) || 0) + d }));
        if (c0.keys.filter((x) => t[x] > 0).length < 2) continue;
        const w2 = pastCount(data, c0.id, t, exclude);
        if (w2) { const keys = needed(data, c, t, w2.length, exclude); warn.push({ id: c0.id, stat: k, more: d, now: Number(l[k]) || 0, n: w2.length, keys, line: phrase(keys, t) }); break; }
      }
    }
  }
  // Points on few shots, unless the points alone are that rare (then it's a single-game list's card, not this one).
  const f = fewCount(data, l.pts, l.fga, exclude);
  if (f && !fewCount(data, l.pts, FEW.capFga, exclude)) hits.push({ id: "few", keys: ["pts", "fga"], n: f.length, live: "late", line: `${l.pts} points on ${l.fga} shot${l.fga === 1 ? "" : "s"}`,
    before: f.slice().sort((a, b) => String(b[4]).localeCompare(String(a[4]))).map((g) => who(g, 2)) });
  // A combination, not one number: a line rare in one stat alone is the all-time single-game lists' card. One entry per wording.
  const seen = new Set();
  const ci = (id) => { const i = COMBOS.findIndex((c) => c.id === id); return i < 0 ? COMBOS.length : i; };
  const H = hits.filter((h) => h.keys.length >= 2).sort((a, b) => a.n - b.n || a.keys.length - b.keys.length || ci(a.id) - ci(b.id))
    .filter((h) => !seen.has(h.line) && seen.add(h.line));
  // 0.224.0: the whole line, when it is rarer than any three of its stats; with the fewest stats that give that count.
  const nk = ORDER.filter((k) => (Number(l[k]) || 0) >= NOTABLE[k]);
  if (nk.length >= WHOLE.min && data.whole) {
    const full = wholeCount(data, nk, l, exclude), least = H.length ? H[0].n : Infinity;
    if (full && full.length <= RARE_MAX && full.length < least) {
      const keys = subsets(nk, WHOLE.min).find((sub) => wholeCount(data, sub, l, exclude).length === full.length);
      const w = wholeCount(data, keys, l, exclude), late = keys.includes("stl") || keys.includes("blk");
      H.unshift({ id: WHOLE.id, keys, n: w.length, live: "grow", line: phrase(keys, l), from: late ? data.whole.sb : data.whole.from,
        before: w.slice().sort((a, b) => String(b[8]).localeCompare(String(a[8]))).map((g) => who(g, 6)) });
    }
  }
  // Warnings only while nothing is a hit yet; the closest first.
  const seenW = new Set();
  const W = H.length ? [] : warn.filter((w) => w.keys.length >= 2).sort((a, b) => a.n - b.n || a.more - b.more).filter((w) => { const k = warnText(w); return !seenW.has(k) && seenW.add(k); });
  return { hits: H, warn: W };
}
function ordinal(n) { return ord(n); }
/** "no one else since 1993-94" / "the 3rd time since 1993-94". */
function countText(n, from = "1993-94") { return n === 0 ? `no one else has done that since ${from}` : `the ${ord(n + 1)} time since ${from}`; }
function warnText(w, from = "1993-94") {
  // bridge v105 (the user's rule, restated in NBA Live's note of 12/21: "no 'N to go' on any card, in any wording"): tonight's
  // number and the line it would make, not the difference. Was "2 more assists would make it 34 points, 19 rebounds and 13
  // assists: done once since 1973-74".
  const now = w.now != null ? `at ${w.now} ${WORD[w.stat][w.now === 1 ? 0 : 1]}: ` : "";
  return `${now}${w.line} has been done ${w.n === 0 ? `by no one since ${from}` : `${w.n === 1 ? "once" : `${w.n} times`} since ${from}`}`;
}
    return { RARE_MAX, COMBOS, FEW, STEP, NOTABLE, WHOLE, wholeRow, wholeCount, buildRare, pastCount, fewCount, phrase, liveRare, ordinal, countText, warnText };
  })();
  var FEAT_RULES = (function () {
/**
 * Career feat boards and live streaks (0.142; pure, no imports: bundled into docs/bridge/cc-bridge.js as FEAT_RULES by
 * tools/bundle-bridge-rules.mjs, and used by the build for the site's lines). The user, 11/21: "proceed with your
 * suggestions" (combination-feat boards with an active player near the top; live streak cards from the game notes).
 *
 * A board: { label, one (one game: "30-10-5 game"), short, min: { stat: n }, max?: { stat: n }, td?: true, since?,
 * rows: [{ name, id?, now, live?, atLeast? }] }. Its counts are Basketball-Reference's career game-finder results as the
 * user sent them (all of NBA history, regular season) plus the qualifying games in our box scores since; or (since:
 * "1993-94", 0.142.1) our own box scores, where a count marked atLeast may be short and is never passed, tied or placed. A card only when a game moves a player on the board: passing or tying a
 * name, or adding to a record he holds. A board with a ceiling (single-digit points) can be undone by more scoring, so
 * it is said only late, "as it stands", like the rare lines.
 *
 * A streak: { tests: ["dd" | "td" | "start" | { k, min }], n } for a player, or a team streak (see teamStake).
 */
const FEAT_STEP = { pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 };   // how close counts as "on the verge"
const FEAT_WORD = { pts: ["point", "points"], reb: ["rebound", "rebounds"], ast: ["assist", "assists"], fg3m: ["three", "threes"], stl: ["steal", "steals"], blk: ["block", "blocks"] };
const say = (k, n) => `${n} ${FEAT_WORD[k] ? FEAT_WORD[k][n === 1 ? 0 : 1] : k}`;
const featOrd = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const isTd = (l) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(l[k]) || 0) >= 10).length >= 3;
const isDd = (l) => ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(l[k]) || 0) >= 10).length >= 2;

/** Does a line meet the board? */
function qualifies(board, l) {
  for (const k in board.min || {}) if ((Number(l[k]) || 0) < board.min[k]) return false;
  for (const k in board.max || {}) if ((Number(l[k]) || 0) > board.max[k]) return false;
  return !board.td || isTd(l);
}

/** What a line still lacks: [[stat, more]], or null when it can't get there (a ceiling already passed). A triple-double
 *  board's missing third stat is the nearest of the others. */
function shortOf(board, l) {
  for (const k in board.max || {}) if ((Number(l[k]) || 0) > board.max[k]) return null;
  const out = [];
  for (const k in board.min || {}) { const m = board.min[k] - (Number(l[k]) || 0); if (m > 0) out.push([k, m]); }
  if (board.td && !isTd(Object.assign({}, l, Object.fromEntries(out.map(([k, m]) => [k, (Number(l[k]) || 0) + m]))))) {
    const t = Object.assign({}, l); for (const [k, m] of out) t[k] = (Number(t[k]) || 0) + m;
    const tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, 10 - (Number(t[k]) || 0)]).filter((x) => x[1] > 0).sort((a, b) => a[1] - b[1]);
    const have = 5 - tens.length;
    for (const x of tens.slice(0, Math.max(0, 3 - have))) out.push(x);
  }
  return out;
}

/** Where a count puts a player on a board (others only): his place, who he passes going from `before` to `after`, who he
 *  ties, the leader. Rows are { name, now }. */
// A count marked atLeast is taken to be up to this much short (the archive misses about 13% of games in its worst seasons,
// and these feats come once in dozens of games): a lead or a place is said only when that couldn't change it.
const LEAD_SLACK = 2;
function standing(rows, me, before, after) {
  const others = rows.filter((r) => r.name !== me);
  // A count marked atLeast (games missing from our box scores) may be higher: never passed or tied, and if it is at or
  // below his, his place isn't known.
  const sure = others.filter((r) => !r.atLeast), unsure = others.filter((r) => r.atLeast);
  const place = 1 + others.filter((r) => r.now > after).length;
  const placeKnown = !unsure.some((r) => r.now <= after && r.now + LEAD_SLACK >= after);
  const passed = sure.filter((r) => r.now >= before && r.now < after).sort((a, b) => b.now - a.now);
  const tied = sure.filter((r) => r.now === after);
  const top = others.reduce((a, r) => (!a || r.now > a.now ? r : a), null);
  const next = others.filter((r) => r.now > after).sort((a, b) => a.now - b.now)[0] || null;
  const clear = (n) => !unsure.some((r) => r.now + LEAD_SLACK >= n);
  return { place, placeKnown, passed, tied, top, next, leading: place === 1 && !tied.length && clear(after), wasLeading: !!top && before > top.now && clear(before) };
}

const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
// Two names said; past that, "Larry Bird, Jason Kidd and three others".
const names = (L) => (L.length === 1 ? L[0].name : L.length === 2 ? `${L[0].name} and ${L[1].name}`
  : L.length === 3 ? `${L[0].name}, ${L[1].name} and ${L[2].name}` : `${L[0].name}, ${L[1].name} and ${WORDS[L.length - 2] || L.length - 2} others`);

/** What a qualifying game does: null unless it moves him (passes or ties a name, or adds to a record he holds). */
function featMove(board, me, before) {
  const after = before + 1, s = standing(board.rows || [], me, before, after);
  if (!s.passed.length && !s.tied.length && !s.wasLeading) return null;
  // A board from our own box scores says "since 1993-94"; Basketball-Reference's boards are all of NBA history.
  const where = board.since ? `since ${board.since}` : "all-time", rec = board.since ? `the most since ${board.since}` : "the NBA record";
  const at = (p) => (p === 1 ? rec : s.placeKnown ? `${featOrd(p)} ${where}` : null);
  const nth = featOrd(after);
  let what;
  if (s.wasLeading) what = `adding to ${board.since ? `his lead since ${board.since}` : "his NBA record"}${s.top ? ` (${s.top.name} is next with ${s.top.now}${s.top.atLeast ? " or more" : ""})` : ""}`;
  else if (s.leading) what = `passing ${names(s.passed)} (${s.passed[0].now}) for ${rec}`;
  else if (s.tied.length && !s.passed.length) what = `tying ${names(s.tied)}${at(s.place) ? ` for ${at(s.place)}` : ""}`;
  else what = `passing ${names(s.passed)} (${s.passed[0].now})${s.tied.length ? `, level with ${names(s.tied)}` : ""}${at(s.place) ? ` for ${s.tied.length ? "a share of " : ""}${at(s.place)}` : ""}`;
  return { after, place: s.placeKnown ? s.place : null, record: s.place === 1 && s.placeKnown, passed: s.passed.map((r) => r.name), tied: s.tied.map((r) => r.name), top: s.top,
    what, text: `his ${nth} ${board.one || board.label}, ${what}`, s };
}

/** The pre-game line for a board player: what his next qualifying game would do, or null. */
function featNext(board, row) {
  const m = featMove(board, row.name, row.now);
  return m ? { ...m, line: `${row.name}: his next ${board.one || board.label} would be his ${featOrd(m.after)}, ${m.what}` } : null;
}

/** Live: a hit (qualifies now and moves him) or a warning (one stat short by a step or less, and getting there would move
 *  him). `before` is his count entering tonight. -> { hit } | { warn: { k, more } } | null */
function featLive(board, me, before, l) {
  if (qualifies(board, l)) { const m = featMove(board, me, before); return m ? { hit: m } : null; }
  const s = shortOf(board, l);
  if (!s || s.length !== 1 || s[0][1] > (FEAT_STEP[s[0][0]] || 0)) return null;
  if (board.max) return null;                         // a ceiling: only said once it stands
  const m = featMove(board, me, before);
  return m ? { warn: { k: s[0][0], more: s[0][1], now: Number(l[s[0][0]]) || 0, move: m } } : null;
}
// bridge v105 (the user's rule, in NBA Live's note of 12/21: no "N to go" on any card, in any wording): tonight's number and
// what the game would be, not the difference. Was "3 points from his 157th 30-10-5 game, tying Old Guard for 2nd all-time".
const featWarnText = (board, w) => (w.now != null ? `at ${say(w.k, w.now)}: ${w.move.text}` : `${say(w.k, w.more)} from ${w.move.text}`);

// ---- streaks ----
/** Does a line meet a streak's tests? */
function streakMet(tests, l) {
  return (tests || []).every((x) => (x === "dd" ? isDd(l) : x === "td" ? isTd(l) : x === "start" ? !!l.starter : (Number(l[x.k]) || 0) >= x.min));
}
/** What a line still lacks for a streak's tests (stat tests only): [[stat, more]]. */
function streakShort(tests, l) {
  const out = [];
  for (const x of tests || []) {
    if (x && x.k) { const m = x.min - (Number(l[x.k]) || 0); if (m > 0) out.push([x.k, m]); }
    else if (x === "dd" || x === "td") {
      const need = x === "dd" ? 2 : 3, tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, 10 - (Number(l[k]) || 0)]).sort((a, b) => a[1] - b[1]);
      for (const t of tens.slice(0, need)) if (t[1] > 0) out.push(t);
    }
  }
  return out;
}
const shortText = (L) => L.map(([k, m]) => say(k, m)).join(" and ");
/**
 * bridge v105 (NBA Live's note of 12/21, JJ's go: "drop the 'N short of' part and show tonight's numbers and what the streak
 * needs instead"): tonight's numbers in the stats a streak still needs, for the STREAK IN DANGER card. A stat test: that
 * stat. A double-double or triple-double: his two or three highest of points, rebounds, assists, steals and blocks.
 * -> [[stat, tonight's number]]; nowText words them ("12 points and 7 rebounds").
 */
function streakNow(tests, l) {
  const out = [], seen = new Set(), add = (k) => { if (!seen.has(k)) { seen.add(k); out.push([k, Number(l[k]) || 0]); } };
  for (const x of tests || []) {
    if (x && x.k) { if ((Number(l[x.k]) || 0) < x.min) add(x.k); }
    else if (x === "dd" || x === "td") {
      const tens = ["pts", "reb", "ast", "stl", "blk"].map((k) => [k, Number(l[k]) || 0]).sort((a, b) => b[1] - a[1]);
      if (tens.filter((t) => t[1] >= 10).length < (x === "dd" ? 2 : 3)) for (const t of tens.slice(0, x === "dd" ? 2 : 3)) add(t[0]);
    }
  }
  return out;
}
const nowText = (L) => L.map(([k, v]) => say(k, v)).join(" and ");

// ---- 0.370.125, bridge v120 (the user's decision of 12/24, in NBA Live's note: "the Command Center owns streak cards.
// NBA Live will remove its own once yours cover them"; his "Your picks are good" to the figure of the words): what NBA
// Live's own streak card carried and ours lacked. The season split and the record words are NBA Live's, as its chat
// sent them 12/24. ----
/** "last 4 of 2025-26 + 28 this season": a run's games by season, tonight's game added to this season's.
 *  seasons: [["2025-26", 4], ["2026-27", 27]], oldest first, the last one this season's; "" for a run of one season. */
function splitText(seasons, plus = 1) {
  if (!Array.isArray(seasons) || seasons.length < 2) return "";
  const last = seasons.length - 1;
  // more than three seasons (Kevin Durant's 10+ points run crosses seven) is said as one count before this season
  if (seasons.length > 3) return `${seasons.slice(0, last).reduce((t, x) => t + x[1], 0)} from ${seasons[0][0]} through ${seasons[last - 1][0]} + ${seasons[last][1] + plus} this season`;
  return seasons.map(([s, n], i) => (i === last ? `${n + plus} this season` : i === 0 ? `last ${n} of ${s}` : `${n} in ${s}`)).join(" + ");
}
const yearsOf = (x) => { const a = String(x.start || "").slice(0, 4), b = String(x.end || "").slice(0, 4); return x.when ? ` (${x.when})` : a ? ` (${a}${b && b !== a ? "-" + b.slice(2) : ""})` : ""; };
/** A run of n1 against a mark of its own (20-5-5: 20, Luka Dončić, 2019, the longest since 1976; all-time 29, Oscar
 *  Robertson). From three games off: { title: "" | "RECORD TIED SINCE 1976" | "RECORD SINCE 1976", sub } or null. */
function markWords(mark, n1) {
  if (!mark || !(mark.n > 0) || mark.n - n1 > 3) return null;
  const who = `${mark.n} · ${mark.name}${yearsOf(mark)}`, since = mark.since ? ` since ${mark.since}` : "";
  const all = mark.all ? ` · all-time ${mark.all.n}, ${mark.all.name}${yearsOf(mark.all)}` : "";
  if (n1 > mark.n) return { title: `RECORD${since.toUpperCase()}`, sub: `breaks ${who}${all}` };
  if (n1 === mark.n) return { title: `RECORD TIED${since.toUpperCase()}`, sub: `ties ${who}${all}` };
  return { title: "", sub: `record${since ? since + ":" : ""} ${who}${all}` };
}
/** Where a run of n1 stands against the top of an all-time list of runs, in NBA Live's record words.
 *  list: the other runs [{ name, n, start, end }]; was: its length before tonight. -> { title, sub } or null. */
function listWords(list, n1, was) {
  const top = (list || []).slice().sort((a, b) => b.n - a.n)[0];
  if (!top || top.n - n1 > 3) return null;
  const who = `${top.n} · ${top.name}${yearsOf(top)}`;
  if (n1 > top.n) return { title: "RECORD", sub: was > top.n ? `extends his record · next best ${top.n}, ${top.name}${yearsOf(top)}` : `breaks ${who}` };
  if (n1 === top.n) return { title: "RECORD TIED", sub: `ties ${who}` };
  return { title: "", sub: `record ${who}` };
}
/** The back of a list-run card: the ten longest with him at tonight's length, and his own row when it is lower.
 *  -> [{ rank, n, name, years, me? }] */
function listRows(list, name, n1, top = 10) {
  const L = (list || []).map((x) => ({ n: x.n, name: x.name, years: yearsOf(x).trim() })).concat([{ n: n1, name, years: "", me: true }])
    .sort((a, b) => b.n - a.n || (a.me ? -1 : b.me ? 1 : 0));
  const i = L.findIndex((r) => r.me), out = L.slice(0, top);
  if (i >= top) out.push(L[i]);
  return out.map((r) => ({ ...r, rank: L.filter((x) => x.n > r.n).length + 1 }));
}

// ---- 0.166.0: a player's runs, weighed by how rare their length is (the bars are worked out by the build:
// src/records/streakbars.js; a run: { tests, label, n, bar }) ----
/** How often a run past its bar is worth an "extended" card: every game where the bar is low (the feat is rare), every
 *  5th game for a middling bar, every 25th where runs are long (10+ points). Reaching the bar is always one. */
const runStep = (bar) => (bar <= 12 ? 1 : bar < 40 ? 5 : 25);
// 0.168.0: a run marked everyGame (the league's longest active run of 10+ or 20+ points) is a mark every game.
const runMark = (run, n1) => n1 >= run.bar && (n1 === run.bar || !!run.everyGame || n1 % runStep(run.bar) === 0);
/**
 * What, if anything, to say about one player's runs with tonight's line: one thing, the run furthest past its bar.
 *   fin: the game is over; late: the last minutes of a live game
 *   -> { kind: "ends" | "danger" | "extended", run, n1, short?, also: [run] } or null
 * "ends" and "danger" are for a run already at its bar that tonight's line doesn't meet; "extended" for a run that
 * reaches its bar or a round mark past it tonight. A run under its bar says nothing.
 */
function runCard(runs, l, { fin = false, late = false, quiet = false } = {}) {
  const R = (runs || []).filter((r) => r && r.bar > 0 && Number.isFinite(r.bar)), far = (a, b) => b.n / b.bar - a.n / a.bar;
  const unmet = R.filter((r) => r.n >= r.bar && !streakMet(r.tests, l)).sort(far);
  // quiet (0.168.0; the user, 11/26, with "25+ points in 13 straight games" beside NBA Live's own "7 straight 30-point
  // games": "why two alerts?"): NBA Live already has a streak card up for him tonight, so an every-game "extended" card
  // of ours is not added to it. A round mark of a long run and the league leader's card are rare enough to keep.
  const marks = R.filter((r) => streakMet(r.tests, l) && runMark(r, r.n + 1) && (!quiet || r.everyGame || runStep(r.bar) > 1)).sort(far);
  if (fin && unmet.length) return { kind: "ends", run: unmet[0], n1: unmet[0].n, also: unmet.slice(1) };
  if (!fin && late && unmet.length) return { kind: "danger", run: unmet[0], n1: unmet[0].n + 1, short: streakShort(unmet[0].tests, l), now: streakNow(unmet[0].tests, l), also: unmet.slice(1) };
  if (marks.length) return { kind: "extended", run: marks[0], n1: marks[0].n + 1, also: marks.slice(1) };
  return null;
}
/** Does another card tell a run, any run, of games for this player? (v97, NBA Live's rerun of 12/18, 12/19: its PERSONAL RUN
 *  card, "Jayson Tatum (BOS) scored the team's last 9 consecutive pts", kept Tatum's 35+ card off all night, and ON FIRE,
 *  "Luka Doncic streak ended at 5 consecutive makes", took Luka's 21-game card down: "Neither is a run of games, so it may be
 *  worth counting only those.") A run inside one game (points, makes, shots, free throws, possessions) is not one. */
function saysAnyRun(text, name) {
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), t = flat(text);
  const last = flat(name).replace(/\s+(?:jr\.?|sr\.?|ii|iii|iv)$/, "").split(" ").pop();
  if (!last || !t.includes(last)) return false;
  const inGame = /\b(?:straight|consecutive)\s+(?:[a-z0-9+-]+\s+){0,2}?(?:pts|points|makes|made|shots|field goals|free throws|fts|baskets|buckets|threes|3s|3-pointers|possessions|minutes|stops|trips)\b|\bmakes? in a row\b|\bpoints? in a row\b|\bshots? in a row\b|\bfree throws? in a row\b/;
  const games = /\b(?:straight|consecutive)\s+(?:[a-z0-9+-]+\s+){0,3}?(?:games?|starts|contests|outings|nights|double-doubles|triple-doubles|seasons)\b|\bgames? in a row\b|\b\d+-game\b|\b(?:straight|consecutive)\s+\d+-point games\b/;
  return games.test(t) && !(inGame.test(t) && !/\bgames?\b/.test(t));
}
/** Does another card's text already tell this run for this player ("21 straight double-doubles")? NBA Live has its own
 *  streak cards; where it has said a run, the bridge doesn't say it again. */
function saysRun(text, name, tests) {
  const flat = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), t = flat(text);
  const last = flat(name).replace(/\s+(?:jr\.?|sr\.?|ii|iii|iv)$/, "").split(" ").pop();
  if (!last || !t.includes(last) || !/\bstraight\b|\bconsecutive\b|\bin a row\b/.test(t)) return false;
  const WORD = { pts: "(?:points?|pts|-point)", reb: "(?:rebounds?|reb)", ast: "(?:assists?|ast)", stl: "(?:steals?|stl)", blk: "(?:blocks?|blk)", fg3m: "(?:threes?|3-?pointers?|3pm|3s)" };
  return (tests || []).every((x) => x === "dd" ? /double-double/.test(t) : x === "td" ? /triple-double/.test(t)
    : x && x.k && WORD[x.k] ? (x.min === 1 ? new RegExp(WORD[x.k]).test(t) : new RegExp("\\b" + x.min + "\\+?[ -]?" + WORD[x.k]).test(t)) : false);
}

/** A team streak at stake tonight? kind winVs (wins vs one opponent, home games only if home), ptsVs (points vs one
 *  opponent), winHolding (wins when holding the opponent to `max` or fewer). -> { atStake, met, ended, inDanger } */
function teamStake(t, g) {
  const us = Number(g.us) || 0, them = Number(g.them) || 0;
  if ((t.kind === "winVs" || t.kind === "ptsVs") && (g.opp !== t.opp || (t.home && !g.home))) return { atStake: false };
  if (t.kind === "ptsVs") return { atStake: true, met: us >= t.min, ended: g.final && us < t.min, inDanger: !g.final && g.late && us < t.min };
  if (t.kind === "winVs") return { atStake: true, met: g.final && us > them, ended: g.final && us < them, inDanger: !g.final && g.late && us <= them };
  if (t.kind === "winHolding") {
    if (them > t.max) return { atStake: false, off: true };
    return { atStake: true, met: g.final && us > them, ended: g.final && us < them, inDanger: !g.final && g.late && us <= them };
  }
  return { atStake: false };
}
    return { FEAT_STEP, FEAT_WORD, featOrd, qualifies, shortOf, LEAD_SLACK, standing, featMove, featNext, featLive, featWarnText, streakMet, streakShort, shortText, streakNow, nowText, splitText, markWords, listWords, listRows, runStep, runMark, runCard, saysAnyRun, saysRun, teamStake };
  })();
  // ===== END BUNDLED RULES =====
  state.oddRules = ODD_RULES && typeof ODD_RULES.liveHits === "function" && typeof ODD_RULES.liveKind === "function" ? ODD_RULES : null;
  state.rareRules = RARE_RULES && typeof RARE_RULES.liveRare === "function" && typeof RARE_RULES.countText === "function" ? RARE_RULES : null;
  state.featRules = typeof FEAT_RULES !== "undefined" && FEAT_RULES && typeof FEAT_RULES.featLive === "function" && typeof FEAT_RULES.streakMet === "function" ? FEAT_RULES : null;

  function param(name) { try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; } }
  // v28 (NBA Live's security check, 11/21: "?cc=https://attacker.example/watch.json" ran outside code inside NBA Live):
  // ?cc= is taken only when it is "off", an https address under the Command Center site, or a relative .json path (a copy
  // beside NBA Live: no scheme, no leading slash or backslash, no "..", no colon). Anything else is refused, said in the
  // bridge's note, and the site's own address is used. The bridge also no longer downloads code (v28: the rules are below).
  var SITE = "https://campgambino.github.io/nba-command-center/";
  function safeAddress(v) {
    if (v == null || v === "") return DEFAULT_URL;
    v = String(v).trim();
    if (v === "off") return "off";
    var u = null;
    try { u = new URL(v); } catch (e) { u = null; }
    if (u) return u.protocol === "https:" && u.origin === "https://campgambino.github.io" && u.pathname.indexOf("/nba-command-center/") === 0 && !u.username && !u.password ? u.href : null;
    return /^[A-Za-z0-9_][A-Za-z0-9_.\-\/]*\.json(\?[A-Za-z0-9_=&.\-]*)?$/.test(v) && !/(^|\/)\.\.(\/|$)/.test(v) && v.indexOf("//") < 0 ? v : null;
  }
  var asked = param("cc"), url = safeAddress(asked);
  if (url === null) { state.refusedCc = String(asked).slice(0, 200); url = DEFAULT_URL; }
  if (url === "off") return;
  var tonightUrl = url.replace(/watch\.json(\?.*)?$/, "tonight.json");
  var recordsUrl = url.replace(/watch\.json(\?.*)?$/, "records.json");
  var flowUrl = url.replace(/watch\.json(\?.*)?$/, "flowstats.json");
  var teamMarksUrl = url.replace(/watch\.json(\?.*)?$/, "teammarks.json");
  // v65: the NBA's team marks this season both ways, and the runs tonight's games can end
  var teamLiveUrl = url.replace(/watch\.json(\?.*)?$/, "teamlive.json");
  // v66: the NBA Cup's single-game marks by round (every Cup game, group play, the knockout rounds, the Championship)
  var cupBestsUrl = url.replace(/watch\.json(\?.*)?$/, "cupbests.json");
  // v96: Christmas Day (christmas.json: the NBA's Christmas guide and every current player's Christmas line)
  var xmasUrl = url.replace(/watch\.json(\?.*)?$/, "christmas.json");
  var oddUrl = url.replace(/watch\.json(\?.*)?$/, "oddlive.json");
  // v27: rare combinations (linerare.json and the rules, the site's own module read as text, as the odd lines).
  var rareUrl = url.replace(/watch\.json(\?.*)?$/, "linerare.json");
  // v29: career feat boards and live streaks.
  var featUrl = url.replace(/watch\.json(\?.*)?$/, "featlive.json");
  // v54: NBA Live's own "only player" lines, with everyone the box scores show has done them
  var comboUrl = url.replace(/watch\.json(\?.*)?$/, "combobook.json");
  // v62: tonight's injury report (the newest one the site read), for who can't check in.
  var injUrl = url.replace(/watch\.json(\?.*)?$/, "injuries.json");
  // v63: each Game Flow team count's season record and most through each game number since 1996-97
  var flowHistUrl = /watch\.json(\?.*)?$/.test(url) ? url.replace(/watch\.json(\?.*)?$/, "").replace(/data\/$/, "") + "ref/team-flow-history.json" : url;
  var bestsUrl = /watch\.json(\?.*)?$/.test(url) ? url.replace(/watch\.json(\?.*)?$/, "").replace(/data\/$/, "") + "ref/nba-single-game-bests.json" : url;

  function has(name) { try { return typeof window[name] !== "undefined"; } catch (e) { return false; } }
  /* v108 (finding 14: "an empty slot in a player list stops that game's record cards, and once made a false 'fewest
     rebounds in Thunder history'" - 12/18 replayed with one player's row of OKC @ MIN emptied: "OKC — 25 rebounds: the
     fewest in a game in Thunder history"): a slot of a box score's player list that is not a player's row (null, a text, a
     number, a list) is left out before anything reads the game, on a copy (NBA Live's own GAMES is not touched), and that
     side is marked `gaps`: a team total from it is short, so it makes no "fewest" claim (`teamTotal`). A night with no
     such slot gets NBA Live's own objects, as before. */
  function isRow(p) { return !!p && typeof p === "object" && !Array.isArray(p); }
  function wholeRows(G) {
    if (!Array.isArray(G)) return G;
    var out = null;
    for (var k = 0; k < G.length; k++) {
      var g = G[k], b = g && g.boxscore, gaps = null;
      if (b && typeof b === "object") ["away", "home"].forEach(function (sd) { if (Array.isArray(b[sd]) && !b[sd].every(isRow)) (gaps = gaps || {})[sd] = true; });
      if (!gaps) continue;
      var nb = Object.assign({}, b, { gaps: gaps });
      Object.keys(gaps).forEach(function (sd) { nb[sd] = b[sd].filter(isRow); });
      (out = out || G.slice())[k] = Object.assign({}, g, { boxscore: nb });
    }
    return out || G;
  }
  function games() { try { return wholeRows(GAMES); } catch (e) { return null; } } // NBA Live's top-level `let GAMES`

  function note(text, bad) {
    try {
      var el = document.getElementById("cc-bridge-note");
      if (!el) {
        el = document.createElement("div");
        el.id = "cc-bridge-note";
        el.style.cssText = "position:fixed;right:8px;bottom:8px;z-index:9999;font:12px/1.3 Inter,system-ui,sans-serif;padding:4px 8px;border-radius:6px;background:rgba(20,22,28,.85);color:#cfd5df;pointer-events:none";
        document.body.appendChild(el);
      }
      el.textContent = text;
      el.style.color = bad ? "#e5a93b" : "#9fb3c8";
      // All-is-well notes get out of the way of NBA Live's panels; problems stay visible.
      el.style.display = "";
      clearTimeout(note._t);
      if (!bad) note._t = setTimeout(function () { el.style.display = "none"; }, 8000);
      state.note = text;
    } catch (e) { /* page not ready */ }
  }

  // v12: is a newer bridge published than the one this page loaded? (The page keeps whatever it loaded.)
  var versionUrl = url === DEFAULT_URL ? url.replace(/data\/watch\.json(\?.*)?$/, "bridge/version.json") : url.replace(/watch\.json(\?.*)?$/, "version.json");
  function checkVersion() {
    fetch(versionUrl, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) { state.latest = v && typeof v.version === "number" ? v.version : null; if (state.latest > VERSION) status(); }).catch(function () { state.latest = null; });
  }
  // v68 (the 12/7 stress audit): a download that fails, or an error page in a file's place, keeps the copy read before.
  // Until v67 a failed 15-minute refresh set most files to nothing, and their cards waited for the next good one (in a
  // 40-minute outage, four cards came 7 to 27 minutes late). A file that arrives in the wrong shape still switches its
  // cards off, as before.
  function okJson(r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  function load() {
    checkVersion();
    var waits = [];   // v76: the files a pre-game pass needs (see prePass)
    // Tonight's storylines: optional; a missing file just means no pre-game cards.
    if (tonightUrl !== url) waits.push(fetch(tonightUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.tonightError = null; state.tonight = d && Array.isArray(d.games) ? d : null; }).catch(function (e) { state.tonightError = String(e && e.message || e); }));
    // v3: career records (records.json) and the all-time single-game lists. Both optional.
    if (recordsUrl !== url) fetch(recordsUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.recordsError = null; state.records = d; state.recItems = d && Array.isArray(d.items) ? d.items.filter(function (i) { return i.id && (i.kind === "pass" || i.kind === "round" || i.kind === "franchise" || i.kind === "cup"); }) : []; }).catch(function (e) { state.recordsError = String(e && e.message || e); });
    if (bestsUrl !== url && !state.bests) fetch(bestsUrl, { cache: "force-cache" }).then(okJson)
      .then(function (d) { state.bestsError = null; state.bests = d; }).catch(function (e) { state.bestsError = String(e && e.message || e); });
    // v66: the NBA Cup's single-game marks by round. Optional: without it, no Cup single-game cards.
    if (cupBestsUrl !== url) fetch(cupBestsUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.cupBestsError = null; state.cupBests = d && d.v === 1 && d.books && d.books.all ? d : null; }).catch(function (e) { state.cupBestsError = String(e && e.message || e); });
    // v96: Christmas Day's book. Optional: without it, no Christmas cards.
    if (xmasUrl !== url) fetch(xmasUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.xmasError = null; state.xmas = d && d.v === 1 && d.singleGame && d.players ? d : null; }).catch(function (e) { state.xmasError = String(e && e.message || e); });
    // v24: each team's single-game team marks. Optional.
    if (teamLiveUrl !== url) fetch(teamLiveUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.teamLiveError = null; state.teamLive = d && d.v === 1 && d.marks && Array.isArray(d.runs) ? d : null; }).catch(function (e) { state.teamLiveError = String(e && e.message || e); });
    if (teamMarksUrl !== url) fetch(teamMarksUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.teamMarksError = null; state.teamMarks = d && d.v === 1 && d.teams ? d : null; }).catch(function (e) { state.teamMarksError = String(e && e.message || e); });
    // v25: odd lines. The counts (oddlive.json) and the rules (the site's own module, read as text so nothing depends on
    // module loading from wherever NBA Live is opened). Both optional: without either, no odd-line cards.
    if (oddUrl !== url) fetch(oddUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.oddError = null; state.odd = d && d.v === 1 && d.t ? d : null; }).catch(function (e) { state.oddError = String(e && e.message || e); });
    // v27: rare combinations. Both optional: without either, no rare-combination cards.
    if (rareUrl !== url) fetch(rareUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.rareError = null; state.rare = d && d.v === 1 && d.combos ? d : null; }).catch(function (e) { state.rareError = String(e && e.message || e); });
    // v29: career feats and streaks. Optional: without it, no feat or streak cards.
    if (featUrl !== url) fetch(featUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.featError = null; state.feat = d && d.v === 1 && d.boards ? d : null; }).catch(function (e) { state.featError = String(e && e.message || e); });
    // v54: the corrected "only player" lines. Optional: without it, NBA Live's list is left as it is.
    if (comboUrl !== url) fetch(comboUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.comboError = null; state.combos = d && d.v === 1 && d.lines && typeof d.lines === "object" ? d : null; }).catch(function (e) { state.comboError = String(e && e.message || e); });
    // v63: the counts' history since 1996-97. Optional: without it the card says less.
    if (flowHistUrl !== url && !state.flowHist) fetch(flowHistUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.flowHistError = null; state.flowHist = d && d.v === 1 && d.keys ? d : null; }).catch(function (e) { state.flowHistError = String(e && e.message || e); });
    // v62: tonight's injury report. Optional: without it no one is ruled out by it.
    if (injUrl !== url) waits.push(fetch(injUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.injError = null; state.inj = d && Array.isArray(d.players) ? d : null; }).catch(function (e) { state.injError = String(e && e.message || e); }));
    // v5: this season's Game Flow facts. Optional.
    if (flowUrl !== url) waits.push(fetch(flowUrl, { cache: "no-store" }).then(okJson)
      .then(function (d) { state.flowError = null; state.flow = d && Array.isArray(d.quarters) ? d : null; }).catch(function (e) { state.flowError = String(e && e.message || e); }));
    var main = fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      state.data = d;
      state.loadedAt = Date.now();
      state.error = null;
      state.items = [];
      (d.teams || []).forEach(function (t) {
        (t.items || []).forEach(function (i) {
          if (i.origin === "espn" || i.stale || !i.espnId || i.need == null) return;
          state.items.push(Object.assign({}, i, { team: t.team }));
        });
      });
      status();
    }).catch(function (e) { state.error = String(e.message || e); status(); });
    Promise.all(waits.concat([main])).then(prePass, prePass);
    return main;
  }

  // v76 (NBA Live's session, 12/8, pasted by the user: "Pre-game cards only appear on NBA Live's next alert pass, and before
  // tip-off NBA Live sleeps until 5 minutes before the first game … On a fresh page the first pass runs before your files
  // have loaded, so it fires nothing … Tonight a page refreshed after 4 PM and left open would show them only from 6:55 PM,
  // five minutes before they are wiped at the first tip." Its fix, taken as given: "when load() finishes and no game on the
  // slate has started, call runAlertChecks() once … The same call after each later reload would put up any new tonight.json
  // lines too"). The call goes through the wrapper below: NBA Live's own checks, then ours; cards already up are not sent
  // again (v70). Not once the slate has started, nor before NBA Live has games, nor with ?ccprepass=off.
  var PREPASS_ON = param("ccprepass") !== "off";
  function prePass() {
    try {
      if (!PREPASS_ON || !state.connected || state.pregameCleared) return;
      var G = games();
      if (!G || !G.length || slateStarted(G)) return;
      state.prePasses = (state.prePasses || 0) + 1;
      runAlertChecks();
    } catch (e) { state.prePassError = String(e && e.message || e); }
  }

  // Pre-game: the top storylines for a game that hasn't tipped off, once per night.
  // 0.61 (the user, 11/13): once the night's first game tips, the pre-game cards are done: removed, and no more fire.
  function slateStarted(G) { return (G || []).some(function (g) { return g && (g.status === "live" || g.status === "final"); }); }
  function clearPregame() {
    if (state.pregameCleared || typeof ALERT_STORIES === "undefined") return;
    state.pregameCleared = true;
    Object.keys(state.keys).forEach(function (k) {
      if (!/^cc-(pre|foulwatch)-/.test(k)) return;
      var ex = ALERT_STORIES.get(k);
      if (ex) { if (ex.el) ex.el.remove(); ALERT_STORIES.delete(k); }
      if (typeof forgetCard === "function") forgetCard(k);   // v97
    });
  }
  function pregame(game, sides, tag) {
    if (state.pregameCleared) return;
    var T = state.tonight;
    if (!T || (state.data && T.today !== state.data.today)) return;
    var g = T.games.find(function (x) { return x.away === sides.away && x.home === sides.home; });
    if (!g) return;
    // v14 (the user, 11/16): a standing fact ("leads the decade in points, rebounds…": bg) is for the Watch List, not a card here.
    // v114 (the user's rule, in NBA Live's note of 12/23, point 4: no "N to go" on a card, in any wording; "Trae Young: 5 points
    // from 13,000 career points", 12/22): the site words these cards (tonight.json `cards`, src/anticipate/cardtext.js: where he
    // stands and the mark; one card a chase). A file from before 0.370.94 has only `lines`, read as before.
    // v127: the site's "… is out tonight: his N straight games played … end" line is the STREAK ENDS card now (playRunsPre), not a second card here
    (Array.isArray(g.cards) ? g.cards : g.lines || []).filter(function (l) { return !l.bg && !l.siteOnly && (l.kind !== "foul" || !state.flow) && !/ is out tonight: his [\d,]+ straight games played\b/.test(l.text || ""); }).slice(0, prePerGame(T.games.length)).forEach(function (l, n) {
      fire("cc-pre-" + T.today + "-" + sides.away + "-" + sides.home + "-" + n, {
        type: "milestone", icon: ICON[l.kind] || "📌 STORYLINE", text: l.text,
        // v39 (the user, 11/27): no "tonight's storyline (pre-game)" here: the card's own header says PRE-GAME and these cards are only tonight's
        sub: "Command Center",
        live: false, gameId: game.id, gameTag: tag, gameScore: "Pre-game",
      });
    });
  }

  function status() {
    if (!state.connected) return note("Command Center: not connected (this NBA Live version lacks fireStory/runAlertChecks/GAMES)", true);
    if (state.error) return note("Command Center: couldn't load the Watch List (" + state.error + ")", true);
    var d = state.data && state.data.today;
    if (state.refusedCc) return note("Command Center: ignored an outside ?cc= address (only the Command Center site or a file beside NBA Live) · using the site · v" + VERSION, true);
    if (state.latest > VERSION) return note("Command Center: a newer version is out (v" + state.latest + "; this page is running v" + VERSION + "). Refresh NBA Live to load it.", true);
    note("Command Center: " + state.items.length + " milestones" + (state.recItems.length ? " + " + state.recItems.length + " records" : "") + (d ? " for " + d : "") + (state.flow ? " · season facts: " + state.flow.games + " games" : state.flowError ? " · season facts not loaded" : "") + (state.fired ? " · " + state.fired + " cards" : "") + " · v" + VERSION);
  }

  // Is this item one of NBA Live's own ladder cards? Then NBA Live already shows it.
  function coveredByNbaLive(i) {
    if (i.kind !== "round" || i.scope === "franchise") return false;
    var f = NBA_LIVE_STAT[i.stat];
    if (!f) return false;
    try {
      var L = MILESTONE_LADDERS[f];
      return !!L && i.target >= L.from && i.target % L.step === 0;
    } catch (e) { return false; }
  }

  function tonightValue(i, p) {
    if (!p) return 0;
    if (i.stat === "gp") return (p.min || 0) > 0 ? 1 : 0;
    if (i.stat === "gs") return p.starter && (p.min || 0) > 0 ? 1 : 0;
    // "g30pt": a 30-point game; "g10ast": a game with 10+ assists (v13, for lists like "games with 10+ assists").
    var m = /^g(\d{1,2})(pt|reb|ast|stl|blk|fg3m)$/.exec(i.stat || "");
    if (m) { var gf = FIELD[m[2] === "pt" ? "pts" : m[2]]; return gf ? ((Number(p[gf]) || 0) >= Number(m[1]) ? 1 : 0) : null; }
    var f = FIELD[i.stat];
    return f ? (Number(p[f]) || 0) : null;
  }

  var SCOPE = { nba: "in NBA history", franchise: "in franchise history", career: "career", unknown: "(list scope unproven)" };

  // The night NBA Live is showing (it honours ?date=), as YYYY-MM-DD.
  function nbaLiveNight() {
    try { var d = activeDateYMD(); return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); } catch (e) { return null; }
  }

  function checks() {
    state.cycle = (state.cycle || 0) + 1;
    var G = games();
    if (!G || (!state.items.length && !state.flow)) return;
    var night = nbaLiveNight();
    var otherNight = !!(night && state.data && state.data.today && night !== state.data.today);
    state.wrongNight = otherNight ? night : null;
    var filesAhead = otherNight && String(state.data.today) > String(night);
    state.filesAhead = filesAhead;
    if (slateStarted(G)) clearPregame();
    G.forEach(function (game) {
      if (!game) return;
      var sides = { away: tri(game.away && game.away.tricode), home: tri(game.home && game.home.tricode) };
      var tag = (game.away && game.away.tricode) + " @ " + (game.home && game.home.tricode);
      var box = (game.boxscore || {});
      var scr = game.status === "final" ? "Final" : ((game.away && game.away.score) + "–" + (game.home && game.home.score));
      if (scoreTrouble(game)) return;   // v67: an update with a score the game can't have is not read
      // v68: each read of a game is counted, with what it showed, for the second-read rule (see `confirmed`)
      if (game.id != null) { state.reads[game.id] = (state.reads[game.id] || 0) + 1; state.stamp[game.id] = [game.status, game.period, game.clock, game.away && game.away.score, game.home && game.home.score, (game.plays || []).length].join("|"); }
      // v72: when NBA Live says which moment the box score is from (game.boxAt), a new read of the box is a new boxAt
      var bAt = BOXAT_ON && game.boxAt && typeof game.boxAt === "object" ? game.boxAt : null;
      if (game.id != null) { if (bAt) state.boxStamp[game.id] = [bAt.status, bAt.period, bAt.clock, bAt.away, bAt.home, (game.plays || []).length].join("|"); else delete state.boxStamp[game.id]; }
      state.boxOff[game.id] = boxApart(game, box);   // v69: a box score from another moment than the score
      if (state.boxOff[game.id]) state.boxSkips++;
      else if (game.id != null) state.goodReads[game.id] = (state.goodReads[game.id] || 0) + 1;   // v89: the reads the second-read rule counts
      // Another night than the Watch List's: only the season facts (v5) still apply.
      if (otherNight) {
        // v68 (the 12/7 stress audit): when the files are for a LATER night than the one on screen, their season counts
        // already hold these games, and counting tonight on top said one too many ("LAL … its 7th win this season after
        // trailing by double digits", 12/2 after the 1:54 AM build, when it was the 6th; 5 such cards on 3 of 7 nights).
        // Nothing new is said about that night then; the cards already up stay. Older files than the night: as before.
        if (!filesAhead && (game.status === "live" || game.status === "final")) flowBoth(game, boxView(game), sides, box, tag, scr);
        return;
      }
      if (game.status !== "live" && game.status !== "final") { if (state.pregameCleared) return; try { foulWatch(game, sides, tag); } catch (e) { state.flowCheckError = String(e && e.message || e); } try { playRunsPre(game, sides, tag); } catch (e) { state.streakCheckError = String(e && e.message || e); } return pregame(game, sides, tag); }
      // v72 (NBA Live 2026.12.07.1, its session's proposal of 12/7): NBA Live's score and clock come from ESPN's scoreboard
      // and its box score and plays from a separate summary answer, read in turns when more than six games are live, so
      // the box can be a read older than the clock ("Keyonte George, 18 pts on 3-9 FG" said inside the last five minutes,
      // a line he had held at 6:13). game.boxAt = { status, period, clock, away, home } is that summary answer's own
      // moment. From here on `game` is the game as the box score saw it: every card built on the players' or the teams'
      // box-score numbers is timed by boxAt, and waits for the final box score at the final. The flow cards built on the
      // score alone (quarters, leads) keep the scoreboard: they get `real`; v73 moved fouls and the rotation watch, read
      // from the plays, to boxAt as well. Without boxAt, `game` is `real`, as before.
      var real = game;
      game = boxView(real);
      state.useBox = game !== real;
      var picks = [];
      state.items.forEach(function (i) {
        if (i.team !== sides.away && i.team !== sides.home) return;
        var side = i.team === sides.away ? "away" : "home";
        var p = (box[side] || []).find(function (x) { return String(x.id) === String(i.espnId); });
        var v = tonightValue(i, p);
        if (v === null) return;

        // 1. A total NBA Live already chases: add the team's count only if it differs from ESPN's.
        if (coveredByNbaLive(i)) {
          // v125 (the user, 1/1/27, of "Harrison Barnes (SAS) — the team's notes have 4,989 rebounds entering tonight; ESPN's
          // total differs" with seven lines of small print, Barnes 10 from 5,000 with no chance of it that night: "what
          // happened here?"; offered three changes: "go"). (1) The card is for a milestone in reach tonight: the site's
          // chance of it is COUNT_REACH (5%, Claude's) or more, or he already has half of what he needs. (2) No card when
          // the NBA Guide's total plus this season's games agrees with ESPN (`guideBacks`): two sources beat one, and NBA
          // Live's ladder already uses ESPN's. (3) One line: the mark and the two counts.
          var countNear = (i.pTonight || 0) >= COUNT_REACH || (i.need > 0 && v * 2 >= i.need);
          // v126 (the user, 1/1/27, 7:19 PM, with v125 loaded and Barnes's card of 6:17 PM still in the list: "is the barnes note
          // still suppose to display?"): a count-check card already up comes down when the rule no longer allows it (the
          // Guide's vote or the chance arrived after it was sent, a count was corrected, or it was sent by an older bridge).
          var countKey = "cc-count-" + i.espnId + "-" + i.stat + "-" + i.target, countOk = i.tracking === "disagrees" && countNear && i.guideBacks !== "espn";
          if (!countOk && (state.keys[countKey] || (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && ALERT_STORIES.get(countKey)))) dropCard(countKey);
          if (countOk && game.status === "live" && p && (p.min || 0) >= 1) {
            var lab = i.label || i.stat, notesN = Number(i.current).toLocaleString();
            fire(countKey, {
              type: "streak", icon: "🧮 COUNT CHECK",
              text: i.player + " (" + i.team + ") — " + (i.target != null ? Number(i.target).toLocaleString() + " " + lab + ": the notes have " + notesN : "the notes have " + notesN + " " + lab)
                + (i.espnSays != null ? ", ESPN " + Number(i.espnSays).toLocaleString() : "; ESPN's total differs"),
              sub: "Command Center · NBA Live's ladder uses ESPN's total",
              live: true, gameId: game.id, gameTag: tag, gameScore: scr,
            });
          }
          return;
        }
        // 2. Chases and passes from the notes that NBA Live doesn't know, gated.
        if (!p) return;
        if (boardOwns(i)) return;   // v92: the records' live card tells this list's passes (see boardOwns)
        // v104 (the user, 12/21, of "🎉 PASSED · Donovan Mitchell (CLE) — passes D. Garland (#3) in franchise history
        // (3-pointers) · 1 3-POINTERS TONIGHT": "mitchell passed garland the previous game, why is this appearing in this
        // game?"): a mark he reached before tonight (the Watch List's need of 0 or less: 958 against a target of 957,
        // "reached in the 1 game(s) since the notes") is not tonight's story. It was not counted as reached tonight, but it
        // fell through the "near the mark" gates, and the card's own arithmetic (need minus tonight's) then called it passed.
        if (!(i.need > 0)) return;
        var reachedTonight = i.need > 0 && v >= i.need;
        // v8: a mark this page showed as reached and a stat change has since undone (an assist or a rebound given to
        // someone else, a three ruled a two) stays on the card, said plainly, live or final.
        var hk = "cc-" + i.espnId + "-" + game.id + "|" + i.stat + "|" + i.target;
        // v103 (the 12/21 audit, finding 8): the mark is remembered when its card is sent (playerCard), not here. One
        // wrong read used to mark it before the second read (v68) had agreed; the card was rightly never sent, and the
        // next reads then said "TAKEN BACK" of a mark nobody had been shown.
        var was = !reachedTonight && state.hit[hk] != null ? state.hit[hk] : null;
        if (i.kind !== "pass" && i.importance < MIN_IMPORTANCE && !(MAJOR[i.stat] && i.importance >= STAR_IMPORTANCE && bigName(i.player))) return;   // a rung nobody celebrates, reached or not
        if (i.kind === "pass" && (i.minor || i.siteOnly || !worthPlace(i.scope, i.stat, i.passing && i.passing.rank))) return;   // 0.61: a place worth saying (0.64: i.minor also covers lists of unproven scope; v29: siteOnly, points 51st-100th)
        if (game.status === "final" && !reachedTonight && was === null) return;   // a final game: only what fell in it
        var early = earlyMark(i.kind, i.scope, i.stat, i.passing && i.passing.rank, i.need);   // v45
        if (!reachedTonight && was === null) {
          if (!gameMarkNear(i.stat, i.need, p)) return;                  // v56: a count of games waits for the game, and the line, that can do it
          if ((p.min || 0) < 1 && !(early && p.starter)) return;         // not a story until he plays (v45: a starter's top-5 chase from tip-off)
          if (!early) {
          if ((i.pTonight || 0) < MIN_CHANCE && !inReach(i.need, v, i.stat)) return;   // not in play tonight (v44: unless he's near it now)
          // v18 (the user, 11/16, on "11 points from 5,000 points career" in the 1st quarter: "we wait until the player is
          // closer to the mark… i'll make exceptions for big milestones, but this is pretty run of the mill"): a mark below
          // BIG_IMPORTANCE gets its card only inside NBA Live's own reach for that stat (its MILESTONE_LADDERS).
          if (i.importance < BIG_IMPORTANCE && (i.need - v) > reachOf(i.stat)) return;
          if ((i.need - v) > nearLeft(i.stat)) return;                   // v43: a big mark too waits until it is near (NEAR_LEFT)
          }
        }                                                                // (a surprise reach always shows)
        picks.push({ i: i, v: v, was: was, p: p, reached: reachedTonight, rank: reachedTonight || was !== null ? 1e9 : early ? 1e8 : chanceNow(i.pTonight, i.need, v, i.stat) * i.importance });
      });
      picks.sort(function (a, b) { return b.rank - a.rank; });
      var byPlayer = {}, order = [];
      picks.filter(function (x, k) { return x.reached || x.was !== null || k < MAX_PER_GAME; }).forEach(function (x) {
        if (!byPlayer[x.i.espnId]) { byPlayer[x.i.espnId] = []; order.push(x.i.espnId); }
        byPlayer[x.i.espnId].push(x);
      });
      if (!uncounted(game, sides)) order.forEach(function (id) { playerCard(game, byPlayer[id], tag, scr); });   // v82: no milestone moves in the Cup Championship
      try { recordChecks(game, sides, box, tag, scr); } catch (e) { state.recError = String(e && e.message || e); }
      try { listChecks(game, sides, box, tag, scr); } catch (e) { state.listError = String(e && e.message || e); }
      try { cupChecks(game, sides, box, tag, scr); } catch (e) { state.cupError = String(e && e.message || e); }
      try { christmasChecks(game, sides, box, tag, scr); } catch (e) { state.xmasCheckError = String(e && e.message || e); }
      try { franchiseGameChecks(game, sides, box, tag, scr); } catch (e) { state.fgError = String(e && e.message || e); }
      try { teamMarkChecks(game, sides, box, tag, scr); } catch (e) { state.teamMarkError = String(e && e.message || e); }
      try { oddLineChecks(game, sides, box, tag, scr); } catch (e) { state.oddCheckError = String(e && e.message || e); }
      try { rareChecks(game, sides, box, tag, scr); } catch (e) { state.rareCheckError = String(e && e.message || e); }
      try { featChecks(game, sides, box, tag, scr); } catch (e) { state.featCheckError = String(e && e.message || e); }
      try { streakChecks(game, sides, box, tag, scr); } catch (e) { state.streakCheckError = String(e && e.message || e); }
      keepSeen();   // v119: the minutes read for players with a run, kept across a refresh
      try { arenaChecks(game, sides, box, tag, scr); } catch (e) { state.arenaError = String(e && e.message || e); }
      try { seasonBestChecks(game, sides, box, tag, scr); } catch (e) { state.seasonBestError = String(e && e.message || e); }
      try { madeShotChecks(game, sides, box, tag, scr); } catch (e) { state.madeShotError = String(e && e.message || e); }
      try { ownRunChecks(game, sides, box, tag, scr); } catch (e) { state.ownRunError = String(e && e.message || e); }
      try { lastTimeChecks(game, sides, box, tag, scr); } catch (e) { state.lastTimeError = String(e && e.message || e); }
      try { zeroChecks(game, sides, box, tag, scr); } catch (e) { state.zeroError = String(e && e.message || e); }
      flowBoth(real, game, sides, box, tag, scr);   // v73: the score's cards on the scoreboard, the plays' cards on the box score's moment
      state.useBox = game !== real;
      try { defenseChecks(game, sides, box, tag, scr); } catch (e) { state.defenseCheckError = String(e && e.message || e); }
      try { duoChecks(game, sides, box, tag, scr); } catch (e) { state.duoError = String(e && e.message || e); }
      try { seasonMarkChecks(game, sides, tag, scr); } catch (e) { state.seasonMarkError = String(e && e.message || e); }
      try { teamRunChecks(game, sides, tag, scr); } catch (e) { state.teamRunError = String(e && e.message || e); }
    });
    // v97; v101 (the 12/21 audit, finding 2: NBA Live shows last night until 6 AM, the files move to the next day from
    // about 12:10 AM, and a refresh in between brought back none of the night's cards, 0 of 341 on eight nights): with
    // the files ahead, the kept cards of the night on screen are put back as they stood. Nothing new is said (v68).
    if (!otherNight || filesAhead) { try { if (state.restored) restoreWaiting(G); restoreCards(G, otherNight ? night : state.data.today); } catch (e) { state.restoreError = String(e && e.message || e); } }
    if (otherNight) return note("Command Center: Watch List is for " + state.data.today + ", NBA Live shows " + night + (filesAhead ? " (the files have moved on to the next night; the cards for " + night + " stay as they stood)" : " (rebuild the Watch List; season facts still on)"), true);
    status();
  }

  // ---- v3: career records kept current by the Command Center ----
  var REC_FIELD = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "tpm", ftm: "ftm", fgm: "fgm", dreb: "dreb", oreb: "oreb" };
  function recValue(i, p) {
    if (!p) return null;
    if (i.stat === "gp") return (p.min || 0) > 0 ? 1 : 0;
    if (i.stat === "fg2m") return (Number(p.fgm) || 0) - (Number(p.tpm) || 0);
    if (i.stat === "td") return ["pts", "reb", "ast", "stl", "blk"].filter(function (k) { return (Number(p[k]) || 0) >= 10; }).length >= 3 ? 1 : 0;
    if (i.stat === "wins") return null; // decided at the final horn, not by a box line
    var f = REC_FIELD[i.stat];
    return f ? (Number(p[f]) || 0) : null;
  }
  var surname = function (n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop().toLowerCase(); };
  // v92 (the user, 12/18, with two cards up for one pass, "Stephen Curry (GSW) — passes Hakeem Olajuwon and DeMar DeRozan
  // (26,952) for 15th all-time" from the records and "Stephen Curry (GSW) — passes Hakeem Olajuwon (#15) in NBA history
  // (points)" from Golden State's notes: "was I suppose to receive both, and if so, why is hakeem on both? that defeats
  // the purpose"). The rule below left Olajuwon to the notes' card; the records' card for the next name up, DeRozan, is
  // worded on tonight's live totals of the whole list and so named Olajuwon again. And the notes' place for him was a
  // day old (15th; DeRozan had passed him). One pass on one list is one card: when the records hold a live board for the
  // list (all-time or a franchise's) and a pass of his on it, that card tells every name he passes tonight, and the
  // notes' pass on the same list gets no card. A subset list ("by a teen") is another list and keeps the notes' card.
  function boardOwns(i) {
    if (!i || i.kind !== "pass" || i.qualifier || (i.scope !== "nba" && i.scope !== "franchise")) return false;
    var kind = i.scope === "nba" ? "pass" : "franchise";
    if (!recBoard({ kind: kind, team: i.team, stat: i.stat })) return false;
    return (byPlayer().recs[String(i.espnId)] || []).some(function (r) { return r.kind === kind && String(r.id) === String(i.espnId) && r.stat === i.stat && (kind === "pass" || r.team === i.team); });
  }
  /* v107 (the 12/21 audit's finding 13; the user, 12/21: "All in your preferred order"): the two lookups above and below
     went through every notes item for every record item, and every record item for each of those, every game, every
     cycle: 25 of the 35 seconds a replayed 12-game night (12/18) spent in the checks. Both can only match the same
     player, so each list is sorted by player once a cycle and a lookup reads that player's few rows. The tests on a row
     are the same ones as before, so no card changes. Made again when the cycle or either list changes. */
  var PLAYER_ROWS = null;
  function byPlayer() {
    var it = state.items || [], ri = state.recItems || [], c = PLAYER_ROWS;
    if (c && c.cycle === state.cycle && c.items === it && c.n === it.length && c.recItems === ri && c.m === ri.length) return c;
    var notes = Object.create(null), recs = Object.create(null);
    it.forEach(function (i) { if (!i) return; var k = String(i.espnId); (notes[k] || (notes[k] = [])).push(i); });
    ri.forEach(function (r) { if (!r) return; var k = String(r.id); (recs[k] || (recs[k] = [])).push(r); });
    PLAYER_ROWS = { cycle: state.cycle, items: it, n: it.length, recItems: ri, m: ri.length, notes: notes, recs: recs };
    return PLAYER_ROWS;
  }
  // The same milestone already carried by the notes (Watch List) is left to that card.
  function inNotes(r) {
    return (byPlayer().notes[String(r.id)] || []).some(function (i) {
      if (i.siteOnly) return false;   // v29: a notes line that never gets a card here doesn't hold back the records one (a tier entry)
      if (boardOwns(i)) return false;  // v92: the notes' pass on a list the records tell live stands down, so it holds nothing back
      return String(i.espnId) === String(r.id) && i.stat === r.stat && (i.target === r.target || i.target === r.target - 1
        || (i.passing && r.passing && String(r.passing.name).split(" and ").some(function (n) { return surname(n) === surname(i.passing.player); })));
    });
  }
  /* 0.61 (the user, 11/13: "consider player, team, new placement, and stat… scale back"): a pass gets a card only for a
     place worth saying. NBA Cup: top 2. Franchise: top 5 in points, rebounds, assists, steals, blocks, threes (v38, the
     user, 11/26: "Top 5 for franchise should work"; it was top 3); top 2 in anything else. All-time: top 25 in those six, top 10 in anything else. Round numbers are left to the cadence. */
  var MAJOR = { pts: 1, reb: 1, ast: 1, stl: 1, blk: 1, fg3m: 1 };
  // v11: the night's big names (tonight.json `stars`, from the prep stats' prominence). No list: no exceptions.
  function bigName(name) { var S = state.tonight && state.tonight.stars; return !!(S && S[name] != null); }
  /* v29 (the user, 11/21): all-time points get a card for a place in the top 50, and for entering the top 100, 75, 50 or 25
     from below (tierOf); 51st-100th otherwise is a site line only. src/records/notable.js has the same rule. */
  function worthPlace(scope, stat, place) {
    if (!place) return true;
    var major = !!MAJOR[stat];
    if (scope === "cup") return place <= 2;
    if (scope === "franchise") return place <= (major ? 5 : 2);
    if (scope === "nba") return place <= (stat === "pts" ? 50 : major ? 25 : 10);
    return true;
  }
  var PTS_TIERS = [25, 50, 75, 100];
  function tierOf(scope, stat, before, after) {
    if (scope !== "nba" || stat !== "pts" || !after) return null;
    var b = before || Infinity;
    for (var k = 0; k < PTS_TIERS.length; k++) if (after <= PTS_TIERS[k] && b > PTS_TIERS[k]) return PTS_TIERS[k];
    return null;
  }
  var escH = function (x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  // How many rows of a list sorted high to low a card's back shows: `n`, and everyone level with the nth (v86), LIST_TIES
  // rows at most; `more` is how many level rows are left out past that. Pure.
  var LIST_TIES = 10;
  function listCut(values, n) {
    var shown = Math.min(n, values.length), level = shown;
    while (level < values.length && shown > 0 && values[level] === values[shown - 1]) level++;
    var to = Math.max(shown, Math.min(level, LIST_TIES));
    return { shown: to, more: level - to };
  }
  // The card's back (tap to flip): the list's top 5 with him at tonight's total, and his place if lower.
  function boardBack(title, rows, who, total) {
    if (!Array.isArray(rows) || !rows.length) return null;
    var me = surname(who);
    var L = rows.filter(function (r) { return !(surname(r.name) === me && String(r.name).split(" ")[0] === String(who).split(" ")[0]); })
      .map(function (r) { return { name: r.name, v: Number(r.now != null ? r.now : r.value) || 0, al: !!r.atLeast }; });
    L.push({ name: who, v: total, me: true });
    L.sort(function (a, b) { return b.v - a.v || (a.me ? -1 : 0); });
    var mine = L.findIndex(function (r) { return r.me; });
    var place = function (k) { return L.filter(function (r) { return r.v > L[k].v; }).length + 1; };
    var line = function (k, apart) { var r = L[k]; return '<div class="alert-back-play"' + (r.me ? ' style="' + (apart ? ME_APART : ME_ROW) + '"' : "") + '><span class="abp-time">' + place(k) + ".</span> " + escH(r.name) + " · <strong>" + r.v.toLocaleString() + (r.al ? "+" : "") + "</strong></div>"; };   // v29.1: "8+" = at least (games missing from our box scores)
    var html = '<div class="alert-back-title">' + escH(title) + "</div>";
    // v86 (the user, 12/14: "scottie barnes tied antonio davis but davis is no longer visible, which is wrong since both
    // are tied for 5th"; and "if the difference between the top and the current player is next in line, then no need to
    // have the ellipses since there is no names in between"): everyone level with the last row shown is shown (LIST_TIES
    // at most, then a count), and the dots stand only for rows really left out.
    var cut = listCut(L.map(function (r) { return r.v; }), 5);
    for (var k = 0; k < cut.shown; k++) html += line(k);
    if (cut.more) html += '<div class="alert-back-play" style="opacity:.6">and ' + cut.more + " more at " + L[cut.shown - 1].v.toLocaleString() + "</div>";
    if (mine >= cut.shown) { var gap = mine > cut.shown + cut.more; html += (gap ? '<div class="alert-back-play" style="opacity:.6">…</div>' : "") + line(mine, gap); }
    return html;
  }
  // v91 (the user, 12/17, of "Cooper Flagg (DAL) — passes Lebron James (#22) in NBA history (list: by a teen)": "this doesnt
  // have a flipside with top list"). A subset list never gets the all-time or franchise board (v31, v44: that is another
  // list), and the site has no copy of the subset's own, so the card had no back. The item now carries the rows its
  // team's notes print (watch.json `board`: { from, me, rows: [[name, total]] }); the back is those rows with him at
  // tonight's total, in order, each with its place counted from the first printed row's place. When he has gone above
  // every printed row of a list that does not start at 1st, his place is not known and his row shows an arrow.
  function notesBack(i, total) {
    var B = i && i.board;
    if (!B || !Array.isArray(B.rows) || B.rows.length < 2) return null;
    var from = Number(B.from) > 0 ? Number(B.from) : 1;
    var L = B.rows.filter(function (r, k) { return k !== B.me; }).map(function (r) { return { name: r[0], v: Number(r[1]) || 0 }; });
    L.push({ name: i.player, v: total, me: true });
    L.sort(function (a, b) { return b.v - a.v || (a.me ? -1 : b.me ? 1 : 0); });
    var above = function (k) { return L.filter(function (r) { return r.v > L[k].v; }).length; };
    var label = i.label || i.stat;
    var html = '<div class="alert-back-title">' + escH((i.scope === "franchise" ? "🏛️ " + i.team + " history" : i.scope === "nba" ? "📜 NBA history" : "📋 List") + " · " + label + " · as printed in " + i.team + "'s notes") + "</div>";
    for (var k = 0; k < L.length; k++) {
      var r = L[k], unknown = r.me && from > 1 && above(k) === 0;
      html += '<div class="alert-back-play"' + (r.me ? ' style="' + ME_ROW + '"' : "") + '><span class="abp-time">' + (unknown ? "↑" : (from + above(k)) + ".") + "</span> " + escH(r.name) + " · <strong>" + r.v.toLocaleString() + "</strong></div>";
    }
    return html;
  }
  function recBoard(r) {
    var R = state.records || {};
    if (r.kind === "cup") return R.cup && R.cup.boards && R.cup.boards[r.stat];
    if (r.kind === "franchise") return R.franchise && R.franchise[r.team] && R.franchise[r.team][r.stat];
    if (r.kind === "pass") return R.boards && R.boards[r.stat];
    return null;
  }
  var SCOPE_OF = { cup: "cup", franchise: "franchise", pass: "nba" };

  function recordChecks(game, sides, box, tag, scr) {
    var R = state.records;
    if (!R || !state.recItems.length) return;
    if (state.data && R.today && state.data.today && R.today !== state.data.today) return;
    var cupTonight = R.cup && Array.isArray(R.cup.tonight) && R.cup.tonight.some(function (g) { return g.away === sides.away && g.home === sides.home; });
    var picks = [], unc = uncounted(game, sides);
    state.recItems.forEach(function (r) {
      if (r.team !== sides.away && r.team !== sides.home) return;
      if (r.kind === "cup" && !cupTonight) return;                       // Cup marks count only in Cup games
      if (unc && r.kind !== "cup") return;                               // v82: the Championship moves no career, franchise or coaching count; the Cup's own career lists stay
      if (r.kind === "round" && !MAJOR[r.stat] && !(r.club && r.club <= SMALL_CLUB)) return;   // v11: 7,000 defensive rebounds (32 players) isn't a card
      if (inNotes(r)) return;
      var side = r.team === sides.away ? "away" : "home";
      var p = (box[side] || []).find(function (x) { return String(x.id) === String(r.id); });
      var v = recValue(r, p);
      if (v === null || !p) return;
      var reached = v >= r.need;
      var undone = !reached && !!state.hit["cc-rec-" + r.id + "-" + r.stat + "-" + r.kind + "|" + game.id];   // v8: shown as reached, since taken back
      if (game.status === "final" && !reached && !undone) return;
      if (!reached && !undone && !gameMarkNear(r.stat, r.need, p)) return;      // v56
      var early = earlyMark(r.kind, SCOPE_OF[r.kind], r.stat, r.rank, r.need);   // v45: a top-5 all-time pass, from the start of his game
      if (!reached && !undone && (early ? (p.min || 0) < 1 && !p.starter : (p.min || 0) < 1 || ((r.pTonight || 0) < MIN_CHANCE && !inReach(r.need, v, r.stat)))) return;   // v44: near it now counts
      // v43 (the user, 11/30, of Mike Conley's "2 TO GO" under NBA Live's own "2,000 3PM WATCH", and Kyrie Irving's "7 TO GO"
      // in the second quarter: "why are the top two repeated? … he needs seven three-pointers, which means that alert will
      // stay affixed near the top. I think closer to 3 should produce the alert"): a round number NBA Live already chases
      // gets no second card, and a card waits until what's left is within NEAR_LEFT of the mark.
      if (coveredByNbaLive(r)) return;                                 // reached or not: it is NBA Live's card
      if (!reached && !undone && !early && r.need - v > nearLeft(r.stat)) return;
      picks.push({ r: r, v: v, reached: reached, rank: reached || undone ? 1e9 : early ? 1e8 : chanceNow(r.pTonight, r.need, v, r.stat) * (r.score || 1) });
    });
    // One tile per player, stat and list (the user, 11/13): passing two names tonight reads "passes A and B for 8th".
    var groups = {}, picksBy = {};
    picks.forEach(function (x) {
      var k = x.r.id + "-" + x.r.stat + "-" + x.r.kind;
      (picksBy[k] = picksBy[k] || []).push(x);
      var G0 = groups[k] || (groups[k] = { rank: 0, done: [], next: null });
      G0.rank = Math.max(G0.rank, x.rank);
      if (x.reached) G0.done.push(x);
      else if ((!SCOPE_OF[x.r.kind] || worthPlace(SCOPE_OF[x.r.kind], x.r.stat, x.r.rank) || x.r.tier) && (!G0.next || x.r.need < G0.next.r.need)) G0.next = x;
    });
    var merged = Object.keys(groups).map(function (k) {
      var G0 = groups[k], any = G0.done[0] || G0.next || (picksBy[k] || [])[0];
      // 0.63 (the user, 11/13: "SGA alert cards are confusing… Daniels played a game earlier in the night"): a pass on a
      // board (NBA Cup, franchise, all-time) is decided on tonight's live totals of everyone on it, not the morning's.
      if (any && SCOPE_OF[any.r.kind] && recBoard(any.r)) { var lp = livePass(any.r, any.v, G0.rank, !!state.hit["cc-rec-" + k + "|" + game.id]); return lp && (lp.reached || game.status !== "final" || state.hit["cc-rec-" + k + "|" + game.id]) ? lp : null; }
      if (!G0.done.length) return G0.next;   // may be null: nothing worth saying in reach
      G0.done.sort(function (a, b) { return (a.r.rank || 99) - (b.r.rank || 99); });
      var best = G0.done[0];
      return { r: best.r, v: best.v, reached: true, rank: G0.rank, also: G0.done.slice(1).map(function (x) { return x.r.passing && x.r.passing.name; }).filter(Boolean) };
    }).filter(function (x) { return x && (x.live || !SCOPE_OF[x.r.kind] || worthPlace(SCOPE_OF[x.r.kind], x.r.stat, x.r.rank) || x.r.tier); });   // judged by the place he ends on
    merged.sort(function (a, b) { return b.rank - a.rank; });
    var hitKey = function (x) { return "cc-rec-" + x.r.id + "-" + x.r.stat + "-" + x.r.kind + "|" + game.id; };
    merged.filter(function (x, k) { return x.reached || state.hit[hitKey(x)] || k < MAX_PER_GAME; }).forEach(function (x) {
      var r = x.r, label = r.label || r.stat;
      // v8: remember what this page showed as reached; if a stat change undoes it, the card says so.
      var nowReached = x.live ? !!x.reached : (r.need - x.v) <= 0;
      var undone = !nowReached && !!state.hit[hitKey(x)];
      // v103 (the 12/21 audit, finding 8: "↩️ Rudy Gobert (MIN) — chasing Anthony Davis (1,883) for 23rd all-time · showed
      // as reached earlier tonight; not on the totals now" after one wrong read, with no pass ever on screen): it is
      // remembered when the card saying so is sent (fire's answer), not when one read first has it.
      var shown = function (ok) { if (ok && nowReached) state.hit[hitKey(x)] = 1; };
      // On a live board the other name may simply have scored again, so that case is worded without blaming the scorer.
      var undo = function (t) { return !undone ? t : t + (x.live ? " · showed as reached earlier tonight; not on the totals now" : " · showed as reached earlier tonight; a stat change has taken it back"); };
      var board = recBoard(r);
      var title = (r.kind === "cup" ? "🏆 NBA Cup" : r.kind === "franchise" ? "🏛️ " + r.team + " history" : "📜 All-time") + " · " + label + (x.live ? " · live tonight" : "");
      var back = board ? boardBack(title, x.rows || liveRows(board, r.stat, r.who), r.who, (Number(r.now) || 0) + x.v) : null;
      var pl = boxPlayer(box, r.id);
      if (x.live) {
        var stat2 = [[x.v, String(label).toUpperCase() + " TONIGHT"]];
        // v60: no countdown; his total and the mark he is after
        if (!x.reached && x.ahead) stat2.push([x.mine.toLocaleString(), totalWord(r)], [x.ahead.now.toLocaleString(), upper(x.ahead.name) + " (" + upper(ord(x.placeAfter)) + ")"]);
        shown(fire("cc-rec-" + r.id + "-" + r.stat + "-" + r.kind, {
          type: "milestone", backHtml: back, chase: x.reached ? undefined : chaseOf(r.stat, x.need, pl),
          icon: undone ? "↩️ TAKEN BACK" : x.tied ? "🤝 TIED" : x.reached ? (x.place === 1 ? "🏆 RECORD" : x.tier ? "🎉 TOP " + x.tier : "🎉 " + (r.kind === "cup" ? "CUP HISTORY" : r.kind === "franchise" ? "FRANCHISE HISTORY" : "PASSED")) : "📈 PASSING " + upper(x.ahead && x.ahead.name),
          text: undo(x.text),
          statLine: typeof fmtAlertStatLine === "function" ? statLineOf(stat2) : "",
          sub: "Command Center",
          live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
        }));
        return;
      }
      var left = r.need - x.v;
      // The item's text is pre-game ("Curry: 2 3-pointers from passing ..."): re-say it for now.
      var what = String(r.text || "").split(" from ").slice(1).join(" from ").replace(/;\s*[\d,]+ ties him$/, "");
      if (left <= 0 && x.also && x.also.length && r.passing && r.passing.name) {
        var names = [r.passing.name].concat(x.also.filter(function (n) { return n !== r.passing.name; }));
        what = what.replace(r.passing.name, names.length === 2 ? names[1] + " and " + names[0] : names.slice(1).join(", ") + " and " + names[0]);
      }
      // v60: "chasing Otis Thorpe (17,600) for 97th all-time" / "nearing 23,000 career points", not "10 points from …"
      var text = left <= 0
        ? r.who + " (" + r.team + ") — " + (r.kind === "round" ? "reaches " + what : what.replace(/^passing /, "passes "))
        : r.who + " (" + r.team + ") — " + (r.kind === "round" ? "nearing " + what : what.replace(/^passing /, "chasing "));
      var stat = [[x.v, String(label).toUpperCase() + " TONIGHT"]];
      if (left > 0) {
        stat.push([((Number(r.now) || 0) + x.v).toLocaleString(), totalWord(r)]);
        if (r.kind !== "round" && r.passing && r.passing.value != null) stat.push([Number(r.passing.value).toLocaleString(), upper(r.passing.name) + (r.rank ? " (" + upper(ord(r.rank)) + ")" : "")]);
      }
      shown(fire("cc-rec-" + r.id + "-" + r.stat + "-" + r.kind, {
        type: "milestone", backHtml: back, chase: left > 0 ? chaseOf(r.stat, left, pl) : undefined,
        icon: undone ? "↩️ TAKEN BACK" : left <= 0 ? (r.rank === 1 ? "🏆 RECORD" : "🎉 " + (r.kind === "cup" ? "CUP HISTORY" : r.kind === "franchise" ? "FRANCHISE HISTORY" : r.kind === "round" ? Number(r.target).toLocaleString() : "PASSED"))
          : "📈 " + (r.kind === "round" ? Number(r.target).toLocaleString() + " " + upper(label) : "PASSING " + upper(r.passing && r.passing.name)),
        text: undo(text),
        statLine: typeof fmtAlertStatLine === "function" ? statLineOf(stat) : "",
        sub: "Command Center",
        live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
      }));
    });
  }

  // v60: his box line by id, and what his total on a list is called on a card
  function boxPlayer(box, id) {
    var all = ((box && box.away) || []).concat((box && box.home) || []);
    return all.find(function (x) { return x && String(x.id) === String(id); }) || null;
  }
  function totalWord(r) { return r.kind === "franchise" ? r.team + " TOTAL" : r.kind === "cup" ? "NBA CUP TOTAL" : "CAREER"; }

  // Tonight's box line for anyone on a board, by name (every game in NBA Live, live or final). records.json is through last
  // night (it's used only while its day is NBA Live's), so tonight's numbers are added for everyone, not just the player.
  var normName = function (n) { return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z ]/g, "").replace(/\s+(?:Jr|Sr|II|III|IV)$/, "").trim().toLowerCase(); };
  function tonightIndex() {
    if (state.tonightIdx && state.tonightIdxAt === state.cycle) return state.tonightIdx;
    var idx = {};
    (games() || []).forEach(function (g) {
      if (!g || (g.status !== "live" && g.status !== "final")) return;
      ["away", "home"].forEach(function (side) { ((g.boxscore || {})[side] || []).forEach(function (p) { var n = normName(p && (p.name || p.displayName)); if (n) idx[n] = p; }); });
    });
    state.tonightIdx = idx; state.tonightIdxAt = state.cycle;
    return idx;
  }
  function liveRows(board, stat, who) {
    var idx = tonightIndex(), me = normName(who);
    return (board || []).filter(function (e) { return normName(e.name) !== me; }).map(function (e) {
      var pre = Number(e.now != null ? e.now : e.value) || 0, p = idx[normName(e.name)];
      var add = p ? (recValue({ stat: stat }, p) || 0) : 0;
      return { name: e.name, pre: pre, now: pre + add, tonight: add };
    });
  }
  // v98 (the user, 12/20, of Devin Booker's 35 at Memphis, 73rd to 70th in all-time points past Kyrie Irving, Isiah Thomas
  // and Chet Walker with no card: "booker clearly moved up the all time scoring list but I can't find an alert"; his "yes"
  // to one live card a player a game for any pass inside the top 100): a pass made tonight to 51st-100th in all-time
  // points is a card, one for the player and the game, re-worded as he passes more names. Still no pre-game card and no
  // chase card for those places (v29's rule stands for them); `wasShown` lets a pass a stat change takes back say so.
  var PTS_PASS_TOP = 100;
  function livePass(r, v, rank, wasShown) {
    var board = recBoard(r), rows = liveRows(board, r.stat, r.who);
    var pre = Number(r.now) || 0, mine = pre + v;
    var place = 1 + rows.filter(function (x) { return x.now > mine; }).length;
    var prePlace = 1 + rows.filter(function (x) { return x.pre > pre; }).length;   // v29: his place this morning, for a tier entry
    var passed = rows.filter(function (x) { return x.pre >= pre && x.now < mine; }).sort(function (a, b) { return a.now - b.now; });
    var tail = r.kind === "cup" ? (place === 1 ? "the NBA Cup record" : ord(place) + " in NBA Cup history")
      : r.kind === "franchise" ? (function () { var h = (String(r.text).match(/in ([A-Z][\w.' ]+? history)/) || [])[1] || r.team + " history"; return place === 1 ? "the most in " + h : ord(place) + " in " + h; })()
      : (place === 1 ? "the most all-time" : ord(place) + " all-time");
    var scope = SCOPE_OF[r.kind];
    if (passed.length) {
      var tier = tierOf(scope, r.stat, prePlace, place);
      if (!worthPlace(scope, r.stat, place) && !tier && !(scope === "nba" && r.stat === "pts" && place <= PTS_PASS_TOP)) return null;
      var names = passed.map(function (x) { return x.name; });
      var who2 = names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
      // v98: level with the next name after a pass is said ("passes Kyrie Irving (18,821) and ties Isiah Thomas for 71st all-time")
      var level = rows.filter(function (x) { return x.now === mine; }).map(function (x) { return x.name; });
      return { r: r, v: v, live: true, reached: true, rank: 1e9, place: place, rows: rows, tier: tier,
        text: r.who + " (" + r.team + ") — passes " + who2 + " (" + passed[passed.length - 1].now.toLocaleString() + ")" + (level.length ? " and ties " + level.join(" and ") : "") + " for " + tail + (tier ? ", into the top " + tier : "") + " · " + mine.toLocaleString() + " " + (r.label || r.stat) };
    }
    // Not yet: the next name above him, live.
    var ahead = rows.filter(function (x) { return x.now >= mine; }).sort(function (a, b) { return a.now - b.now; })[0];
    if (!ahead) return null;
    var need = ahead.now - mine + 1, placeAfter = 1 + rows.filter(function (x) { return x.now > ahead.now; }).length, tied = ahead.now === mine;
    var tierAfter = tierOf(scope, r.stat, prePlace, placeAfter);
    if (!worthPlace(scope, r.stat, placeAfter) && !tierAfter && !(wasShown && scope === "nba" && r.stat === "pts" && placeAfter <= PTS_PASS_TOP)) return null;
    var tail2 = r.kind === "cup" ? (placeAfter === 1 ? "the NBA Cup record" : ord(placeAfter) + " in NBA Cup history")
      : r.kind === "franchise" ? (function () { var h = (String(r.text).match(/in ([A-Z][\w.' ]+? history)/) || [])[1] || r.team + " history"; return placeAfter === 1 ? "the most in " + h : ord(placeAfter) + " in " + h; })()
      : (placeAfter === 1 ? "the most all-time" : ord(placeAfter) + " all-time");
    // v44: level with the next name is its own moment ("ties Ray Allen (2,973) for 3rd all-time · 1 more passes him")
    // v60: no "1 more passes him" / "N from passing": the stat line has his total and the mark
    // v87 (the user, 12/16, of "Scottie Barnes (TOR) — ties Antonio Davis (405) for 5th in Raptors history" with 0 blocks
    // tonight: "this says Barnes ties Davis, as in present tense, but he tied him last game, so they are tied now"): "ties" is
    // for a tie made tonight. A player who has added nothing tonight came in level: said as where he stands, and it is a
    // chase card like any other (no "TIED" banner, no jump to the front).
    if (tied && !(v > 0)) return { r: r, v: v, live: true, reached: false, need: 1, rank: rank, place: place, rows: rows, ahead: ahead, mine: mine, placeAfter: placeAfter,
      text: r.who + " (" + r.team + ") — came into tonight level with " + ahead.name + " (" + ahead.now.toLocaleString() + ") for " + tail2 + (tierAfter ? ", one from the top " + tierAfter : "") };
    if (tied) return { r: r, v: v, live: true, reached: false, tied: true, need: 1, rank: Math.max(rank, 1e8), place: place, rows: rows, ahead: ahead, mine: mine, placeAfter: placeAfter,
      text: r.who + " (" + r.team + ") — ties " + ahead.name + " (" + ahead.now.toLocaleString() + ") for " + tail2 + " · " + mine.toLocaleString() + " " + (r.label || r.stat) };
    return { r: r, v: v, live: true, reached: false, need: need, rank: rank, place: place, rows: rows, ahead: ahead, mine: mine, placeAfter: placeAfter,
      text: r.who + " (" + r.team + ") — chasing " + ahead.name + " (" + ahead.now.toLocaleString() + (ahead.tonight ? ", " + ahead.tonight + " tonight" : "") + ") for " + tail2 + (tierAfter ? ", into the top " + tierAfter : "") };
  }

  // ---- v3: the NBA's all-time single-game lists ----
  var LIST_FIELD = { pts: "pts", fgm: "fgm", ftm: "ftm", fg3m: "tpm", reb: "reb", ast: "ast", stl: "stl", blk: "blk" };
  var LIST_WORD = { pts: "points", fgm: "field goals", ftm: "free throws", fg3m: "3-pointers", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks" };
  var LIST_GAP = { pts: 6, fgm: 3, ftm: 3, fg3m: 2, reb: 4, ast: 3, stl: 2, blk: 2 }; // "nearing the list" window, live only
  var ord = function (n) { return n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); };
  function listChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var B = state.bests;
    if (!B) return;
    var R = state.records;
    var cupTonight = R && R.cup && Array.isArray(R.cup.tonight) && R.cup.tonight.some(function (g) { return g.away === sides.away && g.home === sides.home; });
    // The postseason has its own lists (NBA Live knows which slate it shows).
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    var books = [post ? ["Playoffs", "NBA's all-time playoff"] : ["Regular season", "NBA's all-time"]];
    // v66: a Cup game is checked against the Cup's own books by round (cupChecks), not the Guide's one Cup list
    void cupTonight;
    ["away", "home"].forEach(function (side) {
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        books.forEach(function (bk) {
          var lists = B[bk[0]] || {};
          Object.keys(LIST_FIELD).forEach(function (stat) {
            var L = lists[stat];
            if (!L || !Array.isArray(L.games)) return;
            var v = Number(p[LIST_FIELD[stat]]) || 0;
            var made = v >= L.floor;
            var top0 = L.games.reduce(function (a, g) { return Math.max(a, g.value); }, 0);
            // 0.63 (the user, 11/13: "I don't need an alert for when players are close to joining a list. let me know when
            // tracking on breaking the record"): no "N from the list" cards; a countdown to the record itself, live, for the
            // NBA Cup and playoff books (NBA Live's own record cards cover the regular season's).
            var nearRecord = !made || v < top0 ? (game.status === "live" && bk[0] !== "Regular season" && v >= top0 - LIST_GAP[stat] && v < top0) : false;
            if (!made && !nearRecord) return;
            var team = side === "away" ? sides.away : sides.home;
            var name = p.name || p.displayName || p.shortName || ("#" + p.id);
            var better = L.games.filter(function (g) { return g.value > v; }).length;
            var tied = L.games.filter(function (g) { return g.value === v; }).length;
            var top = L.games.reduce(function (a, g) { return Math.max(a, g.value); }, 0);
            var recHolder = L.games.slice().sort(function (a, b) { return b.value - a.value; })[0] || {};
            var top5 = L.games.slice().sort(function (a, b) { return b.value - a.value; }).slice(0, 5);
            var back = '<div class="alert-back-title">' + escH(bk[1].replace(/'s$/, "")) + " single-game list · " + LIST_WORD[stat] + " (" + L.floor + "+, " + L.games.length + " games)</div>"
              + top5.map(function (g) { return '<div class="alert-back-play"><span class="abp-time">' + g.value + "</span> · <strong>" + escH(g.player) + "</strong> · " + escH(g.team) + (g.opp ? " vs " + escH(g.opp) : "") + (g.date ? ", " + escH(g.date) : "") + "</div>"; }).join("")
              + '<div class="alert-back-play" style="' + ME_ROW + '"><span class="abp-time">' + v + "</span> · " + escH(name) + " tonight</div>";
            if (nearRecord) {
              // v40 (the user, 11/27: "these are the same thing"): on the list and counting down to its record is ONE card.
              // The countdown carries his place on the list and the list on its back; no separate list card beside it.
              var togo = top0 - v;
              fire("cc-list-" + (bk[0] === "NBA Cup" ? "cup-" : "po-") + p.id + "-" + stat + "-record", {
                type: "milestone", icon: "👀 " + (bk[0] === "NBA Cup" ? "CUP" : "PLAYOFF") + " RECORD WATCH", backHtml: made ? back : undefined, chase: chaseOf(stat, togo, p),
                text: name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ", chasing the " + bk[1].replace(/'s$/, "") + " single-game record" + (made ? "" : " (" + top0 + (recHolder.player ? ", " + escH(recHolder.player) : "") + (recHolder.date ? ", " + recHolder.date : "") + ")")   /* v52: with the list on the back (made), the holder is there */
                  + (made ? "; " + (tied ? "tied for " : "") + "the " + ord(better + 1) + "-most on the " + bk[1] + " list" : ""),
                statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, LIST_WORD[stat].toUpperCase()], [top0, (bk[0] === "NBA Cup" ? "CUP" : "PLAYOFF") + " RECORD"]]) : "",
                sub: "Command Center",
                live: true, gameId: game.id, gameTag: tag, gameScore: scr,
              });
              return;
            }
            /* v107 (NBA Live, 12/22: "the bridge still has a countdown in the playoff list card (cc-list-po-…-near) … As far as
               I can tell none of it can show … Worth deleting so it can't come back if that return ever moves"): it could
               not show. Past the two returns above the game IS on the list, so the "N from the … list" text, the
               "👀 N FROM THE LIST" icon, the "-near" key and the back's "N to make it" are gone (the user's rule, 11/13 and
               12/21: no countdown to a list, no "N to go" in any wording). */
            var text = name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ": " + (v > top ? "the most in a game in " + bk[1].replace(/'s$/, "") + " history" : (tied ? "tied for " : "") + "the " + ord(better + 1) + "-most in a game on the " + bk[1] + " list");   /* v52 (the user, 12/2: "treat those alert cards similar if they have the list on the back"): no "(41 games of 50+)" */
            fire("cc-list-" + (bk[0] === "NBA Cup" ? "cup-" : bk[0] === "Playoffs" ? "po-" : "") + p.id + "-" + stat + "-made", {
              type: "milestone", backHtml: back, icon: bk[0] !== "Regular season" && v >= top ? "🏆 " + (v > top ? "" : "TIES THE ") + (bk[0] === "NBA Cup" ? "NBA CUP" : "PLAYOFF") + " RECORD" : bk[0] === "NBA Cup" ? "🏆 CUP LIST" : "📜 ALL-TIME LIST",
              text: text,
              statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, LIST_WORD[stat].toUpperCase()]]) : "",
              sub: "Command Center",
              live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
            });
          });
        });
      });
    });
  }

  // ---- v66: NBA Cup single-game records, by round ----
  // The user, 12/6: "a player can set a single game record in the knockout rounds that isn't an overall record since it doesn't
  // apply to the group play. a level down, a record in the finals may not be an all-time record if it is outdone by a game in the
  // group or knockout rounds. just make sure to know when an nba cup record is set, whether it's all-time or just within that
  // group." Tonight's Cup game (records.json cup.tonight, with its round) is checked against every Cup game (the all-time Cup
  // record) and against its own round's book: group play, the knockout rounds (quarterfinals and semifinals together) or the
  // Championship (cupbests.json, from every Cup game's box score since 2023). The card says which record it is.
  var CUP_BOOK = { group: "group", qf: "ko", sf: "ko", final: "final" };
  var CUP_ROUND_WORD = { group: "group-play", ko: "knockout-round", final: "Championship" };
  var CUP_REACH = 4, CUP_LEVEL = 3;   // v82, Claude's numbers: a chase starts within a quarter of the record; a place needs fewer than 3 earlier lines level with it
  var CUP_GAME_WORD = { group: "group play", qf: "quarterfinal", sf: "semifinal", final: "Championship" };
  function cupChecks(game, sides, box, tag, scr) {
    var C = state.cupBests, R = state.records;
    if (!C || !R || !R.cup || !Array.isArray(R.cup.tonight)) return;
    var cg = R.cup.tonight.filter(function (g) { return g.away === sides.away && g.home === sides.home; })[0];
    if (!cg) return;
    var bookKey = CUP_BOOK[cg.round || "group"] || "group", today = (state.data && state.data.today) || C.today || "";
    var mdy = function (d) { return d ? (+d.slice(5, 7)) + "/" + (+d.slice(8, 10)) + "/" + d.slice(2, 4) : ""; };
    var before = function (L) { return (L || []).filter(function (e) { return e[4] < today; }); };
    var who = function (e) { return e ? e[1] + " (" + e[2] + "), " + mdy(e[4]) + ", " + CUP_GAME_WORD[e[5]] : ""; };
    // v79 (the user, 12/9, of "chasing the Cup knockout-round record (4, Luke Kornet (BOS), 12/4/23, quarterfinal; Brook Lopez
    // … Mitchell Robinson (NYK), 12/13/25, semifinal)": "this is a lot of text. a lot of the names are on the flip side of
    // the alert"): a record held by one or two players names them; by three or more, says how many (the back lists them all).
    var whoAll = function (H) { return H.length <= 2 ? H.map(who).join("; ") : "shared by " + H.length + " players"; };
    ["away", "home"].forEach(function (side) {
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        var team = side === "away" ? sides.away : sides.home, name = p.name || p.displayName || p.shortName || ("#" + p.id);
        Object.keys(LIST_FIELD).forEach(function (stat) {
          var A = before(C.books.all && C.books.all[stat]), B = before(C.books[bookKey] && C.books[bookKey][stat]);
          var v = Number(p[LIST_FIELD[stat]]) || 0;
          // v82 (the user, 12/11: "The only single game stat comparisons should be to previous nba cup championships"): in the
          // Championship the book is the earlier Championships and nothing else. No word of the record of every Cup game.
          var only = bookKey === "final";
          if (only) A = B;
          if (!A.length || v <= 0) return;
          var aTop = A[0][0], bTop = B.length ? B[0][0] : 0, word = LIST_WORD[stat], rw = CUP_ROUND_WORD[bookKey];
          var holdersA = A.filter(function (e) { return e[0] === aTop; }), holdersB = B.filter(function (e) { return e[0] === bTop; });
          // v79 (the user, 12/9, of the back of his cards: "why does[n't] the current record get placed correctly on the list"):
          // tonight's line sits in its place on each list it reaches (Jayson Tatum's 7 threes second among the knockout rounds,
          // not under Sam Hauser's 5), and a list shows its top 5 and everyone tied with the 5th (Mitchell Robinson's 4 blocks,
          // the sixth at the knockout-round record, was cut). Below every list, it stays at the foot, as before.
          var mine = '<div class="alert-back-play" style="' + ME_ROW + '"><span class="abp-time">' + v + "</span> · " + escH(name) + " tonight (" + CUP_GAME_WORD[cg.round || "group"] + ")</div>", placed = false;
          var row = function (e) { return '<div class="alert-back-play"><span class="abp-time">' + e[0] + "</span> · <strong>" + escH(e[1]) + "</strong> · " + escH(e[2]) + " vs " + escH(e[3]) + ", " + mdy(e[4]) + " · " + CUP_GAME_WORD[e[5]] + "</div>"; };
          var back = function (L, title) {
            var shown = L.filter(function (e, i) { return i < 5 || (L[4] && e[0] === L[4][0]); }), at = shown.filter(function (e) { return e[0] >= v; }).length;
            var rows = shown.map(row);
            if (at < shown.length || (shown.length && v >= shown[shown.length - 1][0])) { rows.splice(at, 0, mine); placed = true; }
            return '<div class="alert-back-title">' + escH(title) + "</div>" + rows.join("");
          };
          var backs = only ? back(B, "NBA Cup Championship games · " + word) : back(A, "NBA Cup, every game · " + word) + (bookKey !== "group" || bTop !== aTop ? back(B, "NBA Cup " + rw + " games · " + word) : "");
          if (!placed) backs += mine;
          var watchKey = "cc-list-cup-" + p.id + "-" + stat + "-record", madeKey = "cc-list-cup-" + p.id + "-" + stat + "-made";
          var icon = null, text = null;
          if (only) {
            if (v > bTop) { icon = "🏆 CUP CHAMPIONSHIP RECORD"; text = v + " " + word + ": the most in a Cup Championship game (was " + bTop + ", " + whoAll(holdersB) + ")"; }
            else if (v === bTop) { icon = "🏆 TIES THE CUP CHAMPIONSHIP RECORD"; text = v + " " + word + ": ties the most in a Cup Championship game (" + whoAll(holdersB) + ")"; }
          }
          else if (v > aTop) { icon = "🏆 NBA CUP RECORD"; text = v + " " + word + ": the most in any NBA Cup game (was " + aTop + ", " + whoAll(holdersA) + ")"; }
          else if (v === aTop) { icon = "🏆 TIES THE NBA CUP RECORD"; text = v + " " + word + ": ties the most in any NBA Cup game (" + whoAll(holdersA) + ")"; }
          else if (B.length && v > bTop) { icon = "🏆 CUP " + rw.toUpperCase() + " RECORD"; text = v + " " + word + ": the most in a Cup " + rw + " game" + (bTop ? " (was " + bTop + ", " + whoAll(holdersB) + ")" : "") + "; not the Cup record, " + aTop + " (" + who(holdersA[0]) + ")"; }
          else if (B.length && v === bTop) { icon = "🏆 TIES THE CUP " + rw.toUpperCase() + " RECORD"; text = v + " " + word + ": ties the most in a Cup " + rw + " game (" + whoAll(holdersB) + "); the Cup record is " + aTop + " (" + who(holdersA[0]) + ")"; }
          var placeA = 1 + A.filter(function (e) { return e[0] > v; }).length, placeB = 1 + B.filter(function (e) { return e[0] > v; }).length;
          var tiedA = A.some(function (e) { return e[0] === v; }), tiedB = B.some(function (e) { return e[0] === v; });
          // v82: a small book makes small numbers look like places. Replayed as the Championship (three earlier games in its
          // book), BOS @ SAS of 11/29 gave "2 steals: tied for the 3rd-most in a Cup Championship game" three times. A place
          // in a round's book is said only while fewer than CUP_LEVEL earlier lines sit level with it.
          var levelB = B.filter(function (e) { return e[0] === v; }).length, roundPlace = B.length && placeB <= 3 && levelB < CUP_LEVEL;
          var place = only ? (roundPlace ? (tiedB ? "tied for " : "") + "the " + ord(placeB) + "-most in a Cup Championship game" : "") : placeA <= 5 ? (tiedA ? "tied for " : "") + "the " + ord(placeA) + "-most in any NBA Cup game" : bookKey !== "group" && roundPlace ? (tiedB ? "tied for " : "") + "the " + ord(placeB) + "-most in a Cup " + rw + " game" : "";
          // live, close to the record of his game's book (the all-time Cup record when the two are the same): one countdown card,
          // with his place on the lists (v40: "these are the same thing"); no number to go on it
          var same = !only && (!B.length || bTop === aTop), target = same ? aTop : bTop;
          // v82: the same replay put "1 steals, chasing the Cup Championship record (3, …)" on twelve players. The reach is
          // the list's own (LIST_GAP, made for the NBA's lists) or a quarter of the record, whichever is smaller, never
          // under one: 2 steals for a record of 3, 3 blocks for 4, 4 threes for 5, 35 points for 41.
          var reach = Math.min(LIST_GAP[stat], Math.max(1, Math.floor(target / CUP_REACH)));
          if (!icon && game.status === "live" && target && v >= target - reach) {
            var tl = same ? "the NBA Cup single-game record" : "the Cup " + rw + " record";
            fire(watchKey, { type: "milestone", icon: "👀 CUP RECORD WATCH", backHtml: backs, chase: chaseOf(stat, target - v, p),
              text: name + " (" + team + ") — " + v + " " + word + ", chasing " + tl + " (" + target + ", " + whoAll(same ? holdersA : holdersB) + ")" + (same || only ? "" : "; the Cup record is " + aTop) + (place ? "; " + place : ""),
              statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, word.toUpperCase()], [target, same ? "CUP RECORD" : rw.toUpperCase() + " RECORD"]]) : "",
              sub: "Command Center", live: true, gameId: game.id, gameTag: tag, gameScore: scr });
            return;
          }
          if (!icon && place) { icon = "🏆 CUP LIST"; text = v + " " + word + ": " + place; }
          if (icon) {
            if (typeof dropCard === "function") dropCard(watchKey);
            fire(madeKey, { type: "milestone", icon: icon, backHtml: backs, text: name + " (" + team + ") — " + text,
              statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, word.toUpperCase()]]) : "", sub: "Command Center",
              live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr });
          }
        });
      });
    });
  }

  // ---- v96: Christmas Day (the user, 12/19: "Games played that day are also regular games so the usual trackers and alerts
  // will work but also need alerts for Christmas Day games highs and record and what not"). On a 12/25 slate only, beside the
  // usual cards: a player's line against the Christmas single-game lists and the rookie lists (record, tie, a place on a
  // printed list, a watch close to the record), his team's own Christmas high (points, rebounds, assists), a team's line
  // against the Christmas team highs, a pass on the Christmas career lists, a Christmas triple-double and a 40-point
  // Christmas debut. The book is christmas.json (the NBA's Christmas guide through the year before, and every current
  // player's Christmas line from his logs); a mark made in a game that finished earlier today is part of it.
  var XMAS_KEY = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "3pm", fgm: "fgm", ftm: "ftm" };
  var XMAS_COL = { pts: 3, reb: 4, ast: 5, stl: 6, blk: 7, fg3m: 8, fgm: 9, ftm: 10 };          // christmas.json players[id].c
  var XMAS_PLAYED = { pts: 1, reb: 2, ast: 3, stl: 4, blk: 5, fg3m: 6, fgm: 7, ftm: 8 };        // christmas.json played[].pl[id]
  // a printed list that stops short: a place is said only at or above this (p. 14: blocks "6 Many Tied"; p. 15 does not say
  // whether its ten three-point rows hold every 7)
  var XMAS_PLACE_MIN = { blk: 7, fg3m: 8 };
  var XMAS_TEAM_WORD = { pts: "points", reb: "rebounds", ast: "assists", fg3m: "3-pointers", stl: "steals", blk: "blocks" };
  // v99 (the user, 12/20, 10:07 PM, after NBA Live's replay of Christmas 2025 made 17 CHRISTMAS CAREER LIST cards in a
  // day, some "for a share of 10th": "Christmas cards should be all time records and subtle game records similar to nba
  // cup. Games on Christmas are the same as any other game so the normal alerts should fire but we need to lace in any
  // game or career marks."): as in the Cup's books, a place is said only in the first five, of a Christmas single-game
  // list (cupChecks: "placeA <= 5") and of a Christmas career list. Records, ties and record watches are untouched, and
  // no usual card stands down. The career lists (the user, 10:33 PM: "Top five or top three, you can do some simulations
  // to check if too 3 is too restrictive"; the five Christmases 2021-2025 replayed against the lists as they stood: 116
  // cards at any printed row, 24 at five, 14 at three; three loses Durant passing Wade for 4th in points, five keeps a
  // tie for 5th in blocks at 16; his "I'll go with your suggestions", 10:41 PM): the first five in points, rebounds
  // and assists, the first three in steals, blocks, threes, field goals and free throws.
  var XMAS_GAME_TOP = 5, XMAS_CAREER_TOP = { pts: 5, reb: 5, ast: 5 }, XMAS_CAREER_REST = 3;
  var XMAS_TEAM_GAP = { pts: 8, reb: 4, ast: 3, fg3m: 2, stl: 2, blk: 2 };                     // Claude's: a team watch, live
  var XMAS_DEBUT_WATCH = 35;   // v110: a first Christmas game is watched from here (Claude's number, the user's to move)
  var XMAS_TD_KEY = "cc-xmas-td-";   // + the ESPN player id. NBA Live's own triple-double card stands down for this key (docs/NBA-LIVE.md): the one place it is spelled
  function isXmasDay(d) { return typeof d === "string" && d.slice(5, 10) === "12-25"; }
  function christmasChecks(game, sides, box, tag, scr) {
    var X = state.xmas, today = state.data && state.data.today;
    if (!X || !isXmasDay(today) || game.status === "pre") return;
    var year = Number(String(today).slice(0, 4)), live = game.status === "live";
    // today's other finished games (NBA Live's own box scores, else the site's), as rows [value, name, label]
    var others = [];
    (games() || []).forEach(function (g) {
      if (!g || g.id === game.id || g.status !== "final" || !g.boxscore) return;
      var gs = { away: tri(g.away && g.away.tricode), home: tri(g.home && g.home.tricode) };
      ["away", "home"].forEach(function (sd) { (g.boxscore[sd] || []).forEach(function (q) { if (q && (q.min || 0) >= 1) others.push({ q: q, team: sd === "away" ? gs.away : gs.home, opp: sd === "away" ? gs.home : gs.away, home: sd === "home" }); }); });
    });
    if (!others.length) (X.played || []).forEach(function (g) {
      if (g.d !== today || (g.home === sides.home && g.away === sides.away)) return;
      Object.keys(g.pl || {}).forEach(function (id) { var r = g.pl[id], q = { id: id, name: (X.players[id] && X.players[id].n) || id }; Object.keys(XMAS_PLAYED).forEach(function (k) { q[LIST_FIELD[k]] = r[XMAS_PLAYED[k]]; }); others.push({ q: q, team: r[0], opp: r[0] === g.home ? g.away : g.home, home: r[0] === g.home }); });
    });
    // v100 (the 12/21 audit, finding 1; the user, 12/21, 11:35 AM: "All in your preferred order"; his 12/19 words: "a mark
    // set in an earlier 12/25 game counts for the later ones"): the career lists move during the day. What a player on a
    // list did in a game that tipped before this one (final or still live), and what he is doing in this game, is part of
    // his total, so a later game is read against the lists as they stand, not as the guide printed them (a stand-in
    // 12/25: "Stephen Curry — 34 3-pointers … passes LeBron James (32), the most ever" when James had made three that
    // afternoon and stood at 35). A game that tips later never changes an earlier game's card. Tip times are the Watch
    // List's (`games[].start`); without them a finished game counts as earlier, as the single-game lists have it.
    var lower = function (x) { return String(x || "").toLowerCase(); };
    var startOf = {}; ((state.data && state.data.games) || []).forEach(function (g) { var t = g && g.start ? Date.parse(g.start) : NaN; if (g && g.id != null && !isNaN(t)) startOf[String(g.id)] = t; });
    var myStart = startOf[String(game.id)];
    var listName = function (q) { var m = q && X.players && X.players[String(q.id)]; return lower((m && m.n) || (q && (q.name || q.displayName)) || ""); };
    var dayEarlier = {}, daySame = {}, dayPrior = {};      // list name -> { stat: today's number } and his Christmas line before today
    var addDay = function (into, q) {
      var k = listName(q); if (!k) return;
      var m = X.players && X.players[String(q.id)]; if (m && m.c && !dayPrior[k]) dayPrior[k] = { n: m.n, c: m.c };
      var e = into[k] || (into[k] = {});
      Object.keys(XMAS_KEY).forEach(function (st) { e[st] = (e[st] || 0) + (Number(q[LIST_FIELD[st]]) || 0); });
    };
    var seenEarlier = {};
    // v109 (the 12/22 stand-in 12/25: Charlotte finished with 23 threes and, after that final, "BOS — 24 3-pointers: the most
    // by a team in a Christmas Day game (was 21, …)"; the user, 12/22: "proceed"; his 12/19 words again: "a mark set in an
    // earlier 12/25 game counts for the later ones"): each team's totals in today's games that tipped before this one,
    // for the team highs (6, below), which read only the guide's printed rows.
    var teamEarlier = [];
    (games() || []).forEach(function (g) {
      if (!g || g.id === game.id || (g.status !== "final" && g.status !== "live") || !g.boxscore) return;
      var s = startOf[String(g.id)], before = myStart != null && s != null ? s < myStart : g.status === "final";
      if (!before) return;
      seenEarlier[tri(g.away && g.away.tricode) + "@" + tri(g.home && g.home.tricode)] = 1;
      ["away", "home"].forEach(function (sd) {
        var tot = {}; (g.boxscore[sd] || []).forEach(function (q) { if (q) Object.keys(XMAS_TEAM_WORD).forEach(function (k) { tot[k] = (tot[k] || 0) + (Number(q[LIST_FIELD[k]]) || 0); }); });
        tot.pts = Number(g[sd] && g[sd].score) || tot.pts || 0;
        teamEarlier.push({ team: tri(g[sd] && g[sd].tricode), opp: tri(g[sd === "away" ? "home" : "away"] && g[sd === "away" ? "home" : "away"].tricode), home: sd === "home", tot: tot });
      });
      ["away", "home"].forEach(function (sd) { (g.boxscore[sd] || []).forEach(function (q) { if (q && q.id != null) addDay(dayEarlier, q); }); });
    });
    // a finished game of today that NBA Live no longer hands over is read from the site's file
    (X.played || []).forEach(function (g) {
      if (!g || g.d !== today || (g.home === sides.home && g.away === sides.away) || seenEarlier[g.away + "@" + g.home]) return;
      var byTeam = {};
      Object.keys(g.pl || {}).forEach(function (id) { var r = g.pl[id], q = { id: id }; Object.keys(XMAS_PLAYED).forEach(function (k) { q[LIST_FIELD[k]] = r[XMAS_PLAYED[k]]; }); addDay(dayEarlier, q);
        var bt = byTeam[r[0]] || (byTeam[r[0]] = {}); Object.keys(XMAS_TEAM_WORD).forEach(function (k) { bt[k] = (bt[k] || 0) + (Number(r[XMAS_PLAYED[k]]) || 0); }); });
      Object.keys(byTeam).forEach(function (t) { teamEarlier.push({ team: t, opp: t === g.home ? g.away : g.home, home: t === g.home, tot: byTeam[t] }); });   // v109
    });
    ["away", "home"].forEach(function (sd) { (box[sd] || []).forEach(function (q) { if (q && q.id != null) addDay(daySame, q); }); });
    var printed = function (L, stat) { return ((L && L.rows) || []).map(function (r) { return [r[0], r[1], r[2] + ", " + r[3] + " " + r[4] + " " + r[5] + (r[6] ? " (" + r[6] + ")" : "")]; }); };
    var withToday = function (rows, stat, rookieOnly) {
      var out = rows.slice();
      if (!rookieOnly) others.forEach(function (o) { var v = Number(o.q[LIST_FIELD[stat]]) || 0; if (v > 0) out.push([v, o.q.name || o.q.displayName || ("#" + o.q.id), year + ", " + o.team + (o.home ? " vs " : " at ") + o.opp + " (today)"]); });
      return out.sort(function (a, b) { return b[0] - a[0]; });
    };
    var whoOf = function (H) { return H.length <= 2 ? H.map(function (e) { return e[1] + " (" + e[2] + ")"; }).join("; ") : "shared by " + H.length + " players"; };
    var rookies = {}; (X.rookies || []).forEach(function (id) { rookies[String(id)] = 1; });
    var tdSoFar = (X.tripleDoubles || []).length, tdBy = {};
    (X.tripleDoubles || []).forEach(function (r) { tdBy[r[1]] = (tdBy[r[1]] || 0) + 1; });
    others.forEach(function (o) { if (["pts", "reb", "ast", "stl", "blk"].filter(function (k) { return (Number(o.q[k]) || 0) >= 10; }).length >= 3) { tdSoFar++; tdBy[o.q.name] = (tdBy[o.q.name] || 0) + 1; } });
    var teamTot = { away: {}, home: {} };
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      (box[side] || []).forEach(function (p) {
        if (!p) return;
        Object.keys(XMAS_TEAM_WORD).forEach(function (k) { teamTot[side][k] = (teamTot[side][k] || 0) + (Number(p[LIST_FIELD[k]]) || 0); });
        if (!p || (p.min || 0) < 1) return;
        var name = p.name || p.displayName || p.shortName || ("#" + p.id), card = function (key, o) {
          fire(key, Object.assign({ type: "milestone", live: live, gameId: game.id, gameTag: tag, gameScore: scr, sub: "Command Center" }, o));
        };
        var allHit = {};
        // 1. the Christmas single-game lists, all-time and (a rookie) the rookie lists
        Object.keys(XMAS_KEY).forEach(function (stat) {
          var v = Number(p[LIST_FIELD[stat]]) || 0, word = LIST_WORD[stat];
          if (v <= 0) return;
          [["all", X.singleGame[XMAS_KEY[stat]]], ["rookie", rookies[String(p.id)] && X.rookie ? X.rookie[XMAS_KEY[stat]] : null]].forEach(function (pair) {
            var which = pair[0], L = pair[1];
            if (!L || !L.rows || !L.rows.length) return;
            var B = withToday(printed(L, stat), stat, which === "rookie"), top = B[0][0], H = B.filter(function (e) { return e[0] === top; });
            var gw = which === "rookie" ? "by a rookie in a Christmas Day game" : "in a Christmas Day game", rw = which === "rookie" ? "CHRISTMAS ROOKIE" : "CHRISTMAS";
            var last = L.rows[L.rows.length - 1][0], placeN = 1 + B.filter(function (e) { return e[0] > v; }).length, tied = B.some(function (e) { return e[0] === v; });
            var canPlace = v >= last && v >= (XMAS_PLACE_MIN[stat] || 0) && placeN <= Math.min(L.rows.length, XMAS_GAME_TOP);
            var mine = '<div class="alert-back-play" style="' + ME_ROW + '"><span class="abp-time">' + v + "</span> · " + escH(name) + " today</div>", rows = B.filter(function (e, i) { return i < 5 || (B[4] && e[0] === B[4][0]); });
            var at = rows.filter(function (e) { return e[0] >= v; }).length, back = rows.map(function (e) { return '<div class="alert-back-play"><span class="abp-time">' + e[0] + "</span> · <strong>" + escH(e[1]) + "</strong> · " + escH(e[2]) + "</div>"; });
            back.splice(at, 0, mine);
            var backHtml = '<div class="alert-back-title">' + escH((which === "rookie" ? "Christmas Day, rookies · " : "Christmas Day, every game · ") + word) + "</div>" + back.join("");
            var watchKey = "cc-xmas-" + which + "-" + p.id + "-" + stat + "-record", madeKey = "cc-xmas-" + which + "-" + p.id + "-" + stat + "-made", icon = null, text = null;
            if (v > top) { icon = "🎄 " + rw + " RECORD"; text = v + " " + word + ": the most " + gw + " (was " + top + ", " + whoOf(H) + ")"; }
            else if (v === top) { icon = "🎄 TIES THE " + rw + " RECORD"; text = v + " " + word + ": ties the most " + gw + " (" + whoOf(H) + ")"; }
            else if (live && v >= top - Math.min(LIST_GAP[stat], Math.max(1, Math.floor(top / 4)))) {
              fire(watchKey, { type: "milestone", icon: "👀 " + rw + " RECORD WATCH", backHtml: backHtml, chase: chaseOf(stat, top - v, p), live: true, gameId: game.id, gameTag: tag, gameScore: scr,
                text: name + " (" + team + ") — " + v + " " + word + ", chasing the Christmas Day record" + (which === "rookie" ? " for a rookie" : "") + " (" + top + ", " + whoOf(H) + ")" + (canPlace ? "; " + (tied ? "tied for " : "") + "the " + ord(placeN) + "-most " + gw : ""),
                statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, word.toUpperCase()], [top, rw + " RECORD"]]) : "",
                sub: "Command Center" });
              // v109 (a composed 12/25, 12/22: "Victor Wembanyama (SAS) — 18 free throws: tied for the 3rd-most in a Christmas Day
              // game" stayed up for two minutes beside "… 19 free throws, chasing the Christmas Day record (22, …); the 3rd-most";
              // the user, 8:27 PM: "Go"): once the watch stands, the place card it has outrun comes down. The watch says the
              // place, and the place card comes back at the final or when he leaves the window.
              if (typeof dropCard === "function" && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && ALERT_STORIES.get(watchKey)) dropCard(madeKey);
              return;
            }
            else if (canPlace && which === "all") { icon = "🎄 CHRISTMAS LIST"; text = v + " " + word + ": " + (tied ? "tied for " : "") + "the " + ord(placeN) + "-most in a Christmas Day game"; }
            if (!icon) return;
            if (which === "all" && v >= top) allHit[stat] = 1;
            if (typeof dropCard === "function") dropCard(watchKey);
            card(madeKey, { icon: icon, backHtml: backHtml, text: name + " (" + team + ") — " + text, statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, word.toUpperCase()]]) : "" });
          });
        });
        // 2. his team's own Christmas highs (points, rebounds, assists), when not already the Christmas record
        var FH = X.franchiseHighs && X.franchiseHighs[team];
        if (FH) ["pts", "reb", "ast"].forEach(function (stat) {
          var rows = FH[stat], v = Number(p[LIST_FIELD[stat]]) || 0;
          if (!rows || !rows.length) return;
          // v109 (a composed 12/25, 12/22, MIN @ UTA: "Jaden McDaniels (MIN) — 13 rebounds: the most by a MIN player on
          // Christmas Day (was 12, Rudy Gobert, 2025)" and, at the final, "Rudy Gobert (MIN) — 12 rebounds: ties the most by
          // a MIN player on Christmas Day (Rudy Gobert, 2025)"; a Wolves player had 12 or more in 14 of 30 games this season,
          // two of them in 2; the user, 8:27 PM: "Go"): his number is read against the printed mark and his teammates in
          // this game. A card a teammate has passed comes down; a number two teammates share says so.
          var fhKey = "cc-xmas-team-" + team + "-" + p.id + "-" + stat;
          var mates = (box[side] || []).filter(function (q) { return q && String(q.id) !== String(p.id) && (q.min || 0) >= 1; });
          var mateBest = Math.max.apply(null, [0].concat(mates.map(function (q) { return Number(q[LIST_FIELD[stat]]) || 0; })));
          if (mateBest > v && mateBest >= rows[0][0]) { if (typeof dropCard === "function") dropCard(fhKey); return; }
          if (allHit[stat] || v < rows[0][0]) return;
          var mark = rows[0][0], who = rows.map(function (r) { return r[1] + ", " + r[4]; }).join("; ");
          var lvl2 = mateBest === v ? mates.filter(function (q) { return (Number(q[LIST_FIELD[stat]]) || 0) === v; }).map(function (q) { return q.name || q.displayName || q.shortName || ("#" + q.id); }).join(" and ") : "";
          card(fhKey, { icon: v > mark ? "🎄 TEAM CHRISTMAS RECORD" : "🎄 TIES TEAM CHRISTMAS RECORD",
            text: name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ": " + (v > mark ? "the most by a " + team + " player on Christmas Day" + (lvl2 ? ", level with " + lvl2 + " today" : "") + " (was " + mark + ", " + who + ")" : "ties the most by a " + team + " player on Christmas Day (" + who + (lvl2 ? "; " + lvl2 + ", today" : "") + ")"),
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, LIST_WORD[stat].toUpperCase()]]) : "" });
        });
        // 3. the Christmas career lists: a name he was below or level with at the tip and has now reached or passed
        // (v100: every total as it stands today; a name level with him at the tip is passed once he is above it: LeBron
        // James and Russell Westbrook began 12/25/26 level at 30 steals, the most ever, and James's next one made no card)
        var me = X.players[String(p.id)], prior = me ? me.c : null, myKey = lower((me && me.n) || name);
        Object.keys(XMAS_KEY).forEach(function (stat) {
          var L = X.career && X.career[XMAS_KEY[stat]], v = Number(p[LIST_FIELD[stat]]) || 0;
          if (!L || !L.length || v <= 0) return;
          var before = prior ? prior[XMAS_COL[stat]] : 0, total = before + v, gp = (prior ? prior[0] : 0) + 1;
          var onList = {}, rows = [];
          var row = function (nm, base) {
            var k = lower(nm); if (k === myKey || onList[k]) return;
            onList[k] = 1;
            var e = (dayEarlier[k] && dayEarlier[k][stat]) || 0, sm = (daySame[k] && daySame[k][stat]) || 0;
            rows.push({ name: nm, at: base + e, now: base + e + sm });     // at: as he tipped; now: with this game
          };
          L.forEach(function (r) { row(r[1], Number(r[0]) || 0); });
          // a current player the printed list stops short of, who has played today
          Object.keys(dayPrior).forEach(function (k) { var d = dayPrior[k]; if ((dayEarlier[k] && dayEarlier[k][stat]) || (daySame[k] && daySame[k][stat])) row(d.n, Number(d.c[XMAS_COL[stat]]) || 0); });
          var reached = rows.filter(function (r) { return r.at >= before && r.now <= total && !(r.at === before && r.now === total); });
          if (!reached.length) return;
          var best = Math.max.apply(null, reached.map(function (r) { return r.now; })), H = reached.filter(function (r) { return r.now === best; }), place = 1 + rows.filter(function (r) { return r.now > total; }).length;
          var lvl = rows.some(function (r) { return r.now === total; });
          if (place > (XMAS_CAREER_TOP[stat] || XMAS_CAREER_REST)) return;      // v99
          card("cc-xmas-career-" + p.id + "-" + stat, { icon: place === 1 && !lvl ? "🎄 CHRISTMAS CAREER RECORD" : "🎄 CHRISTMAS CAREER LIST",
            text: name + " (" + team + ") — " + total + " " + LIST_WORD[stat] + " on Christmas Day in " + gp + " games: " + (total > best ? "passes " : "ties ") + H.map(function (r) { return r.name; }).join(" and ") + " (" + best + ")" + (place === 1 ? (lvl ? " for the most ever" : ", the most ever") : " for " + (lvl ? "a share of " : "") + ord(place) + " on the Christmas list"),
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[total, "CHRISTMAS " + LIST_WORD[stat].toUpperCase()]]) : "" });
        });
        // 4. a Christmas triple-double
        var tdStats = ["pts", "reb", "ast", "stl", "blk"].filter(function (k) { return (Number(p[k]) || 0) >= 10; });
        if (tdStats.length >= 3) {
          var his = (tdBy[(me && me.n) || name] || 0) + 1, most = Math.max.apply(null, [0].concat(Object.keys(tdBy).filter(function (k) { return k !== ((me && me.n) || name); }).map(function (k) { return tdBy[k]; })));
          // v109 (a composed 12/25, 12/22, DEN @ CHI: Giddey's card and, 40 minutes later, Jokić's both said "the 16th
          // triple-double on Christmas Day"; the user, 8:27 PM: "Go"): the count takes this game's other triple-doubles too,
          // in the order the bridge first saw them (kept across a refresh of NBA Live by the counts on the cards it puts back).
          var tdAll = state.xmasTd || (state.xmasTd = {}), tdGame = tdAll[String(game.id)];
          if (!tdGame) {
            // the first one seen since the page loaded: after a refresh the counts on the kept cards give the order they
            // had. The cards themselves go back later in the same pass (restoreCards), so the kept store is read too.
            tdGame = tdAll[String(game.id)] = [];
            var tdKept = [], tdStore = null;
            try { tdStore = typeof cardStore === "function" ? cardStore() : null; } catch (x) { tdStore = null; }
            ["away", "home"].forEach(function (sd) { (box[sd] || []).forEach(function (q) {
              if (!q || q.id == null) return;
              var kk = XMAS_TD_KEY + q.id, ke = tdStore && tdStore[kk];
              var kc = (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && ALERT_STORIES.get(kk)) || (ke && ke[3] === today && ke[0] && String(ke[0].gameId) === String(game.id) ? ke[0] : null);
              var km = kc && /the (\d+)\w* triple-double/.exec(String(kc.text || ""));
              if (km) tdKept.push([Number(km[1]), String(q.id)]);
            }); });
            tdKept.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (k) { tdGame.push(k[1]); });
          }
          if (tdGame.indexOf(String(p.id)) < 0) tdGame.push(String(p.id));
          var tdAt = tdGame.indexOf(String(p.id));
          card(XMAS_TD_KEY + p.id, { icon: "🎄 CHRISTMAS TRIPLE-DOUBLE",
            text: name + " (" + team + ") — " + tdStats.map(function (k) { return p[k] + " " + upper(k); }).join(", ") + ": the " + ord(tdSoFar + 1 + tdAt) + " triple-double on Christmas Day" + (his > 1 ? ", his " + ord(his) + (his > most ? ", the most by anyone" : his === most ? ", level with the most (" + most + ")" : "") : "") + " (Oscar Robertson has " + Math.max(4, most) + ")",
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf(tdStats.map(function (k) { return [p[k], upper(k)]; })) : "" });
        } else if (typeof dropCard === "function" && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && ALERT_STORIES.get(XMAS_TD_KEY + p.id)) {
          // v112 (the user, 12/23, 3:56 AM: "Do 1, 2, and 3"): a correction took his tenth rebound or assist back, so the
          // card comes down (it said triple-double until he got it again) and he leaves the game's order of triple-doubles
          dropCard(XMAS_TD_KEY + p.id);
          var tdOut = state.xmasTd && state.xmasTd[String(game.id)];
          if (tdOut && !ALERT_STORIES.get(XMAS_TD_KEY + p.id)) state.xmasTd[String(game.id)] = tdOut.filter(function (x) { return x !== String(p.id); });
        }
        // 5. 40 points in his first Christmas game: three before him (p. 4)
        var pts = Number(p.pts) || 0;
        // v110 (the user, 12/23, 2:14 AM: "Do you have most points in a Christmas game debut tracked?"; 2:16 AM: "Put in all
        // the safeguards"): the card says the record and the place among the 40-point debuts, counts a 40-point debut
        // earlier today or beside him in this game, and a watch goes up from XMAS_DEBUT_WATCH points while the game is on.
        // The guide prints only the 40-point debuts, so nothing is said of a debut under 40.
        if (!(prior && prior[0] > 0) && Array.isArray(X.fortyInDebut)) {
          var isDebut = function (q) { var e = q && X.players && X.players[q.id]; return !(e && e.c && e.c[0] > 0); };
          var dRows = X.fortyInDebut.map(function (d) { return [Number(d[1]) || 0, d[0], "in " + d[2]]; });
          others.forEach(function (o) { if ((Number(o.q.pts) || 0) >= 40 && isDebut(o.q)) dRows.push([Number(o.q.pts), o.q.name || o.q.displayName || ("#" + o.q.id), "today"]); });
          ["away", "home"].forEach(function (sd) { (box[sd] || []).forEach(function (q) {
            var qp = q && String(q.id) !== String(p.id) ? Number(q.pts) || 0 : 0;
            if (qp >= 40 && isDebut(q) && (qp > pts || (qp === pts && String(q.id) < String(p.id)))) dRows.push([qp, q.name || q.displayName || ("#" + q.id), "today"]);
          }); });
          dRows.sort(function (x, y) { return y[0] - x[0]; });
          var dKey = "cc-xmas-debut-" + p.id, dTop = dRows.length ? dRows[0][0] : 0, dHeld = dRows.filter(function (r) { return r[0] === dTop; });
          var dWho = function (rows, withPts) { return rows.map(function (r) { return r[1] + (withPts ? " " + r[0] : "") + " " + r[2]; }).join(", "); };
          var dLead = name + " (" + team + ") — " + pts + " points in his first Christmas Day game: ", dStat = typeof fmtAlertStatLine === "function" ? statLineOf([[pts, "POINTS"]]) : "";
          if (pts >= 40 && dRows.length) {
            var dPlace = 1 + dRows.filter(function (r) { return r[0] > pts; }).length, dTie = dRows.some(function (r) { return r[0] === pts; });
            card(dKey, pts > dTop ? { icon: "🎄 CHRISTMAS DEBUT RECORD", text: dLead + "the most in a Christmas debut (was " + dTop + ", " + dWho(dHeld, false) + ")", statLine: dStat }
              : pts === dTop ? { icon: "🎄 TIES CHRISTMAS DEBUT RECORD", text: dLead + "ties the most in a Christmas debut (" + dWho(dHeld, false) + ")", statLine: dStat }
              : { icon: "🎄 40 IN A CHRISTMAS DEBUT", text: dLead + "the " + ord(dRows.length + 1) + " player to score 40 in his Christmas debut, " + (dTie ? "tied for " : "") + "the " + ord(dPlace) + "-most in one (" + dWho(dRows, true) + ")", statLine: dStat });
            if (typeof dropCard === "function") dropCard(dKey + "-watch");
          } else if (live && pts >= XMAS_DEBUT_WATCH && pts < 40 && dRows.length) {
            fire(dKey + "-watch", { gameId: game.id, player: name, playerId: p.id, live: true, status: "at-risk", icon: "👀 CHRISTMAS DEBUT WATCH",
              text: dLead + dRows.length + " players have scored 40 in a Christmas debut (the most: " + dHeld.map(function (r) { return r[1] + ", " + r[0] + " " + r[2]; }).join("; ") + ")",
              statLine: dStat, period: game.period, clock: game.clock,
              sub: "Command Center" });
          } else if (typeof dropCard === "function") dropCard(dKey + "-watch");   // short of 40 at the final, or a correction took him back under the watch
        }
      });
    });
    // 6. a team's line against the Christmas team highs (p. 17): points from the score, the rest from the box
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home, T = teamTot[side];
      T.pts = Number(game[side] && game[side].score) || T.pts || 0;
      Object.keys(XMAS_TEAM_WORD).forEach(function (k) {
        var L = X.teamGame && X.teamGame[XMAS_KEY[k]];
        if (!L || !L.length) return;
        // v109: the list as it stands today: the printed rows, then the totals of today's games that tipped before this one
        var rowsT = L.map(function (r) { return [r[0], r[1] + " " + r[2] + " " + r[3] + ", " + r[4] + (r[5] ? " (" + r[5] + ")" : "")]; });
        teamEarlier.forEach(function (e) { var tv = Number(e.tot[k]) || 0; if (tv > 0) rowsT.push([tv, e.team + (e.home ? " vs " : " at ") + e.opp + ", " + year + " (today)"]); });
        var top = Math.max.apply(null, rowsT.map(function (r) { return r[0]; })), v = T[k] || 0, word = XMAS_TEAM_WORD[k], held = rowsT.filter(function (r) { return r[0] === top; }).map(function (r) { return r[1]; }).join("; ");
        // … and the other team in this game: ahead of this one and of the list, it is the mark to chase
        var oSide = side === "away" ? "home" : "away", oTeam = side === "away" ? sides.home : sides.away;
        var ov = k === "pts" ? (Number(game[oSide] && game[oSide].score) || teamTot[oSide].pts || 0) : (teamTot[oSide][k] || 0);
        if (ov > v && ov > top) { top = ov; held = oTeam + (side === "away" ? " vs " : " at ") + team + ", " + year + " (today)"; }
        var key = "cc-xmas-teamgame-" + game.id + "-" + team + "-" + k;
        if (v < top && typeof dropCard === "function") dropCard(key);   // a record card whose number another team has passed
        if (v >= top) {
          if (typeof dropCard === "function") dropCard(key + "-near");
          fire(key, { type: "milestone", icon: v > top ? "🎄 CHRISTMAS TEAM RECORD" : "🎄 TIES CHRISTMAS TEAM RECORD", live: live, gameId: game.id, gameTag: tag, gameScore: scr,
            text: team + " — " + v + " " + word + ": " + (v > top ? "the most by a team in a Christmas Day game (was " + top + ", " + held + ")" : "ties the most by a team in a Christmas Day game (" + held + ")"),
            sub: "Command Center" });
        } else if (live && v >= top - XMAS_TEAM_GAP[k]) {
          var nc = { type: "milestone", icon: "👀 CHRISTMAS TEAM RECORD WATCH", live: true, gameId: game.id, gameTag: tag, gameScore: scr,
            text: team + " — " + v + " " + word + ", chasing the Christmas Day record for a team (" + top + ", " + held + ")", sub: "Command Center" };
          if (TM_CHASE[k]) nc.chase = { stat: TM_CHASE[k], need: top - v, team: team };   // v93's team field: NBA Live holds it on top while close
          fire(key + "-near", nc);
        }
      });
    });
  }

  // ---- v18: still at zero late (tonight.json `zeros`: players who have never finished a game without a point, a
  // rebound or an assist, where that stat is theirs). The user, 11/16, on Trae Young's first scoreless game in 512:
  // "this is something worth incorporating". A card from the start of the 4th quarter once he has played ZERO_MIN
  // minutes; it goes when he gets one, and says so at the final if he never did.
  var ZERO_MIN = 15;
  var ZERO_SAY = { pts: ["points", "SCORELESS", "been held scoreless"], reb: ["rebounds", "NO REBOUNDS", "finished without a rebound"], ast: ["assists", "NO ASSISTS", "finished without an assist"] };
  function zeroChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var T = state.tonight, Z = T && T.zeros;
    if (!Z) return;
    var per = Number(game.period) || 0, live = game.status === "live", fin = game.status === "final";
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      (box[side] || []).forEach(function (p) {
        var W = p && Z[p.id];
        if (!W) return;
        (W.stats || []).forEach(function (k) {
          var key = "cc-zero-" + game.id + "-" + p.id + "-" + k, v = Number(p[LIST_FIELD[k]]) || 0, say = ZERO_SAY[k];
          if (!say) return;
          if (v > 0) { if (state.keys[key]) dropCard(key); return; }
          if (!((live && per >= 4) || fin) || (p.min || 0) < ZERO_MIN) return;
          var span = W.full ? "in " + Number(W.games).toLocaleString() + " career games" : "in " + Number(W.games).toLocaleString() + " games since 2016-17";
          var shot = k === "pts" ? " (" + (p.fgm || 0) + "-" + (p.fga || 0) + " FG)" : "";
          fire(key, {
            type: "milestone", icon: fin ? "😶 FIRST " + (k === "pts" ? "SCORELESS GAME" : "GAME WITH " + say[1]) : "😶 " + (k === "pts" ? "STILL SCORELESS" : say[1] + " YET"),
            text: (p.name || ("#" + p.id)) + " (" + team + ") — " + (fin ? "0 " + say[0] + shot + " in " + Math.round(p.min || 0) + " minutes: the first time he has " + say[2] + " " + span
              : "0 " + say[0] + shot + " through " + Math.round(p.min || 0) + " minutes · he has never " + say[2] + " " + span),
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[0, say[0].toUpperCase()], [Math.round(p.min || 0), "MIN"]]) : "",
            sub: "Command Center" + (W.full ? "" : " · game by game from 2016-17"),
            live: live, gameId: game.id, gameTag: tag, gameScore: scr,
          });
        });
      });
    });
  }

  // ---- v17: the most points by a player in tonight's building (tonight.json `arenas`, home team's code) ----
  // A list the user sent (11/16/26), checked where our own results reach, with this season's games on top. Either
  // team's player counts. A row we could not check says so on the card. Only when the game is on tonight's list
  // (so a neutral-site game, which is left out of `arenas`, never gets one).
  var ARENA_GAP = 8;
  function arenaChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var T = state.tonight, A = T && T.arenas && T.arenas[sides.home];
    if (!A || !A.pts || !T.games.some(function (x) { return x.away === sides.away && x.home === sides.home; })) return;
    ["away", "home"].forEach(function (side) {
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        var v = Number(p.pts != null ? p.pts : p.points) || 0, made = v >= A.pts;
        if (!made && (game.status !== "live" || v < A.pts - ARENA_GAP)) return;
        var name = p.name || p.displayName || p.shortName || ("#" + p.id), team = side === "away" ? sides.away : sides.home;
        var unsure = A.check === "unconfirmed" || A.check === "quiz" ? " · this record is from a quiz list, not checked against a league source" : "";
        fire("cc-arena-" + game.id + "-" + p.id + (made ? (v > A.pts ? "-broke" : "-tied") : "-near"), {
          type: "milestone", icon: made ? (v > A.pts ? "🏟️ ARENA RECORD" : "🏟️ TIES ARENA RECORD") : "👀 ARENA RECORD WATCH", chase: made ? undefined : chaseOf("pts", A.pts - v, p),
          text: name + " (" + team + ") — " + v + " points" + (made ? (v > A.pts ? ": the most ever at " : ": ties the most ever at ") : ", chasing the most ever at ") + A.arena + " (" + A.pts + ", " + A.who + ")",
          statLine: typeof fmtAlertStatLine === "function" ? statLineOf(made ? [[v, "POINTS"]] : [[v, "POINTS"], [A.pts, "ARENA RECORD"]]) : "",
          sub: "Command Center" + unsure,
          live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
        });
      });
    });
  }

  // ---- v49 (the user, 12/2, of Jared McCain a block from his most in a season, in 21 games against 67): a rotation
  // player passes his best season's total in a counting stat tonight (tonight.json `seasonBest`: the build's list of who is
  // within one game of it, in far fewer games than that season took). One card a player and stat, when he passes it. ----
  function seasonBestChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var S = state.tonight && state.tonight.seasonBest;
    if (!S || !S.length || (state.data && state.tonight.today !== state.data.today)) return;
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        S.forEach(function (r) {
          if (String(r.id) !== String(p.id) || r.team !== team) return;
          var v = Number(p[FIELD[r.stat]]) || 0;
          if (v < r.need) return;
          var name = p.name || p.displayName || r.name, total = r.now + v, g = r.games + 1;
          fire("cc-sbest-" + game.id + "-" + p.id + "-" + r.stat, {
            type: "milestone", icon: "📈 SEASON BEST",
            text: name + " (" + team + ") — " + total + " " + r.label + " this season, already his most in any season (" + r.best.total + " in " + r.best.g + " games, " + r.best.season + "), in his " + g + (g % 100 >= 11 && g % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][g % 10] || "th") + " game",
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, String(r.label).toUpperCase() + " TONIGHT"]]) : "",
            sub: "Command Center",
            live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
          });
        });
      });
    });
  }

  // ---- v50 (the user, 12/2, asked whether made-shot runs should be cards: "maybe if it's significant based on previous
  // data"). Two lists from the build, each already cut to what is significant:
  //   madeRuns: straight games with 10+ (12+, 15+) made field goals or free throws; the card when tonight's box score
  //     reaches the number, with the run's place among every season's since 1973-74 (the build's sentence).
  //   makeRuns: consecutive makes across games (this season's play-by-play). His run coming in plus tonight's makes while
  //     he hasn't missed; a card when it comes within MAKE_NEAR of this season's longest, ties it, and passes it (v78; it
  //     was when the run reached the season's three longest, however far behind the longest). ----
  var MAKE_WORD = { fg: "field goals", fg3: "threes", ft: "free throws" }, MAKE_FIELDS = { fg: ["fgm", "fga"], fg3: ["tpm", "tpa"], ft: ["ftm", "fta"] };
  // v78 (the user, 12/8, of Nickeil Alexander-Walker's 36 free throws in a row, up all night as one of the season's three
  // longest with Stephen Curry's 51 well ahead: "if the first two are 60 and 55, then 36 isn't really notable other than it
  // is the 3rd longest"). The card comes 5 free throws, or 2 field goals or threes, short of the longest run by anyone else
  // (src/gameflow/makeruns.js NEAR, which also sets the build's `bar` from 0.296.0); a `bar` from an older build is raised
  // to it.
  var MAKE_NEAR = { fg: 2, fg3: 2, ft: 5 };
  // v77: which of a player's plays are an attempt of this kind, and whether it went in (ESPN's play text, as NBA Live passes it)
  var MAKE_PLAY = { ft: function (t) { return /free throw/i.test(t); }, fg3: function (t) { return !/free throw/i.test(t) && /three point|3-pt|three-point/i.test(t); },
    fg: function (t) { return !/free throw/i.test(t); } };
  function makesBeforeMiss(game, p, kind, made, att) {
    var mine = (game.plays || []).filter(function (x) { return x && String(x.playerId) === String(p.id); }).map(function (x) { return String(x.text || x.desc || ""); })
      .filter(function (t) { return /\b(makes|misses)\b/i.test(t) && MAKE_PLAY[kind](t); });
    var ins = mine.filter(function (t) { return /\bmakes\b/i.test(t); }).length;
    if (ins !== made || mine.length !== att) return null;          // the plays don't add up to the box score: no exact count
    var k = 0;
    for (var i = 0; i < mine.length && /\bmakes\b/i.test(mine[i]); i++) k++;
    return k;
  }
  function makeRunEnded(game, p, name, team, r, made, att, tag, scr) {
    var base = "cc-makes-" + game.id + "-" + p.id + "-" + r.kind + "-", up = ["longest", "tied", "near"].filter(function (t) { return state.keys[base + t]; });
    if (!up.length) return;                                        // no card went up for this run tonight: nothing to correct
    var k = makesBeforeMiss(game, p, r.kind, made, att), shown = state.makeShown && state.makeShown[base];
    var n = k != null ? r.n + k : shown || r.n, ends = (k != null ? "" : "at least ") + n;
    fire(base + up[0], {
      type: "streak", icon: "🧊 RUN ENDS AT " + n + (k != null ? "" : "+"),
      text: name + " (" + team + ") — his run of " + ends + " straight " + MAKE_WORD[r.kind] + " ended tonight (" + made + "-for-" + att + "; " + r.n + " coming in). This season's longest: " + r.top.n + ", " + r.top.name,
      statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[made + "-" + att, r.kind === "fg" ? "FG" : r.kind === "fg3" ? "3PT" : "FT"]]) : "",
      sub: "Command Center", live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
    });
    up.slice(1).forEach(function (t) { dropCard(base + t); });   // one card for the run: the others it went through go
  }
  function madeShotChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var T = state.tonight;
    if (!T || (state.data && T.today !== state.data.today)) return;
    var A = T.madeRuns || [], B = T.makeRuns || [];
    if (!A.length && !B.length) return;
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        var name = p.name || p.displayName || ("#" + p.id);
        A.forEach(function (r) {
          if (String(r.id) !== String(p.id) || r.team !== team) return;
          var v = Number(p[FIELD[r.stat]]) || 0;
          if (v < r.min) return;
          fire("cc-maderun-" + game.id + "-" + p.id + "-" + r.stat, {
            type: "streak", icon: "🔥 " + r.n + " STRAIGHT GAMES", text: name + " (" + team + ") — " + r.text,
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, r.stat === "fgm" ? "FG MADE" : r.stat === "ftm" ? "FT MADE" : "OFF REB"]]) : "",
            sub: "Command Center · since 1973-74", live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
          });
        });
        B.forEach(function (r) {
          if (String(r.id) !== String(p.id) || r.team !== team) return;
          var f = MAKE_FIELDS[r.kind], made = Number(p[f[0]]) || 0, att = Number(p[f[1]]) || 0;
          // v77 (the user, 12/8, of "36 STRAIGHT MAKES … 4-for-4 tonight" still up with Nickeil Alexander-Walker 6-for-7 at the
          // line: "it looks like he missed a free throw tonight yet the alert is stuck on 4-4"): a miss tonight ends the run,
          // and a card already up for it now says so, at the count the plays show (his makes before his first miss tonight),
          // or "at least" the count the card last showed when the plays don't add up to the box score. Before v77 the miss
          // only stopped the card from updating.
          if (made !== att) { makeRunEnded(game, p, name, team, r, made, att, tag, scr); return; }
          if (!made) return;
          var n = r.n + made;
          if (n < Math.max(Number(r.bar) || 0, r.top.n - (MAKE_NEAR[r.kind] || 0))) return;
          (state.makeShown = state.makeShown || {})["cc-makes-" + game.id + "-" + p.id + "-" + r.kind + "-"] = n;   // v77: the count last shown, should a miss end it
          var tier = n > r.top.n ? "longest" : n === r.top.n ? "tied" : "near";
          fire("cc-makes-" + game.id + "-" + p.id + "-" + r.kind + "-" + tier, {
            type: "streak", icon: "🎯 " + n + " STRAIGHT MAKES",
            text: name + " (" + team + ") — has made his last " + n + " " + MAKE_WORD[r.kind] + (r.n ? " (" + r.n + " coming in, " + made + "-for-" + att + " tonight)" : "") + ": "
              + (tier === "longest" ? "the longest run in the NBA this season (was " + r.top.n + ", " + r.top.name + ")" : tier === "tied" ? "ties the longest run in the NBA this season (" + r.top.name + ")" : "chasing the longest run in the NBA this season (" + r.top.n + ", " + r.top.name + ")"),   /* v107: was "N more ties the longest run…", a countdown (the user's rule, 12/21: no "N to go" on any card, in any wording) */
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[made + "-" + att, r.kind === "fg" ? "FG" : r.kind === "fg3" ? "3PT" : "FT"]]) : "",
            sub: "Command Center", live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
          });
          // v78: one card a run: once it ties or passes the longest, the card it moved on from comes down
          var tiers = ["near", "tied", "longest"], base = "cc-makes-" + game.id + "-" + p.id + "-" + r.kind + "-";
          if (state.keys[base + tier]) tiers.slice(0, tiers.indexOf(tier)).forEach(function (t) { if (state.keys[base + t]) dropCard(base + t); });
        });
      });
    });
  }

  // ---- v54: a player's own back-to-back (tonight.json `ownRuns`; src/anticipate/ownrun.js ownRunWatch) ----
  // The user, 12/3, of "Jalen Brunson last two games: 18 FGA, 0 FTA; 30 FGA, 0 FTA. His first time having 0 free throw
  // attempts in consecutive games since March 2022", asked whether it should be a card: "not sure. only if its rare";
  // shown the bar that fired 7 times in 37 mornings: "Go on the rare live cards". The build lists the well-known players
  // whose last game had the chance and the zero (10 shots and no free throw attempt, 4 threes tried and none made, 20
  // minutes and no assist, no rebound, or single-digit points), who do it in a tenth of their chances or fewer, and for
  // whom one more would be the first such run of their career or in three years. A zero can be undone, so the card is
  // "as it stands" inside the last five minutes of the 4th (any time in overtime), goes if it is undone, and stays at
  // the final. One card a player. The front says the run and the time before; the count is in the small print.
  var OWN_LABEL = { fga: "FGA", fta: "FTA", tpa: "3PA", tpm: "3PM", min: "MIN", ast: "AST", reb: "REB", pts: "PTS" };
  function ownRunChecks(game, sides, box, tag, scr) {
    var T = state.tonight, A = T && T.ownRuns;
    if (!A || !A.length || (state.data && T.today !== state.data.today)) return;
    if (game.status !== "live" && game.status !== "final") return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || uncounted(game, sides)) return;                // his career is regular-season games
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var closing = fin || (live && (per >= 5 || (per === 4 && left != null && left <= 300)));
    var clock = String(game.clock || "").trim(), when = per >= 5 ? (per === 5 ? "overtime" : (per - 4) + " overtimes in") : "the 4th";
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      (box[side] || []).forEach(function (p) {
        if (!p || p.id == null) return;
        var mine = A.filter(function (r) { return String(r.id) === String(p.id) && r.team === team && r.chance && r.zero; });
        if (!mine.length) return;
        var key = "cc-ownrun-" + game.id + "-" + p.id, v = function (f) { return Number(p[f]) || 0; };
        var hits = closing ? mine.filter(function (r) { return v(r.chance[0]) >= r.chance[1] && v(r.zero[0]) <= r.zero[1]; }) : [];
        if (!hits.length) { if (state.keys[key]) dropCard(key); return; }
        var r = hits[0], span = function (o) { return o.n === 2 ? "back-to-back games" : o.n + " straight games"; };
        var detail = r.sum ? (Number(r.sum[1]) + v(r.sum[0])) + (r.sum[0] === "fga" ? " shots" : r.sum[0] === "tpa" ? " threes tried" : " minutes") + " over the " + (r.n === 2 ? "two" : r.n) + " games"
          : (r.pts || []).concat([v("pts")]).join(" and ") + " points";
        var also = hits.slice(1).map(function (o) { return span(o) + " " + o.say + ", " + o.when; });
        fire(key, { type: "streak", icon: "🔁 " + (r.n === 2 ? "BACK-TO-BACK" : r.n + " STRAIGHT GAMES") + (live ? " · AS IT STANDS" : ""),
          text: (p.name || ("#" + p.id)) + " (" + team + ") — " + span(r) + " " + r.say + ": " + r.when + (live && clock ? ", " + clock + " left in " + when : ""),
          statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v(r.zero[0]), OWN_LABEL[r.zero[0]] || r.zero[0]], [Math.round(v(r.chance[0])), OWN_LABEL[r.chance[0]] || r.chance[0]]]) : "",
          sub: "Command Center · " + detail + (also.length ? " · Also: " + also.join("; ") : "") + (live ? " · stands only if the game ends here" : ""),
          live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      });
    });
  }

  // ---- v54: NBA Live's own "only player(s) ever" lines, corrected from the box scores (combobook.json) ----
  // The user, 12/2, of "🏛️ HISTORIC LINE … previously only Amar'e Stoudemire (2008)" beside a search showing four others:
  // "why was amare noted as only"; 12/3: "Makes sense to correct Wikipedia if we have more accurate data". NBA Live's
  // list of these lines is Wikipedia's, and 41 of its 121 have someone else in the box scores since 1973-74. The build
  // names them (src/records/combobook.js); this adds them to each line's holders before NBA Live's own check runs, so
  // its card names them and says "does it again" of a player who has. Nothing is taken away, a name already there is not
  // added twice, and a line this file doesn't know is left as it is. NBA Live rebuilds its list now and then: this runs
  // every cycle and changes nothing once the names are in.
  var COMBO_KEYS = ["pts", "reb", "ast", "stl", "blk", "tpm"];
  function comboSig(req) { return COMBO_KEYS.filter(function (k) { return req[k] != null; }).map(function (k) { return k + req[k]; }).join("-"); }
  function comboPlain(s) { var t = String(s || ""); try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* an old browser: as it is */ } return t.toLowerCase(); }
  function applyComboBook() {
    var B = state.combos, n = 0;
    if (!B || !B.lines || typeof NBA_COMBO_RECORDS === "undefined" || !NBA_COMBO_RECORDS) return 0;
    Object.keys(NBA_COMBO_RECORDS).forEach(function (id) {
      var e = NBA_COMBO_RECORDS[id];
      if (!e || !e.req || typeof e.req !== "object" || Object.keys(e.req).some(function (k) { return COMBO_KEYS.indexOf(k) < 0; })) return;
      var c = B.lines[comboSig(e.req)];
      if (!c || !Array.isArray(c.also)) return;
      [e, e._bookPrev].forEach(function (x) {
        if (!x || typeof x.holder !== "string" || !x.holder) return;
        var have = comboPlain(x.holder);
        var add = c.also.filter(function (a) { return a && a[0] && have.indexOf(comboPlain(a[0])) < 0; }).map(function (a) { return a[0] + " (" + a[1] + ")"; });
        var more = c.more > 0 && have.indexOf("more since") < 0 ? [c.more + " more since " + (B.from || "1973-74")] : [];
        if (add.length || more.length) { x.holder = x.holder + " / " + add.concat(more).join(" / "); n++; }
      });
    });
    if (n) state.comboFixed = (state.comboFixed || 0) + n;
    return n;
  }

  // ---- v21: "the first since…" (tonight.json `lasttime`, by team) ----
  // Three guides print "the last time" a player of theirs, or one against them, reached a number (Boston, Washington,
  // Golden State), and a few more print every triple-double. The build counts those forward and sends the ones not
  // done in three years or more, with the sentence already written. A player who gets there tonight gets one card
  // per stat, for the highest bar he has cleared.
  function lastTimeChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var L = state.tonight && state.tonight.lasttime;
    if (!L) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post) return;
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home, other = side === "away" ? sides.home : sides.away;
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        var name = p.name || p.displayName || p.shortName || ("#" + p.id);
        [[L[team], "team", team], [L[other], "opp", other]].forEach(function (x) {
          var best = {};
          (x[0] || []).forEach(function (f) {
            if (f.by !== x[1] || !LIST_FIELD[f.stat]) return;
            var v = Number(p[LIST_FIELD[f.stat]]) || 0;
            if (v >= f.n && (!best[f.stat] || f.n > best[f.stat].f.n)) best[f.stat] = { f: f, v: v };
          });
          Object.keys(best).forEach(function (stat) {
            var f = best[stat].f, v = best[stat].v;
            fire("cc-last-" + game.id + "-" + p.id + "-" + x[2] + "-" + stat, {
              type: "milestone", icon: "🕰️ FIRST SINCE " + String(f.date).slice(0, 4),
              text: name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ": " + f.phrase,
              statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[v, LIST_WORD[stat].toUpperCase()]]) : "",
              sub: "Command Center",
              live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
            });
          });
        });
      });
    });
  }

  // ---- v4: each franchise's single-game records (the 29 team media guides; records.json franchiseGame) ----
  var FG_GAP = { pts: 8, reb: 5, ast: 4, stl: 2, blk: 2, fg3m: 2 }; // "nearing the team record" window, live only
  function franchiseGameChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var R = state.records;
    var F = R && R.franchiseGame;
    if (!F || !F.teams) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post) return; // the guides' records here are regular season
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      var T = F.teams[team];
      if (!T) return;
      (box[side] || []).forEach(function (p) {
        if (!p || (p.min || 0) < 1) return;
        Object.keys(FG_GAP).forEach(function (stat) {
          var rec = T[stat];
          if (!rec || !rec.value) return;
          var v = Number(p[LIST_FIELD[stat]]) || 0;
          var made = v >= rec.value;
          if (!made && (game.status !== "live" || v < rec.value - FG_GAP[stat] || v < 0.75 * rec.value)) return;
          var name = p.name || p.displayName || p.shortName || ("#" + p.id);
          var holder = (rec.holders || [])[0] || "";
          var whose = T.name + (T.era ? " (" + T.era + ")" : "") + " record";
          var text = made
            ? name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ": " + (v > rec.value ? "breaks the " + whose + " (" + rec.value + ", " + holder + ")" : "ties the " + whose + " (" + rec.value + ", " + holder + (rec.holders.length > 1 ? " and " + (rec.holders.length - 1) + " more" : "") + ")")
            : name + " (" + team + ") — " + v + " " + LIST_WORD[stat] + ", chasing the " + whose + " (" + rec.value + ", " + holder + ")";
          fire("cc-fg-" + p.id + "-" + stat + (made ? (v > rec.value ? "-broke" : "-tied") : "-near"), {
            type: "milestone", icon: made ? (v > rec.value ? "🏛️ TEAM RECORD" : "🏛️ TIES TEAM RECORD") : "👀 TEAM RECORD WATCH", chase: made ? undefined : chaseOf(stat, rec.value - v, p),
            text: text,
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf(made ? [[v, LIST_WORD[stat].toUpperCase()]] : [[v, LIST_WORD[stat].toUpperCase()], [rec.value, "TEAM RECORD"]]) : "",
            sub: "Command Center · through 2025-26",
            live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
          });
        });
      });
    });
  }

  // ---- v24: each team's single-game TEAM marks (the team media guides; teammarks.json) ----
  // What a card needs: "most" — the total ties or passes the mark (live or final), or is within TM_NEAR of the team's own
  // mark while the game is live. "Fewest" — only once it can no longer change much: at the final, or for the team's own
  // mark inside the last two minutes of the 4th quarter or an overtime. A tie of a "fewest" at zero, or in a stat where
  // ties are common (TM_TIE_FEWEST leaves those out), is not a card: the same rules as the morning lines.
  var TM_STATS = ["pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];
  var TM_FIELD = { fgm: "fgm", fga: "fga", fg3m: "tpm", fg3a: "tpa", ftm: "ftm", fta: "fta", reb: "reb", oreb: "oreb", dreb: "dreb", ast: "ast", stl: "stl", blk: "blk", pf: "pf" };
  var TM_WORD = { pts: "points", fgm: "field goals", fga: "field goal attempts", fg3m: "threes", fg3a: "three-point attempts", ftm: "free throws", fta: "free throw attempts", reb: "rebounds",
    oreb: "offensive rebounds", dreb: "defensive rebounds", ast: "assists", stl: "steals", blk: "blocks", tov: "turnovers", pf: "fouls" };
  var TM_NEAR = { pts: 8, fgm: 4, fga: 5, fg3m: 2, fg3a: 4, ftm: 4, fta: 4, reb: 5, oreb: 3, dreb: 4, ast: 4, stl: 2, blk: 2, tov: 2, pf: 3 };
  var TM_TIE_FEWEST = { pts: 1, fgm: 1, fga: 1, reb: 1, ast: 1, tov: 1, ftm: 1, fta: 1, pf: 1 };
  var TM_LIVE_OWN = { pts: "pts", reb: "reb", ast: "ast", stl: "stl", blk: "blk", fg3m: "tpm", fgm: "fgm", ftm: "ftm", fta: "fta", fg3a: "tpa", oreb: "oreb", dreb: "dreb", tov: "tov" };   // NBA Live's NBA_TEAM_RECORDS
  // v93 (the user's go through NBA Live's note of 12/18, 11:53 PM: "team record cards are yours"; and his, 9:51 PM, of the
  // Celtics' threes: "i also had to scroll along way down to see the celtics could break a single game record"): the NBA
  // record for a team in a game is this bridge's to tell, watch, tie and break. A card that covers it carries nba: true and
  // NBA Live keeps its own card for that team and stat off the panel (stats in TM_LIVE_OWN, "most" only). TM_NBA_NEAR is
  // how far under the NBA record the watch opens (NBA Live's own windows, from its note). A watch carries
  // chase: { stat, need, team } (need: what is left to tie the nearest mark) for the stats NBA Live can hold on top.
  var TM_NBA_NEAR = { pts: 8, reb: 5, ast: 5, stl: 4, blk: 3, fg3m: 4, fg3a: 6, fgm: 5, ftm: 4, fta: 4, oreb: 3, dreb: 4, tov: 3 };
  var TM_CHASE = { pts: "pts", reb: "reb", ast: "ast", fg3m: "3pm", stl: "stl", blk: "blk" };
  var TM_LATE = 120;   // seconds left in the 4th quarter or an overtime for a "fewest" watch
  function teamTotal(game, side, stat, low) {
    if (stat === "pts") { var sc = Number(game[side] && game[side].score); return isFinite(sc) ? sc : null; }
    if (low && game.boxscore && game.boxscore.gaps && game.boxscore.gaps[side]) return null;   // v108: a list with an empty slot is not a whole box score
    var ps = ((game.boxscore || {})[side] || []).filter(function (p) { return p && (p.min || 0) > 0; });
    if (ps.length < 5) return null;                                   // not a box score yet
    var sum = function (f) { return ps.reduce(function (s, p) { return s + (Number(p[f]) || 0); }, 0); };
    if (stat === "tov") {
      // players' turnovers for a "most" (a guide may leave team turnovers out); the official total, team turnovers
      // included, for a "fewest". Either way the card errs toward not firing.
      var own = ps.reduce(function (s, p) { return s + (Number(p.to != null ? p.to : p.tov) || 0); }, 0), off = own;
      try { if (low && typeof teamOfficialTotal === "function") off = Math.max(own, Number(teamOfficialTotal(game, side, "tov")) || 0); } catch (e) { off = own; }
      return low ? off : own;
    }
    return sum(TM_FIELD[stat]);
  }
  function secsLeftNow(game) {
    var c = String(game.clock || "").trim(), m = /^(\d+):(\d+)/.exec(c);
    return m ? Number(m[1]) * 60 + Number(m[2]) : (c === "" ? null : Math.round(parseFloat(c) || 0));
  }
  // v62: is he listed Out on tonight's injury report (by team and name, accents and suffixes ignored)?
  function nameKey(n) {
    return String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.'\u2019]/g, "").replace(/-/g, " ")
      .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, " ").replace(/\s+/g, " ").trim();
  }
  function listedOut(team, name) {
    var I = state.inj;
    if (!I || !I.players || (state.data && I.date && I.date !== state.data.today)) return false;
    var k = nameKey(name);
    return I.players.some(function (r) { return r && r.status === "Out" && r.team === team && nameKey(r.name) === k; });
  }
  // v127 (the user, 1/1/27, of "Julian Champagnie (SAS) — his run of 221 straight games played ends" sent at the final of a
  // game he had been listed out of since 1 PM: "if he was on the injury report as out, why is this coming after the end of the
  // game. there was no way for him to play if he is inactive"; shown the plan: "go"). A games-played run whose man is listed
  // Out gets its STREAK ENDS card as soon as that is known, before the game (playRunsPre) or on any later read (playRun),
  // on the card's usual key, so nothing more is sent at the final. If he comes off the report, or plays, the card comes down.
  // A man who is not on the report and does not play still gets the card at the final, as before.
  // v128 (the user, 1/2/27: "No need to create the alert after the first game has begun that day"): the card is made before the
  // night's first tip only; on a later read playRun keeps one that is up and makes none.
  function playRunOutCard(s, team, game, tag, scr) {
    var pl = 1 + (Array.isArray(s.list) ? s.list : []).filter(function (x) { return x.n > s.n; }).length;
    return { type: "streak", icon: "🧊 STREAK ENDS", text: s.name + " (" + team + ") — out tonight: his run of " + Number(s.n).toLocaleString() + " straight games played ends"
      + (pl <= 3 ? " (" + (pl === 1 ? "the longest" : "the " + (pl === 2 ? "2nd" : "3rd") + "-longest") + " active run in the NBA)" : ""),
      sub: "Command Center", live: false, gameId: game.id, gameTag: tag, gameScore: scr };
  }
  function playRunsPre(game, sides, tag) {
    var D = state.feat;
    if (!D || uncounted(game, sides)) return;
    (D.streaks || []).forEach(function (s) {
      if ((s.team !== sides.away && s.team !== sides.home) || !s.tests || s.tests.length !== 1 || s.tests[0] !== "play") return;
      var k = "cc-streak-gp-" + s.id + "-" + game.id;
      if (listedOut(s.team, s.name)) fire(k, playRunOutCard(s, s.team, game, tag, "Pre-game"));
      else if (state.keys[k]) dropCard(k);
    });
  }
  function teamMarkChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var M = state.teamMarks;
    if (!M || !M.teams || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post) return;                                                 // the guides' marks here are regular season
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var late = live && per >= 4 && left != null && left <= TM_LATE;
    var mdy = function (d) { return d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + "/" + d.slice(2, 4) : ""; };
    var held = function (m) { return (m.d ? mdy(m.d) : "") + (m.o ? (m.d ? " " : "") + m.o : "") + (m.n > 1 ? " and " + (m.n - 1) + " more" : ""); };
    var backs = function (T, m) { return [T.scope || "", m.ok ? "" : "guide only: not checked against a box score"].filter(Boolean).join(" · "); };   // v121: the limit and the caveat only
    var find = function (T, s, k, st) { return T ? (T.m || []).filter(function (m) { return m.s === s && m.k === k && m.st === st; })[0] : null; };
    ["away", "home"].forEach(function (side) {
      var other = side === "away" ? "home" : "away", team = sides[side], opp = sides[other], T = M.teams[team], O = M.teams[opp];
      var fga = teamTotal(game, side, "fga", false);
      ["most", "fewest"].forEach(function (k) {
        var low = k === "fewest";
        TM_STATS.forEach(function (st) {
          var base = "cc-tm-" + game.id + "-" + team + "-" + k + "-" + st, keys = ["-nba", "-broke", "-tied", "-near", "-watch"].map(function (x) { return base + x; });
          var only = function (key, card) { keys.forEach(function (x) { if (x !== key && state.keys[x]) dropCard(x); }); if (key) fire(key, card); };
          var v = teamTotal(game, side, st, low);
          if (v == null || (st !== "pts" && low && !(fga >= 40))) { if (state.keys[base + "-opp"]) dropCard(base + "-opp"); return only(null); }   // a "fewest" needs a whole box score
          var F = find(T, "team", k, st), P = find(O, "opp", k, st), L = (M.league || {})[k + "|" + st];
          var reach = function (m) { return !!m && (low ? v <= m.v : v >= m.v) && !(low && v === m.v && (v === 0 || !TM_TIE_FEWEST[st])); };
          var settled = !low || fin;                                                      // a "most" stands once reached; a "fewest" only at the final
          var word = v === 1 ? TM_WORD[st].replace(/s$/, "") : TM_WORD[st], sup = low ? "fewest" : "most";
          var stat = typeof fmtAlertStatLine === "function" ? statLineOf([[v, TM_WORD[st].toUpperCase()]]) : "";
          var card = function (icon, text, sub) { return { type: "milestone", icon: icon, text: text, statLine: stat, sub: "Command Center" + (sub ? " · " + sub : ""), live: live, gameId: game.id, gameTag: tag, gameScore: scr }; };
          var nba = L && !L.many && settled && reach(L) && !(low && v === 0);
          // v93: the NBA record's own card (NBA Live's stands down for nba: true), and a team chase to hold a watch on top
          var own = !low && !!TM_LIVE_OWN[st], nbaNear = own && !!L && !L.many && live && v < L.v && v >= L.v - TM_NBA_NEAR[st];
          // v94 (NBA Live's note of 12/19, pasted by the user: "keep your card at the final as an ended card ... when your
          // watch comes down at the final, NBA Live's own watch takes its place"): a team that finishes inside the NBA
          // record's window keeps its card at the final, in the final's words, with nba: true and no chase; NBA Live ends it.
          var nbaEnd = own && !!L && !L.many && fin && v < L.v && v >= L.v - TM_NBA_NEAR[st], nbaIn = nbaNear || nbaEnd;
          var mine = function (c, mark) {
            if (own) c.nba = true;
            if (mark != null && mark > v && TM_CHASE[st]) c.chase = { stat: TM_CHASE[st], need: mark - v, team: team };
            return c;
          };
          // the most or fewest by an opponent, in the other team's guide: a card of its own, beside this team's (v24: it
          // used to wait behind "close to its own record", which hid a mark already made)
          // v106 (the 12/21 audit, finding 12: Washington's 20 blocks at Indiana, 12/10, on two cards: "ties the Wizards record
          // for the most in a game (20, 2/26/87 vs. Indiana)" and "ties the most by an opponent against the Pacers (20, 2/26/87
          // at Washington)"): when the team's own mark and the opponent's mark are one game, the same number on the same day
          // in both guides, it is one fact; the team's card says it and the opponent's card stands down.
          var oneGame = !!F && !!P && F.v === P.v && !!F.d && F.d === P.d && settled && reach(F) && reach(P) && !nba;
          var oppToo = oneGame ? "; also the " + sup + " by an opponent against the " + O.name : "";
          if (P && settled && reach(P) && !nba && !oneGame)
            fire(base + "-opp", card(v === P.v ? "🏛️ TIES OPPONENT MARK" : "🏛️ OPPONENT RECORD",
              team + " — " + v + " " + word + ": " + (v === P.v ? "ties the " : "the ") + sup + " by an opponent against the " + O.name + " (" + (v === P.v ? "" : "was ") + P.v + ", " + held(P) + ")", backs(O, P)));
          else if (state.keys[base + "-opp"]) dropCard(base + "-opp");
          var also = F && reach(F) ? "; also the " + T.name + " record (" + (v === F.v ? "ties " : "was ") + F.v + ", " + held(F) + ")" : "";
          if (nba)
            return only(base + "-nba", (own ? mine : function (c) { return c; })(card(v === L.v ? "🏆 TIES NBA RECORD" : "🏆 NBA RECORD",
              team + " — " + v + " " + word + ": " + (v === L.v ? "ties the NBA record for the " : "an NBA record, the ") + sup + " by a team in a game (" + (v === L.v ? "" : "was ") + L.v + ", " + L.holder + ")" + also,
              (F ? backs(T, F) : ""))));
          if (F && settled && reach(F)) {
            var broke = v !== F.v;
            var fc = card(broke ? "🏛️ TEAM RECORD" : "🏛️ TIES TEAM RECORD",
              team + " — " + v + " " + word + ": " + (broke ? "the " + sup + " in a game in " + T.name + " history (was " : "ties the " + T.name + " record for the " + sup + " in a game (") + F.v + ", " + held(F) + ")" + oppToo
                + (nbaIn ? "; the NBA record is " + L.v + " (" + L.holder + ")" : ""), backs(T, F));
            return only(base + (broke ? "-broke" : "-tied"), nbaIn ? mine(fc, nbaNear ? L.v : null) : fc);   // v93: past its own mark and inside the NBA record's window, the one card says both
          }
          var fNear = !!F && live && !low && v >= F.v - TM_NEAR[st] && v >= 0.8 * F.v;
          if (nbaNear && F && (fNear || F.v === L.v))   // v93: one card for both marks; the same number (BOS, MIL and MEM threes at 29) is said once, from the wider of the two windows
            return only(base + "-near", mine(card("👀 NBA RECORD WATCH", team + " — " + v + " " + word + (F.v === L.v
              ? ", chasing the NBA record for a game, also the " + T.name + " record (" + L.v + ", " + held(F) + ")"
              : ", chasing the " + T.name + " record for a game (" + F.v + ", " + held(F) + ") and the NBA record (" + L.v + ", " + L.holder + ")"), backs(T, F)), F.v));
          if (fNear) {
            var nc = card("👀 TEAM RECORD WATCH", team + " — " + v + " " + word + ", chasing the " + T.name + " record for a game (" + F.v + ", " + held(F) + ")", backs(T, F));   // v60: no countdown
            if (TM_CHASE[st]) nc.chase = { stat: TM_CHASE[st], need: F.v - v, team: team };   // v93: held on top while close; no nba: true, the franchise mark alone leaves NBA Live's NBA-record card up
            return only(base + "-near", nc);
          }
          if (nbaNear)
            return only(base + "-near", mine(card("👀 NBA RECORD WATCH", team + " — " + v + " " + word + ", chasing the NBA record for a game (" + L.v + ", " + L.holder + ")", ""), L.v));
          if (F && late && low && (v < F.v || (v === F.v && v > 0 && TM_TIE_FEWEST[st])))
            return only(base + "-watch", card("👀 FEWEST WATCH", team + " — " + v + " " + word + " with " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " left" + (per > 4 ? " in overtime" : "")
              + ": the " + T.name + " record for the fewest in a game is " + F.v + " (" + held(F) + ")", backs(T, F)));
          if (nbaEnd) {   // v94: the watch's key, so the card that was up stays up and ends
            var sameN = !!F && F.v === L.v;
            return only(base + "-near", mine(card("👀 NBA RECORD WATCH", team + " — " + v + " " + word + " at the final; the NBA record for a game" + (sameN ? ", also the " + T.name + " record," : "") + " is " + L.v + " (" + (sameN ? held(F) : L.holder) + ")",
              (sameN ? backs(T, F) : ""))));
          }
          only(null);                                                                     // nothing now: a card from earlier that no longer holds comes down
        });
      });
    });
  }

  // ---- v5: this season, from the Game Flow files (data/flowstats.json) ----
  var QTR = 720;
  var SEASON_TOP = 10, TEAM_TOP = 5;         // a place on the season's lists worth a card
  var Q_MIN = 15, H_MIN = 22, TQ_MIN = 40;    // and the least that can make one
  var IRON_GAME = 300, IRON_HALF = 120;        // v15: a player who hasn't sat: from 5:00 left in the game, 2:00 left in a half
  var LATE_RETURN = 270;                      // seconds past a starter's usual return (v61: 4:30, was 3:00; the user, 12/5: "Can wait 4.5 minutes. Meet in the middle")
  var IN_MPG = 17;                            // v62: and only a reserve who averages 17+ minutes
  var IN_SAT = 2;                             // v102: team games sat in a row that end the "hasn't checked in" card (Claude's number)
  var OUT_LATE = 60;                          // v115: an exit this many seconds past his usual one changes the bench card's words to his usual rest (Claude's number)
  var LATE_IN = 180;                          // seconds past a reserve's usual first check-in (🔄 HASN'T CHECKED IN)
  var LEAD = 20;                              // a lead lost is a card from here (v16: 20, was 15: 18 of the season's first 197 games
                                              // had a 15-point lead lost, 8 a 20-point one; the user, 11/16)
  var BIG_IMPORTANCE = 50;                    // v18: a milestone this big shows as soon as he plays; a lesser one only within reach
  var REACH = { pts: 10, fg3m: 5, reb: 4, ast: 5, stl: 3, blk: 3, fgm: 4, ftm: 4, dreb: 4, oreb: 3, min: 15, tov: 2 };   // the first six were NBA Live's; v46: threes and assists 5 (the user, 12/1)
  var reachOf = function (stat) { return REACH[stat] != null ? REACH[stat] : 1; };   // counts of games (g10ast, dd, td, gp): the next one
  var LATE_LEAD = 15;                         // v17: or a lead this big held in the 4th quarter or overtime (1 lost in 117 such games through 11/15)
  var LEAD_FROM = 20, LEAD_STEP = 5;          // lead context: from a 20-point lead, in steps of 5 (v10)
  var SLIP_CUT = 0.7;                         // v78: a lead of LEAD_FROM+ is "slipping" once cut by 70% (the user's number, 12/8)
  var qName = function (q) { return ["1st", "2nd", "3rd", "4th"][q - 1] + " quarter"; };
  function elapsedNow(game) {
    var per = Number(game.period) || 1, c = String(game.clock || "").trim();
    var m = /^(\d+):(\d+)/.exec(c), left = m ? Number(m[1]) * 60 + Number(m[2]) : Math.round(parseFloat(c) || 0);
    return per <= 4 ? (per - 1) * QTR + (QTR - left) : 4 * QTR + (per - 5) * 300 + (300 - left);
  }
  // v80 (NBA Live's watch of 12/8, pasted by the user 12/9: "A false clock reached your cards. SA @ MEM, long stoppage at
  // the end of the 1st quarter … for 20 to 40 seconds, both ESPN answers (scoreboard and summary header) said 'Q2 2:41' at
  // 28-19, then 'End of 1st Quarter' again. Your rotation check put up two STILL ON THE BENCH cards … before the 2nd
  // quarter had started … When the clock went back they stayed up … Suggested on your side: rotation cards wait for a
  // second read like stat cards, or come down when the clock moves back").
  // A clock the plays can't have is not believed. The cards that say time has passed with nothing happening (a starter
  // still on the bench, a reserve who hasn't checked in, not out for the 3rd, the bench note on a foul card, a player or a
  // five that hasn't sat) measure the clock against the play list, and a game's clock is never minutes past its newest
  // play: a possession ends inside 24 seconds. When the clock is more than CLOCK_AHEAD seconds of game time past the newest
  // play, either the clock is false (that night: 559 seconds past) or the play list has stalled; either way who has sat
  // for how long can't be read, and none of those cards is made or reworded on that read. NBA Live's own number is the
  // same three minutes (2026.12.08.4 holds such a read before the bridge sees it), so this sees only what gets past that.
  // And a card the clock no longer supports comes down: one of the three rotation cards whose own moment (his usual
  // return plus the wait, and so on) is more than CLOCK_BACK seconds after the clock now was put up on a clock that
  // has since gone back. Officials put a second or two back on a clock, not half a minute. A second read was the other
  // suggestion and is not what is done: the false clock stood for 20 to 40 seconds, so two reads 20 seconds apart could
  // both have had it. Both sizes are Claude's. ?ccclock=off switches both off.
  var CLOCK_ON = param("ccclock") !== "off", CLOCK_AHEAD = 180, CLOCK_BACK = 30;
  function playAt(p) {
    if (!p || !p.qtr || p.clock == null || p.clock === "") return null;
    var q = /^Q([1-4])$/.exec(String(p.qtr)), o = /^OT(\d+)$/.exec(String(p.qtr)), c = String(p.clock).trim();
    if (!q && !o) return null;
    var m = /^(\d+):(\d+)/.exec(c), left = m ? Number(m[1]) * 60 + Number(m[2]) : parseFloat(c);
    if (!isFinite(left)) return null;
    var per = q ? Number(q[1]) : 4 + Number(o[1]);
    return { per: per, left: left, t: q ? (per - 1) * QTR + (QTR - left) : 4 * QTR + (per - 5) * 300 + (300 - left) };
  }
  /** Seconds of game time the clock is past the newest play, when that is more than CLOCK_AHEAD; else 0. */
  function clockAhead(game) {
    if (!CLOCK_ON || !game || game.status !== "live") return 0;
    // A play stamped at the horn of the period the clock is in is left out: ESPN stamps the newest play of a quarter that
    // has just begun "0.0" (0.282.0; NBA Live's watch, 12/8: BOS @ ATL, "Q4 0.0" on the newest play for three minutes
    // while the clock ran from 11:58 to 9:42), and taken at its word it would put the plays at the quarter's end.
    var P = game.plays || [], top = null, per = Number(game.period) || 1;
    for (var k = 0; k < P.length; k++) { var a = playAt(P[k]); if (a && !(a.left === 0 && a.per === per) && (top == null || a.t > top)) top = a.t; }
    if (top == null) return 0;
    var gap = elapsedNow(game) - top;
    if (gap <= CLOCK_AHEAD) return 0;
    state.clockSkips++; state.clockSkip = { game: game.id, period: game.period, clock: game.clock, newestPlay: clockAt(top), ahead: Math.round(gap) };
    return gap;
  }
  /** Can this game's clock be read at all (a period and a clock with a number in it)? */
  function clockRead(game) { return !!game && Number(game.period) >= 1 && /\d/.test(String(game.clock == null ? "" : game.clock)); }
  function clockAt(t) {
    if (t == null) return "";
    var q = Math.min(4, Math.floor(t / QTR) + 1), left = q * QTR - t;
    if (left === QTR) return "to open the " + qName(q);
    if (t >= 4 * QTR) return "in overtime";
    return "Q" + q + " " + Math.floor(left / 60) + ":" + String(Math.round(left % 60)).padStart(2, "0");
  }
  var md = function (d) { return d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) : ""; };
  // v90 (the user, 12/17, of a post on Luka Dončić's 31-point 1st quarter, "Most points scored in the first quarter in the
  // play-by-play era (since 1996-97)": "are we tracking this type of information"; of the place on the page and on the live
  // card for a quarter in that list's top five: "I think top five is better than threshold of 25 points"): where a quarter
  // stands among every regular-season quarter since 1996-97, for its own quarter number and for any quarter, said only in
  // the top SINCE_TOP. The lists through last season are flowstats.json `quarterTop`; this season's other quarters come
  // from the season's own list. -> "tied for the 2nd-most in a 1st quarter since 1996-97; tied for the 5th-most in any
  // quarter", or "".
  var SINCE_TOP = 5;
  function sinceQuarter(k, v, others) {
    var T = state.flow && state.flow.quarterTop;
    if (!T || !T.q || !T.any || !(k >= 1 && k <= 4) || !(v > 0)) return "";
    var place = function (past, now) {
      if (!past || past.length < SINCE_TOP) return null;
      var all = past.map(function (r) { return Number(r[0]) || 0; }).concat(now.map(function (x) { return Number(x.pts) || 0; }));
      return { r: 1 + all.filter(function (x) { return x > v; }).length, tied: all.some(function (x) { return x === v; }) };
    };
    var reg = (others || []).filter(function (x) { return x.q >= 1 && x.q <= 4; });
    var own = place(T.q[k] || T.q[String(k)], reg.filter(function (x) { return x.q === k; })), any = place(T.any, reg);
    var say = function (P, what) { return (P.tied ? "tied for the " : "the ") + (P.r === 1 ? "most" : ord(P.r) + "-most") + " in " + what; };
    var parts = [];
    if (own && own.r <= SINCE_TOP) parts.push(say(own, "a " + qName(k) + " since " + T.since));
    if (any && any.r <= SINCE_TOP) parts.push(say(any, parts.length ? "any quarter" : "a quarter since " + T.since));
    return parts.join("; ");
  }
  function placeText(list, v, what) {
    var better = list.filter(function (x) { return x.pts > v; }).length;
    var tied = list.filter(function (x) { return x.pts === v; }).length;
    var best = list[0];
    var when = function (x) { return x.tonight ? "tonight" : md(x.date); };
    // v51 (the user, 12/2, of "… tied for the 4th-most in a quarter this season (most: 25, Brice Sensabaugh vs LAC 11/17)": "too
    // much explainer text. the most is on the back of the alert card"): the front says the place; the list is on the back
    if (!better) return (tied ? "ties the most " : "the most ") + what + " this season";
    return (tied ? "tied for the " : "the ") + ord(better + 1) + "-most " + what + " this season";
  }
  // v9: the season's lists as they stand right now: the Game Flow files through last night, plus tonight's quarters,
  // halves and team quarters from every game NBA Live shows (so a 20-point quarter earlier tonight is on the list a
  // later one is measured against). Any of tonight's games a later build already holds is taken from NBA Live instead.
  function seasonLists() {
    if (state.seasonL && state.seasonAt === state.cycle) return state.seasonL;
    var F0 = state.flow || {}, ids = {}, tq = [], th = [], tt = [];
    (games() || []).forEach(function (g) {
      if (!g || (g.status !== "live" && g.status !== "final")) return;
      ids[String(g.id)] = 1;
      var lastQ = g.status === "final" ? 4 : Math.min(Number(g.period) || 0, 4);
      var T = { away: tri(g.away && g.away.tricode), home: tri(g.home && g.home.tricode) };
      ["away", "home"].forEach(function (side) {
        var team = T[side], opp = T[side === "away" ? "home" : "away"];
        (((g.boxscore || {})[side]) || []).forEach(function (p) {
          if (!p || !p.id) return;
          var q = (p.qtrPts || []).slice(0, 4).map(function (v) { return Math.min(Number(v) || 0, Number(p.pts) || 0); });
          var who = { id: String(p.id), name: p.name || ("#" + p.id), team: team, opp: opp, gameId: String(g.id), tonight: true };
          for (var k = 1; k <= lastQ; k++) if ((q[k - 1] || 0) >= Q_MIN) tq.push(Object.assign({ pts: q[k - 1], q: k }, who));
          [[1, 2], [3, 4]].forEach(function (h, j) {
            var v = (q[h[0] - 1] || 0) + (q[h[1] - 1] || 0);
            if (lastQ >= h[0] && v >= H_MIN) th.push(Object.assign({ pts: v, h: j + 1 }, who));
          });
        });
        var ls = (g[side] && g[side].linescores) || [];
        for (var k = 1; k <= lastQ; k++) { var tv = Number(ls[k - 1]) || 0; if (tv >= TQ_MIN) tt.push({ pts: tv, team: team, opp: opp, q: k, gameId: String(g.id), tonight: true }); }
      });
    });
    var old = function (x) { return !ids[String(x.gameId)]; }, by = function (a, b) { return b.pts - a.pts; };
    state.seasonAt = state.cycle;
    return (state.seasonL = { quarters: (F0.quarters || []).filter(old).concat(tq).sort(by), halves: (F0.halves || []).filter(old).concat(th).sort(by), teamQuarters: (F0.teamQuarters || []).filter(old).concat(tt).sort(by) });
  }
  // The back of a season card: the list's top rows with his own in bold (and added below if it's further down), then
  // the all-time mark from NBA Live's own book, when NBA Live has one.
  function seasonBack(title, list, isMe, rowText, rows, foot) {
    var place = function (x) { return list.filter(function (y) { return y.pts > x.pts; }).length + 1; };
    var row = function (x, apart) { return '<div class="alert-back-play"' + (isMe(x) ? ' style="' + (apart ? ME_APART : ME_ROW) + '"' : "") + '><span class="abp-time">' + place(x) + ".</span> " + escH(rowText(x)) + " · <strong>" + x.pts + "</strong></div>"; };
    var cut = listCut(list.map(function (x) { return x.pts; }), rows);   // v86: ties with the last row shown; dots only for rows left out
    var top = list.slice(0, cut.shown), me = list.filter(isMe)[0];
    var html = '<div class="alert-back-title">' + escH(title) + "</div>" + top.map(function (x) { return row(x); }).join("");
    if (cut.more) html += '<div class="alert-back-play" style="opacity:.6">and ' + cut.more + " more at " + top[top.length - 1].pts + "</div>";
    if (me && top.indexOf(me) < 0) { var gapS = list.indexOf(me) > cut.shown + cut.more; html += (gapS ? '<div class="alert-back-play" style="opacity:.6">…</div>' : "") + row(me, gapS); }
    (foot || []).forEach(function (f) { html += '<div class="alert-back-play" style="opacity:.75">' + escH(f) + "</div>"; });
    return html;
  }
  var whenOf = function (x) { return x.tonight ? "tonight" : md(x.date); };
  var qRow = function (x) { return (x.name || x.team) + (x.name ? " (" + x.team + ")" : "") + " · " + ["1st", "2nd", "3rd", "4th"][x.q - 1] + (x.opp ? " vs " + x.opp : "") + " " + whenOf(x); };
  var hRow = function (x) { return x.name + " (" + x.team + ") · " + (x.h === 2 ? "2nd" : "1st") + " half" + (x.opp ? " vs " + x.opp : "") + " " + whenOf(x); };
  // NBA Live's all-time marks (its NBA_SITUATIONAL_RECORDS / team-quarter book), read if they are there.
  function allTime(keys) {
    var out = [];
    keys.forEach(function (kv) {
      try {
        var B = kv[0] === "teamQuarter" ? (typeof NBA_TEAM_QUARTER_PTS !== "undefined" ? NBA_TEAM_QUARTER_PTS : null)
          : (typeof NBA_SITUATIONAL_RECORDS !== "undefined" ? NBA_SITUATIONAL_RECORDS[kv[0]] : null);
        if (B && typeof B.record === "number" && isFinite(B.record)) out.push(kv[1] + ": " + B.record + (B.holder ? " · " + B.holder : ""));
      } catch (e) { /* no book: no line */ }
    });
    return out;
  }
  // v9: NBA Live's own QUARTER EXPLOSION card (qexp-<game>-<player>-<period>) on its way through fireStory: when the
  // quarter is among the season's best, its season place goes on the front and the season's list under its all-time
  // list on the back. Anything unexpected and the card goes through exactly as NBA Live made it.
  function decorate(key, card) {
    // v19: NBA Live's BENCH IMPACT / BENCH DOMINANCE card (bench-<game>-<side>) gets how often that has been the
    // final result this season, for the team and the league (the user, 11/16: "maybe there is a way to track if this
    // is a common occurrence, which it generally shouldn't be"). tonight.json `bench`.
    var bm = /^bench-([^-]+)-(away|home)$/.exec(String(key));
    if (bm && card && !card.ended) {
      var Bn = state.tonight && state.tonight.bench, bg = (games() || []).filter(function (g) { return g && String(g.id) === bm[1]; })[0];
      var bt = bg && bg[bm[2]] ? tri(bg[bm[2]].tricode) : null, mine = Bn && bt && Bn.teams ? Bn.teams[bt] : null;
      if (!Bn || !mine || !Bn.gp) return card;
      return Object.assign({}, card, { sub: (card.sub ? card.sub + " · " : "") + "Command Center · " + bt + "'s bench has outscored its starters in " + mine.n + " of " + mine.gp + " games this season; " + Bn.n + " of " + Bn.gp + " team games league-wide" });
    }
    var m = /^qexp-([^-]+)-([^-]+)-(\d+)$/.exec(String(key));
    if (!m || !card || !state.flow) return card;
    var k = Number(m[3]), game = (games() || []).filter(function (g) { return g && String(g.id) === m[1]; })[0];
    if (!game || k < 1 || k > 4) return card;
    var p = null;
    ["away", "home"].forEach(function (side) { (((game.boxscore || {})[side]) || []).forEach(function (x) { if (x && String(x.id) === m[2]) p = x; }); });
    if (!p) return card;
    var v = Math.min(Number((p.qtrPts || [])[k - 1]) || 0, Number(p.pts) || 0);
    var L = seasonLists().quarters, own = function (x) { return x.tonight && x.id === String(p.id) && x.q === k; };
    var others = L.filter(function (x) { return !own(x); });
    if (v < Q_MIN || placeOnList(others, v) > SEASON_TOP) { delete state.decorated[key]; return card; }
    state.decorated[key] = 1;
    var line = placeText(others, v, "in a quarter"), era = sinceQuarter(k, v, others);   // v90: and its place since 1996-97
    if (era) line += "; " + era;
    return Object.assign({}, card, {
      sub: (card.sub ? card.sub + " · " : "") + line.charAt(0).toUpperCase() + line.slice(1),
      backHtml: (card.backHtml || "") + seasonBack("📅 This season · points in a quarter", L, own, qRow, 5),
    });
  }
  // v25: odd lines (see the header). The rules module has no imports; its exports become one object.
  // NBA Live's own cards that already say the same thing: a prefix of its key for that player in this game.
  var ODD_OWN = { ofg: "sr-0fg-", o3: "sr-0tpa-", perft: "sr-pft-", tov: "sr-tov-" };
  // Left to NBA Live's own season-high and career-high cards: a number far above his own average is a big night, not an
  // odd line. They stay on the website's list. (Remove an id here to card it.)
  var ODD_SKIP = { erupt: 1, reb3x: 1, ast3x: 1 };
  // v35 (0.150.0, the user's go 11/24: "you can remove the odd-line card disclaimer"): every regular-season game since
  // 1993-94 is on file (0.149.0), so the card no longer ends with what share of games its count is short of.
  function oddBack(R, h, O) {
    var row = function (t, dim) { return '<div class="alert-back-play"' + (dim ? ' style="opacity:.75"' : "") + ">" + t + "</div>"; };
    var what = String(h.what || "");
    var html = '<div class="alert-back-title">🧩 ' + escH(what.charAt(0).toUpperCase() + what.slice(1)) + "</div>";
    var from = h.from || O.from || "1993-94", n = Number(h.before) || 0;   // v55: the line's own first season
    html += row(n === 0 ? "None before tonight since " + escH(from) : "<strong>" + n.toLocaleString() + "</strong> since " + escH(from) + (h.rate ? " · about " + (h.rate >= 10 ? Math.round(h.rate) : h.rate) + " a season lately" : ""));
    var recent = Array.isArray(h.recent) && h.recent.length ? h.recent : h.last ? [[h.last[0], h.last[1], ""]] : [];
    recent.forEach(function (r) {
      var d = String(r[1] || ""), mdy = d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + "/" + d.slice(2, 4) : "";
      html += row('<span class="abp-time">' + escH(mdy) + "</span> " + escH(r[0]) + (r[2] && r[2] !== h.say ? " · " + escH(r[2]) : ""));
    });
    return html;
  }
  // v42: the numbers under an odd line. Points, rebounds and assists always; steals, blocks and made threes when the line
  // itself names them (Flagg's 5 steals and 4 blocks were the reason for his card and were not under it).
  function oddCols(l, say) {
    var cols = [[l.pts, "PTS"], [l.reb, "REB"], [l.ast, "AST"]], s = String(say || "");
    if (/\bsteals?\b/.test(s)) cols.push([l.stl, "STL"]);
    if (/\bblocks?\b/.test(s)) cols.push([l.blk, "BLK"]);
    if (/\bthrees\b|from three\b|\ba three\b/.test(s)) cols.push([l.fg3m, "3PM"]);
    return cols;
  }
  function oddLineChecks(game, sides, box, tag, scr) {
    var O = state.odd, R = state.oddRules;
    if (!O || !R || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || uncounted(game, sides)) return;                // the counts are regular-season games
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var lateSecs = R.LATE_SECS || 300;
    var closing = fin || (live && (per >= 5 || (per === 4 && left != null && left <= lateSecs)));
    var clock = String(game.clock || "").trim(), when = per >= 5 ? (per === 5 ? "overtime" : (per - 4) + " overtimes in") : "the 4th";
    state.oddEnded = state.oddEnded || {};
    ["away", "home"].forEach(function (side) {
      var ps = (box[side] || []).filter(Boolean), team = sides[side];
      var known = ps.filter(function (p) { return !!p.starter; }).length === 5;   // "off the bench" only when five starters are marked
      ps.forEach(function (p) {
        if (p.id == null) return;
        var n = function (f) { return Number(p[f]) || 0; };
        var l = { min: n("min"), pts: n("pts"), fgm: n("fgm"), fga: n("fga"), fg3m: n("tpm"), fg3a: n("tpa"), ftm: n("ftm"), fta: n("fta"), oreb: n("oreb"), dreb: n("dreb"), reb: n("reb"), ast: n("ast"),
          stl: n("stl"), blk: n("blk"), tov: Number(p.to != null ? p.to : p.tov) || 0, pf: n("pf"), starter: known ? (p.starter ? 1 : 0) : null };
        var a = (O.avg || {})[String(p.id)], x = { pos: R.posGroup((O.pos || {})[String(p.id)]), avg: a ? { pts: a[0], reb: a[1], ast: a[2] } : null };
        // One card a player: his rarest line that may be said now is the headline, any others follow in the small print.
        var key = "cc-odd-" + game.id + "-" + p.id;
        var hits = R.liveHits(l, x, O.t, O.from, (O.own || {})[String(p.id)] || null, O.x5 || null).filter(function (h) {
          if (ODD_SKIP[h.id]) return false;
          var own = ODD_OWN[h.id] && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(ODD_OWN[h.id] + game.id + "-" + p.id);
          // v53: a line said at the final only (the zero-minute line: true of anyone in his first seconds on the floor)
          return (h.live === "grow" || (h.live === "final" ? fin : closing)) && !(own && !own.ended);
        });
        if (!hits.length) {
          // a card that was up and is no longer true (a late line undone, or a stat taken back): grey it with the line as it is now
          if (state.keys[key] && !state.oddEnded[key]) {
            if (retract(key, p.name + " (" + team + ") — no longer an odd line: " + l.pts + " pts, " + l.fgm + "-" + l.fga + " FG, " + l.ftm + "-" + l.fta + " FT, " + l.reb + " reb, " + l.ast + " ast", game.id)) state.oddEnded[key] = 1;
          }
          return;
        }
        delete state.oddEnded[key];
        var h = hits[0], standing = live && h.live === "late";
        var also = hits.slice(1).map(function (o) { return o.say + (live && o.live === "late" && !standing ? " (as it stands)" : ""); });
        // v32 (the user, 11/22: "the explanation has way too much text … provide list of names or dates on the reverse
        // side"): the front says how often in a few words; the back has the full count, the latest ones and the source.
        var noteText = typeof R.shortNote === "function" ? R.shortNote(h, O.from) : String(h.note || "").replace(/\.$/, "");
        fire(key, { type: "streak", icon: standing ? "🧩 ODD LINE · AS IT STANDS" : "🧩 ODD LINE",
          text: p.name + " (" + team + ") — " + h.say + (standing && clock ? ", " + clock + " left in " + when : ""),
          statLine: typeof fmtAlertStatLine === "function" ? statLineOf(oddCols(l, h.say)) : "",
          sub: "Command Center" + (noteText ? " · " + noteText.charAt(0).toUpperCase() + noteText.slice(1) : "") + (also.length ? " · Also: " + also.join("; ") : "")
            + (standing ? " · stands only if the game ends here" : ""),
          backHtml: oddBack(R, h, O),
          live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      });
    });
  }
  // v27: rare combinations (see the header). The module has no imports; its exports become one object.
  var RARE_LABEL = { pts: "PTS", reb: "REB", ast: "AST", fg3m: "3PM", stl: "STL", blk: "BLK", fga: "FGA" };
  function rareChecks(game, sides, box, tag, scr) {
    var D = state.rare, R = state.rareRules;
    if (!D || !R || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || uncounted(game, sides)) return;                // the counts are regular-season games
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var closing = fin || (live && (per >= 5 || (per === 4 && left != null && left <= 300)));
    var clock = String(game.clock || "").trim(), when = per >= 5 ? (per === 5 ? "overtime" : (per - 4) + " overtimes in") : "the 4th";
    var from = D.from || "1993-94";
    // v47 (0.211.0): each combination says its own start (the box scores reach 1976-77; steals and blocks 1983-84)
    var fromOf = function (id) { var c = id === "few" ? D.few : D.combos && D.combos[id]; return (c && c.from) || from; };
    state.rareEnded = state.rareEnded || {}; state.rareWarn = state.rareWarn || {}; state.rareHit = state.rareHit || {};
    ["away", "home"].forEach(function (side) {
      var ps = (box[side] || []).filter(Boolean), team = sides[side];
      ps.forEach(function (p) {
        if (p.id == null) return;
        var n = function (f) { return Number(p[f]) || 0; };
        var l = { pts: n("pts"), reb: n("reb"), ast: n("ast"), fg3m: n("tpm"), stl: n("stl"), blk: n("blk"), fga: n("fga") };
        var key = "cc-rare-" + game.id + "-" + p.id;
        // A build that already holds tonight's game: it is left out of the counts, never measured against itself.
        var res = R.liveRare(D, l, { exclude: game.id });
        var hits = res.hits.filter(function (h) { return h.live === "grow" || closing; });
        if (hits.length) {
          var h = hits[0], standing = live && h.live === "late";
          var also = hits.slice(1, 3).map(function (o) { return o.line + " (" + (o.n === 0 ? "no one else" : R.ordinal(o.n + 1)) + ")"; });
          fire(key, { type: "streak", icon: (h.n === 0 ? "🦄 ONE OF ONE" : "🦄 RARE LINE") + (standing ? " · AS IT STANDS" : ""),
            text: p.name + " (" + team + ") — " + h.line + ": " + R.countText(h.n, h.from || fromOf(h.id)) + (standing && clock ? ", " + clock + " left in " + when : ""),
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf(h.keys.map(function (k) { return [l[k], RARE_LABEL[k] || k]; })) : "",
            sub: "Command Center · " + (h.before.length ? "Before: " + h.before.join("; ") + " · " : "") + (also.length ? "Also: " + also.join("; ") + " · " : "")
              + (standing ? "stands only if the game ends here · " : "") + "since " + (h.from || fromOf(h.id)),
            live: live, gameId: game.id, gameTag: tag, gameScore: scr });
          state.rareHit[key] = 1; delete state.rareWarn[key]; delete state.rareEnded[key];
          return;
        }
        // A late line undone (more shots): greyed with the line as it is now.
        if (state.rareHit[key] && state.keys[key] && !state.rareEnded[key]) {
          if (retract(key, p.name + " (" + team + ") — no longer a rare line: " + l.pts + " pts on " + l.fga + " shots, " + l.reb + " reb, " + l.ast + " ast", game.id)) state.rareEnded[key] = 1;
          return;
        }
        if (state.rareHit[key]) return;
        // On the verge (the user, 11/21: "should warn ahead of time"): live only; replaced by the card if he gets there.
        if (live && res.warn.length) {
          var w = res.warn[0];
          fire(key, { type: "streak", icon: "👀 ON THE VERGE", text: p.name + " (" + team + ") — " + R.warnText(w, fromOf(w.id)), chase: chaseOf(w.stat, w.more, p),
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf(w.keys.map(function (k) { return [l[k], RARE_LABEL[k] || k]; })) : "",
            sub: "Command Center · " + (w.n ? "done " + (w.n === 1 ? "once" : w.n + " times") + " before · " : "") + "since " + fromOf(w.id),
            live: true, gameId: game.id, gameTag: tag, gameScore: scr });
          state.rareWarn[key] = 1;
          return;
        }
        // A warning that no longer applies (the final, or the line moved past it in a way that isn't a hit): taken down.
        if (state.rareWarn[key]) { dropCard(key); delete state.rareWarn[key]; }
      });
    });
  }
  // ---- v29: career feats (featlive.json boards) ----
  var FEAT_LABEL = { pts: "PTS", reb: "REB", ast: "AST", fg3m: "3PM", stl: "STL", blk: "BLK" };
  function boxLine(p) { var n = function (f) { return Number(p[f]) || 0; }; return { pts: n("pts"), reb: n("reb"), ast: n("ast"), fg3m: n("tpm"), stl: n("stl"), blk: n("blk"), starter: !!p.starter }; }
  function lateNow(game) { var per = Number(game.period) || 0, left = secsLeftNow(game); return game.status === "live" && (per >= 5 || (per === 4 && left != null && left <= 360)); }
  function featChecks(game, sides, box, tag, scr) {
    var D = state.feat, R = state.featRules;
    if (!D || !R || !D.boards || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || uncounted(game, sides)) return;                 // the boards are regular-season games
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var closing = fin || (live && (per >= 5 || (per === 4 && left != null && left <= 300)));
    var clock = String(game.clock || "").trim(), gid = String(game.id), idx = tonightIndex();
    state.featHit = state.featHit || {}; state.featWarn = state.featWarn || {}; state.featEnded = state.featEnded || {};
    // A count that already holds tonight's game (a build after it) is taken back to before it.
    var before = function (r) { return r.now - ((r.games || []).map(String).indexOf(gid) >= 0 ? 1 : 0); };
    ["away", "home"].forEach(function (side) {
      var team = sides[side];
      (box[side] || []).forEach(function (p) {
        if (!p || p.id == null || (p.min || 0) < 1) return;
        var l = boxLine(p);
        Object.keys(D.boards).forEach(function (key) {
          var b = D.boards[key], row = (b.rows || []).find(function (r) { return r.id != null && String(r.id) === String(p.id); });
          if (!row) return;
          // Everyone else on the list at tonight's count: another one of them may do it tonight too (any game NBA Live shows).
          var rows = b.rows.filter(function (r) { return r !== row; }).map(function (r) {
            var q = r.live ? idx[normName(r.name)] : null, c = r.live ? before(r) : r.now;
            return { name: r.name, now: c + (q && R.qualifies(b, boxLine(q)) ? 1 : 0), atLeast: !!r.atLeast };
          });
          var res = R.featLive({ label: b.label, one: b.one, min: b.min, max: b.max, td: b.td, since: b.since, rows: rows }, row.name, before(row), l);
          var k = "cc-feat-" + key + "-" + p.id + "-" + gid;
          var stat = Object.keys(b.min || {}).concat(Object.keys(b.max || {})).filter(function (x, i, a) { return a.indexOf(x) === i; });
          var statLine = typeof fmtAlertStatLine === "function" ? statLineOf(stat.map(function (x) { return [l[x], FEAT_LABEL[x] || x]; })) : "";
          // v29.1: each board says where its counts come from (Basketball-Reference's all-time lists, or our box scores since 1993-94).
          var src = b.from === "ours" ? "since " + (b.since || "1993-94") : "";   // v121: the limit only
          // v124 (the user, 12/30, of three lines of small print under Wembanyama's 66th 5-block game: "any way to reduce the text";
          // shown the note moved to the back: "the image suggested changes are good"): a board's standing note sits under its list
          var foot = function (html) { return html && b.caveat ? html + '<div class="alert-back-play" style="opacity:.8">' + escH(b.caveat) + "</div>" : html; };
          if (res && res.hit && (!b.max || closing)) {
            var standing = !!b.max && live;
            var h = res.hit;
            fire(k, { type: "milestone", icon: (h.record ? "🏆 CAREER FEAT · RECORD" : "📊 CAREER FEAT") + (standing ? " · AS IT STANDS" : ""),
              text: row.name + " (" + team + ") — " + String(h.text).replace(/ \([^()]* is next with [^()]*\)/, "") + (standing && clock ? ", " + clock + " left" : ""), statLine: statLine,   /* v52: who is next is on the board on the back */
              backHtml: foot(boardBack("📊 " + (b.since ? "Since " + b.since : "All-time") + " · " + b.label, rows, row.name, h.after)),
              sub: ["Command Center", standing ? "stands only if the game ends here" : "", src].filter(Boolean).join(" · "), live: live, gameId: game.id, gameTag: tag, gameScore: scr });
            state.featHit[k] = 1; delete state.featWarn[k]; delete state.featEnded[k];
            return;
          }
          if (state.featHit[k] && state.keys[k] && !state.featEnded[k] && !(res && res.hit)) {
            // taken back: a stat change, or more points on a board with a ceiling
            if (retract(k, row.name + " (" + team + ") — no longer a " + (b.one || b.label) + " (" + stat.map(function (x) { return l[x] + " " + (FEAT_LABEL[x] || x).toLowerCase(); }).join(", ") + ")", game.id)) state.featEnded[k] = 1;
            return;
          }
          if (state.featHit[k]) return;
          if (live && per >= 3 && res && res.warn) {
            fire(k, { type: "milestone", icon: "👀 ON THE VERGE", text: row.name + " (" + team + ") — " + R.featWarnText(b, res.warn), statLine: statLine, chase: chaseOf(res.warn.k, res.warn.more, p),
              backHtml: foot(boardBack("📊 " + (b.since ? "Since " + b.since : "All-time") + " · " + b.label, rows, row.name, res.warn.move.after)),
              sub: "Command Center" + (src ? " · " + src : ""), live: true, gameId: game.id, gameTag: tag, gameScore: scr });
            state.featWarn[k] = 1;
            return;
          }
          if (state.featWarn[k]) { dropCard(k); delete state.featWarn[k]; }
        });
      });
    });
  }
  // ---- v29: streaks entering tonight (featlive.json streaks, teamStreaks) ----
  function streakChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var D = state.feat, R = state.featRules;
    if (!D || !R || (game.status !== "live" && game.status !== "final")) return;
    var night = nbaLiveNight();
    if (night && D.through && night <= D.through) return;               // already in the counts
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post) return;
    var live = game.status === "live", fin = game.status === "final", late = lateNow(game), clock = String(game.clock || "").trim();
    var per = Number(game.period) || 0, when = per >= 5 ? "overtime" : "the 4th";
    var ON_FILE = function (s) { return s.source === "list" ? "the all-time list of runs since " + (s.since || "1967-68") + " (Basketball-Reference), plus box scores since" : "a run the " + s.team + " game notes name; the count is our box scores'"; };
    // v118 (NBA Live's watch of 12/23, pasted by the user 12/24: "Darius Garland's STREAK IN DANGER ran through the 4th
    // though he had been out since Q1 4:25, and the card didn't say so"; his card: "0 threes, needs a made three for 52
    // straight games, … left in the 4th", after 8 minutes played). A streak-in-danger card says when he last played, but
    // only when every sign agrees, because a change at a quarter break is not in the play list (replayed on 12/23, his
    // last logged exit alone said "has not played since Q2 12:00" of Jayson Tatum, who played the 3rd quarter):
    //   - who is on the floor can be read, he is not on it, and the clock is one the plays can have (v80);
    //   - his latest logged exit, by game time (the list's order is not relied on), is OUT_SAID seconds of game time or
    //     more ago (6 minutes: Claude's number, the user's to move; a short rest in the 4th is not said);
    //   - no play of his comes after that exit (a shot, a rebound, a foul, coming back in);
    //   - his minutes in the box score are no more than the game had run when he went out, plus a minute for rounding
    //     (Garland: 8 minutes, out at 7:35 of game time; Tatum: 30-odd minutes against 12:00);
    //   - and those minutes have not gone up for OUT_SAID seconds of game time, as this page has read them (`seenMin`,
    //     kept from the first read of the game): a player who came back at a quarter break and has touched nothing
    //     since is still adding minutes. v119: what was read is kept across a refresh (`seenStore`, below), so only a
    //     page that has never read the game waits its six game minutes.
    var OUT_SAID = 360, SEEN_MIN = seenStore();
    // v120 (the user's decision of 12/24, in NBA Live's note: "the Command Center owns streak cards. NBA Live will remove
    // its own once yours cover them"; his "Your picks are good" to the figure of the words): a STREAK EXTENDED card
    // carries under it what NBA Live's own card did: his line, the season split of a run that crosses seasons ("last 4
    // of 2025-26 + 28 this season"), and the record words of a run with a list or a mark.
    // The line is the box score's on every read, so it follows the game to the final (the user, 12/24, 9:53 PM: "A", of
    // the two ways put to him after NBA Live's check of the first build of v120, which kept the line of the first read:
    // "The line never moves after the first read. At the final Curry's card still says '3 pts, 0 reb, 1 ast, 1 3PM'; he
    // finished with 32 points, 10 rebounds, 3 assists and 5 threes … My own card's stat line followed the game to the
    // final", and "The line is taken on the first read and the card goes up on the second. In 2 of 8 the box had moved
    // on by then"). The card's time does not move with it: a time goes by a card's icon and text (`stampFor`), and the
    // line is neither. No line is kept in the browser.
    // v123 (the user, 12/26, 9:20 PM, of "Command Center · 12 pts, 7 reb, 2 ast, 4 stl" under a 3+ steals run: "I don't need a
    // full line for an extended streak"): only the numbers the run is about ("4 stl"); a double-double or triple-double run
    // keeps points, rebounds and assists, which are what it is made of. Before, every run had all three and its own after.
    var lineOf = function (l, tests) {
      var W = { pts: "pts", reb: "reb", ast: "ast", fg3m: "3PM", stl: "stl", blk: "blk" }, ks = [];
      var add = function (k) { if (W[k] && ks.indexOf(k) < 0 && l[k] != null) ks.push(k); };
      (tests || []).forEach(function (t) { if (t && t.k) add(t.k); else if (t === "dd" || t === "td") ["pts", "reb", "ast"].forEach(add); });
      return ["pts", "reb", "ast", "fg3m", "stl", "blk"].filter(function (k) { return ks.indexOf(k) >= 0; }).map(function (k) { return l[k] + " " + W[k]; }).join(", ");
    };
    var under = function (l, run, extra) {
      var sp = typeof R.splitText === "function" ? R.splitText(run.seasons, 1) : "";
      return ["Command Center", lineOf(l, run.tests), sp, extra || ""].filter(Boolean).join(" · ");   // v121 (the user, 12/25: "i like keeping command center text for alerts from command center")
    };
    // the back of a list-run card: the ten longest with him at tonight's length (NBA Live's own card had the list there)
    var runBack = function (s, who, n1) {
      if (!Array.isArray(s.list) || !s.list.length || typeof R.listRows !== "function") return undefined;
      var html = '<div class="alert-back-title">' + escH("🏆 " + (s.title || "Longest runs with " + s.label)) + "</div>";
      R.listRows(s.list, who, n1, 10).forEach(function (r) {
        html += '<div class="alert-back-play"' + (r.me ? ' style="' + ME_ROW + '"' : "") + '><span class="abp-time">' + r.rank + ".</span> <strong>" + r.n + "</strong> · " + escH(r.name) + (r.years ? " " + escH(r.years) : "") + (r.me ? " · tonight" : "") + "</div>";
      });
      return html + '<div class="alert-back-play" style="opacity:.6">' + escH(s.foot || ON_FILE(s)) + "</div>";
    };
    var seenMin = function (p) {
      if (!live || !p) return;
      var key = game.id + "|" + p.id, m = Number(p.min), r = SEEN_MIN[key];
      if (m >= 0 && (!r || m > r[0])) { SEEN_MIN[key] = [m, elapsedNow(game), Date.now()]; state.seenDirty = true; }
    };
    var satSince = function (p, side) {
      if (!live || !p) return "";
      var court = onCourtNow(game), cs = court && court[side];
      if (!cs || cs.has(p.id) || cs.has(String(p.id)) || clockAhead(game)) return "";
      var P = game.plays || [], out = null, outT = null, k, a;
      for (k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && String(P[k].playerOutId) === String(p.id)) { a = playAt(P[k]); if (a && (outT == null || a.t >= outT)) { out = P[k]; outT = a.t; } }
      if (!out || elapsedNow(game) - outT < OUT_SAID) return "";
      for (k = 0; k < P.length; k++) if (P[k] && String(P[k].playerId) === String(p.id)) { a = playAt(P[k]); if (a && a.t > outT) return ""; }
      var mins = Number(p.min), seen = SEEN_MIN[game.id + "|" + p.id];
      if (!(mins >= 0) || mins > outT / 60 + 1) return "";
      if (!seen || elapsedNow(game) - seen[1] < OUT_SAID) return "";
      var oc = String(out.clock || "").trim();                       // "1.3" in the last minute reads as 0:01
      if (oc && oc.indexOf(":") < 0 && isFinite(Number(oc))) oc = "0:" + ("0" + Math.floor(Number(oc))).slice(-2);
      return " · has not played since " + ((out.qtr || "") + " " + oc).trim();
    };
    // v36: every player's runs, each with its bar (source "box"): one card a player, the run furthest past its bar.
    var mdy = function (d) { return d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + "/" + d.slice(2, 4) : ""; };
    var ptsRunBack = function (r, n, more, ptsNow, oppNow, kind) {
      var t0 = r.tests && r.tests.length === 1 && r.tests[0];
      if (!(t0 && t0.k === "pts" && t0.min >= 30) || !Array.isArray(r.games) || !r.games.length) return undefined;
      var md = function (d) { var m = Number(d.slice(5, 7)), day = Number(d.slice(8, 10)), old = Date.now() - Date.parse(d + "T12:00:00Z") > 250 * 864e5; return m + "/" + day + (old ? "/" + d.slice(2, 4) : ""); };
      var row = function (when, pts, opp, me) { return '<div class="alert-back-play"' + (me ? ' style="' + ME_ROW + '"' : "") + '><span class="abp-time">' + escH(when) + "</span> <strong>" + escH(String(pts)) + "</strong> pts" + (opp ? " · " + escH(opp) : "") + "</div>"; };
      var G = r.games.slice(0, 9), left = Math.max(0, r.n - G.length);
      return '<div class="alert-back-title">' + escH("🔥 " + more + n + " straight games with " + r.label) + "</div>"
        + row("Tonight", ptsNow, oppNow + (kind === "ends" ? " · the streak ends" : ""), true)
        + G.map(function (g) { return row(md(g[0]), g[1], g[2] ? (g[3] ? "vs " : "@ ") + g[2] : ""   /* 1 home and 2 neutral read "vs" */, false); }).join("")
        + (left ? '<div class="alert-back-play" style="opacity:.6">+ ' + left + " more</div>" : "");
    };
    var byPlayer = {};
    (D.streaks || []).forEach(function (s) { if (s.source === "box" && s.bar > 0 && (s.team === sides.away || s.team === sides.home)) (byPlayer[s.id] = byPlayer[s.id] || []).push(s); });
    if (typeof R.runCard === "function") Object.keys(byPlayer).forEach(function (id) {
      var runs = byPlayer[id], team = runs[0].team, side = team === sides.away ? "away" : "home";
      var p = (box[side] || []).find(function (x) { return x && String(x.id) === String(id); });
      seenMin(p);   // v118
      var k = "cc-run-" + id + "-" + game.id;
      if (!p || (p.min || 0) < 1) return;                               // a game he doesn't play leaves his runs alone
      // v120 (NBA Live's ask of 12/24, with the user's decision: "From the version that covers them, stop holding cc-run
      // back for an NBA Live card"): no run is left out because one of NBA Live's cards tells it (the v36 rule), and an
      // every-game card goes up whatever cards NBA Live has for him (v37's `quiet`). Until NBA Live's own removal is
      // out, its card and this one can stand side by side.
      var l = boxLine(p), c = R.runCard(runs, l, { fin: fin, late: late });
      if (!c) { if (state.keys[k]) dropCard(k); return; }       // a warning he has since answered, with no mark to say
      var r = c.run, more = r.atLeast ? "at least " : "", since = r.start ? " (since " + mdy(r.start) + ")" : "";
      var sub = "Command Center";                                       // v37 (the user, 11/26): "the explainer text … isn't needed"
      var lead = r.leader && r.everyGame ? (r.tied ? ", tied for the longest active run in the NBA" : ", the longest active run in the NBA") : "";
      var line = " (" + l.pts + " pts, " + l.reb + " reb, " + l.ast + " ast" + (r.tests.some(function (x) { return x && x.k === "fg3m"; }) ? ", " + l.fg3m + " 3PM" : "") + (r.tests.some(function (x) { return x && x.k === "stl"; }) ? ", " + l.stl + " stl" : "") + (r.tests.some(function (x) { return x && x.k === "blk"; }) ? ", " + l.blk + " blk" : "") + ")";
      var also = function (verb, f) { return c.also.length ? "; " + verb + " " + c.also.map(f).join(", ") : ""; };
      var mw = c.kind === "extended" && typeof R.markWords === "function" ? R.markWords(r.mark, c.n1) : null;   // v120
      // v122 (the user, 12/26, 6:09 PM, after NBA Live 2026.12.26.1 took the list of a 30-point streak's games off its own
      // card: "Please add a back to the streak card for 30-point games"): a run of 30+ points (35+, 40+) has its games on
      // the back of all three cards: the streak as the title, tonight first with his points as they stand, then the
      // earlier games newest first (points, date, vs or @ the opponent), nine at most and "+ N more". The card's first
      // run only. Nothing on the front, the key or the time changes; a card of any other run has no back, as before.
      // backHint (NBA Live's check of 12/26): the words after "tap for" on the front; without it a card with a back reads "tap for all-time"
      var back = ptsRunBack(r, c.kind === "extended" ? c.n1 : r.n, more, l.pts, team === sides.away ? "@ " + sides.home : "vs " + sides.away, c.kind);
      if (c.kind === "extended") fire(k, { type: "streak", icon: mw && mw.title ? "🏆 STREAK EXTENDED — " + mw.title : "🔥 STREAK EXTENDED", text: p.name + " (" + team + ") — " + r.label + " in " + more + c.n1 + " straight games" + since + lead + also("also", function (x) { return x.label + " in " + (x.n + 1) + " straight"; }),
        sub: under(l, r, mw && mw.sub) || sub, backHtml: back, backHint: back ? "the streak's games" : undefined, live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      else if (c.kind === "ends") fire(k, { type: "streak", icon: "🧊 STREAK ENDS", text: p.name + " (" + team + ") — his run of " + more + r.n + " straight games with " + r.label + since + " ends" + line + also("also ends:", function (x) { return x.label + " in " + x.n + " straight"; }),
        sub: sub, backHtml: back, backHint: back ? "the streak's games" : undefined, live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      else { var nowS = R.nowText(c.now || []);   // v105: tonight's numbers and what the streak needs, no "N short of"
        fire(k, { type: "streak", icon: "⚠️ STREAK IN DANGER", text: p.name + " (" + team + ") — " + (nowS ? nowS + ", needs " : "needs ") + r.label + " for " + more + c.n1 + " straight games" + (clock ? ", " + clock + " left in " + when : "") + also("also at risk:", function (x) { return x.label + " (" + x.n + " straight)"; }) + satSince(p, side),
          sub: sub, backHtml: back, backHint: back ? "the streak's games" : undefined, live: true, gameId: game.id, gameTag: tag, gameScore: scr }); }
    });
    (D.streaks || []).forEach(function (s) {
      if (s.team !== sides.away && s.team !== sides.home) return;
      if (s.source === "box") return;                                   // v36: handled above
      if (s.source === "notes") return;                                 // v36: a notes run with no bar (an older file's) is not carded
      var side = s.team === sides.away ? "away" : "home", team = s.team;
      var p = (box[side] || []).find(function (x) { return x && String(x.id) === String(s.id); });
      seenMin(p);   // v118
      if (s.tests.length === 1 && s.tests[0] === "play") { playRun(s, p, side, team); return; }
      if (!p || ((p.min || 0) < 1 && !(p.starter && s.tests.indexOf("start") >= 0))) return;   // a game he doesn't play leaves a run alone
      var l = boxLine(p), k = "cc-streak-" + s.id + "-" + game.id, n1 = s.n + 1;
      // v118 (NBA Live 2026.12.24.2, its notes of 12/24 pasted by the user): this card is no longer held back or taken
      // down when one of NBA Live's own cards tells the same run (the v36 rule, which still holds for the cc-run card
      // above). NBA Live now holds its own "N STRAIGHT" card while this key is in ALERT_STORIES, ended or not,
      // whichever went up first, so there is still one card for one run and it is this one: it says where the run
      // stands on the all-time list and whose mark is next (12/23: "Stephen Curry … a made three in 109 straight games,
      // the 7th-longest …; Bogdan Bogdanović's 110 is next" was taken down at 12:30 AM for NBA Live's "109 STRAIGHT").
      // NBA Live relies on this key, on gameId and on the run being named in the text: tell its chat before changing
      // any of them (docs/NBA-LIVE.md).
      var met = R.streakMet(s.tests, l), startOnly = s.tests.length === 1 && s.tests[0] === "start";
      var place = "";
      if (s.source === "list" && Array.isArray(s.list)) {
        var above = s.list.filter(function (x) { return x.n > n1; }), passed = s.list.filter(function (x) { return x.n === s.n; });
        var rk = 1 + above.length, next = above.slice().sort(function (a, b) { return a.n - b.n; })[0];
        // v120: level with a row of the list is "tied for" (NBA Live's own card: "tied for 5th longest ever")
        var level = s.list.some(function (x) { return x.n === n1; });
        place = ", " + (level ? "tied for " : "") + (rk === 1 ? "the longest" : "the " + R.featOrd(rk) + "-longest") + (s.ever ? " ever" : " since " + (s.since || "1967-68")) + (passed.length ? ", passing " + passed.map(function (x) { return x.name + " (" + x.n + ")"; }).join(" and ") : "") + (next ? "; " + next.name + "'s " + next.n + " is next" : "");
      }
      if (met) {
        // v120: a list run says RECORD or RECORD TIED when it passes or ties the list's longest, names that run from
        // three games off, and has the list on its back (NBA Live's words for its own 20-point card, now ours)
        var isList = s.source === "list" && Array.isArray(s.list);
        var lw = isList && typeof R.listWords === "function" ? R.listWords(s.list, n1, s.n) : null;
        fire(k, { type: "streak", icon: lw && lw.title ? "🏆 STREAK EXTENDED — " + lw.title : "🔥 STREAK EXTENDED", text: p.name + " (" + team + ") — " + (startOnly ? "starts" : s.label) + " in " + n1 + " straight games" + place,
          sub: (isList ? under(l, s, lw && lw.sub) : "") || "Command Center", backHtml: isList ? runBack(s, p.name, n1) : undefined, live: live, gameId: game.id, gameTag: tag, gameScore: scr });
        return;
      }
      if (fin || (startOnly && !p.starter)) {
        fire(k, { type: "streak", icon: "🧊 STREAK ENDS", text: p.name + " (" + team + ") — his run of " + s.n + " straight games with " + s.label + " ends" + (startOnly ? " (off the bench)" : " (" + l.pts + " pts, " + l.reb + " reb, " + l.ast + " ast" + (s.tests.some(function (x) { return x && x.k === "fg3m"; }) ? ", " + l.fg3m + " 3PM" : "") + ")"),
          sub: "Command Center", live: live, gameId: game.id, gameTag: tag, gameScore: scr });
        return;
      }
      if (late) {
        var nowS = R.nowText(R.streakNow(s.tests, l));   // v105: tonight's numbers and what the streak needs, no "N short of"
        fire(k, { type: "streak", icon: "⚠️ STREAK IN DANGER", text: p.name + " (" + team + ") — " + (nowS ? nowS + ", needs " : "needs ") + s.label + " for " + n1 + " straight games" + (clock ? ", " + clock + " left in " + when : "") + satSince(p, side),
          sub: "Command Center", live: true, gameId: game.id, gameTag: tag, gameScore: scr });
      }
    });
    // v33 (the user, 11/23: San Antonio's "ACTIVE, MOST CONSECUTIVE GAMES PLAYED"): the longest runs of games played. A
    // card when he plays a round game (every 50th) or passes a name on the active list; "ends" at the final when his
    // team's box has him not playing. Not every night's game: that would be a card per player per night.
    function playRun(s, p, side, team) {
      // v118 (NBA Live's note of 12/24: "a run from the all-time list and a games-played run share that key, so a player
      // with both in one game would have one overwrite the other"): the games-played card has its own key,
      // cc-streak-gp-<player>-<game>, and cc-streak-<player>-<game> is only ever a run of a stat. It could only have
      // happened on a 50th, 100th… straight game played by a player who also has a run on an all-time list (nobody on
      // 12/24: one list, one active run, 12 games-played runs).
      var k = "cc-streak-gp-" + s.id + "-" + game.id, n1 = s.n + 1;
      // v34 (the user, 11/23): a player can get in for a few seconds and leave with 0 minutes and an empty line (Mikal
      // Bridges's debut); the play-by-play still shows him (a substitution or a play of his), so that counts too.
      var on = (p && ((p.min || 0) > 0 || p.starter || ["pts", "reb", "ast", "stl", "blk", "pf", "tpa", "fga", "fta", "to"].some(function (f) { return (Number(p[f]) || 0) > 0; })))
        || inPlays(game, s.id);
      var others = Array.isArray(s.list) ? s.list : [];
      var place = function (n) { return 1 + others.filter(function (x) { return x.n > n; }).length; };
      if (on) {
        // v34 (the user, 11/23): no card for moving up the active list: everyone on it adds one game at a time, so a
        // "pass" only says the man ahead hasn't played yet. A card on every 50th game only.
        if (n1 % 50 !== 0) { if (state.keys[k]) dropCard(k); return; }   // v127: listed out and playing after all: the card comes down
        var pl = place(n1);
        fire(k, { type: "streak", icon: "🔥 STREAK EXTENDED", text: (p && p.name || s.name) + " (" + team + ") — " + n1 + " straight games played, " + (pl === 1 ? "the longest active run in the NBA" : "the " + R.featOrd(pl) + "-longest active run"),
          sub: "Command Center", live: live, gameId: game.id, gameTag: tag, gameScore: scr });
        return;
      }
      // v128 (the user, 1/2/27, 10:36 AM, told that a player ruled out after the night's first tip gets this card only when his own
      // game goes live: "No need to create the alert after the first game has begun that day"): the card is made before the
      // night's first tip only (playRunsPre). Here, once a game is live or final, a card that is already up is kept as it is
      // (its score follows the game); a player on the report with no card gets none, at the tip or at the final.
      if (listedOut(team, s.name)) { if (state.keys[k] || (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(k))) fire(k, playRunOutCard(s, team, game, tag, scr)); return; }
      if (!fin || !(box[side] || []).length) return;      // his team's box only: a game without one says nothing
      fire(k, { type: "streak", icon: "🧊 STREAK ENDS", text: s.name + " (" + team + ") — his run of " + s.n + " straight games played ends" + (place(s.n) <= 3 ? " (" + (place(s.n) === 1 ? "the longest" : "the " + R.featOrd(place(s.n)) + "-longest") + " active run in the NBA)" : ""),
        sub: "Command Center", live: false, gameId: game.id, gameTag: tag, gameScore: scr });
    }
    (D.teamStreaks || []).forEach(function (t) {
      if (t.team !== sides.away && t.team !== sides.home) return;
      var home = t.team === sides.home, us = Number((home ? game.home : game.away).score) || 0, them = Number((home ? game.away : game.home).score) || 0;
      var st = R.teamStake(t, { opp: home ? sides.away : sides.home, home: home, us: us, them: them, final: fin, late: late });
      var k = "cc-tstreak-" + t.team + "-" + t.kind + "-" + game.id, n1 = t.n + 1;
      if (!st.atStake) { if (st.off && state.keys[k] && !state.done[k]) dropCard(k); return; }
      var src = "Command Center";
      if (st.met) fire(k, { type: "streak", icon: "🔥 TEAM STREAK EXTENDED", text: t.team + " — " + n1 + " straight " + t.label, sub: src, live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      else if (st.ended) fire(k, { type: "streak", icon: "🧊 TEAM STREAK ENDS", text: t.team + " — " + t.n + " straight " + t.label + " ends (" + us + "-" + them + ")", sub: src, live: live, gameId: game.id, gameTag: tag, gameScore: scr });
      else if (st.inDanger) fire(k, { type: "streak", icon: "⚠️ TEAM STREAK IN DANGER", text: t.team + " — " + t.n + " straight " + t.label + " on the line: " + us + "-" + them + (clock ? ", " + clock + " left in " + when : ""), sub: src, live: true, gameId: game.id, gameTag: tag, gameScore: scr });
    });
  }
  // v67 (the user, 12/6, of "CLE lost a 105-point lead to ORL" and "ORL lost a 16-point lead to CLE" at the final of a game
  // Orlando won 118-105: "no way this is true"). One update of the page's game had Orlando's score missing or 0 with
  // Cleveland at its final 105: the biggest-lead tally took it as a 105-point lead, and the final check took Orlando for the
  // loser. A score the game can't have is not read: an update where a score is missing, where one side has 0 and the other
  // SCORE_ZERO_Q1 or more in the 1st quarter (anything later), or where a side's score is SCORE_BACK or more below one
  // this page already saw (a stat correction takes back a basket or two, not ten points) is skipped whole, every check of
  // it, and the next good update is read as usual.
  var SCORE_BACK = 7, SCORE_ZERO_Q1 = 25;
  function scoreTrouble(game) {
    if (!game || (game.status !== "live" && game.status !== "final")) return null;
    var ra = game.away && game.away.score, rh = game.home && game.home.score;
    var a = Number(ra), h = Number(rh), per = Number(game.period) || 0;
    var S = state.topScore[game.id] || (state.topScore[game.id] = { away: 0, home: 0 });
    var why = null;
    if (ra == null || rh == null || ra === "" || rh === "" || !isFinite(a) || !isFinite(h)) why = "a score is missing";
    else if ((a === 0) !== (h === 0) && (per >= 2 || game.status === "final" || Math.max(a, h) >= SCORE_ZERO_Q1)) why = "one side at 0";
    else if (a <= S.away - SCORE_BACK || h <= S.home - SCORE_BACK) {
      // v89: a lower score that keeps moving is the game; the high one was the wrong read (see GUARD_MS)
      var sg = a + "|" + h, D = S.down || (S.down = { at: Date.now(), sig: sg, moves: 0 });
      if (D.sig !== sg) { D.sig = sg; D.moves++; }
      if (D.moves >= GUARD_MOVES && Date.now() - D.at >= GUARD_MS) { state.scoreLets++; state.scoreLet = { game: game.id, top: { away: S.away, home: S.home }, away: a, home: h }; S.away = a; S.home = h; S.down = null; }
      else why = "a score went down";
    } else S.down = null;
    if (why) { state.scoreSkips = (state.scoreSkips || 0) + 1; state.scoreSkip = { game: game.id, why: why, away: ra, home: rh, top: { away: S.away, home: S.home } }; return why; }
    S.away = Math.max(S.away, a); S.home = Math.max(S.home, h);
    return null;
  }
  function dropCard(key) {
    var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(key);
    if (ex && boxOffFor(ex.gameId, key)) return;          // v69: nothing built on the box comes down on a read whose box doesn't add up
    delete state.shown[key]; delete state.pending[key]; delete state.sent[key];   // v68, v70: a card taken down comes back as a new one
    if (ex) { if (ex.el) ex.el.remove(); ALERT_STORIES.delete(key); delete state.keys[key]; }
    forgetCard(key);   // v97
  }
  // v117: is a card of ours up in NBA Live (or, with no ALERT_STORIES to ask, sent and not taken down)?
  function cardUp(key) {
    if (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function") { var ex = ALERT_STORIES.get(key); return !!ex && !ex.ended; }
    return !!state.keys[key];
  }
  // v117: the foul count a standing foul-trouble card tells ("— 4th foul"), from the card itself (so a card put back
  // after a refresh is read too), else from what this page sent; null when no such card is up
  function toldFoul(key) {
    if (!cardUp(key)) return null;
    var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function" ? ALERT_STORIES.get(key) : null;
    var m = ex ? /— (\d+)(?:st|nd|rd|th) foul/.exec(String(ex.text || "")) : null;
    if (m) return Number(m[1]);
    return state.ftTold && state.ftTold[key] != null ? state.ftTold[key] : null;
  }
  function onCourtNow(game) { try { return typeof computeOnCourt === "function" ? computeOnCourt(game) : null; } catch (e) { return null; } }
  function lastOut(game, id) {
    var P = game.plays || [];
    for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && String(P[k].playerOutId) === String(id)) return P[k];
    return null;
  }
  // v7: has the play-by-play shown him on the floor in that period (a play of his, or a substitution in or out)?
  function onFloorIn(game, id, qtr) {
    var P = game.plays || [];
    for (var k = 0; k < P.length; k++) if (P[k] && P[k].qtr === qtr && (String(P[k].playerId) === String(id) || String(P[k].playerOutId) === String(id))) return true;
    return false;
  }
  // v115 (NBA Live's note of 12/23, point 5: STILL ON THE BENCH for Cooper Flagg, DAL @ GS 12/22, "usually returns by Q1 0:47,
  // out since Q1 0.6": he played the whole 1st quarter, so he was "late" 4:30 after a return time that had passed before he
  // sat; the user: "Go"): when a starter's first rest is over. He is due back at his usual return, or, when he went out
  // later than that leaves room for, after his usual rest (his usual return less his usual first exit, both medians of the
  // season's Game Flow files), counted from when he did go out; LATE_RETURN is waited on top of either. With no
  // substitution logged for his exit, or no usual first exit on file, the usual return alone, as before.
  // -> { due: seconds from the tip, rest: his usual rest in seconds when the exit moved the time by over OUT_LATE, else null }
  function returnDue(game, id, R) {
    var P = game.plays || [], outT = null;
    for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && String(P[k].playerOutId) === String(id)) { var t = playAbs(P[k]); if (t != null && (outT == null || t > outT)) outT = t; }
    var rest = R.out1 != null && R.n && R.n.out1 >= 5 && R.back > R.out1 ? R.back - R.out1 : null;
    if (outT == null || rest == null || outT + rest <= R.back) return { due: R.back + LATE_RETURN, rest: null };
    // the words change only when his exit moved the time by more than OUT_LATE: half of all exits are a little past the median
    return { due: outT + rest + LATE_RETURN, rest: outT + rest - R.back > OUT_LATE ? rest : null };
  }
  // the words for when he is usually back: by a clock time, or after his usual rest when his exit decides (v115)
  function usualBack(R, D, by, after) {
    if (D.rest == null) return by;
    var m = Math.max(1, Math.round(D.rest / 60));
    return after + " about " + m + (m === 1 ? " minute" : " minutes");
  }
  // Has he come back in at any point (a substitution with him entering)?
  // v34: does the play-by-play show him at all (a play of his, or a substitution in or out)?
  function inPlays(game, id) {
    var P = game.plays || [];
    for (var k = 0; k < P.length; k++) if (P[k] && (String(P[k].playerId) === String(id) || String(P[k].playerOutId) === String(id))) return true;
    return false;
  }
  function cameBackIn(game, id) {
    var P = game.plays || [];
    for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && String(P[k].playerId) === String(id)) return true;
    return false;
  }
  // v18: when his nth personal foul was called, from the play-by-play ("Q1 6:15"); null when the feed doesn't show it.
  // (The user, 11/16: a card read "2nd foul, end of the 1st" midway through the 2nd for a foul midway through the 1st.)
  function foulTime(game, id, n, asPlay) {
    var P = game.plays || [], mine = [];
    var twins = [];
    for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "foul" && String(P[k].playerId) === String(id) && !/tech|flagrant foul type 2 ejection|defensive 3-seconds|delay/i.test(P[k].desc || "")) (/turnover/i.test(P[k].desc || "") ? twins : mine).push(P[k]);
    // v23 (self-audit of v22, 11/18): a charge is written "offensive charge" + "offensive foul turnover". The first has no
    // "foul" in it, so NBA Live does not tag it, and v22 threw the second away: a charge was not counted at all. A turnover
    // line is the foul itself when no foul line of his stands at the same instant. Checked on 78 games, 11/7-11/17: the
    // count equals the box score for 1,733 of 1,740 players (v22: 1,704); the other 7 are fouls ESPN's feed does not have,
    // or the second player of a double foul. "Hanging techfoul" is a technical too.
    for (var t = 0; t < twins.length; t++) { var has = false; for (var m = 0; m < mine.length; m++) if (mine[m].qtr === twins[t].qtr && String(mine[m].clock) === String(twins[t].clock) && !/turnover/i.test(mine[m].desc || "")) has = true; if (!has) mine.push(twins[t]); }
    // v22 (the user, 11/18: "luka didn't get his 4th foul at the same time he got his 3rd foul"): ESPN writes an offensive
    // foul as two plays at the same instant, "offensive foul" and "offensive foul turnover". The second is the turnover,
    // not another foul; counted, it put his next foul at the time of this one and dropped the real one off the list.
    if (mine.length < n) return null;
    var num = function (x) { var q = /^OT/.test(x.qtr) ? 4 + Number(String(x.qtr).slice(2)) : Number(String(x.qtr).slice(1)), m = /^(\d+):(\d+)/.exec(String(x.clock || "")); return q * 10000 - (m ? Number(m[1]) * 60 + Number(m[2]) : Math.round(parseFloat(x.clock) || 0)); };
    mine.sort(function (a, b) { return num(a) - num(b) || (a.seqNum || 0) - (b.seqNum || 0); });
    var f = mine[n - 1];
    return f && f.qtr ? (asPlay ? f : f.qtr + " " + (f.clock || "")) : null;
  }
  function feedReached(game, qtr) { var P = game.plays || []; for (var k = 0; k < P.length; k++) if (P[k] && P[k].qtr === qtr) return true; return false; }
  /** v73: the flow checks for one game: `real` is the scoreboard's game, `view` the game as its box score saw it. */
  function flowBoth(real, view, sides, box, tag, scr) {
    if (view === real) { state.useBox = false; try { flowChecks(real, sides, box, tag, scr); } catch (e) { state.flowCheckError = String(e && e.message || e); } return; }
    state.useBox = false;   // v72: the score's cards go by the scoreboard, and their second read is a scoreboard read
    try { flowChecks(real, sides, box, tag, scr, "score"); } catch (e) { state.flowCheckError = String(e && e.message || e); }
    state.useBox = true;    // v73: the plays' cards go by boxAt, and their second read is a new boxAt
    try { flowChecks(view, sides, box, tag, scr, "plays"); } catch (e) { state.flowCheckError = String(e && e.message || e); }
    state.useBox = false;
  }
  // v73 (NBA Live's session, 12/7, on v72 with its summary answer one update behind the scoreboard: "cc-ret-…-h1 (Bane)
  // … said STILL ON THE BENCH for one update, then 'is back in, Q2 6:00'. The plays with their return were one read
  // behind the clock… Suggest timing these by boxAt as well, and keeping the scoreboard only for cards built on the score
  // alone"). `part` splits the checks: "plays" is the ones read from the players' rows and the plays (foul trouble,
  // fouling out, the rotation watch, full halves and games) and gets the game as its box score saw it; "score" is the
  // rest (quarters and halves, the looked-up game states, leads) and gets the scoreboard's game. No part: all of them
  // on one game, as before (a game with no boxAt).
  function flowChecks(game, sides, box, tag, scr, part) {
    var F0 = state.flow;
    if (!F0) return;
    var doPlays = part !== "score", doScore = part !== "plays";
    // v82 (the user, 12/11: "Cup championship should not be treated like a regular season game. The only single game stat
    // comparisons should be to previous nba cup championships."): in a game that counts for nothing, this function keeps
    // the cards about the game itself (foul trouble, a foul-out, the rotation, a player who hasn't sat) and says nothing
    // that sets tonight beside the season: no season-best quarter or half, no "his 2nd foul-out this season", no "the 3rd
    // full game by any player this season", no ALMOST NEVER, no lead cards (their words are the season's lost leads).
    var unc = uncounted(game, sides), ssn = function (t) { return unc ? "" : " · " + t; };
    // A later build can already hold tonight's game: never measure it against itself.
    var mine = function (x) { return String(x.gameId) !== String(game.id); };
    var mine2 = function (id) { return String(id) !== String(game.id); };
    var F = Object.assign({}, F0, { quarters: (F0.quarters || []).filter(mine), halves: (F0.halves || []).filter(mine), teamQuarters: (F0.teamQuarters || []).filter(mine), leads: {} });
    Object.keys(F0.leads || {}).forEach(function (t) { var x = F0.leads[t]; F.leads[t] = { gp: x.gp, blown: (x.blown || []).filter(mine), comebacks: (x.comebacks || []).filter(mine) }; });
    // The moment a card first fired, so its clock doesn't run on as NBA Live refreshes it.
    // A foul's time: a break between periods reads "at halftime" / "end of the 1st", not "to open".
    var foulClock = function (t) { var q = t / QTR; return t > 0 && t <= 4 * QTR && q === Math.round(q) ? (q === 2 ? "at halftime" : "end of the " + ["1st", "2nd", "3rd", "4th"][q - 1]) : clockAt(t); };
    var at = function (key) { return state.firstAt[key] || (state.firstAt[key] = live ? foulClock(now) : ""); };
    // In a blowout starters sit by design: no rotation cards then.
    var margin = Math.abs((Number(game.away && game.away.score) || 0) - (Number(game.home && game.home.score) || 0));
    var BLOWOUT = 25;
    var live = game.status === "live", per = Number(game.period) || 0;
    var now = live ? elapsedNow(game) : null;
    var court = live && doPlays ? onCourtNow(game) : null;   // v73: who is on the floor is only asked for the plays' cards, as of their game
    var ahead = live && doPlays ? clockAhead(game) : 0;      // v80: a clock minutes past the newest play: nothing is measured against it
    // v80: a rotation card whose own moment is still to come on the clock as it now reads was put up on a clock that has gone back
    var early = function (key, need) {
      if (!CLOCK_ON || !live || need == null || !clockRead(game) || now >= need - CLOCK_BACK) return;
      var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(key);
      if (!ex || ex.ended) return;
      state.clockDrops++; delete state.done[key]; dropCard(key);
    };
    var stl = function (pairs) { return typeof fmtAlertStatLine === "function" ? statLineOf(pairs) : ""; };
    // v19 (the user, 11/16: "the command center alerts feel pinned to the top when most should filter in
    // chronologically… when a player got in foul trouble doesn't meet that threshold"): NBA Live sorts by tier before
    // time, and every season card had been sent as a "milestone" (its top tier). Now a season card is routine
    // ("streak": it files in by when it happened) unless it says otherwise: `rare` for the ones that almost never
    // happen, "clutch" for a lead lost.
    var base = function (extra) { return Object.assign({ type: "streak", live: live, gameId: game.id, gameTag: tag, gameScore: scr }, extra); };
    var rare = function (extra) { return base(Object.assign({ type: "milestone" }, extra)); };
    // v88 (the user, 12/16, of LAL's 49-point 1st quarter and Luka Doncic's 34-point 1st half, both stamped late in the 2nd
    // quarter: "these are still locked at top and the third quarter is almost over"): a season-best card for a quarter or
    // half that is over is settled. Its header keeps the score it first showed and it is marked `hold`, so the running score
    // no longer sends it again (each send let NBA Live stamp it afresh and keep it on top); and SETTLED_MS after its words
    // last changed it is routine ("streak": it files in by its time) instead of "milestone", NBA Live's top tier.
    var settled = function (key, over, card) {
      state.settled = state.settled || {};
      if (!over) { delete state.settled[key]; return card; }
      var s = state.settled[key];
      if (!s || s.text !== card.text) s = state.settled[key] = { text: card.text, at: Date.now(), gameScore: card.gameScore };
      return Object.assign({}, card, { gameScore: s.gameScore, hold: true, type: Date.now() - s.at >= SETTLED_MS ? "streak" : card.type });
    };
    var through = F.games ? " (" + F.games + " games through last night, and tonight's)" : "";
    var S = seasonLists();
    // v18: is this starter sitting past his usual first-half return with two or more fouls? (Then the fouls are why.)
    var FT_FLOOR = 3;   // v121: his number
    var benchFor = function (p) {
      if (!live || ahead || per > 2 || !p || !p.starter || (Number(p.pf) || 0) < 2 || !court) return null;
      var sd = (box.away || []).indexOf(p) >= 0 ? "away" : "home";
      if (!court[sd] || court[sd].has(p.id) || court[sd].has(String(p.id))) return null;
      var R = (F.rotation || {})[p.id];
      if (!R || (R.starts || 0) < 5 || R.back == null || !R.n || R.n.back < 5 || now >= 2 * QTR || cameBackIn(game, p.id)) return null;
      var D = returnDue(game, p.id, R);   // v115
      if (now < D.due) return null;
      var out = lastOut(game, p.id);
      return { since: out ? (out.qtr || "") + " " + (out.clock || "") : "", usual: usualBack(R, D, "usually back by " + clockAt(R.back), "usually back after") };
    };
    var benchNote = function (p) { var b = benchFor(p); return b ? " · on the bench" + (b.since.trim() ? " since " + b.since.trim() : "") + " (" + b.usual + ")" : ""; };
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home, opp = side === "away" ? sides.home : sides.away;
      // 1. Quarters and halves among the season's best.
      var lastQ = game.status === "final" ? 4 : Math.min(per, 4);
      if (doScore && !unc) (box[side] || []).forEach(function (p) {
        if (!p || !p.id || (p.min || 0) < 1) return;
        var name = p.name || ("#" + p.id);
        var q = (p.qtrPts || []).slice(0, 4).map(function (v) { return Math.min(Number(v) || 0, Number(p.pts) || 0); });
        for (var k = 1; k <= lastQ; k++) {
          var v = q[k - 1] || 0;
          var ownQ = (function (k) { return function (x) { return x.tonight && x.id === String(p.id) && x.q === k; }; })(k);
          var othersQ = S.quarters.filter(function (x) { return !ownQ(x); });
          if (v < Q_MIN || placeOnList(othersQ, v) > SEASON_TOP) continue;
          // v60: a season-best quarter or half is something achieved: "milestone" (rare()), which NBA Live (v2026.12.05) holds
          // on top for 10 minutes from the play; it was "streak" since v19.
          // v9: while NBA Live's own card for this quarter is up and carries the season place, there is no second card.
          // Once NBA Live has dissolved its card (two quarters on), ours waits for the final rather than pop in mid-game.
          var sqKey = "cc-sq-" + p.id + "-" + k, theirs = "qexp-" + game.id + "-" + p.id + "-" + k;
          if (state.decorated[theirs] && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(theirs)) { state.merged[sqKey] = 1; dropCard(sqKey); continue; }
          if (state.merged[sqKey] && live) continue;
          fire(sqKey, settled(sqKey, !live || k < per, rare({ icon: "📅 SEASON-BEST QUARTER",
            text: name + " (" + team + ") — " + v + " points in the " + qName(k) + ": " + placeText(othersQ, v, "in a quarter") + (function (e) { return e ? "; " + e : ""; })(sinceQuarter(k, v, othersQ)),
            backHtml: seasonBack("📅 This season · points in a quarter", S.quarters, ownQ, qRow, 10, allTime(k === 1 ? [["quarter", "NBA record"], ["firstQuarter", "1st-quarter record"]] : [["quarter", "NBA record"]])),
            statLine: stl([[v, "PTS IN Q" + k]]), sub: "Command Center" })));
        }
        [[1, 2], [3, 4]].forEach(function (h, j) {
          if (lastQ < h[0]) return;
          var v = (q[h[0] - 1] || 0) + (q[h[1] - 1] || 0);
          var ownH = function (x) { return x.tonight && x.id === String(p.id) && x.h === j + 1; };
          var othersH = S.halves.filter(function (x) { return !ownH(x); });
          if (v < H_MIN || placeOnList(othersH, v) > SEASON_TOP) return;
          fire("cc-sh-" + p.id + "-" + (j + 1), settled("cc-sh-" + p.id + "-" + (j + 1), !live || per > h[1], rare({ icon: "📅 SEASON-BEST HALF",
            backHtml: seasonBack("📅 This season · points in a half", S.halves, ownH, hRow, 10, allTime(j ? [["half", "NBA record"]] : [["half", "NBA record"], ["firstHalf", "1st-half record"]])),
            text: name + " (" + team + ") — " + v + " points in the " + (j ? "2nd" : "1st") + " half" + (live && per <= h[1] ? " so far" : "") + ": " + placeText(othersH, v, "in a half"),
            statLine: stl([[v, "PTS IN " + (j ? "2ND" : "1ST") + " HALF"]]), sub: "Command Center" })));
        });
      });
      var ls = (game[side] && game[side].linescores) || [];
      for (var k = 1; doScore && !unc && k <= lastQ; k++) {
        var tv = Number(ls[k - 1]) || 0;
        var ownT = (function (k) { return function (x) { return x.tonight && x.team === team && x.gameId === String(game.id) && x.q === k; }; })(k);
        var othersT = S.teamQuarters.filter(function (x) { return !ownT(x); });
        if (tv < TQ_MIN || placeOnList(othersT, tv) > TEAM_TOP) continue;
        fire("cc-tq-" + game.id + "-" + team + "-" + k, settled("cc-tq-" + game.id + "-" + team + "-" + k, !live || k < per, rare({ icon: "📅 SEASON-BEST TEAM QUARTER",
          backHtml: seasonBack("📅 This season · team points in a quarter", S.teamQuarters, ownT, qRow, 10, allTime([["teamQuarter", "NBA record"]])),
          text: team + " — " + tv + " points in the " + qName(k) + " vs " + opp + ": " + placeText(othersT, tv, "by a team in a quarter"),
          statLine: stl([[tv, "TEAM PTS IN Q" + k]]), sub: "Command Center" })));
      }
      // 2. Foul trouble (live): more fouls than the period number, the coaching rule of thumb Game Flow uses.
      if (!doPlays) return;
      (box[side] || []).forEach(function (p) {
        if (!p || !p.id || (!live && !(Number(p.pf) >= 6))) return;
        var pf = Number(p.pf) || 0, name = p.name || ("#" + p.id);
        var R = (F.rotation || {})[p.id], Fo0 = (F.fouls || {})[p.id];
        var Fo = !Fo0 ? { trouble: 0, out: 0, gp: R ? R.gp : 0 } : !Fo0.outIn ? Fo0 : {   // tonight's own game, if a later build has it, comes out
          gp: Fo0.gp - ((Fo0.troubleIn || []).concat(Fo0.outIn).some(function (x) { return String(x) === String(game.id); }) ? 1 : 0),
          trouble: (Fo0.troubleIn || []).filter(mine2).length, out: Fo0.outIn.filter(mine2).length };
        // v8 (the user, 11/15): tonight's starters, players who start half their games or more, and 25.0 minutes a game or more.
        // v62 (the user, 12/5: "spot starts don't count but regular starters do"): starting tonight alone isn't enough.
        var regular = !!(R && R.gp >= 3 && ((R.starts || 0) * 2 >= R.gp || (R.mpg || 0) >= 25));
        // v117 (NBA Live's note of 12/23 on v116, pasted by the user: RJ Barrett's card said "4th foul, Q3 5:15" for 25 minutes
        // on 12/22 while his box score had 3; ESPN's box went from 2 to 4 in one answer at 8:52:29 PM and back to 3 at
        // 9:01:57 PM. "a foul card is not corrected when ESPN takes a foul back … when his pf is below the card's count on
        // two reads in a row, take the card down, or reword it if the lower count is still foul trouble"; and "clearing
        // that stored time when the card is taken down" so a later real foul of that number gets its own time). One read
        // with fewer fouls changes nothing (v68); the second in a row takes the card down, or lets it be written again
        // below with the lower count when that is still foul trouble, and the time and clock kept for the foul it told
        // are forgotten. A foul-out the box score takes back comes down the same way. ?cchold=off acts on the first read.
        if (live) {
          var foKey = "cc-fo-" + p.id + "-" + game.id, ftKey0 = "cc-ft-" + p.id + "-" + game.id, low = (state.ftLow = state.ftLow || {});
          var second = function (key, claim) { return !HOLD_ON || confirmed(low, key, claim, game.id); };
          if (pf < 6 && cardUp(foKey)) { if (second(foKey, "under 6")) { dropCard(foKey); dropStamp(foKey); delete state.firstAt[foKey]; } }
          else delete low[foKey];
          var told = toldFoul(ftKey0);
          if (told != null && pf < told) {
            if (!second(ftKey0, "under " + told)) return;                      // the card stands as it is on this read
            dropStamp(ftKey0); delete state.firstAt["cc-ft-" + p.id + "-" + told]; if (state.ftTold) delete state.ftTold[ftKey0];
            if (!(regular && per >= 1 && pf >= FT_FLOOR && (pf > Math.min(per, 4) || benchFor(p)))) { dropCard(ftKey0); delete state.ftNote[game.id + "|" + p.id]; return; }
          } else delete low[ftKey0];
        }
        if (pf >= 6) {
          // v116: its words change when the play comes in ("fouled out Q4 2:05" to "fouled out, Q4 2:10"); the time does not
          fire("cc-fo-" + p.id + "-" + game.id, base({ icon: "🚫 FOULED OUT", stage: "out",
            text: name + " (" + team + ") — fouled out" + (foulTime(game, p.id, 6) ? ", " + foulTime(game, p.id, 6) : at("cc-fo-" + p.id + "-" + game.id) ? " " + at("cc-fo-" + p.id + "-" + game.id) : "") + ssn(Fo.out ? "his " + ord(Fo.out + 1) + " foul-out this season" : "his first foul-out this season"),
            statLine: "", sub: "Command Center" }));
          return;
        }
        // v18 (the user, 11/16: "alex sarr in foul trouble means that's why he's not in… so both alerts aren't active"):
        // in the first half a starter with two or more fouls who is sitting past his usual return is on the bench for
        // the fouls. That is this card, with where he has been since; the bench card is not fired for him.
        // v74 (NBA Live's session, 12/7: Sabonis's card took "on the bench since Q1 5:05 (usually back by Q2 10:53)"
        // on v72 and "keeps it to the final", though he came back at Q2 6:12): the note says where he is now, so it
        // comes off when he is back in, or when the half it is about is over. A card that carried the note is written
        // once more without it; before, a card whose fouls no longer outran the period was never written again.
        var sitting = benchFor(p), noteKey = game.id + "|" + p.id, noted = !!state.ftNote[noteKey];
        if (ahead && noted) return;   // v80: where he is can't be read on this clock: the card and its note stay as they are
        // v121 (the user, 12/26, 2:05 PM, after NBA Live's count of the season's cards: 151 of 488 first went up at 2 fouls and
        // 4% of those players fouled out: "move the alerts to 3 fouls baseline"; and of a starter sitting on 2 fouls past his
        // usual return, "no to needing the on bench if they are technically in foul trouble with 2 fouls"): no card under
        // FT_FLOOR fouls. The season's count on the card and the pre-game FOUL WATCH card keep their rule ("can leave the foul
        // watch card as is"). A starter sitting on 2 fouls in the first half gets neither this card nor STILL ON THE BENCH.
        if (pf < FT_FLOOR) {
          // a card that told a foul under the floor, kept from a version before v121 through a refresh, comes down
          var k121 = "cc-ft-" + p.id + "-" + game.id;
          if (cardUp(k121)) { dropCard(k121); dropStamp(k121); if (state.ftTold) delete state.ftTold[k121]; delete state.ftNote[game.id + "|" + p.id]; }
          return;
        }
        if (!live || !regular || per < 1 || (pf <= Math.min(per, 4) && !sitting && !noted)) {
          // v122 (the user, 12/26, 6:58 PM, of Keyonte George's card, "3rd foul, Q2 3:07", still live in the 4th quarter:
          // "the game is in the 4th quarter, so the foul trouble no longer applies"): a card whose fouls no longer outrun
          // the period ends, on the second read in a row that says so. Before, it was left standing and live to the final.
          // A later foul that outruns the period again sends the card anew.
          if (live && regular && per >= 1 && toldFoul(ftKey0) != null && second(ftKey0 + ":over", "over in " + per)) {
            delete state.sent[ftKey0]; if (state.ftTold) delete state.ftTold[ftKey0];
            endKept(ftKey0, name + " (" + team + ") — foul trouble over: " + pf + " fouls in " + (per > 4 ? "overtime" : "the " + ord(per) + " quarter"));
          }
          return;
        }
        if (low) delete low[ftKey0 + ":over"];
        if (sitting) state.ftNote[noteKey] = 1; else delete state.ftNote[noteKey];
        state.ftShown[game.id + "|" + p.id] = per;
        // v19 (the user, 11/16: "the text in the foul trouble alerts is too much. the details can go on the back of the
        // card"): the front says who, which foul and when; the season count, tonight's line and the rule are on the back.
        // The card is filed at the time of the foul itself.
        // v116 (NBA Live's note of 12/23, point 6: "on 12/21 several [foul cards came] back with times about a minute off"):
        // the box score has a foul a read before the plays do, so the card was sent once with the moment it was seen and
        // again, when the play came in, with the play's own time, and a refresh put it back with the second. A foul card
        // now keeps the time it was first sent with for as long as it tells the same foul (kept in the browser beside the
        // other cards' times, under "stage foul <n>"); his next foul is a new moment and a new time.
        var ftKey = "cc-ft-" + p.id + "-" + game.id, ftWords = "stage foul " + pf, ftHad = null;
        try { ftHad = stampStore()[ftKey]; } catch (e) { ftHad = null; }
        if (!(ftHad && ftHad[0] === ftWords && typeof ftHad[1] === "number")) ftHad = null;
        if (ftHad && !state.firstAt["cc-ft-" + p.id + "-" + pf]) state.firstAt["cc-ft-" + p.id + "-" + pf] = foulClock(ftHad[1]);   // a fresh page: the clock it said, not this read's
        var fp = foulTime(game, p.id, pf, true), when = fp ? fp.qtr + " " + (fp.clock || "") : at("cc-ft-" + p.id + "-" + pf);
        var season = Fo.trouble ? "In early foul trouble in " + Fo.trouble + " of " + (Fo.gp || "?") + " games this season" + (Fo.out ? ", fouled out " + (Fo.out === 1 ? "once" : Fo.out + " times") : "") : "First time in early foul trouble this season" + (Fo.gp ? " (" + Fo.gp + " games)" : "");
        // v20 (the user, 11/16: "why am i told how many points he has? this is a foul trouble alert" and "redundancy
        // telling me he has 4 fouls twice"): the back holds only fouls: when each of tonight's came, the season, the rule.
        var times = []; for (var fn = 1; fn <= pf; fn++) { var ftm = foulTime(game, p.id, fn); if (ftm) times.push(ftm); }
        // v22 (the user, 11/18: "no need for the explainer line on the bottom"): the rule itself is no longer printed.
        var rows = (times.length === pf && pf > 1 ? ["Tonight's fouls: " + times.join(" · ")] : []).concat([season]);
        var ft = { icon: "⚠️ FOUL TROUBLE", text: name + " (" + team + ") — " + ord(pf) + " foul, " + when + benchNote(p),
          statLine: "", sub: "Command Center · " + (Fo.trouble ? Fo.trouble + " of " + (Fo.gp || "?") + " games this season" : "first time this season"),
          backHint: "tonight's fouls",   // v122 (the user, 12/26, 7:24 PM: "please relabel"): the front read "tap for all-time"
          backHtml: '<div class="alert-back-title">' + escH("⚠️ Foul trouble · " + name) + "</div>" + rows.map(function (r) { return '<div class="alert-back-play">' + escH(r) + "</div>"; }).join("") };
        if (ftHad) { ft.t = ftHad[1]; if (typeof ftHad[2] === "number") ft.wt = ftHad[2]; }
        else if (fp && typeof playToAbsT === "function") { var ft0 = playToAbsT(fp); if (typeof ft0 === "number") { ft.t = ft0; if (fp.wallClock) ft.wt = fp.wallClock; if (typeof fp.wallClock === "number") putStamp(ftKey, ftWords, ft0, fp.wallClock); } }
        if (ft.t == null) ft.stage = "foul " + pf;   // no play yet: fire() gives it this read's time and keeps it under the same words
        (state.ftTold = state.ftTold || {})[ftKey] = pf;   // v117: the count this card tells
        fire(ftKey, base(ft));
      });
      // 3. Rotation watch (live): a starter still out well past his usual return, or not out for the 3rd.
      // A regular reserve still waiting 3+ minutes past his usual first check-in (DNP or injury news often follows).
      // 0.61 (the user, 11/13: "the alert should go inactive once he returns"): a rotation card ends when he checks in.
      // v68 (the 12/7 stress audit): with no play list, who came back can't be read, so no rotation card is made or ended
      var hasPlays = Array.isArray(game.plays) && game.plays.length > 0;
      if (live && court && court[side] && hasPlays) (box[side] || []).forEach(function (p) {
        if (!p || !p.id) return;
        var onNow = court[side].has(p.id) || court[side].has(String(p.id));
        if (!onNow) return;
        ["cc-in-" + p.id + "-" + game.id, "cc-ret-" + p.id + "-" + game.id + "-h1", "cc-ret-" + p.id + "-" + game.id + "-h2"].forEach(function (k) {
          var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(k);
          if (!ex || ex.ended || typeof endStory !== "function") return;
          state.done[k] = 1;
          delete state.sent[k];   // v70
          // v83 (NBA Live's watch of the Cup Championship, 12/11, pasted by the user: an ended card read "Jordan Walsh (BOS)
          // is back in, Q2 0:03 · hasn't come back in · usually returns by Q2 6:08", "with both phrases at once"): the ended
          // card keeps what is still true (when he usually returns or checks in; that he didn't start the 3rd) and drops
          // "hasn't come back in" / "hasn't played yet" with its foul count. A reserve who had not played "checked in".
          // v101: the time is the substitution's own when the plays have it (a page opened at the break said "is back
          // in, to open the 3rd quarter" for a return at Q2 4:47), else this read's clock, as before.
          var kept = rotationKept(ex.text), inAt = cameInAt(game, p.id, /-h2$/.test(k));
          endKept(k, (p.name || ("#" + p.id)) + " (" + team + ") " + (/^cc-in-/.test(k) ? "checked in, " : "is back in, ") + clockAt(inAt != null && inAt <= now ? inAt : now) + (kept ? " · " + kept : ""));
        });
      });
      // v80: the clock has gone back to before a card's own moment: the card comes down (and can come again in its time)
      if (live && hasPlays) (box[side] || []).forEach(function (p) {
        if (!p || !p.id) return;
        var R = (F.rotation || {})[p.id];
        if (!R) return;
        early("cc-in-" + p.id + "-" + game.id, R.in1 == null ? null : R.in1 + LATE_IN);
        early("cc-ret-" + p.id + "-" + game.id + "-h1", R.back == null ? null : returnDue(game, p.id, R).due);   // v115
        early("cc-ret-" + p.id + "-" + game.id + "-h2", 2 * QTR + 60);
      });
      // v123 (the user, 12/26, 9:32 PM, of John Collins's STILL ON THE BENCH and NOT OUT FOR THE 3RD cards both live on top
      // of the panel in the 3rd quarter, he having left 33 seconds into the game: "are the two john collins alerts suppose to
      // be locked at the top?"; "yes to both"): a rotation card is about its half or its quarter and ends with it. The
      // first-half card ends once the plays have reached the 3rd quarter, the 3rd-quarter card once they have reached the
      // 4th, each with the words it had. A check-in still ends either sooner (the loop above, "is back in").
      if (live && hasPlays && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function" && typeof endStory === "function") (box[side] || []).forEach(function (p) {
        if (!p || !p.id) return;
        [["-h1", "Q3"], ["-h2", "Q4"]].forEach(function (x) {
          var k = "cc-ret-" + p.id + "-" + game.id + x[0], ex = ALERT_STORIES.get(k);
          if (!ex || ex.ended || !feedReached(game, x[1])) return;
          state.done[k] = 1; delete state.sent[k];
          endKept(k, ex.text);
        });
      });
      if (live && court && court[side] && hasPlays && !ahead && margin < BLOWOUT) (box[side] || []).forEach(function (p) {
        if (!p || !p.id || p.starter || (p.min || 0) >= 1) return;
        if (court[side].has(p.id) || court[side].has(String(p.id))) return;
        var R = (F.rotation || {})[p.id];
        if (!R || R.in1 == null || !R.n || R.n.in1 < 5 || R.n.in1 < 0.7 * (R.gp - (R.starts || 0))) return;
        if ((R.mpg || 0) < IN_MPG || listedOut(team, p.name || R.name)) return;   // v62
        // v102 (the 12/21 audit, finding 4; the user, 12/21: "All in your preferred order"): not for a reserve who is out
        // of the rotation already: one who did not play in his team's last IN_SAT games (flowstats.json rotation `sat`).
        // Twelve nights, 12/6 to 12/20: 17 of 58 cards were for such a player, Royce O'Neale in seven straight Charlotte
        // games he never played in. The number is Claude's (asked of him twice, no answer yet): his to move.
        if ((R.sat || 0) >= IN_SAT) return;
        if (now < R.in1 + LATE_IN || now >= 2 * QTR) return;
        var name = p.name || ("#" + p.id);
        fire("cc-in-" + p.id + "-" + game.id, base({ hold: true, icon: "🔄 HASN'T CHECKED IN",
          text: name + " (" + team + ") hasn't played yet · usually checks in by " + clockAt(R.in1) + " (median of " + R.n.in1 + " games off the bench)",
          statLine: stl([[0, "MIN"]]), sub: "Command Center" }));
      });
      if (live && court && court[side] && hasPlays && !ahead && margin < BLOWOUT) (box[side] || []).forEach(function (p) {
        if (!p || !p.id || !p.starter || (p.min || 0) < 1) return;
        if (court[side].has(p.id) || court[side].has(String(p.id))) return;
        var R = (F.rotation || {})[p.id];
        if (!R || (R.starts || 0) < 5) return;
        var name = p.name || ("#" + p.id), pf = Number(p.pf) || 0;
        var why = pf > Math.min(per, 4) ? " (" + pf + " fouls)" : "";
        var out = lastOut(game, p.id), outText = out ? " · out since " + (out.qtr || "") + " " + (out.clock || "") : "", due = null;
        // v7: not for a starter who already came back and is on a second rest.
        if (per <= 2 && (pf >= 2 || state.ftShown[game.id + "|" + p.id])) { dropCard("cc-ret-" + p.id + "-" + game.id + "-h1"); }   // v18: the foul-trouble card says it
        else if (per <= 2 && R.back != null && R.n && R.n.back >= 5 && R.n.back >= 0.6 * R.starts && now < 2 * QTR && !cameBackIn(game, p.id) && now >= (due = returnDue(game, p.id, R)).due) {
          // v115: a starter who went out later than usual is measured from his exit, and the card says his usual rest
          fire("cc-ret-" + p.id + "-" + game.id + "-h1", base({ hold: true, icon: "🔄 STILL ON THE BENCH",
            text: name + " (" + team + ") hasn't come back in" + why + " · " + usualBack(R, due, "usually returns " + (R.back % QTR === 0 ? clockAt(R.back) : "by " + clockAt(R.back)), "usually back after") + " (median of " + (due.rest == null ? R.n.back : Math.min(R.n.back, R.n.out1)) + " starts)" + outText,
            statLine: stl([[Math.round(p.min || 0), "MIN"], [p.pts || 0, "PTS"]]), sub: "Command Center" }));
        }
        // v7: only if the play-by-play has reached the 3rd and hasn't shown him on the floor in it. Before, a starter who
        // opened the 3rd and sat inside its first six minutes got this card ("didn't start the 3rd · out since Q3 6:53").
        if (per === 3 && now >= 2 * QTR + 60 && now < 2 * QTR + 360 && (R.open3 || 0) >= 0.8 * R.starts && R.starts >= 5 && feedReached(game, "Q3") && !onFloorIn(game, p.id, "Q3")) {
          fire("cc-ret-" + p.id + "-" + game.id + "-h2", base({ hold: true, icon: "🔄 NOT OUT FOR THE 3RD",
            text: name + " (" + team + ") didn't start the 3rd quarter" + why + " · he opened the 3rd in " + R.open3 + " of " + R.starts + " starts this season" + outText,
            statLine: stl([[Math.round(p.min || 0), "MIN"], [p.pts || 0, "PTS"]]), sub: "Command Center" }));
        }
      });
    });
    // v15 (the user, 11/16: "checking for players who play full halves (rare) and full games (almost never)… start
    // alerting in the final five minutes if that player hasn't exited the game yet"). A starter with no substitution out
    // in the play-by-play, on the floor now, with box minutes that agree: from 5:00 left in the 4th (and through any
    // overtime) for the game; in the last two minutes of a half for that half. The card ends when he comes out.
    var FULL0 = F0.full || {}, FULL = { halves: (FULL0.halves || []).filter(mine), games: (FULL0.games || []).filter(mine), fives: (FULL0.fives || []).filter(mine) };
    var hasSubs = (game.plays || []).some(function (x) { return x && x.badge === "sub"; });
    var subIn = function (id, qs) { var P = game.plays || []; for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && qs.indexOf(P[k].qtr) >= 0 && String(P[k].playerId) === String(id)) return true; return false; };
    var subOut = function (id, qs) { var P = game.plays || []; for (var k = 0; k < P.length; k++) if (P[k] && P[k].badge === "sub" && (!qs || qs.indexOf(P[k].qtr) >= 0) && String(P[k].playerOutId) === String(id)) return P[k]; return null; };
    var mmss = function (t) { return Math.floor(t / 60) + ":" + String(Math.round(t % 60)).padStart(2, "0"); };
    var seasonGames = F0.games || 0;
    var fullGamesText = FULL.games.length ? FULL.games.length + " full game" + (FULL.games.length > 1 ? "s" : "") + " this season (last: " + FULL.games[0].name + ", " + md(FULL.games[0].date) + ")" : "nobody has played a full game this season (" + seasonGames + " games)";
    var fullHalvesText = FULL.halves.length ? FULL.halves.length + " full hal" + (FULL.halves.length > 1 ? "ves" : "f") + " by any player this season (last: " + FULL.halves[0].name + ", " + md(FULL.halves[0].date) + ")" : "nobody has played a full half this season (" + seasonGames + " games)";
    if (doPlays) ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home;
      var roster = (box[side] || []).filter(function (p) { return p && p.id; });
      // Cards already up: he came out, or the game ended with him still in.
      roster.forEach(function (p) {
        [["cc-iron-" + p.id + "-" + game.id, null, "the game"], ["cc-ironh-" + p.id + "-" + game.id + "-1", ["Q1", "Q2"], "the first half"], ["cc-ironh-" + p.id + "-" + game.id + "-2", ["Q3", "Q4"], "the second half"]].forEach(function (c) {
          var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(c[0]);
          if (!ex || ex.ended || typeof endStory !== "function") return;
          var out = subOut(p.id, c[1]);
          if (out) { state.done[c[0]] = 1; delete state.sent[c[0]]; endKept(c[0], (p.name || ("#" + p.id)) + " (" + team + ") came out at " + (out.qtr || "") + " " + (out.clock || "") + " · he had played all of " + c[2] + " until then"); }
        });
      });
      if (!hasSubs) return;                                   // no substitutions in the feed: nothing can be said
      var agree = function (p, sec) { return (Number(p.min) || 0) >= sec / 60 - 2; };
      if (live && court && court[side] && !ahead) {   // v80: not on a clock minutes past the newest play
        var onNow = function (p) { return court[side].has(p.id) || court[side].has(String(p.id)); };
        // The whole game.
        if (per >= 4 && now >= 4 * QTR - IRON_GAME) roster.forEach(function (p) {
          if (!p.starter || !onNow(p) || subOut(p.id, null) || !agree(p, now)) return;
          fire("cc-iron-" + p.id + "-" + game.id, rare({ icon: "🦾 HASN'T LEFT THE GAME",
            text: (p.name || ("#" + p.id)) + " (" + team + ") has played every second so far (" + mmss(now) + ")" + (per > 4 ? ", overtime included" : "") + ssn(fullGamesText),
            statLine: stl([[Math.round(p.min || 0), "MIN"], [p.pts || 0, "PTS"]]), sub: "Command Center" }));
        });
        // A half: the last two minutes of the 2nd or 4th quarter.
        [[2, ["Q1", "Q2"], "first", 0], [4, ["Q3", "Q4"], "second", 2 * QTR]].forEach(function (h) {
          if (per !== h[0] || now < h[0] * QTR - IRON_HALF) return;
          var whole = roster.filter(function (p) {
            if (!onNow(p) || subOut(p.id, h[1])) return false;
            return h[0] === 2 ? p.starter && agree(p, now) : feedReached(game, "Q3") && !subIn(p.id, h[1]) && onFloorIn(game, p.id, "Q3");
          });
          var sofar = mmss(now - h[3]);
          if (whole.length >= 5) {
            fire("cc-iron5-" + team + "-" + game.id + "-" + h[0], base({ icon: "🦾 SAME FIVE ALL HALF",
              text: team + " have played the same five for the whole " + h[2] + " half so far (" + sofar + "): " + whole.map(function (p) { return p.name; }).join(", ") + ssn(FULL.fives.length ? FULL.fives.length + " time" + (FULL.fives.length > 1 ? "s" : "") + " a team has done it this season" : "no team has done it this season (" + seasonGames + " games)"),
              statLine: "", sub: "Command Center" }));
            return;
          }
          whole.forEach(function (p) {
            if (state.keys["cc-iron-" + p.id + "-" + game.id] && !state.done["cc-iron-" + p.id + "-" + game.id]) return;   // the full-game card says more
            fire("cc-ironh-" + p.id + "-" + game.id + "-" + (h[0] === 2 ? 1 : 2), base({ icon: "🦾 HASN'T SAT THIS HALF",
              text: (p.name || ("#" + p.id)) + " (" + team + ") has played the whole " + h[2] + " half so far (" + sofar + ")" + ssn(fullHalvesText),
              statLine: stl([[Math.round(p.min || 0), "MIN"], [p.pts || 0, "PTS"]]), sub: "Command Center" }));
          });
        });
      }
      // The game is over and he never came out.
      if (game.status === "final") roster.forEach(function (p) {
        var k = "cc-iron-" + p.id + "-" + game.id;
        if (!state.keys[k] || state.done[k] || subOut(p.id, null)) return;
        fire(k, rare({ icon: "🦾 FULL GAME",
          text: (p.name || ("#" + p.id)) + " (" + team + ") played every second of the game (" + Math.round(p.min || 0) + " minutes)" + ssn(FULL.games.length ? "the " + ord(FULL.games.length + 1) + " full game by any player this season" : "the first full game by any player this season (" + seasonGames + " games before tonight)"),
          statLine: stl([[Math.round(p.min || 0), "MIN"], [p.pts || 0, "PTS"]]), sub: "Command Center" }));
      });
    });
    if (!doScore) return;   // v73: everything below is built on the score alone
    if (unc) return;        // v82: ALMOST NEVER and the lead cards are the season's numbers
    // v15: a game state with a record someone looked up over many seasons (tonight.json `situations`), once a game.
    var a0 = Number(game.away && game.away.score) || 0, h0 = Number(game.home && game.home.score) || 0;
    // v124 (the user, 12/30, of the road-100-before-50 card still live with SAC at 64: "i think the almost never alert got stuck
    // on active when the kings got to 50"): a situation's card ends when its question is settled (`end` on the situation:
    // roadAt / homeAt, the two scores it is a race to; final, a record of who won). It happening is said on the card itself.
    ((state.tonight && state.tonight.situations) || []).forEach(function (S0) {
      var sk = "cc-sit-" + S0.id + "-" + game.id, E = S0.end || null, subS = "Command Center · looked up " + md(S0.asOf) + "/" + String(S0.asOf).slice(2, 4) + ", not counted since";
      if (E && state.keys[sk] && !state.done[sk]) {
        if (E.roadAt != null && E.homeAt != null && a0 >= E.roadAt && h0 < E.homeAt) {
          fire(sk, rare({ icon: "🧮 IT HAPPENED", text: sides.away + " reached " + E.roadAt + " with " + sides.home + " at " + h0 + " · before tonight: " + S0.text, statLine: stl([[Math.abs(a0 - h0), "MARGIN"]]), sub: subS }));
          state.done[sk] = 1; return;
        }
        var over = null;
        if (E.homeAt != null && h0 >= E.homeAt) over = sides.home + " reached " + E.homeAt + " with " + sides.away + " at " + a0 + " · it did not happen";
        else if (E.final && game.status === "final" && a0 !== h0) { var st0 = state.sitTrail && state.sitTrail[sk], wn = a0 > h0 ? sides.away : sides.home; over = st0 ? st0[0] + (st0[0] === wn ? " won" : " lost") + " after trailing by " + st0[1] + " in overtime" : "final: " + sides.away + " " + a0 + ", " + sides.home + " " + h0; }
        if (over) { state.done[sk] = 1; endKept(sk, over); return; }
      }
      if (!live || state.done[sk]) return;
      var w = S0.when || {}, perEnd = per <= 4 ? per * QTR : 4 * QTR + (per - 4) * 300, left = perEnd - now, m = Math.abs(a0 - h0);
      if (w.ot && per < 5) return;
      if (w.period && per !== w.period) return;
      if (w.maxLeft != null && left > w.maxLeft) return;
      if (w.minDown != null && m < w.minDown) return;
      if (w.roadMin != null && a0 < w.roadMin) return;
      if (w.homeMax != null && h0 > w.homeMax) return;
      var lead = a0 > h0 ? sides.away : sides.home, trail = a0 > h0 ? sides.home : sides.away;
      var head = w.roadMin != null ? sides.away + " have " + a0 + ", " + sides.home + " have " + h0 : trail + " trail " + lead + " by " + m + (per > 4 ? " in overtime" : " with " + mmss(Math.max(0, left)) + " left in the " + qName(Math.min(per, 4)));
      if (E && E.final && !(state.sitTrail && state.sitTrail[sk])) (state.sitTrail = state.sitTrail || {})[sk] = [trail, m];
      fire(sk, rare({ icon: "🧮 ALMOST NEVER", text: head + " · " + S0.text, statLine: stl([[m, "MARGIN"]]), sub: subS }));
    });
    // 4. Leads: a big lead with each side's season record at that size (v10: from 20, in steps of 5), and a lead lost.
    var L = F.leads || {};
    var a = Number(game.away && game.away.score) || 0, h = Number(game.home && game.home.score) || 0;
    // v111 (the reload replays of 12/22; the user, 12/23, 3:11 AM: "Go"): a game's biggest leads are kept in the browser
    // and read back after a reload of NBA Live. They were in memory only, and NBA Live's biggestLead is always 0 (it asks
    // ESPN for "biggestLead"; ESPN's stat is "largestLead"), so a lead card put back after a reload in mid-comeback kept
    // its live words past the final and the losses-after-a-lead card was never made.
    var M = state.maxLead[game.id] || (state.maxLead[game.id] = keptLead(game.id) || { away: 0, home: 0 });
    // v68 (the 12/7 stress audit): a read in which either side has fewer points than it has already shown (a correction
    // under way, or a stale read inside v67's allowance) doesn't set the biggest lead: one such read made "DET won after
    // trailing MEM by 11" out of a 9-point deficit, and its season count with it.
    var T0 = state.topScore[game.id], lowered = !!T0 && (a < T0.away || h < T0.home);
    M.away = Math.max(M.away, lowered ? 0 : a - h, Number(game.away && game.away.biggestLead) || 0);
    M.home = Math.max(M.home, lowered ? 0 : h - a, Number(game.home && game.home.biggestLead) || 0);
    // v17: the biggest lead each side has held in the 4th quarter or overtime, from the score at each update there
    // (the first update of the 4th carries the margin it started with).
    if (!lowered && (Number(game.period) || 0) >= 4 && (a + h) > 0) { M.away4 = Math.max(M.away4 || 0, a - h); M.home4 = Math.max(M.home4 || 0, h - a); }
    keepLeads();
    var sized = function (tri, key, min) { return ((L[tri] && L[tri][key]) || []).filter(function (x) { return (key === "blown" ? x.lead : x.down) >= min; }); };
    var triFn = tri;   // v110: rankOf's own `tri` is a team, so the helper goes by another name inside it
    var rankOf = function (key, tri, min) {
      var n = sized(tri, key, min).length;
      // v110 (the same-day sweep of 12/22; the user: "Go"): the other teams' counts with tonight's other finals (each
      // finished game's biggest lead is the bridge's own, state.maxLead; a team the file already holds a game of today
      // for is left as the file has it)
      var todayL = state.data && state.data.today, addL = {};
      (games() || []).forEach(function (g2) {
        if (!g2 || g2.id === game.id || g2.status !== "final") return;
        var M2 = state.maxLead && state.maxLead[g2.id], as2 = Number(g2.away && g2.away.score) || 0, hs2 = Number(g2.home && g2.home.score) || 0;
        if (!M2 || as2 === hs2) return;
        var lose = as2 > hs2 ? "home" : "away", win = lose === "home" ? "away" : "home";
        if (!((M2[lose] || 0) >= min)) return;
        var t2 = triFn(g2[key === "blown" ? lose : win] && g2[key === "blown" ? lose : win].tricode);
        if (((L[t2] && L[t2][key]) || []).some(function (x) { return x && (x.d === todayL || x.date === todayL); })) return;
        addL[t2] = (addL[t2] || 0) + 1;
      });
      var cntL = function (t) { return sized(t, key, min).length + (t !== tri ? addL[t] || 0 : 0); };
      var more = Object.keys(L).filter(function (t) { return cntL(t) > n; }).length;
      return n && !more ? (Object.keys(L).some(function (t) { return t !== tri && cntL(t) === n; }) ? " (tied for the most in the NBA)" : " (the most in the NBA)") : "";
    };
    var record = function (tri, key, word, min) {
      var xs = sized(tri, key, min);
      if (!xs.length) return "";
      var x = xs[xs.length - 1];
      return tri + " have " + word + " " + (xs.length === 1 ? "once" : xs.length + " times") + " this season" + rankOf(key, tri, min) + " (last: " + (key === "blown" ? x.lead + "-point lead" : x.down + " down") + " vs " + x.opp + " " + md(x.date) + ", " + x.score + ")";
    };
    ["away", "home"].forEach(function (side) {
      var team = side === "away" ? sides.away : sides.home, other = side === "away" ? sides.home : sides.away;
      var lead = side === "away" ? a - h : h - a;
      // v10: the lead that could be lost is the biggest one of the game, so the step only goes up: 20, 25, 30…
      var step = Math.floor(Math.max(M[side], lead) / LEAD_STEP) * LEAD_STEP;
      // v78 (the user, 12/8, of the lead-context card: "I think it would make more sense to ping once a lead is slipping
      // because right now it doesn't offer much"; then: "when the lead is cut by 70 percent, then we can start worrying
      // about an alert"). No card while a lead is built (v10 to v77 carded every lead of 20+: 154 of the season's first 340
      // games). The card comes once a lead of LEAD_FROM+ has been cut by SLIP_CUT or more (to 6 from 20, 7 from 24, 9 from
      // 30): 45 of those 154 leads, 13 of them lost. It follows the lead down, comes down if the lead grows back to half
      // its biggest (21 times in those 340 games), and at the final either ends ("held on") or gives way to the lead-lost
      // card. A v77 build-up card still on the panel comes down.
      dropCard("cc-lead-" + game.id + "-" + team);
      var slipKey = "cc-lead-slip-" + game.id + "-" + team, SK = game.id + "-" + team, SL = state.slipLow || (state.slipLow = keptSlip());   // v111: read back after a reload
      var slipCard = function () {
        var low = SL[SK] && SL[SK].low, left = now == null ? null : per * QTR - now;
        var when = per > 4 ? "in overtime" : left == null ? "" : left <= 0 ? (per === 2 ? "at halftime" : "at the end of the " + qName(per)) : mmss(left) + " left in the " + qName(per);
        var head = lead > 0 ? other + " have cut a " + M[side] + "-point " + team + " lead to " + lead
          : other + " have erased a " + M[side] + "-point " + team + " lead" + (lead === 0 ? ": tied " + a + "-" + h : " and lead by " + (-lead));
        var lowNote = low != null && low < lead ? (low > 0 ? "it was down to " + low : low === 0 ? "they were tied" : other + " led by " + (-low)) : "";
        var n = 0; Object.keys(L).forEach(function (t) { n += sized(t, "blown", step).length; });   // each lead lost is a comeback
        var bits = [record(team, "blown", "lost a " + step + "-point lead", step) || team + " haven't lost a " + step + "-point lead this season",
          record(other, "comebacks", "come back from " + step + " down", step) || other + " haven't come back from " + step + " down this season",
          n ? "NBA teams have come back from " + step + "+ down " + (n === 1 ? "once" : n + " times") + (F.games ? " in " + F.games + " games" : "") + " this season" : "no NBA team has come back from " + step + "+ down this season" + (F.games ? " (" + F.games + " games)" : "")];
        return base({ type: "clutch", icon: lead > 0 ? "📉 LEAD SLIPPING" : "📉 LEAD ERASED",
          text: head + (when || lowNote ? " (" + [when, lowNote].filter(Boolean).join("; ") + ")" : "") + " · " + bits.join(" · "),
          statLine: stl([[M[side], "LED BY"], [lead > 0 ? "+" + lead : lead === 0 ? "TIED" : String(lead), "NOW"]]),
          sub: "Command Center" });
      };
      // SL: the smallest the lead has been cut to tonight, and whether the card is up
      if (live && !lowered && M[side] >= LEAD_FROM) {
        var S1 = SL[SK];
        if (lead * 100 <= M[side] * Math.round((1 - SLIP_CUT) * 100)) {
          S1 = SL[SK] = { low: S1 ? Math.min(S1.low, lead) : lead, up: true }; keepLeads();
          fire(slipKey, slipCard());
        } else if (S1 && S1.up) {
          if (lead * 2 >= M[side]) { S1.up = false; dropCard(slipKey); }   // grown back to half its biggest: the scare is over
          else fire(slipKey, slipCard());                                    // still cut: the card keeps the score current
        }
      }
      var won = side === "away" ? a > h : h > a;
      if (game.status === "final") try { flowHighCard(game, team, other, won, M[side === "away" ? "home" : "away"] || 0, M[side] || 0, tag, scr, (function (ls) { return (M[ls] || 0) >= LEAD || (M[ls + "4"] || 0) >= LATE_LEAD; })(won ? (side === "away" ? "home" : "away") : side)); } catch (e) { state.flowHighError = String(e && e.message || e); }
      // A lead lost (v17): the game's biggest lead at any time from LEAD, or a lead of LATE_LEAD+ held in the 4th quarter
      // or overtime. "Losing a 15-point lead in the 4th quarter is noteworthy, just not one that was created in the
      // 1st quarter" (the user, 11/16). One card for both.
      var late = M[side + "4"] || 0;
      if (game.status === "final" && !won && (M[side] >= LEAD || late >= LATE_LEAD)) {
        // v124 (the user, 12/30, of "LAC lost a 23-point lead to IND · their 4th lost lead of 20+ this season; IND's 1st comeback
        // from 20+ down · led by 15 in the 4th quarter: before tonight, teams leading by 15+ in a 4th quarter were 258-4 this
        // season": "any way to reduce the text"; shown one sentence with the season counts on the back: "the image suggested
        // changes are good"): the sentence says the lead and one season fact; each side's own counts are on the back.
        var backL = [], tail = "";
        if (M[side] >= LEAD) {
          var lost = Math.max(LEAD, Math.floor(M[side] / LEAD_STEP) * LEAD_STEP);   // v10: counted at its own size
          var n = sized(team, "blown", lost).length + 1;
          backL.push(team + ": " + ord(n) + " lost lead of " + lost + "+ this season");
          backL.push(other + ": " + ord(sized(other, "comebacks", lost).length + 1) + " comeback from " + lost + "+ down this season");
          tail = " · their " + ord(n) + " lost lead of " + lost + "+ this season";
        }
        if (late >= LATE_LEAD) {
          var B = F.by10 || {}, lw = 0, ll = 0;
          Object.keys(B).forEach(function (t) { lw += B[t].lateW || 0; ll += (B[t].lateLost || []).length; });
          var mine = ((B[team] && B[team].lateLost) || []).length;
          if (lw + ll) tail = " · teams up " + LATE_LEAD + "+ in a 4th quarter were " + lw + "-" + ll + " this season";
          if (mine) backL.push(team + ": " + ord(mine + 1) + " loss after leading by " + LATE_LEAD + "+ in a 4th quarter this season");
        }
        fire("cc-blown-" + game.id + "-" + team, base({ type: "clutch", icon: late >= LATE_LEAD ? "📉 4TH-QUARTER LEAD LOST" : "📉 LEAD LOST",
          text: team + " lost a " + M[side] + "-point " + (late >= LATE_LEAD && late === M[side] ? "4th-quarter " : "") + "lead to " + other + (late >= LATE_LEAD && late !== M[side] ? ", " + late + " in the 4th" : "") + tail,
          statLine: late >= LATE_LEAD ? stl([[M[side], "LEAD LOST"], [late, "IN THE 4TH"]]) : stl([[M[side], "LEAD LOST"]]),
          backHtml: backL.length ? '<div class="alert-back-title">' + escH("📉 Leads lost and comebacks this season") + "</div>" + backL.map(function (x) { return '<div class="alert-back-play">' + escH(x) + "</div>"; }).join("") : undefined,
          sub: "Command Center" }));
      }
      keepLeads();   // v111: with the lead card's state as it now stands
      // v78: the slipping-lead card at the final
      if (game.status === "final" && SL[SK] && SL[SK].up && !(state.slipEnded || (state.slipEnded = {}))[slipKey]) {
        var low2 = SL[SK].low, ptsFor = side === "away" ? a : h, ptsAgainst = side === "away" ? h : a;
        if (won) { if (retract(slipKey, team + " held on to beat " + other + " " + ptsFor + "-" + ptsAgainst + " after leading by " + M[side] + " (" + (low2 > 0 ? "cut to " + low2 : low2 === 0 ? "tied at one point" : "trailed by " + (-low2) + " at one point") + ")", game.id)) state.slipEnded[slipKey] = 1; }
        else if (state.keys["cc-blown-" + game.id + "-" + team]) { dropCard(slipKey); state.slipEnded[slipKey] = 1; }   // the lead-lost card tells it
      }
    });
  }
  // v65: the most or fewest by any team this season in a game
  var SM_LATE = 150;   // seconds left in the 4th quarter or an overtime: the heads-up
  var SM_STAT = { pts: "points", reb: "rebounds", ast: "assists", stl: "steals", blk: "blocks", fg3m: "threes", fgm: "field goals", ftm: "free throws made",
    oreb: "offensive rebounds", tov: "turnovers", fgPct: "field-goal percentage", fg3Pct: "3-point percentage", margin: "margin of victory" };
  var SM_PCT = { fgPct: ["fgm", "fga", 40], fg3Pct: ["fg3m", "fg3a", 20] };
  function smValue(game, side, st, low) {
    var other = side === "away" ? "home" : "away", us = Number(game[side] && game[side].score), them = Number(game[other] && game[other].score);
    if (st === "pts") return isFinite(us) ? us : null;
    if (st === "margin") return isFinite(us) && isFinite(them) ? us - them : null;
    if (SM_PCT[st]) { var m = teamTotal(game, side, SM_PCT[st][0], low), a = teamTotal(game, side, SM_PCT[st][1], low); return m != null && a >= SM_PCT[st][2] ? m / a : null; }
    if (st === "stl" || st === "blk" || st === "oreb" || st === "ftm" || st === "fgm" || st === "fg3m" || st === "reb" || st === "ast" || st === "tov") return teamTotal(game, side, st, low);
    return null;
  }
  function smShow(st, v) { return SM_PCT[st] ? (Math.round(v * 1000) / 10).toFixed(1) + "%" : String(v); }
  function smUnit(st, v) { return SM_PCT[st] ? (st === "fgPct" ? " from the field" : " from three") : st === "margin" ? "-point win" : " " + (v === 1 ? SM_STAT[st].replace(/s$/, "") : SM_STAT[st]); }
  // v82 (found by the overnight audit of 12/11, built on the user's go): the NBA Cup Championship counts in no season, career
  // or franchise number (the site leaves it out of the results store, 0.111; the home page says "it isn't tracked here"),
  // but only four of the bridge's checks stood down for it, and only on NBA Live's flag. Replayed as the Championship
  // with the day's files, BOS @ SAS of 11/29 gave "2+ blocks in 8 straight games" and "62 this season, the most of any
  // duo". A game is uncounted when NBA Live says so (countsForRecords false) or when today's records.json lists it as
  // the Cup's final. The Cup's own cards (cupChecks) and the cards about the game itself (fouls, rotations) stay.
  function uncounted(game, sides) {
    if (game && game.countsForRecords === false) return true;
    var R = state.records, T = R && R.cup && Array.isArray(R.cup.tonight) ? R.cup.tonight : [];
    if (state.data && R && R.today && state.data.today && R.today !== state.data.today) return false;
    return T.some(function (g) { return g && g.round === "final" && ((game && g.id != null && String(g.id) === String(game.id)) || (sides && g.away === sides.away && g.home === sides.home)); });
  }
  var SM_LEFT = / left(?: in overtime)?: /;   // v81: the words only a heads-up has ("with 0:09 left: …")
  // v81 (the user, 12/11: "when I click on it, there is no reverse side showing me the season highs"): the back of a
  // season-mark card. The season's list behind the mark (teamlive.json `lists`: eight rows and ties), tonight's finished
  // games that belong on it, and this game's line in its place, bold. No list in the file, no back.
  function smBack(D, G, game, side, team, st, k, v, fin, mdy) {
    var L = D.lists && D.lists[st] && D.lists[st][k];
    if (!Array.isArray(L) || !L.length) return "";
    var low = k === "fewest", rows = L.map(function (r) { return { v: Number(r[0]), team: r[1], d: r[2], opp: r[3] }; });
    var cut = rows[rows.length - 1].v, onList = function (x) { return low ? x <= cut + 1e-9 : x >= cut - 1e-9; };
    (G || []).forEach(function (g2) {
      if (!g2 || g2.id === game.id || g2.status !== "final") return;
      ["away", "home"].forEach(function (s2) {
        var v2 = smValue(g2, s2, st, low), o2 = s2 === "away" ? "home" : "away";
        if (v2 == null || (st === "margin" && !(v2 > 0)) || !onList(v2)) return;
        rows.push({ v: v2, team: tri(g2[s2] && g2[s2].tricode), opp: tri(g2[o2] && g2[o2].tricode), tonight: true });
      });
    });
    var other = side === "away" ? "home" : "away";
    rows.push({ v: v, team: team, opp: tri(game[other] && game[other].tricode), tonight: true, me: true });
    rows.sort(function (a, b) { return (low ? a.v - b.v : b.v - a.v) || (b.me ? 1 : 0) - (a.me ? 1 : 0) || (b.tonight ? 1 : 0) - (a.tonight ? 1 : 0) || String(b.d || "").localeCompare(String(a.d || "")); });
    var place = function (x) { return rows.filter(function (y) { return low ? y.v < x.v - 1e-9 : y.v > x.v + 1e-9; }).length + 1; };
    var best = SM_PCT[st] || st === "margin" ? (low ? "worst" : "best") : (low ? "fewest" : "most");
    var title = "📅 This season · " + (st === "margin" ? "biggest wins" : best + " " + SM_STAT[st] + " by a team in a game");
    var html = '<div class="alert-back-title">' + escH(title) + "</div>" + rows.map(function (x) {
      var when = x.tonight ? (x.me && !fin ? "tonight, still playing" : "tonight") : mdy(x.d);
      return '<div class="alert-back-play"' + (x.me ? ' style="' + ME_ROW + '"' : "") + '><span class="abp-time">' + place(x) + ".</span> " + escH(x.team + (x.opp ? " vs " + x.opp : "") + " " + when) + " · <strong>" + escH(smShow(st, x.v)) + "</strong></div>";
    }).join("");
    return html + '<div class="alert-back-play" style="opacity:.75">' + escH("Through " + mdy(D.through) + " and tonight's finals") + "</div>";
  }
  function seasonMarkChecks(game, sides, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var D = state.teamLive;
    if (!D || !D.marks || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || (state.data && D.today && state.data.today && D.today !== state.data.today)) return;   // marks through the night before the file's
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var late = live && per >= 4 && left != null && left <= SM_LATE;
    if (!late && !fin) return;
    var mdy = function (d) { return d && d.length >= 10 ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) : "tonight"; };
    var G = games() || [];
    ["away", "home"].forEach(function (side) {
      var team = sides[side];
      Object.keys(D.marks).forEach(function (st) {
        if (!SM_STAT[st]) return;
        ["most", "fewest"].forEach(function (k) {
          var M = D.marks[st][k];
          if (!M || !Array.isArray(M[1])) return;
          // v81 (the user, 12/11, after DEN @ GSW: the heads-up greyed and gone, the final card a new card further down the
          // panel: "it looks like it changed header at a certain point after the game concluded"; his "go" to one card
          // instead of two): the heads-up and the final card are one card under one key. At the final its words change in
          // place and it keeps the time it went up at, so it stays where he saw it.
          var low = k === "fewest", base = "cc-sm-" + game.id + "-" + team + "-" + k + "-" + st;
          var exS = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function" ? ALERT_STORIES.get(base) : null;
          var headsUp = !!exS && SM_LEFT.test(String(exS.text || ""));   // the card on screen is still the heads-up, not the final
          var down = function () { if (state.keys[base] && !state.done[base] && (headsUp || !exS)) dropCard(base); };   // a final card stays: it was true when it went up
          var v = smValue(game, side, st, low);
          if (v == null || (st === "margin" && !(v > 0))) { down(); return; }
          // the mark, with tonight's finished games in it; v110 (the same-day sweep of 12/22; the user: "Go"): and, for
          // the most of a counting stat, a game still going on (its number can only grow; a fewest, a percentage and a
          // margin wait for the final), so two teams past the season's mark on one night are not both "the most"
          var mark = Number(M[0]), who = M[1].slice(), liveToo = !low && !SM_PCT[st] && st !== "margin";
          G.forEach(function (g2) {
            if (!g2 || g2 === game || g2.id === game.id || !(g2.status === "final" || (liveToo && g2.status === "live"))) return;
            ["away", "home"].forEach(function (s2) {
              var v2 = smValue(g2, s2, st, low);
              if (v2 == null || (st === "margin" && !(v2 > 0))) return;
              var t2 = tri(g2[s2] && g2[s2].tricode), o2 = tri(g2[s2 === "away" ? "home" : "away"] && g2[s2 === "away" ? "home" : "away"].tricode);
              if (low ? v2 < mark - 1e-9 : v2 > mark + 1e-9) { mark = v2; who = [[t2, "tonight", o2]]; }
              else if (Math.abs(v2 - mark) < 1e-9) who.unshift([t2, "tonight", o2]);
            });
          });
          var same = Math.abs(v - mark) < 1e-9, meets = same || (low ? v < mark : v > mark);
          if (!meets || (same && v === 0)) { down(); return; }
          // a record card for the same team and stat says more: ours (franchise or NBA, v18) or NBA Live's own
          var tmBase = "cc-tm-" + game.id + "-" + team + "-" + k + "-" + st;
          var liveKey = "trec-" + game.id + "-" + side + "-" + (st === "fg3m" ? "tpm" : st);
          var owned = ["-nba", "-broke", "-tied"].some(function (x) { return !!state.keys[tmBase + x]; }) || (!low && typeof ALERT_STORIES !== "undefined" && typeof ALERT_STORIES.has === "function" && ALERT_STORIES.has(liveKey));
          if (owned) { down(); return; }
          var best = SM_PCT[st] || st === "margin" ? (low ? "worst" : "best") : (low ? "fewest" : "most");
          var what = st === "margin" ? "biggest win" : SM_PCT[st] ? best + " " + SM_STAT[st] : best + " " + SM_STAT[st];
          var held = who.slice(0, 2).map(function (h) { return h[0] + " " + mdy(h[1]) + (h[2] ? " vs " + h[2] : ""); }).join(", ") + (who.length > 2 ? " and " + (who.length - 2) + " more" : "");
          var stat = typeof fmtAlertStatLine === "function" ? statLineOf([[smShow(st, v), (SM_PCT[st] ? (st === "fgPct" ? "FG%" : "3P%") : st === "margin" ? "MARGIN" : SM_STAT[st].toUpperCase())]]) : "";
          var card = { stage: "own " + v + (fin ? " final" : ""),   // v113: as the top-duo card (since v110 its words name another team's number tonight)
            type: "milestone", statLine: stat, sub: "Command Center", live: live, gameId: game.id, gameTag: tag, gameScore: scr };
          var back = smBack(D, G, game, side, team, st, k, v, fin, mdy);   // v81: the season's list, tonight's line in its place
          if (back) card.backHtml = back;
          var icon = "📊 " + (st === "margin" ? "BIGGEST WIN" : best.toUpperCase()) + " THIS SEASON";
          if (fin) {
            card.icon = same ? "📊 TIES " + (st === "margin" ? "BIGGEST WIN" : best.toUpperCase()) + " THIS SEASON" : icon;
            card.text = team + " — " + smShow(st, v) + smUnit(st, v) + ": " + (same ? "ties the " + what + " by any team this season (" : "the " + what + " by any team this season (was " + smShow(st, mark) + ", ") + held + ")";
            // NBA Live has usually ended the heads-up by now (it ends a finished game's cards before these checks run). The
            // final words go to the same key with the time the card had on screen, read once and kept, so every later
            // pass sends the same card (one that differed would be sent again and move). If NBA Live still shows the
            // heads-up on a later pass, it did not take words for a card it had ended: once, the card is taken down
            // and sent as a new one with a new time (v80's two-card way).
            var keep = state.smAt || (state.smAt = {});
            var sentFinal = !!(state.sent[base] && state.sent[base].sig && state.sent[base].sig.indexOf('"text":' + JSON.stringify(card.text)) >= 0);
            if (headsUp && sentFinal && !(state.smRetry || (state.smRetry = {}))[base]) { state.smRetry[base] = 1; state.smRetries = (state.smRetries || 0) + 1; dropCard(base); keep[base] = {}; delete stampStore()[base]; }
            // v97 (NBA Live's rerun of 12/18 on v97, 12/19: BOS "MOST THIS SEASON" kept 9:50:48 PM through one refresh and came
            // back at the first refresh's time after the second: "On a fresh page that read happens before restoreCards puts the
            // card back, so smAt keeps no time and stampFor stamps the final words at the refresh … A fix could be to putStamp the
            // final words with the on-screen time, and not keep an empty smAt while the card isn't on screen yet"): with nothing
            // on screen yet the time is the one the browser kept for this card, whatever its words were; no empty time is kept;
            // the time taken is written under the final words.
            var stS = !state.sent[base] && stampStore()[base];   // a fresh page only: a card trimmed or refused on this page keeps v81's new time
            var at = keep[base] || (exS && exS.t != null ? (keep[base] = { t: exS.t, wt: exS.wt }) : stS && stS[1] != null ? (keep[base] = { t: stS[1], wt: stS[2] }) : {});
            if (at.t != null) card.t = at.t;
            if (at.wt != null) card.wt = at.wt;
            if (typeof at.wt === "number") putStamp(base, String(card.icon || "") + "|" + String(card.text || ""), at.t, at.wt);
            return fire(base, card);
          }
          var when = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " left" + (per > 4 ? " in overtime" : "");
          // v81 (the user, 12/11, of "LAL — 19 steals with 0:09 left: the most steals by any team this season is 18" under
          // "ON TRACK": "did this not fire correctly?"): a count that can only go up and is already past the mark is the
          // season's most whatever the last seconds bring, and the card says so. "On track" stays for a tie, a
          // percentage, a margin and every "fewest", which the rest of the game can still undo.
          var passed = !same && !low && !SM_PCT[st] && st !== "margin";
          card.icon = passed ? icon : "👀 ON TRACK: " + (st === "margin" ? "BIGGEST WIN" : best.toUpperCase()) + " THIS SEASON";
          card.text = team + " — " + smShow(st, v) + smUnit(st, v) + " with " + when + (passed ? ": already the " + what + " by any team this season (was " + smShow(st, mark) + ", " + held + ")"
            : ": the " + what + " by any team this season is " + smShow(st, mark) + " (" + held + ")");
          fire(base, card);
        });
      });
    });
  }
  // v65: team runs tonight can end
  var TR_LATE = 150;
  function teamRunChecks(game, sides, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var D = state.teamLive;
    if (!D || !Array.isArray(D.runs) || (game.status !== "live" && game.status !== "final")) return;
    var post = false;
    try { post = typeof isPlayoffSlate === "function" && !!isPlayoffSlate(); } catch (e) { post = false; }
    if (post || (state.data && D.today && state.data.today && D.today !== state.data.today)) return;   // the runs are for the file's night
    var live = game.status === "live", fin = game.status === "final", per = Number(game.period) || 0, left = secsLeftNow(game);
    var late = live && per >= 4 && left != null && left <= TR_LATE;
    var notes = (state.feat && state.feat.teamStreaks) || [];
    var mdy = function (d) { return d ? Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + "/" + d.slice(2, 4) : ""; };
    var mine = D.runs.filter(function (r) { return (r.team === sides.away && r.opp === sides.home) || (r.team === sides.home && r.opp === sides.away); });
    // a head-to-head streak is one fact: told by the team that would end it (its losing side), once
    mine = mine.filter(function (r) { return !(r.kind === "vs" && r.won && mine.some(function (x) { return x.kind === "vs" && !x.won && x.team === r.opp; })); });
    // the game notes' card (v29) has its own head-to-head win streaks
    mine = mine.filter(function (r) { return !(r.kind === "vs" && notes.some(function (t) { return t.kind === "winVs" && ((t.team === r.team && t.opp === r.opp) || (t.team === r.opp && t.opp === r.team)); })); });
    ["away", "home"].forEach(function (side) {
      var team = sides[side], other = side === "away" ? "home" : "away";
      var R = mine.filter(function (r) { return r.team === team; });
      if (!R.length) return;
      var us = Number(game[side].score) || 0, them = Number(game[other].score) || 0;
      var ending = R.filter(function (r) { return r.won ? us < them : us > them; });
      var key = "cc-trun-" + game.id + "-" + team, watchKey = key + "-line";
      var phrase = function (r) {
        var wl = r.won ? "winning" : "losing";
        return r.n + "-game " + (r.kind === "home" ? "home " + wl : r.kind === "road" ? "road " + wl : wl) + " streak" + (r.kind === "vs" ? " against " + r.opp : r.kind === "at" ? " at " + r.opp : "");
      };
      var since = function (r) {
        if (r.kind !== "vs" && r.kind !== "at") return "";
        var what = (r.won ? "first loss " : "first win ") + (r.kind === "at" ? "at " + r.opp : (r.won ? "to " : "over ") + r.opp);
        return r.atLeast ? what + " in the games on file (since " + (r.window || "2016-17") + ")" : r.last ? what + " since " + mdy(r.last) : "";
      };
      if (fin) {
        if (state.keys[watchKey] && !state.done[watchKey]) dropCard(watchKey);
        if (!ending.length || us === them) return;
        var lead = ending.slice().sort(function (a, b) { return ({ vs: 0, at: 1, all: 2, home: 3, road: 3 })[a.kind] - ({ vs: 0, at: 1, all: 2, home: 3, road: 3 })[b.kind] || b.n - a.n; });
        var s0 = lead.map(since).filter(Boolean)[0];
        return fire(key, { type: "streak", icon: "🧊 TEAM STREAK ENDS",
          text: team + " — " + lead.map(phrase).join(" and ") + (lead.length > 1 ? " end" : " ends") + " (" + us + "-" + them + ")" + (s0 ? ": " + s0 : ""),
          sub: "Command Center",
          live: false, gameId: game.id, gameTag: tag, gameScore: scr });
      }
      if (!late || !ending.length || us === them) { if (state.keys[watchKey] && !state.done[watchKey]) dropCard(watchKey); return; }
      var when = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " left" + (per > 4 ? " in overtime" : "");
      fire(watchKey, { type: "streak", icon: "⏳ STREAK ON THE LINE",
        text: team + " — " + (us > them ? "leads " : "trails ") + us + "-" + them + " with " + when + ": " + ending.map(phrase).join(" and ") + (ending.length > 1 ? " are" : " is") + " on the line",
        sub: "Command Center", live: true, gameId: game.id, gameTag: tag, gameScore: scr,
        // v95 (the user, 12/18, of this card: "the spurs note gets put in chronological order, but it means more as time dwindles
        // down closer to the point where the streak is about to end"): its time moves, and the card with it, when the clock
        // passes 2:00, 1:00 and 0:30, when overtime starts and when the lead changes hands; not on every tick
        stage: (per > 4 ? "ot" + per + " " : "") + (us > them ? "leads " : "trails ") + (left > 120 ? 0 : left > 60 ? 1 : left > 30 ? 2 : 3) });
    });
  }
  // v64: a passer-to-scorer pair takes the NBA lead in assisted baskets tonight
  // v110 (the same-day sweep of 12/22; the user, 10:20 PM: "Go"): one game's assisted baskets by pair ("passer>scorer"
  // ids -> count), from its play-by-play and its box score's names
  function duoTonight(g, bx) {
    var out = {};
    (g.plays || []).forEach(function (pl) {
      var m = /\(([^()]+?) assists?\)/.exec(String(pl && (pl.desc || pl.text) || ""));
      if (!m || !pl.playerId) return;
      ["away", "home"].forEach(function (side) {
        var roster = (bx && bx[side]) || [];
        if (!roster.some(function (p) { return p && String(p.id) === String(pl.playerId); })) return;
        var k = nameKey(m[1]), by = roster.filter(function (p) { return p && (nameKey(p.name) === k || nameKey(p.displayName) === k); });
        if (by.length !== 1) return;
        var key = by[0].id + ">" + pl.playerId;
        out[key] = (out[key] || 0) + 1;
      });
    });
    return out;
  }
  function duoChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var D = state.flow && state.flow.duos;
    if (!D || D.length < 2 || (game.status !== "live" && game.status !== "final")) return;
    var today = state.data && state.data.today, tonight = duoTonight(game, box);
    // v110: the other pairs as they stand tonight. The file's counts run through the last build, so a pair playing in
    // another game tonight was never counted ("60 this season, the most of any duo in the NBA (Stephon Castle to Victor
    // Wembanyama, 59)" while those two added to theirs). Every other game NBA Live shows is read the same way.
    var night = {};
    (games() || []).forEach(function (g2) {
      if (!g2 || g2.id === game.id || (g2.status !== "live" && g2.status !== "final") || !g2.boxscore) return;
      var t2 = duoTonight(g2, g2.boxscore);
      Object.keys(t2).forEach(function (k2) { night[k2] = (night[k2] || 0) + t2[k2]; });
    });
    var nowOf = function (x) { return x.n - (x.d === today ? x.nd : 0) + (night[x.a + ">" + x.s] || 0); };
    var pairOf = function (d) { return d.aName + " to " + d.sName; };
    Object.keys(tonight).forEach(function (key) {
      var a = key.split(">")[0], sId = key.split(">")[1];
      var d = D.find(function (x) { return String(x.a) === String(a) && String(x.s) === String(sId); });
      if (!d) return;                                         // not among the season's top pairs: can't be first tonight
      var base = d.n - (d.d === today ? d.nd : 0), now = base + tonight[key];
      var rival = D.filter(function (x) { return x !== d; }).sort(function (x, y) { return y.n - x.n; })[0];
      if (!rival || base > rival.n || now <= rival.n) return; // already in front, or not in front yet
      // v110: in front of every other pair as tonight stands; a card another pair has passed tonight comes down
      var lead2 = D.filter(function (x) { return x !== d; }).sort(function (x, y) { return nowOf(y) - nowOf(x); })[0], rn = nowOf(lead2), rt = night[lead2.a + ">" + lead2.s] || 0;
      if (now <= rn) { if (typeof dropCard === "function") dropCard("cc-duo-" + game.id + "-" + a + "-" + sId); return; }
      var team = String(d.team);
      fire("cc-duo-" + game.id + "-" + a + "-" + sId, {
        type: "milestone", icon: "🤝 TOP DUO", stage: "pair " + now,   // v113 (NBA Live's note of 12/23, pasted by the user: "When that count moves in another game the text changes, stampFor gives the card a new time, and it moves up the panel although nothing happened in its own game"): the card's time follows its own number
        text: d.aName + " has assisted " + d.sName + " " + tonight[key] + " time" + (tonight[key] === 1 ? "" : "s") + " tonight: " + now + " this season, the most of any duo in the NBA (" + pairOf(lead2) + ", " + rn + (rt ? ", " + rt + " tonight" : "") + ")",
        statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[tonight[key], "TONIGHT"], [now, "SEASON"]]) : "",
        sub: "Command Center",
        live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
      });
    });
  }
  // v63: tonight's result makes a team's Game Flow count the NBA high, or ties it (the build's lines: src/situations/flowleaders.js)
  var FLOW_HIGH = {
    comeback10: { min: 3, short: "win after trailing by 10+", what: "win this season after trailing by double digits", did: function (opp, m) { return "won after trailing " + opp + " by " + m; } },
    blown10: { min: 3, short: "loss after leading by 10+", what: "loss this season after leading by double digits", did: function (opp, m) { return "lost after leading " + opp + " by " + m; } },
  };
  // v124 (the user, 12/30, of "LAC lost after leading IND by 23: its 11th loss this season after leading by double digits, the
  // most in the NBA (next: CHA, 9), tying DAL (2017-18) for the most through 32 games since 1996-97" under the lead-lost card
  // of the same game: "any way to reduce the text"; "the image suggested changes are good"): shorter words, and when the
  // game's lead-lost card says the game (`told`) this card does not say it again.
  function flowHighCard(game, team, other, won, down, lead, tag, scr, told) {
    var LT = (state.flow && state.flow.leadTable) || [];
    var row = LT.find(function (t) { return t.tri === team; });
    if (!row) return;
    var key = won && down >= 10 ? "comeback10" : !won && lead >= 10 ? "blown10" : null;
    if (!key) return;
    var C = FLOW_HIGH[key], today = state.data && state.data.today;
    // a later build that already has tonight's game counts it once, not twice
    var counted = ((row.games10 && row.games10[key]) || []).some(function (g) { return g[0] === today && g[1] === other; });
    var n = (row[key] || 0) + (counted ? 0 : 1);
    var others = LT.filter(function (t) { return t.tri !== team; });
    // v110 (the same-day sweep of 12/22; the user: "Go"): the other teams' counts with tonight's other finals. The file
    // runs through the last build, so "the most in the NBA (next: CHA, 8)" stood while Charlotte lost one the same
    // night. Each finished game's biggest leads are the bridge's own (state.maxLead); a game a later build already
    // holds is counted once.
    var nightAdd = {};
    (games() || []).forEach(function (g2) {
      if (!g2 || g2.id === game.id || g2.status !== "final") return;
      var M2 = state.maxLead && state.maxLead[g2.id], as2 = Number(g2.away && g2.away.score) || 0, hs2 = Number(g2.home && g2.home.score) || 0;
      if (!M2 || as2 === hs2) return;
      var lose = as2 > hs2 ? "home" : "away", win = lose === "home" ? "away" : "home";
      if (!((M2[lose] || 0) >= 10)) return;                    // the loser led by 10 or more: its blown lead, the winner's comeback
      var t2 = tri(g2[key === "comeback10" ? win : lose] && g2[key === "comeback10" ? win : lose].tricode), o2 = tri(g2[key === "comeback10" ? lose : win] && g2[key === "comeback10" ? lose : win].tricode);
      var r2 = LT.find(function (t) { return t.tri === t2; });
      if (!r2 || ((r2.games10 && r2.games10[key]) || []).some(function (g) { return g[0] === today && g[1] === o2; })) return;
      nightAdd[t2] = (nightAdd[t2] || 0) + 1;
    });
    var cnt = function (t) { return (t[key] || 0) + (nightAdd[t.tri] || 0); };
    var best = others.reduce(function (m, t) { return Math.max(m, cnt(t)); }, 0);
    if (n < C.min || n < best) { if (n >= C.min && typeof dropCard === "function") dropCard("cc-flowhigh-" + game.id + "-" + team + "-" + key); return; }
    var tied = others.filter(function (t) { return cnt(t) === n; }).map(function (t) { return t.tri; }).sort();
    var next = others.reduce(function (m, t) { return cnt(t) < n ? Math.max(m, cnt(t)) : m; }, 0);
    var nextT = others.filter(function (t) { return next && cnt(t) === next; }).map(function (t) { return t.tri; }).sort();
    var where = tied.length ? "tied with " + tied.join(", ") + " for the most in the NBA" : "the most in the NBA" + (next ? " (" + nextT.join(", ") + " " + next + ")" : "");
    // where it stands since 1996-97: the most through this many games
    var HI = state.flowHist && state.flowHist[key], gp = (row.gp || 0) + (counted ? 0 : 1), b = HI && HI.byGame && HI.byGame[gp - 1], hist = "";
    if (b && n > b[0]) hist = " · the most through " + gp + " games since " + state.flowHist.since + " (was " + b[0] + ", " + b[1] + " " + b[2] + ")";
    else if (b && n === b[0]) hist = " · ties " + b[2] + " " + b[1] + " for the most through " + gp + " games since " + state.flowHist.since;
    fire("cc-flowhigh-" + game.id + "-" + team + "-" + key, {
      type: "milestone", icon: (key === "comeback10" ? "🏆 " : "📉 ") + (tied.length ? "TIES NBA HIGH" : "NBA HIGH"), stage: "count " + n,   // v113: as the top-duo card
      text: (told ? team + "'s " : team + " " + C.did(other, key === "comeback10" ? down : lead) + ": its ") + ord(n) + " " + C.short + ", " + where + hist,
      statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[n, key === "comeback10" ? "WINS FROM 10+ DOWN" : "LOSSES AFTER LEADING BY 10+"]]) : "",
      sub: "Command Center",
      live: false, gameId: game.id, gameTag: tag, gameScore: scr,
    });
  }
  // v6 (0.71): a defense that hadn't allowed a 30-point game (or 40) this season allows one tonight.
  function defenseChecks(game, sides, box, tag, scr) {
    if (uncounted(game, sides)) return;                                 // v82: the Cup Championship counts in no season, career or franchise number
    var D = state.tonight && state.tonight.defense;
    if (!D || !D.teams) return;
    var T = D.teams, tris = Object.keys(T);
    [[30, "t30", 3, D.n30], [40, "t40", 2, D.n40]].forEach(function (b) {
      var zero = tris.filter(function (t) { return T[t][b[1]] === 0; });
      if (!zero.length || zero.length > b[2]) return;
      ["away", "home"].forEach(function (side) {
        var def = side === "away" ? sides.home : sides.away;
        if (zero.indexOf(def) < 0) return;
        (box[side] || []).forEach(function (p) {
          if (!p || !p.id || (Number(p.pts) || 0) < b[0]) return;
          var others = zero.filter(function (t) { return t !== def; });
          fire("cc-def" + b[0] + "-" + game.id + "-" + p.id, { type: "milestone", icon: "🛡️ FIRST " + b[0] + " ALLOWED",
            text: (p.name || ("#" + p.id)) + " (" + (side === "away" ? sides.away : sides.home) + ") has " + p.pts + " — the first " + b[0] + "-point game " + def + " has allowed this season (" + (T[def].gp || "?") + " games)",
            statLine: typeof fmtAlertStatLine === "function" ? statLineOf([[p.pts, "PTS"], [p.reb || 0, "REB"], [p.ast || 0, "AST"]]) : "",
            sub: "Command Center · " + (others.length ? "one of " + zero.length + " teams without one (" + others.join(", ") + ")" : "it was the only team without one") + "; " + b[3] + " across the league before tonight",
            live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr });
        });
      });
    });
  }
  // Pre-game: tonight's foul-prone regulars (early foul trouble in half their games or more), one card a game.
  function foulWatch(game, sides, tag) {
    var F = state.flow;
    if (!F || !F.fouls) return;
    var who = [];
    Object.keys(F.fouls).forEach(function (id) {
      var f = F.fouls[id], r = (F.rotation || {})[id];
      if ((f.team !== sides.away && f.team !== sides.home) || !r || f.gp < 5 || (r.starts || 0) < f.gp / 2 || f.trouble < 0.5 * f.gp) return;
      who.push(f);
    });
    if (!who.length) return;
    who.sort(function (a, b) { return b.trouble / b.gp - a.trouble / a.gp; });
    fire("cc-foulwatch-" + game.id, { type: "streak", icon: "⚠️ FOUL WATCH",
      text: who.map(function (f) { return f.name + " (" + f.team + ") early foul trouble in " + f.trouble + " of " + f.gp + (f.out ? ", fouled out " + f.out + "x" : ""); }).join(" · "),
      sub: "Command Center",
      live: false, gameId: game.id, gameTag: tag, gameScore: "Pre-game" });
  }
  function placeOnList(list, v) { return (list || []).filter(function (x) { return x.pts > v; }).length + 1; }

  // NBA Live updates a card in place when its key repeats; count distinct cards, not calls.
  // v68 (the 12/7 stress audit; the user: "All if you can manage"). Three rules on what reaches NBA Live:
  //  1. Broken words: a card with "undefined", "NaN", "Infinity" or "null" in its words is not sent (a junk number in a
  //     player's row made "MEM — Infinity offensive rebounds: an NBA record"; a field missing from a file made "Cooper
  //     Flagg (DAL) — undefined in 3 straight games").
  //  2. The second read: a card built on the box score is sent once two reads of the game in a row ask for it, and the
  //     same when its headline changes (📈 PASSING → 🏆 RECORD → ↩️ TAKEN BACK). v67 guards the team scores; nothing
  //     guarded a player's line, and one wrong read made "Kris Murray (MEM) — 40 blocks: the most in a game in NBA's
  //     all-time history", which stayed up. A read counts as new when the game's status, period, clock, score or play
  //     count has changed; a game standing still (halftime, the final) is taken on the next cycle after HOLD_MS.
  //     Not held: pre-game cards, fouls and the rotation cards (read from the plays, and wanted at once), lead context.
  //  3. A retraction ("no longer a 40-point game") waits the same way: a stale read from minutes earlier had greyed
  //     Luka Dončić's 40-point card at 37.
  // ?cchold=off switches 2 and 3 off.
  var HOLD_ON = param("cchold") !== "off", HOLD_MS = 20000, SEND_CHANGES = param("ccsend") !== "all";
  var HOLD_SKIP = /^cc-(pre|foulwatch|ft|fo|in|ret|ironh|lead|count)-/;
  var BAD_WORDS = /\bundefined\b|\bNaN\b|\bInfinity\b|\bnull\b/;
  function brokenWords(card) {
    if (!card) return true;
    return BAD_WORDS.test([card.icon, card.text, card.statLine, card.sub, String(card.backHtml || "").replace(/<[^>]*>/g, " ")].map(function (x) { return x == null ? "" : String(x); }).join(" ¦ "));
  }
  /** Asked for on two reads of the game in a row (or two cycles, for a card of no game)? `store` keeps what is waiting. */
  function confirmed(store, key, claim, gameId) {
    var byGame = gameId != null && state.reads[gameId] != null;
    var n = byGame ? (state.goodReads[gameId] || 0) : (state.cycle || 0), now = Date.now(), pd = store[key];   // v89: a read v69 skipped is not a read here (it used to restart the wait)
    var stamp = !byGame ? null : (state.useBox && state.boxStamp[gameId] != null ? state.boxStamp[gameId] : state.stamp[gameId]);   // v72: for a box-score card, a new read is a new boxAt
    if (!pd || pd.claim !== claim || pd.seen < n - 1) { store[key] = { claim: claim, first: n, seen: n, stamp: stamp, at: now }; return false; }
    pd.seen = n;
    if (pd.first === n) return false;                                              // the same read
    if (stamp != null && pd.stamp === stamp && now - pd.at < HOLD_MS) return false;   // nothing new has come in yet
    delete store[key];
    return true;
  }
  // v69 (NBA Live's stress audit, 12/7: with ESPN's answers spoiled, NBA Live took a scoreboard read, 5:00 left, and
  // rejected that update's summary answer, where its box score and plays come from, so the box stayed as it was, and the
  // bridge said "ODD LINE … Keyonte George, 18 pts on 3-9 FG" in the last five minutes, a line he had held from 6:13 to
  // 5:41 and no longer had. Claude first had it the other way round, a held scoreboard read with the box taken; NBA
  // Live's session put that right). The players' points on a side add up to that side's score.
  // When they are BOX_GAP or more apart, the box score and the score are from different moments, and nothing built on the
  // box is sent, changed, greyed or taken down on that read; the next read that adds up goes on as usual. Only for a game
  // whose box has added up exactly at least once, so a tracker that counts either differently is left alone. Fouls,
  // rotation, pre-game and lead-context cards carry on (HOLD_SKIP). The size is Claude's: a box one or two baskets
  // behind the score is ordinary; Utah's was 5 or more behind. NBA Live's side measured it on a live night (12/5, 630
  // checks): equal 91%, 1 to 3 behind 8%, 4 behind once, never 5 or more. ?cchold=off switches this off too.
  // v89 (the user, 12/16, of Luka Dončić's 40-point card: "doncic confirmed 40 points but one of his alerts is behind", and
  // 12/17, after the card changed only when he refreshed NBA Live: "so how do we get the card to update appropriately since
  // the nba live alert already had the 40 points"). The game replayed through this bridge gives the card 30 seconds after
  // the basket, so the cause on the night is not known; what is known is that a refresh cured it, and that two guards
  // here could hold a game's cards until a refresh with nothing on screen to say so:
  //  - this one (v69), for a box that stays BOX_GAP apart (a player NBA Live's box doesn't have, once he has 5 points);
  //  - v67's "a score went down", after ONE read with a score too high: every later, true score was below it.
  // Both now stand down once what they are holding back has kept moving: GUARD_MOVES changes of it over GUARD_MS or more
  // (the box's points for this one, the score for v67). A stale read does not move, so the cases they were made for
  // (Utah's box, 12/7; Orlando's missing score, 12/6) are held as before. And a read this guard skips no longer restarts
  // v68's wait for a second read (`goodReads`): skipped on and off, a card never got its two reads in a row. Sizes Claude's.
  var BOX_GAP = 5, GUARD_MS = 60000, GUARD_MOVES = 3;
  function boxApart(game, box) {
    if (!HOLD_ON || game.id == null || (game.status !== "live" && game.status !== "final")) return false;
    var worst = -1, sums = [];
    ["away", "home"].forEach(function (side) {
      var at = BOXAT_ON && game.boxAt && typeof game.boxAt === "object" ? game.boxAt[side] : null;   // v72: the box score's own score, when NBA Live gives it
      var rows = (box[side] || []).filter(Boolean), sc = at != null && isFinite(Number(at)) ? at : game[side] && game[side].score;
      if (!rows.length || sc == null || sc === "" || !isFinite(Number(sc))) return;
      var sum = rows.reduce(function (t, p) { return t + (Number(p.pts) || 0); }, 0);
      sums.push(sum);
      worst = Math.max(worst, Math.abs(sum - Number(sc)));
    });
    if (worst === 0) state.boxAgreed[game.id] = 1;
    if (!(state.boxAgreed[game.id] && worst >= BOX_GAP)) { delete state.boxRun[game.id]; return false; }
    // v89: see GUARD_MS. A box that is a stale read stands still; one that keeps changing and stays apart is counted
    // differently from the score (a player missing from it), and holding its cards helps nobody.
    var sig = sums.join("|"), run = state.boxRun[game.id] || (state.boxRun[game.id] = { at: Date.now(), sig: sig, moves: 0, let: false });
    if (run.sig !== sig) { run.sig = sig; run.moves++; }
    if (run.moves >= GUARD_MOVES && Date.now() - run.at >= GUARD_MS) { if (!run.let) { run.let = true; state.boxLets++; state.boxLet = { game: game.id, apart: worst, after: Date.now() - run.at }; } return false; }
    return true;
  }
  // v72: the game as its box score saw it (see the per-game loop). boxAt's status is never "final" before the game's
  // own; the other way round (the game final, the final box not yet read) the box-score cards wait for it, and after
  // FINAL_BOX_MS without it they go by the scoreboard, as before v72. boxAt is null until the first summary answer.
  var BOXAT_ON = param("ccboxat") !== "off", FINAL_BOX_MS = 90000;
  function boxView(game) {
    var b = BOXAT_ON && game && game.boxAt;
    if (!b || typeof b !== "object") return game;
    var st = b.status === "live" || b.status === "final" ? b.status : game.status;
    if (st === "final" && game.status !== "final") st = game.status;
    if (game.status === "final" && st !== "final") {
      var now = Date.now(), t0 = state.finalAt[game.id] || (state.finalAt[game.id] = now);
      if (now - t0 >= FINAL_BOX_MS) return game;
    }
    var v = Object.assign({}, game);
    v.status = st;
    if (b.period != null) v.period = b.period;
    if (b.clock != null) v.clock = b.clock;
    ["away", "home"].forEach(function (side) { if (game[side] && b[side] != null && isFinite(Number(b[side]))) v[side] = Object.assign({}, game[side], { score: Number(b[side]) }); });
    return v;
  }
  function boxOffFor(gameId, key) { return gameId != null && !!state.boxOff[gameId] && !HOLD_SKIP.test(key); }
  /** End a card with a "no longer…" line once a second read still says so. True once it is ended. */
  function retract(key, text, gameId) {
    if (boxOffFor(gameId, key)) return false;
    if (typeof endStory !== "function") { dropCard(key); return true; }
    if (HOLD_ON && !confirmed(state.pendEnd, key, "end", gameId)) return false;
    delete state.sent[key];   // v70: a card the bridge ends is sent afresh if it comes back
    endKept(key, text);
    return true;
  }
  var cardLabel = function (x) { return String(x || "").replace(/[\d,]+/g, "#"); };
  // v95: the times of cards' present words, kept across a refresh. { key: [words, t, wt] }; entries older than a day and a half go.
  var STAMP_KEY = "cc-bridge-stamps", STAMP_AGE = 36 * 3600e3;
  /* v108 (the 12/21 audit's finding 14; the user, 12/21: "All in your preferred order", 12/22: "Proceed"): what the browser
     kept under one of the bridge's three names is read here. Anything but a plain object (a text, a number, a list: another
     page's value, a half-written one) is an empty store. Before, a text stopped the bridge as it loaded, with no card all
     night; a number lost every card that needed a time or was to be kept (24 of 49 on a replayed night); a list worked
     for the page and was never written back. */
  // v119 (NBA Live's note of 12/24 on v118, pasted by the user: "the words need 6 game minutes watched, so a page opened
  // or refreshed late never shows them. Opened at Q4 4:40, Garland's card had none through the final. Keeping seenMin
  // in localStorage would fix it"; the user, 12/24, 1:50 PM: "Proceed"): the box-score minutes this browser has read
  // for a player with a run, with the game time they were first read at, kept across a refresh.
  // { "<game id>|<player id>": [minutes, game seconds, wall time] }; entries older than a day and a half go. A kept
  // entry stays true through a gap: minutes only go up by playing, so minutes equal to the kept ones mean he has not
  // played a full minute since the game time kept with them; minutes above them start the watch again. A browser that
  // has never read the game (a page first opened late) still waits its six game minutes: nothing was watched.
  var SEEN_KEY = "cc-bridge-seenmin";
  function seenStore() {
    if (state.seenMin) return state.seenMin;
    var m = keptObject(SEEN_KEY), now = Date.now();
    Object.keys(m).forEach(function (k) { var v = m[k]; if (!Array.isArray(v) || !(Number(v[0]) >= 0) || !(Number(v[1]) >= 0) || !(now - v[2] < STAMP_AGE)) delete m[k]; });
    state.seenMin = m;
    return m;
  }
  function keepSeen() {
    if (!state.seenDirty) return;
    state.seenDirty = false;
    try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(SEEN_KEY, JSON.stringify(state.seenMin || {})); } catch (e) { /* kept for this page only */ }
  }
  // v111: each game's biggest leads and the lead card's own state, kept for the day (see where state.maxLead is read).
  // The kept copy is read once, before anything is written, so a save early in the first pass cannot wipe what a
  // later game of that pass still has to read back.
  var LEAD_KEY = "cc-bridge-leads";
  function loadLeads() {
    if (state.leadKept) return;
    var m = keptObject(LEAD_KEY), day = state.data && state.data.today, same = !!day && m.day === day;
    if (!day) return;                                           // no slate yet: try again on the next pass
    state.leadKept = same && m.games && typeof m.games === "object" && !Array.isArray(m.games) ? m.games : {};
    var slip = {};
    if (same && m.slip && typeof m.slip === "object" && !Array.isArray(m.slip)) Object.keys(m.slip).forEach(function (k) { var e = m.slip[k]; if (e && typeof e === "object" && isFinite(Number(e.low))) slip[k] = { low: Number(e.low), up: !!e.up }; });
    if (!state.slipLow) state.slipLow = slip;
  }
  function keptLead(id) {
    loadLeads();
    var e = state.leadKept && state.leadKept[String(id)];
    return e && typeof e === "object" ? { away: Number(e.away) || 0, home: Number(e.home) || 0, away4: Number(e.away4) || 0, home4: Number(e.home4) || 0 } : null;
  }
  function keptSlip() { loadLeads(); return state.slipLow || {}; }
  function keepLeads() {
    var day = state.data && state.data.today, games = {};
    if (!day) return;
    loadLeads();
    Object.keys(state.leadKept || {}).forEach(function (id) { games[id] = state.leadKept[id]; });
    Object.keys(state.maxLead || {}).forEach(function (id) { var x = state.maxLead[id] || {}; games[id] = { away: x.away || 0, home: x.home || 0, away4: x.away4 || 0, home4: x.home4 || 0 }; });
    var slip = state.slipLow || {}, sig = day + JSON.stringify(games) + JSON.stringify(slip);
    if (sig === state.leadSig) return;
    state.leadSig = sig;
    try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(LEAD_KEY, JSON.stringify({ day: day, games: games, slip: slip })); } catch (e) { /* kept for this page only */ }
  }
  function keptObject(name) {
    var m = null;
    try { var raw = typeof localStorage !== "undefined" && localStorage ? localStorage.getItem(name) : null; if (raw) m = JSON.parse(raw); } catch (e) { m = null; }
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  }
  function stampStore() {
    if (state.stamps) return state.stamps;
    var m = keptObject(STAMP_KEY);
    var now = Date.now();
    Object.keys(m).forEach(function (k) { var v = m[k]; if (!Array.isArray(v) || !(now - v[2] < STAMP_AGE)) delete m[k]; });
    state.stamps = m;
    return m;
  }
  function stampFor(key, card, masked) {
    if (typeof games !== "function" || typeof elapsedNow !== "function") return null;   // fire() run alone (a test): no game to take a time from
    var G = (games() || []).filter(function (g) { return g && String(g.id) === String(card.gameId); })[0];
    if (!G) return null;
    var st = String(G.status || "").toLowerCase(), fin = /final|post/.test(st), on = /^in|live|progress|half/.test(st);
    if (!fin && !on) return null;
    // v114 (NBA Live's note of 12/23 on v113: "another game can still change the icon … when a card has a stage, leave the icon
    // out of the words"): another team drawing level turned NBA HIGH into TIES NBA HIGH and gave the card a new time.
    var words = "stage" in card ? "stage " + card.stage : String(card.icon || "") + "|" + String(card.text || "");
    if (masked) words = String(card.icon || "").replace(/[\d,]+/g, "#");
    var m = stampStore(), had = m[key];
    if (had && had[0] === words) return had;
    var per = Number(G.period) || 4, t = fin ? 4 * QTR + Math.max(0, per - 4) * 300 : elapsedNow(G);
    // v121 (the user, 12/25, 4:50 PM, of NBA Live opened two hours after SAS @ NY's final: "why are the alerts from that game
    // pinned at the top"; his "A it is"; NBA Live's three answers of 12/26): a card first made on a game that ended a while ago
    // takes the game's own end as its time, the LARGEST wallClock over the game's plays (they run newest first, and some have
    // none). With no plays read yet the card waits for them, END_WAIT_MS at most, then goes out with this moment as before.
    // A final the page watched live (its last play under END_LATE_MS old) is stamped as before.
    // Only for a game this page never saw in progress; the wait is one of the second-read waits (?cchold=off switches it off).
    var wt = Date.now(), gk = String(G.id), L = state.sawLive || (state.sawLive = {});
    if (on) L[gk] = 1;
    if (fin && !L[gk]) {
      var end = endWall(G), W = state.endWait || (state.endWait = {});
      if (end != null) { if (wt - end > END_LATE_MS) wt = end; }
      else if (HOLD_ON && !(G.plays && G.plays.length)) { if (!W[gk]) W[gk] = wt; if (wt - W[gk] < END_WAIT_MS) return STAMP_WAIT; }
    }
    return putStamp(key, words, t, wt);
  }
  var END_LATE_MS = 5 * 60e3, END_WAIT_MS = 60e3, STAMP_WAIT = "wait";   // v121: Claude's numbers (NBA Live's ended pile uses 5 minutes too)
  function endWall(G) {
    var top = null, P = G && G.plays;
    if (P && P.length) for (var i = 0; i < P.length; i++) { var w = P[i] && P[i].wallClock, n = typeof w === "number" ? w : w ? Date.parse(w) : NaN; if (n > 0 && (top == null || n > top)) top = n; }
    return top;
  }
  // v117: a kept time is forgotten with the claim it was for (a foul the box score took back)
  function dropStamp(key) {
    var m = stampStore();
    if (!m[key]) return;
    delete m[key];
    try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(STAMP_KEY, JSON.stringify(m)); } catch (e) { /* kept for this page only */ }
  }
  function putStamp(key, words, t, wt) {
    var m = stampStore();
    if (m[key] && m[key][0] === words && m[key][1] === t && m[key][2] === wt) return m[key];
    m[key] = [words, t, wt];
    try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(STAMP_KEY, JSON.stringify(m)); } catch (e) { /* kept for this page only */ }
    return m[key];
  }
  // v97 (NBA Live's note of 12/19, a replay of 12/18 refreshed at 10 PM: "31 of your 52 cards didn't come back right away:
  // FOUL TROUBLE 19, STILL ON THE BENCH 7, NOT OUT FOR THE 3RD 4, PASSING CARMELO ANTHONY 1 … They look like cards you send
  // only when a count changes. Is that intended?"). It was not: those cards tell a moment (a foul in the 1st, a stretch on
  // the bench that has ended, a pass), and the bridge builds a card only while its moment is the present one, so after a
  // refresh nothing rebuilt them. Each card as last sent, and the words it ended with, is kept in the browser beside its
  // time (cc-bridge-cards, a day and a half). After a refresh, on the first pass with the night's files in, a kept card of
  // tonight's games that the bridge has not built again and NBA Live does not have is sent as it stood, ended if it had
  // ended. A card the bridge takes down is forgotten. Pre-game cards are left to the pre-game pass.
  var CARD_KEY = "cc-bridge-cards";
  function cardStore() {
    if (state.cardStore) return state.cardStore;
    var m = keptObject(CARD_KEY);
    var now = Date.now();
    Object.keys(m).forEach(function (k) { var v = m[k]; if (!Array.isArray(v) || !keptWhole(v) || !(now - v[2] < STAMP_AGE)) delete m[k]; });
    state.cardStore = m;
    return m;
  }
  /* v108 (finding 14: "a kept card with no words is sent again without the broken-words check"): a kept entry goes back
     only as a card: an object with words (text) that pass the check every new card passes (`brokenWords`), and ended
     words that are a text passing it too. Anything else is dropped from the store when it is read. */
  function keptWhole(v) {
    var c = v && v[0];
    if (!c || typeof c !== "object" || Array.isArray(c) || typeof c.text !== "string" || !c.text.trim() || brokenWords(c)) return false;
    return v[1] == null || (typeof v[1] === "string" && !BAD_WORDS.test(v[1]));
  }
  function saveCards() { try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(CARD_KEY, JSON.stringify(state.cardStore || {})); } catch (e) { /* kept for this page only */ } }
  function keepCard(key, card) {
    if (!card || card.gameId == null || /^cc-(?:pre|foulwatch)-/.test(key)) return;   // v97: the pre-game cards (NBA Live's rerun: three FOUL WATCH cards came back)
    cardStore()[key] = [card, null, Date.now(), (state.data && state.data.today) || null];
    saveCards();
  }
  function keepEnded(key, text) { var m = cardStore(); if (m[key]) { m[key][1] = String(text == null ? "" : text); m[key][2] = Date.now(); saveCards(); } }
  function forgetCard(key) { var m = cardStore(); if (m[key]) { delete m[key]; saveCards(); } }
  function endKept(key, text) { endStory(key, text); keepEnded(key, text); }
  // v101: a play's moment as seconds from the tip (its quarter and clock), or null
  function playAbs(x) {
    if (!x) return null;
    var q = /^OT/.test(String(x.qtr)) ? 4 + (Number(String(x.qtr).slice(2)) || 1) : Number(String(x.qtr).slice(1)), m = /^(\d+):(\d+)/.exec(String(x.clock || ""));
    if (!(q >= 1)) return null;
    var left = m ? Number(m[1]) * 60 + Number(m[2]) : (parseFloat(x.clock) || 0);
    return q <= 4 ? q * QTR - left : 4 * QTR + (q - 4) * 300 - left;
  }
  // v101: when the substitutions first show him coming in (from the 3rd quarter on, for a "not out for the 3rd" card), or null
  function cameInAt(game, id, secondHalf) {
    var P = (game && game.plays) || [], best = null;
    for (var k = 0; k < P.length; k++) {
      if (!P[k] || P[k].badge !== "sub" || String(P[k].playerId) !== String(id)) continue;
      var t = playAbs(P[k]);
      if (t == null || (secondHalf && t < 2 * QTR)) continue;
      if (best == null || t < best) best = t;
    }
    return best;
  }
  // the words an ended rotation card keeps (v83): when he usually returns or checks in; that he didn't start the 3rd
  function rotationKept(text) { return String(text).replace(/^.*?\) /, "").replace(/ · out since.*$/, "").replace(/^hasn't (?:come back in|played yet)(?: \(\d+ fouls?\))?(?: · |$)/, ""); }
  // v101 (the 12/21 audit, finding 5: on a page closed through the final, 12/16 brought back "hasn't played yet" for six
  // players who had played and "Allen Graves didn't start the 3rd … out since Q1 3:33" for a player who had come back; a
  // foul card kept "on the bench since …" after the game): a kept rotation or foul card that never ended is read against
  // the game as it now stands before it is put back. A player the substitutions show coming in gets the card's ended
  // words with that time; a reserve with minutes and no substitution to time it, and a foul count the box score no
  // longer has, are left out; at a final a foul card loses "on the bench since …". -> [card, ended words or null], or
  // null to leave the card out.
  // v105 (NBA Live's note of 12/21, JJ's go: "stat lines say '1 STEALS TONIGHT' and '1 3-POINTERS TONIGHT' … please use the
  // singular for 1"): every stat line goes through here; a count of exactly 1 takes its word's singular.
  var ONE_WORD = /(^|[^A-Z0-9])(3-POINTERS|POINTS|REBOUNDS|ASSISTS|STEALS|BLOCKS|THREES|TURNOVERS|FIELD GOALS|FREE THROWS|GAMES|WINS|LOSSES|DOUBLE-DOUBLES|TRIPLE-DOUBLES|FOULS)(?![A-Z0-9])/;
  function oneLabel(v, label) {
    if (String(v).trim() !== "1") return label;
    return String(label).replace(ONE_WORD, function (m, pre, w) { return pre + (w === "LOSSES" ? "LOSS" : w.slice(0, -1)); });
  }
  function statLineOf(pairs) { return fmtAlertStatLine((pairs || []).map(function (x) { return Array.isArray(x) && x.length >= 2 ? [x[0], oneLabel(x[0], x[1])].concat(x.slice(2)) : x; })); }
  var KEPT_WAIT = {};   // v116: keptNow's answer for a kept foul card the box score is behind on this read
  function keptNow(key, e, game, canWait) {
    // v104: a kept milestone card that says a mark was reached (🎉) goes back only when some mark of his in tonight's
    // Watch List is reached in this game by the box score as it stands; the card of a mark reached before tonight is left
    // out (it was kept by v103 and earlier, and a refresh would have put it back)
    var w = /^cc-(\d+)-.+-watch$/.exec(key);
    if (w && e[1] == null && game && game.boxscore && /^🎉/.test(String(e[0] && e[0].icon || ""))) {
      var q = null;
      ["away", "home"].forEach(function (sd) { (game.boxscore[sd] || []).forEach(function (x) { if (x && String(x.id) === w[1]) q = x; }); });
      var any = (state.items || []).some(function (i) { if (String(i.espnId) !== w[1] || !(i.need > 0) || !q) return false; var v = tonightValue(i, q); return v !== null && v >= i.need; });
      if (!any) return null;
    }
    // v117: a kept foul-out card the box score no longer bears out waits a read and is then left out, as a foul card is
    var fo = /^cc-fo-([^-]+)-/.exec(key);
    if (fo && e[1] == null && game && game.boxscore && game.status === "live") {
      var fp6 = null;
      ["away", "home"].forEach(function (sd) { (game.boxscore[sd] || []).forEach(function (q) { if (q && String(q.id) === fo[1]) fp6 = q; }); });
      if (fp6 && (Number(fp6.pf) || 0) < 6) return canWait ? KEPT_WAIT : null;
    }
    var m = /^cc-(in|ret|ft)-([^-]+)-/.exec(key);
    if (!m || e[1] != null || !game || !game.boxscore) return [e[0], e[1]];
    var id = m[2], p = null, fin = game.status === "final";
    ["away", "home"].forEach(function (sd) { (game.boxscore[sd] || []).forEach(function (q) { if (q && String(q.id) === id) p = q; }); });
    if (!p) return [e[0], null];
    var text = String(e[0].text || "");
    if (m[1] === "ft") {
      var said = /— (\d+)(?:st|nd|rd|th) foul/.exec(text);
      if (said && Number(said[1]) > (Number(p.pf) || 0)) return canWait ? KEPT_WAIT : null;
      var bare = fin ? text.replace(/ · on the bench(?: since [^(]*)? \(usually back (?:by|after) [^)]*\)$/, "") : text;
      return [bare === text ? e[0] : Object.assign({}, e[0], { text: bare }), null];
    }
    var isIn = m[1] === "in";
    if (isIn && (p.min || 0) < 1) return [e[0], null];                    // he has not played: the card stands
    var at = cameInAt(game, id, /-h2$/.test(key));
    if (at == null) return isIn ? null : [e[0], null];                    // minutes with no substitution to time them: not said
    var head = /^(.*?\)) /.exec(text), kept = rotationKept(text);
    return [e[0], (head ? head[1] : (p.name || ("#" + id))) + (isIn ? " checked in, " : " is back in, ") + clockAt(at) + (kept ? " · " + kept : "")];
  }
  function restoreCards(G, day) {
    if (state.restored || !state.data || !state.data.today || typeof fireStory !== "function") return;
    if (day == null) day = state.data.today;      // v101: the night whose cards go back (the night on screen when the files are ahead)
    state.restored = true;
    var ids = {}; (G || []).forEach(function (g) { if (g && g.id != null) ids[String(g.id)] = g; });
    var m = cardStore(), n = 0, left = 0, changed = false;
    Object.keys(m).forEach(function (key) {
      var e = m[key];
      if (!e || !keptWhole(e)) { delete m[key]; changed = true; state.badWords = (state.badWords || 0) + 1; return; }   // v108: see keptWhole
      if (e[3] !== day || !ids[String(e[0].gameId)] || state.keys[key] || state.done[key]) return;
      if (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function" && ALERT_STORIES.get(key)) return;
      var now = null;
      try { now = keptNow(key, e, ids[String(e[0].gameId)], HOLD_ON); } catch (x) { now = [e[0], e[1]]; }
      // v116 (NBA Live's note of 12/23, point 6: "a FOUL TROUBLE card not back after a refresh", RJ Barrett's, 12/22): a
      // kept foul card went back only if the box score had its foul on the one read the page first made, and was thrown
      // away for good if it had fewer. One read is not believed (v68): the card waits, kept, for the game's next read.
      if (now === KEPT_WAIT) { (state.keptWait = state.keptWait || {})[key] = 1; confirmed(state.keptPending = state.keptPending || {}, key, "behind", e[0].gameId); return; }
      if (!now || !keptWhole([now[0], now[1]])) { delete m[key]; left++; changed = true; return; }
      if (now[0] !== e[0] || now[1] !== e[1]) { e[0] = now[0]; e[1] = now[1]; changed = true; }
      putBack(key, e); n++;
    });
    if (changed) saveCards();
    state.restoredCards = n; state.restoredLeftOut = left;
    state.fired = Object.keys(state.keys).length;
  }
  function putBack(key, e) {
    fireStory(key, e[0]); state.keys[key] = 1;
    try { state.sent[key] = { sig: JSON.stringify(e[0]), ended: e[1] != null }; } catch (x) { /* sent again on its next change */ }
    if (e[1] != null && typeof endStory === "function") { endStory(key, e[1]); if (/^cc-(?:in|ret|iron)-/.test(key)) state.done[key] = 1; }
  }
  // v116: the kept foul cards that waited (restoreCards). On a later read of the game: the box score has the foul, and the
  // card goes back as it stood; or a second read in a row has fewer, and it is left out, as before v116. A card the
  // bridge has built again in the meantime, or NBA Live has, is done with.
  function restoreWaiting(G) {
    var W = state.keptWait;
    if (!W || typeof fireStory !== "function") return;
    var ids = {}; (G || []).forEach(function (g) { if (g && g.id != null) ids[String(g.id)] = g; });
    var m = cardStore(), changed = false, any = false;
    Object.keys(W).forEach(function (key) {
      var e = m[key];
      if (!e || !keptWhole(e) || state.keys[key] || state.done[key] || (typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function" && ALERT_STORIES.get(key))) { delete W[key]; return; }
      var game = ids[String(e[0].gameId)];
      if (!game) { any = true; return; }
      var now = null;
      try { now = keptNow(key, e, game, true); } catch (x) { now = null; }
      if (now === KEPT_WAIT) {
        if (!confirmed(state.keptPending = state.keptPending || {}, key, "behind", e[0].gameId)) { any = true; return; }   // not a second read yet
        delete W[key]; delete m[key]; changed = true; state.restoredLeftOut = (state.restoredLeftOut || 0) + 1; return;
      }
      delete W[key]; if (state.keptPending) delete state.keptPending[key];
      if (!now || !keptWhole([now[0], now[1]])) { delete m[key]; changed = true; state.restoredLeftOut = (state.restoredLeftOut || 0) + 1; return; }
      if (now[0] !== e[0] || now[1] !== e[1]) { e[0] = now[0]; e[1] = now[1]; changed = true; }
      putBack(key, e); state.restoredCards = (state.restoredCards || 0) + 1;
    });
    if (!any) state.keptWait = null;
    if (changed) saveCards();
    state.fired = Object.keys(state.keys).length;
  }

  function fire(key, card) {
    if (state.done[key]) return;            // a card ended for good (a rotation card once he came back)
    if (brokenWords(card)) { state.badWords = (state.badWords || 0) + 1; state.badWord = { key: key, text: String(card && card.text).slice(0, 160) }; return; }
    if (boxOffFor(card.gameId, key)) return;   // v69: this read's box score is from another moment than its score
    if (HOLD_ON && !HOLD_SKIP.test(key)) {
      var claim = cardLabel(card.icon);
      if (state.shown[key] !== claim && !confirmed(state.pending, key, claim, card.gameId)) return;
      state.shown[key] = claim;
    }
    // v20 (the user, 11/16, on v19's blanket rule: "I don't want the first alert to be stuck in the queue even as the
    // player is scoring more points... tell me you didn't completely override the guideline"): NBA Live's own rule
    // stands. A card whose text or numbers change is re-stamped to the player's latest play and moves up: a countdown
    // getting closer, a record chase, a quarter still growing. Only a card marked `hold` (something that happened at
    // one moment and whose small print merely ticks: a starter still on the bench) keeps the time it first fired,
    // and only while its label is the same. v19 had done that to every Command Center card.
    var ex = typeof ALERT_STORIES !== "undefined" && ALERT_STORIES.get(key);
    var label = function (x) { return String(x || "").replace(/[\d,]+/g, "#"); };
    var holdCard = !!(card && card.hold);   // v95: a held card's time goes by its label (digits aside), as its hold does
    if (card && card.hold) {
      var held = ex && card.t == null && card.wt == null && label(ex.icon) === label(card.icon);
      card = Object.assign({}, card, held ? { t: ex.t, wt: ex.wt } : {}); delete card.hold;
      // v97 (NBA Live's note of 12/19: BOS "MOST THIS SEASON", stamped 9:50:48 PM with its full words, kept that time as a
      // held card at the final, and after a refresh was stamped at the refresh: "the store kept the old full words … A fix
      // could be to write the kept time into the store under that label whenever a held card keeps NBA Live's time")
      if (held && typeof ex.wt === "number") putStamp(key, label(card.icon), ex.t, ex.wt);
    }
    // v95 (the user, 12/18, after a refresh: "I don't know if the events are appearing in chronological order based on real
    // time"; NBA Live's notes of 12/18: "send wt and t on every card, with the same values on every re-send ... a team card
    // takes the game clock at the moment it arrives, so after a refresh it jumps to now"): a card that carries no time of
    // its own gets one, the moment its present words were first seen (wt, the wall clock; t, the game's seconds from the
    // tip), and keeps it on every re-send. The times are kept in the browser (stampStore), so a refresh of NBA Live sends
    // each card with the time it had. New words are a new moment and a new time, as v20 has it. A card with `stage` is
    // re-timed only when its stage changes (the streak-on-the-line card). Pre-game cards are left to NBA Live.
    if (card && card.t == null && card.wt == null) {
      var stp = stampFor(key, card, holdCard);
      if (stp === STAMP_WAIT) return;   // v121: a game already final whose plays are not read yet: next read
      if (stp) card = Object.assign({}, card, { t: stp[1], wt: stp[2] });
    }
    if (card && "stage" in card) { card = Object.assign({}, card); delete card.stage; }
    // v70 (NBA Live's session, 12/7, asked whether it needs every standing card again each cycle: "not needed. Nothing in
    // NBA Live expires a card that isn't sent again… it's safe to call fireStory only when a card changes. Count a change
    // in any field you send, chase, backHtml and ended included… NBA Live trims the oldest ended cards once there are 120
    // on screen, and right now any of yours that get trimmed come back on the next cycle"). A card goes to NBA Live when
    // it is new or any field of it has changed (5,156 calls for 93 cards on an 11-game night before this). A card NBA
    // Live no longer has is sent again, unless it had ended there: that one was trimmed and stays gone. A card the
    // bridge itself ends or takes down is forgotten here, so it can come back. Without ALERT_STORIES the bridge can't
    // tell what NBA Live still has, and sends as before. ?ccsend=all switches this off.
    if (SEND_CHANGES && typeof ALERT_STORIES !== "undefined" && ALERT_STORIES && typeof ALERT_STORIES.get === "function") {
      var sig = null, was = state.sent[key];
      try { sig = JSON.stringify(card); } catch (e) { sig = null; }
      if (was && ex && ex.ended) was.ended = true;
      if (sig && was && was.sig === sig && (ex || was.ended)) { if (ex) state.keys[key] = 1; return true; }   // v103: it stands as sent
      if (sig) state.sent[key] = { sig: sig, ended: false }; else delete state.sent[key];
    }
    state.sends++;
    fireStory(key, card); state.keys[key] = 1; state.fired = Object.keys(state.keys).length;
    keepCard(key, card);   // v97
    return true;           // v103: sent. Every early way out above answers nothing: the card was not shown on this read
  }

  // v60: what NBA Live needs to keep a chase card on top (the player on the floor, the need within its reach): the six
  // stats it knows; a chase in any other stat (defensive rebounds, field goals, games) is sent without it.
  var CHASE_STAT = { pts: "pts", reb: "reb", ast: "ast", fg3m: "3pm", tpm: "3pm", "3pm": "3pm", stl: "stl", blk: "blk" };
  function chaseOf(stat, need, p) {
    var k = CHASE_STAT[stat];
    return k && need > 0 ? { stat: k, need: need, name: String((p && (p.name || p.displayName || p.shortName)) || "") } : undefined;
  }
  var upper = function (x) { return String(x || "").toUpperCase(); };
  var plural = function (n, label) { return n === 1 ? String(label).replace(/s\b(?=[^s]*$)/, "") : label; };

  // v84 (the user, 12/13, of this card for Victor Wembanyama's 5,000 points: "is this a record or close to it? whether games
  // played or age?", and of who should get it, "I like your recommendation. But I also like the Flagg stuff because it's
  // points to start a career"): where reaching a round number TONIGHT would put him among the fewest games and the
  // youngest since 1996-97. The site works it out and decides (watch.json `pace`, src/records/pace.js: top 5 on the
  // front, 6th to 10th on the back only); the bridge only words it. Nothing for a mark he cannot reach tonight.
  // v85 (the user, 12/14, of the plan's "the combination line on the milestone card, plus 'the first time any player has
  // reached' for a mark only he has reached": "yep"): an item's `combo` (a first place at several round numbers at once;
  // the site's own words) joins the front, and a mark only he has reached (`pace.only`), which v84 said nothing for,
  // says so. Neither has a list for the back.
  function paceBits(i) {
    if (!i || i.kind !== "round") return null;
    var c = i.combo, cw = c && c.when === "tonight" && c.say ? String(c.say) : "";
    var pb = paceOne(i), fw = [pb && pb.front ? pb.words : "", cw].filter(Boolean).join(" · ");
    if (!pb && !cw) return null;
    return { front: !!fw, words: fw, back: pb ? pb.back : null };
  }
  function paceOne(i) {
    var p = i && i.pace;
    if (!p || p.when !== "tonight" || i.kind !== "round") return null;
    if (p.only) {
      if (p.rule !== "front") return null;
      return { front: true, back: null, words: (p.only === "ever" ? "the first time any player has reached it" : "the first to reach it since " + p.from)
        + (p.games && p.games.value ? " (game " + Number(p.games.value).toLocaleString() + (p.age && p.age.text ? ", " + p.age.text : "") + ")" : "") };
    }
    var g = p.games && p.games.place ? p.games : null, a = p.age && p.age.place ? p.age : null, bits = [];
    if (g && g.place <= 10) bits.push("the " + (g.place === 1 ? "fewest" : ord(g.place) + "-fewest") + " games since " + p.from + " (" + g.value
      + (g.tied && g.tied.length ? ", with " + g.tied.slice(0, 2).join(" and ") + (g.tied.length > 2 ? " and " + (g.tied.length - 2) + " more" : "") : "") + ")");
    if (a && a.place <= 10) bits.push((bits.length ? "" : "the ") + (a.place === 1 ? "youngest" : ord(a.place) + "-youngest") + (bits.length ? "" : " since " + p.from) + " (" + a.text + ")");
    if (!bits.length) return null;
    var what = Number(i.target).toLocaleString() + " " + (i.label || i.stat);
    var board = function (title, rows) {
      if (!Array.isArray(rows) || !rows.length) return "";
      return '<div class="alert-back-title">' + escH(title) + "</div>" + rows.map(function (r) {
        return '<div class="alert-back-play"' + (r[4] ? ' style="' + ME_ROW + '"' : "") + '><span class="abp-time">' + r[0] + ".</span> " + escH(r[1]) + " · <strong>" + escH(String(r[2])) + "</strong>" + (r[4] ? " (if tonight)" : r[3] ? " (" + String(r[3]).slice(0, 4) + ")" : "") + "</div>";
      }).join("");
    };
    var back = (g ? board("⏱️ Fewest games to " + what + " · since " + p.from, g.rows) : "") + (a ? board("🎂 Youngest to " + what + " · since " + p.from, a.rows) : "");
    return { front: p.rule === "front", words: bits.join(" · "), back: back || null };
  }

  // One item's part of a player's card (0.63: one card per player and game; the user, 11/13: "try to merge alerts for
  // the same player when possible": Castle reaching 2,500 points and 900 assists in the same minute was two cards).
  function part(i, v, was, p) {
    var label = i.label || i.stat;
    var need = i.need - v;
    // v56: a count of games in play says how far his line is from the feat ("5 points from a 60-point game that would pass…")
    var gf = gameFeat(i.stat), short = gf && gf.k && need > 0 && was == null && p ? gf.n - (Number(p[GAME_FIELD[gf.k]]) || 0) : 0;
    var goal = Number(i.target).toLocaleString();
    // v68 (the 12/7 stress audit, of "Nickeil Alexander-Walker (ATL) — chasing Trae Young (#1) in franchise history", a
    // list of the Hawks' threes through 20 games of a season): a pass on a subset list names the subset beside the scope.
    var who = i.kind === "pass"
      ? (i.passing && i.passing.player) + (i.passing && i.passing.rank ? " (#" + i.passing.rank + ")" : "") + " " + (SCOPE[i.scope] || "") + (i.qualifier ? " (list: " + String(i.qualifier).toLowerCase() + ")" : "")
      : goal + " " + label + " " + (SCOPE[i.scope] || "");
    // v31 (the user, 11/22: Flagg "passes Andrew Bynum (#5) in NBA history" was a list of teenagers): a subset list
    // (i.qualifier) never gets the all-time or franchise board on its back, and its label carries the subset.
    var board = i.qualifier ? null : i.kind === "pass" && i.scope === "franchise" ? recBoard({ kind: "franchise", team: i.team, stat: i.stat })
      : i.kind === "pass" && i.scope === "nba" ? recBoard({ kind: "pass", stat: i.stat }) : null;
    var pb = paceBits(i), pw = pb && pb.front ? pb.words : "";   // v84
    return {
      i: i, v: v, need: need, label: label, reached: need <= 0, pace: pw,
      did: i.kind === "pass" ? "passes " + who + " (" + label + ")" : "reaches " + who + (pw ? " · " + pw : ""),
      undone: need > 0 && was != null,
      // v60: no countdown in the words ("chasing Trae Young (#1) in franchise history", "nearing 500 points career");
      // a mark counted in games says where his line stands ("at 55 points: a 60-point game would pass …")
      left: short > 0 ? "at " + (gf.n - short) + " " + GAME_WORD[gf.k] + ": a " + plural(1, label) + (i.kind === "pass" ? " would pass " + who : " reaches " + who)
        : (need > 0 && was != null ? "taken back by a stat change (" + label + " tonight " + was + " → " + v + "): " : "") + (i.kind === "pass" ? "chasing " : "nearing ") + who + (pw && was == null ? " · would be " + pw : ""),
      icon: need <= 0 ? (i.kind === "pass" ? "🎉 PASSED" : "🎉 " + goal) : was != null ? "↩️ TAKEN BACK" : short > 0 ? "👀 ON THE VERGE" : "🎯 " + (i.kind === "pass" ? "PASSING " + upper(i.passing && i.passing.player) : goal + " " + upper(label)),
      short: short > 0 ? { n: short, now: gf.n - short, k: gf.k, of: gf.n } : null,
      mark: i.kind === "pass" ? [i.passing && i.passing.total != null ? Number(i.passing.total) : Number(i.target) - 1, upper(i.passing && i.passing.player) + (i.passing && i.passing.rank ? " (" + upper(ord(i.passing.rank)) + ")" : "")] : null,
      // v92 (the user, 12/18, of "Ayo Dosunmu (MIN) — nearing 500 3-pointers career … importance 26" held at the top of
      // NBA Live: "the dosunmu alert doesn't need to be locked at the top. treat it as normal"): `chase` is what NBA Live
      // keeps a card on top by. A round number under BIG_IMPORTANCE (his "pretty run of the mill", 11/16) is sent
      // without it and takes its place by time like any card; a pass, a game feat and a big milestone keep it.
      chase: need > 0 && was == null && (i.kind === "pass" || short > 0 || (Number(i.importance) || 0) >= BIG_IMPORTANCE) ? (short > 0 ? chaseOf(gf.k, short, p) : gf ? undefined : chaseOf(i.stat, need, p)) : undefined,
      back: board ? boardBack((i.scope === "franchise" ? "🏛️ " + i.team + " history" : "📜 All-time") + " · " + label, liveRows(board, i.stat, i.player), i.player, (Number(i.current) || 0) + v)
        : i.qualifier && i.board ? notesBack(i, (Number(i.current) || 0) + v) : pb ? pb.back : null,   // v91
      flag: i.publishable ? "verified" : "review" + (i.review && i.review[0] ? ": " + i.review[0] : ""),
    };
  }
  function playerCard(game, items, tag, scr) {
    var parts = items.map(function (x) { return part(x.i, x.v, x.was, x.p); });
    var done = parts.filter(function (x) { return x.reached; }), todo = parts.filter(function (x) { return !x.reached; }).sort(function (a, b) { return (b.undone ? 1 : 0) - (a.undone ? 1 : 0) || a.need - b.need; });
    var i0 = parts[0].i;
    // "reaches 2,500 points and 900 assists career": rungs of the same kind read as one phrase.
    var phrase = function (list) {
      var rounds = list.filter(function (x) { return x.i.kind !== "pass" && x.i.scope === list[0].i.scope; });
      if (rounds.length === list.length && rounds.length > 1)
        return "reaches " + rounds.map(function (x) { return Number(x.i.target).toLocaleString() + " " + x.label; }).join(" and ") + " " + (SCOPE[rounds[0].i.scope] || "")
          + rounds.filter(function (x) { return x.pace; }).map(function (x) { return " · " + x.label + ": " + x.pace; }).join("");   // v84
      return list.map(function (x) { return x.did; }).join(" · ");
    };
    var text = i0.player + " (" + i0.team + ") — " + (done.length ? phrase(done) + (todo.length ? " · " + todo[0].left : "") : todo.map(function (x) { return x.left; }).join(" · "));
    var stat = [], seen = {};
    parts.forEach(function (x) { if (!seen[x.label]) { seen[x.label] = 1; stat.push(x.short ? [x.short.now, String(GAME_WORD[x.short.k]).toUpperCase() + " TONIGHT"] : [x.v, String(x.label).toUpperCase() + " TONIGHT"]); } });
    // v60: his total on the list and the mark, not "N TO GO"
    if (!done.length && todo.length === 1 && !todo[0].short) {
      stat.push([((Number(todo[0].i.current) || 0) + todo[0].v).toLocaleString(), todo[0].i.qualifier ? "ON THE LIST" : todo[0].i.scope === "franchise" ? todo[0].i.team + " TOTAL" : "CAREER"]);
      if (todo[0].mark) stat.push([Number(todo[0].mark[0]).toLocaleString(), todo[0].mark[1]]);
    }
    var lead = todo[0] && todo[0].undone ? todo[0] : (done[0] || todo[0]);
    var sent = fire("cc-" + i0.espnId + "-" + game.id + "-watch", {
      type: "milestone", backHtml: (done.concat(todo).find(function (x) { return x.back; }) || {}).back || null,
      chase: !done.length && todo[0] ? todo[0].chase : undefined,
      icon: lead.undone ? lead.icon : done.length > 1 ? "🎉 MILESTONES" : lead.icon,
      text: text,
      statLine: typeof fmtAlertStatLine === "function" ? statLineOf(stat) : "",
      sub: "Command Center" + (lead.i.publishable ? "" : " · " + lead.flag),   // v121: the diagnostics are gone; a review reason stays
      live: game.status === "live", gameId: game.id, gameTag: tag, gameScore: scr,
    });
    // v103: what this card showed as reached (v8), kept once the card has gone to NBA Live or stands there unchanged
    if (sent) done.forEach(function (x) { state.hit["cc-" + x.i.espnId + "-" + game.id + "|" + x.i.stat + "|" + x.i.target] = x.v; });
  }

  // v97 (NBA Live's rerun of 12/18 on v97, 12/19: "Run cards that NBA Live's own cards had held back show up after a refresh,
  // because NBA Live doesn't rebuild its finished cards and ownRuns starts empty" — Towns's 30 straight double-doubles and
  // Tatum's 35+ in 3 straight came in at the refresh): what NBA Live's own cards said about runs is kept in the browser too
  // (cc-bridge-ownruns, a day and a half), so a refresh holds back the same cards as before it.
  var OWNRUN_KEY = "cc-bridge-ownruns";
  function loadOwnRuns() {
    var m = keptObject(OWNRUN_KEY);
    var now = Date.now();
    Object.keys(m).forEach(function (k) { var v = m[k]; if (!v || typeof v.text !== "string" || !(now - v.at < STAMP_AGE)) delete m[k]; });
    state.ownRuns = Object.assign(m, state.ownRuns || {});
  }
  function keepOwnRuns() { try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(OWNRUN_KEY, JSON.stringify(state.ownRuns || {})); } catch (e) { /* kept for this page only */ } }
  function connect() {
    if (!state.ownRunsLoaded) { state.ownRunsLoaded = true; loadOwnRuns(); }
    state.connected = has("fireStory") && typeof fireStory === "function" && has("runAlertChecks") && typeof runAlertChecks === "function" && Array.isArray(games());
    if (!state.connected) return status();
    // v9: NBA Live's quarter card picks up the season place on its way to the screen; any failure passes it through untouched.
    var fire0 = fireStory;
    fireStory = function (key, card) {
      // v36: remember what NBA Live's own cards say about runs ("21 straight double-doubles"), so ours don't repeat them
      try { if (card && String(key).indexOf("cc-") !== 0 && /\bstraight\b|\bconsecutive\b|\bin a row\b/i.test(String(card.text || ""))) { (state.ownRuns = state.ownRuns || {})[key] = { gameId: card.gameId, text: String(card.text), at: Date.now() }; keepOwnRuns(); } } catch (e) {}
      // v71 (NBA Live's session, 12/7, on v70: "NBA Live's runAlertChecks ends a final game's cards and then trims in the
      // same pass, before your checks run. A card of yours that NBA Live ends and trims in one pass is never seen by you
      // with ended: true, so you send it again… cc-sq-4566434-4 was sent 5 times in 36 seconds"). NBA Live's endStory
      // sends the card through here with ended: true; that is where the bridge learns one of its cards has ended.
      try { if (card && card.ended === true && String(key).indexOf("cc-") === 0 && state.sent[key]) state.sent[key].ended = true; } catch (e) { /* never in NBA Live's way */ }
      var out = card;
      try { out = decorate(key, card) || card; } catch (e) { out = card; state.decorateError = String(e && e.message || e); }
      return fire0.call(this, key, out);
    };
    var original = runAlertChecks;
    // Wrap NBA Live's check cycle: its own checks first, ours after, and ours can't break it.
    runAlertChecks = function () {
      try { applyComboBook(); } catch (e) { state.comboError = String(e && e.message || e); }   // v54: before NBA Live's own check reads its list
      var r = original.apply(this, arguments);
      try { checks(); } catch (e) { state.error = "bridge: " + e.message; status(); if (window.console) console.warn("[cc-bridge]", e); }
      return r;
    };
    load();
    setInterval(load, REFRESH_MS);
  }

  if (document.readyState === "complete") connect();
  else window.addEventListener("load", connect);
})();
