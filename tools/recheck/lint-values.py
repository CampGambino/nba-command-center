#!/usr/bin/env python3
"""
Values that look like two things read as one (0.307.0). The page-against-data match (reconcile.py) cannot see these: every
word and number of "Harrison Barnes (Sacramento)    2022-23 — Brook Lopez" is on the page.
  python3 tools/recheck/lint-values.py src/data/*.json
Flags a text value that holds a column gap (three spaces or a tab), a season and a dash inside it, or, under a key that
names a person or a team (name, player, coach, winner, loser, team), a year or a run of digits, a heading in capitals
or a percent sign ("Boston 3-POINT FIELD GOAL PERCENTAGE"), or, in a team, a comma ("Boston Mel Hutchins, Milwaukee").
"""
import sys, re, json, gzip

WHO = re.compile(r"^(name|player|coach|winner|loser|team|mvp)$")
def walk(node, path=()):
    if isinstance(node, dict):
        for k, v in node.items(): yield from walk(v, path + (k,))
    elif isinstance(node, list):
        for i, v in enumerate(node): yield from walk(v, path + (i,))
    elif isinstance(node, str): yield path, node

def why(path, s):
    if re.search(r"\S\s{3,}\S|\t", s): return "a column gap inside the value"
    if re.search(r"\d{4}-\d{2} [—–-] [A-Z]", s) and not re.match(r"^[A-Z][^,]*, .*\d{4}-\d{2}", s): return "a season and a dash inside the value"
    key = next((k for k in reversed(path) if isinstance(k, str)), "")
    if WHO.match(key) and re.search(r"\d{3,}|[—–]", s): return "a number or a dash in a name"
    if WHO.match(key) and re.search(r"%|\b[A-Z]{5,}\b", s) and not s.isupper(): return "a heading in a name"
    if key == "team" and re.search(r", [A-Z]", s): return "two things in a team's name"
    return None

n = 0
for f in sys.argv[1:]:
    try:
        with (gzip.open if f.endswith(".gz") else open)(f, "rt", encoding="utf-8") as h: data = json.load(h)
    except Exception as e:
        print(f"{f}: not read ({e})"); continue
    for path, s in walk(data):
        w = why(path, s)
        if w:
            n += 1
            print(f"{f.split('/')[-1]}  {'.'.join(map(str, path))[-60:]}  [{w}]  {s[:140]!r}")
print(f"{n} flagged")
