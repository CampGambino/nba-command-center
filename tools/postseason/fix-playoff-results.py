#!/usr/bin/env python3
"""
The NBA Guide's playoff results (parse-playoff-results.py) checked game by game against the box scores on file, and
mended where they differ (0.306.0).

    python3 tools/postseason/fix-playoff-results.py <printed.json> <quarters folder> <2026 postseason pull> \
        > src/data/nba-playoff-results-2026-27.json

Sources, each matched by the game's date and home team:
  - NBA.com's game log, 1973-74 to 1992-93 (src/data/nba-results-1973-93.json.gz, type 3);
  - NBA.com's play-by-play, 1996-97 to 2025-26 (the quarter box scores on the PC, data/quarters/quarters-<season>.json.gz;
    a game whose file is broken, a team on 0, is left out);
  - ESPN's team schedules, 1993-94 to 2015-16 (src/data/nba-playoffs-older.json.gz), and ESPN's 2026 postseason pull.
NBA.com's numbers decide a score, an overtime or a date where they differ from the guide; a game the guide leaves out
that NBA.com and ESPN both have is added. Where ESPN is the only other source and differs, the guide's number stays
and the difference is listed under `unresolved`. Before 1973-74 there is no box score here: the guide stands alone.
Stops if a series no longer adds up after the mends.
"""
import collections, datetime, glob, gzip, json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
NBACOM = {"CHH": "CHA", "NJN": "BKN", "NOH": "NOP", "SEA": "OKC", "VAN": "MEM", "NOK": "NOP"}
ESPN = {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}


def stop(msg):
    sys.exit(f"fix-playoff-results: {msg}")


def main():
    printed, qdir, pull = sys.argv[1], sys.argv[2], sys.argv[3]
    data = json.load(open(printed))
    nba, log, espn = {}, {}, {}
    for f in sorted(glob.glob(os.path.join(qdir, "quarters-*.json.gz"))):
        for gid, g in json.load(gzip.open(f))["games"].items():
            if g["type"] != "po": continue
            hs, as_ = sum(p[0] for p in g["score"]), sum(p[1] for p in g["score"])
            if not hs or not as_: continue   # a broken file
            nba[(g["d"], NBACOM.get(g["home"], g["home"]))] = (NBACOM.get(g["away"], g["away"]), as_, hs, len(g["score"]) - 4)
    for dt, h, a, hs, as_, t in json.load(gzip.open(os.path.join(ROOT, "src/data/nba-results-1973-93.json.gz")))["games"]:
        if t == 3: log[(dt, h)] = (a, as_, hs, None)
    for dt, h, a, hs, as_ in json.load(gzip.open(os.path.join(ROOT, "src/data/nba-playoffs-older.json.gz")))["games"]:
        espn[(dt, h)] = (a, as_, hs, None)
    for g in json.load(open(pull))["games"]:
        if g["type"] == "play-in": continue
        h, a = ESPN.get(g["home"]["abbr"], g["home"]["abbr"]), ESPN.get(g["away"]["abbr"], g["away"]["abbr"])
        espn[(g["date"], h)] = (a, g["away"]["score"], g["home"]["score"], g["periods"] - 4)
    fixes, unresolved, count = [], [], collections.Counter()
    seen = set()
    for season, L in data["seasons"].items():
        y = int(season[:4])
        for ser in L:
            for g in ser["games"]:
                k = (g["d"], g["fh"])
                official = nba.get(k) or log.get(k)
                other = espn.get(k)
                if not official and not other:
                    # a date the guide has a day off: the same two teams and score a day either side. NBA.com and ESPN
                    # agreeing move it; NBA.com's game log alone (1973-93) is listed and the guide's date kept
                    for dd in (-1, 1):
                        d2 = (datetime.date.fromisoformat(g["d"]) + datetime.timedelta(days=dd)).isoformat()
                        o2, e2 = nba.get((d2, g["fh"])) or log.get((d2, g["fh"])), espn.get((d2, g["fh"]))
                        if not o2 or o2[:3] != (g["fa"], g["as"], g["hs"]): continue
                        if e2 and e2[:3] == o2[:3]:
                            fixes.append({"season": season, "game": f"{g['away']} {g['as']} at {g['home']} {g['hs']}",
                                          "what": "date", "was": g["d"], "now": d2, "by": "NBA.com and ESPN"})
                            g["d"] = d2; k = (d2, g["fh"]); official, other = o2, e2
                        else:
                            unresolved.append({"season": season, "game": f"{g['away']} {g['as']} at {g['home']} {g['hs']}, {g['d']}",
                                               "what": f"date: NBA.com's game log has {d2}"})
                            seen.add((d2, g["fh"]))
                        break
                if y >= 1973 and not official and not other and not any(u["game"].endswith(g["d"]) for u in unresolved):
                    stop(f"{season}: {g['away']} at {g['home']} {g['d']} is in no box score file")
                if official or other: seen.add(k)
                if official:
                    a, as_, hs, ot = official
                    if a != g["fa"]: stop(f"{season} {k}: the road team differs ({a} against {g['fa']})")
                    for field, now in (("as", as_), ("hs", hs)) + ((("ot", ot),) if ot is not None else ()):
                        was = g.get(field, 0)
                        if was != now:
                            agree = other and ((field == "as" and other[1] == now) or (field == "hs" and other[2] == now) or (field == "ot" and other[3] == now))
                            fixes.append({"season": season, "game": f"{g['away']} at {g['home']}, {g['d']}",
                                          "what": {"as": "road score", "hs": "home score", "ot": "overtimes"}[field],
                                          "was": was, "now": now, "by": "NBA.com" + (" and ESPN" if agree else "")})
                            if field == "ot" and not now: g.pop("ot", None)
                            else: g[field] = now
                    count["NBA.com"] += 1
                    if other:
                        count["ESPN"] += 1
                        if other[:3] != (g["fa"], g["as"], g["hs"]) or (other[3] is not None and other[3] != g.get("ot", 0)):
                            unresolved.append({"season": season, "game": f"{g['away']} {g['as']} at {g['home']} {g['hs']}, {g['d']}",
                                               "what": f"ESPN has {other[1]}-{other[2]}" + (f", {other[3]} OT" if other[3] else "")})
                elif other:
                    count["ESPN only"] += 1
                    if other[:3] != (g["fa"], g["as"], g["hs"]) or (other[3] is not None and other[3] != g.get("ot", 0)):
                        if y == 2025 and other[0] == g["fa"]:
                            for field, now in (("as", other[1]), ("hs", other[2]), ("ot", other[3])):
                                if g.get(field, 0) != now:
                                    fixes.append({"season": season, "game": f"{g['away']} at {g['home']}, {g['d']}",
                                                  "what": field, "was": g.get(field, 0), "now": now, "by": "ESPN"})
                                    g[field] = now
                        else:
                            unresolved.append({"season": season, "game": f"{g['away']} {g['as']} at {g['home']} {g['hs']}, {g['d']}",
                                               "what": f"ESPN alone has {other[1]}-{other[2]}"})
    # games the guide leaves out: in NBA.com's files and ESPN's both
    for k, (a, as_, hs, ot) in sorted(nba.items()):
        if k in seen: continue
        e = espn.get(k)
        if not e or e[:3] != (a, as_, hs): stop(f"NBA.com's {k} is not in the guide and ESPN doesn't confirm it")
        dt, h = k
        season = f"{int(dt[:4]) - 1}-{dt[2:4]}"
        L = data["seasons"][season]
        ser = [s for s in L if {g["fh"] for g in s["games"]} == {h, a}]
        if len(ser) != 1: stop(f"{k}: no single series for the missing game")
        ser = ser[0]
        g0 = next(g for g in ser["games"] if g["fh"] == h)
        g1 = next(g for g in ser["games"] if g["fh"] == a)
        new = {"d": dt, "away": g1["home"], "as": as_, "home": g0["home"], "hs": hs, "fa": a, "fh": h}
        if ot: new["ot"] = ot
        ser["games"].append(new); ser["games"].sort(key=lambda g: g["d"])
        fixes.append({"season": season, "game": f"{new['away']} {as_} at {new['home']} {hs}, {dt}", "what": "game added",
                      "by": "NBA.com and ESPN"})
    # every series adds up again
    for season, L in data["seasons"].items():
        for ser in L:
            if ser["round"] == "ROUND ROBIN": continue
            w = collections.Counter(g["fa"] if g["as"] > g["hs"] else g["fh"] for g in ser["games"])
            a, b = ser["won"][1], ser["won"][2]
            top = w.most_common()
            if len(ser["games"]) != a + b or top[0][1] != a or (len(top) > 1 and top[1][1] != b):
                stop(f"{season} {ser['teams']}: games {dict(w)} against {ser['won']}")
            ser["winner"] = top[0][0]
    # seeds: since 1983-84 a team keeps the seed its first-round series gives it, and each side's first round holds
    # seeds 1 to 8 once each; the guide's own slips there are mended from the rest of its bracket
    for season, L in data["seasons"].items():
        if season < "1983-84": continue
        first = {}
        for side in ("East", "West"):
            fr_ = [ser for ser in L if ser["round"] == "FIRST ROUND" and ser["side"] == side]
            have = collections.Counter(sd for ser in fr_ for sd in ser["seeds"])
            missing = [n for n in range(1, 9) if not have[n]]
            for n in [n for n, c in have.items() if c > 1]:
                holders = [(ser, i) for ser in fr_ for i in range(2) if ser["seeds"][i] == n]
                later = {ser2["teams"][j] for ser2 in L if ser2["round"] != "FIRST ROUND" for j in range(2) if ser2["seeds"][j] == n}
                odd = [(ser, i) for ser, i in holders if ser["teams"][i] not in later]
                if len(odd) != 1 or len(missing) != 1: stop(f"{season} {side}: seed {n} twice and no way to tell which")
                ser, i = odd[0]
                fixes.append({"season": season, "game": f"{ser['teams'][0]} vs. {ser['teams'][1]} ({side} first round)", "what": f"seed of {ser['teams'][i]}",
                              "was": n, "now": missing[0], "by": f"the guide's own {side} bracket (No. {n} is printed twice, No. {missing[0]} not at all)"})
                ser["seeds"][i] = missing.pop()
            for ser in fr_:
                for i in range(2): first[ser["teams"][i]] = ser["seeds"][i]
        for ser in L:
            for i in range(2):
                t = ser["teams"][i]
                if t in first and ser["seeds"][i] != first[t]:
                    fixes.append({"season": season, "game": f"{ser['teams'][0]} vs. {ser['teams'][1]} ({ser['round'].title()})", "what": f"seed of {t}",
                                  "was": ser["seeds"][i], "now": first[t], "by": "the guide's own first round"})
                    ser["seeds"][i] = first[t]
    # compact: a game is [date, road team, road score, home team, home score, overtimes] (+ a note: a neutral site)
    for season, L in data["seasons"].items():
        for ser in L:
            names = {}
            for g in ser["games"]: names[g["fa"]] = g["away"]; names[g["fh"]] = g["home"]
            ser["names"] = names
            ser["g"] = [[g["d"], g["fa"], g["as"], g["fh"], g["hs"], g.get("ot", 0)] + ([g["note"]] if g.get("note") else (["neutral"] if g.get("neutral") else []))
                        for g in ser["games"]]
            del ser["games"]
            ser.pop("page", None)
    data["columns"] = ["date", "road", "road score", "home", "home score", "overtimes", "(note)"]
    data["source"] = ("NBA Guide 2026-27, season reviews, playoff results (1946-47 to 2025-26), read by "
                      "tools/postseason/parse-playoff-results.py; mended from NBA.com's and ESPN's box scores by "
                      "tools/postseason/fix-playoff-results.py")
    data["checked"] = dict(count)
    data["fixes"] = fixes
    data["unresolved"] = unresolved
    print(json.dumps({k: data[k] for k in ("source", "columns", "checked", "fixes", "unresolved", "seasons")}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
