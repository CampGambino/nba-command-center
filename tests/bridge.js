/**
 * The NBA Live bridge (docs/bridge/cc-bridge.js) against a stand-in NBA Live: which cards it fires, when, and with
 * what text, on invented data. Moved out of tests/run.js unchanged (0.141.6, the first step of splitting that file);
 * the same checks against the real published files are in tests/contracts.js.
 */
import fs from "node:fs";
import path from "node:path";

export async function bridgeChecks(ok, root, deps = {}) {
  const vm = await import("node:vm");
  const code = fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8");
  const item = (o) => ({ espnId: "1", player: "P One", stat: "pts", label: "points", kind: "round", scope: "career", target: 1000, need: 10, importance: 30, pTonight: 0.5, publishable: true, tracking: "confirmed", review: [], origin: "notes", ...o });
  const watch = { today: "2026-11-09", teams: [
    { team: "LAL", items: [
      item({}),                                                                  // in play: card
      item({ espnId: "2", player: "Low Chance", pTonight: 0.02, need: 50 }),     // < 10% and not reached: no card
      item({ espnId: "9", player: "Surprise", pTonight: 0.01 }),                 // 1% but reached tonight: card
      item({ espnId: "3", player: "Minor Mark", importance: 9 }),                // importance < 15: no card
      item({ espnId: "10", player: "Allen Like", importance: 18 }),              // 15-19 (like Allen's 4,000 defensive rebounds): card since 0.15.2
      item({ espnId: "11", player: "Just Under", importance: 14 }),              // just under the cutoff: no card
      item({ espnId: "12", player: "Star Rung", importance: 26 }),               // v11: a big name's lesser round number in points: card
      item({ espnId: "13", player: "Star Baskets", importance: 26, stat: "fgm", label: "field goals" }), // a big name's made baskets: no card
      item({ espnId: "14", player: "Plain Rung", importance: 26 }),              // not a big name: no card
      item({ espnId: "4", player: "Pass Man", kind: "pass", scope: "nba", importance: 15, passing: { player: "Old Guy", rank: 20 }, need: 2, stat: "fg3m", label: "3-pointers" }), // pass: card even below 20
      item({ espnId: "5", player: "Ladder Guy", target: 20000, need: 5 }),        // NBA Live's own ladder: skipped
      item({ espnId: "6", player: "Count Guy", target: 15000, need: 50, current: 14950, tracking: "disagrees", espnSays: 14946, review: ["notes say 14950, ESPN says 14946"] }), // ladder + disagreement: count note
      // v125: the same disagreement out of reach tonight, with the NBA Guide on ESPN's side, and with half of the need in hand
      item({ espnId: "61", player: "Far Guy", target: 15000, need: 50, current: 14950, pTonight: 0, tracking: "disagrees", espnSays: 14951, review: ["notes say 14950, ESPN says 14951"] }),
      item({ espnId: "62", player: "Guide Guy", target: 15000, need: 50, current: 14950, tracking: "disagrees", espnSays: 14951, guideBacks: "espn", review: ["notes say 14950, ESPN says 14951"] }),
      item({ espnId: "63", player: "Half Guy", target: 15000, need: 20, current: 14980, pTonight: 0, tracking: "disagrees", espnSays: 14981, review: ["notes say 14980, ESPN says 14981"] }),
      item({ espnId: "7", player: "Bench Guy" }),                                // hasn't played: no card
      item({ espnId: "8", player: "Espn Only", origin: "espn" }),                 // ESPN-only: never
    ] },
    { team: "SAS", items: [ item({ espnId: "20", player: "Final Reach", need: 6 }), item({ espnId: "21", player: "Final Miss", need: 30 }) ] },
  ] };
  const pl = (id, o) => ({ id, min: 20, pts: 12, tpm: 3, reb: 5, ast: 2, stl: 1, blk: 0, dreb: 4, oreb: 1, starter: true, ...o });
  let flowData = null, versionData = null, teamMarksData = null, oddData = null, oddRulesText = null, rareData = null, rareRulesText = null, featData = null, comboData = null, injData = null, flowHistData = null, teamLiveData = null, xmasData = null;
  // v66: the NBA Cup's single-game marks by round (cupbests.json)
  const cb = (v, name, team, opp, d, round) => [v, name, team, opp, d, round];
  let cupBestsData = { v: 1, today: "2026-11-09", books: {
    all: { pts: [cb(60, "Fox Guy", "SAC", "MIN", "2024-11-15", "group"), cb(53, "Luka Guy", "LAL", "POR", "2026-11-06", "group"), cb(51, "Harden Guy", "CLE", "IND", "2026-11-20", "group"), cb(49, "Curry Guy", "GSW", "SAS", "2025-11-14", "group"), cb(46, "Mc Guy", "WAS", "ATL", "2025-11-25", "group"), cb(41, "Randle Guy", "NYK", "MIL", "2023-12-05", "qf"), cb(41, "AD Guy", "LAL", "IND", "2023-12-09", "final")] },
    group: { pts: [cb(60, "Fox Guy", "SAC", "MIN", "2024-11-15", "group"), cb(53, "Luka Guy", "LAL", "POR", "2026-11-06", "group")] },
    ko: { pts: [cb(41, "Randle Guy", "NYK", "MIL", "2023-12-05", "qf"), cb(40, "Brunson Guy", "NYK", "ORL", "2025-12-13", "sf")] },
    final: { pts: [cb(41, "AD Guy", "LAL", "IND", "2023-12-09", "final"), cb(28, "Reaves Guy", "LAL", "IND", "2023-12-09", "final")] } } };
  // v68: the bridge waits for a second read before a stat card or a retraction. The checks below look at one read at a
  // time, so they run with that wait switched off (?cchold=off), as NBA Live can; the v68 checks pass `hold: true` and
  // their own clock (`clock.now` in ms).
  function run({ date = "20261109", hooks = true, games, extra = {}, hold = false, clock = null } = {}) {
    const BridgeDate = clock ? class extends Date { static now() { return clock.now; } } : Date;
    const cards = new Map(); let original = 0;
    const el = { style: {}, textContent: "" };
    const ctx = {
      URLSearchParams, URL, console, Promise, Object, Number, String, Math, Array, Date: BridgeDate, JSON,
      location: { search: "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") + (hold ? "" : "&cchold=off") },
      document: { readyState: "complete", getElementById: (id) => (id === "cc-bridge-note" ? el : null), createElement: () => el, body: { appendChild() {} } },
      fetch: async (u) => ({ ok: true, json: async () => (String(u).includes("version.json") ? versionData : String(u).includes("teammarks.json") ? teamMarksData : String(u).includes("flowstats.json") ? flowData : String(u).includes("tonight.json") ? tonightData : String(u).includes("records.json") ? recordsData : String(u).includes("single-game-bests") ? bestsData : String(u).includes("oddlive.json") ? oddData : String(u).includes("linerare.json") ? rareData : String(u).includes("combobook.json") ? comboData : String(u).includes("injuries.json") ? injData : String(u).includes("teamlive.json") ? teamLiveData : String(u).includes("cupbests.json") ? cupBestsData : String(u).includes("christmas.json") ? xmasData : String(u).includes("team-flow-history") ? flowHistData : String(u).includes("featlive.json") ? featData : watch), text: async () => (String(u).includes("oddlines.js") ? oddRulesText : String(u).includes("linerare.js") ? rareRulesText : "") }),
      setInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {},
    };
    ctx.window = ctx;
    if (hooks) {
      Object.assign(ctx, {
        GAMES: games, MILESTONE_LADDERS: { pts: { step: 1000, from: 10000 }, tpm: { step: 500, from: 1000 } },
        fireStory: (k, c) => cards.set(k, c), runAlertChecks: () => { original++; }, activeDateYMD: () => date,
        fmtAlertStatLine: (rows) => rows.map((r) => r.join(" ")).join(" · "),
        ALERT_STORIES: { get: (k) => (cards.has(k) ? { ...cards.get(k), el: { remove() {} } } : undefined), delete: (k) => cards.delete(k) },
        endStory: (k, text) => cards.set(k, { ...cards.get(k), text: text || cards.get(k).text, ended: true }),
      }, extra);
    }
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    return { ctx, cards, el, orig: () => original };
  }
  // tonight.json for the pre-game cards (v2): LAL @ ATL is live in the games below, MIA @ BOS hasn't tipped.
  const L = (kind, text) => ({ kind, text, team: "X", score: 1 });
  const tonightData = { today: "2026-11-09", stars: { "Star Rung": 0.9, "Star Baskets": 0.9 }, games: [
    { away: "LAL", home: "ATL", lines: [L("streak", "Live game line")] },
    { away: "MIA", home: "BOS", lines: [L("streak", "Pre one: 30+ points in 8 straight"), L("lead", "Pre two"), L("shooting", "Pre three"), L("team", "Pre four")] },
  ] };
  // v3: career records and the single-game lists.
  const rec = (o) => ({ id: "30", who: "Rec Man", team: "LAL", stat: "ast", label: "assists", kind: "pass", need: 3, target: 101, rank: 21, score: 3, pTonight: 0.6,
    passing: { name: "Old Passer", value: 100, rank: 21 }, text: "Man: 3 assists from passing Old Passer (100) for 21st all-time", ...o });
  const recordsData = { today: "2026-11-09", cup: { tonight: [{ away: "LAL", home: "ATL" }] },
    franchiseGame: { teams: { LAL: { name: "Lakers", src: "Lakers guide p. 99", pts: { value: 58, holders: ["Old Laker vs. Boston 1/1/60"] }, fg3m: { value: 12, holders: ["Kobe Bryant vs. Seattle 1/7/03"] } } } }, items: [
    rec({}),                                                                                      // reached tonight (5 assists): card
    rec({ id: "31", who: "Cup Man", kind: "cup", stat: "fg3m", label: "3-pointers", need: 2, rank: 1, passing: { name: "Cup King", value: 64, rank: 1 }, text: "Man: 2 3-pointers from passing Cup King (64) for the NBA Cup record; 1 ties him" }), // Cup game: card
    rec({ id: "32", who: "Far Man", need: 40, pTonight: 0.05 }),                                   // long shot, not reached: none
    rec({ id: "1", who: "P One", stat: "pts", kind: "round", target: 1000, need: 10, text: "One: 10 points from 1,000 career points", passing: null }), // the notes already carry it: none
    rec({ id: "33", who: "Board Man", stat: "oreb", label: "offensive rebounds", kind: "round", target: 4000, need: 1, club: 9, passing: null, text: "Man: 1 offensive rebound from 4,000 career offensive rebounds" }),   // v11: nine players ever: card
    rec({ id: "2", who: "Three Man", stat: "fg3m", label: "3-pointers", kind: "round", target: 2000, need: 2, passing: null, text: "Man: 2 3-pointers from 2,000 career 3-pointers" }), // v43: NBA Live's own ladder has it: none
    rec({ id: "34", who: "Glass Man", stat: "dreb", label: "defensive rebounds", kind: "round", target: 7000, need: 1, club: 32, passing: null, text: "Man: 1 defensive rebound from 7,000 career defensive rebounds" }), // 32 players: none
  ] };
  const bestsData = { "Regular season": { pts: { floor: 57, games: [{ value: 100 }, { value: 81 }, { value: 60 }, { value: 58 }, { value: 58 }, { value: 57 }] }, fg3m: { floor: 11, games: [{ value: 14 }, { value: 11 }] } },
    "NBA Cup": { pts: { floor: 39, games: [{ value: 60 }, { value: 49 }, { value: 39 }] } } };
  const flush = () => new Promise((r) => setTimeout(r, 5));
  const games = [
    { id: "g1", status: "live", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 }, boxscore: { away: [pl("1"), pl("2"), pl("3"), pl("4"), pl("5"), pl("6"), pl("61"), pl("62"), pl("63"), pl("7", { min: 0, pts: 0 }), pl("9"), pl("10"), pl("11"), pl("12"), pl("13"), pl("14"), pl("33", { name: "Board Man" }), pl("34", { name: "Glass Man" }),
      pl("30", { name: "Rec Man", ast: 5 }), pl("31", { name: "Cup Man", tpm: 1 }), pl("32", { name: "Far Man", ast: 3 }), pl("40", { name: "Big Night", pts: 58, tpm: 9 }), pl("41", { name: "Warm Hand", pts: 52 })], home: [] } },
    { id: "g2", status: "final", away: { tricode: "SA", score: 100 }, home: { tricode: "PHX", score: 90 }, boxscore: { away: [pl("20"), pl("21")], home: [] } },
  ];
  games.push({ id: "g9", status: "pre", away: { tricode: "MIA", score: 0 }, home: { tricode: "BOS", score: 0 }, boxscore: { away: [], home: [] } });
  const t = run({ games });
  await flush(); t.ctx.runAlertChecks(); await flush();
  const keys = [...t.cards.keys()];
  const has = (frag) => keys.some((k) => k.includes(frag));
  ok(t.orig() === 1, "bridge: NBA Live's own checks still run, once");
  {
    // v121 (0.370.132; the user, 12/25, of a milestone card's "Command Center · pre-game 27% · importance 26 · verified": "i don't
    // need extra text in the alerts like this"; and "i like keeping command center text for alerts from command center. i dont
    // need a hint to look for injury"): a card's small print is the label, then only what adds to the card.
    const subs = [...t.cards].map(([k, c]) => [k, String(c.sub || "")]), CUT = /pre-game|importance \d|verified|Game Flow|media guide|NBA Guide|record book|career records|box scores|play-by-play|results on file|checked against ESPN|injury/;
    const liveRx = /(?:record|best)[^\d]{0,20}([\d,]+)/i;   // NBA Live's panel reads a chase card's target from our small print with this
    const ladder = subs.filter(([k]) => /^cc-\d+-g1-watch$/.test(k));
    ok(subs.length > 10 && subs.every(([, s]) => /^Command Center( · |$)/.test(s)) && !subs.some(([, s]) => CUT.test(s)) && !subs.some(([, s]) => liveRx.test(s))
      && ladder.length > 0 && ladder.every(([, s]) => s === "Command Center" || /^Command Center · review/.test(s)),
      "bridge v121: every card's small print starts with the label; no card carries the diagnostics, a source, a rule's explanation or an injury hint; a milestone card's is the label alone (\"review: …\" when it is not verified); none of it reads as a target to NBA Live's pattern",
      JSON.stringify(subs.filter(([, s]) => s !== "Command Center")));
  }
  {
    // v12: the note carries the running version; a newer published version asks for a refresh; version.json matches the bridge.
    const running = Number(/var VERSION = (\d+);/.exec(code)[1]);
    const published = JSON.parse(fs.readFileSync(path.join(root, "docs", "bridge", "version.json"), "utf8")).version;
    versionData = { version: running + 1 };
    const tv = run({ games }); await flush(); tv.ctx.runAlertChecks(); await flush();
    versionData = { version: running };
    const ts = run({ games }); await flush(); ts.ctx.runAlertChecks(); await flush();
    versionData = null;
    ok(published === running && new RegExp(` · v${running}$`).test(t.el.textContent) && new RegExp(`a newer version is out \\(v${running + 1}; this page is running v${running}\\)\\. Refresh NBA Live`).test(tv.el.textContent) && / · v\d+$/.test(ts.el.textContent),
      "bridge v12 (0.75.1): the status note ends with the running version; when a newer one is published it says so and asks for a refresh; bridge/version.json matches the bridge", [published, t.el.textContent, tv.el.textContent].join(" | "));
  }
  ok(!keys.some((k) => k.startsWith("cc-pre-")), "bridge 0.61: once the night's first game has tipped, no pre-game cards");
  {
    const tp = run({ games: games.filter((g) => g.status !== "live" && g.status !== "final") }); await flush(); tp.ctx.runAlertChecks(); await flush();
    const pre = [...tp.cards.keys()].filter((k) => k.startsWith("cc-pre-"));
    const c0 = tp.cards.get(pre[0]);
    const tg = games.find((g) => g.status !== "live" && g.status !== "final"); const st0 = tg.status;
    tg.status = "live"; tp.ctx.runAlertChecks(); await flush(); tg.status = st0;
    // v75: a two-game slate gives each game up to 8 cards, so MIA @ BOS's four lines are four cards (three before v75)
    ok(pre.length === 4 && ![...tp.cards.keys()].some((k) => k.startsWith("cc-pre-")), "bridge 0.61: pre-game cards are removed when the first game tips", [...tp.cards.keys()].join(" "));
    ok(pre.length === 4 && pre.every((k) => k.includes("MIA-BOS")) && c0.text === "Pre one: 30+ points in 8 straight" && /STREAK/.test(c0.icon) && c0.live === false && c0.gameScore === "Pre-game",
      "bridge v2: a game before tip-off gets its top storylines as cards (v75: as many as the slate allows); a live game gets none of them", pre.join(" ") + " | tonight=" + JSON.stringify(tp.ctx.CC_BRIDGE.state.tonightError));
  }
  // v114 (the user's rule, in NBA Live's note of 12/23: no "N to go" on a card, in any wording): the site's own card words
  // (tonight.json `cards`) are what a pre-game card says; the page's `lines` only when a file has no `cards`
  {
    const keep = tonightData.games, mia = keep[1];
    tonightData.games = [{ ...mia, lines: [L("milestone", "Trae Young: 5 points from 13,000 career points"), L("team", "A second line")], cards: [{ kind: "milestone", text: "Trae Young (12,995 points): nearing 13,000 career points" }, { kind: "team", text: "A second line" }] }];
    const tc = run({ games: games.filter((g) => g.status !== "live" && g.status !== "final") }); await flush(); tc.ctx.runAlertChecks(); await flush();
    const got = [...tc.cards.entries()].filter(([k]) => k.startsWith("cc-pre-")).map(([k, c]) => `${k.split("-").pop()} ${c.icon} ${c.text}`);
    tonightData.games = keep;
    ok(JSON.stringify(got) === JSON.stringify(["0 🎯 IN REACH Trae Young (12,995 points): nearing 13,000 career points", "1 📈 TEAM STREAK A second line"]),
      "bridge v114: a pre-game card says the site's card words (where he stands and the mark), not the page's countdown", JSON.stringify(got));
  }
  // v75 (the user's request through NBA Live's session, 12/8: "scale the pre-game card cap to the slate … share a budget of
  // 24 pre-game cards a night across the slate's games, at least 3 and at most 8 per game. 2 or 3 games: 8 each; 4 games: 6
  // each; 5 games: 5 each; 6 or 7 games: 4 each; 8 or more: 3 each, as today … Count every game on the slate … keep leaving
  // out siteOnly lines"): MIA @ BOS with ten lines (one siteOnly, one bg) on slates of 1 to 12 games
  {
    const keep = tonightData.games, mia = keep[1];
    const ten = [...Array.from({ length: 9 }, (_, i) => L("team", `Line ${i + 1}`)), L("team", "Line 10")];
    ten.splice(2, 0, { ...L("awards", "Site only"), siteOnly: true }); ten.splice(5, 0, { ...L("team", "Standing fact"), bg: true });
    const counts = {};
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12]) {
      tonightData.games = [{ ...mia, lines: ten }, ...Array.from({ length: n - 1 }, (_, i) => ({ away: `A${i}`, home: `H${i}`, lines: [] }))];
      const tn = run({ games: games.filter((g) => g.status !== "live" && g.status !== "final") }); await flush(); tn.ctx.runAlertChecks(); await flush();
      const keys = [...tn.cards.keys()].filter((k) => k.startsWith("cc-pre-")).sort((a, b) => +a.split("-").pop() - +b.split("-").pop());
      counts[n] = keys.length;
      if (n === 2) counts.texts = keys.map((k) => tn.cards.get(k).text);
      if (n === 1) counts.fn = [1, 2, 3, 4, 5, 6, 7, 8, 9, 15].map((x) => tn.ctx.CC_BRIDGE.prePerGame(x)).join(",");
    }
    tonightData.games = keep;
    ok(JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map((n) => counts[n])) === JSON.stringify([8, 8, 8, 6, 5, 4, 4, 3, 3, 3]) && counts.fn === "8,8,8,6,5,4,4,3,3,3"
      && JSON.stringify(counts.texts) === JSON.stringify(["Line 1", "Line 2", "Line 3", "Line 4", "Line 5", "Line 6", "Line 7", "Line 8"]),
      "bridge v75: pre-game cards a game scale with the slate (1-3 games 8, 4 games 6, 5 games 5, 6-7 games 4, 8 or more 3), every game on the slate counted; best first, a siteOnly or bg line never a card", JSON.stringify(counts));
  }
  // v76 (NBA Live's session, 12/8, pasted by the user: "On a fresh page the first pass runs before your files have loaded,
  // so it fires nothing … a fresh page had 0 cc- cards after 75 seconds; one runAlertChecks() by hand put all 15 up"):
  // when the files are in and no game has started, the bridge runs NBA Live's pass once itself. Nothing is called by hand here.
  {
    const pre = games.filter((g) => g.status !== "live" && g.status !== "final");
    const fresh = run({ games: pre }); await flush();
    const preKeys = [...fresh.cards.keys()].filter((k) => k.startsWith("cc-pre-"));
    const live = run({ games }); await flush();
    const off = run({ games: pre, extra: { location: { search: "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") + "&cchold=off&ccprepass=off" } } }); await flush();
    const none = run({ games: [] }); await flush();
    fresh.ctx.runAlertChecks(); await flush();   // NBA Live's own pass later: the same cards, none twice
    ok(preKeys.length === 4 && fresh.orig() === 2 && fresh.ctx.CC_BRIDGE.state.prePasses === 1 && fresh.ctx.CC_BRIDGE.version >= 76
      && [...fresh.cards.keys()].filter((k) => k.startsWith("cc-pre-")).length === 4
      && live.orig() === 0 && live.ctx.CC_BRIDGE.state.prePasses == null && off.orig() === 0 && ![...off.cards.keys()].some((k) => k.startsWith("cc-pre-")) && none.orig() === 0,
      "bridge v76: once its files are in and no game on the slate has started, the bridge runs NBA Live's checks once itself, so the pre-game cards are up at once (not at NBA Live's next pass); never once a game is live, with no games, or with ?ccprepass=off",
      JSON.stringify({ preKeys, freshOrig: fresh.orig(), liveOrig: live.orig(), offOrig: off.orig(), noneOrig: none.orig() }));
  }
  ok(has("cc-1-"), "bridge: an in-play milestone gets a card");
  ok(!has("cc-2-"), "bridge: under 10% tonight and not reached: no card", keys.join(" "));
  ok(!has("cc-3-"), "bridge: a minor round number gets no card even when reached", keys.join(" "));
  ok(!has("cc-10-") && !has("cc-11-") && has("cc-12-") && !has("cc-13-") && !has("cc-14-") && has("cc-1-g1"),
    "bridge v11 (0.72.8): a round number needs importance 30 for a card (18 and 14 get none); a big name gets one from 25 in a main stat (26 points), not for made baskets, and nobody else at 26", keys.join(" "));
  ok(!has("cc-rec-2-fg3m-round"), "bridge v43 (Mike Conley's \"2 TO GO\" under NBA Live's \"2,000 3PM WATCH\"): a round number on NBA Live's own ladder gets no second card from the records", keys.filter((k) => k.startsWith("cc-rec")).join(" "));
  ok(has("cc-rec-33-oreb-round") && !has("cc-rec-34-dreb-round"), "bridge v11 (0.72.8): a career-records round number outside the six main stats gets a card only for a small club (9 players, not 32)", keys.filter((k) => k.startsWith("cc-rec")).join(" "));
  ok(has("cc-9-"), "bridge: a long-shot milestone reached tonight gets a card (the surprise is the story)");
  ok(has("cc-4-") && /passes Old Guy/.test(t.cards.get(keys.find((k) => k.includes("cc-4-"))).text), "bridge: a pass gets a card and is worded 'passes Old Guy' (needed 2, made 3)");
  ok(!has("cc-5-") && !has("cc-count-5"), "bridge: NBA Live's own ladder milestone is left to NBA Live");
  ok(has("cc-count-6"), "bridge: a ladder total the notes dispute gets a count-check card");
  {
    // v125 (the user, 1/1/27, of Harrison Barnes's count-check card, 10 rebounds from 5,000 with no chance of it that night: "what happened here?"; "go")
    const cc = (id) => t.cards.get(keys.find((k) => k.startsWith("cc-count-" + id + "-")) || "");
    ok(cc("6") && cc("6").text === "Count Guy (LAL) — 15,000 points: the notes have 14,950, ESPN 14,946" && cc("6").sub === "Command Center · NBA Live's ladder uses ESPN's total" && !cc("61") && !cc("62") && cc("63"),
      "bridge v125: a count-check card is one line with both counts, and is sent only for a milestone in reach tonight (a 5% chance, or half of what he needs already in hand) and not when the NBA Guide agrees with ESPN",
      JSON.stringify({ six: cc("6") && [cc("6").text, cc("6").sub], far: !!cc("61"), guide: !!cc("62"), half: !!cc("63") }));
  }
  {
    // v126 (the user, 1/1/27, 7:19 PM, with v125 loaded and Barnes's card of 6:17 PM still in the list: "is the barnes note still suppose to display?")
    const row = pl("63"), g = { id: "gcount", status: "live", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 }, boxscore: { away: [row], home: [] } };
    const t6 = run({ games: [g] }); await flush(); t6.ctx.runAlertChecks(); await flush();
    const key = [...t6.cards.keys()].find((k) => k.startsWith("cc-count-63-")), up = !!key;
    row.pts = 5;                                   // a correction: he no longer has half of the 20 he needs, and the chance is 0
    t6.ctx.runAlertChecks(); await flush(); t6.ctx.runAlertChecks(); await flush();
    const down = !t6.cards.has(key);
    row.pts = 12; t6.ctx.runAlertChecks(); await flush(); t6.ctx.runAlertChecks(); await flush();
    const back = [...t6.cards.keys()].some((k) => k.startsWith("cc-count-63-"));
    ok(up && down && back, "bridge v126: a count-check card already up comes down when the rule no longer allows it, and can come back when it does", JSON.stringify({ up, down, back, keys: [...t6.cards.keys()].filter((k) => k.includes("count")) }));
  }
  ok(!has("cc-7-") && !has("cc-8-"), "bridge: a player who hasn't played, and ESPN-only items: no card");
  ok(has("cc-20-") && !has("cc-21-"), "bridge: a final game shows only what fell in it");
  ok(/SA @ PHX/.test(t.cards.get(keys.find((k) => k.includes("cc-20-"))).gameTag) && /Command Center/.test(t.cards.get(keys.find((k) => k.includes("cc-1-"))).sub), "bridge: cards carry the game and say they come from the Command Center");
  ok(/milestones.* for 2026-11-09/.test(t.el.textContent), "bridge: status note shows it is connected", t.el.textContent);
  {
    tonightData.defense = { n30: 129, n40: 27, teams: { ATL: { gp: 12, t30: 0, t40: 0 }, BOS: { gp: 12, t30: 2, t40: 0 }, LAL: { gp: 12, t30: 4, t40: 1 }, MIA: { gp: 12, t30: 3, t40: 1 } } };
    const td = run({ games: [games[0]] }); await flush(); td.ctx.runAlertChecks(); await flush();
    const dk = [...td.cards.keys()].filter((k) => k.startsWith("cc-def"));
    const c30 = td.cards.get("cc-def30-g1-40");
    delete tonightData.defense;
    ok(dk.includes("cc-def30-g1-40") && dk.includes("cc-def30-g1-41") && dk.includes("cc-def40-g1-40") && dk.includes("cc-def40-g1-41") && !dk.some((k) => /-(?:1|2|30)$/.test(k)) && /first 30-point game ATL has allowed this season \(12 games\)/.test(c30.text) && /the only team without one/.test(c30.sub),
      "bridge v6 (0.71): a defense that hadn't allowed a 30-point game (the Celtics) gets a card when someone reaches 30 against it; 40 when two teams or fewer hadn't", dk.join(" "));
  }
  // Cap: 9 in-play milestones in one game -> 6 cards.
  const many = { id: "g3", status: "live", away: { tricode: "LAL", score: 1 }, home: { tricode: "ATL", score: 1 }, boxscore: { away: Array.from({ length: 9 }, (_, k) => pl(String(100 + k))), home: [] } };
  watch.teams[0].items.push(...Array.from({ length: 9 }, (_, k) => item({ espnId: String(100 + k), player: `Many ${k}`, need: pl(String(100 + k)).pts + 5, importance: 60, pTonight: 0.2 + k / 100 })));
  // v18: a mark below importance 50 gets a card only inside NBA Live's own reach (10 points); a big one whenever he plays.
  watch.teams[0].items.push(item({ espnId: "150", player: "Far Run", need: pl("150").pts + 11, importance: 35 }), item({ espnId: "151", player: "Near Run", need: pl("151").pts + 10, importance: 35 }));
  many.boxscore.home = [pl("150"), pl("151")];
  const t2 = run({ games: [many] }); await flush(); t2.ctx.runAlertChecks(); await flush();
  ok([...t2.cards.keys()].filter((k) => /cc-1[0-4]\d-/.test(k)).length === 6, "bridge: at most 6 in-play cards per game");
  // v43 (the user, 11/30: Kyrie Irving's "7 TO GO" in the second quarter): a big mark waits until it's within NEAR_LEFT (10 points).
  watch.teams[0].items.push(item({ espnId: "160", player: "Big Far", need: pl("160").pts + 11, importance: 90, pTonight: 0.5 }), item({ espnId: "161", player: "Big Near", need: pl("161").pts + 9, importance: 90, pTonight: 0.5 }));
  const g4 = { id: "g4", status: "live", away: { tricode: "LAL", score: 1 }, home: { tricode: "ATL", score: 1 }, boxscore: { away: [pl("160"), pl("161")], home: [] } };
  const tNear = run({ games: [g4] }); await flush(); tNear.ctx.runAlertChecks(); await flush();
  ok(![...tNear.cards.keys()].some((k) => k.startsWith("cc-160-")) && [...tNear.cards.keys()].some((k) => k.startsWith("cc-161-")), "bridge v43: a big mark gets its card only once what's left is near (10 points), not from the opening tip");
  {
    const one = { id: "g4", status: "live", away: { tricode: "LAL", score: 1 }, home: { tricode: "ATL", score: 1 }, boxscore: { away: [pl("150"), pl("151")], home: [] } };
    const t3 = run({ games: [one] }); await flush(); t3.ctx.runAlertChecks(); await flush();
    const k3 = [...t3.cards.keys()];
    ok(k3.some((k) => /^cc-151-/.test(k)) && !k3.some((k) => /^cc-150-/.test(k)), "bridge v18 (the user, 11/16: 'we wait until the player is closer to the mark'): a run-of-the-mill round number is a card at 10 points to go, not at 11", k3.filter((k) => /cc-15/.test(k)).join(" "));
  }
  const t3 = run({ games, date: "20261110" }); await flush(); t3.ctx.runAlertChecks(); await flush();
  ok(t3.cards.size === 0 && /NBA Live shows 2026-11-10/.test(t3.el.textContent), "bridge: a Watch List for another night is not used");
  let threw = null;
  try { const t4 = run({ hooks: false }); await flush(); ok(/not connected/.test(t4.el.textContent), "bridge: an NBA Live without the hooks gets a 'not connected' note"); } catch (e) { threw = e; }
  ok(!threw, "bridge: missing hooks never throw", String(threw));
  // v3
  const recCard = t.cards.get(keys.find((k) => k.startsWith("cc-rec-30-")) || "");
  ok(recCard && recCard.text === "Rec Man (LAL) — passes Old Passer (100) for 21st all-time" && recCard.sub === "Command Center",
    "bridge v3: a career-list pass reached tonight gets a card, re-worded for now", recCard && recCard.text);
  const cupCard = t.cards.get(keys.find((k) => k.startsWith("cc-rec-31-")) || "");
  ok(cupCard && cupCard.text === "Cup Man (LAL) — chasing Cup King (64) for the NBA Cup record" && cupCard.icon === "📈 PASSING CUP KING" && cupCard.chase?.stat === "3pm" && cupCard.chase.need === 1,
    "bridge v3, v60: an NBA Cup mark in a Cup game, live, with what NBA Live needs to keep it on top (no countdown in the words)", JSON.stringify(cupCard));
  // 0.61: only places worth saying; two names passed tonight make one tile; the list on the card's back.
  {
    const keep = recordsData.items;
    recordsData.cup.boards = { reb: [{ name: "Top Reb", now: 200 }, { name: "Two Reb", now: 173 }, { name: "Three Reb", now: 160 }] };
    recordsData.franchise = { LAL: { pts: [{ name: "Laker One", now: 30000 }, { name: "Laker Two", now: 25000 }, { name: "Laker Three", now: 20000 }, { name: "Laker Four", now: 19990 }] } };
    const cr = (o) => rec({ kind: "cup", stat: "reb", label: "rebounds", pTonight: 0.9, ...o });
    recordsData.items = [
      cr({ id: "50", who: "Cup Eighth", need: 1, rank: 8, passing: { name: "Somebody", value: 81, rank: 8 }, text: "Man: 1 rebound from passing Somebody (81) for 8th in NBA Cup history" }),
      cr({ id: "51", who: "Cup Big", now: 170, need: 4, target: 174, rank: 2, passing: { name: "Two Reb", value: 173, rank: 2 }, text: "Man: 4 rebounds from passing Two Reb (173) for 2nd in NBA Cup history" }),
      rec({ id: "52", who: "Fr Dreb", kind: "franchise", stat: "dreb", label: "defensive rebounds", need: 1, rank: 8, pTonight: 0.9, passing: { name: "J. Chones", value: 3000, rank: 8 }, text: "Man: 1 defensive rebound from passing J. Chones (3,000) for 8th in Lakers history" }),
      rec({ id: "53", who: "Fr Scorer", kind: "franchise", stat: "pts", label: "points", now: 19985, need: 6, target: 19991, rank: 4, pTonight: 0.9, passing: { name: "Laker Four", value: 19990, rank: 4 }, text: "Man: 6 points from passing Laker Four (19,990) for 4th in Lakers history" }),
      rec({ id: "53", who: "Fr Scorer", kind: "franchise", stat: "pts", label: "points", now: 19985, need: 16, target: 20001, rank: 3, pTonight: 0.9, passing: { name: "Laker Three", value: 20000, rank: 3 }, text: "Man: 16 points from passing Laker Three (20,000) for 3rd in Lakers history" }),
    ];
    const g9 = { id: "g9", status: "live", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 },
      boxscore: { away: [pl("50", { name: "Cup Eighth", reb: 3 }), pl("51", { name: "Cup Big", reb: 5 }), pl("52", { name: "Fr Dreb", dreb: 4, reb: 4 }), pl("53", { name: "Fr Scorer", pts: 20 })], home: [] } };
    const tr = run({ games: [g9] }); await flush(); tr.ctx.runAlertChecks(); await flush();
    const ks = [...tr.cards.keys()], cb = tr.cards.get("cc-rec-51-reb-cup"), fs3 = tr.cards.get("cc-rec-53-pts-franchise");
    ok(!ks.some((k) => /cc-rec-5[02]-/.test(k)) && cb && /passes Two Reb \(173\) for 2nd in NBA Cup history/.test(cb.text),
      "bridge 0.61: an NBA Cup pass for 8th and a franchise defensive-rebound pass for 8th get no card; 2nd in the Cup does", ks.join(" "));
    ok(cb && /NBA Cup · rebounds/.test(cb.backHtml) && /2\.<\/span> Cup Big · <strong>175/.test(cb.backHtml) && /1\.<\/span> Top Reb/.test(cb.backHtml),
      "bridge 0.61: the pass card's back lists the top of the board with him at tonight's total", cb && cb.backHtml);
    ok(fs3 && fs3.text === "Fr Scorer (LAL) — passes Laker Four and Laker Three (20,000) for 3rd in Lakers history · 20,005 points" && ks.filter((k) => k.startsWith("cc-rec-53-")).length === 1,
      "bridge 0.61: two names passed tonight in one tile", fs3 && fs3.text);
    // 0.63: SGA and Daniels (the user's 11/13 cards). Daniels played earlier tonight (2 steals, final); SGA has 1: no "passes",
    // the countdown is to Daniels' live total, and the back shows it.
    recordsData.cup.boards = { stl: [{ name: "Dyson Daniels", now: 40 }, { name: "Shai Gilgeous-Alexander", now: 40 }, { name: "Josh Hart", now: 32 }] };
    recordsData.cup.tonight = [{ away: "ATL", home: "CHI" }, { away: "OKC", home: "LAC" }];
    recordsData.items = [rec({ id: "70", who: "Shai Gilgeous-Alexander", team: "OKC", kind: "cup", stat: "stl", label: "steals", now: 40, need: 1, target: 41, rank: 1, pTonight: 0.7,
      passing: { name: "Dyson Daniels", value: 40, rank: 1 }, text: "Gilgeous-Alexander: 1 steal from passing Dyson Daniels (40) for the NBA Cup record" })];
    const gA = { id: "gA", status: "final", away: { tricode: "ATL", score: 110 }, home: { tricode: "CHI", score: 100 }, boxscore: { away: [pl("71", { name: "Dyson Daniels", stl: 2 })], home: [] } };
    const gO = { id: "gO", status: "live", away: { tricode: "OKC", score: 50 }, home: { tricode: "LAC", score: 48 }, boxscore: { away: [pl("70", { name: "Shai Gilgeous-Alexander", stl: 1 })], home: [] } };
    const ts = run({ games: [gA, gO] }); await flush(); ts.ctx.runAlertChecks(); await flush();
    const sga = ts.cards.get("cc-rec-70-stl-cup");
    ok(sga && sga.text === "Shai Gilgeous-Alexander (OKC) — chasing Dyson Daniels (42, 2 tonight) for the NBA Cup record" && sga.icon === "📈 PASSING DYSON DANIELS"
      && sga.statLine === "1 STEAL TONIGHT · 41 NBA CUP TOTAL · 42 DYSON DANIELS (1ST)" && JSON.stringify(sga.chase) === '{"stat":"stl","need":2,"name":"Shai Gilgeous-Alexander"}'
      && /1\.<\/span> Dyson Daniels · <strong>42/.test(sga.backHtml) && /2\.<\/span> Shai Gilgeous-Alexander · <strong>41/.test(sga.backHtml),
      "bridge 0.63: a pass is judged on everyone's live totals tonight (a rival's earlier game counts): no false 'passes', the countdown and the back agree", sga && [sga.text, sga.backHtml].join(" | "));
    gO.boxscore.away[0].stl = 3; ts.ctx.runAlertChecks(); await flush();
    ok(/— passes Dyson Daniels \(42\) for the NBA Cup record · 43 steals$/.test(ts.cards.get("cc-rec-70-stl-cup").text), "bridge 0.63: …and the pass when it really happens", ts.cards.get("cc-rec-70-stl-cup").text);
    recordsData.items = keep;
  }
  // v44 (the user, 12/1: "i dont see the alert for klay thompson about to pass ray allen in career threepointers"): Klay at
  // 2,965 threes needed 9 to pass Ray Allen (2,973), a 0.2% chance before tip-off; 6 made by the 3rd quarter put him 3 away.
  {
    const keep2 = recordsData.items, boards0 = recordsData.boards;
    recordsData.boards = { fg3m: [{ name: "Stephen Curry", now: 4291 }, { name: "James Harden", now: 3442 }, { name: "Ray Allen", now: 2973 }, { name: "Klay Thompson", now: 2965 }, { name: "Damian Lillard", now: 2860 }] };
    recordsData.items = [rec({ id: "6475", who: "Klay Thompson", team: "MIA", kind: "pass", stat: "fg3m", label: "3-pointers", now: 2965, need: 9, target: 2974, rank: 3, score: 4.2, pTonight: 0.002,
      passing: { name: "Ray Allen", value: 2973, rank: 3 }, text: "Thompson: 9 3-pointers from passing Ray Allen (2,973) for 3rd all-time" })];
    const gK = { id: "gK", status: "live", away: { tricode: "ATL", score: 58 }, home: { tricode: "MIA", score: 67 }, boxscore: { away: [], home: [pl("6475", { name: "Klay Thompson", tpm: 3 })] } };   // v46: 6 away (threes show within 5)
    // v45: a pass into the all-time top 5 shows from the start of his game; this check is for v44's reach, so the item's place is set past 5 (the board still words it 3rd)
    recordsData.items[0] = { ...recordsData.items[0], rank: 6 };
    const tk = run({ games: [gK] }); await flush(); tk.ctx.runAlertChecks(); await flush();
    const far = tk.cards.get("cc-rec-6475-fg3m-pass");
    gK.boxscore.home[0].tpm = 6; tk.ctx.runAlertChecks(); await flush();
    const near = tk.cards.get("cc-rec-6475-fg3m-pass");
    gK.boxscore.home[0].tpm = 8; tk.ctx.runAlertChecks(); await flush();
    const tie = tk.cards.get("cc-rec-6475-fg3m-pass");
    gK.boxscore.home[0].tpm = 9; tk.ctx.runAlertChecks(); await flush();
    const pass = tk.cards.get("cc-rec-6475-fg3m-pass");
    {
      // v82 (the user, 12/11: "Cup championship should not be treated like a regular season game"): the same nine threes in a game that counts for nothing pass nobody
      const tkU = run({ games: [{ ...gK, id: "gKu", countsForRecords: false }] }); await flush(); tkU.ctx.runAlertChecks(); await flush();
      ok(pass && !tkU.cards.get("cc-rec-6475-fg3m-pass") && ![...tkU.cards.keys()].some((k) => k.startsWith("cc-rec-")),
        "bridge v82: a career list is not passed in a game that counts for nothing (NBA Live's countsForRecords false): no record-chase card, where the same line in a season game passes Ray Allen",
        JSON.stringify([...tkU.cards.keys()]));
    }
    {
      // v87 (the user, 12/16, of Scottie Barnes level with Antonio Davis since his last game: "this says Barnes ties Davis, as in
      // present tense, but he tied him last game, so they are tied now"): level before tip-off and nothing made tonight
      const itemsWas = recordsData.items;
      recordsData.boards = { fg3m: [{ name: "Stephen Curry", now: 4291 }, { name: "James Harden", now: 3442 }, { name: "Ray Allen", now: 2973 }, { name: "Klay Thompson", now: 2973 }, { name: "Damian Lillard", now: 2860 }] };
      recordsData.items = [rec({ id: "6475", who: "Klay Thompson", team: "MIA", kind: "pass", stat: "fg3m", label: "3-pointers", now: 2973, need: 1, target: 2974, rank: 3, score: 4.2, pTonight: 0.9,
        passing: { name: "Ray Allen", value: 2973, rank: 3 }, text: "Thompson: 1 3-pointer from passing Ray Allen (2,973) for 3rd all-time" })];
      const gL = { ...gK, id: "gL", boxscore: { away: [], home: [pl("6475", { name: "Klay Thompson", tpm: 0 })] } };
      const tl = run({ games: [gL] }); await flush(); tl.ctx.runAlertChecks(); await flush(); tl.ctx.runAlertChecks(); await flush();
      const level = tl.cards.get("cc-rec-6475-fg3m-pass");
      gL.boxscore.home[0].tpm = 1; tl.ctx.runAlertChecks(); await flush(); tl.ctx.runAlertChecks(); await flush();
      const went = tl.cards.get("cc-rec-6475-fg3m-pass");
      ok(level && level.text === "Klay Thompson (MIA) — came into tonight level with Ray Allen (2,973) for 3rd all-time" && level.icon === "📈 PASSING RAY ALLEN" && !/TIED|ties /.test(level.icon + level.text)
        && level.statLine === "0 3-POINTERS TONIGHT · 2,973 CAREER · 2,973 RAY ALLEN (3RD)" && went && /— passes Ray Allen \(2,973\) for 3rd all-time · 2,974 3-pointers$/.test(went.text),
        "bridge v87: a player level with the next name since before tonight is not said to tie him tonight (no TIED banner; 'came into tonight level with'); his first one tonight is the pass",
        JSON.stringify([level && [level.icon, level.text, level.statLine], went && went.text]));
      recordsData.items = itemsWas;
      recordsData.boards = { fg3m: [{ name: "Stephen Curry", now: 4291 }, { name: "James Harden", now: 3442 }, { name: "Ray Allen", now: 2973 }, { name: "Klay Thompson", now: 2965 }, { name: "Damian Lillard", now: 2860 }] };
    }
    ok(!far && near && near.text === "Klay Thompson (MIA) — chasing Ray Allen (2,973) for 3rd all-time" && near.icon === "📈 PASSING RAY ALLEN"
      && near.statLine === "6 3-POINTERS TONIGHT · 2,971 CAREER · 2,973 RAY ALLEN (3RD)" && JSON.stringify(near.chase) === '{"stat":"3pm","need":3,"name":"Klay Thompson"}'
      && tie && tie.text === "Klay Thompson (MIA) — ties Ray Allen (2,973) for 3rd all-time · 2,973 3-pointers" && tie.icon === "🤝 TIED" && tie.chase?.need === 1 && !/TO GO/.test(tie.statLine)
      && pass && /— passes Ray Allen \(2,973\) for 3rd all-time · 2,974 3-pointers$/.test(pass.text),
      "bridge v44 (Klay Thompson and Ray Allen, 12/1): a mark he has come within reach of (3 threes) gets its card whatever the pre-game chance (0.2%); 6 away it still waits (v46: threes within 5); tying the next name on the board is its own card, then the pass",
      JSON.stringify([far && far.text, near && [near.icon, near.text], tie && [tie.icon, tie.text], pass && pass.text]));
    recordsData.items = keep2; recordsData.boards = boards0;
  }
  // v98 (the user, 12/20, of Devin Booker's 35 at Memphis, 73rd to 70th in all-time points with no card: "booker clearly moved up
  // the all time scoring list but I can't find an alert … i opened the nba live file recently, well after the suns game ended";
  // his "yes" to one live card a player a game for any pass inside the top 100): tonight's numbers
  {
    const keepI = recordsData.items, keepB = recordsData.boards, keepT = watch.teams.length;
    const board = [...Array.from({ length: 69 }, (_, i) => ({ name: "Above " + i, now: 30000 - i * 100 })), { name: "Chet Walker", now: 18831 }, { name: "Isiah Thomas", now: 18822 }, { name: "Kyrie Irving", now: 18821, live: true }, { name: "Devin Booker", now: 18814, live: true }, { name: "Bob McAdoo", now: 18787 }];
    const bk = (need, name, value, rank) => rec({ id: "950", who: "Devin Booker", team: "PHX", stat: "pts", label: "points", now: 18814, need, target: value + 1, rank, pTonight: 0.9, siteOnly: true, passing: { name, value, rank }, text: `Booker: ${need} points from passing ${name} (${value.toLocaleString()}) for ${rank}${rank % 10 === 1 ? "st" : rank % 10 === 2 ? "nd" : "th"} all-time` });
    const recs = [bk(8, "Kyrie Irving", 18821, 72), bk(9, "Isiah Thomas", 18822, 71), bk(18, "Chet Walker", 18831, 70)];
    const game = (pts, status = "live") => ({ id: "gBK", status, period: 4, clock: status === "final" ? "0:00" : "5:00", away: { tricode: "PHX", score: 105, linescores: [] }, home: { tricode: "MEM", score: 96, linescores: [] }, plays: [], boxscore: { away: [pl("950", { name: "Devin Booker", pts, min: 39 })], home: [] } });
    const open = async (g) => {
      recordsData.items = recs; recordsData.boards = { pts: board };
      watch.teams.push({ team: "PHX", items: [item({ espnId: "950", player: "Devin Booker", kind: "pass", scope: "nba", stat: "pts", label: "points", target: 18822, current: 18814, need: 8, importance: 65, pTonight: 0.95, passing: { player: "Kyrie Irving", rank: 72 } })] });
      const R = run({ games: [g] }); await flush(); R.ctx.runAlertChecks(); await flush(); watch.teams.length = keepT;
      return R; };
    const about = (R) => [...R.cards.entries()].filter(([, c]) => /Booker/.test(c.text)).map(([k, c]) => [k, c.icon, c.text, c.chase || null, !!c.live]);
    const five = about(await open(game(5))), eight = about(await open(game(8))), late = about(await open(game(35, "final")));
    // on one page: 8 points (passes Irving), then a stat change back to 6: the card says it was taken back
    const g2 = game(8), R2 = await open(g2); g2.boxscore.away[0].pts = 6; R2.ctx.runAlertChecks(); await flush(); const back = about(R2);
    recordsData.items = keepI; recordsData.boards = keepB;
    ok(five.length === 0
      && eight.length === 1 && eight[0][0] === "cc-rec-950-pts-pass" && eight[0][1] === "🎉 PASSED" && eight[0][2] === "Devin Booker (PHX) — passes Kyrie Irving (18,821) and ties Isiah Thomas for 71st all-time · 18,822 points" && eight[0][3] === null
      && late.length === 1 && late[0][1] === "🎉 PASSED" && late[0][2] === "Devin Booker (PHX) — passes Kyrie Irving, Isiah Thomas and Chet Walker (18,831) for 70th all-time · 18,849 points" && late[0][4] === false
      && back.length === 1 && back[0][1] === "↩️ TAKEN BACK" && /chasing Kyrie Irving \(18,821\) for 72nd all-time · showed as reached earlier tonight/.test(back[0][2]),
      "bridge v98 (\"booker clearly moved up the all time scoring list but I can't find an alert\"): a pass made tonight to 51st-100th in all-time points is one card, with every name he passes and his place (Booker's 35: Irving, Thomas and Walker for 70th), also on a page opened after the final; level with the next name is said as a tie; no chase card before he passes and none from the notes; a pass a stat change takes back says so",
      JSON.stringify({ five, eight, late, back }));
  }
  // v92 (the user, 12/18, with two cards up for Stephen Curry passing Hakeem Olajuwon, one from the records and one from
  // Golden State's notes: "was I suppose to receive both, and if so, why is hakeem on both? that defeats the purpose"; and
  // of "Ayo Dosunmu (MIN) — nearing 500 3-pointers career", importance 26, held at the top: "the dosunmu alert doesn't
  // need to be locked at the top. treat it as normal")
  {
    const keepI = recordsData.items, keepB = recordsData.boards, keepT = watch.teams.length;
    const board = [{ name: "Russ West", now: 27176 }, { name: "Demar Two", now: 26952 }, { name: "Hakeem One", now: 26946 }, { name: "Steph Man", now: 26940 }];   // a four-name board: his places on it are 3rd and 2nd
    const recs = [rec({ id: "900", who: "Steph Man", team: "GSW", stat: "pts", label: "points", now: 26940, need: 7, target: 26947, rank: 16, pTonight: 0.89, passing: { name: "Hakeem One", value: 26946, rank: 16 }, text: "Man: 7 points from passing Hakeem One (26,946) for 16th all-time" }),
      rec({ id: "900", who: "Steph Man", team: "GSW", stat: "pts", label: "points", now: 26940, need: 13, target: 26953, rank: 15, pTonight: 0.86, passing: { name: "Demar Two", value: 26952, rank: 15 }, text: "Man: 13 points from passing Demar Two (26,952) for 15th all-time" })];
    const notes = (over = {}) => item({ espnId: "900", player: "Steph Man", kind: "pass", scope: "nba", stat: "pts", label: "points", target: 26947, current: 26940, need: 7, importance: 80, pTonight: 0.89, publishable: false, review: ["notes layout not hand-checked"], passing: { player: "Hakeem One", rank: 15, printed: 16 }, ...over });
    const night = async (pts, { boards = true, over = {} } = {}) => {
      recordsData.items = recs; recordsData.boards = boards ? { pts: board } : undefined; watch.teams.push({ team: "GSW", items: [notes(over), item({ espnId: "901", player: "Rung Man", stat: "fg3m", label: "3-pointers", target: 500, current: 496, need: 4, importance: 26, pTonight: 0.05 }), item({ espnId: "902", player: "Big Rung", stat: "reb", label: "rebounds", target: 5000, current: 4996, need: 4, importance: 60, pTonight: 0.4 })] });
      const g = { id: "gV" + pts, status: "live", period: 3, clock: "4:17", away: { tricode: "GS", score: 74, linescores: [] }, home: { tricode: "TOR", score: 77, linescores: [] }, plays: [], boxscore: { away: [pl("900", { name: "Steph Man", pts }), pl("901", { name: "Rung Man", tpm: 2 }), pl("902", { name: "Big Rung", reb: 2 })], home: [] } };
      tonightData.stars["Rung Man"] = 0.5;   // a big name's lesser rung gets its card (v11), as Dosunmu's did
      const R = run({ games: [g] }); await flush(); R.ctx.runAlertChecks(); await flush(); watch.teams.length = keepT; delete tonightData.stars["Rung Man"];
      const about = (re) => [...R.cards.entries()].filter(([, c]) => re.test(c.text)).map(([k, c]) => [k, c.text, c.chase || null]);
      return { steph: about(/Steph Man/), rung: about(/Rung Man/)[0], big: about(/Big Rung/)[0] }; };
    const seven = await night(7), fourteen = await night(14), noBoard = await night(7, { boards: false }), teen = await night(7, { over: { qualifier: "BY A TEEN", label: "points by a teen" } });
    ok(seven.steph.length === 1 && seven.steph[0][0] === "cc-rec-900-pts-pass" && /^Steph Man \(GSW\) — passes Hakeem One \(26,946\) for 3rd all-time · 26,947 points$/.test(seven.steph[0][1])
      && fourteen.steph.length === 1 && /^Steph Man \(GSW\) — passes Hakeem One and Demar Two \(26,952\) for 2nd all-time · 26,954 points$/.test(fourteen.steph[0][1])
      && noBoard.steph.some(([k, t]) => /-watch$/.test(k) && /passes Hakeem One \(#15\) in NBA history \(points\)/.test(t)) && !noBoard.steph.some(([, t]) => /^Steph Man \(GSW\) — passes Hakeem One \(26,946\)/.test(t))
      && teen.steph.some(([k, t]) => /-watch$/.test(k) && /list: by a teen/.test(t)),
      "bridge v92 (two cards for one pass, \"that defeats the purpose\"): a pass on a list the records tell live is one card, the records', with every name he passes tonight and the place from tonight's totals; the notes' card for the same list does not go up. Without the list's board the notes' card stands and holds the records' back, as before; a subset list keeps the notes' card",
      JSON.stringify({ seven: seven.steph, fourteen: fourteen.steph, noBoard: noBoard.steph, teen: teen.steph }));
    ok(seven.rung && /nearing 500 3-pointers career/.test(seven.rung[1]) && seven.rung[2] === null && seven.big && /nearing 5,000 rebounds career/.test(seven.big[1]) && seven.big[2] && seven.big[2].need === 2,
      "bridge v92 (\"the dosunmu alert doesn't need to be locked at the top. treat it as normal\"): a round number of importance under 50 is sent without `chase`, what NBA Live keeps a card on top by; a milestone of 50 or more still carries it",
      JSON.stringify([seven.rung, seven.big]));
    recordsData.items = keepI; recordsData.boards = keepB;
  }
  // v56 (the user, 12/3, of "James Harden — 2 60-point games from passing Damian Lillard (#3)" at 11:45 of the 1st quarter:
  // "way too early… let me know once he's about to pass him, meaning he's one game away and at about 55 points in that game").
  {
    const harden = (need) => item({ espnId: "3992", player: "James Harden", team: "CLE", stat: "g60pt", label: "60-point games", kind: "pass", scope: "nba", target: 6, current: 6 - need, need, importance: 90, pTonight: 0, passing: { player: "Damian Lillard", rank: 3 } });
    const assists = item({ espnId: "3993", player: "Ten Assists", team: "CLE", stat: "g10ast", label: "10-assist games", kind: "round", scope: "career", target: 100, current: 99, need: 1, importance: 60, pTonight: 0.3 });
    const gH = { id: "gH", status: "live", away: { tricode: "CLE", score: 0 }, home: { tricode: "CHI", score: 3 }, boxscore: { away: [pl("3992", { name: "James Harden", min: 1, pts: 0 }), pl("3993", { name: "Ten Assists", ast: 7 })], home: [] } };
    const cardAt = async (need, pts, more = {}) => {
      watch.teams.push({ team: "CLE", items: [harden(need), assists] });
      Object.assign(gH.boxscore.away[0], { pts }); Object.assign(gH.boxscore.away[1], { ast: 7 }, more);
      const t = run({ games: [gH] }); await flush(); t.ctx.runAlertChecks(); await flush();
      watch.teams.pop();
      return [t.cards.get("cc-3992-gH-watch") || null, t.cards.get("cc-3993-gH-watch") || null];
    };
    const [two0] = await cardAt(2, 0), [two58] = await cardAt(2, 58), [one40, ast7] = await cardAt(1, 40), [one54] = await cardAt(1, 54), [one55, ast8] = await cardAt(1, 55, { ast: 8 }), [one60, ast10] = await cardAt(1, 60, { ast: 10 });
    ok(!two0 && !two58 && !one40 && !one54
      && one55 && one55.icon === "👀 ON THE VERGE" && one55.text === "James Harden (CLE) — at 55 points: a 60-point game would pass Damian Lillard (#3) in NBA history" && one55.statLine === "55 POINTS TONIGHT"
      && JSON.stringify(one55.chase) === '{"stat":"pts","need":5,"name":"James Harden"}' && !one60.chase
      && one60 && one60.icon === "🎉 PASSED" && /— passes Damian Lillard \(#3\) in NBA history \(60-point games\)$/.test(one60.text),
      "bridge v56 (Harden's 60-point games, 12/3): a mark counted in games shows only when this game is the one that gets him there and his line is a step from the feat: two games away it never shows, even at 58 points; one game away it waits at 40 and at 54, shows at 55 with how far his line is, and says the pass at 60",
      JSON.stringify([two0 && two0.text, two58 && two58.text, one40 && one40.text, one54 && one54.text, one55 && [one55.icon, one55.text, one55.statLine], one60 && [one60.icon, one60.text]]));
    ok(!ast7 && ast8 && ast8.icon === "👀 ON THE VERGE" && ast8.text === "Ten Assists (CLE) — at 8 assists: a 10-assist game reaches 100 10-assist games career" && ast8.chase?.stat === "ast" && ast8.chase.need === 2 && ast10 && /reaches 100 10-assist games career/.test(ast10.text),
      "bridge v56: the same for any stat and for a round number (his 100th 10-assist game: nothing at 7 assists, a card at 8, the mark at 10)", JSON.stringify([ast7 && ast7.text, ast8 && [ast8.icon, ast8.text], ast10 && ast10.text]));
    // the record boards' count of triple-doubles: one away and 10-10-7 is silent, 10-10-8 is a card; two away never
    const keep3 = recordsData.items, boards3 = recordsData.boards;
    recordsData.boards = { td: [{ name: "Old One", now: 93 }, { name: "Next Up", now: 92 }, { name: "Triple Man", now: 92 }] };
    const tdItem = (need) => rec({ id: "7001", who: "Triple Man", team: "MIA", kind: "pass", stat: "td", label: "triple-doubles", now: 93 - need, need, target: 93, rank: 2, score: 4, pTonight: 0.2, passing: { name: "Next Up", value: 92, rank: 2 }, text: `Triple Man: ${need} triple-doubles from passing Next Up (92) for 2nd all-time` });
    const gT = { id: "gT", status: "live", away: { tricode: "ATL", score: 58 }, home: { tricode: "MIA", score: 67 }, boxscore: { away: [], home: [pl("7001", { name: "Triple Man", pts: 12, reb: 10, ast: 7 })] } };
    const tdAt = async (need, ast) => { recordsData.items = [tdItem(need)]; gT.boxscore.home[0].ast = ast; const t = run({ games: [gT] }); await flush(); t.ctx.runAlertChecks(); await flush(); return t.cards.get("cc-rec-7001-td-pass") || null; };
    const td7 = await tdAt(1, 7), td8 = await tdAt(1, 8), td2 = await tdAt(2, 9);
    ok(!td7 && td8 && !td2, "bridge v56: a triple-double count on a record board waits the same way (one away at 12-10-7: nothing; at 12-10-8: a card; two away at 12-10-9: nothing)", JSON.stringify([td7 && td7.text, td8 && td8.text, td2 && td2.text]));
    recordsData.items = keep3; recordsData.boards = boards3;
    const FL = await import("../src/records/featlive.js");
    ok(/var GAME_STEP = \{ pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 \};/.test(code) && JSON.stringify(FL.FEAT_STEP) === JSON.stringify({ pts: 5, reb: 2, ast: 2, fg3m: 1, stl: 1, blk: 1 }),
      "bridge v56: its step for a count of games is the 👀 ON THE VERGE card's (featlive.js FEAT_STEP)");
  }
  // v45 (the user, 12/1: "for milestones like this one, i should be notified earlier. it's a top-5 all-time mark"): Klay,
  // 9 threes from 3rd all-time, gets his card from the start of his game: off the bench once he checks in, a starter at tip.
  {
    const keep3 = recordsData.items, boards1 = recordsData.boards;
    recordsData.boards = { fg3m: [{ name: "Stephen Curry", now: 4291 }, { name: "James Harden", now: 3442 }, { name: "Ray Allen", now: 2973 }, { name: "Klay Thompson", now: 2965 }, { name: "Damian Lillard", now: 2860 }],
      pts: [{ name: "P1", now: 40000 }, { name: "P2", now: 30000 }, { name: "P3", now: 25000 }, { name: "P4", now: 24000 }, { name: "P5", now: 23000 }, { name: "P6", now: 22000 }, { name: "P7", now: 21000 }, { name: "Chaser", now: 20980 }] };
    const kl = rec({ id: "6475", who: "Klay Thompson", team: "MIA", kind: "pass", stat: "fg3m", label: "3-pointers", now: 2965, need: 9, target: 2974, rank: 3, score: 4.2, pTonight: 0.002,
      passing: { name: "Ray Allen", value: 2973, rank: 3 }, text: "Thompson: 9 3-pointers from passing Ray Allen (2,973) for 3rd all-time" });
    const ch = rec({ id: "90", who: "Chaser", team: "MIA", kind: "pass", stat: "pts", label: "points", now: 20980, need: 21, target: 21001, rank: 7, score: 3, pTonight: 0.3,
      passing: { name: "P7", value: 21000, rank: 7 }, text: "Chaser: 21 points from passing P7 (21,000) for 7th all-time" });
    const lb = rec({ id: "91", who: "LeBron Like", team: "MIA", kind: "pass", stat: "stl", label: "steals", now: 2434, need: 12, target: 2446, rank: 5, score: 4, pTonight: 0.001,
      passing: { name: "Gary Payton", value: 2445, rank: 5 }, text: "James: 12 steals from passing Gary Payton (2,445) for 5th all-time" });
    recordsData.boards.stl = [{ name: "S1", now: 3265 }, { name: "S2", now: 2684 }, { name: "S3", now: 2514 }, { name: "S4", now: 2483 }, { name: "Gary Payton", now: 2445 }, { name: "LeBron Like", now: 2434 }];
    recordsData.items = [kl, ch, lb];
    const gE = { id: "gE", status: "live", away: { tricode: "ATL", score: 2 }, home: { tricode: "MIA", score: 0 },
      boxscore: { away: [], home: [pl("6475", { name: "Klay Thompson", min: 0, tpm: 0, pts: 0, starter: false }), pl("90", { name: "Chaser", min: 3, pts: 0, tpm: 0, starter: true }), pl("91", { name: "LeBron Like", min: 5, stl: 0, starter: true })] } };
    const te = run({ games: [gE] }); await flush(); te.ctx.runAlertChecks(); await flush();
    const before = te.cards.get("cc-rec-6475-fg3m-pass");
    gE.boxscore.home[0].min = 2; te.ctx.runAlertChecks(); await flush();
    const after = te.cards.get("cc-rec-6475-fg3m-pass");
    gE.boxscore.home[0] = { ...gE.boxscore.home[0], min: 0, starter: true }; delete te.ctx.CC_BRIDGE.state.hit;
    const ts2 = run({ games: [{ ...gE, id: "gE2", boxscore: { away: [], home: [pl("6475", { name: "Klay Thompson", min: 0, tpm: 0, pts: 0, starter: true })] } }] }); await flush(); ts2.ctx.runAlertChecks(); await flush();
    const atTip = ts2.cards.get("cc-rec-6475-fg3m-pass");
    ok(!before && after && after.text === "Klay Thompson (MIA) — chasing Ray Allen (2,973) for 3rd all-time" && after.icon === "📈 PASSING RAY ALLEN" && after.chase?.need === 9 && atTip && atTip.icon === "📈 PASSING RAY ALLEN"
      && !te.cards.get("cc-rec-90-pts-pass") && !te.cards.get("cc-rec-91-stl-pass"),
      "bridge v45 (Klay Thompson 9 threes from Ray Allen, 12/1): a pass into the all-time top 5 shows from the start of his game (off the bench once he checks in; a starter at tip), however far; a pass into 7th still waits until it is near (21 points away), and so does a top-5 pass no one game reaches (12 steals)",
      JSON.stringify([before && before.text, after && [after.icon, after.text], atTip && atTip.icon, te.cards.get("cc-rec-90-pts-pass") && te.cards.get("cc-rec-90-pts-pass").text]));
    recordsData.items = keep3; recordsData.boards = boards1;
  }
  // 0.63: one card per player: two milestones reached in the same game read as one.
  {
    const two = [item({ espnId: "80", player: "Two Marks", target: 2500, need: 3, stat: "pts", label: "points" }), item({ espnId: "80", player: "Two Marks", target: 900, need: 2, stat: "ast", label: "assists" })];
    watch.teams[0].items.push(...two);
    const g80 = { id: "g80", status: "live", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 }, boxscore: { away: [pl("80", { name: "Two Marks", pts: 20, ast: 6 })], home: [] } };
    const tm = run({ games: [g80] }); await flush(); tm.ctx.runAlertChecks(); await flush();
    const k80 = [...tm.cards.keys()].filter((k) => k.startsWith("cc-80-"));
    ok(k80.length === 1 && tm.cards.get(k80[0]).text === "Two Marks (LAL) — reaches 2,500 points and 900 assists career" && /MILESTONES/.test(tm.cards.get(k80[0]).icon),
      "bridge 0.63: two milestones for one player in one game make one card", k80.map((k) => tm.cards.get(k).text).join(" | "));
    watch.teams[0].items.splice(-2, 2);
  }
  ok(!has("cc-rec-32-") && !has("cc-rec-1-"), "bridge v3: a long shot not reached, and a milestone the notes already carry: no record card", keys.filter((k) => k.startsWith("cc-rec")).join(" "));
  if (!t.cards.get("cc-list-cup-40-pts-record")) console.log("DEBUG keys", [...t.cards.keys()].filter((k) => k.includes("list")).join(" "), JSON.stringify(t.ctx.CC_BRIDGE.state.listError));
  const made = t.cards.get("cc-list-40-pts-made"), near = t.cards.get("cc-list-41-pts-near"), cupMade = t.cards.get("cc-list-cup-40-pts-made");
  const cupRec = t.cards.get("cc-list-cup-40-pts-record") || {};
  ok(made && made.text === "Big Night (LAL) — 58 points: tied for the 4th-most in a game on the NBA's all-time list" && made.sub === "Command Center"   /* v52 */ && !near
    && cupRec.text === "Big Night (LAL) — 58 points, chasing the NBA Cup single-game record (60, Fox Guy (SAC), 11/15/24, group play); the 2nd-most in any NBA Cup game" && cupRec.icon === "👀 CUP RECORD WATCH"
    && cupRec.statLine === "58 POINTS · 60 CUP RECORD" && cupRec.chase?.stat === "pts" && cupRec.chase.need === 2 && /NBA Cup, every game/.test(cupRec.backHtml || "")
    && !cupMade && !t.cards.get("cc-list-40-pts-record"),
    "bridge v3/0.63, v40: making the all-time single-game list (with his place); no 'nearing the list' card; on a Cup night a game that is on the Cup's list and inside the countdown to its record is ONE card (the user, 11/27, of Trey Murphy III's 6 steals as \"CUP LIST\" and \"1 FROM THE CUP RECORD\": \"these are the same thing\"): the countdown, with his place on the list and the list on its back; the regular season's record countdown is NBA Live's own", [made && made.text, near && near.text, cupRec.text, cupMade && cupMade.text].join(" | "));
  ok(!has("cc-list-40-fg3m-near") && !has("cc-list-1-fg3m"), "bridge 0.63: no card for nearing a single-game list");
  {
    // v24 (0.109.0): each team's single-game team marks, an NBA record first, and what backs the number in the small print.
    const Z = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0 };
    const five = (pre, tot, n = 8) => Array.from({ length: n }, (_, i) => pl(pre + i, { ...Z, ...(i ? {} : tot) }));
    const mk = (s, k, st, v, ok = null, d = "2024-10-22", o = "vs. New York", n = 1) => ({ s, k, st, v, d, o, n, ok });
    teamMarksData = { v: 1, through: "2025-26", league: { "most|stl": { v: 27, holder: "Seattle vs. Toronto, Jan. 15, 1997", many: false }, "fewest|blk": { v: 0, holder: "By many", many: true } }, teams: {
      BOS: { name: "Celtics", scope: null, m: [mk("team", "most", "fg3m", 29, "ESPN's box score"), mk("team", "most", "fg3a", 53, "ESPN's box score"), mk("team", "most", "blk", 13), mk("team", "most", "stl", 20, "the other team's guide"),
        mk("team", "fewest", "tov", 4, "ESPN's box score", "2013-03-05", "at Philadelphia"), mk("team", "fewest", "blk", 0, null, "2020-01-01", "several, last vs. Utah", 6)] },
      MIA: { name: "Heat", scope: "since 1988-89", m: [mk("opp", "most", "fg3a", 50, "ESPN's box score", "2022-01-02", "vs. Dallas")] } } };
    const bos = { tpm: 27, tpa: 51, blk: 13, stl: 28, to: 3, fga: 85, fgm: 40, pts: 110 };
    const gm = (o = {}, tot = bos, n = 8) => [{ id: "tm1", status: "live", period: 4, clock: "5:00", away: { tricode: "BOS", score: 110 }, home: { tricode: "MIA", score: 100 }, boxscore: { away: five("b", tot, n), home: five("m", { fga: 80, blk: 2, to: 12 }) }, ...o }];
    const go = async (games, extra) => { const r = run({ games, extra }); await flush(); r.ctx.runAlertChecks(); await flush(); return Object.fromEntries([...r.cards].filter(([k]) => k.startsWith("cc-tm-"))); };
    const A = await go(gm()), B = await go(gm(), { NBA_TEAM_RECORDS: { stl: { record: 27 } } }), late = await go(gm({ clock: "1:30" })), fin = await go(gm({ status: "final", clock: "0:00" }));
    const few = await go(gm({}, bos, 4)), po = await go(gm(), { isPlayoffSlate: () => true }), fin0 = await go(gm({ status: "final", clock: "0:00" }, { ...bos, blk: 0 }));
    const K = (o) => Object.keys(o).map((k) => k.replace("cc-tm-tm1-", "")).sort().join(" ");
    ok(K(A) === "BOS-most-blk-tied BOS-most-fg3a-near BOS-most-fg3a-opp BOS-most-fg3m-near BOS-most-stl-nba"
      && A["cc-tm-tm1-BOS-most-fg3m-near"].text === "BOS — 27 threes, chasing the Celtics record for a game (29, 10/22/24 vs. New York)" && A["cc-tm-tm1-BOS-most-fg3m-near"].icon === "👀 TEAM RECORD WATCH" && A["cc-tm-tm1-BOS-most-fg3m-near"].sub === "Command Center"
      && A["cc-tm-tm1-BOS-most-blk-tied"].text === "BOS — 13 blocks: ties the Celtics record for the most in a game (13, 10/22/24 vs. New York)" && /guide only: not checked against a box score$/.test(A["cc-tm-tm1-BOS-most-blk-tied"].sub)
      && A["cc-tm-tm1-BOS-most-stl-nba"].text === "BOS — 28 steals: an NBA record, the most by a team in a game (was 27, Seattle vs. Toronto, Jan. 15, 1997); also the Celtics record (was 20, 10/22/24 vs. New York)"
      && A["cc-tm-tm1-BOS-most-fg3a-opp"].text === "BOS — 51 three-point attempts: the most by an opponent against the Heat (was 50, 1/2/22 vs. Dallas)" && A["cc-tm-tm1-BOS-most-fg3a-opp"].sub === "Command Center · since 1988-89",
      "bridge v24 (0.109.0): a team total close to its franchise mark, tying one, passing the NBA record (said first, the franchise mark folded in), and the most by an opponent (shown beside \"2 from its own record\" in the same stat, not hidden by it); the small print names what backs the number or says \"guide only\"",
      JSON.stringify(Object.values(A).map((c) => [c.icon, c.text, c.sub])));
    // v93 (the user's go through NBA Live's note, 12/18, 11:53 PM: "team record cards are yours"): the NBA record is this
    // bridge's card whether or not NBA Live has its own table, and it carries nba: true so NBA Live's stands down
    ok(K(B) === K(A) && B["cc-tm-tm1-BOS-most-stl-nba"].nba === true && A["cc-tm-tm1-BOS-most-stl-nba"].nba === true && B["cc-tm-tm1-BOS-most-stl-nba"].text === A["cc-tm-tm1-BOS-most-stl-nba"].text
      && A["cc-tm-tm1-BOS-most-blk-tied"].nba === undefined && A["cc-tm-tm1-BOS-most-fg3a-opp"].nba === undefined,
      "bridge v93 (v24's rule gone: NBA Live's own card no longer takes the league mark): an NBA record by a team is the bridge's card, with nba: true, with or without NBA Live's own table; a franchise mark alone and an opponent mark carry no nba", JSON.stringify([K(B), B["cc-tm-tm1-BOS-most-stl-nba"]]));
    {
      const lg = { "most|fg3m": { v: 29, holder: "Milwaukee at Miami, Dec. 29, 2020 and 3 more", many: false }, "most|ast": { v: 53, holder: "Milwaukee vs. Detroit, Dec. 26, 1978", many: false }, "most|blk": { v: 23, holder: "Toronto vs. Atlanta, March 23, 2001", many: false }, "most|fga": { v: 153, holder: "Philadelphia vs. LA Lakers, Dec. 8, 1961 (3 OT)", many: false } };
      teamMarksData = { v: 1, through: "2025-26", league: lg, teams: { BOS: { name: "Celtics", scope: null, m: [mk("team", "most", "fg3m", 29, "ESPN's box score"), mk("team", "most", "ast", 45, "ESPN's box score"), mk("team", "most", "blk", 13)] }, MIA: { name: "Heat", scope: null, m: [] } } };
      const w = await go(gm({}, { tpm: 26, tpa: 51, ast: 44, blk: 11, fga: 85, fgm: 40, pts: 110 })), w2 = await go(gm({}, { tpm: 29, tpa: 51, ast: 49, blk: 11, fga: 85, fgm: 40, pts: 110 })), w3 = await go(gm({}, { tpm: 30, tpa: 51, ast: 30, blk: 2, fga: 85, fgm: 40, pts: 110 }));
      const far = await go(gm({}, { tpm: 24, tpa: 51, ast: 30, blk: 2, fga: 85, fgm: 40, pts: 110 }));
      const t3 = w["cc-tm-tm1-BOS-most-fg3m-near"], as = w["cc-tm-tm1-BOS-most-ast-near"], bk = w["cc-tm-tm1-BOS-most-blk-near"], tie = w2["cc-tm-tm1-BOS-most-fg3m-nba"], asB = w2["cc-tm-tm1-BOS-most-ast-broke"], brk = w3["cc-tm-tm1-BOS-most-fg3m-nba"];
      ok(t3 && t3.icon === "👀 NBA RECORD WATCH" && t3.text === "BOS — 26 threes, chasing the NBA record for a game, also the Celtics record (29, 10/22/24 vs. New York)" && t3.nba === true && JSON.stringify(t3.chase) === '{"stat":"3pm","need":3,"team":"BOS"}'
        && /^Command Center/.test(t3.sub) && !/record book|media guide|checked against ESPN/.test(t3.sub)
        && as && as.icon === "👀 TEAM RECORD WATCH" && as.nba === undefined && JSON.stringify(as.chase) === '{"stat":"ast","need":1,"team":"BOS"}' && bk && bk.nba === undefined && JSON.stringify(bk.chase) === '{"stat":"blk","need":2,"team":"BOS"}'
        && tie && tie.icon === "🏆 TIES NBA RECORD" && tie.nba === true && tie.chase === undefined && /ties the NBA record for the most by a team in a game \(29, Milwaukee at Miami, Dec\. 29, 2020 and 3 more\); also the Celtics record \(ties 29/.test(tie.text)
        && asB && asB.icon === "🏛️ TEAM RECORD" && asB.nba === true && JSON.stringify(asB.chase) === '{"stat":"ast","need":4,"team":"BOS"}' && /the most in a game in Celtics history \(was 45, 10\/22\/24 vs\. New York\); the NBA record is 53 \(Milwaukee vs\. Detroit, Dec\. 26, 1978\)$/.test(asB.text)
        && brk && brk.icon === "🏆 NBA RECORD" && brk.nba === true && !Object.keys(far).some((k) => /fg3m/.test(k)) && Object.values({ ...w, ...w2, ...w3 }).every((c) => !/\d+ (?:to go|away|from)\b/.test(c.text)),
        "bridge v93 (the user's go through NBA Live's note of 12/18: \"team record cards are yours\"; his 9:51 PM \"i also had to scroll along way down to see the celtics could break a single game record\"): a team inside the NBA record's window gets one watch card that says both marks when they are the same number, with nba: true and chase { stat, need, team }; a franchise mark alone has the chase and no nba; a tie or a break of the NBA record is the bridge's card with nba: true; past its own mark and inside the NBA window the one card names the NBA record; no countdown in a card's words",
        JSON.stringify([t3, as, bk, tie, asB, brk, Object.keys(far)]));
      // v94 (NBA Live's note of 12/19, pasted by the user: "keep your card at the final as an ended card"): the watch stays at the final
      const f28 = await go(gm({ status: "final", clock: "0:00" }, { tpm: 28, tpa: 51, ast: 49, blk: 11, fga: 85, fgm: 40, pts: 110 })), f24 = await go(gm({ status: "final", clock: "0:00" }, { tpm: 24, tpa: 51, ast: 44, blk: 11, fga: 85, fgm: 40, pts: 110 }));
      const e3 = f28["cc-tm-tm1-BOS-most-fg3m-near"], eA = f28["cc-tm-tm1-BOS-most-ast-broke"];
      ok(e3 && e3.text === "BOS — 28 threes at the final; the NBA record for a game, also the Celtics record, is 29 (10/22/24 vs. New York)" && e3.icon === "👀 NBA RECORD WATCH" && e3.nba === true && e3.chase === undefined && e3.live === false
        && eA && eA.nba === true && eA.chase === undefined && /; the NBA record is 53 \(Milwaukee vs\. Detroit, Dec\. 26, 1978\)$/.test(eA.text)
        && !Object.keys(f24).some((k) => /-near$/.test(k)),
        "bridge v94 (NBA Live's note of 12/19, pasted by the user: \"keep your card at the final as an ended card\"; its replay of UTAH @ BOS showed NBA Live's own watch taking the place of the bridge's at the final): a team that finishes inside the NBA record's window keeps its card at the final, in the final's words, with nba: true and no chase; a franchise record card inside the window keeps its nba too; a watch on the franchise mark alone still comes down",
        JSON.stringify([e3, eA, Object.keys(f24)]));
      // v95 (the user, 12/18, after a refresh: "I don't know if the events are appearing in chronological order based on real time";
      // NBA Live's notes: "send wt and t on every card, with the same values on every re-send"): a card's time is that of its
      // present words, kept in the browser, so a refresh sends it again with the time it had
      {
        const mem = {}, store = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
        const at = async (now, games) => { const r = run({ games, extra: { localStorage: store }, clock: { now } }); await flush(); r.ctx.runAlertChecks(); await flush(); return r.cards.get("cc-tm-tm1-BOS-most-fg3m-near"); };
        const box26 = { tpm: 26, tpa: 51, ast: 30, blk: 2, fga: 85, fgm: 40, pts: 110 }, T0 = Date.UTC(2026, 11, 19, 1, 0, 0);
        const first = await at(T0, gm({ clock: "5:00" }, box26)), refresh = await at(T0 + 9 * 60e3, gm({ clock: "2:00" }, box26)), moved = await at(T0 + 10 * 60e3, gm({ clock: "1:30" }, { ...box26, tpm: 27 }));
        const again = await at(T0 + 11 * 60e3, gm({ status: "final", clock: "0:00" }, { ...box26, tpm: 27 }));
        const src = fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8");
        ok(first && first.t === 3 * 720 + 420 && first.wt === T0 && refresh.t === first.t && refresh.wt === first.wt && refresh.text === first.text
          && moved.wt === T0 + 10 * 60e3 && moved.t === 3 * 720 + 630 && /27 threes/.test(moved.text) && again.wt === T0 + 11 * 60e3 && again.t === 4 * 720 && again.stage === undefined
          && Object.keys(JSON.parse(mem["cc-bridge-stamps"])).includes("cc-tm-tm1-BOS-most-fg3m-near")
          && /stage: \(per > 4 \? "ot" \+ per \+ " " : ""\) \+ \(us > them \? "leads " : "trails "\) \+ \(left > 120 \? 0 : left > 60 \? 1 : left > 30 \? 2 : 3\)/.test(src) && /"stage" in card \? "stage " \+ card\.stage : String\(card\.icon \|\| ""\) \+ "\|" \+ String\(card\.text/.test(src),
          "bridge v95 (the user, 12/18: \"I don't know if the events are appearing in chronological order based on real time\"; of the streak card: \"it means more as time dwindles down closer to the point where the streak is about to end\"; NBA Live's notes: \"send wt and t on every card, with the same values on every re-send\"): a card with no time of its own gets the moment its words were first seen (the wall clock and the game's seconds); after a refresh, minutes later, the same words go out with the same time; new words get a new time; the final's words get the final's; the streak-on-the-line card is timed by its stage (2:00, 1:00, 0:30, overtime, a change of lead), not by every tick",
          JSON.stringify([first && [first.t, first.wt - T0], refresh && [refresh.t, refresh.wt - T0], moved && [moved.t, moved.wt - T0, moved.text], again && [again.t, again.wt - T0]]));
      }
      teamMarksData = null;
    }
    ok(!K(A).includes("fewest") && late["cc-tm-tm1-BOS-fewest-tov-watch"]?.text === "BOS — 3 turnovers with 1:30 left: the Celtics record for the fewest in a game is 4 (3/5/13 at Philadelphia)"
      && fin["cc-tm-tm1-BOS-fewest-tov-broke"]?.text === "BOS — 3 turnovers: the fewest in a game in Celtics history (was 4, 3/5/13 at Philadelphia)" && !K(fin).includes("-near") && !K(fin).includes("-watch")
      && !K(fin0).includes("fewest-blk") && K(few) === "" && K(po) === "",
      "bridge v24: a \"fewest\" is a watch only in the last two minutes and a record only at the final; a final drops the close-to-a-record card; no card for a tie at zero, for a box score with fewer than five players, or in the playoffs",
      [K(A), K(late), K(fin), K(fin0), K(few), K(po)].join(" | "));
    teamMarksData = null;
  }
  {
    // v25 (0.119.0): odd lines. A line that can only grow fires at once; one a single play can undo fires in the final
    // five minutes as it stands, is greyed if undone, and stays at the final. One card a player.
    const Z = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0, min: 30, starter: false };
    const P = (id, name, o, starter = false) => ({ ...Z, id, name, starter, ...o });
    const filler = (pre) => [0, 1, 2, 3, 4].map((i) => P(pre + i, "Filler " + pre + i, { pts: 10, fgm: 4, fga: 9, ftm: 2, fta: 2, reb: 4, ast: 2 }, true));
    oddRulesText = fs.readFileSync(path.join(root, "docs", "lib", "situations", "oddlines.js"), "utf8");
    oddData = { v: 1, from: "1993-94", t: { "greb.15": [346, 16, "Jahmai Mashack", "2026-04-10", [["Jahmai Mashack", "2026-04-10", "16 rebounds by a guard"], ["Dyson Daniels", "2026-01-03", "15 rebounds by a guard"]]], "noft.30": [311, 22.8, "Buddy Hield", "2026-04-12"], "ofg.8": [752, 26.6, "A", "2026-03-28"], "ofg.10": [138, 4.8, "Sam Hauser", "2025-12-11"],
      "min0.30": [692, 17.8, "Rayan Rupert", "2026-03-23"], "blk0reb.4": [37, 1.2, "OG Anunoby", "2026-02-19"], "blk0reb.5": [5, 0.2, "Brook Lopez", "2023-04-04"], "bench.35": [142, 6.8, "B", "2026-03-27"], "erupt.25": [543, 32.4, "C", "2026-04-10"], "erupt.3x": [1255, 67, "D", "2026-04-12"] }, avg: {}, pos: { g1: "G" } };
    const away = () => [...filler("a"), P("g1", "Guard One", { pts: 8, fgm: 3, fga: 8, reb: 16, dreb: 14, oreb: 2 }), P("s1", "No Trips", { pts: 31, fgm: 13, fga: 22, tpm: 5, tpa: 9, reb: 4, ast: 3 }),
      P("z1", "Cold One", { fga: 10, tpa: 4, reb: 3 }), P("b1", "Swat Man", { pts: 6, fgm: 3, fga: 5, blk: 5 }), P("x1", "Sixth Man", { pts: 36, fgm: 13, fga: 20, ftm: 8, fta: 9, tpm: 2, tpa: 5, reb: 4, ast: 4 })];
    const gm = (o = {}) => [{ id: "od1", status: "live", period: 4, clock: "6:00", away: { tricode: "AAA", score: 100 }, home: { tricode: "BBB", score: 96 }, boxscore: { away: away(), home: filler("h") }, ...o }];
    const odd = (r) => Object.fromEntries([...r.cards].filter(([k]) => k.startsWith("cc-odd-")).map(([k, c]) => [k.replace("cc-odd-od1-", ""), c]));
    const go = async (games, extra, seed) => { const r = run({ games, extra }); await flush(); if (seed) seed(r); r.ctx.runAlertChecks(); await flush(); return r; };
    const early = odd(await go(gm())), rLate = await go(gm({ clock: "4:30" })), late = odd(rLate), fin = odd(await go(gm({ status: "final", clock: "0:00" }))), ot = odd(await go(gm({ period: 5, clock: "4:55" })));
    ok(Object.keys(early).sort().join(" ") === "g1 x1" && early.g1.icon === "🧩 ODD LINE" && early.g1.text === "Guard One (AAA) — 16 rebounds by a guard"
      && early.g1.sub === "Command Center · About 16 a season"
      && /🧩 A guard with 15\+ rebounds/.test(early.g1.backHtml) && /<strong>346<\/strong> since 1993-94 · about 16 a season lately/.test(early.g1.backHtml)
      && /4\/10\/26<\/span> Jahmai Mashack</.test(early.g1.backHtml) && /1\/3\/26<\/span> Dyson Daniels · 15 rebounds by a guard/.test(early.g1.backHtml) && !/not on file/.test(early.g1.backHtml)
      && /1\/1\/|<strong>142<\/strong>/.test(early.x1.backHtml)
      && early.x1.text === "Sixth Man (AAA) — 36 points off the bench",
      "bridge v25 (0.119.0; the user: \"The others seem fine to me\"): a line that can only grow (a guard's 16 rebounds, 36 off the bench) is carded the moment it is true, with how often it happens; a line one play can undo waits",
      JSON.stringify(Object.entries(early).map(([k, c]) => [k, c.icon, c.text, c.sub])));
    ok(Object.keys(late).sort().join(" ") === "b1 g1 s1 x1 z1" && late.s1.icon === "🧩 ODD LINE · AS IT STANDS" && late.s1.text === "No Trips (AAA) — 31 points without a free throw attempt, 4:30 left in the 4th"
      && late.s1.sub === "Command Center · About 23 a season · stands only if the game ends here" && late.s1.live === true
      && late.b1.text === "Swat Man (AAA) — 5 blocks without a rebound, 4:30 left in the 4th" && late.b1.sub === "Command Center · The 6th since 1993-94 · stands only if the game ends here"
      && /4\/4\/23<\/span> Brook Lopez/.test(late.b1.backHtml)
      && late.z1.text === "Cold One (AAA) — 0-for-10 from the field, 4:30 left in the 4th"
      && late.z1.sub === "Command Center · About 4.8 a season · Also: 30 minutes without a point (0-for-10) · stands only if the game ends here"
      && ot.s1?.text === "No Trips (AAA) — 31 points without a free throw attempt, 4:55 left in overtime",
      "bridge v25 (the user: \"the depending on zero is a good one to flag in the final five minutes\"): 31 points with no free throw attempt, 5 blocks and no rebound and 0-for-10 are carded \"as it stands\" inside the last five minutes of the 4th and any time in overtime, one card a player with his rarest line leading",
      JSON.stringify(Object.entries(late).map(([k, c]) => [k, c.icon, c.text, c.sub])));
    ok(fin.s1?.icon === "🧩 ODD LINE" && fin.s1.text === "No Trips (AAA) — 31 points without a free throw attempt" && !/stands only/.test(fin.s1.sub) && fin.s1.live === false && Object.keys(fin).length === 5,
      "bridge v25: at the final the same cards drop \"as it stands\" and stay", JSON.stringify(fin.s1 || Object.keys(fin)));
    // undone: he goes to the line with two minutes left
    const s1 = rLate.ctx.GAMES[0].boxscore.away.find((p) => p.id === "s1");
    rLate.ctx.GAMES[0].clock = "2:00"; s1.fta = 2; s1.ftm = 1; s1.pts = 32;
    rLate.ctx.runAlertChecks(); await flush();
    const undone = odd(rLate).s1;
    ok(undone?.ended === true && undone.text === "No Trips (AAA) — no longer an odd line: 32 pts, 13-22 FG, 1-2 FT, 4 reb, 3 ast" && odd(rLate).g1.ended !== true,
      "bridge v25: a card whose line is undone (a free throw with two minutes left) is greyed with the line as it now is, not removed; the others stay", JSON.stringify(undone));
    // v53 (the user, 12/3: "yes wait"): the zero-minute line is true of anyone who has just checked in, so it waits for the final
    oddData.t["zeromin.1"] = [232, 14.2, "Mikal Bridges", "2026-04-12"];
    const withIn = (o) => gm({ boxscore: { away: [...away(), P("m0", "Just In", { min: 0, reb: 1 })], home: filler("h") }, ...o });
    const zLate = odd(await go(withIn({ clock: "2:00" }))), zOt = odd(await go(withIn({ period: 5, clock: "1:00" }))), zFin = odd(await go(withIn({ status: "final", clock: "0:00" })));
    const MZ = await import("../src/situations/oddlines.js");
    ok(!zLate.m0 && !zOt.m0 && zLate.s1 && zFin.m0?.icon === "🧩 ODD LINE" && zFin.m0.text === "Just In (AAA) — in the box score without a minute played: 1 rebound" && !/stands only/.test(zFin.m0.sub)
      && MZ.liveKind("zeromin") === "final" && MZ.LATE.includes("zeromin") && MZ.FINAL.every((id) => MZ.LATE.includes(id)) && MZ.liveKind("noft") === "late" && MZ.liveKind("greb") === "grow",
      "bridge v53 (0.222.0; the user: \"how odd are these lines really?\", \"yes wait\"): \"in the box score without a minute played\" is no card with two minutes left or in overtime (a player who has just checked in) and is one at the final; the other one-play-can-undo lines still show as it stands",
      JSON.stringify([zLate.m0?.text, zOt.m0?.text, zFin.m0 && [zFin.m0.icon, zFin.m0.text, zFin.m0.sub]]));
    // NBA Live's own card for the same streak, the playoffs, a game that counts toward no book, and no rules
    const own = odd(await go(gm({ clock: "4:30" }), {}, (r) => r.cards.set("sr-0fg-od1-z1", { icon: "0-FOR", text: "NBA Live's own" })));
    const po = odd(await go(gm({ clock: "4:30" }), { isPlayoffSlate: () => true })), cup = odd(await go(gm({ clock: "4:30", countsForRecords: false })));
    // v28: the rules are built into the bridge; "can't be read" is now the bridge holding no rules (a broken build of it).
    const noRules = odd(await go(gm({ clock: "4:30" }), undefined, (r) => { r.ctx.CC_BRIDGE.state.oddRules = null; }));
    ok(own.z1?.text === "Cold One (AAA) — 30 minutes without a point (0-for-10), 4:30 left in the 4th" && !/Also/.test(own.z1.sub) && own.s1 && Object.keys(po).length === 0 && Object.keys(cup).length === 0 && Object.keys(noRules).length === 0,
      "bridge v25: where NBA Live has its own card for the same no-make streak that line stands aside and his next one leads; none in the playoffs or a game that counts toward no book; none if the rules cannot be read", JSON.stringify([own.z1, Object.keys(po), Object.keys(cup), Object.keys(noRules)]));
    {
      // bridge v26 (the user's go, 11/19): the card's last words, per kind of line
      const tovGame = (o = {}) => { const g = gm(o); g[0].boxscore.away.push(P("t1", "Loose Hands", { pts: 12, fgm: 5, fga: 11, ftm: 2, fta: 2, reb: 3, ast: 6, to: 10 })); return g; };
      oddData.t["tov.8"] = [1341, 40, "E", "2026-04-10"]; oddData.t["tov.10"] = [121, 3.2, "Jahmai Mashack", "2026-04-10"];
      const tv = odd(await go(tovGame()));
      const oldRules = odd(await go(tovGame(), undefined, (r) => { const st = r.ctx.CC_BRIDGE.state; st.oddRules = Object.assign({}, st.oddRules, { TOV_PF: [] }); }));
      const RM = await import("../src/situations/oddlines.js"), bsrc = fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8");
      delete oddData.t["tov.8"]; delete oddData.t["tov.10"];
      // v32: what the count rests on moved to the card's back (its last line).
      const lastLine = (c) => (/<div class="alert-back-play" style="opacity:\.75">([^<]*)<\/div>$/.exec(c?.backHtml || "") || [])[1];
      ok(tv.t1?.text === "Loose Hands (AAA) — 10 turnovers" && !/not on file/.test(tv.t1.backHtml + tv.g1.backHtml + oldRules.g1.backHtml + tv.t1.sub) && !lastLine(tv.t1)
        && /<strong>121<\/strong> since 1993-94/.test(tv.t1.backHtml) && (bsrc.match(/of games not on file/g) || []).length <= 3 && +(/var VERSION = (\d+);/.exec(bsrc) || [])[1] >= 35,
        "bridge v35 (the user's go, 11/24; was v26): an odd-line card no longer ends with what share of games its count is short of, for any kind of line (every game since 1993-94 is on file)",
        JSON.stringify([tv.t1?.backHtml, lastLine(tv.t1)]));
    }
    oddData.avg = { x1: [8, 3, 2, 14] };
    const big = odd(await go(gm())).x1;
    ok(big && big.text === "Sixth Man (AAA) — 36 points off the bench" && !/averages/.test(big.text + big.sub),
      "bridge v25: a number far above his own average (36 for an 8-point scorer) is left to NBA Live's own high cards; the odd line (off the bench) is still said", JSON.stringify(big));
    oddData = null; oddRulesText = null;
    // the module's side: every template is in exactly one list, and nothing that only grows can undo a GROW line
    const M = await import("../src/situations/oddlines.js");
    const ids = M.TEMPLATES.map((t) => t.id), both = M.GROW.filter((x) => M.LATE.includes(x));
    let seedN = 7; const rnd = (n) => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return seedN % n; };
    const EV = [(l) => { l.fga++; l.fgm++; l.pts += 2; }, (l) => { l.fga++; l.fgm++; l.fg3a++; l.fg3m++; l.pts += 3; }, (l) => { l.fga++; }, (l) => { l.fga++; l.fg3a++; }, (l) => { l.fta++; l.ftm++; l.pts++; }, (l) => { l.fta++; },
      (l) => { l.reb++; l.oreb++; }, (l) => { l.reb++; l.dreb++; }, (l) => { l.ast++; }, (l) => { l.stl++; }, (l) => { l.blk++; }, (l) => { l.tov++; }, (l) => { l.pf++; }, (l) => { l.min++; }];
    let broke = null, seenGrow = new Set();
    for (let i = 0; i < 4000 && !broke; i++) {
      const l = { starter: rnd(2), min: 0, pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 }, x = { pos: ["G", "F", "C"][rnd(3)], avg: rnd(3) ? { pts: 2 + rnd(28), reb: 1 + rnd(8), ast: 1 + rnd(6) } : null };
      const fav = [rnd(EV.length), rnd(EV.length), rnd(EV.length)];   // each simulated player leans on a few kinds of play, so the high lines are reached
      let was = new Set();
      for (let k = 0; k < 160 && l.pf < 6; k++) {
        EV[rnd(3) ? fav[rnd(3)] : rnd(EV.length)](l);
        const now = new Set(M.matchLine(l, x).map((h) => h.key).filter((key) => M.liveKind(key.split(".")[0]) === "grow"));
        for (const key of was) if (!now.has(key)) broke = key + " " + JSON.stringify(l);
        for (const key of now) seenGrow.add(key.split(".")[0]);
        was = now;
      }
    }
    ok(ids.every((id) => M.GROW.includes(id) !== M.LATE.includes(id)) && !both.length && M.GROW.length + M.LATE.length === ids.length && !broke && M.LATE_SECS === 300 && seenGrow.size >= 11,
      "0.119.0: every odd-line template is either \"can only grow\" or \"one play can undo\", and in 4,000 simulated games no basket, miss, rebound, assist, steal, block, turnover, foul or minute ever undid a can-only-grow line", String(broke || both) + " reached: " + [...seenGrow].join(","));
    const lh = M.liveHits({ ...Object.fromEntries(Object.keys(Z).map((k) => [k, 0])), min: 30, starter: 1, fg3m: 0, fg3a: 4, fga: 11, tov: 0 }, { pos: null, avg: null }, { "ofg.8": [752, 26.6, "A", "2026-03-28"], "ofg.10": [138, 4.8, "Sam Hauser", "2025-12-11"], "min0.30": [692, 17.8, "R", "2026-03-23"] });
    const srcM = fs.readFileSync(path.join(root, "src", "situations", "oddlines.js"), "utf8");
    ok(lh.length === 2 && lh[0].key === "ofg.10" && lh[1].id === "min0" && lh[0].live === "late" && lh[0].grade === "few" && lh[0].before === 138 && lh[0].say === "0-for-11 from the field"
      && srcM === fs.readFileSync(path.join(root, "docs", "lib", "situations", "oddlines.js"), "utf8") && !/^\s*import\b|from "/m.test(srcM) && JSON.parse(fs.readFileSync(path.join(root, "docs", "bridge", "version.json"), "utf8")).version >= 26,
      "0.119.0: a live line gets one hit a template (the rarest level it passes), rarest first; the bridge's copy of the rules is the site's module and has no imports; version.json says 26 (25 when this was built)", JSON.stringify(lh.map((h) => h.key)));
    const sit = fs.readFileSync(path.join(root, "scripts", "situations.js"), "utf8");
    ok(/const before = rows\.filter\(\(g\) => !g\.cupFinal && g\.d < today\)/.test(sit) && /oddlive\.json/.test(sit) && /"oddlines\.js"(, "[a-z]+\.js")*\]\) fs\.copyFileSync/.test(sit),
      "0.119.0: the live file counts only games before today (a game finished this afternoon does not count itself tonight), and the build publishes the rules beside it");
  }
  const fgTie = t.cards.get("cc-fg-40-pts-tied"), fgNear = t.cards.get("cc-fg-41-pts-near");
  ok(fgTie && fgTie.text === "Big Night (LAL) — 58 points: ties the Lakers record (58, Old Laker vs. Boston 1/1/60)" && fgNear && /52 points, chasing the Lakers record \(58, Old Laker/.test(fgNear.text) && fgNear.icon === "👀 TEAM RECORD WATCH" && fgNear.statLine === "52 POINTS · 58 TEAM RECORD" && fgNear.chase?.need === 6 && !fgTie.chase && !has("cc-fg-40-fg3m") && fgTie.sub === "Command Center · through 2025-26",
    "bridge v4: a franchise single-game record tied, one nearing it (52 of 58, window 8); 9 threes isn't near 12 (window 2)", [fgTie && fgTie.text, fgNear && fgNear.text].join(" | "));
  const t5 = run({ games: [{ ...games[1], status: "final" }] }); await flush(); t5.ctx.runAlertChecks(); await flush();
  ok(![...t5.cards.keys()].some((k) => k.startsWith("cc-list-")), "bridge v3: a final game with nobody on a list gets no list card");
  // v5: this season's Game Flow facts (flowstats.json).
  const q = (pts, name, gameId = "old") => ({ pts, id: "x" + pts + name, name, team: "NYK", opp: "CHI", q: 1, gameId, date: "2026-11-04" });
  flowData = { games: 174, leadMin: 15,
    quarters: [q(22, "Jalen Brunson"), q(21, "Franz Wagner"), q(20, "A"), q(18, "B"), q(18, "C"), q(17, "D"), q(17, "E"), q(16, "F"), q(16, "G"), q(16, "H"), q(16, "I"), q(30, "Tonight Itself", "g5")],
    halves: [q(33, "Luka Doncic"), q(30, "Anthony Davis")], teamQuarters: [{ pts: 48, team: "CLE", opp: "MIL", q: 2, gameId: "o", date: "2026-10-31" }, { pts: 47, team: "UTA", opp: "LAL", q: 1, gameId: "o2", date: "2026-10-25" }],
    rotation: { "50": { name: "Sits Long", team: "GSW", gp: 10, starts: 10, open3: 10, back: 690, n: { back: 9 } }, "51": { name: "Back Soon", team: "GSW", gp: 10, starts: 10, open3: 2, back: 1100, n: { back: 8 } },
      "53": { name: "Half Out", team: "GSW", gp: 10, starts: 10, open3: 10, back: 720, n: { back: 9 } },
      "52": { name: "Foul Guy", team: "GSW", gp: 13, starts: 13, open3: 2, back: 2000, n: { back: 1 } }, "55": { name: "Sixth Man", team: "GSW", gp: 10, starts: 0, in1: 300, mpg: 22, n: { in1: 9 } }, "58": { name: "Deep Bench", team: "GSW", gp: 10, starts: 0, in1: 300, mpg: 12, n: { in1: 9 } },
      "59": { name: "Ruled Out", team: "GSW", gp: 10, starts: 0, in1: 300, mpg: 24, n: { in1: 9 } },
      "56": { name: "Rare Sub", team: "GSW", gp: 10, starts: 0, in1: 300, n: { in1: 3 } }, "57": { name: "Four Late", team: "GSW", gp: 10, starts: 10, open3: 10, back: 720, n: { back: 9 } } },
    fouls: { "52": { name: "Foul Guy", team: "GSW", gp: 13, trouble: 9, out: 1, troubleIn: ["a", "b", "c", "d", "e", "f", "g", "h", "g5"], outIn: ["a"] } },
    leads: { GSW: { gp: 12, blown: [{ lead: 22, opp: "MIL", date: "2026-11-03", score: "108-112", gameId: "o3" }, { lead: 16, opp: "TOR", date: "2026-11-07", score: "99-101", gameId: "o4" }], comebacks: [] },
      HOU: { gp: 12, blown: [], comebacks: [{ down: 17, opp: "BOS", date: "2026-11-01", score: "110-104", gameId: "o5" }] }, BOS: { gp: 12, blown: [{ lead: 15, opp: "X", date: "2026-11-01", score: "1-2", gameId: "o6" }], comebacks: [] } } };
  const qp = (id, o) => pl(id, { name: "P" + id, ...o });
  const g5 = { id: "g5", status: "live", period: 2, clock: "8:00", away: { tricode: "GS", score: 60, linescores: [45, 15] }, home: { tricode: "HOU", score: 40, linescores: [22, 18] },
    plays: [{ badge: "rebound", qtr: "Q2", clock: "9:15" }, { badge: "sub", playerOutId: "50", qtr: "Q1", clock: "4:24" }],   // v80: a play list reaches the clock
    boxscore: { away: [qp("40", { pts: 20, qtrPts: [19, 1] }), qp("41", { pts: 12, qtrPts: [3, 9] }), qp("50", { name: "Sits Long", min: 8 }), qp("51", { name: "Back Soon", min: 8 }),
      qp("52", { name: "Foul Guy", pf: 3, pts: 4, min: 9 }), qp("54", { name: "Bench Foul", starter: false, min: 4, pf: 3 }), qp("55", { name: "Sixth Man", starter: false, min: 0, pts: 0 }), qp("56", { name: "Rare Sub", starter: false, min: 0, pts: 0 }), qp("57", { name: "Four Late", min: 8 }), qp("58", { name: "Deep Bench", starter: false, min: 0, pts: 0 }), qp("59", { name: "Ruled Out", starter: false, min: 0, pts: 0 })], home: [qp("60", { pts: 30, qtrPts: [15, 15] })] } };
  const court = { away: new Set(["40", "41", "52"]), home: new Set(["60"]) };
  injData = { date: "2026-11-09", players: [{ team: "GSW", name: "Ruled Out", status: "Out", reason: "Injury/Illness - Left Ankle Sprain" }, { team: "GSW", name: "Sixth Man", status: "Questionable", reason: "x" }] };
  const t6 = run({ games: [g5], extra: { computeOnCourt: () => court } }); await flush(); t6.ctx.runAlertChecks(); await flush();
  injData = null;
  const c6 = (k) => t6.cards.get(k), k6 = [...t6.cards.keys()];
  {
    const t6c = run({ games: [{ ...g5 }], extra: { computeOnCourt: () => court } }); await flush(); t6c.ctx.runAlertChecks(); await flush();
    const t6u = run({ games: [{ ...g5, countsForRecords: false }], extra: { computeOnCourt: () => court } }); await flush(); t6u.ctx.runAlertChecks(); await flush();
    const kc = [...t6c.cards.keys()], ku = [...t6u.cards.keys()], own = (ks) => ks.filter((k) => /^cc-(ft|fo|in|ret|iron|ironh|iron5)-/.test(k)).sort().join();
    ok(kc.some((k) => /^cc-(sq|sh|tq)-/.test(k)) && !ku.some((k) => /^cc-(sq|sh|tq|sit|lead|blown)-/.test(k)) && own(ku) && own(ku) === own(kc) && ![...t6u.cards.values()].some((c) => /this season/.test(c.text) && /^(🚫|🦾|📅|🧮)/.test(c.icon)),
      "bridge v82: in a game that counts for nothing the flow cards say nothing that sets tonight beside the season (no season-best quarter or half, no lead or ALMOST NEVER card, no \"this season\" on a foul-out or a full half), and the cards about the game itself (foul trouble, rotation, hasn't sat) are the same ones",
      JSON.stringify({ counted: kc.filter((k) => /^cc-(sq|sh|tq|sit|lead|blown|ft|fo|in|ret|iron)/.test(k)), uncounted: ku }));
  }
  ok(c6("cc-sq-40-1") && c6("cc-sq-40-1").text === "P40 (GSW) — 19 points in the 1st quarter: the 4th-most in a quarter this season" && !c6("cc-sq-41-2") && !k6.some((k) => k.startsWith("cc-sq-60")),
    "bridge v5: a quarter among the season's 10 best gets a card (tonight's own game left out of the list); 9 and 16-of-a-crowded-list don't", k6.filter((k) => /cc-s[qh]/.test(k)).map((k) => c6(k).text).join(" | "));
  ok(c6("cc-sh-60-1") && /30 points in the 1st half so far: tied for the 2nd-most in a half this season$/.test(c6("cc-sh-60-1").text) && c6("cc-sh-60-1").sub === "Command Center" && /Luka Doncic/.test(c6("cc-sh-60-1").backHtml || ""),   // v51: the place on the front, the list on the back
    "bridge v5: a half among the season's best ('so far' until it ends)", c6("cc-sh-60-1") && c6("cc-sh-60-1").text);
  ok(c6("cc-tq-g5-GSW-1") && /45 points in the 1st quarter vs HOU: the 3rd-most by a team in a quarter this season/.test(c6("cc-tq-g5-GSW-1").text), "bridge v5: a team quarter among the season's 5 best", c6("cc-tq-g5-GSW-1") && c6("cc-tq-g5-GSW-1").text);
  {
    // v88 (the user, 12/16, of two season-best cards from the first half: "these are still locked at top and the third quarter is
    // almost over"): the 1st quarter is over in this game (period 2), so its cards are settled
    const clock = { now: Date.parse("2026-11-09T20:00:00Z") }, calls = [], gS = JSON.parse(JSON.stringify(g5)); let R = null;
    R = run({ games: [gS], clock, extra: { computeOnCourt: () => court, fireStory: (k, c) => { calls.push(k); R.cards.set(k, c); } } }); await flush(); R.ctx.runAlertChecks(); await flush();
    const n = (k) => calls.filter((x) => x === k).length, tq = "cc-tq-g5-GSW-1", sq = "cc-sq-40-1", sh = "cc-sh-60-1";
    const first = [n(tq), n(sq), R.cards.get(tq)?.type, R.cards.get(sq)?.type, R.cards.get(tq)?.gameScore, n(sh)];
    gS.away.score = 66; gS.home.score = 47; clock.now += 60e3; R.ctx.runAlertChecks(); await flush();
    const moved = [n(tq), n(sq), R.cards.get(tq)?.gameScore, n(sh)];                    // the score moved a minute on
    clock.now += 10 * 60e3; gS.away.score = 70; R.ctx.runAlertChecks(); await flush();
    const late = [n(tq), n(sq), R.cards.get(tq)?.type, R.cards.get(sq)?.type, R.cards.get(tq)?.gameScore];   // eleven minutes on
    gS.away.score = 74; clock.now += 60e3; R.ctx.runAlertChecks(); await flush();
    const after = [n(tq), n(sq)];
    ok(first[0] === 1 && first[1] === 1 && first[2] === "milestone" && first[3] === "milestone" && moved[0] === 1 && moved[1] === 1 && moved[2] === first[4] && moved[3] > first[5]
      && late[0] === 2 && late[1] === 2 && late[2] === "streak" && late[3] === "streak" && late[4] === first[4] && after.join() === "2,2",
      "bridge v88: a season-best card for a quarter that is over is not sent again when the score moves (its header keeps the score it first showed), and ten minutes after its words last changed it is sent once more as a routine card; a half still being played goes on updating",
      JSON.stringify({ first, moved, late, after }));
  }
  {
    // v90 (the user, 12/17: "I think top five is better than threshold of 25 points"): a quarter's place since 1996-97 on the
    // live card, for its own quarter number and for any quarter, in the top five only
    const keep = flowData, top = { since: "1996-97", through: "2025-26",
      q: { 1: [[34, "Kevin Love", "2016-11-23", "POR"], [31, "Bam Adebayo", "2026-03-10", "WAS"], [29, "Devin Booker", "2024-01-26", "IND"], [28, "CJ McCollum", "2018-01-31", "CHI"], [28, "Luka Doncic", "2022-12-27", "NYK"]],
        2: [[30, "A", "2010-01-01", "X"], [29, "B", "2011-01-01", "X"], [28, "C", "2012-01-01", "X"], [27, "D", "2013-01-01", "X"], [27, "E", "2014-01-01", "X"]], 3: [], 4: [] },
      any: [[37, "Klay Thompson", "2015-01-23", "SAC"], [34, "Kevin Love", "2016-11-23", "POR"], [33, "Carmelo Anthony", "2008-12-10", "MIN"], [32, "Karl-Anthony Towns", "2022-03-14", "SAS"], [31, "Bam Adebayo", "2026-03-10", "WAS"]] };
    const gE = JSON.parse(JSON.stringify(g5)); gE.boxscore.away[0].pts = 33; gE.boxscore.away[0].qtrPts = [31, 2];
    const card = async (flow) => { flowData = flow; const R = run({ games: [JSON.parse(JSON.stringify(gE))], extra: { computeOnCourt: () => court } }); await flush(); R.ctx.runAlertChecks(); await flush(); return R.cards.get("cc-sq-40-1")?.text || null; };
    const withTop = await card({ ...keep, quarterTop: top }), without = await card(keep);
    const low = await (async () => { flowData = { ...keep, quarterTop: top }; const R = run({ games: [JSON.parse(JSON.stringify(g5))], extra: { computeOnCourt: () => court } }); await flush(); R.ctx.runAlertChecks(); await flush(); return R.cards.get("cc-sq-40-1")?.text || null; })();
    flowData = keep;
    ok(withTop === "P40 (GSW) — 31 points in the 1st quarter: the most in a quarter this season; tied for the 2nd-most in a 1st quarter since 1996-97; tied for the 5th-most in any quarter"
      && without === "P40 (GSW) — 31 points in the 1st quarter: the most in a quarter this season" && low && !/since 1996-97/.test(low),
      "bridge v90: the live season-best quarter card says the quarter's place since 1996-97 when it is in the top five, among quarters of its own number and among all quarters (flowstats.json quarterTop with this season's on top); a quarter outside that top five, and a file without the lists, read as before",
      JSON.stringify({ withTop, without, low }));
  }
  // v19: the front is who, which foul and when; the season count is on the sub line and the back; a routine card, not a milestone.
  ok(c6("cc-ft-52-g5") && c6("cc-ft-52-g5").text === "Foul Guy (GSW) — 3rd foul, Q2 8:00" && /8 of 12 games this season/.test(c6("cc-ft-52-g5").sub) && /In early foul trouble in 8 of 12 games this season, fouled out once/.test(c6("cc-ft-52-g5").backHtml) && !/points in \d+ minutes/.test(c6("cc-ft-52-g5").backHtml)
    && c6("cc-ft-52-g5").type === "streak" && !c6("cc-ft-52-g5").statLine && !c6("cc-ft-54-g5"),
    "bridge v5: foul trouble (3 fouls in the 2nd) with his season record, tonight's game left out (a later build can hold it); a bench player with no rotation history doesn't get one", c6("cc-ft-52-g5") && c6("cc-ft-52-g5").text);
  // v121 (the user, 12/26: "move the alerts to 3 fouls baseline"; "no to needing the on bench if they are technically in foul
  // trouble with 2 fouls"): a starter with 2 fouls sitting past his usual return in the 2nd quarter gets no foul card and no
  // STILL ON THE BENCH card; the same player's 3rd foul puts the card up.
  { const g121 = JSON.parse(JSON.stringify({ ...g5, id: "g121" })); g121.boxscore.away.find((p) => p.id === "50").pf = 2;
    const r121 = run({ games: [g121], extra: { computeOnCourt: () => ({ away: new Set(court.away), home: new Set(court.home) }) } }); await flush(); r121.ctx.runAlertChecks(); await flush();
    const two = [r121.cards.has("cc-ft-50-g121"), r121.cards.has("cc-ret-50-g121-h1")];
    // a 2-foul card standing from v120 (kept through a refresh) is taken down on the next read
    r121.cards.set("cc-ft-50-g121", { icon: "⚠️ FOUL TROUBLE", text: "Sits Long (GSW) — 2nd foul, Q2 8:00", sub: "Command Center", gameId: "g121" }); r121.ctx.runAlertChecks(); await flush();
    const oldDown = !r121.cards.has("cc-ft-50-g121");
    g121.boxscore.away.find((p) => p.id === "50").pf = 3; r121.ctx.runAlertChecks(); await flush();
    ok(two.join() === "false,false" && oldDown && r121.cards.get("cc-ft-50-g121")?.backHint === "tonight's fouls" && /3rd foul/.test(r121.cards.get("cc-ft-50-g121")?.text || "") && /var FT_FLOOR = 3;/.test(code),
      "bridge v121: no FOUL TROUBLE card under 3 fouls, and a starter sitting on 2 fouls gets no bench card either; a 2-foul card left standing by an older version comes down; his 3rd foul sends the card", JSON.stringify([two, oldDown, r121.cards.get("cc-ft-50-g121")?.text])); }
  // v122 (the user, 12/26, of Keyonte George's "3rd foul, Q2 3:07" still live in the 4th quarter: "the foul trouble no longer applies"):
  // a foul card ends when the period has caught up with his fouls, and comes back when a later foul outruns the period again.
  { const gq = JSON.parse(JSON.stringify({ ...g5, id: "g122" })); gq.boxscore.away.find((p) => p.id === "50").pf = 3;
    const rq = run({ games: [gq], extra: { computeOnCourt: () => ({ away: new Set([...court.away, "50"]), home: new Set(court.home) }) } }); await flush(); rq.ctx.runAlertChecks(); await flush();
    const up = rq.cards.get("cc-ft-50-g122"), upText = up?.text, upLive = up && !up.ended;
    gq.period = 3; gq.clock = "11:00"; rq.ctx.runAlertChecks(); await flush(); const q3 = rq.cards.get("cc-ft-50-g122");
    const overText = q3?.text, over = q3?.ended === true;
    rq.ctx.runAlertChecks(); await flush(); const still = rq.cards.get("cc-ft-50-g122")?.text === overText;
    gq.boxscore.away.find((p) => p.id === "50").pf = 4; rq.ctx.runAlertChecks(); await flush(); const again = rq.cards.get("cc-ft-50-g122");
    ok(upLive && /3rd foul/.test(upText || "") && over && /^Sits Long \(GSW\) — foul trouble over: 3 fouls in the 3rd quarter$/.test(overText || "") && still && /4th foul/.test(again?.text || "") && !again.ended,
      "bridge v122: a FOUL TROUBLE card ends when his fouls no longer outrun the period (3 fouls once the 3rd quarter starts), says so, is not ended twice, and goes up again on a foul that outruns the period (his 4th in the 3rd)",
      JSON.stringify([upText, upLive, overText, over, still, again?.text, again?.ended])); }
  // v74 (NBA Live's session, 12/7: a foul card took the bench note and "keeps it to the final" after the player was back).
  // Sits Long, a starter with 2 fouls, is 4:30 past his usual return at 8:00 of the 2nd: his foul card says where he is.
  // A read later he is on the floor: the note comes off, and the card is otherwise the same.
  { const g74 = JSON.parse(JSON.stringify({ ...g5, id: "g74" })); g74.boxscore.away.find((p) => p.id === "50").pf = 3;   // v121: 3 fouls (no card under 3)
    const floor = { away: new Set(court.away), home: new Set(court.home) };
    const r74 = run({ games: [g74], extra: { computeOnCourt: () => floor } }); await flush(); r74.ctx.runAlertChecks(); await flush();
    const sat = r74.cards.get("cc-ft-50-g74")?.text;
    floor.away.add("50"); g74.clock = "7:30"; r74.ctx.runAlertChecks(); await flush();
    const back = r74.cards.get("cc-ft-50-g74")?.text;
    g74.clock = "7:00"; r74.ctx.runAlertChecks(); await flush();
    ok(/^Sits Long \(GSW\) — 3rd foul, Q2 8:00 · on the bench since Q1 4:24 \(usually back by /.test(sat || "") && back === "Sits Long (GSW) — 3rd foul, Q2 8:00" && r74.cards.get("cc-ft-50-g74")?.text === back,
      "bridge v74: a foul card's \"on the bench since…\" note comes off once the player is back in", JSON.stringify({ sat, back })); }
  // v73 (NBA Live's session, 12/7: with its summary answer one update behind the scoreboard, "STILL ON THE BENCH for one
  // update, then 'is back in, Q2 6:00'. The plays with their return were one read behind the clock"). The foul and
  // rotation cards go by boxAt. Here the scoreboard is at 8:00 of the 2nd and the box and plays are from 9:10: Sits Long
  // is usually back by 0:30 of the 2nd and the wait is 4:30, so by the box's clock he is not late yet. The quarter card,
  // built on the score, is unchanged. With the box at 8:00 too, the bench card comes.
  { const bAt = (clock) => ({ status: "live", period: 2, clock, away: 60, home: 40 });
    const asked = [];
    const g73 = { ...g5, id: "g73", boxAt: bAt("9:10") };
    const r73 = run({ games: [g73], extra: { computeOnCourt: (g) => { asked.push(g.clock); return court; } } }); await flush(); r73.ctx.runAlertChecks(); await flush();
    const early = r73.cards.has("cc-ret-50-g73-h1"), ft = r73.cards.get("cc-ft-52-g73")?.text, sq = r73.cards.get("cc-sq-40-1")?.text, askedAt = [...new Set(asked)].join();
    g73.boxAt = bAt("8:00"); r73.ctx.runAlertChecks(); await flush();
    const late = r73.cards.get("cc-ret-50-g73-h1")?.icon;
    ok(early === false && ft === "Foul Guy (GSW) — 3rd foul, Q2 9:10" && /19 points in the 1st quarter/.test(sq || "") && askedAt === "9:10" && late === "🔄 STILL ON THE BENCH",
      "bridge v73: with NBA Live's boxAt, the foul and rotation cards are timed by the box score's moment, not the scoreboard's clock (no STILL ON THE BENCH while the plays are a read behind; the foul's time is the box's); the quarter card keeps the scoreboard",
      JSON.stringify({ early, ft, sq, askedAt, late })); }
  // v80 (NBA Live's watch of 12/8, pasted by the user 12/9: "A false clock reached your cards. SA @ MEM, long stoppage at
  // the end of the 1st quarter … both ESPN answers (scoreboard and summary header) said 'Q2 2:41' at 28-19, then 'End of
  // 1st Quarter' again. Your rotation check put up two STILL ON THE BENCH cards … before the 2nd quarter had started …
  // When the clock went back they stayed up"). The same night here: the 1st quarter has ended, Sits Long went out at 4:24
  // and is usually back by 0:30; the clock reads Q2 2:41 for one read with the newest play still the end of the 1st
  // (559 seconds of game time behind it), then the end of the 1st again. With ?ccclock=off (the bridge before v80) the
  // card goes up on the false clock and stays; on v80 it is never made.
  { const end1 = () => ({ ...g5, period: 1, clock: "0.0", away: { tricode: "GS", score: 28, linescores: [28] }, home: { tricode: "HOU", score: 19, linescores: [19] },
      plays: [{ badge: "period", qtr: "Q1", clock: "0.0" }, { badge: "sub", playerOutId: "50", qtr: "Q1", clock: "4:24" }] });
    const off = "?cc=" + encodeURIComponent("https://campgambino.github.io/nba-command-center/data/watch.json") + "&cchold=off&ccclock=off";
    const seen = {};
    for (const [name, extra] of [["v80", {}], ["before", { location: { search: off } }]]) {
      const g = end1(), r = run({ games: [g], extra: { computeOnCourt: () => court, ...extra } }); await flush(); r.ctx.runAlertChecks(); await flush();
      const at0 = r.cards.has("cc-ret-50-" + g.id + "-h1");
      Object.assign(g, { period: 2, clock: "2:41" }); r.ctx.runAlertChecks(); await flush();
      const falseClock = r.cards.get("cc-ret-50-" + g.id + "-h1")?.text || null, skip = r.ctx.CC_BRIDGE.state.clockSkip;
      Object.assign(g, { period: 1, clock: "0.0" }); r.ctx.runAlertChecks(); await flush();
      seen[name] = { at0, falseClock, after: r.cards.has("cc-ret-50-" + g.id + "-h1"), ahead: skip && skip.ahead, newest: skip && skip.newestPlay };
    }
    ok(seen.v80.at0 === false && seen.v80.falseClock === null && seen.v80.after === false && seen.v80.ahead === 559
      && seen.before.falseClock === "Sits Long (GSW) hasn't come back in · usually returns by Q1 0:30 (median of 9 starts) · out since Q1 4:24" && seen.before.after === true && seen.before.ahead == null,
      "bridge v80: a clock minutes past the newest play is not believed (SA @ MEM, 12/8: 'Q2 2:41' during the break after the 1st put up STILL ON THE BENCH cards that stayed when the clock went back; ?ccclock=off still does)", JSON.stringify(seen)); }
  // v80: a rotation card the clock no longer supports comes down. Sits Long's card is due at 8:00 of the 2nd (0:30 of the
  // 1st plus 4:30) and is up. The clock is put back to 8:20 (officials do that): the card stays. It reads 9:00, a minute
  // before the card's own moment, with the plays at 9:15 so nothing says the clock is ahead: the card comes down. At 7:50
  // it is put up again as a new card. A card already ended ("is back in") is left alone.
  { const g = JSON.parse(JSON.stringify({ ...g5, id: "g80" })), floor = { away: new Set(court.away), home: new Set(court.home) };
    const r = run({ games: [g], extra: { computeOnCourt: () => floor } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const k = "cc-ret-50-g80-h1", st = r.ctx.CC_BRIDGE.state, up = r.cards.has(k);
    g.clock = "8:20"; r.ctx.runAlertChecks(); await flush(); const small = r.cards.has(k);
    g.clock = "9:00"; r.ctx.runAlertChecks(); await flush(); const back = r.cards.has(k), drops = st.clockDrops;
    g.clock = "7:50"; g.plays.unshift({ badge: "rebound", qtr: "Q2", clock: "7:55" }); r.ctx.runAlertChecks(); await flush(); const again = r.cards.get(k)?.icon;
    floor.away.add("50"); g.clock = "7:30"; r.ctx.runAlertChecks(); await flush(); const ended = r.cards.get(k)?.ended === true, four = r.cards.has("cc-ret-57-g80-h1");   // Four Late's card is due at 7:30
    g.clock = "9:00"; r.ctx.runAlertChecks(); await flush(); const kept = r.cards.get(k)?.ended === true && /is back in, Q2 7:30/.test(r.cards.get(k).text);
    ok(up && small && !back && drops === 1 && again === "🔄 STILL ON THE BENCH" && ended && kept && four && !r.cards.has("cc-ret-57-g80-h1") && st.clockDrops === 2,
      "bridge v80: a rotation card put up on a clock that has since gone back more than 30 seconds before the card's own moment comes down, and comes again in its time (a clock put back 20 seconds changes nothing; an ended card is left alone)",
      JSON.stringify({ up, small, back, drops, again, ended, kept })); }
  // v83 (NBA Live's watch of the Cup Championship, 12/11, pasted by the user: an ended STILL ON THE BENCH card read "Jordan
  // Walsh (BOS) is back in, Q2 0:03 · hasn't come back in · usually returns by Q2 6:08", "with both phrases at once").
  // The ended card no longer says he hasn't come back; a reserve who had not played "checked in", he is not "back".
  { const g = JSON.parse(JSON.stringify({ ...g5, id: "g83" })), floor = { away: new Set(court.away), home: new Set(court.home) };
    const r = run({ games: [g], extra: { computeOnCourt: () => floor } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const kr = "cc-ret-50-g83-h1", ki = "cc-in-55-g83", up = [r.cards.get(kr)?.text, r.cards.get(ki)?.text];
    floor.away.add("50"); floor.away.add("55"); g.clock = "7:30"; r.ctx.runAlertChecks(); await flush();
    const ret = r.cards.get(kr), inn = r.cards.get(ki);
    ok(/hasn't come back in · usually returns by Q1 0:30/.test(up[0] || "") && /hasn't played yet · usually checks in by Q1 7:00/.test(up[1] || "")
      && ret && ret.ended === true && ret.text === "Sits Long (GSW) is back in, Q2 7:30 · usually returns by Q1 0:30 (median of 9 starts)"
      && inn && inn.ended === true && inn.text === "Sixth Man (GSW) checked in, Q2 7:30 · usually checks in by Q1 7:00 (median of 9 games off the bench)"
      && r.ctx.CC_BRIDGE.version >= 83,
      "bridge v83: an ended rotation card doesn't say both things at once (no \"is back in … · hasn't come back in\"): it keeps when he usually returns, and a reserve who had not played \"checked in\"",
      JSON.stringify([up, ret && ret.text, inn && inn.text]));
  }
  // v101 (the 12/21 audit, findings 2 and 5; the user, 12/21: "All in your preferred order", then "Next"). The browser's kept
  // cards of 11/9 for a game that has since finished, read on a fresh page: the same night, and after the files have moved
  // on to 11/10 while NBA Live still shows 11/9 (it does until 6 AM; v100 put back none: 0 of 341 on eight nights). A
  // rotation or foul card that never ended is read against the finished game before it goes back.
  {
    const day = "2026-11-09", now = Date.now(), K = (text, icon) => [{ type: "streak", icon, text, gameId: "gF", live: true, t: 900, wt: now - 3600e3 }, null, now - 3600e3, day];
    const kept = {
      "cc-ret-50-gF-h1": K("Sits Long (GSW) hasn't come back in · usually returns by Q1 0:30 (median of 9 starts) · out since Q1 4:24", "🔄 STILL ON THE BENCH"),
      "cc-in-55-gF": K("Sixth Man (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)", "🔄 HASN'T CHECKED IN"),
      "cc-in-58-gF": K("Deep Bench (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)", "🔄 HASN'T CHECKED IN"),
      "cc-in-56-gF": K("Rare Sub (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)", "🔄 HASN'T CHECKED IN"),
      "cc-ret-57-gF-h2": K("Four Late (GSW) didn't start the 3rd quarter · he opened the 3rd in 10 of 10 starts this season · out since Q2 3:00", "🔄 NOT OUT FOR THE 3RD"),
      "cc-ft-52-gF": K("Foul Guy (GSW) — 3rd foul, Q2 9:10 · on the bench since Q2 9:10 (usually back by Q3 2:40)", "⚠️ FOUL TROUBLE"),
      "cc-ft-54-gF": K("Bench Foul (GSW) — 3rd foul, Q1 2:00", "⚠️ FOUL TROUBLE"),
      "cc-run-40-gF": K("P40 (GSW) — 20+ points in 5 straight games", "🔥 STREAK EXTENDED"),
      "cc-ret-51-gF-h1": [{ type: "streak", icon: "🔄 STILL ON THE BENCH", text: "Back Soon (GSW) is back in, Q2 3:00 · usually returns by Q2 5:40 (median of 8 starts)", gameId: "gF", live: true, t: 800, wt: now - 4000e3 }, "Back Soon (GSW) is back in, Q2 3:00 · usually returns by Q2 5:40 (median of 8 starts)", now - 4000e3, day] };
    const gF = () => ({ id: "gF", status: "final", period: 4, clock: "0:00", away: { tricode: "GS", score: 110, linescores: [30, 30, 25, 25] }, home: { tricode: "HOU", score: 100, linescores: [25, 25, 25, 25] },
      plays: [{ badge: "period", qtr: "Q4", clock: "0.0" }, { badge: "sub", playerId: "57", playerOutId: "41", qtr: "Q3", clock: "6:00" }, { badge: "sub", playerId: "55", playerOutId: "40", qtr: "Q2", clock: "5:00" },
        { badge: "sub", playerId: "50", playerOutId: "41", qtr: "Q2", clock: "6:12" }, { badge: "sub", playerId: "41", playerOutId: "50", qtr: "Q1", clock: "4:24" }],
      boxscore: { away: [qp("40", { pts: 21 }), qp("41", { pts: 12 }), qp("50", { name: "Sits Long", min: 30 }), qp("51", { name: "Back Soon", min: 30 }), qp("52", { name: "Foul Guy", pf: 4, min: 26 }), qp("54", { name: "Bench Foul", starter: false, min: 10, pf: 2 }),
        qp("55", { name: "Sixth Man", starter: false, min: 12 }), qp("56", { name: "Rare Sub", starter: false, min: 5 }), qp("57", { name: "Four Late", min: 28 }), qp("58", { name: "Deep Bench", starter: false, min: 0, pts: 0 })], home: [qp("60", { pts: 30 })] } });
    const page = async (filesDay) => {
      const mem = { "cc-bridge-cards": JSON.stringify(kept) }, store = { getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } };
      const saved = watch.today; watch.today = filesDay;
      const r = run({ games: [gF()], extra: { localStorage: store } }); await flush(); r.ctx.runAlertChecks(); await flush(); watch.today = saved;
      const c = (k) => r.cards.get(k) && [r.cards.get(k).text, r.cards.get(k).ended === true];
      return { ret: c("cc-ret-50-gF-h1"), inn: c("cc-in-55-gF"), dnp: c("cc-in-58-gF"), noSub: c("cc-in-56-gF") || null, h2: c("cc-ret-57-gF-h2"), ft: c("cc-ft-52-gF"), ftGone: c("cc-ft-54-gF") || null, run: c("cc-run-40-gF"), ended: c("cc-ret-51-gF-h1"),
        t: r.cards.get("cc-run-40-gF") && [r.cards.get("cc-run-40-gF").t, r.cards.get("cc-run-40-gF").wt === now - 3600e3], left: r.ctx.CC_BRIDGE.state.restoredLeftOut, wrong: r.ctx.CC_BRIDGE.state.wrongNight, kept: Object.keys(JSON.parse(mem["cc-bridge-cards"])).length };
    };
    const same = await page(day), rolled = await page("2026-11-10");
    const want = { ret: ["Sits Long (GSW) is back in, Q2 6:12 · usually returns by Q1 0:30 (median of 9 starts)", true], inn: ["Sixth Man (GSW) checked in, Q2 5:00 · usually checks in by Q1 7:00 (median of 9 games off the bench)", true],
      dnp: ["Deep Bench (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)", false], noSub: null,
      h2: ["Four Late (GSW) is back in, Q3 6:00 · didn't start the 3rd quarter · he opened the 3rd in 10 of 10 starts this season", true], ft: ["Foul Guy (GSW) — 3rd foul, Q2 9:10", false], ftGone: null,
      run: ["P40 (GSW) — 20+ points in 5 straight games", false], ended: ["Back Soon (GSW) is back in, Q2 3:00 · usually returns by Q2 5:40 (median of 8 starts)", true], t: [900, true], left: 2 };
    const eq = (g, w) => Object.keys(w).every((k) => JSON.stringify(g[k]) === JSON.stringify(w[k]));
    // the live end, with the page open: the time is the substitution's own, not the read's
    const gl = JSON.parse(JSON.stringify({ ...g5, id: "g101" })), floor = { away: new Set(court.away), home: new Set(court.home) };
    const r = run({ games: [gl], extra: { computeOnCourt: () => floor } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const up = /hasn't come back in/.test(r.cards.get("cc-ret-50-g101-h1")?.text || "");
    gl.plays.unshift({ badge: "sub", playerId: "50", playerOutId: "41", qtr: "Q2", clock: "7:48" }); floor.away.add("50"); gl.clock = "7:30"; r.ctx.runAlertChecks(); await flush();
    const liveEnd = r.cards.get("cc-ret-50-g101-h1")?.text;
    ok(eq(same, want) && same.wrong === null && same.kept === 7 && eq(rolled, want) && rolled.wrong === "2026-11-09" && rolled.kept === 7
      && up && liveEnd === "Sits Long (GSW) is back in, Q2 7:48 · usually returns by Q1 0:30 (median of 9 starts)" && r.ctx.CC_BRIDGE.version >= 101,
      "bridge v101: the kept cards of the night on screen are put back on a fresh page after the files have moved on to the next day, as on the same night, each with its time; and a kept rotation or foul card that never ended is read against the game first (a player the substitutions show coming in gets the ended words with that time; a reserve with minutes and no substitution, and a foul the box score no longer has, are left out; a finished game's foul card loses \"on the bench since\"; a player who never played keeps his card). With the page open, an ended rotation card takes the substitution's time",
      JSON.stringify({ same, rolled, up, liveEnd }));
  }
  // v102 (the 12/21 audit, finding 4; the user, 12/21: "All in your preferred order"): "hasn't checked in" is not for a reserve
  // who has sat his team's last two games or more (flowstats.json rotation `sat`). Royce O'Neale had the card in seven
  // straight Charlotte games from 12/7 to 12/19 and played in none; 17 of 58 cards in twelve nights were of that kind.
  {
    const keep = flowData;
    const card = async (sat) => {
      flowData = JSON.parse(JSON.stringify(keep)); if (sat == null) delete flowData.rotation["55"].sat; else flowData.rotation["55"].sat = sat;
      const g = JSON.parse(JSON.stringify({ ...g5, id: "g102" })), r = run({ games: [g], extra: { computeOnCourt: () => court } }); await flush(); r.ctx.runAlertChecks(); await flush();
      return r.cards.get("cc-in-55-g102")?.text || null;
    };
    const none = await card(null), s0 = await card(0), s1 = await card(1), s2 = await card(2), s9 = await card(9);
    flowData = keep;
    const words = "Sixth Man (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)";
    ok(none === words && s0 === words && s1 === words && s2 === null && s9 === null,
      "bridge v102: no \"hasn't checked in\" card for a reserve who did not play in his team's last two games or more; one game sat, none, or a season file without the count leaves the card as it was",
      JSON.stringify({ none, s0, s1, s2, s9 }));
  }
  // v80: ESPN's "0.0" on the newest play of a quarter that has just begun (NBA Live's watch, 12/8, BOS @ ATL: "Q4 0.0" on
  // the newest play for three minutes while the clock ran from 11:58 to 9:42) is not taken as where the plays have got
  // to. At 9:42 the play list is 2:18 behind the clock (the end of the 3rd): believed. At 8:30 it is 3:30 behind: not.
  { const g = { id: "g80q", status: "live", period: 4, clock: "9:42", away: { tricode: "GS", score: 80, linescores: [] }, home: { tricode: "HOU", score: 81, linescores: [] },
      plays: [{ badge: "violation", qtr: "Q4", clock: "0.0" }, { badge: "period", qtr: "Q3", clock: "0.0" }, { badge: "sub", playerId: "56", playerOutId: "53", qtr: "Q3", clock: "6:53" }], boxscore: { away: [qp("53", { name: "Half Out", min: 20 })], home: [] } };
    const r = run({ games: [g], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(), home: new Set() }) } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const st = r.ctx.CC_BRIDGE.state, at942 = st.clockSkips;
    g.clock = "8:30"; r.ctx.runAlertChecks(); await flush();
    ok(at942 === 0 && st.clockSkips > 0 && st.clockSkip.ahead === 210 && st.clockSkip.newestPlay === "to open the 4th quarter",
      "bridge v80: a play ESPN stamps 0.0 in the quarter the clock is in is not where the plays have got to: with the list stopped at the end of the 3rd, a clock at 9:42 of the 4th is believed (2:18 on) and one at 8:30 is not (3:30 on)", JSON.stringify({ at942, skips: st.clockSkips, skip: st.clockSkip })); }
  // v80: the same for the bench note on a foul card and for a player who "hasn't left the game". The foul card with its
  // note is left as it is on a clock minutes past the plays (before, the note came off and went back on). And "has played
  // every second so far (43:30)" is not said from a play list that stops in the 3rd quarter.
  { const g = JSON.parse(JSON.stringify({ ...g5, id: "g80n" })); g.boxscore.away.find((p) => p.id === "50").pf = 3;
    const r = run({ games: [g], extra: { computeOnCourt: () => court } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const noted = r.cards.get("cc-ft-50-g80n")?.text;
    g.clock = "1:00"; r.ctx.runAlertChecks(); await flush(); const held = r.cards.get("cc-ft-50-g80n")?.text;
    const stale = { id: "g80i", status: "live", period: 4, clock: "4:30", away: { tricode: "GS", score: 100, linescores: [] }, home: { tricode: "HOU", score: 98, linescores: [] },
      plays: [{ badge: "sub", playerId: "72", playerOutId: "71", qtr: "Q3", clock: "12:00" }, { badge: "fg", playerId: "73", qtr: "Q3", clock: "8:00" }],
      boxscore: { away: [qp("70", { name: "Iron Man", min: 43, pts: 31 })], home: [] } };
    const saveFlow = flowData; flowData = { season: "2026-27", games: 197, quarters: [], halves: [], teamQuarters: [], fouls: {}, leads: {}, rotation: {}, full: { halves: [], games: [], fives: [] } };
    const rI = run({ games: [stale], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(["70"]), home: new Set() }) } }); await flush(); rI.ctx.runAlertChecks(); await flush();
    const noIron = !rI.cards.has("cc-iron-70-g80i");
    stale.plays.unshift({ badge: "rebound", qtr: "Q4", clock: "4:40" }); rI.ctx.runAlertChecks(); await flush();
    const iron = rI.cards.get("cc-iron-70-g80i")?.icon; flowData = saveFlow;
    ok(/^Sits Long \(GSW\) — 3rd foul, Q2 8:00 · on the bench since Q1 4:24/.test(noted || "") && held === noted && noIron && iron === "🦾 HASN'T LEFT THE GAME",
      "bridge v80: on a clock minutes past the newest play a foul card keeps its bench note as it was, and nobody \"hasn't left the game\" until the play list reaches the clock", JSON.stringify({ noted, held, noIron, iron })); }
  ok(c6("cc-ret-50-g5-h1") && c6("cc-ret-50-g5-h1").text === "Sits Long (GSW) hasn't come back in · usually returns by Q1 0:30 (median of 9 starts) · out since Q1 4:24" && !c6("cc-ret-51-g5-h1") && !c6("cc-ret-57-g5-h1"),
    "bridge v5, v61: a starter 4:30 past his usual return gets a rotation card (v61: was 3:00; the user, 12/5: \"Can wait 4.5 minutes\"); one 4:00 past and one whose usual return is later don't", c6("cc-ret-50-g5-h1") && c6("cc-ret-50-g5-h1").text);
  // v115 (NBA Live's note of 12/23, point 5: Cooper Flagg, DAL @ GS 12/22, "usually returns by Q1 0:47, out since Q1 0.6": he
  // played the whole 1st quarter). His season: first out at 4:42 of the 1st, back at 0:47 (a rest of about 4 minutes). Out at
  // 0.6 of the 1st, he is due back about 8:05 of the 2nd and late at 3:35, not at 8:17. A teammate who sat on time is as before.
  { const keep = flowData;
    flowData = { ...keep, rotation: { "50": { name: "Late Out", team: "GSW", gp: 26, starts: 26, open3: 25, out1: 438, back: 673, n: { out1: 21, back: 21 } },
      "51": { name: "On Time", team: "GSW", gp: 26, starts: 26, open3: 25, out1: 438, back: 673, n: { out1: 21, back: 21 } },
      "53": { name: "No Exit File", team: "GSW", gp: 26, starts: 26, open3: 25, back: 673, n: { back: 21 } },
      "57": { name: "Fouls Late", team: "GSW", gp: 26, starts: 26, open3: 25, mpg: 30, out1: 438, back: 673, n: { out1: 21, back: 21 } } }, fouls: {} };
    const sub = (id, qtr, clock, into) => (into ? { badge: "sub", playerId: id, qtr, clock } : { badge: "sub", playerOutId: id, qtr, clock });
    const g = { id: "g115", status: "live", period: 2, clock: "8:17", away: { tricode: "GS", score: 40, linescores: [30, 10] }, home: { tricode: "HOU", score: 38, linescores: [28, 10] },
      plays: [{ badge: "rebound", qtr: "Q2", clock: "8:20" }, sub("50", "Q1", "0.6"), sub("57", "Q1", "0.6"), sub("53", "Q1", "0.6"), sub("51", "Q1", "4:45")],
      boxscore: { away: [qp("50", { name: "Late Out", min: 12, pts: 9 }), qp("51", { name: "On Time", min: 7, pts: 4 }), qp("53", { name: "No Exit File", min: 12 }), qp("57", { name: "Fouls Late", min: 12, pf: 3 }), qp("40", {}), qp("41", {})], home: [qp("60", {})] } };
    const floor = { away: new Set(["40", "41"]), home: new Set(["60"]) };
    const r = run({ games: [g], extra: { computeOnCourt: () => floor } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const T = (k) => r.cards.get(k)?.text || null, at817 = { late: T("cc-ret-50-g115-h1"), onTime: T("cc-ret-51-g115-h1"), noFile: T("cc-ret-53-g115-h1"), foul: T("cc-ft-57-g115") };
    g.clock = "3:30"; g.plays.unshift({ badge: "rebound", qtr: "Q2", clock: "3:32" }); r.ctx.runAlertChecks(); await flush();
    const at330 = { late: T("cc-ret-50-g115-h1"), foul: T("cc-ft-57-g115") };
    floor.away.add("50"); g.clock = "3:10"; g.plays.unshift(sub("50", "Q2", "3:20", true)); r.ctx.runAlertChecks(); await flush();
    const ended = r.cards.get("cc-ret-50-g115-h1");
    flowData = keep;
    ok(at817.late === null && /3rd foul/.test(at817.foul || "") && !/on the bench/.test(at817.foul || "") /* v121: the card is up on 3 fouls; the note waits for his due time */
      && at817.onTime === "On Time (GSW) hasn't come back in · usually returns by Q1 0:47 (median of 21 starts) · out since Q1 4:45"
      && at817.noFile === "No Exit File (GSW) hasn't come back in · usually returns by Q1 0:47 (median of 21 starts) · out since Q1 0.6"
      && at330.late === "Late Out (GSW) hasn't come back in · usually back after about 4 minutes (median of 21 starts) · out since Q1 0.6"
      && /^Fouls Late \(GSW\) — 3rd foul, .* · on the bench since Q1 0\.6 \(usually back after about 4 minutes\)$/.test(at330.foul || "")
      && ended?.ended === true && ended.text === "Late Out (GSW) is back in, Q2 3:20 · usually back after about 4 minutes (median of 21 starts)",
      "bridge v115 (NBA Live's note of 12/23, point 5; the user: \"Go\"): a starter who went out later than usual is due back after his usual rest, counted from his exit (out at the end of the 1st with a 4-minute rest: no STILL ON THE BENCH at 8:17 of the 2nd, one at 3:30, in words that say his usual rest); the foul card's bench note the same; one who sat on time, or with no usual exit on file, is as before",
      JSON.stringify({ at817, at330, ended: ended && [ended.ended, ended.text] }));
  }
  // v116 (NBA Live's note of 12/23, point 6; the user, 12/23: "go on all"). (a) The box score has a foul a read before the
  // plays do: the card was sent with the moment it was seen, then again with the play's own time, and a fresh page put it
  // back with the second ("several back with times about a minute off"). A foul card keeps the time it was first sent
  // with. (b) A kept foul card whose foul the box score lacks on a fresh page's first read was thrown away for good ("a
  // FOUL TROUBLE card not back after a refresh"); it waits for the game's next read.
  {
    const absT = (x) => { const q = Number(String(x.qtr).slice(1)), m = /^(\d+):(\d+)/.exec(String(x.clock)); return q * 720 - (Number(m[1]) * 60 + Number(m[2])); };
    const box = (mem) => ({ getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } });
    const mem = {}, t0 = Date.now(), g = JSON.parse(JSON.stringify({ ...g5, id: "g116" })), floor = { away: new Set(court.away), home: new Set(court.home) };
    const r = run({ games: [g], extra: { computeOnCourt: () => floor, localStorage: box(mem), playToAbsT: absT } }); await flush(); r.ctx.runAlertChecks(); await flush();
    const seen = r.cards.get("cc-ft-52-g116"), first = seen && [seen.text, seen.t, seen.wt];
    // the plays catch up: his three fouls, the third at Q2 8:31, ninety seconds before this page saw it
    const foul = (qtr, clock, ago) => ({ badge: "foul", playerId: "52", qtr, clock, desc: "Foul Guy personal foul", wallClock: t0 - ago });
    g.clock = "7:20"; g.plays.unshift({ badge: "rebound", qtr: "Q2", clock: "7:22" }, foul("Q2", "8:31", 90e3), foul("Q1", "5:00", 900e3), foul("Q1", "10:00", 1200e3)); r.ctx.runAlertChecks(); await flush();
    const told = r.cards.get("cc-ft-52-g116"), second = told && [told.text, told.t, told.wt];
    // a fresh page on the same browser, with the plays and then on a read that has lost them again
    const page = async (game) => { const p2 = run({ games: [game], extra: { computeOnCourt: () => floor, localStorage: box(mem), playToAbsT: absT } }); await flush(); p2.ctx.runAlertChecks(); await flush(); const c = p2.cards.get("cc-ft-52-g116"); return c && [c.text, c.t, c.wt]; };
    const fresh = await page(g), bare = JSON.parse(JSON.stringify(g)); bare.clock = "6:00"; bare.plays = [{ badge: "rebound", qtr: "Q2", clock: "6:02" }];
    const freshBare = await page(bare);
    // (b) a kept "4th foul" card of the 3rd quarter, a fresh page in the 4th whose first read has 3 fouls for him
    const day = "2026-11-09", kept = () => ({ "cc-ft-52-gW": [{ type: "streak", icon: "⚠️ FOUL TROUBLE", text: "Foul Guy (GSW) — 4th foul, Q3 5:00", gameId: "gW", live: true, t: 1860, wt: t0 - 1800e3 }, null, t0 - 1800e3, day] });
    const gW = (pf) => ({ id: "gW", status: "live", period: 4, clock: "6:00", away: { tricode: "GS", score: 90, linescores: [30, 20, 25, 15] }, home: { tricode: "HOU", score: 80, linescores: [20, 20, 20, 20] },
      plays: [{ badge: "rebound", qtr: "Q4", clock: "6:02" }], boxscore: { away: [qp("40", { pts: 50 }), qp("41", { pts: 36 }), qp("52", { name: "Foul Guy", pf, pts: 4, min: 30 })], home: [qp("60", { pts: 80 })] } });
    const waitPage = async (pfs) => {
      const m2 = { "cc-bridge-cards": JSON.stringify(kept()) }, clock = { now: t0 }, game = gW(pfs[0]);
      const p3 = run({ games: [game], hold: true, clock, extra: { localStorage: box(m2) } }); await flush(); p3.ctx.runAlertChecks(); await flush();
      const out = [[p3.cards.has("cc-ft-52-gW"), "cc-ft-52-gW" in JSON.parse(m2["cc-bridge-cards"])]];
      for (let k = 1; k < pfs.length; k++) {
        clock.now += 30e3; game.clock = "5:" + (60 - k * 10); game.plays.unshift({ badge: "rebound", qtr: "Q4", clock: game.clock }); game.boxscore.away[2].pf = pfs[k]; p3.ctx.runAlertChecks(); await flush();
        out.push([p3.cards.has("cc-ft-52-gW"), "cc-ft-52-gW" in JSON.parse(m2["cc-bridge-cards"])]);
      }
      const c = p3.cards.get("cc-ft-52-gW");
      return { out, card: c ? [c.text, c.t, c.wt === t0 - 1800e3] : null, left: p3.ctx.CC_BRIDGE.state.restoredLeftOut, back: p3.ctx.CC_BRIDGE.state.restoredCards, err: p3.ctx.CC_BRIDGE.state.restoreError || null };
    };
    const behindOnce = await waitPage([3, 4, 4]), behindTwice = await waitPage([3, 3, 4]), there = await waitPage([4, 4]);
    const same = (x, y) => !!x && !!y && x[1] === y[1] && x[2] === y[2];
    ok(first && first[0] === "Foul Guy (GSW) — 3rd foul, Q2 8:00" && first[1] === 960 && typeof first[2] === "number" && first[2] >= t0
      && second && second[0] === "Foul Guy (GSW) — 3rd foul, Q2 8:31" && same(first, second) && fresh && fresh[0] === second[0] && same(first, fresh)
      && freshBare && freshBare[0] === "Foul Guy (GSW) — 3rd foul, Q2 8:00" && same(first, freshBare)
      && JSON.stringify(behindOnce.out) === "[[false,true],[true,true],[true,true]]" && JSON.stringify(behindOnce.card) === JSON.stringify(["Foul Guy (GSW) — 4th foul, Q3 5:00", 1860, true]) && behindOnce.back === 1 && !behindOnce.left && !behindOnce.err
      && JSON.stringify(behindTwice.out) === "[[false,true],[false,false],[false,false]]" && behindTwice.left === 1 && !behindTwice.err
      && JSON.stringify(there.out) === "[[true,true],[true,true]]" && r.ctx.CC_BRIDGE.version >= 116,
      "bridge v116 (NBA Live's note of 12/23, point 6; the user: \"go on all\"): a foul card keeps the time it was first sent with when the play comes in a read later with its own time, and on a fresh page, where it also keeps the clock it said if that read has no play for the foul; a kept foul card whose foul the box score lacks on a fresh page's first read waits for the next read (back as it stood if the foul is there, left out after a second read without it)",
      JSON.stringify({ first, second, fresh, freshBare, behindOnce, behindTwice, there }));
  }
  // v117 (NBA Live's note of 12/23 on v116, pasted by the user: RJ Barrett's "4th foul, Q3 5:15" stood for 25 minutes on 12/22
  // while his box score had 3; "when his pf is below the card's count on two reads in a row, take the card down, or reword it
  // if the lower count is still foul trouble"; "clearing that stored time when the card is taken down"). The night as ESPN
  // answered it: 2 fouls, then 4 in one answer in the 3rd, then 3; later a real 4th in the 4th and a 5th.
  {
    const box = (mem) => ({ getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } });
    const play = (clock, qtr = "Q3") => ({ badge: "rebound", qtr, clock });
    const night = async (hold) => {
      const mem = {}, clock = { now: Date.now() }, seen = [];
      const g = { id: "g117", status: "live", period: 3, clock: "5:10", away: { tricode: "GS", score: 70, linescores: [25, 25, 20] }, home: { tricode: "HOU", score: 60, linescores: [20, 20, 20] },
        plays: [play("5:12")], boxscore: { away: [qp("40", { pts: 40 }), qp("41", { pts: 26 }), qp("52", { name: "Foul Guy", pf: 4, pts: 4, min: 20 })], home: [qp("60", { pts: 60 })] } };
      const floor = { away: new Set(["40", "41", "52"]), home: new Set(["60"]) };
      const r = run({ games: [g], hold, clock, extra: { computeOnCourt: () => floor, localStorage: box(mem) } }); await flush(); r.ctx.runAlertChecks(); await flush();
      const card = () => { const c = r.cards.get("cc-ft-52-g117"); return c ? c.text : null; }, stamp = () => { const m = JSON.parse(mem["cc-bridge-stamps"] || "{}")["cc-ft-52-g117"]; return m ? m[0] : null; };
      const read = async (per, clk, pf) => { clock.now += 30e3; g.period = per; g.clock = clk; g.plays.unshift(play(clk, "Q" + per)); g.boxscore.away[2].pf = pf; r.ctx.runAlertChecks(); await flush(); seen.push([card(), stamp()]); };
      const first = [card(), stamp()];
      await read(3, "4:40", 3);      // the box takes one back: 3 fouls in the 3rd is not foul trouble
      await read(3, "4:10", 3);      // and says so again
      await read(3, "3:40", 4);      // (a 4th in the 3rd now would be a new card)
      await read(3, "3:10", 3); await read(3, "2:40", 4);   // one low read between two that agree with the card: nothing happens
      await read(4, "0:50", 4);      // the 4th quarter: 4 fouls is not foul trouble; the card of the 3rd stays, as a real 4th in the 3rd does
      await read(4, "0:31", 5);      // the 5th
      const t5 = r.cards.get("cc-ft-52-g117");
      return { first, seen, t5: t5 && [t5.text, t5.t], v: r.ctx.CC_BRIDGE.version };
    };
    const held = await night(true), fast = await night(false);
    // still foul trouble at the lower count: 3 in the 2nd quarter taken back to 2 on two reads -> wait, 2 in the 2nd is not trouble; 4 in the 2nd taken back to 3 is
    const lower = await (async () => {
      const clock = { now: Date.now() }, g = { id: "g117b", status: "live", period: 2, clock: "6:00", away: { tricode: "GS", score: 50, linescores: [25, 25] }, home: { tricode: "HOU", score: 40, linescores: [20, 20] },
        plays: [play("6:02", "Q2")], boxscore: { away: [qp("40", { pts: 30 }), qp("41", { pts: 16 }), qp("52", { name: "Foul Guy", pf: 4, pts: 4, min: 14 })], home: [qp("60", { pts: 40 })] } };
      const floor = { away: new Set(["40", "41", "52"]), home: new Set(["60"]) }, r = run({ games: [g], hold: true, clock, extra: { computeOnCourt: () => floor } }); await flush(); r.ctx.runAlertChecks(); await flush();
      const out = [r.cards.get("cc-ft-52-g117b")?.text];
      for (const c of ["5:40", "5:20"]) { clock.now += 30e3; g.clock = c; g.plays.unshift(play(c, "Q2")); g.boxscore.away[2].pf = 3; r.ctx.runAlertChecks(); await flush(); out.push(r.cards.get("cc-ft-52-g117b")?.text || null); }
      return out; })();
    ok(held.first[0] === "Foul Guy (GSW) — 4th foul, Q3 5:10" && held.first[1] === "stage foul 4"
      && held.seen[0][0] === held.first[0] && held.seen[1][0] === null && held.seen[1][1] === null                       // down on the second read, its kept time with it
      && held.seen[2][0] === "Foul Guy (GSW) — 4th foul, Q3 3:40" && held.seen[2][1] === "stage foul 4"                  // a later 4th is a new card with its own clock
      && held.seen[3][0] === held.seen[2][0] && held.seen[4][0] === held.seen[2][0] && held.seen[5][0] === held.seen[2][0]
      && held.seen[6][0] === "Foul Guy (GSW) — 5th foul, Q4 0:31" && held.t5[1] === 3 * 720 + (720 - 31)
      && fast.seen[0][0] === null && fast.seen[2][0] === "Foul Guy (GSW) — 4th foul, Q3 3:40"                              // ?cchold=off: the first read
      && lower[0] === "Foul Guy (GSW) — 4th foul, Q2 6:00" && lower[1] === lower[0] && /^Foul Guy \(GSW\) — 3rd foul, Q2 /.test(lower[2] || "") && held.v >= 117,
      "bridge v117 (NBA Live's note of 12/23 on v116, pasted by the user: Barrett's \"4th foul\" card up for 25 minutes while his box score had 3): a foul card whose count the box score has taken back stands on the first such read and, on the second in a row, comes down with the time kept for it, or is written again with the lower count when that is still foul trouble; a later foul of that number is a new card with its own clock; one low read between two that agree changes nothing; ?cchold=off acts on the first read",
      JSON.stringify({ held, fast: fast.seen.slice(0, 3), lower }));
  }
  // v78 (the user, 12/8: "ping once a lead is slipping"; "when the lead is cut by 70 percent"): no card while a lead is built
  ok(![...t6.cards.keys()].some((k) => /^cc-lead-/.test(k)), "bridge v78: a 20-point lead being built gets no card (v10 to v77: 📊 LEAD CONTEXT)", [...t6.cards.keys()].filter((k) => /^cc-lead-/.test(k)).join());
  {
    // GSW go up 26 (60-40, then 66-40). HOU cut it to 7 (cut by 73%): the card. Down to 2, back to 6: the card follows and
    // remembers the 2. Back to 13 (half of 26): it comes down. Cut to 7 again: back up. A 20-point lead cut to 7 (65%) gets
    // none; cut to 6 (70%) does. At the final the card ends ("held on"), or gives way to the lead-lost card.
    const gL = { id: "gL", status: "live", period: 2, clock: "8:00", away: { tricode: "GS", score: 60, linescores: [] }, home: { tricode: "HOU", score: 40, linescores: [] }, plays: [], boxscore: { away: [], home: [] } };
    const tL = run({ games: [gL] }); await flush();
    const step = async (away, home, o = {}) => { Object.assign(gL, o); gL.away.score = away; gL.home.score = home; tL.ctx.runAlertChecks(); await flush(); return tL.cards.get("cc-lead-slip-gL-GSW"); };
    const at20 = await step(60, 40), at26 = await step(66, 40), mid = await step(66, 55), at7 = await step(66, 59);
    const at2 = await step(66, 64), at6 = await step(70, 64), at13 = await step(77, 64), again = await step(77, 70);
    // v110 (the same-day sweep of 12/22; the user: "Go"): the lead card's "(the most in the NBA)" counts tonight's other finals
    let v110Lead = null;
    {
      const mk = () => ({ id: "gL9", status: "live", period: 2, clock: "8:00", away: { tricode: "GS", score: 62, linescores: [] }, home: { tricode: "HOU", score: 40, linescores: [] }, plays: [], boxscore: { away: [], home: [] } });
      const bos = { id: "gB9", status: "final", period: 4, clock: "0:00", away: { tricode: "BOS", score: 98, linescores: [30, 30, 20, 18], biggestLead: 21 }, home: { tricode: "MIA", score: 104, linescores: [20, 22, 30, 32], biggestLead: 6 }, plays: [], boxscore: { away: [], home: [] } };
      const one = async (games) => { const r = run({ games }); await flush(); r.ctx.runAlertChecks(); await flush(); games[0].home.score = 56; r.ctx.runAlertChecks(); await flush(); const c = r.cards.get("cc-lead-slip-gL9-GSW"); return c ? c.text : null; };
      v110Lead = { alone: await one([mk()]), withBos: await one([mk(), bos]) };
    }
    // v111 (the reload replays of 12/22; the user, 12/23: "Go"): a game's biggest leads come back after a reload of NBA Live
    let v111 = null;
    {
      const ls = {}, store = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
      const mk = (o) => ({ id: "gL8", status: "live", period: 2, clock: "8:00", away: { tricode: "GS", score: 62, linescores: [] }, home: { tricode: "HOU", score: 40, linescores: [] }, plays: [], boxscore: { away: [], home: [] }, ...o });
      const r1 = run({ games: [mk()], extra: { localStorage: store } }); await flush(); r1.ctx.runAlertChecks(); await flush(); r1.ctx.GAMES[0].home.score = 56; r1.ctx.runAlertChecks(); await flush();
      const before = (r1.cards.get("cc-lead-slip-gL8-GSW") || {}).text || null, kept = JSON.parse(ls["cc-bridge-leads"] || "{}");
      const fin = mk({ status: "final", period: 4, clock: "0:00", away: { tricode: "GS", score: 110, linescores: [30, 32, 24, 24] }, home: { tricode: "HOU", score: 104, linescores: [20, 20, 32, 32] } });
      const r2 = run({ games: [fin], extra: { localStorage: store } }); await flush(); r2.ctx.runAlertChecks(); await flush(); r2.ctx.runAlertChecks(); await flush();
      const after = r2.cards.get("cc-lead-slip-gL8-GSW"), mem = r2.ctx.CC_BRIDGE.state.maxLead.gL8;
      v111 = { before, kept: kept.games && kept.games.gL8, mem, after: after ? [after.ended ? "ended" : "open", after.text] : null };
    }
    ok(v111.before && /^HOU have cut a 22-point GSW lead to 6/.test(v111.before) && v111.kept && v111.kept.away === 22 && v111.mem && v111.mem.away >= 22
      && v111.after && /held on to beat HOU 110-104 after leading by 22/.test(v111.after[1]),
      "bridge v111: a game's biggest leads are kept in the browser, so after a reload of NBA Live the lead card ends in the final's words (\"held on … after leading by 22\") and does not keep its live ones",
      JSON.stringify(v111));
    ok(v110Lead.alone && / this season \(the most in the NBA\)/.test(v110Lead.alone) && v110Lead.withBos && / this season \(tied for the most in the NBA\)/.test(v110Lead.withBos),
      "bridge v110: the lead card's league claim counts tonight's other finals (Boston losing after a 21-point lead the same night makes Golden State's one lost 20-point lead a tie, not \"the most in the NBA\")",
      JSON.stringify(v110Lead));
    ok(!at20 && !at26 && !mid && at7?.icon === "📉 LEAD SLIPPING" && at7.type === "clutch"
      && at7.text === "HOU have cut a 26-point GSW lead to 7 (8:00 left in the 2nd quarter) · GSW haven't lost a 25-point lead this season · HOU haven't come back from 25 down this season · no NBA team has come back from 25+ down this season (174 games)"
      && at7.statLine === "26 LED BY · +7 NOW" && at7.sub === "Command Center"
      && /^HOU have cut a 26-point GSW lead to 2 \(8:00 left/.test(at2?.text || "") && /^HOU have cut a 26-point GSW lead to 6 \(8:00 left in the 2nd quarter; it was down to 2\) · /.test(at6?.text || "")
      && !at13 && /^HOU have cut a 26-point GSW lead to 7 \(/.test(again?.text || ""),
      "bridge v78: a lead of 20+ cut by 70% gets a card (not at 26-15), which follows the lead down, comes down once the lead is back to half its biggest, and comes back if it slips again",
      JSON.stringify({ at7, at2: at2?.text, at6: at6?.text, at13: !!at13, again: again?.text }));
    const g20 = { ...gL, id: "g20", away: { tricode: "GS", score: 60, linescores: [] }, home: { tricode: "HOU", score: 40, linescores: [] } }, t20 = run({ games: [g20] }); await flush(); t20.ctx.runAlertChecks(); await flush();
    g20.home.score = 53; t20.ctx.runAlertChecks(); await flush(); const cut65 = t20.cards.get("cc-lead-slip-g20-GSW");
    g20.home.score = 54; t20.ctx.runAlertChecks(); await flush(); const cut70 = t20.cards.get("cc-lead-slip-g20-GSW");
    g20.home.score = 62; t20.ctx.runAlertChecks(); await flush(); const erased = t20.cards.get("cc-lead-slip-g20-GSW");
    g20.away.score = 62; t20.ctx.runAlertChecks(); await flush(); const tied = t20.cards.get("cc-lead-slip-g20-GSW");
    ok(!cut65 && /^HOU have cut a 20-point GSW lead to 6 \(8:00 left in the 2nd quarter\) · GSW have lost a 20-point lead once this season \(the most in the NBA\) \(last: 22-point lead vs MIL 11\/3, 108-112\) · HOU haven't come back from 20 down this season · NBA teams have come back from 20\+ down once in 174 games this season$/.test(cut70?.text || "")
      && erased?.icon === "📉 LEAD ERASED" && /^HOU have erased a 20-point GSW lead and lead by 2 \(8:00 left in the 2nd quarter\) · /.test(erased.text) && erased.statLine === "20 LED BY · -2 NOW"
      && /^HOU have erased a 20-point GSW lead: tied 62-62 \(8:00 left in the 2nd quarter; HOU led by 2\) · /.test(tied?.text || ""),
      "bridge v78: a 20-point lead cut to 7 (65%) gets no card, cut to 6 (70%) does, with the season's leads of 20+ lost and won back; erased and tied say so",
      JSON.stringify([!!cut65, cut70?.text, erased?.text, tied?.text]));
    // the final: GSW (cut to 2) win 101-95: the card ends; a team whose slipping lead is lost gets the lead-lost card instead
    await step(101, 95, { status: "final", period: 4, clock: "0:00" });
    const held = tL.cards.get("cc-lead-slip-gL-GSW");
    Object.assign(g20, { status: "final", period: 4, clock: "0:00" }); g20.away.score = 100; g20.home.score = 104; t20.ctx.runAlertChecks(); await flush(); t20.ctx.runAlertChecks(); await flush();
    ok(held?.ended && held.text === "GSW held on to beat HOU 101-95 after leading by 26 (cut to 2)" && /^GSW lost a 20-point lead to HOU · /.test(t20.cards.get("cc-blown-g20-GSW")?.text || "") && !t20.cards.get("cc-lead-slip-g20-GSW"),
      "bridge v78: at the final a slipping-lead card ends (\"held on to beat\") when the team wins, and comes down for the lead-lost card when it loses", JSON.stringify([held, t20.cards.get("cc-blown-g20-GSW")?.text, !!t20.cards.get("cc-lead-slip-g20-GSW")]));
    // a v77 build-up card still on the panel comes down
    const gO = { ...gL, id: "gO", status: "live", period: 2, clock: "8:00", away: { tricode: "GS", score: 60, linescores: [] }, home: { tricode: "HOU", score: 40, linescores: [] } }, tO = run({ games: [gO] }); await flush();
    tO.cards.set("cc-lead-gO-GSW", { icon: "📊 LEAD CONTEXT", text: "old" }); tO.ctx.runAlertChecks(); await flush();
    ok(!tO.cards.has("cc-lead-gO-GSW"), "bridge v78: a 📊 LEAD CONTEXT card left from v77 comes down");
  }
  {
    // v67 (the user, 12/6: "no way this is true"): ORL @ CLE, Orlando up 16 in the 4th and winning 118-105. One update at the
    // final has Orlando's score missing: no lead is taken from it and nobody is taken for the loser. A real lost lead still cards.
    const mk = (id, over = {}) => ({ id, status: "live", period: 4, clock: "6:00", away: { tricode: "ORL", score: 104, linescores: [] }, home: { tricode: "CLE", score: 88, linescores: [] }, plays: [], boxscore: { away: [], home: [] }, ...over });
    for (const [name, bad] of [["0", 0], ["missing", undefined], ["empty", ""]]) {
      const gZ = mk("gZ" + name), tZ = run({ games: [gZ] }); await flush(); tZ.ctx.runAlertChecks(); await flush();
      Object.assign(gZ, { status: "final", clock: "0:00", away: { ...gZ.away, score: bad }, home: { ...gZ.home, score: 105 } }); tZ.ctx.runAlertChecks(); await flush();
      const during = [...tZ.cards.keys()].filter((k) => /^cc-blown-|^cc-lead-/.test(k));
      Object.assign(gZ, { away: { ...gZ.away, score: 118 } }); tZ.ctx.runAlertChecks(); await flush();
      const after = [...tZ.cards.keys()].filter((k) => /^cc-blown-/.test(k));
      ok(!during.length && !after.length, `bridge v67: an update with Orlando's score ${name} at the final (Cleveland 105) is not read: no "CLE lost a 105-point lead", no "ORL lost a 16-point lead", then or once the score is back (118-105)`, JSON.stringify({ during, after: after.map((k) => tZ.cards.get(k).text) }));
    }
    const gD = mk("gD"), tD = run({ games: [gD] }); await flush(); tD.ctx.runAlertChecks(); await flush();
    Object.assign(gD, { away: { ...gD.away, score: 97 } }); tD.ctx.runAlertChecks(); await flush();      // 7 below what was seen: not read
    Object.assign(gD, { status: "final", clock: "0:00", away: { ...gD.away, score: 108 }, home: { ...gD.home, score: 111 } }); tD.ctx.runAlertChecks(); await flush();
    const real = tD.cards.get("cc-blown-gD-ORL");
    ok(real && /^ORL lost a 16-point 4th-quarter lead to CLE/.test(real.text) && !tD.cards.get("cc-blown-gD-CLE"),
      "bridge v67: a score that goes down by 7 is skipped and the lead seen before it stands; a real 16-point 4th-quarter lead lost still gets its card", real && real.text);
    const gT = mk("gT", { period: 1, clock: "9:00", away: { tricode: "ORL", score: 9, linescores: [] }, home: { tricode: "CLE", score: 0, linescores: [] } }), tT = run({ games: [gT] }); await flush(); tT.ctx.runAlertChecks(); await flush();
    Object.assign(gT, { status: "final", period: 4, clock: "0:00", away: { ...gT.away, score: 99 }, home: { ...gT.home, score: 120 } }); tT.ctx.runAlertChecks(); await flush();
    ok(![...tT.cards.keys()].some((k) => /^cc-blown-/.test(k)), "bridge v67: a 9-0 start in the 1st quarter is an ordinary score (read, and no lead of 9 is called lost at the final)");
    // v68 (the 12/7 stress audit): Orlando leads by 12 in the 4th. One read shows Cleveland 5 lower than it has already
    // shown (inside v67's allowance), which would make the lead 17. The lead is not measured from that read.
    const lowered = (drop) => { const g = mk("gL" + drop, { away: { tricode: "ORL", score: 104, linescores: [] }, home: { tricode: "CLE", score: 92, linescores: [] } }), t = run({ games: [g] }); return { g, t }; };
    const L5 = lowered(5); await flush(); L5.t.ctx.runAlertChecks(); await flush();
    Object.assign(L5.g, { home: { ...L5.g.home, score: 87 } }); L5.t.ctx.runAlertChecks(); await flush();
    Object.assign(L5.g, { status: "final", clock: "0:00", away: { ...L5.g.away, score: 108 }, home: { ...L5.g.home, score: 111 } }); L5.t.ctx.runAlertChecks(); await flush();
    const L0 = lowered(0); await flush(); L0.t.ctx.runAlertChecks(); await flush();
    Object.assign(L0.g, { away: { ...L0.g.away, score: 109 } }); L0.t.ctx.runAlertChecks(); await flush();   // a real 17-point lead (109-92)
    Object.assign(L0.g, { status: "final", clock: "0:00", away: { ...L0.g.away, score: 110 }, home: { ...L0.g.home, score: 111 } }); L0.t.ctx.runAlertChecks(); await flush();
    ok(![...L5.t.cards.keys()].some((k) => /^cc-blown-/.test(k)) && /^ORL lost a 17-point 4th-quarter lead to CLE/.test((L0.t.cards.get("cc-blown-gL0-ORL") || {}).text || ""),
      "bridge v68: a read in which a side has fewer points than it has already shown doesn't set the biggest lead (a 12-point lead read as 17 for one update is not 'ORL lost a 17-point lead'); a real 17-point lead lost still gets its card",
      JSON.stringify([[...L5.t.cards.keys()], (L0.t.cards.get("cc-blown-gL0-ORL") || {}).text]));
  }
  ok(c6("cc-in-55-g5") && c6("cc-in-55-g5").text === "Sixth Man (GSW) hasn't played yet · usually checks in by Q1 7:00 (median of 9 games off the bench)" && !c6("cc-in-56-g5") && !c6("cc-in-58-g5") && !c6("cc-in-59-g5"),
    "bridge 0.59.1, v62: a regular reserve 3+ minutes past his usual first check-in gets a card (Questionable doesn't stop it); not one who rarely plays, not one under 17 minutes a game, not one tonight's injury report lists as Out (the user, 12/5: \"Anyone on the injury report as out shouldn't appear\")", c6("cc-in-55-g5") && c6("cc-in-55-g5").text);
  const t8 = run({ games: [{ id: "g8", status: "pre", away: { tricode: "GS", score: 0 }, home: { tricode: "HOU", score: 0 }, boxscore: { away: [], home: [] } }] }); await flush(); t8.ctx.runAlertChecks(); await flush();
  ok(t8.cards.get("cc-foulwatch-g8") && t8.cards.get("cc-foulwatch-g8").text === "Foul Guy (GSW) early foul trouble in 9 of 13, fouled out 1x",
    "bridge 0.59.1: before tip-off, a foul-watch card for a regular in early foul trouble in half his games", t8.cards.get("cc-foulwatch-g8") && t8.cards.get("cc-foulwatch-g8").text);
  // The clock in a foul card is when it first fired; then the game goes final with GSW's lead lost.
  Object.assign(g5, { clock: "2:00" }); t6.ctx.runAlertChecks(); await flush();
  ok(/3rd foul, Q2 8:00/.test(c6("cc-ft-52-g5").text), "bridge v5: a foul card keeps the time it fired", c6("cc-ft-52-g5").text);
  Object.assign(g5, { status: "final", period: 4, away: { ...g5.away, score: 100 }, home: { ...g5.home, score: 104 } });
  g5.boxscore.home.push(qp("61", { name: "Third Half", pf: 6, pts: 8, min: 20 }));
  t6.ctx.runAlertChecks(); await flush();
  ok(c6("cc-blown-g5-GSW") && c6("cc-blown-g5-GSW").text === "GSW lost a 20-point lead to HOU · their 2nd lost lead of 20+ this season" && /GSW: 2nd lost lead of 20\+ this season<\/div><div class="alert-back-play">HOU: 1st comeback from 20\+ down this season/.test(c6("cc-blown-g5-GSW").backHtml) /* v124: the other side's count is on the back */ && c6("cc-fo-61-g5") && /fouled out · his first foul-out this season/.test(c6("cc-fo-61-g5").text),
    "bridge v5/v10: at the final, a lead lost, counted at its own size (from the biggest lead seen), and a foul-out", [c6("cc-blown-g5-GSW"), c6("cc-fo-61-g5")].map((c) => c && c.text).join(" | "));
  // Not out for the 3rd: a starter who opens the 3rd in 10 of 10 starts, 1:00 into it.
  const g6 = { id: "g6", status: "live", period: 3, clock: "11:00", away: { tricode: "GS", score: 50, linescores: [] }, home: { tricode: "HOU", score: 52, linescores: [] }, plays: [{ badge: "fg", playerId: "40", qtr: "Q3", clock: "11:40" }],
    boxscore: { away: [qp("53", { name: "Half Out", min: 18 })], home: [] } };
  const t7 = run({ games: [g6], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(), home: new Set() }) } }); await flush(); t7.ctx.runAlertChecks(); await flush();
  ok(t7.cards.get("cc-ret-53-g6-h2") && /didn't start the 3rd quarter · he opened the 3rd in 10 of 10 starts this season/.test(t7.cards.get("cc-ret-53-g6-h2").text) && [...t7.cards.keys()].every((k) => /^cc-(ret|ft|fo|sq|sh|tq|lead|blown)-/.test(k)),
    "bridge v5: a starter not out for the 3rd gets a card, even on another night than the Watch List's (only season facts then)", [...t7.cards.keys()].join(" "));
  t7.ctx.computeOnCourt = () => ({ away: new Set(["53"]), home: new Set() }); g6.clock = "9:30"; t7.ctx.runAlertChecks(); await flush();
  const back7 = t7.cards.get("cc-ret-53-g6-h2");
  t7.ctx.computeOnCourt = () => ({ away: new Set(), home: new Set() }); g6.clock = "9:00"; t7.ctx.runAlertChecks(); await flush();
  ok(back7 && back7.ended && /^Half Out \(GSW\) is back in, Q3 9:30 · didn't start the 3rd quarter/.test(back7.text) && t7.cards.get("cc-ret-53-g6-h2").ended,
    "bridge 0.61: a rotation card ends when he checks back in, and doesn't come back", back7 && back7.text);
  // v123 (the user, 12/26, of John Collins's two bench cards live on top of the panel in the 3rd quarter: "yes to both"): the first-half
  // card ends when the plays reach the 3rd quarter and the 3rd-quarter card when they reach the 4th, each with the words it had.
  { const g6b = JSON.parse(JSON.stringify({ ...g6, id: "g6b", clock: "11:00" }));
    const t8 = run({ games: [g6b], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(), home: new Set() }) } }); await flush(); t8.ctx.runAlertChecks(); await flush();
    const h2 = t8.cards.get("cc-ret-53-g6b-h2"), h2Text = h2?.text, h2Live = h2 && !h2.ended;
    t8.cards.set("cc-ret-53-g6b-h1", { icon: "🔄 STILL ON THE BENCH", text: "Half Out (GSW) hasn't come back in · usually returns by Q2 6:00 (median of 10 starts) · out since Q1 11:27", gameId: "g6b" });
    t8.ctx.runAlertChecks(); await flush(); const h1 = t8.cards.get("cc-ret-53-g6b-h1"), h2Still = !t8.cards.get("cc-ret-53-g6b-h2").ended;
    g6b.period = 4; g6b.clock = "11:30"; g6b.plays.unshift({ badge: "fg", playerId: "40", qtr: "Q4", clock: "11:40" }); t8.ctx.runAlertChecks(); await flush();
    const h2End = t8.cards.get("cc-ret-53-g6b-h2");
    ok(h2Live && h1?.ended === true && /hasn't come back in · usually returns by Q2 6:00/.test(h1.text) && h2Still && h2End?.ended === true && h2End.text === h2Text,
      "bridge v123: a STILL ON THE BENCH card ends once the plays reach the 3rd quarter and a NOT OUT FOR THE 3RD card once they reach the 4th, each keeping its words; the 3rd-quarter card stays live through the 3rd",
      JSON.stringify([h2Live, h1?.ended, h2Still, h2End?.ended, h2End?.text === h2Text])); }
  // v7 (the user, 11/15: LAL @ PHX): a starter who opened the 3rd and sat at 6:53 isn't "not out for the 3rd"; one the
  // play-by-play hasn't shown in the 3rd at all still is; and a starter on his second rest isn't "still on the bench".
  {
    const g7 = { id: "g7", status: "live", period: 3, clock: "6:50", away: { tricode: "GS", score: 63, linescores: [] }, home: { tricode: "HOU", score: 81, linescores: [] },
      plays: [{ badge: "sub", playerId: "56", playerOutId: "53", qtr: "Q3", clock: "6:53" }, { badge: "fg", playerId: "40", qtr: "Q3", clock: "9:15" }, { badge: "sub", playerId: "53", playerOutId: "56", qtr: "Q3", clock: "12:00" }],
      boxscore: { away: [qp("53", { name: "Half Out", min: 20 }), qp("50", { name: "Sits Long", min: 16 })], home: [] } };
    flowData = { season: "2026-27", games: 12, quarters: [], halves: [], teamQuarters: [], fouls: {}, leads: {},
      rotation: { "53": { name: "Half Out", team: "GSW", gp: 10, starts: 10, open3: 10, back: 720, n: { back: 9 } }, "50": { name: "Sits Long", team: "GSW", gp: 10, starts: 10, open3: 10, back: 720, n: { back: 9 } } } };
    const t8 = run({ games: [g7], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(), home: new Set() }) } }); await flush(); t8.ctx.runAlertChecks(); await flush();
    const g8 = { id: "g8", status: "live", period: 2, clock: "4:00", away: { tricode: "GS", score: 40, linescores: [] }, home: { tricode: "HOU", score: 41, linescores: [] },
      plays: [{ badge: "sub", playerId: "56", playerOutId: "53", qtr: "Q2", clock: "5:00" }, { badge: "sub", playerId: "53", playerOutId: "56", qtr: "Q2", clock: "9:00" }, { badge: "sub", playerId: "56", playerOutId: "53", qtr: "Q1", clock: "4:00" }, { badge: "sub", playerId: "57", playerOutId: "50", qtr: "Q1", clock: "4:00" }],
      boxscore: { away: [qp("53", { name: "Half Out", min: 14 }), qp("50", { name: "Sits Long", min: 8 })], home: [] } };
    const t9 = run({ games: [g8], date: "20261110", extra: { computeOnCourt: () => ({ away: new Set(), home: new Set() }) } }); await flush(); t9.ctx.runAlertChecks(); await flush();
    ok(!t8.cards.get("cc-ret-53-g7-h2") && /^Sits Long \(GSW\) didn't start the 3rd quarter/.test(t8.cards.get("cc-ret-50-g7-h2")?.text || "")
      && !t9.cards.get("cc-ret-53-g8-h1") && /^Sits Long \(GSW\) hasn't come back in/.test(t9.cards.get("cc-ret-50-g8-h1")?.text || ""),
      "bridge v7 (0.72.1): a starter who opened the 3rd and then sat isn't carded \"didn't start the 3rd\"; one on his second rest isn't \"hasn't come back in\"; the real cases still are", [...t8.cards.keys(), ...t9.cards.keys()].join(" "));
  }
  // v15 (0.79): a player who hasn't left the game, from 5:00 left; a half, from 2:00 left; a rare game state.
  {
    flowData = { season: "2026-27", games: 197, quarters: [], halves: [], teamQuarters: [], fouls: {}, leads: {}, rotation: {},
      full: { halves: [{ id: "9", name: "Max Christie", team: "DAL", h: 2, date: "2026-10-23", gameId: "old" }], games: [], fives: [] } };
    const mk = (o) => ({ id: "gi", status: "live", period: 4, clock: "4:30", away: { tricode: "GS", score: 100, linescores: [] }, home: { tricode: "HOU", score: 98, linescores: [] },
      plays: [{ badge: "rebound", qtr: "Q4", clock: "5:40" }, { badge: "sub", playerId: "72", playerOutId: "71", qtr: "Q3", clock: "12:00" }, { badge: "sub", playerId: "71", playerOutId: "72", qtr: "Q2", clock: "6:00" }, { badge: "fg", playerId: "73", qtr: "Q3", clock: "8:00" }, { badge: "sub", playerId: "73", playerOutId: "74", qtr: "Q2", clock: "3:00" }],
      boxscore: { away: [qp("70", { name: "Iron Man", min: 43, pts: 31 }), qp("72", { name: "Sat Once", min: 37 }), qp("75", { name: "Box Says Less", min: 30 }), qp("73", { name: "Second Half", min: 25, starter: false })], home: [] }, ...o });
    const court = { away: new Set(["70", "72", "75", "73"]), home: new Set() };
    const early = mk({ clock: "5:30" });
    const tE = run({ games: [early], date: "20261110", extra: { computeOnCourt: () => court } }); await flush(); tE.ctx.runAlertChecks(); await flush();
    const gi = mk({});
    const tI = run({ games: [gi], date: "20261110", extra: { computeOnCourt: () => court } }); await flush(); tI.ctx.runAlertChecks(); await flush();
    const iron = tI.cards.get("cc-iron-70-gi");
    ok(![...tE.cards.keys()].some((k) => /^cc-iron/.test(k)) && iron && iron.icon === "🦾 HASN'T LEFT THE GAME" && iron.text === "Iron Man (GSW) has played every second so far (43:30) · nobody has played a full game this season (197 games)"
      && !tI.cards.get("cc-iron-72-gi") && !tI.cards.get("cc-iron-75-gi") && !tI.cards.get("cc-iron-73-gi"),
      "bridge v15: a starter with no substitution out gets a card from 5:00 left in the 4th (not at 5:30; not one who sat, nor one whose box minutes disagree)", [...tI.cards.entries()].filter(([k]) => /iron/.test(k)).map(([k, c]) => k + ": " + c.text).join(" | "));
    gi.plays.unshift({ badge: "rebound", qtr: "Q4", clock: "1:35" }); gi.clock = "1:30"; tI.ctx.runAlertChecks(); await flush();
    const half = tI.cards.get("cc-ironh-73-gi-2");
    ok(half && half.text === "Second Half (GSW) has played the whole second half so far (22:30) · 1 full half by any player this season (last: Max Christie, 10/23)" && !tI.cards.get("cc-ironh-70-gi-2") && !tI.cards.get("cc-ironh-72-gi-2"),
      "bridge v15: from 2:00 left in a half, a player who has played all of it (a reserve who opened the 3rd); not the one with a full-game card, nor one who came in during the half", half && half.text);
    gi.plays.unshift({ badge: "sub", playerId: "76", playerOutId: "73", qtr: "Q4", clock: "1:10" }); gi.clock = "1:00";
    tI.ctx.computeOnCourt = () => ({ away: new Set(["70", "72", "75"]), home: new Set() }); tI.ctx.runAlertChecks(); await flush();
    ok(tI.cards.get("cc-ironh-73-gi-2").ended && /^Second Half \(GSW\) came out at Q4 1:10 · he had played all of the second half until then$/.test(tI.cards.get("cc-ironh-73-gi-2").text) && !tI.cards.get("cc-iron-70-gi").ended,
      "bridge v15: the card ends when he comes out", tI.cards.get("cc-ironh-73-gi-2").text);
    Object.assign(gi, { status: "final", clock: "0:00" }); gi.boxscore.away[0].min = 48; tI.ctx.runAlertChecks(); await flush();
    ok(tI.cards.get("cc-iron-70-gi").icon === "🦾 FULL GAME" && tI.cards.get("cc-iron-70-gi").text === "Iron Man (GSW) played every second of the game (48 minutes) · the first full game by any player this season (197 games before tonight)",
      "bridge v15: at the final, a player who never came out has a full game", tI.cards.get("cc-iron-70-gi").text);
    // A feed with no substitutions at all says nothing.
    const bare = mk({ id: "gb", plays: [{ badge: "fg", playerId: "70", qtr: "Q4", clock: "5:00" }] });
    const tB = run({ games: [bare], date: "20261110", extra: { computeOnCourt: () => court } }); await flush(); tB.ctx.runAlertChecks(); await flush();
    // A rare game state: down 11 in overtime.
    tonightData.situations = [{ id: "ot-down-10", when: { ot: true, minDown: 10 }, text: "teams down 10+ in overtime are 1-180 over the last 29 seasons", asOf: "2026-03-26" }];
    const ot = mk({ id: "go", period: 5, clock: "2:00", away: { tricode: "GS", score: 120, linescores: [] }, home: { tricode: "HOU", score: 109, linescores: [] } });
    const close = mk({ id: "gc", period: 5, clock: "2:00", away: { tricode: "GS", score: 120, linescores: [] }, home: { tricode: "HOU", score: 112, linescores: [] } });
    const tO = run({ games: [ot, close], date: "20261109", extra: { computeOnCourt: () => court } }); await flush(); tO.ctx.runAlertChecks(); await flush();
    delete tonightData.situations;
    const sit = tO.cards.get("cc-sit-ot-down-10-go");
    ok(![...tB.cards.keys()].some((k) => /^cc-iron/.test(k)) && sit && sit.icon === "🧮 ALMOST NEVER" && sit.text === "HOU trail GSW by 11 in overtime · teams down 10+ in overtime are 1-180 over the last 29 seasons" && sit.sub === "Command Center · looked up 3/26/26, not counted since" && !tO.cards.get("cc-sit-ot-down-10-gc"),
      "bridge v15: no play-by-play substitutions, no iron-man card; a team down 10+ in overtime gets the looked-up record (not at 8 down)", sit && sit.text + " // " + sit.sub);
    // v124 (the user, 12/30, of "PHI have 91, SAC have 48 · one game of 37,964 … has had the road team score 100 before the home
    // team had 50" still live with Sacramento at 64: "i think the almost never alert got stuck on active when the kings got to 50")
    {
      const road = { id: "road-100-before-50", when: { roadMin: 90, homeMax: 49 }, end: { roadAt: 100, homeAt: 50 }, text: "one game of about 38,500 since 1996-97 has had the road team score 100 before the home team had 50", asOf: "2026-12-29" };
      tonightData.situations = [road, { id: "ot-down-10", when: { ot: true, minDown: 10 }, end: { final: true }, text: "teams down 10+ in overtime are 1-182 over the last 30 seasons", asOf: "2026-12-28" }];
      const gA = mk({ id: "gra", period: 3, clock: "2:48", away: { tricode: "PHI", score: 91, linescores: [] }, home: { tricode: "SAC", score: 48, linescores: [] } });
      const gB = mk({ id: "grb", period: 3, clock: "2:48", away: { tricode: "PHI", score: 91, linescores: [] }, home: { tricode: "SAC", score: 48, linescores: [] } });
      const gO = mk({ id: "gro", period: 5, clock: "2:00", away: { tricode: "GS", score: 120, linescores: [] }, home: { tricode: "HOU", score: 109, linescores: [] } });
      const tR = run({ games: [gA, gB, gO], date: "20261109", extra: { computeOnCourt: () => court } }); await flush(); tR.ctx.runAlertChecks(); await flush();
      const up = ["gra", "grb"].map((g) => tR.cards.get("cc-sit-road-100-before-50-" + g)), upText = up[0]?.text, live0 = up.every((c) => c && !c.ended);
      gA.home.score = 50; gA.clock = "2:26";                      // Sacramento gets to 50 first: settled, it did not happen
      gB.away.score = 100; gB.clock = "0:30";                     // the other game: Philadelphia gets to 100 with Sacramento at 48
      Object.assign(gO, { status: "final", clock: "0:00" }); gO.home.score = 112;   // Houston, down 11 in overtime, loses
      tR.ctx.runAlertChecks(); await flush(); tR.ctx.runAlertChecks(); await flush();
      const no = tR.cards.get("cc-sit-road-100-before-50-gra"), yes = tR.cards.get("cc-sit-road-100-before-50-grb"), otEnd = tR.cards.get("cc-sit-ot-down-10-gro");
      gA.home.score = 64; gA.away.score = 115; tR.ctx.runAlertChecks(); await flush();
      const noLater = tR.cards.get("cc-sit-road-100-before-50-gra");
      delete tonightData.situations;
      ok(live0 && upText === "PHI have 91, SAC have 48 · " + road.text && no.ended === true && no.text === "SAC reached 50 with PHI at 91 · it did not happen" && noLater.text === no.text
        && yes.icon === "🧮 IT HAPPENED" && !yes.ended && yes.text === "PHI reached 100 with SAC at 48 · before tonight: " + road.text
        && otEnd.ended === true && otEnd.text === "HOU lost after trailing by 11 in overtime",
        "bridge v124: an ALMOST NEVER card ends when its question is settled: the home team gets to 50 first (it did not happen), a team down 10+ in overtime at the final (lost); the road team getting to 100 first changes the card to IT HAPPENED; nothing later rewrites an ended one",
        JSON.stringify({ live0, upText, no, yes: yes && [yes.icon, yes.text, yes.ended], otEnd, noLater: noLater && noLater.text }));
    }
    flowData = null;
  }
  // v8 (0.72.2; the user, 11/15: Josh Green, 4 starts in 11 games, carded for a 4th foul off the bench): foul trouble only
  // for tonight's starters, players who start half their games or more, and players at 25.0 minutes a game or more.
  {
    flowData = { season: "2026-27", games: 12, quarters: [], halves: [], teamQuarters: [], fouls: {}, leads: {},
      rotation: { "70": { name: "Usual Starter", team: "GSW", gp: 10, starts: 6, mpg: 24 }, "71": { name: "Big Minutes", team: "GSW", gp: 10, starts: 0, mpg: 26.3 }, "72": { name: "Spot Starter", team: "GSW", gp: 11, starts: 4, mpg: 21.5 },
        "75": { name: "Spot Start Tonight", team: "GSW", gp: 16, starts: 1, mpg: 18 }, "76": { name: "Regular Starter", team: "GSW", gp: 13, starts: 13, mpg: 21 } } };
    const gA = { id: "gA", status: "live", period: 3, clock: "9:14", away: { tricode: "GS", score: 67, linescores: [] }, home: { tricode: "HOU", score: 67, linescores: [] }, plays: [],
      boxscore: { away: [qp("70", { name: "Usual Starter", starter: false, pf: 4 }), qp("71", { name: "Big Minutes", starter: false, pf: 4 }), qp("72", { name: "Spot Starter", starter: false, pf: 4, min: 14 }),
        qp("73", { name: "New Guy", starter: false, pf: 4, min: 18 }), qp("74", { name: "Starts Tonight", pf: 4 }), qp("75", { name: "Spot Start Tonight", pf: 4 }), qp("76", { name: "Regular Starter", pf: 4 })], home: [] } };
    const tA = run({ games: [gA], date: "20261110" }); await flush(); tA.ctx.runAlertChecks(); await flush();
    const ft = (id) => !!tA.cards.get("cc-ft-" + id + "-gA");
    ok(ft("70") && ft("71") && ft("76") && !ft("74") && !ft("75") && !ft("72") && !ft("73"),
      "bridge v8 (0.72.2), v62: foul trouble for a usual starter (on or off the bench tonight, 21 minutes a game included) and a 25-minute reserve; not for a spot start tonight (1 of 16, or no history: v62, the user, 12/5: \"spot starts don't count but regular starters do\"), a spot starter off the bench (4 of 11) or a reserve with no history", [...tA.cards.keys()].join(" "));
    flowData = null;
    // A milestone and a record this page showed as reached, then undone by a stat change: the card says so, live and final.
    const gB = { id: "gB", status: "live", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 }, boxscore: { away: [pl("1"), pl("30", { name: "Rec Man", ast: 5 })], home: [] } };
    const tB = run({ games: [gB] }); await flush(); tB.ctx.runAlertChecks(); await flush();
    const first = [tB.cards.get("cc-1-gB-watch")?.icon, tB.cards.get("cc-rec-30-ast-pass")?.icon];
    gB.boxscore.away[0].pts = 9; gB.boxscore.away[1].ast = 2;
    tB.ctx.runAlertChecks(); await flush();
    const live = [tB.cards.get("cc-1-gB-watch"), tB.cards.get("cc-rec-30-ast-pass")];
    gB.status = "final";
    tB.ctx.runAlertChecks(); await flush();
    const fin = [tB.cards.get("cc-1-gB-watch"), tB.cards.get("cc-rec-30-ast-pass")];
    const tC = run({ games: [gB] }); await flush(); tC.ctx.runAlertChecks(); await flush();
    ok(/^🎉/.test(first[0]) && /^🎉/.test(first[1]) && live[0].icon === "↩️ TAKEN BACK" && live[0].text === "P One (LAL) — taken back by a stat change (points tonight 12 → 9): nearing 1,000 points career"
      && live[1].icon === "↩️ TAKEN BACK" && /chasing Old Passer.* · showed as reached earlier tonight; a stat change has taken it back$/.test(live[1].text)
      && fin[0].icon === "↩️ TAKEN BACK" && fin[0].live === false && fin[1].icon === "↩️ TAKEN BACK" && !tC.cards.get("cc-1-gB-watch") && !tC.cards.get("cc-rec-30-ast-pass"),
      "bridge v8 (0.72.2): a milestone and a record shown as reached, then undone by a stat change, say 'taken back' (live and after the final); a page opened afterwards shows neither", [first.join(" "), live[0] && live[0].text, live[1] && live[1].text, fin[0] && fin[0].icon].join(" | "));
  }
  // v9 (0.72.3; the user, 11/15): the season cards flip to the season's list with tonight's quarters from every game in
  // it; and while NBA Live's own QUARTER EXPLOSION card is up, the season place rides on that card instead of a second one.
  {
    flowData = { season: "2026-27", games: 188, halves: [], teamQuarters: [], fouls: {}, leads: {}, rotation: {},
      quarters: [q(22, "Jalen Brunson"), q(21, "Franz Wagner"), q(20, "A"), q(18, "B"), q(18, "C"), q(17, "D"), q(17, "E"), q(16, "F"), q(16, "G"), q(16, "H"), q(16, "I")] };
    const mk = () => [
      { id: "gX", status: "live", period: 4, clock: "1:13", away: { tricode: "GS", score: 100, linescores: [] }, home: { tricode: "HOU", score: 99, linescores: [] }, plays: [],
        boxscore: { away: [qp("80", { pts: 30, qtrPts: [5, 3, 3, 19] })], home: [] } },
      { id: "gY", status: "final", away: { tricode: "LAL", score: 110, linescores: [] }, home: { tricode: "ATL", score: 100, linescores: [] }, plays: [],
        boxscore: { away: [qp("81", { pts: 25, qtrPts: [20, 2, 3, 0] })], home: [] } } ];
    const tD = run({ games: mk() }); await flush(); tD.ctx.runAlertChecks(); await flush();
    const own = tD.cards.get("cc-sq-80-4"), other = tD.cards.get("cc-sq-81-1");
    ok(own && own.text === "P80 (GSW) — 19 points in the 4th quarter: the 5th-most in a quarter this season" && own.type === "milestone" /* v60 */
      && /tied for the 3rd-most in a quarter this season/.test(other?.text || "")
      && /This season · points in a quarter/.test(own.backHtml) && /P81 \(LAL\) · 1st vs ATL tonight · <strong>20<\/strong>/.test(own.backHtml)
      && /font-weight:700[^"]*"><span class="abp-time">5\.<\/span> P80 \(GSW\) · 4th vs HOU tonight · <strong>19/.test(own.backHtml) && (own.backHtml.match(/alert-back-play/g) || []).length === 11 && /opacity:\.6">and 3 more at 16<\/div>$/.test(own.backHtml) /* v86: the rows level with the 10th are counted, not dropped */,
      "bridge v9 (0.72.3): a season-best quarter flips to the season's list (10 rows, his in bold), and a 20-point quarter in another game tonight counts in the list and in his place", [own && own.text, other && other.text, own && own.backHtml].join(" | "));
    // NBA Live's own card for the quarter, fired from its checks: it carries the season place; no second card.
    const G2 = mk(); let nbaLive = true;
    const tE = run({ games: G2, extra: { runAlertChecks: function () { if (nbaLive) this.fireStory("qexp-gX-80-4", { type: "streak", icon: "💥 QUARTER EXPLOSION", text: "P80 (GS) — 4th quarter explosion", sub: "", statLine: "19 Q4 PTS", backHtml: "<div class=\"alert-back-title\">🏆 points in a quarter</div>", live: true, gameId: "gX" }); } } });
    await flush(); tE.ctx.runAlertChecks(); await flush();
    const theirs = tE.cards.get("qexp-gX-80-4"), dup = tE.cards.get("cc-sq-80-4");
    nbaLive = false; tE.cards.delete("qexp-gX-80-4");                    // NBA Live dissolves its card two quarters on
    tE.ctx.runAlertChecks(); await flush();
    const mid = tE.cards.get("cc-sq-80-4");
    G2[0].status = "final"; tE.ctx.runAlertChecks(); await flush();
    const end = tE.cards.get("cc-sq-80-4");
    ok(theirs && theirs.icon === "💥 QUARTER EXPLOSION" && theirs.text === "P80 (GS) — 4th quarter explosion" && theirs.sub === "The 5th-most in a quarter this season"
      && /^<div class="alert-back-title">🏆 points in a quarter<\/div><div class="alert-back-title">📅 This season/.test(theirs.backHtml) && !dup && !mid && end && end.live === false && tE.cards.get("cc-sq-81-1"),
      "bridge v9 (0.72.3): NBA Live's quarter card gets the season place and list added (its text, icon and all-time list untouched) and no second card fires; ours waits for the final once NBA Live's is gone", [theirs && theirs.sub, !!dup, !!mid, end && end.text].join(" | "));
    {
      // v90: the same place since 1996-97 on the line the bridge adds to NBA Live's own quarter card
      const keepF = flowData, row = (n) => [n, "Old " + n, "2010-01-0" + (n % 9 + 1), "X"];
      flowData = { ...keepF, quarterTop: { since: "1996-97", through: "2025-26", q: { 1: [], 2: [], 3: [], 4: [22, 21, 19, 18, 17].map(row) }, any: [40, 39, 38, 37, 36].map(row) } };
      const tE2 = run({ games: mk(), extra: { runAlertChecks: function () { this.fireStory("qexp-gX-80-4", { type: "streak", icon: "💥 QUARTER EXPLOSION", text: "P80 (GS) — 4th quarter explosion", sub: "", statLine: "19 Q4 PTS", backHtml: "", live: true, gameId: "gX" }); } } });
      await flush(); tE2.ctx.runAlertChecks(); await flush();
      const sub2 = tE2.cards.get("qexp-gX-80-4")?.sub;
      flowData = keepF;
      ok(sub2 === "The 5th-most in a quarter this season; tied for the 3rd-most in a 4th quarter since 1996-97" && theirs.sub === "The 5th-most in a quarter this season",
        "bridge v90: NBA Live's own quarter card gets the place since 1996-97 after the season place (a 19-point 4th quarter, third among 4th quarters and outside the five best of any quarter, says only the first); without the lists the line is as before", JSON.stringify([sub2, theirs.sub]));
    }
    const tF = run({ games: mk(), extra: { runAlertChecks: function () { this.fireStory("qexp-gX-80-4", { icon: "💥 QUARTER EXPLOSION", text: "x", sub: "", gameId: "gX" }); this.fireStory("other-key", { icon: "A", text: "b", sub: "c" }); } } });
    flowData = null;
    await flush(); tF.ctx.runAlertChecks(); await flush();
    ok(tF.cards.get("qexp-gX-80-4")?.sub === "" && tF.cards.get("other-key")?.sub === "c", "bridge v9: without the season file, and for every other card, NBA Live's cards pass through unchanged");
    // v19: NBA Live's bench card picks up how often a bench has finished ahead of its starters (tonight.json `bench`).
    tonightData.bench = { gp: 394, n: 24, teams: { GSW: { gp: 13, n: 2 }, HOU: { gp: 12, n: 0 } } };
    const tG = run({ games: mk(), extra: { runAlertChecks: function () { this.fireStory("bench-gX-away", { type: "streak", icon: "📋 BENCH IMPACT", text: "GS bench outscoring starters", sub: "", gameId: "gX" }); this.fireStory("bench-gY-away", { icon: "📋 BENCH IMPACT", text: "LAL bench outscoring starters", sub: "", gameId: "gY" }); } } });
    await flush(); tG.ctx.runAlertChecks(); await flush();
    delete tonightData.bench;
    ok(tG.cards.get("bench-gX-away")?.sub === "Command Center · GSW's bench has outscored its starters in 2 of 13 games this season; 24 of 394 team games league-wide" && tG.cards.get("bench-gX-away").text === "GS bench outscoring starters" && tG.cards.get("bench-gY-away")?.sub === "",
      "bridge v19: NBA Live's BENCH IMPACT card says how often that has been the final result, for the team and the league; a team with no count passes through unchanged", JSON.stringify([tG.cards.get("bench-gX-away")?.sub, tG.cards.get("bench-gY-away")?.sub]));
  }
  {
    // v27 (0.141.17; the user, 11/21: "flagging this stuff in real time", "should warn ahead of time", "five or fewer"): rare
    // combinations against every regular-season line since 1993-94 (the real archive), one card a player.
    const zlib = await import("node:zlib");
    const LR = await import(path.join(root, "src", "situations", "linerare.js"));
    const A = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "src", "data", "line-rarity-archive.json.gz"))));
    // A build that already has tonight's game (Big Man's 52-24, game rr1) must not count it against itself.
    rareData = LR.buildRare({ hist: A.hist, top: A.top, rows: [{ pts: 52, reb: 24, ast: 2, fg3m: 1, stl: 2, blk: 2, fga: 30, name: "Big Man", team: "AAA", d: "2026-11-21", gid: "rr1" }], before: "2026-11-22", from: A.from || "1993-94" });
    // 0.211.0 (v47): as the build does, each combination's own start
    for (const [id, f] of Object.entries(A.fromBy || {})) { if (rareData.combos[id]) rareData.combos[id].from = f; else if (id === "few" && rareData.few) rareData.few.from = f; }
    rareRulesText = fs.readFileSync(path.join(root, "docs", "lib", "situations", "linerare.js"), "utf8");
    const Z = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0, min: 30, starter: true };
    const P = (id, name, o) => ({ ...Z, id, name, ...o });
    const team = () => [P("w1", "Big Man", { pts: 52, reb: 24, ast: 2, tpm: 1, stl: 2, blk: 2, fga: 30 }), P("v1", "Verge Man", { pts: 34, reb: 19, ast: 11, tpm: 1, fga: 20 }),
      P("q1", "Quick One", { pts: 40, reb: 4, ast: 5, tpm: 3, fga: 13 }), P("o1", "Plain Guy", { pts: 31, reb: 9, ast: 7, tpm: 3, fga: 22 }), P("o2", "Filler", { pts: 8, reb: 3, ast: 2, fga: 7 })];
    const gm = (o = {}) => [{ id: "rr1", status: "live", period: 3, clock: "5:00", away: { tricode: "AAA", score: 100 }, home: { tricode: "BBB", score: 96 }, boxscore: { away: team(), home: [P("h1", "Home Guy", { pts: 10 })] }, ...o }];
    const rare = (r) => Object.fromEntries([...r.cards].filter(([k]) => k.startsWith("cc-rare-")).map(([k, c]) => [k.replace("cc-rare-rr1-", ""), c]));
    const go = async (games) => { const r = run({ games }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
    // v49 (0.216.0): a rotation player passes his best season's total tonight (tonight.json `seasonBest`)
    tonightData.seasonBest = [{ id: "o2", name: "Filler", team: "AAA", stat: "blk", label: "blocks", now: 5, need: 1, games: 21, best: { season: "2025-26", total: 5, g: 67 } },
      { id: "o1", name: "Plain Guy", team: "AAA", stat: "blk", label: "blocks", now: 9, need: 2, games: 20, best: { season: "2024-25", total: 10, g: 60 } }, { id: "h1", name: "Home Guy", team: "CCC", stat: "pts", label: "points", now: 100, need: 5, games: 10, best: { season: "2025-26", total: 104, g: 40 } }];
    const rS = await go(gm({ boxscore: { away: [...team().slice(0, 3), P("o1", "Plain Guy", { pts: 31, blk: 1 }), P("o2", "Filler", { pts: 8, blk: 1 })], home: [P("h1", "Home Guy", { pts: 10 })] } }));
    delete tonightData.seasonBest;
    const sb = [...rS.cards].filter(([k]) => k.startsWith("cc-sbest-"));
    ok(sb.length === 1 && sb[0][0] === "cc-sbest-rr1-o2-blk" && sb[0][1].icon === "📈 SEASON BEST" && sb[0][1].text === "Filler (AAA) — 6 blocks this season, already his most in any season (5 in 67 games, 2025-26), in his 22nd game",
      "bridge v49 (0.216.0): a player on the build's season-best list who passes the total tonight gets one card (not one a block short, not a row for another team's player)", JSON.stringify(sb));
    // v50 (0.217.0): made-shot runs, each list already cut by the build to what is significant
    tonightData.madeRuns = [{ id: "w1", name: "Big Man", team: "AAA", k: "fgm12", stat: "fgm", min: 12, n: 9, r: 6, text: "12+ made field goals in 9 straight games: tied for the 6th-longest run in a season since 1973-74 (with Michael Jordan in 1992-93)" },
      { id: "v1", name: "Verge Man", team: "AAA", k: "fgm12", stat: "fgm", min: 12, n: 5, r: 9, text: "x" }];
    tonightData.makeRuns = [{ id: "q1", name: "Quick One", team: "AAA", kind: "fg", n: 9, from: "2026-11-28", bar: 12, top: { n: 13, name: "Robert Williams III" } }, { id: "o1", name: "Plain Guy", team: "AAA", kind: "fg", n: 9, from: "2026-11-28", bar: 12, top: { n: 13, name: "Robert Williams III" } },
      { id: "o2", name: "Filler", team: "AAA", kind: "ft", n: 30, from: "2026-11-20", bar: 35, top: { n: 51, name: "Stephen Curry" } }];
    const rM = await go(gm({ boxscore: { away: [P("w1", "Big Man", { pts: 30, fgm: 12, fga: 20 }), P("v1", "Verge Man", { pts: 20, fgm: 9, fga: 15 }), P("q1", "Quick One", { pts: 12, fgm: 5, fga: 5 }), P("o1", "Plain Guy", { pts: 12, fgm: 5, fga: 6 }), P("o2", "Filler", { pts: 4, ftm: 4, fta: 4 })], home: [P("h1", "Home Guy", { pts: 10 })] } }));
    delete tonightData.madeRuns; delete tonightData.makeRuns;
    const mc = Object.fromEntries([...rM.cards].filter(([k]) => /^cc-(maderun|makes)-/.test(k)).map(([k, c]) => [k.replace(/^cc-(maderun|makes)-rr1-/, ""), c]));
    ok(Object.keys(mc).sort().join(" ") === "q1-fg-longest w1-fgm" && mc["w1-fgm"].icon === "🔥 9 STRAIGHT GAMES" && mc["w1-fgm"].text === "Big Man (AAA) — 12+ made field goals in 9 straight games: tied for the 6th-longest run in a season since 1973-74 (with Michael Jordan in 1992-93)"
      && mc["q1-fg-longest"].icon === "🎯 14 STRAIGHT MAKES" && mc["q1-fg-longest"].text === "Quick One (AAA) — has made his last 14 field goals (9 coming in, 5-for-5 tonight): the longest run in the NBA this season (was 13, Robert Williams III)",
      "bridge v50 (0.217.0): a run of big made-shot games is carded when tonight's box score reaches the number (not at 9 of 12); makes in a row across games are carded when a perfect night reaches the season's longest (not after a miss tonight, not short of the bar)", JSON.stringify(mc));
    // v77 (the user, 12/8: "it looks like he missed a free throw tonight yet the alert is stuck on 4-4"): a miss after the card
    // went up ends it, at the count the plays show; "at least" the count last shown when the plays don't add up to the box score
    {
      tonightData.makeRuns = [{ id: "o2", name: "Filler", team: "AAA", kind: "ft", n: 30, from: "2026-11-20", bar: 35, top: { n: 40, name: "Stephen Curry" } }];   // v78: the longest 40, so 36 is near it
      const ftp = (made) => ({ playerId: "o2", qtr: 2, clock: "5:00", badge: "", text: `Filler ${made ? "makes" : "misses"} free throw 1 of 2` });
      const box = (ftm, fta) => ({ away: [P("o2", "Filler", { pts: ftm, ftm, fta })], home: [P("h1", "Home Guy", { pts: 10 })] });
      const G = gm({ boxscore: box(6, 6), plays: [1, 1, 1, 1, 1, 1].map(ftp) });
      const r = await go(G), up = r.cards.get("cc-makes-rr1-o2-ft-near");
      G[0].boxscore = box(7, 8); G[0].plays = [1, 1, 1, 1, 1, 1, 0, 1].map(ftp); r.ctx.runAlertChecks(); await flush();
      const end = r.cards.get("cc-makes-rr1-o2-ft-near");
      const r2 = await go(gm({ boxscore: box(6, 6), plays: [] })); const G2 = r2.ctx.GAMES; G2[0].boxscore = box(7, 8); r2.ctx.runAlertChecks(); await flush();
      const loose = r2.cards.get("cc-makes-rr1-o2-ft-near");
      const r3 = await go(gm({ boxscore: box(3, 4), plays: [] }));   // a miss with no card up: nothing
      delete tonightData.makeRuns;
      ok(up?.icon === "🎯 36 STRAIGHT MAKES" && end?.icon === "🧊 RUN ENDS AT 36" && end.text === "Filler (AAA) — his run of 36 straight free throws ended tonight (7-for-8; 30 coming in). This season's longest: 40, Stephen Curry"
        && end.statLine === "7-8 FT" && loose?.icon === "🧊 RUN ENDS AT 36+" && /his run of at least 36 straight free throws ended tonight \(7-for-8; 30 coming in\)/.test(loose.text)
        && ![...r3.cards.keys()].some((k) => k.startsWith("cc-makes-")),
        "bridge v77: a run of makes whose card is up ends with a miss tonight: the card says the count it ended at (his makes before the miss, from the plays), or at least the count it last showed when the plays don't add up; no card for a run that hadn't reached its bar",
        JSON.stringify([up?.icon, end?.icon, end?.text, loose?.icon, loose?.text]));
    }
    // v78 (the user, 12/8: "if the first two are 60 and 55, then 36 isn't really notable other than it is the 3rd longest"):
    // with the longest at 51, a free-throw run is a card from 46 (5 short), not at the build's old bar of 36 (third-longest);
    // it ties, then passes, and keeps one card on the panel
    {
      tonightData.makeRuns = [{ id: "o2", name: "Filler", team: "AAA", kind: "ft", n: 32, from: "2026-11-15", bar: 36, top: { n: 51, name: "Stephen Curry" } }];
      const box = (ftm) => ({ away: [P("o2", "Filler", { pts: ftm, ftm, fta: ftm })], home: [P("h1", "Home Guy", { pts: 10 })] });
      const G = gm({ boxscore: box(4) }), r = await go(G);
      const at36 = [...r.cards.keys()].filter((k) => k.startsWith("cc-makes-"));
      const at = async (m) => { G[0].boxscore = box(m); r.ctx.runAlertChecks(); await flush(); return [...r.cards.keys()].filter((k) => k.startsWith("cc-makes-")); };
      const k45 = await at(13), k46 = await at(14), near = r.cards.get("cc-makes-rr1-o2-ft-near"), k51 = await at(19), k52 = await at(20), top = r.cards.get("cc-makes-rr1-o2-ft-longest");
      delete tonightData.makeRuns;
      ok(!at36.length && !k45.length && k46.join() === "cc-makes-rr1-o2-ft-near"
        && near?.text === "Filler (AAA) — has made his last 46 free throws (32 coming in, 14-for-14 tonight): chasing the longest run in the NBA this season (51, Stephen Curry)"
        && k51.join() === "cc-makes-rr1-o2-ft-tied" && k52.join() === "cc-makes-rr1-o2-ft-longest" && /the longest run in the NBA this season \(was 51, Stephen Curry\)$/.test(top?.text || ""),
        "bridge v78: makes in a row are a card within 5 free throws of the season's longest (not at 36 when the longest is 51, nor at 45), then tied, then passed, one card at a time",
        JSON.stringify({ at36, k45, k46, near: near?.text, k51, k52 }));
    }
    const r3 = await go(gm()), q3 = rare(r3);
    ok(Object.keys(q3).sort().join(" ") === "v1 w1" && q3.w1.icon === "🦄 ONE OF ONE" && q3.w1.text === "Big Man (AAA) — 52 points and 24 rebounds: no one else has done that since 1973-74"
      && q3.w1.sub === "Command Center · since 1973-74" && q3.w1.statLine === "52 PTS · 24 REB"
      && q3.v1.icon === "👀 ON THE VERGE" && q3.v1.text === "Verge Man (AAA) — at 11 assists: 34 points, 19 rebounds and 13 assists has been done once since 1973-74",
      "bridge v27 (0.141.17): a line matched by no one since 1993-94 is carded at once, naming only the stats that matter (tonight's game, already in the file, not counted against itself); one a small step short is \"on the verge\"; 40 points on 13 shots waits; 31-9-7 says nothing",
      JSON.stringify(Object.entries(q3).map(([k, c]) => [k, c.icon, c.text, c.sub, c.statLine])));
    // He gets there: the card replaces the warning, with who did it before.
    const v1 = r3.ctx.GAMES[0].boxscore.away.find((p) => p.id === "v1"); v1.ast = 13; r3.ctx.runAlertChecks(); await flush();
    const reached = rare(r3).v1;
    ok(reached?.icon === "🦄 RARE LINE" && reached.text === "Verge Man (AAA) — 34 points, 19 rebounds and 13 assists: the 2nd time since 1973-74" && /^Command Center · Before: [^·]+ \d+\/\d+\/\d\d · since \d{4}-\d\d$/.test(reached.sub),
      "bridge v27: reaching it turns the warning into the card, with who did it before", JSON.stringify(reached));
    const r4 = await go(gm({ period: 4, clock: "4:00" })), q4 = rare(r4);
    ok(q4.q1?.icon === "🦄 RARE LINE · AS IT STANDS" && q4.q1.text === "Quick One (AAA) — 40 points on 13 shots: the 4th time since 1973-74, 4:00 left in the 4th" && q4.q1.sub.includes("stands only if the game ends here"),
      "bridge v27: points on few shots is carded \"as it stands\" in the last five minutes", JSON.stringify(q4.q1));
    const q1 = r4.ctx.GAMES[0].boxscore.away.find((p) => p.id === "q1"); q1.fga = 16; r4.ctx.GAMES[0].clock = "2:00"; r4.ctx.runAlertChecks(); await flush();
    ok(rare(r4).q1?.ended === true && rare(r4).q1.text === "Quick One (AAA) — no longer a rare line: 40 pts on 16 shots, 4 reb, 5 ast",
      "bridge v27: undone by more misses, the card is greyed with the line as it now is", JSON.stringify(rare(r4).q1));
    // The final: the warning that never came true is taken down; the cards stay.
    const rF = await go(gm()); r3.ctx; rF.ctx.GAMES[0].status = "final"; rF.ctx.GAMES[0].period = 4; rF.ctx.GAMES[0].clock = "0:00"; rF.ctx.runAlertChecks(); await flush();
    const fin = rare(rF);
    ok(!fin.v1 && fin.w1?.icon === "🦄 ONE OF ONE" && fin.w1.live === false && fin.q1?.icon === "🦄 RARE LINE" && !/AS IT STANDS/.test(fin.q1.icon),
      "bridge v27: at the final an unreached warning comes down, the cards stay (points on few shots without \"as it stands\")", JSON.stringify(Object.entries(fin).map(([k, c]) => [k, c.icon, c.text])));
    const po = rare(await go(gm({ countsForRecords: false })));
    ok(!Object.keys(po).length, "bridge v27: nothing for a game that counts toward no book", Object.keys(po).join(" "));
    // v54 (0.224.0; the user, 12/3: "Whole line check if it makes the line rarer. Sometimes only a few stats increase the rarity.")
    rareData = LR.buildRare({ hist: A.hist, top: A.top, rows: [], before: "2026-10-01", from: A.from, big: A.big, bigFrom: A.bigFrom });
    for (const [id, f] of Object.entries(A.fromBy || {})) { if (rareData.combos[id]) rareData.combos[id].from = f; else if (id === "few" && rareData.few) rareData.few.from = f; }
    const wl = rare(await go(gm({ boxscore: { away: [P("a1", "All Four", { pts: 41, reb: 12, ast: 12, tpm: 4, stl: 4, blk: 1, fga: 25 }), P("a2", "Three Does", { pts: 45, reb: 12, ast: 11, tpm: 7, stl: 5, blk: 1, fga: 25 }), P("a3", "Not Rare", { pts: 29, reb: 13, ast: 13, tpm: 3, stl: 4, fga: 20 })], home: [P("h1", "Home Guy", { pts: 10 })] } })));
    const three = LR.liveRare(rareData, { pts: 41, reb: 12, ast: 12, fg3m: 4, stl: 4, blk: 1, fga: 25 }).hits, noWhole = LR.liveRare({ ...rareData, whole: null }, { pts: 41, reb: 12, ast: 12, fg3m: 4, stl: 4, blk: 1, fga: 25 }).hits;
    ok(Object.keys(wl).sort().join(" ") === "a1 a2" && wl.a1.icon === "🦄 RARE LINE" && wl.a1.text === "All Four (AAA) — 41 points, 12 rebounds, 12 assists and 4 steals: the 3rd time since 1983-84"
      && wl.a1.sub === "Command Center · Before: Luka Doncic 11/29/22; Larry Bird 3/15/92 · since 1983-84"
      && three.length === 1 && three[0].id === "all" && three[0].keys.join() === "pts,reb,ast,stl" && noWhole.length === 0
      && wl.a2.icon === "🦄 ONE OF ONE" && /^Three Does \(AAA\) — 12 rebounds, 7 threes and 5 steals: no one else has done that since 1983-84$/.test(wl.a2.text)
      && LR.WHOLE.min === 4 && LR.wholeRow({ pts: 41, reb: 12, ast: 12, fg3m: 4, stl: 4, blk: 1, name: "x", team: "T", d: "2026-01-01" }).length === 10 && LR.wholeRow({ pts: 41, reb: 12, ast: 12, fg3m: 4, stl: null, blk: 1 }) === null
      && Array.isArray(rareData.whole.games) && rareData.whole.games.length === A.big.length && rareData.whole.sb === "1983-84",
      "bridge v54 (0.224.0; the user: \"Whole line check if it makes the line rarer\"): four notable stats that no three of them make rare are carded together at his own numbers (41-12-12 with 4 steals: Luka Dončić and Larry Bird before), with the fewest stats that give the count; a line a three already makes one of one keeps that card; a line done more than four times gets none",
      JSON.stringify([Object.entries(wl).map(([k, c]) => [k, c.icon, c.text, c.sub]), three.map((h) => [h.id, h.keys, h.n]), noWhole.length]));
    // v54: a player's own back-to-back (tonight.json `ownRuns`; the user: "Go on the rare live cards")
    tonightData.ownRuns = [{ id: "b1", name: "No Trips", team: "AAA", k: "nofta", say: "without a free throw attempt", n: 2, chance: ["fga", 10], zero: ["fta", 0], sum: ["fga", 30], when: "the first time since 3/1/22 and 3/3/22" },
      { id: "b2", name: "Cold Hand", team: "AAA", k: "no3", say: "without a made three", n: 2, chance: ["tpa", 4], zero: ["tpm", 0], sum: ["tpa", 5], when: "the first time in his career (409 games)" },
      { id: "b2", name: "Cold Hand", team: "AAA", k: "under10", say: "in single digits", n: 3, chance: ["min", 20], zero: ["pts", 9], pts: [6, 3], when: "the first time since 3 straight ending 1/23/15" },
      { id: "b3", name: "Few Shots", team: "AAA", k: "nofta", say: "without a free throw attempt", n: 2, chance: ["fga", 10], zero: ["fta", 0], sum: ["fga", 12], when: "x" }, { id: "b4", name: "Other Team", team: "CCC", k: "nofta", say: "y", n: 2, chance: ["fga", 10], zero: ["fta", 0], sum: ["fga", 12], when: "x" }];
    const ownTeam = () => [P("b1", "No Trips", { pts: 13, fga: 18, fgm: 6 }), P("b2", "Cold Hand", { pts: 9, fga: 12, fgm: 4, tpa: 5, ftm: 1, fta: 1 }), P("b3", "Few Shots", { pts: 4, fga: 9, fgm: 2 }), P("b4", "Other Team", { pts: 20, fga: 15 })];
    const ownOf = (r) => Object.fromEntries([...r.cards].filter(([k]) => k.startsWith("cc-ownrun-")).map(([k, c]) => [k.replace("cc-ownrun-rr1-", ""), c]));
    const og = (o) => gm({ boxscore: { away: ownTeam(), home: [P("h1", "Home Guy", { pts: 10 })] }, ...o });
    const oEarly = ownOf(await go(og({ period: 4, clock: "6:00" }))), rLate = await go(og({ period: 4, clock: "3:10" })), oLate = ownOf(rLate), oFin = ownOf(await go(og({ status: "final", clock: "0:00" })));
    const b1 = rLate.ctx.GAMES[0].boxscore.away.find((p) => p.id === "b1"); b1.fta = 2; b1.ftm = 2; b1.pts = 15; rLate.ctx.runAlertChecks(); await flush();
    const oUndone = ownOf(rLate);
    delete tonightData.ownRuns;
    ok(!Object.keys(oEarly).length && Object.keys(oLate).sort().join(" ") === "b1 b2" && oLate.b1.icon === "🔁 BACK-TO-BACK · AS IT STANDS"
      && oLate.b1.text === "No Trips (AAA) — back-to-back games without a free throw attempt: the first time since 3/1/22 and 3/3/22, 3:10 left in the 4th" && oLate.b1.sub === "Command Center · 48 shots over the two games · stands only if the game ends here" && oLate.b1.live === true
      && oFin.b1.icon === "🔁 BACK-TO-BACK" && oFin.b1.text === "No Trips (AAA) — back-to-back games without a free throw attempt: the first time since 3/1/22 and 3/3/22" && oFin.b1.sub === "Command Center · 48 shots over the two games" && oFin.b1.statLine === "0 FTA · 18 FGA"
      && oFin.b2.text === "Cold Hand (AAA) — back-to-back games without a made three: the first time in his career (409 games)" && oFin.b2.sub === "Command Center · 10 threes tried over the two games · Also: 3 straight games in single digits, the first time since 3 straight ending 1/23/15"
      && !oFin.b3 && !oFin.b4 && !oUndone.b1 && !!oUndone.b2,
      "bridge v54 (0.224.0; the user: \"only if its rare\", \"Go on the rare live cards\"): a player on the build's list whose line tonight has the chance and the zero is carded as it stands inside the last five minutes and at the final, the run and the time before on the front, the count in the small print, one card a player; not before the last five minutes, not short of the chance (9 shots), not another team's player; a free throw attempt takes the card away",
      JSON.stringify([Object.keys(oEarly), Object.entries(oLate).map(([k, c]) => [k, c.icon, c.text, c.sub]), Object.entries(oFin).map(([k, c]) => [k, c.icon, c.text, c.sub, c.statLine]), Object.keys(oUndone)]));
    // v54: NBA Live's own "only player(s) ever" lines, corrected from the box scores (combobook.json)
    comboData = { v: 1, from: "1973-74", lines: { "pts45-reb9-ast6-stl5-blk1": { also: [["Luka Doncic", "2026"], ["Cade Cunningham", "2025"], ["Stephen Curry", "2025"]] }, "pts25-reb13-ast7-stl4-blk3": { also: [["Josh Smith", "2012"], ["LeBron James", "2008"]], more: 5 },
      "pts50-reb6-ast6-stl2-blk3": { also: [["Giannis Antetokounmpo", "2024"], ["Luka Doncic", "2025"]] } } };
    const book = () => ({ c1: { holder: "Amar'e Stoudemire (2008)", req: { pts: 45, reb: 9, ast: 6, stl: 5, blk: 1 }, _bookPrev: { holder: "Amar'e Stoudemire (2008)" } }, c2: { holder: "Chris Webber (1995) / Hakeem Olajuwon (1990)", req: { pts: 25, reb: 13, ast: 7, stl: 4, blk: 3 } },
      c3: { holder: "Luka Dončić (2023)", req: { pts: 50, reb: 6, ast: 6, stl: 2, blk: 3 } }, c4: { holder: "Kobe Bryant (2006)", req: { pts: 71, stl: 1 } }, c5: { holder: "Jamal Murray (2021)", need: () => false }, c6: { holder: "Someone (2020)", req: { pts: 45, reb: 9, ast: 6, stl: 5, blk: 1, min: 30 } } });
    let seenByLive = null;
    const rB = run({ games: gm(), extra: { NBA_COMBO_RECORDS: book() } }); await flush();
    const orig0 = rB.ctx.runAlertChecks; rB.ctx.runAlertChecks(); await flush(); rB.ctx.runAlertChecks(); await flush();
    const N = rB.ctx.NBA_COMBO_RECORDS; seenByLive = N.c1.holder;
    const rNo = run({ games: gm(), extra: {} }); await flush(); rNo.ctx.runAlertChecks(); await flush();   // an NBA Live without the list: nothing breaks
    comboData = null;
    ok(N.c1.holder === "Amar'e Stoudemire (2008) / Luka Doncic (2026) / Cade Cunningham (2025) / Stephen Curry (2025)" && N.c1._bookPrev.holder === N.c1.holder
      && N.c2.holder === "Chris Webber (1995) / Hakeem Olajuwon (1990) / Josh Smith (2012) / LeBron James (2008) / 5 more since 1973-74"
      && N.c3.holder === "Luka Dončić (2023) / Giannis Antetokounmpo (2024)" && N.c4.holder === "Kobe Bryant (2006)" && N.c5.holder === "Jamal Murray (2021)" && N.c6.holder === "Someone (2020)"
      && rB.ctx.CC_BRIDGE.state.comboFixed === 4 && !rB.ctx.CC_BRIDGE.state.comboError && !rNo.ctx.CC_BRIDGE.state.comboError && typeof orig0 === "function" && seenByLive.includes("Luka Doncic"),
      "bridge v54 (0.224.0; the user: \"Makes sense to correct Wikipedia if we have more accurate data\"): before NBA Live's own check runs, each of its \"only player\" lines the box scores know more of gets those players added to its holders, once however many times it runs (also in the copy NBA Live keeps for earlier games); a name already there in another spelling is not added again, the names past four are counted, and a line this file has nothing on, one with a condition of its own or one with a stat it doesn't know is left as it is",
      JSON.stringify([N.c1.holder, N.c1._bookPrev.holder, N.c2.holder, N.c3.holder, N.c4.holder, N.c6.holder, rB.ctx.CC_BRIDGE.state.comboFixed, rB.ctx.CC_BRIDGE.state.comboError]));
    rareData = null; rareRulesText = null;
  }
  {
    // v28 (0.141.18; NBA Live's security check, 11/21): "?cc=https://attacker.example/watch.json" made the bridge fetch from
    // that host and run oddlines.js and linerare.js from beside it. Now: only off, the site, or a relative .json path; no code
    // is downloaded at all (the rules are compiled in, and must equal their sources).
    const B = await import(path.join(root, "tools", "bundle-bridge-rules.mjs"));
    const src = fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8");
    const want = B.bundle(fs.readFileSync(path.join(root, "src", "situations", "oddlines.js"), "utf8"), fs.readFileSync(path.join(root, "src", "situations", "linerare.js"), "utf8"), fs.readFileSync(path.join(root, "src", "records", "featlive.js"), "utf8"));
    const loadWith = async (cc) => {
      const fetched = [], el = { style: {}, textContent: "" };
      const ctx = { URLSearchParams, URL, console, Promise, Object, Number, String, Math, Array, Date, JSON,
        location: { search: (cc == null ? "?" : "?cc=" + encodeURIComponent(cc) + "&") + "cchold=off" },
        document: { readyState: "complete", getElementById: (id) => (id === "cc-bridge-note" ? el : null), createElement: () => el, body: { appendChild() {} } },
        fetch: async (u) => { fetched.push(String(u)); return { ok: true, json: async () => (String(u).includes("watch.json") ? watch : null), text: async () => "throw new Error('ran downloaded code')" }; },
        setInterval() {}, setTimeout() {}, clearTimeout() {}, addEventListener() {},
        GAMES: [], MILESTONE_LADDERS: {}, fireStory() {}, runAlertChecks() {}, activeDateYMD: () => "20261109", fmtAlertStatLine: () => "", ALERT_STORIES: { get: () => undefined, delete() {} }, endStory() {} };
      ctx.window = ctx; vm.createContext(ctx); vm.runInContext(src, ctx); await flush(); await flush();
      return { fetched, st: ctx.CC_BRIDGE.state, note: el.textContent };
    };
    const bad = await loadWith("https://attacker.example/watch.json"), look = await loadWith("https://campgambino.github.io.attacker.example/nba-command-center/data/watch.json");
    const rel = await loadWith("data/watch.json"), site = await loadWith(null), off = await loadWith("off");
    const outside = (r) => r.fetched.filter((u) => !/^https:\/\/campgambino\.github\.io\/nba-command-center\//.test(u) && !/^data\//.test(u));
    const codeFetched = [bad, look, rel, site].flatMap((r) => r.fetched.filter((u) => /\.js(\?|$)/.test(u)));
    const noEval = !/new Function|\beval\((?!name\))/.test(src.split("\n").filter((l) => !/^\s*(\*|\/\/)/.test(l)).join("\n"));
    ok(B.currentBlock(src) === want && !!site.st.oddRules && !!site.st.rareRules && typeof site.st.rareRules.liveRare === "function"
      && bad.st.refusedCc === "https://attacker.example/watch.json" && !outside(bad).length && /ignored an outside \?cc= address/.test(bad.note) && !outside(look).length && look.st.refusedCc
      && rel.fetched.includes("data/watch.json") && !rel.st.refusedCc && !site.st.refusedCc && !off.fetched.length && !codeFetched.length && noEval
      && JSON.parse(fs.readFileSync(path.join(root, "docs", "bridge", "version.json"), "utf8")).version === +(/var VERSION = (\d+);/.exec(src) || [])[1],
      "bridge v28 (0.141.18): an outside ?cc= (attacker.example, a lookalike host) fetches nothing from it and is said in the note; a relative .json path and the site still work; ?cc=off fetches nothing; no .js file is ever fetched and nothing is run with new Function or eval; the rules compiled in equal their sources",
      JSON.stringify({ bad: bad.fetched.slice(0, 4), look: outside(look), rel: rel.fetched.slice(0, 3), codeFetched, noEval, note: bad.note }));
  }
  {
    // v29 (0.142.0; the user, 11/21: "proceed with your suggestions"): career feat boards, live streaks, team streaks.
    featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {
      p30r10a5: { label: "30-point, 10-rebound, 5-assist games", one: "30-10-5 game", min: { pts: 30, reb: 10, ast: 5 }, rows: [
        { name: "Big Ten", now: 164 }, { name: "Old Guard", now: 157 }, { name: "Tie Man", id: "f1", team: "AAA", live: true, now: 136, games: ["fz1"] }, { name: "Other Tie", now: 135 }, { name: "Verge Guy", id: "f4", team: "AAA", live: true, now: 156, games: [] }] },
      t15: { label: "15-15-15 games", one: "15-15-15 game", min: { pts: 15, reb: 15, ast: 15 }, rows: [{ name: "Triple Man", id: "f2", team: "AAA", live: true, now: 18, games: [] }, { name: "Oscar Old", now: 14 }] },
      lowtd: { label: "10-10 games with single-digit points", one: "10-10 game with single-digit points", min: { reb: 10, ast: 10 }, max: { pts: 9 }, rows: [{ name: "Pass First", id: "f3", team: "AAA", live: true, now: 24, games: [] }, { name: "Old Kidd", now: 25 }] } },
      streaks: [{ id: "s1", name: "Dub Guy", team: "AAA", tests: ["dd"], label: "a double-double", n: 15, bar: 11, source: "box" },
        { id: "s2", name: "Three Guy", team: "AAA", tests: [{ k: "fg3m", min: 1 }], label: "a made three", n: 102, source: "list", since: "1967-68", list: [{ name: "Long One", n: 268 }, { name: "Six Man", n: 110 }, { name: "Nine Nine", n: 99 }] },
        { id: "s3", name: "Dime Guy", team: "AAA", tests: [{ k: "ast", min: 5 }], label: "5+ assists", n: 13, bar: 10, source: "box" }],
      teamStreaks: [{ team: "AAA", kind: "ptsVs", n: 31, min: 100, opp: "BBB", label: "games with 100+ points against the Bees" }, { team: "BBB", kind: "winHolding", n: 33, max: 105, label: "wins when holding the opponent to 105 or fewer" }] };
    const Z = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0, min: 30, starter: true };
    const P = (id, name, o) => ({ ...Z, id, name, ...o });
    const team = () => [P("f1", "Tie Man", { pts: 31, reb: 12, ast: 6 }), P("f2", "Triple Man", { pts: 16, reb: 15, ast: 15 }), P("f3", "Pass First", { pts: 6, reb: 11, ast: 12 }),
      P("f4", "Verge Guy", { pts: 27, reb: 11, ast: 6 }), P("s1", "Dub Guy", { pts: 18, reb: 7, ast: 3 }), P("s2", "Three Guy", { pts: 9, tpm: 1 }), P("s3", "Dime Guy", { pts: 12, ast: 3 })];
    const gm = (o = {}) => [{ id: "fz1", status: "live", period: 3, clock: "6:00", away: { tricode: "AAA", score: 96 }, home: { tricode: "BBB", score: 90 }, boxscore: { away: team(), home: [P("h9", "Home Nine", { pts: 10 })] }, ...o }];
    const pick = (r, pre) => Object.fromEntries([...r.cards].filter(([k]) => k.startsWith(pre)).map(([k, c]) => [k.slice(pre.length), c]));
    const go = async (games, date = "20261109") => { const r = run({ games, date }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
    const r3 = await go(gm()), f3 = pick(r3, "cc-feat-");
    ok(f3["p30r10a5-f1-fz1"]?.icon === "📊 CAREER FEAT" && f3["p30r10a5-f1-fz1"].text === "Tie Man (AAA) — his 136th 30-10-5 game, passing Other Tie (135) for 4th all-time"
      && f3["t15-f2-fz1"]?.icon === "🏆 CAREER FEAT · RECORD" && f3["t15-f2-fz1"].text === "Triple Man (AAA) — his 19th 15-15-15 game, adding to his NBA record"
      && !f3["lowtd-f3-fz1"] && f3["p30r10a5-f4-fz1"]?.icon === "👀 ON THE VERGE" && f3["p30r10a5-f4-fz1"].text === "Verge Guy (AAA) — at 27 points: his 157th 30-10-5 game, tying Old Guard for 2nd all-time"
      && /^Command Center/.test(f3["p30r10a5-f1-fz1"].sub) && !/Basketball-Reference|box scores/.test(f3["p30r10a5-f1-fz1"].sub),
      "bridge v29 (0.142.0): a qualifying line that moves him on a career board is carded (a count that already holds tonight's game is taken back first); adding to a record he holds is a record card; one stat a step short from the 3rd quarter is \"on the verge\"; a board with a ceiling (single-digit points) waits for the end",
      JSON.stringify(Object.entries(f3).map(([k, c]) => [k, c.icon, c.text])));
    const r4 = await go(gm({ period: 4, clock: "4:00" })), f4 = pick(r4, "cc-feat-");
    ok(f4["lowtd-f3-fz1"]?.icon === "🏆 CAREER FEAT · RECORD · AS IT STANDS" && f4["lowtd-f3-fz1"].text === "Pass First (AAA) — his 25th 10-10 game with single-digit points, tying Old Kidd for the NBA record, 4:00 left",
      "bridge v29: the ceiling board is carded \"as it stands\" in the last five minutes", JSON.stringify(f4["lowtd-f3-fz1"]));
    const pf = r4.ctx.GAMES[0].boxscore.away.find((p) => p.id === "f3"); pf.pts = 11; r4.ctx.runAlertChecks(); await flush();
    ok(pick(r4, "cc-feat-")["lowtd-f3-fz1"]?.ended === true, "bridge v29: more points undo it and the card is greyed", JSON.stringify(pick(r4, "cc-feat-")["lowtd-f3-fz1"]));
    // Streaks: the night is after the file's through date. Live in the 3rd: the made three extends; nothing else yet.
    const s3 = pick(r3, "cc-streak-");
    ok(s3["s2-fz1"]?.icon === "🔥 STREAK EXTENDED" && s3["s2-fz1"].text === "Three Guy (AAA) — a made three in 103 straight games, the 3rd-longest since 1967-68; Six Man's 110 is next" && !s3["s1-fz1"] && !s3["s3-fz1"],
      "bridge v29: a run on the all-time list extends the moment the line meets it, with where it now stands", JSON.stringify(s3));
    // v118 (NBA Live 2026.12.24.2, its notes of 12/24 pasted by the user: "your cc-streak card for Curry … was dropped at 12:30 AM
    // when NBA Live's plainer 109 STRAIGHT card arrived (ownSays). NBA Live would stand its card down while
    // cc-streak-<player>-<game> is up, and you would stop dropping yours"; "'Up' means the key is in ALERT_STORIES at all … Both
    // orders work … v118 now matters only when my card went up first, because v117 won't send yours in that case").
    { const own = run({ games: gm(), date: "20261109", extra: { runAlertChecks: function () { this.fireStory("streak-fz1-s2", { type: "streak", icon: "📊 103 STRAIGHT", text: "Three Guy (AAA) — 103 straight games with a three", gameId: "fz1" }); } } });
      await flush(); own.ctx.runAlertChecks(); await flush(); own.ctx.runAlertChecks(); await flush();
      const mine = pick(own, "cc-streak-")["s2-fz1"];
      ok(own.cards.get("streak-fz1-s2")?.icon === "📊 103 STRAIGHT" && mine?.icon === "🔥 STREAK EXTENDED" && mine.text === "Three Guy (AAA) — a made three in 103 straight games, the 3rd-longest since 1967-68; Six Man's 110 is next" && mine.gameId === "fz1",
        "bridge v118 (NBA Live 2026.12.24.2, its notes of 12/24 pasted by the user: \"your cc-streak card for Curry … was dropped at 12:30 AM when NBA Live's plainer 109 STRAIGHT card arrived\"; \"v118 now matters only when my card went up first, because v117 won't send yours in that case\"): the card of a run on an all-time list goes up, and stays up, when one of NBA Live's own cards already tells that run: the key is cc-streak-<player>-<game> with gameId, and standing down is NBA Live's side now",
        JSON.stringify(mine || null)); }
    // v118 (NBA Live's watch of 12/23, pasted by the user 12/24: "Darius Garland's STREAK IN DANGER ran through the 4th though he had
    // been out since Q1 4:25, and the card didn't say so"). Two reads of one game: at 6:00 of the 3rd, then at 4:30 of the 4th.
    // Dub Guy and Three Guy went out at Q1 4:25 after 8 minutes and are off the floor; Dime Guy is on it. Then, each with the
    // card as it was: Dub Guy out only since Q4 7:00 (a rest); nobody's place on the floor known; Dub Guy with 30 minutes in
    // the box (he came back at a quarter break, which no play shows: Tatum, 12/23); a rebound of his in the 3rd after his
    // logged exit; his minutes going up between the two reads; and a page that has only the late read (a refresh).
    // The plays are given oldest first and newest first: the latest exit is found either way.
    { const floor = { away: new Set(["f1", "f2", "f3", "f4", "s3"]), home: new Set(["h9"]) }, now = { badge: "shot", qtr: "Q4", clock: "4:35", playerId: "h9", desc: "Home Nine makes 2-pt shot" };
      const sub = (q, c, out, inn) => ({ badge: "sub", qtr: q, clock: c, playerId: inn, playerOutId: out, desc: "a substitution" });
      const base = (q, c) => [sub("Q1", "9:00", "s1", "f4"), sub("Q1", "7:00", "f4", "s1"), sub(q, c, "s1", "f4"), sub("Q1", "4:25", "s2", "f3"), now];   // oldest first; Dub Guy has an earlier exit too
      const at = async (plays, extra, mins = 8, o = {}) => { const g = gm({ period: 3, clock: "6:00", plays: plays.filter((x) => x !== now && !(x.qtr === "Q4")) }); const A = g[0].boxscore.away; A.find((x) => x.id === "s2").tpm = 0; A.find((x) => x.id === "s2").min = 8; A.find((x) => x.id === "s1").min = mins;
        const r = run({ games: o.fresh ? gm({ period: 4, clock: "4:30", plays, boxscore: g[0].boxscore }) : g, date: "20261109", extra }); await flush(); r.ctx.runAlertChecks(); await flush();
        if (!o.fresh) { const G = r.ctx.GAMES[0]; G.period = 4; G.clock = "4:30"; G.plays = plays; if (o.move) G.boxscore.away.find((x) => x.id === "s1").min += o.move; r.ctx.runAlertChecks(); await flush(); }
        return r; };
      const F = { computeOnCourt: () => floor };
      const out = await at(base("Q1", "4:25"), F), rev = await at(base("Q1", "4:25").reverse(), F), rest = await at(base("Q4", "7:00"), F, 30), blind = await at(base("Q1", "4:25"));
      const back = await at(base("Q1", "4:25"), F, 30), busy = await at([...base("Q1", "4:25").slice(0, 4), { badge: "reb", qtr: "Q3", clock: "6:00", playerId: "s1", desc: "Dub Guy defensive rebound" }, now], F);
      const still = await at(base("Q2", "6:00"), F, 10), moved = await at(base("Q2", "6:00"), F, 10, { move: 1 }), fresh = await at(base("Q1", "4:25"), F, 8, { fresh: true });
      const tenths = await at(base("Q2", "1.3"), F, 16);   // Tatum, 12/23: ESPN's clock in the last minute is "1.3"
      const dub = (r) => pick(r, "cc-run-")["s1-fz1"]?.text, three = (r) => pick(r, "cc-streak-")["s2-fz1"]?.text, dime = (r) => pick(r, "cc-run-")["s3-fz1"]?.text;
      const D0 = "Dub Guy (AAA) — 18 points and 7 rebounds, needs a double-double for 16 straight games, 4:30 left in the 4th", T0 = "Three Guy (AAA) — 0 threes, needs a made three for 103 straight games, 4:30 left in the 4th", S = " · has not played since Q1 4:25";
      ok(dub(out) === D0 + S && three(out) === T0 + S && dime(out) === "Dime Guy (AAA) — 3 assists, needs 5+ assists for 14 straight games, 4:30 left in the 4th" && dub(rev) === D0 + S && three(rev) === T0 + S
        && dub(rest) === D0 && three(rest) === T0 + S && dub(blind) === D0 && three(blind) === T0 && dub(back) === D0 && three(back) === T0 + S && dub(busy) === D0
        && dub(still) === D0 + " · has not played since Q2 6:00" && dub(tenths) === D0 + " · has not played since Q2 0:01" && dub(moved) === D0 && dub(fresh) === D0 && three(fresh) === T0,
        "bridge v118 (NBA Live's watch of 12/23, pasted by the user 12/24: \"Darius Garland's STREAK IN DANGER ran through the 4th though he had been out since Q1 4:25, and the card didn't say so\"): a streak-in-danger card, of either kind, says when he last played once every sign agrees: he is off the floor, his latest logged exit is six minutes of game time or more ago, none of his plays comes after it, his box-score minutes fit it and have not gone up for six game minutes as the page has read them. A player on the floor, a rest of a few minutes, a floor that can't be read, more minutes than the exit allows (he came back at a quarter break), a play of his after it, minutes still going up, and a page that has only just started reading all leave the card as it was; the play list's order does not matter, and an exit in a quarter's last minute (ESPN's \"1.3\") is written 0:01",
        JSON.stringify({ out: [dub(out), three(out), dime(out)], rev: [dub(rev), three(rev)], rest: [dub(rest), three(rest)], blind: [dub(blind), three(blind)], back: dub(back), busy: dub(busy), still: dub(still), tenths: dub(tenths), moved: dub(moved), fresh: [dub(fresh), three(fresh)] }));
      // v119 (NBA Live's note of 12/24 on v118, pasted by the user: "the words need 6 game minutes watched, so a page opened or
      // refreshed late never shows them. Opened at Q4 4:40, Garland's card had none through the final. Keeping seenMin in
      // localStorage would fix it"). One browser's store over two pages: the first reads the game at 6:00 of the 3rd and at 4:30
      // of the 4th, the second (a refresh) has only the late read. Then: the same with Dub Guy's minutes one higher on the
      // second page (he played while the page was away); a browser that never read the game; a store that is a text, and a
      // list; and kept entries two days old.
      const kept = (mem) => ({ getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } });
      const m1 = {}; await at(base("Q1", "4:25"), { ...F, localStorage: kept(m1) });
      const saved = JSON.parse(m1["cc-bridge-seenmin"] || "null") || {};
      const again = await at(base("Q1", "4:25"), { ...F, localStorage: kept({ ...m1 }) }, 8, { fresh: true });
      const played = await at(base("Q1", "4:25"), { ...F, localStorage: kept({ ...m1 }) }, 9, { fresh: true });
      const never = await at(base("Q1", "4:25"), { ...F, localStorage: kept({}) }, 8, { fresh: true });
      let threw = null, text = null, list = null;
      try { text = await at(base("Q1", "4:25"), { ...F, localStorage: kept({ "cc-bridge-seenmin": JSON.stringify("eight minutes") }) }, 8, { fresh: true });
        list = await at(base("Q1", "4:25"), { ...F, localStorage: kept({ "cc-bridge-seenmin": JSON.stringify([[8, 0, Date.now()]]) }) }, 8, { fresh: true }); } catch (e) { threw = String(e && e.message || e); }
      const aged = {}; for (const [k2, v2] of Object.entries(saved)) aged[k2] = [v2[0], v2[1], v2[2] - 48 * 3600e3];
      const old = await at(base("Q1", "4:25"), { ...F, localStorage: kept({ "cc-bridge-seenmin": JSON.stringify(aged) }) }, 8, { fresh: true });
      const e1 = saved["fz1|s1"], e2 = saved["fz1|s2"];
      ok(Array.isArray(e1) && e1[0] === 8 && e1[1] === 1800 && Array.isArray(e2) && e2[0] === 8 && e2[1] === 1800 && e1[2] > 0
        && dub(again) === D0 + S && three(again) === T0 + S && dub(played) === D0 && three(played) === T0 + S && dub(never) === D0 && three(never) === T0
        && !threw && text && dub(text) === D0 && three(text) === T0 && list && dub(list) === D0 && dub(old) === D0 && three(old) === T0,
        "bridge v119 (NBA Live's note of 12/24 on v118, pasted by the user: \"the words need 6 game minutes watched, so a page opened or refreshed late never shows them … Keeping seenMin in localStorage would fix it\"; the user, 12/24: \"Proceed\"): the minutes read for a player with a run are kept in the browser (cc-bridge-seenmin: minutes, the game time first read at, the wall time), so after a refresh a streak-in-danger card says when he last played on its first read; minutes that went up while the page was away start the watch again; a browser that never read the game still waits; a kept value that is not a plain object, or is two days old, is an empty store and stops nothing",
        JSON.stringify({ saved, again: [dub(again), three(again)], played: [dub(played), three(played)], never: [dub(never), three(never)], threw, text: text && dub(text), list: list && dub(list), old: [dub(old), three(old)] })); }
    const late = await go(gm({ period: 4, clock: "4:30" })), sl = pick(late, "cc-run-");
    ok(sl["s1-fz1"]?.icon === "⚠️ STREAK IN DANGER" && sl["s1-fz1"].text === "Dub Guy (AAA) — 18 points and 7 rebounds, needs a double-double for 16 straight games, 4:30 left in the 4th"
      && sl["s3-fz1"]?.text === "Dime Guy (AAA) — 3 assists, needs 5+ assists for 14 straight games, 4:30 left in the 4th" && !pick(r3, "cc-run-")["s1-fz1"],
      "bridge v29 (v36: for a run at its bar): inside the last six minutes, a run he hasn't met yet is \"in danger\", saying what's missing", JSON.stringify(sl));
    const d = late.ctx.GAMES[0].boxscore.away.find((p) => p.id === "s3"); d.ast = 5; late.ctx.GAMES[0].status = "final"; late.ctx.runAlertChecks(); await flush();
    const sf = pick(late, "cc-run-");
    ok(sf["s3-fz1"]?.icon === "🔥 STREAK EXTENDED" && sf["s3-fz1"].text === "Dime Guy (AAA) — 5+ assists in 14 straight games" && sf["s1-fz1"]?.icon === "🧊 STREAK ENDS" && /^Dub Guy \(AAA\) — his run of 15 straight games with a double-double ends \(18 pts, 7 reb, 3 ast\)$/.test(sf["s1-fz1"].text),
      "bridge v29: getting there replaces the warning; at the final an unmet run ends, with his line", JSON.stringify(sf));
    // Team runs: 100+ against that one opponent, live; a win while holding the opponent under the bar, at stake only under it.
    const t3 = pick(await go(gm({ away: { tricode: "AAA", score: 101 }, home: { tricode: "BBB", score: 99 } })), "cc-tstreak-");
    ok(t3["AAA-ptsVs-fz1"]?.icon === "🔥 TEAM STREAK EXTENDED" && t3["AAA-ptsVs-fz1"].text === "AAA — 32 straight games with 100+ points against the Bees" && !t3["BBB-winHolding-fz1"],
      "bridge v29: a team run vs one opponent extends when the bar is reached; one that needs a win waits", JSON.stringify(t3));
    const tl = pick(await go(gm({ period: 4, clock: "2:00", away: { tricode: "AAA", score: 98 }, home: { tricode: "BBB", score: 96 } })), "cc-tstreak-");
    ok(tl["BBB-winHolding-fz1"]?.icon === "⚠️ TEAM STREAK IN DANGER" && tl["BBB-winHolding-fz1"].text === "BBB — 33 straight wins when holding the opponent to 105 or fewer on the line: 96-98, 2:00 left in the 4th",
      "bridge v29: late, trailing while holding the opponent under the bar puts the team run in danger", JSON.stringify(tl));
    const old = pick(await go(gm(), "20261108"), "cc-streak-");
    ok(!Object.keys(old).length, "bridge v29: a night the file already counts gets no streak cards", Object.keys(old).join(" "));
    // v36 (0.166.0; the user, 11/25: "a six game streak of 10+ points doesn't warrant an alert … sliding scale if you will";
    // "why did I receive both alerts?"): runs weighed by their bar, one card a player, none where NBA Live's own card tells it.
    {
      const keep = featData;
      const T10 = [{ k: "pts", min: 10 }], T15 = [{ k: "pts", min: 15 }], T30 = [{ k: "pts", min: 30 }], R10 = [{ k: "reb", min: 10 }];
      featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {}, teamStreaks: [], streaks: [
        { id: "k1", name: "Low Guy", team: "AAA", tests: T10, label: "10+ points", n: 5, bar: 82, source: "box" },                          // Kuzma: far under the bar
        { id: "k2", name: "Old File", team: "AAA", tests: T10, label: "10+ points", n: 5, source: "notes" },                               // an older file's notes run: no bar, no card
        { id: "k3", name: "Long Run", team: "AAA", tests: T10, label: "10+ points", n: 346, bar: 82, start: "2021-04-25", source: "box" },   // 347 tonight: not a mark
        { id: "k4", name: "Round Run", team: "AAA", tests: T10, label: "10+ points", n: 349, bar: 82, start: "2021-04-25", source: "box" },  // 350: a mark
        { id: "k5", name: "Big Towns", team: "AAA", tests: ["dd"], label: "a double-double", n: 20, bar: 11, start: "2026-04-01", source: "box" },
        { id: "k5", name: "Big Towns", team: "AAA", tests: R10, label: "10+ rebounds", n: 20, bar: 12, start: "2026-04-01", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: T15, label: "15+ points", n: 167, bar: 41, start: "2024-03-26", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: T10, label: "10+ points", n: 233, bar: 82, start: "2023-10-30", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: T30, label: "30+ points", n: 6, bar: 6, start: "2026-10-28", source: "box" },
        { id: "k7", name: "Sits Out", team: "AAA", tests: T10, label: "10+ points", n: 100, bar: 82, source: "box" }] };
      const Z2 = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0, min: 30, starter: true };
      const Q = (id, name, o) => ({ ...Z2, id, name, ...o });
      const side = (o = {}) => [Q("k1", "Low Guy", { pts: 12 }), Q("k2", "Old File", { pts: 12 }), Q("k3", "Long Run", { pts: 14 }), Q("k4", "Round Run", { pts: 11 }), Q("k5", "Big Towns", { pts: 12, reb: 10, ast: 7 }),
        Q("k6", "Shai Guy", { pts: 31, ...o.shai }), Q("k7", "Sits Out", { pts: 0, min: 0, starter: false })];
      const g6 = (o = {}, b = {}) => [{ id: "rz1", status: "live", period: 3, clock: "6:00", away: { tricode: "AAA", score: 96 }, home: { tricode: "BBB", score: 90 }, boxscore: { away: side(b), home: [Q("h9", "Home Nine", { pts: 10 })] }, ...o }];
      const go6 = async (games, own) => { const r = run({ games, date: "20261109", extra: own ? { runAlertChecks: function () { this.fireStory("streak-rz1-k5", { type: "streak", icon: "📊 21 STRAIGHT", text: "Big Towns (AA) — 21 straight double-doubles, dating to last season", gameId: "rz1" }); } } : {} }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
      const a = pick(await go6(g6()), "cc-run-"), old6 = pick(await go6(g6()), "cc-streak-");
      ok(!a["k1-rz1"] && !a["k2-rz1"] && !old6["k2-rz1"] && !a["k3-rz1"] && !a["k7-rz1"]
        && a["k4-rz1"]?.icon === "🔥 STREAK EXTENDED" && a["k4-rz1"].text === "Round Run (AAA) — 10+ points in 350 straight games (since 4/25/21)" && a["k4-rz1"].sub === "Command Center · 11 pts"
        && a["k5-rz1"]?.text === "Big Towns (AAA) — a double-double in 21 straight games (since 4/1/26); also 10+ rebounds in 21 straight"
        && a["k6-rz1"]?.text === "Shai Guy (AAA) — 30+ points in 7 straight games (since 10/28/26)",
        "bridge v36 (0.166.0): a run under its bar gets no card (10+ points in 6 straight; the bar is 82), nor does an old file's notes run with no bar; a long run is carded when it reaches a round mark (350, not 347); one card a player, the run furthest past its bar with the others after it; a player who sits is left alone",
        JSON.stringify(Object.entries(a).map(([k, c]) => [k, c.icon, c.text])));
      { // v122 (the user, 12/26, 6:09 PM: "Please add a back to the streak card for 30-point games … Title: the streak … First row: tonight, with
        // his points so far, updating as he scores … Then the earlier games in the streak, newest first: points, date, and opponent with vs or @ …
        // Show up to 9 earlier games, then \"+ N more\" … STREAK IN DANGER and STREAK ENDS should get the same back … Nothing changes on the front").
        const fd = featData; featData = JSON.parse(JSON.stringify(fd)); const sh = featData.streaks.find((s) => s.id === "k6" && s.label === "30+ points");
        sh.games = [["2026-11-08", 33, "CCC", 1], ["2026-11-06", 41, "DDD", 0], ["2026-11-04", 30, "EEE", 2], ["2026-11-02", 36, "FFF", 0], ["2026-10-31", 32, "GGG", 1], ["2026-10-28", 35, "HHH", 0]];
        const all1 = pick(await go6(g6()), "cc-run-"), x1 = all1["k6-rz1"], x2 = pick(await go6(g6({}, { shai: { pts: 34 } })), "cc-run-")["k6-rz1"];
        const xe = pick(await go6(g6({ status: "final", period: 4, clock: "0:00" }, { shai: { pts: 22 } })), "cc-run-")["k6-rz1"];
        const xd = pick(await go6(g6({ period: 4, clock: "3:00" }, { shai: { pts: 22 } })), "cc-run-")["k6-rz1"];
        sh.n = 12; sh.games = [...sh.games, ["2026-10-26", 31, "III", 1], ["2026-10-24", 38, "JJJ", 0], ["2026-10-22", 30, "KKK", 1]];
        const xl = pick(await go6(g6()), "cc-run-")["k6-rz1"];
        featData = fd;
        // v123 (the user, 12/26, 9:20 PM, of "Command Center · 12 pts, 7 reb, 2 ast, 4 stl" under a 3+ steals run: "I don't need a full line for an extended streak")
        featData = JSON.parse(JSON.stringify(fd)); featData.streaks = [{ id: "k6", name: "Shai Guy", team: "AAA", tests: [{ k: "stl", min: 3 }], label: "3+ steals", n: 4, bar: 4, start: "2026-12-18", source: "box" }];
        const st123 = pick(await go6(g6({}, { shai: { stl: 4 } })), "cc-run-")["k6-rz1"]; featData = fd;
        ok(st123?.icon === "🔥 STREAK EXTENDED" && st123.text === "Shai Guy (AAA) — 3+ steals in 5 straight games (since 12/18/26)" && st123.sub === "Command Center · 4 stl" && x1.sub === "Command Center · 31 pts" && all1["k5-rz1"].sub === "Command Center · 12 pts, 10 reb, 7 ast",
          "bridge v123: the line under a STREAK EXTENDED card has only the numbers the run is about (a steals run: his steals; a points run: his points); a double-double run keeps points, rebounds and assists", JSON.stringify([st123?.icon, st123?.sub, x1.sub, all1["k5-rz1"]?.sub]));
        const txt = (c) => String(c?.backHtml || "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
        ok(x1?.text === a["k6-rz1"].text && x1.icon === a["k6-rz1"].icon && x1.sub === a["k6-rz1"].sub && x1.backHint === "the streak's games" && xe?.backHint === x1.backHint && xd?.backHint === x1.backHint && !("backHint" in JSON.parse(JSON.stringify(all1["k4-rz1"])))
          && /^\|🔥 7 straight games with 30\+ points\|Tonight\| \|31\| pts · @ BBB\|11\/8(?:\/26)?\| \|33\| pts · vs CCC\|11\/6(?:\/26)?\| \|41\| pts · @ DDD\|/.test(txt(x1)) && /\|10\/28(?:\/26)?\| \|35\| pts · @ HHH\|$/.test(txt(x1)) && !/more/.test(txt(x1))
          && /Tonight\| \|34\| pts/.test(txt(x2)) && x2.text === x1.text && /\| \|30\| pts · vs EEE\|/.test(txt(x1)) /* a neutral site reads "vs" */
          && /STREAK ENDS/.test(xe?.icon || "") && /^\|🔥 6 straight games with 30\+ points\|Tonight\| \|22\| pts · @ BBB · the streak ends\|11\/8/.test(txt(xe))
          && /STREAK IN DANGER/.test(xd?.icon || "") && /^\|🔥 6 straight games with 30\+ points\|Tonight\| \|22\| pts · @ BBB\|11\/8/.test(txt(xd))
          && /^\|🔥 13 straight games with 30\+ points\|/.test(txt(xl)) && /\|\+ 3 more\|$/.test(txt(xl)) && (txt(xl).match(/ pts/g) || []).length === 10
          && all1["k4-rz1"] && all1["k4-rz1"].backHtml === undefined && all1["k5-rz1"].backHtml === undefined && a["k6-rz1"].backHtml === undefined,
          "bridge v122: a run of 30+ points has its games on the back of its STREAK EXTENDED, STREAK IN DANGER and STREAK ENDS cards: the streak as the title, tonight first with his points as they stand (the back follows his points; the front does not change), then the earlier games newest first with vs or @, nine at most and \"+ N more\"; a card for any other run, and a 30-point run the file has no games for, keeps no back",
          JSON.stringify([txt(x1), txt(xe).slice(0, 90), xd?.icon, txt(xd).slice(0, 80), txt(xl).slice(-40), all1["k4-rz1"]?.backHtml]));
      }
      const b6 = await go6(g6(), true), bb = pick(b6, "cc-run-");
      ok(bb["k5-rz1"]?.text === "Big Towns (AAA) — a double-double in 21 straight games (since 4/1/26); also 10+ rebounds in 21 straight" && b6.cards.get("streak-rz1-k5")?.icon === "📊 21 STRAIGHT" && bb["k4-rz1"] && bb["k6-rz1"],
        "bridge v120 (the user's decision of 12/24, in NBA Live's note: \"the Command Center owns streak cards. NBA Live will remove its own once yours cover them\"; its ask: \"stop holding cc-run back for an NBA Live card\"; v36 and v37 had left the run to NBA Live's card): where NBA Live's own streak card is up for a player (\"21 straight double-doubles\"), the bridge's card for that run goes up beside it; other players' cards are untouched", JSON.stringify(bb["k5-rz1"] || null));
      const lateG = await go6(g6({ period: 4, clock: "4:30" }, { shai: { pts: 13 } })), lt = pick(lateG, "cc-run-");
      ok(lt["k6-rz1"]?.icon === "⚠️ STREAK IN DANGER" && lt["k6-rz1"].text === "Shai Guy (AAA) — 13 points, needs 15+ points for 168 straight games, 4:30 left in the 4th; also at risk: 30+ points (6 straight)",
        "bridge v36: in the last six minutes a run at its bar that tonight's line doesn't meet is in danger: the run furthest past its bar leads (15+ points for 168 straight, 2 points short), with what else is short", JSON.stringify(lt["k6-rz1"]));
      const sh = lateG.ctx.GAMES[0].boxscore.away.find((p) => p.id === "k6"); sh.pts = 16; lateG.ctx.runAlertChecks(); await flush();
      const mid = pick(lateG, "cc-run-")["k6-rz1"];
      lateG.ctx.GAMES[0].status = "final"; lateG.ctx.runAlertChecks(); await flush();
      const fin6 = pick(lateG, "cc-run-")["k6-rz1"];
      ok(mid?.icon === "⚠️ STREAK IN DANGER" && /^Shai Guy \(AAA\) — 16 points, needs 30\+ points for 7 straight games/.test(mid.text)
        && fin6?.icon === "🧊 STREAK ENDS" && fin6.text === "Shai Guy (AAA) — his run of 6 straight games with 30+ points (since 10/28/26) ends (16 pts, 0 reb, 0 ast)",
        "bridge v36: once he is past 15 the warning moves to the run still short (30+ points), and at the final that run ends with his line; the 15+ and 10+ runs, extended but not at a round mark, say nothing", JSON.stringify([mid, fin6]));
      const safe = await go6(g6({ period: 4, clock: "4:30" }, { shai: { pts: 9 } }));
      const s9 = safe.ctx.GAMES[0].boxscore.away.find((p) => p.id === "k6"); const before9 = pick(safe, "cc-run-")["k6-rz1"]?.icon; s9.pts = 36; safe.ctx.runAlertChecks(); await flush();
      ok(before9 === "⚠️ STREAK IN DANGER" && pick(safe, "cc-run-")["k6-rz1"]?.icon === "🔥 STREAK EXTENDED" && /30\+ points in 7 straight/.test(pick(safe, "cc-run-")["k6-rz1"].text) && /var VERSION = (?:3[7-9]|[4-9]\d|\d{3,});/.test(code),
        "bridge v36: a warning he answers is replaced by the mark he reaches (or taken down when there is none)", JSON.stringify(pick(safe, "cc-run-")["k6-rz1"]));
      // v37 (0.168.0): the league leader in 10+ and 20+ points every game; NBA Live's own card up: only a leader's card or a long run's round mark is added
      featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {}, teamStreaks: [], streaks: [
        { id: "k3", name: "Long Run", team: "AAA", tests: T10, label: "10+ points", n: 346, bar: 82, start: "2021-04-25", source: "box", leader: true, everyGame: true },
        { id: "k4", name: "Second Run", team: "AAA", tests: T10, label: "10+ points", n: 233, bar: 82, start: "2023-10-30", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: [{ k: "pts", min: 25 }], label: "25+ points", n: 12, bar: 11, start: "2026-10-31", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: T30, label: "30+ points", n: 6, bar: 5, start: "2026-10-28", source: "box" },
        { id: "k6", name: "Shai Guy", team: "AAA", tests: T15, label: "15+ points", n: 174, bar: 41, start: "2024-03-26", source: "box" }] };
      const go7 = async (games, own) => { const r = run({ games, date: "20261109", extra: own ? { runAlertChecks: function () { this.fireStory("streak-rz1-k6", { type: "streak", icon: "🔥 7 STRAIGHT", text: "Shai Guy (AA) — 7 straight 30-point games", gameId: "rz1" }); } } : {} }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
      const v7 = pick(await go7(g6()), "cc-run-"), v7own = pick(await go7(g6(), true), "cc-run-");
      const v7low = pick(await go7(g6({}, { shai: { pts: 32 } }).map((g) => ({ ...g, boxscore: { ...g.boxscore, away: g.boxscore.away.map((p) => (p.id === "k6" ? { ...p, pts: 32 } : p)) } })), true), "cc-run-");
      ok(v7["k3-rz1"]?.text === "Long Run (AAA) — 10+ points in 347 straight games (since 4/25/21), the longest active run in the NBA" && v7["k3-rz1"].sub === "Command Center · 14 pts" && !v7["k4-rz1"]
        && v7["k6-rz1"]?.text === "Shai Guy (AAA) — 15+ points in 175 straight games (since 3/26/24); also 30+ points in 7 straight, 25+ points in 13 straight"
        && v7own["k6-rz1"]?.text === v7["k6-rz1"].text && v7own["k3-rz1"],
        "bridge v37 (0.168.0; the user, 11/26): the league's longest active run of 10+ points is carded every game it grows and says so (347), the second-longest only at round marks; the small print is his line (v120; it was \"Command Center\"); with NBA Live's own \"7 straight 30-point games\" up his card is the same card (v120, the user's decision of 12/24: the Command Center owns streak cards; v37 had left the 30+ and the every-game 25+ run out of it), while a long run's round mark (15+ points, 175) still is",
        JSON.stringify([v7["k3-rz1"]?.text, v7["k6-rz1"]?.text, v7own["k6-rz1"]?.text, Object.keys(v7low)]));
      // the made-three run on the all-time list (Stephen Curry's): every game, and in danger late while he has none
      { const keep7 = featData.streaks;
        featData.streaks = [{ id: "k3", name: "Long Run", team: "AAA", tests: [{ k: "fg3m", min: 1 }], label: "a made three", n: 102, source: "list", since: "1967-68", list: [{ name: "Long One", n: 268 }, { name: "Six Man", n: 110 }] }];
        const cold = await go7(g6({ period: 4, clock: "3:10" })), c1 = pick(cold, "cc-streak-")["k3-rz1"];
        const tg = cold.ctx.GAMES[0].boxscore.away.find((p) => p.id === "k3"); tg.tpm = 1; cold.ctx.runAlertChecks(); await flush();
        const c2 = pick(cold, "cc-streak-")["k3-rz1"];
        ok(c1?.icon === "⚠️ STREAK IN DANGER" && c1.text === "Long Run (AAA) — 0 threes, needs a made three for 103 straight games, 3:10 left in the 4th" && c2?.icon === "🔥 STREAK EXTENDED" && /^Long Run \(AAA\) — a made three in 103 straight games, the 3rd-longest since 1967-68/.test(c2.text),
          "bridge v37 (the user, 11/26: \"Keep curry at each game … does curry get one if he is close to not extending the streak?\"): the made-three run on the all-time list is carded every game he makes one, and in the last six minutes without one it is \"in danger\"", JSON.stringify([c1, c2?.text]));
        featData.streaks = keep7; }
      featData.streaks = featData.streaks.filter((x) => x.label !== "15+ points");
      const v7q = pick(await go7(g6(), true), "cc-run-"), v7n = pick(await go7(g6()), "cc-run-");
      ok(v7q["k6-rz1"]?.text === v7n["k6-rz1"]?.text && v7n["k6-rz1"]?.text === "Shai Guy (AAA) — 30+ points in 7 straight games (since 10/28/26); also 25+ points in 13 straight",
        "bridge v37: \"25+ points in 13 straight\" beside NBA Live's \"7 straight 30-point games\" (the user's two cards of 11/25) is the bridge's one card, led by the 30+ run, whether or not NBA Live's own card is up (v120, the user's decision of 12/24: the Command Center owns streak cards; v37 had left it to NBA Live's)", JSON.stringify([v7q["k6-rz1"] || null, v7n["k6-rz1"]?.text]));
      // v120: what NBA Live's own streak card carried is under ours
      { const T2055 = [{ k: "pts", min: 20 }, { k: "reb", min: 5 }, { k: "ast", min: 5 }], MK = { n: 20, name: "Luka Dončić", when: "2019", since: 1976, all: { n: 29, name: "Oscar Robertson", when: "1964-65" } };
        featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {}, teamStreaks: [], streaks: [
          { id: "k5", name: "Big Towns", team: "AAA", tests: ["dd"], label: "a double-double", n: 20, bar: 10, start: "2026-04-01", source: "box", seasons: [["2025-26", 4], ["2026-27", 16]] },
          { id: "k4", name: "Round Run", team: "AAA", tests: T2055, label: "a 20-5-5 game", n: 19, bar: 10, start: "2026-10-01", source: "box", mark: MK },
          { id: "k3", name: "Long Run", team: "AAA", tests: [{ k: "pts", min: 20 }], label: "20+ points", n: 125, source: "list", since: "1946-47", ever: true, title: "Longest 20-point-game streaks", foot: "regular season · NBA/BAA",
            list: [{ name: "Wilt Chamberlain", n: 126, start: "1961-10-19", end: "1963-01-19" }, { name: "Oscar Robertson", n: 79, start: "1963-10-22", end: "1964-10-20" }] }] };
        const box = [Q("k5", "Big Towns", { pts: 12, reb: 10, ast: 7 }), Q("k4", "Round Run", { pts: 22, reb: 6, ast: 5 }), Q("k3", "Long Run", { pts: 21 })];
        const gm = [{ id: "rz1", status: "live", period: 3, clock: "6:00", away: { tricode: "AAA", score: 96 }, home: { tricode: "BBB", score: 90 }, boxscore: { away: box, home: [Q("h9", "Home Nine", { pts: 10 })] } }];
        // one browser's store and a clock that moves: the card's time is asked of the same page later and of a fresh page
        const ck = { now: Date.UTC(2026, 10, 10, 1, 0, 0) }, mem120 = {}, store120 = { getItem: (x) => (x in mem120 ? mem120[x] : null), setItem: (x, v) => { mem120[x] = String(v); } };
        const own120 = { runAlertChecks: function () { this.fireStory("streak-rz1-k5", { type: "streak", icon: "📊 21 STRAIGHT", text: "Big Towns (AA) — 21 straight double-doubles, dating to last season", gameId: "rz1" }); } };
        const r = run({ games: gm, date: "20261109", clock: ck, extra: { localStorage: store120, ...own120 } });
        await flush(); r.ctx.runAlertChecks(); await flush();
        const c5 = r.cards.get("cc-run-k5-rz1"), c4 = r.cards.get("cc-run-k4-rz1"), c3 = r.cards.get("cc-streak-k3-rz1");
        ck.now += 9 * 60e3; gm[0].clock = "0:40"; box[0].pts = 30; box[0].reb = 14; r.ctx.runAlertChecks(); await flush(); r.ctx.runAlertChecks(); await flush();
        const c5b = r.cards.get("cc-run-k5-rz1");
        ck.now += 20 * 60e3; gm[0].period = 4; gm[0].clock = "3:00"; box[0].pts = 34; box[0].ast = 9;
        const r2 = run({ games: gm, date: "20261109", clock: ck, extra: { localStorage: store120, ...own120 } });
        await flush(); r2.ctx.runAlertChecks(); await flush(); r2.ctx.runAlertChecks(); await flush();
        const c5r = r2.cards.get("cc-run-k5-rz1");
        ok(c5?.icon === "🔥 STREAK EXTENDED" && c5.text === "Big Towns (AAA) — a double-double in 21 straight games (since 4/1/26)" && c5.sub === "Command Center · 12 pts, 10 reb, 7 ast · last 4 of 2025-26 + 17 this season"
          && c5b?.sub === "Command Center · 30 pts, 14 reb, 7 ast · last 4 of 2025-26 + 17 this season" && c5b.text === c5.text && c5b.icon === c5.icon && typeof c5.wt === "number" && c5b.wt === c5.wt && c5b.t === c5.t
          && c5r?.sub === "Command Center · 34 pts, 14 reb, 9 ast · last 4 of 2025-26 + 17 this season" && c5r.text === c5.text && c5r.wt === c5.wt && c5r.t === c5.t && !("cc-bridge-runline" in mem120) && !/cc-bridge-runline|lineStore|keepLines/.test(code)
          && c4?.icon === "🏆 STREAK EXTENDED — RECORD TIED SINCE 1976" && c4.text === "Round Run (AAA) — a 20-5-5 game in 20 straight games (since 10/1/26)" && c4.sub === "Command Center · 22 pts, 6 reb, 5 ast · ties 20 · Luka Dončić (2019) · all-time 29, Oscar Robertson (1964-65)"
          && c3?.icon === "🏆 STREAK EXTENDED — RECORD TIED" && c3.text === "Long Run (AAA) — 20+ points in 126 straight games, tied for the longest ever" && c3.sub === "Command Center · 21 pts · ties 126 · Wilt Chamberlain (1961-63)"
          && /Longest 20-point-game streaks/.test(c3.backHtml || "") && /<strong>126<\/strong> · Long Run · tonight/.test(c3.backHtml) && /Wilt Chamberlain \(1961-63\)/.test(c3.backHtml) && /regular season · NBA\/BAA/.test(c3.backHtml),
          "bridge v120 (the user's decision of 12/24, in NBA Live's note: \"the Command Center owns streak cards. NBA Live will remove its own once yours cover them\"; his \"Your picks are good\" to the figure of the words): a STREAK EXTENDED card has under it his line, which is the box score's on every read and follows the game (the user, 12/24, 9:53 PM: \"A\", after NBA Live's check: \"At the final Curry's card still says '3 pts, 0 reb, 1 ast, 1 3PM'; he finished with 32 points\") while the card keeps the time it went up with, on the same page nine minutes later and on a fresh page after a refresh, and no line is kept in the browser; and the season split of a run that crosses seasons, in NBA Live's words; it goes up beside NBA Live's own card for the same run; a 20-5-5 run that ties the mark since 1976 says RECORD TIED SINCE 1976 and names the all-time 29; a run that ties the top of its all-time list says RECORD TIED, \"tied for the longest ever\", and has the list on its back",
          JSON.stringify([c5 && [c5.icon, c5.text, c5.sub, c5.t, c5.wt], c5b && [c5b.sub, c5b.t, c5b.wt], c5r && [c5r.sub, c5r.t, c5r.wt], c4 && [c4.icon, c4.text, c4.sub], c3 && [c3.icon, c3.text, c3.sub, c3.backHtml]]));
      }
      featData = keep;
    }
    // v33 (0.142.6): games-played runs. Every 50th game or a pass on the active list gets a card; a plain game doesn't;
    // a final without him in his team's box ends it.
    featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {}, teamStreaks: [], streaks: [
      { id: "i1", name: "Iron One", team: "AAA", tests: ["play"], label: "a game played", n: 199, source: "gp", list: [{ name: "Long Man", n: 653 }, { name: "Third Guy", n: 111 }] },
      { id: "i2", name: "Iron Two", team: "AAA", tests: ["play"], label: "a game played", n: 111, source: "gp", list: [{ name: "Long Man", n: 653 }, { name: "Iron One", n: 199 }, { name: "Third Guy", n: 111 }] },
      { id: "i3", name: "Iron Three", team: "AAA", tests: ["play"], label: "a game played", n: 120, source: "gp", list: [{ name: "Long Man", n: 653 }, { name: "Iron One", n: 199 }] },
      { id: "i4", name: "Iron Four", team: "AAA", tests: ["play"], label: "a game played", n: 150, source: "gp", list: [{ name: "Long Man", n: 653 }, { name: "Iron One", n: 199 }] }] };
    const ir = (o = {}) => [{ id: "iz1", status: "live", period: 1, clock: "9:00", away: { tricode: "AAA", score: 10 }, home: { tricode: "BBB", score: 8 },
      boxscore: { away: [P("i1", "Iron One", { min: 2, starter: true }), P("i2", "Iron Two", { min: 3, starter: false }), P("i3", "Iron Three", { min: 4 }), P("i4", "Iron Four", { min: 0, starter: false })], home: [P("h1", "Home One", {})] }, ...o }];
    // v118 (NBA Live's note of 12/24: "a run from the all-time list and a games-played run share that key"): the games-played card
    // is cc-streak-gp-<player>-<game>; nothing of it is on the stat run's key.
    const g1 = pick(await go(ir()), "cc-streak-");
    ok(g1["gp-i1-iz1"]?.text === "Iron One (AAA) — 200 straight games played, the 2nd-longest active run" && g1["gp-i1-iz1"].gameId === "iz1" && !g1["gp-i2-iz1"]
      && !g1["gp-i3-iz1"] && !g1["gp-i4-iz1"] && !Object.keys(g1).some((k) => !k.startsWith("gp-")),
      "bridge v34 (0.142.7; v118: on its own key, cc-streak-gp-<player>-<game>): a games-played run gets a card on its 50th, 100th… game only; passing a name on the active list (everyone adds one at a time) and an ordinary night get none", JSON.stringify(g1));
    const gf = pick(await go(ir({ status: "final", period: 4, clock: "0:00" })), "cc-streak-");
    ok(gf["gp-i4-iz1"]?.icon === "🧊 STREAK ENDS" && gf["gp-i4-iz1"].text === "Iron Four (AAA) — his run of 150 straight games played ends (the 3rd-longest active run in the NBA)" && !gf["gp-i3-iz1"] && !gf["i4-iz1"],
      "bridge v33: at the final, a run whose man is in his team's box without playing ends", JSON.stringify(gf));
    const gs = pick(await go(ir({ status: "final", period: 4, clock: "0:00", plays: [{ badge: "sub", qtr: 4, playerId: "i4", playerOutId: "h9", desc: "Iron Four enters the game" }] })), "cc-streak-");
    ok(!gs["gp-i4-iz1"] && !gs["i4-iz1"], "bridge v34: a few seconds on the floor (0 minutes, empty line) counts when the play-by-play shows him: no ends card", JSON.stringify(gs));
    {
      // v127 (the user, 1/1/27, of Julian Champagnie's STREAK ENDS card at the final of a game he was listed out of since 1 PM:
      // "if he was on the injury report as out, why is this coming after the end of the game")
      injData = { date: "2026-11-09", players: [{ team: "AAA", name: "Iron Four", status: "Out", reason: "Rest" }, { team: "AAA", name: "Iron Two", status: "Out", reason: "Rest" }] };
      const words = "Iron Four (AAA) — out tonight: his run of 150 straight games played ends (the 3rd-longest active run in the NBA)";
      // v128 (the user, 1/2/27: "No need to create the alert after the first game has begun that day"): one page from before the
      // tip through the final keeps the card it made before the tip; a page that first sees the game live or final makes none
      const gm8 = ir({ status: "scheduled", period: 0, clock: "" }), r8 = run({ games: gm8, date: "20261109" });
      await flush(); r8.ctx.runAlertChecks(); await flush();
      const pre = pick(r8, "cc-streak-");
      gm8[0].status = "live"; gm8[0].period = 1; gm8[0].clock = "9:00"; r8.ctx.runAlertChecks(); await flush(); r8.ctx.runAlertChecks(); await flush();
      const live = pick(r8, "cc-streak-");                             // Iron Two is listed out and is playing (3 minutes): his card comes down
      gm8[0].status = "final"; gm8[0].period = 4; gm8[0].clock = "0:00"; r8.ctx.runAlertChecks(); await flush(); r8.ctx.runAlertChecks(); await flush();
      const fin = pick(r8, "cc-streak-");
      const lateLive = pick(await go(ir()), "cc-streak-"), lateFin = pick(await go(ir({ status: "final", period: 4, clock: "0:00" })), "cc-streak-");
      injData = null;
      ok(pre["gp-i4-iz1"]?.text === words && pre["gp-i4-iz1"].icon === "🧊 STREAK ENDS" && pre["gp-i2-iz1"]?.text === "Iron Two (AAA) — out tonight: his run of 111 straight games played ends (the 3rd-longest active run in the NBA)"
        && live["gp-i4-iz1"]?.text === words && !live["gp-i2-iz1"] && fin["gp-i4-iz1"]?.text === words && !fin["gp-i2-iz1"] && !fin["gp-i3-iz1"],
        "bridge v127: a games-played run whose man is listed out gets its STREAK ENDS card before the game, keeps the same words through the game and the final, and a man listed out who plays has none",
        JSON.stringify({ pre, live: Object.fromEntries(Object.entries(live).map(([k, c]) => [k, c.text])), fin: Object.fromEntries(Object.entries(fin).map(([k, c]) => [k, c.text])) }));
      ok(!lateLive["gp-i4-iz1"] && !lateLive["gp-i2-iz1"] && !lateFin["gp-i4-iz1"] && !lateFin["gp-i2-iz1"] && lateLive["gp-i1-iz1"]?.text === "Iron One (AAA) — 200 straight games played, the 2nd-longest active run",
        "bridge v128 (the user, 1/2/27: \"No need to create the alert after the first game has begun that day\"): a player on the report whose card was not made before the tip gets none once the game is live or final; the other games-played cards are as before",
        JSON.stringify({ lateLive: Object.fromEntries(Object.entries(lateLive).map(([k, c]) => [k, c.text])), lateFin: Object.fromEntries(Object.entries(lateFin).map(([k, c]) => [k, c.text])) }));
    }
    featData = null;
  }
  {
    // 0.276.1 (NBA Live 2026.12.07.5, pasted by the user 12/7: "JJ's call on the 40-point case: when your 40-point-game card
    // is up, NBA Live shows no 40-point card of its own for that player … held while cc-feat-p40-<player id>-<game id> is in
    // ALERT_STORIES, ended or not … If your card is deleted, NBA Live's card comes back at its next alert pass"). So NBA Live
    // now rests on the bridge's card being there, under one key, from the verge through the final. This holds the bridge to it.
    featData = { v: 1, today: "2026-11-09", asOf: "2026-11-07", through: "2026-11-08", boards: {
      p40: { label: "40-point games", one: "40-point game", min: { pts: 40 }, rows: [{ name: "Old Scorer", now: 50 }, { name: "Tie Target", now: 46 }, { name: "Forty Man", id: "q1", team: "AAA", live: true, now: 45, games: [] },
        { name: "No Move", id: "q3", team: "AAA", live: true, now: 30, games: [] }] } }, streaks: [], teamStreaks: [] };   // No Move's 31st would pass or tie nobody
    const Z = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0, min: 30, starter: true };
    const gm = (pts, o = {}) => [{ id: "gz1", status: "live", period: 3, clock: "6:00", away: { tricode: "AAA", score: 96 }, home: { tricode: "BBB", score: 90 },
      boxscore: { away: [{ ...Z, id: "q1", name: "Forty Man", pts }, { ...Z, id: "q2", name: "Off Board", pts: 41 }, { ...Z, id: "q3", name: "No Move", pts: 42 }], home: [{ ...Z, id: "h9", name: "Home Nine", pts: 10 }] }, ...o }];
    const K = "cc-feat-p40-q1-gz1", deleted = [];
    const spy = (r) => { const del = r.ctx.ALERT_STORIES.delete; r.ctx.ALERT_STORIES.delete = (k) => { deleted.push(k); return del(k); }; return r; };
    const step = async (r, f) => { f(r.ctx.GAMES[0], r.ctx.GAMES[0].boxscore.away[0]); r.ctx.runAlertChecks(); await flush(); return r.cards.get(K); };
    // one read at a time (the second-read wait off)
    const r = spy(run({ games: gm(38) })); await flush(); r.ctx.runAlertChecks(); await flush();
    const verge = r.cards.get(K), offBoard = [...r.cards.keys()].filter((k) => k.startsWith("cc-feat-p40-") && k !== K);
    const hit = await step(r, (g, p) => { p.pts = 41; });
    const more = await step(r, (g, p) => { p.pts = 44; g.period = 4; g.clock = "2:00"; });
    const fin = await step(r, (g) => { g.status = "final"; g.clock = "0:00"; });
    ok(verge?.icon === "👀 ON THE VERGE" && verge.text === "Forty Man (AAA) — at 38 points: his 46th 40-point game, tying Tie Target for 2nd all-time" && verge.chase?.stat === "pts" && verge.chase.need === 2 && !verge.ended && !offBoard.length
      && hit?.icon === "📊 CAREER FEAT" && hit.text === "Forty Man (AAA) — his 46th 40-point game, tying Tie Target for 2nd all-time" && hit.chase === undefined && !hit.ended
      && more?.icon === "📊 CAREER FEAT" && more.statLine === "44 PTS" && fin?.icon === "📊 CAREER FEAT" && fin.live === false && !deleted.includes(K),
      "bridge (NBA Live 2026.12.07.5 holds its 40-PT GAME card while this key is there): the 40-point card keeps one key, cc-feat-p40-<player id>-<game id>, from ON THE VERGE (which carries chase) to CAREER FEAT (which doesn't), stays through more points and the final, and the bridge never deletes it; a 40-point scorer who isn't on the board gets no such key, and neither does a board player whose 40-point game passes or ties nobody",
      JSON.stringify({ verge: verge && [verge.icon, verge.text, verge.chase], hit: hit && [hit.icon, hit.text], more: more && more.statLine, fin: fin && [fin.icon, fin.live], offBoard, deleted }));
    // a take-back (a scoring change) is written on the same key and ends it; scoring again brings the card back
    const back = await (async () => { const x = spy(run({ games: gm(41) })); await flush(); x.ctx.runAlertChecks(); await flush(); const was = x.cards.get(K);
      const gone = await step(x, (g, p) => { p.pts = 39; }); const again = await step(x, (g, p) => { p.pts = 42; }); return { was, gone, again }; })();
    ok(back.was?.icon === "📊 CAREER FEAT" && back.gone?.ended === true && /no longer a 40-point game \(39 pts\)/.test(back.gone.text) && back.again?.icon === "📊 CAREER FEAT" && !back.again.ended && !deleted.includes(K),
      "bridge: a 40-point game taken back (41 to 39) is said on the same key and the card is ended, not deleted, so NBA Live's 37-39 WATCH returns by its own rule; at 42 the card is live again", JSON.stringify(back));
    // a verge card that no longer applies and never became a 40-point game is the one case the bridge deletes the key
    const dropped = await (async () => { const x = spy(run({ games: gm(36) })); await flush(); x.ctx.runAlertChecks(); await flush(); const had = !!x.cards.get(K); const n = deleted.length;
      const after = await step(x, (g, p) => { p.pts = 34; }); return { had, after: !!after, del: deleted.slice(n) }; })();
    ok(dropped.had && !dropped.after && dropped.del.includes(K), "bridge: the only time the 40-point key is deleted is a verge card whose player is no longer within 5 of 40 and never got there (36 corrected to 34)", JSON.stringify(dropped));
    // with the second-read wait on (as NBA Live runs it): on the read where he reaches 40 the key still shows the verge words
    const clock = { now: 5e12 }, w = run({ games: gm(38), hold: true, clock }); await flush();
    let secs = 360;
    const tick = async (f) => { const g = w.ctx.GAMES[0]; secs -= 12; g.clock = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0"); if (f) f(g, g.boxscore.away[0]); clock.now += 12e3; w.ctx.runAlertChecks(); await flush(); const c = w.cards.get(K); return c ? c.icon : null; };
    const seq = [await tick(), await tick(), await tick((g, p) => { p.pts = 41; g.away.score += 3; }), await tick()];
    ok(seq[0] === null && seq[1] === "👀 ON THE VERGE" && seq[2] === "👀 ON THE VERGE" && seq[3] === "📊 CAREER FEAT",
      "bridge, with the second-read wait on (as NBA Live runs it): each of the two cards comes on the second read that asks for it, so on the read where he reaches 40 the key still carries the ON THE VERGE words and CAREER FEAT comes one read later (for that one read neither side's card says 40: NBA Live's is held by the key, the bridge's is waiting)", JSON.stringify(seq));
    featData = null;
  }
  {
    // v60 (0.246.0; NBA Live v2026.12.05: "chase: { stat, need, name } … drop the 'N TO GO' wording … Show tonight's number
    // and the mark instead"): the notes' chases (Watch List cards).
    const it = [item({ espnId: "601", player: "Chase Pass", kind: "pass", scope: "nba", stat: "fg3m", label: "3-pointers", current: 1924, target: 1931, need: 7, importance: 60, pTonight: 0.4, passing: { player: "J.R. Smith", rank: 25, total: 1930 } }),
      item({ espnId: "602", player: "Chase Round", kind: "round", scope: "career", stat: "pts", label: "points", current: 990, target: 1000, need: 10, importance: 60, pTonight: 0.6 }),
      item({ espnId: "603", player: "Chase Dreb", kind: "round", scope: "career", stat: "dreb", label: "defensive rebounds", current: 4995, target: 5000, need: 5, importance: 60, pTonight: 0.6 })];
    watch.teams.push({ team: "NYK", items: it });
    const g6 = { id: "g6", status: "live", period: 2, clock: "6:00", away: { tricode: "NY", score: 40 }, home: { tricode: "BKN", score: 38 },
      boxscore: { away: [pl("601", { name: "Chase Pass", tpm: 2 }), pl("602", { name: "Chase Round", pts: 4 }), pl("603", { name: "Chase Dreb", dreb: 2 })], home: [] } };
    const r6 = run({ games: [g6] }); await flush(); r6.ctx.runAlertChecks(); await flush();
    watch.teams.pop();
    // v84 (the user, 12/13, of Victor Wembanyama's "nearing 5,000 points" card: "is this a record or close to it? whether
    // games played or age?"): the site's `pace` on a round-number item is worded on the card when it is for tonight.
    // Front rule: on the card's words, before and after he gets there; back rule: the lists on the back only; a place
    // worked out for a later game ("on pace for"), or a pass, adds nothing.
    {
      const rows = [[1, "Luka Dončić", 194, "2021-05-07"], [2, "LeBron James", 197, "2006-01-21"], [3, "Zion Williamson", 203, "2025-02-21"], [4, "Vince Carter", 204, "2001-04-13"], [5, "Kevin Durant", 205, "2010-02-09"], [5, "Vic Tor", 205, "2026-12-13", 1]];
      const pace = { rule: "front", when: "tonight", from: "1996-97", n: 425, say: "x", games: { value: 205, place: 5, tied: ["Kevin Durant"], rows }, age: { text: "22y 343d", place: null } };
      const young = { rule: "front", when: "tonight", from: "1996-97", n: 900, games: { value: 70, place: null }, age: { text: "19y 304d", place: 2, rows: [[1, "LeBron James", "19y 30d", "2004-01-29"], [2, "Coop Er", "19y 304d", "2026-10-21", 1]] } };
      const mk = (o) => item({ kind: "round", scope: "career", stat: "pts", label: "points", importance: 60, pTonight: 0.6, ...o });
      watch.teams.push({ team: "NYK", items: [mk({ espnId: "701", player: "Vic Tor", current: 4990, target: 5000, need: 10, pace }), mk({ espnId: "702", player: "Coop Er", current: 1494, target: 1500, need: 6, pace: young }),
        mk({ espnId: "703", player: "Back Only", current: 2990, target: 3000, need: 10, pace: { ...pace, rule: "back", games: { ...pace.games, place: 7, tied: [] } } }), mk({ espnId: "704", player: "Later On", current: 1990, target: 2000, need: 10, pace: { ...pace, when: "2026-12-15" } })] });
      const box = (a, b, c, d) => ({ away: [pl("701", { name: "Vic Tor", pts: a }), pl("702", { name: "Coop Er", pts: b }), pl("703", { name: "Back Only", pts: c }), pl("704", { name: "Later On", pts: d })], home: [] });
      const g = { id: "g84", status: "live", period: 3, clock: "6:00", away: { tricode: "NY", score: 60 }, home: { tricode: "BKN", score: 58 }, boxscore: box(6, 2, 4, 4) };
      const r = run({ games: [g] }); await flush(); r.ctx.runAlertChecks(); await flush();
      const C = (id) => r.cards.get("cc-" + id + "-g84-watch"), near = [C("701"), C("702"), C("703"), C("704")].map((x) => x && { text: x.text, back: x.backHtml || null });
      g.boxscore = box(12, 8, 4, 4); g.away.score = 72; r.ctx.runAlertChecks(); await flush(); r.ctx.runAlertChecks(); await flush();
      const made = [C("701"), C("702")].map((x) => x && x.text);
      watch.teams.pop();
      ok(near[0]?.text === "Vic Tor (NYK) — nearing 5,000 points career · would be the 5th-fewest games since 1996-97 (205, with Kevin Durant)"
        && /Fewest games to 5,000 points · since 1996-97/.test(near[0].back) && /font-weight:700[^"]*"><span class="abp-time">5\.<\/span> Vic Tor · <strong>205<\/strong> \(if tonight\)/.test(near[0].back) && /Kevin Durant · <strong>205<\/strong> \(2010\)/.test(near[0].back) && !/Youngest/.test(near[0].back)
        && near[1]?.text === "Coop Er (NYK) — nearing 1,500 points career · would be the 2nd-youngest since 1996-97 (19y 304d)" && /Youngest to 1,500 points/.test(near[1].back) && !/Fewest games/.test(near[1].back)
        && near[2]?.text === "Back Only (NYK) — nearing 3,000 points career" && /Fewest games to 3,000 points/.test(near[2].back || "")
        && near[3]?.text === "Later On (NYK) — nearing 2,000 points career" && !near[3].back
        && made[0] === "Vic Tor (NYK) — reaches 5,000 points career · the 5th-fewest games since 1996-97 (205, with Kevin Durant)" && made[1] === "Coop Er (NYK) — reaches 1,500 points career · the 2nd-youngest since 1996-97 (19y 304d)"
        && r.ctx.CC_BRIDGE.version >= 84,
        "bridge v84: a round number that would put him in the top 5 for fewest games or youngest (the site's `pace`, for tonight) says so on the milestone card, before and after he gets there, with the lists on the back; 6th to 10th is on the back only; a place worked out for a later game adds nothing",
        JSON.stringify([near, made]));
    }
    // v96 (the user, 12/19: "need alerts for Christmas Day games highs and record and what not"): on a 12/25 slate, the
    // Christmas lists from christmas.json, beside the usual cards; nothing on another day.
    {
      const sg = (rows) => ({ page: "p. 14", rows });
      xmasData = { v: 1, today: "2026-12-25", through: "Christmas 2025",
        singleGame: { pts: sg([[60, "Bernard King", 1984, "New York", "vs", "New Jersey", null], [59, "Wilt Chamberlain", 1961, "Philadelphia Warriors", "at", "New York", "2OT"], [45, "Tom Heinsohn", 1961, "Boston", "at", "Syracuse", null]]),
          ast: sg([[18, "Nate Archibald", 1972, "Kansas City-Omaha", "vs", "Milwaukee", null], [16, "Chris Paul", 2022, "Phoenix", "at", "Denver", "OT"]]),
          stl: sg([[9, "Steal One", 1990, "A", "vs", "B", null], [8, "Steal Two", 1991, "A", "vs", "B", null], [8, "Steal Three", 1992, "A", "vs", "B", null], [7, "Steal Four", 1993, "A", "vs", "B", null], [7, "Steal Five", 1994, "A", "vs", "B", null], [6, "Steal Six", 1995, "A", "vs", "B", null], [6, "Steal Seven", 1996, "A", "vs", "B", null]]),
          blk: sg([[8, "DeAndre Jordan", 2011, "LA Clippers", "at", "Golden State", null], [7, "Rudy Gobert", 2018, "Utah", "vs", "Portland", null]]),
          "3pm": sg([[9, "Jamal Murray", 2025, "Denver", "vs", "Minnesota", "OT"], [8, "Stephen Curry", 2024, "Golden State", "vs", "LA Lakers", null], [7, "Brandon Ingram", 2019, "New Orleans", "at", "Denver", null]]) },
        rookie: { pts: sg([[45, "Wilt Chamberlain", 1959, "Philadelphia Warriors", "vs", "Syracuse", null], [34, "LeBron James", 2003, "Cleveland", "at", "Orlando", "OT"]]) },
        career: { reb: [[200, "Reb One", 10], [190, "Reb Two", 9], [180, "Reb Three", 9], [170, "Reb Four", 9], [160, "Reb Five", 9], [150, "Reb Six", 9], [140, "Reb Seven", 9]],
          ftm: [[150, "Ft One", 10], [140, "Ft Two", 9], [130, "Ft Three", 9], [121, "Ft Four", 9], [120, "Ft Five", 9]],
          ast: [[145, "Oscar Robertson", 12], [142, "LeBron James", 20], [99, "Russell Westbrook", 13]], "3pm": [[32, "LeBron James", 20], [31, "James Harden", 10], [30, "Kevin Durant", 13], [28, "Stephen Curry", 12]] },
        teamGame: { pts: [[162, "Syracuse", "vs", "New York", 1960, null]], "3pm": [[21, "Philadelphia", "vs", "Milwaukee", 2019, null], [21, "New York", "vs", "Cleveland", 2025, null]] },
        franchiseHighs: { LAL: { pts: [[47, "Jerry West", "at", "New York", 1963, null]], reb: [[22, "Wilt Chamberlain", "vs", "Boston", 1970, null]], ast: [[12, "Nick Van Exel", "at", "Phoenix", 1996, null]] } },
        tripleDoubles: [[2022, "Nikola Jokić", "Denver Nuggets", "Phoenix Suns", 41, 15, 15], [2025, "Nikola Jokić", "Denver Nuggets", "Minnesota Timberwolves", 56, 16, 15], [1960, "Oscar Robertson", "x", "y", 1, 1, 1], [1961, "Oscar Robertson", "x", "y", 1, 1, 1], [1963, "Oscar Robertson", "x", "y", 1, 1, 1], [1967, "Oscar Robertson", "x", "y", 1, 1, 1]],
        fortyInDebut: [["Wilt Chamberlain", 45, 1959], ["Tracy McGrady", 43, 2000], ["Victor Wembanyama", 42, 2024]],
        players: { x1: { n: "LeBron James", t: "PHI", c: [20, 11, 9, 525, 145, 142, 30, 14, 32, 187, 119] }, x2: { n: "Stephen Curry", t: "GSW", c: [12, 5, 7, 217, 50, 74, 16, 4, 28, 72, 45] } },
        played: [], rookies: ["x4"] };
      const savedToday = watch.today; watch.today = "2026-12-25";
      const game = (o = {}) => ({ id: "gX", status: o.status || "live", period: 4, clock: "5:00", away: { tricode: "PHI", score: 100 }, home: { tricode: "LAL", score: o.lalScore || 98 },
        boxscore: { away: [pl("x1", { name: "LeBron James", pts: 20, ast: o.ast ?? 4, tpm: 1, reb: o.lbReb ?? 5, ftm: o.lbFtm ?? 0, stl: 0, blk: 0 }), pl("x4", { name: "Rook Ie", pts: o.rook ?? 10, tpm: 0, reb: 2, ast: 1 })],
          home: [pl("x3", { name: "Big Laker", pts: o.pts ?? 20, tpm: o.tpm ?? 2, reb: o.reb ?? 5, ast: o.lalAst ?? 2, stl: o.stl ?? 0, blk: 0 })] } });
      const go = async (o, date = "20261225") => { const r = run({ games: [game(o)], date }); await flush(); r.ctx.runAlertChecks(); await flush(); return r.cards; };
      const c1 = await go({ ast: 4 }), c2 = await go({ ast: 3 }), c3 = await go({ pts: 61, status: "final" }), c4 = await go({ pts: 56 }), c5 = await go({ pts: 45, status: "final" });
      const c6 = await go({ pts: 48 }), c7 = await go({ tpm: 8, status: "final" }), c7b = await go({ tpm: 7, status: "final" }), c8 = await go({ rook: 42 }), c9 = await go({ pts: 30, reb: 12, lalAst: 11 });
      const c10 = await go({ pts: 41, status: "final" });
      // v99 fixtures, run while it is still 12/25
      const d1 = await go({ pts: 58, status: "final" }), d2 = await go({ stl: 6, status: "final" }), d3 = await go({ stl: 7, status: "final" }), d4 = await go({ lbReb: 5 }), d5 = await go({ lbReb: 15 }), d6 = await go({ lbFtm: 2 }), d7 = await go({ lbFtm: 11 });
      // v100 fixtures (the 12/21 audit, finding 1), run while it is still 12/25: two games, the earlier one final
      xmasData.career.stl = [[30, "Russell Westbrook", 13], [30, "LeBron James", 20], [24, "Scottie Pippen", 7]];
      xmasData.players.x5 = { n: "Klay Thompson", t: "DEN", c: [11, 6, 5, 200, 40, 30, 10, 5, 28, 70, 20] };
      xmasData.players.x6 = { n: "Russell Westbrook", t: "DEN", c: [13, 6, 7, 300, 90, 100, 30, 3, 15, 100, 80] };
      watch.games = [{ id: "gA", start: "2026-12-25T22:00:00Z" }, { id: "gB", start: "2026-12-26T03:30:00Z" }];
      const gA = (o = {}) => ({ id: "gA", status: "final", period: 4, clock: "0:00", away: { tricode: "PHI", score: 100 }, home: { tricode: "LAL", score: 98 },
        boxscore: { away: [pl("x1", { name: "LeBron James", pts: 20, ast: 1, tpm: o.lbTpm ?? 3, reb: 2, ftm: 0, stl: o.lbStl ?? 0, blk: 0 })], home: [pl("x3", { name: "Big Laker", pts: 20, tpm: 2, reb: 5, ast: 2, stl: 0, blk: 0 })] } });
      const gB = (o = {}) => ({ id: "gB", status: "live", period: 3, clock: "5:00", away: { tricode: "DEN", score: 70 }, home: { tricode: "GSW", score: 72 },
        boxscore: { away: [pl("x6", { name: "Russell Westbrook", pts: 8, ast: 2, tpm: 0, reb: 2, ftm: 0, stl: o.rwStl ?? 0, blk: 0 }), pl("x5", { name: "Klay Thompson", pts: 9, ast: 1, tpm: o.ktTpm ?? 0, reb: 2, ftm: 0, stl: 0, blk: 0 })],
          home: [pl("x2", { name: "Stephen Curry", pts: 20, ast: 2, tpm: o.scTpm ?? 0, reb: 2, ftm: 0, stl: 0, blk: 0 })] } });
      const go2 = async (a, b) => { const r = run({ games: [gA(a), gB(b)], date: "20261225" }); await flush(); r.ctx.runAlertChecks(); await flush(); return r.cards; };
      const e1 = await go2({}, { scTpm: 6 }), e2 = await go2({}, { scTpm: 7 }), e3 = await go2({}, { scTpm: 8 }), e4 = await go2({ lbStl: 1 }, { rwStl: 2 }), e5 = await go2({}, { scTpm: 2, ktTpm: 5 });
      // v109 fixtures (the 12/22 stand-in 12/25), run while it is still 12/25: the team highs read today's earlier games
      const gA9 = (n) => { const g = gA({}); g.boxscore.home = [pl("x3", { name: "Big Laker", pts: 20, tpm: n, reb: 5, ast: 2, stl: 0, blk: 0 })]; return g; };
      const gB9 = (gsw, den = 0, status = "live") => { const g = gB({ scTpm: gsw, ktTpm: den }); g.status = status; return g; };
      const go9 = async (a, ...b) => { const r = run({ games: [gA9(a), gB9(...b)], date: "20261225" }); await flush(); r.ctx.runAlertChecks(); await flush(); return r.cards; };
      const f1 = await go9(23, 22), f2 = await go9(23, 24), f3 = await go9(23, 23), f4 = await go9(2, 22), f5 = await go9(2, 22, 23), f6 = await go9(2, 22, 22);
      const t9 = (c, team, near = "") => { const x = c.get(`cc-xmas-teamgame-gB-${team}-fg3m${near}`); return x ? `${x.icon} | ${x.text}` : null; };
      // … and when NBA Live no longer hands the earlier game over, the same from the site's file (`played`), counted once
      const lalDay = { d: "2026-12-25", home: "LAL", away: "PHI", pl: { x3: ["LAL", 60, 5, 2, 0, 0, 23, 20, 0], x1: ["PHI", 20, 2, 1, 0, 0, 3, 7, 0] } };
      const goP = async (games) => { const kept = xmasData.played; xmasData.played = [lalDay]; const r = run({ games, date: "20261225" }); await flush(); r.ctx.runAlertChecks(); await flush(); xmasData.played = kept; return r.cards; };
      const p1 = await goP([gB9(22)]), p2 = await goP([gA9(23), gB9(24)]), p3 = await goP([gB9(2)]);
      const v109p = { file: [t9(p1, "GSW"), t9(p1, "GSW", "-near")], once: t9(p2, "GSW"), far: [t9(p3, "GSW"), t9(p3, "GSW", "-near")] };
      const v109 = { late: [t9(f1, "GSW"), t9(f1, "GSW", "-near")], past: t9(f2, "GSW"), tie: t9(f3, "GSW"), alone: t9(f4, "GSW"), behind: [t9(f5, "GSW"), t9(f5, "GSW", "-near"), t9(f5, "DEN")], level: [t9(f6, "GSW"), t9(f6, "DEN")] };
      // v109, its second part (two composed 12/25s on 12/22; the user, 8:27 PM: "Go"), run while it is still 12/25: one game
      // read several times, two Lakers in it
      {
        const gT = (o = {}) => ({ id: "gT", status: o.status || "live", period: 4, clock: "5:00", away: { tricode: "PHI", score: 100 }, home: { tricode: "LAL", score: 98 },
          boxscore: { away: [pl("x1", { name: "LeBron James", pts: 20, ast: o.lbAst ?? 1, tpm: 0, reb: o.lbReb ?? 2, ftm: 0, stl: 0, blk: 0 })],
            home: [pl("x3", { name: "Big Laker", pts: o.pts ?? 20, tpm: 0, reb: o.reb ?? 5, ast: o.ast ?? 2, stl: 0, blk: 0 }), pl("x7", { name: "Other Laker", pts: 10, tpm: 0, reb: o.reb2 ?? 5, ast: 2, stl: 0, blk: 0 })] } });
        const reads = async (keys, ...os) => {
          const r = run({ games: [gT(os[0])], date: "20261225" }), out = []; await flush();
          for (const o of os) { Object.assign(r.ctx.GAMES[0], gT(o)); r.ctx.runAlertChecks(); await flush(); out.push(keys.map((k) => { const c = r.cards.get(k); return c ? `${c.icon} | ${c.text}` : null; })); }
          return out;
        };
        const wilt = "Wilt Chamberlain, 1970", K3 = "cc-xmas-team-LAL-x3-reb", K7 = "cc-xmas-team-LAL-x7-reb";
        // 1. two teammates at their team's Christmas high
        const m1 = await reads([K3, K7], { reb: 22 }, { reb: 22, reb2: 23 }, { reb: 23, reb2: 23 }), m2 = await reads([K3, K7], { reb: 22, reb2: 22 });
        const wantM = [[[`🎄 TIES TEAM CHRISTMAS RECORD | Big Laker (LAL) — 22 rebounds: ties the most by a LAL player on Christmas Day (${wilt})`, null],
          [null, `🎄 TEAM CHRISTMAS RECORD | Other Laker (LAL) — 23 rebounds: the most by a LAL player on Christmas Day (was 22, ${wilt})`],
          [`🎄 TEAM CHRISTMAS RECORD | Big Laker (LAL) — 23 rebounds: the most by a LAL player on Christmas Day, level with Other Laker today (was 22, ${wilt})`, `🎄 TEAM CHRISTMAS RECORD | Other Laker (LAL) — 23 rebounds: the most by a LAL player on Christmas Day, level with Big Laker today (was 22, ${wilt})`]],
        [[`🎄 TIES TEAM CHRISTMAS RECORD | Big Laker (LAL) — 22 rebounds: ties the most by a LAL player on Christmas Day (${wilt}; Other Laker, today)`, `🎄 TIES TEAM CHRISTMAS RECORD | Other Laker (LAL) — 22 rebounds: ties the most by a LAL player on Christmas Day (${wilt}; Big Laker, today)`]]];
        ok(JSON.stringify([m1, m2]) === JSON.stringify(wantM),
          "bridge v109: a player's card for his team's own Christmas high is read against his teammates in this game too: one a teammate has passed comes down (MIN @ UTA as 12/25: Gobert's \"12 rebounds: ties the most by a MIN player\" beside McDaniels's 13), and a number two teammates share says so",
          JSON.stringify({ m1, m2 }));
        // 2. two triple-doubles in one game
        const TD3 = "cc-xmas-td-x3", TD1 = "cc-xmas-td-x1", td = { pts: 30, reb: 12, ast: 11 };
        const n1 = await reads([TD3, TD1], td, { ...td, lbReb: 10, lbAst: 10 }), n2 = await reads([TD3, TD1], { ...td, lbReb: 10, lbAst: 10 });
        const nth = (t) => (t && (/the (\d+\w+) triple-double/.exec(t) || [])[1]) || null;
        // … and after a refresh of NBA Live (the bridge's memory gone, the kept cards back): the order stays
        const rR = run({ games: [gT(td)], date: "20261225" }); await flush(); rR.ctx.runAlertChecks(); await flush();
        delete rR.ctx.CC_BRIDGE.state.xmasTd; Object.assign(rR.ctx.GAMES[0], gT({ ...td, lbReb: 10, lbAst: 10 })); rR.ctx.runAlertChecks(); await flush();
        const n3 = [TD3, TD1].map((k) => nth(rR.cards.get(k) && rR.cards.get(k).text));
        // … and with the page really loaded again: a new bridge, no card up yet, only what it kept in the browser
        const lsT = {}, storeT = { getItem: (k) => (k in lsT ? lsT[k] : null), setItem: (k, v) => { lsT[k] = String(v); }, removeItem: (k) => { delete lsT[k]; } };
        const rS = run({ games: [gT(td)], date: "20261225", extra: { localStorage: storeT } }); await flush(); rS.ctx.runAlertChecks(); await flush();
        Object.assign(rS.ctx.GAMES[0], gT({ ...td, lbReb: 10, lbAst: 10 })); rS.ctx.runAlertChecks(); await flush();
        const rS2 = run({ games: [gT({ ...td, lbReb: 10, lbAst: 10 })], date: "20261225", extra: { localStorage: storeT } }); await flush(); rS2.ctx.runAlertChecks(); await flush();
        const n4 = [rS, rS2].map((r) => [TD3, TD1].map((k) => nth(r.cards.get(k) && r.cards.get(k).text)).join());
        ok(JSON.stringify(n1.map((r) => r.map(nth))) === JSON.stringify([["7th", null], ["7th", "8th"]]) && n2[0].map(nth).sort().join() === "7th,8th" && n3.join() === "7th,8th" && n4.join(" | ") === "7th,8th | 7th,8th"
          && n1[1][1] === "🎄 CHRISTMAS TRIPLE-DOUBLE | LeBron James (PHI) — 20 PTS, 10 REB, 10 AST: the 8th triple-double on Christmas Day (Oscar Robertson has 4)",
          "bridge v109: two triple-doubles in one Christmas game are counted one after the other, in the order the bridge first saw them (DEN @ CHI as 12/25: Giddey's and Jokić's cards both said \"the 16th\"); two on one read still get two numbers, and the order holds after a refresh (the kept cards' counts)",
          JSON.stringify({ n1, n2, n3, n4 }));
        // v110 (the user, 12/23: "Put in all the safeguards"): the Christmas debut card's record, place, watch and same-day count
        {
          const DK = "cc-xmas-debut-x3", DW = "cc-xmas-debut-x3-watch", lead = (n) => `Big Laker (LAL) — ${n} points in his first Christmas Day game: `;
          const d1 = await reads([DK, DW], { pts: 36 }, { pts: 41 }, { pts: 45 }, { pts: 46 }), d2 = await reads([DK, DW], { pts: 36 }, { pts: 36, status: "final" });
          const early = { id: "gU", status: "final", period: 4, clock: "0:00", away: { tricode: "DEN", score: 110 }, home: { tricode: "GSW", score: 120 }, boxscore: { away: [], home: [pl("x9", { name: "Early Bird", pts: 44, tpm: 0, reb: 3, ast: 2, stl: 0, blk: 0 })] } };
          const rE = run({ games: [gT({ pts: 41 }), early], date: "20261225" }); await flush(); rE.ctx.runAlertChecks(); await flush();
          const d3 = rE.cards.get(DK) ? rE.cards.get(DK).text : null;
          const wantD = [[null, `👀 CHRISTMAS DEBUT WATCH | ${lead(36)}3 players have scored 40 in a Christmas debut (the most: Wilt Chamberlain, 45 in 1959)`],
            [`🎄 40 IN A CHRISTMAS DEBUT | ${lead(41)}the 4th player to score 40 in his Christmas debut, the 4th-most in one (Wilt Chamberlain 45 in 1959, Tracy McGrady 43 in 2000, Victor Wembanyama 42 in 2024)`, null],
            [`🎄 TIES CHRISTMAS DEBUT RECORD | ${lead(45)}ties the most in a Christmas debut (Wilt Chamberlain in 1959)`, null],
            [`🎄 CHRISTMAS DEBUT RECORD | ${lead(46)}the most in a Christmas debut (was 45, Wilt Chamberlain in 1959)`, null]];
          ok(JSON.stringify(d1) === JSON.stringify(wantD) && d2[0][1] && d2[1][0] === null && d2[1][1] === null
            && d3 === `${lead(41)}the 5th player to score 40 in his Christmas debut, the 5th-most in one (Wilt Chamberlain 45 in 1959, Early Bird 44 today, Tracy McGrady 43 in 2000, Victor Wembanyama 42 in 2024)`,
            "bridge v110: a Christmas debut is watched from 35 points, the 40-point card gives its place, 45 ties and 46 sets the most in a Christmas debut, a 40-point debut earlier today is counted, and a watch that falls short comes down at the final",
            JSON.stringify({ d1, d2, d3 }));
        }
        // v112 (the user, 12/23: "Do 1, 2, and 3"): a correction takes the tenth rebound back, and the triple-double card comes down
        {
          const c1 = await reads([TD3, TD1], td, { ...td, reb: 9 }, { ...td, reb: 9, lbReb: 10, lbAst: 10 }, { ...td, lbReb: 10, lbAst: 10 });
          ok(JSON.stringify(c1.map((r) => r.map(nth))) === JSON.stringify([["7th", null], [null, null], [null, "7th"], ["8th", "7th"]]),
            "bridge v112: a Christmas triple-double card comes down when a correction takes the tenth rebound back, and the count of a later one in the game no longer waits behind it",
            JSON.stringify(c1));
        }
        // 3. the place card and the record watch
        const PM = "cc-xmas-all-x3-pts-made", PW = "cc-xmas-all-x3-pts-record";
        const w1 = await reads([PM, PW], { pts: 50 }, { pts: 56 }, { pts: 56, status: "final" });
        const wantW = [["🎄 CHRISTMAS LIST | Big Laker (LAL) — 50 points: the 3rd-most in a Christmas Day game", null],
          [null, "👀 CHRISTMAS RECORD WATCH | Big Laker (LAL) — 56 points, chasing the Christmas Day record (60, Bernard King (1984, New York vs New Jersey)); the 3rd-most in a Christmas Day game"],
          ["🎄 CHRISTMAS LIST | Big Laker (LAL) — 56 points: the 3rd-most in a Christmas Day game", null]];
        ok(JSON.stringify(w1) === JSON.stringify(wantW),
          "bridge v109: a Christmas list-place card comes down once the record watch stands (DAL @ SAS as 12/25: \"18 free throws: tied for the 3rd-most\" stayed beside the watch's 19), and is back with the final's number",
          JSON.stringify({ w1 }));
      }
      delete watch.games;
      watch.today = "2026-12-26"; xmasData.today = "2026-12-26"; const cOff = await go({ pts: 61, status: "final" }, "20261226"); watch.today = savedToday; xmasData = null;
      const T = (c, k) => c.get(k) && [c.get(k).icon, c.get(k).text].join(" | ");
      const want = {
        pass: "🎄 CHRISTMAS CAREER RECORD | LeBron James (PHI) — 146 assists on Christmas Day in 21 games: passes Oscar Robertson (145), the most ever",
        tie: "🎄 CHRISTMAS CAREER LIST | LeBron James (PHI) — 145 assists on Christmas Day in 21 games: ties Oscar Robertson (145) for the most ever",
        rec: "🎄 CHRISTMAS RECORD | Big Laker (LAL) — 61 points: the most in a Christmas Day game (was 60, Bernard King (1984, New York vs New Jersey))",
        watch: "👀 CHRISTMAS RECORD WATCH | Big Laker (LAL) — 56 points, chasing the Christmas Day record (60, Bernard King (1984, New York vs New Jersey)); the 3rd-most in a Christmas Day game",
        list: "🎄 CHRISTMAS LIST | Big Laker (LAL) — 45 points: tied for the 3rd-most in a Christmas Day game",
        team: "🎄 TEAM CHRISTMAS RECORD | Big Laker (LAL) — 48 points: the most by a LAL player on Christmas Day (was 47, Jerry West, 1963)",
        threes: "🎄 CHRISTMAS LIST | Big Laker (LAL) — 8 3-pointers: tied for the 2nd-most in a Christmas Day game",
        rookie: "👀 CHRISTMAS ROOKIE RECORD WATCH | Rook Ie (PHI) — 42 points, chasing the Christmas Day record for a rookie (45, Wilt Chamberlain (1959, Philadelphia Warriors vs Syracuse)); the 2nd-most by a rookie in a Christmas Day game",
        td: "🎄 CHRISTMAS TRIPLE-DOUBLE | Big Laker (LAL) — 30 PTS, 12 REB, 11 AST: the 7th triple-double on Christmas Day (Oscar Robertson has 4)",
        debut: "🎄 40 IN A CHRISTMAS DEBUT | Big Laker (LAL) — 41 points in his first Christmas Day game: the 4th player to score 40 in his Christmas debut, the 4th-most in one (Wilt Chamberlain 45 in 1959, Tracy McGrady 43 in 2000, Victor Wembanyama 42 in 2024)" };
      const got = { pass: T(c1, "cc-xmas-career-x1-ast"), tie: T(c2, "cc-xmas-career-x1-ast"), rec: T(c3, "cc-xmas-all-x3-pts-made"), watch: T(c4, "cc-xmas-all-x3-pts-record"), list: T(c5, "cc-xmas-all-x3-pts-made"),
        team: T(c6, "cc-xmas-team-LAL-x3-pts"), threes: T(c7, "cc-xmas-all-x3-fg3m-made"), rookie: T(c8, "cc-xmas-rookie-x4-pts-record"), td: T(c9, "cc-xmas-td-x3"), debut: T(c10, "cc-xmas-debut-x3") };
      const none = [...cOff.keys()].filter((k) => /^cc-xmas-/.test(k)), teamOnRecord = c3.get("cc-xmas-team-LAL-x3-pts"), chase = c4.get("cc-xmas-all-x3-pts-record")?.chase;
      ok(Object.keys(want).every((k) => got[k] === want[k]) && !none.length && !teamOnRecord && chase && chase.stat === "pts" && chase.need === 4 && !c3.get("cc-xmas-all-x3-pts-record")
        && !c1.get("cc-xmas-career-x1-pts") && !c8.get("cc-xmas-all-x4-pts-made") && !c7b.get("cc-xmas-all-x3-fg3m-made"),
        "bridge v96: on a 12/25 slate, the Christmas cards: a career-list pass and tie (LeBron's assists), the single-game record, a watch with its place and chase, a place on the printed list (points; threes only from 8, since p. 15 may not hold every 7), the team's own Christmas high (not beside the Christmas record), a rookie record watch, a Christmas triple-double, a 40-point Christmas debut; none on 12/26",
        JSON.stringify({ got, none }));
      {
        const printed = "Philadelphia vs Milwaukee, 2019; New York vs Cleveland, 2025", lal = "LAL vs PHI, 2026 (today)";
        const want9 = { late: [null, `👀 CHRISTMAS TEAM RECORD WATCH | GSW — 22 3-pointers, chasing the Christmas Day record for a team (23, ${lal})`],
          past: `🎄 CHRISTMAS TEAM RECORD | GSW — 24 3-pointers: the most by a team in a Christmas Day game (was 23, ${lal})`,
          tie: `🎄 TIES CHRISTMAS TEAM RECORD | GSW — 23 3-pointers: ties the most by a team in a Christmas Day game (${lal})`,
          alone: `🎄 CHRISTMAS TEAM RECORD | GSW — 22 3-pointers: the most by a team in a Christmas Day game (was 21, ${printed})`,
          behind: [null, "👀 CHRISTMAS TEAM RECORD WATCH | GSW — 22 3-pointers, chasing the Christmas Day record for a team (23, DEN at GSW, 2026 (today))", `🎄 CHRISTMAS TEAM RECORD | DEN — 23 3-pointers: the most by a team in a Christmas Day game (was 21, ${printed})`],
          level: [`🎄 CHRISTMAS TEAM RECORD | GSW — 22 3-pointers: the most by a team in a Christmas Day game (was 21, ${printed})`, `🎄 CHRISTMAS TEAM RECORD | DEN — 22 3-pointers: the most by a team in a Christmas Day game (was 21, ${printed})`] };
        const wantP = { file: [null, `👀 CHRISTMAS TEAM RECORD WATCH | GSW — 22 3-pointers, chasing the Christmas Day record for a team (23, ${lal})`],
          once: `🎄 CHRISTMAS TEAM RECORD | GSW — 24 3-pointers: the most by a team in a Christmas Day game (was 23, ${lal})`, far: [null, null] };
        ok(JSON.stringify(v109p) === JSON.stringify(wantP),
          "bridge v109: an earlier Christmas game NBA Live no longer hands over is read from christmas.json `played` (its players' lines summed by team: LAL's 23 threes), and a game in both places is counted once",
          JSON.stringify({ v109p, wantP }));
        ok(JSON.stringify(v109) === JSON.stringify(want9),
          "bridge v109: a team's Christmas high is read against the guide's rows and today's earlier games (LAL's 23 threes that afternoon: GSW at 22 is chasing 23, at 23 ties it, at 24 passes it) and against the other team in its own game (DEN at 23: GSW at 22 has no record card); with nothing earlier it is the guide's record as before",
          JSON.stringify({ v109, want9 }));
      }
      // v99 (the user, 12/20, 10:07 PM, after NBA Live's replay of Christmas 2025: "Christmas cards should be all time records
      // and subtle game records similar to nba cup. Games on Christmas are the same as any other game so the normal alerts
      // should fire but we need to lace in any game or career marks."; NBA Live: "Could career-list cards be limited to the
      // top 5, plus anyone who reaches the most ever?" and, of its own TRIPLE-DOUBLE card standing down, "keep the key
      // cc-xmas-td-<espn player id> as it is").
      {
        ok(T(d1, "cc-xmas-all-x3-pts-made") === "🎄 CHRISTMAS LIST | Big Laker (LAL) — 58 points: the 3rd-most in a Christmas Day game"
          && T(d1, "cc-list-x3-pts-made") === "📜 ALL-TIME LIST | Big Laker (LAL) — 58 points: tied for the 4th-most in a game on the NBA's all-time list"
          && !/NBA history/.test(String(d1.get("cc-xmas-all-x3-pts-made").backHtml))
          && !d2.get("cc-xmas-all-x3-stl-made")
          && T(d3, "cc-xmas-all-x3-stl-made") === "🎄 CHRISTMAS LIST | Big Laker (LAL) — 7 steals: tied for the 4th-most in a Christmas Day game"
          && !d4.get("cc-xmas-career-x1-reb")
          && T(d5, "cc-xmas-career-x1-reb") === "🎄 CHRISTMAS CAREER LIST | LeBron James (PHI) — 160 rebounds on Christmas Day in 21 games: ties Reb Five (160) for a share of 5th on the Christmas list"
          && !d6.get("cc-xmas-career-x1-ftm")
          && T(d7, "cc-xmas-career-x1-ftm") === "🎄 CHRISTMAS CAREER LIST | LeBron James (PHI) — 130 free throws on Christmas Day in 21 games: ties Ft Three (130) for a share of 3rd on the Christmas list"
          && want.rec === got.rec && want.watch === got.watch && T(c9, "cc-xmas-td-x3") === want.td && c9.get("cc-xmas-td-x3").gameId === "gX",
          "bridge v99: Christmas cards as the Cup's: a place is said only in the first five of a Christmas single-game list (a share of 6th in steals is no card, a share of 4th is one) and of a Christmas career list in points, rebounds and assists (rebounds: a share of 6th none, a share of 5th one), the first three in the other stats (free throws: a share of 4th none, a share of 3rd one); the record, its watch and the triple-double card (key cc-xmas-td-<player id>) are as before; and the usual ALL-TIME LIST card still fires beside a Christmas card",
          JSON.stringify({ d1: [T(d1, "cc-xmas-all-x3-pts-made"), T(d1, "cc-list-x3-pts-made")], d2: T(d2, "cc-xmas-all-x3-stl-made"), d3: T(d3, "cc-xmas-all-x3-stl-made"), d4: T(d4, "cc-xmas-career-x1-reb"), d5: T(d5, "cc-xmas-career-x1-reb"), d6: T(d6, "cc-xmas-career-x1-ftm"), d7: T(d7, "cc-xmas-career-x1-ftm") }));
      }
      // v100 (the 12/21 audit, finding 1; the user, 12/21: "All in your preferred order"; his 12/19 words: "a mark set in an
      // earlier 12/25 game counts for the later ones"): the Christmas career lists as they stand today. On a stand-in 12/25
      // v99 said "Stephen Curry (GSW) — 34 3-pointers … passes LeBron James (32), the most ever" after James had made
      // three that afternoon, and made no card when James's next steal broke his tie with Westbrook for the most ever.
      {
        const K = "cc-xmas-career-";
        const wantE = {
          second: "🎄 CHRISTMAS CAREER LIST | Stephen Curry (GSW) — 34 3-pointers on Christmas Day in 13 games: passes James Harden (31) for 2nd on the Christmas list",
          tie: "🎄 CHRISTMAS CAREER LIST | Stephen Curry (GSW) — 35 3-pointers on Christmas Day in 13 games: ties LeBron James (35) for the most ever",
          most: "🎄 CHRISTMAS CAREER RECORD | Stephen Curry (GSW) — 36 3-pointers on Christmas Day in 13 games: passes LeBron James (35), the most ever",
          level: "🎄 CHRISTMAS CAREER RECORD | LeBron James (PHI) — 31 steals on Christmas Day in 21 games: passes Russell Westbrook (30), the most ever",
          later: "🎄 CHRISTMAS CAREER RECORD | Russell Westbrook (DEN) — 32 steals on Christmas Day in 14 games: passes LeBron James (31), the most ever",
          same: "🎄 CHRISTMAS CAREER LIST | Klay Thompson (DEN) — 33 3-pointers on Christmas Day in 12 games: passes James Harden (31) for 2nd on the Christmas list" };
        const gotE = { second: T(e1, K + "x2-fg3m"), tie: T(e2, K + "x2-fg3m"), most: T(e3, K + "x2-fg3m"), level: T(e4, K + "x1-stl"), later: T(e4, K + "x6-stl"), same: T(e5, K + "x5-fg3m") };
        ok(Object.keys(wantE).every((k) => gotE[k] === wantE[k]) && !e5.get(K + "x2-fg3m") && !e1.get(K + "x1-fg3m"),
          "bridge v100: a Christmas career list is read as it stands today: a holder's makes in a game that tipped earlier are in his total (Curry's 34 threes pass Harden for 2nd, not James, who made three that afternoon; 35 ties James, 36 passes him), a name level with him at the tip is passed once he is above it (James's 31st steal over Westbrook), a later game does not change the earlier game's card but is read against it (Westbrook's 32 pass James's 31), and a player in the same game counts as he stands (Thompson's 33 pass Harden for 2nd; Curry's 30 would be a share of 4th: no card)",
          JSON.stringify(gotE) + " " + JSON.stringify([T(e5, K + "x2-fg3m"), T(e1, K + "x1-fg3m")]));
      }
}
    // v85 (the user, 12/14, of the plan's "the combination line on the milestone card, plus 'the first time any player has
    // reached' for a mark only he has reached": "yep"): the site's `combo` is worded on the card when it is for tonight,
    // alone or after the single-stat place; a mark only he has reached (`pace.only`) says so; a combination worked out
    // for a later game adds nothing; a place for the back only still keeps off the front while the combination is on it.
    {
      const say = "the fewest games to 14,000 points and 4,000 assists since 1973-74 (485; next LeBron James, 575)";
      const combo = { when: "tonight", say, need: [["ast", 4000], ["pts", 14000]], n: 58, from: "1973-74", games: { value: 485, first: true, tied: [], next: ["LeBron James", 575] }, age: null };
      const rows = [[1, "Michael Jordan", 427, "1990-01-01"], [7, "Com Bo", 485, "2026-12-14", 1]];
      const backPace = { rule: "back", when: "tonight", from: "1973-74", n: 300, games: { value: 485, place: 7, tied: [], rows }, age: null };
      const only = (how) => ({ rule: "front", when: "tonight", from: "1973-74", n: 1, thin: 1, only: how, say: "x", games: { value: 1630, place: null }, age: { text: "41y 355d", place: null } });
      const mk = (o) => item({ kind: "round", scope: "career", stat: "pts", label: "points", importance: 60, pTonight: 0.6, ...o });
      // at most three milestone cards a game are in play at once (MAX_PER_GAME), so the five items go in two games
      const A = [mk({ espnId: "801", player: "Com Bo", stat: "ast", label: "assists", current: 3994, target: 4000, need: 6, combo }),
        mk({ espnId: "802", player: "Both Ways", current: 7990, target: 8000, need: 10, pace: backPace, combo: { ...combo, say: "the youngest to 8,000 points and 1,500 threes since 1979-80 (26y 1d; next Old Guy, 27y 2d)" } }),   // 8,000: a mark NBA Live's own ladder does not chase (the bridge stands down for those)
        mk({ espnId: "805", player: "Later Combo", current: 8990, target: 9000, need: 10, combo: { ...combo, when: "2026-12-20" } })];
      const B = [mk({ espnId: "803", player: "On Ly", current: 43490, target: 43500, need: 10, pace: only("ever") }), mk({ espnId: "804", player: "Since Only", current: 16240, target: 16250, need: 10, stat: "reb", label: "rebounds", pace: only("since") })];
      const go = async (items, gid, box1, box2) => {
        watch.teams.push({ team: "NYK", items });
        const g = { id: gid, status: "live", period: 3, clock: "6:00", away: { tricode: "NY", score: 60 }, home: { tricode: "BKN", score: 58 }, boxscore: { away: box1, home: [] } };
        const r = run({ games: [g] }); await flush(); r.ctx.runAlertChecks(); await flush();
        const C = (id) => r.cards.get("cc-" + id + "-" + gid + "-watch"), before = Object.fromEntries(items.map((it) => [it.espnId, C(it.espnId) && { text: C(it.espnId).text, back: C(it.espnId).backHtml || null }]));
        g.boxscore = { away: box2, home: [] }; g.away.score = 80; r.ctx.runAlertChecks(); await flush(); r.ctx.runAlertChecks(); await flush();
        const after = Object.fromEntries(items.map((it) => [it.espnId, C(it.espnId)?.text])), version = r.ctx.CC_BRIDGE.version;
        watch.teams.pop();
        return { before, after, version };
      };
      const ra = await go(A, "g85a", [pl("801", { name: "Com Bo", ast: 3 }), pl("802", { name: "Both Ways", pts: 4 }), pl("805", { name: "Later Combo", pts: 4 })], [pl("801", { name: "Com Bo", ast: 7 }), pl("802", { name: "Both Ways", pts: 4 }), pl("805", { name: "Later Combo", pts: 4 })]);
      const rb = await go(B, "g85b", [pl("803", { name: "On Ly", pts: 4 }), pl("804", { name: "Since Only", reb: 8 })], [pl("803", { name: "On Ly", pts: 12 }), pl("804", { name: "Since Only", reb: 8 })]);
      const near = [ra.before["801"], ra.before["802"], rb.before["803"], rb.before["804"], ra.before["805"]], made = [ra.after["801"], rb.after["803"]], r = { ctx: { CC_BRIDGE: { version: ra.version } } };
      ok(near[0]?.text === "Com Bo (NYK) — nearing 4,000 assists career · would be " + say && !near[0].back
        && near[1]?.text === "Both Ways (NYK) — nearing 8,000 points career · would be the youngest to 8,000 points and 1,500 threes since 1979-80 (26y 1d; next Old Guy, 27y 2d)" && /Fewest games to 8,000 points/.test(near[1].back || "") && !/7th-fewest/.test(near[1].text)
        && near[2]?.text === "On Ly (NYK) — nearing 43,500 points career · would be the first time any player has reached it (game 1,630, 41y 355d)"
        && near[3]?.text === "Since Only (NYK) — nearing 16,250 rebounds career · would be the first to reach it since 1973-74 (game 1,630, 41y 355d)"
        && near[4]?.text === "Later Combo (NYK) — nearing 9,000 points career"
        && made[0] === "Com Bo (NYK) — reaches 4,000 assists career · " + say && made[1] === "On Ly (NYK) — reaches 43,500 points career · the first time any player has reached it (game 1,630, 41y 355d)"
        && r.ctx.CC_BRIDGE.version === 128,
        "bridge v85: a first place at several round numbers at once (the site's `combo`, for tonight) is on the milestone card in the site's words, before and after he gets there, beside a single-stat place or alone; a mark only he has reached says \"the first time any player has reached it\"; one worked out for a later game adds nothing",
        JSON.stringify([near, made]));
    }
    // an arena record in reach: tonight's building (ATL), 56 of 62
    tonightData.arenas = { ATL: { pts: 62, arena: "State Farm Arena", who: "Big Scorer, 2019", check: "ok" } };
    const gAr = { id: "gAr", status: "live", period: 4, clock: "5:00", away: { tricode: "LAL", score: 100 }, home: { tricode: "ATL", score: 98 }, boxscore: { away: [pl("690", { name: "Hot Hand", pts: 56 })], home: [] } };
    const rA = run({ games: [gAr] }); await flush(); rA.ctx.runAlertChecks(); await flush();
    delete tonightData.arenas;
    const ar = rA.cards.get("cc-arena-gAr-690-near");
    ok(ar && ar.icon === "👀 ARENA RECORD WATCH" && ar.text === "Hot Hand (LAL) — 56 points, chasing the most ever at State Farm Arena (62, Big Scorer, 2019)" && ar.statLine === "56 POINTS · 62 ARENA RECORD"
      && JSON.stringify(ar.chase) === '{"stat":"pts","need":6,"name":"Hot Hand"}',
      "bridge v60: an arena record in reach names the record, not the distance, and carries `chase`", JSON.stringify(ar || [...rA.cards.keys()]));
    const a = r6.cards.get("cc-601-g6-watch"), b = r6.cards.get("cc-602-g6-watch"), c = r6.cards.get("cc-603-g6-watch");
    ok(a && a.icon === "🎯 PASSING J.R. SMITH" && a.text === "Chase Pass (NYK) — chasing J.R. Smith (#25) in NBA history" && a.statLine === "2 3-POINTERS TONIGHT · 1,926 CAREER · 1,930 J.R. SMITH (25TH)"
      && JSON.stringify(a.chase) === '{"stat":"3pm","need":5,"name":"Chase Pass"}'
      && b && b.icon === "🎯 1,000 POINTS" && b.text === "Chase Round (NYK) — nearing 1,000 points career" && b.statLine === "4 POINTS TONIGHT · 994 CAREER" && b.chase?.stat === "pts" && b.chase.need === 6
      && c && c.icon === "🎯 5,000 DEFENSIVE REBOUNDS" && c.chase === undefined && [a, b, c].every((x) => !/TO GO|\d FROM /.test(x.icon + " " + x.statLine)),
      "bridge v60 (0.246.0): a notes chase names the mark in its headline, gives tonight, his total and the mark (\"2 3-POINTERS TONIGHT · 1,926 CAREER · 1,930 J.R. SMITH (25TH)\"), no \"N TO GO\", and carries `chase` for NBA Live when its stat is one of the six (not defensive rebounds)",
      JSON.stringify([a, b, c].map((x) => x && [x.icon, x.text, x.statLine, x.chase])));
  }
  {
    // v63 (0.249.0; the user, 12/5, of NBA Communications' "Tonight marks the Hawks' eighth win this season after trailing by
    // double digits, an NBA high": "Was this tracked and identified in the command center?"): the final makes the NBA high.
    const row = (tri, c, b, gp) => ({ tri, gp, comeback10: c, blown10: b, games10: { comeback10: [], blown10: [], neverTrailed: [], neverLed: [] } });
    flowData = { season: "2026-27", games: 325, quarters: [], halves: [], teamQuarters: [], fouls: {}, rotation: {}, leads: {}, by10: {},
      leadTable: [row("ATL", 7, 0, 21), row("DET", 7, 2, 21), row("PHI", 7, 4, 23), row("GSW", 6, 5, 21)] };
    flowHistData = { v: 1, since: "1996-97", through: "2025-26", keys: ["comeback10", "blown10"], comeback10: { season: [21, "TOR", "2016-17"], byGame: Array.from({ length: 82 }, (_, i) => i === 21 ? [8, "PHX", "2002-03"] : [i < 21 ? 7 : 9, "X", "2000-01"]) },
      blown10: { season: [22, "MIN", "2016-17"], byGame: Array.from({ length: 82 }, () => [9, "SAS", "2023-24"]) } };
    const fin = (o) => [{ id: "gF", status: "final", period: 4, clock: "0:00", away: { tricode: "PHI", score: 98, linescores: [28, 31, 23, 16], biggestLead: 13 }, home: { tricode: "ATL", score: 107, linescores: [28, 23, 26, 30], biggestLead: 11 }, plays: [], boxscore: { away: [], home: [] }, ...o }];
    const r = run({ games: fin() }); await flush(); r.ctx.runAlertChecks(); await flush();
    const atl = r.cards.get("cc-flowhigh-gF-ATL-comeback10"), phi = r.cards.get("cc-flowhigh-gF-PHI-blown10");
    // v110 (the same-day sweep of 12/22; the user: "Go"): another final of the night counts for the other teams (Detroit, level at 7, wins from 12 down the same night)
    {
      const det = { id: "gF2", status: "final", period: 4, clock: "0:00", away: { tricode: "GSW", score: 100, linescores: [30, 25, 25, 20], biggestLead: 12 }, home: { tricode: "DET", score: 104, linescores: [20, 25, 29, 30], biggestLead: 5 }, plays: [], boxscore: { away: [], home: [] } };
      const r2 = run({ games: [fin()[0], det] }); await flush(); r2.ctx.runAlertChecks(); await flush(); r2.ctx.runAlertChecks(); await flush();
      const a2 = r2.cards.get("cc-flowhigh-gF-ATL-comeback10"), d2 = r2.cards.get("cc-flowhigh-gF2-DET-comeback10");
      ok(a2 && a2.icon === "🏆 TIES NBA HIGH" && /its 8th win after trailing by 10\+, tied with DET for the most in the NBA/.test(a2.text)
        && d2 && d2.icon === "🏆 TIES NBA HIGH" && /tied with ATL for the most in the NBA/.test(d2.text),
        "bridge v110: the NBA-high card for wins from 10 down (and losses after leading by 10) counts tonight's other finals: two teams reaching 8 on one night are tied, neither is \"the most in the NBA (next: …, 7)\"",
        JSON.stringify({ a2: a2 && [a2.icon, a2.text], d2: d2 && [d2.icon, d2.text] }));
    }
    // v114 (NBA Live's note of 12/23 on v113: "when another team draws level, 'NBA HIGH' becomes 'TIES NBA HIGH'. I ran your
    // stampFor with the same stage and the two icons: new time"): the icon is no part of a staged card's time
    {
      const ls = {}, store = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
      const det = { id: "gF2", status: "live", period: 4, clock: "1:00", away: { tricode: "GSW", score: 100, linescores: [30, 25, 25, 20], biggestLead: 12 }, home: { tricode: "DET", score: 104, linescores: [20, 25, 29, 30], biggestLead: 5 }, plays: [], boxscore: { away: [], home: [] } };
      const K = "cc-flowhigh-gF-ATL-comeback10", rI = run({ games: [fin()[0], det], extra: { localStorage: store } }); await flush(); rI.ctx.runAlertChecks(); await flush();
      const look = () => ({ icon: rI.cards.get(K)?.icon, wt: rI.cards.get(K)?.wt, kept: JSON.stringify(JSON.parse(ls["cc-bridge-stamps"] || "{}")[K] || null) });
      const one = look(); await new Promise((f) => setTimeout(f, 8));
      det.status = "final"; det.clock = "0:00"; rI.ctx.runAlertChecks(); await flush(); rI.ctx.runAlertChecks(); await flush();
      const two = look();
      ok(one.icon === "🏆 NBA HIGH" && two.icon === "🏆 TIES NBA HIGH" && one.wt != null && one.wt === two.wt && one.kept === two.kept && /"stage count 8"/.test(one.kept),
        "bridge v114: the NBA-high card keeps its time when another team drawing level changes only its icon (NBA HIGH to TIES NBA HIGH; NBA Live's note of 12/23)", JSON.stringify({ one, two }));
    }
    // a smaller deficit (9) is no card; a team below the high isn't either
    const r2 = run({ games: fin({ away: { tricode: "PHI", score: 98, linescores: [], biggestLead: 9 } }) }); await flush(); r2.ctx.runAlertChecks(); await flush();
    // v68 (the 12/7 stress audit): NBA Live still shows 11/8 and the files are already for 11/9, so their counts hold this
    // game: nothing new is said about it. Files older than the night on screen: the season facts stay on, as before.
    const rAhead = run({ games: fin(), date: "20261108" }); await flush(); rAhead.ctx.runAlertChecks(); await flush();
    const rBehind = run({ games: fin(), date: "20261110" }); await flush(); rBehind.ctx.runAlertChecks(); await flush();
    ok(![...rAhead.cards.keys()].some((k) => /^cc-flowhigh-/.test(k)) && /Watch List is for 2026-11-09, NBA Live shows 2026-11-08 \(the files have moved on to the next night; the cards for 2026-11-08 stay as they stood\)/.test(rAhead.el.textContent)
      && rBehind.cards.get("cc-flowhigh-gF-ATL-comeback10") && /NBA Live shows 2026-11-10 \(rebuild the Watch List; season facts still on\)/.test(rBehind.el.textContent),
      "bridge v68: once the files are for a later night than the one NBA Live shows, no season count is said about that night's games (12/2: 'LAL … its 7th win this season after trailing by double digits' when it was the 6th), and the note says the files have moved on; files older than the night keep the season facts",
      JSON.stringify({ ahead: [...rAhead.cards.keys()], note: rAhead.el.textContent, behind: [...rBehind.cards.keys()], note2: rBehind.el.textContent }));
    flowData.leadTable[1].comeback10 = 9;
    const r3 = run({ games: fin() }); await flush(); r3.ctx.runAlertChecks(); await flush();
    flowData = null; flowHistData = null;
    ok(atl && atl.icon === "🏆 NBA HIGH" && atl.type === "milestone"
      && atl.text === "ATL won after trailing PHI by 13: its 8th win after trailing by 10+, the most in the NBA (DET, PHI 7) · ties 2002-03 PHX for the most through 22 games since 1996-97" /* v124: shorter words */
      && phi && phi.icon === "📉 TIES NBA HIGH" && phi.text === "PHI lost after leading ATL by 13: its 5th loss after leading by 10+, tied with GSW for the most in the NBA"
      && !r2.cards.get("cc-flowhigh-gF-ATL-comeback10") && !r3.cards.get("cc-flowhigh-gF-ATL-comeback10"),
      "bridge v63 (0.249.0): a win after trailing by 10+ that makes the NBA high gets a card at the final, with where it stands since 1996-97, and a loss after leading by 10+ that ties it; not from 9 down, not below the high",
      JSON.stringify({ atl, phi, r2: [...r2.cards.keys()], r3: [...r3.cards.keys()] }));
  }
  {
    // v66 (0.259.0; the user, 12/6: "a player can set a single game record in the knockout rounds that isn't an overall record
    // since it doesn't apply to the group play. a level down, a record in the finals may not be an all-time record if it is
    // outdone by a game in the group or knockout rounds. just make sure to know when an nba cup record is set, whether it's
    // all-time or just within that group")
    const game = (id, pts, status = "final") => ({ id, status, period: 4, clock: "0:00", away: { tricode: "SAS", score: 120, linescores: [] }, home: { tricode: "DAL", score: 110, linescores: [] }, plays: [],
      boxscore: { away: [pl("w1", { name: "Wemby Guy", pts })], home: [] } });
    const go = async (round, pts, status) => { recordsData.cup.tonight = [{ away: "SAS", home: "DAL", round }]; const r = run({ games: [game("gC" + round + pts, pts, status)] }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
    const koRec = (await go("qf", 42)).cards.get("cc-list-cup-w1-pts-made"), koTie = (await go("sf", 41)).cards.get("cc-list-cup-w1-pts-made");
    const finRec = (await go("final", 45)).cards.get("cc-list-cup-w1-pts-made"), allRec = (await go("qf", 61)).cards.get("cc-list-cup-w1-pts-made");
    const koWatch = (await go("qf", 38, "live")).cards.get("cc-list-cup-w1-pts-record"), grp = (await go("group", 40)).cards.get("cc-list-cup-w1-pts-made");
    const finWatch = (await go("final", 38, "live")).cards.get("cc-list-cup-w1-pts-record"), finTie = (await go("final", 41)).cards.get("cc-list-cup-w1-pts-made"), finAll = (await go("final", 61)).cards.get("cc-list-cup-w1-pts-made");
    recordsData.cup.tonight = [{ away: "LAL", home: "ATL" }];
    ok(koRec && koRec.icon === "🏆 CUP KNOCKOUT-ROUND RECORD" && koRec.text === "Wemby Guy (SAS) — 42 points: the most in a Cup knockout-round game (was 41, Randle Guy (NYK), 12/5/23, quarterfinal); not the Cup record, 60 (Fox Guy (SAC), 11/15/24, group play)"
      && koTie && koTie.icon === "🏆 TIES THE CUP KNOCKOUT-ROUND RECORD"
      && finRec && finRec.icon === "🏆 CUP CHAMPIONSHIP RECORD" && finRec.text === "Wemby Guy (SAS) — 45 points: the most in a Cup Championship game (was 41, AD Guy (LAL), 12/9/23, Championship)"
      && allRec && allRec.icon === "🏆 NBA CUP RECORD" && allRec.text === "Wemby Guy (SAS) — 61 points: the most in any NBA Cup game (was 60, Fox Guy (SAC), 11/15/24, group play)"
      && koWatch && koWatch.icon === "👀 CUP RECORD WATCH" && /chasing the Cup knockout-round record \(41, Randle Guy/.test(koWatch.text) && /the Cup record is 60/.test(koWatch.text)
      && !grp,
      "bridge v66 (0.259.0), as changed by v82 for the Championship: a Cup game's points against every Cup game and against its own round's book — a knockout-round record that isn't the Cup record, the Cup record itself; a countdown to the round's record; 40 in group play is nothing; a Championship record is told against earlier Championships alone",
      JSON.stringify({ koRec, koTie, finRec, allRec, koWatch, grp }).slice(0, 3000));
    // v82 (the user, 12/11: "The only single game stat comparisons should be to previous nba cup championships")
    const titles = (c) => [...String(c?.backHtml || "").matchAll(/alert-back-title">([^<]+)</g)].map((m) => m[1]);
    ok(finRec && JSON.stringify(titles(finRec)) === JSON.stringify(["NBA Cup Championship games · points"]) && !/every game|knockout|group play|quarterfinal|semifinal/.test(finRec.backHtml)
      && finWatch && finWatch.icon === "👀 CUP RECORD WATCH" && finWatch.text === "Wemby Guy (SAS) — 38 points, chasing the Cup Championship record (41, AD Guy (LAL), 12/9/23, Championship); the 2nd-most in a Cup Championship game" && /CHAMPIONSHIP RECORD/.test(finWatch.statLine || "CHAMPIONSHIP RECORD")
      && finTie && finTie.icon === "🏆 TIES THE CUP CHAMPIONSHIP RECORD" && finTie.text === "Wemby Guy (SAS) — 41 points: ties the most in a Cup Championship game (AD Guy (LAL), 12/9/23, Championship)"
      && finAll && finAll.icon === "🏆 CUP CHAMPIONSHIP RECORD" && !/any NBA Cup game|Cup record/.test(finAll.text.replace("Cup Championship", "")),
      "bridge v82: in the Cup Championship a line is set beside earlier Championships and nothing else — the record, a tie and the chase name the Championship's book only, the back lists only Championship games, and 61 points (more than any Cup game ever) is still told as the Championship record",
      JSON.stringify({ finRec: finRec?.text, back: titles(finRec), finWatch: finWatch?.text, finTie: finTie?.text, finAll: finAll?.text }));
  }
  {
    // v79 (the user, 12/9, of Devin Vassell's card in SAS @ MEM: "this is a lot of text. a lot of the names are on the flip
    // side of the alert"; and of Jayson Tatum's 7 threes at the foot of the back under Sam Hauser's 5: "why does[n't] the
    // current record get placed correctly on the list"). The two lists as on his cards.
    const saved = JSON.parse(JSON.stringify(cupBestsData.books));
    cupBestsData.books.all.blk = [cb(9, "Brook Lopez", "MIL", "NYK", "2023-11-03", "group"), cb(7, "Evan Mobley", "CLE", "ATL", "2023-11-28", "group"), cb(6, "Anthony Davis", "LAL", "MEM", "2023-11-14", "group"), cb(6, "Brook Lopez", "MIL", "CHA", "2023-11-17", "group"), cb(6, "Mitchell Robinson", "NYK", "CHA", "2023-11-28", "group")];
    cupBestsData.books.ko.blk = [cb(4, "Luke Kornet", "BOS", "IND", "2023-12-04", "qf"), cb(4, "Brook Lopez", "MIL", "IND", "2023-12-07", "sf"), cb(4, "Giannis Antetokounmpo", "MIL", "ORL", "2024-12-10", "qf"), cb(4, "Clint Capela", "ATL", "MIL", "2024-12-14", "sf"), cb(4, "Giannis Antetokounmpo", "MIL", "ATL", "2024-12-14", "sf"), cb(4, "Mitchell Robinson", "NYK", "TOR", "2025-12-13", "sf"), cb(3, "Someone Else", "NYK", "TOR", "2025-12-13", "sf")];
    cupBestsData.books.all.fg3m = [cb(10, "Tyler Herro", "MIA", "DET", "2024-11-12", "group"), cb(10, "CJ McCollum", "WAS", "ATL", "2025-11-25", "group"), cb(9, "Tyrese Haliburton", "IND", "ATL", "2023-11-21", "group"), cb(9, "Dalton Knecht", "LAL", "UTA", "2024-11-19", "group"), cb(9, "Cameron Johnson", "BKN", "PHI", "2024-11-22", "group")];
    cupBestsData.books.ko.fg3m = [cb(8, "Marcus Smart", "LAL", "SAS", "2025-12-10", "qf"), cb(6, "Malik Beasley", "MIL", "NYK", "2023-12-05", "qf"), cb(6, "Desmond Bane", "ORL", "MIA", "2025-12-09", "qf"), cb(6, "Jalen Brunson", "NYK", "TOR", "2025-12-09", "qf"), cb(5, "Sam Hauser", "BOS", "IND", "2023-12-04", "qf")];
    const game = (id, status, p) => ({ id, status, period: 3, clock: "5:47", away: { tricode: "SAS", score: 77, linescores: [] }, home: { tricode: "DAL", score: 58, linescores: [] }, plays: [], boxscore: { away: [p], home: [] } });
    recordsData.cup.tonight = [{ away: "SAS", home: "DAL", round: "sf" }];
    const r = run({ games: [game("gV", "live", pl("v1", { name: "Devin Vassell", blk: 3, tpm: 0, pts: 4 })), { ...game("gT", "final", pl("t1", { name: "Jayson Tatum", tpm: 7, blk: 0, pts: 30 })), away: { tricode: "SAS", score: 120, linescores: [] } },
      game("gV2", "live", pl("v2", { name: "Two Blocks", blk: 2, tpm: 0, pts: 4 })), { ...game("gU", "final", pl("u1", { name: "Six Threes", tpm: 6, blk: 0, pts: 20 })) }] });
    await flush(); r.ctx.runAlertChecks(); await flush();
    const w = r.cards.get("cc-list-cup-v1-blk-record"), t = r.cards.get("cc-list-cup-t1-fg3m-made");
    cupBestsData.books = saved; recordsData.cup.tonight = [{ away: "LAL", home: "ATL" }];
    const order = (html) => [...String(html || "").matchAll(/<span class="abp-time">(\d+)<\/span> · (?:<strong>)?([^<·]+?)(?:<\/strong>)? [·(t]/g)].map((m) => `${m[1]} ${m[2].trim()}`);
    const wb = order(w?.backHtml), tb = order(t?.backHtml);
    // v82: the chase starts within a quarter of the record (3 blocks for a record of 4, where v79 started at 2), and a place is said only while fewer than 3 earlier lines sit level with it (6 threes: three already there)
    const early = r.cards.get("cc-list-cup-v2-blk-record"), crowd = r.cards.get("cc-list-cup-u1-fg3m-made");
    ok(!early && !crowd, "bridge v82: a Cup chase card waits until the line is within a quarter of the record (2 blocks against a record of 4 is no card; 3 is), and \"tied for the 2nd-most\" is not said of 6 threes when three lines are already there", JSON.stringify({ early: early?.text, crowd: crowd?.text }));
    ok(w?.text === "Devin Vassell (SAS) — 3 blocks, chasing the Cup knockout-round record (4, shared by 6 players); the Cup record is 9"
      && wb.length === 12 && wb.slice(5, 11).every((x) => x.startsWith("4 ")) && wb[10] === "4 Mitchell Robinson" && wb[11] === "3 Devin Vassell"
      && t?.icon === "🏆 CUP LIST" && tb.length === 11 && tb[5] === "8 Marcus Smart" && tb[6] === "7 Jayson Tatum" && tb[7] === "6 Malik Beasley" && tb[10] === "5 Sam Hauser",
      "bridge v79: a Cup record held by 3 or more says how many (\"shared by 6 players\") and leaves the names to the back; the back lists everyone tied with the 5th (all six at 4 blocks) and puts tonight's line in its place (Tatum's 7 threes second among the knockout rounds), or at the foot when it is below every list",
      JSON.stringify({ w: w?.text, wb, t: t?.text, tb }));
  }
  {
    // v65 (0.254.0; the user, 12/5: "do the worst or best for any team this season … Team streaks ending is fine. I prefer a
    // heads up if these are alert cards. Maybe on track display in the last 2:30 if current marks meet the criteria")
    teamLiveData = { v: 1, today: "2026-11-09", through: "2026-11-08",
      marks: { pts: { most: [151, [["DEN", "2026-11-01", "CHI"]]], fewest: [75, [["WAS", "2026-11-02", "OKC"]]] }, margin: { most: [51, [["GSW", "2026-11-03", "NOP"]]] }, ast: { most: [60, [["X", "2026-11-01", "Y"]]] } },
      lists: { pts: { most: [[151, "DEN", "2026-11-01", "CHI"], [149, "BOS", "2026-11-05", "NYK"], [149, "MIA", "2026-10-30", "IND"]] } },   // v81: the back's list (none for margin here)
      runs: [{ team: "LAL", opp: "ATL", kind: "all", won: true, n: 6, from: "2026-10-30", last: "2026-10-28" },
        { team: "ATL", opp: "LAL", kind: "home", won: true, n: 7, from: "2026-10-22", last: "2026-03-01" },
        { team: "LAL", opp: "ATL", kind: "vs", won: false, n: 6, from: "2024-01-01", last: "2023-12-01", window: "2000-01" },
        { team: "ATL", opp: "LAL", kind: "vs", won: true, n: 6, from: "2024-01-01", last: "2023-12-01", window: "2000-01" }] };
    const G = { id: "gTL", status: "live", period: 4, clock: "2:00", away: { tricode: "LAL", score: 152, linescores: [] }, home: { tricode: "ATL", score: 100, linescores: [] }, plays: [], boxscore: { away: [], home: [] } };
    // v110 (the same-day sweep of 12/22; the user: "Go"): a game still going on counts for the most of a counting stat
    {
      const other = { id: "gTL2", status: "live", period: 4, clock: "2:00", away: { tricode: "MIA", score: 155, linescores: [] }, home: { tricode: "ORL", score: 120, linescores: [] }, plays: [], boxscore: { away: [], home: [] } };
      const rT = run({ games: [JSON.parse(JSON.stringify(G)), other] }); await flush(); rT.ctx.runAlertChecks(); await flush();
      const most = [...rT.cards.values()].filter((c) => /MOST THIS SEASON/.test(c.icon || "") && /points/.test(c.text || "") && !/ON TRACK/.test(c.icon || "")).map((c) => c.text);
      const lalNow = rT.cards.get("cc-sm-gTL-LAL-most-pts");
      ok(most.length === 1 && !(lalNow && /^📊 MOST/.test(lalNow.icon)) && /^MIA — 155 points with 2:00 left: already the most points by any team this season \(was 152, LAL tonight vs ATL\)/.test(most[0]),
        "bridge v110: a season team mark reads a game still going on: with LAL at 152 and MIA at 155 on one night, both past the season's 151, only Miami's card says the most (and names the Lakers' 152 as what it passed)",
        JSON.stringify({ most, lal: (rT.cards.get("cc-sm-gTL-LAL-most-pts") || {}).icon || null }));
    }
    // v114: another live game reaching the same number turns MOST THIS SEASON into ON TRACK; the Lakers' own 152 has not moved, nor has the card
    {
      const other = { id: "gTL2", status: "live", period: 4, clock: "2:00", away: { tricode: "MIA", score: 140, linescores: [] }, home: { tricode: "ORL", score: 120, linescores: [] }, plays: [], boxscore: { away: [], home: [] } };
      const rT = run({ games: [JSON.parse(JSON.stringify(G)), other] }), K = "cc-sm-gTL-LAL-most-pts"; await flush(); rT.ctx.runAlertChecks(); await flush();
      const look = () => ({ icon: rT.cards.get(K)?.icon, wt: rT.cards.get(K)?.wt }), one = look(); await new Promise((f) => setTimeout(f, 8));
      other.away.score = 152; rT.ctx.runAlertChecks(); await flush(); rT.ctx.runAlertChecks(); await flush();
      const two = look();
      ok(one.icon === "📊 MOST THIS SEASON" && two.icon === "👀 ON TRACK: MOST THIS SEASON" && one.wt != null && one.wt === two.wt,
        "bridge v114: a season team mark keeps its time when another live game reaches the same number and only its icon changes (MOST THIS SEASON to ON TRACK)", JSON.stringify({ one, two }));
    }
    const r = run({ games: [G] }); await flush(); r.ctx.runAlertChecks(); await flush();
    const at = (k) => r.cards.get(k);
    const snap = (k) => { const c = at(k); return c ? { icon: c.icon, text: c.text, backHtml: c.backHtml, t: c.t, wt: c.wt } : null; };
    const live = { pts: snap("cc-sm-gTL-LAL-most-pts"), margin: snap("cc-sm-gTL-LAL-most-margin"), line: at("cc-trun-gTL-ATL-line"), lalLine: at("cc-trun-gTL-LAL-line"), ast: at("cc-sm-gTL-LAL-most-ast"), old: at("cc-sm-gTL-LAL-most-pts-ontrack") };
    const liveCount = r.cards.size;
    G.status = "final"; G.clock = "0:00"; r.ctx.runAlertChecks(); await flush();
    const fin = { pts: snap("cc-sm-gTL-LAL-most-pts"), ptsWatch: at("cc-sm-gTL-LAL-most-pts-ontrack"), margin: snap("cc-sm-gTL-LAL-most-margin"), atl: at("cc-trun-gTL-ATL"), lal: at("cc-trun-gTL-LAL"), line: at("cc-trun-gTL-ATL-line") };
    const smKeys = [...r.cards.keys()].filter((k) => k.startsWith("cc-sm-")).sort();
    // v81: NBA Live as it runs: it stamps a time on a card that comes without one, and ends a finished game's cards before the bridge's checks
    const live2 = async (how) => {
      const takes = how !== "refuses", trims = how === "trims"; let trimmed = false;
      const g2 = JSON.parse(JSON.stringify({ ...G, status: "live", clock: "2:00" })); let clock = 100, R2; const sends = [], dels = [];
      R2 = run({ games: [g2], extra: {
        fireStory: (k, c) => { if (!c.ended) sends.push(k); if (!takes && R2.cards.get(k)?.ended && !c.ended) return; R2.cards.set(k, { ...c, t: c.t ?? ++clock, wt: c.wt ?? "w" + clock }); },
        // "trims": NBA Live ends the heads-up through fireStory (its endStory, v71) and its 120-card cap takes it out in the same pass, before the bridge's checks
        runAlertChecks: () => { if (g2.status !== "final") return; const first = trims && !trimmed; trimmed = true;
          for (const [k, c] of [...R2.cards]) if (!c.ended) { if (trims) R2.ctx.fireStory(k, { ...c, ended: true }); else R2.cards.set(k, { ...c, ended: true }); if (first) R2.cards.delete(k); } } } });
      const del = R2.ctx.ALERT_STORIES.delete; R2.ctx.ALERT_STORIES.delete = (k) => { dels.push(k); return del(k); };
      await flush(); R2.ctx.runAlertChecks(); await flush();
      const k = "cc-sm-gTL-LAL-most-pts", up = { ...R2.cards.get(k) };
      g2.status = "final"; g2.clock = "0:00";
      const passes = [];
      for (let i = 0; i < 4; i++) { R2.ctx.runAlertChecks(); await flush(); const c = R2.cards.get(k); passes.push(c ? [c.text.includes(" left: ") ? "heads-up" : "final", c.t] : null); }
      return { up: [up.text?.includes(" left: ") ? "heads-up" : "?", up.t], passes, sends: sends.filter((x) => x === k).length, dels: dels.filter((x) => x === k).length };
    };
    const takes = await live2("takes"), refuses = await live2("refuses"), trims = await live2("trims");
    // v97 (NBA Live's rerun of 12/18 on v97, 12/19: BOS "MOST THIS SEASON" kept its time through one refresh and took the first
    // refresh's time after the second): a fresh page takes the final card's time from the browser's store, and writes it under
    // the final words, so every later refresh keeps it
    const smRefresh = async () => {
      const mem = {}, store = { getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } }, k = "cc-sm-gTL-LAL-most-pts";
      const g = JSON.parse(JSON.stringify({ ...G, status: "live", clock: "2:00" }));
      const A = run({ games: [g], extra: { localStorage: store }, clock: { now: Date.UTC(2026, 11, 19, 2, 50, 48) } }); await flush(); A.ctx.runAlertChecks(); await flush();
      const up = A.cards.get(k); g.status = "final"; g.clock = "0:00"; A.ctx.runAlertChecks(); await flush(); const finA = A.cards.get(k);
      const page = async (now) => { const R = run({ games: [JSON.parse(JSON.stringify(g))], extra: { localStorage: store }, clock: { now } }); await flush(); R.ctx.runAlertChecks(); await flush(); R.ctx.runAlertChecks(); await flush(); return R.cards.get(k); };
      const B = await page(Date.UTC(2026, 11, 19, 3, 1, 22)), C = await page(Date.UTC(2026, 11, 19, 3, 41, 0));
      return { up: up && [up.wt, /left: /.test(up.text)], finA: finA && finA.wt, B: B && [B.wt, B.text === (finA && finA.text)], C: C && [C.wt, C.text === (finA && finA.text)] };
    };

    // v97: NBA Live's own run cards are remembered in the browser, so a refresh holds back the same bridge cards as before it
    {
      const mem = {}, store = { getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } };
      const A = run({ games: [], extra: { localStorage: store } }); await flush();
      A.ctx.fireStory("nl-run-towns", { text: "Karl-Anthony Towns (NYK) — a double-double in 30 straight games", gameId: "g1" });
      const B = run({ games: [], extra: { localStorage: store } }); await flush();
      const own = B.ctx.CC_BRIDGE.state.ownRuns || {};
      ok(own["nl-run-towns"] && own["nl-run-towns"].gameId === "g1" && /30 straight games/.test(own["nl-run-towns"].text),
        "bridge v97 (NBA Live's rerun of 12/18: Towns's and Tatum's run cards came in at the refresh because the bridge forgot NBA Live's own run cards): what NBA Live's own cards said about runs is kept across a refresh",
        JSON.stringify(own));
    }
    const smr = await smRefresh();
    ok(smr.up && smr.up[1] && smr.finA === smr.up[0] && smr.B && smr.B[0] === smr.up[0] && smr.B[1] && smr.C && smr.C[0] === smr.up[0] && smr.C[1],
      "bridge v97 (NBA Live's rerun of 12/18, 12/19): a season-high card that became its final words keeps the heads-up's time through one refresh and a second one (it took the first refresh's time on the second)",
      JSON.stringify(smr));
    // v82: the NBA Cup Championship is no season game: NBA Live's flag, or today's records.json naming it the Cup's final
    const cupRun = async (flag, round) => {
      const was = recordsData.cup.tonight; recordsData.cup.tonight = [{ away: "LAL", home: "ATL", ...(round ? { round } : {}) }];
      const g3 = JSON.parse(JSON.stringify({ ...G, status: "live", clock: "2:00" })); if (flag === false) g3.countsForRecords = false;
      const R3 = run({ games: [g3] }); await flush(); R3.ctx.runAlertChecks(); await flush();
      const live3 = [...R3.cards.keys()].filter((k) => /^cc-(sm|trun)-/.test(k)).length;
      g3.status = "final"; g3.clock = "0:00"; R3.ctx.runAlertChecks(); await flush(); recordsData.cup.tonight = was;
      return [live3, [...R3.cards.keys()].filter((k) => /^cc-(sm|trun)-/.test(k)).length];
    };
    const cup = { counted: await cupRun(), semi: await cupRun(undefined, "sf"), flag: await cupRun(false), final: await cupRun(undefined, "final") };
    teamLiveData = null;
    const backRows = (html) => [...String(html || "").matchAll(/<div class="alert-back-play"( style="font-weight:700[^"]*")?><span class="abp-time">(\d+)\.<\/span> ([^<]+) · <strong>([^<]+)<\/strong>/g)].map((m) => `${m[2]}. ${m[3]} · ${m[4]}${m[1] ? " *" : ""}`);
    // v81: a count already past the mark is said as done under the final's own heading; a margin, which the last two minutes can undo, stays "on track"
    ok(live.pts && live.pts.icon === "📊 MOST THIS SEASON" && live.pts.text === "LAL — 152 points with 2:00 left: already the most points by any team this season (was 151, DEN 11/1 vs CHI)" && !live.old
      && live.margin && live.margin.icon === "👀 ON TRACK: BIGGEST WIN THIS SEASON" && live.margin.text === "LAL — 52-point win with 2:00 left: the biggest win by any team this season is 51 (GSW 11/3 vs NOP)" && !live.ast
      && live.line && live.line.icon === "⏳ STREAK ON THE LINE" && live.line.text === "ATL — trails 100-152 with 2:00 left: 7-game home winning streak is on the line"
      && live.lalLine && /LAL — leads 152-100 with 2:00 left: 6-game losing streak against ATL is on the line/.test(live.lalLine.text)
      && fin.pts && fin.pts.icon === "📊 MOST THIS SEASON" && fin.pts.text === "LAL — 152 points: the most points by any team this season (was 151, DEN 11/1 vs CHI)" && !fin.ptsWatch
      && fin.margin && fin.margin.icon === "📊 BIGGEST WIN THIS SEASON" && /^LAL — 52-point win: the biggest win by any team this season \(was 51, GSW 11\/3 vs NOP\)$/.test(fin.margin.text)
      && fin.atl && fin.atl.icon === "🧊 TEAM STREAK ENDS" && fin.atl.text === "ATL — 7-game home winning streak ends (100-152)"
      && fin.lal && fin.lal.text === "LAL — 6-game losing streak against ATL ends (152-100): first win over ATL since 12/1/23" && !fin.line
      && ![...r.cards.values()].some((c) => /ATL — 6-game winning streak against LAL/.test(c.text) || /TO GO/.test(c.text + " " + (c.statLine || ""))),
      "bridge v65 (0.254.0), as changed by v81: the most or fewest by any team this season — in the last 2:30 a count already past the mark is said as done (\"already the most\"), anything the game can still undo is 👀 ON TRACK; the final words at the final; a team streak — ⏳ ON THE LINE in the last 2:30, 🧊 ENDS at the final, a head-to-head streak told once by the team ending it",
      JSON.stringify({ live, fin }).slice(0, 2500));
    // v81 (the user, 12/11: "it looks like it changed header at a certain point after the game concluded … no reverse side showing me the season highs"; "go")
    ok(JSON.stringify(smKeys) === JSON.stringify(["cc-sm-gTL-LAL-most-margin", "cc-sm-gTL-LAL-most-pts"]) && !smKeys.some((k) => /-ontrack$/.test(k))
      && live.pts && live.margin && fin.pts && fin.margin && fin.pts.t === live.pts.t && fin.pts.wt === live.pts.wt && fin.margin.t === live.margin.t
      && JSON.stringify(backRows(live.pts.backHtml)) === JSON.stringify(["1. LAL vs ATL tonight, still playing · 152 *", "2. DEN vs CHI 11/1 · 151", "3. BOS vs NYK 11/5 · 149", "3. MIA vs IND 10/30 · 149"])
      && JSON.stringify(backRows(fin.pts.backHtml)) === JSON.stringify(["1. LAL vs ATL tonight · 152 *", "2. DEN vs CHI 11/1 · 151", "3. BOS vs NYK 11/5 · 149", "3. MIA vs IND 10/30 · 149"])
      && /This season · most points by a team in a game/.test(fin.pts.backHtml) && /Through 11\/8 and tonight's finals/.test(fin.pts.backHtml) && !fin.margin.backHtml,
      "bridge v81 (the user, 12/11, after DEN @ GSW and UTA @ LAL: \"did this not fire correctly? … I can't find the alert … no reverse side showing me the season highs\"): the heads-up and the final card are one card under one key, changed in place at the final and kept at the time it went up; its back lists the season's best with tonight's line in its place, bold (no list in the file for a stat: no back)",
      JSON.stringify({ smKeys, t: [live.pts?.t, fin.pts?.t, live.pts?.wt, fin.pts?.wt], liveBack: backRows(live.pts?.backHtml), finBack: backRows(fin.pts?.backHtml), marginBack: fin.margin?.backHtml || null }).slice(0, 2000));
    ok(takes.up[0] === "heads-up" && takes.passes.every((x) => x && x[0] === "final" && x[1] === takes.up[1]) && takes.sends === 2 && takes.dels === 0
      && refuses.passes[0]?.[0] === "heads-up" && refuses.passes.slice(1).every((x) => x && x[0] === "final" && x[1] !== refuses.up[1] && x[1] === refuses.passes[1][1]) && refuses.sends === 3 && refuses.dels === 1,
      "bridge v81: at the final the heads-up NBA Live has already ended gets the final words under the same key and keeps its time (two sends in all, nothing taken down, nothing sent again on later passes); if NBA Live does not take words for a card it has ended, the card is taken down once and sent as a new one, and that is the end of it",
      JSON.stringify({ takes, refuses }));
    ok(cup.counted[0] >= 4 && cup.counted[1] >= 4 && JSON.stringify(cup.semi) === JSON.stringify(cup.counted) && JSON.stringify(cup.flag) === "[0,0]" && JSON.stringify(cup.final) === "[0,0]",
      "bridge v82: the NBA Cup Championship gets no season-mark or team-streak card, whether NBA Live flags the game (countsForRecords false) or today's records.json names it the Cup's final; a semifinal and an ordinary game get theirs",
      JSON.stringify(cup));
    // 0.317.1 (NBA Live's answer, pasted by the user 12/11, 1:21 AM: "if the ended heads-up card is trimmed (120-card cap) before the final words arrive, the
    // update has nothing to land on, and your v70 rule won't resend a card you saw end, so the final words are lost"): checked in the code, they are not lost.
    // v70 keeps back only a card that is the same as the one sent; the final words differ from the heads-up's, so they go out as a new card.
    ok(trims.up[0] === "heads-up" && trims.passes.every((x) => x && x[0] === "final" && x[1] !== trims.up[1] && x[1] === trims.passes[0][1]) && trims.sends === 2 && trims.dels === 0,
      "bridge v81, the trimmed heads-up (0.317.1): when NBA Live ends the heads-up and trims it before the final words arrive, the final words still go out, once, as a new card",
      JSON.stringify({ trims }));
  }
  {
    // v64 (0.250.0; the user, 12/5, of Game Flow's assist network: "No need for round number on assist network but the rest
    // reads good"): a passer-to-scorer pair takes the NBA lead in assisted baskets tonight.
    const duo = (a, s, aName, sName, team, n, d = "2026-11-07", nd = 2) => ({ a, s, aName, sName, team, n, d, nd });
    const setFlow = (castle) => { flowData = { season: "2026-27", games: 120, quarters: [], halves: [], teamQuarters: [], fouls: {}, leads: {},
      duos: [duo("15", "3112335", "Nikola Jokic", "Jamal Murray", "DEN", 58), duo("4845367", "5104157", "Stephon Castle", "Victor Wembanyama", "SAS", castle)] }; };
    const dime = (k) => ({ badge: "fg", playerId: "5104157", qtr: "Q1", clock: (10 - k) + ":00", desc: "Victor Wembanyama makes 2-foot dunk (Stephon Castle assists)" });
    const game = (n) => [{ id: "gD", status: "live", period: 2, clock: "6:00", away: { tricode: "SAS", score: 40, linescores: [] }, home: { tricode: "UTA", score: 38, linescores: [] },
      plays: Array.from({ length: n }, (_, k) => dime(k)).concat([{ badge: "fg", playerId: "5104157", qtr: "Q2", clock: "9:00", desc: "Victor Wembanyama makes 24-foot three point jumper" }]),
      boxscore: { away: [pl("5104157", { name: "Victor Wembanyama" }), pl("4845367", { name: "Stephon Castle" })], home: [] } }];
    const go = async (castle, n) => { setFlow(castle); const r = run({ games: game(n) }); await flush(); r.ctx.runAlertChecks(); await flush(); return r.cards.get("cc-duo-gD-4845367-5104157"); };
    const took = await go(57, 2), tie = await go(57, 1), already = await go(60, 2);
    // v110 (the same-day sweep of 12/22; the user: "Go"): the other pair's baskets in another game tonight count
    {
      const dimeJ = (k) => ({ badge: "fg", playerId: "3112335", qtr: "Q1", clock: (10 - k) + ":00", desc: "Jamal Murray makes 25-foot three point jumper (Nikola Jokic assists)" });
      const den = (n) => ({ id: "gE", status: "live", period: 2, clock: "6:00", away: { tricode: "DEN", score: 40, linescores: [] }, home: { tricode: "POR", score: 38, linescores: [] },
        plays: Array.from({ length: n }, (_, k) => dimeJ(k)), boxscore: { away: [pl("3112335", { name: "Jamal Murray" }), pl("15", { name: "Nikola Jokic" })], home: [] } });
      const K = "cc-duo-gD-4845367-5104157", txt = (r) => (r.cards.get(K) ? r.cards.get(K).text : null);
      const two = async (castle, n, j) => { setFlow(castle); const r = run({ games: [game(n)[0], den(j)] }); await flush(); r.ctx.runAlertChecks(); await flush(); return r; };
      const level = txt(await two(57, 2, 1)), ahead = txt(await two(57, 4, 2)), idle = txt(await two(57, 2, 0));
      const rD = await two(57, 2, 0), up = txt(rD); rD.ctx.GAMES[1].plays.push(dimeJ(5)); rD.ctx.runAlertChecks(); await flush(); const down = txt(rD);
      const lsD = {}, storeD = { getItem: (k) => (k in lsD ? lsD[k] : null), setItem: (k, v) => { lsD[k] = String(v); }, removeItem: (k) => { delete lsD[k]; } };
      setFlow(57); const rS = run({ games: [game(4)[0], den(1)], extra: { localStorage: storeD } }); await flush(); rS.ctx.runAlertChecks(); await flush();
      const t1 = txt(rS), k1 = JSON.stringify(JSON.parse(lsD["cc-bridge-stamps"] || "{}")[K] || null);
      rS.ctx.GAMES[1].plays.push(dimeJ(7)); rS.ctx.runAlertChecks(); await flush();
      const t2 = txt(rS), k2 = JSON.stringify(JSON.parse(lsD["cc-bridge-stamps"] || "{}")[K] || null);
      ok(t1 && t2 && t1 !== t2 && /59, 1 tonight/.test(t1) && /60, 2 tonight/.test(t2) && k1 !== "null" && k1 === k2 && /stage pair 61/.test(k1),
        "bridge v113: the top-duo card's time follows its own count (a stage), so it does not move when only the other pair's number does (NBA Live's note of 12/23)", JSON.stringify({ t1, t2, k1, k2 }));
      ok(level === null && idle === "Stephon Castle has assisted Victor Wembanyama 2 times tonight: 59 this season, the most of any duo in the NBA (Nikola Jokic to Jamal Murray, 58)"
        && ahead === "Stephon Castle has assisted Victor Wembanyama 4 times tonight: 61 this season, the most of any duo in the NBA (Nikola Jokic to Jamal Murray, 60, 2 tonight)" && up === idle && down === null,
        "bridge v110: the top-duo card counts the other pair's assisted baskets in tonight's other games: no card while they are level, the other pair's number as it stands, and a card they have caught comes down",
        JSON.stringify({ level, ahead, idle, up, down }));
    }
    flowData = null;
    ok(took && took.icon === "🤝 TOP DUO" && took.type === "milestone"
      && took.text === "Stephon Castle has assisted Victor Wembanyama 2 times tonight: 59 this season, the most of any duo in the NBA (Nikola Jokic to Jamal Murray, 58)"
      && !tie && !already && !/TO GO/.test(took.text + " " + (took.statLine || "")),
      "bridge v64 (0.250.0): a passer-to-scorer pair taking the NBA lead tonight (from the play-by-play's \"(Name assists)\", matched to the box score) gets a 🤝 TOP DUO card; not a tie, not a pair already in front",
      JSON.stringify({ took, tie, already }));
  }
  {
    // v59 (0.245.1; the user, 12/4: "disregard the wiggins alert that didn't spawn. that belongs to the nba live tracker"):
    // no Command Center card for a player outscoring the other team; the counts stay for NBA Live's own.
    const Z = { min: 20, pts: 0, tpm: 0, reb: 0, ast: 0, stl: 0, blk: 0, starter: false };
    const fin = [{ id: "gW", status: "final", period: 4, clock: "0:00", away: { tricode: "PHI", score: 98, linescores: [28, 31, 23, 16] }, home: { tricode: "ATL", score: 107, linescores: [28, 23, 26, 30] }, plays: [],
      boxscore: { away: [], home: [{ ...Z, id: "a1", name: "Aaron Wiggins", pts: 18, qtrPts: [0, 0, 0, 18] }] } }];
    const r = run({ games: fin }); await flush(); r.ctx.runAlertChecks(); await flush();
    const ref = JSON.parse(fs.readFileSync(path.join(root, "docs", "ref", "quarter-outscored.json"), "utf8"));
    ok(![...r.cards.keys()].some((k) => /^cc-out/.test(k)) && !/outscoredChecks|outUrl|outHist/.test(code) && ref.v === 1 && ref.q.n === 935 && ref.h.n === 3,
      "bridge v59 (0.245.1): the outscored-the-other-team card is NBA Live's own to build, not the bridge's; the counts since 1996-97 stay on the site for it", JSON.stringify([...r.cards.keys()]));
  }
  flowData = null;
  {
    // v68 (the 12/7 stress audit; the user: "All if you can manage").
    // a. A pass on a subset list names the subset (12/4: "chasing Trae Young (#1) in franchise history" was the Hawks' threes through 20 games).
    watch.teams.push({ team: "NYK", items: [item({ espnId: "701", player: "Sub Set", kind: "pass", scope: "franchise", stat: "fg3m", label: "3fgm through 20 games", qualifier: "through 20 Games", current: 68, target: 73, need: 5, importance: 49, pTonight: 0.16, publishable: false, review: ['list is limited to a subset ("through 20 Games"): the wording must say so'], passing: { player: "Trae Young", rank: 1, total: 72 } }),
      item({ espnId: "702", player: "Hold Man", target: 1000, need: 10, current: 990, importance: 60, pTonight: 0.5 })] });
    const live = (id, over = {}) => ({ id, status: "live", period: 2, clock: "6:00", away: { tricode: "NYK", score: 50, linescores: [] }, home: { tricode: "BOS", score: 48, linescores: [] }, plays: [], boxscore: { away: [pl("701", { name: "Sub Set", tpm: 3 }), pl("702", { name: "Hold Man", pts: 4 })], home: [] }, ...over });
    const rs = run({ games: [live("gS")] }); await flush(); rs.ctx.runAlertChecks(); await flush();
    const sub = [...rs.cards.values()].find((c) => /Sub Set/.test(c.text));
    ok(sub && sub.text === "Sub Set (NYK) — chasing Trae Young (#1) in franchise history (list: through 20 games)", "bridge v68: a chase on a subset list says which list beside 'in franchise history'", sub && sub.text);
    {
      // v91 (the user, 12/17, of "Cooper Flagg (DAL) — passes Lebron James (#22) in NBA history (list: by a teen)": "this doesnt
      // have a flipside with top list"): the rows the notes print go on the back, him at tonight's total
      const rows = [["Andrew Bynum", 1320], ["Lebron James", 1296], ["Teen Man", 1290], ["Other Teen", 1201]];
      const teen = (over = {}) => item({ espnId: "711", player: "Teen Man", kind: "pass", scope: "nba", stat: "reb", label: "rebounds by a teen", qualifier: "BY A TEEN", current: 1290, target: 1297, need: 7, importance: 72, pTonight: 0.5, publishable: false,
        review: ['list is limited to a subset ("BY A TEEN"): the wording must say so'], passing: { player: "Lebron James", rank: 22, total: 1296 }, board: { from: 21, me: 2, rows }, ...over });
      const card = async (reb, over) => { const keep = watch.teams.length; watch.teams.push({ team: "DAL", items: [teen(over)] });
        const g = { id: "gT" + reb, status: "live", period: 3, clock: "6:00", away: { tricode: "DAL", score: 60, linescores: [] }, home: { tricode: "PHI", score: 58, linescores: [] }, plays: [], boxscore: { away: [pl("711", { name: "Teen Man", reb })], home: [] } };
        const R = run({ games: [g] }); await flush(); R.ctx.runAlertChecks(); await flush(); watch.teams.length = keep;
        return [...R.cards.values()].find((c) => /Teen Man/.test(c.text)); };
      const rowsOf = (c) => [...String(c?.backHtml || "").matchAll(/<div class="alert-back-play"( style="font-weight:700[^"]*")?><span class="abp-time">([^<]*)<\/span> ([^·]*) · <strong>([^<]*)<\/strong>/g)].map((m) => `${m[2]} ${m[3]} ${m[4]}${m[1] ? " *" : ""}`);
      const chase = await card(3), passed = await card(13), top = await card(40), none = await card(3, { board: undefined }), whole = await card(13, { board: { from: 1, me: 2, rows } });
      ok(chase && /^🎯 PASSING/.test(chase.icon) && /<div class="alert-back-title">📜 NBA history · rebounds by a teen · as printed in DAL's notes<\/div>/.test(chase.backHtml)
        && JSON.stringify(rowsOf(chase)) === JSON.stringify(["21. Andrew Bynum 1,320", "22. Lebron James 1,296", "23. Teen Man 1,293 *", "24. Other Teen 1,201"])
        && passed && /PASSED/.test(passed.icon) && JSON.stringify(rowsOf(passed)) === JSON.stringify(["21. Andrew Bynum 1,320", "22. Teen Man 1,303 *", "23. Lebron James 1,296", "24. Other Teen 1,201"])
        && JSON.stringify(rowsOf(top)[0]) === JSON.stringify("↑ Teen Man 1,330 *") && rowsOf(top)[1] === "22. Andrew Bynum 1,320"
        && rowsOf(whole)[1] === "2. Teen Man 1,303 *" && none && !none.backHtml,
        "bridge v91: a chase on a subset list has a back, the rows its team's notes print with him at tonight's total, each with its place counted from the first printed row's (a list printed from 21st down starts at 21); above every printed row of such a list his place is not known and shows an arrow; without the rows there is no back, as before",
        JSON.stringify({ chase: rowsOf(chase), passed: rowsOf(passed), top: rowsOf(top), whole: rowsOf(whole), none: none && none.backHtml, title: chase && chase.backHtml && chase.backHtml.slice(0, 120) }));
    }
    // b. The second read. Hold Man needs 10 for 1,000 points. One read gives him 44 (a wrong line), the next 5 again: no
    //    🎉 card, then or later. Then he really gets there: the card comes on the second read that says so, not the first.
    const clock = { now: 1e12 }, gH = live("gH"), rh = run({ games: [gH], hold: true, clock }); await flush();
    const holdMan = () => [...rh.cards.values()].filter((c) => /Hold Man/.test(c.text)).map((c) => c.icon), seen = [];
    const read = async (pts, clk, ms = 10000) => { clock.now += ms; Object.assign(gH, { clock: clk, boxscore: { away: [pl("701", { name: "Sub Set", tpm: 3 }), pl("702", { name: "Hold Man", pts })], home: [] } }); rh.ctx.runAlertChecks(); await flush(); seen.push(holdMan().join("+") || "-"); };
    await read(4, "6:00"); await read(5, "5:50"); await read(44, "5:40"); await read(5, "5:30"); await read(5, "5:20");
    const glitch = seen.slice();
    await read(15, "5:10"); await read(15, "5:00");
    ok(!glitch.some((x) => /🎉/.test(x)) && glitch[1] === "🎯 1,000 POINTS" && !/🎉/.test(seen[5]) && /🎉/.test(seen[6]),
      "bridge v68: a stat card waits for a second read of the game that agrees: one wrong read (44 points, then 5 again) never makes the 🎉 card, and a real one shows on the second read that says so (about 10 seconds later)", JSON.stringify(seen));
    // v103 (the 12/21 audit, finding 8: "↩️ Rudy Gobert (MIN) — chasing Anthony Davis (1,883) for 23rd all-time · showed as
    // reached earlier tonight; not on the totals now", after one wrong read and with no pass ever on screen): a mark is
    // remembered as shown when its card is sent. One wrong read (44 points; 5 assists) and the right line again: no
    // "TAKEN BACK", then or on any later read. A mark that was on screen and is then undone still says so (v8).
    {
      const ck = { now: 9e12 }, g8 = live("gT8"), gL = { id: "gL8", status: "live", period: 2, clock: "6:00", away: { tricode: "LAL", score: 50, linescores: [] }, home: { tricode: "ATL", score: 48, linescores: [] }, plays: [], boxscore: { away: [pl("30", { name: "Rec Man", ast: 2 })], home: [] } };
      const r8 = run({ games: [g8, gL], hold: true, clock: ck }); await flush();
      const of = (re) => [...r8.cards.values()].filter((c) => re.test(c.text)).map((c) => c.icon).join("+") || "-", sawN = [], sawR = [];
      const rd = async (pts, ast, clk) => { ck.now += 10000; Object.assign(g8, { clock: clk, boxscore: { away: [pl("702", { name: "Hold Man", pts })], home: [] } }); Object.assign(gL, { clock: clk, boxscore: { away: [pl("30", { name: "Rec Man", ast })], home: [] } }); r8.ctx.runAlertChecks(); await flush(); sawN.push(of(/Hold Man/)); sawR.push(of(/Rec Man/)); };
      await rd(5, 2, "6:00"); await rd(5, 2, "5:50"); await rd(44, 5, "5:40"); await rd(5, 2, "5:30"); await rd(5, 2, "5:20"); await rd(5, 2, "5:10");
      const wrongN = sawN.slice(), wrongR = sawR.slice();
      await rd(15, 5, "5:00"); await rd(15, 5, "4:50"); const real = [sawN[7], sawR[7]];
      await rd(9, 2, "4:40"); await rd(9, 2, "4:30"); const undone = [sawN[9], sawR[9]];
      ok(!wrongN.concat(wrongR).some((x) => /TAKEN BACK|🎉/.test(x)) && /^🎉/.test(real[0]) && /^🎉/.test(real[1]) && undone[0] === "↩️ TAKEN BACK" && undone[1] === "↩️ TAKEN BACK",
        "bridge v103: a mark one wrong read reached, whose card the second-read wait never sent, is not \"taken back\" when the right line returns (a notes milestone and a records pass); one that was on screen and is then undone still is",
        JSON.stringify({ notes: sawN, records: sawR }));
    }
    // v104 (the user, 12/21, with the card on screen: "🎉 PASSED · Donovan Mitchell (CLE) — passes D. Garland (#3) in franchise
    // history (3-pointers)", "mitchell passed garland the previous game, why is this appearing in this game?"): a pass the
    // Watch List has as reached before tonight (need -1) makes no card, with no three tonight or with one; the same list a
    // game earlier (need 2) still chases and passes; and the false card a browser kept is not put back after a refresh.
    {
      const saved = watch.teams.length;
      const it = (need, current) => item({ espnId: "703", player: "Don Mitch", kind: "pass", scope: "franchise", stat: "fg3m", label: "3-pointers", current, target: 957, need, importance: 49, pTonight: need > 0 ? 0.6 : null, reached: !(need > 0), passing: { player: "D. Garland", rank: 3 } });
      const g = (tpm, id = "gM4") => ({ id, status: "live", period: 2, clock: "6:00", away: { tricode: "NYK", score: 50, linescores: [] }, home: { tricode: "BOS", score: 48, linescores: [] }, plays: [], boxscore: { away: [pl("703", { name: "Don Mitch", tpm })], home: [] } });
      const cardsAt = async (need, current, tpm, extra) => { watch.teams.push({ team: "NYK", items: [it(need, current)] }); const r = run({ games: [g(tpm)], extra: extra || {} }); await flush(); r.ctx.runAlertChecks(); await flush(); watch.teams.length = saved; return r; };
      const mine = (r) => [...r.cards.values()].filter((c) => /Don Mitch/.test(c.text)).map((c) => c.icon + " | " + c.text);
      const before0 = mine(await cardsAt(-1, 958, 0)), before1 = mine(await cardsAt(-1, 958, 1)), chase = mine(await cardsAt(2, 955, 1)), pass = mine(await cardsAt(2, 955, 2));
      const day = watch.today, kept = { "cc-703-gM4-watch": [{ type: "milestone", icon: "🎉 PASSED", text: "Don Mitch (NYK) — passes D. Garland (#3) in franchise history (3-pointers)", gameId: "gM4", live: true, t: 800, wt: Date.now() - 600e3 }, null, Date.now() - 600e3, day] };
      const mem = { "cc-bridge-cards": JSON.stringify(kept) }, store = { getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } };
      const back = await cardsAt(-1, 958, 1, { localStorage: store });
      const mem2 = { "cc-bridge-cards": JSON.stringify(kept) }, store2 = { getItem: (x) => (x in mem2 ? mem2[x] : null), setItem: (x, v) => { mem2[x] = String(v); } };
      const real = await cardsAt(2, 955, 2, { localStorage: store2 });
      ok(!before0.length && !before1.length && chase.length === 1 && /^🎯|^👀/.test(chase[0]) && /D\. Garland/.test(chase[0]) && pass.length === 1 && /^🎉 PASSED \| Don Mitch \(NYK\) — passes D\. Garland \(#3\) in franchise history/.test(pass[0])
        && !mine(back).length && back.ctx.CC_BRIDGE.state.restoredLeftOut === 1 && !("cc-703-gM4-watch" in JSON.parse(mem["cc-bridge-cards"])) && mine(real).length === 1 && /^🎉 PASSED/.test(mine(real)[0]),
        "bridge v104: a notes pass reached before tonight (the Watch List's need at 0 or under) makes no card, whatever he does tonight; a pass still ahead of him chases and is passed as before; a kept \"🎉 PASSED\" card of a mark not reached in this game is not put back after a refresh",
        JSON.stringify({ before0, before1, chase, pass, back: mine(back), left: back.ctx.CC_BRIDGE.state.restoredLeftOut, real: mine(real) }));
    }
    // v105 (NBA Live's note of 12/21 with JJ's go: "JJ's rule is no 'N to go' on any card, in any wording … stat lines say
    // '1 STEALS TONIGHT' and '1 3-POINTERS TONIGHT' … please use the singular for 1"): the rules' own words, and the stat line
    {
      const src5 = fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8");
      const oneLabel = new Function(src5.slice(src5.indexOf("  var ONE_WORD = "), src5.indexOf("  function statLineOf(pairs)")) + "; return oneLabel;")();
      const lab = [[1, "3-POINTERS TONIGHT"], [1, "STEALS TONIGHT"], ["1", "POINTS"], [1, "LOSSES AFTER LEADING BY 10+"], [1, "CHRISTMAS 3-POINTERS"], [1, "PTS"], [11, "STEALS TONIGHT"], ["1-2", "FT"], [0, "THREES"], [1, "FIELD GOALS"]].map(([v, l]) => oneLabel(v, l)).join(" | ");
      const F5 = await import("../src/records/featlive.js"), L5 = await import("../src/situations/linerare.js");
      const dd = F5.nowText(F5.streakNow(["dd"], { pts: 18, reb: 7, ast: 2, stl: 1, blk: 0 })), td = F5.nowText(F5.streakNow(["td"], { pts: 22, reb: 11, ast: 8, stl: 0, blk: 1 })), st = F5.nowText(F5.streakNow([{ k: "fg3m", min: 1 }, { k: "pts", min: 20 }], { fg3m: 0, pts: 24 }));
      const met = F5.streakNow(["dd"], { pts: 18, reb: 12, ast: 2 }).length, one = F5.nowText(F5.streakNow([{ k: "ast", min: 5 }], { ast: 1 }));
      const cards = [...(await (async () => { const r = run({ games: [live("gS5")] }); await flush(); return r; })()).cards.values()];
      ok(lab === "3-POINTER TONIGHT | STEAL TONIGHT | POINT | LOSS AFTER LEADING BY 10+ | CHRISTMAS 3-POINTER | PTS | STEALS TONIGHT | FT | THREES | FIELD GOAL"
        && dd === "18 points and 7 rebounds" && td === "22 points and 11 rebounds and 8 assists" && st === "0 threes" && met === 0 && one === "1 assist"
        && L5.warnText({ stat: "ast", more: 2, now: 11, n: 1, line: "34 points, 19 rebounds and 13 assists" }, "1973-74") === "at 11 assists: 34 points, 19 rebounds and 13 assists has been done once since 1973-74"
        && L5.warnText({ stat: "reb", more: 1, now: 1, n: 0, line: "40 points and 2 rebounds" }) === "at 1 rebound: 40 points and 2 rebounds has been done by no one since 1993-94"
        && !/ short of " : ""\)|"also short of"|more \$\{WORD|would make it \$\{w\.line\}/.test(src5) && (src5.match(/\? fmtAlertStatLine\(/g) || []).length === 0 && (src5.match(/\? statLineOf\(/g) || []).length === 32
        && /var ONE_WORD = \/\(\^\|\[\^A-Z0-9\]\)\(3-POINTERS\|POINTS\|REBOUNDS\|ASSISTS\|STEALS\|BLOCKS\|THREES\|/.test(src5) && !cards.some((c) => /^1 [A-Z0-9-]*S TONIGHT/.test(c.statLine || "")),
        "bridge v105: no card counts down. STREAK IN DANGER says tonight's numbers and what the streak needs (\"18 points and 7 rebounds, needs a double-double …\"), the two ON THE VERGE cards say \"at N …\" and the line or game it would be; every stat line goes through one place that takes the singular for a count of 1",
        JSON.stringify({ lab, dd, td, st, met, one }));
    }
    // v106 (the 12/21 audit, finding 12: Washington's 20 blocks at Indiana on 12/10 made "TIES TEAM RECORD … (20, 2/26/87 vs.
    // Indiana)" and "TIES OPPONENT MARK … against the Pacers (20, 2/26/87 at Washington)", one game told twice): the team's
    // record and the opponent's mark from the same game are one card. An opponent's mark from another game keeps its card.
    {
      const keep = teamMarksData, Z6 = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0 };
      const five6 = (pre, tot) => Array.from({ length: 8 }, (_, i) => pl(pre + i, { ...Z6, ...(i ? {} : tot) }));
      const mk6 = (s, st, v, d, o) => ({ s, k: "most", st, v, d, o, n: 1, ok: null });
      const marks = (oppDay) => ({ v: 1, through: "2025-26", league: { "most|blk": { v: 23, holder: "Toronto vs. Atlanta, March 23, 2001", many: false } }, teams: {
        WAS: { name: "Wizards", scope: null, m: [mk6("team", "blk", 20, "1987-02-26", "vs. Indiana")] }, IND: { name: "Pacers", scope: null, m: [mk6("opp", "blk", 20, oppDay, oppDay === "1987-02-26" ? "at Washington" : "at Denver")] } } });
      const at = async (blk, oppDay) => { teamMarksData = marks(oppDay); const r = run({ games: [{ id: "tm6", status: "final", period: 4, clock: "0:00", away: { tricode: "WAS", score: 110 }, home: { tricode: "IND", score: 100 }, boxscore: { away: five6("w", { blk, fga: 85, pts: 110 }), home: five6("i", { fga: 80, pts: 100 }) } }] });
        await flush(); r.ctx.runAlertChecks(); await flush(); return Object.fromEntries([...r.cards].filter(([k]) => k.startsWith("cc-tm-tm6-WAS-most-blk")).map(([k, c]) => [k.replace("cc-tm-tm6-WAS-most-blk-", ""), c.text])); };
      const tie = await at(20, "1987-02-26"), broke = await at(21, "1987-02-26"), other = await at(20, "1991-01-05");
      teamMarksData = keep;
      ok(Object.keys(tie).join() === "tied" && tie.tied === "WAS — 20 blocks: ties the Wizards record for the most in a game (20, 2/26/87 vs. Indiana); also the most by an opponent against the Pacers; the NBA record is 23 (Toronto vs. Atlanta, March 23, 2001)"
        && Object.keys(broke).join() === "broke" && /^WAS — 21 blocks: the most in a game in Wizards history \(was 20, 2\/26\/87 vs\. Indiana\); also the most by an opponent against the Pacers/.test(broke.broke)
        && Object.keys(other).sort().join() === "opp,tied" && other.opp === "WAS — 20 blocks: ties the most by an opponent against the Pacers (20, 1/5/91 at Denver)" && !/also the most by an opponent/.test(other.tied),
        "bridge v106: a team's own record and the opponent's mark that are the same game (the same number on the same day in both guides) are one card, the team's, which says both; an opponent's mark from another game keeps its own card",
        JSON.stringify({ tie, broke, other }));
    }
    // v107 (the 12/21 audit, finding 13: the cycle was 3.5 times slower since v92, most of it in inNotes and boardOwns, which
    // went through every notes item for every record item): a lookup reads only that player's rows, made once a cycle.
    {
      const keepI = recordsData.items;
      const g7 = (box) => ({ id: "g107", status: "live", period: 2, clock: "5:00", away: { tricode: "LAL", score: 50 }, home: { tricode: "ATL", score: 48 }, boxscore: { away: box, home: [] } });
      // a. Two record items of players the notes say nothing about read no notes row (before: every row, for each of them).
      const reads = async (items) => { recordsData.items = items; const r = run({ games: [g7([pl("9301", { name: "Rec One", ast: 1 }), pl("9302", { name: "Rec Two", ast: 1 })])] }); await flush();
        const st = r.ctx.CC_BRIDGE.state; let n = 0;
        st.items.forEach((i) => { const v = i.siteOnly; Object.defineProperty(i, "siteOnly", { get() { n++; return v; }, configurable: true }); });
        r.ctx.runAlertChecks(); await flush(); return { n, recs: st.recItems.length, rows: st.items.length }; };
      const none = await reads([]), two = await reads([rec({ id: "9301", who: "Rec One", need: 30 }), rec({ id: "9302", who: "Rec Two", need: 30 })]);
      // b. The rows are made again when a list changes: a milestone the notes carry holds the record card back; once the
      //    notes row is gone (the 15-minute refresh), the next cycle shows it.
      recordsData.items = [rec({ id: "1", who: "P One", stat: "pts", label: "points", kind: "round", target: 1000, need: 10, club: 5, text: "One: 10 points from 1,000 career points", passing: null })];
      const rb = run({ games: [g7([pl("1", { name: "P One", pts: 12 })])] }); await flush(); rb.ctx.runAlertChecks(); await flush();
      const stb = rb.ctx.CC_BRIDGE.state, recKeys = () => [...rb.cards.keys()].filter((k) => k.startsWith("cc-rec-1-")).join();
      const held = recKeys();
      stb.items = stb.items.filter((i) => !(String(i.espnId) === "1" && i.stat === "pts")); rb.ctx.runAlertChecks(); await flush();
      const shown = recKeys();
      recordsData.items = keepI;
      ok(/function byPlayer\(\)/.test(code) && /\(byPlayer\(\)\.notes\[String\(r\.id\)\] \|\| \[\]\)\.some\(/.test(code) && /\(byPlayer\(\)\.recs\[String\(i\.espnId\)\] \|\| \[\]\)\.some\(/.test(code)
        && none.recs === 0 && two.recs === 2 && two.rows > 10 && two.n === none.n && held === "" && shown !== "",
        "bridge v107: the records' check against the notes reads only that player's rows (two record items of players with no notes row read no notes row at all; before, every row for each), and the rows are made again when a list changes (a milestone the notes carry holds the record card back until the notes row is gone)",
        JSON.stringify({ none, two, held, shown }));
      // NBA Live's note of 12/22: the list card's "nearing the list" branch could not show (0.63) and is deleted; the one
      // countdown v105 missed, the made-shots run's "N more ties the longest run", is gone too.
      ok(!/\+ " FROM THE LIST"|\+ " to make it"|\+ " from the " \+ bk\[1\]|stat \+ \(made \? "-made" : "-near"\)|\+ " more ties the longest/.test(code) && /p\.id \+ "-" \+ stat \+ "-made", \{/.test(code) && /: "chasing the longest run in the NBA this season \("/.test(code),
        "bridge v107: no countdown left in the single-game list card (its 'N from the list' text, icon, key and back line are deleted) or in the made-shots run card ('chasing the longest run in the NBA this season')");
    }
    // v108 (the 12/21 audit, finding 14: rare inputs that stopped or spoiled the bridge).
    {
      const jar = (vals) => { const mem = { ...vals }; return { mem, store: { getItem: (x) => (x in mem ? mem[x] : null), setItem: (x, v) => { mem[x] = String(v); } } }; };
      // a. What the browser kept under the bridge's three names is anything but a plain object: an empty store, not a stop.
      const g8 = () => live("gK8", { boxscore: { away: [pl("701", { name: "Sub Set", tpm: 3 }), pl("702", { name: "Hold Man", pts: 30 })], home: [] } });
      const withKept = async (raw) => { const J = jar(raw == null ? {} : { "cc-bridge-stamps": raw, "cc-bridge-cards": raw, "cc-bridge-ownruns": raw, "cc-bridge-seenmin": raw }); let threw = null, r = null;
        try { r = run({ games: [g8()], extra: { localStorage: J.store } }); await flush(); r.ctx.runAlertChecks(); await flush(); } catch (e) { threw = String(e && e.message || e); }
        const st = r && r.ctx.CC_BRIDGE.state;
        return { threw, keys: r ? [...r.cards.keys()].sort().join() : "", errs: st ? Object.keys(st).filter((k) => /Error$/i.test(k) && st[k]).join() : "", saved: String(J.mem["cc-bridge-cards"] || "").slice(0, 1) + String(J.mem["cc-bridge-stamps"] || "").slice(0, 1) }; };
      const clean = await withKept(null), odd = {};
      for (const raw of ['"oops"', "5", "[1,2,3]", "null", "true", "{bad"]) odd[raw] = await withKept(raw);
      const oddOk = Object.values(odd).every((o) => !o.threw && o.keys === clean.keys && o.errs === clean.errs && o.saved === clean.saved);
      // b. A kept entry goes back only as a card with words that pass the broken-words check, ended words included.
      const nowK = Date.now(), dayK = watch.today, K8 = (text, ended, extra) => [{ type: "streak", icon: "🔥 KEPT", text, gameId: "gK8", t: 100, wt: nowK - 1000, ...extra }, ended, nowK, dayK];
      const keptIn = { "cc-x-ok": K8("Whole card (NYK) — kept words", null), "cc-x-okend": K8("Ended card (NYK) — kept words", "Ended card (NYK) — its last words"), "cc-x-blank": [{ gameId: "gK8" }, null, nowK, dayK], "cc-x-bad": K8("undefined thing", null),
        "cc-x-str": ["str", null, nowK, dayK], "cc-x-endnum": K8("Fine words (NYK)", 7), "cc-x-endbad": K8("Fine words two (NYK)", "NaN left"), "cc-x-back": K8("Fine words three (NYK)", null, { backHtml: "<div>null</div>" }), "cc-x-five": 5, "cc-x-none": null };
      const JK = jar({ "cc-bridge-cards": JSON.stringify(keptIn) }), rk8 = run({ games: [g8()], extra: { localStorage: JK.store } }); await flush(); rk8.ctx.runAlertChecks(); await flush();
      const back = [...rk8.cards.keys()].filter((k) => k.startsWith("cc-x-")).sort().join(), keptAfter = Object.keys(JSON.parse(JK.mem["cc-bridge-cards"])).filter((k) => k.startsWith("cc-x-")).sort().join();
      // c. An empty slot in a box score's player list: nothing stops, and a team total from that list makes no "fewest" claim.
      const keepT = teamMarksData, keepR = recordsData.items, Z8 = { pts: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, stl: 0, blk: 0, dreb: 0, oreb: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, to: 0, pf: 0 };
      const rows8 = (pre, tot) => Array.from({ length: 8 }, (_, i) => pl(pre + i, { ...Z8, ...(i ? {} : tot) }));
      teamMarksData = { v: 1, through: "2025-26", league: {}, teams: { WAS: { name: "Wizards", scope: null, m: [{ s: "team", k: "fewest", st: "reb", v: 26, d: "2025-11-21", o: "at Utah", n: 1, ok: null }] }, IND: { name: "Pacers", scope: null, m: [] } } };
      recordsData.items = [rec({ id: "w7", who: "Rec Late", team: "WAS", stat: "pts", label: "points", kind: "round", target: 1000, need: 500, club: 5, passing: null, text: "Late: 500 points from 1,000 career points" })];
      const slot = async (hole) => { const away = rows8("w", { reb: 25, fga: 85, pts: 110 }); if (hole !== undefined) away.splice(2, 0, hole); const G8 = [{ id: "tm8", status: "final", period: 4, clock: "0:00", away: { tricode: "WAS", score: 110 }, home: { tricode: "IND", score: 100 }, boxscore: { away, home: rows8("i", { reb: 40, fga: 80, pts: 100 }) } }];
        const r = run({ games: G8 }); await flush(); r.ctx.runAlertChecks(); await flush(); const st = r.ctx.CC_BRIDGE.state;
        return { few: [...r.cards.keys()].filter((k) => /^cc-tm-tm8-WAS-fewest-reb/.test(k)).join(), errs: Object.keys(st).filter((k) => /Error$/i.test(k) && st[k]).map((k) => k + ": " + st[k]).join("; "), untouched: G8[0].boxscore.away.length === (hole !== undefined ? 9 : 8) }; };
      const whole = await slot(), gapNull = await slot(null), gapText = await slot("x"), gapList = await slot([]);
      teamMarksData = keepT; recordsData.items = keepR;
      ok(!clean.threw && clean.keys !== "" && clean.saved === "{{" && oddOk,
        "bridge v108: a kept value that is not a plain object (a text, a number, a list, null, true, broken text) is an empty store: the bridge loads, the same cards go out, and the stores are written back as objects",
        JSON.stringify({ clean, odd }));
      ok(back === "cc-x-ok,cc-x-okend" && keptAfter === "cc-x-ok,cc-x-okend" && rk8.cards.get("cc-x-okend").ended === true,
        "bridge v108: after a refresh a kept entry goes back only as a card with words that pass the broken-words check (no words, broken words, a card that is not an object, ended words that are not a text or are broken: left out and dropped from the store)",
        JSON.stringify({ back, keptAfter }));
      ok(whole.few === "cc-tm-tm8-WAS-fewest-reb-broke" && whole.errs === "" && [gapNull, gapText, gapList].every((x) => x.few === "" && x.errs === "" && x.untouched),
        "bridge v108: an empty slot in a box score's player list (null, a text, a list) stops nothing, NBA Live's own list is not changed, and that side's team total makes no 'fewest' claim; the whole list still does",
        JSON.stringify({ whole, gapNull, gapText, gapList }));
      ok(/function keptObject\(name\)/.test(code) && (code.match(/keptObject\((?:STAMP_KEY|CARD_KEY|OWNRUN_KEY)\)/g) || []).length === 3 && !/JSON\.parse\(raw\) \|\| \{\}/.test(code) && /return wholeRows\(GAMES\)/.test(code),
        "bridge v108: all three stores are read through the one place, and NBA Live's games through the one that leaves empty slots out");
    }
    //    A game standing still (the final): taken on a later cycle once 20 seconds have passed.
    const clockF = { now: 2e12 }, gF2 = live("gF2", { status: "final", period: 4, clock: "0:00", boxscore: { away: [pl("702", { name: "Hold Man", pts: 15 })], home: [] } }), rf = run({ games: [gF2], hold: true, clock: clockF }); await flush();
    const fin2 = () => [...rf.cards.values()].some((c) => /Hold Man/.test(c.text) && /🎉/.test(c.icon)), still = [];
    rf.ctx.runAlertChecks(); await flush(); still.push(fin2()); clockF.now += 5000; rf.ctx.runAlertChecks(); await flush(); still.push(fin2()); clockF.now += 16000; rf.ctx.runAlertChecks(); await flush(); still.push(fin2());
    // v121: this page never saw the game in progress and it has no plays yet, so the card waits for them, a minute at most
    clockF.now += 61000; rf.ctx.runAlertChecks(); await flush(); still.push(fin2());
    ok(still.join() === "false,false,false,true", "bridge v68 and v121: for a game that isn't moving (the final), the second read is a later cycle 20 seconds on; a final with no plays read yet waits for them up to a minute", still.join());
    {
      // v121, the late-open time (the user, 12/25, of NBA Live opened two hours after a final: "why are the alerts from that game
      // pinned at the top"; "A it is"): a card first made on a game already final takes the latest play's wall clock as its time.
      const lateOpen = async (playsOf) => { const ck = { now: 2e12 }, plays = playsOf(ck.now), g = live("gA1", { status: "final", period: 4, clock: "0:00", plays, boxscore: { away: [pl("702", { name: "Hold Man", pts: 15 })], home: [] } });
        const ra = run({ games: [g], hold: true, clock: ck }); await flush(); ra.ctx.runAlertChecks(); await flush(); ck.now += 21000; ra.ctx.runAlertChecks(); await flush();
        const c = [...ra.cards.values()].find((x) => /Hold Man/.test(x.text) && /🎉/.test(x.icon)); return c ? { wt: c.wt, now: ck.now } : null; };
      const end = 2e12 - 2 * 3600e3;
      const a1 = await lateOpen(() => [{ badge: "fg", qtr: "Q4", clock: "0:02", wallClock: end }, { badge: "fg", qtr: "Q4", clock: "0:30", wallClock: end - 40e3 }, { badge: "sub", qtr: "Q1", clock: "5:00" }]);
      const a2 = await lateOpen((now) => [{ badge: "fg", qtr: "Q4", clock: "0:02", wallClock: new Date(now - 60e3).toISOString() }]);
      ok(a1 && a1.wt === end && a2 && a2.wt > a2.now - 30e3,
        "bridge v121: a card first made on a game that ended two hours ago carries the game's latest play's time (the largest wall clock over its plays); one whose latest play is a minute old is stamped with the moment it was made, as before",
        JSON.stringify([a1 && a1.wt - end, a2 && a2.wt - a2.now]));
    }
    // v69 (NBA Live's stress audit, 12/7): a box score from another moment than the score. Hold Man has 5 and New York 5.
    // Two reads in a row then give a box with 15 for him under a score still at 5: the second-read rule alone would
    // send the 🎉 card. The box doesn't add up to the score, so nothing is sent; when he really has 15 of 15, it is.
    const one = (pts, score, clk) => ({ clock: clk, away: { tricode: "NYK", score, linescores: [] }, boxscore: { away: [pl("702", { name: "Hold Man", pts })], home: [] } });
    const clockB = { now: 3e12 }, gB = live("gB", one(5, 5, "6:00")), rb = run({ games: [gB], hold: true, clock: clockB }); await flush();
    const bMan = () => [...rb.cards.values()].filter((c) => /Hold Man/.test(c.text)).map((c) => c.icon).join("+") || "-", bSeen = [];
    const bRead = async (pts, score, clk) => { clockB.now += 10000; Object.assign(gB, one(pts, score, clk)); rb.ctx.runAlertChecks(); await flush(); bSeen.push(bMan()); };
    await bRead(5, 5, "6:00"); await bRead(5, 5, "5:50"); await bRead(15, 5, "5:40"); await bRead(15, 5, "5:30"); await bRead(15, 5, "5:20");
    const apart = bSeen.slice(), skips = rb.ctx.CC_BRIDGE.state.boxSkips;
    await bRead(15, 15, "5:10"); await bRead(15, 15, "5:00");
    // a tracker whose box never adds up to the score (it never has, in this game) is left alone: the card comes on the second read
    const clockN = { now: 4e12 }, gN = live("gN", one(15, 40, "6:00")), rn = run({ games: [gN], hold: true, clock: clockN }); await flush();
    rn.ctx.runAlertChecks(); await flush(); clockN.now += 10000; Object.assign(gN, one(15, 40, "5:50")); rn.ctx.runAlertChecks(); await flush();
    const never = [...rn.cards.values()].some((c) => /Hold Man/.test(c.text) && /🎉/.test(c.icon));
    ok(!apart.some((x) => /🎉/.test(x)) && apart[1] === "🎯 1,000 POINTS" && apart[4] === "🎯 1,000 POINTS" && skips === 3 && /🎉/.test(bSeen[6]) && never,
      "bridge v69: when a side's players' points are 5 or more away from its score, the box score is from another moment and nothing built on it is sent or changed (two such reads in a row make no 🎉 card; the card on screen stays as it was); the next read that adds up goes on as usual; a game whose box has never added up is left alone",
      JSON.stringify({ bSeen, skips, never }));
    // v89 (the user, 12/16 and 12/17, of Luka Dončić's 40-point card, which changed only when he refreshed NBA Live: "so how
    // do we get the card to update appropriately"). Two guards could hold a game's cards until a refresh.
    const guardRun = async (id, t0) => { const clock = { now: t0 }, g = live(id, one(5, 5, "6:00")), r = run({ games: [g], hold: true, clock }); await flush();
      const seen = [], done = () => [...r.cards.values()].some((c) => /Hold Man/.test(c.text) && /🎉/.test(c.icon));
      const read = async (pts, score, clk) => { clock.now += 10000; Object.assign(g, one(pts, score, clk)); r.ctx.runAlertChecks(); await flush(); seen.push(done()); };
      await read(5, 5, "6:00");
      return { r, read, seen, st: () => r.ctx.CC_BRIDGE.state }; };
    // a. A box that keeps changing and stays 10 short of the score (a player it doesn't have): held for 60 seconds, then read.
    const gm = await guardRun("gM", 5e12);
    for (let k = 0; k < 9; k++) await gm.read(15 + k, 25 + 2 * k, "5:" + (50 - 5 * k));
    // b. A box standing still under a moving score (a stale read, what v69 was made for): held for as long as it lasts.
    const gz = await guardRun("gZ", 6e12);
    for (let k = 0; k < 12; k++) await gz.read(15, 25 + 2 * k, "5:" + (50 - 4 * k));
    // c. Skipped on and off: asked for, skipped, asked for again. The second asking is the second read.
    const ga = await guardRun("gA", 7e12);
    await ga.read(15, 15, "5:50"); await ga.read(15, 21, "5:40"); await ga.read(21, 21, "5:30"); await ga.read(21, 27, "5:20"); await ga.read(27, 27, "5:10");
    // d. One read with a score far too high (120), then the game goes on at its true score: read again after 60 seconds.
    const gt = await guardRun("gT", 8e12);
    await gt.read(5, 120, "5:55");
    for (let k = 0; k < 9; k++) await gt.read(15 + k, 15 + k, "5:" + (50 - 5 * k));
    ok(gm.seen.slice(0, 8).every((x) => !x) && gm.seen[8] === true && gm.st().boxLets === 1 && gm.st().boxSkips === 6
      && gz.seen.every((x) => !x) && gz.st().boxLets === 0 && gz.st().boxSkips === 12
      && ga.seen.join() === "false,false,false,true,true,true"
      && gt.seen.slice(0, 9).every((x) => !x) && gt.seen[9] === true && gt.st().scoreLets === 1 && gt.st().scoreSkips === 6,
      "bridge v89: a guard no longer holds a game's cards until NBA Live is refreshed. A box score that keeps changing and stays 5 or more from the score is read again after 60 seconds (a box standing still is held as before); a score read far too high stops shutting out the true, lower score once that score has kept moving for 60 seconds; and a read the box guard skips does not restart the wait for a second read",
      JSON.stringify({ a: gm.seen, aLets: gm.st().boxLets, aSkips: gm.st().boxSkips, b: gz.seen, bLets: gz.st().boxLets, bSkips: gz.st().boxSkips, c: ga.seen, d: gt.seen, dLets: gt.st().scoreLets, dSkips: gt.st().scoreSkips }));
    // v70 (NBA Live's session, 12/7: "it's safe to call fireStory only when a card changes… any of yours that get trimmed
    // come back on the next cycle"). A card goes to NBA Live when it is new or a field changed; one NBA Live has lost is
    // sent again, unless it had ended there.
    { let R = null; const calls = [], gC = live("gC");
      R = run({ games: [gC], extra: { fireStory: (k, c) => { calls.push(k); R.cards.set(k, c); } } }); await flush();
      const keyOf = (name) => [...R.cards.entries()].find(([, c]) => new RegExp(name).test(c.text))?.[0], n = (k) => calls.filter((x) => x === k).length;
      R.ctx.runAlertChecks(); await flush();
      const hk = keyOf("Hold Man"), sk = keyOf("Sub Set"), first = [n(hk), n(sk)];
      R.ctx.runAlertChecks(); await flush(); R.ctx.runAlertChecks(); await flush();
      const same = [n(hk), n(sk)];                                                      // nothing changed: no more calls
      Object.assign(gC, { boxscore: { away: [pl("701", { name: "Sub Set", tpm: 3 }), pl("702", { name: "Hold Man", pts: 6 })], home: [] } }); R.ctx.runAlertChecks(); await flush();
      const changed = [n(hk), n(sk)];                                                   // his card's numbers moved: one call for it, none for the other
      R.cards.delete(sk); R.ctx.runAlertChecks(); await flush();
      const lost = n(sk);                                                               // NBA Live no longer has a live card: sent again
      R.cards.set(hk, { ...R.cards.get(hk), ended: true }); R.ctx.runAlertChecks(); await flush();
      R.cards.delete(hk); R.ctx.runAlertChecks(); await flush(); R.ctx.runAlertChecks(); await flush();
      const trimmed = [n(hk), R.cards.has(hk)];                                         // ended there, then trimmed: stays gone
      ok(hk && sk && first.join() === "1,1" && same.join() === "1,1" && changed.join() === "2,1" && lost === 2 && trimmed[0] === 2 && trimmed[1] === false,
        "bridge v70: a card is sent to NBA Live when it is new or a field of it has changed, not on every cycle; a card NBA Live no longer has is sent again; one that had ended there and was trimmed stays gone",
        JSON.stringify({ hk, sk, first, same, changed, lost, trimmed })); }
    // v71 (NBA Live's session, 12/7): NBA Live ends a card and trims it in one pass, before the bridge's checks run, so the
    // bridge never finds it in the store with ended: true. Its endStory sends the card through the bridge's fireStory
    // wrapper with ended: true: that is where the bridge learns of it. Before v71 the card was sent again every cycle.
    { let R = null, trim = null; const sends = [], gE = live("gE");
      R = run({ games: [gE], extra: { fireStory: (k, c) => { if (!(c && c.ended)) sends.push(k); R.cards.set(k, c); },
        runAlertChecks: () => { if (trim && R.cards.has(trim)) { R.ctx.fireStory(trim, { ...R.cards.get(trim), ended: true }); R.cards.delete(trim); } } } }); await flush();
      R.ctx.runAlertChecks(); await flush();
      const hk = [...R.cards.entries()].find(([, c]) => /Hold Man/.test(c.text))?.[0], before = sends.filter((x) => x === hk).length;
      trim = hk;
      for (let i = 0; i < 4; i++) { R.ctx.runAlertChecks(); await flush(); }
      const after = sends.filter((x) => x === hk).length;
      ok(hk && before === 1 && after === 1 && !R.cards.has(hk),
        "bridge v71: a card NBA Live ends and trims in the same pass, before the bridge's checks, is not sent again (the bridge learns it ended when NBA Live's endStory passes it through with ended: true)",
        JSON.stringify({ hk, before, after, up: R.cards.has(hk) })); }
    // v72 (NBA Live 2026.12.07.1): game.boxAt = { status, period, clock, away, home } is the moment the box score is from.
    { const at = (clock, away, status = "live") => ({ status, period: 2, clock, away, home: 48 });
      const g72 = (id, pts, score, clk, boxAt, over = {}) => live(id, { clock: clk, away: { tricode: "NYK", score, linescores: [] }, boxscore: { away: [pl("702", { name: "Hold Man", pts })], home: [] }, boxAt, ...over });
      const icons = (r) => [...r.cards.values()].filter((c) => /Hold Man/.test(c.text)).map((c) => c.icon).join("+") || "-";
      // a. The box is checked against its own score. The scoreboard has run 7 ahead of the box (22 to 15); the box adds up
      //    to boxAt's 15, so it is used. Against the scoreboard (v69's check) it would have been set aside.
      const ca = { now: 7e12 }, gA = g72("gA2", 5, 5, "6:00", at("6:00", 5)), ra = run({ games: [gA], hold: true, clock: ca }); await flush();
      const stepA = async (pts, score, clkS, bAt) => { ca.now += 10000; Object.assign(gA, g72("gA2", pts, score, clkS, bAt)); ra.ctx.runAlertChecks(); await flush(); };
      await stepA(5, 5, "6:00", at("6:00", 5)); await stepA(15, 22, "5:30", at("5:40", 15)); await stepA(15, 24, "5:20", at("5:30", 15));
      const usedBox = icons(ra), skipsA = ra.ctx.CC_BRIDGE.state.boxSkips;
      await stepA(30, 24, "5:10", at("5:20", 15));   // a box that doesn't add up to its own score: set aside
      const skipsB = ra.ctx.CC_BRIDGE.state.boxSkips;
      // b. At the final, the box-score cards wait for the final box score: the game is final, boxAt still live, and the
      //    box is read as a live one (a card for a mark still in play comes up; at a final it would not). If the final
      //    box never comes, the scoreboard's final is taken after 90 seconds.
      const two = (withSub) => ({ away: [pl("702", { name: "Hold Man", pts: 4 })].concat(withSub ? [pl("701", { name: "Sub Set", tpm: 3 })] : []), home: [] });
      const fin72 = (id, clockObj) => { const g = g72(id, 4, 110, "0.0", at("0:20", 4), { status: "final", period: 4 }); return { g, r: run({ games: [g], clock: clockObj }) }; };
      const has701 = (r) => [...r.cards.values()].some((c) => /Sub Set/.test(c.text));
      const c1 = { now: 5e12 }, W = fin72("gFw", c1); await flush(); W.r.ctx.runAlertChecks(); await flush(); const waiting = icons(W.r);
      c1.now += 10000; W.g.boxscore = two(true); W.r.ctx.runAlertChecks(); await flush(); const stillLive = has701(W.r);
      const c2 = { now: 8e12 }, V = fin72("gFv", c2); await flush(); V.r.ctx.runAlertChecks(); await flush();
      c2.now += 91000; V.g.boxscore = two(true); V.r.ctx.runAlertChecks(); await flush(); const gaveUp = has701(V.r);
      const gFo = g72("gFo", 4, 110, "0.0", at("0.0", 4, "final"), { status: "final", period: 4 }), rfo = run({ games: [gFo] }); await flush(); rfo.ctx.runAlertChecks(); await flush();
      const atFinal = icons(rfo);
      // c. With the second-read wait on, a new read of the box is a new boxAt: the scoreboard's clock moving on doesn't count.
      const ck = { now: 6e12 }, gH2 = g72("gH2", 15, 15, "6:00", at("6:00", 15)), rh2 = run({ games: [gH2], hold: true, clock: ck }); await flush();
      const got = []; const rd = async (clkS, bAt) => { ck.now += 10000; Object.assign(gH2, g72("gH2", 15, 15, clkS, bAt)); rh2.ctx.runAlertChecks(); await flush(); got.push(/🎉/.test(icons(rh2))); };
      await rd("6:00", at("6:00", 15)); await rd("5:50", at("6:00", 15)); await rd("5:40", at("5:45", 15));
      ok(/🎉/.test(usedBox) && skipsA === 0 && skipsB === 1 && /🎯/.test(waiting) && stillLive === true && gaveUp === false && atFinal === "-" && got.join() === "false,false,true",
        "bridge v72: with NBA Live's boxAt, the box score is checked against its own score (a scoreboard 7 points ahead no longer sets it aside; a box that doesn't add up to boxAt's score still does), the box-score cards wait for the final box score (90 seconds at most), and a second read is a new boxAt, not the scoreboard's clock moving on",
        JSON.stringify({ usedBox, skipsA, skipsB, waiting, stillLive, gaveUp, atFinal, got })); }
    watch.teams.pop();
    // c. A failed download keeps the copy read before (an error page, then no network), and says what went wrong.
    let reload = null; const rk = run({ games: [live("gK")], extra: { setInterval: (f) => { reload = f; } } }); await flush();
    const good = rk.ctx.fetch, st = rk.ctx.CC_BRIDGE.state, had = !!st.tonight && !!st.records;
    rk.ctx.fetch = async () => ({ ok: false, status: 503, json: async () => null }); reload(); await flush(); await flush();
    const after503 = !!st.tonight && !!st.records && st.recItems.length > 0, err503 = st.tonightError;
    rk.ctx.fetch = async () => { throw new Error("net"); }; reload(); await flush(); await flush();
    const afterNet = !!st.tonight && !!st.records, errNet = st.recordsError;
    rk.ctx.fetch = good; reload(); await flush(); await flush();
    ok(had && after503 && err503 === "HTTP 503" && afterNet && errNet === "net" && !!st.tonight && st.tonightError == null && st.recordsError == null,
      "bridge v68: a failed 15-minute refresh (an error page, or no network) keeps the files read before and notes the error; the next good one clears it", JSON.stringify({ had, after503, err503, afterNet, errNet, cleared: [st.tonightError, st.recordsError] }));
  }
}
