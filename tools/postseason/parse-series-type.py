#!/usr/bin/env python3
"""
The records "by series type" as the NBA printed them before the 2026 postseason (0.280.0):
the 2026 NBA Finals Guide (6/2/26), pp. 32-39, and the 2026 NBA Playoff Guide (4/20/26), pp. 66-77 (playoffs) and 89-96 (Finals).

  python3 tools/postseason/parse-series-type.py <Finals guide.pdf> <Playoff guide.pdf> > src/data/nba-series-type-guides-2026.json

Why: the NBA Guide's record book (printed after the 2026 postseason) carries the same lists on pp. 234-242 and 253-260
(tools/parse-record-book.py reads them). These two guides are the same lists one postseason earlier, in another layout, from
another file, so they check that reading line for line, and what differs is what 2026 changed (tests/run.js holds the check).

How a page is read: by where the words sit (pdfplumber), never from a text extract.
  - letter pages, two columns split at the middle; the left column is read top to bottom, then the right;
  - the band heading in 22-point type names the side ("PLAYER, SERIES" / "TEAM, SERIES"); a page with any other heading stops the run;
  - a 12-point line is a record's name; a line in brackets under it is a note ("(Minimum: 4 FGM per game)" is kept, "(... have
    been compiled since ...)" is not); "4-game series" opens a list, and may carry its own minimum ("(Minimum: 20 3PA)");
  - a line "value—holder" is an entry, a line with no value is a tie with the entry above;
  - one long list of ties is set in two runs side by side inside a column (Fewest disqualifications): the second run is read
    after the first;
  - 6-point type is a photograph's credit; the page number sits at 778 and is cut.
A line that is none of these stops the run. The Finals lists are printed in both guides; they must be the same in both.
"""
import sys, re, json, logging
import pdfplumber

logging.disable(logging.CRITICAL)   # pdfminer complains about a colour space on every page of these two files
VALUE = re.compile(r"^([\d,]+(?:\.\d+)?|\.\d+)\s*[—–]\s*(.*)$")
YEAR = r"(19[4-9]\d|20[0-2]\d)"

def rows_of(words, tol=2.5):
    words = sorted(words, key=lambda w: (w["top"], w["x0"])); rows = []
    for w in words:
        if rows and abs(w["top"] - rows[-1][0]) <= tol: rows[-1][1].append(w)
        else: rows.append([w["top"], [w]])
    return [(t, sorted(ws, key=lambda w: w["x0"])) for t, ws in rows]

def page_lines(pg):
    """Every line of a page: { top, x0, size, text, col } with col -1 for the band heading, 0 and 1 for the columns."""
    ws = [w for w in pg.extract_words(x_tolerance=1.5, y_tolerance=2, extra_attrs=["size"]) if 0 <= w["x0"] <= pg.width and 55 <= w["top"] <= 774 and w["size"] >= 7.5]
    out = []
    for t, r in rows_of([w for w in ws if w["size"] >= 20]):
        out.append({"top": t, "x0": r[0]["x0"], "size": r[0]["size"], "text": " ".join(w["text"] for w in r), "col": -1})
    mid = pg.width / 2
    for c, (lo, hi) in enumerate(((0, mid - 2), (mid - 2, pg.width + 1))):
        for t, r in rows_of([w for w in ws if w["size"] < 20 and lo <= w["x0"] < hi]):
            runs, cur = [], [r[0]]   # two things set side by side in one column are 12 points or more apart
            for w in r[1:]:
                if w["x0"] - cur[-1]["x1"] > 12: runs.append(cur); cur = [w]
                else: cur.append(w)
            runs.append(cur)
            for run in runs: out.append({"top": t, "x0": run[0]["x0"], "size": run[0]["size"], "text": " ".join(w["text"] for w in run), "col": c})
    return out

def clean(t):
    """The extract sets a period apart from its word ("vs .", "L .A .", " .250"): put it back. Nothing else is changed."""
    t = re.sub(r"\s+\.", ".", t)
    t = re.sub(r"\s+", " ", t).strip()
    return re.sub(r"^(\S*[—–])\s+", r"\1", t)

SETS = [("Finals guide", 0, "Finals", "player", 32, 34), ("Finals guide", 0, "Finals", "team", 35, 39),
        ("Playoff guide", 1, "Playoffs", "player", 66, 70), ("Playoff guide", 1, "Playoffs", "team", 71, 77),
        ("Playoff guide", 1, "Finals", "player", 89, 91), ("Playoff guide", 1, "Finals", "team", 92, 96)]

def read(pdfs):
    out, slips = [], []
    for src, pi, book, side, a, b in SETS:
        title = note = cur = None; topen = False
        for n in range(a, b + 1):
            L = page_lines(pdfs[pi].pages[n - 1])
            band = [l for l in L if l["col"] == -1]
            want = "PLAYER, SERIES" if side == "player" else "TEAM, SERIES"
            if not band or band[0]["text"] != want: sys.exit(f"{src} p. {n}: the page is headed {band and band[0]['text']!r}, not {want!r}")
            for c in (0, 1):
                col = sorted([l for l in L if l["col"] == c], key=lambda l: l["top"])
                body = [l["x0"] for l in col if abs(l["size"] - 9) < 0.3 and not l["text"].lstrip().startswith("(")]
                if not body: continue
                left = min(body)
                blocks, blk = [], []   # a record's name and everything under it
                for l in col:
                    if l["size"] >= 11.5 and blk and not blk[-1]["size"] >= 11.5: blocks.append(blk); blk = []
                    blk.append(l)
                blocks.append(blk)
                seq = []
                for blk in blocks:
                    second = [l for l in blk if l["size"] < 11.5 and not l["text"].lstrip().startswith("(") and l["x0"] > left + 120]
                    ids = {id(l) for l in second}
                    seq += [l for l in blk if id(l) not in ids] + second
                for l in seq:
                    t = clean(l["text"]); where = f"{src} p. {n}, {book} {side}, under {title!r}"
                    if l["size"] >= 11.5:
                        title, note, topen, cur = (f"{title} {t}" if topen else t), None, True, None; continue
                    if t.startswith("("):
                        m = re.fullmatch(r"\(\s*[Mm]inimum: (.+)\)", t)
                        if m: note = m.group(1)
                        elif "compiled since" not in t: sys.exit(f"{where}: a note not understood: {t}")
                        continue
                    m = re.fullmatch(r"([2-7])-game series(?: \((?:[Mm]inimum:? )?(.+)\))?", t)
                    if m:
                        if title is None: sys.exit(f"{where}: a series length with no record above it: {t}")
                        topen = False
                        cur = {"from": src, "page": n, "book": book, "side": side, "stat": title.capitalize(), "games": int(m.group(1)), "note": m.group(2) or note, "entries": []}
                        out.append(cur); continue
                    if title is None and re.match(r"^(Throughout the NBA records sections|games and seasons before 1954-55)", t): continue
                    if cur is None: sys.exit(f"{where}: a line under no series length: {t}")
                    m = VALUE.match(t)
                    holder = (m.group(2) if m else t).strip()
                    if m and holder.endswith(":"): cur["entries"].append([m.group(1), holder]); continue   # "2—Has happened 25 times. Most recent:"
                    y = re.search(rf"(,\s*|\s+){YEAR}$", holder)
                    if not y: sys.exit(f"{where}: not a holder and a year: {t}")
                    if y.group(1) != ", ":   # the guide's own slip: the comma or the space before the year is missing
                        slips.append(f"{src} p. {n}: \"{t}\""); holder = holder[:y.start()] + ", " + y.group(2)
                    if not m and not cur["entries"]: sys.exit(f"{where}: a tie with nothing to tie: {t}")
                    if not m and cur["entries"][-1][1].endswith(":"): cur["entries"][-1][1] += " " + holder
                    else: cur["entries"].append([m.group(1) if m else cur["entries"][-1][0], holder])
    return out, slips

if __name__ == "__main__":
    lists, slips = read([pdfplumber.open(sys.argv[1]), pdfplumber.open(sys.argv[2])])
    key = lambda r: (r["side"], r["stat"], r["games"])
    twice = {key(r): r for r in lists if r["from"] == "Playoff guide" and r["book"] == "Finals"}
    once = {key(r): r for r in lists if r["from"] == "Finals guide"}
    if set(twice) != set(once): sys.exit(f"the Finals lists of the two guides are not the same set: {sorted(set(twice) ^ set(once))[:5]}")
    differ = [k for k in once if once[k]["entries"] != twice[k]["entries"] or once[k]["note"] != twice[k]["note"]]
    if differ: sys.exit(f"{len(differ)} Finals lists differ between the two guides: {differ[:5]}")
    keep = [r for r in lists if not (r["from"] == "Playoff guide" and r["book"] == "Finals")]
    for r in keep:
        if r["book"] == "Finals": r["alsoOn"] = f"Playoff guide p. {twice[key(r)]['page']}"
    doc = {
        "source": "2026 NBA Finals Guide (6/2/26), pp. 32-39, and 2026 NBA Playoff Guide (4/20/26), pp. 66-77: records by series type, as printed (tools/postseason/parse-series-type.py)",
        "through": {"Playoffs": "the 2025 playoffs", "Finals": "the 2025 Finals"},
        "printedTwice": f"the {len(once)} Finals lists are also on pp. 89-96 of the Playoff guide, the same line for line",
        "printSlips": slips,
        "lists": keep,
    }
    head = json.dumps({k: v for k, v in doc.items() if k != "lists"}, ensure_ascii=False, indent=1)
    sys.stdout.write(head[:-2] + ',\n "lists": [\n' + ",\n".join(json.dumps(r, ensure_ascii=False) for r in keep) + "\n ]\n}\n")
    sys.stderr.write(f"{len(keep)} lists ({len(once)} Finals, {len(keep) - len(once)} Playoffs), {sum(len(r['entries']) for r in keep)} entries; {len(slips)} print slips\n")
