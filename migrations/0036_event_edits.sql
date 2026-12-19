-- These accounts may edit active events while verified. No admin dashboard access.
CREATE TABLE event_editors (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE events ADD COLUMN edit_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN edited_at TEXT;

-- Reuse the bot-owned Discord records and the existing retry paths.
CREATE TRIGGER event_edit_discord AFTER UPDATE OF edit_version ON events
WHEN NEW.edit_version>OLD.edit_version
BEGIN
  UPDATE discord_events SET signup_revision=signup_revision+1,signup_retry_at=0 WHERE event_id=NEW.id;
  UPDATE discord_event_posts SET next_poll_at=0 WHERE event_id=NEW.id;
  INSERT OR IGNORE INTO discord_outbox(id,kind,reference_id,user_id,payload,created_at)
    SELECT 'event-post:'||NEW.id||':edit:'||NEW.edit_version,'event_post',NEW.id,NULL,'{}',NEW.edited_at
    WHERE EXISTS(SELECT 1 FROM discord_event_posts WHERE event_id=NEW.id);
END;
