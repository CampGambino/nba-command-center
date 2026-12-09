#!/usr/bin/env python3
"""
The Finals Guide's lists of people (pp. 65, 70, 71) and the Playoff Guide's three-franchise line (p. 107), laid against
the NBA Guide's year-by-year player rows (0.309.0). The guides print each of these lists once; this is a second look
from another part of the NBA's books, not from the same page.

    python3 tools/postseason/check-title-lists.py <team rows json> [<quarters folder>] > src/data/boxchecks/title-lists-check-2026-12-09.json

With the quarters folder (NBA.com's box scores by game, 1996-97 on; on the PC), a season a man has a line with the champion
that the guide does not count for him also says how many games he played, the date of the last, and how many playoff games
(0.312.0; the user, 12/9: "tyronn lue didn't finish the 1999-2000 season with the Lakers").

<team rows json> is tools/parse-team-rows.py's output (every player's regular-season line with each team, 1946-47 to
2025-26; on the PC as guide-text/team-rows-v5.json, not in the repo). Also reads, from src/data: the playoff results
(each season's champion and Finals), nba-finals-facts.json (the lists as printed), nba-coach-seasons-2026-27.json.

What a row can and cannot show: a player with a regular-season line for the champion that season was on that team that
season. It does not show he was on the roster when the title was won (a player traded or waived in mid-season has a
line too), and a player who appeared only in the playoffs has none. Every such case is listed, never judged.
"""
import collections, json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
sys.path.insert(0, os.path.join(HERE, ".."))
from franchise_names import NAMES as FN      # code -> every name the franchise has had

D = lambda f: json.load(open(os.path.join(ROOT, "src", "data", f)))
ROWS = json.load(open(sys.argv[1]))
RES = D("nba-playoff-results-2026-27.json")
FF = D("nba-finals-facts.json")["tables"]
COACH = D("nba-coach-seasons-2026-27.json")["coaches"]
CODE = {n: c for c, names in FN.items() for n in names}


def key(n):
    n = unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", n)
    return re.sub(r"[^a-z]", "", n)


# season -> champion's franchise code, and the two Finals teams
champ, finals = {}, {}
for season, L in RES["seasons"].items():
    for s in L:
        if s["round"] == "NBA FINALS":
            teams = sorted({x for g in s["g"] for x in (g[1], g[3])})
            champ[season] = s["winner"]; finals[season] = (s["winner"], next(t for t in teams if t != s["winner"]))
season_of = lambda y: f"{y - 1}-{str(y)[2:]}"
# player key -> {season: {franchise codes}}
on = collections.defaultdict(lambda: collections.defaultdict(set))
shown = {}
for r in ROWS:
    c = CODE.get(r["team"])
    if r["team"] == "BALTIMORE BULLETS" and r["season"] < "1955": c = "Baltimore Bullets"      # the first Bullets (champions of 1948), not today's Wizards
    if r["name"].isupper(): continue                                                           # a team's or its opponents' totals
    if c: on[key(r["name"])][r["season"]].add(c); shown.setdefault(key(r["name"]), r["name"])
titles = lambda k: sorted(int(s[:4]) + 1 for s, cs in on.get(k, {}).items() if champ.get(s) in cs)


def years(text):
    out = []
    for a, b in re.findall(r"\b((?:19|20)\d\d)(?:-(\d\d))?\b", text):
        a = int(a); out += list(range(a, (a // 100) * 100 + int(b) + 1)) if b else [a]
    return out


QDIR = sys.argv[2] if len(sys.argv) > 2 else None
def season_games(name, y):
    """-> his games that season in NBA.com's box scores: regular-season games, the last one's date, playoff games"""
    f = os.path.join(QDIR or "", f"quarters-{season_of(y)}.json.gz")
    if not QDIR or not os.path.exists(f): return None
    import gzip
    Q = json.load(gzip.open(f, "rt"))
    ids = {i for i, n in Q["names"].items() if key(n) == key(name)}
    mine = [g for g in Q["games"].values() if ids & set(map(str, g["p"]))]
    reg = sorted(g["d"] for g in mine if g["type"] == "reg")
    return {"year": y, "games": len(reg), "last": reg[-1] if reg else None, "playoffGames": sum(1 for g in mine if g["type"] == "po")}


def person(name, text):
    """-> one checked person: the printed title years against his rows"""
    k, ys = key(name), years(text)
    have = titles(k)
    out_ = {"name": name, "printed": ys, "withChampion": [y for y in ys if y in have], "noRow": [y for y in ys if y not in have],
            "rowNotPrinted": [y for y in have if y not in ys]}
    how = [x for x in (season_games(name, y) for y in out_["rowNotPrinted"]) if x]
    if how: out_["thatSeason"] = how
    return out_


out = {"_about": "The guides' once-printed lists of people laid against the NBA Guide's year-by-year player rows (tools/postseason/check-title-lists.py). "
                 "withChampion: the printed title years in which he has a regular-season line with that season's champion; noRow: printed years with no such line; "
                 "rowNotPrinted: seasons he has a line with the champion that the guide does not count for him (a mid-season move, or a player not on the title roster). "
                 "A line shows he was with the team that season, not that he was on it when the title was won."}

# ---- Finals Guide p. 65: brothers; fathers and sons ----
bro = []
for r in FF["brothers"]["rows"]:
    for name, t in re.findall(r"([A-Z][A-Za-z.' ]+?) \(([^)]*)\)", r["text"]):
        bro.append(person(name.replace("and ", "").strip(), t))
out["brothers"] = {"page": 65, "people": bro}
fs = []
for r in FF["fathersSons"]["rows"]:
    f, so = person(r["father"], r["fatherTeam"]), person(r["son"], r["sonTeam"])
    if key(r["father"]) == key(r["son"]):                                                      # one name key for both: each man's years are the other's "not printed"
        f["rowNotPrinted"] = [y for y in f["rowNotPrinted"] if y not in so["printed"]]; so["rowNotPrinted"] = [y for y in so["rowNotPrinted"] if y not in f["printed"]]
        for x in (f, so):
            x["thatSeason"] = [t for t in x.get("thatSeason", []) if t["year"] in x["rowNotPrinted"]]
            if not x["thatSeason"]: x.pop("thatSeason")
    fs += [f, so]
# the two Matt Guokases share a key: the father's rows are 1946-47, the son's 1966-67 on
out["fathersSons"] = {"page": 65, "people": fs, "note": "The Guokases and the Paytons share a name in the rows: each is told from the other by season."}

# ---- Finals Guide p. 71: champions as both player and head coach ----
pc = [person(r["name"], r["player"]) for r in FF["playerAndCoach"]["rows"]]
won = {key(r["coach"]): r["coach"] for r in FF["coachWait"]["rows"]}       # every head coach with a title (checked against the results in 0.302.0)
listed = {key(r["name"]) for r in FF["playerAndCoach"]["rows"]}
others = [{"coach": n, "rowsWithChampion": titles(k)} for k, n in sorted(won.items()) if k not in listed and titles(k)]
out["playerAndCoach"] = {"page": 71, "people": pc, "championCoaches": len(won),
                         "otherCoachesWithAChampionLine": others}

# ---- Finals Guide p. 70: head coaches in the Finals against a team they played for ----
year_code = {int(s[:4]) + 1: v for s, v in finals.items()}
rows70 = []
for r in FF["coachVsPlayedFor"]["rows"]:
    w, l = year_code[r["year"]]
    k = key(r["coach"])
    seasons_with = {t: sorted(s for s, cs in on.get(k, {}).items() if t in cs and int(s[:4]) + 1 <= r["year"]) for t in (w, l)}
    # the opponent is the Finals team he was not coaching: the one of the two he did not coach that season
    coached = {CODE.get(t) for s, t in COACH.get(r["coach"], []) if s == season_of(r["year"])}
    opp = next((t for t in (w, l) if t not in coached), None)
    rows70.append({"year": r["year"], "coach": r["coach"], "opp": opp, "playedThere": seasons_with.get(opp, [])})
# every Finals coach who has a player line with the other Finals team in an earlier season
found = []
for season, (w, l) in finals.items():
    for name, ss in COACH.items():
        for s, t in ss:
            c = CODE.get(t)
            if s == season and c in (w, l):
                opp = l if c == w else w
                if any(opp in cs and s2 < season for s2, cs in on.get(key(name), {}).items()):
                    found.append((int(season[:4]) + 1, name, opp))
printed70 = {(r["year"], key(r["coach"])) for r in FF["coachVsPlayedFor"]["rows"]}
out["coachVsPlayedFor"] = {"page": 70, "rows": rows70,
                           "countedNotPrinted": sorted([{"year": y, "coach": n, "opp": o} for y, n, o in set(found) if (y, key(n)) not in printed70 and y <= 2025], key=lambda x: -x["year"]),
                           "in2026": sorted([{"year": y, "coach": n, "opp": o} for y, n, o in set(found) if y == 2026], key=lambda x: x["coach"]),
                           "note": "A coach is matched to player lines by name; two seasons' coaches of one team are both tried."}

# ---- Playoff Guide p. 107: titles with three different franchises ----
three = []
for k, ss in on.items():
    fr = collections.defaultdict(list)
    for s, cs in ss.items():
        if champ.get(s) in cs: fr[champ[s]].append(int(s[:4]) + 1)
    if len(fr) >= 3: three.append({"name": shown[k], "franchises": {c: sorted(v) for c, v in sorted(fr.items())}})
out["threeFranchises"] = {"page": 107, "printed": ["Danny Green", "Robert Horry", "LeBron James", "John Salley"], "counted": sorted(three, key=lambda x: x["name"]),
                          "note": "Counted by name: two players of one name in different eras would be joined, and a line with a champion is not always a title."}
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
