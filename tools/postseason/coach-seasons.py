#!/usr/bin/env python3
"""
Every head coach's NBA seasons, from the team-by-team year-by-year records of the NBA Guide 2026-27 (pp. 270-1010)
(0.302.0). Each team's page lists a season, its coach or coaches (a mid-season change prints each with his record) and
the finish; a season counts for every coach printed on it. ABA seasons (Denver, Indiana, San Antonio and the Nets
before 1976-77) are left out, so a count is of NBA seasons, as the Finals Guide counts "seasons as NBA head coach".

    pdftotext -layout 2026-27-NBA-Guide.pdf guide.txt
    python3 tools/postseason/coach-seasons.py guide.txt > src/data/nba-coach-seasons-2026-27.json

Stops if a team page is read with no season lines or if fewer than 400 coaches come out.
"""
import collections, json, re, sys

ABA = {"DENVER NUGGETS", "INDIANA PACERS", "SAN ANTONIO SPURS", "BROOKLYN NETS"}
# the 30 clubs of today; a club that folded has a page of a season or a few and no Totals line, so its list ends at the page's foot
NOW = {"ATLANTA HAWKS", "BOSTON CELTICS", "BROOKLYN NETS", "CHARLOTTE HORNETS", "CHICAGO BULLS", "CLEVELAND CAVALIERS", "DALLAS MAVERICKS",
       "DENVER NUGGETS", "DETROIT PISTONS", "GOLDEN STATE WARRIORS", "HOUSTON ROCKETS", "INDIANA PACERS", "LA CLIPPERS", "LOS ANGELES LAKERS",
       "MEMPHIS GRIZZLIES", "MIAMI HEAT", "MILWAUKEE BUCKS", "MINNESOTA TIMBERWOLVES", "NEW ORLEANS PELICANS", "NEW YORK KNICKS",
       "OKLAHOMA CITY THUNDER", "ORLANDO MAGIC", "PHILADELPHIA 76ERS", "PHOENIX SUNS", "PORTLAND TRAIL BLAZERS", "SACRAMENTO KINGS",
       "SAN ANTONIO SPURS", "TORONTO RAPTORS", "UTAH JAZZ", "WASHINGTON WIZARDS"}
NAME = r"([A-Z][A-Za-z.'’ -]+?)(?: \(\d+-\d+\)|\s{2,}|\t|$)"

def read(lines):
    seasons, teams = collections.defaultdict(set), collections.Counter()
    team = cur = None
    queue = []
    def add(name, season):
        name = name.strip()
        if len(name.split()) < 2 or re.search(r"\d", name) or name.isupper(): return   # a page's running head is in capitals
        if team in ABA and "1967-68" <= season < "1976-77": return      # the ABA's nine seasons; the first Denver Nuggets (1949-50) were an NBA club
        seasons[name].add((season, team)); teams[team] += 1
    for i, l in enumerate(lines):
        if team and (re.match(r"^\s*Totals\b", l) or (team not in NOW and re.match(r"^\s*– \d+ –\s*$", l))):
            team, cur, queue = None, None, []      # the end of a team's list
            continue
        h = re.match(r"^\s*([A-Z][A-Z .0-9’']+[A-Z])\s*$", l)
        if h and i + 1 < len(lines) and "YEAR-BY-YEAR" in lines[i + 1]:
            team, cur, queue = h.group(1).strip(), None, []
            teams[team] += 0
            continue
        m = re.match(r"^(\d{4})-(\d{2})[*^+#~†‡§]*\s*(.*)$", l)
        if m and team:
            cur, rest = f"{m.group(1)}-{m.group(2)}", m.group(3)
            n = re.match(NAME, rest)
            if n and rest.strip(): add(n.group(1), cur); queue = []
            else: queue.append(cur)        # the coach is printed on a line below (two seasons can share the layout)
            continue
        c = re.match(r"^\s{6,16}" + NAME, l)
        if c and cur and team: add(c.group(1), queue.pop(0) if queue else cur)
    return seasons, teams

if __name__ == "__main__":
    seasons, teams = read(open(sys.argv[1], encoding="utf-8").read().split("\n"))
    empty = [t for t, n in teams.items() if n == 0]
    if empty: sys.exit(f"team pages with no season lines: {empty}")
    if len(seasons) < 300: sys.exit(f"only {len(seasons)} coaches read")
    missing = NOW - set(teams)
    if missing: sys.exit(f"no page read for {sorted(missing)}")
    out = {"source": "NBA 2026-27 Guide, team-by-team year-by-year records (pp. 270-1010), read by tools/postseason/coach-seasons.py; NBA seasons only (ABA seasons left out)",
           "teams": len(teams), "coaches": {k: [list(x) for x in sorted(v)] for k, v in sorted(seasons.items())}}
    json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    print()
