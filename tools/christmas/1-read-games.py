import re,json
res=re.compile(r'^(.*?)\s(\d{2,3})-(\d{2,3})(?:\s*\((\d?OT)\))?\s*(.*)$')
games=[];yr=None;page=None;bad=[]
for ln in open('cols.txt'):
    ln=ln.rstrip('\n')
    if ln.startswith('###'): page=int(ln.split()[1][1:]); continue
    s=ln.strip()
    if re.fullmatch(r'(19|20)\d\d',s): yr=int(s); continue
    m=res.match(s)
    if not m: continue
    teams=[t for t in re.split(r'\s{2,}',m.group(1).strip()) if t]
    games.append(dict(year=yr,page=page,teams=teams,home_pts=int(m.group(2)),away_pts=int(m.group(3)),ot=m.group(4),loc=m.group(5).strip(),raw=s))
from collections import Counter
print(len(games)); c=Counter(g['year'] for g in games); print(sorted(c.items()))
for g in games:
    if len(g['teams'])!=2: print('BAD',g['year'],g['raw'])
json.dump(games,open('yby.json','w'),indent=1)
