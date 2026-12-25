/**
 * NBA.com's Advanced dashboards for NBA Live's file (0.370.30; the user's call through NBA Live's notes of 12/19: "yes to
 * NBA.com's own numbers", "Compute PER from box totals and say so in the file. Do the same for STL% and BLK%", "per 100
 * for every percentage", "Ranks: NBA.com's own for the team stats; rank the computed ones among the 30 yourself").
 * Three requests a run (teams Advanced, players Advanced, players Base totals for the computed stats), kept whole in
 * history/nbacom/<season>/advanced.json so the three are from the same moment.
 */
import { etDay } from "../et.js";
export const ADV_TEAM = ["TEAM_ID", "TEAM_NAME", "GP", "MIN", "OFF_RATING", "DEF_RATING", "NET_RATING", "AST_PCT", "AST_TO", "OREB_PCT", "DREB_PCT", "REB_PCT", "TM_TOV_PCT", "EFG_PCT", "TS_PCT", "PACE", "POSS",
  "OFF_RATING_RANK", "DEF_RATING_RANK", "NET_RATING_RANK", "AST_PCT_RANK", "AST_TO_RANK", "OREB_PCT_RANK", "REB_PCT_RANK", "TM_TOV_PCT_RANK", "EFG_PCT_RANK", "TS_PCT_RANK", "PACE_RANK"];
export const ADV_PLAYER = ["PLAYER_ID", "PLAYER_NAME", "TEAM_ID", "TEAM_ABBREVIATION", "GP", "MIN", "OFF_RATING", "DEF_RATING", "NET_RATING", "AST_PCT", "AST_TO", "OREB_PCT", "DREB_PCT", "REB_PCT", "TM_TOV_PCT", "EFG_PCT", "TS_PCT", "USG_PCT"];
export const ADV_BASE = ["PLAYER_ID", "GP", "PTS", "REB", "OREB", "DREB", "AST", "STL", "BLK", "TOV", "FGM", "FGA", "FG3M", "FG3A", "FTM", "FTA", "PF"];
const setOf = (j, name) => { const s = (j?.resultSets || []).find((x) => x.name === name) || (j?.resultSets || [])[0]; return s && Array.isArray(s.headers) && Array.isArray(s.rowSet) ? s : null; };
const pick = (s, cols) => (s && cols.every((c) => s.headers.includes(c)) ? s.rowSet.map((r) => cols.map((c) => r[s.headers.indexOf(c)])) : null);

/** get(url) → parsed JSON or null; baseQuery: the Base, Totals query string the nightly pull already sends. */
export async function fetchAdvanced(get, baseQuery, season) {
  const adv = baseQuery.replace("MeasureType=Base", "MeasureType=Advanced").replace("PerMode=Totals", "PerMode=PerGame");
  const T = pick(setOf(await get(`https://stats.nba.com/stats/leaguedashteamstats?${adv}`), "LeagueDashTeamStats"), ADV_TEAM);
  const P = pick(setOf(await get(`https://stats.nba.com/stats/leaguedashplayerstats?${adv}`), "LeagueDashPlayerStats"), ADV_PLAYER);
  const B = pick(setOf(await get(`https://stats.nba.com/stats/leaguedashplayerstats?${baseQuery}`), "LeagueDashPlayerStats"), ADV_BASE);
  if (!T || T.length !== 30 || !P || P.length < 100 || !B || B.length < 100) return null;
  return { asOf: new Date().toISOString(), season, teams: { cols: ADV_TEAM, rows: T }, players: { cols: ADV_PLAYER, rows: P }, base: { cols: ADV_BASE, rows: B } };
}

const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null), r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const BOX = ["fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf"];

/**
 * The `advanced` block. adv: advanced.json; rows: the store's games ({ d, h, a, hs, as, hb, ab, pl }); names: ESPN id → name.
 * Every percentage is per 100. NBA.com's: ratings, pace, TS%, eFG%, REB%, OREB%, AST%, TOV%, AST/TO, usage, and the
 * team ranks. Ours, listed in `computed`: a team's 3PA rate and FT rate (FG3A/FGA and FTA/FGA × 100, from the store's team
 * box scores, ranked among the 30); a player's STL% and BLK% (Basketball Reference's forms, with NBA.com's team minutes
 * and possessions and the store's opponent shots) and PER (Hollinger's, league average 15 by minutes; a traded player
 * is measured against his team now).
 */
export function advancedBlock({ adv, rows, names = {} }) {
  if (!adv?.teams?.rows || !adv.players?.rows || !adv.base?.rows) return null;
  const ix = (cols) => Object.fromEntries(cols.map((c, i) => [c, i])), TI = ix(adv.teams.cols), PI = ix(adv.players.cols), BI = ix(adv.base.cols);
  const triOf = new Map(adv.players.rows.map((r) => [r[PI.TEAM_ID], r[PI.TEAM_ABBREVIATION]]));
  const asDay = etDay(adv.asOf);   // 0.370.118: New York's own day (it was five hours behind UTC: an hour off in daylight time)
  const gp = new Map(adv.teams.rows.map((r) => [triOf.get(r[TI.TEAM_ID]), r[TI.GP]]));
  const days = [...new Set((rows || []).map((g) => g.d))].filter((d) => d < asDay).sort().reverse();
  const count = (d) => { const c = {}; for (const g of rows) if (g.d <= d) { c[g.h] = (c[g.h] || 0) + 1; c[g.a] = (c[g.a] || 0) + 1; } return c; };
  const through = days.slice(0, 4).find((d) => { const c = count(d); return [...gp].every(([t, n]) => (c[t] || 0) === n); }) || null;
  const used = (rows || []).filter((g) => g.hb && g.ab && (!through || g.d <= through));
  const zero = () => Object.fromEntries([...BOX, "pts"].map((k) => [k, 0])), own = {}, opp = {}, lg = zero();
  for (const g of used) for (const [t, b, pts, o, ob] of [[g.h, g.hb, g.hs, g.a, g.ab], [g.a, g.ab, g.as, g.h, g.hb]]) {
    const T = (own[t] ??= zero()), O = (opp[t] ??= zero());
    BOX.forEach((k, i) => { T[k] += b[i] || 0; O[k] += ob[i] || 0; lg[k] += b[i] || 0; });
    T.pts += pts || 0; lg.pts += pts || 0; void o;
  }
  const pct = (x) => r1(x * 100);
  const teams = adv.teams.rows.map((r) => { const t = triOf.get(r[TI.TEAM_ID]), o = own[t];
    return { team: t, gp: r[TI.GP], pace: r2(r[TI.PACE]), offRtg: r1(r[TI.OFF_RATING]), defRtg: r1(r[TI.DEF_RATING]), netRtg: r1(r[TI.NET_RATING]), tsPct: pct(r[TI.TS_PCT]), efgPct: pct(r[TI.EFG_PCT]), rebPct: pct(r[TI.REB_PCT]), orebPct: pct(r[TI.OREB_PCT]),
      astPct: pct(r[TI.AST_PCT]), tovPct: pct(r[TI.TM_TOV_PCT]), astTo: r2(r[TI.AST_TO]), fg3aRate: o && o.fga ? r1((100 * o.fg3a) / o.fga) : null, ftRate: o && o.fga ? r1((100 * o.fta) / o.fga) : null,
      rank: { pace: r[TI.PACE_RANK], offRtg: r[TI.OFF_RATING_RANK], defRtg: r[TI.DEF_RATING_RANK], netRtg: r[TI.NET_RATING_RANK], tsPct: r[TI.TS_PCT_RANK], efgPct: r[TI.EFG_PCT_RANK], rebPct: r[TI.REB_PCT_RANK], orebPct: r[TI.OREB_PCT_RANK], astPct: r[TI.AST_PCT_RANK], tovPct: r[TI.TM_TOV_PCT_RANK], astTo: r[TI.AST_TO_RANK] } }; });
  for (const k of ["fg3aRate", "ftRate"]) for (const t of teams) t.rank[k] = t[k] == null ? null : 1 + teams.filter((x) => x[k] != null && x[k] > t[k]).length;
  const tm = new Map(adv.teams.rows.map((r) => [triOf.get(r[TI.TEAM_ID]), { min: r[TI.MIN], poss: r[TI.POSS], pace: r[TI.PACE] }]));
  const lgPace = adv.teams.rows.reduce((s, r) => s + r[TI.PACE], 0) / adv.teams.rows.length;
  const factor = 2 / 3 - (0.5 * (lg.ast / lg.fgm)) / (2 * (lg.fgm / lg.ftm)), vop = lg.pts / (lg.fga - lg.oreb + lg.tov + 0.44 * lg.fta), trb = lg.oreb + lg.dreb, drbp = lg.dreb / trb;
  const base = new Map(adv.base.rows.map((r) => [String(r[BI.PLAYER_ID]), r]));
  const byName = new Map(); for (const [id, n] of Object.entries(names)) { const k = norm(n); if (k) byName.set(k, byName.has(k) ? null : id); }
  // 0.370.38 (NBA Live's note of 12/19: "advanced.players has Bobby Portis Jr. (nbaId 1626171) with espnId null. His ESPN id is
  // 3064482, which seasonlines lists as Bobby Portis"): when the whole name finds no one, the name without a generational
  // suffix (Jr., Sr., II to V) is tried, among this season's players only, and taken when it is one man on each side
  const bare = (k) => k.replace(/ (?:jr|sr|ii|iii|iv|v)$/, "");
  const byBare = new Map(), nbaBare = new Map();
  const inStore = new Set(); for (const g of used) for (const id of Object.keys(g.pl || {})) inStore.add(id);
  const nbaNames = new Map(); for (const r of adv.players.rows) { const k = norm(r[PI.PLAYER_NAME]); nbaNames.set(k, (nbaNames.get(k) || 0) + 1); }
  for (const id of inStore) { const k = bare(norm(names[id])); if (k) byBare.set(k, byBare.has(k) ? null : id); }
  for (const r of adv.players.rows) { const k = bare(norm(r[PI.PLAYER_NAME])); nbaBare.set(k, (nbaBare.get(k) || 0) + 1); }
  const espnOf = (k) => { const whole = nbaNames.get(k) === 1 ? byName.get(k) : null; if (whole && inStore.has(whole)) return whole; const b = bare(k); return nbaBare.get(b) === 1 ? byBare.get(b) || null : null; };
  const players = adv.players.rows.map((r) => {
    const id = String(r[PI.PLAYER_ID]), t = r[PI.TEAM_ABBREVIATION], T = tm.get(t), O = opp[t], W = own[t], b = base.get(id), mp = r[PI.MIN] * r[PI.GP], k = norm(r[PI.PLAYER_NAME]), e = espnOf(k);
    let stlPct = null, blkPct = null, aper = null;
    if (b && T && O && W && mp > 0) {
      const v = (c) => b[BI[c]] || 0, ta = W.ast / W.fgm;
      stlPct = (100 * v("STL") * T.min) / (mp * T.poss);
      blkPct = (100 * v("BLK") * T.min) / (mp * (O.fga - O.fg3a));
      const u = (1 / mp) * (v("FG3M") + (2 / 3) * v("AST") + (2 - factor * ta) * v("FGM") + v("FTM") * 0.5 * (1 + (1 - ta) + (2 / 3) * ta) - vop * v("TOV") - vop * drbp * (v("FGA") - v("FGM")) - vop * 0.44 * (0.44 + 0.56 * drbp) * (v("FTA") - v("FTM"))
        + vop * (1 - drbp) * (v("REB") - v("OREB")) + vop * drbp * v("OREB") + vop * v("STL") + vop * drbp * v("BLK") - v("PF") * (lg.ftm / lg.pf - 0.44 * (lg.fta / lg.pf) * vop));
      aper = u * (lgPace / T.pace);
    }
    return { nbaId: id, espnId: e || null, name: r[PI.PLAYER_NAME], team: t, gp: r[PI.GP], mpg: r1(r[PI.MIN]), offRtg: r1(r[PI.OFF_RATING]), defRtg: r1(r[PI.DEF_RATING]), netRtg: r1(r[PI.NET_RATING]), tsPct: pct(r[PI.TS_PCT]), efgPct: pct(r[PI.EFG_PCT]), usgPct: pct(r[PI.USG_PCT]),
      astPct: pct(r[PI.AST_PCT]), rebPct: pct(r[PI.REB_PCT]), stlPct: r1(stlPct), blkPct: r1(blkPct), tovPct: r1(r[PI.TM_TOV_PCT]), astTo: r2(r[PI.AST_TO]), _aper: aper, _mp: mp };
  });
  const W = players.filter((p) => Number.isFinite(p._aper)), lgAper = W.reduce((s, p) => s + p._aper * p._mp, 0) / (W.reduce((s, p) => s + p._mp, 0) || 1);
  for (const p of players) { p.per = Number.isFinite(p._aper) && lgAper ? r1((p._aper * 15) / lgAper) : null; delete p._aper; delete p._mp; }
  return { through, asOf: adv.asOf, source: "NBA.com league dashboards (Advanced); the fields in `computed` are worked out here from box totals", computed: { teams: ["fg3aRate", "ftRate"], players: ["per", "stlPct", "blkPct"] },
    teams: teams.sort((a, b) => a.team.localeCompare(b.team)), players: players.sort((a, b) => b.gp * b.mpg - a.gp * a.mpg) };
}
