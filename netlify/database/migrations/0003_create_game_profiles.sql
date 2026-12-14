-- Netlify Database migration 0003: GitRoulette profile cache.
-- One row per canonical (lowercased) GitHub login. A row is reused only
-- while its stats period matches the current one and it is fresh.
CREATE TABLE IF NOT EXISTS game_profiles (
  username_lower text primary key,
  profile jsonb not null,
  stats_to timestamptz not null,
  updated_at timestamptz default now()
);
