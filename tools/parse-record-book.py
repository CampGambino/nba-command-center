#!/usr/bin/env python3
"""
The Elias record book in the NBA's annual guide (2026-27 NBA Guide, pp. 198-268) -> JSON.

  python3 tools/record-book-lines.py guide.pdf > lines.txt        (the pages' lines in the page's own order, by word position)
  python3 tools/parse-record-book.py lines.txt > src/data/nba-record-book-2026-27.json

Output: [{ book, section, title, scope, entries: [{ value, holder }] }]
  book     Regular season | NBA Cup | All-Star | Play-In | Playoffs | Finals
  section  the all-caps heading (SCORING, REBOUNDS...); team records are marked by the PLAYER/TEAM RECORDS headings
  title    "Most points, game"
  scope    game | half | quarter | overtime | streak | series | season | career | other (from the title)
  entries  "60—De'Aaron Fox, Sacramento vs. Minnesota, Nov. 15, 2024 (OT)" -> value "60", holder the rest;
           a line without a value shares the value above (a tie).

Until 0.278.0 the lines came from pdftotext's reading-order text, which does not always follow the page's columns: a record
that ran over a column break could lose its last lines to another record. tools/record-book-lines.py reads the columns by
position instead. The "by series type" pages of the Playoffs and Finals books (pp. 234-242, 253-260) are read since 0.280.0
(their headings are capitals and opened no record before); each list there is a record of its own, "Most points, 4-game
series", under the section "By Series Type" with the scope "series". The outside check on them is the same lists as the 2026
Finals and Playoff guides print them (tools/postseason/parse-series-type.py; tests/run.js compares the two files).
"""
import json, re, sys

BOOKS = [("REGULAR SEASON", "Regular season"), ("EMIRATES NBA CUP", "NBA Cup"), ("ALL-STAR GAME", "All-Star"), ("PLAY-IN TOURNAMENT", "Play-In"),
         ("PLAYOFFS", "Playoffs"), ("NBA FINALS", "Finals")]
PAGE_JUNK = re.compile(r"^(Records: .*|– \d+ –|\d+|Compiled by Elias.*)$")
# A value is a number and then a long dash. A hyphen is not that dash: the rest of a wrapped line can open with a season
# ("1995-96—1997-98"), which was read as the value 1995 until 0.278.0. No value in the book is written N-N.
# An age is a value too ("18 y, 6 d—Andrew Bynum"): the youngest and oldest players were skipped until 0.278.0.
VALUE = re.compile(r"^([\d,]+(?:\.\d+)?|\.\d+|[\d,]+ \(.+?\)|\d+ y, \d+ d)\s*[—–]\s*(.+)$")

def scope_of(t):
    t = re.sub(r"\s*\(.*?\)", "", t.lower())
    if "consecutive" in t: return "streak"
    if re.search(r"\bone (playoff|championship) series$|-game series$", t): return "series"
    for k, rx in (("overtime", r"overtime period"), ("quarter", r"quarter"), ("half", r"\bhalf\b"), ("career", r"career"), ("season", r"season"), ("game", r"(, |\b)game$|, game,|rookie, game|first game")):
        if re.search(rx, t): return k
    return "other"

# The "by series type" pages of the Playoffs and Finals books (pp. 234-242, 253-260) are laid out their own way: the record's
# name is a heading in capitals ("MOST POINTS", over two lines when it is long), a note may sit under it ("(Minimum: 4 FGM per
# game)"), and each list under it is headed by a series length ("4-game series"). They were skipped until 0.280.0 (the user,
# 12/7: "Why not read the by series type?"). Every list becomes a record: "Most points, 4-game series". Here a line with no
# value is always a tie, and a line that is none of these stops the run.
SERIES_HEAD = {"PLAYER RECORDS BY SERIES TYPE": "player", "TEAM RECORDS BY SERIES TYPE": "team"}
CAPS = lambda line: bool((re.fullmatch(r"[A-Z][A-Z0-9 ,'’\-\.()/&]+", line) or (re.fullmatch(r"[0-9][A-Z0-9 ,'’\-\.()/&]+", line) and re.search(r"[A-Z]{4}", line))) and len(line) > 3)
HOLDER_SERIES = re.compile(r"^[A-Z].*, (19[4-9]\d|20[0-2]\d)$")
series, s_title, s_note, s_open = False, None, None, False

out, book, side, section, cur = [], "Regular season", "player", None, None
for path in sys.argv[1:]:
    for raw in open(path, encoding="utf-8"):
        line = re.sub(r"[\x00-\x1f\x7f-\x9f]", "", raw.replace("\t", " ")).strip()
        if not line or PAGE_JUNK.match(line): continue
        b = next((name for k, name in BOOKS if line == k), None)
        if b: book, section, cur, series = b, None, None, False; continue
        if line in SERIES_HEAD: side, section, cur, series, s_title, s_note, s_open = SERIES_HEAD[line], "By Series Type", None, True, None, None, False; continue
        if line in ("PLAYER RECORDS", "PLAYER AND TEAM RECORDS"): side, series = "player", False; continue
        if line == "TEAM RECORDS": side, series = "team", False; continue
        if series:
            where = f"{book}, by series type, after {s_title!r}"
            if CAPS(line):   # the record's name; the second line of a long one follows the first with nothing between
                s_title, s_note, s_open, cur = (f"{s_title} {line}" if s_open else line), None, True, None; continue
            m = re.fullmatch(r"\((?:M|m)inimum: (.+)\)", line)
            if m and s_open and s_note is None: s_note = m.group(1); continue
            m = re.fullmatch(r"([2-7])-game series", line)
            if m:
                if s_title is None: sys.exit(f"{where}: a series length with no record named above it: {line}")
                s_open = False
                title = f"{s_title.capitalize()}, {m.group(1)}-game series" + (f" (minimum: {s_note})" if s_note else "")
                cur = {"book": book, "side": side, "section": section, "title": title, "scope": "series", "entries": []}
                out.append(cur); continue
            if cur is None: sys.exit(f"{where}: a line under no series length: {line}")
            m = VALUE.match(line)
            holder = (m.group(2) if m else line).strip()
            if m and holder.endswith(":"):   # "2— Has happened 25 times. Most recent:" and the name on the next line
                cur["entries"].append({"value": m.group(1), "holder": holder}); continue
            if not HOLDER_SERIES.match(holder): sys.exit(f"{where}: not a holder and a year: {line}")
            if not m and not cur["entries"]: sys.exit(f"{where}: a tie with nothing to tie: {line}")
            if not m and cur["entries"][-1]["holder"].endswith(":"): cur["entries"][-1]["holder"] += " " + holder
            else: cur["entries"].append({"value": m.group(1) if m else cur["entries"][-1]["value"], "holder": holder})
            continue
        # an all-capitals heading; it may open with a number ("100-POINT GAMES"), which was read as the value 100 until 0.278.0
        if CAPS(line):
            section, cur = line.title(), None; continue
        if re.match(r"^(Most|Fewest|Highest|Lowest|Largest|Smallest|Longest|Best|Worst|Oldest|Youngest|Earliest|Latest)\b", line) and not VALUE.match(line):
            cur = {"book": book, "side": side, "section": section, "title": line.rstrip(":"), "scope": scope_of(line), "entries": []}
            out.append(cur); continue
        # 0.307.0: three lists in the Finals book have a name and no mark ("Scoring 30 or more points in every game of a
        # championship series", "20 or more rebounds in all championship series games"): every line under one is a player
        # who did it. Their names don't open with Most or Fewest, so each list was read as more ties of the record above it
        # (Elgin Baylor's 1962 Finals as a second "2 straight 40-point games").
        if re.match(r"^(?:Scoring )?\d+ or more [a-z ]+ in (?:every|all) ", line) and not VALUE.match(line):
            cur = {"book": book, "side": side, "section": section, "title": line.rstrip(":"), "scope": "series", "list": True, "entries": []}
            out.append(cur); continue
        if cur is None: continue
        if cur.get("list"):
            if VALUE.match(line) or not re.search(r"(?:\d{4}|\))$", line): sys.exit(f"{book}, {cur['title']!r}: not a player and a series: {line}")
            cur["entries"].append({"value": "", "holder": line}); continue
        # a sub-label under a record opens a record of its own ("Regulation Game:" was glued to the entry above it until 0.278.0)
        if re.match(r"^(Championship Game|Regulation Game|Finals|Playoffs)\s*:?$", line):
            cur = {**cur, "title": f"{cur['title']} ({line.rstrip(':')})", "entries": []}; out.append(cur); continue
        m = VALUE.match(line)
        if m: cur["entries"].append({"value": m.group(1), "holder": m.group(2)})
        elif cur["entries"]:
            # a tie (same value) or a wrapped line
            last = cur["entries"][-1]
            if re.match(r"^[A-Z][^,]+, ", line) and not re.match(r"^(Nov|Dec|Jan|Feb|March|April|May|June|Oct)\.? \d", line) and last["holder"].rstrip().endswith((")", "4", "5", "6", "7", "8", "9", "0", "1", "2", "3")):
                cur["entries"].append({"value": last["value"], "holder": line})
            else: last["holder"] += " " + line
        # notes before the first entry are ignored
out = [r for r in out if r["entries"]]
# Entries the Guide's list lacks, added on the user's word. Each says in its own words where it comes from, and goes in
# after the last entry with the same value (or ahead of the first smaller one).
ADDED = [
    ("NBA Cup", "player", "Most assists, game", "18", "Giannis Antetokounmpo, Milwaukee vs. Charlotte, Nov. 14, 2025 (not in the NBA Guide's list; Basketball-Reference's box score, the user's screenshot of 12/6/26)"),
]
for book_, side_, title_, value_, holder_ in ADDED:
    rec = [r for r in out if (r["book"], r["side"], r["title"]) == (book_, side_, title_)]
    if len(rec) != 1: sys.exit(f"ADDED: {len(rec)} records match {book_} / {title_}")
    es = rec[0]["entries"]
    at = max((i + 1 for i, e in enumerate(es) if float(e["value"].replace(",", "")) >= float(value_)), default=0)
    es.insert(at, {"value": value_, "holder": holder_})
# 0.308.0: an entry the Guide prints wrong, mended from a box score. The entry keeps the printed text in `printed` and says why.
MENDED = [
    ("Finals", "team", "Most players, 40 or more points, both teams, game", "Phoenix (1) at Milwaukee (1), July 17, 2021", "Phoenix (1) at Milwaukee (1), July 14, 2021",
     "the NBA Guide prints July 17, 2021 (Game 5, at Phoenix, where only Devin Booker scored 40); NBA.com's box score of Game 4, July 14 at Milwaukee, has Booker 42 and Khris Middleton 40, and the 2026 Playoff Guide (p. 101) prints July 14"),
]
for book_, side_, title_, printed_, right_, why_ in MENDED:
    es = [e for r in out if (r["book"], r["side"], r["title"]) == (book_, side_, title_) for e in r["entries"] if e["holder"] == printed_]
    if len(es) != 1: sys.exit(f"MENDED: {len(es)} entries match {book_} / {title_} / {printed_}")
    es[0].update({"holder": right_, "printed": printed_, "why": why_})
# 0.257.0 (the user, 12/5: "the record book for all-star doesnt categorize the stat to the dropdown filter"): the All-Star
# pages put the scope and side in the section heading ("One Team, One Half"), not in the record's title.
AS_SCOPE = {"Career": "career", "Single Game": "game", "Full Game": "game", "One Half": "half", "One Quarter": "quarter", "Overtime": "overtime"}
for r in out:
    if r["book"] != "All-Star" or not r.get("section"): continue
    sec = r["section"]
    if sec.startswith(("One Team", "Both Teams")): r["side"] = "team"
    r["scope"] = next((v for k, v in AS_SCOPE.items() if sec.endswith(k)), r["scope"])
    if sec.startswith("Both Teams") and "(both teams)" not in r["title"]: r["title"] += " (both teams)"
json.dump(out, sys.stdout, ensure_ascii=False, indent=0)
sys.stderr.write(f"{len(out)} records, {sum(len(r['entries']) for r in out)} entries; " + ", ".join(f"{b}: {sum(1 for r in out if r['book'] == b)}" for _, b in BOOKS) + "\n")
