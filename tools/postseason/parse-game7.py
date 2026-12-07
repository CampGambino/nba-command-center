#!/usr/bin/env python3
"""Read the NBA's 2026 Game 7 Guide (39 pages, through the 2025 playoffs) into tables (0.276.0).

    python3 tools/postseason/parse-game7.py <2026-Game-7-Guide.pdf> [out.json]

Everything is read from word positions (pdfplumber), so boxes that sit side by side on a page are never mixed:
  p. 5      team records (overall, home, road)
  p. 6      players: most played, most won, most won without a loss (three boxes)
  p. 7      coaches: the same three lists
  p. 8      team highs, any Game 7 and Finals Game 7s
  pp. 9-11  player highs, each with a Finals list
  pp. 12-13 career leaders, totals (left) and per game (right)
  p. 14     triple-doubles
  p. 15     road winners
  p. 16     teams that forced a Game 7 from 0-3
  p. 17     Finals Game 7s
  pp. 18-31 every Game 7 by team; pp. 32-36 the same games by season
  pp. 37-39 memorable Game 7s (two columns)

A line the reader does not understand stops the run: nothing is dropped quietly. The guide's own slips (a misspelt
month, a missing bracket, a wrong round or percentage) are mended only where the page itself settles them, and
every one is listed under "errata" with what was printed. Checks that need nothing but this file run at the end
(tools/postseason/check-game7.mjs runs them again, and against ESPN's results, as tests).
"""
import sys, os, re, json, collections
import pdfplumber
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from franchise_names import TEAM as FRANCHISE, NAMES as FRANCHISE_NAMES

pdf_path = sys.argv[1]
out_path = sys.argv[2] if len(sys.argv) > 2 else None
errata, problems = [], []

MONTHS = {"jan": 1, "feb": 2, "mar": 3, "march": 3, "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
          "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12}
DATE = r"[A-Z][A-Za-z]{2,8}\.? \d{1,2}, \d{4}"
ROUNDS = ["NBA Semifinals", "NBA Finals", "Division Semifinals", "Division Finals", "Conference Semifinals", "Conference Finals", "First Round"]
ROUND = "|".join(ROUNDS)


def iso(s, where):
    m = re.match(r"^([A-Za-z]+)\.? (\d{1,2}), (\d{4})$", s.strip())
    if not m: raise SystemExit(f"{where}: not a date: {s!r}")
    mon = m.group(1).lower()
    if mon == "aprl":   # p. 23: "Aprl 5, 1962" (the same game is "April 5, 1962" on pp. 19 and 32)
        errata.append({"page": where, "printed": s, "read": "April " + s.split(" ", 1)[1], "why": "month misspelt; the same game is printed April 5, 1962 on the Celtics' page and in the by-season list"})
        mon = "april"
    if mon not in MONTHS: raise SystemExit(f"{where}: unknown month in {s!r}")
    return f"{int(m.group(3)):04d}-{MONTHS[mon]:02d}-{int(m.group(2)):02d}"


def page_lines(page, x0=None, x1=None, gap=7.0, tol=2.6, top0=None, top1=None):
    """The page's words as lines (top to bottom), each a list of cells: {x0, x1, text}. A gap over `gap` points starts a new cell.
    x0/x1 keep one column of a page (by where a word starts); top0/top1 leave out the running head and the page number."""
    words = [w for w in page.extract_words(x_tolerance=1.5, y_tolerance=2, keep_blank_chars=False) if w["x0"] >= 0]   # p. 13 carries a copy of its note off the page
    if x0 is not None: words = [w for w in words if w["x0"] >= x0]
    if x1 is not None: words = [w for w in words if w["x0"] < x1]
    if top0 is not None: words = [w for w in words if w["top"] >= top0]
    if top1 is not None: words = [w for w in words if w["top"] <= top1]
    words.sort(key=lambda w: (w["top"], w["x0"]))
    lines = []
    for w in words:
        if lines and abs(w["top"] - lines[-1]["top"]) <= tol: lines[-1]["words"].append(w)
        else: lines.append({"top": w["top"], "words": [w]})
    out = []
    for ln in lines:
        ws = sorted(ln["words"], key=lambda w: w["x0"])
        cells, cur = [], [ws[0]]
        for w in ws[1:]:
            if w["x0"] - cur[-1]["x1"] > gap: cells.append(cur); cur = [w]
            else: cur.append(w)
        cells.append(cur)
        out.append({"top": ln["top"], "cells": [{"x0": c[0]["x0"], "x1": c[-1]["x1"], "text": " ".join(w["text"] for w in c)} for c in cells],
                    "text": " ".join(w["text"] for w in ws)})
    return out


SKIP = re.compile(r"^(GAME 7 GUIDE|-\s*\d+\s*-|DATE ROUND TEAMS)$")
doc = pdfplumber.open(pdf_path)
P = lambda n: doc.pages[n - 1]
if len(doc.pages) != 39: raise SystemExit(f"expected 39 pages, found {len(doc.pages)}")
through = next((l["text"] for l in page_lines(P(2)) if "through the" in l["text"]), None)

# ---------------------------------------------------------------- p. 5: team records
team_records, totals_row = [], None
REC = re.compile(r"^(.+?) (\d+) (\d+) (\S+) (\d+) (\d+) (\S+) (\d+) (\d+) (\S+)$")
for ln in page_lines(P(5)):
    t = ln["text"]
    if SKIP.match(t) or t in ("TEAM RECORDS IN GAME 7", "OVERALL HOME ROAD", "TEAM", "W L PCT W L PCT W L PCT", "TEAM W L PCT W L PCT W L PCT") or t.startswith("Note:"): continue
    m = REC.match(t)
    if not m: raise SystemExit(f"p5: unread line: {t!r}")
    name = m.group(1); n = [int(m.group(i)) for i in (2, 3, 5, 6, 8, 9)]; pct = [m.group(i) for i in (4, 7, 10)]
    row = {"team": name, "w": n[0], "l": n[1], "homeW": n[2], "homeL": n[3], "roadW": n[4], "roadL": n[5]}
    for label, (w, l), printed in zip(("overall", "home", "road"), ((n[0], n[1]), (n[2], n[3]), (n[4], n[5])), pct):
        want = "---" if w + l == 0 else ("1.000" if l == 0 else f"{w / (w + l):.3f}"[1:])
        if printed != want:
            errata.append({"page": 5, "printed": f"{name} {label} {w}-{l} {printed}", "read": f"{w}-{l} ({want})", "why": "the percentage doesn't match the wins and losses beside it; the wins and losses match the guide's own game list"})
    if name == "TOTALS": totals_row = row
    else: team_records.append(row)

# ---------------------------------------------------------------- pp. 6-7: appearances (boxes side by side)
def name_count(lines, where, stop=None):
    rows = []
    for ln in lines:
        c = ln["cells"]
        if len(c) == 2 and re.fullmatch(r"\d+", c[1]["text"]): rows.append({"name": c[0]["text"], "n": int(c[1]["text"])})
        elif stop and stop(ln["text"]): continue
        else: raise SystemExit(f"{where}: unread line: {ln['text']!r}")
    return rows

head6 = lambda t: bool(re.match(r"^(MOST GAME 7s (PLAYED|WON|COACHED)|WITHOUT A LOSS|PLAYER (GAMES|WINS)|COACH (GAMES|WINS)|GAME 7 GUIDE|PLAYER APPEARANCES|COACH APPEARANCES|-\s*\d+\s*-)$", t))
caption = lambda t: bool(re.match(r"^(Ray Allen has|played in a record|11 Game 7s\.)$", t))
p6 = P(6)
players = {
    "played": name_count(page_lines(p6, 0, 205, top0=135, top1=775), "p6 played", head6),
    "won": name_count(page_lines(p6, 205, 410, top0=135, top1=775), "p6 won", head6),
    "unbeaten": name_count(page_lines(p6, 410, 620, top0=135, top1=775), "p6 unbeaten", lambda t: head6(t) or caption(t)),
}
p7 = page_lines(P(7), 0, 210, top0=90, top1=775)
coaches, key = {"coached": [], "won": [], "unbeaten": []}, None
for i, ln in enumerate(p7):
    t = ln["text"]
    if t == "MOST GAME 7s COACHED": key = "coached"; continue
    if t == "MOST GAME 7s WON": key = "won"; continue
    if t == "WITHOUT A LOSS": key = "unbeaten"; continue
    if head6(t): continue
    c = ln["cells"]
    if key and len(c) == 2 and re.fullmatch(r"\d+", c[1]["text"]): coaches[key].append({"name": c[0]["text"], "n": int(c[1]["text"])})
    else: raise SystemExit(f"p7: unread line: {t!r}")

# ---------------------------------------------------------------- pp. 18-36: every Game 7, by team and by season
GAME = re.compile(rf"^({DATE}) ({ROUND}) (.+?) (\d+)( @|,) (.+?) (\d+)(?: \((\d )?OT\))?$")
ALIAS = {"Los Angeles Clippers": "LA Clippers"}   # the Spurs' page prints the 2015 game this way; every other page prints LA Clippers
def read_game(t, where):
    m = GAME.match(t)
    if not m: return None
    ot = (int(m.group(8)) if m.group(8) else 1) if t.endswith("OT)") else 0
    if m.group(5) == ",":
        errata.append({"page": where, "printed": t, "read": f"{m.group(3)} {m.group(4)} @ {m.group(6)} {m.group(7)}", "why": "a comma is printed where every other row has @; the by-season list prints this game with @"})
    for i in (3, 6):
        if m.group(i) in ALIAS: errata.append({"page": where, "printed": t, "read": ALIAS[m.group(i)], "why": f"the team is printed {m.group(i)} here and {ALIAS[m.group(i)]} for the same game on the other pages"})
    return {"date": iso(m.group(1), where), "round": m.group(2), "away": ALIAS.get(m.group(3), m.group(3)), "awayPts": int(m.group(4)), "home": ALIAS.get(m.group(6), m.group(6)), "homePts": int(m.group(7)), "ot": ot}

# Today's name of each franchise, as the guide's page headings and its records table print them.
TODAY = {"ATL": "Atlanta Hawks", "BOS": "Boston Celtics", "BKN": "Brooklyn Nets", "CHA": "Charlotte Hornets", "CHI": "Chicago Bulls", "CLE": "Cleveland Cavaliers",
         "DAL": "Dallas Mavericks", "DEN": "Denver Nuggets", "DET": "Detroit Pistons", "GSW": "Golden State Warriors", "HOU": "Houston Rockets", "IND": "Indiana Pacers",
         "LAC": "LA Clippers", "LAL": "Los Angeles Lakers", "MEM": "Memphis Grizzlies", "MIA": "Miami Heat", "MIL": "Milwaukee Bucks", "MIN": "Minnesota Timberwolves",
         "NOP": "New Orleans Pelicans", "NYK": "New York Knicks", "OKC": "Oklahoma City Thunder", "ORL": "Orlando Magic", "PHI": "Philadelphia 76ers", "PHX": "Phoenix Suns",
         "POR": "Portland Trail Blazers", "SAC": "Sacramento Kings", "SAS": "San Antonio Spurs", "TOR": "Toronto Raptors", "UTA": "Utah Jazz", "WAS": "Washington Wizards"}
CURRENT = {n.upper(): t for t, n in TODAY.items()}
by_team = collections.OrderedDict()
for n in range(18, 32):
    team = None
    for ln in page_lines(P(n)):
        t = ln["text"]
        if SKIP.match(t) or t in ("GAME 7 RESULTS BY TEAM", "ACTIVE NBA FRANCHISES"): continue
        if t in CURRENT: team = CURRENT[t]; by_team[team] = []; continue
        g = read_game(t, n)
        if not g or team is None: raise SystemExit(f"p{n}: unread line: {t!r}")
        by_team[team].append(g)
by_season, season = [], None
for n in range(32, 37):
    for ln in page_lines(P(n)):
        t = ln["text"]
        if SKIP.match(t) or t == "GAME 7s BY SEASON": continue
        m = re.match(r"^(\d{4}-\d{2}) SEASON$", t)
        if m: season = m.group(1); continue
        g = read_game(t, n)
        if not g or season is None: raise SystemExit(f"p{n}: unread line: {t!r}")
        g["season"] = season
        by_season.append(g)

def tri(name, date):
    t = FRANCHISE.get(name.upper())
    if name.upper() == "LA CLIPPERS": t = "LAC"
    if name.upper() == "BALTIMORE BULLETS" and int(date[:4]) < 1963: t = None
    return t
key_of = lambda g: (g["date"], g["away"], g["home"])
season_of = lambda d: f"{int(d[:4]) - 1}-{int(d[:4]) % 100:02d}"
# The game list is every game on the team pages (each game is printed there twice, once for each team) in date order; the
# by-season pages are the same list again and are checked against it. One by-season row is wrong in the guide (p. 35 prints
# a 1977 game under 2008-09 where Orlando @ Boston should be): the team pages and the records table settle it.
games, seen = [], {}
order = {key_of(g): i for i, g in enumerate(by_season)}
for t, rows in by_team.items():
    for g in rows:
        k = key_of(g)
        if k in seen:
            a = seen[k]
            if (a["awayPts"], a["homePts"], a["round"], a["ot"]) != (g["awayPts"], g["homePts"], g["round"], g["ot"]): problems.append(f"{k}: two team pages print this game differently")
            continue
        seen[k] = dict(g, season=season_of(g["date"]), awayTri=tri(g["away"], g["date"]), homeTri=tri(g["home"], g["date"]))
games = sorted(seen.values(), key=lambda g: (g["date"], order.get(key_of(g), 999)))
for i, g in enumerate(by_season):
    k = key_of(g)
    if k not in seen: problems.append(f"by-season list has {k}, on no team page"); continue
    a = seen[k]
    if (a["awayPts"], a["homePts"], a["round"], a["ot"]) != (g["awayPts"], g["homePts"], g["round"], g["ot"]): problems.append(f"{k}: the by-season list and the team pages differ")
    if g["season"] != a["season"]:
        missing = [x for x in games if x["season"] == g["season"] and key_of(x) not in order]
        errata.append({"page": "32-36", "printed": f"{g['season']} season: {g['date']} {g['round']} {g['away']} {g['awayPts']} @ {g['home']} {g['homePts']}",
                       "read": "; ".join(f"{x['date']} {x['round']} {x['away']} {x['awayPts']} @ {x['home']} {x['homePts']}" for x in missing) or "nothing",
                       "why": "a game from another season is printed here; the game it replaced is on both teams' pages and in the records table"})
for g in games:
    if key_of(g) not in order and not any(e["page"] == "32-36" and f"{g['date']} " in e["read"] for e in errata): problems.append(f"{key_of(g)} is on the team pages but not in the by-season list, and no misprinted row explains it")
if len(by_season) != len(games): problems.append(f"{len(by_season)} rows by season, {len(games)} games on the team pages")

# ---------------------------------------------------------------- p. 8: team highs
HIGH = re.compile(rf"^(?:(?P<cat>[A-Z0-9][A-Za-z0-9\- ]*?) )?(?P<v>\d+) (?P<team>[A-Z][A-Za-z0-9\. ]+?) \((?P<wh>vs\.|at) (?P<opp>[^)]+)\)(?: \((?P<ot>(?:\d )?OT)\))? (?P<date>{DATE})(?: (?P<round>{ROUND}))?$")
CAT = {"Points": "pts", "Field Goals": "fgm", "3-Point Field Goals": "fg3m", "Free Throws": "ftm", "Rebounds": "reb", "Assists": "ast", "Steals": "stl", "Blocks": "blk"}
team_highs, scope = {"any": [], "finals": []}, None
for ln in page_lines(P(8)):
    t = ln["text"]
    if SKIP.match(t) or t == "TEAM HIGHS" or t.startswith("CATEGORY TOTAL"): continue
    if t == "MOST BY A TEAM IN A GAME 7": scope = "any"; continue
    if t == "MOST BY A TEAM IN NBA FINALS GAME 7": scope = "finals"; continue
    m = HIGH.match(t)
    if not m or scope is None: raise SystemExit(f"p8: unread line: {t!r}")
    if m.group("cat") and m.group("cat") not in CAT: raise SystemExit(f"p8: unknown category {m.group('cat')!r} in {t!r}")
    team_highs[scope].append({"stat": CAT.get(m.group("cat")), "value": int(m.group("v")), "team": m.group("team"), "where": "home" if m.group("wh") == "vs." else "road",
                              "opp": m.group("opp"), "ot": (2 if m.group("ot") == "2 OT" else 1) if m.group("ot") else 0, "date": iso(m.group("date"), 8),
                              "round": m.group("round") or ("NBA Finals" if scope == "finals" else None)})
for rows in team_highs.values():   # a tie's label is printed once, beside the middle row: the unlabelled rows take the label of the neighbour with the same total
    for i, r in enumerate(rows):
        if r["stat"]: continue
        near = [rows[j] for j in (i + 1, i - 1, i + 2, i - 2) if 0 <= j < len(rows) and rows[j]["stat"] and rows[j]["value"] == r["value"]]
        if not near: raise SystemExit(f"p8: a row with no category and no neighbour with the same total: {r}")
        r["stat"] = near[0]["stat"]

# ---------------------------------------------------------------- pp. 9-11: player highs
PHIGH = re.compile(rf"^(?P<name>.+?) (?P<v>\d+) (?P<team>[A-Z][A-Za-z0-9\. ]+?) (?:\((?P<wh>vs\.|at) (?P<opp>[^)]+?)\)?|(?P<wh2>vs\.|at) \((?P<opp2>[^)]+)\))(?: \((?P<ot>(?:\d )?OT)\))? (?P<date>{DATE})(?: (?P<round>{ROUND}))?$")
TITLE = re.compile(r"^MOST (POINTS|FIELD GOALS MADE|THREE-POINT FIELD GOALS|FREE THROWS MADE|REBOUNDS|ASSISTS|STEALS|BLOCKS) IN (A GAME 7|NBA FINALS GAME 7)$")
STAT = {"POINTS": "pts", "FIELD GOALS MADE": "fgm", "THREE-POINT FIELD GOALS": "fg3m", "FREE THROWS MADE": "ftm", "REBOUNDS": "reb", "ASSISTS": "ast", "STEALS": "stl", "BLOCKS": "blk"}
player_highs, cur = collections.OrderedDict(), None
for n in (9, 10, 11):
    for ln in page_lines(P(n)):
        t = ln["text"]
        if SKIP.match(t) or t == "PLAYER HIGHS" or re.match(r"^PLAYER (PTS|FG|3PM|FT|RBS|AST|STL|BLK) TEAM \(OPPONENT\) DATE( ROUND)?$", t): continue
        m = TITLE.match(t)
        if m:
            st = STAT[m.group(1)]; scope = "any" if m.group(2) == "A GAME 7" else "finals"
            cur = player_highs.setdefault(st, {"any": [], "finals": []})[scope]; continue
        m = re.match(r"^(\d+) tied (\d+)$", t)
        if m and cur is not None: cur.append({"tied": int(m.group(1)), "value": int(m.group(2))}); continue
        m = PHIGH.match(t)
        if not m or cur is None: raise SystemExit(f"p{n}: unread line: {t!r}")
        if m.group("wh2"):
            errata.append({"page": n, "printed": t, "read": f"{m.group('team')} ({m.group('wh2')} {m.group('opp2')})", "why": "the bracket opens after vs.; the same game in the Finals list below prints it the usual way"})
        elif not re.search(r"\((vs\.|at) [^)]+\)", t):
            errata.append({"page": n, "printed": t, "read": f"{m.group('team')} ({m.group('wh')} {m.group('opp')})", "why": "closing bracket missing"})
        cur.append({"name": m.group("name"), "value": int(m.group("v")), "team": m.group("team"), "where": "home" if (m.group("wh") or m.group("wh2")) == "vs." else "road",
                    "opp": m.group("opp") or m.group("opp2"), "ot": (2 if m.group("ot") == "2 OT" else 1) if m.group("ot") else 0, "date": iso(m.group("date"), n),
                    "round": m.group("round") or ("NBA Finals" if scope == "finals" else None)})

# ---------------------------------------------------------------- pp. 12-13: career leaders, totals (left half) and per game (right half)
CAREER = {"POINTS": "pts", "FGS MADE": "fgm", "3PM": "fg3m", "FTM": "ftm", "REBOUNDS": "reb", "ASSISTS": "ast", "STEALS": "stl", "BLOCKS": "blk"}
careers = collections.OrderedDict()
def career_side(n, x0, x1, per_game):
    st = None
    for ln in page_lines(P(n), x0, x1, top0=45, top1=775):
        t, c = ln["text"], ln["cells"]
        if t in ("CAREER", "LEADERS") or t.startswith("Note: Minimum two games") or re.match(r"^PLAYER (\S+ )?(GAMES|G)( \S+)?$", t) or re.match(r"^PLAYER AVG G \S+$", t): continue
        m = re.match(r"^MOST (.+?)( PER GAME)? IN GAME 7s$", t)
        if m:
            if bool(m.group(2)) != per_game: raise SystemExit(f"p{n}: a {'per-game' if m.group(2) else 'totals'} title on the wrong side: {t!r}")
            st = CAREER[m.group(1)]; careers.setdefault(st, {"total": [], "perGame": []}); continue
        if st is None: raise SystemExit(f"p{n}: a row before any title: {t!r}")
        dest = careers[st]["perGame" if per_game else "total"]
        tied = re.match(r"^(\d+) tied$", c[0]["text"])
        vals = [x["text"] for x in c[1:]]
        if tied:
            row = {"tied": int(tied.group(1)), "value": float(vals[0]) if per_game else int(vals[0])}
            if len(vals) > 1: row["alsoPrinted"] = vals[1:]   # numbers left on a tied row (games, or a total): kept as printed, not relied on
            dest.append(row); continue
        if per_game:
            if len(vals) != 3 or not re.fullmatch(r"\d+\.\d", vals[0]): raise SystemExit(f"p{n}: unread per-game row: {t!r}")
            dest.append({"name": c[0]["text"], "avg": float(vals[0]), "g": int(vals[1]), "total": int(vals[2])})
        else:
            if len(vals) != 2: raise SystemExit(f"p{n}: unread totals row: {t!r}")
            dest.append({"name": c[0]["text"], "value": int(vals[0]), "g": int(vals[1])})
for n in (12, 13):
    career_side(n, 0, 300, False)
    career_side(n, 300, 620, True)

# ---------------------------------------------------------------- p. 14: triple-doubles
TD = re.compile(rf"^({DATE}) (.+?) (First Round|Conference Semis|Conference Finals|NBA Finals) (.+?) (vs\.|at) (.+?) (\d+) PTS, (\d+) REB, (\d+) AST$")
TD_ROUND = {"Conference Semis": "Conference Semifinals"}
triple_doubles = []
for ln in page_lines(P(14)):
    t = ln["text"]
    if SKIP.match(t) or t in ("TRIPLE-DOUBLES IN GAME 7", "DATE PLAYER ROUND TEAMS STATISTICS"): continue
    m = TD.match(t)
    if not m: raise SystemExit(f"p14: unread line: {t!r}")
    triple_doubles.append({"date": iso(m.group(1), 14), "name": m.group(2), "round": TD_ROUND.get(m.group(3), m.group(3)), "team": m.group(4), "where": "home" if m.group(5) == "vs." else "road",
                           "opp": m.group(6), "pts": int(m.group(7)), "reb": int(m.group(8)), "ast": int(m.group(9))})

# ---------------------------------------------------------------- p. 15: road winners
road_winners, bubble_note = [], None
for ln in page_lines(P(15)):
    t = ln["text"]
    if SKIP.match(t) or t in ("GAME 7 ROAD WINNERS", "YEAR TEAM (OPPONENT) ROUND"): continue
    if t.startswith("*"): bubble_note = t[1:].strip(); continue
    m = re.match(r"^(\d{4}) (.+?) \(([^)]+)\)(\*)? (.+)$", t)
    if not m: raise SystemExit(f"p15: unread line: {t!r}")
    road_winners.append({"year": int(m.group(1)), "team": m.group(2), "opp": m.group(3), "round": m.group(5), "neutral": bool(m.group(4))})

# ---------------------------------------------------------------- p. 16: forced a Game 7 from 0-3 (titles and the seventh game's score; the prose stays in the guide)
from03, cur03, intro03 = [], None, None
for ln in page_lines(P(16), 0, 620, top0=45, top1=775):
    t = ln["text"]
    m = re.match(r"^(\d{4}) (NBA FINALS|(?:EASTERN|WESTERN) CONFERENCE (?:FIRST ROUND|SEMIFINALS|FINALS))$", t)
    if m: cur03 = {"year": int(m.group(1)), "roundPrinted": m.group(2).title().replace("Nba", "NBA"), "text": ""}; from03.append(cur03); continue
    if cur03 is not None and not SKIP.match(t) and not re.match(r"^(Boston’s Derrick White|putback in Game 6|Conference Finals to a Game 7)", t): cur03["text"] += (" " if cur03["text"] else "") + t
    elif cur03 is None and "four teams have come back" in t: intro03 = 4
for r in from03:
    text = r.pop("text").replace("- ", "")
    m = re.search(r"The (?:(\w+)-seeded )?(.+?) rallied (?:against the (.+?) to force|to force Game 7 against the (?:(\w+)-seeded )?(.+?)[,.])", text)
    s = re.search(r"won the seventh game (\d+)-(\d+)", text)
    if not m or not s: raise SystemExit(f"p16: unread entry {r['year']}: {text[:120]!r}")
    r.update({"team": m.group(2), "opp": m.group(3) or m.group(5), "teamSeed": m.group(1), "oppSeed": m.group(4), "game7": [int(s.group(1)), int(s.group(2))]})

# ---------------------------------------------------------------- p. 17: Finals Game 7s
finals_g7, finals_note = [], None
for ln in page_lines(P(17)):
    t = ln["text"]
    if SKIP.match(t) or t in ("GAME 7 IN NBA FINALS", "YEAR RESULT", "(Home team in CAPS below)") or re.match(r"^(LeBron James made a key block in|Game 7 of the 2016 NBA Finals\.)$", t): continue
    m = re.match(r"^There have been (\d+) Game 7s in the NBA Finals\. The home team has a (\d+)-(\d+) record\.$", t)
    if m: finals_note = {"games": int(m.group(1)), "homeW": int(m.group(2)), "homeL": int(m.group(3))}; continue
    m = re.match(r"^(\d{4}) (.+?) (def\.|defeat) (.+?) (\d+)-(\d+)(?: \((\d )?OT\))?$", t)
    if not m: raise SystemExit(f"p17: unread line: {t!r}")
    w, l = m.group(2), m.group(4)
    if w.isupper() == l.isupper(): raise SystemExit(f"p17: can't tell the home team: {t!r}")
    finals_g7.append({"year": int(m.group(1)), "winner": w, "loser": l, "winPts": int(m.group(5)), "losePts": int(m.group(6)), "home": "winner" if w.isupper() else "loser",
                      "ot": (int(m.group(7)) if m.group(7) else 1) if "OT)" in t else 0})

# ---------------------------------------------------------------- pp. 37-39: memorable Game 7s (two columns, each its own run of entries)
memorable = []
HEADM = re.compile(rf"^(\d{{4}}) (.+?):? \(({DATE})\)$", re.I)
for n in (37, 38, 39):
    for x0, x1 in ((0, 312), (312, 620)):
        cur = None
        for ln in page_lines(P(n), x0, x1, tol=4.6, top0=60 if n == 37 else 45, top1=775):   # a heading's date sits 4 points lower than its words
            t = ln["text"]
            m = HEADM.match(t)
            if m:
                d = m.group(3)
                cur = {"date": iso(d[0] + d[1:].lower() if d.isupper() else d, n), "title": f"{m.group(1)} {m.group(2).title().replace('Nba', 'NBA')}", "result": None, "notes": []}
                memorable.append(cur); continue
            if cur is None: raise SystemExit(f"p{n}: a line before any heading: {t!r}")
            if cur["result"] is None:
                m = re.match(r"^(.+?) (\d+), (.+?) (\d+)(?: \((\d )?OT\))?$", t)
                if not m: raise SystemExit(f"p{n}: expected a result line under {cur['title']}: {t!r}")
                cur["result"] = {"winner": m.group(1), "winPts": int(m.group(2)), "loser": m.group(3), "losePts": int(m.group(4)), "ot": (int(m.group(5)) if m.group(5) else 1) if "OT)" in t else 0}; continue
            if t.startswith("•"): cur["notes"].append(t[1:].strip())
            elif cur["notes"]: cur["notes"][-1] = (cur["notes"][-1][:-1] if cur["notes"][-1].endswith("-") else cur["notes"][-1] + " ") + t
            else: raise SystemExit(f"p{n}: unread line under {cur['title']}: {t!r}")
memorable.sort(key=lambda r: r["date"], reverse=True)

# ================================================================ checks inside the guide
def check(ok, msg):
    if not ok: problems.append(msg)

# every game is on both teams' pages (the Bombers have none), under the right team
team_keys = collections.Counter()
for t, rows in by_team.items():
    check(rows == sorted(rows, key=lambda g: g["date"]), f"{t}'s page is not in date order")
    for g in rows:
        check(t in (tri(g["away"], g["date"]), tri(g["home"], g["date"])), f"{t}'s page lists {g['date']} {g['away']} @ {g['home']}, which neither name puts with {t}")
        team_keys[key_of(g)] += 1
for g in games:
    want = sum(1 for t in (g["awayTri"], g["homeTri"]) if t)
    check(team_keys[key_of(g)] == want, f"{g['date']} {g['away']} @ {g['home']}: on {team_keys[key_of(g)]} team pages, expected {want}")
check(len(by_team) == 30, f"{len(by_team)} team pages")

# team records counted from the game list
count = collections.defaultdict(lambda: [0, 0, 0, 0])   # homeW, homeL, roadW, roadL
for g in games:
    hw = g["homePts"] > g["awayPts"]
    count[g["homeTri"] or g["home"]][0 if hw else 1] += 1
    count[g["awayTri"] or g["away"]][3 if hw else 2] += 1
NOW = {n: t for t, n in TODAY.items()}
for r in team_records:
    t = NOW.get(r["team"]) or r["team"].replace(" (inactive)", "")
    r["tri"] = NOW.get(r["team"])
    hw, hl, rw, rl = count.get(t, [0, 0, 0, 0])
    check((r["homeW"], r["homeL"], r["roadW"], r["roadL"]) == (hw, hl, rw, rl), f"{r['team']}: table {r['homeW']}-{r['homeL']} home, {r['roadW']}-{r['roadL']} road; the game list gives {hw}-{hl}, {rw}-{rl}")
    check((r["w"], r["l"]) == (r["homeW"] + r["roadW"], r["homeL"] + r["roadL"]), f"{r['team']}: overall isn't home plus road")
check(len(team_records) == 31, f"{len(team_records)} teams in the records table")
T = totals_row
check(T and (T["w"], T["l"], T["homeW"], T["homeL"], T["roadW"], T["roadL"]) == (len(games), len(games), sum(g["homePts"] > g["awayPts"] for g in games), sum(g["homePts"] < g["awayPts"] for g in games), sum(g["homePts"] < g["awayPts"] for g in games), sum(g["homePts"] > g["awayPts"] for g in games)), f"totals row {T} against {len(games)} games")

# a high or a triple-double must point at a real Game 7, with the right side at home and the right overtime
def find_game(date, team, opp, where, label, ot=None, rnd=None):
    c = [g for g in games if g["date"] == date and (g["home"], g["away"]) == ((team, opp) if where == "home" else (opp, team))]
    if not c:
        alt = [g for g in games if g["date"] == date and {g["home"], g["away"]} == {team, opp}]
        if alt: return ("side", alt[0])
        alt = [g for g in games if g["date"] == date and (team in (g["home"], g["away"]) or opp in (g["home"], g["away"]))]
        return ("name", alt[0]) if alt else (None, None)
    return ("ok", c[0])
def check_ref(r, label, name_fix=True):
    how, g = find_game(r["date"], r["team"], r["opp"], r["where"], label)
    if how is None: check(False, f"{label}: no Game 7 on {r['date']} with {r['team']} and {r['opp']}"); return
    if how == "side": errata.append({"page": label, "printed": f"{r['team']} ({'vs.' if r['where'] == 'home' else 'at'} {r['opp']}) {r['date']}", "read": f"{g['away']} @ {g['home']}", "why": "vs./at is the wrong way round for this game in the guide's own results"}); r["where"] = "home" if g["home"] == r["team"] else "road"
    if how == "name":
        errata.append({"page": label, "printed": f"{r['team']} ({'vs.' if r['where'] == 'home' else 'at'} {r['opp']}) {r['date']}", "read": f"{g['away']} @ {g['home']}", "why": "a team name differs from the one the guide's results give that game"})
        mine = g["home"] if r["where"] == "home" else g["away"]; r["team"], r["opp"] = mine, (g["away"] if mine == g["home"] else g["home"])
    if "ot" in r and r["ot"] != g["ot"]: errata.append({"page": label, "printed": f"{r.get('name') or r['team']} {r['date']} ot {r['ot']}", "read": f"ot {g['ot']}", "why": "the overtime mark differs from the guide's results for this game"}); r["ot"] = g["ot"]
    if r.get("round") and r["round"] != g["round"]: errata.append({"page": label, "printed": f"{r.get('name') or r['team']} {r['date']} {r['round']}", "read": g["round"], "why": "the round differs from the guide's results for this game"}); r["round"] = g["round"]
    r["season"] = g["season"]
for scope, rows in team_highs.items():
    for r in rows: check_ref(r, f"p8 team {r['stat']}")
    check(sorted({r["stat"] for r in rows}) == sorted(CAT.values()), f"p8 {scope}: categories {sorted({r['stat'] for r in rows})}")
    if scope == "finals": check(all(r["round"] == "NBA Finals" for r in rows), "p8 finals list has a game outside the Finals")
for st, both in player_highs.items():
    for scope, rows in both.items():
        vals = [r["value"] for r in rows]
        check(vals == sorted(vals, reverse=True), f"player highs {st} {scope}: not in order")
        check(len(rows) > 0, f"player highs {st} {scope}: empty")
        for r in rows:
            if "name" in r:
                check_ref(r, f"p9-11 {st}")
                if scope == "finals": check(r["round"] == "NBA Finals", f"{r['name']} {r['date']} is in a Finals list but the game is {r['round']}")
        # a Finals performance big enough for the overall list must be on it
    lo = min(r["value"] for r in both["any"])
    floor_is_tie = any("tied" in r and r["value"] == lo for r in both["any"])
    for r in both["finals"]:
        if "name" in r and (r["value"] > lo or (r["value"] == lo and not floor_is_tie)):
            check(any(a.get("name") == r["name"] and a["date"] == r["date"] and a["value"] == r["value"] for a in both["any"]), f"{st}: {r['name']} {r['value']} ({r['date']}) is in the Finals list but missing from the overall list, whose last value is {lo}")
check(list(player_highs) == ["pts", "fgm", "fg3m", "ftm", "reb", "ast", "stl", "blk"], f"player highs: {list(player_highs)}")
for r in triple_doubles:
    check_ref(r, "p14")
    check(min(r["pts"], r["reb"], r["ast"]) >= 10, f"{r['name']} {r['date']}: not a triple-double as printed")
check(triple_doubles == sorted(triple_doubles, key=lambda r: r["date"]), "triple-doubles not in date order")

# career lists: order, averages, and a player on both sides has the same total and games
check(list(careers) == ["pts", "fgm", "fg3m", "ftm", "reb", "ast", "stl", "blk"], f"career lists: {list(careers)}")
for st, both in careers.items():
    tv = [r["value"] for r in both["total"]]; check(tv == sorted(tv, reverse=True), f"career {st} totals not in order")
    av = [r.get("avg", r.get("value")) for r in both["perGame"]]; check(av == sorted(av, reverse=True), f"career {st} per game not in order")
    for r in both["perGame"]:
        if "name" not in r:
            if r.get("alsoPrinted"): errata.append({"page": "12-13", "printed": f"{st} per game: {r['tied']} tied {r['value']} {' '.join(r['alsoPrinted'])}", "read": f"{r['tied']} tied at {r['value']}", "why": "a tied row carries games and a total as if it were one player; they are not used"})
            continue
        check(r["g"] >= 2, f"{r['name']} {st}: under the two-game minimum")
        want = round(r["total"] / r["g"] + 1e-9, 1)
        if abs(want - r["avg"]) > 0.051: errata.append({"page": "12-13", "printed": f"{r['name']} {st} {r['avg']} in {r['g']} games, {r['total']} total", "read": f"{r['total']}/{r['g']} = {r['total'] / r['g']:.2f}", "why": "the average isn't the total over the games"})
        elif abs(want - r["avg"]) > 1e-9: r["avgNote"] = f"{r['total']}/{r['g']} = {r['total'] / r['g']:.3f}, printed {r['avg']}"
        t = next((x for x in both["total"] if x.get("name") == r["name"]), None)
        if t: check((t["value"], t["g"]) == (r["total"], r["g"]), f"{r['name']} {st}: totals side {t['value']} in {t['g']}, per-game side {r['total']} in {r['g']}")
    for r in both["total"]:
        if "name" not in r and r.get("alsoPrinted"): r["g"] = int(r.pop("alsoPrinted")[0])   # "2 tied 63 7": the games beside a totals tie
    low = min(r["value"] for r in both["total"])
    for r in both["perGame"]:
        if "name" in r and r["total"] > low: check(any(x.get("name") == r["name"] for x in both["total"]), f"{r['name']} has {r['total']} {st} (per-game side) but is missing from the totals list, whose last value is {low}")
# games played in the career lists against the appearances box
played = {r["name"]: r["n"] for r in players["played"]}
for st, both in careers.items():
    for r in both["total"] + both["perGame"]:
        if "name" in r:
            if r["name"] in played: check(played[r["name"]] == r["g"], f"{r['name']}: {r['g']} games in the {st} list, {played[r['name']]} in the appearances box")
            else: check(r["g"] < min(played.values()), f"{r['name']}: {r['g']} games in the {st} list but not in the most-played box (which stops at {min(played.values())})")
g_seen = collections.defaultdict(set)
for st, both in careers.items():
    for r in both["total"] + both["perGame"]:
        if "name" in r: g_seen[r["name"]].add(r["g"])
for nm, s in g_seen.items(): check(len(s) == 1, f"{nm}: games differ between career lists: {sorted(s)}")
# appearances: order, wins never above games, unbeaten = wins with no losses
for k, rows in list(players.items()) + [("coach " + k, v) for k, v in coaches.items()]:
    v = [r["n"] for r in rows]; check(v == sorted(v, reverse=True), f"{k}: not in order")
won = {r["name"]: r["n"] for r in players["won"]}
for nm, w in won.items():
    if nm in played: check(w <= played[nm], f"{nm}: {w} wins in {played[nm]} games")
for r in players["unbeaten"]:
    if r["name"] in played: check(played[r["name"]] == r["n"], f"{r['name']}: unbeaten with {r['n']} wins but {played[r['name']]} games played")
    if r["n"] >= min(won.values()): check(won.get(r["name"]) == r["n"], f"{r['name']}: {r['n']} wins without a loss, but the most-won box has {won.get(r['name'])}")
cw, cc = {r["name"]: r["n"] for r in coaches["won"]}, {r["name"]: r["n"] for r in coaches["coached"]}
for nm, w in cw.items():
    if nm in cc: check(w <= cc[nm], f"coach {nm}: {w} wins in {cc[nm]} games")
for r in coaches["unbeaten"]:
    if r["name"] in cc: check(cc[r["name"]] == r["n"], f"coach {r['name']}: unbeaten with {r['n']} but coached {cc[r['name']]}")
    if r["n"] >= min(cw.values()): check(cw.get(r["name"]) == r["n"], f"coach {r['name']}: {r['n']} wins without a loss, most-won box has {cw.get(r['name'])}")

# road winners = the games the visitors won
short = lambda s: s.replace("L.A. Lakers", "Los Angeles Lakers")
road_games = [g for g in games if g["awayPts"] > g["homePts"]]
check(len(road_winners) == len(road_games), f"{len(road_winners)} road winners listed, {len(road_games)} in the results")
used = set()
for r in road_winners:
    c = [g for g in road_games if int(g["date"][:4]) == r["year"] and g["away"].startswith(short(r["team"])) and g["home"].startswith(short(r["opp"])) and key_of(g) not in used]
    if len(c) != 1: check(False, f"road winner {r['year']} {r['team']} ({r['opp']}): {len(c)} matching games"); continue
    g = c[0]; used.add(key_of(g)); r["date"] = g["date"]; r["_g"] = g
    printed = r["round"]
    core = re.sub(r"^(Eastern|Western) (Conference|Division) ", "", printed)
    core = {"Semifinals (Conference Finals Round)": "NBA Semifinals", "Finals": "Conference Finals", "Semifinals": "Conference Semifinals"}.get(core, core)
    era = g["round"].replace("Division", "Conference")
    if core != era or (g["round"].startswith("Division") and "Conference" in printed):
        errata.append({"page": 15, "printed": f"{r['year']} {r['team']} ({r['opp']}) {printed}", "read": g["round"], "why": "the round differs from the one the guide's results give this game"})
    conf = re.match(r"^(Eastern|Western)", printed)
    r["conference"] = conf.group(1) if conf else None
    r["round"] = g["round"]; r["roundPrinted"] = printed
EAST = {"ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"}
for r in road_winners:   # since 2004-05 the conferences are today's: a road winner printed in the wrong one is a slip
    g = r.pop("_g", None)
    if g and r["year"] >= 2005 and r["conference"] and g["round"] != "NBA Finals":
        want = "Eastern" if g["homeTri"] in EAST and g["awayTri"] in EAST else "Western" if g["homeTri"] not in EAST and g["awayTri"] not in EAST else None
        if want and want != r["conference"]:
            errata.append({"page": 15, "printed": f"{r['year']} {r['team']} ({r['opp']}) {r['roundPrinted']}", "read": f"{want} {g['round'] if g['round'].startswith('Conference') else 'Conference ' + g['round']}", "why": "both teams play in the other conference"}); r["conference"] = want
check(sum(r["neutral"] for r in road_winners) == 2 and bubble_note is not None, "the two 2020 games marked with * and their note")

# Finals Game 7s
fin = [g for g in games if g["round"] == "NBA Finals"]
check(len(finals_g7) == len(fin), f"{len(finals_g7)} Finals Game 7s listed, {len(fin)} in the results")
for r in finals_g7:
    c = [g for g in fin if int(g["date"][:4]) == r["year"]]
    if len(c) != 1: check(False, f"Finals {r['year']}: {len(c)} games"); continue
    g = c[0]; hw = g["homePts"] > g["awayPts"]
    w, l = (g["home"], g["away"]) if hw else (g["away"], g["home"])
    check((r["winner"].upper(), r["loser"].upper()) == (w.upper(), l.upper()) and (r["winPts"], r["losePts"]) == (max(g["homePts"], g["awayPts"]), min(g["homePts"], g["awayPts"])) and r["ot"] == g["ot"] and (r["home"] == "winner") == hw, f"Finals {r['year']}: {r} against {g}")
    r["date"] = g["date"]
    r["winner"], r["loser"] = w, l
if finals_note: check((finals_note["games"], finals_note["homeW"], finals_note["homeL"]) == (len(fin), sum(g["homePts"] > g["awayPts"] for g in fin), sum(g["homePts"] < g["awayPts"] for g in fin)), f"p17's note {finals_note} against the results")
else: check(False, "p17's count line not found")

# forced a Game 7 from 0-3
check(len(from03) == 4 and intro03 == 4, f"{len(from03)} teams that forced a Game 7 from 0-3")
for r in from03:
    c = [g for g in games if int(g["date"][:4]) == r["year"] and {g["home"], g["away"]} == {r["team"], r["opp"]}]
    if len(c) != 1: check(False, f"0-3 {r['year']} {r['team']} v {r['opp']}: {len(c)} games"); continue
    g = c[0]; r["date"] = g["date"]
    check(sorted(r.pop("game7")) == sorted([g["homePts"], g["awayPts"]]), f"0-3 {r['year']}: the score in the text against {g}")
    lost = (g["home"] if g["homePts"] < g["awayPts"] else g["away"]) == r["team"]
    check(lost, f"0-3 {r['year']}: {r['team']} is not the Game 7 loser in the results")
    core = re.sub(r"^(Eastern|Western) Conference ", "", r["roundPrinted"])
    core = {"Finals": "Conference Finals", "Semifinals": "Conference Semifinals"}.get(core, core)
    check(core == g["round"], f"0-3 {r['year']}: {r['roundPrinted']} against {g['round']}")
    r["round"] = g["round"]

# the opening pages name the same four series (p. 4): a round that differs from p. 16 and the results is a slip
front = " ".join(l["text"] for n in (3, 4) for l in page_lines(P(n), top0=45, top1=775)).replace("- ", "")
for r in from03:
    m = re.search(re.escape(r["team"]) + r" vs\. " + re.escape(r["opp"]) + r" in the (\d{4}) ((?:Eastern|Western) Conference (?:First Round|Semifinals|Finals)|NBA Finals)", front)
    if m and (int(m.group(1)) != r["year"] or m.group(2) != r["roundPrinted"]):
        errata.append({"page": 4, "printed": f"{r['team']} vs. {r['opp']} in the {m.group(1)} {m.group(2)}", "read": f"{r['year']} {r['roundPrinted']}", "why": "p. 16 and the guide's results give this series another round"})
check("155 Game 7s in NBA history" in front and "115-40" in front and "20 Game 7s in the NBA Finals" in front and "16-4" in front, "the opening page's counts (155, 115-40, 20, 16-4) not found as expected")

# memorable games: each a real Game 7 with the same score
for r in memorable:
    c = [g for g in games if g["date"] == r["date"]]
    res = r["result"]
    c = [g for g in c if {g["home"], g["away"]} == {res["winner"], res["loser"]}]
    if len(c) != 1:
        alt = [g for g in games if g["date"] == r["date"] and (res["winner"] in (g["home"], g["away"]) or res["loser"] in (g["home"], g["away"]))]
        if len(alt) == 1:
            g = alt[0]; hw = g["homePts"] > g["awayPts"]; w, l = (g["home"], g["away"]) if hw else (g["away"], g["home"])
            errata.append({"page": "37-39", "printed": f"{r['title']}: {res['winner']} {res['winPts']}, {res['loser']} {res['losePts']}", "read": f"{w} {max(g['homePts'], g['awayPts'])}, {l} {min(g['homePts'], g['awayPts'])}", "why": "a team name differs from the one the guide's results give that game"})
            res["winner"], res["loser"] = w, l; c = alt
        else: check(False, f"memorable {r['title']} {r['date']}: no such Game 7"); continue
    g = c[0]; hw = g["homePts"] > g["awayPts"]
    check((res["winPts"], res["losePts"], res["ot"]) == (max(g["homePts"], g["awayPts"]), min(g["homePts"], g["awayPts"]), g["ot"]) and res["winner"] == (g["home"] if hw else g["away"]), f"memorable {r['title']}: {res} against {g}")
    core = re.sub(r"^\d{4} ", "", r["title"]); core2 = re.sub(r"^(Eastern|Western) (Conference|Division) ", "", core)
    core2 = {"Finals": ("Division Finals" if "Division" in core else "Conference Finals"), "Semifinals": ("NBA Semifinals" if core == "Semifinals" else "Division Semifinals" if "Division" in core else "Conference Semifinals"), "NBA Finals": "NBA Finals", "First Round": "First Round"}.get(core2, core2)
    if core2 != g["round"]: errata.append({"page": "37-39", "printed": r["title"], "read": g["round"], "why": "the round differs from the one the guide's results give this game"})
    r["round"] = g["round"]
check(len({r["date"] + r["result"]["winner"] for r in memorable}) == len(memorable), "a memorable game is listed twice")

# the front-page facts (pp. 3-4) that the tables can prove are checked by tools/postseason/check-game7.mjs
out = {
    "source": "NBA 2026 Game 7 Guide (39 pages), read by tools/postseason/parse-game7.py",
    "through": "2025 playoffs",
    "throughPrinted": through,
    "games": [{k: g[k] for k in ("date", "season", "round", "away", "awayPts", "home", "homePts", "ot", "awayTri", "homeTri")} for g in games],
    "bySeasonAsPrinted": len(by_season),
    "teamRecords": team_records,
    "players": players, "coaches": coaches,
    "teamHighs": team_highs, "playerHighs": player_highs, "careers": careers,
    "tripleDoubles": triple_doubles, "roadWinners": road_winners, "from03": from03, "finalsGame7s": finals_g7, "memorable": memorable,
    "bubbleNote": bubble_note,
    "errata": errata,
}
print(f"{len(games)} games ({len(fin)} Finals, {len(road_games)} road wins); {len(team_records)} teams; players {[len(v) for v in players.values()]}; coaches {[len(v) for v in coaches.values()]};")
print(f"team highs {[len(v) for v in team_highs.values()]}; player highs {[(k, len(v['any']), len(v['finals'])) for k, v in player_highs.items()]};")
print(f"careers {[(k, len(v['total']), len(v['perGame'])) for k, v in careers.items()]}; triple-doubles {len(triple_doubles)}; road winners {len(road_winners)}; 0-3 {len(from03)}; Finals {len(finals_g7)}; memorable {len(memorable)}")
print(f"errata: {len(errata)}")
for e in errata: print("  ERRATUM p." + str(e["page"]) + ": " + str(e["printed"]) + "  ->  " + str(e["read"]) + "  (" + e["why"] + ")")
print(f"problems: {len(problems)}")
for p in problems: print("  PROBLEM: " + p)
if out_path:
    with open(out_path, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, indent=1)
    print("wrote", out_path)
sys.exit(1 if problems else 0)
