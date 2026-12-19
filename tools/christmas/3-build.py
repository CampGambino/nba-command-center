"""Builds src/data/christmas-guide-2026.json from the 2026 NBA Christmas Day Media Guide (30 pages, 12/16/26).
Lists are typed from the guide's text (pdftotext -layout), with the page each comes from. Games (pp. 23-30) are read by
column crops (pdftotext -x 0 / 306 -W 306) and joined to franchises; three typos are corrected against ESPN (see `fix`).
Row shape for single-game lists: [value, player, year, team as printed, "vs"|"at", opponent as printed, ot or null]."""
import json, sys

def rows(text):
    out = []
    for ln in text.strip().split("\n"):
        v, player, year, team, where, opp, ot = [x.strip() for x in ln.split("|")]
        out.append([float(v) if "." in v else int(v), player, int(year), team, where, opp, ot or None])
    return out

SINGLE = {
 "pts": ("p. 14", 10, rows("""
60|Bernard King|1984|New York|vs|New Jersey|
59|Wilt Chamberlain|1961|Philadelphia Warriors|at|New York|2OT
56|Nikola Jokić|2025|Denver|vs|Minnesota|OT
50|Luka Dončić|2023|Dallas|at|Phoenix|
50|Rick Barry|1966|San Francisco|at|Cincinnati|
47|Jerry West|1963|LA Lakers|at|New York|
46|Tracy McGrady|2002|Orlando|vs|Detroit|
45|Dominique Wilkins|1987|Atlanta|at|Philadelphia|
45|Tom Heinsohn|1961|Boston|at|Syracuse|
45|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|""")),
 "reb": ("p. 14", 5, rows("""
36|Wilt Chamberlain|1961|Philadelphia Warriors|at|New York|2OT
34|Bill Russell|1965|Boston|at|Baltimore|
34|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|
33|Bill Russell|1958|Boston|at|New York|
31|Bill Russell|1964|Boston|vs|Detroit|""")),
 "ast": ("p. 14", 8, rows("""
18|Nate Archibald|1972|Kansas City-Omaha|vs|Milwaukee|
18|Guy Rodgers|1966|Chicago|at|New York|
17|Oscar Robertson|1961|Cincinnati|vs|LA Lakers|
16|Chris Paul|2022|Phoenix|at|Denver|OT
16|Nate Archibald|1975|Kansas City|at|Phoenix|
16|Oscar Robertson|1965|Cincinnati|vs|San Francisco|
16|Oscar Robertson|1963|Cincinnati|vs|St. Louis|
16|Oscar Robertson|1960|Cincinnati|vs|Detroit|""")),
 "blk": ("p. 14", 3, rows("""
8|DeAndre Jordan|2011|LA Clippers|at|Golden State|
7|Rudy Gobert|2018|Utah|vs|Portland|
7|Elvin Hayes|1980|Washington|vs|New Jersey|""")),
 "stl": ("p. 15", 9, rows("""
7|Kyrie Irving|2016|Cleveland|vs|Golden State|
6|Jrue Holiday|2019|New Orleans|at|Denver|
6|Russell Westbrook|2015|Oklahoma City|vs|Chicago|
6|Derrick Rose|2010|Chicago|at|New York|
6|Doug Christie|2002|Sacramento|at|LA Lakers|
6|Michael Jordan|1986|Chicago|at|New York|
6|Michael Ray Richardson|1979|New York|vs|New Jersey|
6|Paul Westphal|1975|Phoenix|vs|Kansas City|
6|Kevin Porter|1974|Washington|vs|Atlanta|""")),
 "fgm": ("p. 15", 5, rows("""
23|Wilt Chamberlain|1961|Philadelphia Warriors|at|New York|2OT
19|Bernard King|1984|New York|vs|New Jersey|
19|Rick Barry|1966|San Francisco|at|Cincinnati|
19|Jerry West|1963|LA Lakers|at|New York|
19|Tom Heinsohn|1961|Boston|at|Syracuse|""")),
 "3pm": ("p. 15", 10, rows("""
9|Jamal Murray|2025|Denver|vs|Minnesota|OT
8|Stephen Curry|2024|Golden State|vs|LA Lakers|
8|Luka Dončić|2023|Dallas|at|Phoenix|
8|Grayson Allen|2023|Phoenix|vs|Dallas|
8|Patty Mills|2021|Brooklyn|at|LA Lakers|
7|Caleb Martin|2024|Philadelphia|at|Boston|
7|Landry Shamet|2022|Phoenix|at|Denver|OT
7|Kyrie Irving|2020|Brooklyn|at|Boston|
7|Duncan Robinson|2020|Miami|vs|New Orleans|
7|Brandon Ingram|2019|New Orleans|at|Denver|""")),
 "ftm": ("p. 15", 5, rows("""
22|Nikola Jokić|2025|Denver|vs|Minnesota|OT
22|Bernard King|1984|New York|vs|New Jersey|
18|Nikola Jokić|2023|Denver|vs|Golden State|
18|Tracy McGrady|2002|Orlando|vs|Detroit|
18|Richie Guerin|1962|New York|vs|Syracuse|""")),
}
# blk: p. 14 prints "6 Many Tied 2022 Phoenix at Denver (OT)" under the three named rows: the list stops above the 6s.
SINGLE_CUT = {"blk": "p. 14: \"6 Many Tied\", so no place below 3rd can be said", "3pm": "p. 15 prints ten rows; whether every 7 is among them is not said"}

ROOKIE = {
 "pts": ("p. 16", rows("""
45|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|
35|Walt Bellamy|1961|Chicago|vs|Detroit|
34|LeBron James|2003|Cleveland|at|Orlando|OT""")),
 "reb": ("p. 16", rows("""
34|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|
23|Wayne Embry|1958|Cincinnati|vs|St. Louis|
22|Greg Smith|1968|Milwaukee|vs|Detroit|""")),
 "ast": ("p. 16", rows("""
16|Oscar Robertson|1960|Cincinnati|vs|Detroit|
12|Mark Jackson|1987|New York|vs|Detroit|""")),
 "blk": ("p. 16", rows("""
6|Larry Smith|1980|Golden State|at|Portland|
5|Mark Eaton|1982|Utah|vs|Phoenix|
5|Tree Rollins|1977|Atlanta|at|Washington|""")),
 "stl": ("p. 16", rows("""
5|Brandin Podziemski|2023|Golden State|at|Denver|
5|Hollis Copeland|1979|New York|vs|New Jersey|""")),
 "fgm": ("p. 16", rows("""
15|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|""")),
 "3pm": ("p. 16", rows("""
6|Kyle Kuzma|2017|LA Lakers|vs|Minnesota|
5|Quentin Grimes|2021|New York|vs|Atlanta|""")),
 "ftm": ("p. 16", rows("""
15|Wilt Chamberlain|1959|Philadelphia Warriors|vs|Syracuse|
12|Adrian Dantley|1976|Buffalo|vs|Detroit|
12|Paul Arizin|1950|Philadelphia Warriors|vs|New York|OT""")),
}
ROOKIE_NOTE = {"fgm": "p. 16: \"13 Many Tied\" under Chamberlain's 15"}

def career(text):
    out = []
    for ln in text.strip().split("\n"):
        v, player, g = [x.strip() for x in ln.split("|")]
        out.append([float(v) if "." in v else int(v), player, int(g) if g else None])
    return out

CAREER = {  # p. 12, "Through Christmas 2025. Games played in parentheses."
 "pts": career("525|LeBron James|20\n395|Kobe Bryant|16\n377|Oscar Robertson|12\n367|Kevin Durant|13\n314|Dwyane Wade|13\n288|Russell Westbrook|13\n273|James Harden|10\n272|Shaquille O'Neal|13\n239|Dolph Schayes|13\n237|Walt Bellamy|9"),
 "reb": career("176|Bill Russell|8\n163|Wes Unseld|9\n155|Shaquille O'Neal|13\n152|Wilt Chamberlain|6\n145|LeBron James|20\n144|Dolph Schayes|13\n136|Wayne Embry|10\n134|Jerry Lucas|7\n130|Walt Bellamy|9\n126|Willis Reed|8"),
 "ast": career("145|Oscar Robertson|12\n142|LeBron James|20\n99|Russell Westbrook|13\n85|Kobe Bryant|16\n81|James Harden|10\n80|Dwyane Wade|13\n76|Chris Paul|10\n74|Stephen Curry|12\n71|Guy Rodgers|7\n69|Walt Frazier|11"),
 "blk": career("25|Shaquille O'Neal|13\n22|Elvin Hayes|7\n21|DeAndre Jordan|8\n19|Dwight Howard|9\n17|Rudy Gobert|4\n16|Amar'e Stoudemire|7\n16|Kevin Durant|13\n15|Draymond Green|11\n14|LeBron James|20"),
 "stl": career("30|Russell Westbrook|13\n30|LeBron James|20\n24|Scottie Pippen|7\n23|Dwyane Wade|13\n17|Kobe Bryant|16\n17|Michael Jordan|6\n17|Michael Ray Richardson|5\n16|Chris Paul|10\n16|Stephen Curry|12\n16|Kevin Durant|13"),
 "fgm": career("187|LeBron James|20\n137|Kobe Bryant|16\n126|Oscar Robertson|12\n119|Kevin Durant|13\n113|Dwyane Wade|13\n105|Shaquille O'Neal|13\n103|Russell Westbrook|13\n96|Walt Bellamy|9\n83|James Harden|10\n81|Bob Cousy|11"),
 "3pm": career("32|LeBron James|20\n31|James Harden|10\n30|Kevin Durant|13\n28|Klay Thompson|11\n28|Stephen Curry|12\n24|JJ Redick|11\n22|Jamal Murray|6\n22|Kyrie Irving|7\n20|Khris Middleton|5\n20|Al Horford|8"),
 "ftm": career("125|Oscar Robertson|12\n119|LeBron James|20\n106|Kobe Bryant|16\n99|Kevin Durant|13\n87|Dolph Schayes|13\n84|Dick Van Arsdale|12\n80|Dwyane Wade|13\n76|Richie Guerin|9\n76|James Harden|10\n72|Russell Westbrook|13"),
 "g": career("20|LeBron James|\n16|Kobe Bryant|\n13|Shaquille O'Neal|\n13|Russell Westbrook|\n13|Dolph Schayes|\n13|Earl Monroe|\n13|Kevin Durant|\n13|Dwyane Wade|"),
}
CAREER_CUT = {"blk": "p. 12: \"13 Many tied\" after LeBron James's 14", "g": "p. 12: \"12 Many tied\" after the 13s"}
PER_GAME = {  # p. 13, minimum two games
 "pts": career("43.3|Tracy McGrady|3\n35.0|Anthony Edwards|2\n32.5|Nikola Jokić|6\n32.2|Jerry West|6\n31.7|Wilt Chamberlain|6\n31.5|George Gervin|2\n31.4|Oscar Robertson|12\n31.0|Rick Barry|3\n30.5|Victor Wembanyama|2\n30.4|Joel Embiid|5"),
 "reb": career("25.3|Wilt Chamberlain|6\n22.0|Bill Russell|8\n20.5|Maurice Stokes|2\n19.1|Jerry Lucas|7\n18.1|Wes Unseld|9\n17.0|Nate Thurmond|5\n16.5|Greg Smith|2\n16.3|Moses Malone|3\n15.8|Willis Reed|8\n15.0|Bob Pettit|6"),
 "ast": career("12.5|John Wall|2\n12.1|Oscar Robertson|12\n10.8|Nate Archibald|5\n10.1|Guy Rodgers|7\n10.0|Jerry Fleishman|2\n9.7|Isiah Thomas|3\n9.7|Avery Johnson|3\n9.0|Magic Johnson|2\n9.0|Norm Van Lier|5\n9.0|Nikola Jokić|6"),
 "blk": career("4.25|Rudy Gobert|4\n4.00|Mark Eaton|2\n3.14|Elvin Hayes|7\n3.00|Mitchell Robinson|3\n3.00|Terry Tyler|2\n3.00|Otto Moore|5\n2.67|Hassan Whiteside|3\n2.67|Rick Mahorn|3\n2.67|Moses Malone|3\n2.67|Alonzo Mourning|3"),
 "stl": career("4.00|Doug Christie|2\n3.50|Eddie Jones|2\n3.50|John Shumate|2\n3.43|Scottie Pippen|7\n3.40|Michael Ray Richardson|5\n3.00|Magic Johnson|2\n3.00|Pete Maravich|4\n2.83|Michael Jordan|6\n2.75|Gary Payton|4\n2.67|Donovan Mitchell|3\n2.67|Isiah Thomas|3\n2.67|Charlie Scott|4"),
}

TEAM_GAME = {  # p. 17, team highs in one game; [value, team, "vs"|"at", opponent, year, ot]
 "pts": [[162, "Syracuse", "vs", "New York", 1960, None]],
 "fgm": [[65, "Syracuse", "vs", "New York", 1960, None]],
 "fga": [[126, "Philadelphia Warriors", "at", "New York", 1961, "2OT"], [125, "New York", "vs", "Philadelphia Warriors", 1961, "2OT"], [122, "Phoenix", "vs", "Atlanta", 1970, None]],
 "fgPct": [[64.7, "Portland", "vs", "LA Lakers", 1983, None, "55-of-85"]],
 "3pm": [[21, "Philadelphia", "vs", "Milwaukee", 2019, None], [21, "New York", "vs", "Cleveland", 2025, None]],
 "3pa": [[51, "Houston", "at", "Golden State", 2019, None]],
 "3pPct": [[66.7, "Philadelphia", "vs", "Washington", 1988, None, "8-of-12, minimum 10 3PA"]],
 "ftm": [[45, "Waterloo", "vs", "Indianapolis", 1949, None]],
 "fta": [[60, "Waterloo", "vs", "Indianapolis", 1949, None]],
 "ftPct": [[1.000, "Miami", "vs", "Oklahoma City", 2012, None, "19-of-19"], [1.000, "Philadelphia", "at", "Boston", 2024, None, "19-of-19"], [1.000, "LA Lakers", "at", "Golden State", 2024, None, "18-of-18"], [1.000, "Phoenix", "at", "Golden State", 2021, None, "16-of-16"], [1.000, "New Orleans", "at", "Denver", 2019, None, "12-of-12"], [1.000, "Dallas", "vs", "Minnesota", 2024, None, "11-of-11"]],
 "oreb": [[28, "Cleveland", "vs", "Detroit", 1979, None, "official statistic since 1973-74"]],
 "dreb": [[51, "Boston", "at", "New York", 1985, "2OT", "official statistic since 1973-74"], [50, "Phoenix", "vs", "LA Lakers", 1973, None]],
 "reb": [[76, "Detroit", "vs", "Minneapolis", 1958, "OT"], [75, "Boston", "at", "New York", 1958, None]],
 "ast": [[41, "Portland", "vs", "LA Lakers", 1983, None]],
 "stl": [[16, "Atlanta", "at", "Washington", 1974, None]],
 "blk": [[16, "Philadelphia", "at", "Washington", 1979, None]],
}
TEAM_GAME_NOTE = "p. 17 prints one line a stat, and a second (and third) where the first came in overtime or a tie: the regulation line is the next one where shown. The page's two-line layout for FGA, DREB and REB is read as: first line overtime, second regulation."

# pp. 5-9: each franchise's Christmas single-game highs, for the ten teams playing in 2026. [value, player, "vs"|"at", opponent as printed, year, ot]
FRANCHISE = {
 "SAS": {"page": "p. 5", "pts": [[42, "Victor Wembanyama", "at", "New York", 2024, None]], "reb": [[19, "David Robinson", "at", "LA Lakers", 1999, None]], "ast": [[13, "Manu Ginóbili", "vs", "Oklahoma City", 2014, None]]},
 "NYK": {"page": "p. 5", "pts": [[60, "Bernard King", "vs", "New Jersey", 1984, None]], "reb": [[28, "Willis Reed", "vs", "Philadelphia", 1968, None]], "ast": [[13, "Dick McGuire", "vs", "Syracuse", 1954, None]]},
 "MIA": {"page": "p. 6", "pts": [[40, "Dwyane Wade", "vs", "LA Lakers", 2006, None]], "reb": [[17, "Hassan Whiteside", "vs", "New Orleans", 2015, "OT"], [17, "Shaquille O'Neal", "vs", "LA Lakers", 2005, None]], "ast": [[11, "Dwyane Wade", "vs", "LA Lakers", 2006, None], [11, "Tim Hardaway", "at", "Chicago", 1997, None]]},
 "BOS": {"page": "p. 6", "pts": [[45, "Tom Heinsohn", "at", "Syracuse", 1961, None]], "reb": [[34, "Bill Russell", "at", "Baltimore", 1965, None]], "ast": [[13, "Rajon Rondo", "at", "New York", 2011, None]]},
 "PHI": {"page": "p. 7", "pts": [[41, "Billy Cunningham", "at", "Baltimore", 1969, None]], "reb": [[25, "Wilt Chamberlain", "at", "Baltimore", 1967, None]], "ast": [[14, "Ben Simmons", "vs", "Milwaukee", 2019, None]]},
 "LAL": {"page": "p. 7", "pts": [[47, "Jerry West", "at", "New York", 1963, None]], "reb": [[22, "Wilt Chamberlain", "vs", "Boston", 1970, None]], "ast": [[12, "Nick Van Exel", "at", "Phoenix", 1996, None]]},
 "OKC": {"page": "p. 8", "pts": [[44, "Kevin Durant", "vs", "Denver", 2010, None]], "reb": [[18, "Marvin Webster", "vs", "LA Lakers", 1977, None, "Seattle"]], "ast": [[15, "Russell Westbrook", "vs", "Minnesota", 2016, None]]},
 "MIN": {"page": "p. 8", "pts": [[44, "Anthony Edwards", "at", "Denver", 2025, "OT"]], "reb": [[12, "Rudy Gobert", "at", "Denver", 2025, "OT"]], "ast": [[10, "Jeff Teague", "at", "LA Lakers", 2017, None], [10, "Ricky Rubio", "at", "Oklahoma City", 2016, None]]},
 "DEN": {"page": "p. 9", "pts": [[56, "Nikola Jokić", "vs", "Minnesota", 2025, "OT"]], "reb": [[16, "Nikola Jokić", "vs", "Minnesota", 2025, "OT"]], "ast": [[15, "Nikola Jokić", "vs", "Minnesota", 2025, "OT"], [15, "Nikola Jokić", "vs", "Phoenix", 2022, "OT"]]},
 "GSW": {"page": "p. 9", "pts": [[59, "Wilt Chamberlain", "at", "New York", 1961, "2OT"]], "reb": [[36, "Wilt Chamberlain", "at", "New York", 1961, "2OT"]], "ast": [[13, "Draymond Green", "vs", "Memphis", 2022, None], [13, "Guy Rodgers", "vs", "Syracuse", 1959, None]]},
}

# p. 10: active franchises through Christmas 2025
RECORDS = {}
for ln in """ATL 9-12 4-1 5-9 0-2 1950 2021
BOS 17-21 2-3 14-17 1-1 1948 2024
BKN 6-5 1-2 5-3 - 1979 2021
CHI 13-8 8-1 5-7 - 1966 2016
CLE 7-8 6-0 1-8 - 1970 2025
DAL 4-5 1-2 3-3 - 2003 2025
DEN 4-7 4-2 0-5 - 1979 2025
DET 10-22 5-2 4-17 1-3 1948 2005
GSW 16-19 9-6 4-13 3-0 1948 2025
HOU 7-6 3-0 4-6 - 1967 2025
IND 2-2 2-1 0-1 - 1981 2004
LAC 8-9 3-2 5-7 - 1970 2020
LAL 25-27 14-15 10-10 1-2 1949 2025
MEM 0-1 0-0 0-1 - 2022 2022
MIA 12-2 7-0 5-2 - 1997 2023
MIL 5-5 2-1 3-4 - 1968 2023
MIN 2-2 0-0 2-2 - 2016 2025
NOP 1-3 0-0 1-3 - 2008 2020
NYK 26-32 25-25 1-7 - 1947 2025
OKC 6-15 4-4 2-11 - 1967 2025
ORL 5-4 5-1 0-3 - 1993 2011
PHI 20-15 9-4 10-10 1-1 1949 2024
PHX 13-9 12-7 1-2 - 1968 2024
POR 14-4 13-2 1-2 - 1971 2018
SAC 18-11 15-9 3-2 - 1948 2003
SAS 6-7 1-2 5-5 - 1977 2025
TOR 0-2 0-1 0-1 - 2001 2019
UTA 6-2 6-2 0-0 - 1975 2021
WAS 16-7 9-5 6-2 1-0 1961 2017""".split("\n"):
    t, rec, h, r, n, f, l = ln.split()
    RECORDS[t] = {"record": rec, "home": h, "road": r, "neutral": None if n == "-" else n, "first": int(f), "last": int(l)}

WINS_PLAYERS = [["LeBron James", 11, 9], ["Dwyane Wade", 10, 3], ["Udonis Haslem", 9, 1], ["Dick Van Arsdale", 9, 3], ["Mike Riordan", 8, 0], ["Arnie Risen", 8, 1], ["Wes Unseld", 8, 1], ["James Harden", 8, 2], ["Slater Martin", 8, 2], ["Dick Barnett", 8, 3], ["Oscar Robertson", 8, 4], ["Earl Monroe", 8, 5], ["Dolph Schayes", 8, 5]]
WINS_COACHES = [["Jack Ramsay", 11, 3], ["Phil Jackson", 11, 7], ["Erik Spoelstra", 9, 0], ["Gene Shue", 9, 4], ["Red Auerbach", 9, 6], ["Red Holzman", 8, 7], ["Les Harrison", 7, 0], ["Tom Thibodeau", 7, 4], ["Doc Rivers", 7, 6], ["John MacLeod", 6, 1], ["Joe Lapchick", 6, 2], ["John Kundla", 6, 3], ["Steve Kerr", 6, 6]]
WIN_STREAKS = [["Portland Trail Blazers", "POR", 13, "1972/2007", False], ["Bal./Cap./Was. Bullets", "WAS", 9, "1968/1977", False], ["Phoenix Suns", "PHX", 9, "1969/1980", False], ["Miami Heat", "MIA", 9, "2009/2023", True]]

TRIPLE_DOUBLES = [  # p. 18: [year, player, team, opponent, pts, reb, ast]
 [1960, "Oscar Robertson", "Cincinnati Royals", "Detroit Pistons", 32, 15, 16],
 [1961, "Oscar Robertson", "Cincinnati Royals", "Los Angeles Lakers", 40, 12, 17],
 [1963, "Oscar Robertson", "Cincinnati Royals", "St. Louis Hawks", 37, 15, 16],
 [1967, "John Havlicek", "Boston Celtics", "New York Knicks", 21, 13, 10],
 [1967, "Oscar Robertson", "Cincinnati Royals", "Seattle SuperSonics", 26, 10, 11],
 [1970, "Billy Cunningham", "Philadelphia 76ers", "Detroit Pistons", 21, 18, 13],
 [2010, "LeBron James", "Miami Heat", "Los Angeles Lakers", 27, 11, 10],
 [2013, "Russell Westbrook", "Oklahoma City Thunder", "New York Knicks", 14, 13, 10],
 [2017, "Draymond Green", "Golden State Warriors", "Cleveland Cavaliers", 12, 12, 11],
 [2021, "James Harden", "Brooklyn Nets", "Los Angeles Lakers", 36, 10, 10],
 [2021, "Kemba Walker", "New York Knicks", "Atlanta Hawks", 10, 10, 12],
 [2021, "Russell Westbrook", "Los Angeles Lakers", "Brooklyn Nets", 13, 12, 11],
 [2022, "Nikola Jokić", "Denver Nuggets", "Phoenix Suns", 41, 15, 15],
 [2024, "Austin Reaves", "Los Angeles Lakers", "Golden State Warriors", 26, 10, 10],
 [2025, "Nikola Jokić", "Denver Nuggets", "Minnesota Timberwolves", 56, 16, 15],
]

FINALS_REMATCHES = [  # p. 19: [year, home, road, home score, road score, defending champion]
 [1995, "Orlando Magic", "Houston Rockets", 92, 90, "Houston Rockets"],
 [2001, "Los Angeles Lakers", "Philadelphia 76ers", 88, 82, "Los Angeles Lakers"],
 [2005, "Detroit Pistons", "San Antonio Spurs", 85, 70, "San Antonio Spurs"],
 [2008, "Los Angeles Lakers", "Boston Celtics", 92, 83, "Boston Celtics"],
 [2011, "Dallas Mavericks", "Miami Heat", 94, 105, "Dallas Mavericks"],
 [2012, "Miami Heat", "Oklahoma City Thunder", 103, 97, "Miami Heat"],
 [2015, "Golden State Warriors", "Cleveland Cavaliers", 89, 83, "Golden State Warriors"],
 [2016, "Cleveland Cavaliers", "Golden State Warriors", 109, 108, "Cleveland Cavaliers"],
 [2017, "Golden State Warriors", "Cleveland Cavaliers", 99, 92, "Golden State Warriors"],
]

FACTS = {  # p. 4, Quick Facts, as printed (the guide's sentences, kept for the record; lines are built from the lists above)
 "edition": 79, "fiveGamesYears": 19,
 "fiftyPointGames": [["Wilt Chamberlain", 59, 1961], ["Rick Barry", 50, 1966], ["Bernard King", 60, 1984], ["Luka Dončić", 50, 2023], ["Nikola Jokić", 56, 2025]],
 "fortyInDebut": [["Wilt Chamberlain", 45, 1959], ["Tracy McGrady", 43, 2000], ["Victor Wembanyama", 42, 2024]],
 "forty15": {"text": "Victor Wembanyama is one of three players to have 40+ points and 15+ rebounds on Christmas Day (2024 vs. Knicks), joining Wilt Chamberlain and Nikola Jokić.", "page": "p. 5", "players": ["Wilt Chamberlain", "Nikola Jokić", "Victor Wembanyama"]},
 "otPeriodPoints": {"text": "Nikola Jokić set the NBA record for points in an OT period with 18 (2025).", "page": "p. 9"},
 "mcgradyEvery40": "Tracy McGrady scored at least 40 points in each of his three Christmas games (p. 4).",
 "activeFortyClub": {"text": "Jayson Tatum is one of 10 active players to score at least 40 points in a game on Christmas Day.", "page": "p. 6"},
 "currentCoaches": {"MIA": "Erik Spoelstra"},
 "currentCoachesNote": "p. 4: \"The Heat is unbeaten on Christmas Day under current head coach Erik Spoelstra (9-0).\" No other coach on p. 11's list is called current.",
 "dueling40": {"text": "2024: Bridges 41 and Wembanyama 42, the first dueling 40-point efforts on Christmas Day since 1961.", "page": "p. 22"},
}

SCHEDULE_2026 = {"page": "p. 3, pp. 5-9", "games": [  # times ET; home is the right-hand team on each matchup page (p. 8: "The Timberwolves host")
 ["12:00", "SAS", "NYK"], ["14:30", "MIA", "BOS"], ["17:00", "PHI", "LAL"], ["20:00", "OKC", "MIN"], ["22:30", "DEN", "GSW"]]}

games = json.load(open(sys.argv[1]))
FR = json.load(open(sys.argv[2]))

def fr(n, y):
    if n == "Denver Nuggets": return "DEN" if y >= 1976 else None
    if n == "Baltimore Bullets": return "WAS" if y >= 1963 else None
    if n == "New Orleans Hornets": return "NOP" if y >= 2008 else "CHA"
    return FR.get(n)

GAMES = []
for g in games:
    y = g["year"]
    row = {"date": "%d-12-25" % y, "home": g["home"], "away": g["away"], "homePts": g["home_pts"], "awayPts": g["away_pts"],
           "ot": g["ot"], "neutral": g["neutral"], "homeTri": fr(g["home"], y), "awayTri": fr(g["away"], y), "site": g["loc"].rstrip("*")}
    if g.get("fix"): row["fix"] = g["fix"]
    if g.get("disputed"): row["disputed"] = g["disputed"]
    GAMES.append(row)
GAMES.sort(key=lambda r: r["date"])

out = {
 "source": "2026 NBA Christmas Day Media Guide (30 pages, made 12/16/26; statistics by Elias Sports Bureau), on the PC as Documents/nba-command-center/2026-NBA-Christmas-Day-Media-Guide.pdf; read 12/19/26",
 "through": "Christmas 2025",
 "note": "Lists are the guide's, typed from its text with the page each comes from; a list is only as long as the guide prints it (`cut` says where a printed list stops short). Active players' Christmas career totals are not taken from here: they are counted from src/data/player-logs-career.json.gz (tests hold the two equal for every active player the guide names). Team records are p. 10's table; the games (pp. 23-30) disagree with it for seven franchises in games before 1973, and since 1973 three printed scores are corrected against ESPN (`fix`) and one game is disputed (`disputed`).",
 "schedule2026": SCHEDULE_2026,
 "singleGame": {k: {"page": p, "rows": r} for k, (p, n, r) in SINGLE.items()},
 "singleGameCut": SINGLE_CUT,
 "rookie": {k: {"page": p, "rows": r} for k, (p, r) in ROOKIE.items()},
 "rookieCut": ROOKIE_NOTE,
 "career": {"page": "p. 12", "lists": CAREER, "cut": CAREER_CUT},
 "perGame": {"page": "p. 13", "minGames": 2, "lists": PER_GAME},
 "teamGame": {"page": "p. 17", "note": TEAM_GAME_NOTE, "lists": TEAM_GAME},
 "franchiseHighs": FRANCHISE,
 "teamRecords": {"page": "p. 10", "teams": RECORDS},
 "winningest": {"page": "p. 11", "players": WINS_PLAYERS, "coaches": WINS_COACHES, "winStreaks": WIN_STREAKS},
 "tripleDoubles": {"page": "p. 18", "rows": TRIPLE_DOUBLES},
 "finalsRematches": {"page": "p. 19", "note": "Defending champions are 5-4 and have won the past four.", "rows": FINALS_REMATCHES},
 "facts": FACTS,
 "games": {"page": "pp. 23-30", "rows": GAMES},
}
json.dump(out, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
print("games", len(GAMES))
