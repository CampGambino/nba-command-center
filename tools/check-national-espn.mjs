#!/usr/bin/env node
/**
 * Every game day of the season on ESPN's scoreboard against the site's national-TV list (0.323.0; the user, 12/13:
 * "any way to reconfirm all the national tv games from all season to make sure they are all correctly measured?").
 *
 *   NODE_USE_ENV_PROXY=1 node tools/check-national-espn.mjs [docs/data/national.json] [--from 2026-10-20] [--to <through>]
 *
 * Reads one scoreboard a day (about 55 requests in mid-December). For each regular-season game it compares ESPN's
 * national broadcasts (ABC, ESPN, NBC, Peacock / NBCSN, Prime Video; NBA TV is not national here) with the game's
 * place in national.json's `aired`. Prints:
 *   - national on one side only (a game counted wrong: this is the one that matters);
 *   - the same game on different networks, after ESPN's lead channel is given the networks that go with it in the guide;
 *   - each team's national W-L against a count of its aired games.
 * Exits 1 when a game is national on one side only or a team's count is off.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { espnNational, nationalKey, companions } = await import(path.join(root, "src/situations/national.js"));
const { createEspn } = await import(path.join(root, "src/espn/client.js"));
const args = process.argv.slice(2), opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const file = args.find((a, i) => !a.startsWith("--") && !(args[i - 1] || "").startsWith("--")) || path.join(root, "docs/data/national.json");
const nat = JSON.parse(fs.readFileSync(file, "utf8"));
const guideFile = fs.readdirSync(path.join(root, "src/data")).filter((f) => /^national-tv-\d{4}-\d\d\.json$/.test(f)).sort().pop();
const guide = JSON.parse(fs.readFileSync(path.join(root, "src/data", guideFile), "utf8")), comp = companions(guide);
const from = opt("--from") || guide.games.map((g) => g.d).sort()[0], to = opt("--to") || nat.through;
const espn = createEspn({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "natcheck-")) });
const ours = new Map(nat.aired.map((g) => [nationalKey(g.d, g.away, g.home), g.networks]));
const full = (nets) => [...new Set(nets.flatMap((n) => [n, ...(comp[n] || [])]))].sort();
let days = 0, games = 0, espnNat = 0; const oneSide = [], nets = [], unread = [], left = [];
for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 864e5) {
  const d = new Date(t).toISOString().slice(0, 10), r = await espn.scoreboard(d);
  if (!r.ok) { unread.push(d); continue; }
  const list = r.data.games.filter((g) => g.date === d && g.awayTri && g.homeTri);
  if (list.length) days++;
  for (const g of list) {
    const k = nationalKey(d, g.awayTri, g.homeTri), e = full(espnNational(g.tv || [])), o = (ours.get(k) || []).slice().sort();
    if (g.seasonType != null && g.seasonType !== 2) { left.push(`${d} ${g.awayTri} @ ${g.homeTri} (${g.seasonType}; ESPN: ${(g.tv || []).join(", ") || "none"})`); continue; }
    games++; if (e.length) espnNat++;
    if (!e.length !== !o.length) oneSide.push(`${d} ${g.awayTri} @ ${g.homeTri}: ESPN ${(g.tv || []).join(", ") || "no national network"}; the site ${o.join(", ") || "not national"}`);
    else if (e.join() !== o.join()) nets.push(`${d} ${g.awayTri} @ ${g.homeTri}: ESPN ${e.join(", ")} (as listed: ${(g.tv || []).join(", ")}); the site ${o.join(", ")}`);
    ours.delete(k);
  }
}
for (const [k, v] of ours) if (k.slice(0, 10) >= from && k.slice(0, 10) <= to) oneSide.push(`${k.replace(/\|/g, " ")}: on the site as ${v.join(", ")}; no such game on ESPN's scoreboard that day`);
const cnt = {}; for (const g of nat.aired) for (const t of [g.away, g.home]) cnt[t] = (cnt[t] || 0) + 1;
const teams = Object.entries(nat.teams || {}).filter(([t, v]) => v.nat.w + v.nat.l !== (cnt[t] || 0)).map(([t, v]) => `${t}: ${v.nat.w}-${v.nat.l} in national games, ${cnt[t] || 0} aired games`);
console.log(`${from} to ${to}: ${days} game days, ${games} regular-season games; national on ESPN ${espnNat}, on the site ${nat.aired.filter((g) => g.d >= from && g.d <= to).length}`);
console.log(`national on one side only: ${oneSide.length}`); for (const x of oneSide) console.log("  " + x);
console.log(`same game, different networks: ${nets.length}`); for (const x of nets) console.log("  " + x);
console.log(`teams whose national record is not their aired games: ${teams.length}`); for (const x of teams) console.log("  " + x);
if (left.length) console.log(`left out (not regular-season games): ${left.join("; ")}`);
if (unread.length) console.log(`days ESPN did not answer: ${unread.join(", ")}`);
process.exit(oneSide.length || teams.length || unread.length ? 1 : 0);
