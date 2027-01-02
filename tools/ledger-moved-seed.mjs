#!/usr/bin/env node
/**
 * One-time seed for 0.370.169: the day each claim's numbers last moved, for the claims the ledger saw before it kept that day.
 *
 *   node tools/ledger-moved-seed.mjs            (needs the repo's history: git fetch --shallow-since=<a date two weeks back> origin main)
 *
 * Reads history/ledger-seen.json as it stood at the last build of each Eastern day on origin/main, follows each claim's numbers
 * from day to day, and writes src/data/ledger-moved-seed.json: { hashKey(claim key): the first day it showed its present
 * numbers }, only for claims whose numbers moved after their first day. A claim whose numbers have not moved in the days read
 * is left out (the build then counts from its first day, as before). The build reads the seed only for a claim with no
 * `moved` of its own; a ledger key lasts 30 days, so the seed and this tool can go a month after the release.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashKey } from "../src/anticipate/ledger.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), FILE = "history/ledger-seen.json";
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, TZ: "America/New_York" } });
const seenDay = new Set(), commits = [];
for (const line of git("log", "origin/main", "--format=%H %cd", "--date=format-local:%Y-%m-%d", "--", FILE).trim().split("\n")) {
  const [h, d] = line.split(" ");
  if (h && d && !seenDay.has(d)) { seenDay.add(d); commits.push([d, h]); }   // newest first: the day's last build
}
commits.reverse();
if (commits.length < 4) { console.error(`only ${commits.length} days of history here: fetch more first`); process.exit(1); }
const sight = new Map();   // key -> [[day, numbers]] in day order; a first entry with no day is "as it stood before the first day read"
let newest = null;
for (const [, h] of commits) {
  newest = JSON.parse(git("show", `${h}:${FILE}`));
  for (const [k, v] of Object.entries(newest)) {
    let a = sight.get(k); if (!a) sight.set(k, (a = []));
    if (!a.length && v.prevNums != null && v.numsDay > v.first) a.push([null, v.prevNums]);
    if (!a.length || a[a.length - 1][0] !== v.numsDay) a.push([v.numsDay, v.nums]); else a[a.length - 1][1] = v.nums;
  }
}
const moved = {};
for (const [k, v] of Object.entries(newest)) {
  const a = sight.get(k) || [];
  let i = a.length - 1; while (i > 0 && a[i - 1][1] === a[i][1]) i--;
  if (i > 0 && a[i][0] && a[i][0] > v.first) moved[hashKey(k)] = a[i][0];
}
const out = { note: "One-time seed for the ledger's `moved` (0.370.169): hashKey(claim key) -> the first day the claim showed its present numbers, from history/ledger-seen.json on origin/main. Made by tools/ledger-moved-seed.mjs. Read only for a claim with no `moved` of its own; can go after 2027-02-01.",
  from: commits[0][0], through: commits[commits.length - 1][0], claims: Object.keys(newest).length, moved };
fs.writeFileSync(path.join(root, "src", "data", "ledger-moved-seed.json"), JSON.stringify(out));
console.log(`${commits.length} days (${out.from} to ${out.through}); ${out.claims} claims, ${Object.keys(moved).length} with numbers that moved after their first day`);
