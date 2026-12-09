#!/usr/bin/env python3
"""
The record book's titles, found by their type and not by their words (0.307.0).
  python3 tools/recheck/record-book-titles.py <2026-27-NBA-Guide.pdf> [record book json]
Every record's title on pp. 198-268 is set in bold at 7 points. Each bold fragment must be a title (or part of one) in
src/data/nba-record-book-2026-27.json. One that sits inside a holder instead was read as a tie of the record above it:
three Finals lists were, until 0.307.0. One that is nowhere in the data should be a photograph's caption.
"""
import pdfplumber,collections,json,re,sys,os
pdf=pdfplumber.open(sys.argv[1])
rb=json.load(open(sys.argv[2] if len(sys.argv)>2 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','nba-record-book-2026-27.json')))
norm=lambda s: re.sub(r'[^a-z0-9]+',' ',s.lower()).strip()
titles=' | '.join(norm(r['title']+' '+str(r.get('scope',''))+' '+str(r.get('section',''))) for r in rb)
holders=' | '.join(norm(str(e.get('holder',''))+' '+str(e.get('value',''))) for r in rb for e in r['entries'])
rest=norm(json.dumps([{k:v for k,v in r.items() if k not in('title','entries')} for r in rb]))
n=0; inhold=[]; nowhere=[]
for p in range(198,269):
    page=pdf.pages[p-1]
    ws=[w for w in page.extract_words(extra_attrs=['fontname','size']) if 'Bold' in w['fontname'] and abs(w['size']-7)<0.3]
    rows=collections.defaultdict(list)
    for w in ws: rows[round(w['top'])].append(w)
    for top in sorted(rows):
        seg=[]; segs=[]
        for w in sorted(rows[top],key=lambda w:w['x0']):
            if seg and w['x0']-seg[-1]['x1']>10: segs.append(seg); seg=[]
            seg.append(w)
        if seg: segs.append(seg)
        for s in segs:
            t=norm(' '.join(w['text'] for w in s)); n+=1
            if not t or t in titles: continue
            if t in holders: inhold.append((p,round(s[0]['x0']),top,' '.join(w['text'] for w in s)))
            elif t not in rest: nowhere.append((p,round(s[0]['x0']),top,' '.join(w['text'] for w in s)))
print('bold fragments:',n,'| inside a holder, not a title:',len(inhold),'| nowhere in the data:',len(nowhere))
c=collections.Counter(x[3] for x in inhold)
print(c.most_common(12))
for x in inhold:
    if c[x[3]]<5: print(' HOLDER',x)
for x in nowhere: print(' NOWHERE',x)
