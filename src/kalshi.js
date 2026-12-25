/**
 * Kalshi's NBA markets (0.102): what a market's price is, which markets are tied to one game, and when a move is worth a
 * line. Pure logic; scripts/kalshi.js does the reading and writing.
 *
 * A price is in cents, which is the market's chance in points (31 = 31%).
 *
 *   priceOf(market)                       -> { p, how }  the midpoint of a tight bid and ask, else the last trade
 *   isGameEvent(eventTicker)              -> true for a market tied to one game (KXNBAGAME-26NOV17NYKTOR)
 *   typical(closes)                       -> the market's usual day-to-day move (median of the last 14), at least 1
 *   look(state, events, now, opts)        -> { state, alerts, moves, counts }   one pass over everything open
 *
 * When a move is a line. The first night (0.102, one rule for everything, 5 points) would have posted 67 lines in three
 * hours, most from thin markets whose quotes jump with no trading, so 0.103 sorts the markets:
 *   - headline (MVP and the other awards, champion, conference, division, top seed, Cup): a move of max(5, 3 x the market's
 *     usual daily move) from its price at the last alert, with 100+ contracts traded in the last day; a long shot (10 or
 *     under) that doubles, gains 3 and reaches 5 ("from the pack"); a new favorite by 2 or more;
 *   - every other future (win totals, seeds, stat leaders, next team...): a move of max(10, 3 x usual) with 500+ contracts
 *     traded, and one line per market group in a look (its biggest mover); no favorite lines;
 *   - anything tied to one game, or due to settle within 36 hours: logged (the winner market only), never a line.
 * After a line the market's base is its new price, so one move is reported once.
 * 0.313.0: a line also needs half its bar inside the last 24 hours; a market a bar from its base without that is an old
 * move, and its base becomes its price with no line (RECENT_H, RECENT_SHARE below).
 */
import { etDay } from "./et.js";   // 0.370.118: New York's day, daylight time included
export const HEADLINE = /^KXNBA(MVP|ROY|DPOY|COY|SIXTH|MIMP|CLUTCH|EXEC|FINMVP|EFINMVP|WFINMVP|CUPMVP|CUP|EAST|WEST|CONF|EAST1SEED|WEST1SEED|ATLANTIC|CENTRAL|SOUTHEAST|NORTHWEST|PACIFIC|SOUTHWEST|RECORD)?$/;
export const tier = (series) => (HEADLINE.test(String(series || "").toUpperCase()) ? 1 : 2);
export const cents = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));
export function priceOf(m) {
  const b = cents(m.yes_bid_dollars), a = cents(m.yes_ask_dollars), l = cents(m.last_price_dollars), two = b > 0 && a != null && a < 100 && a >= b;
  if (two && a - b <= 6) return { p: Math.round((a + b) / 2), how: "mid" };
  if (l != null && l > 0 && (!two || (l >= b && l <= a))) return { p: l, how: "last" };
  if (two) return { p: Math.round((a + b) / 2), how: "wide" };
  return { p: l, how: "none" };
}
export const isGameEvent = (ev) => /-\d{2}[A-Z]{3}\d{2}[A-Z]{4,8}(?:-|$)/.test(String(ev || "").toUpperCase());      // KXNBAGAME-26NOV17NYKTOR, KXNBARACE-26NOV18MILMIA-30
export function typical(closes) {
  const d = []; for (let i = Math.max(1, (closes || []).length - 14); i < (closes || []).length; i++) d.push(Math.abs(closes[i] - closes[i - 1]));
  if (d.length < 3) return 1; d.sort((x, y) => x - y); return Math.max(1, d[Math.floor(d.length / 2)]);
}
export const threshold = (closes) => Math.max(5, 3 * typical(closes));
// 0.267.0: a move back within RETURN_H hours to within RETURN_SHARE of the earlier move (or 2 points) is a return; the
// favorite just replaced needs RETAKE_GAP points to become the favorite again inside that time. The sizes are Claude's.
export const RETURN_H = 24, RETURN_SHARE = 0.34, RETAKE_GAP = 5;
// 0.299.0 (the user, 12/7: "I am trying to provide alerts quickly, but it also requires having a pulse in the markets and
// start and stop points"; his go, 12/8: "try"): a move is measured from where it began, not only from the price at the
// last line. Boston, Cup winner: last line at 19 on 12/4; on 12/5 it read 14 at 8:24 PM and 25 at 10:00 PM, an 11-point
// rise in 96 minutes, but 25 was 6 from 19 and the bar was 9, so it posted nothing until "19 to 29" sixteen hours later.
// Each market keeps its lowest and highest price since its last line (`lo`, `hi`: [price, when]), counted only from a
// tight two-sided quote (a midpoint), so one stray trade is never a start (the 0.106.3 rule), and forgotten after START_H
// hours. A rise is measured from the lower of the last line's price and `lo`, a fall from the higher of it and `hi`, with
// the same bars and the same book check. The line says where it began and, when that isn't the last line's price, that
// too. A move from a low or high must also leave the price NET_SHARE of the bar past the last line's price, the same way,
// so a market swinging inside its bar (Boston's Atlantic price 54, 58, 52 in a day) is not a line each way. START_H and
// NET_SHARE are Claude's.
export const START_H = 24, NET_SHARE = 0.5;
// 0.313.0 (the user, 12/9, of "Anthony Davis Next Team: Toronto ▲ 18% (was 0% 22d ago)": "Why is that the anchor point?";
// his go: "try"): a line is for a market that re-priced in the last day. Toronto had gone 0 to 14 on 12/6 on 34 contracts and
// sat at 14 to 21 since; on 12/9 it moved 14 to 18 and 924 contracts traded, so the volume bar was met for the first time
// and the line measured from the price at the first read, 22 days back. Of 151 move lines from 12/3 to 12/9, about 36 were
// such old moves. So: a move or a surge must also have RECENT_SHARE of its bar inside the last RECENT_H hours (the price
// now against the lowest, for a rise, or the highest, for a fall, of those hours, the price in force at their start
// included). A market that is a bar away from its base without that is not a line: its base becomes its price, quietly,
// so the next line is measured from where it sits. Each market keeps its price changes of the last day (`h`: [price, when],
// and the one before them) for this. What it gives up: a drift of a point a day never makes a line. RECENT_H and
// RECENT_SHARE are Claude's.
export const RECENT_H = 24, RECENT_SHARE = 0.5;
const ago = (from, at) => { const h = (Date.parse(at) - Date.parse(from)) / 3600e3; return h >= 23.5 ? `${Math.max(1, Math.round(h / 24))}d ago` : h >= 1.5 ? `${Math.round(h)} hours ago` : h >= 0.75 ? "an hour ago" : "under an hour ago"; };
// 0.370.118: New York's own day, daylight time included (src/et.js). It was the time five hours behind UTC, so from March
// to November a day turned over at 1 AM Eastern and the read just after midnight still belonged to the day before.
const dayOf = (iso) => etDay(iso);
export function look(prev, events, now, opts = {}) {
  const state = { at: now, m: {}, e: {} }, alerts = [], moves = [], counts = { events: 0, markets: 0, game: 0, priced: 0 }, first = !prev?.at, newDay = !first && dayOf(prev.at) !== dayOf(now);
  for (const ev of events) {
    counts.events++; const rows = [], T = tier(ev.series_ticker), found = [];
    const soon = (ev.markets || []).some((m) => m.expected_expiration_time && Date.parse(m.expected_expiration_time) - Date.parse(now) < 36 * 3600e3), game = isGameEvent(ev.event_ticker) || soon;
    for (const m of ev.markets || []) {
      counts.markets++; if (game) counts.game++;
      const { p, how } = priceOf(m), was = prev?.m?.[m.ticker], vol24 = Math.round(Number(m.volume_24h_fp || 0)), name = m.yes_sub_title || m.subtitle || m.title;
      if (p == null) continue; counts.priced++;
      const s = { p, base: was?.base ?? p, baseAt: was?.baseAt ?? now, d: was?.d ? [...was.d] : [], n: name, e: ev.event_ticker, ...(was?.la ? { la: was.la } : {}) };
      // 0.299.0: the lowest and highest since the last line, from tight quotes, for START_H hours
      if (!game) {
        const keep = (x) => (x && Date.parse(now) - Date.parse(x[1]) <= START_H * 3600e3 ? x : null);
        let lo = keep(was?.lo), hi = keep(was?.hi);
        if (how === "mid") { if (!lo || p < lo[0]) lo = [p, now]; if (!hi || p > hi[0]) hi = [p, now]; }
        if (lo) s.lo = lo; if (hi) s.hi = hi;
      }
      // 0.313.0: the price changes of the last RECENT_H hours, and the price in force when they began
      let lo24 = p, hi24 = p, dayAgo = null;
      if (!game) {
        const cut = Date.parse(now) - RECENT_H * 3600e3, all = was?.h?.length ? was.h : was ? [[was.p, prev.at]] : [];
        const before = all.filter((x) => Date.parse(x[1]) < cut).slice(-1), within = all.filter((x) => Date.parse(x[1]) >= cut);
        const h = [...before, ...within];
        for (const x of h) { lo24 = Math.min(lo24, x[0]); hi24 = Math.max(hi24, x[0]); }
        if (before.length) dayAgo = before[0][0];
        if (!h.length || h.at(-1)[0] !== p) h.push([p, now]);
        s.h = h;
      }
      if (newDay && was && !game) s.d = [...s.d, was.p].slice(-15);           // yesterday's last look is the day's close
      const live = how === "mid" || vol24 > 0;
      // logged: every futures move of 2 or more; for games only the winner market (KXNBAGAME), 5 or more, so the log stays small (11,000 of the 17,800 open markets are tied to one game)
      if (was && Math.abs(p - was.p) >= (game ? 5 : 2) && live && (!game || ev.series_ticker === "KXNBAGAME")) moves.push([now, m.ticker, was.p, p, vol24, ...(game ? [m.expected_expiration_time || ""] : [])]);
      const traded = vol24 >= (T === 1 ? 100 : 500);
      if (was && !game) {
        const thr = Math.max(T === 1 ? 5 : 10, 3 * typical(s.d)), up = p - s.base;
        // 0.299.0: where a rise or a fall began (the last line's price, or the low or high since)
        const rs = s.lo && s.lo[0] < s.base ? s.lo : [s.base, s.baseAt], fs = s.hi && s.hi[0] > s.base ? s.hi : [s.base, s.baseAt];
        const rise = p - rs[0], fall = fs[0] - p, st = rise >= fall ? rs : fs, dir = rise >= fall ? 1 : -1, net = dir * up;
        const mag = st[0] === s.base || net >= NET_SHARE * thr ? Math.max(rise, fall) : 0;
        // 0.106.3 (self-audit of 0.103): the book has to agree. A rise counts when the bid itself is past the bar, a fall when
        // the ask is, so one stray trade or a wide spread cannot make a line (Giannis Antetokounmpo, Cup MVP, 11/18: 7 to 13
        // and back to 7 eleven minutes later, on 137 contracts, two lines for nothing). Until then the base stays where it was.
        const bid = cents(m.yes_bid_dollars), ask = cents(m.yes_ask_dollars);
        const backed = (bar, d = up > 0 ? 1 : -1) => (d > 0 ? bid > 0 && bid >= bar : ask != null && ask > 0 && ask < 100 && ask <= bar);
        const surgeBar = Math.max(2 * s.base, s.base + 3, T === 1 ? 5 : 10);
        // 0.313.0: half the bar inside the last day, or it is an old move
        const far = mag >= thr || (s.base <= 10 && p >= surgeBar), recent = mag >= thr ? (dir > 0 ? p - lo24 : hi24 - p) : p - lo24, fresh = recent >= RECENT_SHARE * thr;
        const kind = !traded || !fresh ? null : mag >= thr && backed(st[0] + dir * thr, dir) ? "move" : s.base <= 10 && p >= surgeBar && backed(surgeBar) ? "surge" : null;
        const [from, since] = kind === "move" ? st : [s.base, s.baseAt];
        if (kind) found.push({ a: { at: now, kind, tier: T, series: ev.series_ticker, event: ev.event_ticker, title: ev.title, ticker: m.ticker, name, from, to: p, since, ...(from !== s.base || since !== s.baseAt ? { line: [s.base, s.baseAt] } : {}),
          ...(dayAgo != null && Date.parse(now) - Date.parse(since) > RECENT_H * 3600e3 && Math.abs(dayAgo - from) >= 2 ? { day: dayAgo } : {}), usual: typical(s.d), vol24, bid, ask, how }, s });
        else if (far && !fresh) { s.base = p; s.baseAt = now; s.lo = s.hi = [p, now]; counts.rebased = (counts.rebased || 0) + 1; }     // an old move: measured from here on
      }
      state.m[m.ticker] = s; rows.push({ t: m.ticker, name, p, live: live && traded });
    }
    // a headline market reports every mover; any other group only its biggest (a win-total ladder moves all its rungs at once)
    found.sort((x, y) => Math.abs(y.a.to - y.a.from) - Math.abs(x.a.to - x.a.from));
    for (const f of T === 1 ? found : found.slice(0, 1)) {
      // 0.267.0 (the 12/7 stress audit: 61 of 154 follow-up lines took a market back to about where the line before had
      // started, "Minnesota, West #3 seed: 2 → 29 → 2" in 1.1 hours): a move that undoes the last line's move within a day
      // is said as a return. `la` is the last line on this market: [from, to, when].
      const la = f.s.la, hrs = la ? (Date.parse(now) - Date.parse(la[2])) / 3600e3 : null;
      if (la && hrs <= RETURN_H && (la[1] - la[0]) * (f.a.to - f.a.from) < 0 && Math.abs(f.a.to - la[0]) <= Math.max(2, RETURN_SHARE * Math.abs(la[1] - la[0]))) { f.a.back = true; f.a.backFrom = la[1]; f.a.backH = Math.round(hrs * 10) / 10; }
      alerts.push(f.a); f.s.base = f.a.to; f.s.baseAt = now; f.s.la = [f.a.from, f.a.to, now]; f.s.lo = f.s.hi = [f.a.to, now];
    }
    if (T !== 1 && found.length > 1) alerts[alerts.length - 1].also = found.length - 1;
    // a new favorite, where only one outcome can win
    if (!game && T === 1 && ev.mutually_exclusive && rows.length > 1) {
      const top = rows.filter((r) => r.live).sort((x, y) => y.p - x.p)[0], was = prev?.e?.[ev.event_ticker];
      // 0.267.0 (the same audit: 17 of 43 new-favorite lines named the favorite of the line before): the favorite it
      // replaced within the last day needs RETAKE_GAP points to take the spot back; anyone else still needs 2.
      const retake = !!(top && was && was.prev === top.t && was.prevAt && Date.parse(now) - Date.parse(was.prevAt) < RETURN_H * 3600e3), gap = retake ? RETAKE_GAP : 2;
      if (top) { state.e[ev.event_ticker] = { leader: top.t, name: top.name, p: top.p, ...(was && was.leader !== top.t ? { prev: was.leader, prevAt: now } : was?.prev ? { prev: was.prev, prevAt: was.prevAt } : {}) };
        const old = was && rows.find((r) => r.t === was.leader);
        if (was && was.leader !== top.t && old && top.p >= old.p + gap && !opts.noLeader) alerts.push({ at: now, kind: "leader", tier: 1, series: ev.series_ticker, event: ev.event_ticker, title: ev.title, ticker: top.t, name: top.name, to: top.p, past: was.name, pastTo: old.p });
        else if (was && was.leader !== top.t) state.e[ev.event_ticker] = was; }             // within 2 points: the old favorite stays the favorite
      else if (was) state.e[ev.event_ticker] = was;
    }
  }
  alerts.sort((x, y) => (x.tier || 1) - (y.tier || 1));
  return { state, alerts: first ? [] : alerts, moves: first ? [] : moves, counts };
}
/** One alert as a Discord line. */
export function line(a) {
  const url = `https://kalshi.com/markets/${String(a.series).toLowerCase()}/event/${String(a.event).toLowerCase()}`, what = a.title || a.event;
  if (a.kind === "leader") return `**${what}**: new favorite **${a.name}** ${a.to}% (was ${a.past}, now ${a.pastTo}%) <${url}>`;
  const span = ago(a.since, a.at), lastLine = a.line ? `; ${a.line[0]}% at the last line, ${ago(a.line[1], a.at)}` : "";   // 0.299.0: hours, and the last line's price when the move began elsewhere
  if (a.back) return `**${what}**: ${a.name} ${a.to > a.from ? "▲" : "▼"} **${a.to}%**, back to about where it was (${a.backFrom}% ${a.backH < 1 ? "under an hour" : a.backH < 1.5 ? "an hour" : Math.round(a.backH) + " hours"} ago; ${a.vol24.toLocaleString("en-US")} contracts in 24h${a.also ? `; ${a.also} more in this group moved` : ""}) <${url}>`;
  const day = a.day != null ? `, ${a.day}% a day ago` : "";      // 0.313.0: when the anchor is over a day old, how much of the move is the last day's
  return `**${what}**: ${a.name} ${a.to > a.from ? "▲" : "▼"} **${a.to}%** (was ${a.from}% ${span}${day}${lastLine}${a.kind === "surge" ? "; from the pack" : ""}; ${a.vol24.toLocaleString("en-US")} contracts in 24h${a.also ? `; ${a.also} more in this group moved` : ""}) <${url}>`;
}
