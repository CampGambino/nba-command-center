#!/usr/bin/env python3
"""
Every playoff series and game from 1946-47 to 2025-26, as the NBA Guide 2026-27 prints them in its season reviews
("<season> Review: Playoffs", the RESULTS pages): each series with its round, side of the draw, seeds, winner and
series score, and each game's date, road team and score, home team and score, and overtimes.

    pdftotext -layout 2026-27-NBA-Guide.pdf guide.txt
    python3 tools/postseason/parse-playoff-results.py guide.txt > src/data/nba-playoff-results-2026-27.json

The pages are two columns (East and West) with centred round headings, and the NBA Finals centred at the foot. A line
is cut into pieces at runs of three spaces or more; a piece starting left of the page's split goes to the left column,
the rest to the right. A round heading alone on its line and centred applies to both columns; the "NBA FINALS" heading
starts the Finals, which take every piece after it. Each series is checked against itself: the games add up to the
printed series score, the winner of the games is the printed winner, every game is between the series' two teams.
A line that is not a heading, a series, a result or a game stops the run: nothing is dropped quietly.
"""
import collections, html, json, re, subprocess, sys

MID = 216   # the page is 432 points wide

# a city as printed and the season -> the franchise: today's three letters for the 30 clubs (as the league keeps their
# histories: Syracuse is Philadelphia, Seattle Oklahoma City, Minneapolis the Lakers), a name for a club that folded
CITY = {"Atlanta": "ATL", "Boston": "BOS", "Brooklyn": "BKN", "New Jersey": "BKN", "Buffalo": "LAC", "LA Clippers": "LAC",
        "Capital": "WAS", "Charlotte": "CHA", "Cincinnati": "SAC", "Rochester": "SAC", "Kansas City": "SAC", "Kansas City-Omaha": "SAC",
        "Sacramento": "SAC", "Dallas": "DAL", "Denver": "DEN", "Detroit": "DET", "Fort Wayne": "DET", "Golden State": "GSW",
        "San Francisco": "GSW", "Houston": "HOU", "San Diego": "HOU", "Indiana": "IND", "LA Lakers": "LAL", "Minneapolis": "LAL",
        "Memphis": "MEM", "Miami": "MIA", "Milwaukee": "MIL", "Minnesota": "MIN", "New Orleans": "NOP", "New York": "NYK",
        "Oklahoma City": "OKC", "Seattle": "OKC", "Orlando": "ORL", "Phoenix": "PHX", "Portland": "POR", "San Antonio": "SAS",
        "Syracuse": "PHI", "Toronto": "TOR", "Utah": "UTA", "Tri-Cities": "ATL", "Anderson": "Anderson Packers",
        "Sheboygan": "Sheboygan Red Skins", "Indianapolis": "Indianapolis Olympians"}
def fr(name, season):
    y = int(season[:4])
    if name == "Philadelphia": return "GSW" if y <= 1961 else "PHI"
    if name == "Baltimore": return "Baltimore Bullets" if y <= 1954 else "WAS"
    if name == "St. Louis": return "St. Louis Bombers" if y <= 1948 else "ATL"
    if name == "Washington": return "Washington Capitols" if y <= 1950 else "WAS"
    if name == "Chicago": return "Chicago Stags" if y <= 1949 else "CHI"
    if name == "Cleveland": return "Cleveland Rebels" if y <= 1946 else "CLE"
    if name in CITY: return CITY[name]
    raise KeyError(f"{name} {season}")


MONTHS = {m: i + 1 for i, m in enumerate("January February March April May June July August September October November December".split())}
MONTHS.update({"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "Aug": 8, "Sept": 9, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12})
ROUNDS = ["FIRST ROUND", "CONFERENCE SEMIFINALS", "CONFERENCE FINALS", "SEMIFINALS", "FINALS", "QUARTERFINALS", "ROUND ROBIN",
          "TIEBREAKER", "TIEBREAKERS", "DIVISION TIEBREAKER", "DIVISION TIEBREAKERS", "PLAYOFF", "NBA SEMIFINALS", "NBA FINALS"]
SIDES = {"EASTERN CONFERENCE": "East", "WESTERN CONFERENCE": "West", "EASTERN DIVISION": "East", "WESTERN DIVISION": "West",
         "CENTRAL DIVISION": "Central"}
DASH = r"\s*[—–-]\s*"
GAME = re.compile(r"^(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\.? (\d{1,2})" + DASH +
                  r"(.+?) (\d{2,3})(?: at| vs\.|,) (.+?) (\d{2,3})(?: \((\d )?OT\))?(?: ?(\*+|\(.*\)))?$")
SERIES = re.compile(r"^(?:#(\d+) )?(.+?)(?: \((?:East|West|Central) #(\d+)\))? vs\. (?:#(\d+) )?(.+?)(?: \((?:East|West|Central) #(\d+)\))?$")
RESULT = re.compile(r"^\((.+?) won (?:series )?(\d+)-(\d+)\)$")


def stop(msg):
    sys.exit(f"parse-playoff-results: {msg}")


def page_words(pdf, page):
    xml = subprocess.run(["pdftotext", "-bbox", "-f", str(page), "-l", str(page), pdf, "-"], capture_output=True, text=True).stdout
    return [(float(a), float(b), float(c), float(d), html.unescape(w)) for a, b, c, d, w in
            re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', xml)]


def page_lines(words):
    """-> [(y, [(x0, x1, text)])]: words grouped into lines by height, each line cut into pieces at gaps over 8 points."""
    rows = []
    for w in sorted(words, key=lambda w: (w[1], w[0])):
        if rows and abs(rows[-1][0] - w[1]) <= 2.0: rows[-1][1].append(w)
        else: rows.append((w[1], [w]))
    out = []
    for y, ws in rows:
        ws.sort(key=lambda w: w[0])
        ps = []
        for w in ws:
            if ps and w[0] - ps[-1][1] <= 8: ps[-1] = (ps[-1][0], w[2], ps[-1][2] + " " + w[4])
            else: ps.append((w[0], w[2], w[4]))
        ps = [(a, b, re.sub(r"\s+", " ", t).strip()) for a, b, t in ps]
        out.append((y, [p for p in ps if p[2]]))
    return out


def read_section(pdf, first, season, texts):
    """first: the PDF page where the results begin. -> list of series dicts, in the order printed."""
    streams = {"L": [], "R": [], "F": []}
    finals, began, page = False, False, first
    while True:
        if page > first + 4: stop(f"{season}: the results run past p. {page}")
        txt = texts[page - 1]
        lines = page_lines(page_words(pdf, page))
        done = False
        for y, ps in lines:
            joined = " ".join(p[2] for p in ps)
            if not began:
                if joined.strip() == "PLAYOFFS": began = True
                continue
            if re.search(r"PLAYOFF STATISTICS|STATISTICAL LEADERS|INDIVIDUAL STATISTICS|TEAM TOTALS", joined): done = True; break
            if re.fullmatch(r"\d{4}-\d\d Review:(?: (?:Regular Season/)?(?:Playoffs|Regular Season))?", joined.strip()) or \
               re.fullmatch(r"[–-] ?\d+ ?[–-]", joined.strip()) or joined.strip() in ("RESULTS", "PLAYOFFS"):
                continue
            if re.fullmatch(r"\d{4}-\d\d Review: Regular Season", joined.strip()): done = True; break
            for x0, x1, t in ps:
                where = "C" if x0 < MID - 2 and x1 > MID + 2 else ("L" if x1 <= MID + 2 else "R")
                if t == "NBA FINALS" or (t.startswith("NBA FINALS") and where == "C"):
                    finals = True; streams["F"].append(("NBA FINALS", page, y)); continue
                if finals:
                    if t in SIDES: continue
                    streams["F"].append((t, page, y)); continue
                if where == "C":
                    if t in ROUNDS: streams["L"].append((t, page, y)); streams["R"].append((t, page, y)); continue
                    if t in SIDES or re.fullmatch(r"(EASTERN|WESTERN) (CONFERENCE|DIVISION)( (EASTERN|WESTERN) (CONFERENCE|DIVISION))?", t):
                        continue
                    stop(f"{season} p. {page}: a centred piece before the Finals: {t!r}")
                streams[where].append((t, page, y))
        if done: break
        page += 1
        if page >= len(texts) or not texts[page - 1].strip(): break
        if re.search(r"Review: Regular Season", texts[page - 1][:400]) and not re.search(r"Playoffs", texts[page - 1][:400]): break
    out = []
    for key in ("L", "R", "F"):
        cur_side = {"L": "East", "R": "West", "F": "Finals"}[key]
        cur_round = "NBA FINALS" if key == "F" else None
        ser = None
        for t, page, y in streams[key]:
            if t in SIDES: cur_side = SIDES[t]; continue
            if t in ROUNDS: cur_round, ser = t, None; continue
            m = re.match(r"^(" + "|".join(MONTHS) + r")\.? (\d{1,2})" + DASH + r"(.+?) at (.+?) \(canceled\)$", t)
            if m:
                if not ser: stop(f"{season} p. {page}: a canceled game with no series: {t!r}")
                ser.setdefault("canceled", []).append({"d": f"{int(season[:4]) + 1}-{MONTHS[m.group(1)]:02d}-{int(m.group(2)):02d}",
                                                       "away": m.group(3), "home": m.group(4)})
                continue
            m = GAME.match(t)
            if m:
                if not ser and cur_round == "ROUND ROBIN":
                    # 1953-54: three teams a side play each other twice; no series line
                    ser = {"round": cur_round, "side": cur_side, "seeds": [None, None], "teams": [], "page": page, "games": []}
                    out.append(ser)
                if not ser: stop(f"{season} p. {page}: a game with no series: {t!r}")
                mon, day, away, a_s, home, h_s, ot, note = m.groups()
                yr = int(season[:4]) + 1
                try: fa, fh = fr(away, season), fr(home, season)
                except KeyError as e: stop(f"{season} p. {page}: a team not known: {e}")
                g = {"d": f"{yr}-{MONTHS[mon]:02d}-{int(day):02d}", "away": away, "as": int(a_s), "home": home, "hs": int(h_s), "fa": fa, "fh": fh}
                if re.search(r"\d vs\. ", t) or re.search(r"\(at [^)]*\)", t): g["neutral"] = True
                if re.search(r"OT\)", t): g["ot"] = int(ot) if ot else 1
                if note: g["note"] = note
                ser["games"].append(g); continue
            m = RESULT.match(t)
            if m:
                if not ser or "won" in ser: stop(f"{season} p. {page}: a result with no series: {t!r}")
                ser["won"] = [m.group(1), int(m.group(2)), int(m.group(3))]; continue
            divs = None
            m = re.match(r"^(.* vs\. .*?) \((\w+) #(\d) vs\. (\w+) #(\d)\)$", t)
            if m:   # 1970-71 and 1971-72: "#… vs. …" with the two division places after
                t, divs = m.group(1), [[m.group(2), int(m.group(3))], [m.group(4), int(m.group(5))]]
            m = SERIES.match(t)
            if m:
                ser = {"round": cur_round, "side": "Finals" if cur_round == "NBA FINALS" else cur_side,
                       "seeds": [int(m.group(1) or m.group(3)) if (m.group(1) or m.group(3)) else None,
                                 int(m.group(4) or m.group(6)) if (m.group(4) or m.group(6)) else None],
                       "teams": [m.group(2).strip(), m.group(5).strip()], "page": page, "games": []}
                if divs: ser["divisions"] = divs
                out.append(ser); continue
            stop(f"{season} p. {page} ({key}): not a heading, series, result or game: {t!r}")
    return out


def main():
    pdf = sys.argv[1]
    texts = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout.split("\f")
    seasons = collections.OrderedDict()
    for i, pg in enumerate(texts):
        L = [l.strip() for l in pg.split("\n")]
        for k, l in enumerate(L):
            if l == "PLAYOFFS" and "RESULTS" in " ".join(L[k + 1:k + 4]) and "STATISTICAL" not in " ".join(L[k + 1:k + 4]):
                # the season: the running head above (a few pages print only "2011-12 Review:")
                m = re.search(r"(\d{4}-\d\d) Review:(?: (?:Regular Season/)?Playoffs)?\s*$", "\n".join(pg.split("\n")[:k + 1]), re.M)
                for j in range(i, min(i + 3, len(texts))):
                    if m: break
                    m = re.search(r"(\d{4}-\d\d) Review: (?:Regular Season/)?Playoffs", texts[j])
                if not m: stop(f"p. {i + 1}: no season heading")
                season = m.group(1)
                if season in seasons: stop(f"{season} read twice")
                seasons[season] = read_section(pdf, i + 1, season, texts)
    print(json.dumps({"seasons": seasons}, ensure_ascii=False))


if __name__ == "__main__":
    main()
