"""
Render every site page at desktop (1400 px) and phone (390 px) widths in headless Chrome and report problems:
script errors, failed loads (except favicon), a "Couldn't load" message, a nav without all 10 tabs, or a page
wider than the screen (anything not inside an area built to scroll sideways).

  python3 tools/check-pages.py            (serves docs/ itself on port 8794)

Exit code 1 if any page has a problem. Needs Python Playwright and Chrome (the cloud workspace has both).
"""
import asyncio, os, subprocess, sys, time
from playwright.async_api import async_playwright

DOCS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs")
PAGES = ["index.html", "player.html", "player.html?p=Victor%20Wembanyama", "situations.html", "standings.html", "standings.html#rest", "clutch.html", "clutch.html?mode=q4", "clutch.html?mode=l2m", "players.html?team=SAS", "lineups.html", "lineups.html?team=BOS", "lineups.html?team=league", "players.html?a=3936299&b=3112335",
         "trends.html", "stretches.html", "stretches.html?n=15&pts=34&blk=3", "leaders.html", "defenses.html", "defenses.html?by=defense", "defenses.html?view=players", "defenses.html?view=thirty", "defenses.html?view=highs", "defenses.html?view=types", "national.html", "national.html#nteams", "homeroad.html", "defenses.html?view=bottom", "defenses.html?view=pbottom", "gameflow.html", "gameflow.html?view=range", "gameflow.html?game=401909979", "records.html",
         "find.html", "records.html#reach", "records.html#lists", "records.html#franchise", "records.html#season", "records.html#cup", "records.html#playin", "records.html#playoffs", "records.html#game7", "records.html#book", "records.html#checks"]
CHROME = "/usr/bin/google-chrome"


async def check(browser, url, width):
    pg = await browser.new_page(viewport={"width": width, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)))
    pg.on("response", lambda r: errs.append(f"{r.status} {r.url.split('/')[-1]}") if r.status >= 400 and not r.url.endswith("favicon.ico") else None)
    await pg.goto("http://localhost:8794/" + url)
    await pg.wait_for_timeout(1500)
    info = await pg.evaluate("""() => ({
      nav: [...document.querySelectorAll('nav.cc-old a')].length, bar: document.querySelectorAll('.cc-bar .cc-menu').length,
      sub: (document.getElementById('sub') || {}).textContent || '',
      rows: document.querySelectorAll('tr').length,
      wide: [...document.querySelectorAll('body *')].filter((e) => {
        if (e.getBoundingClientRect().right <= window.innerWidth + 1) return false;
        // inside an area built to scroll sideways (a table wrapper, tonight's games strip): fine
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll/.test(getComputedStyle(a).overflowX)) return false;
        return true;
      }).slice(0, 2).map((e) => e.tagName + '.' + e.className)
    })""")
    # 0.332.1 (the user, 12/14: "the next and show all buttons don't do anything"): a page at rest stays at rest. Two scripts
    # each answering the other's change redrew every pager sixty times a second, and a button replaced that often can't be
    # clicked. Counted: elements added or removed in 0.6 s with nothing happening; then the first pager's Next, by a real click.
    idle = await pg.evaluate("""() => new Promise((res) => { let n = 0; const mo = new MutationObserver((ms) => { n += ms.length; });
      mo.observe(document.documentElement, { childList: true, subtree: true }); setTimeout(() => { mo.disconnect(); res(n); }, 600); })""")
    pager = None
    nxt = pg.locator('.gpager:visible button[data-a="next"]:not([disabled])').first
    if await nxt.count():
        # the button itself and its bar are held, not looked up again: after the click Next may be off (a two-page table)
        try:
            btn = await nxt.element_handle(timeout=2500)
            bar = await btn.evaluate_handle("(b) => b.parentElement")
            was = await bar.evaluate("(b) => b.textContent")   # a button already replaced has no bar: the same fault
            await btn.click(timeout=2500)
            await pg.wait_for_timeout(150)
            if await bar.evaluate("(b) => b.textContent") == was: pager = "a table's Next button changes nothing"
        except Exception:
            pager = "a table's Next button can't be clicked"
    await pg.close()
    problems = errs[:3]
    if idle > 20: problems.append(f"keeps redrawing while idle ({idle} changes in 0.6 s)")
    if pager: problems.append(pager)
    if "Couldn't" in info["sub"]: problems.append(info["sub"][:80])
    if info["nav"] != 16: problems.append(f"old tab row has {info['nav']} links")
    if info["bar"] != 6: problems.append(f"menu bar has {info['bar']} menus")   # 0.147.0: the six menus
    if info["wide"]: problems.append("wider than the screen: " + ", ".join(info["wide"]))
    return problems, info


async def check_embed(browser):
    """0.266.0: Game Flow inside another page (?embed=1), as NBA Live's Game Flow tab holds it. The parent here has no origin,
    like NBA Live opened as a file. Checked: no site menu or pickers, dark, and the two messages a parent waits for. The
    browser here may not reach ESPN, so the game itself isn't judged (tools/check-gameflow-embed.py does that, by hand)."""
    pg = await browser.new_page(viewport={"width": 1000, "height": 700})
    errs = []
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)))
    await pg.set_content('<body style="margin:0"><script>window.msgs=[];addEventListener("message",function(e){window.msgs.push(e.data&&e.data.type+(e.data.height?":"+e.data.height:""))})</script>'
                         '<iframe id="f" style="width:900px;height:300px;border:0" src="http://localhost:8794/gameflow.html?game=401909452&date=2026-12-05&embed=1&from=nba-live"></iframe></body>')
    msgs = []
    for _ in range(40):
        msgs = await pg.evaluate("window.msgs")
        if "gf-ready" in msgs and any(str(m).startswith("gf-height:") for m in msgs): break
        await pg.wait_for_timeout(500)
    fr = next((f for f in pg.frames if "gameflow.html" in f.url), None)
    info = await fr.evaluate("""() => { const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
      return { bar: document.querySelectorAll('.cc-bar').length, shown: ['header.top', 'nav.ccnav', '#tabs', '#season', '#team', '#game', '#prev', '#next', '#footnote'].filter(vis),
               kept: ['#runmode', '#shade', '#reload'].filter(vis).length, bg: getComputedStyle(document.body).backgroundColor }; }""") if fr else None
    await pg.close()
    problems = errs[:3]
    if not fr or not info: return ["the embed did not load in a frame"]
    if "gf-ready" not in msgs: problems.append("no gf-ready message reached the parent")
    if not any(str(m).startswith("gf-height:") for m in msgs): problems.append("no gf-height message reached the parent")
    if info["bar"]: problems.append("the site menu is in the embed")
    if info["shown"]: problems.append("still shown in the embed: " + ", ".join(info["shown"]))
    if info["kept"] != 3: problems.append("the game view's own options (runs, shade, refresh) are not all shown")
    if info["bg"] != "rgb(10, 12, 16)": problems.append("the embed's background is " + info["bg"])
    return problems


def solo_links():
    """0.293.0: every menu entry that opens one part of a page (site/solo.js): a #part on a page with <body data-solo>."""
    import json, re
    nav = open(os.path.join(DOCS, "site", "nav.js"), encoding="utf8").read()
    out = []
    for href in re.findall(r'\["[^"\n]+", "([a-z]+\.html(?:\?[^"#]*)?#[a-z0-9-]+)"', nav):
        page = open(os.path.join(DOCS, href.split("?")[0].split("#")[0]), encoding="utf8").read()
        part = href.split("#")[1]   # a heading's id, or an Index table's (a Records tab's own name is not a part)
        if re.search(r'<body[^>]*\bdata-solo\b', page) and (re.search(r'<h2 id="' + part + '"', page) or 'table("' + part + '"' in page) and href not in out: out.append(href)
    return out


async def check_solo(browser, url):
    """The part named in the address is the only one shown, under the "Showing … on its own" line, and no script fails."""
    pg = await browser.new_page(viewport={"width": 1400, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append("JS: " + str(e)))
    await pg.goto("http://localhost:8794/" + url)
    await pg.wait_for_timeout(2200)
    info = await pg.evaluate("""(id) => { const vis = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length), main = document.querySelector('main');
      const parts = [...main.querySelectorAll('h2, details:not(.how)')].filter((e) => vis(e) && !e.parentElement.closest('details'));   // 0.370.115: a folded "How this is counted" note (details.how, site/compare.js's pages) sits inside a part and is not one
      const bar = document.getElementById('solobar'), t = document.getElementById(id);
      return { parts: parts.length, bar: !!bar && !bar.hidden, shown: !!t && vis(t), top: window.scrollY }; }""", url.split("#")[1])
    idle = await pg.evaluate("""() => new Promise((res) => { let n = 0; const mo = new MutationObserver((ms) => { n += ms.length; });
      mo.observe(document.documentElement, { childList: true, subtree: true }); setTimeout(() => { mo.disconnect(); res(n); }, 600); })""")
    await pg.close()
    problems = errs[:3]
    if idle > 20: problems.append(f"keeps redrawing while idle ({idle} changes in 0.6 s)")   # 0.332.1
    if not info["bar"]: problems.append("no 'on its own' line")
    if not info["shown"]: problems.append("the part is not shown")
    if info["parts"] != 1: problems.append(f"{info['parts']} parts shown")
    if info["top"] > 0: problems.append(f"scrolled {info['top']} px down")
    return problems


# 0.370.126 (the user, 12/26, of the Games timeframe on defenses.html, which showed on three tabs where it did nothing: "what's
# the point of running the audits if they don't catch stuff like this?"). Two checks no audit made before:
#  - nothing marked `hidden` is on screen (a style rule can beat the attribute: `.controls { display: flex }` did);
#  - every control in sight does something: each dropdown, date box and switch is changed, and the page's words must change
#    for at least one of its choices. A control that changes nothing for every choice tried is a fault, whatever the reason.
# A control that is right to change nothing on some day's data carries data-quiet (say why beside it).
CONTROLS_JS = """async () => {
  const vis = (e) => e.offsetParent !== null && e.getBoundingClientRect().height > 0 && (!e.checkVisibility || e.checkVisibility({ checkVisibilityCSS: true }));   // not in a folded <details>
  const label = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' "' + (e.innerText || e.value || '').trim().replace(/\\s+/g, ' ').slice(0, 30) + '"';
  const shown = [...document.querySelectorAll('[hidden]')].filter((e) => getComputedStyle(e).display !== 'none' && vis(e)).map(label);
  const text = () => document.body.innerText, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const changed = async (was) => { for (let i = 0; i < 30; i++) { await wait(150); if (text() !== was) return true; } return false; };   // up to 4.5 s: a loaded machine is slow, and only a dead control waits it out
  const fire = (e) => { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  const dead = [], quiet = (e) => e.closest('[data-quiet]');
  for (const s of [...document.querySelectorAll('select')].filter((e) => vis(e) && !quiet(e)).slice(0, 12)) {
    if (!document.contains(s) || !vis(s)) continue;
    const orig = s.value, all = [...s.options].filter((o) => !o.hidden && !o.disabled && o.value !== orig),
      opts = [...new Set([all[0], all[Math.floor(all.length / 2)], all[all.length - 1]])].filter(Boolean);   // the first, the middle and the last other choice
    if (!opts.length) continue;
    let ok = false;
    for (const o of opts) { const was = text(); s.value = o.value; fire(s); if (await changed(was)) { ok = true; break; } }
    if (document.contains(s)) { s.value = orig; fire(s); await wait(350); }
    if (!ok) dead.push('the dropdown ' + label(s));
  }
  for (const d of [...document.querySelectorAll('input[type=date]')].filter((e) => vis(e) && !quiet(e)).slice(0, 4)) {
    const orig = d.value, t = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10), was = text();
    d.value = t; fire(d); const ok = await changed(was);
    if (document.contains(d)) { d.value = orig; fire(d); await wait(350); }
    if (!ok) dead.push('the date box ' + label(d));
  }
  const groups = [...document.querySelectorAll('.toggle')].filter((e) => vis(e) && !quiet(e)).slice(0, 14);
  for (const g of groups) {
    if (!document.contains(g) || !vis(g)) continue;
    const on = g.querySelector('button.on'), others = [...g.querySelectorAll('button')].filter((b) => b !== on && vis(b) && !b.disabled).slice(0, 3);
    if (!others.length) continue;
    let ok = false;
    for (const b of others) { const was = text(); b.click(); if (await changed(was)) { ok = true; break; } }
    if (on && document.contains(on)) { on.click(); await wait(350); }
    if (!ok) dead.push('the switch ' + label(g));
  }
  return { shown, dead };
}"""


async def check_controls(browser, url):
    pg = await browser.new_page(viewport={"width": 1400, "height": 900})
    await pg.goto("http://localhost:8794/" + url)
    await pg.wait_for_timeout(1500)
    try:
        r = await pg.evaluate(CONTROLS_JS)
    except Exception as e:
        r = {"shown": [], "dead": ["the control check itself failed: " + str(e)[:80]]}
    await pg.close()
    return [f"marked hidden but on screen: {x}" for x in r["shown"][:3]] + [f"{x} changes nothing" for x in r["dead"][:4]]


async def main():
    server = subprocess.Popen([sys.executable, "-m", "http.server", "8794", "--directory", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    bad = 0
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=CHROME)
            for width in (() if os.environ.get("CONTROLS_ONLY") else (1400, 390)):
                for url in PAGES:
                    problems, info = await check(browser, url, width)
                    bad += 1 if problems else 0
                    print(f"{'BAD' if problems else 'OK '} {width:>4} {url:28} rows={info['rows']:<4} {'; '.join(problems)}")
            for url in PAGES:
                if os.environ.get("NO_CONTROLS"): break
                if url.startswith("gameflow.html"): continue   # its data is ESPN's, which this browser cannot reach: its controls are NOT covered here
                problems = await check_controls(browser, url)
                bad += 1 if problems else 0
                print(f"{'BAD' if problems else 'OK '} controls {url:30} {'; '.join(problems)}")
            if os.environ.get("CONTROLS_ONLY"): raise SystemExit(1 if bad else 0)
            for url in solo_links():
                problems = await check_solo(browser, url)
                bad += 1 if problems else 0
                print(f"{'BAD' if problems else 'OK '} solo {url:34} {'; '.join(problems)}")
            problems = await check_embed(browser)
            bad += 1 if problems else 0
            print(f"{'BAD' if problems else 'OK '}      gameflow.html?embed=1 inside a frame   {'; '.join(problems)}")
            await browser.close()
    finally:
        server.terminate()
    print(f"{bad} page(s) with problems" if bad else "all pages OK")
    sys.exit(1 if bad else 0)


asyncio.run(main())
