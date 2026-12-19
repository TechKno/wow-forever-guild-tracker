-- Only a confirmed signup by a verified owner can add to that character's profile.
-- Existing selections survive, including an explicitly chosen primary role.
CREATE VIEW signup_profile_roles AS
SELECT s.event_id,s.user_id,s.character_id,
  MAX(COALESCE(r.tank,0),MAX(j.value='Tank')) AS tank,
  MAX(COALESCE(r.healer,0),MAX(j.value='Healer')) AS healer,
  MAX(COALESCE(r.damage,0),MAX(j.value='Damage')) AS damage,
  COALESCE(r.primary_role,(SELECT value FROM json_each(COALESCE(s.roles_json,json_array(s.role)))
    WHERE value IN ('Tank','Healer','Damage') ORDER BY key LIMIT 1)) AS primary_role,
  s.updated_at
FROM event_signups s
JOIN character_links l ON l.user_id=s.user_id AND l.character_id=s.character_id
JOIN users u ON u.id=s.user_id AND u.ownership_status='verified'
JOIN verified_membership m ON m.character_id=s.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)
JOIN json_each(COALESCE(s.roles_json,json_array(s.role))) j
LEFT JOIN character_role_preferences r ON r.character_id=s.character_id AND r.user_id=s.user_id
WHERE j.value IN ('Tank','Healer','Damage') AND u.ownership_checked>unixepoch()-86400 AND u.ownership_checked<=unixepoch()+60
GROUP BY s.event_id,s.user_id,s.character_id;

CREATE TRIGGER learn_signup_roles AFTER INSERT ON event_signups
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

CREATE TRIGGER learn_changed_signup_roles AFTER UPDATE OF character_id,role,roles_json ON event_signups
WHEN NEW.user_id=OLD.user_id AND (NEW.character_id<>OLD.character_id OR NEW.role<>OLD.role OR NEW.roles_json IS NOT OLD.roles_json)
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
