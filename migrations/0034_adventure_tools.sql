-- One shared list per dungeon, with personal progress for each owned character.
CREATE TABLE dungeon_quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dungeon TEXT NOT NULL,
  title TEXT NOT NULL COLLATE NOCASE,
  quest_id INTEGER,
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE (dungeon, title),
  UNIQUE (dungeon, quest_id)
);
CREATE TABLE dungeon_quest_checks (
  quest_row INTEGER NOT NULL REFERENCES dungeon_quests(id) ON DELETE CASCADE,
  character_id INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (quest_row, character_id, user_id)
);
CREATE INDEX dungeon_checks_by_owner ON dungeon_quest_checks(user_id, character_id);
