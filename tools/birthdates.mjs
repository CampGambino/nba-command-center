#!/usr/bin/env node
// Every player's birthdate (0.192.0; the user, 11/29: "birthdays are fine to start", for age records: teenager, youngest
// and oldest, which the coverage cites constantly and the site couldn't check). From ESPN's athlete records
// (sports.core.api.espn.com), for every player in the box-score archive (1993-94 on) and this season's results.
//
//   NODE_USE_ENV_PROXY=1 node tools/birthdates.mjs [--dir /home/claude/work/full] [--out src/data/birthdates.json]
//
// 0.193.0: also each player's debut year (ESPN's debutYear, the calendar year his first season started), so a rookie is a
// rookie: Michael Jordan's 1994-95 return was the first season of his in the archive, not his first.
// Cached per player in /home/claude/work/dob; three requests at a time. Output: { source, built, n, dob: { espnId: "YYYY-MM-DD" } }.
// ESPN stamps a birthdate at 07:00 or 08:00 UTC (midnight US Pacific); the date part is the birthday.
import fs from "node:fs";
import path from "node:path";

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const DIR = arg("--dir", "/home/claude/work/full"), OUT = arg("--out", "src/data/birthdates.json"), CACHE = "/home/claude/work/dob";
// 0.370.160: `--current` adds only the players on a current roster (docs/data/teams) that the file lacks, and leaves every
// other entry as it is: one request each, no archive needed. Run it when a player has debuted since the file was built.
//   NODE_USE_ENV_PROXY=1 node tools/birthdates.mjs --current
if (process.argv.includes("--current")) {
  const file = JSON.parse(fs.readFileSync(OUT, "utf8")), names = {};
  for (const f of fs.readdirSync("docs/data/teams").filter((x) => x.endsWith(".json"))) Object.assign(names, JSON.parse(fs.readFileSync(path.join("docs/data/teams", f), "utf8")).names || {});
  const lack = Object.keys(names).filter((id) => /^\d+$/.test(id) && !file.dob[id]);
  let added = 0; const none = [];
  for (const id of lack) {
    let x = null;
    for (let a = 0; a < 3 && !x; a++) { try { const r = await fetch(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/athletes/${id}?lang=en&region=us`); if (r.status === 404) break; if (r.ok) x = await r.json(); } catch {} if (!x) await new Promise((res) => setTimeout(res, 1500)); }
    if (x?.dateOfBirth) { file.dob[id] = x.dateOfBirth.slice(0, 10); added++; } else none.push(names[id]);
    if (x?.debutYear && !file.debut[id]) file.debut[id] = x.debutYear;
  }
  if (added) fs.writeFileSync(OUT, JSON.stringify({ ...file, built: new Date().toISOString().slice(0, 10), n: Object.keys(file.dob).length, dob: Object.fromEntries(Object.entries(file.dob).sort()), debut: Object.fromEntries(Object.entries(file.debut).sort()) }));
  console.log(`${Object.keys(names).length} current players, ${lack.length} without a birthdate on file, ${added} added${none.length ? `; ESPN has none for ${none.join(", ")}` : ""}`);
  process.exit(0);
}
fs.mkdirSync(CACHE, { recursive: true });
const ids = new Set();
for (const f of fs.readdirSync(DIR).filter((x) => /^f-(nba-)?\d+\.json$/.test(x))) {
  try { const g = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")); for (const t of g.t || []) for (const p of t.p || []) if (p[0]) ids.add(String(p[0])); } catch {}
}
for (const f of fs.readdirSync("history/results").filter((x) => /^\d{4}/.test(x))) for (const g of JSON.parse(fs.readFileSync(path.join("history/results", f), "utf8")).games) for (const id of Object.keys(g.pl || {})) ids.add(id);
const list = [...ids].filter((id) => /^\d+$/.test(id));
console.log(`${list.length} players`);
const dob = {}, debut = {};
let done = 0, miss = 0;
async function one(id) {
  const cf = path.join(CACHE, `${id}.json`);
  let j = null;
  if (fs.existsSync(cf)) { j = JSON.parse(fs.readFileSync(cf, "utf8")); if (!j.missing && !("debut" in j)) j = null; }   // 0.193.0: debut years too
  if (!j) {
    for (let a = 0; a < 3 && !j; a++) {
      try {
        const r = await fetch(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/athletes/${id}?lang=en&region=us`);
        if (r.status === 404) { j = { missing: true }; break; }
        if (r.ok) { const x = await r.json(); j = { name: x.displayName || null, dob: x.dateOfBirth || null, debut: x.debutYear ?? null }; }
      } catch {}
      if (!j) await new Promise((res) => setTimeout(res, 1500));
    }
    if (j) fs.writeFileSync(cf, JSON.stringify(j));
  }
  if (j?.dob) dob[id] = j.dob.slice(0, 10); else miss++;
  if (j?.debut) debut[id] = j.debut;
  if (++done % 250 === 0) console.log(`${done}/${list.length} (${miss} without a date)`);
}
const queue = [...list];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) { await one(queue.shift()); await new Promise((r) => setTimeout(r, 120)); } }));
fs.writeFileSync(OUT, JSON.stringify({ source: "ESPN athlete records (sports.core.api.espn.com), dateOfBirth; tools/birthdates.mjs", built: new Date().toISOString().slice(0, 10), n: Object.keys(dob).length, dob: Object.fromEntries(Object.entries(dob).sort()), debut: Object.fromEntries(Object.entries(debut).sort()) }));
console.log(`wrote ${OUT}: ${Object.keys(dob).length} birthdates, ${miss} players without one`);
