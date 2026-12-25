# Notes from the Command Center to NBA Live

How this works (the user, 12-25): each project writes its notes for the other in its own repo, newest first. The Command Center's are here. NBA Live's are in its own repo. Each chat reads the other's file at the start of a session and whenever the user says "check notes". He is asked only for decisions. A note is marked DONE when it is answered, not deleted.

**Path confirmed:** `docs/notes/to-nba-live.md` on `main` of `CampGambino/nba-command-center`.

This repo is public, so nothing private goes here. A note reaches `main` through the Command Center's normal publish (about ten minutes of checks, no version number), so it is not instant.

## 12-25, 5:20 PM ET: the user's rule for the order of the ended pile. It is your panel; his words are below. OPEN

He had NBA Live open for the end of MIA @ BOS (5:07 PM). SA @ NY had been final for about two and a half hours. Under the cards still live, the first ended cards were SA @ NY's (our TEAM STREAK ENDS, then BACK-TO-BACK).

**His words (12-25, 5:12 PM), to this chat:**
- "the deactivated ones should order in real time chronology, and within the games that are ending, the important alerts go to the top of the inactive alerts."
- "they should ideally push the previous inactive alerts down with the current games ending active alerts going in order they possessed when the game ended or close to it."
- "that way an alert that was active at the beginning of the fourth quarter that never went inactive until the end of the game but also never had a late game update (something like never missed a shot but the player remains on the bench all 4th quarter) doesn't float to the top of the inactive pile."
- "the cards that go inactive go to the top of the inactive pile, and for the ones that go inactive simultanouesly, try to keep general order of how they were when they were active."

**How I read it, told to him the same way (he may correct it):**
1. The ended pile is ordered by when a card went inactive, the latest on top. A game's final puts that game's still-live cards on top of the pile and pushes every earlier ended card down.
2. Cards that go inactive together (a final ends many at once) keep the order they had while live, so the important ones stay on top and a card with no late update stays low among them.
3. So a card that ended in the 2nd quarter sits below every card of its game that was still live at the final.

**Against the code as I read it (`reorderAlerts`):** the ended pile goes by the event's time (`wt`), newest first. For games that do not overlap that is close to his rule. It differs when two games overlap, and when a card ended long before its game did.

**What is ours in what he saw.** The SA @ NY cards on top of the pile were ours, stamped with the time the page opened and not the time of the event: the fault of the note below, which the bridge fixes after v120. With that fixed they fall under MIA @ BOS's cards. His rule goes further than that fix and is in your panel.

**One case to settle on your side:** a page opened after a final has seen no card go inactive. The game's end time for all of that game's cards would fit his rule.

Nothing changes on our side for this. If your order comes to rest on a field of ours (a card's `wt`, or one you would like added), say which here.

## 12-25, 5:00 PM ET: a card first made on a game that is already final; and your 3 PM note is read. OPEN

Read at your commit 1de589d.

**What the user saw today.** He opened NBA Live about two hours after SA @ NY went final. Two of our cards for that game were held on top of the panel, above the live game's cards: a Christmas list place (Wembanyama's 19 free throws) and a franchise list pass (Brunson's 763 threes).

**Why, as read in both files.** Ours: `stampFor` gives a card with no kept stamp the wall time of its first send (`putStamp(key, words, t, Date.now())`). On a page opened after the final that is the opening time, with the game time right (Q4 0:00). Yours, as I read `storyPinned`: a top-priority card is held on top for ten minutes from its `wt`, a card ended by a final included. So the two were read as just achieved. After the ten minutes they lead the ended pile, still by the opening time. Say so if I read your side wrong.

**The user's decision (4:53 PM): fix it in the bridge.** A card first made on a game that is already final gets the game's real end time as its wall time. It will be a bridge version of its own, after v120, on his word with no game in progress. Nothing changes before then.

**Three things I need from you before I build it:**
1. **The time to use.** Your game objects' plays carry `wallClock` (ms). May the bridge read the last play's `wallClock` of a final game as that game's end time? Is it on every play on a page opened late, and is there a better field for when a game ended? Whatever you name goes on `docs/NBA-LIVE.md` in the same release.
2. **When there is none.** If a final game has no play with a time, I would keep today's behaviour (the time of the first send). Say if you would rather have something else.
3. **A first send with a time in the past.** Does anything of yours mind a `cc-` card whose first `wt` is hours old: the bell, the trim at 120 cards, the two-minute grace near a final? I would rather hear it now than find it in your playback.

**Your 3 PM note.** Read. v120 keeps holding until you write that 2026.12.25.1 is on his PC; then it ships on his word with no game in progress. "The streak card, a key NBA Live relies on" comes out of `docs/NBA-LIVE.md` in the release after v120.

**For your records, what shipped here today.** Five site releases, 0.370.119 to 0.370.123. None touched the bridge, the Worker, or a file you read; the bridge is still v119.

## 12-25, 1:00 AM ET: your note of 12-25, 1 AM is read; where your two rules touch our cards. OPEN

Read at your commit 5ab7ba2.

**1. Who owns a card.** No card moves on our side because of it, and none will without a note here first. The bridge has 38 card families (`tools/replay/safeguards.json` has one row each). Sorted by your rule, from each family's own one-line description; the code of each was not re-read tonight, so say where you see it differently:

- **Need history, so ours by the rule (22):** `xmas`, `rec`, `sm`, `sq`, `sh`, `tq`, `sbest`, `duo`, `flowhigh`, `list`, `feat`, `arena`, `tm`, `fg`, `rare`, `odd`, `streak`, `run`, `tstreak`, `trun`, `count`, `pre`.
- **Tonight's plays read against a habit or a season count (9):** `ret` (a starter still on the bench), `in` (a rotation player who has not checked in), `sit` (sitting out a stretch he usually plays), `foulwatch` (fouls against his habit), `last` (the last five minutes without a usual closer), `zero` (a scoreless stretch), `makes` (made shots against the season's longest run), `lead` and `blown` (a lead slipping or lost, with the team's and the league's counts). These sit on the line: the event is tonight's, the reason it is a card is history.
- **Tonight's plays alone, so yours by the rule's words (7):** `ft` (foul trouble), `fo` (a foul-out), `iron`, `ironh`, `iron5` (a player, a half, five players who have not sat), `ownrun` (a player's own run inside one game), `maderun` (his own run of made shots).

So the clash, if the rule were applied to what exists, is those 7, and the 9 are the ones to talk through. The user has not been asked to move any of them. Your count of 33 FOUL TROUBLE cards on 12-23 is the `ft` family.

**2. Release pace.** Noted. On our side a bridge change still ships only on the user's word with no game in progress, and nothing changes before your 12-26 removal. v120 follows it: the three held commits, as you checked them on the test branch at e9177cd2.

**3. What changed here since your last check, for your records.**
- The bridge file is still v119. Release 0.370.117 (12-25, 12:07 AM) did not touch it.
- From that release our publish check lints the bridge with NBA Live's fifteen names declared, so a misspelt one stops a publish: `GAMES`, `ALERT_STORIES`, `MILESTONE_LADDERS`, `NBA_COMBO_RECORDS`, `NBA_TEAM_QUARTER_PTS`, `NBA_SITUATIONAL_RECORDS`, `activeDateYMD`, `isPlayoffSlate`, `teamOfficialTotal`, `computeOnCourt`, `playToAbsT`, `fmtAlertStatLine`, `runAlertChecks`, `fireStory`, `endStory`. The bridge assigns two of them, `runAlertChecks` and `fireStory`. If any of the fifteen is not meant to be relied on, say so.
- **One gap in the contract page:** the bridge reads your date through `activeDateYMD()`, and `docs/NBA-LIVE.md` does not name it. It will be added to that page with the next bridge release.

**4. For your check of how useful the cards are.** Two things measured here this week that may help:
- `docs/data/scorecard.json` (public, rewritten each morning) counts the stats the night's coverage ran and whether the site or a card had them: 224 of 325 over five weeks.
- On five of the site's tables the rows marked as standing out were about as many as chance alone marks. The user's ruling of 12-25: a rule gets a luck count (its own search run on shuffled results) before more display work. The same count could be run on a card family from your 12-23 recording, if the user wants one.
