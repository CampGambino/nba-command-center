// NBA.com's Advanced dashboards alone, into history/nbacom/<season>/advanced.json (0.370.30). The nightly pull
// (tools/fetch-rotations.mjs) does the same as its last step; this is the midday retry, and a way to run it by hand.
//   NODE_USE_ENV_PROXY=1 node tools/fetch-advanced.mjs [--if-stale]     --if-stale: do nothing when today's file is there
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SEASON } from "../src/season.js";
import { fetchAdvanced } from "../src/nba/advanced.js";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), out = path.join(root, "history", "nbacom", SEASON, "advanced.json");
const etDay = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
if (process.argv.includes("--if-stale")) { try { const j = JSON.parse(fs.readFileSync(out, "utf8")); if (etDay(j.asOf) === etDay(new Date().toISOString())) { console.log(`advanced: today's file is there (${j.asOf}); nothing to do`); process.exit(0); } } catch { /* no file: fetch */ } }
const src = fs.readFileSync(path.join(root, "tools", "fetch-rotations.mjs"), "utf8");
const HEAD = Function(`return (${src.match(/const HEAD = (\{[\s\S]*?\});/)[1]})`)(), Q = src.match(/const Q = `([^`]+)`/)[1].replace(/\$\{[^}]+\}/g, SEASON);
const get = async (url) => { try { const r = await fetch(url, { headers: HEAD, signal: AbortSignal.timeout(45000) }); if (r.ok) return await r.json(); console.log(`  HTTP ${r.status} ${url.split("?")[0].split("/").pop()}`); } catch (e) { console.log(`  ${e.message}`); } return null; };
const A = await fetchAdvanced(get, Q, SEASON);
if (!A) { console.log("advanced: NBA.com's dashboards could not be read; the last copy stands"); process.exit(1); }
fs.writeFileSync(out, JSON.stringify(A));
console.log(`advanced: ${A.teams.rows.length} teams, ${A.players.rows.length} players from NBA.com (${A.asOf})`);
