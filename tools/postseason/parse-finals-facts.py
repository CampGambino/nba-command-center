#!/usr/bin/env python3
"""
The NBA's 2026 Finals Guide, "Facts & figures" (pp. 51-72), read by where the words sit (0.302.0).

  python3 tools/postseason/parse-finals-facts.py <2026-NBA-Finals-Guide.pdf> > src/data/nba-finals-facts-guide-2026.json

Every table on those pages, as printed: 52 tables (titles and Finals by franchise and their streaks, how champions and
runners-up fared the next season, the lowest seeds to reach a conference final or the Finals, the conference finals and
Finals since 1984 and their counts by seed, series scenarios, comebacks, the longest games, Game 7s, the best regular
seasons, the most common matchups, players' titles, Finals and waits, brothers, fathers and sons, single-Finals leaders,
40- and 50-point games, triple-doubles, coaches, MVPs). Page 50 is prose ("Did you know?") and is not read.

The guide is dated 6/2/26: the 2026 conference finals are in it, the 2026 Finals are not ("TBD"). Some tables say they
run through 2025 (series scenarios, the seed counts).

Each table is a region of a page (top and bottom, left and right) and its columns' left edges; a word belongs to the
column whose left edge is nearest at or before it. A row whose first column is empty continues the row above (a coach's
second team). Only words of body size (8.5 to 12.5 points) are read: captions under photos and the running headers are
left out. A row that doesn't fit its table's form stops the run: nothing is dropped quietly.
"""
import json, re, sys
import pdfplumber

FOOT = 777


def stop(msg):
    sys.exit(f"parse-finals-facts: {msg}")


def fix(s):
    s = re.sub(r"(?<=\b[A-Z]) \.(?=[A-Z])", ".", s)      # "L .A." -> "L.A."
    s = re.sub(r"(?<=[A-Za-z0-9]) \.", ".", s)           # "vs ." -> "vs.", "41 .0" -> "41.0"
    s = re.sub(r"\(\s+\.", "(.", s)                      # "( .890)" -> "(.890)"
    s = re.sub(r"\s+,", ",", s)
    s = re.sub(r"\s+\)", ")", s)
    return re.sub(r"\s+", " ", s).strip()


def words(pg, top0, top1, x0=0, x1=10000):
    return [w for w in pg.extract_words(extra_attrs=["size"], x_tolerance=1.5)
            if x0 <= w["x0"] < x1 and top0 <= w["top"] < top1 and 8.5 <= w["size"] <= 12.5]


def rows_of(ws):
    ws = sorted(ws, key=lambda w: (w["top"], w["x0"]))
    rows = []
    for w in ws:
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 2.5: rows[-1].append(w)
        else: rows.append([w])
    return [sorted(r, key=lambda w: w["x0"]) for r in rows]


def table(pdf, page, top0, top1, cols, x0=0, x1=10000, skip=1, cont=True):
    """cols: [(name, left edge)]; the first `skip` rows are the header. -> [{name: text}]"""
    pg = pdf.pages[page - 1]
    out = []
    for r in rows_of(words(pg, top0, top1, x0, x1))[skip:]:
        cells = {}
        for w in r:
            name = None
            for n, x in cols:
                if w["x0"] >= x - 3: name = n
            if name is None: stop(f"p. {page}: a word left of every column: {w['text']!r}")
            cells[name] = (cells.get(name, "") + " " + w["text"]).strip()
        cells = {k: fix(v) for k, v in cells.items()}
        if cols[0][0] not in cells and cont:
            if not out: stop(f"p. {page}: a row without its first column: {cells}")
            for k, v in cells.items(): out[-1][k] = (out[-1].get(k, "") + "; " + v).strip("; ")
            continue
        out.append(cells)
    return out


def num(s, where):
    s = str(s).replace(",", "")
    if not re.fullmatch(r"-?\d*\.?\d+", s): stop(f"{where}: not a number: {s!r}")
    return float(s) if "." in s else int(s)


def need(rows, keys, where):
    for r in rows:
        for k in keys:
            if not r.get(k): stop(f"{where}: {k} missing in {r}")
    return rows


SEASON = r"\d{4}-\d{2}"


def seasons(s, where):
    m = re.fullmatch(rf"({SEASON}) ?– ?({SEASON})", s)
    if not m: stop(f"{where}: not a span of seasons: {s!r}")
    return [m.group(1), m.group(2)]


def main(path):
    pdf = pdfplumber.open(path)
    T = {}

    def add(key, page, title, rows, **more):
        T[key] = {"page": page, "title": title, "rows": rows, **more}

    # ---- p. 51: titles by franchise; the longest runs of titles ----
    rows, group = [], None
    for r in table(pdf, 51, 95, 495, [("team", 85), ("n", 230), ("last", 290), ("coach", 370)]):
        if re.fullmatch(r"\((Active|Inactive) Franchises\)", r["team"]): group = r["team"][1:-1].split()[0].lower(); continue
        need([r], ["n", "last", "coach"], "p. 51 titles")
        rows.append({"team": r["team"], "titles": num(r["n"], "p. 51"), "last": r["last"], "coach": r["coach"], "active": group == "active"})
    add("titles", 51, "NBA championships by franchise", rows, note="Teams listed may have played in different cities or had different names when they won championships.")
    rows = []
    for r in table(pdf, 51, 550, 770, [("team", 100), ("streak", 260), ("seasons", 340)]):
        m = re.fullmatch(r"(\d+) Years", r.get("streak", ""))
        if not m: stop(f"p. 51 streaks: {r}")
        rows.append({"team": r["team"], "n": int(m.group(1)), "seasons": seasons(r["seasons"], "p. 51")})
    add("titleStreaks", 51, "Most consecutive NBA championships", rows)

    # ---- p. 52: Finals by franchise; the longest runs of Finals ----
    rows, group = [], None
    for r in table(pdf, 52, 95, 600, [("team", 85), ("n", 230), ("last", 290), ("coach", 370)]):
        if re.fullmatch(r"\((Active|Inactive) Franchises\)", r["team"]): group = r["team"][1:-1].split()[0].lower(); continue
        need([r], ["n", "last", "coach"], "p. 52 Finals")
        rows.append({"team": r["team"], "finals": num(r["n"], "p. 52"), "last": r["last"], "coach": r["coach"], "active": group == "active"})
    add("finals", 52, "NBA Finals appearances by franchise", rows, note="Teams listed may have played in different cities or had different names when they reached the NBA Finals.")
    rows = []
    for r in table(pdf, 52, 650, 770, [("team", 120), ("streak", 260), ("seasons", 340)]):
        m = re.fullmatch(r"(\d+) Years", r.get("streak", ""))
        if not m: stop(f"p. 52 streaks: {r}")
        rows.append({"team": r["team"], "n": int(m.group(1)), "seasons": seasons(re.sub(r"\s*–\s*", " – ", r["seasons"]), "p. 52")})
    add("finalsStreaks", 52, "Most consecutive NBA Finals appearances", rows)

    # ---- pp. 53-54: the next season of each champion and each runner-up (two columns a page) ----
    for page, key, title, who in [(53, "championsNext", "How NBA champions have fared the following season", "champion"),
                                  (54, "runnersUpNext", "How the losing team in the NBA Finals has fared the following season", "runnerUp")]:
        split = 330 if page == 53 else 320
        rows = []
        for x0, x1, nx in [(0, split, 150), (split, 10000, 470 if page == 53 else 470)]:
            for r in table(pdf, page, 128, 775, [("season", x0 + 5), ("next", nx)], x0=x0, x1=x1):
                m = re.fullmatch(rf"({SEASON}): (.+)", r["season"])
                if not m or not r.get("next"): stop(f"p. {page}: {r}")
                rows.append({"season": m.group(1), who: m.group(2), "next": r["next"]})
        rows.sort(key=lambda r: r["season"], reverse=True)
        intro = fix(" ".join(w["text"] for w in words(pdf.pages[page - 1], 95, 125)))
        add(key, page, title, rows, intro=intro)

    # ---- p. 55: the lowest seeds to reach the Finals and the conference finals since 1984 ----
    rows, stage = [], None
    for r in table(pdf, 55, 95, 700, [("stage", 85), ("seed", 195), ("team", 230), ("season", 375), ("result", 480)], cont=False):
        if r.get("stage"): stage = {"NBA FINALS:": "Finals", "EAST FINALS:": "East", "WEST FINALS:": "West"}.get(r["stage"]) or stop(f"p. 55 stage {r}")
        m = re.fullmatch(r"No\. (\d)", r.get("seed", ""))
        if not m or r.get("result") not in ("Won", "Lost"): stop(f"p. 55: {r}")
        rows.append({"stage": stage, "seed": int(m.group(1)), "team": r["team"], "season": r["season"], "result": r["result"]})
    add("lowSeeds", 55, "Lowest playoff seeds in the NBA and conference finals since 1984", rows)

    # ---- p. 56: the conference finals and the Finals since 1984, with seeds ----
    def series(s, where):
        m = re.fullmatch(r"(.+?) \((\d)\) def\. (.+?) \((\d)\)", s)
        if not m: stop(f"{where}: {s!r}")
        return {"w": m.group(1), "ws": int(m.group(2)), "l": m.group(3), "ls": int(m.group(4))}
    rows = []
    for r in table(pdf, 56, 95, 775, [("year", 5), ("east", 40), ("west", 220), ("finals", 436)]):
        y = num(r["year"], "p. 56")
        f = r["finals"]
        tbd = re.fullmatch(r"TBD: (.+?) \((\d)\) vs\. (.+?) \((\d)\)", f)
        rows.append({"year": y, "east": series(r["east"], f"p. 56 {y}"), "west": series(r["west"], f"p. 56 {y}"),
                     "finals": {"tbd": [tbd.group(1), int(tbd.group(2)), tbd.group(3), int(tbd.group(4))]} if tbd else series(f, f"p. 56 {y}")})
    add("since1984", 56, "Conference finals and NBA Finals results since 1984", rows)

    # ---- p. 57: by seed since 1984 ----
    cf = table(pdf, 57, 150, 300, [("seed", 80), ("n", 150), ("m", 385), ("mn", 460)], cont=False)
    add("cfSeeds", 57, "Conference finals appearances by seed since 1984", [{"seed": num(r["seed"], "p. 57"), "n": num(r["n"], "p. 57")} for r in cf if r.get("seed")])
    add("cfMatchups", 57, "Conference finals matchups by seed since 1984", [{"m": r["m"], "n": num(r["mn"], "p. 57")} for r in cf])
    fs = table(pdf, 57, 415, 580, [("seed", 42), ("n", 78), ("champ", 150), ("ru", 222), ("m", 385), ("mn", 460)], cont=False)
    add("finalsSeeds", 57, "NBA Finals appearances by seed since 1984", [{"seed": num(r["seed"], "p. 57"), "n": num(r["n"], "p. 57"), "champions": num(r["champ"], "p. 57"), "runnersUp": num(r["ru"], "p. 57")} for r in fs if r.get("seed")])
    add("finalsMatchups", 57, "NBA Finals matchups by seed since 1984", [{"m": r["m"], "n": num(r["mn"], "p. 57")} for r in fs])

    # ---- p. 58: series scenarios (through 2025) ----
    rows = []
    for l in rows_of(words(pdf.pages[57], 115, 400)):
        t = fix(" ".join(w["text"] for w in l))
        t = re.sub(r"\s+\.$", ".", t)
        m = re.fullmatch(r"• (.+?) (?:go on to win the series|win Game 7 of the NBA Finals) ([\d.]+)% of the time \((\d+)-(\d+)\)\.?", t)
        if not m: stop(f"p. 58: {t!r}")
        rows.append({"what": m.group(1), "pct": float(m.group(2)), "w": int(m.group(3)), "l": int(m.group(4)), "text": t[2:]})
    add("scenarios", 58, "NBA Finals series scenarios", rows, through=2025)

    # ---- p. 59: comebacks since 1998; the longest games ----
    rows = []
    for r in table(pdf, 59, 134, 330, [("deficit", 105), ("team", 150), ("opp", 230), ("date", 300), ("game", 430)]):
        rows.append({"deficit": num(r["deficit"], "p. 59"), "team": r["team"], "opp": r["opp"], "date": r["date"], "game": num(r["game"], "p. 59")})
    add("comebacks", 59, "Largest comebacks in an NBA Finals game (since 1998)", rows)
    rows = []
    for r in table(pdf, 59, 376, 490, [("date", 125), ("result", 233), ("ots", 450)]):
        rows.append({"date": r["date"], "result": r["result"], "ots": num(r["ots"], "p. 59")})
    add("longest", 59, "Longest NBA Finals games", rows, note="Home team in capitals.")

    # ---- p. 60: Game 7s ----
    rows = []
    for r in table(pdf, 60, 140, 490, [("year", 130), ("result", 170)]):
        rows.append({"year": num(r["year"], "p. 60"), "result": r["result"]})
    intro = fix(" ".join(w["text"] for w in words(pdf.pages[59], 95, 105)))
    add("game7s", 60, "Game 7s in the NBA Finals", rows, intro=intro, note="Home team in capitals.")

    # ---- p. 61: the best regular seasons; Finals between the two best records ----
    rows = []
    for r in table(pdf, 61, 136, 410, [("team", 55), ("season", 200), ("record", 305), ("result", 415)]):
        m = re.fullmatch(r"(\d+)-(\d+) \((\.\d{3})\)", r["record"])
        if not m: stop(f"p. 61: {r}")
        rows.append({"team": r["team"], "season": r["season"], "w": int(m.group(1)), "l": int(m.group(2)), "pct": m.group(3), "result": r["result"]})
    add("best", 61, "How the best regular-season teams have fared in the playoffs", rows, intro=fix(" ".join(w["text"] for w in words(pdf.pages[60], 95, 120))))
    rows = []
    for l in rows_of(words(pdf.pages[60], 512, 760, 0, 455)):
        t = fix(" ".join(w["text"] for w in l))
        m = re.fullmatch(r"(\d{4}) (.+?) \(#(\d)\)(\*?) def\. (.+?) \(#(\d)\)(\*?) in (\d) games", t)
        if not m: stop(f"p. 61 matchups: {t!r}")
        rows.append({"year": int(m.group(1)), "w": m.group(2), "wPlace": int(m.group(3)), "l": m.group(5), "lPlace": int(m.group(6)), "tied": bool(m.group(4) or m.group(7)), "games": int(m.group(8))})
    add("bestMet", 61, "NBA Finals matchups between teams with the best regular-season records", rows, intro=fix(" ".join(w["text"] for w in words(pdf.pages[60], 460, 490))), note="* Teams tied for the NBA's best record.")

    # ---- p. 62: the most common Finals matchups ----
    rows = []
    for r in table(pdf, 62, 92, 225, [("a", 70), ("b", 210), ("n", 355), ("first", 428), ("last", 500)]):
        rows.append({"a": r["a"], "b": r["b"], "n": num(r["n"], "p. 62"), "first": num(r["first"], "p. 62"), "last": num(r["last"], "p. 62")})
    add("matchups", 62, "Most common series matchups in the NBA Finals", rows, note="* Includes series played when the franchise had a different name and home city.")

    # ---- p. 63: players' titles; Finals played; Finals in a row ----
    rows = []
    for r in table(pdf, 63, 95, 420, [("player", 80), ("n", 225), ("teams", 298)]):
        rows.append({"player": r["player"], "titles": num(r["n"], "p. 63"), "teams": r["teams"]})
    add("playerTitles", 63, "Most NBA championships by player", rows, note="* Jim Loscutoff did not play in the NBA Playoffs (including Finals) in 1960 and the NBA Finals in 1964.")
    left = table(pdf, 63, 498, 712, [("player", 40), ("n", 180)], x1=300)
    add("playerFinals", 63, "Most NBA Finals series played", [{"player": r["player"], "n": num(r["n"], "p. 63")} for r in left])
    right = table(pdf, 63, 498, 712, [("player", 310), ("team", 395), ("n", 480), ("years", 525)], x0=300)
    add("playerFinalsStreak", 63, "Most consecutive NBA Finals series played", [{"player": r["player"], "team": r["team"], "n": num(r["n"], "p. 63"), "years": r["years"]} for r in right])

    # ---- p. 64: waits for a first title or a first Finals; playoff games without either ----
    def waits(page, top0, top1, word):
        rows = []
        for r in table(pdf, page, top0, top1, [("player", 90), ("n", 235), ("years", 343)]):
            if r["player"].startswith(("*", "^")): continue
            m = re.fullmatch(rf"({SEASON}) – ({SEASON}) \({word} (?:in )?(\d{{4}}) Finals\)", r["years"])
            if not m: stop(f"p. {page} waits: {r}")
            rows.append({"player": r["player"].rstrip("*^"), "mark": r["player"][-1] if r["player"][-1] in "*^" else None, "seasons": num(r["n"], "p. 64"), "from": m.group(1), "to": m.group(2), "finals": int(m.group(3))})
        return rows
    add("waitTitle", 64, "Most NBA seasons played before winning a first championship", waits(64, 85, 230, "won"),
        notes=["* Did not play in the 1988-89 season; played games in 18 seasons before winning a championship.", "^ Did not play in the 2011-12 season; played games in 15 seasons before winning a championship."])
    add("waitFinals", 64, "Most NBA seasons played before playing in a first NBA Finals", waits(64, 467, 575, "played"),
        notes=["* Did not play in the 1988-89 season; played games in 18 seasons before playing in the NBA Finals."])
    for key, title, top0, top1, x0, x1, cols in [
        ("noTitle", "Most playoff games played, no NBA championship (all time)", 296, 430, 0, 300, [("player", 65), ("n", 175)]),
        ("noTitleActive", "Most playoff games played, no NBA championship (active)", 294, 430, 300, 10000, [("player", 385), ("n", 495)]),
        ("noFinals", "Most playoff games played, no NBA Finals games (all time)", 630, 776, 0, 300, [("player", 70), ("n", 175)]),
        ("noFinalsActive", "Most playoff games played, no NBA Finals games (active)", 630, 776, 300, 10000, [("player", 390), ("n", 490)])]:
        rows = table(pdf, 64, top0, top1, cols, x0=x0, x1=x1)
        add(key, 64, title, [{"player": r["player"], "games": num(r["n"], f"p. 64 {key}")} for r in rows])

    # ---- p. 65: brothers; fathers and sons ----
    rows = []
    for l in rows_of(words(pdf.pages[64], 95, 150)):
        t = fix(" ".join(w["text"] for w in l))
        if t.startswith("•"): rows.append(t[1:].strip())
        elif rows: rows[-1] += " " + t
    out = []
    for t in rows:
        m = re.fullmatch(r"([A-Z]+): (.+?)\s*\.?", t)
        if not m: stop(f"p. 65 brothers: {t!r}")
        out.append({"family": m.group(1).title(), "text": m.group(2).rstrip(" .")})
    add("brothers", 65, "Brothers to win an NBA championship as players", out)
    rows = table(pdf, 65, 436, 530, [("father", 5), ("fteam", 115), ("son", 295), ("steam", 400)])
    add("fathersSons", 65, "Fathers and sons to win an NBA championship as players", [{"father": r["father"], "fatherTeam": r["fteam"], "son": r["son"], "sonTeam": r["steam"]} for r in rows])

    # ---- pp. 66-67: leaders in a single Finals ----
    LEADS = [(66, 112, 245, "ppg", "Points per game", ["pts", "ppg"]), (66, 278, 410, "rpg", "Rebounds per game", ["reb", "rpg"]),
             (66, 444, 580, "apg", "Assists per game", ["ast", "apg"]), (66, 612, 760, "spg", "Steals per game", ["stl", "spg"]),
             (67, 112, 245, "bpg", "Blocks per game", ["blk", "bpg"]), (67, 278, 410, "fgPct", "Field-goal percentage", ["fgm", "fga", "pct"]),
             (67, 444, 580, "fg3Pct", "Three-point percentage", ["fg3m", "fg3a", "pct"]), (67, 612, 760, "ftPct", "Free-throw percentage", ["fta", "ftm", "pct"])]
    for page, top0, top1, key, title, stats in LEADS:
        pg = pdf.pages[page - 1]
        rows = []
        for l in rows_of(words(pg, top0, top1))[1:]:
            t = fix(" ".join(w["text"] for w in l))
            m = re.fullmatch(r"(.+?), ([A-Z]{3}) (" + SEASON + r") (\d+) " + " ".join([r"(\d+)"] * (len(stats) - 1)) + r" (\d*\.\d+)", t)
            if not m: stop(f"p. {page} {key}: {t!r}")
            g = m.groups()
            row = {"player": g[0], "team": g[1], "season": g[2], "games": int(g[3])}
            for i, s in enumerate(stats): row[s] = g[4 + i] if s in ("pct", "ppg", "rpg", "apg", "spg", "bpg") else int(g[4 + i])
            rows.append(row)
        add("lead_" + key, page, "NBA Finals leaders in a single season: " + title.lower(), rows)
    mins = fix(" ".join(w["text"] for w in pdf.pages[66].extract_words() if 763 < w["top"] < 777))
    m = re.fullmatch(r"Minimums for PPG, RPG, APG, SPG and BPG Minimums for FG%, 3P% and FT% (\d+) games played FG% ?: (\d+) FGM \| 3P% ?: (\d+) 3PM \| FT% ?: (\d+) FTM", mins)
    if not m: stop(f"p. 67 minimums: {mins!r}")
    leadMins = {"games": int(m.group(1)), "fgm": int(m.group(2)), "fg3m": int(m.group(3)), "ftm": int(m.group(4)), "printed": mins}

    # ---- p. 68: 40- and 50-point games; triple-doubles ----
    for key, title, top0, top1, x1, cols in [("pts40", "Most 40-point games in the NBA Finals", 110, 250, 400, [("player", 15), ("n", 120), ("last", 195)]),
                                            ("pts50", "Most 50-point games in the NBA Finals", 278, 392, 400, [("player", 15), ("n", 120), ("last", 195)]),
                                            ("tripleDoubles", "Most triple-doubles in NBA Finals history", 430, 585, 400, [("player", 5), ("n", 112), ("last", 195)]),
                                            ("tripleDoublesOneFinals", "Most triple-doubles in a single NBA Finals", 608, 776, 400, [("player", 5), ("n", 112), ("last", 195)])]:
        rows = table(pdf, 68, top0, top1, cols, x1=x1)
        add(key, 68, title, [{"player": r["player"], "n": num(r["n"], f"p. 68 {key}"), ("year" if key == "tripleDoublesOneFinals" else "last"): (num(r["last"], "p. 68") if key == "tripleDoublesOneFinals" else r["last"])} for r in rows])

    # ---- p. 69: coaches' titles; Finals coached; Finals in a row ----
    rows = []
    for r in table(pdf, 69, 95, 430, [("coach", 55), ("n", 200), ("teams", 308)]):
        rows.append({"coach": r["coach"], "titles": num(r["n"], "p. 69"), "teams": r["teams"]})
    add("coachTitles", 69, "Most NBA championships by head coach", rows)
    add("coachFinals", 69, "Most NBA Finals series coached", [{"coach": r["coach"], "n": num(r["n"], "p. 69")} for r in table(pdf, 69, 498, 640, [("coach", 40), ("n", 180)], x1=285)])
    add("coachFinalsStreak", 69, "Most consecutive NBA Finals series coached",
        [{"coach": r["coach"], "team": r["team"], "n": num(r["n"], "p. 69"), "years": r["years"]} for r in table(pdf, 69, 498, 640, [("coach", 290), ("team", 375), ("n", 460), ("years", 505)], x0=285)])

    # ---- p. 70: coaches' waits; coaching against a former team ----
    add("coachWait", 70, "Seasons as NBA head coach before winning a first championship",
        [{"coach": r["coach"], "first": num(r["first"], "p. 70"), "team": r["team"], "seasons": num(r["n"], "p. 70")} for r in table(pdf, 70, 112, 475, [("coach", 120), ("first", 230), ("team", 300), ("n", 445)])])
    for key, title, top0, top1 in [("coachVsPlayedFor", "Head coaches in the NBA Finals against teams for which they played", 497, 612),
                                   ("coachVsCoached", "Head coaches in the NBA Finals against teams for which they coached", 638, 750)]:
        rows = []
        for l in rows_of(words(pdf.pages[69], top0, top1))[1:]:
            t = fix(" ".join(w["text"] for w in l))
            m = re.fullmatch(r"(\d{4}) (.+?) \((.+?)\) (.+?) (Won|Lost) (4-\d)", t)
            if not m: stop(f"p. 70 {key}: {t!r}")
            rows.append({"year": int(m.group(1)), "coach": m.group(2), "team": m.group(3), "opp": m.group(4), "result": m.group(5), "series": m.group(6)})
        add(key, 70, title, rows)
    T["coachVsCoached"]["note"] = fix(" ".join(w["text"] for w in pdf.pages[69].extract_words() if 750 < w["top"] < 760))

    # ---- p. 71: champions as a player and as a head coach ----
    add("playerAndCoach", 71, "NBA champions as both player and head coach",
        [{"name": r["name"], "player": r["player"], "coach": r["coach"]} for r in table(pdf, 71, 95, 460, [("name", 15), ("player", 158), ("coach", 375)])])

    # ---- p. 72: MVPs ----
    pg = pdf.pages[71]
    add("mvpInFinals", 72, "Regular-season MVPs in the NBA Finals in the same season",
        [{"season": r["season"], "player": r["player"], "team": r["team"], "result": r["result"]} for r in table(pdf, 72, 130, 520, [("season", 80), ("player", 152), ("team", 260), ("result", 404)])],
        intro=fix(" ".join(w["text"] for w in words(pg, 95, 120))))
    add("mvpBoth", 72, "Regular-season and NBA Finals MVP in the same season",
        [{"season": r["season"], "player": r["mvp"], "team": r["team"]} for r in table(pdf, 72, 575, 760, [("season", 15), ("mvp", 70), ("team", 200)], x1=340)])
    add("finalsMvps", 72, "Most NBA Finals MVP awards",
        [{"player": r["player"], "n": num(r["n"], "p. 72"), "years": r["years"]} for r in table(pdf, 72, 575, 760, [("player", 345), ("n", 460), ("years", 490)], x0=340)],
        note=fix(" ".join(w["text"] for w in pg.extract_words() if 765 < w["top"] < 776)))

    for k in ("playerAndCoach",):
        for r in T[k]["rows"]:
            for f in ("player", "coach"): r[f] = r[f].replace(",; ", "; ")
    out = {"source": "NBA 2026 Finals Guide (dated 6/2/26), pp. 51-72, as printed", "pages": [51, 72], "leadMinimums": leadMins, "tables": T}
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    if len(sys.argv) != 2: stop("usage: parse-finals-facts.py <Finals Guide PDF>")
    main(sys.argv[1])
