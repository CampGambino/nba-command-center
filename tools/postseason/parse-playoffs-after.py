#!/usr/bin/env python3
"""
The NBA Guide 2026-27's playoff tables that the 2026 Playoff Guide also prints (0.305.0): career scoring (p. 174), the
career averages and percentages (p. 175), the all-time team records (pp. 177-178) and the coaching rankings (p. 178).
Printed after the 2026 playoffs, so they are the check on what tools/postseason/build-playoffs.mjs adds for 2026.
(The guide's playoff single-game bests and "most" lists are already in src/data: nba-single-game-bests-2026-27.json,
nba-postseason-careers-2026-27.json.)

  python3 tools/postseason/parse-playoffs-after.py <2026-27-NBA-Guide.pdf> > src/data/nba-playoffs-nbaguide-2026-27.json

Read by where the words sit, with parse-finals-after.py's line reader; a line that is not understood stops the run.
"""
import importlib.util, json, os, re, sys
import pdfplumber

_spec = importlib.util.spec_from_file_location("parse_finals_after", os.path.join(os.path.dirname(os.path.abspath(__file__)), "parse-finals-after.py"))
pa = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(pa)
lines = pa.lines


def stop(msg):
    sys.exit(f"parse-playoffs-after: {msg}")


def number(x):
    x = x.replace(",", "")
    return float(x) if "." in x else int(x)


def scoring(pdf):
    """p. 174: one line a player, fourteen numbers."""
    cols = ["yrs", "gp", "min", "fgm", "fga", "fgPct", "ftm", "fta", "ftPct", "reb", "ast", "pf", "pts", "ppg"]
    rows = []
    for l in lines(pdf.pages[173]):
        t = l["text"]
        if t in ("History: Playoffs", "CAREER SCORING") or t.startswith("Player "): continue
        m = re.fullmatch(r"(.+?)((?: [\d.,]+){14})", t)
        if not m: stop(f"p. 174: row not read: {t!r}")
        rows.append({"name": m[1], **dict(zip(cols, [number(x) for x in m[2].split()]))})
    return rows


def averages(pdf):
    """p. 175: the eight average and percentage lists, two columns of four, above three "most" lists (already in src/data)."""
    out = []
    pg = pdf.pages[174]
    foot = [l["words"][0]["top"] for l in lines(pg) if l["text"].startswith("MOST SEASONS PLAYED")]
    if len(foot) != 1: stop("p. 175: the line of 'most' titles under the averages was not found")
    for x0, x1 in ((0, 215), (215, 10000)):
        cur = None
        for l in lines(pg, x0, x1, top1=foot[0] - 2):
            t = l["text"]
            if t.isupper() and t.startswith("HIGHEST"): cur = {"title": t, "page": 175, "min": None, "cols": None, "rows": []}; out.append(cur); continue
            if t in ("CAREER LEADERS BY CATEGORY", "History: Playoffs", "History:", "Playoffs"): continue
            if t.startswith("(") and t.endswith(")"):
                if cur is None: stop(f"p. 175: a note before any title: {t!r}")
                cur["min"] = t[1:-1]; continue
            if cur is None: stop(f"p. 175: a line before any title: {t!r}")
            if t.startswith("Player"): cur["cols"] = t.split()[1:]; continue
            m = re.fullmatch(r"(.+?)((?: [\d.,]+)+)", t)
            if not m or cur["cols"] is None: stop(f"p. 175: {cur['title']}: row not read: {t!r}")
            nums = [number(x) for x in m[2].split()]
            if len(nums) != len(cur["cols"]): stop(f"p. 175: {cur['title']}: {len(nums)} numbers for {len(cur['cols'])} columns: {t!r}")
            cur["rows"].append({"name": m[1], "values": nums})
    if len(out) != 8: stop(f"p. 175: {len(out)} lists, not eight")
    return out


def most_foot(pdf):
    """p. 175's foot: most seasons, games and minutes, three columns. (src/data/nba-postseason-careers-2026-27.json has
    these lists too, from tools/parse-career-lists-bbox.py, but its minutes list lacks the first row, LeBron James's
    12,446: read here again so the check does not rest on it.)"""
    pg = pdf.pages[174]
    foot = [l["words"][0]["top"] for l in lines(pg) if l["text"].startswith("MOST SEASONS PLAYED")]
    out = {}
    for key, (x0, x1) in (("seasons", (0, 150)), ("gp", (150, 280)), ("min", (280, 10000))):
        rows = []
        for l in lines(pg, x0, x1, top0=foot[0] + 2):
            t = l["text"]
            if re.fullmatch(r"– \d+ –", t): continue
            m = re.fullmatch(r"(.+?) ([\d,]+)", t)
            if not m: stop(f"p. 175 foot: row not read: {t!r}")
            rows.append({"name": m[1], "value": number(m[2])})
        if len(rows) != 10: stop(f"p. 175 foot: {key}: {len(rows)} rows")
        out[key] = rows
    return out


def records(pdf):
    """pp. 177-178: overall (left of p. 177), series (runs from the foot of the left column to the top of the right),
    home (right of p. 177) and road (p. 178) records. A title opens a table; a column that starts with rows carries on
    the table the column before it ended with."""
    out, cur = [], None
    def row(t):
        m = re.fullmatch(r"(.+?) ([\d,]+) ([\d,]+) (\d?\.\d{3})", t)
        if not m: stop(f"records: row not read: {t!r}")
        return {"team": m[1], "w": number(m[2]), "l": number(m[3]), "pct": m[4] if m[4].startswith("1") else m[4].lstrip("0")}
    for p, cols in ((177, ((0, 215), (215, 10000))), (178, ((0, 10000),))):
        for x0, x1 in cols:
            for l in lines(pdf.pages[p - 1], x0, x1, top1=375 if p == 178 else 610):
                t = l["text"]
                if t in ("History: Playoffs", "History:", "Playoffs", "ALL-TIME TEAM RECORDS", "ALL-TIME TEAM", "RECORDS") or t.startswith("Team "): continue
                if t.isupper() and re.search(r"RECORD|WON-LOST", t): cur = {"title": t, "page": p, "rows": [], "totals": None, "_in": False}; out.append(cur); continue
                if cur is None: stop(f"p. {p}: a line before any title: {t!r}")
                if t == "(Active Franchises)": cur["_in"] = False; continue
                if t == "(Inactive Franchises)": cur["_in"] = True; continue
                r = row(t)
                if r["team"] == "Totals": cur["totals"] = r; continue
                if cur["_in"]: r["inactive"] = True
                cur["rows"].append(r)
    for t in out: t.pop("_in", None)
    if [t["title"] for t in out] != ["OVERALL RECORD", "SERIES WON-LOST", "HOME RECORD", "ROAD RECORD"]: stop(f"records: tables {[t['title'] for t in out]}")
    return out


def coaches(pdf):
    """p. 178, below the road records: by victories (left), by winning percentage (foot of the left column, carried on at
    the top of the right column) and by games (right). "P CT" is the extract's split of PCT."""
    pg = pdf.pages[177]
    lists, cur = {}, None
    for x0, x1 in ((0, 215), (215, 10000)):
        for l in lines(pg, x0, x1, top0=375):
            t = l["text"].replace("P CT", "PCT")
            if l["size"] >= 11.5: continue                       # the page's heading, COACHING RANKINGS (split by the columns)
            if t in ("BY VICTORIES", "BY WINNING PERCENTAGE", "BY GAMES"): cur = lists.setdefault(t, {"title": t, "page": 178, "min": None, "rows": []}); continue
            if t.startswith("BY VICTORIES"): cur = lists.setdefault("BY VICTORIES", {"title": "BY VICTORIES", "page": 178, "min": None, "rows": []}); continue
            if t.startswith("Coach "): continue
            if t.startswith("(") and t.endswith(")"): cur["min"] = t[1:-1]; continue
            if cur is None: stop(f"p. 178: a line before any title: {t!r}")
            if x0 >= 215 and cur["title"] == "BY VICTORIES": cur = lists["BY WINNING PERCENTAGE"] if "BY WINNING PERCENTAGE" in lists else lists.setdefault("BY WINNING PERCENTAGE", {"title": "BY WINNING PERCENTAGE", "page": 178, "min": None, "rows": [], "_late": True})
            m = re.fullmatch(r"(.+?) (\d+) (\d+) (\.\d{3})", t) or None
            if m and cur["title"] == "BY VICTORIES": cur["rows"].append({"name": m[1], "w": int(m[2]), "l": int(m[3]), "pct": m[4]}); continue
            m = re.fullmatch(r"(.+?) (\.\d{3}) (\d+) (\d+)", t)
            if m and cur["title"] == "BY WINNING PERCENTAGE": cur["rows"].append({"name": m[1], "pct": m[2], "w": int(m[3]), "l": int(m[4])}); continue
            m = re.fullmatch(r"(.+?) (\d+)", t)
            if m and cur["title"] == "BY GAMES": cur["rows"].append({"name": m[1], "games": int(m[2])}); continue
            stop(f"p. 178: {cur['title']}: row not read: {t!r}")
    return [lists[k] for k in ("BY VICTORIES", "BY WINNING PERCENTAGE", "BY GAMES")]


def main():
    pdf = pdfplumber.open(sys.argv[1])
    out = {"source": "NBA Guide 2026-27, pp. 174 (playoff career scoring), 175 (career averages and percentages), 177-178 (all-time team records), 178 (coaching rankings): through the 2026 playoffs", "through": 2026,
           "scoring": scoring(pdf), "averages": averages(pdf), "most": most_foot(pdf), "standings": records(pdf), "coaches": coaches(pdf)}
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
