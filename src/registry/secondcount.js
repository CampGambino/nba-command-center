// 0.370.146 (the user, 12/27/26: "what stats need to be confirmed?", then "sure" to the rule): a second count for a career
// round number that rests on ESPN's total alone. NBA.com's career count is its totals through last season
// (src/data/career-totals-nbacom-<season>.json, tools/career-totals-nbacom.mjs) plus its totals this season
// (history/nbacom/<season>/season-totals.json, the nightly pull). When the two counts are equal the milestone is confirmed
// like one the team's notes print; when they differ and NBA.com's file is today's, it stays held and says both numbers.
// Measured 12/27: 42 of 42 ESPN-only milestones were equal. Players are matched by name; a name two players share is
// left alone. Stats NBA.com's table lacks are left alone.
import fs from "node:fs";
import path from "node:path";
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
const etDay = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));

/** { asOf, day, count(name, stat) } or null when either file is missing or they are not consecutive seasons. */
export function loadNbaCareer(root) {
  try {
    const dir = path.join(root, "history", "nbacom"), season = fs.readdirSync(dir).filter((d) => /^\d{4}-\d{2}$/.test(d)).sort().pop(), y = Number(season.slice(0, 4));
    const last = `${y - 1}-${String(y % 100).padStart(2, "0")}`;
    return nbaCareer(JSON.parse(fs.readFileSync(path.join(root, "src", "data", `career-totals-nbacom-${last}.json`), "utf8")), JSON.parse(fs.readFileSync(path.join(dir, season, "season-totals.json"), "utf8")));
  } catch { return null; }
}
export function nbaCareer(prior, now) {
  if (!prior?.players || !now?.players) return null;
  const pi = Object.fromEntries(prior.cols.map((c, i) => [c, i])), ni = Object.fromEntries(now.cols.map((c, i) => [c, i])), before = new Map(prior.players.map((r) => [String(r[pi.id]), r]));
  const by = new Map(), twice = new Set();
  for (const r of now.players) { const k = norm(r[ni.name]); if (by.has(k)) twice.add(k); by.set(k, r); }
  // 0.370.147: a player with no game yet this season has no row in the nightly file; his count is his past seasons alone,
  // found by name among the players the nightly file does not have (a name two of them share is left alone)
  const seen = new Set(now.players.map((r) => String(r[ni.id]))), old = new Map(), oldTwice = new Set();
  for (const r of prior.players) { if (seen.has(String(r[pi.id]))) continue; const k = norm(r[pi.name]); if (old.has(k)) oldTwice.add(k); old.set(k, r); }
  return { asOf: now.asOf || null, day: now.asOf ? etDay(now.asOf) : null,
    count(name, stat) { const k = norm(name), r = by.get(k); if (twice.has(k) || !(stat in ni) || !(stat in pi) || stat === "id" || stat === "name") return null;
      if (!r) { const o = old.get(k); return o && !oldTwice.has(k) ? o[pi[stat]] : null; }
      const b = before.get(String(r[ni.id])); return (b ? b[pi[stat]] : 0) + r[ni[stat]]; } };
}
/** Marks ESPN-only milestones (src/registry/discover.js) in place and returns how many were confirmed, differ, or were left. */
export function secondCount(milestones, nba, today) {
  const out = { same: 0, differ: 0, left: 0 };
  for (const m of milestones || []) {
    if (m.origin !== "espn" || m.kind !== "round" || m.scope !== "career") continue;
    const n = nba ? nba.count(m.player, m.stat) : null;
    if (n == null) { out.left++; continue; }
    if (n === m.current) { m.status = "ok"; m.checks = []; m.second = "nba"; m.sources = [...(m.sources || []), { format: "nba", text: `NBA.com career ${m.stat}: ${n}` }]; out.same++; }
    else if (nba.day === today) { m.checks = [`sources disagree: ESPN says ${m.current}, NBA.com says ${n} (${n - m.current > 0 ? "+" : ""}${n - m.current})`]; m.differs = { espn: m.current, nba: n }; out.differ++; }
    else out.left++;   // NBA.com's file is an older day's: it may lack a game ESPN has, so it settles nothing
  }
  return out;
}
