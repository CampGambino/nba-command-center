// 0.293.0: one table on its own page. The user, 12/8: "any link in the player/team/storyline dropdown should have its own
// page" (and of the Index's tables, "why are all these stats here by themselves"). On a page that opts in (<body data-solo>),
// an address with a #part (find.html#t-arena, records.html#seasontotals, national.html#nplayers) shows that part alone: a
// heading and what follows it up to the next heading, or a table's <details> (the Index). Everything
// else on the page is set aside with a class (the page's own scripts still show and hide their pieces as data comes in);
// "Every part of this page" brings it all back. The Streaks page has had the same since 0.199.0 and keeps its own.
// Loaded by site/nav.js on every page; does nothing on a page without data-solo.
(() => {
  if (!document.body || !("solo" in document.body.dataset)) return;
  const main = document.querySelector("main");
  if (!main) return;
  const css = document.createElement("style");
  css.textContent = ".solo-off { display: none !important; } #solobar { margin: 4px 0 12px; }";
  document.head.appendChild(css);
  const bar = document.createElement("div");
  bar.id = "solobar"; bar.className = "key"; bar.hidden = true;
  main.insertBefore(bar, main.firstChild);
  let applied = null;
  // a page whose own name says nothing about its parts (the Index) takes the part's name while one is shown (data-solo="name")
  const h1 = document.body.dataset.solo === "name" ? document.querySelector("header h1") : null, h1Was = h1 ? h1.textContent : null, titleWas = document.title;
  const titleOf = (el) => {
    if (el.tagName === "DETAILS") { const s = el.querySelector("summary"); return s ? [...s.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim() || s.textContent.trim() : el.id; }
    const h = el.tagName === "H2" ? el : el.querySelector("h2, h3");
    return h ? [...h.childNodes].filter((n) => n.nodeType === 3 || n.tagName === "B").map((n) => n.textContent).join("").trim() || h.textContent.trim() : el.id;
  };
  // A heading's part: it and its following siblings up to the next heading of the same kind.
  const partOf = (el) => {
    if (el.tagName !== "H2") return [el];
    const out = [el];
    for (let n = el.nextElementSibling; n && n.tagName !== "H2"; n = n.nextElementSibling) out.push(n);
    return out;
  };
  function clear() {
    main.querySelectorAll(".solo-off").forEach((e) => e.classList.remove("solo-off"));
    bar.hidden = true; applied = null;
    // 0.332.4: written only when it changes. An address that names a tab, not a part (records.html#cup), comes here on every
    // change inside <main>, and setting the title to what it already was is still a change the table pager saw (site/tables.js).
    if (h1 && h1.textContent !== h1Was) h1.textContent = h1Was;
    if (document.title !== titleWas) document.title = titleWas;
  }
  function apply(top) {
    const id = decodeURIComponent(location.hash.slice(1));
    // only a heading or a table's <details>: other ids (a select, a key, a Records tab's own name) are not parts
    const target = id && document.getElementById(id);
    if (!target || !main.contains(target) || !target.matches("h2[id], details[id]")) { if (!id || !target) clear(); return; }
    const keep = new Set(partOf(target));
    main.querySelectorAll(".solo-off").forEach((e) => e.classList.remove("solo-off"));
    // every sibling of the part, and of each of its containers up to <main>, is set aside
    let level = [...keep];
    for (;;) {
      const parent = level[0].parentElement;
      for (const sib of parent.children) if (!level.includes(sib) && sib !== bar && !sib.matches("script, style")) sib.classList.add("solo-off");
      if (parent === main) break;
      level = [parent];
    }
    if (target.tagName === "DETAILS") target.open = true;
    const html = `Showing <b>${titleOf(target).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</b> on its own. <a href="#" id="soloall">Every part of this page</a>`;
    if (bar.innerHTML !== html) bar.innerHTML = html;   // only when it changes: the bar is inside <main>, which is watched below
    bar.hidden = false;
    const name = titleOf(target), title = `NBA Command Center · ${name}`;
    if (h1 && h1.textContent !== name) h1.textContent = name;
    if (document.title !== title) document.title = title;
    document.getElementById("soloall").onclick = (e) => { e.preventDefault(); history.replaceState(null, "", location.pathname + location.search); clear(); window.scrollTo(0, 0); };
    // to the top, and again once the browser has made its own jump to the #part (it lands the heading under the menu bar)
    if (applied !== id && top) { window.scrollTo(0, 0); setTimeout(() => window.scrollTo(0, 0), 60); if (document.readyState !== "complete") window.addEventListener("load", () => setTimeout(() => window.scrollTo(0, 0), 0), { once: true }); }
    applied = id;
  }
  window.addEventListener("hashchange", () => apply(true));
  // parts built after the data loads (the Index's tables, a section shown once its file is in) are found when they appear
  new MutationObserver((ms) => { if (location.hash.length > 1 && ms.some((m) => !bar.contains(m.target))) apply(applied == null); }).observe(main, { childList: true, subtree: true });
  apply(true);
})();
