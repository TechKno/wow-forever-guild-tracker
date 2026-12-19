import {WebError} from './auth.mjs';
import {roleLimits} from './events.mjs';

export async function waitingMembers(env,userId){
  const {results}=await env.DB.prepare(`SELECT event_id,role,character_name,user_id=? own,
    CASE WHEN discord_id IS NULL THEN 'web' ELSE 'discord' END source,
    row_number() OVER(PARTITION BY event_id,CASE WHEN split_roles THEN role END ORDER BY id) position
    FROM event_waitlist_active ORDER BY id`).bind(userId).all();
  const queues=new Map();
  for(const {event_id,own,...entry} of results){
    if(!queues.has(event_id))queues.set(event_id,[]);
    queues.get(event_id).push({...entry,own:Boolean(own)});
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
  const limits=roleLimits(event),cap=limits?(limits[role]??0):event.capacity;
  if(cap<1)return false;
  const insert=env.DB.prepare(`INSERT OR IGNORE INTO event_waitlist(event_id,user_id,character_id,role,discord_id)
    SELECT ?,?,?,?,? FROM events e WHERE e.id=? AND e.status='open'
      AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
      AND NOT EXISTS(SELECT 1 FROM event_signups s WHERE s.event_id=e.id AND (s.user_id=? OR s.character_id=?))
      AND ((SELECT COUNT(*) FROM event_signups s WHERE s.event_id=e.id)>=e.capacity
        OR (SELECT COUNT(*) FROM event_signups s WHERE s.event_id=e.id AND s.role=?)>=?
        OR EXISTS(SELECT 1 FROM event_waitlist_active a WHERE a.event_id=e.id AND (a.split_roles=0 OR a.role=?)))`)
    .bind(event.id,userId,characterId,role,discordId,event.id,userId,characterId,role,cap,role);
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

export async function advanceWaitlists(env,eventId=null){
  // One INSERT takes a stable snapshot and fills every vacancy, even when
  // multiple Worker invocations overlap. Shared-capacity events use global FIFO.
  const promote=env.DB.prepare(`WITH ranked AS (
    SELECT q.*,row_number() OVER(PARTITION BY event_id,role ORDER BY id) role_position
    FROM event_waitlist_active q WHERE (? IS NULL OR event_id=?)
  ), fitting AS (
    SELECT r.*,row_number() OVER(PARTITION BY event_id ORDER BY id) overall_position
    FROM ranked r WHERE role_position<=role_cap-(SELECT count(*) FROM event_signups s WHERE s.event_id=r.event_id AND s.role=r.role)
  )
  INSERT INTO event_signups(event_id,user_id,character_id,role,note,updated_at,source)
    SELECT event_id,user_id,character_id,role,'Confirmed from the waiting list',?,
      CASE WHEN discord_id IS NULL THEN 'web' ELSE 'discord' END
    FROM fitting f WHERE overall_position<=capacity-(SELECT count(*) FROM event_signups s WHERE s.event_id=f.event_id)
    ORDER BY id`).bind(eventId,eventId,new Date().toISOString());
  const [,result]=await env.DB.batch([prune(env,eventId),promote]);
  return changed(result);
}
