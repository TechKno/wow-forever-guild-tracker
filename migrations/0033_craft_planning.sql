-- Donations are promises of items, not proof of delivery in game.
CREATE TABLE craft_contributions (
  request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL CHECK(item_id > 0),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Sign-in rebuilds character_links. Current ownership is checked in the view
  -- below so a returning player keeps their promises across reauthentication.
  character_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (request_id,item_id,user_id)
);
CREATE INDEX craft_contributions_character ON craft_contributions(character_id);
CREATE INDEX craft_contributions_user ON craft_contributions(user_id);

-- A closed order must release all promises, including when closed via Discord.
CREATE TRIGGER clear_craft_contributions AFTER UPDATE OF status ON requests
WHEN NEW.status NOT IN ('open','claimed')
BEGIN
  DELETE FROM craft_contributions WHERE request_id=NEW.id;
END;

CREATE TRIGGER clear_departing_contributions AFTER INSERT ON membership_departures
BEGIN
  DELETE FROM craft_contributions WHERE character_id=NEW.character_id;
END;

CREATE VIEW current_craft_contributions AS
SELECT c.*, json_extract(m.data,'$.name') AS character_name
FROM craft_contributions c
JOIN character_links l ON l.user_id=c.user_id AND l.character_id=c.character_id
JOIN verified_membership m ON m.character_id=l.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)
JOIN requests r ON r.id=c.request_id
WHERE r.kind='craft' AND r.status IN ('open','claimed');

-- If a proof expires and someone else fills the gap, a later re-verification
-- must not restore the old promise in addition to its replacement.
CREATE TRIGGER retire_replaced_contributions BEFORE INSERT ON craft_contributions
BEGIN
  DELETE FROM craft_contributions
  WHERE request_id=NEW.request_id AND item_id=NEW.item_id
    AND user_id NOT IN (
      SELECT user_id FROM current_craft_contributions
      WHERE request_id=NEW.request_id AND item_id=NEW.item_id
    );
END;
