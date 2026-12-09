#!/usr/bin/env python3
"""
The NBA's 2026 Playoff Guide, "Facts & figures" (pp. 107-168), read by where the words sit (0.306.0).

  python3 tools/postseason/parse-playoffs-facts.py <2026-NBA-Playoff-Guide.pdf> > src/data/nba-playoffs-facts-guide-2026.json

Every table and list on those pages, as printed (the guide is dated 4/20/26: its tables run through the 2025 playoffs,
with the 2026 playoff berths on p. 109 and the 2025-26 regular season on p. 115). Pages 159-168 (the NBA Finals recaps
by year) are prose: only each year's result line and Finals MVP are read.

Each page is cut into columns at fixed x positions and read top to bottom, column by column; a heading switches the
table, and every other line must be a row of the table it is under, a note the page is known to carry, or the run
stops: nothing is dropped quietly. Only words of body size (8.5 to 12.5 points) are read, so the page titles, the
running heads and the captions under photos are left out. Where a table is also printed in the 2026 Finals Guide
(0.302.0), its fields are named the same, so the two printings can be laid side by side.
"""
import importlib.util, json, os, re, sys
import pdfplumber

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("pff", os.path.join(HERE, "parse-finals-facts.py"))
pff = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(pff)
fix, rows_of = pff.fix, pff.rows_of

PDF = None
TABLES = {}
SEASON = r"\d{4}-\d\d"


def stop(msg):
    sys.exit(f"parse-playoffs-facts: {msg}")


def num(s, where):
    s = str(s).replace(",", "")
    if not re.fullmatch(r"-?\d*\.?\d+", s): stop(f"{where}: not a number: {s!r}")
    return float(s) if "." in s else int(s)


def cols(page, splits=(), top=88, bottom=780, lo=8.5, hi=12.5):
    """-> one list of lines per column, top to bottom."""
    pg = PDF.pages[page - 1]
    ws = [w for w in pg.extract_words(extra_attrs=["size"], x_tolerance=1.5)
          if top <= w["top"] < bottom and lo <= w["size"] <= hi]
    bounds = [0, *splits, 10000]
    out = [[] for _ in bounds[:-1]]
    for r in rows_of(ws):
        for i in range(len(bounds) - 1):
            part = [w for w in r if bounds[i] <= w["x0"] < bounds[i + 1]]
            if part:
                t = re.sub(r"([)’”]) ([.,;])", r"\1\2", fix(" ".join(w["text"] for w in part)))
                if re.fullmatch(r"[-–] ?\d+ ?[-–]", t): continue        # the page number
                out[i].append(t)
    return out


def add(key, page, title, rows, **extra):
    if key in TABLES: stop(f"{key} read twice")
    if not rows: stop(f"p. {page}: {key} has no rows")
    TABLES[key] = {"page": page, "title": title, **extra, "rows": rows}


def read(page, lines, heads, rows, notes=(), start=None):
    """heads: [(regex, key)]; rows: {key: (regex, builder)}; notes: regexes of lines to keep as the table's notes.
    -> {key: [row]} and {key: [note]}"""
    out, kept, cur, seen = {}, {}, start, {}
    for l in lines:
        h = next((k for rx, k in heads if re.fullmatch(rx, l)), None)
        if isinstance(h, list):          # a column header printed over each table in turn (the headings are set larger)
            i = seen.get(id(h), 0); seen[id(h)] = i + 1
            if i >= len(h): stop(f"p. {page}: the header {l!r} once too often")
            h = h[i]
        if h:
            cur = h; out.setdefault(cur, []); continue
        if cur and cur in rows:
            rx, build = rows[cur]
            m = re.fullmatch(rx, l)
            if m:
                out.setdefault(cur, []).append(build(m)); continue
        if any(re.fullmatch(n, l) for n in notes):
            kept.setdefault(cur, []).append(l); continue
        stop(f"p. {page} ({cur}): a line that fits nothing: {l!r}")
    return out, kept


def bullets(lines):
    out = []
    for l in lines:
        if l.startswith("•"): out.append(l.lstrip("• ").strip())
        elif out: out[-1] = (out[-1] + " " + l).replace("- ", "-") if out[-1].endswith("-") else out[-1] + " " + l
        else: stop(f"text before the first bullet: {l!r}")
    return out


SEED_LINE = r"(\d{4}): (.+?) (defeated|LOST TO) (.+?) \((\d)-(\d)\)"


def main(path):
    global PDF
    PDF = pdfplumber.open(path)

    # pp. 107-108: quick facts (bullets; p. 107's right column under the photo holds two of them)
    q = []
    for page, splits in ((107, ()), (108, ())):
        for c in cols(page, splits):
            q += bullets([l for l in c if not re.fullmatch(r"\d{4}-\d\d Houston Rockets|Julius Erving", l)])
    add("quickFacts", 107, "NBA Playoffs: quick facts", q)

    # p. 109: playoff appearances by franchise
    active, rows = True, []
    for l in cols(109)[0]:
        if l in ("INCLUDES 2026 PLAYOFF BERTHS", "Team Seasons First Last", "(Active Franchises)"): continue
        if l == "(Inactive Franchises)": active = False; continue
        m = re.fullmatch(rf"(.+?) (\d+) ({SEASON}) ({SEASON})", l)
        if m: rows.append({"team": m.group(1), "n": int(m.group(2)), "first": m.group(3), "last": m.group(4), "active": active}); continue
        if l.startswith("Note:") or (rows and not active and not re.search(r"\d{4}", l[-7:])):
            TABLES.setdefault("_notes109", []).append(l); continue
        if TABLES.get("_notes109"): TABLES["_notes109"].append(l); continue
        stop(f"p. 109: {l!r}")
    add("appearances", 109, "Playoff appearances by franchise (2026 playoff berths included)", rows,
        notes=[" ".join(TABLES.pop("_notes109"))])

    # p. 110: most consecutive playoff appearances
    o, k = read(110, cols(110)[0], [(r"Team Seasons First Season Last Season", "t")],
                {"t": (rf"(.+?)([*^+]?) (\d+) ({SEASON}) ({SEASON})",
                       lambda m: {"team": m.group(1), "mark": m.group(2) or None, "n": int(m.group(3)), "first": m.group(4), "last": m.group(5)})},
                notes=[r"[*^+]First .+", r"San Antonio’s record-tying.+|began in 1997-98.+|for Tim Duncan.+"])
    add("streaks", 110, "Most consecutive playoff appearances", o["t"], notes=[n for n in k["t"] if n[0] in "*^+"])

    # pp. 111-112: titles and Finals by franchise, and their streaks (as on the Finals Guide's pp. 51-52)
    for page, key, field, skey in ((111, "titles", "titles", "titleStreaks"), (112, "finals", "finals", "finalsStreaks")):
        active, rows, streak, note = True, [], [], []
        for l in cols(page)[0]:
            if re.fullmatch(r"Team (Titles|Finals) Last (Title|Finals) Coach/Last (Title|Finals)|\(Active Franchises\)", l): continue
            if l == "(Inactive Franchises)": active = False; continue
            if re.fullmatch(r"Team (Title|Finals) Streak Seasons", l): continue
            m = re.fullmatch(rf"(.+?) (\d+) Years ({SEASON}) ?– ?({SEASON})", l)
            if m: streak.append({"team": m.group(1), "n": int(m.group(2)), "seasons": [m.group(3), m.group(4)]}); continue
            m = re.fullmatch(rf"(.+?) (\d+) ({SEASON}) (.+)", l)
            if m and not streak: rows.append({"team": m.group(1), field: int(m.group(2)), "last": m.group(3), "coach": m.group(4), "active": active}); continue
            if l.startswith("Note:"): note.append(l[5:].strip()); continue
            stop(f"p. {page}: {l!r}")
        add(key, page, "NBA championships by franchise" if page == 111 else "NBA Finals appearances by franchise", rows, note=" ".join(note))
        add(skey, page, "Most consecutive NBA championships" if page == 111 else "Most consecutive NBA Finals appearances", streak)

    # pp. 113-114: how champions and runners-up fared the next season
    for page, key, who in ((113, "championsNext", "champion"), (114, "runnersUpNext", "runnerUp")):
        rows, intro = [], cols(page, bottom=128)[0]      # the intro runs the width of the page
        for c in cols(page, (320,), top=128):
            for l in c:
                m = re.fullmatch(rf"({SEASON}): (.+?) (TBD in 2026 Playoffs|Missed Playoffs|Won NBA Finals|Lost (?:in )?(?:NBA Finals|(?:Eastern|Western) (?:First Round|Semifinals|Finals)|Semifinals))", l)
                if m: rows.append({"season": m.group(1), who: m.group(2), "next": m.group(3)}); continue
                if re.fullmatch(r"Season: (Champion|Runner-Up) Next Season", l): continue
                if re.search(SEASON + ":", l): stop(f"p. {page}: {l!r}")
                intro.append(l)
        rows.sort(key=lambda r: r["season"], reverse=True)
        add(key, page, "How NBA champions have fared the following season" if page == 113 else
            "How the losing team in the NBA Finals has fared the following season", rows, intro=" ".join(intro))

    # p. 115: non-playoff teams with a winning record, playoff teams with a losing record, since 1984
    out = {}
    for key, c in zip(("missedWinning", "madeLosing"), cols(115, (330,))):
        out[key] = []
        for l in c:
            if l.startswith("Season Team Record"): continue
            m = re.fullmatch(rf"({SEASON}) (.+?) (\d+)-(\d+) \((\.\d{{3}})\)", l)
            if not m: stop(f"p. 115: {l!r}")
            out[key].append({"season": m.group(1), "team": m.group(2), "w": int(m.group(3)), "l": int(m.group(4)), "pct": m.group(5)})
    add("missedWinning", 115, "Non-playoff teams with a winning record since 1984", out["missedWinning"])
    add("madeLosing", 115, "Playoff teams with a losing record since 1984", out["madeLosing"])

    # pp. 116-117: playoff series overview (best-of-seven series)
    rows, totals = [], None
    for page in (116, 117):
        for l in cols(page)[0]:
            if re.fullmatch(r"Season Total 7-Game Series Won by Series Lasting Series Lasting|Series Played Game 1 Winner Four Games Seven Games", l): continue
            m = re.fullmatch(rf"({SEASON}|Totals) (\d+) (\d+) (\d+) (\d+)", l)
            if not m: stop(f"p. {page}: {l!r}")
            r = {"season": m.group(1), "series": int(m.group(2)), "g1": int(m.group(3)), "four": int(m.group(4)), "seven": int(m.group(5))}
            if r["season"] == "Totals": totals = r
            else: rows.append(r)
    add("overview", 116, "Playoff series overview (best-of-seven series)", rows, totals=totals)

    # p. 118: success of seeds since 1984
    o, k = read(118, cols(118)[0],
                [(r"ADVANCEMENT RATE BY SEED", "adv"), (r"SERIES RECORD BY SEED", "ser"), (r"FIRST ROUND RECORD BY SEED", "fr")],
                {"adv": (r"(\d) (\.\d{3}) (\.\d{3}) (\.\d{3})", lambda m: {"seed": int(m.group(1)), "cf": m.group(2), "finals": m.group(3), "title": m.group(4)}),
                 "ser": (r"(\d) (\d+)-(\d+) (\.\d{3})", lambda m: {"seed": int(m.group(1)), "w": int(m.group(2)), "l": int(m.group(3)), "pct": m.group(4)}),
                 "fr": (r"No\. (\d) (\d+) (\d+) (\.\d{3}) (\d+) (\d+) (\.\d{3})",
                        lambda m: {"seed": int(m.group(1)), "gw": int(m.group(2)), "gl": int(m.group(3)), "gpct": m.group(4),
                                   "sw": int(m.group(5)), "sl": int(m.group(6)), "spct": m.group(7)})},
                notes=[r"The following charts show.+", r"season\.", r"Seed Conf\. Finals % NBA Finals % Won Title %", r"Seed Series Record Win %",
                       r"ROUND 1 GAMES ROUND 1 SERIES", r"Seed W L Pct\. W L Pct\."])
    add("seedAdvance", 118, "Advancement rate by seed since 1984", o["adv"])
    add("seedSeries", 118, "Series record by seed since 1984", o["ser"])
    add("seedFirstRound", 118, "First-round record by seed since 1984", o["fr"])

    # pp. 119-122: every first-round series by seed since 1984, East and West
    rows = []
    for page, (hi, lo) in zip((119, 120, 121, 122), ((1, 8), (2, 7), (3, 6), (4, 5))):
        for conf, c in zip(("East", "West"), cols(page, (306,))):
            for l in c:
                if re.fullmatch(rf"NO\. {hi} VS\. NO\. {lo} \((EAST|WEST)\)", l): continue
                m = re.fullmatch(SEED_LINE, l)
                if not m: stop(f"p. {page}: {l!r}")
                won = m.group(3) == "defeated"
                rows.append({"year": int(m.group(1)), "conf": conf, "hi": hi, "lo": lo, "high": m.group(2), "low": m.group(4),
                             "highWon": won, "a": int(m.group(5)), "b": int(m.group(6))})
    add("firstRound", 119, "Success of seeds in the first round since 1984", rows)

    # p. 123: biggest upsets by seed since 1984
    rows, cur = [], None
    for l in [l for c in cols(123, (306,)) for l in c]:
        m = re.fullmatch(r"NO\. (\d) DEFEATING NO\. (\d)", l)
        if m: cur = (int(m.group(1)), int(m.group(2))); continue
        m = re.fullmatch(r"(\d{4}): (.+?) defeated (.+?)(?: (\d)-(\d))? \(((?:East|West) (?:First Round|Semifinals|Finals)|NBA Finals)\)", l)
        if not m or not cur: stop(f"p. 123: {l!r}")
        rows.append({"low": cur[0], "high": cur[1], "year": int(m.group(1)), "winner": m.group(2), "loser": m.group(3),
                     "a": int(m.group(4)) if m.group(4) else None, "b": int(m.group(5)) if m.group(5) else None, "round": m.group(6)})
    add("upsets", 123, "Biggest upsets by seed in the NBA Playoffs since 1984", rows)

    # p. 124: lowest seeds in the NBA and conference finals since 1984 (as the Finals Guide's p. 55)
    rows, stage = [], None
    for l in cols(124)[0]:
        if l == "Seed Team Season Result": continue
        m = re.fullmatch(rf"(?:(NBA FINALS|EAST FINALS|WEST FINALS): )?No\. (\d) (.+?) ({SEASON}) (Won|Lost)", l)
        if not m: stop(f"p. 124: {l!r}")
        if m.group(1): stage = {"NBA FINALS": "Finals", "EAST FINALS": "East", "WEST FINALS": "West"}[m.group(1)]
        rows.append({"stage": stage, "seed": int(m.group(2)), "team": m.group(3), "season": m.group(4), "result": m.group(5)})
    add("lowSeeds", 124, "Lowest playoff seeds in the NBA and conference finals since 1984", rows)

    # p. 125: conference finals and NBA Finals since 1984 (as the Finals Guide's p. 56)
    rows = []
    side = r"(.+?) \((\d)\) def\. (.+?) \((\d)\)"
    for l in cols(125)[0]:
        if l.startswith("Year Eastern Conference Finals"): continue
        m = re.fullmatch(rf"(\d{{4}}) {side} {side} {side}", l)
        if not m: stop(f"p. 125: {l!r}")
        g = m.groups()
        part = lambda i: {"w": g[i], "ws": int(g[i + 1]), "l": g[i + 2], "ls": int(g[i + 3])}
        rows.append({"year": int(g[0]), "east": part(1), "west": part(5), "finals": part(9)})
    add("since1984", 125, "Conference finals and NBA Finals results since 1984", rows)

    # p. 126: conference finals and Finals by seed (as the Finals Guide's p. 57)
    left, right = cols(126, (355,))
    o, k = read(126, left, [(r"CONFERENCE FINALS APPEARANCES", "cf"), (r"NBA FINALS APPEARANCES", "fs")],
                {"cf": (r"(\d) (\d+)", lambda m: {"seed": int(m.group(1)), "n": int(m.group(2))}),
                 "fs": (r"(\d) (\d+) (\d+) (\d+)", lambda m: {"seed": int(m.group(1)), "n": int(m.group(2)), "champions": int(m.group(3)), "runnersUp": int(m.group(4))})},
                notes=[r"Below are .+", r"in 1983-84\.", r"1983-84\.", r"Seed Appearances", r"Seed Appearances Champions Runners-Up",
                       r"NBA FINALS BY SEED SINCE 1984", r"CONFERENCE FINALS BY SEED SINCE 1984"])
    o2, k2 = read(126, right, [(r"CONFERENCE FINALS MATCHUPS", "cfm"), (r"NBA FINALS MATCHUPS", "fm")],
                  {"cfm": (r"(\d vs\. \d) (\d+)", lambda m: {"m": m.group(1), "n": int(m.group(2))}),
                   "fm": (r"(\d vs\. \d) (\d+)", lambda m: {"m": m.group(1), "n": int(m.group(2))})},
                  notes=[r"Matchup Occurrences", r"[a-z].*"])
    add("cfSeeds", 126, "Conference finals appearances by seed since 1984", o["cf"])
    add("cfMatchups", 126, "Conference finals matchups by seed since 1984", o2["cfm"])
    add("finalsSeeds", 126, "NBA Finals appearances by seed since 1984", o["fs"])
    add("finalsMatchups", 126, "NBA Finals matchups by seed since 1984", o2["fm"])

    # p. 127: Game 1 winners since 1984; p. 128: home teams since 1984
    rec = r"(\d[\d,]*)-(\d[\d,]*) (\d+\.\d)%"
    for page, key, title in ((127, "game1", "Success of Game 1 winners since 1984"), (128, "home", "Playoff home winning percentages since 1984")):
        rows, totals, extra = [], None, []
        for l in cols(page)[0]:
            if re.fullmatch(r"Here is a look .+|Season First Round Conf\. Semis Conf\. Finals NBA Finals All Series|\*Games played at Walt Disney.+", l): continue
            m = re.fullmatch(rf"({SEASON}|Totals)(\*?) {rec} {rec} {rec} {rec} {rec}", l)
            if m:
                g = m.groups()
                r = {"season": g[0], **({"bubble": True} if g[1] else {})}
                for i, part in enumerate(("fr", "cs", "cf", "f", "all")):
                    r[part] = [num(g[2 + 3 * i], f"p. {page}"), num(g[3 + 3 * i], f"p. {page}")]
                if g[0] == "Totals": totals = r
                else: rows.append(r)
                continue
            if page == 128:
                if l in ("SERIES WON BY TEAM WITH HOME-COURT ADVANTAGE SINCE 1984", "Round W-L Pct."): continue
                m = re.fullmatch(r"(First Round|Conference Semifinals|Conference Finals|NBA Finals|All Series) (\d+)-(\d+) ?(\.\d{3})", l)
                if m: extra.append({"round": m.group(1), "w": int(m.group(2)), "l": int(m.group(3)), "pct": m.group(4)}); continue
            stop(f"p. {page}: {l!r}")
        add(key, page, title, rows, totals=totals)
        if extra: add("homeCourt", 128, "Series won by the team with home-court advantage since 1984", extra)

    # p. 129: series scenarios, every round and the Finals (through 2025)
    sc = {"all": [], "finals": []}
    cur = None
    for l in cols(129)[0]:
        if l == "NBA PLAYOFFS: SERIES SCENARIOS": cur = "all"; continue
        if l == "NBA FINALS: SERIES SCENARIOS": cur = "finals"; continue
        m = re.fullmatch(r"• (.+?) (?:go on to win the series|win Game 7 of (?:a best-of-seven series|the NBA Finals)) (\d+\.?\d*)% of the time \((\d+)-(\d+)\)\.", l)
        if m and cur:
            what = m.group(1)
            sc[cur].append({"what": what, "pct": float(m.group(2)), "w": int(m.group(3)), "l": int(m.group(4)), "text": l[2:]}); continue
        if re.fullmatch(r"SERIES SCENARIOS|Below are statistics.+|are through the 2025.+|in the 2002-03 season\.\)", l): continue
        stop(f"p. 129: {l!r}")
    add("scenariosAll", 129, "NBA Playoffs series scenarios (best-of-seven series, every round)", sc["all"], through=2025)
    add("scenarios", 129, "NBA Finals series scenarios", sc["finals"], through=2025)

    # p. 130: comebacks in best-of-seven series
    o, k = read(130, cols(130)[0], [(r"COMEBACKS FROM 3-1 DEFICIT", "c31"), (r"COMEBACKS FROM 2-0 DEFICIT", "c20"),
                                    (r"COMEBACKS FROM LOSING FIRST TWO GAMES AT HOME IN BEST-OF-SEVEN SERIES", "home2")],
                {key: (r"(\*?)(.+?) \((.+?)\) (\d{4}) (.+)", lambda m: {"team": m.group(2), "opp": m.group(3), "year": int(m.group(4)),
                                                                     "round": m.group(5), "champion": bool(m.group(1))}) for key in ("c31", "c20", "home2")},
                notes=[r"No NBA team has come back.+", r"rallying from a 3-1 deficit.+", r"Team \(Opponent\) Year Round", r"\*Won NBA championship",
                       r"There have been 38 instances.+", r"have been five instances.+"], start="intro")
    add("comeback31", 130, "Comebacks from a 3-1 deficit", o["c31"], intro=" ".join(k.get("intro", [])))
    add("comeback20", 130, "Comebacks from a 2-0 deficit", o["c20"])
    add("comebackHome2", 130, "Comebacks after losing the first two games at home", o["home2"], intro=" ".join(n for n in k.get("c20", []) if n.startswith(("There", "have")) ))

    # p. 131: largest in-game comebacks since 1998 (the Finals list as the Finals Guide's p. 59)
    date = r"((?:January|February|March|April|May|June|July|August|September|October) \d{1,2}, \d{4})"
    o, k = read(131, cols(131)[0], [(r"LARGEST COMEBACKS IN PLAYOFF GAME", "po"), (r"LARGEST COMEBACKS IN NBA FINALS GAME", "f")],
                {"po": (rf"(\d+) (.+?) (.+?) {date} (\d) (First Round|Conference Semifinals|Conference Finals)",
                        lambda m: {"deficit": int(m.group(1)), "team": m.group(2), "opp": m.group(3), "date": m.group(4), "game": int(m.group(5)), "round": m.group(6)}),
                 "f": (rf"(\d+) (.+?) (.+?) {date} (\d)", lambda m: {"deficit": int(m.group(1)), "team": m.group(2), "opp": m.group(3), "date": m.group(4), "game": int(m.group(5))})},
                notes=[r"Below are the largest .+", r"Deficit Team Opponent Date Game( Round)?"])
    add("comebacksPlayoffs", 131, "Largest comebacks in a playoff game (since 1998)", o["po"])
    add("comebacks", 131, "Largest comebacks in an NBA Finals game (since 1998)", o["f"])

    # p. 132: Game 7 quick facts
    add("game7Facts", 132, "Game 7: quick facts", bullets(cols(132)[0]))

    # p. 133: Game 7 road winners; teams that forced a Game 7 after trailing 3-0
    left = cols(133)[0]
    rows, force, cur = [], [], "road"
    for l in left:
        if l == "Year Team (Opponent) Round": continue
        if l == "TEAMS TO FORCE GAME 7 AFTER TRAILING SERIES 3-0": cur = "force"; continue
        if l.startswith("While no team has ever rallied"): cur = "force"   # its heading is set larger than the body
        if cur == "road":
            m = re.fullmatch(r"(\d{4}) (.+?) \((.+?)\)(\*?)(?: (.+))?", l)
            if m: rows.append({"year": int(m.group(1)), "team": m.group(2), "opp": m.group(3), "bubble": bool(m.group(4)), "round": m.group(5)}); continue
            if l.startswith("*Game played at"): continue
        else:
            force.append(l); continue
        stop(f"p. 133: {l!r}")
    add("game7Road", 133, "Game 7 road winners", rows)
    i = next(i for i, l in enumerate(force) if l.startswith("•"))
    add("force7", 133, "Teams to force a Game 7 after trailing a series 3-0", bullets(force[i:]), intro=" ".join(force[:i]))

    # p. 134: Game 7s in the NBA Finals (as the Finals Guide's p. 60)
    rows, intro = [], []
    for l in cols(134)[0]:
        m = re.fullmatch(r"(\d{4}) (.+? (?:def\.|defeat) .+? \d+-\d+(?: \((?:\d )?OT\))?)", l)
        if m: rows.append({"year": int(m.group(1)), "result": m.group(2)}); continue
        if l == "Year Result": continue
        intro.append(l)
    add("game7s", 134, "Game 7s in the NBA Finals", rows, intro=" ".join(intro))

    # p. 135: the longest games (the Finals list as the Finals Guide's p. 59)
    o, k = read(135, cols(135)[0], [(r"Date Result \(Home team in CAPS\) OTs Round", "po"), (r"LONGEST NBA FINALS GAMES|Date Result \(Home Team in CAPS\) OTs", "f")],
                {"po": (r"(\d\d/\d\d/\d{4}) (.+? def\. .+? \d+-\d+) (\d) (.+)", lambda m: {"date": m.group(1), "result": m.group(2), "ots": int(m.group(3)), "round": m.group(4)}),
                 "f": (r"(\d\d/\d\d/\d{4}) (.+? def\. .+? \d+-\d+) (\d)", lambda m: {"date": m.group(1), "result": m.group(2), "ots": int(m.group(3))})},
                notes=[r"Game 3 of the 1993 NBA Finals had|three overtime periods\."])
    add("longestPlayoffs", 135, "Longest NBA playoff games", o["po"])
    add("longest", 135, "Longest NBA Finals games", o["f"])

    # p. 136: playoff games by round since 1984; the most close games
    rows = []
    left, right = cols(136, top=88, bottom=640), None
    g = r"(\d+)(?: games)?(?: \((\d) sweeps?\)| \((\d)\))?"
    for l in left[0]:
        if l.startswith("Year First Round") or l.startswith("Note:"): continue
        m = re.fullmatch(rf"(\d{{4}}) {g} {g} {g} (\d)(?: games)?( \(sweep\))?", l)
        if not m: stop(f"p. 136: {l!r}")
        gg = m.groups()
        sw = lambda a, b: int(a or b or 0)
        rows.append({"year": int(gg[0]), "fr": [int(gg[1]), sw(gg[2], gg[3])], "cs": [int(gg[4]), sw(gg[5], gg[6])],
                     "cf": [int(gg[7]), sw(gg[8], gg[9])], "f": [int(gg[10]), 1 if gg[11] else 0]})
    add("gamesByRound", 136, "Playoff games by round since 1984 (sweeps)", rows, note="The first round was best-of-five from 1984-2002")
    c2, c3 = [], []
    for l in cols(136, (306,), top=640)[0]:
        m = re.fullmatch(r"(\d{4}) (\d+)", l)
        if m: c2.append({"year": int(m.group(1)), "n": int(m.group(2))})
    for l in cols(136, (306,), top=640)[1]:
        m = re.fullmatch(r"(\d{4}) (\d+)", l)
        if m: c3.append({"year": int(m.group(1)), "n": int(m.group(2))})
    add("close2", 136, "Most playoff games decided by 2 points or fewer, since 1984", c2)
    add("close3", 136, "Most playoff games decided by 3 points or fewer, since 1984", c3)

    # p. 137: the best regular seasons and the Finals between the two best records (as the Finals Guide's p. 61)
    best, met, intro, intro2, cur = [], [], [], [], "best"
    for l in cols(137, bottom=760)[0]:
        if l == "Team Season Record Playoff Result": continue
        if l == "NBA FINALS MATCHUPS BETWEEN TEAMS WITH BEST REGULAR-SEASON RECORDS": cur = "met"; continue
        if l.startswith("Teams that owned or tied"): cur = "met"   # the heading is set larger than the body
        if l.startswith("Year Teams (Place"): continue
        m = re.fullmatch(rf"(.+?) ({SEASON}) (\d+)-(\d+) \((\.\d{{3}})\) (.+)", l)
        if cur == "best" and m: best.append({"team": m.group(1), "season": m.group(2), "w": int(m.group(3)), "l": int(m.group(4)), "pct": m.group(5), "result": m.group(6)}); continue
        m = re.fullmatch(r"(\d{4}) (.+?) \(#(\d)\) def\. (.+?) \(#(\d)\)(\*?) in (\d) games(?: Chicago defeated Utah.*)?", l)
        if cur == "met" and m: met.append({"year": int(m.group(1)), "w": m.group(2), "wPlace": int(m.group(3)), "l": m.group(4), "lPlace": int(m.group(5)), "tied": bool(m.group(6)), "games": int(m.group(7))}); continue
        if l.startswith("*Teams tied"): continue
        (intro if cur == "best" else intro2).append(l)
    add("best", 137, "How the best regular-season teams have fared in the playoffs", best, intro=" ".join(intro))
    add("bestMet", 137, "NBA Finals matchups between teams with the best regular-season records", met, intro=" ".join(intro2))

    # p. 138: the most common series matchups, playoffs and Finals (the Finals list as the Finals Guide's p. 62)
    o, cur = {"po": [], "f": []}, None
    for l in cols(138, bottom=700)[0]:
        if l == "Team Team Series First Last": cur = "f" if cur == "po" else "po"; continue   # the Finals heading is set larger
        if l.startswith("*Includes series played") or l == "MOST COMMON SERIES MATCHUPS IN NBA FINALS": continue
        m = re.fullmatch(r"(.+?\*?) (.+?\*?) (\d+) (\d{4}) (\d{4})", l)
        if not m or not cur: stop(f"p. 138: {l!r}")
        a1, b1 = m.group(1), m.group(2)
        # the two team names: split at the second capitalised club (the first name runs to a nickname)
        mm = re.fullmatch(r"((?:[A-Z][\w.’]* )*?(?:Celtics|76ers|Knicks|Hawks|Lakers|Suns|Trail Blazers|Spurs|Warriors|Cavaliers|Pistons|Bulls|Rockets|Jazz|Heat|Nuggets|Bucks|Pacers|Mavericks|Thunder|Clippers|Kings|Nets|Wizards|Magic|Grizzlies|Raptors|Hornets|Pelicans|Timberwolves)\*?) (.+\*?)", a1 + " " + b1)
        if not mm: stop(f"p. 138: two teams? {l!r}")
        o[cur].append({"a": mm.group(1), "b": mm.group(2), "n": int(m.group(3)), "first": int(m.group(4)), "last": int(m.group(5))})
    add("matchupsPlayoffs", 138, "Most common series matchups in the NBA Playoffs", o["po"])
    add("matchups", 138, "Most common series matchups in the NBA Finals", o["f"])

    # p. 139: the best postseason records and win streaks
    o, k = read(139, cols(139, bottom=330)[0], [(r"Year Team Record Pct\.", "pct")],
                {"pct": (r"(\d{4}) (.+?) (\d+)-(\d+) (\.\d{3})", lambda m: {"year": int(m.group(1)), "team": m.group(2), "w": int(m.group(3)), "l": int(m.group(4)), "pct": m.group(5)})})
    add("bestPct", 139, "Highest playoff winning percentage in a season", o["pct"])
    for key, c in zip(("startStreak", "seasonStreak"), cols(139, (300,), top=330)):
        rows = []
        for l in c:
            if l in ("Year Team Wins", "MOST CONSECUTIVE VICTORIES TO BEGIN A POSTSEASON", "MOST CONSECUTIVE PLAYOFF VICTORIES IN A SEASON"): continue
            m = re.fullmatch(r"(\d{4}) (.+?) (\d+)", l)
            if m: rows.append({"year": int(m.group(1)), "team": m.group(2), "n": int(m.group(3))}); continue
            if re.fullmatch(r"The Warriors went 16-1|in the 2017 playoffs\.", l): continue
            stop(f"p. 139: {l!r}")
        add(key, 139, "Most consecutive victories to begin a postseason" if key == "startStreak" else "Most consecutive playoff victories in a season", rows)

    # p. 140: players' titles and Finals (as the Finals Guide's p. 63)
    rows = []
    for l in cols(140, bottom=455)[0]:
        if l == "Player Titles Teams/Years" or l.startswith("*Did not play"): continue
        m = re.fullmatch(r"(.+?\*?) (\d+) (.+)", l)
        if m and not re.match(r"[A-Z][a-z]+ [A-Z][a-z]+ [A-Z]?[a-z]*:", l): rows.append({"player": m.group(1), "titles": int(m.group(2)), "teams": m.group(3)}); continue
        if rows and ":" in l: rows[-1]["teams"] += "; " + l; continue
        stop(f"p. 140: {l!r}")
    add("playerTitles", 140, "Most NBA championships by player", rows, note="* Jim Loscutoff did not play in the NBA Playoffs (including Finals) in 1960 and the NBA Finals in 1964.")
    a, b = cols(140, (300,), top=455)
    add("playerFinals", 140, "Most NBA Finals series played",
        [{"player": m.group(1), "n": int(m.group(2))} for l in a for m in [re.fullmatch(r"(.+?) (\d+)", l)] if m and not l.startswith("MOST")])
    add("playerFinalsStreak", 140, "Most consecutive NBA Finals series played",
        [{"player": m.group(1), "team": m.group(2), "n": int(m.group(3)), "years": m.group(4)} for l in b
         for m in [re.fullmatch(r"(.+?) (Boston|Miami/Cleveland|L\.A\. Lakers|Chicago|Golden State) (\d+) (\d{4}-\d\d)", l)] if m])

    # p. 141: most seasons in the playoffs, and in a row
    o, k = read(141, cols(141, top=80, bottom=700)[0], [(r"Player Seasons First Last", ["all", "row"])],
                {"all": (rf"(.+?) (\d+) ({SEASON}) ({SEASON})", lambda m: {"player": m.group(1), "n": int(m.group(2)), "first": m.group(3), "last": m.group(4)}),
                 "row": (rf"(.+?) (\d+) ({SEASON}) ({SEASON})", lambda m: {"player": m.group(1), "n": int(m.group(2)), "first": m.group(3), "last": m.group(4)})},
                notes=[])
    add("playoffSeasons", 141, "Most seasons playing in the NBA Playoffs", o["all"])
    add("playoffSeasonsRow", 141, "Most consecutive seasons playing in the NBA Playoffs", o["row"])

    # p. 142: waits and the most games without (the waits and the Finals lists as the Finals Guide's p. 64)
    wait = rf"(.+?)([*^]?) (\d+) ({SEASON}) – ({SEASON}) \((?:won|played)(?: in)? (\d{{4}}) Finals\)"
    o, k = read(142, cols(142, top=80, bottom=430)[0], [(r"Player Seasons Years", ["t", "f"])],
                {k2: (wait, lambda m: {"player": m.group(1), "mark": m.group(2) or None, "seasons": int(m.group(3)), "from": m.group(4), "to": m.group(5), "finals": int(m.group(6))}) for k2 in ("t", "f")},
                notes=[r"[*^]Did not play .+"])
    add("waitTitle", 142, "Most NBA seasons played before winning a first championship", o["t"], notes=[n for n in k["t"] if n[0] in "*^"])
    add("waitFinals", 142, "Most NBA seasons played before playing in a first NBA Finals", o["f"], notes=[n for n in k["f"] if n[0] in "*^"])
    for top, bottom, keys in ((430, 620, ("noPlayoffs", "noPlayoffsActive")), (620, 780, ("noFinals", "noFinalsActive"))):
        for key, c in zip(keys, cols(142, (306,), top=top, bottom=bottom)):
            rows = []
            for l in c:
                if l.startswith("MOST ") or l.startswith("(ACTIVE)") or l.startswith("(ALL TIME)") or l == "Player Games": continue
                m = re.fullmatch(r"(.+?) (\d+)", l)
                if not m: stop(f"p. 142: {l!r}")
                rows.append({"player": m.group(1), "games": int(m.group(2))})
            add(key, 142, {"noPlayoffs": "Most regular-season games played, no playoff games (all time)",
                           "noPlayoffsActive": "Most regular-season games played, no playoff games (active)",
                           "noFinals": "Most playoff games played, no NBA Finals games (all time)",
                           "noFinalsActive": "Most playoff games played, no NBA Finals games (active)"}[key], rows)

    # p. 143: brothers, and fathers and sons (as the Finals Guide's p. 65)
    br = []
    lines = cols(143, bottom=430)[0]
    for b_ in bullets([l for l in lines if not re.fullmatch(r"Marc Gasol, 2019.*", l)]):
        m = re.fullmatch(r"([A-Z]+S): (.+)", b_)
        if not m: stop(f"p. 143: {b_!r}")
        br.append({"family": m.group(1).title(), "text": m.group(2).rstrip(".")})
    add("brothers", 143, "Brothers to win an NBA championship as players", br)
    fs = []
    rows = rows_of([w for w in PDF.pages[142].extract_words(extra_attrs=["size"], x_tolerance=1.5) if 430 <= w["top"] < 640 and 8.5 <= w["size"] <= 12.5])
    for r in rows:
        cells = {"father": [], "fatherTeam": [], "son": [], "sonTeam": []}
        for w in r:
            k3 = "father" if w["x0"] < 112 else "fatherTeam" if w["x0"] < 290 else "son" if w["x0"] < 395 else "sonTeam"
            cells[k3].append(w["text"])
        cells = {a: fix(" ".join(b)) for a, b in cells.items()}
        if cells["father"] == "Father": continue
        fs.append(cells)
    add("fathersSons", 143, "Fathers and sons to win an NBA championship as players", fs)

    # pp. 144-151: the best single-postseason averages and percentages, overall and by round
    STAT = {144: ("ppg", "POINTS PPG"), 145: ("rpg", "REBOUNDS RPG"), 146: ("apg", "ASSISTS APG"), 147: ("spg", "STEALS SPG"),
            148: ("bpg", "BLOCKS BPG"), 149: ("fgPct", "FGM FGA FG%"), 150: ("fg3Pct", "3PM 3PA 3P%"), 151: ("ftPct", "FTM FTA FT%")}
    MINIMUMS = []
    for page, (stat, head) in STAT.items():
        out, cur = {}, None
        for l in cols(page)[0]:
            m = re.fullmatch(r"(OVERALL|FIRST ROUND|CONFERENCE SEMIFINALS|CONFERENCE FINALS|NBA FINALS) SEASON GAMES (.+)", l)
            if m and m.group(2) != head: TABLES.setdefault("_heads", []).append(f"p. {page}: {l}")
            if m: cur = {"OVERALL": "all", "FIRST ROUND": "fr", "CONFERENCE SEMIFINALS": "cs", "CONFERENCE FINALS": "cf", "NBA FINALS": "f"}[m.group(1)]; out[cur] = []; continue
            if stat.endswith("Pct"):
                m = re.fullmatch(rf"(.+?), ([A-Z]{{2,3}}) ({SEASON}) (\d+) (\d+) (\d+) (\.\d{{3}}|1\.000)", l)
                if m and cur: out[cur].append({"player": m.group(1), "team": m.group(2), "season": m.group(3), "g": int(m.group(4)), "made": int(m.group(5)), "att": int(m.group(6)), "pct": m.group(7)}); continue
            else:
                m = re.fullmatch(rf"(.+?), ([A-Z]{{2,3}}) ({SEASON}) (\d+) (\d+) (\d+\.\d+)", l)
                if m and cur: out[cur].append({"player": m.group(1), "team": m.group(2), "season": m.group(3), "g": int(m.group(4)), "total": int(m.group(5)), "avg": m.group(6)}); continue
            if l == "1.000 - Held By Many" and cur: out[cur] = "1.000 - held by many"; continue
            if re.fullmatch(r"Minimums for .+|For a single .+|(?:FG|3P|FT)% for a single .+", l): MINIMUMS.append(l); continue
            stop(f"p. {page}: {l!r}")
        add(f"leadPo_{stat}", page, {"ppg": "Points per game", "rpg": "Rebounds per game", "apg": "Assists per game", "spg": "Steals per game",
                                   "bpg": "Blocks per game", "fgPct": "Field goal percentage", "fg3Pct": "Three-point percentage",
                                   "ftPct": "Free throw percentage"}[stat] + ": the best single postseasons, overall and by round", out)
    TABLES["leadMinimums"] = MINIMUMS
    TABLES["leadHeads"] = TABLES.pop("_heads", [])

    # p. 152: 40- and 50-point games (the Finals lists as the Finals Guide's p. 68)
    when = r"((?:January|February|March|April|May|June|July|Aug\.|Sept\.|Oct\.)\s?\d{1,2}, \d{4})"
    o, k = read(152, cols(152, (360,))[0], [(r"MOST 40-POINT GAMES IN NBA PLAYOFFS", "p40"), (r"MOST 50-POINT GAMES IN NBA PLAYOFFS", "p50"),
                                            (r"MOST 40-POINT GAMES IN NBA FINALS", "f40"), (r"MOST 50-POINT GAMES IN NBA FINALS", "f50")],
                {k4: (rf"(.+?) (\d+) {when}", lambda m: {"player": m.group(1), "n": int(m.group(2)), "last": m.group(3)}) for k4 in ("p40", "p50", "f40", "f50")},
                notes=[r"Player Games Last(?: games in the NBA Playoffs)?"])
    add("pts40Playoffs", 152, "Most 40-point games in the NBA Playoffs", o["p40"])
    add("pts50Playoffs", 152, "Most 50-point games in the NBA Playoffs", o["p50"])
    add("pts40", 152, "Most 40-point games in the NBA Finals", o["f40"])
    add("pts50", 152, "Most 50-point games in the NBA Finals", o["f50"])

    # p. 153: triple-doubles (the Finals lists as the Finals Guide's p. 68)
    a, b = cols(153, (360,))
    lines = [l for l in a]
    o, k = read(153, lines, [(r"MOST TRIPLE-DOUBLES IN PLAYOFF HISTORY", "po"), (r"MOST TRIPLE-DOUBLES IN A SINGLE POSTSEASON", "one"),
                             (r"MOST TRIPLE-DOUBLES IN NBA FINALS HISTORY", "f"), (r"MOST TRIPLE-DOUBLES IN A SINGLE NBA FINALS", "onef")],
                {"po": (rf"(.+?) (\d+) {when}", lambda m: {"player": m.group(1), "n": int(m.group(2)), "last": m.group(3)}),
                 "f": (rf"(.+?) (\d+) {when}", lambda m: {"player": m.group(1), "n": int(m.group(2)), "last": m.group(3)}),
                 "one": (r"(.+?) (\d+) (\d{4})", lambda m: {"player": m.group(1), "n": int(m.group(2)), "year": int(m.group(3))}),
                 "onef": (r"(.+?) (\d+) (\d{4})", lambda m: {"player": m.group(1), "n": int(m.group(2)), "year": int(m.group(3))})},
                notes=[r"Player (Triple-Doubles|Games) (Last|Year)"])
    add("tdPlayoffs", 153, "Most triple-doubles in playoff history", o["po"])
    add("tdOnePostseason", 153, "Most triple-doubles in a single postseason", o["one"])
    add("tripleDoubles", 153, "Most triple-doubles in NBA Finals history", o["f"])
    add("tripleDoublesOneFinals", 153, "Most triple-doubles in a single NBA Finals", o["onef"])

    # p. 154: teammates with 40 points in the same playoff game
    rows = []
    for l in cols(154, bottom=700)[0]:
        m = re.fullmatch(rf"– (.+?), {date}: (.+?) (\d+), (.+?) (\d+) –", l)
        if m: rows.append({"round": m.group(1), "date": m.group(2), "team": m.group(3), "score": int(m.group(4)), "opp": m.group(5), "oppScore": int(m.group(6)), "players": []}); continue
        m = re.fullmatch(r"(.+?), (.+?): (\d+) points", l)
        if m and rows: rows[-1]["players"].append({"player": m.group(1), "pts": int(m.group(3))}); continue
        if l.startswith("Jerry West (left)") or l.startswith("playoff game. They"): continue
        stop(f"p. 154: {l!r}")
    add("teammates40", 154, "Teammates scoring 40 or more points in the same playoff game", rows)

    # pp. 155-158: coaches and MVPs (as the Finals Guide's pp. 69-72)
    rows = []
    for l in cols(155, bottom=470)[0]:
        if l == "Head Coach Titles Teams/Years": continue
        m = re.fullmatch(r"(.+?) (\d+) (.+)", l)
        if m and ":" in m.group(3) and not re.fullmatch(r"[A-Z][a-z]+ [A-Z][a-z]+ Lakers: .+|Miami Heat: .+|Los Angeles Lakers: .+", l):
            rows.append({"coach": m.group(1), "titles": int(m.group(2)), "teams": m.group(3)}); continue
        if rows and ":" in l: rows[-1]["teams"] += "; " + l; continue
        stop(f"p. 155: {l!r}")
    add("coachTitles", 155, "Most NBA championships by head coach", rows)
    a, b = cols(155, (290,), top=470)
    add("coachFinals", 155, "Most NBA Finals series coached",
        [{"coach": m.group(1), "n": int(m.group(2))} for l in a for m in [re.fullmatch(r"(.+?) (\d+)", l)] if m])
    add("coachFinalsStreak", 155, "Most consecutive NBA Finals series coached",
        [{"coach": m.group(1), "team": m.group(2), "n": int(m.group(3)), "years": m.group(4)} for l in b
         for m in [re.fullmatch(r"(.+?) (Boston|Golden State|L\.A\. Lakers|Miami) (\d+) (\d{4}-\d\d)", l)] if m])
    o, k = read(156, cols(156)[0], [(r"SEASONS AS NBA HEAD COACH BEFORE WINNING FIRST CHAMPIONSHIP", "w"),
                                    (r"HEAD COACHES IN NBA FINALS AGAINST TEAMS FOR WHICH THEY PLAYED", "vs"),
                                    (r"HEAD COACHES IN NBA FINALS AGAINST TEAMS (?:FOR )?WHICH THEY (?:HAD )?COACHED", "vsc")],
                {"w": (r"(.+?) (\d{4}) (.+?) (\d+)", lambda m: {"coach": m.group(1), "first": int(m.group(2)), "team": m.group(3), "seasons": int(m.group(4))}),
                 **{k5: (r"(\d{4}) (.+?) \((.+?)\) (.+?) (Won|Lost) (\d-\d)", lambda m: {"year": int(m.group(1)), "coach": m.group(2), "team": m.group(3), "opp": m.group(4), "result": m.group(5), "series": m.group(6)}) for k5 in ("vs", "vsc")}},
                notes=[r"HEAD COACHES IN NBA FINALS", r"Head Coach First Title Team Seasons", r"Year Coach \(Team\) Opponent Result", r"Year Coach, Team Opponent Result"])
    add("coachWait", 156, "Seasons as NBA head coach before winning a first championship", o["w"])
    add("coachVsPlayedFor", 156, "Head coaches in the NBA Finals against teams for which they played", o["vs"])
    add("coachVsCoached", 156, "Head coaches in the NBA Finals against teams they had coached", o["vsc"])
    rows = []
    for l in cols(157, bottom=690)[0]:
        if l == "NBA Champion Player Head Coach": continue
        m = re.fullmatch(r"([A-Z][A-Za-z.]+ [A-Z][A-Za-z]+) (.+?\(\d{4}[^)]*\),?) (.+)", l)
        if m: rows.append({"name": m.group(1), "player": m.group(2), "coach": m.group(3)}); continue
        if rows:
            f = "coach" if rows[-1]["coach"].endswith(",") else "player" if rows[-1]["player"].endswith(",") else None
            if not f: stop(f"p. 157: a second line with no first: {l!r}")
            rows[-1][f] = rows[-1][f].rstrip(",") + "; " + l.rstrip(","); continue
        stop(f"p. 157: {l!r}")
    for r in rows: r["player"], r["coach"] = r["player"].rstrip(","), r["coach"].rstrip(",")
    add("playerAndCoach", 157, "NBA champions as both player and head coach", rows)
    o, k = read(158, cols(158, bottom=570)[0], [(r"Season Player Team Finals Result", "m")],
                {"m": (rf"({SEASON}) (.+?) ((?:Oklahoma City|Golden State|Miami|Los Angeles|San Antonio|Philadelphia|Chicago|Utah|Houston|Phoenix|Boston|Milwaukee|New York) [A-Z0-9][A-Za-z0-9 ]+?) ((?:Defeated|Lost to) .+)",
                       lambda m: {"season": m.group(1), "player": m.group(2), "team": m.group(3), "result": m.group(4)})},
                notes=[r"The NBA Most Valuable Player Award .+", r"MVP has reached the NBA Finals .+"])
    add("mvpInFinals", 158, "Regular-season MVPs in the NBA Finals in the same season", o["m"], intro=" ".join(k.get(None, [])))
    a, b = cols(158, (360,), top=580)
    add("mvpBoth", 158, "Regular-season and NBA Finals MVP in the same season",
        [{"season": m.group(1), "player": m.group(2), "team": m.group(3)} for l in a
         for m in [re.fullmatch(rf"({SEASON}) (.+?) ((?:Oklahoma City|Miami|San Antonio|Los Angeles|Chicago|Houston|Boston|Milwaukee|New York|Philadelphia) .+)", l)] if m])
    add("finalsMvps", 158, "Most NBA Finals MVP awards",
        [{"player": m.group(1), "n": int(m.group(2)), "years": m.group(3)} for l in b for m in [re.fullmatch(r"(.+?) (\d) (\d{4}.*)", l)] if m])

    # pp. 159-168: NBA Finals recaps (prose); only each year's result and Finals MVP are kept
    rows = []
    for page in range(159, 169):
        lines = cols(page)[0]
        for i, l in enumerate(lines):
            if re.fullmatch(r"\d{4}", l) and i + 1 < len(lines):
                m = re.fullmatch(r"(.+?) (?:defeat|defeated|def\.) (.+?) (\d)-(\d)", lines[i + 1])
                if not m: stop(f"p. {page}: after {l}: {lines[i + 1]!r}")
                rows.append({"year": int(l), "w": m.group(1), "l": m.group(2), "ws": int(m.group(3)), "ls": int(m.group(4)), "page": page})
            m = re.match(r"Finals MVP: (.+?) –", l)
            if m and rows and "mvp" not in rows[-1]: rows[-1]["mvp"] = m.group(1)
    add("recaps", 159, "NBA Finals recaps by year (result and Finals MVP only)", rows)

    json.dump({"source": "NBA 2026 Playoff Guide (dated 4/20/26), pp. 107-168, read by tools/postseason/parse-playoffs-facts.py",
               "tables": TABLES}, sys.stdout, ensure_ascii=False, indent=0)


if __name__ == "__main__":
    main(sys.argv[1])
