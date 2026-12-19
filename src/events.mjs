export function roleLimits(event){try{return JSON.parse(event.role_limits_json||'null');}catch{return null;}}
export function eventInactive(event,now=Date.now()){
  const end=Date.parse(event?.starts_at)+(Number(event?.duration_minutes)||120)*60000;
  return !event||event.status!=='open'||!Number.isFinite(end)||end<=now;
}
export function eventTargetStatement(env,id,config,channel=config.events_channel_id||''){
  return env.DB.prepare('INSERT OR IGNORE INTO state(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM events WHERE id=?)').bind('discord_event_target:'+id,JSON.stringify({guild_id:config.guild_id,application_id:config.client_id,channel_id:channel}),id);
}
export function eventCleanupStatement(env,id){
  return env.DB.prepare(`INSERT INTO discord_outbox(id,kind,reference_id,user_id,payload,created_at) VALUES(?,'event_cleanup',?,NULL,'{}',?)
    ON CONFLICT(id) DO UPDATE SET status='pending',next_at=0,last_error=NULL WHERE discord_outbox.status IN ('sent','skipped','failed')`)
    .bind('event-cleanup:'+id,id,new Date().toISOString());
}
export function eventRoles(kind){
  if(['Dungeon','Raid'].includes(kind))return ['Tank','Healer','Damage'];
  if(kind==='Roleplay')return ['Roleplay','Social'];
  return ['Tank','Healer','Damage','Roleplay','Social'];
}
export function savedRoles(row){
  const list=row.roles_json?JSON.parse(row.roles_json):null;
  return Array.isArray(list)&&list.length?list:[row.role];
}
export function signupStatement(env,event,userId,characterId,role,note='',source='web'){
  const roles=JSON.stringify(Array.isArray(role)?role:[role]);
  // Evaluate capacity, queue priority and all alternatives in the same write.
  return env.DB.prepare(`INSERT INTO event_signups(event_id,user_id,character_id,role,note,updated_at,source,roles_json)
    SELECT e.id,?,?,j.value,?,?,?,? FROM events e JOIN json_each(?) j WHERE e.id=? AND e.status='open'
    AND datetime(e.starts_at,'+'||e.duration_minutes||' minutes')>datetime('now')
    AND (EXISTS(SELECT 1 FROM character_links l JOIN verified_membership m ON m.character_id=l.character_id AND m.generation=(SELECT published FROM sync WHERE id=1) WHERE l.user_id=? AND l.character_id=?) OR (?='discord' AND EXISTS(SELECT 1 FROM admin_discord_mappings a JOIN verified_membership m ON m.character_id=a.character_id AND m.generation=(SELECT published FROM sync WHERE id=1) WHERE a.participant_user_id=? AND a.character_id=? AND NOT EXISTS(SELECT 1 FROM character_links l WHERE l.character_id=a.character_id AND l.user_id<>a.participant_user_id) AND NOT EXISTS(SELECT 1 FROM discord_links d WHERE (d.discord_id=a.discord_id AND d.user_id<>a.participant_user_id) OR (d.user_id=a.participant_user_id AND d.discord_id<>a.discord_id)))))
    AND NOT EXISTS(SELECT 1 FROM event_signups WHERE event_id=e.id AND character_id=? AND user_id<>?)
    AND (SELECT COUNT(*) FROM event_signups WHERE event_id=e.id AND user_id<>?)<e.capacity
    AND (SELECT COUNT(*) FROM event_signups WHERE event_id=e.id AND role=j.value AND user_id<>?)<
        CASE WHEN e.role_limits_json IS NULL THEN e.capacity ELSE COALESCE(json_extract(e.role_limits_json,'$.'||j.value),0) END
    AND (NOT EXISTS(SELECT 1 FROM event_waitlist_options q WHERE q.event_id=e.id AND (q.split_roles=0 OR q.option_role=j.value))
      OR EXISTS(SELECT 1 FROM event_signups s WHERE s.event_id=e.id AND s.user_id=? AND (e.role_limits_json IS NULL OR s.role=j.value)))
    ORDER BY j.key LIMIT 1
    ON CONFLICT(event_id,user_id) DO UPDATE SET character_id=excluded.character_id,role=excluded.role,note=excluded.note,
      updated_at=excluded.updated_at,source=excluded.source,roles_json=excluded.roles_json,assigned_by_editor=0`)
    .bind(userId,characterId,note,new Date().toISOString(),source,roles,roles,event.id,
      userId,characterId,source,userId,characterId,characterId,userId,userId,userId,userId);
}
