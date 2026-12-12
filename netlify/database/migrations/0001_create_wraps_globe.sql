-- Netlify Database migration 0001: wraps + globe entries.
-- Applied automatically by Netlify just before a production deploy is
-- published, and on every deploy preview (against that preview's own
-- database branch). Kept in sync with the runtime fallback in lib/db.ts
-- (ensureSchema), which runs the same statements idempotently.
CREATE TABLE IF NOT EXISTS wraps (
  handle text primary key,
  year int,
  profile jsonb,
  narration jsonb,
  commits int,
  repos int,
  published bool default false,
  owner_hash text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
CREATE TABLE IF NOT EXISTS globe_entries (
  handle text primary key references wraps(handle) on delete cascade,
  country char(2) not null,
  owner_hash text not null,
  updated_at timestamptz default now()
);
CREATE INDEX IF NOT EXISTS wraps_published_idx ON wraps (published, updated_at DESC);
