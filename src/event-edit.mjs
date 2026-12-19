import {WebError,stamp} from './auth.mjs';
import {roleLimits,eventInactive,eventRoles} from './events.mjs';
import {eventTemplateGuidance,eventTemplateSettings,validateEventRoleLimits} from './event-templates.mjs';

export async function editsAllEvents(env,user){
  return Boolean(user.verified&&(user.is_admin||await env.DB.prepare('SELECT 1 FROM event_editors WHERE user_id=?').bind(user.id).first()));
}

const editable=new Set(['action','edit_version','title','description','location','starts_at','duration_minutes','capacity','role_limits','minimum_level','recommended_level']);
function field(value,low,high){
  if(typeof value!=='string')throw new WebError('Check the event text.');
  const result=value.trim().replaceAll('\u0000','');
  if(result.length<low||result.length>high)throw new WebError(`Use between ${low} and ${high} characters.`);
  return result;
}
function integer(value,low,high){
  if(!Number.isSafeInteger(value)||value<low||value>high)throw new WebError(`Choose a whole number between ${low} and ${high}.`);
  return value;
}
const conflict=()=>new WebError('This event changed. Reopen it to review the latest details.',409);

async function requireEventEditor(env,user,event,body){
  if(!user.verified||event.owner_id!==user.id&&!await editsAllEvents(env,user))
    throw new WebError('Only the organiser or an authorised event editor can edit this event.',403);
  if(eventInactive(event))throw new WebError('Ended and cancelled events cannot be edited.',409);
  if(body.edit_version!==event.edit_version)throw conflict();
}

export async function editEvent(env,user,event,body){
  await requireEventEditor(env,user,event,body);
  if(Object.keys(body).some(key=>!editable.has(key)))throw new WebError('The host, event type and signup records cannot be changed here.');
  const get=key=>Object.hasOwn(body,key)?body[key]:event[key];
  const title=field(get('title'),3,100),description=field(get('description'),0,1000),location=field(get('location'),0,100);
  const capacity=integer(get('capacity'),1,40),duration=integer(get('duration_minutes'),15,720);
  const value=get('starts_at'),start=typeof value==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(value)?Date.parse(value):NaN;
  const moved=start!==Date.parse(event.starts_at),now=Date.now();
  if(!Number.isFinite(start))throw new WebError('Choose a valid date and time.');
  if(moved&&Date.parse(event.starts_at)<=now)throw new WebError('The start time is fixed once the event begins.',409);
  if(moved&&(start<now+60000||start>now+365*86400000))throw new WebError('Choose a start at least a minute ahead and within the next year.');
  if(start+duration*60000<=now)throw new WebError('Choose a duration that ends in the future.');
  const starts=new Date(start).toISOString();
  const raw=Object.hasOwn(body,'role_limits')?body.role_limits:roleLimits(event);
  const limits=raw===null?null:validateEventRoleLimits(raw,capacity,event.kind);
  const encoded=limits?JSON.stringify(limits):null;
  const guide=eventTemplateGuidance(event);
  const minimum_level=Object.hasOwn(body,'minimum_level')?body.minimum_level:guide?.minimum_level??null;
  const recommended_level=Object.hasOwn(body,'recommended_level')?body.recommended_level:guide?.recommended_level??null;
  let snapshot=event.template_json;
  const planChanged=capacity!==event.capacity||encoded!==event.role_limits_json||minimum_level!==(guide?.minimum_level??null)||
    JSON.stringify(recommended_level)!==JSON.stringify(guide?.recommended_level??null);
  if(planChanged){
    const settings=eventTemplateSettings({title,location,kind:event.kind,template_id:event.template_id,capacity,minimum_level,recommended_level,
      ...(limits?{role_limits:limits}:{})});
    snapshot=settings.template_guidance?JSON.stringify({...settings.template_guidance,role_limits:limits}):null;
  }
  if(!moved&&!planChanged&&title===event.title&&location===event.location&&description===event.description&&duration===event.duration_minutes)
    return {message:'The event already has these details.',edit_version:event.edit_version};

  // Check live capacity and each protected choice inside the versioned write.
  // Concurrent signups cannot be lost between a preview and the save.
  const result=await env.DB.prepare(`UPDATE events SET title=?,description=?,location=?,starts_at=?,duration_minutes=?,
      capacity=?,role_limits_json=?,template_json=?,edit_version=edit_version+1,edited_at=?
    WHERE id=? AND edit_version=? AND status='open'
      AND (owner_id=? OR ?=1 OR EXISTS(SELECT 1 FROM event_editors WHERE user_id=?))
      AND datetime(starts_at,'+'||duration_minutes||' minutes')>datetime('now')
      AND (?=0 OR datetime(starts_at)>datetime('now'))
      AND (SELECT COUNT(*) FROM event_signups s WHERE s.event_id=events.id)<=?
      AND (? IS NULL OR (
        NOT EXISTS(SELECT 1 FROM event_signups s WHERE s.event_id=events.id GROUP BY s.role
          HAVING COUNT(*)>COALESCE(json_extract(?,'$.'||s.role),0))
        AND NOT EXISTS(SELECT 1 FROM event_waitlist_options q WHERE q.event_id=events.id
          AND COALESCE(json_extract(?,'$.'||q.option_role),0)=0)
      ))`).bind(title,description,location,starts,duration,capacity,encoded,snapshot,stamp(),event.id,event.edit_version,
        user.id,user.is_admin?1:0,user.id,moved?1:0,capacity,encoded,encoded,encoded).run();
  if(!Number(result.meta?.changes??result.changes)){
    const current=await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(event.id).first();
    if(!current||current.edit_version!==event.edit_version||eventInactive(current))throw conflict();
    throw new WebError('Keep enough places for everyone confirmed and at least one place for each role on the waiting list.',409);
  }
  return {message:'Event updated. Linked Discord details will refresh on the next sync.',edit_version:event.edit_version+1};
}

function checkParticipant(entry,roles){
  if(!Number.isSafeInteger(entry?.character_id)||entry.character_id<=0||
    !roles.includes(entry.role)||typeof entry.updated_at!=='string'||entry.updated_at.length>64||!entry.updated_at)
    throw new WebError('Select a confirmed player and refresh their current role.');
}

export async function assignEventRole(env,user,event,body){
  await requireEventEditor(env,user,event,body);
  const {player,role,swap=null}=body;
  const roles=eventRoles(event.kind),limits=roleLimits(event);
  checkParticipant(player,roles);
  if(!roles.includes(role)||role===player.role||(limits&&!limits[role]))throw new WebError('Choose another enabled role for this event.');
  if(swap!==null){
    checkParticipant(swap,roles);
    if(swap.role!==role||swap.character_id===player.character_id)throw new WebError('Choose a different player in the destination role.');
  }

  // Materialise the matching rows before changing either side. Both participants,
  // the latest role limits and editor permission are checked in the same write.
  const changed=await env.DB.prepare(`WITH targets AS MATERIALIZED (
    SELECT s.rowid AS rid FROM events e
    JOIN event_signups a ON a.event_id=e.id AND a.character_id=? AND a.role=? AND a.updated_at=?
    LEFT JOIN event_signups b ON b.event_id=e.id AND b.character_id=? AND b.role=? AND b.updated_at=?
    JOIN event_signups s ON s.event_id=e.id AND s.character_id IN (a.character_id,b.character_id)
    WHERE e.id=? AND e.edit_version=? AND e.status='open'
      AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
      AND (e.owner_id=? OR ?=1 OR EXISTS(SELECT 1 FROM event_editors WHERE user_id=?))
      AND EXISTS(SELECT 1 FROM verified_membership m WHERE m.character_id=a.character_id AND m.generation=(SELECT published FROM sync WHERE id=1))
      AND CASE WHEN ?=1 THEN b.character_id IS NOT NULL
        AND EXISTS(SELECT 1 FROM verified_membership m WHERE m.character_id=b.character_id AND m.generation=(SELECT published FROM sync WHERE id=1))
      ELSE e.role_limits_json IS NULL OR (
        (SELECT COUNT(*) FROM event_signups c WHERE c.event_id=e.id AND c.role=?)<COALESCE(json_extract(e.role_limits_json,'$.'||?),0)
        AND NOT EXISTS(SELECT 1 FROM event_waitlist_options w WHERE w.event_id=e.id AND w.option_role=?)
      ) END
  )
  UPDATE event_signups SET role=CASE WHEN character_id=? THEN ? ELSE ? END,
    roles_json=COALESCE(roles_json,json_array(role)),assigned_by_editor=1,updated_at=?
  WHERE rowid IN (SELECT rid FROM targets)`)
    .bind(player.character_id,player.role,player.updated_at,swap?.character_id??null,role,swap?.updated_at??null,
      event.id,event.edit_version,user.id,user.is_admin?1:0,user.id,swap?1:0,role,role,role,
      player.character_id,role,player.role,stamp()).run();
  if(!Number(changed.meta?.changes??changed.changes))
    throw new WebError('The line-up changed or that place is taken. Close this window and refresh the event before trying again.',409);
  return {message:swap?'Roles swapped for this event.':'Role changed for this event.'};
}
