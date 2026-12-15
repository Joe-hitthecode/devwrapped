-- A player is a browser installation. A self-declared login is not proof of ownership.
CREATE TABLE game_players (
  player_hash text PRIMARY KEY,
  self_username text REFERENCES game_profiles(username_lower) ON DELETE SET NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

-- Older clients have no player ID. Preserve the source even for those requests.
CREATE TABLE game_lookups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_hash text REFERENCES game_players(player_hash) ON DELETE CASCADE,
  username_lower text REFERENCES game_profiles(username_lower) ON DELETE SET NULL,
  source text NOT NULL CHECK (source IN ('search', 'self', 'random')),
  found boolean NOT NULL,
  looked_up_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source <> 'self' OR player_hash IS NOT NULL),
  CHECK (found OR (source = 'random' AND username_lower IS NULL))
);
CREATE INDEX game_lookups_profile_idx ON game_lookups(username_lower, source);
CREATE INDEX game_lookups_player_idx ON game_lookups(player_hash, looked_up_at DESC);

-- One client-reported result per completed game, including retried submissions.
CREATE TABLE game_results (
  player_hash text NOT NULL REFERENCES game_players(player_hash) ON DELETE CASCADE,
  game_id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('win', 'loss')),
  score integer NOT NULL CHECK (score >= 0),
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_hash, game_id)
);
CREATE INDEX game_results_history_idx ON game_results(player_hash, played_at DESC);

CREATE VIEW game_player_stats AS
WITH runs AS (
  SELECT *, count(*) FILTER (WHERE outcome = 'loss') OVER (
    PARTITION BY player_hash ORDER BY played_at, game_id
  ) AS losses_so_far
  FROM game_results
), streaks AS (
  SELECT *, count(*) FILTER (WHERE outcome = 'win') OVER (
    PARTITION BY player_hash, losses_so_far ORDER BY played_at, game_id
  ) AS streak
  FROM runs
)
SELECT p.player_hash, p.self_username, count(s.game_id) AS games_played,
  count(*) FILTER (WHERE outcome = 'win') AS wins,
  count(*) FILTER (WHERE outcome = 'loss') AS losses,
  max(score) AS high_score, max(played_at) AS last_played_at,
  coalesce(max(streak), 0) AS best_win_streak,
  count(*) FILTER (WHERE outcome = 'win' AND losses_so_far = total_losses) AS current_win_streak
FROM game_players p
LEFT JOIN (
  SELECT *, max(losses_so_far) OVER (PARTITION BY player_hash) AS total_losses FROM streaks
) s USING (player_hash)
GROUP BY p.player_hash;
