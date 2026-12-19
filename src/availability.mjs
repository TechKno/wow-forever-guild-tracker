import {currentUser,requireMember,requireWrite,bodyJSON,ownCharacter,WebError,stamp} from './auth.mjs';
import {eventTemplateCatalogue,eventTemplateSettings} from './event-templates.mjs';

const open=`p.closed_at IS NULL AND p.expires_at>? AND NOT EXISTS(SELECT 1 FROM availability_results r WHERE r.poll_id=p.id)`;
const linked=(row,owner)=>`JOIN character_links l ON l.character_id=${row}.character_id AND l.user_id=${row}.${owner}
  JOIN users u ON u.id=l.user_id AND u.ownership_status='verified'
  JOIN verified_membership m ON m.character_id=l.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)`;
const applies=result=>Number(result.meta?.changes??result.changes)>0;
const conflict=()=>new WebError('That poll is closed, expired or already scheduled. Refresh the event board.',409);
const deadline=()=>new Date(Date.now()+60000).toISOString();
const validId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
async function pollById(env,id){
  if(!validId(id))throw new WebError('Choose a poll');
  const poll=await env.DB.prepare(`SELECT p.* FROM availability_polls p ${linked('p','owner_id')} WHERE p.id=? AND ${open}`).bind(id,deadline()).first();
  if(!poll)throw conflict();
  return poll;
}
async function board(env,user){
  const cutoff=deadline();
  const list=await env.DB.prepare(`SELECT p.*,json_extract(m.data,'$.name') host FROM availability_polls p ${linked('p','owner_id')}
    WHERE ${open} ORDER BY p.expires_at,p.id`).bind(cutoff).all();
  if(!list.results.length)return {polls:[]};
  const votes=await env.DB.prepare(`SELECT v.*,json_extract(m.data,'$.name') name FROM availability_votes v
    JOIN availability_polls p ON p.id=v.poll_id ${linked('v','user_id')} WHERE ${open} ORDER BY v.updated_at`).bind(cutoff).all();
  const grouped=new Map();
  for(const vote of votes.results){
    if(!grouped.has(vote.poll_id))grouped.set(vote.poll_id,[]);
    grouped.get(vote.poll_id).push({...vote,choices:JSON.parse(vote.choices_json)});
  }
  const templates=new Map(eventTemplateCatalogue().templates.map(t=>[t.id,t]));
  return {polls:list.results.map(p=>{
    const rows=grouped.get(p.id)||[],mine=rows.find(v=>v.user_id===user.id),own=p.owner_id===user.id;
    const slots=JSON.parse(p.slots_json).filter(t=>t>cutoff).map(time=>({time,names:rows.filter(v=>v.choices.includes(time)).map(v=>v.name)}));
    const template=templates.get(p.template_id);
    return {id:p.id,title:p.title,kind:p.kind,host:p.host,capacity:template?.capacity??(p.kind==='Raid'?40:5),duration:template?.duration_minutes??120,
      retired:Boolean(p.template_id&&!template),
      slots,own,can_close:own||Boolean(user.is_admin),responses:rows.length,unavailable:rows.filter(v=>!v.choices.length).map(v=>v.name),
      mine:mine?{character_id:mine.character_id,choices:mine.choices}:null};
  })};
}
function times(values){
  if(!Array.isArray(values)||values.length<2||values.length>8)throw new WebError('Suggest between 2 and 8 times');
  const slots=values.map(value=>{
    const t=typeof value==='string'&&/Z$/.test(value)?Date.parse(value):NaN;
    if(!Number.isFinite(t)||t<Date.now()+60000||t>Date.now()+365*86400000)throw new WebError('Choose future times within a year, at least one minute ahead');
    return new Date(Math.floor(t/60000)*60000).toISOString();
  }).sort();
  if(new Set(slots).size!==slots.length||slots[0]<=deadline())throw new WebError('Choose distinct times at least a minute ahead');
  return slots;
}
export async function availabilityRoute(request,env){
  const user=await currentUser(request,env);requireMember(user);
  if(request.method==='GET')return board(env,user);
  if(request.method!=='POST')throw new WebError('Method not allowed',405);
  requireWrite(request,user);
  const data=await bodyJSON(request);
  if(data.action==='create'){
    const character=ownCharacter(user,data.character_id),slots=times(data.slots);
    const title=typeof data.title==='string'?data.title.trim().replace(/[\u0000-\u001f]/g,''):'';
    if(title.length<3||title.length>100)throw new WebError('Use 3 to 100 characters for the poll title');
    const settings=eventTemplateSettings({template_id:data.template_id,kind:data.kind}),id=crypto.randomUUID();
    const saved=await env.DB.prepare(`INSERT INTO availability_polls(id,owner_id,character_id,title,kind,template_id,slots_json,created_at,expires_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM availability_polls p WHERE p.owner_id=? AND ${open})<5`)
      .bind(id,user.id,character.id,title,settings.kind,settings.template_id,JSON.stringify(slots),stamp(),slots.at(-1),user.id,deadline()).run();
    if(!applies(saved))throw new WebError('Close a poll before opening more than five at once.',429);
    return {message:'Poll opened for the guild.',id};
  }
  const poll=await pollById(env,data.poll_id);
  if(data.action==='close'){
    if(poll.owner_id!==user.id&&!user.is_admin)throw new WebError('Only the host or an admin can close a poll.',403);
    const result=await env.DB.prepare(`UPDATE availability_polls AS p SET closed_at=? WHERE p.id=? AND ${open}`).bind(stamp(),poll.id,deadline()).run();
    if(!applies(result))throw conflict();
    return {message:'Poll closed without creating an event.'};
  }
  if(data.action!=='vote')throw new WebError('Choose a valid action');
  const character=ownCharacter(user,data.character_id),slots=JSON.parse(poll.slots_json),choices=data.choices,cutoff=deadline();
  if(!Array.isArray(choices)||new Set(choices).size!==choices.length||choices.some(t=>!slots.includes(t)||t<=cutoff))
    throw new WebError('Choose available times from this poll');
  const saved=await env.DB.prepare(`INSERT INTO availability_votes(poll_id,user_id,character_id,choices_json,updated_at)
    SELECT p.id,?,?,?,? FROM availability_polls p WHERE p.id=? AND ${open}
    ON CONFLICT(poll_id,user_id) DO UPDATE SET character_id=excluded.character_id,choices_json=excluded.choices_json,updated_at=excluded.updated_at`)
    .bind(user.id,character.id,JSON.stringify(choices),stamp(),poll.id,cutoff).run();
  if(!applies(saved))throw conflict();
  return {message:'Availability saved. Choose a role once the event is scheduled.'};
}
export async function resolvePoll(env,user,body){
  const poll=await pollById(env,body.poll_id);
  if(poll.owner_id!==user.id)throw new WebError('Only the poll host can schedule this event.',403);
  if(!JSON.parse(poll.slots_json).includes(body.starts_at)||body.starts_at<=deadline())throw new WebError('Choose a future time from this poll.');
  return {poll_id:poll.id,owner_id:user.id,character_id:poll.character_id,kind:poll.kind,title:poll.title,template_id:poll.template_id,starts_at:body.starts_at};
}
// Included in the event + Discord outbox transaction. A concurrent close or
// second confirmation violates the non-null unique claim and rolls it all back.
export function pollEventStatement(env,plan,eventId){
  return env.DB.prepare(`INSERT INTO availability_results(poll_id,event_id,starts_at)
    SELECT (SELECT p.id FROM availability_polls p WHERE p.id=? AND p.owner_id=? AND ${open}),?,?
    WHERE EXISTS(SELECT 1 FROM events WHERE id=?)`).bind(plan.poll_id,plan.owner_id,deadline(),eventId,plan.starts_at,eventId);
}
