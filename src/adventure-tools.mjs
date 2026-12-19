import {currentUser, requireMember, requireWrite, readLimitedText, stamp, WebError} from './auth.mjs';
import {eventTemplateCatalogue} from './event-templates.mjs';

const validId = id => Number.isSafeInteger(id) && id > 0;
const maxQuests = 60;
const changed = result => (result.meta?.changes ?? result.changes) > 0;

async function updateChecklist(request, DB, user, dungeon) {
  requireWrite(request, user);
  const text = await readLimitedText(request, 2048);
  let data;
  try { data = JSON.parse(text); } catch { throw new WebError('Invalid quest selection'); }
  if (data?.action === 'add') {
    const title = typeof data.title === 'string' ? data.title.trim().replace(/\s+/gu, ' ') : '';
    const questId = data.quest_id ?? null;
    if (!title || title.length > 120 || /[\u0000-\u001f\u007f]/u.test(title)) throw new WebError('Enter a quest title up to 120 characters');
    if (questId !== null && !validId(questId)) throw new WebError('Invalid quest ID');
    // Check the limit inside the insert so concurrent requests cannot overfill the list.
    const result = await DB.prepare(`INSERT OR IGNORE INTO dungeon_quests(dungeon,title,quest_id,author_id,created_at)
      SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM dungeon_quests WHERE dungeon=?) < ?`)
      .bind(dungeon, title, questId, user.id, stamp(), dungeon, maxQuests).run();
    if (!changed(result)) throw new WebError('This quest is already listed or the list has reached 60 quests', 409);
    return;
  }

  if (!validId(data?.id)) throw new WebError('Choose a quest');
  if (data.action === 'remove') {
    const result = await DB.prepare('DELETE FROM dungeon_quests WHERE id=? AND dungeon=? AND (author_id=? OR ?=1)')
      .bind(data.id, dungeon, user.id, Number(user.is_admin)).run();
    if (!changed(result)) throw new WebError('Only the author or an administrator can remove a listed quest', 403);
    return;
  }

  if (data.action !== 'check' || typeof data.done !== 'boolean') throw new WebError('Invalid quest action');
  if (!validId(data.character_id) || !user.characters.some(character => character.id === data.character_id)) {
    throw new WebError('Choose one of your verified guild characters', 403);
  }
  if (data.done) {
    const result = await DB.prepare(`INSERT INTO dungeon_quest_checks(quest_row,character_id,user_id)
      SELECT q.id,l.character_id,l.user_id FROM dungeon_quests q
      JOIN character_links l ON l.user_id=? AND l.character_id=?
      JOIN verified_membership m ON m.character_id=l.character_id JOIN sync s ON s.id=1 AND s.published=m.generation
      WHERE q.id=? AND q.dungeon=?
      ON CONFLICT(quest_row,character_id,user_id) DO UPDATE SET user_id=excluded.user_id`)
      .bind(user.id, data.character_id, data.id, dungeon).run();
    if (!changed(result)) throw new WebError('Refresh the list before saving', 409);
  } else {
    await DB.prepare(`DELETE FROM dungeon_quest_checks WHERE character_id=? AND user_id=?
      AND quest_row IN (SELECT id FROM dungeon_quests WHERE id=? AND dungeon=?)`)
      .bind(data.character_id, user.id, data.id, dungeon).run();
  }
}

export async function adventureToolsRoute(request, env) {
  const user = await currentUser(request, env);
  requireMember(user);
  const selected = new URL(request.url).searchParams.get('dungeon');
  const run = eventTemplateCatalogue().templates.find(row => row.kind === 'Dungeon' && row.id === selected);
  if (!run) throw new WebError('Choose a dungeon from the event guide');
  const dungeon = run.route_of || run.id;
  if (request.method === 'POST') await updateChecklist(request, env.DB, user, dungeon);
  else if (request.method !== 'GET') throw new WebError('Method not allowed', 405);

  // Only current owners on the published roster count. Do not expose account or session IDs.
  const {results} = await env.DB.prepare(`SELECT q.id,q.title,q.quest_id,q.author_id,
      GROUP_CONCAT(DISTINCT m.character_id) AS done
    FROM dungeon_quests q
    LEFT JOIN dungeon_quest_checks c ON c.quest_row=q.id
    LEFT JOIN character_links l ON l.character_id=c.character_id AND l.user_id=c.user_id
    LEFT JOIN verified_membership m ON m.character_id=l.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)
    WHERE q.dungeon=? GROUP BY q.id ORDER BY q.id`).bind(dungeon).all();
  return {dungeon, quests: results.map(row => ({
    id: row.id, title: row.title, quest_id: row.quest_id,
    can_remove: user.is_admin || row.author_id === user.id,
    completed: row.done ? row.done.split(',').map(Number) : []
  }))};
}
