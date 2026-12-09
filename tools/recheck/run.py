#!/usr/bin/env python3
"""
Run reconcile.py over every group of tools/recheck/manifest.json (0.307.0).
  for each PDF:  pdftotext -layout <pdf> <dir>/<key>.txt        (the keys are in the manifest)
  python3 tools/recheck/run.py <dir of the texts> [group ...] [--out summary.json] [--show N]
Prints a line a group: numbers of three or more digits printed and how many are in the data, and the printed
"words then numbers" runs with a row to match. With --show it lists what is unexplained for the groups named.
"""
import sys, os, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, "..", "..", "src", "data")
a = sys.argv[1:]; out = show = None
if "--out" in a: i = a.index("--out"); out = a[i + 1]; del a[i:i + 2]
if "--show" in a: i = a.index("--show"); show = int(a[i + 1]); del a[i:i + 2]
texts, want = a[0], a[1:]
M = json.load(open(os.path.join(HERE, "manifest.json")))
rows = []
print(f"{'group':16}{'pages':18}{'numbers':>8}{'held':>7}{'runs':>7}{'held':>7}  not read on these pages")
for g in M["groups"]:
    if want and g["id"] not in want: continue
    cmd = [sys.executable, os.path.join(HERE, "reconcile.py"), os.path.join(texts, g["pdf"] + ".txt"), g["pages"]] + [os.path.join(DATA, f) for f in g["files"]] + ["--skip", "page,source,p", "--json"]
    r = json.loads(subprocess.run(cmd, capture_output=True, text=True, check=True).stdout)
    rows.append({"id": g["id"], "pdf": g["pdf"], "pages": g["pages"], "files": g["files"], "numbers": r["strong"], "numbersHeld": r["explained"], "runs": r["records"], "runsHeld": r["recordsHeld"], "notRead": g.get("notRead", "")})
    print(f"{g['id']:16}{g['pages']:18}{r['strong']:8}{r['explained']:7}{r['records']:7}{r['recordsHeld']:7}  {g.get('notRead', '')[:90]}")
    if show:
        for p, j, ln, bn, bw in r["missed"][:show]: print(f"    {p}:{j} {bn} | {' '.join(ln.split())[:150]}")
        for o in r["orphans"][:show]: print(f"    run {o[0]}:{o[1]} {o[2]} {o[3][:8]} ({o[4]})")
if out: json.dump(rows, open(out, "w"), indent=1)
