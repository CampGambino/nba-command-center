# Published data: who reads what

The build writes `docs/data/*.json` and GitHub Pages serves it. The website's own pages live in this repo and change with the data, and their checks are in `tests/run.js`. Two readers live **outside** the repo's release cycle, and they break silently if a field they read is renamed or removed:

- **NBA Live**, through the bridge (`docs/bridge/cc-bridge.js`), loaded from the site, and on its own for one file (`data/highs.json`).
- **The Cloudflare Worker** (`cloudflare/`), which reads three files from `raw.githubusercontent.com`.

What they read is listed below and checked against the real published files on every test run (`tests/contracts.js`, the `CONTRACT` list). **Adding a field is always safe. Renaming or removing one listed here means changing the reader in the same version and updating `CONTRACT`. Bridge changes only on the user's go.**

## NBA Live (the bridge)

Everything NBA Live takes from this site, the bridge's needs and the Game Flow embed's messages included, is in [NBA-LIVE.md](NBA-LIVE.md).

| File | The bridge takes it when | Fields it reads |
|---|---|---|
| `data/watch.json` | always (its main file) | top: `today`, `teams[]`; team: `team`, `items[]`; item: `espnId`, `player`, `stat`, `label`, `kind`, `scope`, `target`, `need`, `importance`, `pTonight`, `publishable`, `tracking`, `review`, `origin`, and since bridge v84 the optional `pace` (`rule` "front" or "back", `when` "tonight" or a date, `from`, `n`, since 0.327.0 `thin` (how many players the place is among, at a mark fewer than 30 have reached; a place below 2nd there is null) and `only` ("ever" or "since": he is the only player at the mark, and both places are null), `games: { value, place, tied, rows }`, `age: { text, place, rows }`; rows are `[place, player, value, date, 1 for him]`), and since 0.328.0 the optional `combo` (several round numbers at once, only when he would be first: `when`, `say`, `need: [[stat, mark], ...]` with the one he is reaching first, `n` players at it, `from`, `games: { value, first, tied, next: [player, games] }`, `age: { text, first, next: [player, age] }`; the bridge reads it from v85, for tonight only; since 0.330.0 `next` in `age` has the age in days as a third entry), and since 0.330.0 the optional `chase` on tonight's items (`say`, `status` "on" or "close", `by` "games" or "age", `key`: a record still ahead of him with its deadline within ten games; the whole list is `data/chase.json`). It skips items with `origin: "espn"`, `stale`, no `espnId` or no `need`. |
| `data/chase.json` | always, since 0.330.0 | top: `today`, `generatedAt`, `from`, `fromBy`, `rows[]`, `ended[]`; row: `key`, `id` (ESPN), `player`, `team`, `kind` "single" or "combo", `stat` and `mark` (the round number he is reaching), `what` (the words: "700 points", "14,000 points and 4,000 assists"), `parts` (a combination's `[[stat, mark]]`), `by` "games" or "age", `holder`, `rec` (his games, or his age), `from`, `games`, `total`, `need`, `more` (`[[stat, count]]`, a combination's other parts not reached yet), `avg`, `needPer`, `ratio`, `status` "on" or "close", `left` (games to tie, a games record) or `deadline` and `gamesEst` (an age record), `also`, `proj: { game, date }`, `say`; an ended row is the row as it last stood with `ended: { date, why: "set" \| "tied" \| "late" \| "gone" \| "off", text }`, kept seven days. Rule and choices: `src/records/chase.js`. Read by `chase.html`; the bridge does not read it. |
| `data/records.json` | `items` is a list | item: `id`, `who`, `team`, `stat`, `label`, `kind` (only `pass`, `round`, `franchise`, `cup`), `need`, `target`, `score`, `text`; `passing` (who is passed) and `rank` on passes; `pTonight` where a chance was worked out; (v29) `tier` on a points pass that enters the top 100/75/50/25; `boards.pts` runs to about 120 ranked names |
| `data/tonight.json` | `games` is a list | game: `away`, `home`, `lines[]`; line: `kind`, `text`; a line with `bg` or (v29) `siteOnly` gets no pre-game card |
| `data/teammarks.json` | `v === 1` and `teams` | each team's single-game marks |
| `data/oddlive.json` | `v === 1` and `t` | the odd-line counts |
| `data/flowstats.json` | `quarters` is a list | `quarters`, `halves`, `teamQuarters` (season-best lists) |
| `ref/nba-single-game-bests.json` | always | the all-time single-game lists |
| (none since v28) | | the odd-line rules (`src/situations/oddlines.js`) are compiled into the bridge by `tools/bundle-bridge-rules.mjs`; the bridge downloads data only |
| `data/linerare.json` | `v === 1` and `combos` | the rare-combination boundaries and named games (0.141.17) |
| (none since v28) | | the rare-combination rules (`src/situations/linerare.js`), compiled in the same way |
| `data/featlive.json` | `v === 1` and `boards` | (v29, 0.142) `asOf`, `through`; `boards[key]`: `label`, `one`, `min`, `max`, `td`, `caveat`, `rows[]` (`name`, `id`, `team`, `live`, `now`, `games`); `streaks[]`: `id`, `name`, `team`, `tests`, `label`, `n`, `source`, `since`, `list`; `teamStreaks[]`: `team`, `kind`, `n`, `opp`, `home`, `min`, `max`, `label`; (v33) a `streaks[]` entry with `tests: ["play"]` is a games-played run, and `ironman[]` (`id`, `name`, `team`, `n`, `rank`) is the 25 longest; (v34) NBA Live cards those runs on every 50th game only; (v36, 0.166.0) a `streaks[]` entry with `source: "box"` is a player's run counted across seasons, with `bar` (the length at which this kind of run is carded), `start`, and `atLeast` when the run reaches the first game on file; a `source: "notes"` entry is no longer written and the bridge cards none; `bars` (label to bar) and `unweighed` are for reading, not read by the bridge; (v37, 0.168.0) a box run may carry `leader` (the league's longest active run of its kind), `tied`, and `everyGame` (the leader in 10+ or 20+ points: carded every game, its `bar` halved); `leaders` (label to `n`, `names`) is for reading Since 0.331.0 `gpTable`: every active run of consecutive games played, for the Trends page's table: `[espn id, name, team, games, the run's first game, his last missed game this season or null, his last game]`, longest first (`gpRuns` holds the same runs as `[id, games, last game]` for the notes check). |
| (none) | | the feat and streak rules (`src/records/featlive.js`), compiled in the same way (FEAT_RULES) |
| `data/teamlive.json` | `v === 1`, `marks`, and `runs` is a list | (v65) `marks.most`, `marks.fewest`: the NBA's team marks this season; (v81, optional) `lists[stat].most`, `.fewest`: the season's list behind each mark, rows of `[value, team, date, opponent]`, best first; `runs[]`: `team`, `opp`, `kind`, `won`, `n`, `from`, `last`, `atLeast`, `window` |
| `data/stat-changes.json` | `v === 1`, `changes` and `flags` are lists | (0.319.0; read by NBA Live itself) `changes[]`: a line of a finished game that ESPN's box score now shows differently from what was stored: `scope` ("player", "team" or "game"), `game`, `date`, `away`, `home`, `away_id`, `home_id`, then `player`, `name`, `team`, `team_id`, `stat`, `old`, `new` (or `away_pts`, `home_pts`, `old_away_pts`, `old_home_pts` for a game), `source`, `seen`, and `last` when it changed again; `flags[]`: season totals where ESPN and NBA.com disagree (`player`, `name`, `team`, `team_id`, `stat`, `espn`, `nba`, `scope`, `seen`), never applied. Field by field on `docs/NBA-LIVE.md` |
| `data/christmas.json` | `v === 1`, `singleGame` and `players` | (v96) Christmas Day: `singleGame`, `rookie` (the guide's lists, rows `[value, player, year, team, "vs"/"at", opponent, ot]`), `career` (rows `[value, player, games]`), `teamGame`, `franchiseHighs`, `tripleDoubles`, `fortyInDebut`, `players` (ESPN id → `{ n, t, c: [g, w, l, pts, reb, ast, stl, blk, fg3m, fgm, ftm] }`), `played` (this season's 12/25 box scores), `rookies` (ESPN ids) |
| `data/cupbests.json` | `v === 1` and `books.all` | (v66) the NBA Cup's single-game marks: `cols`, and a book for every Cup game and for each round |
| `data/combobook.json` | `v === 1` and `lines` is an object | (v54) NBA Live's "only player" lines, each with `also` (everyone the box scores show has done it); `before`, `from` |
| `data/injuries.json` | `players` is a list | (v62) player: `team`, `name`, `status` |
| `ref/team-flow-history.json` | `v === 1` and `keys` | (v63) leads lost and comebacks by season: `since`, `through`, `keys`, and a table per key |
| `bridge/version.json` | `version` is a number | tells NBA Live a newer bridge exists |

## NBA Live (on its own)

One file NBA Live downloads itself, not through the bridge (0.253.0; first written down here in 0.283.0). Its fields and the rules for `top` are in [NBA-LIVE.md](NBA-LIVE.md), section 3.

| File | NBA Live takes it when | Fields |
|---|---|---|
| `data/highs.json` | its own check (NBA Live's file is not read from here) | `today`, `through`, `players[id]` (`n`, `t`, `gp`, `gpE`, `last`, `rk`, `cgp`, `s`, `c`, `vs`, `lo`), `best.player`, `best.rookie`, `best.team`, and from 0.283.0 `top.player`, `top.team` |

## The Worker

| File | Read by | Fields it reads |
|---|---|---|
| `data/tonight.json` | the storyline digests (`cloudflare/digest.js`) | `today`, `games[]` with `away`, `home`, `start`, `lines[]` |
| `data/health.json` | health alerts (`cloudflare/health.js`) | `at`, `steps[]` with `step`, `ok` |
| `data/injuries.json` | #lineups (`cloudflare/lineups.js`) | `date`, `players[]` with `team`, `name`, `status` |

## The rest

Every other file in `docs/data/` is read only by the site's own pages and by later build steps (until 0.283.0 this paragraph covered `data/highs.json` too, which NBA Live had read since 12/5/26). `tests/run.js` checks those: every file parses, has no merge-conflict marks, and contains no copied notes text. Change them freely, along with the page that reads them.

Since 0.227.0 `data/tonight.json` also has `covered`: the notes lines another of tonight's lines already says (the home page's notes section skips them; nothing else reads it).

Since 0.144.0 `data/tonight.json` lines can be of kind `awards` (award eligibility under the 65-game rule): always `siteOnly`, so the Watch List and the Worker's storyline digest show them and NBA Live doesn't. `data/eligibility.json` is read only by `awards.html`. `history/kalshi/awards.json` (written by `scripts/kalshi.js`) is read only by the build.

## Not read by anything yet

- `src/data/nba-penalties-<date>.json` (0.143.0): every NBA fine and suspension announced on pr.nba.com, Sept. 2009 on. `keys` names the row fields: `date`, `name`, `team`, `kind` (player, coach, executive, team), `type` (fine, suspension), `amount`, `games` (null with `note` "indefinite" when no length was set), `reason`, `note`, `release` (the pr.nba.com address after the slash). Built by `tools/pr-fines/build.mjs` from releases saved in the user's browser (pr.nba.com refuses GitHub's servers). Nothing in the site or NBA Live reads it yet.
