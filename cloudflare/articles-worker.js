/**
 * NBA Command Center: articles watcher (a Cloudflare Worker).
 *
 * Every few minutes (on its Cloudflare cron schedule; the user runs it every 5) it reads ESPN's NBA news API and The Athletic's NBA RSS feed and posts each
 * NEW article worth reading to a Discord channel, with when it was published. Every Athletic NBA
 * story is posted. From ESPN, game recaps, the automated previews, videos, fantasy, betting and
 * unsigned wire / game stories are skipped, except injury news, which is always posted; everything it
 * decided (posted or skipped, and why) is listed on its review page, where the reader trains it:
 * mute a writer or a phrase, always allow a writer, flag a post as noise, or post a skipped one.
 *
 * Setup (Cloudflare dashboard, free plan):
 *   1. Workers & Pages > Create > Worker; replace the code with this file; Deploy.
 *   2. Storage & Databases > KV > Create namespace "ncc-articles";
 *      Worker > Settings > Bindings > Add > KV namespace: variable name STATE.
 *   3. Worker > Settings > Variables and Secrets > Add > Secret: DISCORD_WEBHOOK = the channel's webhook URL.
 *   4. Worker > Settings > Trigger events > Add > Cron: every 5 minutes (*\/5 * * * *); every 2 also fits the free plan.
 *   5. Open https://<worker>.workers.dev/setup once. It posts the review page's private address
 *      to the Discord channel (never shows it in the browser), turns on the buttons under each
 *      post, and sends a test message.
 *
 * Nothing here is secret: the webhook lives only in the Worker's secret. The review page's key
 * is derived from the webhook, so replacing the webhook also replaces the key.
 *
 * Free-plan budgets: 288 runs a day at every 5 minutes (720 at every 2); KV writes only when something new happens (plus one every
 * 30 minutes as a heartbeat, and since 0.142.2 one small title marker per story posted), well under the 1,000 a day allowed. CPU (10 ms a run on the free
 * plan): a quiet run reads only the small "seen" record; the decision log is read and written
 * only when there is something new to log.
 */
import { lineupCheck } from "./lineups.js";
import { digestCheck } from "./digest.js";
import { buzzCheck } from "./buzz.js";   // 0.186.0: the morning buzz check to #alerts
import { handleHeadlines } from "./headlines.js";
import { healthCheck } from "./health.js";
import { tfetch, LIMIT_MS } from "./net.js";
export const ARTICLES_CRON = "*/5 * * * *";

export const FEEDS = [
  { src: "espn", kind: "espn", url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=25" },
  { src: "athletic", kind: "rss", url: "https://www.nytimes.com/athletic/rss/nba/" }, // NBA feed only (the user's choice, 11/11)
  // 0.134.0 (the user, 11/20: "Is it possible to send newly published articles to the discord from this site?
  // https://frontofficesports.com/tag/basketball/"): the tag page's WordPress feed. Each item carries the whole article,
  // so only the top ~90 KB is read (the newest five or more stories; the tag gets two or three a day). `id` makes its
  // first read mark what is already there as seen instead of posting it.
  { src: "fos", id: "fos", kind: "rss", url: "https://frontofficesports.com/tag/basketball/feed/", maxBytes: 90000 },
  // 0.136.0 (the user, 11/20: "three more rss feeds for sending to discord articles channel when new articles are
  // posted"): NBA.com's Power Rankings, Kia MVP Ladder and Kia Rookie Ladder. NBA.com has no feed for a category
  // (/feed is a 404; /news/rss.xml redirects to an "Access Denied" page), so the category page is read: it carries its
  // latest 12 articles as data (__NEXT_DATA__). Weekly columns, so each page is read every 15 minutes, one a run.
  // 0.136.1 (the user, 11/20: "based on the publishing schedule for nba.com articles, I don't think you need to check
  // every day"): only on its day (`day`, 0 = Sunday, ET), 6 AM to midnight, and once around noon the next day for a late
  // one. The publish times on the pages (36 of them): Power Rankings every Monday 8 AM to 4:30 PM (12 of 12); MVP Ladder
  // Fridays 9 AM to 1 PM in the season (the June Finals MVP Ladders came on other days); Rookie Ladder Wednesdays,
  // once a Thursday at 10:08 PM (caught by the next-day read).
  { src: "nba", id: "nba:power-rankings", label: "Power Rankings", kind: "nbacat", url: "https://www.nba.com/news/category/power-rankings", every: 15, slot: 0, day: 1 },
  { src: "nba", id: "nba:mvp-ladder", label: "Kia MVP Ladder", kind: "nbacat", url: "https://www.nba.com/news/category/kia-race-to-the-mvp-ladder", every: 15, slot: 1, day: 5 },
  { src: "nba", id: "nba:rookie-ladder", label: "Kia Rookie Ladder", kind: "nbacat", url: "https://www.nba.com/news/category/kia-rookie-ladder", every: 15, slot: 2, day: 3 },
  // 0.370.169 (the user, 1/2/27, of the sources behind the home page's "in the news": "I think we can add nba.com articles as well
  // as a third source"): NBA.com's news page, read like a category page (its latest stories and its features). `quiet`: its
  // stories are logged for /headlines and never posted to Discord (he asked for a source for the count, not for more posts), and
  // they are marked seen under their own key, so a column above that the news page also carries still posts from its own feed.
  { src: "nba", id: "nba:news", label: "News", kind: "nbacat", url: "https://www.nba.com/news", every: 15, slot: 0, quiet: true },
];
// The Athletic's 30 NBA team feeds (11/12): team beat stories are only there (Mikal Bridges, Knicks, 11/12), and
// so are some follow-ups (Curry's MRI result, Warriors). Read on the 1-minute schedule, a group at a time
// (the 4 minutes between articles checks), so each is read every 5 minutes; only the newest ~60 KB of each.
export const TEAM_FEED_SLUGS = { ATL: "hawks", BOS: "celtics", BKN: "nets", CHA: "hornets", CHI: "bulls", CLE: "cavaliers", DAL: "mavericks",
  DEN: "nuggets", DET: "pistons", GSW: "warriors", HOU: "rockets", IND: "pacers", LAC: "clippers", LAL: "lakers", MEM: "grizzlies",
  MIA: "heat", MIL: "bucks", MIN: "timberwolves", NOP: "pelicans", NYK: "knicks", OKC: "thunder", ORL: "magic", PHI: "sixers",
  PHX: "suns", POR: "blazers", SAC: "sac-kings", SAS: "spurs", TOR: "raptors", UTA: "jazz", WAS: "wizards" };
export const TEAM_FEEDS = Object.entries(TEAM_FEED_SLUGS).map(([team, slug]) => ({ src: "athletic", kind: "rss", id: `athletic:${team}`, team, url: `https://www.nytimes.com/athletic/rss/nba/${slug}/`, maxBytes: 60000 }));
/** The team feeds read in the 1-minute run at this minute: 4 groups, on minutes 1-4 of every 5 (articles run on 0). */
export const teamFeedGroup = (minute) => (minute % 5 === 0 ? [] : TEAM_FEEDS.filter((_, i) => i % 4 === (minute % 5) - 1));
// The Athletic's NBA news live blog (11/12): a new one each week (11/9 6 AM – 11/16 3 PM ET), linked near the top of
// their NBA page, so it's found there each time. Its posts carry a writer, a time, a title and text.
export const LIVE_FEED = { src: "athletic-live", kind: "liveblog", id: "athletic:live", url: "https://www.nytimes.com/athletic/nba/" };
// 0.131 (the user, 11/20: "did the article discord checker stop providing updates from the athletic blog?" with this
// address): the last live blog post read was 11/17, 2:45 PM, while the RSS feeds kept going. The NBA page's link is
// still tried first; then the last blog that had a fresh post; then this season blog. Whichever has the newest post
// is read. If none has had a post for LIVE_STALE_H hours, the review page says so in red and #articles gets one note.
export const LIVE_SEEDS = ["https://www.nytimes.com/athletic/live-blogs/nba-news-schedule-scores-games-live-updates-2026/CzqWv0txVItd/"];
export const LIVE_STALE_H = 24;
const SOURCE = { espn: "ESPN", athletic: "The Athletic", nyt: "NYT / The Athletic", "athletic-live": "The Athletic live blog", fos: "Front Office Sports", nba: "NBA.com" };
const COLOR = { espn: 0xd00000, athletic: 0x1f1f1f, nyt: 0x1f1f1f, "athletic-live": 0x1f1f1f, fos: 0x0a5cff, nba: 0x1d428a };
// 0.136: a category page lists months of weekly columns, so "new" is anything not seen before and dated within NBA_FRESH_H
// hours (an article can be stamped before it goes up: the 11/20 MVP Ladder is dated 11/19). Under SEEN_DAYS, so an item
// is always still remembered as seen past this window, and an old column never posts again.
const NBA_FRESH_H = 96;
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const etDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });   // "2026-11-20"
/** 0.136.1: is this a time to read a feed that has a publishing day? Its day from 6 AM ET, or noon to 12:15 PM ET the day after.
 *  0.136.2 (the user, 11/20: "go silent the day it normally gets posted after it's confirmed posted. I don't think they'll
 *  post it twice in one day"): not again on its day once a column from it has posted that day (`done` = that ET date).
 *  The next day's noon read stays. */
export function onItsDay(feed, now, done = null) {
  if (feed.day == null) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hourCycle: "h23", minute: "numeric" }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  const wd = WD[p.weekday], h = Number(p.hour), m = Number(p.minute);
  return (wd === feed.day && h >= 6 && done !== etDay(now)) || (wd === (feed.day + 1) % 7 && h === 12 && m < 15);
}
const FRESH_MIN = 20;        // first run: post only what was published in the last 20 minutes
const MAX_AGE_H = 6;         // never post anything published more than 6 hours ago
const MAX_POSTS_PER_RUN = 10;
const HEARTBEAT_MIN = 30;
const LOG_KEEP = 400;   // 0.370.169: 250 until NBA.com's news page was added, so the new source does not shorten the 72 hours /headlines gives (its own cap is 400)
const SEEN_DAYS = 5;

// ---------- rules ----------
const ESPN_SKIP_TYPE = { Recap: "game recap", Preview: "automated game preview", Media: "video" };
const ESPN_KEEP_TYPE = new Set(["Story", "HeadlineNews"]);
const SECTION_SKIP = [[/\/fantasy\//, "fantasy"], [/\/betting\//, "betting"], [/\/recap/, "game recap"]];
// Injury news: posted even without a writer's name (the user's choice, 11/11). Unsigned ESPN stories
// are otherwise mostly AI-written game stories, which stay skipped.
export const INJURY = /\b(injur(y|ies|ed)|sprain(ed)?|strain(ed)?|fractur(e|ed)|surgery|mri|torn|tear|ruptured?|concussion|sidelined|day-to-day|ruled out|will miss|expected to miss|to miss|out (for|at least|indefinitely)|hamstring|achilles|ankle|knee|calf|groin|illness|(return|returns|returning) (from|to the lineup))\b/i;
const isInjury = (item) => INJURY.test(`${item.title || ""} ${item.description || ""}`);

const TITLE_SKIP = [
  [/\b(where|how) to watch\b/i, "how-to-watch"],
  [/\bodds\b|\bbest bets?\b|\bparlay|\bpicks?\b|\bprops?\b|\bbetting\b/i, "betting"],
  [/\bfantasy\b/i, "fantasy"],
  [/\bhighlights?\b/i, "highlights"],
  [/\blive (updates|blog|coverage)\b|\blive:/i, "live blog"],
];

export const ATHLETIC_SKIP = [
  [/^the bounce\b/i, "The Bounce (show)"],
  [/\bsports trivia\b/i, "trivia"],
  [/\bfantasy\b/i, "fantasy"],
];

// The user, 11/16 (five live blog posts in #articles that morning): "I never need an ICYMI post to appear… I don't need
// the daily scores, and I don't need to be told to communicate in the chat. I don't need to read about subscribing to
// The Athletic, nor do I need to be reminded about missed coverage."
// A repeat by its own label, from any source and any writer:
export const REPEAT = /^\s*icymi\b|\bin case you missed it\b/i;
// The live blog's housekeeping posts, by title or by what the post says:
export const LIVE_SKIP = [
  [/\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|last night|yesterday|today|tonight)['’]s (?:nba )?(?:scores?|results|final scores?)\b|^(?:nba )?(?:scores|scoreboard)\b/i, null, "daily scores"],
  [/\bsound off\b|\b(?:join|in) (?:the|our) (?:chat|conversation|discussion)\b|\bwe want to hear from you\b/i, /\bdiscuss tab\b|\bemail us at\b|\bwe(?:'|’)ll feature your comments\b/i, "reader chat prompt"],
  [/\bsubscribe\b|\bsubscription\b/i, /\bget your subscription\b|\bsubscribe (?:to the athletic|here|now|today)\b/i, "subscription promo"],
  [/\bmissed (?:our|the) (?:coverage|live blog)\b|\bcatch up on\b.*\b(?:last|previous) week\b/i, /\bcatch up by clicking\b|\bour live blog for the \w+ week\b/i, "pointer to an older live blog"],
];

// 0.136.3 (the user, 11/20, on "Submit a question for Christian Clark's November Mavericks mailbag": "I don't need an
// alert when asked to submit a question"): a call for readers' questions, from any source. The mailbag itself, and
// headlines that only use the word ("answering all the questions", "raises questions"), still post.
export const ASK_READERS = /\b(?:submit|send(?: us| in)?|drop|leave)\b[^.:?!]{0,20}\bquestions?\b|\bhave a question for\b|\bask (?:us|me|him|her|them|[A-Z][\w'’.-]*(?: [A-Z][\w'’.-]*){0,2}) anything\b/i;

export function decide(item, rules = {}, now = Date.now()) {
  const by = (item.byline || "").toLowerCase();
  const allowWriter = by && (rules.allowBylines || []).some((b) => by.includes(b.toLowerCase()));
  if ((rules.allowKeys || []).includes(item.key)) return { post: true, reason: "you allowed it" };
  if (item.published && now - item.published > (item.freshH || MAX_AGE_H) * 3600e3) return { post: false, reason: `published over ${item.freshH || MAX_AGE_H}h ago` };
  if (REPEAT.test(item.title || "")) return { post: false, reason: "ICYMI (a repeat)" };
  if (item.src === "athletic-live") {
    for (const [title, body, why] of LIVE_SKIP) if (title.test(item.title || "") || (body && body.test(item.description || ""))) return { post: false, reason: why };
  }
  if (by && (rules.muteBylines || []).some((b) => by.includes(b.toLowerCase()))) return { post: false, reason: `muted writer` };
  const t = item.title || "";
  const word = (rules.muteWords || []).find((w) => w && t.toLowerCase().includes(w.toLowerCase()));
  if (word) return { post: false, reason: `muted phrase "${word}"` };
  if (ASK_READERS.test(t) && !allowWriter) return { post: false, reason: "call for readers' questions" };
  if (item.src === "espn") {
    if (ESPN_SKIP_TYPE[item.type]) return { post: false, reason: ESPN_SKIP_TYPE[item.type] };
    if (!ESPN_KEEP_TYPE.has(item.type)) return { post: false, reason: `type ${item.type}` };
    let path = "";
    try { path = item.url ? new URL(item.url).pathname : ""; } catch { path = ""; }
    for (const [re, why] of SECTION_SKIP) if (re.test(path) && !allowWriter) return { post: false, reason: why };
    if (path && !path.startsWith("/nba/") && !allowWriter) return { post: false, reason: "not the NBA section" };
    if (!by) return isInjury(item) ? { post: true, reason: "injury news (no writer named)" } : { post: false, reason: "no writer named (wire or game story)" };
  }
  // The Athletic: every NBA story is wanted, except what the user ruled out (11/12): The Bounce (their daily
  // show), the weekly sports trivia, and fantasy. (The sports watch guide stays: it covers the NBA too.)
  if (item.src === "athletic-live") return { post: true, reason: "Athletic live blog post" };
  if (item.src === "athletic") {
    for (const [re, why] of ATHLETIC_SKIP) if (re.test(t)) return { post: false, reason: why };
    return { post: true, reason: item.team ? `Athletic (${item.team} feed)` : "Athletic NBA story" };
  }
  // Front Office Sports: every story on its basketball tag (NBA, WNBA, college, Big3; the user's pick, 11/20). The
  // title rules above are for ESPN's feed: they would drop its business stories ("LeBron Takes AI Betting App to Court").
  if (item.src === "fos") return { post: true, reason: "Front Office Sports basketball story" };
  if (item.src === "nba") return { post: true, reason: `NBA.com ${item.label || "column"}` };
  if (!allowWriter) for (const [re, why] of TITLE_SKIP) if (re.test(t)) return { post: false, reason: why };
  return { post: true, reason: allowWriter ? "allowed writer" : "kept" };
}

export function tagOf(item) {
  if (item.src === "athletic-live") return "📝 Live blog";
  if (/^sources?\b|\bsources (say|tell|said)\b|\bsources:/i.test(item.title || "") || /\bsources (told|said|say)\b/i.test(item.description || "")) return "🚨 Reporting";
  if (INJURY.test(item.title || "")) return "🩹 Injury";
  if (item.type === "HeadlineNews") return "🗞️ News";
  if (item.src === "espn") return item.premium ? "📰 Feature · ESPN+" : "📰 Feature";
  return "📰 Article";
}

// ---------- reading the feeds ----------
// Feeds often carry HTML as escaped text (&lt;p&gt;), sometimes escaped twice (&amp;amp;):
// unescape, strip tags, then unescape what's left.
const unescape = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const decode = (s) => unescape(unescape(String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).replace(/<[^>]+>/g, " "))
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ").trim();
// 0.142.2 (the user, 11/22: the same Athletic story posted twice, 10:33 and 10:35): one small KV key per posted story,
// named by its title, written once and never rewritten. The "state" record is read, changed and written whole by every
// run, and KV is eventually consistent, so a run that read it a little stale could write it back without a story another
// run had just posted, and the next run posted it again. A marker can't be lost that way, and a title also catches the
// same story under two addresses. Kept 3 days. Live-blog posts are left out (short titles can repeat).
export const titleKey = (t) => { const x = String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); return x.length >= 12 ? `t:${x.slice(0, 200)}` : null; };
const MARK_TTL = 3 * 86400;
export const normUrl = (u) => {
  try { const x = new URL(u); return (x.host.replace(/^www\./, "") + x.pathname).replace(/\/+$/, "").toLowerCase(); } catch { return String(u || ""); }
};

export function parseEspn(json) {
  return (json.articles || []).map((a) => {
    const url = a.links?.web?.href || "";
    return { src: "espn", key: url ? normUrl(url) : `espn:${a.id}`, id: String(a.id), type: a.type, title: a.headline || "", url, byline: a.byline || "",
      description: a.description || "", published: Date.parse(a.published) || null, premium: !!a.premium };
  });
}

export function parseRss(xml, src) {
  const out = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const body = m[1];
    const tag = (name) => { const r = body.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i")); return r ? decode(r[1]) : ""; };
    const tags = (name) => [...body.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "gi"))].map((r) => decode(r[1]));
    let url = tag("link");
    if (!url) { const r = body.match(/<link\b[^>]*href="([^"]+)"/i); url = r ? r[1] : tag("guid"); }
    // Writers: dc:creator, <author> (may be "email (Name)"), Atom-style <author><name>, or media:credit.
    const creators = [...tags("dc:creator"), ...tags("atom:name"), ...tags("name"), ...tags("author").map((a) => (a.match(/\(([^)]+)\)/) || [null, a])[1]), ...tags("media:credit")]
      .map((x) => x.trim()).filter((x, i, a) => x && !/@/.test(x) && a.indexOf(x) === i);
    out.push({ src, key: normUrl(url), id: tag("guid") || url, type: "Article", title: tag("title"), url, byline: creators.join(", "),
      description: tag("description"), published: Date.parse(tag("pubDate") || tag("dc:date")) || null, categories: tags("category") });
  }
  return out;
}

const UA = { "User-Agent": "Mozilla/5.0 (compatible; NBA-Command-Center articles watcher)" };
/** 0.136: an NBA.com category page's latest articles, from the page's own data (props.pageProps.category.latest.items). */
export function parseNbaCategory(html, src = "nba", label = "") {
  const m = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no article list in the page (__NEXT_DATA__ missing)");
  // 0.370.169: the news page itself has no category: its list is pageProps.latest.items, with the stories it features beside it
  const pp = JSON.parse(m[1])?.props?.pageProps, own = pp?.category?.latest?.items;
  const both = Array.isArray(own) ? own : Array.isArray(pp?.latest?.items) ? [...pp.latest.items, ...(Array.isArray(pp.features) ? pp.features : [])] : null;
  if (!Array.isArray(both)) throw new Error("no article list in the page (category.latest.items missing)");
  const items = both.filter((x, i) => x && x.permalink && both.findIndex((y) => y && y.permalink === x.permalink) === i);
  return items.filter((x) => x && x.permalink && x.title).map((x) => ({ src, key: normUrl(x.permalink), id: x.slug || x.permalink, type: "Article", title: decode(x.title), url: x.permalink,
    byline: x.authorHide ? "" : x.author?.name || "", description: decode(x.excerpt || ""), published: Number(x.timestamp) || Date.parse(x.date) || null, freshH: NBA_FRESH_H, label }));
}
/** The first maxBytes of a response body (then the download is stopped). */
async function readHead(res, maxBytes) {
  if (!res.body) return (await res.text()).slice(0, maxBytes);
  const reader = res.body.getReader(), dec = new TextDecoder();
  let text = "";
  while (text.length < maxBytes) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); }
  try { await reader.cancel(); } catch { /* already done */ }
  return text.slice(0, maxBytes);
}

/**
 * Every NBA live blog the NBA page links to, news blogs first (0.131: also a link without the trailing slash,
 * which the first version needed and would have missed without a word).
 */
export function findLiveBlogs(html) {
  const all = [...String(html).matchAll(/\/athletic\/live-blogs\/(nba-[a-z0-9-]+)\/([A-Za-z0-9]+)(?=[/"'?#\s<>]|$)/g)];
  const out = [];
  for (const m of [...all.filter((x) => /nba-news/.test(x[1])), ...all]) { const u = `https://www.nytimes.com/athletic/live-blogs/${m[1]}/${m[2]}/`; if (!out.includes(u)) out.push(u); }
  return out;
}
/** The current NBA news live blog's address, from the top of The Athletic's NBA page. */
export function findLiveBlog(html) { return findLiveBlogs(html)[0] || null; }
const msOf = (x) => (typeof x === "number" ? x : Date.parse(x) || 0);
const shortBlog = (u) => String(u || "").replace(/^https:\/\/www\.nytimes\.com\/athletic\/live-blogs\//, "").replace(/\/$/, "");
/**
 * 0.131: read the live blog with the newest post among the NBA page's links, the last good blog and LIVE_SEEDS.
 * Returns its posts, with .meta = { blog, newest, tried: [{ url, posts, newest, error }], hub }.
 */
async function readLiveBlogs(feed, st = {}, now = Date.now()) {
  let hubNote = null, found = [];
  try {
    const hub = await tfetch(feed.url, { headers: UA }, LIMIT_MS.page);
    if (!hub.ok) hubNote = `NBA page HTTP ${hub.status}`;
    else { found = findLiveBlogs(await readHead(hub, 400000)); if (!found.length) hubNote = "the NBA page links no NBA live blog"; }
  } catch (e) { hubNote = `NBA page: ${String(e.message || e).slice(0, 80)}`; }
  const cands = [...found.slice(0, 2), st.live?.url, ...LIVE_SEEDS].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 4);
  const tried = []; let best = null;
  for (const u of cands) {
    let items = [], error = null;
    try {
      const res = await tfetch(u, { headers: UA }, LIMIT_MS.page);
      if (!res.ok) error = `HTTP ${res.status}`; else { items = parseLiveBlog(await res.text(), u); if (!items.length) error = "no posts read"; }
    } catch (e) { error = String(e.message || e).slice(0, 80); }
    const newest = items.reduce((m, it) => Math.max(m, msOf(it.published)), 0) || null;
    tried.push({ url: u, posts: items.length, newest, error });
    if (items.length && (!best || (newest || 0) > (best.newest || 0))) best = { url: u, items, newest };
    if (best && best.newest && now - best.newest < LIVE_STALE_H * 3600e3) break; // fresh enough: no need to read more pages
  }
  const meta = { blog: best?.url || null, newest: best?.newest || null, tried, hub: hubNote };
  if (!best) { const e = new Error(`no live blog read (${[hubNote, ...tried.map((t) => `${shortBlog(t.url)}: ${t.error}`)].filter(Boolean).join("; ")})`.slice(0, 300)); e.meta = meta; throw e; }
  const items = best.items; items.meta = meta;
  return items;
}

/** A live blog page -> items (one per post), newest first. Posts are in the page's __NEXT_DATA__ JSON. */
export function parseLiveBlog(html, blogUrl) {
  const i = html.indexOf('<script id="__NEXT_DATA__"');
  if (i < 0) return [];
  const j = html.indexOf(">", i) + 1, k = html.indexOf("</script>", j);
  let data;
  try { data = JSON.parse(html.slice(j, k)); } catch { return []; }
  let conn = null;
  const walk = (o, depth = 0) => {
    if (conn || !o || typeof o !== "object" || depth > 40) return;
    if (o.__typename === "LiveBlogPostsConnection" && Array.isArray(o.items)) { conn = o; return; }
    for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v, depth + 1);
  };
  walk(data);
  return (conn?.items || []).filter((p) => p && p.__typename === "LiveBlogPost" && p.id).map((p) => {
    const text = decode(p.body || "");
    const title = decode(p.title || "") || (text.match(/^.{20,140}?[.!?](?=\s|$)/) || [text.slice(0, 120)])[0];
    return { src: "athletic-live", key: `lb:${p.id}`, id: p.id, type: "LiveBlog", title, url: p.permalink || blogUrl, byline: p.user?.name && !/staff$/i.test(p.user.name) ? p.user.name : "",
      description: text, published: p.publishedAt || p.createdAt || null, pinned: !!p.is_pinned,
      // Articles the post links to: marked as already posted, so the same news doesn't post twice.
      articleKeys: (p.attachments || []).filter((a) => a && a.type === "article" && a.url).map((a) => normUrl(a.url)) };
  });
}

async function readFeed(feed, st, now) {
  if (feed.kind === "liveblog") return readLiveBlogs(feed, st, now);
  if (feed.kind === "nbacat") {
    const r = await tfetch(feed.url, { headers: { ...UA, Accept: "text/html" } }, LIMIT_MS.page);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return parseNbaCategory(await r.text(), feed.src, feed.label).map((it) => ({ ...it, feedId: feed.id, ...(feed.quiet ? { quiet: true, key: `q:${it.key}` } : {}) }));
  }
  const res = await tfetch(feed.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; NBA-Command-Center articles watcher)", Accept: feed.kind === "espn" ? "application/json" : "application/rss+xml, application/xml, text/xml" } }, LIMIT_MS.page);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (feed.kind === "espn") return parseEspn(await res.json());
  if (!feed.maxBytes) return parseRss(await res.text(), feed.src).map((it) => ({ ...it, team: feed.team }));
  // Only the top of a long feed (newest first): read up to maxBytes, then stop downloading.
  const text = await readHead(res, feed.maxBytes);
  return parseRss(text.slice(0, text.lastIndexOf("</item>") + 7), feed.src).map((it) => ({ ...it, team: feed.team }));
}

// ---------- Discord ----------
const etTime = (ms) => new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const etDate = (ms) => new Date(ms).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const mins = (ms) => (ms < 90e3 ? "under 2 min" : ms < 90 * 60e3 ? `${Math.round(ms / 60e3)} min` : `${(ms / 3600e3).toFixed(1)} h`);

export function embedFor(item, { now = Date.now(), base = null, key = null } = {}) {
  const who = [item.src === "nba" && item.label ? `NBA.com ${item.label}` : SOURCE[item.src] || item.src, item.byline].filter(Boolean).join(" · ");
  const when = item.published ? `Published ${etTime(item.published)} ET (${etDate(item.published)}) · seen ${mins(Math.max(0, now - item.published))} later` : "Publish time not given";
  // No emoji in the links (11/16): on a phone Discord opens its emoji sheet when the emoji is tapped, so only the word worked.
  const buttons = base && key ? `\n\n[Mark as noise](${base}/act?k=${key}&do=noise&key=${encodeURIComponent(item.key)})` +
    (item.byline ? ` · [Mute ${item.byline.split(/,| and /)[0].trim().slice(0, 40)}](${base}/act?k=${key}&do=mute-writer&v=${encodeURIComponent(item.byline.split(/,| and /)[0].trim())})` : "") +
    ` · [Review](${base}/review?k=${key})` : "";
  const desc = (item.description || "").slice(0, item.src === "athletic-live" ? 900 : 300); // a live blog post's text is the news itself
  return {
    author: { name: `${tagOf(item)} · ${who}`.slice(0, 256) },
    title: (item.title || "(untitled)").slice(0, 256),
    url: item.url || undefined,
    description: (desc + buttons).slice(0, 4000) || undefined,
    color: COLOR[item.src] ?? 0x4f9cf7,
    footer: { text: when.slice(0, 2048) },
    timestamp: item.published ? new Date(item.published).toISOString() : undefined,
  };
}

async function discord(env, payload) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await tfetch(`${env.DISCORD_WEBHOOK}?wait=true`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "NBA Command Center · Articles", allowed_mentions: { parse: [] }, ...payload }) }, LIMIT_MS.discord);
    if (res.ok) return true;
    if (res.status === 429) { const b = await res.json().catch(() => ({})); await new Promise((r) => setTimeout(r, Math.ceil((b.retry_after || 1) * 1000) + 200)); continue; }
    return false;
  }
  return false;
}

// ---------- state (KV) ----------
async function load(env, name, fallback) { return (await env.STATE.get(name, "json")) ?? fallback; }
async function save(env, name, value) { await env.STATE.put(name, JSON.stringify(value)); }
async function derivedKey(env, label) {
  const data = new TextEncoder().encode(`${label}:${env.DISCORD_WEBHOOK || ""}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** The review page's key: every private address. */
export const adminKey = (env) => derivedKey(env, "ncc-articles");

// ---------- one check ----------
export async function check(env, now = Date.now(), { feeds = FEEDS } = {}) {
  if (!env.DISCORD_WEBHOOK || !env.STATE) return { error: "missing DISCORD_WEBHOOK secret or STATE KV binding" };
  const state = await load(env, "state", null);
  // First run = no check has completed yet. (/setup can create the state before any check,
  // so "no state" alone isn't enough: on 11/11 that let 5 older articles through.)
  const first = !state || !state.started;
  const st = state || { seen: {}, errors: {}, base: null, lastWrite: 0 };
  if (st.log) { await save(env, "log", st.log); delete st.log; } // older layout kept the log here
  let log = null; // loaded only if something new needs logging
  const rules = await load(env, "rules", { muteBylines: [], muteWords: [], allowBylines: [], allowKeys: [] });
  const key = await adminKey(env);
  let changed = false;
  const fresh = [];
  const slot5 = Math.floor(new Date(now).getUTCMinutes() / 5);
  for (const feed of feeds) {
    const id = feed.id || feed.src;
    if (feed.every && slot5 % (feed.every / 5) !== (feed.slot || 0)) continue; // 0.136: read every `every` minutes, in its slot
    if (!onItsDay(feed, now, st.done?.[id])) continue;                            // 0.136.1: and only on its publishing day
    try {
      const items = await readFeed(feed, st, now);
      const meta = items.meta || null;
      // 0.131: a live blog that reads fine but has had no post for a day is not "OK".
      // The newest post known never goes backwards: one failed read of the good blog does not hand the watcher back
      // to an old blog the NBA page still links, and does not count as quiet.
      const known = meta ? Math.max(meta.newest || 0, st.live?.newest || 0) : 0;
      const staleMsg = meta && known && now - known > LIVE_STALE_H * 3600e3
        ? `no new post since ${etTime(known)} ET ${etDate(known)} (read: ${meta.tried.map((t) => `${shortBlog(t.url)}${t.error ? ` ${t.error}` : ""}`).join(", ")}${meta.hub ? `; ${meta.hub}` : ""})` : null;
      if (staleMsg) { if (st.errors[id]?.msg !== staleMsg) { st.errors[id] = { msg: staleMsg, at: now }; changed = true; } }
      else if (st.errors[id]) { delete st.errors[id]; changed = true; }
      st.ok = st.ok || {}; st.ok[id] = { at: now, items: items.length, ...(meta ? { blog: meta.blog, newest: meta.newest, hub: meta.hub } : {}) };
      if (meta && meta.blog && (meta.newest || 0) >= (st.live?.newest || 0)) { if (st.live?.url !== meta.blog) changed = true; st.live = { url: meta.blog, newest: meta.newest }; }
      // A feed read for the first time (added after the watcher started): what's in it now is already out,
      // so it's marked seen quietly instead of logged as hundreds of skips.
      if (!first && feed.id && !(st.feedStarted ||= {})[id]) {
        for (const it of items) if (it.key && !st.seen[it.key]) st.seen[it.key] = now;
        st.feedStarted[id] = now; changed = true;
        continue;
      }
      for (const it of items) if (it.key && !st.seen[it.key] && !fresh.some((f) => f.key === it.key)) fresh.push(it);
    } catch (e) {
      const msg = String(e.message || e).slice(0, 160);
      if (st.errors[id]?.msg !== msg) changed = true;
      st.errors[id] = { msg, at: now, since: st.errors[id]?.since || now };
    }
  }
  // 0.131: the live blog quiet for a day (or unreadable while the last post read is a day old): one note to
  // #articles, and one when posts come back. Nothing in between, so a long outage is two messages.
  if (feeds.some((f) => f.kind === "liveblog")) {
    const lastNew = st.live?.newest || 0, er = st.errors[LIVE_FEED.id], quiet = !!er && (lastNew ? now - lastNew : now - (er.since || now)) > LIVE_STALE_H * 3600e3;
    if (quiet && !st.liveWarned) {
      if (await discord(env, { content: `⚠️ The Athletic live blog: ${st.errors[LIVE_FEED.id].msg}. Live blog posts are paused here until a newer blog turns up; the RSS feeds are unaffected.`.slice(0, 1900) })) { st.liveWarned = now; changed = true; }
    } else if (!quiet && st.liveWarned && !st.errors[LIVE_FEED.id]) {
      if (await discord(env, { content: `✅ The Athletic live blog is back: reading ${shortBlog(st.live?.url)}, newest post ${etTime(lastNew)} ET.` })) { delete st.liveWarned; changed = true; }
    }
  }
  fresh.sort((a, b) => (a.published || now) - (b.published || now));
  let posted = 0;
  for (const it of fresh) {
    // Older than a day (a long feed's back pages coming round again after "seen" expires): mark, don't log.
    if (it.published && now - it.published > (it.freshH || 24) * 3600e3) { st.seen[it.key] = now; changed = true; continue; }
    let d = decide(it, rules, now);
    if (it.quiet) d = { post: false, reason: "headlines only (read for the site's in-the-news count, never posted)" };   // 0.370.169
    if (first && d.post && it.published && now - it.published > FRESH_MIN * 60e3) d = { post: false, reason: "already out when the watcher started" };
    if (d.post && posted >= MAX_POSTS_PER_RUN) continue; // next run
    let sent = false;
    const tk = it.src === "athletic-live" ? null : titleKey(it.title);
    if (d.post && tk && (await env.STATE.get(tk))) d = { post: false, reason: "already posted (same title)" };
    if (d.post) {
      sent = await discord(env, { embeds: [embedFor(it, { now, base: st.base, key })] });
      if (!sent) continue; // try again next run
      posted++;
      await new Promise((r) => setTimeout(r, 350));
    }
    st.seen[it.key] = now;
    if (sent && tk) await env.STATE.put(tk, String(now), { expirationTtl: MARK_TTL });
    if (sent) for (const k of it.articleKeys || []) st.seen[k] ??= now; // the article it links to won't post again
    if (sent && it.feedId) (st.done ||= {})[it.feedId] = etDay(now);     // 0.136.2: that column is in for the day
    log = log || (await load(env, "log", []));
    log.unshift({ at: now, key: it.key, src: it.src, type: it.type, title: it.title, url: it.url, byline: it.byline, published: it.published, description: (it.description || "").slice(0, 200), premium: it.premium || false, posted: sent, reason: d.reason });
    changed = true;
  }
  if (log) await save(env, "log", log.slice(0, LOG_KEEP));
  if (first) st.started = now;
  if (changed || first || now - (st.lastWrite || 0) > HEARTBEAT_MIN * 60e3) {
    const cut = now - SEEN_DAYS * 864e5;
    // 0.142.2: what another run marked seen since this one read the state is kept (one more read, only when writing).
    if (state) { const cur = await load(env, "state", null); for (const [k, t] of Object.entries(cur?.seen || {})) if (!(st.seen[k] >= t)) st.seen[k] = t; }
    for (const [k, t] of Object.entries(st.seen)) if (t < cut) delete st.seen[k];
    st.lastWrite = now;
    await save(env, "state", st);
  }
  return { first, fresh: fresh.length, posted, errors: st.errors };
}

// ---------- review page ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function page(st, log, rules, key, labels) {
  const a = (doIt, v, label, extra = "") => `<a class="b" href="/act?k=${key}&do=${doIt}&${extra}v=${encodeURIComponent(v)}">${label}</a>`;
  const ago = (t) => (t ? mins(Date.now() - t) + " ago" : "never");
  const teamOk = TEAM_FEEDS.filter((f) => st.ok?.[f.id] && !st.errors?.[f.id]).length, teamBad = TEAM_FEEDS.filter((f) => st.errors?.[f.id]).map((f) => `${f.team}: ${st.errors[f.id].msg}`);
  const lo = st.ok?.[LIVE_FEED.id], where = lo?.blog ? ` · reading ${esc(shortBlog(lo.blog))}${lo.newest ? `, newest post ${etTime(lo.newest)} ET ${etDate(lo.newest)}` : ""}${lo.hub ? ` · ${esc(lo.hub)}` : ""}` : "";
  const live = (st.errors?.[LIVE_FEED.id] ? `<span class="bad">${esc(st.errors[LIVE_FEED.id].msg)}</span>` : lo ? `OK, ${lo.items} posts when last read` : "not read yet") + where;
  const src = `<li><b>The Athletic live blog</b>: ${live}</li><li><b>The Athletic team feeds</b>: ${teamOk} of 30 OK${teamBad.length ? ` · <span class="bad">${esc(teamBad.join("; "))}</span>` : ""}</li>` + FEEDS.map((f) => { const id = f.id || f.src; return `<li><b>${SOURCE[f.src]}${f.label ? ` ${f.label}` : ""}</b>: ${st.errors?.[id] ? `<span class="bad">error: ${esc(st.errors[id].msg)}</span> (${ago(st.errors[id].at)})` : st.ok?.[id] ? `OK, ${st.ok[id].items} items when last saved` : "not read yet"}</li>`; }).join("");
  const list = (name, arr, undo) => `<p><b>${name}:</b> ${arr.length ? arr.map((x) => `${esc(x)} ${a(undo, x, "✕")}`).join(" · ") : "<span class=m>none</span>"}</p>`;
  const lab = Object.fromEntries((labels || []).map((l) => [l.key, l.v]));
  // When the watcher first saw it, and how long after publishing (the first column is the publish time).
  const seen = (r) => (r.at && r.published && r.at >= r.published && r.at - r.published < 6 * 3600e3 ? `<br><span class=m>seen ${etTime(r.at)} · +${Math.max(0, Math.round((r.at - r.published) / 60e3))} min</span>` : "");
  const rows = (log || []).map((r) => `<tr class="${r.posted ? "" : "skip"}"><td>${r.published ? etTime(r.published) + "<br><span class=m>" + etDate(r.published) + "</span>" : "–"}${seen(r)}</td>
    <td><span class=m>${esc(SOURCE[r.src] || r.src)}${r.byline ? " · " + esc(r.byline) : ""}</span><br><a href="${esc(r.url)}" target=_blank>${esc(r.title)}</a></td>
    <td>${r.posted ? "posted" : `skipped: ${esc(r.reason)}`}${lab[r.key] ? `<br><b>you: ${esc(lab[r.key])}</b>` : ""}</td>
    <td>${r.posted ? a("noise", r.key, "👎 noise", "key=" + encodeURIComponent(r.key) + "&") : a("post", r.key, "✅ post it", "key=" + encodeURIComponent(r.key) + "&")}
      ${r.byline ? (r.posted ? a("mute-writer", r.byline.split(/,| and /)[0].trim(), "🔇 writer") : a("allow-writer", r.byline.split(/,| and /)[0].trim(), "⭐ always allow writer")) : ""}</td></tr>`).join("");
  return `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Articles watcher</title>
<style>body{font:14px/1.45 -apple-system,Segoe UI,Roboto,sans-serif;margin:16px;max-width:1100px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:7px 6px;vertical-align:top}
tr.skip td{color:#777}.m{color:#888;font-size:12px}.b{display:inline-block;margin:2px 4px 2px 0;padding:2px 7px;border:1px solid #ccc;border-radius:6px;text-decoration:none;font-size:12px;white-space:nowrap}.bad{color:#c00}
input{padding:5px;font-size:14px}</style>
<h2>NBA Command Center · Articles watcher</h2>
<ul>${src}</ul><p class=m>Checks on its Cloudflare schedule (every 5 minutes); saves only when something new arrives, or every 30 minutes to show it's alive. Last saved ${ago(st.lastWrite)}${st.lastWrite && Date.now() - st.lastWrite > 40 * 60e3 ? ` <span class=bad>(over 40 minutes: the 2-minute schedule may not be running)</span>` : ""}.</p>
${list("Muted writers", rules.muteBylines, "unmute-writer")}${list("Always-allowed writers", rules.allowBylines, "unallow-writer")}${list("Muted phrases", rules.muteWords, "unmute-word")}
<form action="/act"><input type=hidden name=k value="${key}"><input type=hidden name=do value="mute-word"><input name=v placeholder="mute a phrase in titles"> <button>Mute</button></form>
<h3>Recent decisions</h3><table>${rows || "<tr><td>Nothing yet.</td></tr>"}</table>`;
}

async function act(env, url, key) {
  const p = url.searchParams, what = p.get("do"), v = (p.get("v") || "").trim().slice(0, 80), itemKey = p.get("key") || v;
  const rules = await load(env, "rules", { muteBylines: [], muteWords: [], allowBylines: [], allowKeys: [] });
  const labels = await load(env, "labels", []);
  const add = (arr, x) => (x && !arr.includes(x) ? arr.push(x) : 0);
  const del = (arr, x) => arr.splice(0, arr.length, ...arr.filter((y) => y !== x));
  let note = "";
  if (what === "mute-writer") { add(rules.muteBylines, v); del(rules.allowBylines, v); note = `Muted ${v}.`; }
  else if (what === "unmute-writer") { del(rules.muteBylines, v); note = `Unmuted ${v}.`; }
  else if (what === "allow-writer") { add(rules.allowBylines, v); del(rules.muteBylines, v); note = `${v} will always be posted (except recaps, previews and videos).`; }
  else if (what === "unallow-writer") { del(rules.allowBylines, v); note = `${v} is back to the normal rules.`; }
  else if (what === "mute-word") { add(rules.muteWords, v.toLowerCase()); note = `Titles with "${v}" will be skipped.`; }
  else if (what === "unmute-word") { del(rules.muteWords, v); note = `"${v}" unmuted.`; }
  else if (what === "noise") { labels.unshift({ key: itemKey, v: "noise", at: Date.now() }); note = "Marked as noise. Thanks: this is how the rules get tuned."; }
  else if (what === "post") {
    const st = await load(env, "state", null);
    const log = await load(env, "log", []);
    const r = log.find((x) => x.key === itemKey);
    if (r && !r.posted) {
      const ok = await discord(env, { embeds: [embedFor({ ...r }, { base: st?.base, key })] });
      if (ok) { r.posted = true; r.reason = "posted by you"; await save(env, "log", log); }
      labels.unshift({ key: itemKey, v: "should have posted", at: Date.now() });
      note = ok ? "Posted to Discord, and noted as a miss." : "Discord didn't accept it; try again.";
    }
  } else return new Response("Unknown action", { status: 400 });
  await save(env, "rules", rules);
  await save(env, "labels", labels.slice(0, 500));
  return new Response(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><meta http-equiv=refresh content="2;url=/review?k=${key}"><p style="font:16px sans-serif;margin:20px">${esc(note)} Back to the review page…</p>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

export default {
  // Two schedules (wrangler.toml), each its own run with its own CPU budget:
  //   every 5 minutes: articles;  every minute: lineups (cloudflare/lineups.js; private #lineups, LINEUPS_WEBHOOK
  //   secret), which does nothing unless a game is within 90 minutes of tip or just tipped, and the pre-game
  //   storylines to #alerts (cloudflare/digest.js; ALERTS_WEBHOOK secret), which reads only when one is due.
  async scheduled(event, env, ctx) {
    const at = event.scheduledTime || Date.now();
    const minute = new Date(at).getUTCMinutes();
    // Team feeds, then (on minute 3 of every 5) the live blog: one after the other, as both update the articles state.
    const articles = async () => {
      if (teamFeedGroup(minute).length) await check(env, at, { feeds: teamFeedGroup(minute) });
      if (minute % 5 === 3) await check(env, at, { feeds: [LIVE_FEED] });
    };
    ctx.waitUntil(event.cron === ARTICLES_CRON ? check(env) : Promise.allSettled([lineupCheck(env, at), digestCheck(env, at), articles(), healthCheck(env, at), buzzCheck(env, at)]));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    const key = await adminKey(env);
    const html = (body, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
    if (url.pathname === "/setup") {
      if (!env.DISCORD_WEBHOOK || !env.STATE) return html("<p>Not ready: add the DISCORD_WEBHOOK secret and the STATE KV binding, then reload.</p>", 503);
      // The private review address goes to the Discord channel, never to this browser: whoever
      // opens /setup learns nothing. 0.141.3 (security check, 11/20): once set up, it needs the key, so a stranger who
      // finds this address can't make it post to the channel (before: every visit posted the message again).
      const st0 = await load(env, "state", null);
      if (st0 && st0.base && url.searchParams.get("k") !== key) return new Response("Not found", { status: 404 });
      const st = st0 || { seen: {}, errors: {}, lastWrite: 0 };
      if (st.base !== url.origin) { st.base = url.origin; await save(env, "state", st); }
      const ok = await discord(env, { content: `✅ Articles watcher connected. New ESPN and Athletic NBA articles will post here within a few minutes of going up (every Athletic NBA story; from ESPN, recaps, previews, videos, fantasy and betting are skipped).\nYour private review page, to train what gets posted: ${url.origin}/review?k=${key}` });
      return html(ok ? "<p style='font:16px sans-serif'>Done. Check the Discord channel: a test message with your private review link is there.</p>" : "<p>Discord didn't accept the message. Check the DISCORD_WEBHOOK secret.</p>", ok ? 200 : 502);
    }
    // 0.261.0: the briefing's votes (/votes, /vote) are gone (the user, 12/6: "remove the voting"); both now answer 404.
    // Headlines (0.70): the last 72 hours of headlines, public, for the briefing's "in the news" boost.
    const heads = await handleHeadlines(req, env, url);
    if (heads) return heads;
    if (url.searchParams.get("k") !== key) return new Response("Not found", { status: 404 });
    if (url.pathname === "/review") return html(page(await load(env, "state", {}), await load(env, "log", []), await load(env, "rules", { muteBylines: [], muteWords: [], allowBylines: [] }), key, await load(env, "labels", [])));
    if (url.pathname === "/act") return act(env, url, key);
    if (url.pathname === "/check") return Response.json(await check(env));
    // Build check (0.73), private: what it would say right now, without posting (?send=1 runs it for real).
    if (url.pathname === "/buildcheck") return Response.json(await healthCheck(env, Date.now(), { dry: url.searchParams.get("send") !== "1" }));
    // Private diagnostics: every item of an Athletic feed (?list=nba or nba/knicks), or a slice of an Athletic page
    // (?page=<nytimes.com/athletic/... URL>&find=<text>), to see what a feed carries and how a page is built.
    if (url.pathname === "/peek" && (url.searchParams.get("list") || url.searchParams.get("page"))) {
      const UA = { "User-Agent": "Mozilla/5.0 (compatible; NBA-Command-Center articles watcher)" };
      const list = url.searchParams.get("list");
      if (list) {
        if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(list)) return new Response("bad list", { status: 400 });
        const res = await fetch(`https://www.nytimes.com/athletic/rss/${list}/`, { headers: UA });
        const text = await res.text();
        const items = [...text.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => {
          const g = (tag) => (m[0].match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`, "i")) || [])[1] || "";
          return `${g("pubDate")} | ${g("title")} | ${g("link")}`;
        });
        return new Response(`${res.status} ${items.length} items\n${items.join("\n")}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      const page = url.searchParams.get("page");
      if (!/^https:\/\/www\.nytimes\.com\/athletic\//.test(page)) return new Response("bad page", { status: 400 });
      const res = await fetch(page, { headers: UA });
      const text = await res.text();
      const find = url.searchParams.get("find") || "";
      const at = find ? text.indexOf(find) : 0;
      const from = Math.max(0, at < 0 ? 0 : at - 300);
      return new Response(`${res.status} ${text.length} chars; "${find}" at ${at}\n\n${text.slice(from, from + 4000)}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (url.pathname === "/peek") { // first item of a feed, raw, to see its layout (private)
      const f = FEEDS.find((x) => x.src === url.searchParams.get("src")) || FEEDS[1];
      const text = await (await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; NBA-Command-Center articles watcher)" } })).text();
      const m = text.match(/<item\b[\s\S]*?<\/item>/i);
      return new Response(`${f.url}\n\nfeed head:\n${text.slice(0, 700)}\n\nfirst item:\n${m ? m[0].slice(0, 3000) : "(no <item>)"}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (url.pathname === "/labels") return Response.json({ labels: await load(env, "labels", []), rules: await load(env, "rules", {}) });
    // Lineups: ?dry=1 reads and reports without posting; &date=YYYYMMDD reads another day's file;
    // &test=1 (with a past date) posts one sample to #lineups to check the webhook.
    // Storylines digest: ?dry=1 reports what's due without posting; ?test=1 posts a TEST message to #alerts.
    if (url.pathname === "/digest") {
      const q = url.searchParams;
      if (q.get("test") === "1") {
        if (!env.ALERTS_WEBHOOK) return Response.json({ error: "no ALERTS_WEBHOOK secret yet" });
        const r = await fetch(`${env.ALERTS_WEBHOOK}?wait=true`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "NBA Command Center", content: "✅ TEST: Cloudflare can post the pre-game storylines here (games before 4 PM ET: 2 hours before tip; the rest: 2 PM ET).", allowed_mentions: { parse: [] } }) });
        return Response.json({ posted: r.ok, status: r.status });
      }
      return Response.json(await digestCheck(env, Date.now(), { dry: true }));
    }
    if (url.pathname === "/lineups") {
      const q = url.searchParams;
      if (q.get("timing")) return Response.json((await env.STATE.get(`lineups-timing:${q.get("timing")}`, "json")) || (await env.STATE.get("lineups", "json")) || {}); // ?timing=YYYY-MM-DD
      return Response.json(await lineupCheck(env, Date.now(), { dry: q.get("dry") === "1", date: q.get("date") || null, test: q.get("test") === "1" && !!q.get("date") }));
    }
    return new Response("Not found", { status: 404 });
  },
};
