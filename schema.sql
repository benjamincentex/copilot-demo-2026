CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, name TEXT, town TEXT, website TEXT, contact TEXT, email TEXT, details TEXT, availability TEXT, registration_opens TEXT, status TEXT DEFAULT 'new', created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, source TEXT, listing TEXT, answers TEXT, created_at TEXT DEFAULT (datetime('now')), unsubscribed_at TEXT);
CREATE INDEX IF NOT EXISTS idx_subscribers_email ON subscribers(email);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, listing_slug TEXT NOT NULL, listing TEXT, town TEXT, status_at_signup TEXT, created_at TEXT DEFAULT (datetime('now')), UNIQUE(email, listing_slug));
CREATE TABLE IF NOT EXISTS demand (id INTEGER PRIMARY KEY AUTOINCREMENT, town TEXT, age TEXT, faith TEXT, want TEXT, interest TEXT, matches INTEGER, local_matches INTEGER, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS listing_overrides (slug TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS listing_edits (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, listing TEXT, town TEXT, fields TEXT NOT NULL, prev_avail TEXT, editor_name TEXT, editor_email TEXT, role TEXT, status TEXT DEFAULT 'pending', alerts_queued INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT NOT NULL, listing TEXT, kind TEXT, subject TEXT, body TEXT, status TEXT DEFAULT 'queued', created_at TEXT DEFAULT (datetime('now')), sent_at TEXT);
CREATE TABLE IF NOT EXISTS clicks (id INTEGER PRIMARY KEY AUTOINCREMENT, listing_slug TEXT, kind TEXT, created_at TEXT DEFAULT (datetime('now')));
-- Group leader accounts (email sign-in)
CREATE TABLE IF NOT EXISTS login_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER DEFAULT 0, used INTEGER DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON login_codes(email);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listing_owners (slug TEXT NOT NULL, email TEXT NOT NULL, name TEXT, role TEXT, approved_at TEXT, PRIMARY KEY (slug, email));
CREATE TABLE IF NOT EXISTS claims (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, listing TEXT, town TEXT, email TEXT NOT NULL, name TEXT, role TEXT, note TEXT, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')), reviewed_at TEXT);
-- Community: profiles, "Looking for" board, events, listing questions
CREATE TABLE IF NOT EXISTS profiles (email TEXT PRIMARY KEY, name TEXT NOT NULL, town TEXT, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS board_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, name TEXT, town TEXT, ages TEXT, want TEXT, details TEXT NOT NULL, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')), expires_at TEXT NOT NULL, reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, name TEXT, title TEXT NOT NULL, event_date TEXT NOT NULL, event_time TEXT, town TEXT, place TEXT, host TEXT, link TEXT, details TEXT, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now')), reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, listing TEXT, email TEXT NOT NULL, name TEXT, question TEXT NOT NULL, answer TEXT, answered_by TEXT, answered_at TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_questions_slug ON questions(slug);
-- Jobs board: paid "hiring" posts (live once paid, 30 days) and free "seeking a tutor" posts from families (60 days)
CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, name TEXT, kind TEXT NOT NULL, title TEXT NOT NULL, org TEXT, town TEXT, pay TEXT, schedule TEXT, details TEXT NOT NULL, apply_link TEXT, status TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), expires_at TEXT);
-- Listings created on the site (independent tutors)
CREATE TABLE IF NOT EXISTS user_listings (slug TEXT PRIMARY KEY, email TEXT NOT NULL, data TEXT NOT NULL, status TEXT DEFAULT 'live', created_at TEXT DEFAULT (datetime('now')));
-- Answers to listing questions from any signed-in user (schools, parents, teachers)
CREATE TABLE IF NOT EXISTS question_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL, email TEXT NOT NULL, name TEXT, answer TEXT NOT NULL, from_school INTEGER DEFAULT 0, status TEXT DEFAULT 'live', created_at TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_qa_question ON question_answers(question_id);

-- Monthly newsletter: owner approves a draft, then every subscriber gets a copy
CREATE TABLE IF NOT EXISTS newsletters (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, html TEXT NOT NULL, status TEXT DEFAULT 'draft', notified INTEGER DEFAULT 0, total INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), approved_at TEXT, sent_at TEXT);
CREATE TABLE IF NOT EXISTS newsletter_sends (id INTEGER PRIMARY KEY AUTOINCREMENT, newsletter_id INTEGER NOT NULL, email TEXT NOT NULL, status TEXT DEFAULT 'queued', sent_at TEXT, UNIQUE(newsletter_id, email));
-- Moderation: every post is screened; held items stay hidden until the owner approves them
CREATE TABLE IF NOT EXISTS moderation_flags (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id INTEGER, action TEXT NOT NULL, categories TEXT, reason TEXT, excerpt TEXT, email TEXT, name TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')), resolved_at TEXT);
-- Featured perk: newsletter spotlight twice a year (their photo + their words)
CREATE TABLE IF NOT EXISTS spotlights (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, listing TEXT, email TEXT, text TEXT NOT NULL, photo_type TEXT, photo TEXT, status TEXT DEFAULT 'pending', newsletter_id INTEGER, created_at TEXT DEFAULT (datetime('now')), used_at TEXT);
-- "Remind me" on calendar events
CREATE TABLE IF NOT EXISTS event_reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL, email TEXT NOT NULL, sent INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), UNIQUE(event_id, email));
-- Calendar sources: community (parents), leader (verified group), imported (from a group's public website)
ALTER TABLE events ADD COLUMN slug TEXT;
ALTER TABLE events ADD COLUMN source TEXT DEFAULT 'community';
ALTER TABLE events ADD COLUMN confirm INTEGER DEFAULT 0;
ALTER TABLE events ADD COLUMN category TEXT;
ALTER TABLE claims ADD COLUMN type TEXT;
ALTER TABLE subscribers ADD COLUMN token TEXT;

-- Referrals: each subscriber's share code, and who shared the link a new subscriber came from
ALTER TABLE subscribers ADD COLUMN ref TEXT;
ALTER TABLE subscribers ADD COLUMN referred_by TEXT;
CREATE INDEX IF NOT EXISTS idx_subscribers_ref ON subscribers(ref);

-- Homeschool news: short original summaries linking to the source article
CREATE TABLE IF NOT EXISTS news (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, source TEXT, url TEXT NOT NULL UNIQUE, published TEXT NOT NULL, summary TEXT, region TEXT, topic TEXT, status TEXT DEFAULT 'live', created_at TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published);

-- One-click "still accurate" links in the monthly availability reminder
CREATE TABLE IF NOT EXISTS avail_tokens (token TEXT PRIMARY KEY, slug TEXT NOT NULL, email TEXT NOT NULL, listing TEXT, created_at TEXT DEFAULT (datetime('now')));

-- Website text about enrollment/openings, read automatically; reviewed before use
CREATE TABLE IF NOT EXISTS site_snapshots (slug TEXT PRIMARY KEY, name TEXT, url TEXT, http_status INTEGER, snippets TEXT, fetched_at TEXT);
-- Availability seen on a group's own website or Facebook: placeholder for unclaimed listings only
CREATE TABLE IF NOT EXISTS seen_avail (slug TEXT PRIMARY KEY, s TEXT NOT NULL, when_text TEXT, source TEXT, source_url TEXT, note TEXT, checked_at TEXT DEFAULT (date('now')));

-- Why an email failed to send (for troubleshooting)
CREATE TABLE IF NOT EXISTS email_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT, subject TEXT, error TEXT, created_at TEXT DEFAULT (datetime('now')));

-- Weekly inspirational quote emails
ALTER TABLE subscribers ADD COLUMN weekly_quotes INTEGER DEFAULT 1;
CREATE TABLE IF NOT EXISTS quote_sends (week TEXT NOT NULL, email TEXT NOT NULL, ok INTEGER, sent_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (week, email));
CREATE TABLE IF NOT EXISTS join_tokens (token TEXT PRIMARY KEY, email TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, message TEXT, page TEXT, ip TEXT, created_at TEXT DEFAULT (datetime('now')));
ALTER TABLE claims ADD COLUMN verify TEXT;
ALTER TABLE submissions ADD COLUMN dupes TEXT;
ALTER TABLE submissions ADD COLUMN review_token TEXT;
CREATE TABLE IF NOT EXISTS claim_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, wave TEXT, slug TEXT, listing TEXT, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, token TEXT NOT NULL, status TEXT DEFAULT 'draft', notified_at TEXT, sent_at TEXT, created_at TEXT DEFAULT (datetime('now')));
ALTER TABLE claim_invites ADD COLUMN send_after TEXT;
-- Private traffic counts: daily totals per page and referring site, and what people search for (no cookies, no IPs, nothing per person)
CREATE TABLE IF NOT EXISTS pageviews (day TEXT NOT NULL, path TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path, ref));
CREATE TABLE IF NOT EXISTS searches (day TEXT NOT NULL, q TEXT NOT NULL, results INTEGER, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, q));
-- Facebook page posts: proposed as drafts, approved by the owner, then posted (by hand, or automatically once a Page token is set)
CREATE TABLE IF NOT EXISTS social_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, text TEXT NOT NULL, link TEXT, post_on TEXT, status TEXT DEFAULT 'draft', fb_id TEXT, error TEXT, created_at TEXT DEFAULT (datetime('now')), posted_at TEXT);
