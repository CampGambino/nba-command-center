# The Christmas Day guide (0.370.42)

`src/data/christmas-guide-2026.json` came from the NBA's 2026 Christmas Day Media Guide (on the PC: `Documents/nba-command-center/2026-NBA-Christmas-Day-Media-Guide.pdf`).

1. `pdftotext -layout -f P -l P -x 0|306 -y 0 -W 306 -H 792 guide.pdf -` for pages 23-30, both halves, into `cols.txt` (lines `### pP xX` between); `python3 1-read-games.py` writes `yby.json`.
2. `python3 2-join-names.py` splits team names that run together.
3. The three corrections and the disputed 1978 game are set by hand (see `fix` / `disputed` in the file), then `python3 3-build.py yby.json fr.json out.json` (`fr.json`: the team-name-to-franchise table in `3-build.py`'s history; the lists are typed in `3-build.py` with their pages).

Next year's guide: retype the lists in `3-build.py`; the tests in `tests/run.js` (0.370.42) hold every number printed for a current player to the career logs.
