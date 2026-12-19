import json,re
G=json.load(open('yby.json'))
names=set()
for g in G:
    if len(g['teams'])==2: names.update(g['teams'])
names.update(["St. Louis Bombers","Washington Capitols","Anderson Duffey Packers","Fort Wayne Zollner Pistons","Syracuse Nationals","Minneapolis Lakers","Indianapolis Olympians","Philadelphia Warriors","Fort Wayne Pistons","San Diego Rockets","Los Angeles Lakers","Seattle SuperSonics","San Diego Clippers","Washington Bullets","Cleveland Cavaliers","Philadelphia 76ers","Portland Trail Blazers","Golden State Warriors","Washington Wizards","Memphis Grizzlies","Oklahoma City Thunder","San Antonio Spurs","Minnesota Timberwolves","Sacramento Kings"])
names=sorted(names,key=len,reverse=True)
def split(s):
    for n in names:
        if s.startswith(n+' '):
            rest=s[len(n):].strip()
            if rest in names: return [n,rest]
    for n in names:
        if s.endswith(' '+n): return [s[:-len(n)].strip(),n]
    return None
for g in G:
    if len(g['teams'])==1:
        r=split(g['teams'][0])
        if r: g['teams']=r
        else: print('UNRESOLVED',g['raw'])
    g['neutral']=g['loc'].endswith('*')
    g['home'],g['away']=g['teams']
print(sorted(set(t for g in G for t in g['teams'])))
json.dump(G,open('yby.json','w'),indent=1)
