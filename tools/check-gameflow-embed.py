"""Game Flow's embed mode against real games, by hand (0.266.0): python3 tools/check-gameflow-embed.py
Serves docs/ and a stand-in parent page, opens gameflow.html?embed=1 in a frame and plays NBA Live's part: waits for gf-ready
and gf-height, switches games with gf-select (this season, then 12/25/2025), sends a message that isn't from the parent, and asks
for refreshes inside 30 seconds. The browser's ESPN requests are answered through curl, for a workspace whose browser can't
reach ESPN. Prints what it saw as JSON; read it. tools/check-pages.py holds the short standing check."""
import os, time
import asyncio, json, subprocess, sys
from playwright.async_api import async_playwright
def curl(url):
    r = subprocess.run(["curl", "-s", "--max-time", "25", url], capture_output=True)
    return r.stdout
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(viewport={"width": 1100, "height": 900}); pg = await ctx.new_page()
        errs, espn = [], []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        async def handle(route):
            url = route.request.url; espn.append(url.split("nba/")[-1][:60])
            body = await asyncio.get_event_loop().run_in_executor(None, curl, url)
            await route.fulfill(status=200 if body else 502, body=body, headers={"content-type": "application/json", "access-control-allow-origin": "*"})
        await ctx.route("**/site.api.espn.com/**", handle)
        await ctx.route("**/a.espncdn.com/**", lambda r: r.abort())
        await pg.goto("http://localhost:8801/parent.html")
        for _ in range(60):
            m = await pg.evaluate("window.msgs.map(x => x.type)")
            if "gf-ready" in m and "gf-height" in m: break
            await pg.wait_for_timeout(1000)
        await pg.wait_for_timeout(2500)
        fr = pg.frame(url=lambda u: "gameflow.html" in u)
        out = {}
        out["msgs"] = await pg.evaluate("window.msgs.slice(0, 12)")
        out["frameHeight"] = await pg.evaluate("document.getElementById('f').style.height")
        info = """() => { const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && !e.hidden; };
          return { menu: document.querySelectorAll('.cc-bar').length, header: vis('header.top'), ccnav: vis('nav.ccnav'), tabs: vis('#tabs'), season: vis('#season'), team: vis('#team'), game: vis('#game'), prev: vis('#prev'), next: vis('#next'), footnote: vis('#footnote'),
            runmode: vis('#runmode'), shade: vis('#shade'), reload: vis('#reload'), bg: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.body).color,
            title: (document.querySelector('#out .card') || document.querySelector('#out') || {}).innerText.slice(0, 90).replace(/\\n/g, ' | '), status: document.querySelector('#status').hidden ? '' : document.querySelector('#status').innerText.slice(0, 120),
            scroll: document.documentElement.scrollHeight, inner: innerHeight, wrap: Math.ceil(document.querySelector('.wrap').getBoundingClientRect().bottom + scrollY) }; }"""
        out["first"] = await fr.evaluate(info)
        await pg.screenshot(path="/tmp/emb/embed1.png")
        # mark the frame's window, then switch games by message
        await fr.evaluate("window.__mark = 'same-page'")
        await pg.evaluate("document.getElementById('f').contentWindow.postMessage({ type: 'gf-select', gameId: '401937098', date: '2026-12-06' }, '*')")
        await pg.wait_for_timeout(5000)
        out["afterSelect"] = await fr.evaluate(info); out["mark"] = await fr.evaluate("window.__mark")
        # a message that doesn't come from the parent is ignored
        await fr.evaluate("window.postMessage({ type: 'gf-select', gameId: '401909452', date: '2026-12-05' }, '*')")
        await pg.wait_for_timeout(2500)
        out["afterForeign"] = (await fr.evaluate(info))["title"]
        # refresh: at most once in 30 seconds
        out["refresh"] = await fr.evaluate("(() => { const t = Date.now() + 60000; return [__embed.embRefresh('401937098', t), __embed.embRefresh('401937098', t + 5000), __embed.embRefresh('999', t + 40000), __embed.embRefresh('401937098', t + 31000)]; })()")
        await pg.wait_for_timeout(3000)
        # an earlier season, by its date
        n0 = len(espn)
        await pg.evaluate("document.getElementById('f').contentWindow.postMessage({ type: 'gf-select', gameId: '401809239', date: '2025-12-25' }, '*')")
        for _ in range(40):
            await pg.wait_for_timeout(1500)
            t = await fr.evaluate("(document.querySelector('#out .card') || {}).innerText || ''")
            if "OKC" in t or "SA" in t[:60]: break
        out["pastSeason"] = await fr.evaluate(info); out["mark2"] = await fr.evaluate("window.__mark"); out["espnForPast"] = len(espn) - n0
        await pg.screenshot(path="/tmp/emb/embed2.png")
        out["heights"] = [m["height"] for m in await pg.evaluate("window.msgs.filter(x => x.type === 'gf-height')")][:12]
        out["errs"] = errs[:5]; out["espnCalls"] = len(espn)
        print(json.dumps(out, indent=1, ensure_ascii=False))
        await b.close()
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
os.makedirs("/tmp/emb", exist_ok=True)
open("/tmp/emb/parent.html", "w").write("""<!DOCTYPE html><html><body style="background:#0a0c10;margin:0">
<iframe id="f" style="width:1000px;height:300px;border:0"></iframe>
<script>
window.msgs = [];
addEventListener("message", (e) => { if (e.source === document.getElementById("f").contentWindow) { window.msgs.push(e.data); if (e.data && e.data.type === "gf-height") document.getElementById("f").style.height = e.data.height + "px"; } });
document.getElementById("f").src = "http://localhost:8800/gameflow.html?game=401909452&date=2026-12-05&embed=1&from=nba-live";
</script></body></html>""")
S1 = subprocess.Popen([sys.executable, "-m", "http.server", "8800", "--directory", os.path.join(ROOT, "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
S2 = subprocess.Popen([sys.executable, "-m", "http.server", "8801", "--directory", "/tmp/emb"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try: asyncio.run(main())
finally: S1.terminate(); S2.terminate()
