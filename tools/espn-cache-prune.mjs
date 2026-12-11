#!/usr/bin/env node
/**
 * Which of a build's ESPN downloads may be kept for the next build on GitHub (0.260.0; .github/workflows/daily.yml).
 *
 *   node tools/espn-cache-prune.mjs [dir=data/espn] [--today YYYY-MM-DD]
 *
 * Kept: a finished game's box score (box-<id>.json) played more than KEEP_AFTER_DAYS days ago, and last season's game
 * logs (log2-<athlete>-<season>.json). Those never change. Everything else is deleted before the copy is saved, so every
 * build still downloads it fresh: career totals, rosters, schedules, the scoreboard, injuries, and every game of the last
 * few days. That last part matters: ESPN corrects box scores after a final (11/27/26: a line of zeros for a player who was
 * out, a three on the wrong player, both put right within the hour), and the results store re-reads a game for
 * RECHECK_DAYS = 7 days (src/situations/results.js; 3 until 0.319.0). A saved copy of a recent game would hide those corrections.
 */
import fs from "node:fs";
import path from "node:path";

export const KEEP_AFTER_DAYS = 8;   // 0.319.0: 4 while the store re-read a game for 3 days; it stays a day past RECHECK_DAYS

export function pruneEspnCache(dir, today) {
  const out = { kept: 0, removed: 0 };
  if (!fs.existsSync(dir)) return out;
  const cut = Date.parse(`${today}T12:00:00Z`) - KEEP_AFTER_DAYS * 864e5;
  for (const f of fs.readdirSync(dir)) {
    let keep = false;
    if (/^log2-\d+-\d{4}\.json$/.test(f)) keep = true;
    else if (/^box-\d+\.json$/.test(f)) {
      try {
        const c = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).data?.header?.competitions?.[0];
        keep = c?.status?.type?.completed === true && Date.parse(c.date) < cut;
      } catch { keep = false; }
    }
    if (keep) out.kept++; else { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); out.removed++; }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const a = process.argv.slice(2), i = a.indexOf("--today");
  const today = i >= 0 ? a[i + 1] : new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const dir = a.find((x, k) => !x.startsWith("--") && a[k - 1] !== "--today") || "data/espn";
  const r = pruneEspnCache(dir, today);
  console.log(`ESPN downloads kept for the next build: ${r.kept} (finished games over ${KEEP_AFTER_DAYS} days old, last season's logs); ${r.removed} left to be read fresh`);
}
