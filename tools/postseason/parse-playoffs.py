#!/usr/bin/env python3
"""
The NBA's 2026 Playoff Guide (dated 4/20/26), "Playoff history" (pp. 37-49), read by where the words sit (0.305.0).

  python3 tools/postseason/parse-playoffs.py <2026-NBA-Playoff-Guide.pdf> > src/data/nba-playoffs-guide-2026.json

What it reads: the single-game bests for all players, rookies and playoff debuts (pp. 37-43); the career leaders
(pp. 44-46); the all-time team standings (pp. 47-48); the coach rankings (p. 49). Everything is as printed, through the
2025 playoffs: the guide was made before the 2026 playoffs. The pages are set like the Finals guide's pp. 19-30, so the
line reader and the row rules are parse-finals.py's (imported, not copied). The "by series type" pages (66-77) are read
by parse-series-type.py.

A line the reader does not understand stops the run: nothing is dropped quietly.
"""
import importlib.util, json, os, re, sys
import pdfplumber

_spec = importlib.util.spec_from_file_location("parse_finals", os.path.join(os.path.dirname(os.path.abspath(__file__)), "parse-finals.py"))
pf = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(pf)
lines, num, table = pf.lines, pf.num, pf.table


def game_row(desc, page):
    # this guide sometimes sets the overtime marks a space after the year ("April 30, 2009 ***")
    return pf.game_row(re.sub(r"(\d{4})\s+([*^]+)$", r"\1\2", desc), page)


def stop(msg):
    sys.exit(f"parse-playoffs: {msg}")


def single_game(pdf):
    """pp. 37-43: a title, the column labels, then a game a line. The last label is the list's own stat."""
    out = {}
    for group, pages in (("all", (37, 38, 39)), ("rookies", (40, 41)), ("debuts", (42, 43))):
        out[group] = {}
        cur = None
        for p in pages:
            for l in lines(pdf.pages[p - 1], top0=90):
                c = [t for _, t in l["cells"]]
                if l["size"] >= 11 and len(c) == 1 and c[0].isupper():
                    if c[0] in out[group]: stop(f"p. {p}: {c[0]} twice in {group}")
                    cur = {"title": c[0], "page": p, "cols": None, "rows": []}; out[group][c[0]] = cur; continue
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


def career(pdf):
    out = {}
    # p. 44: total points, the whole line for each player
    t = table([l for l in lines(pdf.pages[43], top0=90) if l["size"] >= 8.5], 44)
    if len(t) != 1 or t[0]["cols"] != ["YRS", "GP", "MIN", "FGM", "FGA", "FG%", "FTM", "FTA", "FT%", "PTS", "PPG"]: stop("p. 44: the total points table is not as expected")
    rows = []
    for c in t[0]["rows"]:
        if len(c) != 12: stop(f"p. 44: not twelve cells: {c}")
        if c[0].endswith("*"): stop(f"p. 44: a mark not known here: {c[0]}")
        rows.append({"name": c[0], **dict(zip(["yrs", "gp", "min", "fgm", "fga", "fgPct", "ftm", "fta", "ftPct", "pts", "ppg"], [num(x) for x in c[1:]]))})
    out["totalPoints"] = {"title": "TOTAL POINTS", "page": 44, "rows": rows}
    # p. 45: averages and percentages, two columns, down to the line of three titles
    avg = []
    low = [l["top"] for l in lines(pdf.pages[44], top0=85) if l["size"] >= 11.3 and len(l["cells"]) == 3]
    if len(low) != 1: stop("p. 45: the line of three titles at the foot was not found")
    for x0, x1 in ((0, 300), (300, 10000)):
        for t in table(lines(pdf.pages[44], x0, x1, top0=85, top1=low[0] - 3), 45):
            if not t["cols"]: stop(f"p. 45: {t['title']}: no labels")
            rows = []
            for c in t["rows"]:
                if len(c) != len(t["cols"]) + 1: stop(f"p. 45: {t['title']}: row does not fit: {c}")
                rows.append({"name": c[0], **{k: num(v) for k, v in zip(t["cols"], c[1:])}})
            avg.append({"title": t["title"], "page": 45, "min": t["note"], "cols": t["cols"], "rows": rows})
    out["averages"] = avg
    # p. 45's foot and p. 46: "most" lists in three columns, read one after the other (a list can run on into the next column)
    ls = []
    for x0, x1 in ((0, 205), (205, 405), (405, 10000)): ls += [(45, l) for l in lines(pdf.pages[44], x0, x1, top0=low[0] - 3)]
    for x0, x1 in ((0, 215), (215, 420), (420, 10000)): ls += [(46, l) for l in lines(pdf.pages[45], x0, x1, top0=90)]
    most, cur = [], None
    for pg, l in ls:
        c = [t for _, t in l["cells"]]
        if l["size"] >= 11.3 and len(c) == 1 and c[0].isupper() and c[0].startswith("MOST"):
            cur = {"title": c[0], "page": pg, "rows": []}; most.append(cur); continue
        if cur is None or len(c) != 2: stop(f"p. {pg}: line not read: {c}")
        m = re.fullmatch(r"(\w+) tied", c[0])
        if m: cur["rows"].append({"tied": c[0], "value": num(c[1])}); continue
        r = {"name": c[0], "value": num(c[1])}
        if c[0].isupper(): r["name"] = c[0].title(); r["printed"] = c[0]      # p. 46 prints CHRIS PAUL in capitals in one list
        cur["rows"].append(r)
    out["most"] = most
    return out


def standings(pdf):
    out = []
    for p in (47, 48):
        for x0, x1 in ((0, 300), (300, 10000)):
            for t in table(lines(pdf.pages[p - 1], x0, x1, top0=90), p):
                if t["cols"] != ["W", "L", "PCT"]: stop(f"p. {p}: {t['title']}: labels {t['cols']}")
                rows, active, totals = [], True, None
                for c in t["rows"]:
                    if c == ["(Active Franchises)"]: active = True; continue
                    if c == ["(Inactive Franchises)"]: active = False; continue
                    if len(c) != 4: stop(f"p. {p}: {t['title']}: row not read: {c}")
                    r = {"team": c[0], "w": num(c[1]), "l": num(c[2]), "pct": c[3]}
                    if c[0] == "Totals": totals = r
                    else: rows.append({**r, **({} if active else {"inactive": True})})
                out.append({"title": t["title"], "page": p, "rows": rows, "totals": totals})
    return out


def coaches(pdf):
    """p. 49: by victories (left), by winning percentage and by games (right). The photo's caption at the foot of the left
    column is 7-point and falls below the reader's size floor; one row is set twice on the same line (Doc Rivers) and is
    kept once, with a note."""
    out, pg = [], pdf.pages[48]
    for x0, x1, top1 in ((0, 300, pf.FOOT), (300, 10000, pf.FOOT)):
        for t in table(lines(pg, x0, x1, top0=90, top1=top1), 49):
            rows, seen, twice = [], set(), []
            for c in t["rows"]:
                if len(c) != len(t["cols"]) + 1: stop(f"p. 49: {t['title']}: row not read: {c}")
                key = tuple(c)
                if key in seen: twice.append(c[0]); continue
                seen.add(key)
                rows.append({"name": c[0], **{k.lower(): (v if k == "PCT" else num(v)) for k, v in zip(t["cols"], c[1:])}})
            out.append({"title": t["title"], "page": 49, "min": t["note"], "rows": rows, **({"setTwice": twice} if twice else {})})
    return out


def main():
    pdf = pdfplumber.open(sys.argv[1])
    out = {"source": "NBA 2026 Playoff Guide (dated 4/20/26), pp. 37-49, as printed: through the 2025 playoffs", "through": 2025,
           "singleGame": single_game(pdf), "career": career(pdf), "standings": standings(pdf), "coaches": coaches(pdf)}
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
