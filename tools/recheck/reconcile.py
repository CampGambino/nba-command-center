#!/usr/bin/env python3
"""
A second look at what was read from a PDF, made without the readers (0.307.0).
  pdftotext -layout guide.pdf guide.txt
  python3 tools/recheck/reconcile.py guide.txt "<pages>" <data.json[#a.b]> [more data files] [--skip key,key] [--show N] [--json]
      pages  "158-159,166" : the PDF pages the data files were read from
      #a.b   only that part of the file (careers.playoffs)

It does not know a page's columns, tables or headings. It takes every number and every word printed on the pages and
every number and word in the data files, and asks:
  1. page -> data   a number of three or more digits (or a decimal) that is printed and is nowhere in the data. A missed
                    row shows as a line whose numbers are all unexplained.
  2. data -> page   a number or word in the data that is printed nowhere on those pages (a misread).
  3. runs           every printed run of numbers, with the words before it or after it ("Kevin Durant 171 1,691 29.3",
                    "1961-62 50.4 Wilt Chamberlain"), should be a row of the data: a row holding one of those words and
                    at least half of those numbers (a file may keep fewer columns than the page prints). This is the
                    check on lists whose values are small numbers. A table that was never read shows as a block of them.
  4. more than held the same name with the same number printed more times than rows hold it.
  5. rows           each row of the data should sit on one printed line, or on a line and the one beside it. Only a guide
                    to where to look: a row that wraps, or whose team is held as a code, fails here and is right.
What it cannot see: a value that is two things read as one, since every word of it is on the page (tools/recheck/
lint-values.py looks for those), and a right number on the wrong row of the same line.
Small whole numbers (one or two digits) are too common to place, so they are only counted: printed N times, held N times.

A number is compared by its value ("12,446" is 12446, ".746" is 0.746, "28.0" is 28). A date in the data
(2016-06-15) explains the printed month, day and year in any of the forms the guides use.
"""
import sys, re, json, gzip, collections, unicodedata

NUM = re.compile(r"(?<![A-Za-z])(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?![A-Za-z])")
WORD = re.compile(r"[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’]*")
ISO = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
MONTHS = "january february march april may june july august september october november december".split()

TEAMS = {"ATL": "atlanta hawks", "BOS": "boston celtics", "BKN": "brooklyn nets", "CHA": "charlotte hornets", "CHI": "chicago bulls",
         "CLE": "cleveland cavaliers", "DAL": "dallas mavericks", "DEN": "denver nuggets", "DET": "detroit pistons",
         "GSW": "golden state warriors", "HOU": "houston rockets", "IND": "indiana pacers", "LAC": "la los angeles clippers",
         "LAL": "la los angeles lakers", "MEM": "memphis grizzlies", "MIA": "miami heat", "MIL": "milwaukee bucks",
         "MIN": "minnesota timberwolves", "NOP": "new orleans pelicans", "NYK": "new york knicks", "OKC": "oklahoma city thunder",
         "ORL": "orlando magic", "PHI": "philadelphia ers sixers", "PHX": "phoenix suns", "POR": "portland trail blazers",
         "SAC": "sacramento kings", "SAS": "san antonio spurs", "TOR": "toronto raptors", "UTA": "utah jazz", "WAS": "washington wizards"}
FOOT = re.compile(r"^\s*[–-]\s*\d+\s*[–-]\s*$")           # "– 127 –": the printed page number

def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).replace("’", "'").lower()

def numval(tok):
    t = tok.replace(",", "")
    if not t or t == ".": return None
    try: v = float(t)
    except ValueError: return None
    return str(int(v)) if v == int(v) else repr(round(v, 6))

LEADER = re.compile(r"\.{2,}|(?:\. ){2,}(?:\.(?=\d))?")               # "James.........12,446": the dots are not a decimal point

def tokens(text):
    """-> (numbers, words): every number (by value) and every word (folded) of a piece of text, in order."""
    nums, words = [], []
    text = LEADER.sub(lambda m: " " * len(m.group(0)), text)
    for m in NUM.finditer(text):
        if m.group(0):
            v = numval(m.group(0))
            if v is not None: nums.append((v, m.group(0)))
    for m in WORD.finditer(text):
        w = fold(m.group(0)).strip("'")
        if w: words.append(w)
    return nums, words

def strong(raw):
    """A printed number that can be placed: three or more digits, or a decimal."""
    return "." in raw or len(raw.replace(",", "")) >= 3

def walk(node, skip, path=()):
    """Every scalar of the data with its path; keys are scalars too (many files are keyed by name or season)."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k in skip: continue
            yield path, k, True
            yield from walk(v, skip, path + (k,))
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk(v, skip, path + (i,))
    elif node is not None and not isinstance(node, bool):
        yield path, node, False

def rows_of(node, skip, path=(), limit=40):
    """Rows: every list or object that holds up to 40 values, whatever is nested in it ({name, values: [...]} is one row),
    with the key it sits under (many files are keyed by a name). Returns the values of the node's whole subtree."""
    if not isinstance(node, (dict, list)):
        return [] if node is None or isinstance(node, bool) else [node]
    items = [(k, v) for k, v in node.items() if k not in skip] if isinstance(node, dict) else list(enumerate(node))
    mine, rows = [], []
    for k, v in items:
        sub = yield from rows_of(v, skip, path + (k,), limit)
        mine += sub
    if 2 <= len(mine) <= limit:
        yield path, mine + ([path[-1]] if path and isinstance(path[-1], str) else [])
    return mine

TOKEN = re.compile(r"(?P<n>(?<![A-Za-z\d])(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?![A-Za-z]))|(?P<w>[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’]*)")

def records(line):
    """A printed line as runs of numbers, each with the words before it and the words after it:
    "Kevin Durant  171  1,691  29.3" and "1961-62  50.4  Wilt Chamberlain, Philadelphia" both give one."""
    line = LEADER.sub(lambda m: " " * len(m.group(0)), line)
    runs = []                                                   # [kind, [tokens]]
    for m in TOKEN.finditer(line):
        if m.group("w"): kind, tok = "w", fold(m.group("w")).strip("'")
        elif m.group("n"):
            kind, tok = "n", numval(m.group("n"))
            if tok is None: continue
        else: continue
        if runs and runs[-1][0] == kind: runs[-1][1].append(tok)
        else: runs.append([kind, [tok]])
    out = []
    for i, (kind, toks) in enumerate(runs):
        if kind != "n": continue
        before = runs[i - 1][1] if i > 0 else []
        after = runs[i + 1][1] if i + 1 < len(runs) else []
        out.append((before[-4:], toks, after[:4]))
    return out

def scalar_tokens(v):
    """The numbers and words one data value stands for. A date stands for every way a guide prints it."""
    if isinstance(v, (int, float)):
        out = {numval(repr(v))}
        if isinstance(v, float) and 0 < abs(v) < 1: out.add(numval(repr(round(v * 100, 4))))       # .746 held, 74.6 printed
        if isinstance(v, float) and abs(v) >= 1: out.add(numval(repr(round(v / 100, 6))))            # 74.6 held, .746 printed
        return out, set()
    s = str(v)
    nums, words = set(), set()
    for y, mo, d in ISO.findall(s):
        nums |= {str(int(y)), str(int(mo)), str(int(d)), str(int(y) % 100)}
        words |= {MONTHS[int(mo) - 1], MONTHS[int(mo) - 1][:3], MONTHS[int(mo) - 1][:4]}
    n, w = tokens(ISO.sub(" ", s))
    nums |= {a for a, _ in n}; words |= set(w)
    if s in TEAMS: words |= set(TEAMS[s].split())               # a team held as its code is printed as its city or name
    return nums, words

def pages_arg(s):
    out = []
    for part in s.split(","):
        a, _, b = part.partition("-")
        out += list(range(int(a), int(b or a) + 1))
    return out

def load(path):
    op = gzip.open if path.endswith(".gz") else open
    with op(path, "rt", encoding="utf-8") as f: return json.load(f)

def main():
    a = sys.argv[1:]
    opt = {"--path": None, "--skip": "", "--show": "40"}
    flags = set()
    pos = []
    i = 0
    while i < len(a):
        if a[i] in opt: opt[a[i]] = a[i + 1]; i += 2
        elif a[i].startswith("--"): flags.add(a[i]); i += 1
        else: pos.append(a[i]); i += 1
    text, pages, files = pos[0], pos[1], pos[2:]
    skip = set(filter(None, opt["--skip"].split(",")))
    pp = open(text, encoding="utf-8", errors="replace").read().split("\f")
    data = {}
    for f in files:
        path, _, sub = f.partition("#")
        d = load(path)
        for k in sub.split("."):
            if k: d = d[int(k) if isinstance(d, list) else k]
        data[f.split("/")[-1]] = d

    held_n, held_w = collections.Counter(), collections.Counter()
    for _, v, _ in walk(data, skip):
        n, w = scalar_tokens(v)
        for x in n: held_n[x] += 1
        for x in w: held_w[x] += 1

    # the pages
    lines = []                                                      # (page, line number, text, numbers, words)
    for p in pages_arg(pages):
        for j, ln in enumerate(pp[p - 1].split("\n")):
            if ln.strip() and not FOOT.match(ln):
                n, w = tokens(ln)
                lines.append((p, j, ln, n, w))
    printed_n, printed_w = collections.Counter(), collections.Counter()
    for _, _, _, n, w in lines:
        for v, _ in n: printed_n[v] += 1
        for x in w: printed_w[x] += 1

    # 1. page -> data
    missed = []
    tot_strong = hit_strong = 0
    for p, j, ln, n, w in lines:
        sn = [(v, raw) for v, raw in n if strong(raw)]
        tot_strong += len(sn)
        bad_n = [raw for v, raw in sn if v not in held_n]
        hit_strong += len(sn) - len(bad_n)
        bad_w = [x for x in w if len(x) >= 3 and x not in held_w]
        if bad_n: missed.append((p, j, ln, bad_n, bad_w, len(sn), len([x for x in w if len(x) >= 3])))

    # 2. data -> page
    absent = []
    for path, v, is_key in walk(data, skip):
        n, w = scalar_tokens(v)
        if isinstance(v, (int, float)):
            if not (n & set(printed_n)) and (isinstance(v, float) or abs(v) >= 100): absent.append((path, v))
        else:
            nn, ww = tokens(ISO.sub(" ", str(v)))
            bn = [raw for x, raw in nn if strong(raw) and x not in printed_n]
            bw = [x for x in ww if len(x) >= 4 and x not in printed_w]
            if bn or (bw and not is_key and len(bw) * 2 >= len([x for x in ww if len(x) >= 4])): absent.append((path, v))

    # 5. rows
    by_num = collections.defaultdict(set)
    for idx, (p, j, ln, n, w) in enumerate(lines):
        for v, _ in n: by_num[v].add(idx)
        for x in w: by_num["w:" + x].add(idx)
    rows = bad_rows = 0
    loose = []
    for path, own in rows_of(data, skip):
        need_n, need_w = set(), set()
        for v in own:
            n, w = scalar_tokens(v)
            if isinstance(v, (int, float)):
                if isinstance(v, float) or abs(v) >= 100: need_n.add(frozenset(n))
            elif not ISO.search(str(v)):
                nn, ww = tokens(str(v))
                for x, raw in nn:
                    if strong(raw): need_n.add(frozenset([x]))
                ww = [x for x in ww if len(x) >= 4]
                if ww: need_w.add(ww[-1])
        if not need_n or not need_w: continue
        rows += 1
        cand = None
        for alts in list(need_n) + [frozenset(["w:" + x]) for x in need_w]:
            here = set()
            for x in alts: here |= by_num.get(x, set())
            near = here | {h + 1 for h in here} | {h - 1 for h in here}
            cand = near if cand is None else cand & near
            if not cand: break
        if not cand:
            bad_rows += 1
            loose.append((path, own))

    # 3. runs: every printed "name, numbers" should be a row of the data
    held_rows = collections.defaultdict(list)
    for path, own in rows_of(data, skip):
        rn, rw = collections.Counter(), set()
        for v in own:
            n, w = scalar_tokens(v)
            for x in n: rn[x] += 1
            rw |= w
        for x in rw:
            if len(x) >= 3: held_rows[x].append(rn)
    recs = recs_hit = 0
    orphan = []
    SUFFIX = {"jr", "sr", "ii", "iii", "iv"}
    held_pair = collections.Counter()                           # (word, number) -> rows holding both
    for path, own in rows_of(data, skip):
        rn, rw = set(), set()
        for v in own:
            n, w = scalar_tokens(v)
            rn |= n; rw |= w
        for x in rw:
            for k in rn: held_pair[(x, k)] += 1
    runs = []
    for p, j, ln, n, w in lines:
        for before, nums, after in records(ln):
            if len(nums) == 1 and "." not in nums[0] and len(nums[0]) < 2: continue
            names = [x for x in before + after if len(x) >= 3]
            if not names: continue
            recs += 1
            best = max((sum(1 for k in nums if rn[k] >= 1) for x in names for rn in held_rows.get(x, ())), default=-1)
            if best * 2 >= len(nums) and best >= 1: recs_hit += 1                # the data may keep fewer columns than the page prints
            else: orphan.append((p, j, " ".join(before) + " | " + " ".join(after), nums, "no such name" if best < 0 else f"{best} of {len(nums)} numbers"))
            b = [x for x in before if x not in SUFFIX and len(x) >= 3]
            a = [x for x in after if x not in SUFFIX and len(x) >= 3]
            runs.append((p, j, (b[-1], nums[0]) if b else None, (a[0], nums[-1]) if a else None, " ".join(before) + " | " + " ".join(after), nums))
    # the same name with the same number printed more times than rows hold it: one of the printings has no row
    seen_b, seen_a = collections.Counter(), collections.Counter()
    for r in runs:
        if r[2]: seen_b[r[2]] += 1
        if r[3]: seen_a[r[3]] += 1
    twice = [(p, j, txt, nums, f"printed {max(seen_b[pb] if pb else 0, seen_a[pa] if pa else 0)}, held {max(held_pair[pb] if pb else 0, held_pair[pa] if pa else 0)}")
             for p, j, pb, pa, txt, nums in runs
             if (pb or pa) and all(held_pair[x] < c[x] for x, c in ((pb, seen_b), (pa, seen_a)) if x)
             and any(held_pair[x] for x in (pb, pa) if x)]

    weak_p = sum(c for v, c in printed_n.items() if "." not in v and len(v) <= 2)
    weak_h = sum(c for v, c in held_n.items() if "." not in v and len(v) <= 2)
    res = {"pages": pages, "lines": len(lines), "strong": tot_strong, "explained": hit_strong,
           "missedLines": len(missed), "absent": len(absent), "rows": rows, "looseRows": bad_rows, "records": recs, "recordsHeld": recs_hit, "moreThanHeld": len(twice), "weakPrinted": weak_p, "weakHeld": weak_h}
    if "--json" in flags:
        res["missed"] = [[p, j, ln.strip()[:200], bn, bw] for p, j, ln, bn, bw, _, _ in missed]
        res["absentList"] = [[".".join(map(str, pa)), v] for pa, v in absent]
        res["loose"] = [[".".join(map(str, pa)), own] for pa, own in loose]
        res["orphans"] = orphan
        res["twice"] = twice
        print(json.dumps(res)); return
    print(json.dumps(res))
    show = int(opt["--show"])
    print("\n-- printed, not in the data (page:line  [numbers] [words]  line)")
    for p, j, ln, bn, bw, ns, nw in missed[:show]:
        print(f"{p}:{j} {bn} {bw[:6]} | {re.sub(r'  +', '  ', ln.strip())[:170]}")
    print("\n-- in the data, not printed")
    for pa, v in absent[:show]: print(".".join(map(str, pa))[:70], "=", str(v)[:110])
    print("\n-- rows not on one line")
    for pa, own in loose[:show]: print(".".join(map(str, pa))[:60], "=", str(own)[:140])

if __name__ == "__main__":
    main()
