#!/usr/bin/env node
/**
 * One command to publish a change (0.260.0; the user, 12/6: "proceed with all" of the 12/6 workflow review).
 *
 *   node tools/ship.mjs            checks, then pushes to dev and watches the gate publish it
 *   node tools/ship.mjs --dry      the checks only; nothing is pushed
 *   node tools/ship.mjs --pages    also opens every page (tools/check-pages.py, tools/audit-site.py): for a page change
 *   node tools/ship.mjs --data     the commits are meant to change docs/data or history (their messages must say [data])
 *
 * Why: the publish steps lived in three project docs and were remembered, not run. On 12/5 a long session's context was
 * summarized and the first rule ("code goes to dev, never straight to main", 11/21) fell out of it: 0.250.0-0.259.0 went
 * straight to main. This is that checklist as a program. Commit first (named files, the version at the front of the
 * message), then run it. It stops at the first thing that is wrong and says what to do.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const flags = new Set(process.argv.slice(2));
const REPO = "CampGambino/nba-command-center";
const sh = (cmd, args, opt = {}) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 64 << 20, ...opt });
const git = (...a) => { const r = sh("git", a); return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }; };
const stop = (why, fix) => { console.error(`\nSTOP: ${why}${fix ? `\n  do: ${fix}` : ""}`); process.exit(1); };
const step = (s) => console.log(`- ${s}`);
const sleep = (s) => spawnSync("sleep", [String(s)]);

// 1. A clean tree: a local build leaves rebuilt data behind, and a commit must not ride on it.
const dirty = git("status", "--porcelain").out;
if (dirty) stop(`uncommitted changes:\n${dirty.split("\n").slice(0, 8).join("\n")}`, "commit them by name, or: git checkout -- docs/data history docs/lib docs/ref && git clean -fdq docs/data history");

// 2. On top of the latest main; dev must not be holding someone else's unpublished commit (a scheduled task's data).
// (explicit refs: a clone made for one branch has no origin/dev of its own, and a failed look must not read as "nothing held")
const fetchBoth = () => git("fetch", "-q", "origin", "+refs/heads/main:refs/remotes/origin/main", "+refs/heads/dev:refs/remotes/origin/dev");
if (!fetchBoth().ok) stop("can't fetch origin's main and dev");
for (let i = 0; ; i++) {
  const look = git("log", "--oneline", "origin/main..origin/dev");
  if (!look.ok) stop(`can't compare dev with main: ${look.err.split("\n")[0]}`);
  const held = look.out;
  if (!held) break;
  if (i >= 10) stop(`dev still holds commits that are not on main:\n${held}`, `look at "test and publish" (gh run list -R ${REPO} -w promote.yml -L 3); don't force over it`);
  step(`dev holds ${held.split("\n").length} unpublished commit(s); waiting for the gate (${i + 1}/10)`);
  sleep(60); fetchBoth();
}
if (!git("rebase", "-q", "origin/main").ok) { git("rebase", "--abort"); stop("the commits don't apply on top of main", "git rebase origin/main, settle the conflict, run this again"); }
const commits = git("log", "--format=%h %s", "origin/main..HEAD").out;
if (!commits) stop("nothing to publish: no commit ahead of origin/main");
step(`to publish:\n    ${commits.split("\n").join("\n    ")}`);

// 3. What the commits change.
const files = git("diff", "--name-only", "origin/main..HEAD").out.split("\n").filter(Boolean);
const bodies = git("log", "--format=%B", "origin/main..HEAD").out;
const data = files.filter((f) => /^(docs\/data\/|history\/)/.test(f));
if (data.length && !(flags.has("--data") && /\[data\]/.test(bodies))) stop(`the commits change the bot's data: ${data.slice(0, 5).join(", ")}`, "take those files out of the commit; if they are meant, say [data] in the message and pass --data");
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const code = files.some((f) => /^(src|scripts|docs\/[^/]+\.html|docs\/bridge|docs\/site|docs\/gameflow|cloudflare|tools|\.github)\b/.test(f));
if (code && !flags.has("--data")) {
  if (!new RegExp(`^[0-9a-f]+ ${version.replace(/\./g, "\\.")}\\b`, "m").test(commits)) stop(`no commit message starts with the version in package.json (${version})`, "bump package.json and start the message with the version");
  if (!new RegExp(`^## ${version.replace(/\./g, "\\.")}\\b`, "m").test(fs.readFileSync(path.join(root, "CHANGES.md"), "utf8").slice(0, 20000))) stop(`CHANGES.md has no entry for ${version}`, "add one at the top: what, why (the user's words), the test, what is unproven. Five lines.");
}
if (!/Co-Authored-By: /.test(bodies)) stop("the commit message has no attribution lines", "git commit --amend, ending with the session's Co-Authored-By and Claude-Session lines");
// the bridge: the version NBA Live compares must be the one in the file it loads
const bridge = Number(/var VERSION = (\d+);/.exec(fs.readFileSync(path.join(root, "docs", "bridge", "cc-bridge.js"), "utf8"))?.[1]);
const pub = JSON.parse(fs.readFileSync(path.join(root, "docs", "bridge", "version.json"), "utf8")).version;
if (bridge !== pub) stop(`the bridge is v${bridge} but docs/bridge/version.json says ${pub}`, "make them equal");
if (files.includes("docs/bridge/cc-bridge.js")) step(`the bridge changes (v${bridge}): only on the user's go`);
// a docs/lib file is a copy of one in src (the tests compare the ones they know; this compares every pair that exists)
for (const f of files.filter((x) => x.startsWith("src/"))) {
  const twin = path.join(root, "docs", "lib", f.slice(4));
  if (fs.existsSync(twin) && fs.readFileSync(twin, "utf8") !== fs.readFileSync(path.join(root, f), "utf8")) stop(`docs/lib/${f.slice(4)} is not a copy of ${f}`, `cp ${f} docs/lib/${f.slice(4)} and commit it`);
}

// 4. The checks.
const check = (label, cmd, args, opt = {}) => {
  step(label);
  const r = sh(cmd, args, opt);
  const tail = `${r.stdout || ""}${r.stderr || ""}`.trim().split("\n").slice(-6).join("\n    ");
  if (r.status !== 0) stop(`${label} failed:\n    ${tail}`);
  return tail;
};
check("bridge rules bundled", process.execPath, ["tools/bundle-bridge-rules.mjs", "--check"]);
if (fs.existsSync(path.join(root, "tests", "articles-only.js"))) check("articles watcher checks", process.execPath, ["tests/articles-only.js"]);
if (!fs.existsSync(path.join(root, "samples", "2026-11-09"))) console.log("    note: the notes PDFs (samples/) are not on this machine, so the checks that read them are skipped here AND on GitHub");
const t = check("the full suite", process.execPath, ["tests/run.js"], { timeout: 15 * 60e3 });
console.log(`    ${t.split("\n").filter((l) => /passed/.test(l)).join(" ")}`);
// lint runs from a folder of its own (tools/lint/README.md): /tmp/lint, set up once per machine
const eslint = "/tmp/lint/node_modules/.bin/eslint";
if (fs.existsSync(eslint)) {
  for (const f of ["eslint.config.mjs", "eslint.html.mjs"]) fs.copyFileSync(path.join(root, "tools", "lint", f), path.join("/tmp/lint", f));
  // 0.370.117 (the code audit of 12/24, `claude/code-audit-2026-12-24.md`; the user: "proceed"): every code file is linted,
  // not half of them (the bridge, the site's scripts, Game Flow, the tools and the tests were never read), and warnings
  // are no longer switched off: a run may have at most the number of warnings tools/lint/baseline.json holds, so a name
  // that is never used cannot be added unseen. Clear some and lower the number there; never raise it to get through.
  const base = JSON.parse(fs.readFileSync(path.join(root, "tools", "lint", "baseline.json"), "utf8"));
  const said = (out, max) => `${(out.split("\n").find((l) => /\d+ problems? \(/.test(l)) || "no warnings").replace(/^\W+/, "").trim()} (at most ${max} warnings)`;
  console.log(`    ${said(check("lint: build code, site scripts, the bridge, tools, tests", eslint, ["-c", "/tmp/lint/eslint.config.mjs", "--no-config-lookup", "--max-warnings", String(base.code), "src", "scripts", "cloudflare", "docs/lib", "docs/site", "docs/gameflow.js", "docs/gameflow", "docs/bridge", "tools", "tests"], { timeout: 8 * 60e3 }), base.code)}`);
  console.log(`    ${said(check("lint: pages", eslint, ["-c", "/tmp/lint/eslint.html.mjs", "--no-config-lookup", "--max-warnings", String(base.pages), ...fs.readdirSync(path.join(root, "docs")).filter((f) => f.endsWith(".html")).map((f) => `docs/${f}`)], { timeout: 5 * 60e3 }), base.pages)}`);
} else console.log("    note: lint is not set up on this machine (tools/lint/README.md: three lines, once)");
if (flags.has("--pages")) {
  console.log(`    ${check("every page opens (check-pages)", "python3", ["tools/check-pages.py"], { timeout: 10 * 60e3 }).split("\n").slice(-2).join(" | ")}`);
  console.log(`    ${check("site audit", "python3", ["tools/audit-site.py", "docs"], { timeout: 10 * 60e3 }).split("\n").slice(-1)[0]}   (14 known findings, all outside sources)`);
} else if (files.some((f) => /^docs\/([^/]+\.html|site\/|gameflow\/)/.test(f))) console.log("    note: a page changed; run with --pages once per batch, and look at the page as a first-time reader");
if (git("status", "--porcelain").out) stop("the checks left files behind", "git status; restore them and run this again");

if (flags.has("--dry")) { console.log("\nall checks pass; --dry, nothing pushed"); process.exit(0); }

// 5. Publish through the gate.
const head = git("rev-parse", "HEAD").out;
const p = git("-c", "push.negotiate=true", "push", "-q", "origin", "HEAD:dev");
if (!p.ok) stop(`push to dev refused:\n    ${p.err.split("\n").slice(-3).join("\n    ")}`, "never force; fetch and run this again");
step(`pushed ${head.slice(0, 8)} to dev; waiting for "test and publish"`);
let done = false;
for (let i = 0; i < 40 && !done; i++) {
  sleep(20);
  git("fetch", "-q", "origin", "main");
  // published = main now has a commit with this commit's message (the gate rebases, so the id changes)
  const subject = git("log", "-1", "--format=%s", head).out;
  if (git("log", "origin/main", "-30", "--format=%s").out.split("\n").includes(subject)) { done = true; break; }
  const r = sh("gh", ["run", "list", "-R", REPO, "-w", "promote.yml", "-L", "1", "--json", "status,conclusion,createdAt", "-q", ".[0] | \"\\(.status) \\(.conclusion) \\(.createdAt)\""]);
  const [status, conclusion, at] = (r.stdout || "").trim().split(" ");
  if (status === "completed" && conclusion !== "success" && Date.parse(at) > Date.now() - 30 * 60e3) stop(`"test and publish" finished ${conclusion}; nothing was published`, `gh run view -R ${REPO} --log-failed (latest promote.yml run); fix, commit, run this again (dev may need: git push --force-with-lease origin origin/main:dev, on the user's go)`);
}
if (!done) stop("the gate hasn't published after 13 minutes", `gh run list -R ${REPO} -w promote.yml -L 3`);
git("checkout", "-q", "-B", "dev", "origin/main");
console.log(`\npublished: ${version} is on main (${git("rev-parse", "--short", "origin/main").out}). Next:
  - the build of this commit: gh run list -R ${REPO} -w daily.yml -L 2
  - the reply: a link to every page or table that changed (https://campgambino.github.io/nba-command-center/…)
  - anything unproven goes on the open list in the project's START HERE doc`);
