// Search engine and AI-answer visibility (SEO / AEO).
// Most AI crawlers don't run JavaScript, so everything here is rendered on the server:
// town and topic pages, structured data (schema.org JSON-LD), a dynamic sitemap and llms.txt.

export const SITE = "https://centexhomeschool.org";
const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

const TYPE_LABEL = { coop: "Co-op", group: "Support group", class: "Classes", micro: "Microschool or hybrid school", tutor: "Tutor", activity: "Activity or field trip" };
const TYPE_SCHEMA = { coop: "EducationalOrganization", group: "Organization", class: "EducationalOrganization", micro: "School", tutor: "EducationalOrganization", activity: "LocalBusiness" };
const TYPE_PLURAL = { coop: "Co-ops", group: "Support groups", class: "Classes", micro: "Microschools and hybrid schools", tutor: "Tutors", activity: "Activities and field trips" };
const andList = (a) => a.length < 2 ? a.join("") : a.length === 2 ? a.join(" and ") : a.slice(0, -1).join(", ") + ", and " + a[a.length - 1];
const TYPE_ORDER = ["coop", "micro", "class", "group", "tutor", "activity"];

// Towns that get their own page (only when at least 3 listings serve them).
export const TOWNS = [
  ["liberty-hill", "Liberty Hill"], ["leander", "Leander"], ["cedar-park", "Cedar Park"], ["georgetown", "Georgetown"],
  ["round-rock", "Round Rock"], ["pflugerville", "Pflugerville"], ["hutto", "Hutto"], ["austin", "Austin"], ["dripping-springs", "Dripping Springs"], ["wimberley", "Wimberley"], ["kyle", "Kyle"], ["bastrop", "Bastrop area"],
];
// Neighboring towns shown on a town page as "Nearby", so smaller towns still get a useful page.
const NEARBY = {
  "Liberty Hill": ["Leander", "Georgetown"], "Leander": ["Cedar Park", "Liberty Hill"], "Cedar Park": ["Leander", "Austin"], "Georgetown": ["Round Rock", "Liberty Hill"],
  "Round Rock": ["Pflugerville", "Georgetown", "Hutto"], "Pflugerville": ["Round Rock", "Hutto"], "Hutto": ["Round Rock", "Pflugerville", "Georgetown"],
  "Austin": [], "Dripping Springs": ["Wimberley", "Austin"], "Bastrop area": ["Austin"],
  "Wimberley": ["Dripping Springs", "Kyle"], "Kyle": ["Wimberley", "Austin"],
};
const townHasPage = (all, t) => { const own = all.filter((x) => serves(x, t)).length; return own >= 3 || (own >= 1 && own + all.filter((x) => x.type !== "activity" && (NEARBY[t] || []).some((n) => serves(x, n))).length >= 3); };
// Topic pages across all of Central Texas.
export const TOPICS = {
  "co-ops": { types: ["coop"], h1: "Homeschool co-ops in Austin and Central Texas", what: "homeschool co-ops" },
  "microschools": { types: ["micro"], h1: "Microschools and hybrid homeschool programs in Austin and Central Texas", what: "microschools, hybrid schools and university-model programs" },
  "classes": { types: ["class", "tutor"], h1: "Homeschool classes and tutors in Austin and Central Texas", what: "homeschool classes, enrichment programs and tutors" },
  "support-groups": { types: ["group"], h1: "Homeschool support groups in Austin and Central Texas", what: "homeschool support groups" },
};

// ---- Data ----
// listings.js is a JS array literal, one listing per line. Convert each line to JSON (quote bare keys outside strings).
// Short fingerprint of a listing's line, so a saved date is only used while the listing is unchanged.
export function fingerprint(s) { let h = 0x811c9dc5; for (const c of s.trim().replace(/,$/, "")) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h.toString(36); }
export function parseListingLine(line) {
  const m = line.match(/\{n:.*\}/); if (!m) return null;
  const json = m[0].replace(/"(?:[^"\\]|\\.)*"|([{,]\s*)([A-Za-z_]\w*)\s*:/g, (all, pre, key) => (key ? `${pre}"${key}":` : all));
  try { return JSON.parse(json); } catch { return null; }
}
let cache = { at: 0, list: null };
export async function directoryListings(env) {
  if (cache.list && Date.now() - cache.at < 5 * 60000) return cache.list;
  const txt = await (await env.ASSETS.fetch(new Request("https://assets.local/listings.js"))).text();
  // mod = the day the listing last changed (for the sitemap); left empty when unknown.
  let dates = {};
  try { dates = await (await env.ASSETS.fetch(new Request("https://assets.local/listing-dates.json"))).json(); } catch {}
  const list = [];
  for (const line of txt.split("\n")) { const x = parseListingLine(line); if (x && x.n && !x.test) { const slug = slugify(x.n), [day, print] = dates[slug] || []; list.push({ ...x, slug, mod: print === fingerprint(line) ? day : "" }); } }
  try {
    const { results: ul } = await env.DB.prepare("SELECT slug, data, created_at FROM user_listings WHERE status='live'").all();
    for (const r of ul) { try { const d = JSON.parse(r.data); if (d && d.n && !list.some((x) => x.slug === r.slug)) list.push({ ...d, slug: r.slug, mod: String(r.created_at || "").slice(0, 10) }); } catch {} }
    const { results: ov } = await env.DB.prepare("SELECT slug, data, updated_at FROM listing_overrides").all();
    const bySlug = Object.fromEntries(list.map((x) => [x.slug, x]));
    for (const r of ov) {
      const x = bySlug[r.slug]; if (!x) continue;
      const day = String(r.updated_at || "").slice(0, 10); if (x.mod && day > x.mod) x.mod = day;
      try { const d = JSON.parse(r.data); for (const k of ["n", "town", "ages", "sched", "d", "tags", "type", "also"]) if (d[k] != null && d[k] !== "") x[k] = d[k]; for (const k of ["site", "fb"]) if (typeof d[k] === "string") x[k] = d[k]; if (d.hidden) x.hidden = true; if (d.claimed) x.claimed = true; } catch {}
    }
  } catch (e) { console.error("seo listings", e && e.message); }
  // A Facebook link stored as the website moves to its own field.
  for (const x of list) if (x.site && /facebook\.com/i.test(x.site)) { if (!x.fb) x.fb = x.site; x.site = ""; }
  const out = list.filter((x) => !x.hidden);
  cache = { at: Date.now(), list: out };
  return out;
}
const serves = (x, town) => x.town === town || (Array.isArray(x.also) && x.also.includes(town));
export async function upcomingEvents(env, days = 90, town = "") {
  try {
    const { results } = await env.DB.prepare(
      `SELECT title, event_date, event_time, town, place, host, link, details, category FROM events WHERE status='approved' AND event_date >= date('now') AND event_date <= date('now', ?) ${town ? "AND town = ?" : ""} ORDER BY event_date, event_time LIMIT 60`
    ).bind(...(town ? [`+${days} days`, town] : [`+${days} days`])).all();
    return results;
  } catch { return []; }
}
export async function latestNews(env, n = 30) {
  try { const { results } = await env.DB.prepare("SELECT title, source, url, published, summary FROM news WHERE status='live' ORDER BY published DESC, id DESC LIMIT ?").bind(n).all(); return results; } catch { return []; }
}

// ---- schema.org builders ----
function orgLd(x) {
  const o = { "@type": TYPE_SCHEMA[x.type] || "Organization", name: x.n, description: x.d || undefined, url: x.site || undefined,
    address: { "@type": "PostalAddress", addressLocality: x.town === "Bastrop area" ? "Bastrop" : x.town, addressRegion: "TX", addressCountry: "US" },
    areaServed: [x.town, ...(x.also || [])].map((t) => ({ "@type": "City", name: t === "Bastrop area" ? "Bastrop" : t })) };
  if (x.tags && x.tags.length) o.keywords = x.tags.join(", ");
  if (x.fb) o.sameAs = [x.fb];
  return o;
}
function itemListLd(name, items, url) {
  return { "@type": "ItemList", name, url, numberOfItems: items.length, itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, item: orgLd(x) })) };
}
// Event times on the site are free text ("10:00 am", "10–11:30 am"); turn the start into ISO when we can.
function isoStart(date, time) {
  const m = String(time || "").match(/(\d{1,2})(?::(\d{2}))?\s*(?:[–-]\s*\d{1,2}(?::\d{2})?\s*)?(am|pm|a\.m\.|p\.m\.)?/i);
  if (!m || !time) return date;
  let h = Number(m[1]); const min = m[2] || "00"; const ap = (m[3] || "").toLowerCase();
  if (ap.startsWith("p") && h < 12) h += 12; if (ap.startsWith("a") && h === 12) h = 0;
  if (!ap && h < 7) h += 12;
  return `${date}T${String(h).padStart(2, "0")}:${min}:00-06:00`;
}
function eventLd(e) {
  return { "@type": "Event", name: e.title, startDate: isoStart(e.event_date, e.event_time), eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: e.place || e.town || "Central Texas", address: { "@type": "PostalAddress", addressLocality: e.town === "Bastrop area" ? "Bastrop" : (e.town || "Austin"), addressRegion: "TX", addressCountry: "US" } },
    organizer: e.host ? { "@type": "Organization", name: e.host, url: e.link || undefined } : undefined,
    url: e.link || `${SITE}/calendar`, description: e.details || undefined };
}
function breadcrumbLd(trail) {
  return { "@type": "BreadcrumbList", itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })) };
}
const fmtDate = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// ---- Server-rendered snippets for the main app pages (JavaScript replaces them with the interactive version) ----
function listingHtml(x) {
  const bits = [TYPE_LABEL[x.type] || "", [x.town, ...(x.also || [])].join(", "), x.ages ? `Ages ${x.ages}` : "", x.sched || ""].filter(Boolean).map(esc).join(" · ");
  return `<article class="card"><h3><a href="/listing/${esc(x.slug)}">${esc(x.n)}</a></h3><p class="where" style="margin:0">${bits}</p>${x.d ? `<p style="margin:0">${esc(x.d)}</p>` : ""}${x.site || x.fb ? `<span class="where">${[x.site && `<a href="${esc(x.site)}" rel="noopener">Website ↗</a>`, x.fb && `<a href="${esc(x.fb)}" rel="noopener">Facebook ↗</a>`].filter(Boolean).join(" · ")}</span>` : ""}</article>`;
}
function eventHtml(e) {
  const where = [e.place, e.town].filter(Boolean).join(", ");
  return `<article class="card"><b>${esc(fmtDate(e.event_date))}${e.event_time ? " · " + esc(e.event_time) : ""}</b><span>${e.link ? `<a href="${esc(e.link)}" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}</span>${where ? `<span class="where">${esc(where)}${e.host ? " · " + esc(e.host) : ""}</span>` : ""}</article>`;
}
function newsHtml(n) {
  return `<article class="card"><span class="where">${esc(n.source || "")} · ${esc(n.published)}</span><a href="${esc(n.url)}" rel="noopener">${esc(n.title)}</a>${n.summary ? `<p style="margin:0">${esc(n.summary)}</p>` : ""}</article>`;
}
export const townLinksHtml = () => `<nav aria-label="Homeschooling by town" class="where" style="font-size:14px">Homeschool groups by town: ${TOWNS.map(([s, t]) => `<a href="/homeschool/${s}">${esc(t.replace(" area", ""))}</a>`).join(" · ")} · By type: ${Object.entries({ "co-ops": "co-ops", microschools: "microschools", classes: "classes & tutors", "support-groups": "support groups" }).map(([s, label]) => `<a href="/homeschool/${s}">${esc(label)}</a>`).join(" · ")}</nav>`;

// Returns { ld: [...schema objects], fill: { elementId: html } } for an app page.
export async function appPageExtras(env, path, faqHtml) {
  const out = { ld: [], fill: {} };
  const names = { "/directory": "Directory", "/activities": "Activities", "/calendar": "Calendar", "/resources": "How to homeschool in Texas", "/news": "News", "/community": "Community", "/jobs": "Jobs", "/texas-history": "Texas history", "/newsletter": "Newsletter" };
  if (path !== "/" && names[path]) out.ld.push(breadcrumbLd([["Home", "/"], [names[path], path]]));
  // Hero counters carry real numbers in the HTML (the app updates them again on load).
  try {
    const all0 = await directoryListings(env);
    out.fill.statListings = String(all0.filter((x) => x.type !== "activity").length);
    out.fill.statActivities = String(all0.filter((x) => x.type === "activity").length);
    // Same definition as the app: towns the directory covers (its town filter) that have at least one listing.
    const seenT = new Set(all0.flatMap((x) => [x.town, ...(x.also || [])]));
    out.fill.statTowns = String(TOWNS.filter(([, t]) => seenT.has(t)).length);
  } catch {}
  if (path === "/") {
    const ev = (await upcomingEvents(env, 30)).filter((e) => e.category === "public" || e.category === "activity").slice(0, 6);
    if (ev.length) { out.fill.homeWeek = `<div class="hwlist">${ev.map(eventHtml).join("")}</div>`; out.ld.push(...ev.map(eventLd)); }
  }
  if (path === "/" || path === "/directory" || path === "/activities") {
    const all = await directoryListings(env);
    const xs = all.filter((x) => (path === "/activities" ? x.type === "activity" : x.type !== "activity")).sort((a, b) => a.n.localeCompare(b.n));
    out.ld.push(itemListLd(path === "/activities" ? "Homeschool-friendly activities and field trips in Central Texas" : "Homeschool co-ops, groups, classes and microschools in Central Texas", xs, SITE + path));
    out.fill.grid = xs.map(listingHtml).join("");
  }
  if (path === "/calendar") {
    const ev = await upcomingEvents(env, 90);
    out.ld.push(...ev.map(eventLd));
    out.fill.eventList = ev.map(eventHtml).join("");
  }
  if (path === "/news") {
    const ns = await latestNews(env, 30);
    out.ld.push({ "@type": "ItemList", name: "Texas homeschool news", itemListElement: ns.map((n, i) => ({ "@type": "ListItem", position: i + 1, url: n.url, name: n.title })) });
    out.fill.newsList = ns.map(newsHtml).join("");
  }
  if (path === "/resources" && faqHtml) {
    const qa = [...faqHtml.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map((m) => [m[1], m[2]].map((t) => t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()));
    if (qa.length) out.ld.push({ "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  }
  return out;
}

// ---- Town and topic landing pages: /homeschool/<town> and /homeschool/<topic> ----
function shell({ title, desc, path, body, ldObjs }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="CenTex Homeschool Hub"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${SITE}/social/facebook-post.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Young+Serif&family=Figtree:wght@400;600&display=swap">
${ld({ "@context": "https://schema.org", "@graph": ldObjs })}
<style>
:root{--bg:#F8F1E7;--surface:#FFFBF5;--ink:#2A2219;--muted:#76675A;--line:#EADCC9;--oak:#2F5A3D;--bonnet:#3546A8}
@media (prefers-color-scheme:dark){:root{--bg:#1C1712;--surface:#262019;--ink:#F1E8DC;--muted:#B4A491;--line:#3A3027;--oak:#8CC29C;--bonnet:#9AA8F2}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Figtree,system-ui,sans-serif;padding:0 16px}
.wrap{max-width:960px;margin:0 auto}h1,h2{font-family:"Young Serif",Georgia,serif;font-weight:400;line-height:1.2}h1{font-size:clamp(28px,4.5vw,42px);margin:24px 0 10px}h2{font-size:24px;margin:34px 0 12px;color:var(--oak)}
a{color:var(--bonnet)}header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:18px 0;border-bottom:1px solid var(--line)}
header a.brand{font-family:"Young Serif",Georgia,serif;font-size:21px;color:var(--ink);text-decoration:none}header nav a{margin-left:14px;color:var(--ink);text-decoration:none;font-weight:600;font-size:15px}
.lead{color:var(--muted);font-size:18px;max-width:62ch}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px;display:flex;flex-direction:column;gap:6px}.card h3{margin:0;font-size:17px}.where{color:var(--muted);font-size:14px}
.guide ul,.guide ol{padding-left:22px}.guide li{margin-bottom:6px}.guide .btn{display:inline-block;background:var(--oak);color:var(--bg);padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:600;margin:6px 8px 0 0}.guide h4,.guide h3{font-family:"Young Serif",Georgia,serif;font-weight:400;font-size:20px;margin:22px 0 8px}
.guide .big{font-family:"Young Serif",Georgia,serif;font-size:44px;line-height:1.1;color:var(--oak);margin-top:14px}.tefa-links{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}.tefa-links a{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:12px 14px;text-decoration:none}.tefa-links b,.tefa-links span{display:block}.tefa-links span{color:var(--muted);font-size:14px}
.cta{display:inline-block;background:var(--oak);color:var(--bg);padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600;margin:6px 8px 0 0}
footer{margin:48px 0 30px;padding-top:18px;border-top:1px solid var(--line)}
</style></head><body><div class="wrap">
<header><a class="brand" href="/">CenTex Homeschool Hub</a><nav><a href="/directory">Directory</a><a href="/activities">Activities</a><a href="/calendar">Calendar</a><a href="/resources">Getting started</a></nav><form action="/" method="get" role="search" style="flex:1 1 200px;max-width:300px;margin-left:auto"><input type="search" name="search" placeholder="Search groups, events, topics…" aria-label="Search the site" style="width:100%;font:inherit;font-size:15px;padding:8px 14px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink)"></form></header>
<main>${body}</main>
<footer>${townLinksHtml()}<p class="where">CenTex Homeschool Hub is a free directory for Central Texas homeschool families. Listings marked unclaimed come from public sources. <a href="/leaders.html">Lead a group? Claim or add your listing.</a></p></footer>
</div><script>try{navigator.sendBeacon("/api/hit",new Blob([JSON.stringify({path:location.pathname,ref:document.referrer})],{type:"text/plain"}))}catch(e){}</script></body></html>`;
}
function sections(xs) {
  return TYPE_ORDER.map((t) => { const g = xs.filter((x) => x.type === t); return g.length ? `<h2>${esc(g.length > 1 ? TYPE_PLURAL[t] : TYPE_LABEL[t])} (${g.length})</h2><div class="grid">${g.map(listingHtml).join("")}</div>` : ""; }).join("");
}
const count = (xs, types) => xs.filter((x) => types.includes(x.type)).length;

export async function landingPage(env, key) {
  const all = await directoryListings(env);
  const town = TOWNS.find(([s]) => s === key);
  if (town) {
    const [slug, name] = town, short = name.replace(" area", "");
    const xs = all.filter((x) => serves(x, name)).sort((a, b) => a.n.localeCompare(b.n));
    if (!townHasPage(all, name)) return null;
    const near = NEARBY[name] || [];
    const nearAll = all.filter((x) => !serves(x, name) && x.type !== "activity" && near.some((n) => serves(x, n))).sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.n.localeCompare(b.n));
    const nearby = nearAll.slice(0, 12);
    const ev = await upcomingEvents(env, 90, name);
    const learn = xs.filter((x) => x.type !== "activity").length, acts = xs.length - learn;
    const parts = [count(xs, ["coop"]) && `${count(xs, ["coop"])} co-op${count(xs, ["coop"]) > 1 ? "s" : ""}`, count(xs, ["micro"]) && `${count(xs, ["micro"])} microschool or hybrid program${count(xs, ["micro"]) > 1 ? "s" : ""}`, count(xs, ["class", "tutor"]) && `${count(xs, ["class", "tutor"])} class or tutoring option${count(xs, ["class", "tutor"]) > 1 ? "s" : ""}`, count(xs, ["group"]) && `${count(xs, ["group"])} support group${count(xs, ["group"]) > 1 ? "s" : ""}`, acts && `${acts} homeschool-friendly activit${acts > 1 ? "ies" : "y"}`].filter(Boolean);
    const title = `Homeschool Co-ops, Groups & Activities in ${short}, TX | CenTex Homeschool Hub`;
    const desc = `${xs.length} homeschool options serving ${short}, Texas: ${andList(parts)}. Ages, schedules and links, plus upcoming ${short} homeschool events.`;
    const nearNames = andList(near.map((n) => n.replace(" area", "")));
    const answer = `Families homeschooling in ${short}, Texas can choose from ${andList(parts)} ${nearAll.length ? "locally" : "listed on CenTex Homeschool Hub"}${nearAll.length ? `, plus ${nearAll.length} more co-ops, schools, classes and groups a short drive away in ${nearNames}` : ""}. Texas homeschools are legally private schools, so there's nothing to register; most families combine learning at home with a co-op, classes or a part-week program.`;
    const body = `<h1>Homeschooling in ${esc(short)}, Texas</h1><p class="lead">${esc(answer)}</p>
<p><a class="cta" href="/directory">Search and filter the full directory</a><a class="cta" href="/#fit" style="background:var(--surface);color:var(--oak);border:1px solid var(--line)">Take the 5-question fit quiz</a></p>
${ev.length ? `<h2>Upcoming homeschool events in ${esc(short)}</h2><div class="grid">${ev.slice(0, 12).map(eventHtml).join("")}</div><p><a href="/calendar">See the full Central Texas homeschool calendar</a></p>` : ""}
${sections(xs)}
${nearby.length ? `<h2>Nearby in ${esc(nearNames)}</h2><p class="where">Co-ops, schools, classes and groups a short drive from ${esc(short)}${nearAll.length > nearby.length ? `: showing ${nearby.length} of ${nearAll.length}. <a href="/directory">See them all in the directory</a>` : "."}</p><div class="grid">${nearby.map(listingHtml).join("")}</div>` : ""}
<h2>Getting started in ${esc(short)}</h2><p>New to homeschooling? Read <a href="/resources">how to homeschool in Texas</a>: what the law requires, how to withdraw from public school, and how TEFA education savings accounts work. Then visit a co-op or open house near you.</p>`;
    const path = `/homeschool/${slug}`;
    return shell({ title, desc, path, body, ldObjs: [
      { "@type": "CollectionPage", name: title, description: desc, url: SITE + path, about: { "@type": "City", name: short === "Bastrop" ? "Bastrop" : short, containedInPlace: { "@type": "State", name: "Texas" } } },
      breadcrumbLd([["Home", "/"], ["Directory", "/directory"], [`Homeschooling in ${short}`, path]]),
      itemListLd(`Homeschool options in and near ${short}, TX`, [...xs, ...nearby], SITE + path), ...ev.slice(0, 12).map(eventLd)] });
  }
  const topic = TOPICS[key];
  if (topic) {
    const xs = all.filter((x) => topic.types.includes(x.type)).sort((a, b) => (a.town || "").localeCompare(b.town || "") || a.n.localeCompare(b.n));
    if (!xs.length) return null;
    const towns = [...new Set(xs.map((x) => x.town))].filter(Boolean);
    const title = `${topic.h1.replace(/^./, (c) => c.toUpperCase())} | CenTex Homeschool Hub`;
    const desc = `${xs.length} ${topic.what} in ${towns.slice(0, 6).join(", ")}${towns.length > 6 ? " and more" : ""}. Ages, schedules, approach and links for each.`;
    const byTown = towns.sort().map((t) => `<h2>${esc(t)}</h2><div class="grid">${xs.filter((x) => x.town === t).map(listingHtml).join("")}</div>`).join("");
    const body = `<h1>${esc(topic.h1)}</h1><p class="lead">CenTex Homeschool Hub lists ${xs.length} ${esc(topic.what)} across Central Texas, grouped by town below. Each listing shows ages, schedule and a link to the group's own site.</p><p><a class="cta" href="/directory">Filter the full directory</a></p>${byTown}`;
    const path = `/homeschool/${key}`;
    return shell({ title, desc, path, body, ldObjs: [
      { "@type": "CollectionPage", name: title, description: desc, url: SITE + path },
      breadcrumbLd([["Home", "/"], ["Directory", "/directory"], [topic.h1, path]]),
      itemListLd(topic.h1, xs, SITE + path)] });
  }
  return null;
}

// ---- sitemap.xml and llms.txt ----
const STATIC_PAGES = [["/tefa", "0.8"], ["/texas-homeschool-law", "0.8"], ["/", "1.0"], ["/directory", "0.9"], ["/activities", "0.9"], ["/calendar", "0.8"], ["/resources", "0.8"], ["/texas-history", "0.7"], ["/news", "0.6"], ["/community", "0.6"], ["/jobs", "0.6"], ["/newsletter", "0.6"], ["/checklist.html", "0.6"], ["/texas-history-passport.html", "0.6"]];
export async function sitemap(env) {
  const all = await directoryListings(env);
  // Only real change dates go in <lastmod>. Pages without a known date leave it out, which search engines allow.
  const mods = {};
  try {
    const r = await env.DB.prepare("SELECT (SELECT MAX(created_at) FROM news WHERE status='live') AS news, (SELECT MAX(MAX(created_at, COALESCE(reviewed_at, ''))) FROM events WHERE status='approved') AS events").first();
    mods["/news"] = r.news; mods["/calendar"] = r.events;
  } catch (e) { console.error("sitemap dates", e && e.message); }
  for (const [k, g] of Object.entries(GUIDES)) mods["/" + k] = g.updated;
  for (const x of all) mods[`/listing/${x.slug}`] = x.mod;
  const lastmod = (p) => { const d = String(mods[p] || "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `<lastmod>${d}</lastmod>` : ""; };
  const land = [...TOWNS.filter(([, t]) => townHasPage(all, t)).map(([s]) => s), ...Object.keys(TOPICS)];
  const urls = [...STATIC_PAGES.map(([p, pr]) => [p, pr]), ...land.map((s) => [`/homeschool/${s}`, "0.8"]), ...all.map((x) => [`/listing/${x.slug}`, "0.6"])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, pr]) => `  <url><loc>${SITE}${p}</loc>${lastmod(p)}<priority>${pr}</priority></url>`).join("\n")}\n</urlset>\n`;
}
export async function llmsTxt(env) {
  const all = await directoryListings(env);
  const ev = await upcomingEvents(env, 60);
  const line = (x) => `- [${x.n}](${SITE}/listing/${x.slug}): ${[TYPE_LABEL[x.type], [x.town, ...(x.also || [])].join("/"), x.ages ? `ages ${x.ages}` : "", x.sched || ""].filter(Boolean).join("; ")}. ${x.d || ""}${x.site ? ` Website: ${x.site}` : ""}${x.fb ? ` Facebook: ${x.fb}` : ""}`.trim();
  const towns = TOWNS.filter(([, t]) => townHasPage(all, t));
  return `# CenTex Homeschool Hub

> A free directory of homeschool co-ops, support groups, classes, tutors, microschools and homeschool-friendly activities in Central Texas (Austin, Leander, Cedar Park, Liberty Hill, Round Rock, Pflugerville, Georgetown, Hutto, Dripping Springs, Wimberley, Kyle and the Bastrop area), plus a homeschool event calendar, Texas homeschool law basics and TEFA (Texas Education Freedom Accounts) news.

Key facts: Texas homeschools are legally private schools; there is no state registration, testing or teacher-certification requirement. Families withdrawing from public school send a written withdrawal letter. Details and sources: ${SITE}/resources

## Main pages
- [Directory of homeschool groups, co-ops, classes and microschools](${SITE}/directory)
- [Homeschool-friendly activities and field trips](${SITE}/activities)
- [Homeschool calendar: open houses, deadlines, homeschool days](${SITE}/calendar)
- [How to homeschool in Texas: law, getting started, TEFA, FAQ](${SITE}/resources)
- [Texas homeschool news](${SITE}/news)
- [Texas history for homeschoolers](${SITE}/texas-history)
- [TEFA for homeschoolers: amounts, approved expenses, 2027–28 application window](${SITE}/tefa)
- [Texas homeschool law in plain language, including 2025 changes](${SITE}/texas-homeschool-law)

## By town
${towns.map(([s, t]) => `- [Homeschooling in ${t.replace(" area", "")}, TX](${SITE}/homeschool/${s})`).join("\n")}

## By type
${Object.entries(TOPICS).map(([s, t]) => `- [${t.h1}](${SITE}/homeschool/${s})`).join("\n")}

## Upcoming events (next 60 days)
${ev.length ? ev.map((e) => `- ${e.event_date}${e.event_time ? " " + e.event_time : ""}: ${e.link ? `[${e.title}](${e.link})` : e.title}${e.place || e.town ? ` (${[e.place, e.town].filter(Boolean).join(", ")})` : ""}${e.host ? `, hosted by ${e.host}` : ""}`).join("\n") : "- See " + SITE + "/calendar"}

## Directory listings
${TYPE_ORDER.map((t) => { const g = all.filter((x) => x.type === t).sort((a, b) => a.n.localeCompare(b.n)); return g.length ? `### ${TYPE_LABEL[t]}\n${g.map(line).join("\n")}` : ""; }).filter(Boolean).join("\n\n")}
`;
}

// ---- One page per listing: /listing/<slug> ----
export async function listingPage(env, slug) {
  const all = await directoryListings(env);
  const x = all.find((l) => l.slug === slug); if (!x) return null;
  const town = x.town || "Central Texas", short = town.replace(" area", ""), label = TYPE_LABEL[x.type] || "Listing";
  let ev = [];
  try { const { results } = await env.DB.prepare("SELECT title, event_date, event_time, town, place, host, link, details FROM events WHERE status='approved' AND event_date >= date('now') AND (slug = ? OR host = ?) ORDER BY event_date LIMIT 8").bind(slug, x.n).all(); ev = results; } catch {}
  let qa = [];
  try { const { results } = await env.DB.prepare("SELECT question, answer FROM questions WHERE slug = ? AND answer IS NOT NULL AND answer != '' AND status != 'hidden' ORDER BY id DESC LIMIT 10").bind(slug).all(); qa = results; } catch {}
  const townSlug = (TOWNS.find(([, t]) => t === x.town) || [])[0];
  const topic = Object.entries(TOPICS).find(([, t]) => t.types.includes(x.type));
  const similar = all.filter((o) => o.slug !== slug && o.type === x.type && (serves(o, town) || (x.also || []).some((t) => serves(o, t)))).slice(0, 6);
  const facts = [["Type", label], ["Town", [x.town, ...(x.also || [])].filter(Boolean).join(", ")], ["Ages", x.ages], ["Schedule", x.sched], ["Days", (x.days || []).join(", ")], ["Approach", (x.tags || []).join(", ")]].filter(([, v]) => v);
  const KIND = { coop: "Homeschool Co-op", micro: "Microschool & Hybrid Homeschool Program", class: "Homeschool Classes", group: "Homeschool Support Group", tutor: "Homeschool Tutoring", activity: "Homeschool Classes & Field Trips" };
  const title = `${x.n} in ${short}, TX: ${KIND[x.type] || "Homeschool Listing"} | CenTex Homeschool Hub`;
  const desc = `${x.n} is a ${label.toLowerCase()} in ${short}, Texas${x.ages ? ` for ages ${x.ages}` : ""}. ${x.d || ""}`.slice(0, 300).trim();
  const path = `/listing/${slug}`;
  const body = `<p class="where" style="margin-top:20px"><a href="/directory">Directory</a>${townSlug ? ` › <a href="/homeschool/${townSlug}">${esc(short)}</a>` : ""}</p>
<h1>${esc(x.n)}</h1><p class="lead">${esc(label)} in ${esc(short)}, Texas${x.d ? `. ${esc(x.d)}` : ""}</p>
<div class="card" style="max-width:640px">${facts.map(([k, v]) => `<div><span class="where">${esc(k)}:</span> ${esc(v)}</div>`).join("")}${x.site ? `<div><span class="where">Website:</span> <a href="${esc(x.site)}" rel="noopener">${esc(x.site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a></div>` : ""}${x.fb ? `<div><span class="where">Facebook:</span> <a href="${esc(x.fb)}" rel="noopener">${esc(x.fb.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a></div>` : ""}</div>
<p><a class="cta" href="/directory">See it in the directory</a>${x.site ? `<a class="cta" href="${esc(x.site)}" rel="noopener" style="background:var(--surface);color:var(--oak);border:1px solid var(--line)">Visit their website</a>` : ""}${x.fb ? `<a class="cta" href="${esc(x.fb)}" rel="noopener" style="background:var(--surface);color:var(--oak);border:1px solid var(--line)">Facebook page</a>` : ""}</p>
${ev.length ? `<h2>Upcoming events</h2><div class="grid">${ev.map(eventHtml).join("")}</div>` : ""}
${qa.length ? `<h2>Questions families asked</h2>${qa.map((q) => `<details class="card" style="margin-bottom:8px"><summary><b>${esc(q.question)}</b></summary><p style="margin:6px 0 0">${esc(q.answer)}</p></details>`).join("")}` : ""}
${similar.length ? `<h2>Similar ${esc((TYPE_PLURAL[x.type] || "listings").toLowerCase())} nearby</h2><div class="grid">${similar.map(listingHtml).join("")}</div>` : ""}
<h2>Is this your ${x.type === "activity" ? "business" : "group"}?</h2><p>${x.claimed ? "This listing is managed by its owner." : "This listing comes from public sources and hasn't been claimed yet."} <a href="/leaders.html#${esc(slug)}">Claim it for free</a> to update details, post open spots and add events.${topic ? ` Browse more <a href="/homeschool/${topic[0]}">${esc(topic[1].what)}</a>.` : ""}</p>`;
  const org = { ...orgLd(x), "@id": SITE + path };
  const ldObjs = [org, breadcrumbLd([["Home", "/"], ["Directory", "/directory"], ...(townSlug ? [[`Homeschooling in ${short}`, `/homeschool/${townSlug}`]] : []), [x.n, path]]), ...ev.map(eventLd)];
  if (qa.length) ldObjs.push({ "@type": "FAQPage", mainEntity: qa.map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.answer } })) });
  return shell({ title, desc, path, body, ldObjs });
}

// ---- Standalone guides built from the same text as the Getting started page: /tefa and /texas-homeschool-law ----
// updated = the day the guide's wording last changed. Change it when you edit the guide; leave it out if unsure.
const TEFA_DEADLINE = "2027-03-04", TEFA_EVENT_ID = 55; // the "applications close" event on the calendar
const GUIDES = {
  "tefa": { from: 'id="tefa"', to: 'id="faq"', h1: "TEFA for homeschool families: Texas Education Freedom Accounts explained",
    title: "TEFA for Homeschoolers: $2,000 Texas ESA, Approved Expenses & 2027–28 Applications | CenTex Homeschool Hub",
    desc: "How Texas Education Freedom Accounts (TEFA) work for homeschool families: the $2,000 yearly amount, what you can and can't spend it on, approved providers, and the 2027–28 application window (Dec 8, 2026 – Mar 4, 2027).",
    updated: "2026-12-29", faqMatch: /TEFA|cost/i },
  "texas-homeschool-law": { from: 'id="law"', to: 'id="tefa"', h1: "Texas homeschool law in plain language",
    title: "Texas Homeschool Law 2027: Requirements, Withdrawing & New 2025 Laws (UIL, College) | CenTex Homeschool Hub",
    desc: "What Texas homeschool law requires and what it doesn't: no registration, testing or teaching certificate, how to withdraw from public school, plus the 2025 laws on UIL access (SB 401), college admissions (HB 3041) and the Homeschool Freedom Act (HB 2674).",
    faqMatch: /legal|register|degree|tests|days|diplomas|sports/i },
};
// Deadline reminder signup on /tefa. Uses the calendar's "Remind me" list; hides itself once the window closes.
function tefaReminder() {
  if (new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10) >= TEFA_DEADLINE) return "";
  return `<form id="remind" class="card" style="margin:18px 0;max-width:640px" novalidate><b style="font-size:18px">Get a reminder before the March 4 deadline</b>
<span>We'll email you two weeks before and again the day before, whether you're applying or recertifying.</span>
<span style="display:flex;gap:8px;flex-wrap:wrap"><input id="remind-email" type="email" required maxlength="160" autocomplete="email" placeholder="you@example.com" aria-label="Email" style="flex:1 1 200px;min-width:0;font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink)"><button class="cta" type="submit" style="margin:0;border:0;font:inherit;font-weight:600;cursor:pointer">Remind me</button></span>
<span id="remind-status" role="status"></span><span class="where">Free. You'll also get our monthly newsletter and Monday email with the week's events and a quote. Unsubscribe anytime, and we never share your email.</span></form>
<script>document.getElementById("remind").addEventListener("submit",async function(e){e.preventDefault();var i=document.getElementById("remind-email"),s=document.getElementById("remind-status"),b=this.querySelector("button"),v=i.value.trim();if(!/^\\S+@\\S+\\.\\S+$/.test(v)){s.textContent="Enter a valid email address.";i.focus();return}b.disabled=true;s.textContent="Saving…";try{var r=await fetch("/api/cal/remind",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:${TEFA_EVENT_ID},email:v})}),j=await r.json().catch(function(){return {}});if(r.ok){i.value="";s.textContent="You're set. We'll email you before March 4."}else s.textContent=j.error||"That didn't work. Please try again."}catch(x){s.textContent="That didn't work. Please try again."}b.disabled=false})</script>`;
}
export async function guidePage(env, key) {
  const g = GUIDES[key]; if (!g) return null;
  const html = await (await env.ASSETS.fetch(new Request("https://assets.local/index.html"))).text();
  const a = html.indexOf(`<div class="rsub" ${g.from}`), b = html.indexOf(`<div class="rsub" ${g.to}`, a + 10);
  if (a < 0 || b < 0) return null;
  let sec = html.slice(a, b).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<button[\s\S]*?<\/button>/gi, "");
  sec = sec.replace(/<h3>/, "<h2>").replace(/<\/h3>/, "</h2>");
  const fa = html.indexOf('<div class="faq">'), fb = html.indexOf("</div>", fa);
  const qa = fa > 0 ? [...html.slice(fa, fb).matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].filter((m) => g.faqMatch.test(m[1])) : [];
  const plain = (t) => t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const path = "/" + key;
  const body = `<p class="where" style="margin-top:20px"><a href="/resources">Getting started</a> › ${esc(key === "tefa" ? "TEFA" : "Texas homeschool law")}</p>
<h1>${esc(g.h1)}</h1>
${key === "tefa" ? tefaReminder() : ""}<div class="guide">${sec}</div>
${qa.length ? `<h2>Common questions</h2>${qa.map((m) => `<details class="card" style="margin-bottom:8px"><summary><b>${m[1]}</b></summary><p style="margin:6px 0 0">${m[2]}</p></details>`).join("")}` : ""}
<h2>Find your people</h2><p>Browse <a href="/directory">co-ops, microschools, classes and groups</a> near you, check the <a href="/calendar">homeschool calendar</a>, or read <a href="${key === "tefa" ? "/texas-homeschool-law" : "/tefa"}">${key === "tefa" ? "Texas homeschool law in plain language" : "how TEFA works for homeschoolers"}</a>.</p>
<p class="where">General information, not legal or financial advice. Rules can change, so check the official sources linked above.</p>`;
  const ldObjs = [{ "@type": "WebPage", name: g.title, description: g.desc, url: SITE + path, dateModified: g.updated, about: { "@type": "State", name: "Texas" } },
    breadcrumbLd([["Home", "/"], ["Getting started", "/resources"], [key === "tefa" ? "TEFA" : "Texas homeschool law", path]])];
  if (qa.length) ldObjs.push({ "@type": "FAQPage", mainEntity: qa.map((m) => ({ "@type": "Question", name: plain(m[1]), acceptedAnswer: { "@type": "Answer", text: plain(m[2]) } })) });
  return shell({ title: g.title, desc: g.desc, path, body, ldObjs });
}
