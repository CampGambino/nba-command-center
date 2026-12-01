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
  const all = [...t.querySelectorAll("tr")].filter((r) => r !== head && !r.querySelector("th") && !r.classList.contains("lg"));
  const rows = all.filter((r) => !r.classList.contains("gf-hide"));
  // 0.204.0 (the user, 11/30, of All teams: "all teams have to be included on the initial table. no pages for team table
  // rankings"): a table of 32 rows or fewer, every team table, is never paged.
  if (rows.length <= WHOLE) return null;
  const width = head ? head.children.length : rows[0].children.length;
  if (head && [...head.children].some((c) => c.colSpan > 1)) return null;
  if (all.some((r) => r.children.length !== width)) return null;
  const box = t.closest(".scroll")?.parentElement || t.parentElement;
  if (box && [...box.querySelectorAll(".pager")].some((p) => !p.classList.contains("gpager"))) return null;
  return rows;
};
function paginate(t) {
  const rows = pageable(t), anchor = t.closest(".scroll") || t;
  let bar = anchor.nextElementSibling?.classList?.contains("gpager") ? anchor.nextElementSibling : null;
  if (!rows) { if (bar) bar.remove(); rows === null && [...t.querySelectorAll("tr.gp-hide")].forEach((r) => { r.classList.remove("gp-hide"); r.style.display = r.classList.contains("gf-hide") ? "none" : ""; }); return; }
  const key = rows.length + ":" + rows.map((r) => r.firstElementChild?.textContent || "").join("|").length;
  if (t._gpKey !== key) { t._gpKey = key; t._gpPage = 0; t._gpAll = false; }
  const pages = Math.ceil(rows.length / PAGE), p = Math.min(t._gpPage, pages - 1);
  rows.forEach((r, i) => { const hide = !t._gpAll && (i < p * PAGE || i >= (p + 1) * PAGE); r.classList.toggle("gp-hide", hide); r.style.display = hide ? "none" : ""; });
  if (!bar) { bar = document.createElement("div"); bar.className = "pager gpager"; anchor.after(bar); }
  const from = t._gpAll ? 1 : p * PAGE + 1, to = t._gpAll ? rows.length : Math.min(rows.length, (p + 1) * PAGE);
  bar.innerHTML = `<span>${from}–${to} of ${rows.length}</span>` + (t._gpAll ? `<button data-a="few">Show ${PAGE} at a time</button>`
    : `<button data-a="prev" ${p === 0 ? "disabled" : ""}>‹ Previous</button><span>page ${p + 1} of ${pages}</span><button data-a="next" ${p >= pages - 1 ? "disabled" : ""}>Next ›</button><button data-a="all">Show all</button>`);
  bar.onclick = (e) => { const a = e.target.dataset?.a; if (!a) return; if (a === "prev") t._gpPage = Math.max(0, p - 1); if (a === "next") t._gpPage = p + 1; if (a === "all") t._gpAll = true; if (a === "few") { t._gpAll = false; t._gpPage = 0; } paginate(t); };
}
// 0.206.1 (the user, 12/1: "are filters allowed on these tables to let me tweak what I'm looking at?"): every table of
// FILTER_MIN rows or more gets a filter bar: words to match (a player, a team) and a column with a floor or a ceiling
// ("GP at least 10", "3P% at most 30"). The filter holds when the page redraws the table (a new date, a sort), and the
// pager pages what's left. Left alone: data-nofilter tables and tables whose rows don't line up with the header.
const FILTER_MIN = 8;
const lined = (t) => {
  const trs = [...t.querySelectorAll("tr")], head = trs.find((r) => r.querySelector("th"));
  const rows = trs.filter((r) => r !== head && !r.querySelector("th") && !r.classList.contains("lg"));
  if (!head || [...head.children].some((c) => c.colSpan > 1) || rows.some((r) => r.children.length !== head.children.length)) return null;
  return { head, rows };
};
function filterBar(t) {
  if (t.dataset.nofilter != null || t.closest("[data-nofilter]")) return null;
  const L = lined(t), anchor = t.closest(".scroll") || t;
  let bar = anchor.previousElementSibling?.classList?.contains("gfilter") ? anchor.previousElementSibling : null;
  if (!L || (L.rows.length < FILTER_MIN && !bar)) return bar;
  if (!bar) {
    const cols = [...L.head.children].map((c, i) => [i, (c.dataset.gsLabel ?? c.textContent).trim()]).filter(([i]) => {
      const v = L.rows.map((r) => val(r.children[i])).filter((x) => x != null);
      return v.length && v.filter((x) => typeof x === "number").length >= 0.7 * v.length;
    });
    bar = document.createElement("div"); bar.className = "gfilter";
    bar.innerHTML = `<input type="search" placeholder="Filter: player, team…" aria-label="Filter rows">` + (cols.length ? `<select aria-label="Column">${cols.map(([i, n]) => `<option value="${i}">${n.replace(/[<&"]/g, "")}</option>`).join("")}</select><select aria-label="At least or at most"><option value="ge">at least</option><option value="le">at most</option></select><input type="number" step="any" placeholder="any" aria-label="Value" style="width:6em">` : "") + `<button type="button">Clear</button><span class="gf-n"></span>`;
    anchor.before(bar);
    const go = () => { applyFilter(t, bar); t._gpPage = 0; paginate(t); };
    bar.oninput = go; bar.onchange = go;
    bar.querySelector("button").onclick = () => { bar.querySelectorAll("input").forEach((x) => { x.value = ""; }); go(); };
  }
  return bar;
}
function applyFilter(t, bar) {
  const L = lined(t); if (!L || !bar) return;
  const [q, num] = bar.querySelectorAll("input"), [colSel, opSel] = bar.querySelectorAll("select");
  const words = (q?.value || "").trim().toLowerCase(), lim = num && num.value !== "" ? Number(num.value) : null, col = colSel ? +colSel.value : null, op = opSel?.value;
  let shown = 0;
  for (const r of L.rows) {
    let ok = !words || r.textContent.toLowerCase().includes(words);
    if (ok && lim != null && col != null) { const v = val(r.children[col]); ok = typeof v === "number" && (op === "le" ? v <= lim : v >= lim); }
    r.classList.toggle("gf-hide", !ok);
    if (!ok) r.style.display = "none"; else if (!r.classList.contains("gp-hide")) r.style.display = "";
    if (ok) shown++;
  }
  const n = bar.querySelector(".gf-n"); if (n) n.textContent = words || lim != null ? `${shown} of ${L.rows.length} rows` : "";
}
let queued = false;
const sweep = () => { queued = false; document.querySelectorAll("table").forEach((t) => { const b = filterBar(t); if (b) applyFilter(t, b); paginate(t); }); };
// the pager's and the filter's own changes don't start another sweep
const ours = (m) => m.target.closest?.(".gpager, .gfilter") || (m.addedNodes.length + m.removedNodes.length > 0 && [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && (n.classList.contains("gpager") || n.classList.contains("gfilter"))));
new MutationObserver((ms) => {
  if (ms.every(ours) || queued) return;
  queued = true; requestAnimationFrame(sweep);
}).observe(document.documentElement, { childList: true, subtree: true });
// sorting re-appends every row: start again at page 1
document.addEventListener("click", (e) => { const th = e.target.closest?.("th"); const t = th?.closest("table"); if (t) t._gpPage = 0; }, true);
if (document.readyState !== "loading") sweep(); else document.addEventListener("DOMContentLoaded", sweep);

const css = document.createElement("style");
css.textContent = "table th { cursor: pointer; } table[data-nosort] th { cursor: default; } .gpager { display: flex; gap: 10px; align-items: center; margin: 8px 2px 18px; font-size: 13px; flex-wrap: wrap; } .gpager button { padding: 3px 10px; } .gfilter { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 6px 2px 8px; font-size: 13px; } .gfilter input[type=search] { min-width: 14em; } .gfilter .gf-n { color: #777; }";
document.head.appendChild(css);
})();
