#!/usr/bin/env python3
"""
The 2026 Playoff Guide's facts and figures (pp. 107-168), checked and brought through the 2026 playoffs (0.306.0).

    python3 tools/postseason/build-playoffs-facts.py <quarters folder> <2026 postseason pull> \
        > src/data/nba-playoffs-facts.json          (then copy it to docs/ref/nba-playoffs-facts.json)

Reads, from src/data: nba-playoffs-facts-guide-2026.json (the guide as printed, parse-playoffs-facts.py),
nba-playoff-results-2026-27.json (every series and game 1946-47 to 2025-26: the NBA Guide's season reviews mended from
NBA.com's and ESPN's box scores), nba-team-seasons-2026-27.json (regular-season records), nba-finals-facts-guide-2026.json
and nba-finals-facts.json (the Finals Guide's printing of the tables both guides carry, and those tables through 2026),
nba-game7.json, nba-history-2026-27.json (awards). Player tables also read NBA.com's play-by-play box scores of every
playoff game from 1996-97 (the quarters folder on the PC) and ESPN's 2026 postseason pull.

Every table the results can count is counted through 2025 and laid against the guide row by row (a difference is a
slip of the guide's, or of the count's, and is named either way), then counted again through 2026. A table both guides
print is laid against the Finals Guide's printing (dated 6/2/26): it is the same table, already brought through 2026
on the Finals tab, unless the 2026 playoffs changed it between the two printings.
"""
import collections, glob, gzip, json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
D = lambda f: json.load(open(os.path.join(ROOT, "src", "data", f)))
GUIDE = D("nba-playoffs-facts-guide-2026.json")["tables"]
RES = D("nba-playoff-results-2026-27.json")
TEAMS = D("nba-team-seasons-2026-27.json")["teams"]
OUT, CHECKS, CHANGED, ERRATA, NOTPROVEN = {}, {}, [], [], []
NAME = {"ATL": "Atlanta Hawks", "BOS": "Boston Celtics", "BKN": "Brooklyn Nets", "CHA": "Charlotte Hornets", "CHI": "Chicago Bulls",
        "CLE": "Cleveland Cavaliers", "DAL": "Dallas Mavericks", "DEN": "Denver Nuggets", "DET": "Detroit Pistons", "GSW": "Golden State Warriors",
        "HOU": "Houston Rockets", "IND": "Indiana Pacers", "LAC": "LA Clippers", "LAL": "Los Angeles Lakers", "MEM": "Memphis Grizzlies",
        "MIA": "Miami Heat", "MIL": "Milwaukee Bucks", "MIN": "Minnesota Timberwolves", "NOP": "New Orleans Pelicans", "NYK": "New York Knicks",
        "OKC": "Oklahoma City Thunder", "ORL": "Orlando Magic", "PHI": "Philadelphia 76ers", "PHX": "Phoenix Suns", "POR": "Portland Trail Blazers",
        "SAC": "Sacramento Kings", "SAS": "San Antonio Spurs", "TOR": "Toronto Raptors", "UTA": "Utah Jazz", "WAS": "Washington Wizards"}
CODE = {v: k for k, v in NAME.items()}
NICK = {"Celtics": "BOS", "Lakers": "LAL", "76ers": "PHI", "Nationals": "PHI", "Warriors": "GSW", "Hawks": "ATL", "Knicks": "NYK",
        "Pistons": "DET", "Spurs": "SAS", "Trail Blazers": "POR", "Bucks": "MIL", "Bulls": "CHI", "Rockets": "HOU", "Thunder": "OKC",
        "SuperSonics": "OKC", "Suns": "PHX", "Nuggets": "DEN", "Jazz": "UTA", "Kings": "SAC", "Royals": "SAC", "Wizards": "WAS",
        "Pacers": "IND", "Cavaliers": "CLE", "Heat": "MIA", "Mavericks": "DAL", "Nets": "BKN", "Clippers": "LAC", "Braves": "LAC",
        "Magic": "ORL", "Grizzlies": "MEM", "Timberwolves": "MIN", "Raptors": "TOR", "Pelicans": "NOP", "Stags": "Chicago Stags",
        "Capitols": "Washington Capitols", "Olympians": "Indianapolis Olympians", "Packers": "Anderson Packers", "Duffey Packers": "Anderson Packers",
        "Redskins": "Sheboygan Red Skins", "Red Skins": "Sheboygan Red Skins", "Bombers": "St. Louis Bombers", "Rebels": "Cleveland Rebels"}
CITY = {"Boston": "BOS", "L.A. Lakers": "LAL", "LA Lakers": "LAL", "Lakers": "LAL", "LA Clippers": "LAC", "L.A. Clippers": "LAC", "Golden State": "GSW",
        "San Francisco": "GSW", "Oklahoma City": "OKC", "Seattle": "OKC", "New Jersey": "BKN", "Brooklyn": "BKN", "Kansas City": "SAC", "Sacramento": "SAC",
        "Cincinnati": "SAC", "Rochester": "SAC", "Minneapolis": "LAL", "Syracuse": "PHI", "Fort Wayne": "DET", "Detroit": "DET", "New York": "NYK",
        "Chicago": "CHI", "Miami": "MIA", "Milwaukee": "MIL", "Atlanta": "ATL", "Indiana": "IND", "Orlando": "ORL", "Toronto": "TOR",
        "Cleveland": "CLE", "Charlotte": "CHA", "Houston": "HOU", "San Antonio": "SAS", "Dallas": "DAL", "Denver": "DEN", "Utah": "UTA",
        "Phoenix": "PHX", "Portland": "POR", "Memphis": "MEM", "Minnesota": "MIN", "New Orleans": "NOP", "Washington": "WAS", "Baltimore": "WAS",
        "Capital": "WAS", "Buffalo": "LAC", "San Diego": "HOU", "St. Louis": "ATL", "Philadelphia": "PHI", "Tri-Cities": "ATL"}


def stop(msg):
    sys.exit(f"build-playoffs-facts: {msg}")


def code(name, year=None):
    """a team as the guide names it -> the franchise (year: the season's second year, for the two Philadelphias and the two Baltimores)"""
    n = re.sub(r"[*^+]+$", "", name).strip()
    if n in CODE: return CODE[n]
    if n == "Philadelphia Warriors" or (n == "Philadelphia" and year and year <= 1962): return "GSW"
    if n == "Baltimore Bullets" and year and year <= 1955: return "Baltimore Bullets"
    if n == "Washington Bullets" or n == "Baltimore Bullets" or n == "Capital Bullets": return "WAS"
    if n == "New Orleans Hornets": return "NOP"
    if n in ("Chicago Stags", "Washington Capitols", "Indianapolis Olympians", "Anderson Duffey Packers", "Anderson Packers",
             "Cleveland Rebels", "Sheboygan Redskins", "St. Louis Bombers", "Baltimore Bullets"):
        return NICK.get(n.split(" ", 1)[1] if n != "Anderson Duffey Packers" else "Duffey Packers", n)
    if n == "St. Louis" and year and year <= 1949: return "St. Louis Bombers"
    if n in CITY: return CITY[n]
    for nick, c in sorted(NICK.items(), key=lambda kv: -len(kv[0])):
        if n.endswith(" " + nick): return c
    stop(f"a team not known: {name!r}")


# ---- the results, flattened ----
SERIES = []
for season, L in RES["seasons"].items():
    year = int(season[:4]) + 1
    for s in L:
        if s["round"] == "ROUND ROBIN":
            SERIES.append({"season": season, "year": year, "level": 2, "rr": True, "side": s["side"], "teams": sorted({x for g in s["g"] for x in (g[1], g[3])}), "g": s["g"]})
            continue
        r = s["round"]
        level = 4 if r == "NBA FINALS" else 3 if r in ("FINALS", "CONFERENCE FINALS", "NBA SEMIFINALS") else 2 if r in ("SEMIFINALS", "CONFERENCE SEMIFINALS") else 1
        w = s["winner"]
        teams = sorted({x for g in s["g"] for x in (g[1], g[3])})
        lo = next(t for t in teams if t != w)
        seed = {}
        if s["seeds"][0] is not None:
            # the series line's first team is the one named first; match by printed city
            first = s["teams"][0]
            first_code = next((c for c, nm in s["names"].items() if nm.upper() == first or (first == "LOS ANGELES LAKERS" and nm == "LA Lakers")), None)
            if not first_code: stop(f"{season}: series line {s['teams']} against {s['names']}")
            other = next(t for t in teams if t != first_code)
            seed = {first_code: s["seeds"][0], other: s["seeds"][1]}
        SERIES.append({"season": season, "year": year, "level": level, "round": r, "side": s["side"], "teams": teams, "winner": w, "loser": lo,
                       "seed": seed, "best": s["won"][1], "g": s["g"], "names": s["names"]})
PO = [s for s in SERIES if not s.get("rr")]


def wins_after(s, k):
    """-> {team: wins} after k games"""
    c = collections.Counter()
    for g in s["g"][:k]: c[g[1] if g[2] > g[4] else g[3]] += 1
    return c


def gw(g): return g[1] if g[2] > g[4] else g[3]


def half_up(a, b, places):
    """a/b rounded half up to `places` decimals (the guides round .2875 to .288), as a string"""
    from fractions import Fraction
    q = Fraction(a, b) * 10 ** places
    n = int(q + Fraction(1, 2))
    return f"{n / 10 ** places:.{places}f}"


def p3(a, b): return half_up(a, b, 3).lstrip("0") if b else ".000"


def pc1(a, b): return half_up(a * 100, b, 1) if b else "0.0"


def check(key, lines): CHECKS.setdefault(key, []).extend(lines)


def put(key, rows, **extra):
    t = GUIDE[key]
    OUT[key] = {"page": t["page"], "title": t["title"], **{k: v for k, v in t.items() if k not in ("page", "title", "rows")}, **extra, "rows": rows}


def cmp_rows(key, printed, counted, label):
    """two lists of comparable tuples -> (same, only printed, only counted)"""
    a, b = collections.Counter(printed), collections.Counter(counted)
    return sum((a & b).values()), list((a - b).elements()), list((b - a).elements())


# ---- p. 109: playoff appearances by franchise (the guide counts the 2026 berths) ----
app = collections.defaultdict(set)
for s in SERIES:
    for t in s["teams"]: app[t].add(s["season"])
rows, diffs = [], []
YR = lambda season: int(season[:4]) + 1
for r in GUIDE["appearances"]["rows"]:
    c = code(r["team"], YR(r["first"]))
    got = sorted(app.get(c, ()))
    n, first, last = len(got), got[0] if got else None, got[-1] if got else None
    if (n, first, last) != (r["n"], r["first"], r["last"]): diffs.append(f"{r['team']}: printed {r['n']} ({r['first']} to {r['last']}), counted {n} ({first} to {last})")
    rows.append({**r, "n": n, "first": first, "last": last})
missing = [c for c in app if c not in {code(r["team"], YR(r["first"])) for r in GUIDE["appearances"]["rows"]}]
if missing: stop(f"p. 109: franchises with playoff seasons the guide leaves out: {missing}")
check("appearances", [f"Every franchise's seasons, first and last playoff season counted from the results through 2026: {len(rows) - len(diffs)} of {len(rows)} rows agree"] + diffs)
put("appearances", sorted(rows, key=lambda r: (not r["active"], -r["n"], r["team"])))

# ---- p. 110: most consecutive playoff appearances ----
runs = []
for c, ss in app.items():
    yrs = sorted(int(x[:4]) for x in ss)
    start = prev = yrs[0]
    for y in yrs[1:] + [None]:
        if y == prev + 1: prev = y; continue
        runs.append((c, prev - start + 1, f"{start}-{str(start + 1)[2:]}", f"{prev}-{str(prev + 1)[2:]}"))
        if y is not None: start = prev = y
runs.sort(key=lambda r: (-r[1], r[2]))
cut = GUIDE["streaks"]["rows"][-1]["n"]
printed = [(code(r["team"]), r["n"], r["first"], r["last"]) for r in GUIDE["streaks"]["rows"]]
counted25 = [r for r in runs if r[1] >= cut and int(r[3][:4]) <= 2024 or (r[1] >= cut and r[3] <= "2024-25")]
same, op, oc = cmp_rows("streaks", printed, [r for r in runs if r[1] >= cut and r[3] <= "2025-26"], "")
check("streaks", [f"Every run of {cut}+ straight playoff seasons from the results: {same} of {len(printed)} printed rows found"] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
lab = {c: r["team"] for r in GUIDE["streaks"]["rows"] for c in [code(r["team"])]}
put("streaks", [{"team": next((r["team"] for r in GUIDE["streaks"]["rows"] if (code(r["team"]), r["n"], r["first"]) == (c, n, f)), NAME.get(c, c)),
                 "n": n, "first": f, "last": l} for c, n, f, l in runs if n >= cut])
cur = sorted([r for r in runs if r[3] == "2025-26"], key=lambda r: -r[1])[:3]
check("streaks", ["Longest runs going into 2026-27: " + "; ".join(f"{NAME[c]} {n} ({f} to {l})" for c, n, f, l in cur)])


# ---- p. 115: non-playoff teams with a winning record, playoff teams with a losing record, since 1983-84 ----
rec = {(c, se): (w, l) for c, L in TEAMS.items() for se, w, l in L}
mw, ml = [], []
for (c, se), (w, l) in rec.items():
    if se < "1983-84": continue
    inn = se in app.get(c, ())
    if w > l and not inn: mw.append((se, c, w, l))
    if w < l and inn: ml.append((se, c, w, l))
for key, counted in (("missedWinning", mw), ("madeLosing", ml)):
    printed = [(r["season"], code(r["team"]), r["w"], r["l"]) for r in GUIDE[key]["rows"]]
    same, op, oc = cmp_rows(key, printed, counted, "")
    check(key, [f"Every team-season since 1983-84 from the NBA Guide's standings and the playoff results, through 2025-26: {same} of {len(printed)} printed rows found"
                + ("" if op or oc else ", and no other")] + [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
    put(key, [{"season": se, "team": NAME[c], "w": w, "l": l, "pct": p3(w, w + l)} for se, c, w, l in sorted(counted, key=lambda x: (x[0], x[1]), reverse=True)])

# ---- pp. 116-117: the series overview (best-of-seven series) ----
ov = collections.OrderedDict()
for s in PO:
    if s["best"] != 4: continue
    r = ov.setdefault(s["season"], {"season": s["season"], "series": 0, "g1": 0, "four": 0, "seven": 0})
    r["series"] += 1; r["g1"] += gw(s["g"][0]) == s["winner"]; r["four"] += len(s["g"]) == 4; r["seven"] += len(s["g"]) == 7
printed = {r["season"]: r for r in GUIDE["overview"]["rows"]}
bad = [f"{se}: printed {printed[se]}, counted {ov[se]}" for se in printed if printed[se] != ov.get(se)]
tot = {k: sum(r[k] for se, r in ov.items() if se <= "2024-25") for k in ("series", "g1", "four", "seven")}
check("overview", [f"Every season's best-of-seven series counted from the results: {len(printed) - len(bad)} of {len(printed)} rows agree; totals through 2025 "
                   f"{tot['series']}, {tot['g1']}, {tot['four']}, {tot['seven']} (printed {GUIDE['overview']['totals']['series']}, {GUIDE['overview']['totals']['g1']}, "
                   f"{GUIDE['overview']['totals']['four']}, {GUIDE['overview']['totals']['seven']})"] + bad)
rows = sorted(ov.values(), key=lambda r: r["season"], reverse=True)
put("overview", rows, totals={"season": "Totals", **{k: sum(r[k] for r in rows) for k in ("series", "g1", "four", "seven")}})
n26 = ov["2025-26"]
CHANGED.append(f"Series overview: 2025-26 adds {n26['series']} best-of-seven series, {n26['g1']} won by the Game 1 winner, {n26['four']} sweeps, {n26['seven']} Game 7s "
               f"(totals now {OUT['overview']['totals']['series']}, {OUT['overview']['totals']['g1']}, {OUT['overview']['totals']['four']}, {OUT['overview']['totals']['seven']})")

# ---- since 1984: the 16-team format ----
S84 = [s for s in PO if s["year"] >= 1984]


def seed_tables(upto):
    ss = [s for s in S84 if s["year"] <= upto]
    yrs = len({s["year"] for s in ss})
    adv = {k: collections.Counter() for k in ("cf", "finals", "title")}
    ser = collections.Counter(); serl = collections.Counter(); fr = collections.Counter()
    for s in ss:
        for t in s["teams"]:
            sd = s["seed"][t]
            if s["level"] == 3: adv["cf"][sd] += 1
            if s["level"] == 4:
                adv["finals"][sd] += 1
                if t == s["winner"]: adv["title"][sd] += 1
            if t == s["winner"]: ser[sd] += 1
            else: serl[sd] += 1
            if s["level"] == 1:
                gwn = sum(1 for g in s["g"] if gw(g) == t)
                fr[(sd, "gw")] += gwn; fr[(sd, "gl")] += len(s["g"]) - gwn
                fr[(sd, "sw" if t == s["winner"] else "sl")] += 1
    A = [{"seed": sd, "cf": p3(adv["cf"][sd], 2 * yrs), "finals": p3(adv["finals"][sd], 2 * yrs), "title": p3(adv["title"][sd], yrs)} for sd in range(1, 9)]
    B = [{"seed": sd, "w": ser[sd], "l": serl[sd], "pct": p3(ser[sd], ser[sd] + serl[sd])} for sd in range(1, 9)]
    C = [{"seed": sd, "gw": fr[(sd, "gw")], "gl": fr[(sd, "gl")], "gpct": p3(fr[(sd, "gw")], fr[(sd, "gw")] + fr[(sd, "gl")]),
          "sw": fr[(sd, "sw")], "sl": fr[(sd, "sl")], "spct": p3(fr[(sd, "sw")], fr[(sd, "sw")] + fr[(sd, "sl")])} for sd in range(1, 9)]
    return A, B, C, yrs


for key, i in (("seedAdvance", 0), ("seedSeries", 1), ("seedFirstRound", 2)):
    t25, t26 = seed_tables(2025)[i], seed_tables(2026)[i]
    bad = [f"seed {a['seed']}: printed {a}, counted {b}" for a, b in zip(GUIDE[key]["rows"], t25) if a != b]
    check(key, [f"Every series since 1984 counted from the results, through 2025: {8 - len(bad)} of 8 seeds agree"] + bad)
    put(key, t26)

# ---- pp. 119-122: every first-round series by seed ----
fr_rows = []
for s in sorted([s for s in S84 if s["level"] == 1], key=lambda s: (-s["year"], s["side"])):
    hi = min(s["teams"], key=lambda t: s["seed"][t]); lo = max(s["teams"], key=lambda t: s["seed"][t])
    hw = sum(1 for g in s["g"] if gw(g) == hi)
    fr_rows.append({"year": s["year"], "conf": s["side"], "hi": s["seed"][hi], "lo": s["seed"][lo], "high": hi, "low": lo, "highWon": s["winner"] == hi,
                    "a": hw if s["winner"] == hi else len(s["g"]) - hw, "b": len(s["g"]) - hw if s["winner"] == hi else hw})
# a series the high seed lost is printed either way round ("LOST TO Philadelphia (2-4)", "LOST TO Miami (4-1)"): compare the winner's wins first
key_ = lambda r, hc, lc: (r["year"], r["conf"], r["hi"], r["lo"], hc, lc, r["highWon"], max(r["a"], r["b"]), min(r["a"], r["b"]))
printed = [key_(r, code(r["high"], r["year"]), code(r["low"], r["year"])) for r in GUIDE["firstRound"]["rows"]]
counted = [key_(r, r["high"], r["low"]) for r in fr_rows if r["year"] <= 2025]
same, op, oc = cmp_rows("firstRound", printed, counted, "")
# the guide prints a series a high seed lost as "LOST TO (2-4)", from the high seed's side; read it back that way
fixop = [x for x in op]
check("firstRound", [f"Every first-round series since 1984 from the results: {same} of {len(printed)} printed rows agree"] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
put("firstRound", [{**r, "high": NAME[r["high"]], "low": NAME[r["low"]]} for r in fr_rows])
CHANGED.append("First round 2026: " + "; ".join(f"{r['conf']} No. {r['hi']} {NAME[r['high']]} "
               f"{'def.' if r['highWon'] else 'lost to'} No. {r['lo']} {NAME[r['low']]} {r['a']}-{r['b']}" for r in fr_rows if r["year"] == 2026))


def rnd_label(s, style="upset"):
    """the round as the guide names it"""
    side = {"East": "East", "West": "West"}.get(s["side"], s["side"])
    if s["level"] == 4: return "NBA Finals"
    if style == "upset": return f"{side} " + {1: "First Round", 2: "Semifinals", 3: "Finals"}[s["level"]]
    long = "Eastern" if side == "East" else "Western"
    if s["year"] <= 1970: return f"{long} Division " + {1: "First Round", 2: "Semifinals", 3: "Finals"}[s["level"]]
    return f"{long} Conference " + {1: "First Round", 2: "Semifinals", 3: "Finals"}[s["level"]]


def champion(year): return next(s["winner"] for s in PO if s["year"] == year and s["level"] == 4)


# ---- p. 123: the biggest upsets by seed since 1984 ----
pairs = sorted({(r["low"], r["high"]) for r in GUIDE["upsets"]["rows"]})
ups = []
for s in S84:
    w, l = s["winner"], s["loser"]
    if s["seed"][w] - s["seed"][l] >= 3 or (s["seed"][w], s["seed"][l]) in pairs:
        ww = sum(1 for g in s["g"] if gw(g) == w)
        ups.append({"low": s["seed"][w], "high": s["seed"][l], "year": s["year"], "winner": w, "loser": l, "a": ww, "b": len(s["g"]) - ww, "round": rnd_label(s)})
printed = [(r["low"], r["high"], r["year"], code(r["winner"], r["year"]), code(r["loser"], r["year"]), r["round"]) for r in GUIDE["upsets"]["rows"]]
counted = [(u["low"], u["high"], u["year"], u["winner"], u["loser"], u["round"]) for u in ups if u["year"] <= 2025]
same, op, oc = cmp_rows("upsets", printed, counted, "")
noscore = [r for r in GUIDE["upsets"]["rows"] if r["a"] is None]
badscore = [f"{r['year']} {r['winner']} over {r['loser']}: printed {r['a']}-{r['b']}" for r in GUIDE["upsets"]["rows"] if r["a"] is not None and
            not any(u["year"] == r["year"] and u["winner"] == code(r["winner"], r["year"]) and (u["a"], u["b"]) == (r["a"], r["b"]) for u in ups)]
newpairs = sorted({(u["low"], u["high"]) for u in ups} - set(pairs))
check("upsets", [f"Every series since 1984 a team won from three or more seeds lower (and the guide's pairs), from the results through 2025: {same} of {len(printed)} printed rows found"
                 + ("" if oc else ", and no other")] + [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc] + badscore +
      [f"The guide prints no series score for {r['year']} {r['winner']} over {r['loser']} ({r['round']}): the results give "
       + next(f"{u['a']}-{u['b']}" for u in ups if u["year"] == r["year"] and u["winner"] == code(r["winner"], r["year"])) for r in noscore] +
      ([f"Pairs the guide has no heading for: {newpairs}"] if newpairs else []))
put("upsets", [{**u, "winner": NAME[u["winner"]], "loser": NAME[u["loser"]]} for u in sorted(ups, key=lambda u: (u["high"] - u["low"], u["low"], u["high"], -u["year"]), reverse=False)])
CHANGED.append("Upsets 2026: " + "; ".join(f"No. {u['low']} {NAME[u['winner']]} over No. {u['high']} {NAME[u['loser']]} {u['a']}-{u['b']} ({u['round']})" for u in ups if u["year"] == 2026))

# ---- pp. 127-128: Game 1 winners and home teams, by round, since 1984 ----
LV = {1: "fr", 2: "cs", 3: "cf", 4: "f"}


def by_round(fn, bubble=False):
    out = collections.OrderedDict()
    for s in sorted(S84, key=lambda s: -s["year"]):
        se = s["season"]
        r = out.setdefault(se, {"season": se, **({"bubble": True} if se == "2019-20" and bubble else {}), **{k: [0, 0] for k in ("fr", "cs", "cf", "f", "all")}})
        w, l = fn(s)
        for k in (LV[s["level"]], "all"): r[k][0] += w; r[k][1] += l
    return list(out.values())


g1 = by_round(lambda s: (1, 0) if gw(s["g"][0]) == s["winner"] else (0, 1))
hm = by_round(lambda s: (sum(1 for g in s["g"] if g[4] > g[2]), sum(1 for g in s["g"] if g[2] > g[4])), bubble=True)
for key, rows in (("game1", g1), ("home", hm)):
    printed = {r["season"]: r for r in GUIDE[key]["rows"]}
    bad = [f"{se}: printed {printed[se]}, counted {r}" for se, r in ((r["season"], r) for r in rows) if se in printed and printed[se] != r]
    tot = lambda rows_: {k: [sum(r[k][0] for r in rows_), sum(r[k][1] for r in rows_)] for k in ("fr", "cs", "cf", "f", "all")}
    t25 = tot([r for r in rows if r["season"] <= "2024-25"]); pt = {k: v for k, v in GUIDE[key]["totals"].items() if k != "season"}
    check(key, [f"Every season since 1984 counted from the results: {len(printed) - len(bad)} of {len(printed)} rows agree; totals through 2025 "
                + ("agree" if t25 == pt else f"counted {t25}, printed {pt}")] + bad)
    put(key, rows, totals={"season": "Totals", **tot(rows)})
hc = collections.Counter()
for s in S84:
    host = s["g"][0][3]
    k = LV[s["level"]]
    hc[(k, host == s["winner"], s["year"] <= 2025)] += 1
def hc_rows(upto25):
    out = []
    for k, name in (("fr", "First Round"), ("cs", "Conference Semifinals"), ("cf", "Conference Finals"), ("f", "NBA Finals")):
        w = hc[(k, True, True)] + (0 if upto25 else hc[(k, True, False)]); l = hc[(k, False, True)] + (0 if upto25 else hc[(k, False, False)])
        out.append({"round": name, "w": w, "l": l, "pct": p3(w, w + l)})
    w, l = sum(r["w"] for r in out), sum(r["l"] for r in out)
    return out + [{"round": "All Series", "w": w, "l": l, "pct": p3(w, w + l)}]
bad = [f"{a['round']}: printed {a['w']}-{a['l']}, counted {b['w']}-{b['l']}" for a, b in zip(GUIDE["homeCourt"]["rows"], hc_rows(True)) if (a["w"], a["l"]) != (b["w"], b["l"])]
check("homeCourt", [f"Home-court advantage taken as the team at home in Game 1; every series since 1984 through 2025: {5 - len(bad)} of 5 rows agree"] + bad)
put("homeCourt", hc_rows(False))

# ---- p. 129: series scenarios, every round (best-of-seven series) ----
B7 = [s for s in PO if s["best"] == 4]


def scen(upto, finals=False):
    ss = [s for s in B7 if s["year"] <= upto and (not finals or s["level"] == 4)]
    c = collections.Counter()
    for s in ss:
        g, w = s["g"], s["winner"]
        a = gw(g[0]); home1 = g[0][3]
        c[("g1", a == w)] += 1
        c[("g1home" if a == home1 else "g1road", a == w)] += 1
        if gw(g[1]) == a:
            c[("two", a == w)] += 1
            c[("twohome" if g[0][3] == a and g[1][3] == a else "tworoad" if g[0][1] == a and g[1][1] == a else "twosplit", a == w)] += 1
        else:
            t3 = gw(g[2]); c[("g3of11", t3 == w)] += 1
        aft3 = wins_after(s, 3)
        lead = max(aft3, key=lambda t: aft3[t])
        if aft3[lead] == 2: c[("lead21", lead == w)] += 1
        if aft3[lead] == 3: c[("three", lead == w)] += 1
        if len(g) >= 4:
            aft4 = wins_after(s, 4); ld = max(aft4, key=lambda t: aft4[t])
            if aft4[ld] == 3 and len(aft4) == 2 and min(aft4.values()) == 1: c[("lead31", ld == w)] += 1
            if aft4[ld] == 2 and len(aft4) == 2 and len(g) >= 5: c[("g5of22", gw(g[4]) == w)] += 1
        if len(g) >= 5:
            aft5 = wins_after(s, 5); ld = max(aft5, key=lambda t: aft5[t])
            if aft5[ld] == 3 and min(aft5.values()) == 2: c[("lead32", ld == w)] += 1
        if len(g) == 7: c[("g7home", g[6][4] > g[6][2])] += 1
    return c
ORDER = ["g1", "g1home", "g1road", "two", "twohome", "tworoad", "g3of11", "lead21", "three", "lead31", "g5of22", "lead32", "g7home"]
for key, finals in (("scenariosAll", False), ("scenarios", True)):
    c25, c26 = scen(2025, finals), scen(2026, finals)
    bad, rows = [], []
    for k, r in zip(ORDER, GUIDE[key]["rows"]):
        if (r["w"], r["l"]) != (c25[(k, True)], c25[(k, False)]): bad.append(f"{r['what']}: printed {r['w']}-{r['l']}, counted {c25[(k, True)]}-{c25[(k, False)]}")
        w, l = c26[(k, True)], c26[(k, False)]
        rows.append({**r, "w": w, "l": l, "pct": float(pc1(w, w + l)), "was": [r["w"], r["l"]] if (w, l) != (r["w"], r["l"]) else None})
    check(key, [f"Every best-of-seven series{' in the Finals' if finals else ''} counted from the results through 2025: {13 - len(bad)} of 13 lines agree"] + bad)
    if key == "scenariosAll":
        put(key, rows, through=2026)
        CHANGED.append("Series scenarios, every round, 2026: " + "; ".join(f"{r['what'].replace('Teams that ', '')} {r['was'][0]}-{r['was'][1]} to {r['w']}-{r['l']}" for r in rows if r["was"]))

# ---- p. 130: comebacks in best-of-seven series ----
cb31, cb20, home2, home2won = [], [], [], []
for s in B7:
    g, w = s["g"], s["winner"]
    aft2, aft4 = wins_after(s, 2), wins_after(s, 4)
    row = lambda: {"team": w, "opp": s["loser"], "year": s["year"], "round": rnd_label(s, "long"), "champion": champion(s["year"]) == w}
    if aft4.get(s["loser"], 0) == 3 and aft4.get(w, 0) == 1: cb31.append(row())
    if aft2.get(s["loser"], 0) == 2: cb20.append(row())
    host = g[0][3]
    if g[1][3] == host and gw(g[0]) != host and gw(g[1]) != host:
        home2.append(s)
        if w == host: home2won.append({"team": w, "opp": s["loser"], "year": s["year"], "round": rnd_label(s, "long"), "champion": champion(s["year"]) == w})
for key, rows in (("comeback31", cb31), ("comeback20", cb20), ("comebackHome2", home2won)):
    printed = [(code(r["team"], r["year"]), code(r["opp"], r["year"]), r["year"], r["round"], r["champion"]) for r in GUIDE[key]["rows"]]
    counted = [(r["team"], r["opp"], r["year"], r["round"], r["champion"]) for r in rows if r["year"] <= 2025]
    same, op, oc = cmp_rows(key, printed, counted, "")
    check(key, [f"Every best-of-seven series from the results through 2025: {same} of {len(printed)} printed rows found" + ("" if oc else ", and no other")] +
          [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
    put(key, sorted([{**r, "team": NAME.get(r["team"], r["team"]), "opp": NAME.get(r["opp"], r["opp"])} for r in rows], key=lambda r: -r["year"]))
n38 = sum(1 for s in home2 if s["year"] <= 2025)
check("comebackHome2", [f"Teams that lost the first two games at home, through 2025: {n38} (printed 38); through 2026: {len(home2)}"])
for key, rows in (("comeback31", cb31), ("comeback20", cb20), ("comebackHome2", home2won)):
    new = [r for r in rows if r["year"] == 2026]
    if new: CHANGED.append(f"{GUIDE[key]['title']}, 2026: " + "; ".join(f"{NAME[r['team']]} over {NAME[r['opp']]} ({r['round']})" for r in new))

# ---- pp. 132-134: Game 7s ----
G7 = [s for s in B7 if len(s["g"]) == 7]
road = [{"year": s["year"], "team": gw(s["g"][6]), "opp": next(t for t in s["teams"] if t != gw(s["g"][6])), "bubble": s["season"] == "2019-20",
         "round": rnd_label(s, "long")} for s in G7 if s["g"][6][2] > s["g"][6][4]]
printed = [(r["year"], code(r["team"], r["year"]), code(r["opp"], r["year"])) for r in GUIDE["game7Road"]["rows"]]
counted = [(r["year"], r["team"], r["opp"]) for r in road if r["year"] <= 2025]
same, op, oc = cmp_rows("game7Road", printed, counted, "")
rbad = [f"{r['year']} {r['team']} ({r['opp']}): printed \"{r['round']}\", the results say {next(x['round'] for x in road if x['year'] == r['year'] and x['team'] == code(r['team'], r['year']))}"
        for r in GUIDE["game7Road"]["rows"] if r["round"] and (r["year"], code(r["team"], r["year"]), code(r["opp"], r["year"])) in counted and
        r["round"] != next(x["round"] for x in road if x["year"] == r["year"] and x["team"] == code(r["team"], r["year"]))]
check("game7Road", [f"Every Game 7 a road team won, from the results through 2025: {same} of {len(printed)} printed rows found" + ("" if op or oc else ", and no other")] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc] +
      ([f"The round column is printed out of step with its rows ({len(rbad)} of {len(printed)} rounds wrong); the rounds here are the results'"] if rbad else []) + rbad[:60])
put("game7Road", sorted([{**r, "team": NAME.get(r["team"], r["team"]), "opp": NAME.get(r["opp"], r["opp"])} for r in road], key=lambda r: -r["year"]))
# the round column read one row down matches: it is set one row too high
pr_rounds = [r["round"] for r in GUIDE["game7Road"]["rows"]]
true_rounds = [next((x["round"] for x in road if (x["year"], x["team"], x["opp"]) == k), None) for k in printed]
shift = sum(1 for i in range(len(printed) - 1) if pr_rounds[i] and true_rounds[i + 1] and pr_rounds[i] == true_rounds[i + 1])
check("game7Road", [f"Read one row down, {shift} of {len(printed) - 1} printed rounds are the next row's: the column is set one row too high"])
if rbad: ERRATA.append({"page": 133, "what": f"Game 7 road winners: the round column is set one row too high, so {len(rbad)} of {len(printed)} rows carry the next row's round "
                       f"(2024 Minnesota at Denver is printed \"Eastern Conference Semifinals\", Indiana's round below it). The rounds here are the results'."})
CHANGED.append("Game 7s in 2026: " + "; ".join(f"{NAME[gw(s['g'][6])]} {max(s['g'][6][2], s['g'][6][4])}, {NAME[next(t for t in s['teams'] if t != gw(s['g'][6]))]} {min(s['g'][6][2], s['g'][6][4])}"
               f" ({rnd_label(s, 'long')}{', road win' if s['g'][6][2] > s['g'][6][4] else ''})" for s in G7 if s["year"] == 2026))
check("game7Facts", [f"Game 7s counted from the results: {sum(1 for s in G7 if s['year'] <= 2025)} through 2025 (printed 155), {len(G7)} through 2026; "
                     f"home teams {sum(1 for s in G7 if s['year'] <= 2025 and s['g'][6][4] > s['g'][6][2])}-{sum(1 for s in G7 if s['year'] <= 2025 and s['g'][6][2] > s['g'][6][4])} through 2025 (printed 115-40), "
                     f"{sum(1 for s in G7 if s['g'][6][4] > s['g'][6][2])}-{sum(1 for s in G7 if s['g'][6][2] > s['g'][6][4])} through 2026"])

# ---- p. 135: the longest games ----
longg = []
for s in PO:
    for i, g in enumerate(s["g"]):
        if g[5] >= 3:
            hw = g[4] > g[2]
            longg.append({"date": f"{g[0][5:7]}/{g[0][8:10]}/{g[0][:4]}", "home": g[3], "road": g[1], "hs": g[4], "rs": g[2], "ots": g[5], "round": rnd_label(s, "long"), "year": s["year"]})
printed = [(r["date"], r["ots"]) for r in GUIDE["longestPlayoffs"]["rows"]]
counted = [(r["date"], r["ots"]) for r in longg if r["year"] <= 2025]
same, op, oc = cmp_rows("longestPlayoffs", printed, counted, "")
check("longestPlayoffs", [f"Every playoff game of three overtimes or more in the results through 2025: {same} of {len(printed)} printed rows found" + ("" if oc else ", and no other")] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc] +
      [f"None in 2026 (the longest: {max(g[5] for s in PO if s['year'] == 2026 for g in s['g'])} overtimes)"])
put("longestPlayoffs", GUIDE["longestPlayoffs"]["rows"])

# ---- p. 136: games by round and sweeps since 1984; the most close games ----
gbr = collections.OrderedDict()
for s in sorted(S84, key=lambda s: -s["year"]):
    r = gbr.setdefault(s["year"], {"year": s["year"], "fr": [0, 0], "cs": [0, 0], "cf": [0, 0], "f": [0, 0]})
    k = LV[s["level"]]
    r[k][0] += len(s["g"]); r[k][1] += len(s["g"]) == s["best"]
printed = {r["year"]: r for r in GUIDE["gamesByRound"]["rows"]}
bad = [f"{y}: printed {printed[y]}, counted {r}" for y, r in gbr.items() if y in printed and printed[y] != r]
check("gamesByRound", [f"Every series since 1984 from the results: {len(printed) - len(bad)} of {len(printed)} years agree"] + bad)
put("gamesByRound", list(gbr.values()))
close = {2: collections.Counter(), 3: collections.Counter()}
for s in S84:
    for g in s["g"]:
        for k in (2, 3):
            if abs(g[2] - g[4]) <= k: close[k][s["year"]] += 1
for k, key in ((2, "close2"), (3, "close3")):
    pr = [(r["year"], r["n"]) for r in GUIDE[key]["rows"]]
    bad = [f"{y}: printed {n}, counted {close[k][y]}" for y, n in pr if close[k][y] != n]
    cut = min(n for y, n in pr)
    more = [f"{y}: {n}" for y, n in close[k].items() if n >= cut and y not in dict(pr) and y <= 2025]
    check(key, [f"Every game since 1984 in the results (scores mended from NBA.com's and ESPN's box scores): {len(pr) - len(bad)} of {len(pr)} printed years agree"] + bad +
          ([f"Years at or above the last printed value the guide leaves out: {', '.join(more)}"] if more else []) +
          [f"2026: {close[k][2026]} games"])
    put(key, [{"year": y, "n": n} for y, n in sorted(close[k].items(), key=lambda kv: (-kv[1], -kv[0])) if n >= cut])

# ---- p. 138: the most common matchups ----
mu = collections.defaultdict(list)
for s in PO: mu[tuple(sorted(s["teams"]))].append(s["year"])
printed = [(tuple(sorted((code(r["a"], r["first"]), code(r["b"], r["first"])))), r["n"], r["first"], r["last"]) for r in GUIDE["matchupsPlayoffs"]["rows"]]
counted = [(k, len(v), min(v), max(v)) for k, v in mu.items() if sum(1 for y in v if y <= 2025) >= 12]
counted25 = [(k, sum(1 for y in v if y <= 2025), min(v), max(y for y in v if y <= 2025)) for k, v in mu.items() if sum(1 for y in v if y <= 2025) >= 12]
same, op, oc = cmp_rows("matchupsPlayoffs", printed, counted25, "")
check("matchupsPlayoffs", [f"Every pair of franchises that met in 12 or more series, from the results through 2025: {same} of {len(printed)} printed rows found" + ("" if oc else ", and no other")] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
lab = {tuple(sorted((code(r["a"], r["first"]), code(r["b"], r["first"])))): (r["a"], r["b"]) for r in GUIDE["matchupsPlayoffs"]["rows"]}
put("matchupsPlayoffs", sorted([{"a": lab.get(k, (NAME.get(k[0], k[0]), ""))[0], "b": lab.get(k, ("", NAME.get(k[1], k[1])))[1], "n": len(v), "first": min(v), "last": max(v)}
                                for k, v in mu.items() if len(v) >= 12], key=lambda r: (-r["n"], r["first"])))
for k, v in mu.items():
    if 2026 in v and len(v) >= 11: CHANGED.append(f"Most common matchups: {NAME[k[0]]} and {NAME[k[1]]} met in a series for the {len(v)}{'rd' if len(v) % 10 == 3 and len(v) != 13 else 'th'} time in 2026" + (" (the most of any pair)" if len(v) == max(len(x) for x in mu.values()) else ""))

# ---- p. 139: the best postseasons, and win streaks ----
post = collections.defaultdict(list)
for s in sorted(PO, key=lambda s: s["g"][0][0]):
    for g in s["g"]:
        for t in s["teams"]: post[(s["year"], t)].append((g[0], gw(g) == t))
for v in post.values(): v.sort()
recs = []
for (y, t), v in post.items():
    w = sum(1 for d, x in v if x); l = len(v) - w
    start = next((i for i, (d, x) in enumerate(v) if not x), len(v))
    best = cur = 0
    for d, x in v:
        cur = cur + 1 if x else 0; best = max(best, cur)
    recs.append({"year": y, "team": t, "w": w, "l": l, "start": start, "streak": best})
cut = GUIDE["bestPct"]["rows"][-1]["pct"]
pp = lambda r: p3(r["w"], r["w"] + r["l"])
printed = [(r["year"], code(r["team"], r["year"]), r["w"], r["l"]) for r in GUIDE["bestPct"]["rows"]]
counted = [(r["year"], r["team"], r["w"], r["l"]) for r in recs if r["year"] <= 2025 and pp(r) >= cut and r["w"] >= 10]
small = [(r["year"], r["team"], r["w"], r["l"]) for r in recs if r["year"] <= 2025 and pp(r) >= cut and r["w"] < 10]
same, op, oc = cmp_rows("bestPct", printed, counted, "")
check("bestPct", [f"Every team's postseason from the results through 2025, at {cut} or better with 10 wins or more: {same} of {len(printed)} printed rows found" + ("" if oc else ", and no other")] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc] +
      ([f"Left out by the guide's look (fewer than 10 wins): {len(small)} postseasons, e.g. {small[:3]}"] if small else []))
nm = {(r["year"], code(r["team"], r["year"])): r["team"] for r in GUIDE["bestPct"]["rows"]}
put("bestPct", [{"year": r["year"], "team": nm.get((r["year"], r["team"]), NAME.get(r["team"], r["team"])), "w": r["w"], "l": r["l"], "pct": pp(r)}
                for r in sorted(recs, key=lambda r: (-(r["w"] / (r["w"] + r["l"])), -r["year"])) if pp(r) >= cut and r["w"] >= 10])
for key, f, cutk in (("startStreak", "start", None), ("seasonStreak", "streak", None)):
    cut = GUIDE[key]["rows"][-1]["n"]
    printed = [(r["year"], code(r["team"], r["year"]), r["n"]) for r in GUIDE[key]["rows"]]
    counted = [(r["year"], r["team"], r[f]) for r in recs if r["year"] <= 2025 and r[f] >= cut]
    same, op, oc = cmp_rows(key, printed, counted, "")
    check(key, [f"Every team's postseason from the results through 2025: {same} of {len(printed)} printed rows found" + ("" if oc else ", and no other")] +
          [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
    nm = {(r["year"], code(r["team"], r["year"])): r["team"] for r in GUIDE[key]["rows"]}
    put(key, [{"year": r["year"], "team": nm.get((r["year"], r["team"]), NAME.get(r["team"], r["team"])), "n": r[f]} for r in sorted(recs, key=lambda r: (-r[f], -r["year"])) if r[f] >= cut])
for r in recs:
    if r["year"] == 2026 and (r["w"] >= 10 and pp(r) >= GUIDE["bestPct"]["rows"][-1]["pct"] or r["streak"] >= GUIDE["seasonStreak"]["rows"][-1]["n"] or r["start"] >= GUIDE["startStreak"]["rows"][-1]["n"]):
        CHANGED.append(f"{NAME[r['team']]} 2026: {r['w']}-{r['l']} ({pp(r)}), {r['streak']} wins in a row" + (f", {r['start']} to begin" if r["start"] >= 10 else ""))


# ======== players: NBA.com's play-by-play box scores of every playoff game, 1996-97 to 2025-26 ========
import unicodedata
QDIR = sys.argv[1]
NBACOM = {"CHH": "CHA", "NJN": "BKN", "NOH": "NOP", "SEA": "OKC", "VAN": "MEM", "NOK": "NOP"}
ALIAS = {"camjohnson": "cameronjohnson", "nicclaxton": "nicolasclaxton"}
def pkey(name):
    n = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"[ ,]+(jr|sr|ii|iii|iv)\.?$", "", n.strip())
    n = re.sub(r"[^a-z]", "", n)
    return ALIAS.get(n, n)
CAREER = D("nba-career-seasons-2026-27.json")["players"]
FIRST_NBA = {pkey(n): min(r[0] for r in L) for n, L in CAREER.items()}
REG_G = {pkey(n): sum(r[1] for r in L) for n, L in CAREER.items()}
FIRST_FILE = {}      # a player's first season in NBA.com's play-by-play files, any game
def full(name):
    """his whole NBA career is in NBA.com's play-by-play files: his first season is 1996-97 or later by the NBA Guide's register
    (players of the last seasons), or his first game in the files is from 1997-98 on"""
    k = pkey(re.sub(r"[*^]", "", name))
    return FIRST_NBA.get(k, "0") >= "1996-97" or FIRST_FILE.get(k, "0") > "1996-97"
SER_OF = {}
for s_ in PO:
    for g in s_["g"]: SER_OF[(g[0], g[3])] = s_
PG = []          # player-games: (season, year, level, date, pid, team, stats{}, opp team)
NAMES = {}
COLS = None
for f in sorted(glob.glob(os.path.join(QDIR, "quarters-*.json.gz"))):
    q = json.load(gzip.open(f))
    COLS = q["cols"]; NAMES.update(q["names"])
    season_ = os.path.basename(f)[9:16]
    for gid, g in q["games"].items():
        for pid in g["p"]:
            k = pkey(q["names"].get(pid, pid))
            if k not in FIRST_FILE: FIRST_FILE[k] = season_
        if g["type"] != "po": continue
        h = NBACOM.get(g["home"], g["home"])
        s_ = SER_OF.get((g["d"], h))
        if not s_: stop(f"NBA.com's playoff game {g['d']} at {h} is in no series")
        for pid, pv in g["p"].items():
            tot = [0] * len(COLS)
            for row in pv["q"]:
                for i in range(1, len(COLS)): tot[i] += row[i]
            st = dict(zip(COLS[1:], tot[1:]))
            if not any(st.values()) and not pv["q"]: continue
            PG.append((s_["season"], s_["year"], s_["level"], g["d"], pid, NBACOM.get(pv["t"], pv["t"]), st))
# 2026: ESPN's box scores (they give every player who played, and the official blocks; NBA.com's play-by-play has no line for
# a game without a stat and is off in blocks now and then); NBA.com's 2026 lines are the check on them
ESPNC = {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}
nb26 = {(x[3], pkey(NAMES[x[4]])): x for x in PG if x[0] == "2025-26"}
by26 = {}
for x in nb26.values(): by26.setdefault(pkey(NAMES[x[4]]), x[4])
PG = [x for x in PG if x[0] != "2025-26"]
diff26, cnt26 = collections.Counter(), 0
for g in json.load(open(sys.argv[2]))["games"]:
    if g["type"] == "play-in": continue
    h = ESPNC.get(g["home"]["abbr"], g["home"]["abbr"])
    s_ = SER_OF.get((g["date"], h))
    if not s_: stop(f"ESPN's 2026 game {g['date']} at {h} is in no series")
    for pl in g["players"]:
        if not pl.get("played"): continue
        k = pkey(pl["name"])
        pid = by26.get(k) or f"espn{pl['id']}"
        NAMES.setdefault(pid, pl["name"])
        team = ESPNC.get(g[pl["side"]]["abbr"], g[pl["side"]]["abbr"])
        st = {c: pl.get(c) or 0 for c in COLS[1:]}
        PG.append((s_["season"], s_["year"], s_["level"], g["date"], pid, team, st))
        nbx = nb26.get((g["date"], k))
        if nbx:
            cnt26 += 1
            for c in ("pts", "reb", "ast", "stl", "blk", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"):
                if nbx[6][c] != st[c]: diff26[c] += 1
        elif any(st[c] for c in ("pts", "reb", "ast", "stl", "blk")): diff26["not in NBA.com"] += 1
check("players", [f"2026 from ESPN's box scores ({sum(1 for x in PG if x[0] == '2025-26')} player-games); laid against NBA.com's 2026 lines ({cnt26} player-games): "
                  + (", ".join(f"{c} differs in {n}" for c, n in diff26.items()) or "no number differs")])
KEYS = collections.defaultdict(set)
for pid, n in NAMES.items(): KEYS[pkey(n)].add(pid)
FIRST_SEASON = "1996-97"
check("players", [f"NBA.com's play-by-play box scores: {len(PG)} player-games in {len({(x[3], x[5]) for x in PG}) // 2} playoff games, 1996-97 to 2025-26"])


def pids(name):
    k = pkey(re.sub(r"[*^]", "", name))
    return KEYS.get(k, set())


# per player: playoff seasons, games, 40-point games, triple-doubles
by_pid = collections.defaultdict(list)
for x in PG: by_pid[x[4]].append(x)
def td(st): return sum(1 for k in ("pts", "reb", "ast", "stl", "blk") if st[k] >= 10) >= 3
first_po = {pid: min(x[0] for x in L) for pid, L in by_pid.items()}

# ---- p. 141: most seasons in the playoffs, and in a row ----
def seasons_of(pid): return sorted({x[0] for x in by_pid[pid]})
def run_of(ss):
    best, run, prev = (0, None, None), 0, None
    for se in ss:
        y = int(se[:4]); run = run + 1 if prev is not None and y == prev + 1 else 1; prev = y
        if run > best[0]: best = (run, None, se)
    return best
for key in ("playoffSeasons", "playoffSeasonsRow"):
    rows, notes = [], []
    for r in GUIDE[key]["rows"]:
        ids = pids(r["player"])
        if len(ids) != 1:
            if r["last"] >= FIRST_SEASON: notes.append(f"{r['player']}: {len(ids)} NBA.com ids by name")
            rows.append(dict(r)); continue
        pid = next(iter(ids)); ss = seasons_of(pid)
        ss25 = [x for x in ss if x <= "2024-25"]
        if full(r["player"]):
            n = len(ss25) if key == "playoffSeasons" else run_of(ss25)[0]
            if (n, ss25[0] if key == "playoffSeasons" else r["first"], ss25[-1]) != (r["n"], r["first"], r["last"]) and key == "playoffSeasons":
                notes.append(f"{r['player']}: printed {r['n']} ({r['first']} to {r['last']}), NBA.com {n} ({ss25[0]} to {ss25[-1]})")
            elif key == "playoffSeasonsRow" and n != r["n"]: notes.append(f"{r['player']}: printed {r['n']} in a row, NBA.com {n}")
        elif key == "playoffSeasons" and r["last"] >= FIRST_SEASON and ss25 and ss25[-1] != r["last"]:
            notes.append(f"{r['player']}: printed last {r['last']}, NBA.com {ss25[-1]}")
        new = dict(r)
        if "2025-26" in ss:
            if key == "playoffSeasons": new.update(n=r["n"] + 1, last="2025-26", was=r["n"])
            elif r["last"] == "2024-25": new.update(n=r["n"] + 1, last="2025-26", was=r["n"])
        rows.append(new)
    have = {pkey(r["player"]) for r in rows}
    cut = GUIDE[key]["rows"][-1]["n"]
    for pid, L in by_pid.items():
        ss = seasons_of(pid)
        if not full(NAMES[pid]) or pkey(NAMES[pid]) in have or "2025-26" not in ss: continue
        n = len(ss) if key == "playoffSeasons" else run_of(ss)[0]
        if n >= cut: rows.append({"player": NAMES[pid], "n": n, "first": ss[0], "last": "2025-26", "new": True})
    rows.sort(key=lambda r: (-r["n"], r["player"].split()[-1]))
    checked = sum(1 for r in GUIDE[key]["rows"] if full(r["player"]))
    check(key, [f"Players whose NBA careers began in 1996-97 or later ({checked} of {len(GUIDE[key]['rows'])}) counted from NBA.com's box scores" +
                ("; all agree" if not notes else "") + "; the others rest on the guide (a 2026 season is added from NBA.com's box scores)"] + notes)
    put(key, rows)
    for r in rows:
        if r.get("was") or r.get("new"): CHANGED.append(f"{GUIDE[key]['title']}: {r['player']} {r.get('was', '–')} to {r['n']}")

# ---- p. 142: most regular-season games without a playoff game ----
played26 = {pkey(NAMES[x[4]]) for x in PG if x[0] == "2025-26"}
ever = {pkey(NAMES[x[4]]) for x in PG}
active = {pkey(n): n for n, L in CAREER.items() if any(r[0] == "2025-26" for r in L) and not n.isupper()}   # the register's team-total lines are in capitals
cut = GUIDE["noPlayoffsActive"]["rows"][-1]["games"]
none_all = sorted([(REG_G[k], active[k]) for k in active if k not in ever and FIRST_NBA[k] >= "1996-97"], reverse=True)
tenth = none_all[9][0] if len(none_all) >= 10 else 0
none_ = [x for x in none_all if x[0] >= tenth]          # ten rows, and any tied with the tenth, as the guide keeps it
before = sorted([(REG_G[k], active[k]) for k in active if (k not in ever or k in played26 and not any(pkey(NAMES[x[4]]) == k for x in PG if x[0] < "2025-26"))
                 and FIRST_NBA[k] >= "1996-97" and REG_G[k] >= cut], reverse=True)
pr = [(r["games"], pkey(r["player"])) for r in GUIDE["noPlayoffsActive"]["rows"]]
cnt = [(g, pkey(n)) for g, n in before]
same, op, oc = cmp_rows("noPlayoffsActive", pr, cnt, "")
check("noPlayoffsActive", [f"Active players' regular-season games from the NBA Guide's register and their playoff games from the box scores (NBA.com's play-by-play from 1996-97, ESPN's for 2026), "
                           f"as the guide stood before the 2026 playoffs: {same} of {len(pr)} printed rows agree" + ("" if oc else ", and no other")] +
      [f"printed, not counted: {x}" for x in op] + [f"counted, not printed: {x}" for x in oc])
for key in ("noPlayoffs", "noPlayoffsActive"):
    rows = [r for r in GUIDE[key]["rows"] if pkey(r["player"]) not in played26]
    if key == "noPlayoffsActive":
        rows += [{"player": n, "games": g, "new": True} for g, n in none_ if pkey(n) not in {pkey(r["player"]) for r in rows}]
        rows.sort(key=lambda r: -r["games"])
    gone = [r["player"] for r in GUIDE[key]["rows"] if pkey(r["player"]) in played26]
    put(key, rows, off2026=gone)
    if gone: CHANGED.append(f"{GUIDE[key]['title']}: {', '.join(gone)} played in the 2026 playoffs and come off")
    check(key, [f"The 2025-26 regular season is in the guide's numbers (it went to press after it); players who played in the 2026 playoffs (NBA.com) come off: {', '.join(gone) or 'none'}"]
          + ([f"Moved up into the list: {', '.join(n for g, n in none_ if pkey(n) not in {pkey(r['player']) for r in GUIDE[key]['rows']})}"] if key == "noPlayoffsActive" else []))

# ---- pp. 144-151: the best single postseasons and series ----
STATK = {"ppg": "pts", "rpg": "reb", "apg": "ast", "spg": "stl", "bpg": "blk", "fgPct": ("fgm", "fga"), "fg3Pct": ("fg3m", "fg3a"), "ftPct": ("ftm", "fta")}
MINS = {"avg": (8, 4), "fgPct": (40, 20), "fg3Pct": (8, 4), "ftPct": (20, 10)}
agg = collections.defaultdict(lambda: collections.Counter())
for x in PG:
    se, y, lv, d, pid, t, st = x
    for k in (("all", se, pid), (LV[lv], se, pid)):
        a_ = agg[k]; a_["g"] += 1
        for c, v in st.items(): a_[c] += v
from fractions import Fraction
def entries(stat, part, upto):
    key_ = STATK[stat]; out = []
    for (pt, se, pid), a_ in agg.items():
        if pt != part or se > upto: continue
        if isinstance(key_, tuple):
            m, at = a_[key_[0]], a_[key_[1]]
            if m < MINS[stat][0 if part == "all" else 1] or not at: continue
            out.append({"pid": pid, "season": se, "g": a_["g"], "made": m, "att": at, "v": Fraction(m, at)})
        else:
            if a_["g"] < MINS["avg"][0 if part == "all" else 1]: continue
            out.append({"pid": pid, "season": se, "g": a_["g"], "total": a_[key_], "v": Fraction(a_[key_], a_["g"])})
    return out
for stat in STATK:
    key = f"leadPo_{stat}"
    printed_all = GUIDE[key]["rows"]
    rows, notes, gnotes = {}, [], []
    for part, pr in printed_all.items():
        if isinstance(pr, str): rows[part] = pr; continue
        val = lambda r: Fraction(r["made"], r["att"]) if "made" in r else Fraction(r["total"], r["g"])
        cut = min(val(r) for r in pr)
        ent25 = entries(stat, part, "2024-25")
        # every printed row from 1996-97 on is a player-season (or series) in NBA.com's box scores, number for number
        for r in pr:
            if r["season"] < FIRST_SEASON: continue
            ids = pids(r["player"])
            hit = [e for e in ent25 if e["pid"] in ids and e["season"] == r["season"]]
            want = (r["g"], r.get("made", r.get("total")), r.get("att"))
            got = [(e["g"], e.get("made", e.get("total")), e.get("att")) for e in hit]
            if "made" in r and want[1:] in [x[1:] for x in got]:
                if want not in got: gnotes.append(f"{r['player']} {r['season']} ({part}): printed {r['g']} games, {got[0][0]} with a stat in NBA.com's play-by-play")
                continue
            if want not in got: notes.append(f"{part}: {r['player']} {r['season']}: printed {want[0]} games, {want[1]}" + (f"-{want[2]}" if want[2] else "") + f"; NBA.com {got or 'none'}")
        have = {(pid, r["season"]) for r in pr for pid in pids(r["player"])}
        miss = [e for e in ent25 if e["v"] > cut and (e["pid"], e["season"]) not in have]
        for e in miss: notes.append(f"{part}: NBA.com has {NAMES[e['pid']]} {e['season']} ({e['g']} games, {e.get('made', e.get('total'))}" + (f"-{e['att']}" if 'att' in e else "") + ") above the list's last value, not printed")
        new = [e for e in entries(stat, part, "2025-26") if e["season"] == "2025-26" and e["v"] >= cut]
        out = [dict(r) for r in pr]
        for e in new:
            r = {"player": NAMES[e["pid"]], "team": next(x[5] for x in PG if x[4] == e["pid"] and x[0] == "2025-26"), "season": "2025-26", "g": e["g"], "new": True}
            if "made" in e: r.update(made=e["made"], att=e["att"], pct=p3(e["made"], e["att"]) if e["made"] != e["att"] else "1.000")
            else: r.update(total=e["total"], avg=half_up(e["total"], e["g"], 2 if stat in ("spg", "bpg") else 1))
            out.append(r)
            CHANGED.append(f"{GUIDE[key]['title'].split(':')[0]}, {dict(all='overall', fr='first round', cs='conference semifinals', cf='conference finals', f='NBA Finals')[part]}: "
                           f"{r['player']} 2026 ({r.get('avg') or r.get('pct')}, {e['g']} games)")
        out.sort(key=lambda r: -val(r))
        rows[part] = out
    nchk = sum(1 for pr in printed_all.values() if not isinstance(pr, str) for r in pr if r["season"] >= FIRST_SEASON)
    check(key, [f"The {nchk} printed rows from 1996-97 on laid against NBA.com's box scores (minimums as printed on p. 151): {nchk - sum(1 for n in notes if 'printed' in n and 'not printed' not in n)} agree"
                + (" (makes and tries; games are not compared for a percentage: the play-by-play has no line for a game without a stat)" if gnotes else "")] + notes +
          ([f"Games: {'; '.join(gnotes)}"] if gnotes else []))
    put(key, rows)

# ---- p. 152: 40- and 50-point games; p. 153: triple-doubles; p. 154: teammates with 40 ----
def count_lists(key, test, label):
    rows, notes = [], []
    cut = GUIDE[key]["rows"][-1]["n"]
    for r in GUIDE[key]["rows"]:
        ids = pids(r["player"]); new = dict(r)
        if len(ids) == 1:
            pid = next(iter(ids)); L = sorted((x for x in by_pid[pid] if test(x[6])), key=lambda x: x[3])
            n25 = sum(1 for x in L if x[0] <= "2024-25"); n26 = sum(1 for x in L if x[0] == "2025-26")
            if full(r["player"]) and n25 != r["n"]: notes.append(f"{r['player']}: printed {r['n']}, NBA.com {n25}")
            if n26: new.update(n=r["n"] + n26, was=r["n"], last=L[-1][3])
        rows.append(new)
    have = {pkey(r["player"]) for r in rows}
    for pid, L in by_pid.items():
        if not full(NAMES[pid]) or pkey(NAMES[pid]) in have: continue
        hits = sorted((x for x in L if test(x[6])), key=lambda x: x[3])
        n25 = sum(1 for x in hits if x[0] <= "2024-25")
        if n25 >= cut: notes.append(f"NBA.com has {NAMES[pid]} with {n25}, at or above the cut, not printed")
        if len(hits) >= cut and any(x[0] == "2025-26" for x in hits): rows.append({"player": NAMES[pid], "n": len(hits), "last": hits[-1][3], "new": True})
    rows.sort(key=lambda r: -r["n"])
    nfull = sum(1 for r in GUIDE[key]["rows"] if full(r["player"]))
    check(key, [f"Players whose NBA careers began in 1996-97 or later ({nfull} of {len(GUIDE[key]['rows'])}) counted from NBA.com's box scores" +
                ("; all agree" if not notes else "")] + notes)
    put(key, rows)
    for r in rows:
        if r.get("was") is not None or r.get("new"): CHANGED.append(f"{GUIDE[key]['title']}: {r['player']} {r.get('was', '–')} to {r['n']}")
count_lists("pts40Playoffs", lambda st: st["pts"] >= 40, "40")
count_lists("pts50Playoffs", lambda st: st["pts"] >= 50, "50")
count_lists("tdPlayoffs", td, "td")
# one postseason
one = collections.Counter()
for x in PG:
    if td(x[6]): one[(x[4], x[0])] += 1
cut = GUIDE["tdOnePostseason"]["rows"][-1]["n"]
notes = []
for r in GUIDE["tdOnePostseason"]["rows"]:
    if r["year"] >= 1997:
        got = [one[(pid, f"{r['year'] - 1}-{str(r['year'])[2:]}")] for pid in pids(r["player"])]
        if r["n"] not in got: notes.append(f"{r['player']} {r['year']}: printed {r['n']}, NBA.com {got}")
pr = {(pkey(r["player"]), r["year"]) for r in GUIDE["tdOnePostseason"]["rows"]}
for (pid, se), n in one.items():
    y = int(se[:4]) + 1
    if n >= cut and (pkey(NAMES[pid]), y) not in pr and y <= 2025: notes.append(f"NBA.com has {NAMES[pid]} {y} with {n}, not printed")
add26 = [{"player": NAMES[pid], "n": n, "year": 2026, "new": True} for (pid, se), n in one.items() if se == "2025-26" and n >= cut]
check("tdOnePostseason", ["Postseasons from 1997 on counted from NBA.com's box scores" + ("; all agree" if not notes else "")] + notes)
put("tdOnePostseason", sorted(GUIDE["tdOnePostseason"]["rows"] + add26, key=lambda r: (-r["n"], -r["year"])))
for r in add26: CHANGED.append(f"Most triple-doubles in one postseason: {r['player']} {r['n']} in 2026")
# teammates with 40
games40 = collections.defaultdict(list)
for x in PG:
    if x[6]["pts"] >= 40: games40[(x[3], x[5])].append((NAMES[x[4]], x[6]["pts"]))
pairs40 = {k: v for k, v in games40.items() if len(v) >= 2}
pr = {r["date"] for r in GUIDE["teammates40"]["rows"]}
import datetime as _dt
def longdate(d): x = _dt.date.fromisoformat(d); return f"{x.strftime('%B')} {x.day}, {x.year}"
cnt = [longdate(d) for (d, t) in pairs40 if d <= "2025-07-01"]
miss = [d for d in cnt if d not in pr]
have = [r["date"] for r in GUIDE["teammates40"]["rows"] if int(r["date"][-4:]) >= 1997]
check("teammates40", [f"Games from 1997 on with two teammates at 40 or more in NBA.com's box scores: {len(cnt)}; the guide prints {len(have)} from 1997 on"
                      + ("; the same games" if sorted(cnt) == sorted(have) else f"; not printed: {miss}")] +
      [f"2026: {', '.join(longdate(d) for (d, t) in pairs40 if d >= '2026-01-01') or 'none'}"])
put("teammates40", GUIDE["teammates40"]["rows"])


# ======== quick facts (pp. 107-108) and Game 7 quick facts (p. 132): each line laid against what is built ========
PL = D("nba-playoffs.json"); FN = D("nba-finals.json"); FF26 = D("nba-finals-facts.json")["tables"]
most = {m["key"]: m["rows"] for m in PL["career"]["most"]}
rank = lambda key, name: next((i + 1 for i, r in enumerate(most[key]) if r["name"] == name), None)
sc = {r["what"]: r for r in OUT["scenariosAll"]["rows"]}
g7_26 = [s for s in G7 if s["year"] == 2026]
road_years = sorted({s["year"] for s in G7 if s["g"][6][2] > s["g"][6][4]})
run = 0
for y in range(2026, 1990, -1):
    if y in road_years: run += 1
    else: break
g7_per = collections.Counter(s["year"] for s in G7)
three_run = 0
for y in range(2026, 1990, -1):
    if g7_per[y] >= 3: three_run += 1
    else: break
top2 = sorted(((L[-1][1], c) for c, L in TEAMS.items() if L[-1][0] == "2025-26"), reverse=True)[:2]
f26 = next(s for s in PO if s["year"] == 2026 and s["level"] == 4)
fmvp = D("nba-history-2026-27.json")["awards"]["NBA Finals Most Valuable Player"]
fin = {s["year"]: s for s in PO if s["level"] == 4}
mvp_loser = [a_["season"] for a_ in fmvp if int(a_["season"]) in fin and code(a_["team"], int(a_["season"])) != fin[int(a_["season"])]["winner"]]
franchises_g7 = {t for s in G7 for t in s["teams"]}
low4 = sorted({(s["year"], s["winner"]) for s in S84 if s["level"] == 4 and s["seed"][s["winner"]] >= 4})
low7 = sorted({(s["year"], t) for s in S84 if s["level"] == 4 for t in s["teams"] if s["seed"][t] >= 7})
# 0.309.0: the three quick facts that had no check
_TL = json.load(open(os.path.join(ROOT, "src", "data", "boxchecks", "title-lists-check-2026-12-09.json")))["threeFranchises"]
if sorted(x["name"] for x in _TL["counted"]) != sorted(_TL["printed"]): stop(f"three franchises: counted {[x['name'] for x in _TL['counted']]}")
THREE = ("The NBA Guide's year-by-year player lines and the results: these four are the only players with a regular-season line for champions of three different franchises (" +
         "; ".join(f"{x['name']}: " + ", ".join(f"{NAME[c].split()[-1]} {'/'.join(str(y) for y in ys)}" for c, ys in x["franchises"].items()) for x in _TL["counted"]) + "). Counted by name, from regular-season lines.")
_champs = [(season, s_["winner"]) for season, L in RES["seasons"].items() for s_ in L if s_["round"] == "NBA FINALS"]
if [c for c in _champs if c[1] == "TOR"] != [("2018-19", "TOR")]: stop("Toronto's titles")
ONLY_OUTSIDE = f"The results: of {len(_champs)} champions through 2026, the 2018-19 Raptors are the only one based outside the United States."
_RB = D("nba-record-book-2026-27.json")
_age = lambda t: next(r["entries"][0] for r in _RB if r["book"] == "Playoffs" and r["title"].startswith(t))
_y, _o = _age("Youngest player, game"), _age("Oldest player, game")
if not (_y["value"] == "18 y, 191 d" and "Andrew Bynum" in _y["holder"] and _o["value"] == "43 y, 254 d" and "Robert Parish" in _o["holder"]): stop(f"ages: {_y} {_o}")
AGES = "The NBA Guide's record book has the same two ages (Bynum, May 6, 2006; Parish, May 11, 1997), and so does this guide's p. 81."
QF = {
    0: ("The titles table (p. 111) and the results: Boston 18, the Lakers 17.", "Still so after 2026 (New York's third title)."),
    1: ("Russell's 11 titles: the players' titles table (p. 140).", None),
    2: (f"The NBA Guide's Finals MVPs against the Finals results: the only one from the losing team is {', '.join(mvp_loser)} (Jerry West).", None),
    3: ("The Finals MVP table (p. 158).", "Unchanged by 2026 (Jalen Brunson's first)."),
    4: ("The coaches' titles table (p. 155).", "Unchanged by 2026 (Mike Brown's first)."),
    5: (f"Part 1's points list: {PL['singleGame']['all']['pts']['rows'][0]['name']}, {PL['singleGame']['all']['pts']['rows'][0]['pts']}, 4/20/1986, two overtimes.", "Unchanged by 2026."),
    6: (f"Part 1's points list: Baylor's 61 second, the highest without overtime.", "Unchanged by 2026."),
    7: (f"Part 1's points list: Mitchell's 57 third.", "Unchanged by 2026."),
    8: ("The seasons table (p. 141).", "LeBron James played his 19th playoff season in 2026: the record is now shared by three (Malone, Stockton, James)."),
    10: ("The results: first rounds were best-of-five from 1983-84 to 2001-02 and best-of-seven from 2002-03.", None),
    11: (f"The 2025-26 standings: the two best records were {NAME[top2[0][1]]} ({top2[0][0]} wins) and {NAME[top2[1][1]]} ({top2[1][0]}); the Finals were "
         f"{NAME[f26['teams'][0]]} and {NAME[f26['teams'][1]]}.", "Still so after 2026."),
    12: (f"The results since 1984: champions seeded fourth or lower: {', '.join(f'{y} {NAME[t]}' for y, t in low4)}.", "Still so after 2026 (New York was seeded third)."),
    13: (f"The results since 1984: Finals teams seeded seventh or lower: {', '.join(f'{y} {NAME[t]}' for y, t in low7)}.", "Still so after 2026."),
    15: ("Series scenarios (p. 129): 477-156.", f"After 2026: {sc['Teams that win Game 1 of a best-of-seven series']['w']}-{sc['Teams that win Game 1 of a best-of-seven series']['l']} "
         f"({sc['Teams that win Game 1 of a best-of-seven series']['pct']}%)."),
    16: ("The best postseasons (p. 139).", "Unchanged by 2026 (New York 16-3 is ninth)."),
    17: ("Series scenarios: 159-0.", f"After 2026: {sc['Teams that win the first three games of a best-of-seven series']['w']}-0."),
    18: ("Comebacks (p. 130): 13.", f"After 2026: {len(cb31)} (Detroit over Orlando and Philadelphia over Boston, both in the first round)."),
    19: (f"Part 1's career lists through 2026: points {rank('pts', 'LeBron James')}, field goals {rank('fgm', 'LeBron James')}, free throws {rank('ftm', 'LeBron James')}, "
         f"steals {rank('stl', 'LeBron James')}, games {rank('gp', 'LeBron James')}, minutes {rank('min', 'LeBron James')}, assists {rank('ast', 'LeBron James')} (behind Magic Johnson), "
         f"threes {rank('fg3m', 'LeBron James')} (behind {most['fg3m'][0]['name']} and {most['fg3m'][1]['name']}).", None),
    20: ("The Finals tab's career points (0.284.0): West 1,679, LeBron James 1,562.", "Unchanged by 2026."),
    21: (f"The results: {sum(1 for s in G7 if s['year'] <= 2025)} Game 7s through 2025.", f"After 2026: {len(G7)}."),
    22: ("The results: a road team won a Game 7 in every postseason from 2016 to 2025.", f"2026 had three road winners (Philadelphia at Boston, Cleveland at Detroit, San Antonio at Oklahoma City): {run} straight years."),
    23: ("The Finals Game 7s (p. 134).", "Unchanged by 2026."),
    9: (THREE, None), 14: (ONLY_OUTSIDE, None), 24: (AGES, None),      # 0.309.0
    25: ("The streaks table (p. 110).", None),
    26: ("The title streaks (p. 111).", None),
    27: ("Part 1's averages (Jordan 33.4) and the Finals tab's averages (Barry 36.3).", None),
    28: ("The Finals tab's 50-point games.", "Unchanged by 2026."),
}
put("quickFacts", [{"text": t, **({"check": QF[i][0]} if i in QF else {"check": None}), **({"now": QF[i][1]} if i in QF and QF[i][1] else {})}
                   for i, t in enumerate(GUIDE["quickFacts"]["rows"])])
G7F = {
    0: (f"The results: {sum(1 for s in G7 if s['year'] <= 2025)} through 2025.", f"After 2026: {len(G7)} (five in 2026)."),
    1: (f"The results: {len([t for t in NAME if t in franchises_g7])} of the 30 franchises have played one.", None),
    2: ("The Finals Game 7s (p. 134).", "Unchanged by 2026."),
    3: ("The results: Philadelphia 85, St. Louis 46, 4/6/1948, the 1948 semifinals.", None),
    11: ("The results: Rochester 79, New York 75, 1951 Finals; New York lost the first three.", None),
    13: ("The results: five first-round Game 7s in 2014, three of them on 5/3/2014.", "2026 had three first-round Game 7s."),
    14: (f"The results: five Game 7s in {', '.join(str(y) for y, n in sorted(g7_per.items()) if n == 5 and y <= 2025)}.", f"2026 had five too: the record is now four seasons'."),
    15: ("The results: three or more Game 7s every year from 2018 to 2025.", f"2026 had five: {three_run} straight years."),
    16: ("Printed twice on the page (with the line above).", f"{run} straight years after 2026."),
}
put("game7Facts", [{"text": t, "check": G7F[i][0] if i in G7F else None, **({"now": G7F[i][1]} if i in G7F and G7F[i][1] else {})} for i, t in enumerate(GUIDE["game7Facts"]["rows"])])
ERRATA.append({"page": 132, "what": "The line \"There has been at least one Game 7 road winner in each of the last 10 years\" is printed twice on the page (and once more on p. 108)."})

# ======== the NBA Finals recaps (pp. 159-168): each year's result and Finals MVP ========
bad = []
fres = {r["year"]: r for r in FN["results"]}
for r in GUIDE["recaps"]["rows"]:
    s_ = fin.get(r["year"])
    if not s_: bad.append(f"{r['year']}: no Finals in the results"); continue
    w = code(r["w"], r["year"]); l = code(r["l"], r["year"])
    ww = sum(1 for g in s_["g"] if gw(g) == s_["winner"])
    if (w, l, r["ws"], r["ls"]) != (s_["winner"], s_["loser"], ww, len(s_["g"]) - ww): bad.append(f"{r['year']}: printed {r['w']} def. {r['l']} {r['ws']}-{r['ls']}, results {s_['winner']} {ww}-{len(s_['g']) - ww}")
    m = next((a_["player"] for a_ in fmvp if int(a_["season"]) == r["year"]), None)
    if r.get("mvp") and m and pkey(r["mvp"]) != pkey(m): bad.append(f"{r['year']}: Finals MVP printed {r['mvp']}, the NBA Guide {m}")
    if r["year"] >= 1969 and not r.get("mvp"): bad.append(f"{r['year']}: no Finals MVP line read")
check("recaps", [f"Each year's Finals result against the results and its MVP against the NBA Guide's award list: {len(GUIDE['recaps']['rows']) - len(bad)} of {len(GUIDE['recaps']['rows'])} years agree"] + bad +
      ["The recaps' prose is not shown or checked; 2026 (New York 4, San Antonio 1, Finals MVP Jalen Brunson) is on the Finals tab"])
put("recaps", GUIDE["recaps"]["rows"] + [{"year": 2026, "w": "New York Knicks", "l": "San Antonio Spurs", "ws": 4, "ls": 1, "mvp": "Jalen Brunson", "new": True}])

# ---- p. 131: largest comebacks in a playoff game, laid against ESPN's plays (0.308.0; tools/postseason/comeback-check.mjs) ----
CB = json.load(open(os.path.join(ROOT, "src", "data", "boxchecks", "playoff-comebacks-2026-12-09.json")))
_MON = {m: i + 1 for i, m in enumerate("January February March April May June July August September October November December".split())}
def _iso(s):
    m = re.match(r"([A-Z][a-z]+) (\d+), (\d{4})$", s)
    return f"{m.group(3)}-{_MON[m.group(1)]:02d}-{int(m.group(2)):02d}"
def _long(d): return f"{[k for k, v in _MON.items() if v == int(d[5:7])][0]} {int(d[8:])}, {d[:4]}"
rows = GUIDE["comebacksPlayoffs"]["rows"]; bad = []; ok = 0
for r in rows:
    x = next((c for c in CB["rows"] if c["date"] == _iso(r["date"]) and c["winner"].split()[-1] == r["team"]), None)
    if not x: bad.append(f"{r['date']} {r['team']}: not in ESPN's plays as a comeback"); continue
    gm = re.search(r"game (\d)", x["notes"], re.I)
    if x["down"] != r["deficit"] or x["loser"].split()[-1] != r["opp"] or (gm and int(gm.group(1)) != r["game"]):
        bad.append(f"{r['date']}: printed {r['team']} down {r['deficit']} to the {r['opp']} in Game {r['game']}; ESPN's plays {x['winner']} down {x['down']} to {x['loser']} ({x['notes']})")
    else: ok += 1
cb_floor = min(r["deficit"] for r in rows)
cb_new = [c for c in CB["rows"] if c["date"] >= "2026" and c["type"] == "playoffs" and c["down"] >= cb_floor]
p26 = next(p for p in CB["pulls"] if p["from"] >= "2026")
def _round(n):
    n = n.split(" - ")[0]
    return "NBA Finals" if "Finals" in n and not re.search(r"East|West", n) else ("Conference Finals" if "Finals" in n else "Conference Semifinals" if "Semi" in n else "First Round")
add = [{"deficit": c["down"], "team": c["winner"].split()[-1], "opp": c["loser"].split()[-1], "date": _long(c["date"]),
        "game": int(re.search(r"game (\d)", c["notes"], re.I).group(1)), "round": _round(c["notes"]), "new": True} for c in cb_new]
# 0.310.0: every playoff game from 2002 to 2025 read (the user, 12/9: "the full pull should be good")
old = [p for p in CB["pulls"] if p["from"] < "2026"]
for p in old:
    y = int(p["from"][:4]); n = sum(len(s_["g"]) for s_ in SERIES if s_["year"] == y)
    if p["playoffGames"] != n: bad.append(f"{y}: ESPN has {p['playoffGames']} playoff games, the results {n}")
if sorted(int(p["from"][:4]) for p in old) != list(range(2002, 2026)): bad.append("the pulls do not cover 2002 to 2025")
games_old = sum(p["playoffGames"] for p in old)
short = [x for p in old for x in p["notUsable"] if x["type"] == "playoffs"]
open_ = sorted((x for x in short if x["bound"] is None or x["bound"] >= cb_floor), key=lambda x: x["game"])
ruled = [x for x in short if x not in open_]
others = [c for c in CB["rows"] if c["date"] < "2026" and c["type"] == "playoffs" and c["down"] >= cb_floor and not any(_iso(r["date"]) == c["date"] and c["winner"].split()[-1] == r["team"] for r in rows)]
if others: bad.append("down " + str(cb_floor) + " or more and not printed: " + "; ".join(f"{c['date']} {c['winner']} over {c['loser']}, down {c['down']}" for c in others))
nxt = sorted((c for c in CB["rows"] if c["date"] < "2026" and c["type"] == "playoffs" and c["down"] < cb_floor), key=lambda c: -c["down"])
nxt = [c for c in nxt if c["down"] == nxt[0]["down"]]
_g = lambda x: f"{_long(x['game'][:10])[:-6]}, {x['game'][:4]}, {x['game'][11:]}"
# 0.311.0: NBA.com's play-by-play (the user, 12/9: "please use nba.com") for the games ESPN could not settle and for 1998-2001
NB = json.load(open(os.path.join(ROOT, "src", "data", "boxchecks", "playoff-comebacks-nbacom-2026-12-09.json")))
if NB["notUsable"]: bad.append("NBA.com's plays do not end on the final: " + "; ".join(NB["notUsable"]))
settled = []
for x in open_:
    r = next((r for r in NB["rows"] if r["why"] == "ESPN short" and r["date"] == x["game"][:10] and r["final"] == x["final"]), None)
    if not r: bad.append(f"{x['game']}: not in NBA.com's plays"); continue
    if r["down"] >= cb_floor: bad.append(f"{x['game']}: the winner trailed by {r['down']} by NBA.com's plays and is not printed")
    settled.append((x, r))
n98 = sum(len(s_["g"]) for s_ in SERIES if 1998 <= s_["year"] <= 2001)
g98 = NB["groups"]["1998-2001"]
if (g98["games"], g98["usable"]) != (n98, n98): bad.append(f"1998-2001: NBA.com's plays cover {g98['usable']} of {g98['games']} games, the results have {n98}")
if g98["most"] >= cb_floor: bad.append(f"1998-2001: a winner trailed by {g98['most']} and is not printed")
top98 = [r for r in NB["rows"] if r["why"] == "1998-2001" and r["down"] == g98["most"]]
check("comebacksPlayoffs", [f"{ok} of {len(rows)} printed rows are ESPN's plays (the deficit, both teams, the date and the game number; each team's score taken as the most it has reached, so a play logged out of order cannot widen a gap)"] + bad + [
    f"Every playoff game from 2002 to 2025 was read from ESPN ({games_old:,} games, each year's count the results'): in the {games_old - len(short):,} whose plays end on the final score no other winner trailed by {cb_floor} or more "
    f"(next: {nxt[0]['down']}, " + "; ".join(f"{c['winner'].split()[-1]} over {c['loser'].split()[-1]}, {_long(c['date'])}" for c in nxt) + ")",
    f"The other {len(short)} have plays that are short of baskets or wrong (most are 2002 to 2006). In {len(ruled)} of them the winner cannot have trailed by {cb_floor}: the gap the plays show plus the points the line score says they lack is {max(x['bound'] for x in ruled)} at most",
    f"Not ruled out by ESPN's plays, {len(open_)} games: all settled by NBA.com's play-by-play (read 12/9/26), in which the most a winner trailed by is {max(r['down'] for _, r in settled)} (in brackets): " +
    "; ".join(f"{_g(x)} [{r['down']}]" for x, r in settled),
    f"1998 to 2001, which ESPN has no plays for: NBA.com's play-by-play of all {n98} playoff games; the most a winner trailed by is {g98['most']} (" +
    "; ".join(f"{r['winner']} in {r['game']}, {_long(r['date'])}" for r in top98) + ")",
    f"So from 1998 to 2025 the ten printed games are the only ones in which the winner trailed by {cb_floor} or more. It rests on ESPN's plays for {games_old - len(short):,} games, ESPN's plays and line scores for {len(ruled)}, and NBA.com's plays for {len(settled) + n98}",
    f"2026: {p26['usable']} of {p26['games']} postseason games have plays that end on the final score; {len(add)} winner{'' if len(add) == 1 else 's'} trailed by {cb_floor} or more" +
    ("".join(f" ({a['team']}, down {a['deficit']} to the {a['opp']} in Game {a['game']} of the {a['round']}, {a['date']}; the guide's list held no Finals game because none had reached {cb_floor})" for a in add)) +
    ("; " + "; ".join(f"{x['game']}: the plays stop {x['end']} for a {x['final']} final, and the winner cannot have trailed by more than {x['bound']}" for x in p26["notUsable"]) if p26["notUsable"] else ""),
    ])
if add: CHANGED.append("Largest comebacks in a playoff game (p. 131): " + "; ".join(f"the {a['team']} won Game {a['game']} of the {a['round']} after trailing the {a['opp']} by {a['deficit']} ({a['date']})" for a in add) + ".")
put("comebacksPlayoffs", sorted(rows + add, key=lambda r: (-r["deficit"], 1 if r.get("new") else 0)))
# ---- p. 133: teams that forced a Game 7 after trailing 3-0 (0.308.0) ----
f7 = [s for s in B7 if len(s["g"]) == 7 and max(wins_after(s, 3).values()) == 3]
bad = []
printed7 = [{"x": r} if isinstance(r, str) else r for r in GUIDE["force7"]["rows"]]
for s in [s for s in f7 if s["year"] <= 2025]:
    g7 = s["g"][6]; sc = f"{max(g7[2], g7[4])}-{min(g7[2], g7[4])}"
    if not any(r["x"].startswith(str(s["year"])) and sc in r["x"] and (NAME[s["winner"]].split()[-1] in r["x"].replace("-", "") or s["names"][s["winner"]] in r["x"]) for r in printed7):
        bad.append(f"{s['year']} {NAME[s['loser']]} against {NAME[s['winner']]} (Game 7 {sc}): not printed so")
n25 = sum(1 for s in f7 if s["year"] <= 2025)
if n25 != len(printed7): bad.append(f"the results have {n25} such series through 2025, the guide prints {len(printed7)}")
check("force7", [f"Every best-of-seven series from the results through 2025 in which a team lost the first three games and played a Game 7: {n25 - len([b for b in bad if 'not printed' in b])} of {len(printed7)} printed (the year, the Game 7 winner and its score), and no other"] + bad +
      [f"2026: {'none' if not any(s['year'] == 2026 for s in f7) else '; '.join(NAME[s['loser']] + ' against ' + NAME[s['winner']] for s in f7 if s['year'] == 2026)}"])
put("force7", GUIDE["force7"]["rows"])
OUT["leadMinimums"] = GUIDE["leadMinimums"]

# ======== the tables both guides print ========
FG = D("nba-finals-facts-guide-2026.json")["tables"]
shared = []
for k, t in GUIDE.items():
    if k in FG and isinstance(t, dict) and "rows" in t and k not in ("scenarios",):
        same = t["rows"] == FG[k]["rows"]
        shared.append({"key": k, "page": t["page"], "title": t["title"], "finalsPage": FG[k]["page"], "same": same,
                       "why": None if same else "the 2026 playoffs, between the two printings (4/20/26 and 6/2/26)"})
SHARED = shared

# ======== how the page shows each table: its columns, and display fields ========
wl = lambda x: f"{x[0]}-{x[1]}" + (f" ({pc1(x[0], x[0] + x[1])}%)" if x[0] + x[1] else "")
for r in OUT["game1"]["rows"] + OUT["home"]["rows"] + [OUT["game1"]["totals"], OUT["home"]["totals"]]:
    for k in ("fr", "cs", "cf", "f", "all"): r[k + "S"] = wl(r[k])
for r in OUT["gamesByRound"]["rows"]:
    for k in ("fr", "cs", "cf"): r[k + "S"] = f"{r[k][0]}" + (f" ({r[k][1]})" if r[k][1] else "")
    r["fS"] = f"{r['f'][0]}" + (" (sweep)" if r["f"][1] else "")
for r in OUT["firstRound"]["rows"]:
    r["m"] = f"{r['hi']} vs. {r['lo']}"; r["res"] = "def." if r["highWon"] else "lost to"; r["score"] = f"{r['a']}-{r['b']}"
for r in OUT["upsets"]["rows"]:
    r["m"] = f"No. {r['low']} over No. {r['high']}"; r["score"] = f"{r['a']}-{r['b']}"
for k in ("comeback31", "comeback20", "comebackHome2"):
    for r in OUT[k]["rows"]: r["champ"] = "won the title" if r["champion"] else ""
for r in OUT["longestPlayoffs"]["rows"]: pass
for r in OUT["teammates40"]["rows"]:
    r["game"] = f"{r['team']} {r['score']}, {r['opp']} {r['oppScore']}"; r["who"] = "; ".join(f"{p_['player']} {p_['pts']}" for p_ in r["players"])
for r in OUT["recaps"]["rows"]: r["series"] = f"{r['ws']}-{r['ls']}"
PART = {"all": "Overall", "fr": "First round", "cs": "Conf. semifinals", "cf": "Conf. finals", "f": "NBA Finals"}
for k in [k for k in OUT if k.startswith("leadPo_")]:
    flat = []
    for part, rows in OUT[k]["rows"].items():
        if isinstance(rows, str): flat.append({"part": PART[part], "player": rows}); continue
        for r in rows: flat.append({"part": PART[part], **r, "val": r.get("avg") or r.get("pct"), "tot": r.get("total") if "total" in r else f"{r['made']}-{r['att']}"})
    OUT[k]["rows"] = flat
COLS = {
    "quickFacts": [("text", "As printed"), ("check", "Checked against"), ("now", "After 2026")],
    "game7Facts": [("text", "As printed"), ("check", "Checked against"), ("now", "After 2026")],
    "appearances": [("team", "Team"), ("n", "Seasons", 1), ("first", "First"), ("last", "Last")],
    "streaks": [("team", "Team"), ("n", "Seasons", 1), ("first", "First"), ("last", "Last")],
    "missedWinning": [("season", "Season"), ("team", "Team"), ("w", "W", 1), ("l", "L", 1), ("pct", "Pct.", 1)],
    "madeLosing": [("season", "Season"), ("team", "Team"), ("w", "W", 1), ("l", "L", 1), ("pct", "Pct.", 1)],
    "overview": [("season", "Season"), ("series", "Best-of-7 series", 1), ("g1", "Won by Game 1 winner", 1), ("four", "Four games", 1), ("seven", "Seven games", 1)],
    "seedAdvance": [("seed", "Seed", 1), ("cf", "Conf. finals", 1), ("finals", "NBA Finals", 1), ("title", "Title", 1)],
    "seedSeries": [("seed", "Seed", 1), ("w", "W", 1), ("l", "L", 1), ("pct", "Pct.", 1)],
    "seedFirstRound": [("seed", "Seed", 1), ("gw", "Games W", 1), ("gl", "L", 1), ("gpct", "Pct.", 1), ("sw", "Series W", 1), ("sl", "L", 1), ("spct", "Pct.", 1)],
    "firstRound": [("year", "Year"), ("conf", "Conf."), ("m", "Seeds"), ("high", "Higher seed"), ("res", ""), ("low", "Lower seed"), ("score", "Series")],
    "upsets": [("m", "Upset"), ("year", "Year"), ("winner", "Winner"), ("loser", "Loser"), ("score", "Series"), ("round", "Round")],
    "game1": [("season", "Season"), ("frS", "First round"), ("csS", "Conf. semis"), ("cfS", "Conf. finals"), ("fS", "NBA Finals"), ("allS", "All series")],
    "home": [("season", "Season"), ("frS", "First round"), ("csS", "Conf. semis"), ("cfS", "Conf. finals"), ("fS", "NBA Finals"), ("allS", "All series")],
    "homeCourt": [("round", "Round"), ("w", "W", 1), ("l", "L", 1), ("pct", "Pct.", 1)],
    "scenariosAll": [("what", "Teams that…"), ("w", "W", 1), ("l", "L", 1), ("pct", "%", 1)],
    "comeback31": [("year", "Year"), ("team", "Team"), ("opp", "Opponent"), ("round", "Round"), ("champ", "")],
    "comeback20": [("year", "Year"), ("team", "Team"), ("opp", "Opponent"), ("round", "Round"), ("champ", "")],
    "comebackHome2": [("year", "Year"), ("team", "Team"), ("opp", "Opponent"), ("round", "Round"), ("champ", "")],
    "game7Road": [("year", "Year"), ("team", "Road winner"), ("opp", "At"), ("round", "Round")],
    "force7": [("x", "As printed")],
    "longestPlayoffs": [("date", "Date"), ("result", "Result (home team in capitals)"), ("ots", "OTs", 1), ("round", "Round")],
    "comebacksPlayoffs": [("deficit", "Deficit", 1), ("team", "Team"), ("opp", "Opponent"), ("date", "Date"), ("game", "Game", 1), ("round", "Round")],
    "gamesByRound": [("year", "Year"), ("frS", "First round (sweeps)"), ("csS", "Conf. semis"), ("cfS", "Conf. finals"), ("fS", "NBA Finals")],
    "close2": [("year", "Year"), ("n", "Games", 1)],
    "close3": [("year", "Year"), ("n", "Games", 1)],
    "matchupsPlayoffs": [("a", "Team"), ("b", "Team"), ("n", "Series", 1), ("first", "First"), ("last", "Last")],
    "bestPct": [("year", "Year"), ("team", "Team"), ("w", "W", 1), ("l", "L", 1), ("pct", "Pct.", 1)],
    "startStreak": [("year", "Year"), ("team", "Team"), ("n", "Wins", 1)],
    "seasonStreak": [("year", "Year"), ("team", "Team"), ("n", "Wins", 1)],
    "playoffSeasons": [("player", "Player"), ("n", "Seasons", 1), ("first", "First"), ("last", "Last")],
    "playoffSeasonsRow": [("player", "Player"), ("n", "Seasons", 1), ("first", "First"), ("last", "Last")],
    "noPlayoffs": [("player", "Player"), ("games", "Games", 1)],
    "noPlayoffsActive": [("player", "Player"), ("games", "Games", 1)],
    "pts40Playoffs": [("player", "Player"), ("n", "Games", 1), ("last", "Last")],
    "pts50Playoffs": [("player", "Player"), ("n", "Games", 1), ("last", "Last")],
    "tdPlayoffs": [("player", "Player"), ("n", "Triple-doubles", 1), ("last", "Last")],
    "tdOnePostseason": [("player", "Player"), ("n", "Triple-doubles", 1), ("year", "Year")],
    "teammates40": [("date", "Date"), ("round", "Round"), ("game", "Game"), ("who", "Players")],
    "recaps": [("year", "Year"), ("w", "Winner"), ("l", "Loser"), ("series", "Series"), ("mvp", "Finals MVP")],
}
for k in [k for k in OUT if k.startswith("leadPo_")]:
    pct = k.endswith("Pct")
    COLS[k] = [("part", "Round"), ("player", "Player"), ("team", "Team"), ("season", "Season"), ("g", "G", 1), ("tot", "Made-tried" if pct else "Total", 1), ("val", "Pct." if pct else "Avg.", 1)]
OUT["force7"]["rows"] = [{"x": t} for t in OUT["force7"]["rows"]]
for k, c in COLS.items(): OUT[k]["cols"] = [list(x) + [0] * (3 - len(x)) for x in c]
GROUPS = [("Quick facts", ["quickFacts", "game7Facts"]),
          ("Franchises", ["appearances", "streaks", "missedWinning", "madeLosing", "matchupsPlayoffs", "bestPct", "startStreak", "seasonStreak"]),
          ("Series and games", ["overview", "scenariosAll", "comeback31", "comeback20", "comebackHome2", "game7Road", "force7", "longestPlayoffs", "comebacksPlayoffs"]),
          ("Seeds and rounds since 1984", ["seedAdvance", "seedSeries", "seedFirstRound", "firstRound", "upsets", "game1", "home", "homeCourt", "gamesByRound", "close2", "close3"]),
          ("Players", ["playoffSeasons", "playoffSeasonsRow", "noPlayoffs", "noPlayoffsActive"] + [k for k in OUT if k.startswith("leadPo_")] +
           ["pts40Playoffs", "pts50Playoffs", "tdPlayoffs", "tdOnePostseason", "teammates40"]),
          ("The NBA Finals", ["recaps"])]
missing = [k for k in OUT if k != "leadMinimums" and k not in {x for g in GROUPS for x in g[1]}]
if missing: stop(f"tables in no group: {missing}")
for k in OUT:
    if k != "leadMinimums": OUT[k]["check"] = CHECKS.get(k, [])

NOTPROVEN = [
    "Every series and game before 1973-74 rests on the NBA Guide's season reviews alone; the Playoff Guide's own series overview, season by season back to 1946-47, agrees with them.",
    "Two scores of 1994 and 1996 have ESPN as the only other source and differ from the guide by a point (listed with the results); a 1980 date differs from NBA.com's game log by a day. None changes a count here.",
    "Player rows before 1996-97 rest on the guide; a 2026 season or game is added from ESPN's box scores, checked against NBA.com's play-by-play (one block differs in 1,821 player-games).",
    "Most regular-season games without a playoff game (active): the players moved up rest on the NBA Guide's register and on having no line in NBA.com's play-by-play since 1996-97; a playoff game without a stat leaves no line there.",
    "The players' titles, Finals, brothers, fathers and sons, coaches and MVP tables are the Finals Guide's tables (0.302.0), the same printing; they are not counted again here.",
]
RESULTS_SUMMARY = {"checked": RES["checked"], "fixes": RES["fixes"], "unresolved": RES["unresolved"]}
json.dump({"source": "NBA 2026 Playoff Guide, pp. 107-168 (dated 4/20/26), through the 2025 playoffs; checked against the NBA Guide 2026-27's season-by-season "
                     "playoff results (mended from NBA.com's and ESPN's box scores), its standings and register, NBA.com's play-by-play box scores (1996-97 on) "
                     "and ESPN's 2026 box scores; brought through the 2026 playoffs (tools/postseason/build-playoffs-facts.py)",
           "through": 2026, "groups": GROUPS, "tables": OUT, "shared": SHARED, "results": RESULTS_SUMMARY, "checks": CHECKS, "changed": CHANGED, "errata": ERRATA,
           "notProven": NOTPROVEN}, sys.stdout, ensure_ascii=False, separators=(",", ":"))
