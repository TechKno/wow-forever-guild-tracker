-- The existing role is still the single occupied slot. Older rows default to
-- their existing role. The ordered list holds a preferred role and backups.
ALTER TABLE event_signups ADD COLUMN roles_json TEXT;
ALTER TABLE event_waitlist ADD COLUMN roles_json TEXT;

CREATE VIEW event_waitlist_options AS
SELECT q.*,opt.value AS option_role,opt.key AS priority,
  CASE WHEN e.role_limits_json IS NULL THEN e.capacity
       ELSE COALESCE(json_extract(e.role_limits_json,'$.'||opt.value),0) END AS option_cap
FROM event_waitlist_active q
JOIN events e ON e.id=q.event_id
JOIN json_each(COALESCE(q.roles_json,json_array(q.role))) opt;

CREATE TRIGGER discord_event_role_choices AFTER UPDATE OF roles_json ON event_signups
WHEN NEW.roles_json IS NOT OLD.roles_json AND NEW.character_id=OLD.character_id AND NEW.role=OLD.role
BEGIN
  UPDATE discord_events SET signup_revision=signup_revision+1 WHERE event_id=NEW.event_id;
END;

CREATE TRIGGER discord_event_waiting_insert AFTER INSERT ON event_waitlist
BEGIN
  UPDATE discord_events SET signup_revision=signup_revision+1 WHERE event_id=NEW.event_id;
END;

CREATE TRIGGER discord_event_waiting_delete AFTER DELETE ON event_waitlist
BEGIN
  UPDATE discord_events SET signup_revision=signup_revision+1 WHERE event_id=OLD.event_id;
END;

UPDATE discord_events SET signup_revision=signup_revision+1
WHERE event_id IN (SELECT id FROM events WHERE status='open' AND datetime(starts_at,'+'||duration_minutes||' minutes')>datetime('now'));
