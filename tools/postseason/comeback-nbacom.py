#!/usr/bin/env python3
"""
The largest deficit each game's winner overcame, from NBA.com's play-by-play (0.311.0).

    python3 tools/postseason/comeback-nbacom.py <work dir> > src/data/boxchecks/playoff-comebacks-nbacom-2026-12-09.json

<work dir> holds games.json ([{id, date, away, home, why}]) and raw/<id>.json.gz (tools/postseason/fetch-nbacom-pbp.mjs).
Each team's score is taken as the most it has reached, as in comeback-check.mjs. A game counts only when its plays end on
a final score the playoff results (src/data/nba-playoff-results-2026-27.json) have for that date. Keeps one row a game
whose winner was down --floor or more (default 14, the Finals list's last value), every game not from 1998-2001 (the
games ESPN's plays could not settle), and the counts. `finals` marks a game of the NBA Finals, by the results.
"""
import gzip, json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
work = sys.argv[1]
floor = int(sys.argv[sys.argv.index("--floor") + 1]) if "--floor" in sys.argv else 14
RES = json.load(open(os.path.join(ROOT, "src", "data", "nba-playoff-results-2026-27.json")))
finals_on, scores_on = set(), {}
for season, L in RES["seasons"].items():
    for s in L:
        for g in s["g"]:
            scores_on.setdefault(g[0], set()).add(tuple(sorted((g[2], g[4]))))
            if s["round"] == "NBA FINALS": finals_on.add(g[0])
rows, groups, bad = [], {}, []
for g in json.load(open(os.path.join(work, "games.json"))):
    D = json.load(gzip.open(os.path.join(work, "raw", g["id"] + ".json.gz"), "rt")); c = {k: i for i, k in enumerate(D["cols"])}
    mh = ma = dh = da = 0; at_h = at_a = None
    for a in D["a"]:
        sh, sa = a[c["scoreHome"]], a[c["scoreAway"]]
        if sh in ("", None) or sa in ("", None): continue
        mh = max(mh, int(sh)); ma = max(ma, int(sa))
        clock = a[c["clock"]].replace("PT", "").replace("M", ":").split(".")[0]
        if ma - mh > dh: dh = ma - mh; at_h = f"period {a[c['period']]}, {clock} left, {ma}-{mh}"
        if mh - ma > da: da = mh - ma; at_a = f"period {a[c['period']]}, {clock} left, {ma}-{mh}"
    k = groups.setdefault(g["why"], {"games": 0, "usable": 0, "most": 0})
    k["games"] += 1
    if tuple(sorted((mh, ma))) not in scores_on.get(g["date"], ()): bad.append(f"{g['date']} {g['away']} @ {g['home']}: plays end {ma}-{mh}, the results have {sorted(scores_on.get(g['date'], []))}"); continue
    k["usable"] += 1
    home_won = mh > ma; down = dh if home_won else da
    k["most"] = max(k["most"], down)
    if down >= floor or g["why"] != "1998-2001":
        rows.append({"date": g["date"], "game": f"{g['away']} @ {g['home']}", "final": f"{ma}-{mh}", "winner": g["home"] if home_won else g["away"], "down": down,
                     "at": at_h if home_won else at_a, "finals": g["date"] in finals_on, "why": g["why"]})
fin = [g for g in json.load(open(os.path.join(work, "games.json"))) if g["why"] == "1998-2001" and g["date"] in finals_on]
json.dump({"_about": "The largest deficit a game's winner overcame, from NBA.com's play-by-play (stats.nba.com playbyplayv3, read 12/9/26 on the user's word; "
                     "tools/postseason/comeback-nbacom.py): the 283 playoff games of 1998-2001, which ESPN has no plays for, the 15 games of 2002-2011 whose ESPN plays could not rule out a "
                     "25-point comeback, and the Finals game of 6/20/2006. Each team's score is taken as the most it has reached; a game counts only when its plays end on the final score in the playoff results.",
           "floor": floor, "groups": groups, "finalsGames1998to2001": len(fin), "notUsable": bad, "rows": sorted(rows, key=lambda r: (-r["down"], r["date"]))}, sys.stdout, ensure_ascii=False, indent=0)
