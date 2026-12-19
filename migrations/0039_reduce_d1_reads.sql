-- Keep the historical maximum even if a later profile reports a lower level.
CREATE INDEX snapshots_character_peak ON snapshots(character_id,json_extract(data,'$.level') DESC)
  WHERE json_type(data,'$.level')='integer';
-- Replace the single-column index instead of maintaining both on each roster import.
CREATE INDEX membership_character_generation ON membership(character_id,generation);
DROP INDEX membership_character;
CREATE INDEX membership_profile_revision ON membership(generation,character_id,slug)
  WHERE json_extract(data,'$.membership_source')='character_profile';

CREATE INDEX roster_imports_retention ON roster_imports(completed_at DESC,generation DESC);
DROP INDEX roster_imports_completed;

-- Only the expiry and output projections need to be read across the whole
-- catalogue. Bound the size of each JSON update and keep it transactional
-- with its source row, including writes by an older Worker during rollout.
CREATE TABLE recipe_cache_parts(part INTEGER PRIMARY KEY,expiries TEXT NOT NULL,outputs TEXT NOT NULL);
INSERT INTO recipe_cache_parts(part,expiries,outputs)
SELECT id%16,json_group_object(id,expires),
  json_group_object(id,json(CASE WHEN json_type(data,'$.output.binding')='object' THEN json_extract(data,'$.output') END))
FROM recipe_details GROUP BY id%16;

CREATE TRIGGER recipe_cache_insert AFTER INSERT ON recipe_details
BEGIN
  INSERT INTO recipe_cache_parts SELECT NEW.id%16,'{}','{}' WHERE NOT EXISTS(SELECT 1 FROM recipe_cache_parts WHERE part=NEW.id%16);
  UPDATE recipe_cache_parts
    SET expiries=json_set(expiries,'$."'||NEW.id||'"',NEW.expires),
        outputs=json_set(outputs,'$."'||NEW.id||'"',json(CASE WHEN json_type(NEW.data,'$.output.binding')='object' THEN json_extract(NEW.data,'$.output') END))
    WHERE part=NEW.id%16;
END;
CREATE TRIGGER recipe_cache_update AFTER UPDATE OF id,data,expires ON recipe_details
BEGIN
  UPDATE recipe_cache_parts
    SET expiries=json_remove(expiries,'$."'||OLD.id||'"'),
        outputs=json_remove(outputs,'$."'||OLD.id||'"')
    WHERE OLD.id<>NEW.id AND part=OLD.id%16;
  INSERT INTO recipe_cache_parts SELECT NEW.id%16,'{}','{}' WHERE NOT EXISTS(SELECT 1 FROM recipe_cache_parts WHERE part=NEW.id%16);
  UPDATE recipe_cache_parts
    SET expiries=json_set(expiries,'$."'||NEW.id||'"',NEW.expires),
        outputs=json_set(outputs,'$."'||NEW.id||'"',json(CASE WHEN json_type(NEW.data,'$.output.binding')='object' THEN json_extract(NEW.data,'$.output') END))
    WHERE part=NEW.id%16;
END;
CREATE TRIGGER recipe_cache_delete AFTER DELETE ON recipe_details
BEGIN
  UPDATE recipe_cache_parts
    SET expiries=json_remove(expiries,'$."'||OLD.id||'"'),
        outputs=json_remove(outputs,'$."'||OLD.id||'"')
    WHERE part=OLD.id%16;
END;
