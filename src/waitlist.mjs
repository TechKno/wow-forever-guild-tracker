import {WebError} from './auth.mjs';
import {roleLimits,savedRoles} from './events.mjs';

export async function waitingMembers(env,userId,eventId=null){
  const {results}=await env.DB.prepare(`SELECT id,event_id,character_id,role,option_role,roles_json,character_name,user_id=? own,
    CASE WHEN discord_id IS NULL THEN 'web' ELSE 'discord' END source,
    row_number() OVER(PARTITION BY event_id,CASE WHEN split_roles THEN option_role END ORDER BY id) position
    FROM event_waitlist_options WHERE (? IS NULL OR event_id=?) AND (split_roles OR priority=0) ORDER BY id,priority`).bind(userId,eventId,eventId).all();
  const queues=new Map(),entries=new Map();
  for(const r of results){
    if(!queues.has(r.event_id))queues.set(r.event_id,[]);
    if(!entries.has(r.id)){
      const entry={role:r.role,roles:savedRoles(r),character_name:r.character_name,character_id:r.character_id,
        own:Boolean(r.own),source:r.source,position:r.position,positions:{}};
      entries.set(r.id,entry);queues.get(r.event_id).push(entry);
    }
    entries.get(r.id).positions[r.option_role]=r.position;
  }
  return queues;
}

const changed=result=>Number(result.meta?.changes??result.changes??0)>0;
function prune(env,eventId){
  // Roster publication can remove several sign-ups at once. Only evaluate the
  // published generation after that transaction has finished.
  return env.DB.prepare(`DELETE FROM event_waitlist WHERE (? IS NULL OR event_id=?)
    AND (SELECT published FROM sync WHERE id=1) IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM event_waitlist_active a WHERE a.id=event_waitlist.id)`).bind(eventId,eventId);
}

export async function enqueue(env,event,userId,characterId,role,discordId=null){
  const roles=Array.isArray(role)?role:[role],limits=roleLimits(event),encoded=JSON.stringify(roles);
  if(!roles.length||roles.some(r=>limits&&!limits[r]))return false;
  const insert=env.DB.prepare(`INSERT OR IGNORE INTO event_waitlist(event_id,user_id,character_id,role,discord_id,roles_json)
    SELECT e.id,?,?,?,?,? FROM events e WHERE e.id=? AND e.status='open'
      AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
      AND NOT EXISTS(SELECT 1 FROM event_signups s WHERE s.event_id=e.id AND (s.user_id=? OR s.character_id=?))
      AND ((SELECT COUNT(*) FROM event_signups s WHERE s.event_id=e.id)>=e.capacity
        OR NOT EXISTS(SELECT 1 FROM json_each(?) j
          WHERE (e.role_limits_json IS NULL OR
            (SELECT COUNT(*) FROM event_signups s WHERE s.event_id=e.id AND s.role=j.value)<json_extract(e.role_limits_json,'$.'||j.value))
          AND NOT EXISTS(SELECT 1 FROM event_waitlist_options a WHERE a.event_id=e.id AND (a.split_roles=0 OR a.option_role=j.value))))`)
    .bind(userId,characterId,roles[0],discordId,encoded,event.id,userId,characterId,encoded);
  // Recheck ownership and current membership inside this transaction. Ignore
  // stale or repeated requests without losing the original queue position.
  const statements=[insert,prune(env,event.id)];
  if(!discordId)statements.push(
    env.DB.prepare(`UPDATE discord_event_reactions SET handled=1,result='role or event full' WHERE event_id=? AND user_id=?
      AND EXISTS(SELECT 1 FROM event_waitlist WHERE event_id=? AND user_id=? AND discord_id IS NULL)`).bind(event.id,userId,event.id,userId),
    env.DB.prepare(`INSERT OR IGNORE INTO discord_outbox(id,kind,reference_id,user_id,payload,created_at)
      SELECT 'event-post:'||q.event_id||':queue-added:'||q.id,'event_post',q.event_id,NULL,'{}',?
      FROM event_waitlist q JOIN discord_event_posts p ON p.event_id=q.event_id
      WHERE q.event_id=? AND q.user_id=? AND q.discord_id IS NULL`).bind(new Date().toISOString(),event.id,userId)
  );
  const [inserted,pruned]=await env.DB.batch(statements);
  if(!changed(inserted))return false;
  if(!changed(pruned))return true;
  return Boolean(await env.DB.prepare('SELECT 1 FROM event_waitlist WHERE event_id=? AND user_id=? AND character_id=? AND role=?').bind(event.id,userId,characterId,role).first());
}

export async function withdraw(env,eventId,userId){
  const [removed]=await env.DB.batch([
    env.DB.prepare('DELETE FROM event_waitlist WHERE event_id=? AND user_id=?').bind(eventId,userId),
    env.DB.prepare(`UPDATE discord_event_reactions SET handled=1,result='removed' WHERE event_id=? AND user_id=?
      AND NOT EXISTS(SELECT 1 FROM event_signups WHERE event_id=? AND user_id=?)`).bind(eventId,userId,eventId,userId)
  ]);
  if(!changed(removed))throw new WebError('Your place may already be confirmed. Refresh the event to check your sign-up.',409);
  return {message:'You left the waiting list.'};
}

const room=`(SELECT COUNT(*) FROM event_signups s WHERE s.event_id=q.event_id)<q.capacity
  AND (SELECT COUNT(*) FROM event_signups s WHERE s.event_id=q.event_id AND s.role=q.option_role)<q.option_cap`;

export async function advanceWaitlists(env,eventId=null){
  await prune(env,eventId).run();
  // One ordered batch per pass. Each insert sees the previous promotion and
  // rechecks membership, remaining capacity, and queue order under the write lock.
  const {results}=await env.DB.prepare(`SELECT DISTINCT q.id FROM event_waitlist_options q
    WHERE (? IS NULL OR q.event_id=?) AND ${room} ORDER BY q.id LIMIT 40`).bind(eventId,eventId).all();
  if(!results.length)return false;
  const now=new Date().toISOString();
  const promote=env.DB.prepare(`INSERT INTO event_signups(event_id,user_id,character_id,role,note,updated_at,source,roles_json)
    SELECT q.event_id,q.user_id,q.character_id,q.option_role,'Confirmed from the waiting list',?,
      CASE WHEN q.discord_id IS NULL THEN 'web' ELSE 'discord' END,q.roles_json
    FROM event_waitlist_options q WHERE q.id=? AND ${room}
    AND NOT EXISTS(SELECT 1 FROM event_waitlist_options earlier WHERE earlier.event_id=q.event_id AND earlier.id<q.id
      AND (q.split_roles=0 OR earlier.option_role=q.option_role))
    ORDER BY q.priority LIMIT 1`);
  const saved=await env.DB.batch(results.map(row=>promote.bind(now,row.id)));
  return saved.some(changed);
}
