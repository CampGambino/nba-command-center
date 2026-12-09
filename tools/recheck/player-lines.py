#!/usr/bin/env python3
"""
Every player line printed on the NBA Guide's year-by-year pages against the rows read from them (0.307.0).
  pdftotext -layout <2026-27-NBA-Guide.pdf> guide.txt
  python3 tools/recheck/player-lines.py guide.txt <team-rows.json>
A line is a name followed by eight or more numbers. It has a row when a row of that season holds one word of the name and
every whole number on the line (the percentages and averages are not kept). The lines left over are the team statistics
tables (a city, not a player) and the rows the reader missed: 38 until 0.307.0, among them two seasons of Elvin Hayes.
"""
import json,re,collections,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from reconcile import tokens, LEADER, FOOT
pp=open(sys.argv[1],encoding='utf8',errors='replace').read().split('\f')
rows=json.load(open(sys.argv[2]))
STAT=[k for k in rows[0] if k not in('season','team','name','mark')]
held=collections.defaultdict(list)
for r in rows:
    nm=[w for w in tokens(r['name'])[1] if w not in('jr','sr','ii','iii','iv')]
    vals=collections.Counter(str(r[k]) for k in r if k not in('season','team','name','mark') and r[k] is not None)
    for w in nm: held[(r['season'],w)].append((vals,r))
seasons=collections.Counter(r['season'] for r in rows)
print('held rows',len(rows),'seasons',len(seasons),min(seasons),max(seasons))
NUM=re.compile(r"(?<![A-Za-z\d])(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?![A-Za-z])")
res=collections.Counter(); bad=[]
pages=list(range(10,20))+list(range(270,1011))
for p in pages:
    txt=pp[p-1]; m=re.search(r"(\d{4}-\d\d) Review",txt)
    if not m: res['page without a season']+=1; continue
    season=m.group(1)
    if 'Playoffs' in txt.split('\n')[0] and 'Regular Season' not in txt.split('\n')[0]: continue
    for j,ln in enumerate(txt.split('\n')):
        if FOOT.match(ln) or not ln.strip(): continue
        s=LEADER.sub(lambda m:' '*len(m.group(0)),ln)
        parts=s.split()
        k=len(parts)
        while k>0 and re.fullmatch(r"[\d,]*\.?\d+[*†‡]?",parts[k-1]): k-=1
        if len(parts)-k<8 or k==0: continue
        name=' '.join(parts[:k]).strip()
        if not re.match(r"[A-Za-zÀ-ÿ]",name): continue
        if name.upper()==name: res['team or totals line']+=1; continue
        nums=[x.rstrip('*†‡') for x in parts[k:]]
        ints=[x.replace(',','') for x in nums if '.' not in x]
        res['player lines']+=1
        words=[w for w in tokens(re.sub(r"\([^)]*\)","",name))[1] if w not in('jr','sr','ii','iii','iv') and len(w)>1]
        cands=[c for w in words for c in held.get((season,w),())]
        if not cands: res['no row with that name']+=1; bad.append((p,j,season,'NO NAME',name,nums[:6])); continue
        need=collections.Counter(ints)
        best=None
        for vals,r in cands:
            miss=sum((need-vals).values())
            if best is None or miss<best[0]: best=(miss,r)
        if best[0]==0: res['row matches']+=1
        else:
            res['numbers differ']+=1; bad.append((p,j,season,f'{best[0]} NUMBERS OFF',name,[x for x in (need-collections.Counter(str(best[1][k]) for k in STAT if best[1].get(k) is not None)).elements()], {k:best[1].get(k) for k in ('team','g','pts')}))
print(dict(res))
c=collections.Counter(b[3].split()[-1] if b[3]!='NO NAME' else 'NONAME' for b in bad)
CITY=re.compile(r"^(?:[A-Z][A-Za-z.]*[ ./-]?){1,3}\.?$")
for b in bad:
    if not (b[3]=='NO NAME' and CITY.match(b[4].strip(' .'))): print(b[:6])
