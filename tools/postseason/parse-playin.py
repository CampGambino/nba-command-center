#!/usr/bin/env python3
"""Read the NBA's 2026 Play-In Tournament Information Guide (23 pages, through the 2025 Play-In) into tables (0.277.0).

    python3 tools/postseason/parse-playin.py <2026-Play-In-Tournament-Information-Guide.pdf> [out.json]

Read by word position (pdfplumber), page by page:
  p. 4      year-by-year results, by conference          p. 9       trends (records by seed, by game type)
  p. 5      final standings against playoff seeds        p. 10      team single-game highs (16 tiles)
  p. 6      seed outcomes; the play-in teams' playoffs   pp. 11-13  player single-game highs
  p. 7      appearances by team                          pp. 14-16  career leaders
  p. 8      won-lost records (overall, home, road)       pp. 17-23  player and team records (the record book)

A line the reader does not understand stops the run. This tool only reads: what the tables should add up to, and
whether ESPN's box scores agree, is tools/postseason/build-playin.mjs's job, which also lists the guide's slips.
"""
import sys, re, json, collections
import pdfplumber

pdf_path = sys.argv[1]
out_path = sys.argv[2] if len(sys.argv) > 2 else None
MONTHS = {"jan": 1, "feb": 2, "mar": 3, "march": 3, "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12}
DATE = r"[A-Z][a-z]{2,8}\.?,? \d{1,2}, \d{4}"
notes = []   # oddities of the print met while reading (a comma for a full stop, a stray mark)


def iso(s, where):
    m = re.match(r"^([A-Za-z]+)\.?,? (\d{1,2}), (\d{4})$", s.strip())
    if not m or m.group(1).lower() not in MONTHS: raise SystemExit(f"{where}: not a date: {s!r}")
    if "," in s.split(" ")[0]: notes.append({"page": where, "printed": s, "why": "a comma after the month"})
    return f"{int(m.group(3)):04d}-{MONTHS[m.group(1).lower()]:02d}-{int(m.group(2)):02d}"


def page_lines(page, x0=None, x1=None, gap=7.0, tol=2.6, top0=None, top1=None, sizes=False):
    words = [w for w in page.extract_words(x_tolerance=1.5, y_tolerance=2, keep_blank_chars=False, extra_attrs=["size"]) if w["x0"] >= 0]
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
        out.append({"top": ln["top"], "cells": [{"x0": c[0]["x0"], "x1": c[-1]["x1"], "text": " ".join(w["text"] for w in c), "size": max(w["size"] for w in c)} for c in cells],
                    "text": " ".join(w["text"] for w in ws)})
    return out


doc = pdfplumber.open(pdf_path)
P = lambda n: doc.pages[n - 1]
if len(doc.pages) != 23: raise SystemExit(f"expected 23 pages, found {len(doc.pages)}")
BODY = dict(top0=95, top1=770)   # under the page's banner and title, above the page number
MID = 306

# ---------------------------------------------------------------- p. 4: results
GAME = re.compile(r"^(?:(#7 Seed Game|9-10 Game|#8 Seed Game): )?\((\d+)\) (.+?) (\d+) (vs\.|at) \((\d+)\) (.+?) (\d+)(\*)?(?: \((\d )?OT\))?$")
SPOT = re.compile(r"^Playoff spots?: (.+?) \(#(\d) seed\)(?: and (.+?) \(#(\d) seed\))?( P)?$")
KIND = {"#7 Seed Game": "7-8", "9-10 Game": "9-10", "#8 Seed Game": "8-seed", None: "2020"}
results, year, disney_note = [], None, None
for ln in page_lines(P(4), **BODY):
    if re.fullmatch(r"\d{4}", ln["text"]): year = int(ln["text"]); continue
    if ln["text"] == "WESTERN CONFERENCE EASTERN CONFERENCE": continue
    if ln["text"].startswith("*Game played"): disney_note = ln["text"][1:]; continue
    for c in ln["cells"]:
        conf = "West" if c["x0"] < MID else "East"
        blk = next((r for r in results if r["year"] == year and r["conf"] == conf), None)
        if blk is None: blk = {"year": year, "conf": conf, "games": [], "spots": [], "none": False}; results.append(blk)
        t = c["text"]
        if t == "No Play-In Games": blk["none"] = True; continue
        m = SPOT.match(t)
        if m:
            blk["spots"] = [{"team": m.group(1), "seed": int(m.group(2))}] + ([{"team": m.group(3), "seed": int(m.group(4))}] if m.group(3) else [])
            if m.group(5): notes.append({"page": 4, "printed": t, "why": "a stray P after the line (a mark of the layout)"})
            continue
        m = GAME.match(t)
        if not m or year is None: raise SystemExit(f"p4: unread cell: {t!r}")
        blk["games"].append({"kind": KIND[m.group(1)], "winner": m.group(3), "winSeed": int(m.group(2)), "winPts": int(m.group(4)), "winnerHome": m.group(5) == "vs.",
                             "loser": m.group(7), "loseSeed": int(m.group(6)), "losePts": int(m.group(8)), "ot": (int(m.group(10)) if m.group(10) else 1) if t.endswith("OT)") else 0, "neutral": bool(m.group(9))})

# ---------------------------------------------------------------- p. 5: final standings against playoff seeds
standings, year = [], None
for ln in page_lines(P(5), **BODY):
    if re.fullmatch(r"\d{4}", ln["text"]): year = int(ln["text"]); continue
    if ln["text"] in ("WESTERN CONFERENCE EASTERN CONFERENCE",) or re.fullmatch(r"(FINAL STANDINGS PLAYOFF SEEDS ?)+", ln["text"] + " "): continue
    for c in ln["cells"]:
        if c["text"] in ("FINAL STANDINGS", "PLAYOFF SEEDS"): continue
        conf = "West" if c["x0"] < MID else "East"
        blk = next((r for r in standings if r["year"] == year and r["conf"] == conf), None)
        if blk is None: blk = {"year": year, "conf": conf, "final": [], "playoff": [], "none": False}; standings.append(blk)
        t = c["text"]
        if t == "No Play-In Games": blk["none"] = True; continue
        m = re.match(r"^(\d+)\. (.+?) \((\d+)-(\d+)\)$", t)
        if m: blk["final"].append({"seed": int(m.group(1)), "team": m.group(2), "w": int(m.group(3)), "l": int(m.group(4))}); continue
        m = re.match(r"^(\d+)\. (.+)$", t)
        if not m or year is None: raise SystemExit(f"p5: unread cell: {t!r}")
        blk["playoff"].append({"seed": int(m.group(1)), "team": m.group(2)})

# ---------------------------------------------------------------- p. 6: seed outcomes; playoff results
seed_outcomes, playoff_results, year, part = [], [], None, None
for ln in page_lines(P(6), **BODY):
    t = ln["text"]
    if t == "SEED OUTCOMES BY YEAR" or t.startswith("Numbers represent") or t.startswith("YEAR WEST 7 SEED") or t.startswith("TEAM PLAYOFF SEED"): part = part or "seeds"; continue
    if t.startswith("2020: Single 8 vs. 9 game"): continue
    if t == "PLAY-IN TEAMS’ PLAYOFF RESULTS": part = "results"; continue
    if part == "results" and re.fullmatch(r"\d{4}", t): year = int(t); continue
    if part == "seeds":
        m = re.match(r"^(\d{4}) (\S+) (\S+) (\S+) (\S+)$", t)
        if not m: raise SystemExit(f"p6: unread line: {t!r}")
        v = [None if x == "—" else int(x) for x in m.groups()[1:]]
        seed_outcomes.append({"year": int(m.group(1)), "west7": v[0], "west8": v[1], "east7": v[2], "east8": v[3]}); continue
    m = re.match(r"^(.+?) (\d) ((?:West|East) (?:First Round|Semifinals|Finals)|NBA Finals)$", t)
    if not m or year is None: raise SystemExit(f"p6: unread line: {t!r}")
    playoff_results.append({"year": year, "team": m.group(1), "seed": int(m.group(2)), "result": m.group(3)})

# ---------------------------------------------------------------- p. 7: appearances
appearances = []
for ln in page_lines(P(7), **BODY):
    t = ln["text"]
    cells = [c for c in ln["cells"] if not (c["text"].isupper() and re.search(r", 20\d\d$", c["text"]))]   # a photo's caption: "MIAMI AT ATLANTA, 2025"
    if t == "TEAM APPEARANCES" or not cells: continue
    if len(cells) != 2 or not re.fullmatch(r"\d+", cells[1]["text"]): raise SystemExit(f"p7: unread line: {t!r}")
    appearances.append({"team": cells[0]["text"], "n": int(cells[1]["text"])})

# ---------------------------------------------------------------- p. 8: won-lost
def wl_block(lines, where):
    rows, total = [], None
    for ln in lines:
        c = [x["text"] for x in ln["cells"]]
        if c[0] == "Team" or ln["text"] in ("OVERALL RECORD", "HOME RECORD", "ROAD RECORD"): continue
        if len(c) != 4 or not all(re.fullmatch(r"\d+", x) for x in c[1:3]): raise SystemExit(f"{where}: unread line: {ln['text']!r}")
        row = {"team": c[0], "w": int(c[1]), "l": int(c[2]), "pct": c[3]}
        if c[0] == "Totals": total = row
        else: rows.append(row)
    return {"rows": rows, "total": total}
right8 = page_lines(P(8), MID, None, **BODY)
cut = next(i for i, l in enumerate(right8) if l["text"] == "ROAD RECORD")
records = {"overall": wl_block(page_lines(P(8), 0, MID, **BODY), "p8 overall"), "home": wl_block(right8[:cut], "p8 home"), "road": wl_block(right8[cut:], "p8 road")}

# ---------------------------------------------------------------- p. 9: trends
trends = {"bySeed": [], "advance": [], "elimination": [], "homeByType": [], "higherByType": []}
key = {"WIN-LOSS RECORDS BY SEED": "bySeed", "ADVANCEMENT TO PLAYOFFS BY SEED": "advance", "ELIMINATION GAME RECORD BY SEED": "elimination", "HOME TEAM RECORD BY GAME TYPE": "homeByType", "HIGHER SEED RECORD BY GAME TYPE": "higherByType"}
HEAD9 = re.compile(r"^(SEED|RECORD|WIN %|TOTAL|TIMES|APPEARANCES|ADVANCED|ADVANCEMENT %|GAME TYPE|HOME RECORD|HOME WIN %|ELIMINATION GAME RECORD|HIGHER SEED RECORD|HIGHER SEED WIN %)$")
lines9 = page_lines(P(9), **BODY)
split9 = next(l["top"] for l in lines9 if "HIGHER SEED RECORD BY GAME TYPE" in l["text"])
for x0, x1, t0, t1 in ((0, 290, 95, split9 - 1), (290, 620, 95, split9 - 1), (0, 620, split9 - 1, 770)):
    cur = None
    for ln in page_lines(P(9), x0, x1, top0=t0, top1=t1):
        c = [x["text"] for x in ln["cells"]]
        if ln["text"] in key: cur = key[ln["text"]]; continue
        if all(HEAD9.match(x) for x in c): continue
        if cur in ("bySeed", "elimination"):
            m = re.match(r"^(\d+)-(\d+)$", c[1]) if len(c) >= 2 else None
            if not m: raise SystemExit(f"p9 {cur}: unread line: {ln['text']!r}")
            trends[cur].append({"seed": int(c[0]), "w": int(m.group(1)), "l": int(m.group(2)), **({"pct": c[2]} if len(c) > 2 else {})})
        elif cur == "advance":
            if len(c) != 4: raise SystemExit(f"p9 advance: unread line: {ln['text']!r}")
            trends[cur].append({"seed": int(c[0]), "appearances": int(c[1]), "advanced": int(c[2]), "pct": c[3]})
        elif cur in ("homeByType", "higherByType"):
            m = re.match(r"^(\d+)-(\d+)$", c[1]) if len(c) == 3 else None
            if not m: raise SystemExit(f"p9 {cur}: unread line: {ln['text']!r}")
            trends[cur].append({"type": c[0], "w": int(m.group(1)), "l": int(m.group(2)), "pct": c[2]})
        else: raise SystemExit(f"p9: a row before any heading: {ln['text']!r}")

# ---------------------------------------------------------------- p. 10: team single-game highs (a 4 x 4 grid of tiles)
words10 = [w for w in P(10).extract_words(x_tolerance=1.5, y_tolerance=2, extra_attrs=["size"]) if 95 <= w["top"] <= 755]
big = sorted([w for w in words10 if w["size"] >= 45], key=lambda w: (w["top"], w["x0"]))
row_tops = sorted({round(w["top"]) for w in big})
if len(big) != 16 or len(row_tops) != 4: raise SystemExit(f"p10: {len(big)} big numbers in {len(row_tops)} rows, expected 16 in 4")
TILE = {"POINTS": "pts", "FIELD GOALS MADE": "fgm", "FIELD GOAL ATTEMPTS": "fga", "FIELD GOAL PERCENTAGE": "fgPct", "THREE-POINT FIELD GOALS MADE": "fg3m", "THREE-POINT FIELD GOAL ATTEMPTS": "fg3a",
        "THREE-POINT FIELD GOAL PERCENTAGE": "fg3Pct", "FREE THROWS MADE": "ftm", "FREE THROW ATTEMPTS": "fta", "FREE THROW PERCENTAGE": "ftPct", "TOTAL REBOUNDS": "reb", "OFFENSIVE REBOUNDS": "oreb",
        "DEFENSIVE REBOUNDS": "dreb", "ASSISTS": "ast", "STEALS": "stl", "BLOCKS": "blk"}
team_highs = []
for ri, rt in enumerate(row_tops):
    next_top = row_tops[ri + 1] - 50 if ri + 1 < 4 else 756
    for ci in range(4):
        x0, x1 = ci * 153, (ci + 1) * 153
        inside = [w for w in words10 if x0 <= (w["x0"] + w["x1"]) / 2 < x1]
        num = next(w for w in inside if w["size"] >= 45 and abs(w["top"] - rt) < 3)
        title_words = sorted([w for w in inside if rt - 50 <= w["top"] < rt - 5 and w["size"] >= 16], key=lambda w: (round(w["top"] / 4), w["x0"]))
        title = " ".join(w["text"] for w in title_words)
        if title not in TILE: raise SystemExit(f"p10: unknown tile title {title!r}")
        below = [w for w in inside if rt + 30 <= w["top"] < next_top and w["size"] < 45]
        detail = next((w["text"] for w in below if re.fullmatch(r"\d+-OF-\d+", w["text"])), None)
        below = [w for w in below if w["text"] != detail]
        # one holder, or two side by side (their team names start on one line, a gap apart)
        caps = sorted([w for w in below if w["text"].isupper() and w["size"] >= 9.5 and not re.search(r"\d", w["text"])], key=lambda w: (w["top"], w["x0"]))
        first_top = min(w["top"] for w in caps)
        heads = sorted([w for w in caps if abs(w["top"] - first_top) < 2], key=lambda w: w["x0"])
        groups, cur = [], [heads[0]]
        for w in heads[1:]:
            if w["x0"] - cur[-1]["x1"] > 6: groups.append(cur); cur = [w]   # words of one name sit 3-4 points apart, two holders 8 or more
            else: cur.append(w)
        groups.append(cur)
        bounds = [x0] + [(groups[i][-1]["x1"] + groups[i + 1][0]["x0"]) / 2 for i in range(len(groups) - 1)] + [x1]
        holders = []
        for gi in range(len(groups)):
            part = sorted([w for w in below if bounds[gi] <= (w["x0"] + w["x1"]) / 2 < bounds[gi + 1]], key=lambda w: (round(w["top"] / 3), w["x0"]))
            text = " ".join(w["text"] for w in part)
            m = re.match(rf"^(?P<team>[A-Z][A-Z\. ]+?) (?P<wh>vs\.|at) (?P<opp>.+?) (?P<date>{DATE})(?P<star>\*)?(?: \((?P<ot>\d )?OT\))?$", text)
            if m: holders.append({"team": m.group("team").title().replace("L.a.", "L.A."), "where": "home" if m.group("wh") == "vs." else "road", "opp": m.group("opp"), "date": iso(m.group("date"), 10), "ot": 1 if "(OT)" in text else 0, "star": bool(m.group("star"))}); continue
            m = re.match(rf"^MULTIPLE TEAMS Most Recent: (?P<team>.+?) (?P<wh>vs\.|at) (?P<opp>.+?), (?P<date>{DATE})$", text)
            if not m: raise SystemExit(f"p10 {title}: unread holder: {text!r}")
            holders.append({"multiple": True, "team": m.group("team"), "where": "home" if m.group("wh") == "vs." else "road", "opp": m.group("opp"), "date": iso(m.group("date"), 10), "ot": 0, "star": False})
        team_highs.append({"stat": TILE[title], "title": title.title(), "value": num["text"], "detail": detail, "holders": holders})

# ---------------------------------------------------------------- pp. 11-13: player single-game highs
SECT = {"POINTS": "pts", "FIELD GOALS MADE": "fgm", "FREE THROWS MADE": "ftm", "THREE-POINTERS MADE": "fg3m", "REBOUNDS": "reb", "ASSISTS": "ast", "STEALS": "stl", "BLOCKED SHOTS": "blk"}
HIGH = re.compile(rf"^(?P<name>.+?), (?P<team>.+?) (?P<wh>vs\.|at) (?P<opp>.+?), (?P<date>{DATE})(?P<marks>[*^]*) (?P<nums>\d+(?: \d+)*)$")
player_highs, cur, cols = collections.OrderedDict(), None, None
for n in (11, 12, 13):
    for ln in page_lines(P(n), **BODY):
        t = ln["text"]
        if t == "PLAYER SINGLE-GAME HIGHS" or t.startswith("*Denotes number of overtime") or t.startswith("^Game played") or re.fullmatch(r"\d+", t): continue
        t = re.sub(r" ?(\d+ )?\^Game played at Walt Disney World Resort$", "", t)   # the footnote shares the page number's line on p. 11 and p. 13
        if not t or re.fullmatch(r"\d+", t): continue
        if t in SECT: cur = player_highs.setdefault(SECT[t], []); cols = None; continue
        m = re.match(r"^PLAYER, MATCHUP (.+)$", t)
        if m: cols = m.group(1).split(); continue
        m = HIGH.match(t)
        if not m or cur is None or cols is None: raise SystemExit(f"p{n}: unread line: {t!r}")
        nums = [int(x) for x in m.group("nums").split()]
        if len(nums) != len(cols): raise SystemExit(f"p{n}: {len(nums)} numbers for columns {cols}: {t!r}")
        cur.append({"name": m.group("name"), "team": m.group("team"), "where": "home" if m.group("wh") == "vs." else "road", "opp": m.group("opp"), "date": iso(m.group("date"), n),
                    "ot": m.group("marks").count("*"), "neutral": "^" in m.group("marks"), **{c.lower(): v for c, v in zip(cols, nums)}})

# ---------------------------------------------------------------- pp. 14-16: career leaders (tables side by side under their titles)
careers = collections.OrderedDict()
TIED = re.compile(r"^(\d+|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten) [Tt]ied$")
WORDNUM = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}
for n in (14, 15, 16):
    lines = page_lines(P(n), **BODY)
    title_rows = [i for i, l in enumerate(lines) if all(re.match(r"^(HIGHEST|MOST) ", c["text"]) for c in l["cells"])]
    for bi, ti in enumerate(title_rows):
        titles = lines[ti]["cells"]
        centers = [(c["x0"] + c["x1"]) / 2 for c in titles]
        bounds = [0] + [(centers[i] + centers[i + 1]) / 2 for i in range(len(titles) - 1)] + [620]
        tabs = [{"title": c["text"], "min": None, "cols": None, "rows": []} for c in titles]
        end = title_rows[bi + 1] if bi + 1 < len(title_rows) else len(lines)
        for ln in lines[ti + 1:end]:
            for k in range(len(titles)):
                cells = [c["text"] for c in ln["cells"] if bounds[k] <= c["x0"] < bounds[k + 1]]
                if not cells: continue
                tab = tabs[k]
                if len(cells) == 1 and re.search(r" minimum$", cells[0]): tab["min"] = cells[0]; continue
                if cells[0] == "Player": tab["cols"] = cells[1:]; continue
                vals = cells[1:]
                if not vals or not all(re.fullmatch(r"\d+|\d*\.\d+", v) for v in vals): raise SystemExit(f"p{n} {tab['title']}: unread row: {cells!r}")
                names = tab["cols"] or ["value"]
                if len(vals) != len(names): raise SystemExit(f"p{n} {tab['title']}: {len(vals)} values for columns {names}: {cells!r}")
                m = TIED.match(cells[0])
                row = {"tied": int(m.group(1)) if m.group(1).isdigit() else WORDNUM[m.group(1).lower()]} if m else {"name": cells[0]}
                row.update({c.lower(): (float(v) if "." in v else int(v)) for c, v in zip(names, vals)})
                if tab["cols"] and "PCT" in tab["cols"]: row["pctPrinted"] = vals[names.index("PCT")]
                if tab["cols"] and "AVG" in tab["cols"]: row["avgPrinted"] = vals[names.index("AVG")]
                tab["rows"].append(row)
        for tab in tabs:
            if tab["title"] in careers: raise SystemExit(f"p{n}: the table {tab['title']!r} twice")
            careers[tab["title"]] = {"min": tab["min"], "cols": tab["cols"], "rows": tab["rows"]}

# ---------------------------------------------------------------- pp. 17-23: the record book (two columns a page)
VALUE = re.compile(r"^(\d+(?:\.\d+)?|\.\d+)—(.+)$")
TITLE = re.compile(r"^(Most|Fewest|Highest|Lowest|Largest|Smallest) ")
def scope_of(t):
    t = re.sub(r"\s*\(.*?\)", "", t.lower())
    return "quarter" if "quarter" in t and "end of" not in t else "half" if re.search(r"\bhalf\b", t) and "halftime" not in t else "game" if re.search(r"\bgame$", t) else "other"
book, side, section, cur = [], None, None, None
for n in range(17, 24):
    head = next(l["text"] for l in page_lines(P(n), top0=55, top1=80))
    if head not in ("PLAYER RECORDS", "TEAM RECORDS"): raise SystemExit(f"p{n}: heading {head!r}")
    if (head == "PLAYER RECORDS") != (side == "player"): section, cur = None, None
    side = "player" if head == "PLAYER RECORDS" else "team"
    for x0, x1 in ((0, 300), (300, 620)):
        for ln in page_lines(P(n), x0, x1, **BODY):
            t = ln["text"]
            if re.fullmatch(r"[A-Z][A-Z \-]+", t) and len(t) > 3: section, cur = t.title(), None; continue
            if TITLE.match(t) and not VALUE.match(t):
                cur = {"side": side, "section": section, "title": t, "scope": scope_of(t), "entries": []}; book.append(cur); continue
            if cur is None: raise SystemExit(f"p{n}: a line before any record title: {t!r}")
            m = VALUE.match(t)
            if m: cur["entries"].append({"value": m.group(1), "holder": m.group(2)}); continue
            if not cur["entries"]: raise SystemExit(f"p{n}: {cur['title']}: a holder with no value: {t!r}")
            if t.startswith("(") and t.endswith(")"): cur["entries"][-1]["holder"] += " " + t; continue   # "(trailed 25-36; won 107-101)" under a comeback
            cur["entries"].append({"value": cur["entries"][-1]["value"], "holder": t})

out = {
    "source": "NBA 2026 Play-In Tournament Information Guide (23 pages), read by tools/postseason/parse-playin.py",
    "through": "2025 Play-In", "disneyNote": disney_note,
    "results": results, "standings": standings, "seedOutcomes": seed_outcomes, "playoffResults": playoff_results,
    "appearances": appearances, "records": records, "trends": trends, "teamHighs": team_highs, "playerHighs": player_highs, "careers": careers, "book": book,
    "printNotes": notes,
}
print(f"results {len(results)} blocks, {sum(len(r['games']) for r in results)} games; standings {len(standings)}; seed outcomes {len(seed_outcomes)}; playoff results {len(playoff_results)}; appearances {len(appearances)}")
print(f"won-lost: overall {len(records['overall']['rows'])}, home {len(records['home']['rows'])}, road {len(records['road']['rows'])}; trends {[(k, len(v)) for k, v in trends.items()]}")
print(f"team highs {len(team_highs)}; player highs {[(k, len(v)) for k, v in player_highs.items()]}")
print(f"career tables {len(careers)}: {[(k, len(v['rows'])) for k, v in careers.items()]}")
print(f"record book: {len(book)} records ({sum(1 for r in book if r['side'] == 'player')} player, {sum(1 for r in book if r['side'] == 'team')} team), {sum(len(r['entries']) for r in book)} entries; print notes {len(notes)}")
if out_path:
    with open(out_path, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, indent=1)
    print("wrote", out_path)
