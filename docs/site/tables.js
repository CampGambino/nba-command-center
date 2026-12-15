// Every table sorts by any column (0.200.0; the user, 11/30: "some tables aren't even sortable by column"). Click a header to
// sort; click again to flip. Tables that sort themselves (a header with its own click, class "sort", data-k or data-sort) are
// left to their own code, and so is any table marked data-nosort or whose rows don't line up with its header (merged cells).
// Rows marked class "lg" (a league line) stay on top. Numbers sort as numbers ("−4.5", "46.4%", "13-6" by its first number),
// blanks and dashes last.
(() => {
const own = (t) => t.dataset.nosort != null || !!t.querySelector("th.sort, th[data-k], th[data-sort], th[onclick]");
const val = (td) => {
  const s = (td?.textContent || "").trim().replace(/−/g, "-").replace(/,/g, "");
  if (!s || /^[-–—·]+$/.test(s)) return null;
  const m = s.match(/^[+]?(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : s.toLowerCase();
};
document.addEventListener("click", (e) => {
  const th = e.target.closest?.("th");
  if (!th || th.onclick || e.target.closest("a, button, input, select")) return;
  const table = th.closest("table");
  if (!table || own(table)) return;
  const head = th.parentElement, rows = [...table.querySelectorAll("tr")].filter((r) => r !== head && !r.querySelector("th"));
  const width = head.children.length;
  if (!rows.length || [...head.children].some((c) => c.colSpan > 1) || rows.some((r) => r.children.length !== width)) return;
  const col = [...head.children].indexOf(th);
  const dir = th.dataset.gsDir === "desc" ? "asc" : th.dataset.gsDir === "asc" ? "desc" : null;
  const sample = rows.map((r) => val(r.children[col])).find((v) => v != null);
  const d = dir || (typeof sample === "number" ? "desc" : "asc");
  [...head.children].forEach((c) => { if (c.dataset.gsLabel != null) c.textContent = c.dataset.gsLabel; delete c.dataset.gsDir; });
  th.dataset.gsLabel ??= th.textContent; th.dataset.gsDir = d; th.textContent = `${th.dataset.gsLabel} ${d === "desc" ? "▾" : "▴"}`;
  const top = rows.filter((r) => r.classList.contains("lg")), rest = rows.filter((r) => !r.classList.contains("lg"));
  rest.sort((a, b) => {
    const x = val(a.children[col]), y = val(b.children[col]);
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
    if (typeof x !== typeof y) return typeof x === "number" ? -1 : 1;
    const c = typeof x === "number" ? x - y : x.localeCompare(y);
    return d === "desc" ? -c : c;
  });
  const parent = rows[0].parentElement;
  for (const r of [...top, ...rest]) parent.appendChild(r);
});
// 0.202.0 (the user, 11/30, of the 285-row usage table: "filter needs to be truncated. use pages to view list"; "some have way
// too many visible rows"): a table longer than PAGE rows shows a page at a time, with a pager under it. Sorting starts again at
// page 1. Left alone: tables marked data-nopage, tables whose section already has its own pager, and tables with merged or
// expandable rows (rows that don't line up with the header).
const PAGE = 25, WHOLE = 32;
const pageable = (t) => {
  if (t.dataset.nopage != null || t.closest("[data-nopage]")) return null;
  const head = [...t.querySelectorAll("tr")].find((r) => r.querySelector("th"));
  const rows = [...t.querySelectorAll("tr")].filter((r) => r !== head && !r.querySelector("th") && !r.classList.contains("lg"));
  // 0.204.0 (the user, 11/30, of All teams: "all teams have to be included on the initial table. no pages for team table
  // rankings"): a table of 32 rows or fewer, every team table, is never paged.
  if (rows.length <= WHOLE) return null;
  const width = head ? head.children.length : rows[0].children.length;
  if (head && [...head.children].some((c) => c.colSpan > 1)) return null;
  if (rows.some((r) => r.children.length !== width)) return null;
  const box = t.closest(".scroll")?.parentElement || t.parentElement;
  if (box && [...box.querySelectorAll(".pager")].some((p) => !p.classList.contains("gpager"))) return null;
  return rows;
};
function paginate(t) {
  const rows = pageable(t), anchor = t.closest(".scroll") || t;
  let bar = anchor.nextElementSibling?.classList?.contains("gpager") ? anchor.nextElementSibling : null;
  if (!rows) { if (bar) bar.remove(); rows === null && [...t.querySelectorAll("tr.gp-hide")].forEach((r) => { r.classList.remove("gp-hide"); r.style.display = ""; }); return; }
  const key = rows.length + ":" + rows.map((r) => r.firstElementChild?.textContent || "").join("|").length;
  if (t._gpKey !== key) { t._gpKey = key; t._gpPage = 0; t._gpAll = false; }
  const pages = Math.ceil(rows.length / PAGE), p = Math.min(t._gpPage, pages - 1);
  rows.forEach((r, i) => { const hide = !t._gpAll && (i < p * PAGE || i >= (p + 1) * PAGE); r.classList.toggle("gp-hide", hide); r.style.display = hide ? "none" : ""; });
  if (!bar) { bar = document.createElement("div"); bar.className = "pager gpager"; anchor.after(bar); }
  const from = t._gpAll ? 1 : p * PAGE + 1, to = t._gpAll ? rows.length : Math.min(rows.length, (p + 1) * PAGE);
  const html = `<span>${from}–${to} of ${rows.length}</span>` + (t._gpAll ? `<button data-a="few">Show ${PAGE} at a time</button>`
    // 0.332.2 (the user, 12/14: "previous doesn't need to be displayed if on the first group and next doesn't need to be
    // displayed on the last page"): a button that can do nothing is left out, not greyed
    : `${p === 0 ? "" : '<button data-a="prev">‹ Previous</button>'}<span>page ${p + 1} of ${pages}</span>${p >= pages - 1 ? "" : '<button data-a="next">Next ›</button>'}<button data-a="all">Show all</button>`);
  // 0.332.1 (the user, 12/14, of the NBA Cup totals: "the next and show all buttons don't do anything"): the bar is written
  // only when what it says changes. It was rewritten on every sweep, and a sweep ran every frame on a page whose address
  // names a tab (records.html#cup): site/solo.js set the page title again on each change inside <main>, the title's change
  // started a sweep here, the sweep rewrote every bar, and that was a change inside <main>. A button replaced sixty times a
  // second never gets its click.
  if (bar._gpHtml !== html || !bar.firstChild) { bar.innerHTML = html; bar._gpHtml = html; }
  bar.onclick = (e) => { const a = e.target.dataset?.a; if (!a) return; if (a === "prev") t._gpPage = Math.max(0, p - 1); if (a === "next") t._gpPage = p + 1; if (a === "all") t._gpAll = true; if (a === "few") { t._gpAll = false; t._gpPage = 0; } paginate(t); };
}
let queued = false;
const sweep = () => { queued = false; document.querySelectorAll("table").forEach(paginate); };
// the pager's own changes don't start another sweep
const ours = (m) => m.target.closest?.(".gpager") || (m.addedNodes.length + m.removedNodes.length > 0 && [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && n.classList.contains("gpager")));
// 0.332.1: nor does a change in <head> (the page title): no table is there
const inHead = (m) => !!m.target.closest?.("head") || m.target.parentElement?.closest?.("head") != null;
new MutationObserver((ms) => {
  if (ms.every((m) => ours(m) || inHead(m)) || queued) return;
  queued = true; requestAnimationFrame(sweep);
}).observe(document.documentElement, { childList: true, subtree: true });
// sorting re-appends every row: start again at page 1
document.addEventListener("click", (e) => { const th = e.target.closest?.("th"); const t = th?.closest("table"); if (t) t._gpPage = 0; }, true);
if (document.readyState !== "loading") sweep(); else document.addEventListener("DOMContentLoaded", sweep);

const css = document.createElement("style");
css.textContent = "table th { cursor: pointer; } table[data-nosort] th { cursor: default; } .gpager { display: flex; gap: 10px; align-items: center; margin: 8px 2px 18px; font-size: 13px; flex-wrap: wrap; } .gpager button { padding: 3px 10px; }";
document.head.appendChild(css);
})();
