import {WebError} from './auth.mjs';

const day=86400000,iso=t=>new Date(t).toISOString();
export function issueDates(week,now=Date.now()){
  const date=new Date(now),offset=Number(week||0);
  if(!/^(0|[1-9]|1[012])$/.test(String(week??0)))throw new WebError('Choose an edition from the last 13 weeks');
  const start=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-((date.getUTCDay()+6)%7+offset*7)*day;
  return {week:offset,start:iso(start),end:iso(start+7*day),as_of:iso(Math.min(now,start+7*day))};
}
// Group the Chronicle's observations into one thread for each character and
// profession. Keep the endpoints of a change and never infer a missing level.
export function storyGroups(activity){
  const groups={joined:new Map(),level:new Map(),skill:new Map(),recipe:new Map()};
  for(const row of activity){
    const {character_id:id,kind,title,detail,observed_at}=row;
    if(kind==='joined'){
      const m=/^(.+?) (?:appeared in the guild roster|was verified in the guild)$/.exec(title);
      if(m&&!groups.joined.has(id))groups.joined.set(id,{name:m[1],observed_at});
      continue;
    }
    if(kind==='level'){
      const m=/^(.+) reached level (\d+)$/.exec(title),prev=/^Previously observed at level (\d+)/.exec(detail);
      if(!m)continue;
      const previous=groups.level.get(id),to=Number(m[2]);
      const from=prev&&Number(prev[1])<to?Number(prev[1]):null;
      if(!previous)groups.level.set(id,{name:m[1],from,to,observed_at});
      else if(from!==null&&from<previous.to)previous.from=Math.min(previous.from??from,from);
      continue;
    }
    if(kind==='skill'){
      const m=/^(.+) improved (.+)$/.exec(title),pair=/^(\d+) → (\d+)/.exec(detail);
      if(!m||!pair||Number(pair[2])<=Number(pair[1]))continue;
      const key=id+'/'+m[2],previous=groups.skill.get(key);
      if(!previous)groups.skill.set(key,{name:m[1],profession:m[2],from:Number(pair[1]),to:Number(pair[2]),observed_at});
      else if(Number(pair[2])<=previous.to)previous.from=Math.min(previous.from,Number(pair[1]));
      continue;
    }
    if(kind==='recipe'){
      const m=/^(\d+) new (.+?) recipes? observed for (.+)$/.exec(title);
      if(!m)continue;
      const key=id+'/'+m[2],record=groups.recipe.get(key)||{name:m[3],profession:m[2],items:[],observed_at};
      // The Chronicle lists up to eight example names. Never claim that this is the complete list.
      const items=Number(m[1])===1?[detail]:detail.split(', ');
      for(const item of items)if(item&&!record.items.includes(item)&&record.items.length<6)record.items.push(item);
      groups.recipe.set(key,record);
    }
  }
  const sections={};
  for(const [kind,group] of Object.entries(groups)){
    const stories=Array.from(group.values());
    if(kind==='level'||kind==='skill')stories.sort((a,b)=>(b.to-(b.from??b.to))-(a.to-(a.from??a.to))||b.to-a.to);
    const sample=activity.find(r=>r.kind===kind);
    sections[kind]={total:sample?.total||0,characters:new Set(stories.map(s=>s.name)).size,stories:stories.slice(0,kind==='joined'?100:24)};
  }
  return sections;
}

// Build issues from the full dated records, independently of the Chronicle's
// 100-entry feed. The archive never treats a calendar entry as a completed run.
export async function weeklyEdition(env,week,now=Date.now()){
  const dates=issueDates(week,now),{start,end}=dates,until=dates.week?end:iso(now+1);
  const query=async(sql,...params)=>(await env.DB.prepare(sql).bind(...params).all()).results;
  const [activity,crafts,diary]=await Promise.all([
    query(`WITH stories AS (
      SELECT character_id,kind,title,detail,observed_at,
        COUNT(*) OVER(PARTITION BY kind) total,
        ROW_NUMBER() OVER(PARTITION BY kind ORDER BY observed_at DESC,id DESC) pos
      FROM activity WHERE observed_at>=? AND observed_at<? AND kind IN ('joined','level','recipe','skill'))
      SELECT character_id,kind,title,detail,observed_at,total FROM stories WHERE pos<=1200 ORDER BY observed_at DESC,pos`,start,until),
    query(`SELECT item_name,COUNT(*) orders,SUM(quantity) quantity,SUM(COUNT(*)) OVER() total
      FROM requests WHERE kind='craft' AND status='complete' AND updated_at>=? AND updated_at<?
      GROUP BY item_name ORDER BY orders DESC,quantity DESC,item_name LIMIT 5`,start,until),
    query(`SELECT title,kind,starts_at FROM events WHERE status='open' AND starts_at>=? AND starts_at<?
      ORDER BY starts_at LIMIT 8`,dates.week?start:iso(now),dates.week?end:iso(now+7*day))
  ]);
  const sections=storyGroups(activity);
  return {...dates,sections,crafts:{total:crafts[0]?.total||0,items:crafts.map(({item_name,orders,quantity})=>({item_name,orders,quantity}))},diary};
}
