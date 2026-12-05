// Quarter box scores, step 3: the records NBA Live could track, from quarters-<season>.json.gz.
// A player's stat in a game is used only when his period lines sum to NBA.com's full-game line for it.
//
//   node tools/quarters/quarter-records.mjs --in /home/claude/work/quarters --out <file.json>
//
// Out: { seasons, lists: { reg|po: { quarter|half|ot: { stat: [top rows] } } }, perSeason: { stat: { N: avg a season } },
//        franchise: { reg: { team: { stat: [top 5 quarters] } } }, teams: { reg: { most, fewest, margin } }, players: { pid: { stat: best quarter } } }
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg("--in"), OUT = arg("--out");
const ALIAS = { NJN: "BKN", NOH: "NOP", NOK: "NOP", SEA: "OKC", VAN: "MEM", CHH: "CHA", PHO: "PHX", GOS: "GSW", SAN: "SAS", UTH: "UTA", NYN: "NYK" };
const fr = (t) => ALIAS[t] || t;
const STATS = ["pts", "reb", "ast", "stl", "blk", "fg3m", "fgm", "ftm", "oreb"];
const TOP = { reg: 25, po: 15 };

const files = fs.readdirSync(IN).filter((f) => /^quarters-\d{4}-\d\d\.json\.gz$/.test(f)).sort();
const rows = { reg: { quarter: {}, half: {}, ot: {} }, po: { quarter: {}, half: {}, ot: {} } };
for (const t of ["reg", "po"]) for (const sc of ["quarter", "half", "ot"]) for (const s of STATS) rows[t][sc][s] = [];
const counts = {}; // stat -> season -> value -> number of regular-season quarters at exactly value
const franchise = {}, players = {}, teamQ = { reg: [], po: [] }, names = {};
const seasons = [], coverage = {};

// keep the top of a list without holding every row: rows below the current cutoff are dropped as we go
const push = (list, row, keep) => {
  if (list.cut && row.v < list.cut) return;
  list.push(row);
  if (list.length > (list.at ||= keep * 6)) {
    list.sort((a, b) => b.v - a.v); list.cut = list[keep - 1].v;
    const kept = list.filter((r) => r.v >= list.cut); list.length = 0; list.push(...kept); list.at = Math.max(keep * 6, kept.length * 2);
  }
};
const finish = (list, keep) => { list.sort((a, b) => b.v - a.v || (a.d < b.d ? -1 : 1)); if (!list.length) return list; const cut = list[Math.min(keep, list.length) - 1].v; return list.filter((r) => r.v >= cut); };

for (const f of files) {
  const Q = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(IN, f))));
  const S = Q.season; seasons.push(S); Object.assign(names, Q.names);
  const ci = Object.fromEntries(Q.cols.map((c, i) => [c, i]));
  coverage[S] = Q.check;
  for (const [gid, g] of Object.entries(Q.games)) {
    const t = g.type;
    // team quarters: the players' points by period (the running score in the plays can reset mid-game), only when every player's points add up
    if (Object.values(g.p).every((P) => !(P.off || []).includes("pts"))) {
      const tp = {};
      for (const P of Object.values(g.p)) for (const q of P.q) if (q[0] <= 4) ((tp[P.t] ??= [0, 0, 0, 0])[q[0] - 1] += q[ci.pts]);
      const [A, B] = [g.home, g.away];
      for (let i = 0; i < 4; i++) {
        const a = tp[A]?.[i] ?? 0, b = tp[B]?.[i] ?? 0;
        teamQ[t].push({ team: A, opp: B, d: g.d, gid, per: i + 1, pts: a, allowed: b });
        teamQ[t].push({ team: B, opp: A, d: g.d, gid, per: i + 1, pts: b, allowed: a });
      }
    }
    for (const [pid, P] of Object.entries(g.p)) {
      const off = new Set(P.off || []);
      const opp = P.t === g.home ? g.away : g.home;
      const half = [{}, {}];
      for (const q of P.q) {
        const per = q[0];
        for (const s of STATS) {
          if (off.has(s)) continue;
          const v = q[ci[s]];
          if (per <= 4) half[per <= 2 ? 0 : 1][s] = (half[per <= 2 ? 0 : 1][s] || 0) + v;
          if (!v) continue;
          const row = { v, pid, team: P.t, opp, d: g.d, gid, per };
          if (per <= 4) {
            push(rows[t].quarter[s], row, TOP[t]);
            if (t === "reg") {
              ((counts[s] ??= {})[S] ??= {})[v] = (counts[s][S][v] || 0) + 1;
              const F = ((franchise[fr(P.t)] ??= {})[s] ??= []); push(F, row, 5);
            }
            const B = ((players[pid] ??= {})[s] ??= { v: 0 });
            if (t === "reg" && v > B.v) players[pid][s] = { v, d: g.d, opp, per };
          } else push(rows[t].ot[s], row, TOP[t]);
        }
      }
      half.forEach((H, i) => { for (const s of STATS) if (H[s]) push(rows[t].half[s], { v: H[s], pid, team: P.t, opp, d: g.d, gid, per: i ? "2nd half" : "1st half" }, TOP[t]); });
    }
  }
}

const name = (r) => ({ ...r, name: names[r.pid] });
const lists = {};
for (const t of ["reg", "po"]) { lists[t] = {}; for (const sc of ["quarter", "half", "ot"]) { lists[t][sc] = {}; for (const s of STATS) lists[t][sc][s] = finish(rows[t][sc][s], TOP[t]).map(name); } }
for (const team of Object.keys(franchise)) for (const s of STATS) franchise[team][s] = finish(franchise[team][s], 5).map(name);

// how often a quarter reaches N, a regular season (the last five full seasons, 82 games each)
const recent = seasons.filter((s) => !["2019-20", "2020-21"].includes(s) && s < "2026-27").slice(-5);
const perSeason = {};
for (const s of STATS) {
  perSeason[s] = {};
  const max = Math.max(...Object.values(counts[s] || {}).flatMap((o) => Object.keys(o).map(Number)));
  for (let n = 1; n <= max; n++) {
    const avg = recent.reduce((a, S) => a + Object.entries(counts[s]?.[S] || {}).filter(([v]) => +v >= n).reduce((x, [, c]) => x + c, 0), 0) / recent.length;
    const all = seasons.reduce((a, S) => a + Object.entries(counts[s]?.[S] || {}).filter(([v]) => +v >= n).reduce((x, [, c]) => x + c, 0), 0);
    perSeason[s][n] = { recentAvg: Math.round(avg * 10) / 10, total: all };
  }
}

const teams = {};
for (const t of ["reg", "po"]) {
  const L = teamQ[t];
  const by = (k, dir) => [...L].sort((a, b) => dir * (b[k] - a[k])).slice(0, 15);
  teams[t] = { most: by("pts", 1), fewest: by("pts", -1), margin: [...L].sort((a, b) => (b.pts - b.allowed) - (a.pts - a.allowed)).slice(0, 15) };
}

const out = { built: new Date().toISOString(), seasons: `${seasons[0]} to ${seasons.at(-1)}`, note: "Regular season and playoffs apart. A player's stat counts only when his period lines sum to NBA.com's full-game line. quarter = periods 1-4; half = periods 1+2 or 3+4; ot = each overtime period. players: each player's best regular-season quarter by stat (careers before 1996-97 are not complete).", coverage, recentSeasons: recent, lists, perSeason, franchise, teams, players, names };
fs.writeFileSync(OUT, JSON.stringify(out));
console.log("seasons", out.seasons, "players", Object.keys(players).length);
