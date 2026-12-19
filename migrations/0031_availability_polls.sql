CREATE TABLE availability_polls (
  id TEXT NOT NULL PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  template_id TEXT,
  slots_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX availability_open ON availability_polls(closed_at,expires_at);
CREATE INDEX availability_owner ON availability_polls(owner_id,closed_at,expires_at);
CREATE TABLE availability_votes (
  poll_id TEXT NOT NULL REFERENCES availability_polls(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id INTEGER NOT NULL,
  choices_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(poll_id,user_id)
);
CREATE TABLE availability_results (
  poll_id TEXT NOT NULL PRIMARY KEY REFERENCES availability_polls(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL
);
