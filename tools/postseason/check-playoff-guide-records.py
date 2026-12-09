#!/usr/bin/env python3
"""
The 2026 Playoff Guide's record pages laid against what is already built (0.306.0, part 3 of the guide).

    python3 tools/postseason/check-playoff-guide-records.py <2026-NBA-Playoff-Guide.pdf> > src/data/nba-playoff-guide-records-check.json

  - pp. 78-87 (playoff records, player and team, game and one postseason) and pp. 98-105 (Finals records): every entry of
    the NBA Guide 2026-27's record book (src/data/nba-record-book-2026-27.json, books "Playoffs" and "Finals", through
    2026) is looked for in the guide's pages, read column by column (two columns, split at the page's middle). An entry
    is found when its holder line is on the pages letter for letter (accents, spaces and punctuation aside, "L.A." read
    as "LA"); found "but for a mark" when it is there once its brackets ("(OT)", "(4th)") are left out; dated 2026 when
    the NBA Guide has it from the 2026 playoffs; otherwise listed. The guide's own lists are not read into records: the
    two-column pages are set too tightly for the record book's reader, and the NBA Guide is the later printing.
  - pp. 66-77 and 89-97 (records by series type) were laid against the Finals Guide's and the NBA Guide's in 0.280.0
    (tools/postseason/parse-series-type.py); they are not read again.
  - pp. 51-64 (Finals history) are read with the Finals Guide's own reader (tools/postseason/parse-finals.py) and laid
    against src/data/nba-finals-guide-2026.json, the Finals Guide's pp. 17-30 as printed.
Needs pdfplumber and qpdf.
"""
import json, os, re, subprocess, sys, tempfile, unicodedata
import pdfplumber

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
_ns = {"__name__": "rbl"}
exec(compile(open(os.path.join(HERE, "..", "record-book-lines.py")).read().split("\nif __name__")[0], "rbl", "exec"), _ns)
lines_of, text_of = _ns["lines_of"], _ns["text_of"]


def page_text(pdf, first, last, split=300):
    out = []
    for n in range(first, last + 1):
        ws = [w for w in pdf.pages[n - 1].extract_words(extra_attrs=["size"], x_tolerance=1.5) if 60 <= w["top"] < 760 and 7.5 <= w["size"] <= 12.5]
        left, right = [], []
        for t, r in lines_of(ws):
            L = [w for w in r if w["x0"] < split]; R = [w for w in r if w["x0"] >= split]
            if L: left.append(text_of(L))
            if R: right.append(text_of(R))
        out += left + right
    return "\n".join(out)


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\s+([.,])", r"\1", s).replace("l.a.", "la").replace("ft. wayne", "fort wayne").replace("phila.", "philadelphia")
    s = s.replace("enes kanter", "enes freedom")
    return re.sub(r"[^a-z0-9]", "", s)


def loose(s): return norm(re.sub(r"\([^)]*\)", "", s))


def search(text, book):
    blob, lblob = norm(text), loose(text)
    B = json.load(open(os.path.join(ROOT, "src/data/nba-record-book-2026-27.json")))
    B = B if isinstance(B, list) else B["records"]
    res = {"records": 0, "entries": 0, "found": 0, "foundButMark": 0, "dated2026": [], "notFound": [], "titlesNotOnPages": []}
    for r in B:
        if r["book"] != book or (r.get("scope") == "series" and not r.get("list")): continue      # 0.307.0: the three lists with no mark are on these pages
        if norm(r["title"]) not in blob:
            res["titlesNotOnPages"].append(r["title"]); continue
        res["records"] += 1
        for e in r["entries"]:
            res["entries"] += 1
            h = e["holder"]
            if norm(h) in blob: res["found"] += 1
            elif "2026" in h: res["dated2026"].append({"title": r["title"], "value": e["value"], "holder": h})
            elif loose(h) in lblob: res["foundButMark"] += 1
            else: res["notFound"].append({"title": r["title"], "value": e["value"], "holder": h})
    return res


def finals_history(path):
    with tempfile.TemporaryDirectory() as d:
        pdf2 = os.path.join(d, "f.pdf")
        subprocess.run(["qpdf", "--empty", "--pages", path, "1-16,51-64", "--", pdf2], check=True)
        a = json.loads(subprocess.run([sys.executable, os.path.join(HERE, "parse-finals.py"), pdf2], capture_output=True, text=True, check=True).stdout)
    b = json.load(open(os.path.join(ROOT, "src/data/nba-finals-guide-2026.json")))
    diffs = []
    def walk(x, y, p):
        if isinstance(x, dict) and isinstance(y, dict):
            for k in set(x) | set(y):
                if k == "source": continue
                if k not in x or k not in y: diffs.append(f"{p}/{k}: in one only")
                else: walk(x[k], y[k], f"{p}/{k}")
        elif isinstance(x, list) and isinstance(y, list):
            if len(x) != len(y): diffs.append(f"{p}: {len(x)} rows, {len(y)} rows")
            for i, (u, v) in enumerate(zip(x, y)): walk(u, v, f"{p}[{i}]")
        elif x != y: diffs.append(f"{p}: {x!r} / {y!r}")
    walk(a, b, "")
    return {"pages": "51-64", "against": "the Finals Guide's pp. 17-30 as printed (src/data/nba-finals-guide-2026.json)", "same": not diffs, "differences": diffs}


def main(path):
    pdf = pdfplumber.open(path)
    out = {"source": "NBA 2026 Playoff Guide (4/20/26): record pages laid against the NBA Guide 2026-27's record book and the Finals Guide; "
                     "tools/postseason/check-playoff-guide-records.py",
           "playoffs": {"pages": "78-87", **search(page_text(pdf, 78, 87), "Playoffs")},
           "finals": {"pages": "98-105", **search(page_text(pdf, 98, 105), "Finals")},
           "finalsHistory": finals_history(path),
           "seriesType": {"pages": "66-77, 89-97", "note": "laid against the Finals Guide and the NBA Guide in 0.280.0 (src/data/nba-series-type-guides-2026.json)"}}
    json.dump(out, sys.stdout, ensure_ascii=False, indent=0)


if __name__ == "__main__":
    main(sys.argv[1])
