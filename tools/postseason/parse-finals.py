#!/usr/bin/env python3
"""
The NBA's 2026 Finals Guide, "Finals history" (pp. 17-30), read by where the words sit (0.284.0).

  python3 tools/postseason/parse-finals.py <2026-NBA-Finals-Guide.pdf> > src/data/nba-finals-guide-2026.json

What it reads: the year-by-year results and the count by series length (pp. 17-18); the single-game bests for all
players, rookies and Finals debuts (pp. 19-25); the career leaders (pp. 26-28); the all-time team standings (p. 29);
the coach rankings (p. 30). Everything is as printed, through the 2025 Finals: the guide was made before the 2026 Finals.
The "by series type" pages (32-39) are read by parse-series-type.py; the record book (40-48) is the NBA Guide's.

A line the reader does not understand stops the run: nothing is dropped quietly.
"""
import json, re, sys
import pdfplumber

FOOT = 777      # the page number sits at 778 and is dropped by its form ("- 27 -"); body lines run as low as 772
MONTHS = {"Jan.": 1, "Feb.": 2, "March": 3, "April": 4, "May": 5, "June": 6, "July": 7, "Aug.": 8, "Sept.": 9, "Oct.": 10, "Nov.": 11, "Dec.": 12}


def stop(msg):
    sys.exit(f"parse-finals: {msg}")


def fix(s):
    s = re.sub(r"(?<=\b[A-Z]) \.(?=[A-Z])", ".", s)      # "L .A." -> "L.A."
    s = re.sub(r"(?<=[A-Za-z0-9]) \.", ".", s)           # "vs ." -> "vs.", "30 .5" -> "30.5", "St ." -> "St."
    s = re.sub(r"\s+,", ",", s)
    return re.sub(r"\s+", " ", s).strip()


def lines(pg, x0=0, x1=10000, gap=5.0, top0=80, minsize=7.5, top1=FOOT):
    """Lines of cells from the words whose left edge is in [x0, x1), top to bottom."""
    ws = [w for w in pg.extract_words(extra_attrs=["size"], x_tolerance=1.5) if x0 <= w["x0"] < x1 and w["size"] >= minsize and top0 <= w["top"] < top1]
    ws.sort(key=lambda w: (w["top"], w["x0"]))
    rows = []
    for w in ws:
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 2.5: rows[-1].append(w)
        else: rows.append([w])
    out = []
    for r in rows:
        r.sort(key=lambda w: w["x0"])
        cells, cur = [], [r[0]]
        for w in r[1:]:
            if w["x0"] - cur[-1]["x1"] > gap: cells.append(cur); cur = [w]
            else: cur.append(w)
        cells.append(cur)
        out.append({"top": r[0]["top"], "size": max(w["size"] for w in r), "cells": [(c[0]["x0"], fix(" ".join(w["text"] for w in c))) for c in cells]})
    return [l for l in out if not (len(l["cells"]) == 1 and re.fullmatch(r"- \d+ -", l["cells"][0][1]))]


def num(s):
    s = s.replace(",", "")
    if re.fullmatch(r"-{2,3}", s): return None             # not kept for that player (minutes and attempts in the earliest Finals)
    if not re.fullmatch(r"-?\d*\.?\d+", s): stop(f"not a number: {s!r}")
    return float(s) if "." in s else int(s)


def results(pdf):
    """pp. 17-18: one row a year. A * after a team: best record (or tied) in the regular season."""
    cols = [0, 40, 115, 258, 402, 545, 10000]
    out = []
    for p in (17, 18):
        ws = [w for w in pdf.pages[p - 1].extract_words(extra_attrs=["size"], x_tolerance=1.5) if 8.3 <= w["size"] < 9 and 100 < w["top"] < FOOT and w["x0"] >= 0]   # the notes under the table are 8-point
        rows = {}
        for w in ws: rows.setdefault(round(w["top"] / 3), []).append(w)
        for _, r in sorted(rows.items()):
            f = ["" for _ in range(6)]
            for w in sorted(r, key=lambda w: w["x0"]):
                i = max(k for k in range(6) if w["x0"] >= cols[k] - 3)
                f[i] = (f[i] + " " + w["text"]).strip()
            f = [fix(x) for x in f]
            if not re.fullmatch(r"(19|20)\d\d", f[0]): stop(f"p. {p}: not a results row: {f}")
            side = []
            for x in f[2:4]:
                m = re.fullmatch(r"(.+?) \((.+?)\)(\*?)", x)
                if not m: stop(f"p. {p}: team (coach) not read: {x!r}")
                side.append({"team": m[1], "coach": m[2], **({"best": True} if m[3] else {})})
            mvp = None
            if not f[4].startswith("N/A"):
                m = re.fullmatch(r"(.+?) \((.+?)\)(\^?)", f[4])
                if not m: stop(f"p. {p}: MVP not read: {f[4]!r}")
                mvp = {"name": m[1], "team": m[2]}
            g = re.fullmatch(r"4-([0-3])", f[5])
            if not g: stop(f"p. {p}: games not read: {f[5]!r}")
            out.append({"year": int(f[0]), "dates": f[1], "winner": side[0], "loser": side[1], "mvp": mvp, "games": [4, int(g[1])], "page": p})
    lens = {}
    for l in lines(pdf.pages[17], top0=600):
        c = [t for _, t in l["cells"]]
        if len(c) == 2 and c[0].isdigit(): lens[c[0]] = int(c[1])
    return out, lens


def game_row(desc, page):
    m = re.fullmatch(r"(.+?), (.+?) (at|vs\.) (.+?), ([A-Z][a-z]+\.?) (\d{1,2}), (\d{4})([*^]*)", desc)
    if not m or m[5] not in MONTHS: stop(f"p. {page}: not a game: {desc!r}")
    r = {"name": m[1], "team": m[2], "home": m[3] != "at", "opp": m[4], "date": f"{m[7]}-{MONTHS[m[5]]:02d}-{int(m[6]):02d}"}
    if "*" in m[8]: r["ot"] = m[8].count("*")
    if "^" in m[8]: r["bubble"] = True
    return r


def single_game(pdf):
    """pp. 19-25: a title, the column labels, then a game a line. The last label is the list's own stat."""
    out = {}
    for group, pages in (("all", (19, 20, 21)), ("rookies", (22, 23)), ("debuts", (24, 25))):
        out[group] = {}
        cur = None
        for p in pages:
            for l in lines(pdf.pages[p - 1], top0=90):
                c = [t for _, t in l["cells"]]
                if l["size"] >= 11 and len(c) == 1 and c[0].isupper():
                    cur = {"title": c[0], "page": p, "cols": None, "rows": []}; out[group][c[0]] = cur; continue
                if len(c) == 1 and re.match(r"[*^]", c[0]): continue                 # the page's footnote keys
                if cur is None: stop(f"p. {p}: a line before any title: {c}")
                if all(re.fullmatch(r"[A-Z0-9]{2,4}", x) for x in c):
                    if cur["cols"] and cur["cols"] != c: stop(f"p. {p}: two sets of labels in {cur['title']}")
                    cur["cols"] = c; continue
                if not cur["cols"] or len(c) != len(cur["cols"]) + 1: stop(f"p. {p}: {cur['title']}: row does not fit its labels: {c}")
                row = game_row(c[0], p)
                for k, v in zip(cur["cols"], c[1:]): row[k.lower()] = num(v)
                row["page"] = p
                cur["rows"].append(row)
    return out


def table(ls, page, name_x=None):
    """A title line, an optional (note), a 'Player …' label line, then rows. Returns the lists found in order."""
    out, cur = [], None
    for l in ls:
        c = [t for _, t in l["cells"]]
        if l["size"] >= 11.3 and c[0].isupper():
            for t in c: cur = {"title": t, "page": page, "note": None, "cols": None, "rows": []}; out.append(cur)
            if len(c) > 1: stop(f"p. {page}: two titles on one line in one column: {c}")
            continue
        if cur is None: stop(f"p. {page}: a line before any title: {c}")
        if len(c) == 1 and c[0].startswith("(") and c[0].endswith(")") and "Franchises" not in c[0]: cur["note"] = c[0][1:-1]; continue
        if c[0] in ("Player", "Team", "Coach"): cur["cols"] = c[1:]; continue
        cur["rows"].append(c)
    return out


def career(pdf):
    out = {}
    # p. 26: total points, the whole line for each player
    t = table([l for l in lines(pdf.pages[25], top0=90) if l["size"] >= 8.5], 26)
    if len(t) != 1 or t[0]["cols"] != ["YRS", "GP", "MIN", "FGM", "FGA", "FG%", "FTM", "FTA", "FT%", "PTS", "PPG"]: stop("p. 26: the total points table is not as expected")
    rows = []
    for c in t[0]["rows"]:
        if len(c) != 12: stop(f"p. 26: not twelve cells: {c}")
        star = c[0].endswith("*")
        r = {"name": c[0].rstrip("*"), **dict(zip(["yrs", "gp", "min", "fgm", "fga", "fgPct", "ftm", "fta", "ftPct", "pts", "ppg"], [num(x) for x in c[1:]]))}
        if star: r["partial"] = True        # minutes and attempts lack the 1949 and 1950 Finals
        rows.append(r)
    out["totalPoints"] = {"title": "TOTAL POINTS", "page": 26, "rows": rows}
    # p. 27: averages and percentages, two columns
    avg = []
    low = [l["top"] for l in lines(pdf.pages[26], top0=85) if l["size"] >= 11.3 and len(l["cells"]) == 3]
    if len(low) != 1: stop("p. 27: the line of three titles at the foot was not found")
    for x0, x1 in ((0, 300), (300, 10000)):
        for t in table(lines(pdf.pages[26], x0, x1, top0=85, top1=low[0] - 3), 27):
            if not t["cols"]: stop(f"p. 27: {t['title']}: no labels")
            rows = []
            for c in t["rows"]:
                if len(c) != len(t["cols"]) + 1: stop(f"p. 27: {t['title']}: row does not fit: {c}")
                rows.append({"name": c[0], **{k: num(v) for k, v in zip(t["cols"], c[1:])}})
            avg.append({"title": t["title"], "page": 27, "min": t["note"], "cols": t["cols"], "rows": rows})
    out["averages"] = avg
    # p. 28: "most" lists, three columns read one after the other (a list can run on into the next column)
    ls = []
    for x0, x1 in ((0, 205), (205, 405), (405, 10000)): ls += [(27, l) for l in lines(pdf.pages[26], x0, x1, top0=low[0] - 3)]
    for x0, x1 in ((0, 215), (215, 420), (420, 10000)): ls += [(28, l) for l in lines(pdf.pages[27], x0, x1, top0=90)]
    most, cur = [], None
    for pg, l in ls:
        c = [t for _, t in l["cells"]]
        if l["size"] >= 11.3 and len(c) == 1 and c[0].isupper(): cur = {"title": c[0], "page": pg, "rows": []}; most.append(cur); continue
        if cur is None or len(c) != 2: stop(f"p. {pg}: line not read: {c}")
        m = re.fullmatch(r"(\w+) tied", c[0])
        cur["rows"].append({"tied": c[0], "value": num(c[1])} if m else {"name": c[0], "value": num(c[1])})
    out["most"] = most
    return out


def standings(pdf):
    out = []
    for x0, x1 in ((0, 300), (300, 10000)):
        for t in table(lines(pdf.pages[28], x0, x1, top0=90), 29):
            if t["cols"] != ["W", "L", "PCT"]: stop(f"p. 29: {t['title']}: labels {t['cols']}")
            rows, active, totals = [], True, None
            for c in t["rows"]:
                if c == ["(Active Franchises)"]: active = True; continue
                if c == ["(Inactive Franchises)"]: active = False; continue
                if len(c) != 4: stop(f"p. 29: {t['title']}: row not read: {c}")
                r = {"team": c[0], "w": num(c[1]), "l": num(c[2]), "pct": c[3]}
                if c[0] == "Totals": totals = r
                else: rows.append({**r, **({} if active else {"inactive": True})})
            out.append({"title": t["title"], "page": 29, "rows": rows, "totals": totals})
    return out


def coaches(pdf):
    out = []
    for t in table(lines(pdf.pages[29], 0, 280, top0=90), 30):       # the photo's caption sits to the right of 280
        rows = []
        for c in t["rows"]:
            if len(c) != len(t["cols"]) + 1: stop(f"p. 30: {t['title']}: row not read: {c}")
            rows.append({"name": c[0], **{k.lower(): (v if k == "PCT" else num(v)) for k, v in zip(t["cols"], c[1:])}})
        out.append({"title": t["title"], "page": 30, "min": t["note"], "rows": rows})
    return out


def main():
    pdf = pdfplumber.open(sys.argv[1])
    res, lens = results(pdf)
    out = {"source": "NBA 2026 Finals Guide (dated 6/2/26), pp. 17-30, as printed: through the 2025 Finals", "through": 2025,
           "results": res, "bySeriesLength": lens, "singleGame": single_game(pdf), "career": career(pdf), "standings": standings(pdf), "coaches": coaches(pdf)}
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
