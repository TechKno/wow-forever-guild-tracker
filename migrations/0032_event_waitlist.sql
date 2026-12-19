-- Queue order comes from the database, including simultaneous website and Discord requests.
CREATE TABLE event_waitlist(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id INTEGER NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('Tank','Healer','Damage','Roleplay','Social')),
  discord_id TEXT,
  UNIQUE(event_id,user_id),
  UNIQUE(event_id,character_id)
);
CREATE INDEX event_waitlist_order ON event_waitlist(event_id,role,id);

-- A queued character must still belong to the guild and to the same participant.
-- Administrator mappings can only authorise entries made through Discord.
CREATE VIEW event_waitlist_active AS
SELECT q.*,json_extract(m.data,'$.name') character_name,e.capacity,
  e.role_limits_json IS NOT NULL split_roles,
  CASE WHEN e.role_limits_json IS NULL THEN e.capacity
       ELSE COALESCE(json_extract(e.role_limits_json,'$.'||q.role),0) END role_cap
FROM event_waitlist q
JOIN events e ON e.id=q.event_id
JOIN verified_membership m ON m.character_id=q.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)
JOIN users u ON u.id=q.user_id
LEFT JOIN character_links l ON l.character_id=q.character_id
LEFT JOIN discord_links d ON d.user_id=q.user_id
WHERE e.status='open' AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
  AND NOT EXISTS(SELECT 1 FROM event_signups s WHERE s.event_id=q.event_id AND (s.user_id=q.user_id OR s.character_id=q.character_id))
  AND ((u.ownership_status='verified' AND l.user_id=q.user_id AND (q.discord_id IS NULL OR q.discord_id=d.discord_id))
    OR (q.discord_id IS NOT NULL AND (l.user_id IS NULL OR l.user_id=q.user_id)
      AND (d.discord_id IS NULL OR d.discord_id=q.discord_id)
      AND NOT EXISTS(SELECT 1 FROM discord_links x WHERE x.discord_id=q.discord_id AND x.user_id<>q.user_id)
      AND EXISTS(SELECT 1 FROM admin_discord_mappings a WHERE a.character_id=q.character_id
        AND a.participant_user_id=q.user_id AND a.discord_id=q.discord_id)));

CREATE TRIGGER event_waitlist_cancel AFTER UPDATE OF status ON events WHEN NEW.status<>'open'
BEGIN
  DELETE FROM event_waitlist WHERE event_id=NEW.id;
END;

-- Promotions and direct sign-ups into an alternative free role consume the queue entry.
CREATE TRIGGER event_waitlist_signed AFTER INSERT ON event_signups
WHEN EXISTS(SELECT 1 FROM event_waitlist WHERE event_id=NEW.event_id AND (user_id=NEW.user_id OR character_id=NEW.character_id))
BEGIN
  UPDATE discord_event_reactions SET handled=1,result='confirmed' WHERE event_id=NEW.event_id AND user_id=NEW.user_id;
  DELETE FROM event_waitlist WHERE event_id=NEW.event_id AND (user_id=NEW.user_id OR character_id=NEW.character_id);
END;

-- Refresh a pre-existing announcement after promotion, departure or withdrawal.
-- Scheduled Discord events already track confirmed roster revisions in migration 0028.
CREATE TRIGGER event_waitlist_removed AFTER DELETE ON event_waitlist
BEGIN
  INSERT OR IGNORE INTO discord_outbox(id,kind,reference_id,user_id,payload,created_at)
  SELECT 'event-post:'||OLD.event_id||':queue-removed:'||OLD.id,'event_post',OLD.event_id,NULL,'{}',strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM discord_event_posts p JOIN events e ON e.id=p.event_id
  WHERE p.event_id=OLD.event_id AND e.status='open' AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
    AND NOT EXISTS(SELECT 1 FROM discord_outbox o WHERE o.kind='event_post' AND o.reference_id=OLD.event_id AND o.status='pending' AND o.lease_until=0);
END;
