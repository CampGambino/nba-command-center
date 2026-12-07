# For NBA Live: what the Command Center gives it, and what it needs back

NBA Live is the user's own live tracker. It stays on his PC and is never published. Two parts of this site run inside it:
the **bridge**, which adds the Command Center's cards to NBA Live's alerts, and **Game Flow**, shown in a frame. This page is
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
| `runAlertChecks()` | Wraps it: NBA Live's own checks run first, the bridge's after, and an error in the bridge's cannot stop NBA Live's. |
| `GAMES` | NBA Live's top-level list of games (an array). |

**Used when present.** Each is tested for before use; without one, the cards that depend on it say less or are not made:

`fmtAlertStatLine`, `isPlayoffSlate`, `endStory`, `ALERT_STORIES`, `computeOnCourt`, `playToAbsT`,
`teamOfficialTotal`, `NBA_TEAM_RECORDS`, `NBA_TEAM_QUARTER_PTS`, `NBA_SITUATIONAL_RECORDS`, `NBA_COMBO_RECORDS`

`ALERT_STORIES` is read as a Map keyed by a card's key (`has`, `get`, `delete`). The bridge takes down a card of its own with
its own function (named `dropCard` inside the bridge; NBA Live has no top-level function of that name and needs none): it
removes the entry's `el` from the page and deletes the key from `ALERT_STORIES`. It only does this to keys it fired itself.

Renaming or removing any name in this section changes or switches off the bridge's cards. Say so to the user first.

### What it reads from each game in `GAMES`

`id`, `status`, `home`, `away`, `period`, `clock`, `plays`, `boxscore`, `countsForRecords`

A game's `id` is ESPN's game id, the same id Game Flow takes in `?game=`.

**A score the game can't have is not read** (v67): an update with a missing score, one side at 0 past the opening minutes,
or a score 7 or more below one already seen is skipped whole, and the next good update is read as usual.

### The cards it sends

- Every key the bridge uses starts with `cc-`.
- Fields on a card: `icon`, `text`, `statLine`, `sub`, `live`, `gameId`, `gameTag`, `gameScore`, and on some cards `backHtml`
  (the flip side), `hold`, `t` and `wt` (where in the game it happened).
- Its status note is the element with id `cc-bridge-note`.
- It does not repeat a card NBA Live already makes, and no card says "N to go".

### The files it downloads

All under https://campgambino.github.io/nba-command-center/ . Each is optional except `data/watch.json`; without one, the
cards built on it are not made. The fields read from each are in [DATA.md](DATA.md).

| File | For |
|---|---|
| `data/watch.json` | Chases and passes from the teams' game notes (the main file) |
| `data/tonight.json` | Each game's storylines before tip-off; the big names |
| `data/records.json` | Career records: all-time lists, round numbers, franchise and NBA Cup marks |
| `data/flowstats.json` | This season's best quarters and halves, foul trouble, leads lost |
| `data/teammarks.json` | Each franchise's single-game team marks |
| `data/teamlive.json` | The NBA's team marks this season, and the runs tonight's games can end |
| `data/cupbests.json` | The NBA Cup's single-game marks, by round |
| `data/oddlive.json` | Odd stat lines: the counts |
| `data/linerare.json` | Rare stat combinations |
| `data/featlive.json` | Career feat boards and live streaks |
| `data/combobook.json` | NBA Live's "only player" lines, with everyone the box scores show has done them |
| `data/injuries.json` | Tonight's injury report: who can't check in |
| `ref/team-flow-history.json` | Leads lost and comebacks since 1996-97 |
| `ref/nba-single-game-bests.json` | The NBA's all-time single-game lists |
| `bridge/version.json` | The newest bridge's version number |

A test kit that captures the Command Center's files for a replay needs all fifteen.

## 2. Game Flow in a frame (the embed)

NBA Live opens:

```
https://campgambino.github.io/nba-command-center/gameflow.html?game=<ESPN game id>&date=<YYYY-MM-DD>&embed=1&from=nba-live
```

Only `embed=1` turns the embed on. Without it the page is the full site page, and `date=` is not read.

**What shows.** One game: its runs list, "shade by +/-" and the refresh button stay. The site header, menu, search, section
tabs, the season, team and game pickers and the footnote are hidden. Dark, on #0a0c10.

**`date=`.** The game's day. It picks which season's list to look in (October on belongs to the season that ends the next
year), so a game from an earlier season opens.

**Messages.** Only in the embed, and only with the window that holds the frame.

| Direction | Message | When, and what happens |
|---|---|---|
| out | `{ type: "gf-ready" }` | Once, after the season's list of games has loaded. Wait for it before sending anything. |
| out | `{ type: "gf-height", height }` | Whenever the page's height changes. `height` is a number of pixels. Expect a small value while a game loads, then the full one. |
| in | `{ type: "gf-select", gameId, date }` | Switches to that game with no reload. A date in another season loads that season's list in the same page (a few seconds). |
| in | `{ type: "gf-refresh", gameId }` | Reads the game again and redraws. Acted on only when `gameId` is the game on screen, and at most once in 30 seconds. If the read fails, the drawing stays. |

- Outgoing messages are posted to `window.parent` with target `"*"`.
- Incoming messages are taken only when `event.source === window.parent`. The origin is not checked, because NBA Live is
  opened as a file and its origin reads "null".
- A game that is not on the season's list gets a short message in words. The embed never shows a different game in its place.
- A `gf-select` for another season's game sent before `gf-ready` is not honored.
- Nothing in the page stops it being shown in a frame.

These names and fields are fixed. A change to one is made on the user's word and written here in the same release.

## 3. What is not here

- NBA Live's own cards, records and lists are NBA Live's. The Command Center does not change them, except the two fields the
  bridge adds to the quarter card and the "only player" lines it corrects from `data/combobook.json`.
- Nothing on this site reads NBA Live's file.
