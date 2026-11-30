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
const css = document.createElement("style");
css.textContent = "table th { cursor: pointer; } table[data-nosort] th { cursor: default; }";
document.head.appendChild(css);
})();
