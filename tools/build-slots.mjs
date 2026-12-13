#!/usr/bin/env node
/**
 * The site's builds, started on time without GitHub's schedule (0.324.0).
 *
 * The user, 12/13: "yes", to "Do you want the fix where builds start each other, so the schedule is only a backup?",
 * after two days on which GitHub started none of daily.yml's scheduled runs from about 8 AM to 3 PM Eastern (12/12:
 * nothing between 8:21 AM and 3:45 PM; 12/13: nothing between 5:14 AM and 12:45 PM) while Kalshi's chain, where each
 * run starts the next, never missed.
 *
 * The clock is that chain: a Kalshi run starts about every 30 minutes, day and night. Each one calls
 *   node tools/build-slots.mjs start
 * which reads daily.yml's own cron lines (the one list of build times), finds the build and the scoring run that are
 * due (the time has come in the last 3 hours, or comes in the next 20 minutes), and for each one that no daily.yml
 * run has covered yet, waits for its time and starts it (workflow_dispatch, the run's own token).
 *
 * GitHub's schedule stays as the backup. A scheduled daily.yml run first calls
 *   node tools/build-slots.mjs gate "<its cron line>"
 * and does nothing when the chain already ran its build (so a slot is not built twice). Any doubt, it builds.
 *
 * A run "covers" a time when it is the same job (daily.yml's run-name begins "build" or "score"), was created no more
 * than 2 minutes before the time, and has not failed.
 *
 * Off switch: repository variable BUILD_CHAIN = "off" (the Kalshi step is skipped; the schedule alone, as before).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const AHEAD_MS = 20 * 60e3, BACK_MS = 3 * 3600e3, EARLY_MS = 2 * 60e3;
/** The crons that run the scoring job (daily.yml's "Pick the job" step; a test holds the two equal). */
export const SCORE_CRONS = ["30 8 * * *", "0 12 * * *"];

/** daily.yml's text -> [{ cron, h, m, job }] (UTC) */
export function slots(yml) {
  return [...String(yml).matchAll(/^\s*- cron: "((\d+) (\d+) \* \* \*)"/gm)].map((x) => ({ cron: x[1], m: +x[2], h: +x[3], job: SCORE_CRONS.includes(x[1]) ? "score" : "build" }));
}

/** The latest time a slot falls at or before `until` (ms, UTC). */
export function lastAt(slot, until) {
  const d = new Date(until), t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), slot.h, slot.m);
  return t <= until ? t : t - 864e5;
}

/** The latest build slot and the latest scoring slot whose time is between now - 3 h and now + 20 min. -> [{ job, cron, at }] */
export function due(list, now, { ahead = AHEAD_MS, back = BACK_MS } = {}) {
  const out = {};
  for (const s of list) { const at = lastAt(s, now + ahead); if (at >= now - back && (!out[s.job] || at > out[s.job].at)) out[s.job] = { job: s.job, cron: s.cron, at }; }
  return Object.values(out).sort((a, b) => a.at - b.at);
}

/** runs: [{ createdAt, displayTitle, status, conclusion, databaseId }] -> the run that covers the slot, or null. */
export function coveredBy(runs, slot, { not = null } = {}) {
  return (runs || []).find((r) => String(r.databaseId) !== String(not) && String(r.displayTitle || "").startsWith(slot.job)
    && Date.parse(r.createdAt) >= slot.at - EARLY_MS && (r.status !== "completed" || r.conclusion === "success")) || null;
}

const hm = (t) => new Date(t).toISOString().slice(5, 16).replace("T", " ") + " UTC";
function runsNow() {
  return JSON.parse(execFileSync("gh", ["run", "list", "-w", "daily.yml", "-L", "30", "--json", "createdAt,displayTitle,status,conclusion,databaseId,event"], { encoding: "utf8" }));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const list = slots(fs.readFileSync(path.join(root, ".github", "workflows", "daily.yml"), "utf8"));
  const [mode, arg] = process.argv.slice(2), dry = process.argv.includes("--dry");   // --dry: say what `start` would do, start nothing, wait for nothing
  if (mode === "gate") {
    // A scheduled run: is its build already done? Any doubt -> build.
    let skip = "no", why = "";
    try {
      const s = list.find((x) => x.cron === arg);
      if (!s) why = `no slot for "${arg}"`;
      else {
        const slot = { ...s, at: lastAt(s, Date.now() + 60e3) }, by = coveredBy(runsNow(), slot, { not: process.env.GITHUB_RUN_ID });
        if (by) { skip = "yes"; why = `the ${slot.job} of ${hm(slot.at)} was already run (${by.event}, run ${by.databaseId}, created ${by.createdAt})`; }
        else why = `no run has covered the ${slot.job} of ${hm(slot.at)}`;
      }
    } catch (e) { why = `could not check (${String(e.message).split("\n")[0]}): building`; }
    console.log(`${skip === "yes" ? "skip" : "build"}: ${why}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `skip=${skip}\n`);
    return;
  }
  if (mode === "start") {
    const todo = due(list, Date.now());
    if (!todo.length) { console.log("no build is due"); return; }
    for (const slot of todo) {
      try {
        if (coveredBy(runsNow(), slot)) { console.log(`${slot.job} of ${hm(slot.at)}: already run`); continue; }
        const wait = slot.at - Date.now();
        if (dry) { console.log(`${slot.job} of ${hm(slot.at)}: would start it${wait > 0 ? ` in ${Math.round(wait / 60e3)} minutes` : " now"}`); continue; }
        if (wait > 0) { console.log(`${slot.job} of ${hm(slot.at)}: waiting ${Math.round(wait / 60e3)} minutes`); await sleep(wait); if (coveredBy(runsNow(), slot)) { console.log("  started meanwhile by another run"); continue; } }
        let ok = false;
        for (let i = 1; i <= 4 && !ok; i++) {
          try { execFileSync("gh", ["workflow", "run", "daily.yml", "--ref", "main", "-f", `job=${slot.job}`, "-f", "by=chain"], { stdio: "inherit" }); ok = true; }
          catch { console.log(`  the start failed (try ${i})`); await sleep(i * 15e3); }
        }
        console.log(ok ? `${slot.job} of ${hm(slot.at)}: started` : `${slot.job} of ${hm(slot.at)}: could not start it; the schedule or the next read will`);
      } catch (e) { console.log(`${slot.job} of ${hm(slot.at)}: ${String(e.message).split("\n")[0]}`); }
    }
    return;
  }
  console.log("usage: node tools/build-slots.mjs start | gate \"<cron>\"");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
