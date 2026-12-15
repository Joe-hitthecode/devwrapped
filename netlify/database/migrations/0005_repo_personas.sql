-- GitHub node IDs survive renames. Empty repo_id denotes a year without a top repo.
CREATE TABLE repo_personas (
  developer_id text NOT NULL,
  repo_id text NOT NULL,
  year integer NOT NULL,
  narration jsonb NOT NULL CHECK (jsonb_typeof(narration->'persona') = 'string'
                                 AND narration ? 'persona'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (developer_id, repo_id, year)
);
