#!/usr/bin/env python3
"""
The NBA Guide's record book (2026-27 NBA Guide, pp. 198-268) as lines of text in the page's own order (0.278.0).

  python3 tools/record-book-lines.py <guide.pdf> [first page] [last page] > lines.txt     (pdfplumber; pages default 198 268)
  python3 tools/parse-record-book.py lines.txt > src/data/nba-record-book-2026-27.json

Why: the book was first read from `pdftotext`'s reading-order text, which does not always follow the page's columns. A record
that starts at the foot of one column and runs on at the top of the next could lose its last lines to whatever record came
before them in that text (found by counting the Play-In records from the games, 0.277.0). This reads each page by where the
words sit instead:
  - the running head ("Records: Play-In Tournament") and the page number are cut by height;
  - a heading set across the whole page (a book's title, PLAYER RECORDS, TEAM RECORDS) splits the page into bands;
  - in each band the columns are found from the empty strips between them (two on most pages, three in the All-Star book,
    one for a paragraph that runs the page's width), and read left to right, each from top to bottom.
The lines are what parse-record-book.py already reads; nothing about what a title, a value or a tie is changes here.
A band whose columns cannot be told (an empty strip where none should be, or none where one should be) is printed to stderr.
"""
import sys, re, pdfplumber

TOP, FOOT = 24, 612          # the running head sits at 9, the page number at 618
GUTTER = 4.5                 # an empty strip at least this wide, between the margins, is a gap between columns

def lines_of(words, tol=2.5):
    words = sorted(words, key=lambda w: (w["top"], w["x0"]))
    rows = []
    for w in words:
        if rows and abs(w["top"] - rows[-1][0]) <= tol: rows[-1][1].append(w)
        else: rows.append([w["top"], [w]])
    return [(t, sorted(ws, key=lambda w: w["x0"])) for t, ws in rows]

JOINED = []

def text_of(ws):
    """A line's words as text. A capital set a little apart from the rest of its word ("W ilt Chamberlain", after a dash) is
    put back on it."""
    out = []
    for i, w in enumerate(ws):
        prev = ws[i - 1] if i else None
        if prev is not None and len(prev["text"]) == 1 and prev["text"].isupper() and w["text"][:1].islower() and w["x0"] - prev["x1"] <= 3: out[-1] += w["text"]
        elif prev is not None and prev["text"][-2:-1] in ("—", "–") and prev["text"][-1:].isupper() and w["text"][:1].islower() and w["x0"] - prev["x1"] <= 3: out[-1] += w["text"]
        elif prev is not None and re.search(r"(^|[—–])\d+$", prev["text"]) and w["text"].rstrip(".,;").isdigit() and w["x0"] - prev["x1"] <= 3.2:
            JOINED.append(f'{prev["text"]} {w["text"]}'); out[-1] += w["text"]   # a 1 set apart from its number ("198 1", "1 00 times")
        else: out.append(w["text"])
    return " ".join(out)

def gutters(words, lo=60, hi=380):
    """The empty strips between columns: x ranges no word covers."""
    cover = sorted((w["x0"], w["x1"]) for w in words)
    gaps, edge = [], None
    for a, b in cover:
        if edge is not None and a - edge >= GUTTER and lo < edge and a < hi: gaps.append((edge, a))
        edge = b if edge is None else max(edge, b)
    return gaps

def stream(doc, first, last, log=lambda s: None):
    """Every line of the pages, in the page's own order: { page, text, x0, size, wide }."""
    for n in range(first, last + 1):
        pg = doc.pages[n - 1]
        words = [w for w in pg.extract_words(x_tolerance=1.5, y_tolerance=2, extra_attrs=["size", "upright"]) if w["upright"] and TOP <= w["top"] <= FOOT]
        # a photograph: the words on it, or in the 20 points under it, are its caption, not the book
        for im in pg.images:
            if im["x1"] - im["x0"] < 60 or im["bottom"] - im["top"] < 60: continue
            cap = [w for w in words if w["x1"] > im["x0"] and w["x0"] < im["x1"] and im["top"] - 2 <= w["top"] <= im["bottom"] + 20]
            if cap:
                log(f"p{n}: a photograph; its caption is left out: {' '.join(w['text'] for w in cap)[:90]}")
                words = [w for w in words if not any(w is c for c in cap)]
        if not words: continue
        mid = pg.width / 2
        wide = []   # headings set across the page: large type that straddles the middle
        for t, ws in lines_of([w for w in words if w["size"] >= 11]):
            runs, cur = [], [ws[0]]
            for w in ws[1:]:
                if w["x0"] - cur[-1]["x1"] <= 14: cur.append(w)
                else: runs.append(cur); cur = [w]
            runs.append(cur)
            for r in runs:
                if r[0]["x0"] < mid - 8 and r[-1]["x1"] > mid + 8: wide.append((t, r))
        wide_ids = {id(w) for _, r in wide for w in r}
        body = [w for w in words if id(w) not in wide_ids]
        cuts = [TOP - 1] + [t for t, _ in wide] + [FOOT + 1]
        page_gaps = gutters(body)
        for i in range(len(cuts) - 1):
            if i > 0:
                r = wide[i - 1][1]
                yield {"page": n, "text": text_of(r), "x0": r[0]["x0"], "size": r[0]["size"], "wide": True}
            band = [w for w in body if cuts[i] - (0 if i == 0 else 3) < w["top"] < cuts[i + 1] - (3 if i < len(cuts) - 2 else 0)]
            if not band: continue
            rows, gaps = lines_of(band), gutters(band)
            if len(rows) < 8 and page_gaps and [round(a) for a, _ in gaps] != [round(a) for a, _ in page_gaps]:
                # a short band: its own empty strips can be chance; the page's are used where no word of the band lies across them
                gaps = [g for g in page_gaps if not any(w["x0"] < g[1] - 0.5 and w["x1"] > g[0] + 0.5 for w in band)]
            log(f"p{n} {round(cuts[i])}-{round(cuts[i + 1])}: {len(gaps) + 1} columns {[(round(a), round(b)) for a, b in gaps]}, {len(rows)} lines")
            if len(gaps) > 2: log(f"p{n} band {round(cuts[i])}-{round(cuts[i + 1])}: TOO MANY EMPTY STRIPS")
            bounds = [0] + [(a + b) / 2 for a, b in gaps] + [pg.width + 1]
            for c in range(len(bounds) - 1):
                col = [w for w in band if bounds[c] <= w["x0"] < bounds[c + 1]]
                if not col: continue
                for t, ws in lines_of(col):
                    yield {"page": n, "text": text_of(ws), "x0": ws[0]["x0"], "size": ws[0]["size"], "wide": False}

if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    first, last = (int(args[1]), int(args[2])) if len(args) > 2 else (198, 268)
    doc = pdfplumber.open(args[0])
    log = (lambda s: sys.stderr.write(s + "\n")) if "-v" in sys.argv else (lambda s: sys.stderr.write(s + "\n") if ("photograph" in s or "TOO MANY" in s) else None)
    for l in stream(doc, first, last, log): print(l["text"])
    if JOINED: sys.stderr.write(f"numbers put back together ({len(JOINED)}): {', '.join(JOINED)}\n")
