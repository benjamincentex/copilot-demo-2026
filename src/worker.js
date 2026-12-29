import { quoteForDate } from "./quotes.js";
import { appPageExtras, landingPage, listingPage, guidePage, sitemap, llmsTxt } from "./seo.js";
// CenTex Homeschool Hub — API for the directory site.
// Static pages are served from /public; everything under /api/ runs here.
//
// Who can do what:
// - Anyone: browse, take the quiz, sign up for the newsletter or alerts, suggest a listing.
// - Group leaders: sign in with a one-time code sent to their email. Once the site owner
//   approves their claim to a listing, they can update it themselves and changes go live.
// - Site owner: /api/admin/* only answers when the signed-in session (one-time code sent to
//   that inbox) belongs to an address listed in ADMIN_EMAIL.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
const bad = (message, status = 400) => json({ error: message }, status);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clip = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const AVAIL = new Set(["open", "waitlist", "full", "opens", "unknown"]);
const EVENT_CATS = new Set(["openhouse", "deadline", "public", "activity", "other"]);
const now = () => Date.now();
const SESSION_DAYS = 30, CODE_MINUTES = 10, MAX_CODE_ATTEMPTS = 5, MAX_CODES_PER_15_MIN = 3;

async function body(request) {
  try { return await request.json(); } catch { return null; }
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sixDigitCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, "0");
}

// Never trust a client-supplied header for this: only a real email-code session counts.
async function adminEmail(request, env) {
  const who = ((await leaderEmail(request, env)) || "").toLowerCase();
  const allowed = (env.ADMIN_EMAIL || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  return who && allowed.includes(who) ? who : null;
}

function cookie(request, name) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
async function leaderEmail(request, env) {
  const token = cookie(request, "cth_session");
  if (!token) return null;
  const row = await env.DB.prepare("SELECT email, expires_at FROM sessions WHERE token_hash=?").bind(await sha256(token)).first();
  return row && row.expires_at > now() ? row.email : null;
}

// Sends through Cloudflare Email Service when the EMAIL binding is configured.
// Returns true if sent, false if email sending isn't set up yet.
// ---- Email design: every email shares this branded frame (header picture, serif title, quote, footer) ----
function emailShell(env, inner, preheader = "") {
  const wq = quoteForDate(), QUOTE = [wq.q, wq.a];
  const site = env.SITE_URL || "https://centexhomeschool.org";
  const escH = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const social = [["Facebook", env.FACEBOOK_URL], ["Instagram", env.INSTAGRAM_URL]].filter((x) => x[1]).map(([n, u]) => `<a href="${u}" style="color:#2F5A3D;font-weight:bold;text-decoration:none">${n}</a>`).join(" &nbsp;·&nbsp; ");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only">
<link href="https://fonts.googleapis.com/css2?family=Young+Serif&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:#F8F1E7">${preheader ? `<div style="display:none;max-height:0;overflow:hidden">${escH(preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F1E7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#FFFBF5;border:1px solid #EADCC9;border-radius:16px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;color:#2A2219">
<tr><td style="padding:0;line-height:0"><a href="${site}"><img src="${site}/email/header.jpg" width="600" alt="Families at a park day under a big live oak in the Texas Hill Country" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>
<tr><td style="padding:22px 30px 4px"><span style="font-family:'Young Serif',Georgia,'Times New Roman',serif;font-size:24px;color:#2F5A3D">CenTex Homeschool Hub</span><br><span style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#76675A;font-weight:bold">Homeschool begins here</span></td></tr>
<tr><td style="padding:14px 30px 10px;font-size:16px;line-height:1.65">${inner}</td></tr>
<tr><td style="padding:6px 30px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E3ECE2;border-radius:12px"><tr><td style="padding:16px 20px;font-family:'Young Serif',Georgia,serif;font-size:17px;line-height:1.5;color:#2F5A3D">&ldquo;${QUOTE[0]}&rdquo;<br><span style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#76675A">— ${QUOTE[1]}</span></td></tr></table></td></tr>
<tr><td style="padding:14px 30px 22px;border-top:1px solid #EADCC9;font-size:12.5px;line-height:1.6;color:#76675A">
<a href="${site}/directory" style="color:#2F5A3D;text-decoration:none;font-weight:bold">Directory</a> &nbsp;·&nbsp; <a href="${site}/calendar" style="color:#2F5A3D;text-decoration:none;font-weight:bold">Calendar</a> &nbsp;·&nbsp; <a href="${site}/texas-history" style="color:#2F5A3D;text-decoration:none;font-weight:bold">Texas History</a> &nbsp;·&nbsp; <a href="${site}/news" style="color:#2F5A3D;text-decoration:none;font-weight:bold">News</a>${social ? `<br>Follow us: ${social}` : ""}<br>CenTex Homeschool Hub · ${escH(env.MAILING_ADDRESS || "Central Texas")}</td></tr>
</table></td></tr></table></body></html>`;
}
// Plain-text email -> designed HTML. "Label: https://link" lines become buttons; other links are styled.
function textToHtml(env, text) {
  const escH = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Full URLs become links; so does a bare "centexhomeschool.org" (not part of a URL or an email address).
  const link = (h) => h.replace(/(^|[^"])(https?:\/\/[^\s<"]+[^\s<.,;:!?)"])/g, '$1<a href="$2" style="color:#3546A8">$2</a>')
    .replace(/(?<![\/\w.@-])centexhomeschool\.org(?![\w\/-])/g, '<a href="https://centexhomeschool.org" style="color:#3546A8">centexhomeschool.org</a>');
  // "- Label: https://url" list lines -> the label becomes the link
  const labelLinks = (h) => h.replace(/^(- )?([^\n:<]{3,70}):\s*(https?:\/\/[^\s<]+)$/gm, (m, dash, label, url) => `${dash ? "&bull; " : ""}<a href="${url}" style="color:#3546A8;font-weight:bold">${label}</a>`);
  const paras = String(text).split(/\n{2,}/).map((p) => {
    if (/unsubscribe/i.test(p) && /https?:\/\//.test(p)) {
      const u = p.match(/https?:\/\/\S+/)[0];
      return `<p style="margin:18px 0 0;font-size:12.5px;color:#76675A">${escH(p.replace(/\s*(Unsubscribe( from all emails)?)?:?\s*https?:\/\/\S+/i, "").trim())} <a href="${escH(u)}" style="color:#76675A">Unsubscribe</a></p>`;
    }
    const code = p.match(/code is (\d{6})/i);
    if (code) return `<p style="margin:0 0 6px">Your sign-in code:</p><p style="margin:0 0 18px"><span style="display:inline-block;font-family:'Young Serif',Georgia,serif;font-size:34px;letter-spacing:.18em;color:#2F5A3D;background:#E3ECE2;border-radius:10px;padding:10px 18px">${code[1]}</span></p>`;
    const btn = p.trim().match(/^([^\n:]{3,60}):\s*(https?:\/\/\S+)$/);
    if (btn) return `<p style="margin:6px 0 18px"><a href="${escH(btn[2])}" style="display:inline-block;background:#2F5A3D;color:#FFFBF5;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${escH(btn[1])} &rarr;</a></p>`;
    return `<p style="margin:0 0 14px">${link(labelLinks(escH(p))).replace(/\n/g, "<br>")}</p>`;
  });
  const first = String(text).split("\n").find((l) => l.trim() && !/^hi\b/i.test(l.trim())) || "";
  return emailShell(env, paras.join(""), first.slice(0, 120));
}

async function sendMail(env, to, subject, text, html, opts = {}) {
  // Local testing only: with EMAIL_DEBUG=1 and no email binding, print the email to the dev console.
  if (env.EMAIL_DEBUG === "1" && !env.EMAIL) { console.log(`[email to ${to}] ${subject}\n${text}`); return true; }
  if (!env.EMAIL || typeof env.EMAIL.send !== "function") return false;
  try {
    const owner = (env.ADMIN_EMAIL || "").split(",")[0].trim();
    // Emails that carry a personal unsubscribe link get one-click unsubscribe headers (Gmail/Yahoo look for these).
    const unsub = String(text + (html || "")).match(/https?:\/\/[^\s"<>]+\/api\/unsubscribe\?t=[a-f0-9]+/i);
    const headers = unsub ? { "List-Unsubscribe": `<${unsub[0]}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined;
    await env.EMAIL.send({
      to,
      from: { email: env.MAIL_FROM || "hello@centexhomeschool.org", name: opts.fromName || "CenTex Homeschool Hub" },
      // Replies go to a real person: the other parent for reply emails, otherwise the owner's inbox.
      ...((opts.replyTo || owner) ? { replyTo: opts.replyTo || owner } : {}),
      subject,
      text,
      html: html || textToHtml(env, text),
      ...(headers ? { headers } : {}),
      ...(opts.attachments ? { attachments: opts.attachments } : {}),
    });
    return true;
  } catch (e) {
    // Usually means the domain isn't onboarded to Cloudflare Email Sending yet.
    console.error("Email send failed:", e && e.message);
    try { await env.DB.prepare("INSERT INTO email_errors (to_email, subject, error) VALUES (?,?,?)").bind(String(to).slice(0, 160), String(subject).slice(0, 160), String((e && (e.code ? e.code + ": " : "") + e.message) || e).slice(0, 500)).run(); } catch {}
    return false;
  }
}

// Emails the site owner (first address in ADMIN_EMAIL). Never throws.
async function notifyOwner(env, subject, text) {
  const to = (env.ADMIN_EMAIL || "").split(",")[0].trim();
  if (!to) return;
  try { await sendMail(env, to, subject, text + `\n\nReview it: ${env.SITE_URL || "https://centexhomeschool.org"}/admin.html`); }
  catch (e) { console.error("owner notice failed", e.code, e.message); }
}

// Vendor/leader emails invite the recipient to the newsletter + Monday quotes (skipped if already subscribed).
async function joinBlock(env, email) {
  const e = String(email || "").toLowerCase(); if (!e) return "";
  try {
    const sub = await env.DB.prepare("SELECT 1 FROM subscribers WHERE email=? AND unsubscribed_at IS NULL").bind(e).first();
    if (sub) return "";
    const token = randomToken(16);
    await env.DB.prepare("INSERT INTO join_tokens (token, email) VALUES (?,?)").bind(token, e).run();
    const site = env.SITE_URL || "https://centexhomeschool.org";
    return `Stay in the loop: our monthly newsletter covers open houses, deadlines, homeschool days and Texas law changes, and every Monday we send that week's events for all homeschool families, plus a short quote.\n\nGet the newsletter + Monday events: ${site}/api/join?t=${token}\n\n`;
  } catch (err) { console.error("joinBlock failed", err && err.message); return ""; }
}
function welcomeText(env, token, ref) {
  const site = env.SITE_URL || "https://centexhomeschool.org";
  return `Hi there,\n\nThanks for signing up for the CenTex Homeschool Hub newsletter. Once a month you'll get registration dates coming up, groups with open spots, new listings near you and public homeschool events around Central Texas. And every Monday, you'll get that week's events for all homeschool families, plus a short quote to inspire you.\n\n` +
    `Your Texas Homeschool Starter Checklist: ${site}/checklist.html\n\nWhile you wait for the first issue:\n- Find co-ops and classes near you: ${site}/directory\n- Homeschool-friendly activities: ${site}/activities\n- Take the 5-question quiz to find your fit: ${site}/#fit\n- See open houses and deadlines: ${site}/calendar\n\n` +
    `${shareLine(env, ref)}\n\nThanks,\nBerkli\nCenTex Homeschool Hub\n\nDon't want these emails? Unsubscribe: ${site}/api/unsubscribe?t=${token}`;
}
function simplePage(title, msg, extra = "") {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · CenTex Homeschool Hub</title><body style="font-family:system-ui,sans-serif;background:#F8F1E7;color:#2A2219;padding:48px 16px;text-align:center"><h1 style="font-family:Georgia,serif;font-weight:normal;max-width:620px;margin:0 auto 16px">${msg}</h1>${extra}<p><a href="/" style="color:#3546A8">Back to CenTex Homeschool Hub</a></p></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function alertEmail(listing, town, avail, siteUrl) {
  const status = avail.s === "open" ? "has open spots" : `opens registration${avail.when ? " in " + avail.when : " soon"}`;
  return {
    subject: avail.s === "open" ? `Spots just opened at ${listing}` : `${listing} ${status}`,
    body:
      `Hi there,\n\nYou asked us to let you know when ${listing} in ${town} had room. Good news: they just updated their listing, and it now ${status}.\n\n` +
      `Spots at popular groups go quickly, so reach out soon. See their details and how to join: ${siteUrl}\n\n` +
      `CenTex Homeschool Hub\nYou're getting this because you signed up for alerts about ${listing}. Reply "unsubscribe" to stop.`,
  };
}

// Publish a listing change and, if it opens spots or posts a registration date, alert waiting families.
async function approveSubmission(env, b) {
  const fail = (error, status = 400) => ({ ok: false, error, status });
  const id = Number(b.id); if (!id) return fail("Missing id.");
    const sub = await env.DB.prepare("SELECT * FROM submissions WHERE id=?").bind(id).first();
    if (!sub) return fail("That request is gone.", 404);
    if (sub.status !== "new") return fail("That request was already handled.");
    const n = clip(b.n || sub.name, 140), town = clip(b.town || sub.town, 60);
    const type = ["coop", "group", "class", "micro", "tutor", "activity"].includes(b.type) ? b.type : "";
    if (!n || !town || !type) return fail("Add a name, town and type before publishing.");
    const site = normSite(b.site ?? sub.website); if (clip(b.site ?? sub.website, 300) && !site) return fail("That website doesn't look like a web address, e.g. www.example.com");
    const d = clip(b.d ?? sub.details, 300);
    const tags = String(b.tags || "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6);
    const slug = (n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "listing") + "-" + randomToken(2);
    const data = { n, town, type, tags, days: [], d, site, ages: clip(b.ages, 40) };
    const stamp = new Date().toISOString();
    const stmts = [
      env.DB.prepare("INSERT INTO user_listings (slug, email, data) VALUES (?,?,?)").bind(slug, sub.email, JSON.stringify(data)),
      env.DB.prepare("UPDATE submissions SET status='approved' WHERE id=?").bind(id),
    ];
    if (b.makeOwner) {
      stmts.push(env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(slug, sub.email, sub.contact || "", "submitter", stamp));
      stmts.push(env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO NOTHING").bind(slug, JSON.stringify({ claimed: true }), stamp, "owner"));
    }
    await env.DB.batch(stmts);
    const site0 = env.SITE_URL || "https://centexhomeschool.org";
    let emailed = false;
    try {
      emailed = b.makeOwner
        ? await sendManagerWelcome(env, { to: sub.email, name: sub.contact, listing: n, slug, why: `Good news: ${n} is approved and now listed in the CenTex Homeschool Hub directory, where Central Texas families look for co-ops, classes and activities.` })
        : await sendMail(env, sub.email, `${n} is now live on CenTex Homeschool Hub`,
          `Hi ${sub.contact || "there"},\n\nGood news: ${n} is approved and now listed in the CenTex Homeschool Hub directory, where Central Texas families look for co-ops, classes and activities.\n\n` +
          `Want to keep it up to date yourself? Claim it with this email address and you can update details, mark availability and add events to the community calendar.\n\nClaim your listing: ${site0}/leaders.html#${slug}\n\n` +
          `See your listing: ${site0}/directory?q=${encodeURIComponent(n)}\n\n` + (await joinBlock(env, sub.email)) + `Thanks,\nBerkli\nCenTex Homeschool Hub`);
    } catch (e) { console.error("live email failed", e && e.message); }
    return { ok: true, slug, emailed, name: n };
}
// ---- One-click review from the owner's inbox ----
const TYPE_NAMES = { coop: "Co-op", group: "Support group", class: "Class", micro: "Microschool / hybrid", tutor: "Tutor", activity: "Activity" };
function guessType(t) { t = String(t || "").toLowerCase(); return /co-?op/.test(t) ? "coop" : /microschool|hybrid|academy|university model/.test(t) ? "micro" : /tutor/.test(t) ? "tutor" : /support group|moms group|park day/.test(t) ? "group" : /karate|martial|gym|dance|sport|swim|museum|zoo|farm|art|music|theater|camp|lesson|soccer|baseball|chess|coding|robot/.test(t) ? "activity" : /class/.test(t) ? "class" : "activity"; }
const hEsc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function sendSubmissionReview(env, id) {
  const sub = await env.DB.prepare("SELECT * FROM submissions WHERE id=?").bind(id).first(); if (!sub) return;
  const to = (env.ADMIN_EMAIL || "").split(",")[0].trim(); if (!to) return;
  const site = env.SITE_URL || "https://centexhomeschool.org";
  const isAdd = !/claim|correct|event/i.test(sub.kind || "");
  let dupes = []; try { dupes = JSON.parse(sub.dupes || "[]"); } catch {}
  const rows = [["Request", sub.kind || "Suggestion"], ["Name", sub.name], ["Town", sub.town], ["Website", sub.website], ["Contact", sub.contact], ["Email", sub.email], ["Availability", sub.availability], ["Registration opens", sub.registration_opens], ["Details", sub.details], ["Submitted", String(sub.created_at || "").slice(0, 16) + " UTC"]].filter((r) => r[1]);
  const table = `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:15px;margin:8px 0 16px">${rows.map(([k, v]) => `<tr><td style="padding:7px 12px 7px 0;color:#76675A;vertical-align:top;white-space:nowrap;border-top:1px solid #E8DCCB">${k}</td><td style="padding:7px 0;vertical-align:top;border-top:1px solid #E8DCCB">${k === "Website" ? `<a href="${hEsc(/^https?:/i.test(v) ? v : "https://" + v)}" style="color:#3546A8">${hEsc(v)}</a>` : k === "Email" ? `<a href="mailto:${hEsc(v)}" style="color:#3546A8">${hEsc(v)}</a>` : hEsc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>`;
  const dupeHtml = dupes.length ? `<div style="background:#FBF0DA;border:1px solid #D9A441;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:14.5px"><b style="color:#8A5A12">⚠ Possible duplicate. Check before approving:</b><br>${dupes.map((d) => `• ${hEsc(d.name)}${d.town ? " (" + hEsc(d.town) + ")" : ""}: ${hEsc(d.why)}, ${d.where === "directory" ? "already in the directory" : hEsc(d.where)}`).join("<br>")}</div>` : (isAdd ? `<p style="margin:0 0 16px;color:#2F5A3D;font-size:14.5px">✓ No duplicates found.</p>` : "");
  const btn = (label, href, bg, fg, border) => `<a href="${href}" style="display:inline-block;background:${bg};color:${fg};border:2px solid ${border};font-weight:bold;font-size:16px;text-decoration:none;padding:12px 22px;border-radius:10px;margin:0 8px 8px 0">${label}</a>`;
  const u = (a) => `${site}/api/review?t=${sub.review_token}&a=${a}`;
  const actions = isAdd
    ? btn("✓ Approve and publish", u("approve"), "#2F5A3D", "#FFFBF5", "#2F5A3D") + btn("✕ Reject", u("reject"), "#FFFBF5", "#8A2E1F", "#8A2E1F")
    : btn("✓ Mark handled", u("handled"), "#2F5A3D", "#FFFBF5", "#2F5A3D") + btn("Dismiss", u("reject"), "#FFFBF5", "#8A2E1F", "#8A2E1F");
  const inner = `<h2 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;margin:0 0 4px">${hEsc(sub.kind || "New request")}: ${hEsc(sub.name)}</h2>
    <p style="margin:0 0 6px;color:#76675A">Here's everything they sent. ${isAdd ? "Approving publishes it to the directory right away and emails them that it's live." : ""}</p>${table}${dupeHtml}<div>${actions}</div>
    <p style="margin:10px 0 0;font-size:13px;color:#76675A">Each button opens a page where you can check the details${isAdd ? ", adjust the type or town," : ""} and confirm with one more click. You can also review everything on your <a href="${site}/admin.html" style="color:#3546A8">owner page</a>.</p>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n") + (dupes.length ? `\n\nPossible duplicate: ${dupes.map((d) => d.name + " (" + d.why + ")").join("; ")}` : "") + `\n\n${isAdd ? "Approve and publish" : "Mark handled"}: ${u(isAdd ? "approve" : "handled")}\nReject: ${u("reject")}`;
  await sendMail(env, to, `New request: ${sub.kind || "Suggestion"} — ${sub.name}${dupes.length ? " (possible duplicate)" : ""}`, text, emailShell(env, inner, `Review ${sub.name}: approve or reject`), { replyTo: sub.email });
}
function reviewPage(title, body) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${hEsc(title)} · CenTex Homeschool Hub</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#F8F1E7;color:#2A2219;margin:0;padding:28px 16px}main{max-width:640px;margin:0 auto;background:#FFFBF5;border:1px solid #E8DCCB;border-radius:16px;padding:22px}h1{font-family:Georgia,serif;font-weight:normal;font-size:26px;margin:0 0 6px}p{line-height:1.5}.muted{color:#76675A;font-size:14px}label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:#76675A}input,select,textarea{font:inherit;font-size:15px;padding:8px 10px;border:1px solid #E8DCCB;border-radius:8px;background:#F8F1E7;color:#2A2219}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.full{grid-column:1/-1}.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}button{font:inherit;font-weight:700;font-size:16px;border-radius:10px;padding:12px 20px;cursor:pointer}.ok{background:#2F5A3D;color:#FFFBF5;border:2px solid #2F5A3D}.no{background:#FFFBF5;color:#8A2E1F;border:2px solid #8A2E1F}.warn{background:#FBF0DA;border:1px solid #D9A441;border-radius:10px;padding:10px 12px;font-size:14px}table{width:100%;border-collapse:collapse;font-size:15px}td{padding:6px 10px 6px 0;border-top:1px solid #E8DCCB;vertical-align:top}td:first-child{color:#76675A;white-space:nowrap}a{color:#3546A8}@media(max-width:560px){.grid{grid-template-columns:1fr}}</style>
<main>${body}<p class="muted" style="margin-top:18px"><a href="/admin.html">Owner page</a> · <a href="/">CenTex Homeschool Hub</a></p></main></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
// One acceptance email for anyone who now manages a listing (approved request, approved claim, or added by the owner).
async function sendManagerWelcome(env, { to, name, listing, slug, why }) {
  const site = env.SITE_URL || "https://centexhomeschool.org";
  return sendMail(env, to, `You're approved: manage ${listing} on CenTex Homeschool Hub`,
    `Hi ${name || "there"},\n\n${why} You can now manage the listing yourself.\n\n` +
    `Manage your listing: ${site}/leaders.html#${slug}\n\n` +
    `How to get back to it anytime:\n- On our site, find ${listing} in the directory. While you're signed in with this email address, it shows a "Manage your listing" link.\n- Or go to ${site}/leaders.html and sign in with this email address. We'll email you a 6-digit code, so there's no password to remember.\n\n` +
    `What you can update: availability (open spots, waitlist or full), when registration opens, ages, schedule, cost, website, description, faith and approach tags, and Spanish-speaking. You can also add events like open houses, info sessions and deadlines to the community calendar.\n\n` +
    `When you mark open spots or post a registration date, families waiting on you get an email right away.\n\n` +
    `See your listing: ${site}/directory?q=${encodeURIComponent(listing)}\n\n` +
    (await joinBlock(env, to)) + `Thanks,\nBerkli\nCenTex Homeschool Hub`);
}
async function isUnpublished(env, slug) {
  const r = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
  try { return !!(r && JSON.parse(r.data).hidden); } catch { return false; }
}
const UNPUB_MSG = "This listing was taken off the directory by CenTex Homeschool Hub, so it can't be edited. Use Contact us at the bottom of any page if you think that's a mistake.";
async function publishListing(env, slug, listing, town, fields, updatedBy) {
  const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
  const prev = prevRow ? JSON.parse(prevRow.data) : {};
  const stamp = new Date().toISOString();
  const merged = { ...prev, ...fields, claimed: true };
  if (fields.avail) merged.availAt = stamp; // when the group last confirmed availability
  await env.DB.prepare(
    "INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by"
  ).bind(slug, JSON.stringify(merged), stamp, updatedBy).run();

  const av = fields.avail || {}, was = prev.avail || {};
  let alerted = 0;
  if ((av.s === "open" || av.s === "opens") && (av.s !== was.s || (av.when || "") !== (was.when || ""))) {
    const { results } = await env.DB.prepare("SELECT DISTINCT email FROM alerts WHERE listing_slug=?").bind(slug).all();
    const mail = alertEmail(listing, town, av, env.SITE_URL || "https://centexhomeschool.org");
    for (const r of results) {
      let sent = false;
      try { sent = await sendMail(env, r.email, mail.subject, mail.body); } catch (e) { console.error("alert send failed", e.code, e.message); }
      await env.DB.prepare("INSERT INTO outbox (to_email, listing, kind, subject, body, status, sent_at) VALUES (?,?,?,?,?,?,?)")
        .bind(r.email, listing, av.s === "open" ? "opening" : "registration", mail.subject, mail.body, sent ? "sent" : "queued", sent ? stamp : null).run();
      alerted++;
    }
  }
  return alerted;
}

// Paid plans (Featured listing, paid job posts) are off until PAID_PLANS is set to "1" on the Worker.
const paidOn = (env) => env.PAID_PLANS === "1";

// Free listings get a 75-character description; Featured listings get up to 2,000.
const DESC_FREE = 75, DESC_FEATURED = 2000;
const SPOTLIGHT_MONTHS = 6; // Featured perk: a newsletter spotlight twice a year
const FREE_EVENT_LIMIT = 2; // upcoming calendar events per free listing (Featured: unlimited)
// "www.example.com" or "example.com/page" -> "https://www.example.com". Returns "" if it isn't a usable web address.
function normSite(v) {
  let u = String(v || "").trim(); if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  return /^https?:\/\/[^\s\/.]+\.[^\s]+$/i.test(u) ? u.slice(0, 300) : "";
}
// Facebook pages live in their own field (fb); a Facebook link typed into "Website" is moved there.
const isFbUrl = (u) => /^https?:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)\//i.test(String(u || "") + "/");
function normFb(v) { const u = normSite(v); return u && isFbUrl(u) ? u : ""; }
const FAITHS = ["Christian","Catholic","Orthodox Christian","Latter-day Saint","Jewish","Muslim","Interfaith","Secular"];
function cleanFields(f, dMax = DESC_FREE) {
  f = f || {};
  const fields = {};
  for (const [k, n] of [["d", dMax], ["ages", 40], ["sched", 80], ["cost", 80], ["members", 120]]) { const v = clip(f[k], n); if (v) fields[k] = v; }
  // Website and Facebook page: sent as strings, so an empty one clears it.
  if (typeof f.site === "string") fields.site = normSite(clip(f.site, 300));
  if (typeof f.fb === "string") fields.fb = normFb(clip(f.fb, 300));
  if (fields.site && isFbUrl(fields.site)) { if (!fields.fb) fields.fb = fields.site; fields.site = ""; }
  if (typeof f.littles === "boolean") fields.littles = f.littles;
  if (typeof f.spanish === "boolean") fields.spanish = f.spanish;
  // Approach tags vendors may set: one faith stance, plus Classical and STEM.
  if (typeof f.faith === "string") fields.faith = FAITHS.includes(f.faith) ? f.faith : "";
  if (typeof f.classical === "boolean") fields.classical = f.classical;
  if (typeof f.stem === "boolean") fields.stem = f.stem;
  const a = f.avail || {};
  fields.avail = { s: AVAIL.has(a.s) ? a.s : "unknown", when: clip(a.when, 40) };
  return fields;
}


// ---------- community helpers ----------
const PHONE_RE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const EMAIL_IN_TEXT_RE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
function privacyProblem(text) {
  if (PHONE_RE.test(text)) return "Please leave out phone numbers. Families reach each other through the site.";
  if (EMAIL_IN_TEXT_RE.test(text)) return "Please leave out email addresses. Families reach each other through the site.";
  return null;
}
async function profileOf(env, email) {
  return env.DB.prepare("SELECT name, town FROM profiles WHERE email=?").bind(email).first();
}


// ---------- moderation: every post is screened when it's submitted ----------
// hold = hidden until the owner approves it; flag = goes live, owner reviews it.
const MOD_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const STRONG_PROFANITY_RE = /\b(f+u+c+k\w*|sh[i1]t\w*|b[i1]tch\w*|a+ss+hole\w*|bastard\w*|c+u+n+t\w*|d[i1]ck(head)?s?|piss(ed)?\b|slut\w*|wh[o0]re\w*|retard\w*|motherf\w*)/i;
const ADDRESS_RE = /\b\d{2,6}\s+(?:[A-Z][a-z]+\s){1,3}(?:St|Street|Dr|Drive|Ave|Avenue|Rd|Road|Ln|Lane|Blvd|Ct|Court|Way|Cv|Cove|Trl|Trail|Pkwy|Cir|Circle)\b/;
const CHILD_NAME_RE = /\b(?:[Mm]y|[Oo]ur)\s+(?:\d+[- ]year[- ]old\s+)?(?:son|daughter|kid|child|boy|girl|kiddo|twins?)\s*,?\s+(?:is\s+)?(?:named\s+|called\s+)?[A-Z][a-z]{2,}/;
const SOCIAL_RE = /(instagram\.com|tiktok\.com|snapchat|@[a-z0-9_.]{3,}\b)/i;
const MOD_PROMPT = `You review posts on a community website for Central Texas homeschool families (parents, schools, tutors). Classify the user's post. Answer only with JSON.
Set each field to true only if it clearly applies:
- child_sensitive: details that could identify or locate a specific child: a child's full name; a first name together with age, school, town, schedule or photo; where a child will be and when; home address; a child's social media; a child's medical, behavioral or custody details tied to an identifiable child. General ages ("kids 7 and 10") or a first name alone is NOT child_sensitive.
- inappropriate: profanity, sexual content, slurs, or content unsuitable for a family site.
- hostility: insults, threats, harassment, or attacks on a person, family, school or group.
- drama: gossip, accusations, public complaints or call-outs about a named person or group, or an argumentative tone likely to start conflict.
- spam: unrelated advertising, scams, or links to unrelated products.
Also give "reason": one short sentence explaining any true field, or "" if none.`;
const MOD_SCHEMA = { type: "object", properties: { child_sensitive: { type: "boolean" }, inappropriate: { type: "boolean" }, hostility: { type: "boolean" }, drama: { type: "boolean" }, spam: { type: "boolean" }, reason: { type: "string" } }, required: ["child_sensitive", "inappropriate", "hostility", "drama", "spam", "reason"] };
const MOD_LABELS = { child_sensitive: "Child-sensitive information", inappropriate: "Inappropriate language", hostility: "Hostility", drama: "Drama", spam: "Spam", unscreened: "Couldn't be screened automatically" };

async function screenText(env, text) {
  const cats = new Set(), reasons = [];
  if (STRONG_PROFANITY_RE.test(text)) { cats.add("inappropriate"); reasons.push("Contains profanity."); }
  if (ADDRESS_RE.test(text)) { cats.add("child_sensitive"); reasons.push("Looks like it includes a street address."); }
  if (CHILD_NAME_RE.test(text)) { cats.add("child_sensitive"); reasons.push("Names a child."); }
  if (SOCIAL_RE.test(text)) { cats.add("child_sensitive"); reasons.push("Includes a social media handle or link."); }
  let aiOk = false;
  if (env.AI && typeof env.AI.run === "function") {
    try {
      const out = await env.AI.run(MOD_MODEL, {
        messages: [{ role: "system", content: MOD_PROMPT }, { role: "user", content: String(text).slice(0, 3000) }],
        response_format: { type: "json_schema", json_schema: MOD_SCHEMA }, max_tokens: 200, temperature: 0,
      });
      let r = out && out.response; if (typeof r === "string") r = JSON.parse(r);
      if (r && typeof r === "object") {
        aiOk = true;
        for (const k of ["child_sensitive", "inappropriate", "hostility", "drama", "spam"]) if (r[k] === true) cats.add(k);
        if (r.reason && [...cats].length) reasons.push(String(r.reason).slice(0, 300));
      }
    } catch (e) { console.error("moderation AI failed", e && e.message); }
  }
  if (!aiOk && !cats.size) cats.add("unscreened");
  const block = ["child_sensitive", "inappropriate", "hostility", "drama", "spam"].some((c) => cats.has(c));
  return { action: block ? "hold" : cats.size ? "flag" : "ok", categories: [...cats], reason: reasons.join(" ") };
}

async function recordFlag(env, kind, itemId, res, text, email, name) {
  if (res.action === "ok") return;
  try {
    await env.DB.prepare("INSERT INTO moderation_flags (kind, item_id, action, categories, reason, excerpt, email, name) VALUES (?,?,?,?,?,?,?,?)")
      .bind(kind, itemId || 0, res.action, res.categories.join(","), res.reason || "", String(text).slice(0, 600), email || "", name || "").run();
  } catch (e) { console.error("recordFlag failed", e && e.message); }
}
// Blocked posts are never published. The poster is asked to rewrite; the attempt is logged for the owner.
function blockMsg(mod) {
  const c = new Set(mod.categories);
  if (c.has("child_sensitive")) return "This can't be posted as written. To protect kids' privacy, please leave out children's names, addresses, schools, schedules and social media, then try again.";
  if (c.has("spam")) return "This can't be posted. Please keep posts about homeschooling in Central Texas.";
  return "This can't be posted as written. Please keep it kind, family-friendly and focused on homeschooling, then try again.";
}

// Sends approved ("queued") claim invites, oldest first, up to the daily limit (counted over the last 24 hours).
// ---- Facebook page posts ----
// Approved posts go out one per day from 9 a.m. Central on their date, but only when FB_PAGE_ID and the
// FB_PAGE_TOKEN secret are set. Until then the owner copies approved posts to Facebook from the owner console.
const fbReady = (env) => !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN);
async function postApprovedSocial(env) {
  if (!fbReady(env)) return 0;
  const ct = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Chicago" }));
  if (ct.getHours() < 9) return 0;
  const today = `${ct.getFullYear()}-${String(ct.getMonth() + 1).padStart(2, "0")}-${String(ct.getDate()).padStart(2, "0")}`;
  const done = await env.DB.prepare("SELECT 1 FROM social_posts WHERE status IN ('posted','posting') AND substr(posted_at,1,10) = ?").bind(new Date().toISOString().slice(0, 10)).first();
  if (done) return 0;
  const p = await env.DB.prepare("SELECT * FROM social_posts WHERE status='approved' AND post_on <= ? ORDER BY post_on, id LIMIT 1").bind(today).first();
  if (!p) return 0;
  const lock = await env.DB.prepare("UPDATE social_posts SET status='posting', posted_at=datetime('now') WHERE id=? AND status='approved'").bind(p.id).run();
  if (!lock.meta.changes) return 0;
  try {
    const form = new URLSearchParams({ message: p.text, access_token: env.FB_PAGE_TOKEN });
    if (p.link) form.set("link", p.link);
    const r = await fetch(`https://graph.facebook.com/v21.0/${env.FB_PAGE_ID}/feed`, { method: "POST", body: form });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.id) throw new Error((out.error && out.error.message) || `HTTP ${r.status}`);
    await env.DB.prepare("UPDATE social_posts SET status='posted', fb_id=?, posted_at=datetime('now') WHERE id=?").bind(out.id, p.id).run();
    return 1;
  } catch (e) {
    await env.DB.prepare("UPDATE social_posts SET status='failed', error=? WHERE id=?").bind(String(e.message || e).slice(0, 300), p.id).run();
    await notifyOwner(env, "A Facebook post didn't go out", `Facebook refused today's post: ${String(e.message || e).slice(0, 300)}\n\nIt's marked "Didn't post" in the owner console. You can post it by hand or reconnect the Page.`);
    return 0;
  }
}

// Sends a small batch per call (Cloudflare limits how many database and email calls one run can make).
async function sendQueuedInvites(env, batch = 8) {
  const perDay = Math.max(1, Number(env.INVITES_PER_DAY) || 25);
  const done = await env.DB.prepare("SELECT COUNT(*) AS n FROM claim_invites WHERE status IN ('sent','sending') AND sent_at > datetime('now','-1 day')").first();
  const room = Math.min(batch, Math.max(0, perDay - (done.n || 0)));
  // Follow-ups (rows with a send_after date) are dropped if the group has claimed or opted out since they were written.
  await env.DB.prepare("UPDATE claim_invites SET status='discarded' WHERE status='queued' AND send_after IS NOT NULL AND (slug IN (SELECT slug FROM claims) OR slug IN (SELECT slug FROM listing_owners) OR lower(to_email) IN (SELECT lower(email) FROM outreach_optout))").run();
  // send_after (UTC) holds approved emails until their start date.
  const { results } = await env.DB.prepare("SELECT * FROM claim_invites WHERE status='queued' AND (send_after IS NULL OR send_after <= datetime('now')) ORDER BY id LIMIT ?").bind(room).all();
  const owner = (env.ADMIN_EMAIL || "").split(",")[0].trim(); let sent = 0; const failed = [];
  for (const r of results) {
    // Claim the row first so overlapping runs can't send twice.
    const lock = await env.DB.prepare("UPDATE claim_invites SET status='sending', sent_at=datetime('now') WHERE id=? AND status='queued'").bind(r.id).run();
    if (!lock.meta.changes) continue;
    const ok = await sendMail(env, r.to_email, r.subject, r.body, null, { replyTo: owner, fromName: "Berkli at CenTex Homeschool Hub" });
    if (!ok) {
      // Usually means email sending can't reach outside addresses yet. Put it back and stop, so nothing in the queue is used up.
      await env.DB.prepare("UPDATE claim_invites SET status='queued', sent_at=NULL WHERE id=?").bind(r.id).run();
      failed.push(r.listing); break;
    }
    await env.DB.prepare("UPDATE claim_invites SET status='sent', sent_at=datetime('now') WHERE id=?").bind(r.id).run();
    sent++;
  }
  const left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM claim_invites WHERE status='queued'").first()).n || 0;
  let error = "";
  if (failed.length) { try { const e = await env.DB.prepare("SELECT error FROM email_errors ORDER BY id DESC LIMIT 1").first(); error = (e && e.error) || ""; } catch {} }
  return { sent, failed, left, perDay, error };
}
// ---- Claim invites: drafts are queued in claim_invites; the owner gets one review email and sends them with one click ----
async function claimInviteDigest(env) {
  const to = (env.ADMIN_EMAIL || "").split(",")[0].trim(); if (!to) return;
  const { results } = await env.DB.prepare("SELECT * FROM claim_invites WHERE status='draft' AND notified_at IS NULL ORDER BY id").all();
  if (!results.length) return;
  const site = env.SITE_URL || "https://centexhomeschool.org";
  for (const token of [...new Set(results.map((r) => r.token))]) {
    const rows = results.filter((r) => r.token === token);
    const inner = `<h2 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;margin:0 0 6px">${rows.length} claim invite${rows.length > 1 ? "s" : ""} ready to send</h2>
      <p style="margin:0 0 14px;color:#76675A">Nothing has gone out yet. Each one invites a group to claim its listing. They'll come from "Berkli at CenTex Homeschool Hub" and replies come to you.</p>
      <p style="margin:0 0 18px"><a href="${site}/api/invites?t=${token}" style="display:inline-block;background:#2F5A3D;color:#FFFBF5;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Review and send</a></p>
      ${rows.map((r) => `<div style="border-top:1px solid #E8DCCB;padding:12px 0"><b>${hEsc(r.listing)}</b><br><span style="color:#76675A;font-size:14px">To ${hEsc(r.to_email)} · ${hEsc(r.subject)}</span></div>`).join("")}`;
    const ok = await sendMail(env, to, `Review ${rows.length} claim invite${rows.length > 1 ? "s" : ""} before they go out`, `${rows.length} claim invites are ready. Review and send: ${site}/api/invites?t=${token}`, emailShell(env, inner, "Nothing has gone out yet"));
    if (ok) await env.DB.prepare("UPDATE claim_invites SET notified_at=datetime('now') WHERE token=? AND status='draft'").bind(token).run();
  }
}
const routes = {
  // ---------- public ----------
  "GET /api/listings": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT slug, data FROM listing_overrides").all();
    const out = {};
    for (const r of results) { try { out[r.slug] = JSON.parse(r.data); } catch {} }
    const { results: seenRows } = await env.DB.prepare("SELECT slug, s, when_text, source, source_url, checked_at FROM seen_avail").all();
    const seen = Object.fromEntries(seenRows.map((r) => [r.slug, { s: r.s, when: r.when_text || "", source: r.source, url: r.source_url, at: r.checked_at }]));
    const { results: made } = await env.DB.prepare("SELECT slug, data FROM user_listings WHERE status='live' ORDER BY created_at").all();
    const custom = [];
    for (const r of made) { try { custom.push({ ...JSON.parse(r.data), slug: r.slug }); } catch {} }
    return json({ overrides: out, custom, seen });
  },

  "POST /api/submissions": async (req, env) => {
    const b = await body(req); if (!b) return bad("Invalid request.");
    const name = clip(b.name, 140), email = clip(b.email, 160);
    if (!name) return bad("Add the group or business name.");
    if (!EMAIL_RE.test(email)) return bad("Add a valid email address.");
    let dupes = [];
    if (/listing/i.test(clip(b.kind, 60)) || !b.kind) { try { dupes = await findDuplicates(env, { name, site: clip(b.website, 300), town: clip(b.town, 60) }); } catch (e) { console.error("dupe check failed", e && e.message); } }
    const reviewToken = randomToken(16);
    const ins = await env.DB.prepare(
      "INSERT INTO submissions (kind, name, town, website, contact, email, details, availability, registration_opens, dupes, review_token) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(clip(b.kind, 60), name, clip(b.town, 60), clip(b.website, 300), clip(b.contact, 80), email, clip(b.details, 2000),
      AVAIL.has(b.availability) ? b.availability : "", clip(b.registrationOpens, 40), dupes.length ? JSON.stringify(dupes) : null, reviewToken).run();
    try { await sendSubmissionReview(env, ins.meta.last_row_id); } catch (e) { console.error("review email failed", e && e.message); }
    // Let the submitter know we got it.
    try {
      const site = env.SITE_URL || "https://centexhomeschool.org";
      await sendMail(env, email, `We got your listing for ${name}`,
        `Hi ${clip(b.contact, 80) || "there"},\n\nThanks for adding ${name} to CenTex Homeschool Hub. Your listing is in our review queue. We review every listing by hand, usually within a couple of days, and we'll reach out if we have any questions.\n\n` +
        `Once it's up, you can claim it to keep your details, availability and event dates current. Families who tap "Notify me" get an email the moment you open spots.\n\nSee the directory: ${site}/directory\n\n` +
        (await joinBlock(env, email)) + `Thanks,\nBerkli\nCenTex Homeschool Hub`);
    } catch (e) { console.error("submission receipt failed", e && e.message); }
    return json({ ok: true });
  },

  // Footer "Contact us": goes to the site owner, reply goes straight back to the sender.
  "POST /api/contact": async (req, env) => {
    const b = await body(req); if (!b) return bad("Invalid request.");
    if (b.hp) return json({ ok: true }); // bot trap
    const email = clip(b.email, 160).toLowerCase(), message = clip(b.message, 2000);
    if (!EMAIL_RE.test(email)) return bad("Add a valid email address.");
    if (message.length < 5) return bad("Write a short message.");
    const ip = req.headers.get("cf-connecting-ip") || "";
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_messages WHERE (email=? OR ip=?) AND created_at > datetime('now','-1 hour')").bind(email, ip).first();
    if (recent.n >= 5) return bad("Thanks! We've got your messages. We'll be in touch soon.");
    await env.DB.prepare("INSERT INTO contact_messages (email, message, page, ip) VALUES (?,?,?,?)").bind(email, message, clip(b.page, 100), ip).run();
    const to = (env.ADMIN_EMAIL || "").split(",")[0].trim();
    if (to) { try { await sendMail(env, to, `Contact form: message from ${email}`,
      `${email} wrote (from ${clip(b.page, 100) || "the site"}):\n\n${message}\n\nJust reply to this email to answer them.`, null, { replyTo: email }); } catch (e) { console.error("contact email failed", e && e.message); } }
    return json({ ok: true });
  },

  // One click from the group's published contact address approves the claim.
  "GET /api/invites": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    const { results } = t ? await env.DB.prepare("SELECT * FROM claim_invites WHERE token=? ORDER BY id").bind(t).all() : { results: [] };
    if (!results.length) return reviewPage("Claim invites", `<h1>That link has expired</h1>`);
    const drafts = results.filter((r) => r.status === "draft"), done = results.filter((r) => r.status !== "draft" && r.status !== "discarded");
    return reviewPage("Claim invites", `<h1>Claim invites</h1>
      <p class="muted">${drafts.length ? `${drafts.length} ready to send. Untick any you don't want to send yet. Each goes from "Berkli at CenTex Homeschool Hub" with replies to your inbox.` : "Nothing left to send in this batch."}</p>
      ${done.length ? `<p>${done.map((r) => `${r.status === "sent" ? "✓" : r.status === "queued" ? "⏳" : "⚠"} ${hEsc(r.listing)}: ${r.status === "sent" ? "sent " + hEsc(String(r.sent_at || "").slice(0, 16)) + " UTC" : r.status === "queued" ? "approved, waiting for its day (25 go out daily" + (r.send_after ? ", starting " + hEsc(String(r.send_after).slice(0, 10)) : "") + ")" : "didn't send"}`).join("<br>")}</p>` : ""}
      ${drafts.length ? `<form method="post" action="/api/invites"><input type="hidden" name="t" value="${t}">
      ${drafts.map((r) => `<details style="border-top:1px solid #E8DCCB;padding:10px 0"><summary style="cursor:pointer"><label style="display:inline-flex;gap:8px;align-items:center"><input type="checkbox" name="id" value="${r.id}" checked style="width:auto"> <b>${hEsc(r.listing)}</b></label> <span class="muted">· ${hEsc(r.to_email)}</span></summary>
        ${r.send_after ? `<p class="muted" style="margin:8px 0 4px">Won't send before ${hEsc(String(r.send_after).slice(0, 10))}</p>` : ""}<p class="muted" style="margin:8px 0 4px">Subject: ${hEsc(r.subject)}</p><pre style="white-space:pre-wrap;font:inherit;background:#F8F1E7;border-radius:10px;padding:12px;margin:0">${hEsc(r.body)}</pre></details>`).join("")}
      <div class="row" style="margin-top:16px"><button class="ok" name="action" value="send">Approve selected (25 go out a day)</button><button class="no" name="action" value="discard">Discard selected</button></div></form>` : ""}`);
  },
  "POST /api/invites": async (req, env) => {
    const f = await req.formData(); const t = clip(f.get("t"), 64).replace(/[^a-f0-9]/gi, ""), action = String(f.get("action") || "");
    const ids = f.getAll("id").map(Number).filter(Boolean);
    if (!t || !ids.length) return reviewPage("Claim invites", `<h1>Nothing selected</h1><p><a href="/api/invites?t=${t}">Go back</a></p>`);
    const ph = ids.map(() => "?").join(",");
    const { results } = await env.DB.prepare(`SELECT * FROM claim_invites WHERE token=? AND status='draft' AND id IN (${ph})`).bind(t, ...ids).all();
    if (action === "discard") {
      await env.DB.prepare(`UPDATE claim_invites SET status='discarded' WHERE token=? AND status='draft' AND id IN (${ph})`).bind(t, ...ids).run();
      return reviewPage("Discarded", `<h1>Discarded ${results.length}</h1><p>Nothing was sent to them. <a href="/api/invites?t=${t}">Back to the batch</a></p>`);
    }
    // Approved invites join a queue; at most INVITES_PER_DAY (default 25) go out per day, oldest first.
    await env.DB.prepare(`UPDATE claim_invites SET status='queued' WHERE token=? AND status='draft' AND id IN (${ph})`).bind(t, ...ids).run();
    const r = await sendQueuedInvites(env);
    const days = Math.ceil(r.left / r.perDay);
    return reviewPage("Approved", `<h1>✓ Approved ${results.length} invite${results.length === 1 ? "" : "s"}</h1><p>${r.sent} went out just now.${r.failed.length ? ` <span class="warn" style="display:block;margin-top:8px">Sending stopped at ${r.failed.map(hEsc).join(", ")}: the email service refused it${r.error ? ` (${hEsc(r.error)})` : ""}. Nothing was lost; the rest stay queued and the site tries again tomorrow.</span>` : ""} ${r.left ? `The other ${r.left} go out automatically in small batches, up to ${r.perDay} a day.` : "That's all of them."}</p><p>Claims will arrive in your inbox as "New listing claim" emails to approve. <a href="/api/invites?t=${t}">See the batch</a></p>`);
  },
  "GET /api/claim/confirm": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    const { results } = t ? await env.DB.prepare("SELECT * FROM claims WHERE verify LIKE ? LIMIT 5").bind(`%"askToken":"${t}"%`).all() : { results: [] };
    const c = results[0];
    if (!c) return simplePage("Confirm", "That link has expired or was already used.");
    const v = JSON.parse(c.verify); v.confirmedBy = v.askedTo; v.confirmedAt = new Date().toISOString(); v.level = "strong"; delete v.askToken;
    await env.DB.prepare("UPDATE claims SET verify=? WHERE id=?").bind(JSON.stringify(v), c.id).run();
    if (c.status === "pending") {
      const stamp = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(c.slug, c.email, c.name, c.role, stamp),
        env.DB.prepare("UPDATE claims SET status='approved', reviewed_at=? WHERE id=?").bind(stamp, c.id),
      ]);
      const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(c.slug).first();
      const prev = prevRow ? JSON.parse(prevRow.data) : {};
      await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at").bind(c.slug, JSON.stringify({ ...prev, claimed: true }), stamp, "contact-confirmed").run();
      const site = env.SITE_URL || "https://centexhomeschool.org";
      try { await sendManagerWelcome(env, { to: c.email, name: c.name, listing: c.listing, slug: c.slug, why: `${v.confirmedBy} confirmed you're part of ${c.listing}, so your claim is approved.` }); } catch {}
      await notifyOwner(env, `Claim confirmed by the group: ${c.listing}`, `${v.confirmedBy} (from ${c.listing}'s website) confirmed ${c.email}, so the claim was approved automatically.`);
    }
    return simplePage("Confirmed", `Thanks! ${c.name || "They"} can now manage ${c.listing}'s listing.`);
  },

  // Review page behind the buttons in the owner's email. GET shows everything (so link scanners can't approve); POST acts.
  "GET /api/review": async (req, env) => {
    const u = new URL(req.url), t = clip(u.searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, ""), want = u.searchParams.get("a") || "approve";
    const sub = t ? await env.DB.prepare("SELECT * FROM submissions WHERE review_token=?").bind(t).first() : null;
    if (!sub) return reviewPage("Review", `<h1>That link has expired</h1><p>Review requests on your <a href="/admin.html">owner page</a>.</p>`);
    if (sub.status !== "new") return reviewPage("Already handled", `<h1>${hEsc(sub.name)}</h1><p>This request was already ${sub.status === "approved" ? "approved and published" : sub.status === "dismissed" ? "rejected" : "handled"}.</p>`);
    const isAdd = !/claim|correct|event/i.test(sub.kind || "");
    let dupes = []; try { dupes = JSON.parse(sub.dupes || "[]"); } catch {}
    const info = [["Request", sub.kind], ["Contact", sub.contact], ["Email", sub.email], ["Availability", sub.availability], ["Registration opens", sub.registration_opens], ["Submitted", String(sub.created_at || "").slice(0, 16) + " UTC"]].filter((r) => r[1]);
    const g = guessType(`${sub.name} ${sub.details} ${sub.kind}`);
    const form = isAdd ? `<div class="grid">
      <label>Name<input name="n" value="${hEsc(sub.name)}" maxlength="140"></label>
      <label>Type<select name="type">${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}"${k === g ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>Town<input name="town" value="${hEsc(sub.town)}" maxlength="60" placeholder="e.g. Leander"></label>
      <label>Website<input name="site" value="${hEsc(sub.website)}" maxlength="300"></label>
      <label>Ages<input name="ages" maxlength="40" placeholder="e.g. 5–12"></label>
      <label>Tags (comma separated)<input name="tags" maxlength="120" placeholder="e.g. Christian, Classical"></label>
      <label class="full">Description families will see<textarea name="d" maxlength="300" rows="3">${hEsc(String(sub.details || "").slice(0, 300))}</textarea></label>
      <label class="full" style="flex-direction:row;align-items:center;gap:8px;color:#2A2219;font-size:15px"><input type="checkbox" name="makeOwner" value="1" checked style="width:auto"> Let ${hEsc(sub.email)} manage this listing</label></div>`
      : `<p>${hEsc(sub.details || "")}</p>`;
    return reviewPage("Review " + sub.name, `<h1>${hEsc(sub.kind || "Request")}: ${hEsc(sub.name)}</h1>
      <table>${info.map(([k, v]) => `<tr><td>${k}</td><td>${k === "Email" ? `<a href="mailto:${hEsc(v)}">${hEsc(v)}</a>` : hEsc(v)}</td></tr>`).join("")}</table>
      ${isAdd ? (dupes.length ? `<p class="warn"><b>⚠ Possible duplicate:</b><br>${dupes.map((d) => `• <a href="/directory?q=${encodeURIComponent(d.name)}" target="_blank">${hEsc(d.name)}</a>${d.town ? " (" + hEsc(d.town) + ")" : ""}: ${hEsc(d.why)}, ${d.where === "directory" ? "already in the directory" : hEsc(d.where)}`).join("<br>")}</p>` : `<p class="muted">✓ No duplicates found.</p>`) : ""}
      <form method="post" action="/api/review"><input type="hidden" name="t" value="${t}">${form}
      <div class="row">${isAdd ? `<button class="ok" name="action" value="approve"${want === "approve" ? " autofocus" : ""}>✓ Approve and publish</button>` : `<button class="ok" name="action" value="handled">✓ Mark handled</button>`}<button class="no" name="action" value="reject"${want === "reject" ? " autofocus" : ""}>✕ ${isAdd ? "Reject" : "Dismiss"}</button></div></form>`);
  },
  "POST /api/review": async (req, env) => {
    const f = await req.formData(); const t = clip(f.get("t"), 64).replace(/[^a-f0-9]/gi, ""), action = String(f.get("action") || "");
    const sub = t ? await env.DB.prepare("SELECT * FROM submissions WHERE review_token=?").bind(t).first() : null;
    if (!sub) return reviewPage("Review", `<h1>That link has expired</h1><p>Review requests on your <a href="/admin.html">owner page</a>.</p>`);
    if (sub.status !== "new") return reviewPage("Already handled", `<h1>${hEsc(sub.name)}</h1><p>This request was already handled.</p>`);
    if (action === "reject" || action === "handled") {
      await env.DB.prepare("UPDATE submissions SET status=? WHERE id=?").bind(action === "reject" ? "dismissed" : "handled", sub.id).run();
      return reviewPage("Done", `<h1>${action === "reject" ? "Rejected" : "Marked handled"}</h1><p>${hEsc(sub.name)} ${action === "reject" ? "won't be added. Nothing was sent to them." : "is marked handled."} You can reopen it from your <a href="/admin.html">owner page</a> anytime.</p>`);
    }
    const r = await approveSubmission(env, { id: sub.id, n: f.get("n"), type: f.get("type"), town: f.get("town"), site: f.get("site") ?? undefined, ages: f.get("ages"), tags: f.get("tags"), d: f.get("d") ?? undefined, makeOwner: !!f.get("makeOwner") });
    if (!r.ok) return reviewPage("Couldn't publish", `<h1>Couldn't publish yet</h1><p class="warn">${hEsc(r.error)}</p><p><a href="/api/review?t=${t}&a=approve">Go back and fix it</a></p>`);
    return reviewPage("Published", `<h1>✓ ${hEsc(r.name)} is live</h1><p>It's in the directory now${r.emailed ? ", and we emailed " + hEsc(sub.email) + " to let them know" : ""}.</p><p><a href="/directory?q=${encodeURIComponent(r.name)}">See it in the directory</a></p>`);
  },

  "POST /api/subscribe": async (req, env) => {
    const b = await body(req); if (!b) return bad("Invalid request.");
    const email = clip(b.email, 160).toLowerCase();
    if (!EMAIL_RE.test(email)) return bad("Enter a valid email address.");
    const existing = await env.DB.prepare("SELECT id, unsubscribed_at FROM subscribers WHERE email=? ORDER BY id LIMIT 1").bind(email).first();
    if (existing) {
      // Already on the list: re-subscribe if they had left, otherwise nothing to do.
      if (existing.unsubscribed_at) await env.DB.prepare("UPDATE subscribers SET unsubscribed_at=NULL WHERE email=?").bind(email).run();
      return json({ ok: true, already: !existing.unsubscribed_at, ref: await ensureRef(env, email) });
    }
    const token = crypto.randomUUID().replace(/-/g, ""), ref = newRef();
    // Credit the friend who shared their link (ignored if the code is unknown).
    const by = clip(b.ref, 16).replace(/[^a-f0-9]/gi, "").toLowerCase();
    const referrer = by ? await env.DB.prepare("SELECT ref FROM subscribers WHERE ref=? LIMIT 1").bind(by).first() : null;
    await env.DB.prepare("INSERT INTO subscribers (email, source, answers, token, ref, referred_by) VALUES (?,?,?,?,?,?)")
      .bind(email, clip(b.source, 40) || "quiz", JSON.stringify(b.answers || {}).slice(0, 1000), token, ref, referrer ? referrer.ref : null).run();
    await sendMail(env, email, "Welcome to CenTex Homeschool Hub", welcomeText(env, token, ref));
    return json({ ok: true, ref });
  },

  // Newsletter invite links in vendor emails. GET shows a confirm button (so link scanners can't sign anyone up); POST subscribes.
  "GET /api/join": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    const row = t ? await env.DB.prepare("SELECT email FROM join_tokens WHERE token=?").bind(t).first() : null;
    if (!row) return simplePage("Join", "That link has expired. You can sign up on our home page anytime.");
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    return simplePage("Join", "Get the monthly newsletter, plus the week's homeschool events and a quote every Monday?",
      `<p style="color:#76675A">We'll send them to <b>${esc(row.email)}</b>. Unsubscribe anytime.</p><form method="post" action="/api/join?t=${t}"><button style="font:inherit;font-weight:bold;background:#2F5A3D;color:#FFFBF5;border:0;border-radius:10px;padding:12px 22px;cursor:pointer">Yes, sign me up</button></form>`);
  },
  "POST /api/join": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    const row = t ? await env.DB.prepare("SELECT email FROM join_tokens WHERE token=?").bind(t).first() : null;
    if (!row) return simplePage("Join", "That link has expired. You can sign up on our home page anytime.");
    const email = row.email;
    const existing = await env.DB.prepare("SELECT id FROM subscribers WHERE email=? ORDER BY id LIMIT 1").bind(email).first();
    if (existing) {
      await env.DB.prepare("UPDATE subscribers SET unsubscribed_at=NULL, weekly_quotes=1 WHERE email=?").bind(email).run();
    } else {
      const token = crypto.randomUUID().replace(/-/g, ""), ref = newRef();
      await env.DB.prepare("INSERT INTO subscribers (email, source, answers, token, ref) VALUES (?,?,?,?,?)").bind(email, "vendor-email", "{}", token, ref).run();
      await sendMail(env, email, "Welcome to CenTex Homeschool Hub", welcomeText(env, token, ref));
    }
    await env.DB.prepare("DELETE FROM join_tokens WHERE email=?").bind(email).run();
    return simplePage("Welcome", "You're in! Watch for the monthly newsletter, plus events and a quote every Monday.");
  },

  // One-click unsubscribe from inbox providers (RFC 8058): POST to the same link.
  "POST /api/unsubscribe": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    if (t) await env.DB.prepare("UPDATE subscribers SET unsubscribed_at=datetime('now') WHERE token=? AND unsubscribed_at IS NULL").bind(t).run();
    return json({ ok: true });
  },
  "GET /api/unsubscribe": async (req, env) => {
    const u = new URL(req.url), t = clip(u.searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, ""), quotesOnly = u.searchParams.get("what") === "quotes";
    let ok = false;
    if (t && quotesOnly) { await env.DB.prepare("UPDATE subscribers SET weekly_quotes=0 WHERE token=?").bind(t).run(); ok = true; }
    else if (t) { const r = await env.DB.prepare("UPDATE subscribers SET unsubscribed_at=datetime('now') WHERE token=? AND unsubscribed_at IS NULL").bind(t).run(); ok = true; }
    const msg = !ok ? "That unsubscribe link isn't valid. Reply to any of our emails and we'll take you off the list."
      : quotesOnly ? "Done. You won't get the Monday email anymore. You'll still get the monthly newsletter." : "You're unsubscribed. You won't get CenTex Homeschool Hub emails anymore.";
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · CenTex Homeschool Hub</title><body style="font-family:system-ui,sans-serif;background:#F8F1E7;color:#2A2219;padding:48px 16px;text-align:center"><h1 style="font-family:Georgia,serif;font-weight:normal">${msg}</h1><p><a href="/" style="color:#3546A8">Back to CenTex Homeschool Hub</a></p></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  },

  // This week's inspirational quote (changes every Monday, Central Time).
  "GET /api/quote": async () => json({ quote: quoteForDate() }),

  // Homeschool news: summaries written by us, each linking to the original article.
  // "Still accurate": the leader confirms availability without changing it.
  "POST /api/leader/avail-confirm": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req) || {}; const slug = clip(b.slug, 140);
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (!owned) return bad("You can only update listings you manage.", 403);
    if (await isUnpublished(env, slug)) return bad(UNPUB_MSG, 403);
    return json({ ok: true, availAt: await confirmAvail(env, slug, email) });
  },
  // One-click link from the monthly availability reminder email.
  "GET /api/avail/confirm": async (req, env) => {
    const t = clip(new URL(req.url).searchParams.get("t"), 64).replace(/[^a-f0-9]/gi, "");
    const row = t ? await env.DB.prepare("SELECT slug, email, listing FROM avail_tokens WHERE token=? AND created_at > datetime('now','-45 days')").bind(t).first() : null;
    const site = env.SITE_URL || "https://centexhomeschool.org";
    if (row) await confirmAvail(env, row.slug, row.email);
    const msg = row ? `Thanks! ${row.listing || "Your listing"} is marked up to date as of today.` : "That link has expired. Sign in to update your availability.";
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Availability · CenTex Homeschool Hub</title><body style="font-family:system-ui,sans-serif;background:#F8F1E7;color:#2A2219;padding:48px 16px;text-align:center"><h1 style="font-family:Georgia,serif;font-weight:normal">${msg.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))}</h1><p>Something changed? <a href="${site}/leaders.html" style="color:#3546A8">Update your listing</a></p><p><a href="/" style="color:#3546A8">Back to CenTex Homeschool Hub</a></p></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  },

  "GET /api/news": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT id, title, source, url, published, summary, region, topic FROM news WHERE status='live' ORDER BY published DESC, id DESC LIMIT 100").all();
    return json({ news: results });
  },

  // Coarse public count for "Join N families" (only shown by the page once it's 100+).
  "GET /api/stats": async (req, env) => {
    const r = await env.DB.prepare("SELECT COUNT(DISTINCT email) AS n FROM subscribers WHERE unsubscribed_at IS NULL").first();
    return json({ subscribers: r.n >= 100 ? Math.floor(r.n / 50) * 50 : 0 });
  },

  // "Remind me" on a calendar event: reminder email the morning before + monthly newsletter.
  "POST /api/cal/remind": async (req, env) => {
    const b = await body(req) || {}; const email = clip(b.email, 160).toLowerCase(), id = Number(b.id) || 0;
    if (!EMAIL_RE.test(email)) return bad("Enter a valid email address.");
    const ev = await env.DB.prepare("SELECT id FROM events WHERE id=? AND status='approved' AND event_date >= date('now')").bind(id).first();
    if (!ev) return bad("That event isn't on the calendar anymore.", 404);
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO event_reminders (event_id, email) VALUES (?,?)").bind(id, email),
      env.DB.prepare("INSERT INTO subscribers (email, source, token, ref) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM subscribers WHERE email=?)").bind(email, "reminder", crypto.randomUUID().replace(/-/g, ""), newRef(), email),
    ]);
    return json({ ok: true });
  },

  "POST /api/alerts": async (req, env) => {
    const b = await body(req); if (!b) return bad("Invalid request.");
    const email = clip(b.email, 160).toLowerCase(), slug = clip(b.slug, 120);
    if (!EMAIL_RE.test(email)) return bad("Enter a valid email address.");
    if (!slug) return bad("Missing listing.");
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO alerts (email, listing_slug, listing, town, status_at_signup) VALUES (?,?,?,?,?)")
        .bind(email, slug, clip(b.listing, 140), clip(b.town, 60), clip(b.status, 20)),
      env.DB.prepare("INSERT INTO subscribers (email, source, listing, token, ref) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM subscribers WHERE email=?)").bind(email, "alert", clip(b.listing, 140), crypto.randomUUID().replace(/-/g, ""), newRef(), email),
    ]);
    return json({ ok: true });
  },

  "POST /api/demand": async (req, env) => {
    const b = await body(req); if (!b) return bad("Invalid request.");
    await env.DB.prepare("INSERT INTO demand (town, age, faith, want, interest, matches, local_matches) VALUES (?,?,?,?,?,?,?)")
      .bind(clip(b.town, 40), clip(b.age, 40), clip(b.faith, 40), clip(b.want, 40), clip(b.interest, 40),
        Number(b.matches) || 0, Number(b.localMatches) || 0).run();
    return json({ ok: true });
  },

  // Private traffic counter: one row per day + page + referring site, and per day + search term. Bots are skipped.
  "POST /api/hit": async (req, env) => {
    const ua = req.headers.get("user-agent") || "";
    if (!ua || /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python|curl|wget/i.test(ua)) return json({ ok: true });
    let b = null; try { b = JSON.parse(await req.text()); } catch {}
    if (!b) return json({ ok: true });
    const day = new Date().toISOString().slice(0, 10);
    const path = (String(b.path || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/").toLowerCase().slice(0, 120);
    if (!/^\/[a-z0-9\-\/._]*$/.test(path)) return json({ ok: true });
    let ref = "";
    try { const h = new URL(String(b.ref || "")).hostname.replace(/^www\./, "").toLowerCase(); if (h && !/centexhomeschool\.org$/.test(h)) ref = h.slice(0, 80); } catch {}
    const stmts = [];
    if (b.kind !== "search") stmts.push(env.DB.prepare("INSERT INTO pageviews (day, path, ref, n) VALUES (?,?,?,1) ON CONFLICT(day, path, ref) DO UPDATE SET n = n + 1").bind(day, path, ref));
    const q = String(b.q || "").toLowerCase().replace(/[^a-z0-9 &'\-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    if (b.kind === "search" && q.length >= 3 && !/@|\d{5,}/.test(q)) stmts.push(env.DB.prepare("INSERT INTO searches (day, q, results, n) VALUES (?,?,?,1) ON CONFLICT(day, q) DO UPDATE SET n = n + 1, results = excluded.results").bind(day, q, Math.max(0, Math.min(999, Number(b.results) || 0))));
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true });
  },

  "POST /api/click": async (req, env) => {
    const b = await body(req); if (!b) return json({ ok: true });
    const kind = ["website", "view", "register"].includes(b.kind) ? b.kind : "other";
    const slugs = Array.isArray(b.slugs) ? b.slugs.slice(0, 80) : [b.slug];
    const stmts = slugs.map((x) => clip(x, 120)).filter(Boolean).map((x) => env.DB.prepare("INSERT INTO clicks (listing_slug, kind) VALUES (?,?)").bind(x, kind));
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true });
  },

  // ---------- group leader sign-in ----------
  "POST /api/auth/request-code": async (req, env) => {
    const b = await body(req); const email = clip(b && b.email, 160).toLowerCase();
    if (!EMAIL_RE.test(email)) return bad("Enter a valid email address.");
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_codes WHERE email=? AND created_at>?").bind(email, now() - 15 * 60000).first();
    if (recent.n >= MAX_CODES_PER_15_MIN) return bad("Too many codes requested. Wait 15 minutes and try again.", 429);
    const code = sixDigitCode();
    // The email's button opens the page the code was requested from, with the email and code filled in.
    // Only plain same-site paths are accepted; the code rides in the #fragment so it never reaches server logs.
    const p = typeof (b && b.path) === "string" ? b.path : "";
    const path = /^\/(?!\/)[A-Za-z0-9\-._\/]{0,80}$/.test(p) ? p : "/leaders.html";
    const signinUrl = `${env.SITE_URL || "https://centexhomeschool.org"}${path}#signin=${code}&e=${encodeURIComponent(email)}`;
    let sent = false;
    try {
      sent = await sendMail(env, email, `Your CenTex Homeschool Hub sign-in code: ${code}`,
        `Your sign-in code is ${code}\n\nSign in with this code: ${signinUrl}\n\nOr enter the code on the site within ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email.\n\nCenTex Homeschool Hub`);
    } catch (e) { console.error("code send failed", e.code, e.message); return bad("We couldn't send the email. Check the address and try again.", 502); }
    if (!sent) return bad("Email sign-in isn't switched on yet. Please check back soon.", 503);
    await env.DB.prepare("INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?,?,?,?)")
      .bind(email, await sha256(email + ":" + code), now() + CODE_MINUTES * 60000, now()).run();
    return json({ ok: true });
  },

  "POST /api/auth/verify": async (req, env) => {
    const b = await body(req); const email = clip(b && b.email, 160).toLowerCase(), code = clip(b && b.code, 10).replace(/\D/g, "");
    if (!EMAIL_RE.test(email) || code.length !== 6) return bad("Enter the 6-digit code from your email.");
    const row = await env.DB.prepare("SELECT id, code_hash, expires_at, attempts FROM login_codes WHERE email=? AND used=0 ORDER BY id DESC LIMIT 1").bind(email).first();
    if (!row || row.expires_at < now()) return bad("That code has expired. Request a new one.");
    if (row.attempts >= MAX_CODE_ATTEMPTS) return bad("Too many tries. Request a new code.");
    if (row.code_hash !== (await sha256(email + ":" + code))) {
      await env.DB.prepare("UPDATE login_codes SET attempts=attempts+1 WHERE id=?").bind(row.id).run();
      return bad("That code doesn't match. Check your email and try again.");
    }
    const token = randomToken();
    await env.DB.batch([
      env.DB.prepare("UPDATE login_codes SET used=1 WHERE id=?").bind(row.id),
      env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at, created_at) VALUES (?,?,?,?)").bind(await sha256(token), email, now() + SESSION_DAYS * 86400000, now()),
    ]);
    return json({ ok: true, email }, 200, { "set-cookie": `cth_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` });
  },

  "POST /api/auth/logout": async (req, env) => {
    const token = cookie(req, "cth_session");
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
    return json({ ok: true }, 200, { "set-cookie": "cth_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
  },

  // ---------- group leader (signed in) ----------
  "GET /api/leader/me": async (req, env) => {
    const email = await leaderEmail(req, env);
    if (!email) return json({ signedIn: false });
    const { results: owned } = await env.DB.prepare("SELECT slug FROM listing_owners WHERE email=?").bind(email).all();
    const { results: pending } = await env.DB.prepare("SELECT slug, listing FROM claims WHERE email=? AND status='pending'").bind(email).all();
    return json({ signedIn: true, email, owned: owned.map((r) => r.slug), pending });
  },


  "GET /api/leader/events": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const { results } = await env.DB.prepare(
      "SELECT e.id, e.slug, e.title, e.event_date, e.event_time, e.place, e.source FROM events e JOIN listing_owners o ON o.slug=e.slug AND o.email=? WHERE e.status='approved' AND e.event_date >= date('now','-1 day') ORDER BY e.event_date").bind(email).all();
    return json({ events: results });
  },

  "POST /api/leader/event": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req) || {}; const slug = clip(b.slug, 140);
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (!owned) return bad("You can only add events for listings you manage.", 403);
    if (await isUnpublished(env, slug)) return bad(UNPUB_MSG, 403);
    // Featured plan perk: unlimited calendar events. Free listings get FREE_EVENT_LIMIT upcoming events (only enforced when paid plans are on).
    if (paidOn(env)) {
      const ov = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
      const plan = ov ? (JSON.parse(ov.data).plan || "") : "";
      if (!["featured", "partner", "enhanced"].includes(plan)) {
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE slug=? AND source='leader' AND status='approved' AND event_date >= date('now')").bind(slug).first();
        if (n.n >= FREE_EVENT_LIMIT) return bad(`Free listings can have ${FREE_EVENT_LIMIT} upcoming events on the calendar at a time. Featured listings can add as many as they like.`);
      }
    }
    const title = clip(b.title, 100), date = clip(b.date, 10), link = clip(b.link, 300), details = clip(b.details, 500);
    if (!title) return bad("Add a title for the event.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad("Pick the event date.");
    if (!EVENT_CATS.has(b.category)) return bad("Pick the type of event.");
    if (b.isPublic !== true) return bad("Only events open to the public can go on the calendar.");
    if (link && !/^https?:\/\//i.test(link)) return bad("The link should start with https://");
    const problem = privacyProblem(details + " " + title); if (problem) return bad(problem);
    const mod = await screenText(env, title + "\n" + details);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, title + "\n" + details, email, ""); return bad(blockMsg(mod)); }
    const ins = await env.DB.prepare("INSERT INTO events (email, name, title, event_date, event_time, town, place, host, link, details, status, slug, source, category) VALUES (?,?,?,?,?,?,?,?,?,?, ?, ?, 'leader', ?)")
      .bind(email, clip(b.listing, 140), title, date, clip(b.time, 30), clip(b.town, 40), clip(b.place, 120), clip(b.listing, 140), link, details, mod.action === "hold" ? "held" : "approved", slug, b.category).run();
    await recordFlag(env, "event", ins.meta.last_row_id, mod, title + " — " + details, email, clip(b.listing, 140));
    return json({ ok: true });
  },

  "POST /api/leader/event/remove": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const id = Number(b && b.id) || 0;
    const ev = await env.DB.prepare("SELECT e.id FROM events e JOIN listing_owners o ON o.slug=e.slug AND o.email=? WHERE e.id=?").bind(email, id).first();
    if (!ev) return bad("You can only remove your own group's events.", 403);
    await env.DB.prepare("UPDATE events SET status='removed' WHERE id=?").bind(id).run();
    return json({ ok: true });
  },

  "POST /api/leader/claim": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const slug = clip(b && b.slug, 120);
    if (!slug) return bad("Pick your listing.");
    if (!clip(b.name, 80)) return bad("Add your name so we can confirm you lead this group.");
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (owned) return json({ ok: true, already: true });
    const dup = await env.DB.prepare("SELECT 1 FROM claims WHERE slug=? AND email=? AND status='pending'").bind(slug, email).first();
    if (!dup) {
      let ver = null; try { ver = await verifyClaim(env, slug, email, normSite(b.proof)); } catch (e) { console.error("verify failed", e && e.message); }
      const ins = await env.DB.prepare("INSERT INTO claims (slug, listing, town, email, name, role, note, type, verify) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(slug, clip(b.listing, 140), clip(b.town, 60), email, clip(b.name, 80), clip(b.role, 60), clip(b.note, 500), clip(b.type, 20), ver ? JSON.stringify(ver) : null).run();
      // The owner's rule: approve instantly only when they signed in with the exact address a claim invite was sent to.
      // Every other claim (including website matches) waits for the owner to verify.
      const invited = await env.DB.prepare("SELECT 1 FROM claim_invites WHERE slug=? AND lower(to_email)=? AND status='sent'").bind(slug, email.toLowerCase()).first();
      if (invited) {
        const stamp = new Date().toISOString();
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(slug, email, clip(b.name, 80), clip(b.role, 60), stamp),
          env.DB.prepare("UPDATE claims SET status='approved', reviewed_at=? WHERE id=?").bind(stamp, ins.meta.last_row_id),
        ]);
        const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
        const prev = prevRow ? JSON.parse(prevRow.data) : {};
        await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at")
          .bind(slug, JSON.stringify({ ...prev, claimed: true }), stamp, "invite").run();
        await notifyOwner(env, `Claimed: ${clip(b.listing, 140)} (approved automatically)`,
          `${clip(b.name, 80)}${clip(b.role, 60) ? " (" + clip(b.role, 60) + ")" : ""} now manages ${clip(b.listing, 140)}.\nEmail: ${email}\nApproved automatically: they signed in with the address the claim invite went to.\n\nNothing to do. You can remove their access on the owner page if this looks wrong.`);
        try { await sendManagerWelcome(env, { to: email, name: clip(b.name, 80), listing: clip(b.listing, 140), slug, why: `You're all set: ${clip(b.listing, 140)} is yours to manage.` }); } catch (e) { console.error("welcome failed", e && e.message); }
        return json({ ok: true, approved: true });
      }
      await notifyOwner(env, `New listing claim: ${clip(b.listing, 140)}`,
        `${clip(b.name, 80)}${clip(b.role, 60) ? " (" + clip(b.role, 60) + ")" : ""} wants to manage ${clip(b.listing, 140)}.\nEmail: ${email}${clip(b.note, 500) ? "\nNote: " + clip(b.note, 500) : ""}\n\nVerification: ${!ver ? "couldn't check" : ver.level === "strong" ? "STRONG MATCH (" + [ver.domainMatch && "email matches their website domain", ver.emailOnSite && "email is listed on their website", ver.proofChecked && "proof link mentions their email"].filter(Boolean).join(", ") + ")" : ver.freeEmail ? "personal email address, not linked to their website. Check before approving." : "no match found on their website. Check before approving."}`);
      try {
        await sendMail(env, email, `We got your request to manage ${clip(b.listing, 140)}`,
          `Hi ${clip(b.name, 80) || "there"},\n\nThanks for claiming ${clip(b.listing, 140)} on CenTex Homeschool Hub. We're reviewing your request now and will email you as soon as it's approved, usually within a couple of days.\n\n` +
          `Once approved, sign in with this email address to update your details, mark availability and add open houses to the community calendar.\n\n` +
          (await joinBlock(env, email)) + `Thanks,\nBerkli\nCenTex Homeschool Hub`);
      } catch (e) { console.error("claim receipt failed", e && e.message); }
    }
    return json({ ok: true });
  },

  "POST /api/leader/update": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const slug = clip(b && b.slug, 120);
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (!owned) return bad("You can only update listings you've claimed. If you've asked to claim this one, we'll email you once it's approved.", 403);
    if (await isUnpublished(env, slug)) return bad(UNPUB_MSG, 403);
    const ovRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
    const plan = ovRow ? (JSON.parse(ovRow.data).plan || "") : "";
    const dMax = ["featured", "partner", "enhanced"].includes(plan) ? DESC_FEATURED : DESC_FREE;
    if (b.fields && clip(b.fields.site, 300) && !normSite(b.fields.site)) return bad("That website doesn't look like a web address, e.g. www.example.com");
    if (b.fields && clip(b.fields.fb, 300) && !normFb(b.fields.fb)) return bad("That Facebook page doesn't look right. Paste the link to your page, e.g. facebook.com/yourgroup");
    if (b.fields && clip(b.fields.fb, 300) && !normFb(b.fields.fb)) return bad("That Facebook page doesn't look right. Paste the link to your page, e.g. facebook.com/yourgroup");
    const alerted = await publishListing(env, slug, clip(b.listing, 140), clip(b.town, 60), cleanFields(b.fields, dMax), email);
    return json({ ok: true, alerted });
  },


  // ---------- accounts (parents and leaders share one sign-in) ----------
  "GET /api/account/me": async (req, env) => {
    const email = await leaderEmail(req, env);
    if (!email) return json({ signedIn: false });
    const { results: own } = await env.DB.prepare("SELECT slug FROM listing_owners WHERE email=?").bind(email).all();
    return json({ signedIn: true, email, profile: await profileOf(env, email), owned: own.map((r) => r.slug) });
  },

  "POST /api/account/profile": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const name = clip(b && b.name, 40);
    if (!name) return bad("Add the name other parents will see, like \"Sarah M.\"");
    await env.DB.prepare("INSERT INTO profiles (email, name, town) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name, town=excluded.town")
      .bind(email, name, clip(b.town, 40)).run();
    return json({ ok: true });
  },

  // ---------- "Looking for" board ----------
  "GET /api/board": async (req, env) => {
    const me = await leaderEmail(req, env);
    const { results } = await env.DB.prepare(
      "SELECT id, email, name, town, ages, want, details, created_at FROM board_posts WHERE status='approved' AND expires_at > datetime('now') ORDER BY id DESC LIMIT 100").all();
    let mine = [];
    if (me) ({ results: mine } = await env.DB.prepare("SELECT id, want, details, status, expires_at FROM board_posts WHERE email=? AND status!='removed' ORDER BY id DESC LIMIT 20").bind(me).all());
    return json({ posts: results.map(({ email, ...r }) => ({ ...r, mine: email === me })), mine });
  },

  "POST /api/board": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req); const details = clip(b && b.details, 400);
    if (details.length < 15) return bad("Add a little more detail so other families can help or learn from it.");
    const problem = privacyProblem(details); if (problem) return bad(problem);
    const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_posts WHERE email=? AND status IN ('pending','approved','held') AND expires_at > datetime('now')").bind(email).first();
    if (open.n >= 3) return bad("You can have up to 3 active posts. Remove one to add another.");
    const mod = await screenText(env, details);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, details, email, ""); return bad(blockMsg(mod)); }
    const ins = await env.DB.prepare("INSERT INTO board_posts (email, name, town, ages, want, details, status, expires_at) VALUES (?,?,?,?,?,?, ?, datetime('now','+60 days'))")
      .bind(email, prof.name, clip(b.town, 40) || prof.town || "", clip(b.ages, 40), clip(b.want, 60), details, mod.action === "hold" ? "held" : "approved").run();
    await recordFlag(env, "post", ins.meta.last_row_id, mod, details, email, prof.name);
    return json({ ok: true });
  },

  "POST /api/board/remove": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req);
    await env.DB.prepare("UPDATE board_posts SET status='removed' WHERE id=? AND email=?").bind(Number(b && b.id) || 0, email).run();
    return json({ ok: true });
  },

  "POST /api/board/reply": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req); const message = clip(b && b.message, 800);
    if (message.length < 5) return bad("Write a short message.");
    const post = await env.DB.prepare("SELECT email, details FROM board_posts WHERE id=? AND status='approved'").bind(Number(b.id) || 0).first();
    if (!post) return bad("That post is no longer up.", 404);
    const mod = await screenText(env, message);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, message, email, ""); return bad(blockMsg(mod)); }
    await recordFlag(env, "reply", Number(b.id) || 0, mod, message, email, prof.name);
    let sent = false;
    try {
      sent = await sendMail(env, post.email, `${prof.name} replied to your post on CenTex Homeschool Hub`,
        `${prof.name}${prof.town ? " (" + prof.town + ")" : ""} replied to your "Looking for" post:\n\n"${message}"\n\nYour post: "${post.details}"\n\nTo write back, just reply to this email (it goes to ${email}). They chose to share it by replying.\n\nCenTex Homeschool Hub`, null, { replyTo: email });
    } catch (e) { console.error("reply send failed", e.code, e.message); }
    if (!sent) return bad("Replies aren't switched on yet. Please check back soon.", 503);
    return json({ ok: true });
  },

  // ---------- community events ----------
  "GET /api/events": async (req, env) => {
    const { results } = await env.DB.prepare(
      "SELECT id, title, event_date, event_time, town, place, host, link, details, slug, source, confirm, category FROM events WHERE status='approved' AND event_date >= date('now','-45 days') ORDER BY event_date, event_time LIMIT 300").all();
    return json({ events: results });
  },

  "POST /api/events": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req) || {};
    const title = clip(b.title, 100), date = clip(b.date, 10), details = clip(b.details, 500), link = clip(b.link, 300);
    if (!title) return bad("Add a title for the event.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad("Pick the event date.");
    if (!EVENT_CATS.has(b.category)) return bad("Pick the type of event.");
    if (b.isPublic !== true) return bad("Only events open to the public can go on the calendar.");
    if (link && !/^https?:\/\//i.test(link)) return bad("The link should start with https://");
    const problem = privacyProblem(details + " " + title); if (problem) return bad(problem);
    const mod = await screenText(env, title + "\n" + details);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, title + "\n" + details, email, ""); return bad(blockMsg(mod)); }
    const ins = await env.DB.prepare("INSERT INTO events (email, name, title, event_date, event_time, town, place, host, link, details, status, category) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(email, prof.name, title, date, clip(b.time, 30), clip(b.town, 40), clip(b.place, 120), clip(b.host, 100), link, details, mod.action === "hold" ? "held" : "approved", b.category).run();
    await recordFlag(env, "event", ins.meta.last_row_id, mod, title + " — " + details, email, prof.name);
    return json({ ok: true });
  },

  // ---------- questions on listings ----------
  "GET /api/questions": async (req, env) => {
    // All visible questions, newest first, each with every answer (the school's and the community's).
    const { results } = await env.DB.prepare(
      "SELECT id, slug, listing, name, question, answer, answered_at, created_at FROM questions WHERE status IN ('open','answered') ORDER BY id DESC LIMIT 500").all();
    const ids = results.map((q) => q.id);
    const answers = {};
    if (ids.length) {
      const { results: ans } = await env.DB.prepare(
        `SELECT id, question_id, name, answer, from_school, created_at FROM question_answers WHERE status='live' AND question_id IN (${ids.map(() => "?").join(",")}) ORDER BY id`).bind(...ids).all();
      for (const a of ans) (answers[a.question_id] = answers[a.question_id] || []).push({ name: a.name, answer: a.answer, school: !!a.from_school });
    }
    const by = {};
    for (const q of results) {
      const list = [];
      if (q.answer) list.push({ name: q.listing, answer: q.answer, school: true }); // answer given from the school's portal
      list.push(...(answers[q.id] || []));
      (by[q.slug] = by[q.slug] || []).push({ id: q.id, name: q.name, question: q.question, answers: list });
    }
    return json({ questions: by });
  },

  // Questions are private: emailed straight to the group (reply goes to the parent), never posted on the site.
  "POST /api/questions": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req); const question = clip(b && b.question, 1000), slug = clip(b && b.slug, 120), listing = clip(b && b.listing, 140);
    if (!slug) return bad("Missing listing.");
    if (question.length < 8) return bad("Write your question in a sentence or two.");
    const mod = await screenText(env, question);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, question, email, ""); return bad(blockMsg(mod)); }
    const ins = await env.DB.prepare("INSERT INTO questions (slug, listing, email, name, question, status) VALUES (?,?,?,?,?,?)")
      .bind(slug, listing, email, prof.name, question, "private").run();
    await recordFlag(env, "question", ins.meta.last_row_id, mod, question, email, prof.name);
    const site = env.SITE_URL || "https://centexhomeschool.org";
    const { results: owners } = await env.DB.prepare("SELECT email FROM listing_owners WHERE slug=?").bind(slug).all();
    let sent = 0;
    for (const o of owners) {
      try {
        if (await sendMail(env, o.email, `A family has a question about ${listing}`,
          `Hi there,\n\n${prof.name}${prof.town ? " from " + prof.town : ""} found ${listing} on CenTex Homeschool Hub and asked:\n\n"${question}"\n\nJust reply to this email to answer them directly (it goes to ${email}). Nothing is posted on the site.\n\nManage your listing: ${site}/leaders.html\n\nThanks,\nBerkli\nCenTex Homeschool Hub`,
          null, { replyTo: email })) sent++;
      } catch (e) { console.error("question email failed", e && e.message); }
    }
    if (!owners.length) {
      // Nobody has claimed this listing yet: send it to the site owner to pass along.
      const to = (env.ADMIN_EMAIL || "").split(",")[0].trim();
      if (to) { try { await sendMail(env, to, `Question for ${listing} (unclaimed listing)`,
        `${prof.name} <${email}> asked about ${listing}, which nobody has claimed yet:\n\n"${question}"\n\nReply to this email to answer them, or forward it to the group.`, null, { replyTo: email }); } catch (e) {} }
    }
    return json({ ok: true, hasLeader: owners.length > 0, sent });
  },

  // Anyone signed in (school, parent or teacher) can answer a question on a listing.
  "POST /api/questions/answer": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const id = Number(b && b.id) || 0, answer = clip(b && b.answer, 600);
    if (answer.length < 2) return bad("Write your answer first.");
    const problem = privacyProblem(answer); if (problem) return bad(problem);
    const q = await env.DB.prepare("SELECT id, slug, listing, email, question FROM questions WHERE id=? AND status IN ('open','answered')").bind(id).first();
    if (!q) return bad("That question isn't available anymore.", 404);
    const owner = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(q.slug, email).first();
    const fromSchool = !!owner;
    const prof = fromSchool ? null : await profileOf(env, email);
    if (!fromSchool && !prof) return bad("Add your display name first.");
    const mod = await screenText(env, answer);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, answer, email, ""); return bad(blockMsg(mod)); }
    const ins = await env.DB.prepare("INSERT INTO question_answers (question_id, email, name, answer, from_school, status) VALUES (?,?,?,?,?,?)")
      .bind(id, email, fromSchool ? q.listing : prof.name, answer, fromSchool ? 1 : 0, mod.action === "hold" ? "held" : "live").run();
    await recordFlag(env, "answer", ins.meta.last_row_id, mod, answer, email, fromSchool ? q.listing : prof.name);
    if (fromSchool) await env.DB.prepare("UPDATE questions SET status='answered', answered_at=COALESCE(answered_at, datetime('now')) WHERE id=?").bind(id).run();
    const site = env.SITE_URL || "https://centexhomeschool.org";
    if (q.email !== email) {
      try { await sendMail(env, q.email, `New answer to your question about ${q.listing}`,
        `${fromSchool ? q.listing : prof.name} answered your question on CenTex Homeschool Hub:\n\nYou asked: "${q.question}"\n\nAnswer: "${answer}"\n\nSee all answers: ${site}/directory\n\nCenTex Homeschool Hub`); } catch (e) {}
    }
    return json({ ok: true, fromSchool });
  },

  "GET /api/leader/questions": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const { results } = await env.DB.prepare(
      "SELECT q.id, q.slug, q.listing, q.name, q.question, q.answer, q.status FROM questions q JOIN listing_owners o ON o.slug=q.slug AND o.email=? WHERE q.status IN ('open','answered') ORDER BY q.status='answered', q.id DESC LIMIT 100").bind(email).all();
    return json({ questions: results });
  },

  "POST /api/leader/answer": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req); const id = Number(b && b.id) || 0, answer = clip(b && b.answer, 800);
    if (answer.length < 2) return bad("Write your answer first.");
    const q = await env.DB.prepare("SELECT q.id, q.email, q.listing FROM questions q JOIN listing_owners o ON o.slug=q.slug AND o.email=? WHERE q.id=?").bind(email, id).first();
    if (!q) return bad("You can only answer questions about listings you manage.", 403);
    await env.DB.prepare("UPDATE questions SET answer=?, answered_by=?, answered_at=datetime('now'), status='answered' WHERE id=?").bind(answer, email, id).run();
    try { await sendMail(env, q.email, `${q.listing} answered your question`,
      `${q.listing} answered your question on CenTex Homeschool Hub:\n\n"${answer}"\n\nSee it on their listing: ${env.SITE_URL || "https://centexhomeschool.org"}\n\nCenTex Homeschool Hub`); } catch (e) {}
    return json({ ok: true });
  },

  // ---------- owner moderation ----------
  "GET /api/admin/newsletters": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT id, subject, status, created_at, approved_at, sent_at, total, sent FROM newsletters WHERE status!='deleted' ORDER BY id DESC LIMIT 24").all();
    const subs = await env.DB.prepare("SELECT COUNT(DISTINCT email) AS n FROM subscribers WHERE unsubscribed_at IS NULL").first();
    return json({ newsletters: results, subscribers: subs.n, mailingAddress: !!env.MAILING_ADDRESS, emailOn: !!env.EMAIL });
  },

  "GET /api/admin/newsletter/preview": async (req, env) => {
    const id = Number(new URL(req.url).searchParams.get("id")) || 0;
    const nl = await env.DB.prepare("SELECT html FROM newsletters WHERE id=?").bind(id).first();
    if (!nl) return bad("Not found.", 404);
    return new Response(personalize(nl.html, env, ""), { headers: { "content-type": "text/html; charset=utf-8" } });
  },

  "POST /api/admin/newsletter/test": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0;
    const nl = await env.DB.prepare("SELECT subject, html FROM newsletters WHERE id=?").bind(id).first();
    if (!nl) return bad("Not found.", 404);
    const to = (env.ADMIN_EMAIL || "").split(",")[0].trim(); if (!to) return bad("Set ADMIN_EMAIL first.");
    const html = personalize(nl.html, env, "");
    const ok = await sendMail(env, to, `[Test] ${nl.subject}`, htmlToText(html), html);
    if (!ok) return bad("Email sending isn't switched on yet, so the test couldn't be sent.", 503);
    return json({ ok: true, to });
  },

  "POST /api/admin/newsletter/approve": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0;
    if (!env.EMAIL) return bad("Email sending isn't switched on yet.", 503);
    if (!env.MAILING_ADDRESS) return bad("Add your mailing address (MAILING_ADDRESS) first. Newsletters must include one by law.");
    const nl = await env.DB.prepare("SELECT id FROM newsletters WHERE id=? AND status='draft'").bind(id).first();
    if (!nl) return bad("Only drafts can be approved.");
    await env.DB.prepare("INSERT OR IGNORE INTO newsletter_sends (newsletter_id, email) SELECT ?, email FROM subscribers WHERE unsubscribed_at IS NULL GROUP BY email").bind(id).run();
    const t = await env.DB.prepare("SELECT COUNT(*) AS n FROM newsletter_sends WHERE newsletter_id=?").bind(id).first();
    await env.DB.prepare("UPDATE newsletters SET status='sending', approved_at=datetime('now'), total=? WHERE id=?").bind(t.n, id).run();
    const sent = await processNewsletters(env, NL_BATCH);
    return json({ ok: true, total: t.n, sentNow: sent });
  },

  // Facebook post queue in the owner console.
  "GET /api/admin/social": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT * FROM social_posts WHERE status != 'discarded' AND (status != 'posted' OR posted_at > datetime('now','-14 days')) ORDER BY post_on, id LIMIT 60").all();
    return json({ posts: results, autoPost: fbReady(env) });
  },
  "POST /api/admin/social": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0;
    if (!id) return bad("Missing post.");
    if (b.action === "save" || b.action === "approve") {
      const text = clip(b.text, 2000), on = /^\d{4}-\d{2}-\d{2}$/.test(b.post_on || "") ? b.post_on : null;
      if (!text) return bad("The post is empty.");
      await env.DB.prepare(`UPDATE social_posts SET text=?, post_on=COALESCE(?, post_on)${b.action === "approve" ? ", status='approved', error=NULL" : ""} WHERE id=? AND status IN ('draft','approved','failed')`).bind(text, on, id).run();
    } else if (b.action === "discard") await env.DB.prepare("UPDATE social_posts SET status='discarded' WHERE id=? AND status IN ('draft','approved','failed')").bind(id).run();
    else if (b.action === "unapprove") await env.DB.prepare("UPDATE social_posts SET status='draft' WHERE id=? AND status='approved'").bind(id).run();
    else if (b.action === "posted") await env.DB.prepare("UPDATE social_posts SET status='posted', posted_at=datetime('now') WHERE id=? AND status IN ('draft','approved','failed')").bind(id).run();
    else return bad("Unknown action.");
    return json({ ok: true });
  },

  // Traffic report for the owner console and the weekly upkeep task.
  "GET /api/admin/traffic": async (req, env) => {
    const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const q = (sql) => env.DB.prepare(sql).bind(since).all().then((r) => r.results);
    const [byDay, pages, refs, searches, noResults, listings, demand] = await Promise.all([
      q("SELECT day, SUM(n) AS views FROM pageviews WHERE day >= ? GROUP BY day ORDER BY day"),
      q("SELECT path, SUM(n) AS views FROM pageviews WHERE day >= ? GROUP BY path ORDER BY views DESC LIMIT 25"),
      q("SELECT ref, SUM(n) AS views FROM pageviews WHERE day >= ? AND ref != '' GROUP BY ref ORDER BY views DESC LIMIT 15"),
      q("SELECT q, SUM(n) AS times, MIN(results) AS results FROM searches WHERE day >= ? GROUP BY q ORDER BY times DESC LIMIT 25"),
      q("SELECT q, SUM(n) AS times FROM searches WHERE day >= ? AND results = 0 GROUP BY q ORDER BY times DESC LIMIT 25"),
      q("SELECT listing_slug AS slug, SUM(kind='view') AS views, SUM(kind='website') AS website, SUM(kind='register') AS register FROM clicks WHERE created_at >= ? GROUP BY listing_slug ORDER BY views DESC LIMIT 25"),
      q("SELECT town, COUNT(*) AS quizzes, SUM(local_matches = 0) AS no_local FROM demand WHERE created_at >= ? GROUP BY town ORDER BY no_local DESC, quizzes DESC LIMIT 15"),
    ]);
    return json({ days, byDay, pages, refs, searches, noResults, listings, demand });
  },

  // Claim invites in the owner console (same queue as the emailed review page).
  "GET /api/admin/invites": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT id, listing, slug, to_email, subject, body, status, sent_at, created_at, send_after FROM claim_invites WHERE status != 'discarded' ORDER BY CASE status WHEN 'draft' THEN 0 WHEN 'queued' THEN 1 WHEN 'sending' THEN 2 ELSE 3 END, id").all();
    const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM claim_invites WHERE status IN ('sent','sending') AND sent_at > datetime('now','-1 day')").first();
    return json({ invites: results, perDay: Math.max(1, Number(env.INVITES_PER_DAY) || 25), sentLast24h: today.n || 0, emailOn: !!env.EMAIL });
  },
  "POST /api/admin/invites": async (req, env) => {
    const b = await body(req) || {};
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean).slice(0, 500);
    if (!ids.length) return bad("Pick at least one invite.");
    const ph = ids.map(() => "?").join(",");
    if (b.action === "discard") {
      const r = await env.DB.prepare(`UPDATE claim_invites SET status='discarded' WHERE status IN ('draft','queued') AND id IN (${ph})`).bind(...ids).run();
      return json({ ok: true, discarded: r.meta.changes });
    }
    if (b.action !== "approve") return bad("Unknown action.");
    const r = await env.DB.prepare(`UPDATE claim_invites SET status='queued' WHERE status='draft' AND id IN (${ph})`).bind(...ids).run();
    const q = await sendQueuedInvites(env);
    return json({ ok: true, approved: r.meta.changes, ...q });
  },
  "POST /api/admin/newsletter/delete": async (req, env) => {
    const b = await body(req) || {};
    await env.DB.prepare("UPDATE newsletters SET status='deleted' WHERE id=? AND status='draft'").bind(Number(b.id) || 0).run();
    return json({ ok: true });
  },

  // ---------- Featured perk: newsletter spotlight (photo + their own words), twice a year ----------
  "GET /api/leader/spotlight": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const slug = clip(new URL(req.url).searchParams.get("slug"), 120);
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (!owned) return bad("Not your listing.", 403);
    const last = await env.DB.prepare("SELECT id, text, status, created_at, used_at FROM spotlights WHERE slug=? AND status IN ('pending','used') ORDER BY id DESC LIMIT 1").bind(slug).first();
    let next = null;
    if (last) { const d = new Date(last.created_at.replace(" ", "T") + "Z"); d.setMonth(d.getMonth() + SPOTLIGHT_MONTHS); if (d > new Date()) next = d.toISOString().slice(0, 10); }
    return json({ last: last ? { ...last, photo: `/api/photo/spotlight/${last.id}` } : null, nextAvailable: next });
  },

  "POST /api/leader/spotlight": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req) || {}; const slug = clip(b.slug, 120), text = clip(b.text, 500), photo = String(b.photo || "");
    const owned = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=? AND email=?").bind(slug, email).first();
    if (!owned) return bad("You can only submit a spotlight for a listing you manage.", 403);
    const ov = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
    const plan = ov ? (JSON.parse(ov.data).plan || "") : "";
    if (!["featured", "partner", "enhanced"].includes(plan)) return bad("Newsletter spotlights are part of the Featured listing.", 403);
    const recent = await env.DB.prepare(`SELECT COUNT(*) AS n FROM spotlights WHERE slug=? AND status IN ('pending','used') AND created_at > datetime('now','-${SPOTLIGHT_MONTHS} months')`).bind(slug).first();
    if (recent.n) return bad("You've already used this spotlight in the last 6 months. Featured listings get one twice a year.");
    if (text.length < 40) return bad("Tell families a little more, at least a couple of sentences.");
    const m = photo.match(/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return bad("Add a photo (JPG or PNG).");
    if (m[2].length > 1600000) return bad("That photo is too large. Try a smaller one.");
    const problem = privacyProblem(text); if (problem) return bad(problem);
    const mod = await screenText(env, text);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, text, email, ""); return bad(blockMsg(mod)); }
    await env.DB.prepare("INSERT INTO spotlights (slug, listing, email, text, photo_type, photo) VALUES (?,?,?,?,?,?)")
      .bind(slug, clip(b.listing, 140), email, text, m[1], m[2]).run();
    await notifyOwner(env, `Newsletter spotlight submitted: ${clip(b.listing, 140)}`,
      `${clip(b.listing, 140)} submitted their twice-a-year newsletter spotlight. It will be included in the next newsletter draft.\n\n"${text}"`);
    return json({ ok: true });
  },

  "GET /api/admin/activity": async (req, env) => {
    const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
    return json({ days, listings: await listingActivity(env, `-${days} days`, "+1 day") });
  },

  "GET /api/admin/news": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT id, title, source, url, published, region, topic, status FROM news ORDER BY published DESC, id DESC LIMIT 100").all();
    return json({ news: results });
  },
  "POST /api/admin/news/status": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0; const st = b.status === "live" ? "live" : "hidden";
    await env.DB.prepare("UPDATE news SET status=? WHERE id=?").bind(st, id).run();
    return json({ ok: true });
  },

  "GET /api/admin/referrals": async (req, env) => {
    const { results } = await env.DB.prepare(
      "SELECT r.email, r.ref, COUNT(DISTINCT s.email) AS n, MAX(s.created_at) AS last FROM subscribers s JOIN subscribers r ON r.ref=s.referred_by WHERE s.referred_by IS NOT NULL GROUP BY r.email, r.ref ORDER BY n DESC, last DESC LIMIT 25").all();
    const tot = await env.DB.prepare("SELECT COUNT(DISTINCT email) AS n FROM subscribers WHERE referred_by IS NOT NULL").first();
    return json({ referrers: results, total: tot.n });
  },

  "GET /api/admin/flags": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT id, kind, item_id, action, categories, reason, excerpt, email, name, status, created_at FROM moderation_flags ORDER BY status='open' DESC, id DESC LIMIT 100").all();
    return json({ flags: results.map((f) => ({ ...f, labels: String(f.categories || "").split(",").filter(Boolean).map((c) => MOD_LABELS[c] || c) })) });
  },

  "POST /api/admin/flags/resolve": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0;
    const f = await env.DB.prepare("SELECT kind, item_id FROM moderation_flags WHERE id=?").bind(id).first();
    if (!f) return bad("Not found.", 404);
    const approve = b.action === "approve";
    const map = {
      post: ["board_posts", "approved", "removed"], event: ["events", "approved", "removed"], question: ["questions", "open", "hidden"],
      answer: ["question_answers", "live", "removed"], job: ["jobs", "live", "removed"],
    }[f.kind];
    if (map && f.item_id) {
      const [table, ok, gone] = map;
      if (approve) await env.DB.prepare(`UPDATE ${table} SET status=? WHERE id=? AND status='held'`).bind(ok, f.item_id).run();
      else await env.DB.prepare(`UPDATE ${table} SET status=? WHERE id=?`).bind(gone, f.item_id).run();
    }
    await env.DB.prepare("UPDATE moderation_flags SET status=?, resolved_at=datetime('now') WHERE id=?").bind(approve ? "approved" : "removed", id).run();
    return json({ ok: true });
  },

  "GET /api/admin/moderation": async (req, env) => {
    const [{ results: posts }, { results: evs }, { results: qs }, { results: answers }] = await Promise.all([
      env.DB.prepare("SELECT id, name, email, town, ages, want, details, created_at FROM board_posts WHERE status='approved' AND expires_at > datetime('now') ORDER BY id DESC LIMIT 50").all(),
      env.DB.prepare("SELECT id, name, email, title, event_date, event_time, town, place, host, link, details FROM events WHERE status='approved' AND event_date >= date('now','-1 day') ORDER BY event_date LIMIT 50").all(),
      env.DB.prepare("SELECT id, listing, name, question, answer, status FROM questions WHERE status IN ('open','answered') ORDER BY id DESC LIMIT 30").all(),
      env.DB.prepare("SELECT a.id, a.name, a.email, a.answer, a.from_school, q.listing, q.question FROM question_answers a JOIN questions q ON q.id=a.question_id WHERE a.status='live' ORDER BY a.id DESC LIMIT 50").all(),
    ]);
    return json({ posts, events: evs, questions: qs, answers });
  },

  "POST /api/admin/moderate": async (req, env) => {
    const b = await body(req) || {};
    const table = { post: "board_posts", event: "events", question: "questions", answer: "question_answers" }[b.kind];
    const status = { remove: "removed", hide: "hidden" }[b.action];
    if (!table || !status) return bad("Unknown action.");
    await env.DB.prepare(`UPDATE ${table} SET status=? ${table === "questions" || table === "question_answers" ? "" : ", reviewed_at=datetime('now')"} WHERE id=?`).bind(table === "questions" ? "hidden" : "removed", Number(b.id) || 0).run();
    return json({ ok: true });
  },


  // ---------- jobs board ----------
  "GET /api/jobs": async (req, env) => {
    const me = await leaderEmail(req, env);
    const { results } = await env.DB.prepare(
      "SELECT id, email, name, kind, title, org, town, pay, schedule, details, apply_link, created_at FROM jobs WHERE status='live' AND expires_at > datetime('now') ORDER BY id DESC LIMIT 100").all();
    let mine = [];
    if (me) ({ results: mine } = await env.DB.prepare("SELECT id, kind, title, status FROM jobs WHERE email=? AND status='awaiting_payment' ORDER BY id DESC").bind(me).all());
    return json({ jobs: results.map(({ email, ...r }) => ({ ...r, mine: email === me })), awaitingPayment: mine });
  },

  "POST /api/jobs": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req) || {};
    const kind = b.kind === "hiring" ? "hiring" : "seeking";
    const title = clip(b.title, 100), details = clip(b.details, 800), link = clip(b.link, 300);
    if (!title) return bad(kind === "hiring" ? "Add a job title." : "Add a short headline, like \"Math tutor for a 7th grader\".");
    if (details.length < 20) return bad("Add a few more details.");
    if (link && !/^https?:\/\//i.test(link)) return bad("The link should start with https://");
    const problem = privacyProblem(details + " " + title); if (problem) return bad(problem);
    if (kind === "hiring" && !clip(b.org, 100)) return bad("Add the name of your co-op, school or business.");
    // Featured vendors post jobs free: live right away for 30 days.
    let featured = false;
    if (kind === "hiring") {
      const { results: owned } = await env.DB.prepare("SELECT o.data FROM listing_overrides o JOIN listing_owners w ON w.slug=o.slug WHERE w.email=?").bind(email).all();
      featured = owned.some((r) => { try { return ["featured", "partner", "enhanced"].includes(JSON.parse(r.data).plan); } catch { return false; } });
    }
    if (!paidOn(env)) featured = true; // paid plans off: every job post is free and goes live right away
    const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE email=? AND status IN ('live','awaiting_payment','held') AND (expires_at IS NULL OR expires_at > datetime('now'))").bind(email).first();
    if (open.n >= 5) return bad("You have 5 active posts. Remove one to add another.");
    const mod = await screenText(env, title + "\n" + details);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, title + "\n" + details, email, ""); return bad(blockMsg(mod)); }
    const r = await env.DB.prepare(
      `INSERT INTO jobs (email, name, kind, title, org, town, pay, schedule, details, apply_link, status, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?, ${kind === "hiring" && !featured ? "NULL" : kind === "hiring" ? "datetime('now','+30 days')" : "datetime('now','+60 days')"})`
    ).bind(email, prof.name, kind, title, clip(b.org, 100), clip(b.town, 40), clip(b.pay, 60), clip(b.schedule, 80), details, kind === "hiring" ? link : "", mod.action === "hold" ? "held" : kind === "hiring" && !featured ? "awaiting_payment" : "live").run();
    await recordFlag(env, "job", r.meta.last_row_id, mod, title + " — " + details, email, prof.name);
    if (featured) return json({ ok: true, id: r.meta.last_row_id, live: true });
    if (kind === "hiring") await notifyOwner(env, `Job post awaiting payment: ${title}`,
      `${clip(b.org, 100)} posted "${title}" (${clip(b.town, 40)}).\nPoster: ${prof.name} <${email}>\nMark it paid on your owner page once the $39 payment comes through.`);
    return json({ ok: true, id: r.meta.last_row_id, needsPayment: kind === "hiring" });
  },

  "POST /api/jobs/remove": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req);
    await env.DB.prepare("UPDATE jobs SET status='removed' WHERE id=? AND email=?").bind(Number(b && b.id) || 0, email).run();
    return json({ ok: true });
  },

  "POST /api/jobs/reply": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const prof = await profileOf(env, email); if (!prof) return bad("Add your display name first.");
    const b = await body(req); const message = clip(b && b.message, 1200);
    if (message.length < 10) return bad("Write a short message.");
    const job = await env.DB.prepare("SELECT email, kind, title FROM jobs WHERE id=? AND status='live'").bind(Number(b.id) || 0).first();
    if (!job) return bad("That post is no longer up.", 404);
    const mod = await screenText(env, message);
    if (mod.action === "hold") { await recordFlag(env, "blocked", 0, mod, message, email, ""); return bad(blockMsg(mod)); }
    await recordFlag(env, "reply", Number(b.id) || 0, mod, message, email, prof.name);
    let sent = false;
    try {
      sent = await sendMail(env, job.email, `${prof.name} responded to "${job.title}" on CenTex Homeschool Hub`,
        `${prof.name}${prof.town ? " (" + prof.town + ")" : ""} responded to your post "${job.title}":\n\n"${message}"\n\nTo write back, just reply to this email (it goes to ${email}). They chose to share it by responding.\n\nCenTex Homeschool Hub`, null, { replyTo: email });
    } catch (e) { console.error("job reply failed", e.code, e.message); }
    if (!sent) return bad("Responses aren't switched on yet. Please check back soon.", 503);
    return json({ ok: true });
  },

  "GET /api/admin/jobs": async (req, env) => {
    const { results } = await env.DB.prepare(
      "SELECT id, email, name, kind, title, org, town, pay, details, apply_link, status, created_at, expires_at FROM jobs WHERE status='awaiting_payment' OR (status='live' AND expires_at > datetime('now')) ORDER BY status, id DESC LIMIT 100").all();
    return json({ jobs: results });
  },

  "POST /api/admin/jobs": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id) || 0;
    if (b.action === "activate") {
      await env.DB.prepare("UPDATE jobs SET status='live', expires_at=datetime('now','+30 days') WHERE id=? AND status='awaiting_payment'").bind(id).run();
      const job = await env.DB.prepare("SELECT email, title FROM jobs WHERE id=?").bind(id).first();
      if (job) { try { await sendMail(env, job.email, `Your job post is live: ${job.title}`,
        `Thanks! Your post "${job.title}" is now live on CenTex Homeschool Hub for 30 days.\n\nSee it here: ${env.SITE_URL || "https://centexhomeschool.org"}/#jobs\n\nCenTex Homeschool Hub`); } catch (e) {} }
    } else if (b.action === "remove") {
      await env.DB.prepare("UPDATE jobs SET status='removed' WHERE id=?").bind(id).run();
    } else return bad("Unknown action.");
    return json({ ok: true });
  },


  "POST /api/leader/create-listing": async (req, env) => {
    const email = await leaderEmail(req, env); if (!email) return bad("Sign in first.", 401);
    const b = await body(req) || {};
    const n = clip(b.name, 80), town = clip(b.town, 40), d = clip(b.description, DESC_FREE), subjects = clip(b.subjects, 120);
    if (!n) return bad("Add your name or business name.");
    if (!town) return bad("Add the town you're based in.");
    if (!subjects) return bad("List the subjects you teach.");
    if (d.length < 20) return bad("Add a short description (up to 75 characters).");
    let site = normSite(b.site); if (clip(b.site, 300) && !site) return bad("That website doesn't look like a web address, e.g. www.example.com");
    let fb = normFb(b.fb); if (clip(b.fb, 300) && !fb) return bad("That Facebook page doesn't look right, e.g. facebook.com/yourgroup");
    if (site && isFbUrl(site)) { if (!fb) fb = site; site = ""; }
    const problem = privacyProblem(d + " " + n); if (problem) return bad(problem);
    const mod = await screenText(env, n + "\n" + d + "\n" + subjects);
    if (mod.action === "hold") { await recordFlag(env, "tutor listing", 0, mod, n + " — " + d, email, n); return bad(blockMsg(mod)); }
    const mine = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_listings WHERE email=? AND status='live'").bind(email).first();
    if (mine.n >= 3) return bad("You can create up to 3 listings.");
    const base = n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "tutor";
    const slug = base + "-" + randomToken(2);
    const format = ["In person", "Online", "In person or online"].includes(b.format) ? b.format : "";
    const data = { n, town, type: "tutor", tags: subjects.split(/[,;/]+/).map((t) => t.trim()).filter(Boolean).slice(0, 6), days: [],
      ages: clip(b.ages, 40), cost: clip(b.rate, 60), sched: format, d, site, ...(fb ? { fb } : {}) };
    await env.DB.batch([
      env.DB.prepare("INSERT INTO user_listings (slug, email, data) VALUES (?,?,?)").bind(slug, email, JSON.stringify(data)),
      env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(slug, email, n, "tutor", new Date().toISOString()),
      env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO NOTHING").bind(slug, JSON.stringify({ claimed: true }), new Date().toISOString(), email),
    ]);
    await recordFlag(env, "tutor listing", 0, mod, n + " — " + d, email, n);
    return json({ ok: true, slug });
  },

  "POST /api/admin/plan": async (req, env) => {
    const b = await body(req) || {}; const slug = clip(b.slug, 140);
    const plan = ["", "featured"].includes(b.plan) ? b.plan : null;
    if (!slug || plan === null) return bad("Pick a listing and plan.");
    const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
    const prev = prevRow ? JSON.parse(prevRow.data) : {};
    if (plan) prev.plan = plan; else delete prev.plan;
    await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
      .bind(slug, JSON.stringify(prev), new Date().toISOString(), "owner").run();
    return json({ ok: true });
  },

  "GET /api/admin/user-listings": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT slug, email, data, created_at FROM user_listings WHERE status='live' ORDER BY created_at DESC LIMIT 100").all();
    return json({ listings: results.map((r) => ({ ...r, data: JSON.parse(r.data) })) });
  },

  "GET /api/admin/removed-listings": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT slug, email, data, created_at FROM user_listings WHERE status='removed' ORDER BY created_at DESC LIMIT 100").all();
    return json({ listings: results.map((r) => ({ ...r, data: JSON.parse(r.data) })) });
  },
  "POST /api/admin/user-listings/restore": async (req, env) => {
    const b = await body(req); const slug = clip(b && b.slug, 140);
    await env.DB.prepare("UPDATE user_listings SET status='live' WHERE slug=?").bind(slug).run();
    return json({ ok: true });
  },
  "POST /api/admin/user-listings/remove": async (req, env) => {
    const b = await body(req); const slug = clip(b && b.slug, 140);
    await env.DB.prepare("UPDATE user_listings SET status='removed' WHERE slug=?").bind(slug).run();
    return json({ ok: true });
  },

  // ---------- admin (owner only, via Cloudflare Access) ----------
  "GET /api/admin/me": async (req, env) => json({ admin: !!(await adminEmail(req, env)) }),

  "GET /api/admin/claims": async (req, env) => {
    const { results } = await env.DB.prepare("SELECT * FROM claims WHERE status='pending' ORDER BY id DESC LIMIT 200").all();
    const { results: recent } = await env.DB.prepare("SELECT id, slug, listing, email, name, role, status, reviewed_at, created_at FROM claims WHERE status!='pending' ORDER BY COALESCE(reviewed_at, created_at) DESC LIMIT 25").all();
    return json({ claims: results, recent });
  },

  "POST /api/admin/claims/approve": async (req, env) => {
    const b = await body(req); const id = Number(b && b.id); if (!id) return bad("Missing id.");
    const c = await env.DB.prepare("SELECT * FROM claims WHERE id=? AND status IN ('pending','rejected','revoked')").bind(id).first();
    if (!c) return bad("That claim is already approved.", 404);
    const stamp = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(c.slug, c.email, c.name, c.role, stamp),
      env.DB.prepare("UPDATE claims SET status='approved', reviewed_at=? WHERE id=?").bind(stamp, id),
    ]);
    // Mark the listing as claimed so families see it's managed by the group.
    const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(c.slug).first();
    const prev = prevRow ? JSON.parse(prevRow.data) : {};
    await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at")
      .bind(c.slug, JSON.stringify({ ...prev, claimed: true }), stamp, "owner").run();
    try {
      const paid = ["class", "micro", "tutor"].includes(c.type);
      await sendManagerWelcome(env, { to: c.email, name: c.name, listing: c.listing, slug: c.slug, why: `Your claim for ${c.listing} is approved.` });
    } catch (e) { console.error("approval email failed", e.code, e.message); }
    return json({ ok: true });
  },

  // Take management access away after approving (the listing goes back to unclaimed if nobody else manages it).
  "POST /api/admin/claims/recheck": async (req, env) => {
    const b = await body(req); const c = await env.DB.prepare("SELECT * FROM claims WHERE id=?").bind(Number(b && b.id)).first(); if (!c) return bad("Claim not found.", 404);
    const prev = (() => { try { return JSON.parse(c.verify || "{}"); } catch { return {}; } })();
    const v = await verifyClaim(env, c.slug, c.email, prev.proof || ""); if (prev.confirmedBy) v.confirmedBy = prev.confirmedBy;
    await env.DB.prepare("UPDATE claims SET verify=? WHERE id=?").bind(JSON.stringify(v), c.id).run();
    return json({ ok: true, verify: v });
  },
  // Email the contact address the group publishes on its own website and ask them to confirm the claim with one click.
  "POST /api/admin/claims/ask-contact": async (req, env) => {
    const b = await body(req); const c = await env.DB.prepare("SELECT * FROM claims WHERE id=?").bind(Number(b && b.id)).first(); if (!c) return bad("Claim not found.", 404);
    const v = (() => { try { return JSON.parse(c.verify || "{}"); } catch { return {}; } })();
    const to = clip(b.to, 160).toLowerCase(); if (!(v.siteEmails || []).includes(to)) return bad("Pick one of the addresses published on their website.");
    const token = randomToken(16); v.askToken = token; v.askedTo = to; v.askedAt = new Date().toISOString();
    await env.DB.prepare("UPDATE claims SET verify=? WHERE id=?").bind(JSON.stringify(v), c.id).run();
    const site = env.SITE_URL || "https://centexhomeschool.org";
    const ok = await sendMail(env, to, `Did ${c.name || "someone"} from ${c.listing} ask to manage your listing?`,
      `Hello,\n\nWe found this address on ${c.listing}'s website. ${c.name || "Someone"}${c.role ? " (" + c.role + ")" : ""} using ${c.email} asked to manage ${c.listing}'s free listing on CenTex Homeschool Hub, a directory for Central Texas homeschool families.\n\nIf they're part of your team, confirm with one click: ${site}/api/claim/confirm?t=${token}\n\nIf you don't recognize them, just ignore this email and nothing will change.\n\nThanks,\nBerkli\nCenTex Homeschool Hub`);
    return ok ? json({ ok: true }) : bad("The email didn't send.", 502);
  },
  "POST /api/admin/claims/revoke": async (req, env) => {
    const b = await body(req); const id = Number(b && b.id); if (!id) return bad("Missing id.");
    const c = await env.DB.prepare("SELECT * FROM claims WHERE id=?").bind(id).first(); if (!c) return bad("Claim not found.", 404);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM listing_owners WHERE slug=? AND email=?").bind(c.slug, c.email),
      env.DB.prepare("UPDATE claims SET status='revoked', reviewed_at=? WHERE id=?").bind(new Date().toISOString(), id),
    ]);
    const left = await env.DB.prepare("SELECT 1 FROM listing_owners WHERE slug=?").bind(c.slug).first();
    if (!left) {
      const row = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(c.slug).first();
      if (row) { const d = JSON.parse(row.data); delete d.claimed; await env.DB.prepare("UPDATE listing_overrides SET data=? WHERE slug=?").bind(JSON.stringify(d), c.slug).run(); }
    }
    return json({ ok: true });
  },
  "POST /api/admin/claims/reject": async (req, env) => {
    const b = await body(req); const id = Number(b && b.id); if (!id) return bad("Missing id.");
    await env.DB.prepare("UPDATE claims SET status='rejected', reviewed_at=? WHERE id=?").bind(new Date().toISOString(), id).run();
    return json({ ok: true });
  },

  // Drill-down behind each "At a glance" number.
  "GET /api/admin/detail": async (req, env) => {
    const what = new URL(req.url).searchParams.get("what") || "";
    const all = async (sql) => (await env.DB.prepare(sql).all()).results;
    const Q = {
      subscribers: "SELECT email, source, created_at, COALESCE(weekly_quotes,1) AS quotes, referred_by FROM subscribers WHERE unsubscribed_at IS NULL GROUP BY email ORDER BY created_at DESC LIMIT 500",
      alerts: "SELECT email, listing, town, status_at_signup, created_at FROM alerts ORDER BY created_at DESC LIMIT 500",
      claimed: "SELECT w.slug, w.email, w.name, w.role, w.approved_at, COALESCE((SELECT c.listing FROM claims c WHERE c.slug=w.slug ORDER BY c.id DESC LIMIT 1), (SELECT json_extract(u.data,'$.n') FROM user_listings u WHERE u.slug=w.slug)) AS listing FROM listing_owners w ORDER BY w.approved_at DESC LIMIT 500",
      quizzes: "SELECT town, age, faith, want, interest, matches, local_matches, created_at FROM demand ORDER BY created_at DESC LIMIT 500",
      submissions: "SELECT id, kind, name, town, website, contact, email, details, availability, registration_opens, status, created_at, dupes FROM submissions ORDER BY (status='new') DESC, created_at DESC LIMIT 200",
      outbox: "SELECT to_email, listing, kind, subject, status, created_at FROM outbox WHERE status='queued' ORDER BY created_at DESC LIMIT 500",
    };
    if (!Q[what]) return bad("Unknown list.");
    return json({ what, rows: await all(Q[what]) });
  },

  // Publish a "Add a listing" request as a live directory listing, and tell the submitter.
  "POST /api/admin/submissions/approve": async (req, env) => {
    const r = await approveSubmission(env, await body(req) || {});
    return r.ok ? json(r) : bad(r.error, r.status);
  },
  // Owner adds a listing directly: live immediately, no review.
  "POST /api/admin/listings/create": async (req, env) => {
    const b = await body(req) || {};
    const n = clip(b.n, 140), town = clip(b.town, 60);
    const type = ["coop", "group", "class", "micro", "tutor", "activity"].includes(b.type) ? b.type : "";
    if (!n || !town || !type) return bad("Add a name, town and type.");
    let site = normSite(b.site); if (clip(b.site, 300) && !site) return bad("That website doesn't look like a web address, e.g. www.example.com");
    let fb = normFb(b.fb); if (clip(b.fb, 300) && !fb) return bad("That Facebook page doesn't look right, e.g. facebook.com/yourgroup");
    if (site && isFbUrl(site)) { if (!fb) fb = site; site = ""; }
    const manager = clip(b.manager, 160).toLowerCase();
    if (manager && !EMAIL_RE.test(manager)) return bad("The manager email doesn't look right.");
    const dupe = await env.DB.prepare("SELECT 1 FROM user_listings WHERE status='live' AND lower(json_extract(data,'$.n'))=lower(?)").bind(n).first();
    if (dupe && !b.force) return bad("A listing with that name is already live. Click again to add it anyway.", 409);
    const slug = (n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "listing") + "-" + randomToken(2);
    const tags = String(b.tags || "").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6);
    const data = { n, town, type, tags, days: [], d: clip(b.d, 300), site, ...(fb ? { fb } : {}), ages: clip(b.ages, 40), sched: clip(b.sched, 120) };
    const owner = await adminEmail(req, env), stamp = new Date().toISOString();
    const stmts = [env.DB.prepare("INSERT INTO user_listings (slug, email, data) VALUES (?,?,?)").bind(slug, manager || owner, JSON.stringify(data))];
    if (manager) {
      stmts.push(env.DB.prepare("INSERT OR REPLACE INTO listing_owners (slug, email, name, role, approved_at) VALUES (?,?,?,?,?)").bind(slug, manager, "", "manager", stamp));
      stmts.push(env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO NOTHING").bind(slug, JSON.stringify({ claimed: true }), stamp, "owner"));
    }
    await env.DB.batch(stmts);
    let emailed = false;
    if (manager && b.notify) {
      const site0 = env.SITE_URL || "https://centexhomeschool.org";
      try {
        emailed = await sendManagerWelcome(env, { to: manager, name: "", listing: n, slug, why: `${n} is now listed in the CenTex Homeschool Hub directory, where Central Texas families look for co-ops, classes and activities.` });
      } catch (e) { console.error("manager email failed", e && e.message); }
    }
    return json({ ok: true, slug, emailed });
  },
  // Unpublish / republish any directory listing (built-in or added). Hidden listings stay in the data so they can come back.
  "POST /api/admin/listings/visibility": async (req, env) => {
    const b = await body(req) || {}; const slug = clip(b.slug, 140); if (!slug) return bad("Pick a listing.");
    const prevRow = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
    const prev = prevRow ? JSON.parse(prevRow.data) : {};
    if (b.hidden) { prev.hidden = true; prev.hiddenAt = new Date().toISOString(); prev.hiddenName = clip(b.name, 140); }
    else { delete prev.hidden; delete prev.hiddenAt; delete prev.hiddenName; }
    await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
      .bind(slug, JSON.stringify(prev), new Date().toISOString(), "owner").run();
    return json({ ok: true });
  },
  // Paste a website or Facebook page: read it and draft a listing for the owner to check and publish.
  "POST /api/admin/listings/draft": async (req, env) => {
    const b = await body(req) || {}; const url = normSite(b.url);
    if (!url) return bad("Paste a website or Facebook page link.");
    let html = "";
    try {
      const r = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; CenTexHomeschoolHub/1.0; +https://centexhomeschool.org)", accept: "text/html" }, signal: AbortSignal.timeout(12000) });
      html = (await r.text()).slice(0, 400000);
    } catch (e) { return bad("Couldn't open that page. Check the link, or fill in the form by hand."); }
    const meta = (prop) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, "i")) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i")); return m ? m[1] : ""; };
    const dec = (t) => String(t || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
    const title = dec(meta("og:title") || (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || "").trim();
    const desc = dec(meta("og:description") || meta("description")).trim();
    const site = dec(meta("og:site_name")).trim();
    const locality = (html.match(/"addressLocality"\s*:\s*"([^"]+)"/) || [])[1] || "";
    const text = dec(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 5000);
    const TOWNS = ["Liberty Hill", "Leander", "Cedar Park", "Round Rock", "Pflugerville", "Georgetown", "Austin", "Hutto", "Dripping Springs", "Wimberley", "Kyle", "Bastrop area"];
    const TAGS = ["Christian", "Catholic", "Orthodox Christian", "Latter-day Saint", "Jewish", "Muslim", "Interfaith", "Secular", "Classical", "Charlotte Mason", "Nature-based", "STEM", "Arts", "Gifted / 2e", "Littles welcome", "Spanish-speaking",
      "Gymnastics", "Swim", "Martial arts", "Sports", "Baseball", "Soccer", "Climbing", "Skating", "Dance", "Horseback", "Archery & fencing", "Kid gyms & play", "Bowling & mini golf",
      "Music", "Art", "Theater", "Cooking", "Coding", "Makerspace & robotics", "Chess", "Museums", "Texas history", "Zoos & animals", "Nature centers & gardens", "State parks", "Farms & living history", "Caves", "Stargazing", "Libraries", "Outdoor skills", "Clubs & 4-H"];
    let d = { n: (site || title.split(/\s[|–—-]\s/)[0] || "").slice(0, 140), type: "", town: TOWNS.find((t) => locality.includes(t) || text.includes(t)) || "", d: desc.slice(0, 200), tags: [], ages: "", sched: "" };
    if (env.AI && typeof env.AI.run === "function" && (text.length > 80 || desc)) {
      try {
        const schema = { type: "object", properties: {
          n: { type: "string" }, type: { type: "string", enum: ["coop", "group", "class", "micro", "tutor", "activity"] },
          town: { type: "string", enum: TOWNS.concat([""]) }, d: { type: "string" }, tags: { type: "array", items: { type: "string", enum: TAGS } },
          ages: { type: "string" }, sched: { type: "string" } }, required: ["n", "type", "town", "d", "tags", "ages", "sched"] };
        const out = await env.AI.run(MOD_MODEL, {
          messages: [{ role: "system", content: "You turn a homeschool-related business or group's web page into a directory listing for Central Texas families. Use only facts on the page; never invent. n: the organization's name. type: coop (parents share teaching), group (support group, park days), class (drop-off classes/enrichment for homeschoolers), micro (microschool, hybrid or university-model school), tutor, or activity (sports, arts, museums, parks, gyms, field trips and other businesses kids attend). town: the listed town it is in or nearest of the allowed towns (suburbs like Bee Cave, Lakeway, Dripping Springs, Manor map to Austin; Hutto to Round Rock; Elgin/Smithville to Bastrop); empty if unknown or outside Central Texas. d: one plain sentence, max 140 characters, in your own words, saying what it offers families (mention homeschool programs or daytime classes if the page does). tags: up to 4 from the allowed list that clearly apply. ages: like '5–12' or 'K–8' only if stated, else ''. sched: meeting days/times if stated (e.g. 'Tuesdays 9–12'), else ''." },
            { role: "user", content: `URL: ${url}\nTitle: ${title}\nSite name: ${site}\nDescription: ${desc}\nLocality: ${locality}\nPage text: ${text}` }],
          response_format: { type: "json_schema", json_schema: schema }, max_tokens: 400, temperature: 0,
        });
        let r = out && out.response; if (typeof r === "string") r = JSON.parse(r);
        if (r && r.n) d = { n: clip(r.n, 140), type: r.type || "", town: TOWNS.includes(r.town) ? r.town : d.town, d: clip(r.d, 300), tags: (r.tags || []).filter((t) => TAGS.includes(t)).slice(0, 6), ages: clip(r.ages, 40), sched: clip(r.sched, 120) };
      } catch (e) { console.error("draft AI failed", e && e.message); }
    }
    if (!d.n) return bad("That page didn't give us enough to go on. Fill in the form by hand.");
    const dupe = await env.DB.prepare("SELECT 1 FROM user_listings WHERE status='live' AND lower(json_extract(data,'$.n'))=lower(?)").bind(d.n).first();
    return json({ ok: true, draft: { ...d, site: url }, thin: text.length < 300 && !desc, dupe: !!dupe });
  },
  // Email the site's park-day artwork (sized for Facebook) to the owner's inbox.
  "POST /api/admin/email-social": async (req, env) => {
    const to = (env.ADMIN_EMAIL || "").split(",")[0].trim(); if (!to) return bad("No owner email set.");
    const site = env.SITE_URL || "https://centexhomeschool.org";
    const files = [["facebook-cover.jpg", "Facebook cover photo (1640 × 624)"], ["facebook-post.jpg", "Link/post image (1200 × 630)"]];
    const attachments = [];
    for (const [f] of files) {
      const r = await env.ASSETS.fetch(new Request(`${site}/social/${f}`));
      if (r.ok) attachments.push({ content: await r.arrayBuffer(), filename: `centex-homeschool-hub-${f}`, type: "image/jpeg", disposition: "attachment" });
    }
    const ok = await sendMail(env, to, "CenTex Homeschool Hub pictures for Facebook",
      `Hi Berkli,\n\nHere's our live oak park-day picture from the website, sized for Facebook. Both are attached:\n\n- Cover photo (1640 × 624): use as the page's cover photo. On phones Facebook trims the sides, and your profile picture sits over the bottom left.\n- Post image (1200 × 630): the right size for posts and link previews.\n\nDownload links, in case attachments don't come through:\n- Cover photo: ${site}/social/facebook-cover.jpg\n- Post image: ${site}/social/facebook-post.jpg\n\nCenTex Homeschool Hub`, null, { attachments });
    return ok ? json({ ok: true, to, attached: attachments.length }) : bad("The email didn't send.", 502);
  },
  // Two emails to the owner: every listing's Facebook page to follow, and each group's publicly published contact.
  "POST /api/admin/outreach-emails": async (req, env) => {
    const to = (env.ADMIN_EMAIL || "").split(",")[0].trim(); if (!to) return bad("No owner email set.");
    const items = (await listingSites(env)).map((x) => ({ name: x.name, site: x.url, type: x.type }));
    const { results: ul } = await env.DB.prepare("SELECT data FROM user_listings WHERE status='live'").all();
    for (const r of ul) { try { const d = JSON.parse(r.data); if (d.site) items.push({ name: d.n, site: d.site, type: d.type }); } catch {} }
    const { results: hid } = await env.DB.prepare("SELECT data FROM listing_overrides WHERE data LIKE '%\"hidden\":true%'").all();
    const hiddenNames = new Set(hid.map((h) => { try { return JSON.parse(h.data).hiddenName; } catch { return ""; } }));
    const list = items.filter((x) => !hiddenNames.has(x.name));
    const out = [];
    const work = async (x) => {
      const o = { ...x, fb: "", emails: [], contact: "" };
      if (/facebook\.com/i.test(x.site)) { o.fb = x.site; out.push(o); return; }
      try {
        const r = await fetch(x.site, { headers: { "user-agent": "Mozilla/5.0 (compatible; CenTexHomeschoolHub/1.0; +https://centexhomeschool.org)" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          const html = (await r.text()).slice(0, 600000);
          const fb = [...html.matchAll(/https?:\/\/(?:www\.|m\.)?facebook\.com\/(?!sharer|share|plugins|tr\b|dialog|login|policies|privacy|help|events\/|hashtag)[A-Za-z0-9.\-_/?=]+/gi)].map((m) => m[0].replace(/[?#].*$/, "").replace(/\/+$/, ""));
          o.fb = fb.find((u) => !/facebook\.com\/(groups\/)?$/.test(u)) || "";
          const em = new Set(); for (const m of html.matchAll(/mailto:([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) em.add(m[1].toLowerCase());
          if (!em.size) for (const m of html.matchAll(/\b([a-z0-9._%+-]+@[a-z0-9.-]+\.(?:com|org|net|edu|us|co|school|academy))\b/gi)) { const e = m[1].toLowerCase(); if (!/sentry|wixpress|example|domain\.com|\.(png|jpg)$/.test(e)) em.add(e); }
          o.emails = [...em].slice(0, 2);
          const c = (html.match(/href="([^"#]*contact[^"#]*)"/i) || [])[1]; if (c) { try { o.contact = new URL(c, x.site).toString(); } catch {} }
        }
      } catch {}
      out.push(o);
    };
    for (let i = 0; i < list.length; i += 10) await Promise.all(list.slice(i, i + 10).map(work));
    out.sort((a, b) => a.name.localeCompare(b.name));
    const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const grp = (rows, f) => { const s = rows.filter((r) => r.type !== "activity"), a = rows.filter((r) => r.type === "activity"); return [["Schools, co-ops & groups", s], ["Activities & field trips", a]].filter((g) => g[1].length).map(([t, rs]) => `<h3 style="font-family:Georgia,serif;font-weight:normal;color:#2F5A3D;margin:22px 0 8px">${t} (${rs.length})</h3><ol style="padding-left:20px;margin:0">${rs.map(f).join("")}</ol>`).join(""); };
    const fbRows = out.filter((r) => r.fb);
    const html1 = `<p>Here are the Facebook pages for ${fbRows.length} of our ${out.length} listings. Tip: switch to the CenTex Homeschool Hub page (your profile picture, then the page) before you click Follow, so the page follows them, not your personal profile.</p>` + grp(fbRows, (r) => `<li style="margin:0 0 6px"><a href="${esc(r.fb)}" style="color:#3546A8;font-weight:bold">${esc(r.name)}</a></li>`) + `<p style="margin-top:18px;color:#76675A;font-size:13px">Listings without a Facebook page we could find: ${out.length - fbRows.length}.</p>`;
    const ctRows = out.filter((r) => r.emails.length || r.contact || r.fb);
    const html2 = `<p>Here's the publicly published contact for each group, from its own website. This is usually the director or founder, and the right place to invite them to claim their free listing. Where there's no email, use their contact page or message their Facebook page.</p>` + grp(ctRows, (r) => `<li style="margin:0 0 8px"><b>${esc(r.name)}</b><br>${r.emails.map((e) => `<a href="mailto:${esc(e)}" style="color:#3546A8">${esc(e)}</a>`).join(" · ")}${r.emails.length && (r.contact || r.fb) ? " · " : ""}${r.contact ? `<a href="${esc(r.contact)}" style="color:#3546A8">Contact page</a>` : ""}${r.contact && r.fb ? " · " : ""}${r.fb ? `<a href="${esc(r.fb)}" style="color:#3546A8">Message on Facebook</a>` : ""}${!r.emails.length && !r.contact && !r.fb ? `<a href="${esc(r.site)}" style="color:#3546A8">Website</a>` : ""}</li>`);
    const ok1 = await sendMail(env, to, `Facebook pages to follow: ${fbRows.length} CenTex Homeschool Hub listings`, `Facebook pages for ${fbRows.length} of our listings are in this email. Open it in an email app that shows HTML to click the links.`, emailShell(env, html1, "Every listing's Facebook page, ready to follow"));
    const ok2 = await sendMail(env, to, `Group contacts: ${ctRows.length} CenTex Homeschool Hub listings`, `Published contacts for ${ctRows.length} of our listings are in this email. Open it in an email app that shows HTML to click the links.`, emailShell(env, html2, "Each group's published contact, to invite them to claim their listing"));
    return json({ ok: ok1 && ok2, listings: out.length, facebook: fbRows.length, contacts: ctRows.length, withEmail: out.filter((r) => r.emails.length).length });
  },
  "POST /api/admin/submissions/dupes": async (req, env) => {
    const b = await body(req) || {}; const sub = await env.DB.prepare("SELECT * FROM submissions WHERE id=?").bind(Number(b.id)).first();
    if (!sub) return bad("Not found.", 404);
    const d = await findDuplicates(env, { name: clip(b.n || sub.name, 140), site: clip(b.site ?? sub.website, 300), town: sub.town }, { excludeSubId: sub.id });
    return json({ ok: true, dupes: d });
  },
  "POST /api/admin/dupe-check": async (req, env) => {
    const b = await body(req) || {}; return json({ ok: true, dupes: await findDuplicates(env, { name: clip(b.n, 140), site: clip(b.site, 300), town: clip(b.town, 60) }) });
  },
  "POST /api/admin/submissions/status": async (req, env) => {
    const b = await body(req) || {}; const id = Number(b.id);
    const status = ["handled", "dismissed", "new"].includes(b.status) ? b.status : null;
    if (!id || !status) return bad("Missing id or status.");
    await env.DB.prepare("UPDATE submissions SET status=? WHERE id=?").bind(status, id).run();
    return json({ ok: true });
  },

  "GET /api/admin/summary": async (req, env) => {
    const one = (sql) => env.DB.prepare(sql).first();
    const [subs, alerts, subm, outbox, quizzes, owners] = await Promise.all([
      one("SELECT COUNT(DISTINCT email) AS n FROM subscribers WHERE unsubscribed_at IS NULL"),
      one("SELECT COUNT(*) AS n FROM alerts"),
      one("SELECT COUNT(*) AS n FROM submissions WHERE status='new'"),
      one("SELECT COUNT(*) AS n FROM outbox WHERE status='queued'"),
      one("SELECT COUNT(*) AS n FROM demand"),
      one("SELECT COUNT(DISTINCT slug) AS n FROM listing_owners"),
    ]);
    const { results: gaps } = await env.DB.prepare(
      "SELECT town, faith, want, COUNT(*) AS n FROM demand WHERE local_matches=0 GROUP BY town, faith, want ORDER BY n DESC LIMIT 10"
    ).all();
    return json({ subscribers: subs.n, alerts: alerts.n, newSubmissions: subm.n, queuedEmails: outbox.n, quizzes: quizzes.n,
      claimedListings: owners.n, emailEnabled: !!(env.EMAIL && env.EMAIL.send), gaps });
  },
};
// Neutral aliases: ad and privacy blockers often block URLs containing "events" or "click".
Object.assign(routes, {
  "GET /api/cal": routes["GET /api/events"],
  "POST /api/cal": routes["POST /api/events"],
  "GET /api/leader/cal": routes["GET /api/leader/events"],
  "POST /api/leader/cal-add": routes["POST /api/leader/event"],
  "POST /api/leader/cal-remove": routes["POST /api/leader/event/remove"],
  "POST /api/visit": routes["POST /api/click"],
});

// ---------- listing activity: views, website clicks, "Notify me" signups, questions ----------
async function listingActivity(env, from, to) {
  const range = `created_at >= datetime('now','${from}') AND created_at < datetime('now','${to}')`;
  const q = (sql) => env.DB.prepare(sql).all().then((r) => r.results);
  const [clicks, alerts, qs] = await Promise.all([
    q(`SELECT listing_slug AS slug, kind, COUNT(*) AS n FROM clicks WHERE ${range} GROUP BY listing_slug, kind`),
    q(`SELECT listing_slug AS slug, COUNT(*) AS n FROM alerts WHERE ${range} GROUP BY listing_slug`),
    q(`SELECT slug, COUNT(*) AS n FROM questions WHERE ${range} AND status IN ('open','answered') GROUP BY slug`),
  ]);
  const by = {};
  const row = (sl) => (by[sl] = by[sl] || { slug: sl, views: 0, website: 0, register: 0, alerts: 0, questions: 0 });
  for (const c of clicks) { const r = row(c.slug), k = c.kind === "view" ? "views" : c.kind; if (k in r && k !== "slug") r[k] += c.n; }
  for (const a of alerts) row(a.slug).alerts += a.n;
  for (const x of qs) row(x.slug).questions += x.n;
  return Object.values(by).sort((a, b) => b.views - a.views || b.website - a.website);
}

// Featured perk: quarterly (Jan 1, Apr 1, Jul 1, Oct 1), email each Featured listing a report on the previous 3 months.
async function confirmAvail(env, slug, email) {
  const row = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
  const data = row ? JSON.parse(row.data) : { claimed: true };
  const stamp = new Date().toISOString(); data.availAt = stamp;
  await env.DB.prepare("INSERT INTO listing_overrides (slug, data, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at, updated_by=excluded.updated_by")
    .bind(slug, JSON.stringify(data), stamp, email).run();
  return stamp;
}

// 1st of every month: ask each group leader to confirm or update their availability.
const AVAIL_WORDS = { open: "Open spots", waitlist: "Waitlist", full: "Full", opens: "Registration opens soon", unknown: "Not set yet" };
async function availReminders(env) {
  if (new Date().getUTCDate() !== 1 && env.FORCE_MONTHLY !== "1") return 0; // FORCE_MONTHLY=1 only for local testing
  const { results } = await env.DB.prepare(
    "SELECT w.slug, w.email, w.name, o.data, (SELECT c.listing FROM claims c WHERE c.slug=w.slug AND c.status='approved' ORDER BY c.id DESC LIMIT 1) AS listing, (SELECT COUNT(DISTINCT a.email) FROM alerts a WHERE a.listing_slug=w.slug) AS waiting FROM listing_owners w LEFT JOIN listing_overrides o ON o.slug=w.slug").all();
  const site = env.SITE_URL || "https://centexhomeschool.org", byEmail = {};
  for (const r of results) (byEmail[r.email] = byEmail[r.email] || []).push(r);
  let sent = 0;
  for (const [email, rows] of Object.entries(byEmail)) {
    const parts = [];
    for (const r of rows) {
      let d = {}; try { d = JSON.parse(r.data || "{}"); } catch {}
      const a = d.avail || { s: "unknown" }, name = r.listing || r.slug;
      const when = d.availAt ? new Date(d.availAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" }) : "";
      let line = `${name}
  Shown to families now: ${AVAIL_WORDS[a.s] || "Not set yet"}${a.s === "opens" && a.when ? " (" + a.when + ")" : ""}${when ? ", last confirmed " + when : ""}`;
      if (r.waiting) line += `
  ${r.waiting} ${r.waiting === 1 ? "family is" : "families are"} waiting to hear when spots open`;
      if (a.s !== "unknown") {
        const token = crypto.randomUUID().replace(/-/g, "");
        await env.DB.prepare("INSERT INTO avail_tokens (token, slug, email, listing) VALUES (?,?,?,?)").bind(token, r.slug, email, name).run();
        line += `
  Still accurate? One click: ${site}/api/avail/confirm?t=${token}`;
      }
      parts.push(line);
    }
    const ok = await sendMail(env, email, "Quick check: is your availability up to date?",
      `Hi ${rows[0].name || "there"},

Families use CenTex Homeschool Hub to see which groups have room. Here's what your listing shows right now:

${parts.join("\n\n")}

` +
      `Something changed? Update it in a minute: ${site}/leaders.html
Opening spots alerts every family who tapped "Notify me" on your listing.

` + (await joinBlock(env, email)) + `Thanks,
Berkli
CenTex Homeschool Hub`);
    if (ok) sent++;
  }
  return sent;
}

async function monthlyReports(env) {
  const today = new Date(); if (today.getUTCDate() !== 1 || today.getUTCMonth() % 3 !== 0) return;
  const { results } = await env.DB.prepare("SELECT o.slug, o.data, w.email FROM listing_overrides o JOIN listing_owners w ON w.slug=o.slug").all();
  const featured = results.filter((r) => { try { return ["featured", "partner", "enhanced"].includes(JSON.parse(r.data).plan); } catch { return false; } });
  if (!featured.length) return;
  const stats = Object.fromEntries((await listingActivity(env, "start of month', '-3 months", "start of month")).map((r) => [r.slug, r]));
  const waiting = Object.fromEntries((await env.DB.prepare("SELECT listing_slug AS slug, COUNT(DISTINCT email) AS n FROM alerts GROUP BY listing_slug").all()).results.map((r) => [r.slug, r.n]));
  const fmt = (d) => d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)), start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 3, 1));
  const month = `${fmt(start)}–${fmt(end)} ${end.getUTCFullYear()}`;
  const site = env.SITE_URL || "https://centexhomeschool.org";
  for (const f of featured) {
    const s = stats[f.slug] || { views: 0, website: 0, register: 0, alerts: 0, questions: 0 };
    let name = f.slug; try { name = JSON.parse(f.data).n || name; } catch {}
    await sendMail(env, f.email, `Your quarterly CenTex Homeschool Hub report: ${month}`,
      `Here's how your listing did from ${month}:\n\n` +
      `- Times families saw your listing: ${s.views}\n- Clicks to your website: ${s.website}\n- Clicks on your Register button: ${s.register}\n` +
      `- New families tapping "Notify me": ${s.alerts}\n- Families waiting on you now: ${waiting[f.slug] || 0}\n- Questions asked on your listing: ${s.questions}\n\n` +
      `Tip: listings with current availability and an upcoming open house get the most attention. Update yours anytime: ${site}/leaders.html\n\n` + (await joinBlock(env, f.email)) + `Thanks for being a Featured listing,\nBerkli\nCenTex Homeschool Hub`);
  }
}

// TEFA deadline: people who asked for the March 4 reminder also get one two weeks ahead, since documents can't be added late.
// The day-before email comes from sendEventReminders below.
const TEFA_EARLY = "2027-02-18", TEFA_EVENT_ID = 55;
async function sendTefaEarlyReminder(env) {
  const { results } = await env.DB.prepare(
    "SELECT r.email, MIN(s.token) AS token FROM event_reminders r JOIN events e ON e.id=r.event_id LEFT JOIN subscribers s ON s.email=r.email AND s.unsubscribed_at IS NULL WHERE r.event_id=? AND r.sent=0 AND e.status='approved' AND date('now','-6 hours')=? GROUP BY r.email LIMIT 1000").bind(TEFA_EVENT_ID, TEFA_EARLY).all();
  const site = env.SITE_URL || "https://centexhomeschool.org";
  for (const r of results) {
    await sendMail(env, r.email, "Two weeks left: TEFA closes March 4",
      `You asked us to remind you: TEFA applications for 2027–28 close Thursday, March 4 at 11:59 p.m. Central.\n\nNew to TEFA? Gather your documents now. The state generally won't accept them after the deadline.\n\nAlready have TEFA? You don't need a new application, but you do need to recertify by March 4.\n\nChecklist for both: ${site}/tefa\nOfficial TEFA site: https://educationfreedom.texas.gov/\n\nWe'll send one more reminder the day before.\n\nCenTex Homeschool Hub${r.token ? "\nUnsubscribe from all emails: " + site + "/api/unsubscribe?t=" + r.token : ""}`);
  }
}

// Event reminders: runs with the 8 a.m. daily job and emails anyone who asked about tomorrow's events.
async function sendEventReminders(env) {
  const { results } = await env.DB.prepare(
    "SELECT r.id, r.email, e.title, e.event_date, e.event_time, e.place, e.town, e.link, s.token, s.ref FROM event_reminders r JOIN events e ON e.id=r.event_id LEFT JOIN subscribers s ON s.email=r.email AND s.unsubscribed_at IS NULL WHERE r.sent=0 AND e.status='approved' AND e.event_date = date('now','-5 hours','+1 day') LIMIT 300").all();
  const site = env.SITE_URL || "https://centexhomeschool.org";
  for (const r of results) {
    const when = new Date(r.event_date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
    const ok = await sendMail(env, r.email, `Reminder: ${r.title} is tomorrow`,
      `Just a reminder: ${r.title} is tomorrow, ${when}${r.event_time ? " at " + r.event_time : ""}${r.place || r.town ? ", " + [r.place, r.town].filter(Boolean).join(", ") : ""}.\n\n${r.link ? "Details and registration: " + r.link + "\n\n" : ""}Please confirm details with the host before you go.\n\nMore homeschool events: ${site}/calendar\n\n${shareLine(env, r.ref)}\n\nCenTex Homeschool Hub${r.token ? "\nUnsubscribe from all emails: " + site + "/api/unsubscribe?t=" + r.token : ""}`);
    await env.DB.prepare("UPDATE event_reminders SET sent=? WHERE id=?").bind(ok ? 1 : 2, r.id).run();
  }
}

// Daily summary for the owner (runs on the cron in wrangler.jsonc). Skipped when nothing is new.
// ---------- monthly newsletter: drafted, approved by the owner, then sent to every subscriber ----------
const NL_BATCH = 40;
function htmlToText(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<div style="display:none[\s\S]*?<\/div>/i, "")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/tr)[^>]*>/gi, "\n").replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}
const newRef = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const refUrl = (env, ref) => `${env.SITE_URL || "https://centexhomeschool.org"}/${ref ? "?ref=" + ref : ""}`;
// Make sure a subscriber has a share code (older rows were created before referrals existed).
async function ensureRef(env, email) {
  const row = await env.DB.prepare("SELECT ref FROM subscribers WHERE email=? AND ref IS NOT NULL ORDER BY id LIMIT 1").bind(email).first();
  if (row) return row.ref;
  const ref = newRef();
  await env.DB.prepare("UPDATE subscribers SET ref=? WHERE email=? AND ref IS NULL").bind(ref, email).run();
  return ref;
}
const shareLine = (env, ref) => `Know another homeschool family who'd find this useful? Forward this email, or share your link: ${refUrl(env, ref)}`;
// Newsletter footer: "Follow us on Facebook · Instagram" once FACEBOOK_URL / INSTAGRAM_URL are set on the Worker.
function socialLinks(env) {
  const links = [["Facebook", env.FACEBOOK_URL], ["Instagram", env.INSTAGRAM_URL]].filter((x) => x[1]);
  return links.length ? "Follow us on " + links.map(([n, u]) => `<a href="${u}" style="color:#2F5A3D;font-weight:bold;">${n}</a>`).join(" · ") + "<br>" : "";
}
function personalize(html, env, token, ref) {
  const site = env.SITE_URL || "https://centexhomeschool.org";
  return String(html)
    .split("{{referral_url}}").join(refUrl(env, ref))
    .split("{{social_links}}").join(socialLinks(env))
    .split("{{unsubscribe_url}}").join(token ? `${site}/api/unsubscribe?t=${token}` : `${site}/newsletter`)
    .split("{{mailing_address}}").join(env.MAILING_ADDRESS || "");
}
async function processNewsletters(env, limit = NL_BATCH) {
  // Tell the owner about new drafts waiting for approval.
  const { results: fresh } = await env.DB.prepare("SELECT id, subject FROM newsletters WHERE status='draft' AND notified=0").all();
  for (const d of fresh) {
    await notifyOwner(env, `Newsletter ready for your approval: ${d.subject}`,
      `A newsletter draft is ready.\n\nPreview it, send yourself a test, then approve it to send to every subscriber:\n${env.SITE_URL || "https://centexhomeschool.org"}/admin.html#newsletter`);
    await env.DB.prepare("UPDATE newsletters SET notified=1 WHERE id=?").bind(d.id).run();
  }
  // Send queued copies for approved newsletters.
  const nl = await env.DB.prepare("SELECT id, subject, html FROM newsletters WHERE status='sending' ORDER BY id LIMIT 1").first();
  if (!nl) return 0;
  const { results: batch } = await env.DB.prepare(
    "SELECT s.id, s.email, sub.token, sub.ref FROM newsletter_sends s LEFT JOIN subscribers sub ON sub.email=s.email AND sub.unsubscribed_at IS NULL WHERE s.newsletter_id=? AND s.status='queued' ORDER BY s.id LIMIT ?").bind(nl.id, limit).all();
  let sent = 0;
  for (const r of batch) {
    if (!r.token) { await env.DB.prepare("UPDATE newsletter_sends SET status='skipped' WHERE id=?").bind(r.id).run(); continue; } // unsubscribed meanwhile
    const html = personalize(nl.html, env, r.token, r.ref || await ensureRef(env, r.email));
    const ok = await sendMail(env, r.email, nl.subject, htmlToText(html), html);
    await env.DB.prepare("UPDATE newsletter_sends SET status=?, sent_at=datetime('now') WHERE id=?").bind(ok ? "sent" : "failed", r.id).run();
    if (ok) sent++;
  }
  const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM newsletter_sends WHERE newsletter_id=? AND status='queued'").bind(nl.id).first();
  await env.DB.prepare("UPDATE newsletters SET sent=(SELECT COUNT(*) FROM newsletter_sends WHERE newsletter_id=? AND status='sent'), status=CASE WHEN ?=0 THEN 'sent' ELSE status END, sent_at=CASE WHEN ?=0 THEN datetime('now') ELSE sent_at END WHERE id=?")
    .bind(nl.id, left.n, left.n, nl.id).run();
  return sent;
}

async function dailyDigest(env) {
  const since = "datetime('now','-1 day')";
  const q = (sql) => env.DB.prepare(sql).all().then((r) => r.results);
  const [posts, events, tutors, questions, subs, alerts] = await Promise.all([
    q(`SELECT name, town, want, details FROM board_posts WHERE created_at > ${since} AND status='approved'`),
    q(`SELECT title, event_date, host, name FROM events WHERE created_at > ${since} AND status='approved' AND source!='imported'`),
    q(`SELECT data FROM user_listings WHERE created_at > ${since} AND status='live'`),
    q(`SELECT listing, name, question FROM questions WHERE created_at > ${since}`),
    q(`SELECT COUNT(DISTINCT email) AS n FROM subscribers WHERE created_at > ${since}`),
    q(`SELECT COUNT(*) AS n FROM alerts WHERE created_at > ${since}`),
  ]);
  const lines = [];
  if (posts.length) lines.push(`"Looking for" posts (${posts.length}):\n` + posts.map((p) => `- ${p.name}, ${p.town || "no town"}: ${p.want} — ${p.details}`).join("\n"));
  if (events.length) lines.push(`Events (${events.length}):\n` + events.map((e) => `- ${e.event_date}: ${e.title}${e.host ? " (" + e.host + ")" : ""} posted by ${e.name}`).join("\n"));
  if (tutors.length) lines.push(`Tutor listings (${tutors.length}):\n` + tutors.map((t) => { const d = JSON.parse(t.data); return `- ${d.n}, ${d.town}: ${(d.tags || []).join(", ")}`; }).join("\n"));
  if (questions.length) lines.push(`Questions on listings (${questions.length}):\n` + questions.map((x) => `- ${x.listing}: "${x.question}" (${x.name})`).join("\n"));
  if (subs[0].n) lines.push(`New newsletter sign-ups: ${subs[0].n}`);
  if (alerts[0].n) lines.push(`New opening-alert sign-ups: ${alerts[0].n}`);
  if (!lines.length) return;
  await notifyOwner(env, "Your CenTex Homeschool Hub daily summary", "Here's what's new in the last 24 hours.\n\n" + lines.join("\n\n") + "\n\nRemove anything that breaks the rules from your owner page.");
}

// ---------- Weekly email (Mondays): this week's events for all families + a quote ----------
// Same rules as "What's coming up" on the home page: only events open to every family (public and activity) plus
// statewide key dates. School-specific open houses and deadlines stay out.
async function weeklyEvents(env, monday) {
  const day = (k, n) => { const d = new Date(k + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const sunday = day(monday, 6);
  const { results } = await env.DB.prepare(
    "SELECT title, event_date, event_time, town, place, host, link, category FROM events WHERE status='approved' AND ((category IN ('public','activity') AND event_date BETWEEN ?1 AND ?2) OR (category='key' AND event_date BETWEEN ?1 AND ?3)) ORDER BY event_date, id LIMIT 200").bind(monday, day(monday, 30), day(monday, 75)).all();
  const mins = (t) => { const m = String(t || "").match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return 9999; let h = Number(m[1]) % 12; const ap = (m[3] || (String(t).match(/am|pm/i) || [""])[0]).toLowerCase(); if (ap === "pm") h += 12; return h * 60 + Number(m[2] || 0); };
  results.sort((a, b) => a.event_date.localeCompare(b.event_date) || mins(a.event_time) - mins(b.event_time));
  // The same event on several days is listed once.
  const seen = new Set(), open = results.filter((e) => { if (e.category === "key") return false; const k = (e.title + "|" + (e.host || "")).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const week = open.filter((e) => e.event_date <= sunday).slice(0, 12);
  // On a quiet week, show a few that are coming up next so the email is still useful.
  const soon = week.length < 4 ? open.filter((e) => e.event_date > sunday).slice(0, 4) : [];
  return { week, soon, keys: results.filter((e) => e.category === "key").slice(0, 3) };
}
// Builds one week's edition. Returns a function that makes the email for a subscriber's unsubscribe token.
async function weeklyEdition(env, wq) {
  const site = env.SITE_URL || "https://centexhomeschool.org";
  const escH = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let ev = { week: [], soon: [], keys: [] };
  try { ev = await weeklyEvents(env, wq.week); } catch (e) { console.error("weekly events", e && e.message); }
  const dayName = (k) => new Date(k + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const where = (e) => [e.place || e.host, e.town && !String(e.place || "").includes(e.town) ? e.town : ""].filter(Boolean).join(", ");
  const evHtml = (e) => `<tr><td style="padding:11px 0;border-top:1px solid #EADCC9"><span style="font-size:13px;color:#2F5A3D;font-weight:bold">${escH(dayName(e.event_date))}${e.event_time ? " · " + escH(e.event_time) : ""}</span><br>${/^https?:\/\//i.test(e.link || "") ? `<a href="${hEsc(e.link)}" style="color:#3546A8;font-weight:bold">${escH(e.title)}</a>` : `<b>${escH(e.title)}</b>`}${where(e) ? `<br><span style="font-size:14px;color:#76675A">${escH(where(e))}</span>` : ""}</td></tr>`;
  const evText = (e) => `- ${dayName(e.event_date)}${e.event_time ? ", " + e.event_time : ""}: ${e.title}${where(e) ? " (" + where(e) + ")" : ""}${e.link ? "\n  " + e.link : ""}`;
  const blocks = [["This week for all homeschool families", ev.week], ["Coming up soon", ev.soon], ["Key dates", ev.keys]].filter(([, l]) => l.length);
  const eventsHtml = blocks.map(([h, l]) => `<p style="margin:22px 0 8px;font-family:'Young Serif',Georgia,serif;font-size:21px;color:#2F5A3D">${h}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${l.map(evHtml).join("")}</table>`).join("") + (blocks.length ? `<p style="margin:12px 0 18px;font-size:13.5px;color:#76675A">Please confirm details with the host before you go.</p>` : "");
  const eventsText = blocks.map(([h, l]) => `${h.toUpperCase()}\n${l.map(evText).join("\n")}\n\n`).join("") + (blocks.length ? "Please confirm details with the host before you go.\n\n" : "");
  const subject = ev.week.length ? "This week's homeschool events, plus a little inspiration" : `Your weekly homeschool inspiration: ${wq.t}`;
  return (token) => {
    const stopQ = `${site}/api/unsubscribe?t=${token}&what=quotes`, stopAll = `${site}/api/unsubscribe?t=${token}`;
    const inner = `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#76675A;font-weight:bold">This week · ${escH(wq.t)}</p>
<p style="margin:0 0 10px;font-family:'Young Serif',Georgia,serif;font-size:26px;line-height:1.35;color:#2A2219">&ldquo;${escH(wq.q)}&rdquo;</p>
<p style="margin:0 0 18px;color:#76675A">— ${escH(wq.a)}</p>
<p style="margin:0 0 18px">${escH(wq.n)}</p>
${eventsHtml}
<p style="margin:0 0 18px"><a href="${site}/calendar" style="display:inline-block;background:#2F5A3D;color:#FFFBF5;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">See the full calendar &rarr;</a></p>
<p style="margin:18px 0 0;font-size:12.5px;color:#76675A">You're getting this because you subscribed at centexhomeschool.org. <a href="${stopQ}" style="color:#76675A">Stop Monday emails</a> · <a href="${stopAll}" style="color:#76675A">Unsubscribe from everything</a></p>`;
    const text = `This week: ${wq.t}\n\n"${wq.q}"\n— ${wq.a}\n\n${wq.n}\n\n${eventsText}See the full calendar: ${site}/calendar\n\nStop Monday emails: ${stopQ}\nUnsubscribe from everything: ${stopAll}`;
    const html = emailShell(env, inner, `"${wq.q.slice(0, 90)}" — ${wq.a}`).replace(/<tr><td style="padding:6px 30px 22px"><table[\s\S]*?<\/table><\/td><\/tr>/, "");
    return { subject, text, html };
  };
}
async function sendWeeklyQuote(env, force = false) {
  const now = new Date(), ct = new Date(now.toLocaleString("en-US", { timeZone: "America/Chicago" }));
  if (!force && ct.getDay() !== 1) return 0;
  const wq = quoteForDate(now);
  const { results } = await env.DB.prepare(
    "SELECT s.email, MIN(s.token) AS token FROM subscribers s WHERE s.unsubscribed_at IS NULL AND COALESCE(s.weekly_quotes,1)=1 AND s.token IS NOT NULL AND NOT EXISTS (SELECT 1 FROM quote_sends q WHERE q.week=? AND q.email=s.email) GROUP BY s.email LIMIT 150").bind(wq.week).all();
  if (!results.length) return 0;
  const edition = await weeklyEdition(env, wq);
  let sent = 0;
  for (const r of results) {
    const m = edition(r.token);
    const ok = await sendMail(env, r.email, m.subject, m.text, m.html);
    await env.DB.prepare("INSERT OR IGNORE INTO quote_sends (week, email, ok) VALUES (?,?,?)").bind(wq.week, r.email, ok ? 1 : 0).run();
    if (ok) sent++;
  }
  return sent;
}
// Test copies: add a row to outbox with kind 'weekly-test' and status 'queued', and the next edition goes to that
// address alone within 10 minutes. Subscribers aren't touched, and the unsubscribe links in a test do nothing.
async function sendWeeklyTests(env) {
  const { results } = await env.DB.prepare("SELECT id, to_email FROM outbox WHERE kind='weekly-test' AND status='queued' ORDER BY id LIMIT 5").all();
  if (!results.length) return 0;
  const next = new Date(); while (new Date(next.toLocaleString("en-US", { timeZone: "America/Chicago" })).getDay() !== 1) next.setTime(next.getTime() + 86400000);
  const m = (await weeklyEdition(env, quoteForDate(next)))("test");
  let sent = 0;
  for (const r of results) {
    const lock = await env.DB.prepare("UPDATE outbox SET status='sending' WHERE id=? AND status='queued'").bind(r.id).run();
    if (!lock.meta.changes) continue;
    const ok = await sendMail(env, r.to_email, `[Test] ${m.subject}`, m.text, m.html);
    await env.DB.prepare("UPDATE outbox SET status=?, sent_at=datetime('now') WHERE id=?").bind(ok ? "sent" : "failed", r.id).run();
    if (ok) sent++;
  }
  return sent;
}

// ---------- Website availability snapshots ----------
// Every 10 minutes, read a few listing websites and keep the sentences that talk about enrollment,
// waitlists or openings. These only feed a "per their website" placeholder for UNCLAIMED listings,
// set after review; a group's own claimed status always wins.
const AVAIL_WORDS_RE = /(wait\s?-?list|enrol(l)?(ment|ing)?|registration|register now|now accepting|accepting (new )?(students|families|applications)|applications? (are )?(open|closed|due)|open (spots|seats|enrollment|house)|spots? (left|available|remaining|open)|seats? (left|available|remaining)|currently full|is full|sold out|no openings|limited (spots|space|availability)|openings)/i;
// ---- Claim verification: is the claimer really the group's contact? ----
const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|aol|icloud|me|mac|proton|protonmail|gmx|mail|zoho)\.(com|net|me)$/i;
const baseDomain = (h) => String(h || "").toLowerCase().replace(/^www\./, "").split(".").slice(-2).join(".");
async function listingSiteFor(env, slug) {
  const ov = await env.DB.prepare("SELECT data FROM listing_overrides WHERE slug=?").bind(slug).first();
  try { const d = ov && JSON.parse(ov.data); if (d && (d.site || d.fb)) return d.site || d.fb; } catch {}
  const ul = await env.DB.prepare("SELECT data FROM user_listings WHERE slug=?").bind(slug).first();
  try { const d = ul && JSON.parse(ul.data); if (d && (d.site || d.fb)) return d.site || d.fb; } catch {}
  const m = (await listingSites(env)).find((x) => x.slug === slug); if (m) return m.url;
  try { const txt = await (await env.ASSETS.fetch(new Request("https://assets.local/listings.js"))).text();
    for (const line of txt.split("\n")) { const n = line.match(/\{n:"([^"]+)"/), fbm = line.match(/fb:"(https?:[^"]+)"/); if (n && fbm && n[1].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120) === slug) return fbm[1]; } } catch {}
  return "";
}
async function verifyClaim(env, slug, email, proof) {
  const v = { site: "", siteDomain: "", emailDomain: email.split("@")[1] || "", freeEmail: FREE_MAIL.test(email), domainMatch: false, emailOnSite: false, siteEmails: [], facebook: "", proof: proof || "", proofChecked: false, checkedAt: new Date().toISOString() };
  v.site = await listingSiteFor(env, slug);
  const isFb = /facebook\.com/i.test(v.site);
  if (isFb) v.facebook = v.site;
  if (v.site && !isFb) {
    try { v.siteDomain = baseDomain(new URL(v.site).hostname); } catch {}
    if (v.siteDomain && baseDomain(v.emailDomain) === v.siteDomain) v.domainMatch = true;
    // Read the home page plus a contact/about page and collect the email addresses the group publishes.
    const pages = [v.site]; let found = new Set();
    for (let i = 0; i < pages.length && i < 3; i++) {
      try {
        const r = await fetch(pages[i], { headers: { "user-agent": "CenTexHomeschoolHub/1.0 (+https://centexhomeschool.org)" }, redirect: "follow", signal: AbortSignal.timeout(7000) });
        if (!r.ok) continue; const html = (await r.text()).slice(0, 500000);
        for (const m of html.matchAll(/(?:mailto:)?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) { const e = m[1].toLowerCase(); if (!/\.(png|jpe?g|gif|webp|svg)$/.test(e) && !/sentry|wixpress|example\.com|domain\.com/.test(e)) found.add(e); }
        if (!v.facebook) { const fb = html.match(/https?:\/\/(?:www\.)?facebook\.com\/[A-Za-z0-9.\-_/]+/); if (fb && !/sharer|plugins|tr\?/.test(fb[0])) v.facebook = fb[0]; }
        if (i === 0) for (const h of [...html.matchAll(/href="([^"#]+)"/gi)].map((m) => m[1]).filter((h) => /contact|about|staff|team|leadership|board/i.test(h)).slice(0, 2)) { try { const u = new URL(h, v.site).toString(); if (!pages.includes(u)) pages.push(u); } catch {} }
        if (proof && !v.proofChecked) {} // proof links are checked below
      } catch {}
    }
    v.siteEmails = [...found].slice(0, 6);
    v.emailOnSite = v.siteEmails.includes(email.toLowerCase());
  }
  // Optional proof link from the claimer (staff page, Facebook post): check that it mentions their email or name.
  if (proof && /^https?:\/\//i.test(proof) && !/facebook\.com/i.test(proof)) {
    try { const r = await fetch(proof, { headers: { "user-agent": "CenTexHomeschoolHub/1.0" }, signal: AbortSignal.timeout(7000) }); if (r.ok) { const t = (await r.text()).toLowerCase(); v.proofChecked = t.includes(email.toLowerCase()); } } catch {}
  }
  v.level = v.domainMatch || v.emailOnSite || v.proofChecked ? "strong" : v.freeEmail ? "weak" : "unknown";
  return v;
}
// ---- Duplicate check: does a new listing look like one we already have (or one already waiting for review)? ----
const DUP_STOP = new Set(["the", "a", "an", "of", "and", "at", "in", "for", "inc", "llc", "tx", "texas", "co", "op", "coop", "group", "homeschool", "home", "school", "kids", "kid", "learning", "center", "club", "studio", "classes", "austin", "leander", "cedar", "park", "round", "rock", "georgetown", "pflugerville", "liberty", "hill", "bastrop", "central", "centex", "north", "south", "east", "west", "nature", "science", "art", "arts", "music", "classical", "christian", "catholic", "stem", "montessori", "enrichment", "academy", "tutoring", "sports", "dance", "swim", "gymnastics", "family", "families", "community", "program", "programs"]);
const dupWords = (n) => String(n || "").toLowerCase().replace(/&/g, " and ").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const dupKey = (n) => dupWords(n).filter((w) => !["the", "a", "an", "inc", "llc"].includes(w)).join(" ");
const dupSig = (n) => dupWords(n).filter((w) => !DUP_STOP.has(w));
function dupSite(u) {
  try { const x = new URL(/^https?:/i.test(u) ? u : "https://" + u); const h = x.hostname.replace(/^www\.|^m\./, "");
    if (/facebook\.com$|instagram\.com$/.test(h)) { const p = x.pathname.replace(/\/+$/, "").toLowerCase(); return p && p !== "/profile.php" ? h + p : (x.searchParams.get("id") ? h + "?id=" + x.searchParams.get("id") : ""); }
    if (/google\.com$|sites\.google\.com$|wix(site)?\.com$|square\.site$|linktr\.ee$/.test(h)) return h + x.pathname.replace(/\/+$/, "").toLowerCase();
    return h.split(".").slice(-2).join(".");
  } catch { return ""; }
}
function dupCompare(a, b) {
  const why = [];
  if (a.site && b.site && dupSite(a.site) && dupSite(a.site) === dupSite(b.site)) why.push("same website");
  const ka = dupKey(a.name), kb = dupKey(b.name);
  if (ka && ka === kb) why.push("same name");
  else {
    let sa = dupSig(a.name), sb = dupSig(b.name);
    if (!sa.length || !sb.length) { sa = ka.split(" ").filter(Boolean); sb = kb.split(" ").filter(Boolean); if (sa.length < 2 || sb.length < 2) sa = []; }
    if (sa.length && sb.length) {
      const A = new Set(sa), B = new Set(sb), inter = [...A].filter((w) => B.has(w)).length, uni = new Set([...A, ...B]).size;
      const small = A.size <= B.size ? sa : sb;
      const subset = inter === Math.min(A.size, B.size) && (Math.min(A.size, B.size) >= 2 || small[0].length >= 5);
      if (inter / uni >= 0.75 || subset) why.push("similar name");
    }
  }
  return why;
}
async function findDuplicates(env, cand, opts = {}) {
  const pool = [];
  try {
    const txt = await (await env.ASSETS.fetch(new Request("https://assets.local/listings.js"))).text();
    for (const line of txt.split("\n")) {
      const n = line.match(/\{n:"([^"]+)"/); if (!n || /test:true/.test(line)) continue;
      const site = line.match(/site:"([^"]+)"/) || line.match(/fb:"([^"]+)"/), town = line.match(/town:"([^"]+)"/);
      pool.push({ name: n[1], site: site ? site[1] : "", town: town ? town[1] : "", where: "directory", slug: n[1].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120) });
    }
  } catch {}
  const { results: ul } = await env.DB.prepare("SELECT slug, data FROM user_listings WHERE status='live'").all();
  for (const r of ul) { try { const d = JSON.parse(r.data); pool.push({ name: d.n, site: d.site || "", town: d.town || "", where: "directory", slug: r.slug }); } catch {} }
  const { results: ov } = await env.DB.prepare("SELECT slug, data FROM listing_overrides").all();
  const hidden = new Set(), siteOv = {};
  for (const r of ov) { try { const d = JSON.parse(r.data); if (d.hidden) hidden.add(r.slug); if (d.site) siteOv[r.slug] = d.site; } catch {} }
  for (const p of pool) { if (siteOv[p.slug]) p.site = siteOv[p.slug]; if (hidden.has(p.slug)) p.where = "unpublished"; }
  const { results: subs } = await env.DB.prepare("SELECT id, name, website, town FROM submissions WHERE status='new' AND kind LIKE '%listing%'").all();
  for (const r of subs) if (r.id !== opts.excludeSubId) pool.push({ name: r.name, site: r.website || "", town: r.town || "", where: "pending request", subId: r.id });
  const out = [];
  for (const p of pool) { const why = dupCompare(cand, p); if (why.length) out.push({ name: p.name, town: p.town, where: p.where, why: why.join(" + "), strong: why.includes("same website") || why.includes("same name") }); }
  out.sort((a, b) => (b.strong - a.strong) || a.name.localeCompare(b.name));
  return out.slice(0, 5);
}
async function listingSites(env) {
  const r = await env.ASSETS.fetch(new Request("https://assets.local/listings.js"));
  const txt = await r.text(), out = [];
  for (const line of txt.split("\n")) {
    const n = line.match(/\{n:"([^"]+)"/), site = line.match(/site:"(https?:[^"]+)"/), type = line.match(/type:"([a-z]+)"/);
    if (!n || !site || /test:true/.test(line)) continue;
    const slug = n[1].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
    out.push({ slug, name: n[1], url: site[1], type: type ? type[1] : "" });
  }
  return out;
}
function pageSnippets(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " ");
  const parts = text.split(/(?<=[.!?])\s+/), keep = [];
  for (const p of parts) if (AVAIL_WORDS_RE.test(p) && p.length < 400 && !keep.includes(p.trim())) keep.push(p.trim());
  return keep.slice(0, 8);
}
async function snapshotSites(env, batch = 12) {
  const sites = (await listingSites(env)).filter((s) => !/facebook\.com|instagram\.com|groups\.io/.test(s.url));
  const { results } = await env.DB.prepare("SELECT slug FROM site_snapshots WHERE fetched_at > datetime('now','-14 days')").all();
  const fresh = new Set(results.map((r) => r.slug));
  // Schools and co-ops first; activities after.
  const todo = sites.filter((s) => !fresh.has(s.slug)).sort((a, b) => (a.type === "activity") - (b.type === "activity")).slice(0, batch);
  for (const s of todo) {
    let snippets = [], status = 0, pages = [s.url];
    try {
      const res = await fetch(s.url, { headers: { "user-agent": "CenTexHomeschoolHub/1.0 (+https://centexhomeschool.org)" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
      status = res.status; const html = res.ok ? await res.text() : "";
      snippets = pageSnippets(html);
      // Also read up to two admissions/enrollment pages linked from the home page.
      const links = [...html.matchAll(/href="([^"#]+)"/gi)].map((m) => m[1]).filter((h) => /admission|enrol|register|registration|join|apply|tuition|openings|waitlist/i.test(h)).slice(0, 2);
      for (const h of links) {
        try {
          const u = new URL(h, s.url).toString(); if (pages.includes(u)) continue; pages.push(u);
          const r2 = await fetch(u, { headers: { "user-agent": "CenTexHomeschoolHub/1.0" }, signal: AbortSignal.timeout(8000) });
          if (r2.ok) snippets = snippets.concat(pageSnippets(await r2.text()).map((x) => x + " [" + new URL(u).pathname + "]"));
        } catch {}
      }
    } catch (e) { status = -1; }
    await env.DB.prepare("INSERT INTO site_snapshots (slug, name, url, http_status, snippets, fetched_at) VALUES (?,?,?,?,?,datetime('now')) ON CONFLICT(slug) DO UPDATE SET name=excluded.name, url=excluded.url, http_status=excluded.http_status, snippets=excluded.snippets, fetched_at=excluded.fetched_at")
      .bind(s.slug, s.name, s.url, status, JSON.stringify(snippets.slice(0, 12))).run();
  }
  return todo.length;
}

// Each main page gets its own title, description and canonical link in the HTML itself, so search engines see them without running JavaScript.
const SEO = {
  "/": ["Central Texas Homeschool Hub: Co-ops, Microschools, Activities & TEFA Guide", "Homeschooling in Central Texas and Austin starts here: find homeschool co-ops, support groups, classes, microschools, tutors and homeschool-friendly activities from Liberty Hill and Leander to Cedar Park, Round Rock, Georgetown and Austin."],
  "/directory": ["Austin & Central Texas Homeschool Co-ops, Groups & Microschools | CenTex Homeschool Hub", "Browse homeschool co-ops, support groups, classes, tutors and hybrid microschools in Austin, Leander, Cedar Park, Liberty Hill, Round Rock, Pflugerville and Georgetown. Filter by town, ages and approach."],
  "/activities": ["Homeschool Activities & Field Trips in Austin and Central Texas | CenTex Homeschool Hub", "Homeschool-friendly sports, gymnastics, swim, martial arts, music, art, STEM, museums, nature centers and Texas history field trips around Austin and Central Texas, with daytime classes."],
  "/calendar": ["Central Texas Homeschool Calendar: Open Houses, Deadlines & Events | CenTex Homeschool Hub", "Homeschool open houses, application deadlines, homeschool days and weekly classes across Austin and Central Texas, color-coded and searchable by town."],
  "/resources": ["How to Homeschool in Texas: Law, Getting Started & TEFA | CenTex Homeschool Hub", "A plain-language guide to homeschooling in Texas: what the law requires, how to withdraw from public school, getting started, TEFA education savings accounts and answers to common questions."],
  "/community": ["Central Texas Homeschool Community: Find Families & Groups | CenTex Homeschool Hub", "Connect with homeschool families in Austin and Central Texas. Post what you're looking for, share events and meet families nearby."],
  "/jobs": ["Homeschool Tutors & Teaching Jobs in Austin and Central Texas | CenTex Homeschool Hub", "Find homeschool tutors, or co-op, microschool and enrichment teaching jobs, around Austin and Central Texas."],
  "/texas-history": ["Texas History for Homeschoolers: Field Trips, Books, Classes & Printables | CenTex Homeschool Hub", "Teach Texas history at home: an interactive timeline, Central Texas field trips, classes, the best books, free printables, a quiz and a printable Texas history passport."],
  "/news": ["Texas Homeschool News This Week: TEFA, New Bills & UIL Updates | CenTex Homeschool Hub", "What changed for Texas homeschool families: TEFA application dates and repeal bills, the 2027 legislative session, UIL access and court rulings, explained in plain language with a link to every source. Updated weekly."],
  "/newsletter": ["Central Texas Homeschool Newsletter | CenTex Homeschool Hub", "A monthly newsletter with homeschool open houses, deadlines, new groups and law changes in Central Texas, plus a Monday email with the week's events for all families and a short quote."],
};
async function seoPage(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  const meta = request.method === "GET" && SEO[url.pathname.replace(/\/+$/, "") || "/"];
  if (!meta || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const canon = "https://centexhomeschool.org" + (url.pathname.replace(/\/+$/, "") || "/");
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  // Server-rendered listings, events and news (for crawlers that don't run JavaScript) plus schema.org data for this page.
  let extras = { ld: [], fill: {} };
  try { extras = await appPageExtras(env, path, path === "/resources" ? await res.clone().text() : ""); } catch (e) { console.error("seo extras", e && e.message); }
  const pageLd = extras.ld.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": extras.ld }).replace(/</g, "\\u003c")}</script>` : "";
  const ld = url.pathname === "/" ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [
    { "@type": "WebSite", name: "CenTex Homeschool Hub", url: "https://centexhomeschool.org/", potentialAction: { "@type": "SearchAction", target: "https://centexhomeschool.org/directory?q={search_term_string}", "query-input": "required name=search_term_string" } },
    { "@type": "Organization", name: "CenTex Homeschool Hub", url: "https://centexhomeschool.org/", logo: "https://centexhomeschool.org/social/facebook-post.jpg", areaServed: ["Austin", "Leander", "Cedar Park", "Liberty Hill", "Round Rock", "Pflugerville", "Georgetown", "Central Texas"].map((n) => ({ "@type": "Place", name: n })) },
  ] })}</script>` : "";
  let rw = new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(meta[0]); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute("content", meta[1]); } })
    .on("head", { element(e) { e.append(`<link rel="canonical" href="${canon}"><meta property="og:type" content="website"><meta property="og:site_name" content="CenTex Homeschool Hub"><meta property="og:title" content="${esc(meta[0])}"><meta property="og:description" content="${esc(meta[1])}"><meta property="og:url" content="${canon}"><meta property="og:image" content="https://centexhomeschool.org/social/facebook-post.jpg"><meta name="twitter:card" content="summary_large_image">${ld}${pageLd}`, { html: true }); } });
  for (const [id, html] of Object.entries(extras.fill)) if (html) rw = rw.on(`#${id}`, { element(e) { e.setInnerContent(html, { html: true }); } });
  return rw.transform(res);
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === "*/10 * * * *") { ctx.waitUntil(snapshotSites(env)); ctx.waitUntil(sendWeeklyTests(env).catch((e) => console.error("weekly test failed", e && e.message))); }
    // Claim invites run on their own schedule: review digest plus a small batch of approved invites (25 a day max).
    if (event.cron === "5-55/10 * * * *") { ctx.waitUntil(claimInviteDigest(env).catch((e) => console.error("invite digest failed", e && e.message)).then(() => sendQueuedInvites(env, 8)).catch((e) => console.error("invite queue failed", e && e.message)));
      ctx.waitUntil(postApprovedSocial(env).catch((e) => console.error("social post failed", e && e.message))); return; }
    if (event.cron === "0 13 * * *") { ctx.waitUntil(dailyDigest(env)); ctx.waitUntil(monthlyReports(env)); ctx.waitUntil(sendEventReminders(env)); ctx.waitUntil(sendTefaEarlyReminder(env)); ctx.waitUntil(availReminders(env)); ctx.waitUntil(sendWeeklyQuote(env)); }
    ctx.waitUntil(processNewsletters(env, 200));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" || request.method === "HEAD") {
      if (url.pathname === "/sitemap.xml") return new Response(await sitemap(env), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      if (url.pathname === "/llms.txt") return new Response(await llmsTxt(env), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      if (url.pathname === "/tefa" || url.pathname === "/texas-homeschool-law") {
        const html = await guidePage(env, url.pathname.slice(1)); if (html) return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=1800" } });
      }
      const li = url.pathname.match(/^\/listing\/([a-z0-9-]+)\/?$/);
      if (li) { const html = await listingPage(env, li[1]); return html ? new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=1800" } }) : Response.redirect(`${url.origin}/directory`, 301); }
      const lp = url.pathname.match(/^\/homeschool\/([a-z-]+)\/?$/);
      if (lp) { const html = await landingPage(env, lp[1]); return html ? new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=1800" } }) : Response.redirect(`${url.origin}/directory`, 301); }
    }
    if (!url.pathname.startsWith("/api/")) return seoPage(request, env, url);
    const pm = request.method === "GET" && url.pathname.match(/^\/api\/photo\/spotlight\/(\d+)$/);
    if (pm) {
      const row = await env.DB.prepare("SELECT photo_type, photo FROM spotlights WHERE id=? AND status!='removed'").bind(Number(pm[1])).first();
      if (!row) return new Response("Not found", { status: 404 });
      const bytes = Uint8Array.from(atob(row.photo), (c) => c.charCodeAt(0));
      return new Response(bytes, { headers: { "content-type": row.photo_type, "cache-control": "public, max-age=86400" } });
    }
    const handler = routes[`${request.method} ${url.pathname}`];
    if (!handler) return bad("Not found.", 404);
    if (url.pathname.startsWith("/api/admin/") && url.pathname !== "/api/admin/me" && !(await adminEmail(request, env))) {
      return bad("Sign in as the site owner to use this.", 403);
    }
    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && new URL(origin).host !== url.host) return bad("Request blocked.", 403);
    }
    try { return await handler(request, env); }
    catch (err) { console.error(err); return bad("Something went wrong on our side. Please try again.", 500); }
  },
};
