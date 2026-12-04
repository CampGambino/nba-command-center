#!/usr/bin/env python3
"""
Printed names that fail to match this season's box-score names (0.231.0; the user, 12/4: "any other discrepancies or full
name suffixes that cause issue?").

    python3 tools/audit-names.py

Reads every name-like string in src/data/*.json(.gz) (the guides' lists, the franchise lists, the Cup guide, the Guide's
year by year) and this season's players (history/results/meta.json), and lists each printed name that is NOT the box
scores' spelling of a current player but looks like one:

    suffix      the same name with or without Jr. / Sr. / II / III / IV   (the Cup guide's "Bobby Portis Jr.")
    first name  the same last name and a related first name               (the Guide's "Nicolas Claxton", "Cam Johnson")
    order       the same words the other way round
    spelling    one letter apart
    letters     a letter that Unicode folding leaves alone (Đ, ø, ł, ı, ß, æ)

Most of what it prints is two different people (Gary Payton and Gary Payton II; Rob Williams of the 1980s and Robert
Williams III): read the list. A pair that is one player goes in SAME_NAME (src/notes/names.js and its twin under
docs/lib) when the first name differs, or SAME_SUFFIX (src/records/guide.js) when only the suffix does. Pairs already
there are left off the list. Run it when a new guide file or a new season's names go in.
"""
import collections, glob, gzip, json, os, re, unicodedata

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cur = json.load(open(os.path.join(R, "history", "results", "meta.json")))["names"]   # id -> box-score name
SUF = re.compile(r"\s+(Jr\.?|Sr\.?|II|III|IV)\s*$", re.I)


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


def bare(n):
    s = SUF.sub("", fold(n).replace("’", "").replace("'", "")).replace(".", "")
    return re.sub(r"\s+", " ", re.sub(r"[^a-zA-Z ]", " ", s)).strip().lower()


def suffix(n):
    m = SUF.search(n)
    return m.group(1).replace(".", "").lower() if m else ""


def pairs(path, const):
    src = open(os.path.join(R, path), encoding="utf8").read()
    m = re.search(const + r" = new Map\(\[(.*?)\]\);", src, re.S)
    return dict(re.findall(r'\["([^"]+)", "([^"]+)"\]', m.group(1))) if m else {}


SAME_NAME = pairs("src/notes/names.js", "SAME_NAME")
SAME_SUFFIX = pairs("src/records/guide.js", "SAME_SUFFIX")


def strict(n):
    b = bare(n)
    k = (SAME_NAME.get(b, b) + " " + suffix(n)).strip()
    return SAME_SUFFIX.get(k, k)


NAME = re.compile(r"^[A-ZÀ-ÖØ-Þ][\w’'.\-]*(?: [A-Za-zÀ-ÿ][\w’'.\-]*){1,3}$", re.U)
printed = collections.defaultdict(set)   # printed name -> files


def walk(o, f):
    if isinstance(o, dict):
        for k, v in o.items():
            if isinstance(k, str) and len(k) < 40 and NAME.match(k):
                printed[k].add(f)
            walk(v, f)
    elif isinstance(o, list):
        for v in o:
            walk(v, f)
    elif isinstance(o, str) and len(o) < 40 and NAME.match(o):
        printed[o].add(f)


for f in sorted(glob.glob(os.path.join(R, "src", "data", "*.json")) + glob.glob(os.path.join(R, "src", "data", "*.json.gz"))):
    if os.path.getsize(f) > 60e6:
        continue
    try:
        walk(json.load(gzip.open(f, "rt") if f.endswith(".gz") else open(f)), os.path.basename(f))
    except Exception as e:   # not JSON: say so and go on
        print("skipped", os.path.basename(f), e)

curS = {strict(n) for n in cur.values()}
curB = collections.defaultdict(list)
byLast = collections.defaultdict(list)
for n in cur.values():
    curB[bare(n)].append(n)
    byLast[bare(n).split(" ")[-1]].append(n)
NICK = {("bub", "carlton"), ("bones", "nahshon"), ("kj", "kenyon"), ("moe", "moritz"), ("mo", "mohamed"), ("herb", "herbert"), ("cam", "cameron"),
        ("nic", "nicolas"), ("ron", "ronald"), ("svi", "sviatoslav"), ("patty", "patrick"), ("lou", "louis"), ("ish", "ishmael"), ("alex", "alexandre"),
        ("nick", "nickeil"), ("bob", "bobby"), ("robert", "bobby"), ("rob", "robert"), ("bobby", "robert"), ("mike", "michael"), ("tony", "anthony"),
        ("jimmy", "james"), ("jim", "james"), ("charlie", "charles"), ("bill", "william"), ("drew", "andrew"), ("andy", "andrew"), ("tre", "trey")}


def related(a, b):
    return a != b and ((len(a) >= 2 and len(b) >= 2 and (a.startswith(b) or b.startswith(a))) or (a, b) in NICK or (b, a) in NICK)


def lev(a, b):
    if abs(len(a) - len(b)) > 2:
        return 9
    p = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        q = [i]
        for j, cb in enumerate(b, 1):
            q.append(min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (ca != cb)))
        p = q
    return p[-1]


out = collections.defaultdict(set)
for N, files in printed.items():
    if strict(N) in curS:
        continue
    b = bare(N)
    toks = b.split(" ")
    if len(toks) < 2:
        continue
    where = ", ".join(sorted(x.replace(".json", "") for x in files))[:140]
    if b in curB:
        for P in curB[b]:
            out["suffix"].add((N, P, where))
        continue
    for P in byLast.get(toks[-1], []):
        if related(toks[0], bare(P).split(" ")[0]):
            out["first name"].add((N, P, where))
    if " ".join(reversed(toks)) in curB:
        out["order"].add((N, curB[" ".join(reversed(toks))][0], where))
    for P in cur.values():
        pb = bare(P)
        if pb[0] == b[0] and pb.split(" ")[-1][0] == toks[-1][0] and 0 < lev(pb, b) <= 1:
            out["spelling"].add((N, P, where))
    if re.search("[ĐđøØłŁıßæÆ]", N):
        out["letters"].add((N, "", where))

print(f"{len(printed)} printed names against {len(cur)} players this season; {len(SAME_NAME) + len(SAME_SUFFIX)} pairs already known")
for kind in ("suffix", "first name", "order", "spelling", "letters"):
    rows = sorted(out.get(kind, []))
    print(f"\n== {kind}: {len(rows)}")
    for N, P, where in rows:
        print(f"   {N} | {P} | {where}")
odd = [n for n in cur.values() if re.search("[ĐđøØłŁıßæÆ]", n)]
two = {k: v for k, v in curB.items() if len(v) > 1}
print(f"\nthis season's names with a letter folding leaves alone: {odd or 'none'}")
print(f"two players this season with one name: {two or 'none'}")
