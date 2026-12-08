#!/usr/bin/env python3
"""
The NBA Guide 2026-27's Finals tables that the 2026 Finals Guide also prints (0.284.0): the year-by-year results
(pp. 179-180), the career averages and percentages (p. 185), the all-time team records (p. 187) and the coaching
rankings (p. 188). Printed after the 2026 Finals,
so they are the check on what tools/postseason/build-finals.mjs adds for 2026.

  python3 tools/postseason/parse-finals-after.py <2026-27-NBA-Guide.pdf> > src/data/nba-finals-nbaguide-2026-27.json

Read by where the words sit; a line that is not understood stops the run. (The guide's Finals career leaders,
single-game bests and record book are already in src/data from earlier readers.)
"""
import json, re, sys
import pdfplumber


def stop(msg):
    sys.exit(f"parse-finals-after: {msg}")


def lines(pg, x0=0, x1=10000, top0=40, top1=610):
    ws = [w for w in pg.extract_words(extra_attrs=["size"], x_tolerance=1.5) if x0 <= w["x0"] < x1 and top0 <= w["top"] < top1]
    ws.sort(key=lambda w: (w["top"], w["x0"]))
    rows = []
    for w in ws:
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 1.5: rows[-1].append(w)
        else: rows.append([w])
    out = []
    for r in rows:
        r.sort(key=lambda w: w["x0"])
        text = re.sub(r"\s+", " ", re.sub(r"\.{2,}", " ", " ".join(w["text"] for w in r))).strip()
        out.append({"size": max(w["size"] for w in r), "text": text, "words": r})
    return out


def results(pdf):
    cols = [30, 68, 130, 250, 365, 10000]
    out = []
    for p in (179, 180):
        for l in lines(pdf.pages[p - 1]):
            if not re.match(r"(19|20)\d\d ", l["text"]): continue
            f = ["" for _ in range(5)]
            for w in l["words"]:
                i = max(k for k in range(5) if w["x0"] >= cols[k])
                f[i] = (f[i] + " " + w["text"]).strip()
            side = []
            for x in f[2:4]:
                m = re.fullmatch(r"(\*?)\s*(.+?) \((.+?)\)", x)
                if not m: stop(f"p. {p}: team (coach) not read: {x!r}")
                side.append({"team": m[2], "coach": m[3], **({"best": True} if m[1] else {})})
            g = re.fullmatch(r"4-([0-3])", f[4])
            if not g: stop(f"p. {p}: games not read: {f}")
            out.append({"year": int(f[0]), "dates": f[1], "winner": side[0], "loser": side[1], "games": [4, int(g[1])], "page": p})
    return out


def tables(pdf, page, splits, captions=()):
    out = []
    for x0, x1 in splits:
        cur = None
        for l in lines(pdf.pages[page - 1], x0, x1):
            t = l["text"]
            if l["size"] >= 11.5 or any(t.startswith(c) for c in captions): continue     # the page's own heading; a photo's caption
            if l["size"] >= 9.5 and t.isupper(): cur = {"title": t, "page": page, "rows": [], "totals": None}; out.append(cur); continue
            if cur is None: stop(f"p. {page}: a line before any title: {t!r}")
            if re.match(r"(Team|Coach) ", t) or t in ("(Active Franchises)",): continue
            if t == "(Inactive Franchises)": cur["inactive"] = len(cur["rows"]); continue
            if t.startswith("(") and t.endswith(")"): cur["min"] = t[1:-1]; continue
            m = re.fullmatch(r"(.+?) (\d+) (\d+) (\d?\.\d{3})", t)
            if m: row = {"name": m[1], "w": int(m[2]), "l": int(m[3]), "pct": m[4].lstrip("0")}
            else:
                m = re.fullmatch(r"(.+?) (\d?\.\d{3}) (\d+) (\d+)", t)
                if m: row = {"name": m[1], "pct": m[2], "w": int(m[3]), "l": int(m[4])}
                else:
                    m = re.fullmatch(r"(.+?) (\d+)", t)
                    if not m: stop(f"p. {page}: {cur['title']}: row not read: {t!r}")
                    row = {"name": m[1], "games": int(m[2])}
            if row["name"] == "Totals": cur["totals"] = row
            else:
                if "inactive" in cur: row["inactive"] = True
                cur["rows"].append(row)
    for t in out: t.pop("inactive", None)
    return out


def averages(pdf):
    """p. 185: the eight Finals average and percentage lists, two columns of four."""
    out = []
    foot = [l["words"][0]["top"] for l in lines(pdf.pages[184]) if l["text"].startswith("MOST SEASONS PLAYED")]     # three "most" lists under the averages (already in src/data)
    if len(foot) != 1: stop("p. 185: the line of 'most' titles under the averages was not found")
    for x0, x1 in ((0, 215), (215, 10000)):
        cur = None
        for l in lines(pdf.pages[184], x0, x1, top1=foot[0] - 2):
            t = l["text"]
            if t.isupper() and t.startswith("HIGHEST"): cur = {"title": t, "page": 185, "min": None, "cols": None, "rows": []}; out.append(cur); continue
            if t == "CAREER LEADERS BY CATEGORY": continue
            if t.startswith("(") and t.endswith(")"):
                if cur is None: stop(f"p. 185: a note before any title: {t!r}")
                cur["min"] = t[1:-1]; continue
            if cur is None: stop(f"p. 185: a line before any title: {t!r}")
            if t.startswith("Player"): cur["cols"] = t.split()[1:]; continue
            m = re.fullmatch(r"(.+?)((?: [\d.,]+)+)", t)
            if not m or cur["cols"] is None: stop(f"p. 185: {cur['title']}: row not read: {t!r}")
            nums = [float(x) if "." in x else int(x.replace(",", "")) for x in m[2].split()]
            if len(nums) != len(cur["cols"]): stop(f"p. 185: {cur['title']}: {len(nums)} numbers for {len(cur['cols'])} columns: {t!r}")
            cur["rows"].append({"name": m[1], "values": nums})
    if len(out) != 8: stop(f"p. 185: {len(out)} lists, not eight")
    return out


def main():
    pdf = pdfplumber.open(sys.argv[1])
    out = {"source": "NBA Guide 2026-27, pp. 179-180 (Finals results), 185 (career averages and percentages), 187 (all-time team records), 188 (coaching rankings): through the 2026 Finals", "through": 2026,
           "results": results(pdf), "averages": averages(pdf), "standings": tables(pdf, 187, ((0, 215), (215, 10000))),
           "coaches": tables(pdf, 188, ((0, 215), (215, 10000)), captions=("Phil Jackson’s career", "record is"))}
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
