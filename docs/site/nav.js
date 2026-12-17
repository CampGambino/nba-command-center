// The site's menu (0.147.0, the redesign the user accepted 11/24): six menus in place of 13 tabs, with every section
// of every page listed under one of them (the mockup's "where every section lives"; nothing is removed), and a search
// box that opens the Index with the words typed. Each page keeps its old tab row as a fallback; it is hidden once this runs.
(() => {
// 0.266.0: a page shown inside NBA Live (?embed=1) is the one view asked for: no site menu, no search.
if (/[?&]embed=1(?:&|$)/.test(location.search)) return;
const MENUS = [
  // 0.202.0 (the user, 11/30: "we have Player and Team headers, but we also have sub tabs that mix both player and team. is
  // there a way to provide intuitive navigation and group similar categories"): each entry sits under who it is about. Tonight:
  // what's on tonight; Storylines: league-wide stories (players and teams, marked); Players and Teams: one kind each; Records.
  ["Tonight", [
    ["Tonight's games and the Spotlight", "./", "Tonight"],
    ["Players, ranked", "./#players", "Tonight"],
    ["Teams, ranked", "./#teams", "Tonight"],
    ["Storylines by game", "./#games", "Tonight"],
    ["Matchup edges tonight", "./#matchups", "Tonight"],   // 0.293.0: was "Matchups tonight" (the user, 12/8, on renaming it beside "Tonight's matchups": "You may")
    ["Tonight's matchups", "matchups.html", "Matchups"],   // 0.293.0 (the user, 12/8: "just name the subheader Tonight's matchups")
    ["History in tonight's notes", "./#notes", "Tonight"],
    ["Milestones: likely tonight, coming up", "./#milestones", "Tonight"],
    ["Record chases tonight", "records.html", "Records"],
    ["Odd lines to watch tonight", "trends.html#odd", "Streaks"],
    ["Tonight's players who have never had a scoreless game", "find.html#t-zeros", "Index"],
  ]],
  ["Storylines", [
    ["Odd lines and outlier games", "trends.html#odd", "Streaks"],
    ["Players: active streaks", "trends.html#pstreaks", "Streaks"],
    ["Players: hot and cold", "trends.html#form", "Streaks"],
    ["Players: slumps and hot stretches (shifts)", "trends.html#shifts", "Streaks"],
    ["Players: against one team", "trends.html#vs", "Streaks"],
    ["Players: straight starts", "trends.html#starts", "Streaks"],
    ["Players: absences (who is out, the team without him)", "trends.html#absences", "Streaks"],
    ["Players: more trackers, usage rate", "trends.html#concepts", "Streaks"],
    ["Players and teams: splits (quarters, clutch, home/road)", "trends.html#splits", "Streaks"],
    ["Players and teams: checkpoints, before and since", "trends.html#checkpoints", "Streaks"],
    ["Teams: team streaks", "trends.html#tstreaks", "Streaks"],
    ["Teams: streak watch", "trends.html#watch", "Streaks"],
    ["Teams: most unusual records", "situations.html", "Situations"],
    ["The last time…", "find.html#t-lasttime", "Index"],
    ["First time in three years or more, this season", "find.html#t-firstsince", "Index"],
    ["Found in the numbers: the longer list", "find.html#t-finds", "Index"],
  ]],
  ["Players", [
    ["One player: everything on him", "player.html", "Player"],
    // 0.316.0 (the user, 12/10, of home / road sitting under Storylines' "splits": "that dropdown menu it's intuituve from the
    // outside to know that was where I could find that information. we may need to make it its own page")
    ["Home / road: what stands out, every player", "homeroad.html", "Home / road"],
    // 0.356.0 (the user, 12/16: "we could even breakdown by month or over a certain number of games or some other filters")
    ["Stretches: any run of games against history", "stretches.html", "Stretches"],
    ["With / without · last N games", "players.html", "With / without"],
    // 0.316.0 (the user, 12/10: "can remove the link for one player with/without another. keeping the with/without is fine and
    // will keep the page findable"): that view is the With / without page's own second button, no menu entry
    // 0.293.0 (the user, 12/8: "i don't need three dropdown options for the clutch/4th/close games. make it all clutch on the
    // dropdown and I can filter in the page as needed"): one entry; clutch time, the 4th quarter and the final 2 minutes are the page's own buttons
    ["Clutch: players", "clutch.html?who=players", "Clutch"],
    ["Team leaders: categories led, 50-40-90", "leaders.html", "Leaders"],
    ["Players vs the top teams · vs the bottom", "defenses.html?view=players", "vs top teams"],
    // 0.293.0 (the user, 12/8: "split player national tv and team national tv stats into different pages"; "split the lineups
    // and hustle stats into different pages. apply the lineups page to team tab and hustle stats to player tab")
    ["National TV vs League Pass: players", "national.html#nplayers", "National TV"],
    ["Hustle stats: deflections, charges, contests", "lineups.html#hustle", "Hustle stats"],
    ["Award eligibility (65 games)", "awards.html", "Awards"],
    // 0.330.0 (the user, 12/14: "yes to the chase list. i like it"): the fewest-games and youngest records still within reach
    ["Record chases: fewest games and youngest", "chase.html", "Records"],
    ["Shots to tie or take the lead (last 90, 60, 30 seconds)", "clutch.html?who=players#swing", "Clutch"],   // 0.292.0: on the Clutch page (the user, 12/8: "i would add it to players clutch page")
    ["Full halves and full games played", "find.html#t-full", "Index"],
    // 0.293.0 (the user, 12/8, of Records' "This season vs his career · title races": "there are 4 player tables, and they are
    // all worthy of their own page"): each opens alone on the Records page
    ["This season vs his career", "records.html#vscareer", "Records"],
    ["Season totals vs his best season", "records.html#seasontotals", "Records"],
    ["Stat title races, in history", "records.html#titleraces", "Records"],
    ["Best quarters and halves, this season", "records.html#pbp", "Records"],
  ]],
  ["Teams", [
    ["Tonight's matchups", "matchups.html", "Matchups"],
    ["Standings and magic numbers", "standings.html#standings", "Standings"],
    ["All teams: records by situation", "standings.html#allteams", "Standings"],
    ["Rest and back-to-backs", "standings.html#rest", "Standings"],
    ["Teams vs the top · vs the bottom", "defenses.html", "vs top teams"],
    ["Defense: 30-point games allowed", "defenses.html?view=thirty", "vs top teams"],
    ["Defense: scoring by type allowed", "defenses.html?view=types", "vs top teams"],
    ["Lineups: a team's best and worst units (2 to 5 men)", "lineups.html", "Lineups"],
    ["Clutch: teams", "clutch.html?who=teams", "Clutch"],
    ["Record on national TV, by network", "national.html#nteams", "National TV"],
    // 0.316.0 (the user, 12/10: "we don't need two subtabs in the Team dropdown"): the next national games are on the entry above
    ["Leads lost and comebacks (15+), this season", "records.html#leadslost", "Records"],
    ["Record when leading or trailing by 10+", "find.html#t-leads", "Index"],
    ["Benches that outscored their own starters", "find.html#t-bench", "Index"],
  ]],
  ["Records", [
    ["Tonight's record chases", "records.html", "Records"],
    ["Within reach · headliners", "records.html#reach", "Records"],
    ["All-time lists", "records.html#lists", "Records"],
    ["Franchise history and records", "records.html#franchise", "Records"],
    ["NBA Cup", "records.html#cup", "Records"],
    ["Record book and checks", "records.html#book", "Records"],
    ["Career highs allowed", "defenses.html?view=highs", "vs top teams"],
    ["Team single-game marks this season", "find.html#t-teamgame", "Index"],
    ["Team single-game records (media guides)", "find.html#t-teambox", "Index"],
    ["Team records set or tied this season", "find.html#t-teamrec-season", "Index"],
    ["Most points by a player in each building", "find.html#t-arena", "Index"],
  ]],
  ["Explore", [
    ["Game Flow: a single game", "gameflow.html", "Game Flow"],
    ["Season rotation", "gameflow.html?view=season", "Game Flow"],
    ["Assist network", "gameflow.html?view=board", "Game Flow"],
    ["Scoring highs", "gameflow.html?view=highs", "Game Flow"],
    ["Three-point range", "gameflow.html?view=range", "Game Flow"],
    ["Leads and comebacks", "gameflow.html?view=streaks", "Game Flow"],
    ["On / off court", "gameflow.html?view=splits", "Game Flow"],
    ["Every table on the site (Index)", "find.html", "Index"],
  ]],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const here = (location.pathname.split("/").pop() || "index.html").replace(/^$/, "index.html");
const pageOf = (href) => (href.split(/[?#]/)[0].replace(/^\.\/?$/, "index.html") || "index.html");
// 0.214.0 (the user, 12/2: two entries of one page both lit, and both opened the same view): an entry is "here" when its
// page is this one and every ?param it names is in this address; of several such entries only the most exact are marked.
// A page opened with no params marks its entries that name none.
const fit = (href) => {
  if (pageOf(href) !== here) return -1;
  const q = new URLSearchParams((href.split("?")[1] || "").split("#")[0]), mine = new URLSearchParams(location.search);
  let n = 0;
  for (const [k, v] of q) { if (mine.get(k) !== v) return -1; n++; }
  const h = href.includes("#") ? "#" + href.split("#")[1] : "";
  if (h) { if (location.hash === h) n++; else if (location.hash) return -1; else n -= 0.5; }
  return n;
};
// 0.228.0 (the user, 12/3: "when I click active streaks or hot and cold, that text in the dropdown isn't highlighted. it's
// still odd lines and outlier games"): an entry of the page already open changes only the #part, with no reload, and the
// menu was marked once. It is marked again on every change of the #part.
let BEST = -1;
const refit = () => { BEST = Math.max(-1, ...MENUS.flatMap(([, items]) => items.map(([, h]) => fit(h)))); };
refit();
const isHere = (href) => (BEST > -1 ? fit(href) === BEST : pageOf(href) === here);

function draw() {
  const old = document.querySelector("header nav:not(.tabs), nav.ccnav");
  if (!old || document.querySelector(".cc-bar")) return;
  if (!document.querySelector('link[href*="Space+Grotesk"]')) {
    const f = document.createElement("link");
    f.rel = "stylesheet"; f.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap";
    document.head.appendChild(f);
  }
  const bar = document.createElement("div");
  bar.className = "cc-bar";
  const groups = MENUS.map(([name, items], gi) => {
    const on = gi === 0 ? here === "index.html" : items.some(([, href]) => isHere(href));
    return `<div class="cc-menu" data-g="${gi}"><button type="button" aria-expanded="false" class="${on ? "on" : ""}">${esc(name)} ▾</button>`
      + `<div class="cc-drop" role="menu">${items.map(([l, h, tab]) => `<a role="menuitem" href="${esc(h)}" class="${isHere(h) ? "here" : ""}">${esc(l)}<small>${esc(tab)}</small></a>`).join("")}</div></div>`;
  }).join("");
  bar.innerHTML = `<div class="in"><a class="cc-brand" href="./"><i><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg></i>Command Center</a>`
    + `<nav class="cc-menus" aria-label="Main">${groups}</nav>`
    + `<form class="cc-search" role="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5b6672" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`
    + `<input type="search" name="q" aria-label="Search" placeholder="Search every page and table" autocomplete="off"></form></div>`;
  document.body.insertBefore(bar, document.body.firstChild);
  old.classList.add("cc-old");
  document.body.classList.add("cc-on");
  const close = () => bar.querySelectorAll(".cc-menu.open").forEach((m) => { m.classList.remove("open"); m.querySelector("button")?.setAttribute("aria-expanded", "false"); });
  window.addEventListener("hashchange", () => {
    refit();
    bar.querySelectorAll(".cc-menu").forEach((m) => {
      const gi = +m.dataset.g, items = MENUS[gi][1];
      m.querySelector("button").classList.toggle("on", gi === 0 ? here === "index.html" : items.some(([, h]) => isHere(h)));
      m.querySelectorAll('a[role="menuitem"]').forEach((a, i) => a.classList.toggle("here", isHere(items[i][1])));
    });
    close();
  });
  // 0.315.4 (the user, 12/10: "the dropdown menu for players and teams gets cutoff"): an open menu stays inside the window.
  // It is no taller than the room from its top to the window's bottom (it scrolls inside itself; site/chrome.css), and one
  // that would run past the right edge is moved left by that much. Set as it opens and again when the window changes size.
  const fitDrop = (m) => {
    const d = m.querySelector(".cc-drop");
    d.style.maxHeight = ""; d.style.left = "";
    const r = d.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 8);
    if (over > 0) d.style.left = `${-Math.min(over, Math.max(0, r.left - 8))}px`;
    d.style.maxHeight = `${Math.max(160, window.innerHeight - r.top - 10)}px`;
    d.scrollTop = 0;
  };
  window.addEventListener("resize", () => bar.querySelectorAll(".cc-menu.open").forEach(fitDrop));
  bar.querySelectorAll(".cc-menu > button").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const m = b.parentElement, was = m.classList.contains("open");
    close();
    if (!was) { m.classList.add("open"); b.setAttribute("aria-expanded", "true"); fitDrop(m); }
  }));
  document.addEventListener("click", (e) => { if (!bar.contains(e.target)) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  bar.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = bar.querySelector("input").value.trim();
    location.href = `find.html${q ? `?q=${encodeURIComponent(q)}` : ""}`;
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", draw); else draw();
// 0.200.0: every table sorts by its columns (site/tables.js), on every page that loads this menu
{ const s = document.createElement("script"); s.src = (document.currentScript?.src || "site/nav.js").replace(/nav\.js(\?.*)?$/, "tables.js"); s.defer = true; document.head.appendChild(s); }
// 0.293.0: a #part on a page that opts in (<body data-solo>) shows that part alone (site/solo.js)
{ const s = document.createElement("script"); s.src = (document.currentScript?.src || "site/nav.js").replace(/nav\.js(\?.*)?$/, "solo.js"); s.defer = true; document.head.appendChild(s); }
})();
