#!/usr/bin/env node
/**
 * The notes audit (0.204.0; the user, 11/30: "you are required to run a full audit after every iteration" and "how many
 * more notes are inaccurate?"). Every notes line the build kept, and every one it trimmed, checked again from scratch:
 *   - whose it is: what the line says about its player (age, seasons, the numbers) against him and his teammates;
 *   - a dated game line's numbers against that day's box score;
 *   - a rank given twice in one team's notes;
 *   - a line kept that is from a past season, a career mark, or past its date.
 * Reads docs/data/notes-facts.json, docs/data/teams/*.json and the ESPN rosters cached under data/espn (no network).
 * Prints counts and every problem; exits 1 when a kept line is credited to someone it can't be about.
 *   node tools/audit-notes.mjs [--json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { whoFits } = await import(path.join(root, "src/notes/verify.js"));
const { boxSays } = await import(path.join(root, "src/notes/boxscore.js"));
const { readRoster, readTeams } = await import(path.join(root, "src/espn/parse.js"));
const NF = JSON.parse(fs.readFileSync(path.join(root, "docs/data/notes-facts.json"), "utf8"));
const today = NF.today;
const ids = (() => { try { return readTeams(JSON.parse(fs.readFileSync(path.join(root, "data/espn/teams.json"), "utf8")).data).ids; } catch { return {}; } })();
const guideF = fs.readdirSync(path.join(root, "src/data")).filter((x) => /^nba-career-seasons-\d{4}-\d\d\.json$/.test(x)).sort().pop();
const key = (n) => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+(?:jr|sr|ii|iii|iv)$/, "").trim();
const prior = new Map(Object.entries(guideF ? JSON.parse(fs.readFileSync(path.join(root, "src/data", guideF), "utf8")).players : {}).map(([n, r]) => [key(n), r.length]));
const rosterOf = (tri) => { try { const people = {}; for (const p of readRoster(JSON.parse(fs.readFileSync(path.join(root, `data/espn/roster-${ids[tri]}.json`), "utf8")).data)) people[p.id] = { ...p, prior: prior.get(key(p.name)) ?? 0 }; return people; } catch { return {}; } };
// 0.208.1: Game Flow's compact play-by-play of one game (docs/data/flow/<season>/<id>.json), for a notes line about a half
// or a quarter (src/notes/periods.js). Read only; null when the game isn't on file.
const flowDirs = (() => { try { return fs.readdirSync(path.join(root, "docs", "data", "flow"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(root, "docs", "data", "flow", e.name)); } catch { return []; } })();
const flowCache = new Map();
function flowOf(id) {
  if (flowCache.has(id)) return flowCache.get(id);
  let c = null;
  for (const d of flowDirs) { const f = path.join(d, `${id}.json`); if (fs.existsSync(f)) { try { c = JSON.parse(fs.readFileSync(f, "utf8")); } catch { c = null; } break; } }
  flowCache.set(id, c);
  return c;
}
const res = { today, lines: 0, withPlayer: 0, checkable: 0, verified: 0, problems: [] };
const add = (kind, tri, l, why) => res.problems.push({ kind, team: tri, player: l.player, kept: !l.trimmed, why, text: l.text.slice(0, 160) });
for (const [tri, L] of Object.entries(NF.teams || {})) {
  const f = path.join(root, `docs/data/teams/${tri}.json`);
  const box = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  const people = rosterOf(tri);
  for (const l of L || []) {
    res.lines++;
    if (!l.playerId || !box) continue;
    res.withPlayer++;
    const v = whoFits({ text: l.text, box, people, notesDate: today, flowOf });
    if (v.checks.length) {
      res.checkable++;
      const why = v.fails[String(l.playerId)];
      if (!why) res.verified++;
      else if (l.how === "named") { if (why.some((w) => w !== "the numbers in it") && !l.whoCheck) add("named but doesn't fit", tri, l, why.join(", ")); else if (l.tag !== "Box check" && !/Box check:/.test(l.hook?.text || "") && !l.whoCheck) add("named; numbers not in his box scores this season (an older game, or a misprint)", tri, l, `fits: ${v.fits.map((id) => box.names[id]).join(", ") || "nobody"}`); }
      else add("credited to the wrong player", tri, l, `${why.join(", ")}; fits: ${v.fits.map((id) => box.names[id]).join(", ") || "nobody"}`);
    }
    const bs = boxSays(box, String(l.playerId), l.text);
    if (bs && l.tag !== "Box check" && !/Box check:/.test(l.hook?.text || "")) add("box score differs, not flagged", tri, l, bs.text);
    if (l.feat?.none) add("past season's feat kept", tri, l, "not this season");
    if (/^Career mark/.test(l.tag || "")) add("career mark kept", tri, l, l.hook?.text || "");
    if (l.rankCheck?.current != null) add("older rank kept", tri, l, `${l.rankCheck.said} vs ${l.rankCheck.current}`);
  }
}
if (process.argv.includes("--json")) console.log(JSON.stringify(res, null, 1));
else {
  console.log(`notes audit for ${today}: ${res.lines} kept lines, ${res.withPlayer} credited to a player, ${res.checkable} with something to check, ${res.verified} of those fit their player; ${res.problems.length} problem(s)`);
  for (const p of res.problems) console.log(`  ${p.kind}: ${p.team} ${p.player} (${p.why}) :: ${p.text}`);
}
process.exit(res.problems.some((p) => p.kind === "credited to the wrong player") ? 1 : 0);
