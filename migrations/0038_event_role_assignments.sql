-- An editor can change an event's occupied slot without making an assertion
-- about the player's personal role preferences. Keep their original choices.
ALTER TABLE event_signups ADD COLUMN assigned_by_editor INTEGER NOT NULL DEFAULT 0 CHECK(assigned_by_editor IN (0,1));

DROP TRIGGER learn_changed_signup_roles;
CREATE TRIGGER learn_changed_signup_roles AFTER UPDATE OF character_id,role,roles_json ON event_signups
WHEN NEW.assigned_by_editor=0 AND NEW.user_id=OLD.user_id AND (NEW.character_id<>OLD.character_id OR NEW.role<>OLD.role OR NEW.roles_json IS NOT OLD.roles_json)
BEGIN
  INSERT INTO character_role_preferences(character_id,user_id,tank,healer,damage,primary_role,updated_at)
    SELECT character_id,user_id,tank,healer,damage,primary_role,updated_at
    FROM signup_profile_roles WHERE event_id=NEW.event_id AND user_id=NEW.user_id
    ON CONFLICT(character_id) DO UPDATE SET
      user_id=excluded.user_id,tank=excluded.tank,healer=excluded.healer,damage=excluded.damage,
      primary_role=excluded.primary_role,updated_at=excluded.updated_at
    WHERE character_role_preferences.user_id<>excluded.user_id
       OR character_role_preferences.tank<>excluded.tank OR character_role_preferences.healer<>excluded.healer
       OR character_role_preferences.damage<>excluded.damage;
END;

-- Scheduled events already track role changes via discord_event_signup_update.
-- Refresh the original announcement too, coalescing the two halves of a swap.
CREATE TRIGGER event_assignment_post AFTER UPDATE OF role ON event_signups
WHEN NEW.assigned_by_editor=1 AND OLD.role<>NEW.role
BEGIN
  UPDATE discord_event_reactions SET result='confirmed',handled=1
    WHERE event_id=NEW.event_id AND user_id=NEW.user_id AND signature<>'';
  UPDATE discord_event_posts SET next_poll_at=0 WHERE event_id=NEW.event_id;
  INSERT OR IGNORE INTO discord_outbox(id,kind,reference_id,user_id,payload,created_at)
    SELECT 'event-post:'||NEW.event_id||':assign:'||lower(hex(randomblob(16))),'event_post',NEW.event_id,NULL,'{}',NEW.updated_at
    WHERE EXISTS(SELECT 1 FROM discord_event_posts WHERE event_id=NEW.event_id)
      AND NOT EXISTS(SELECT 1 FROM discord_outbox WHERE kind='event_post' AND reference_id=NEW.event_id AND status='pending' AND lease_until=0);
END;
