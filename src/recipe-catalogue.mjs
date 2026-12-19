import {api,APIError,label,state} from './logic.mjs';

const catalogueKey='recipe_catalogue',jobKey='recipe_catalogue_refresh',leaseKey='recipe_catalogue_lease';
const epoch=()=>Math.floor(Date.now()/1000);

function references(entries) {
  if(!Array.isArray(entries)||entries.some(entry=>!Number.isSafeInteger(entry.id)||entry.id<1||!label(entry).trim()))throw new APIError('Recipe catalogue response was incomplete');
  return entries.map(entry=>({id:entry.id,name:label(entry)}));
}

export async function recipeCatalogue(env) {
  const saved=await state(env,catalogueKey);
  const rows=await env.DB.prepare('SELECT outputs FROM recipe_cache_parts').all();
  const outputs=new Map();
  for(const row of rows.results)for(const [id,output] of Object.entries(JSON.parse(row.outputs)))if(output)outputs.set(Number(id),output);
  return {recipes:(saved?.recipes||[]).map(recipe=>outputs.has(recipe.id)?{...recipe,output:outputs.get(recipe.id)}:recipe),observed_at:saved?.observed_at||null};
}

export async function refreshRecipeCatalogue(env) {
  // Avoid joining every cached item and acquiring a write lease on each idle tick.
  const snapshot=await env.DB.prepare("SELECT json_extract(value,'$.observed_at') observed_at,json_array_length(value,'$.recipes') total FROM state WHERE key=?").bind(catalogueKey).first();
  if(snapshot?.total&&Date.now()-Date.parse(snapshot.observed_at)<86400000)return {complete:true,total:snapshot.total};
  const owner=crypto.randomUUID(),until=epoch()+120;
  const lease=await env.DB.prepare(`INSERT INTO state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE CAST(json_extract(state.value,'$.until') AS INTEGER)<? RETURNING value`)
    .bind(leaseKey,JSON.stringify({owner,until}),epoch()).first();
  if(!lease)return {busy:true};
  let job;
  const save=(key,value)=>env.DB.prepare('INSERT OR REPLACE INTO state(key,value) VALUES(?,?)').bind(key,JSON.stringify(value)).run();
  try {
    // Recheck after taking the lease in case another invocation just published.
    const saved=await state(env,catalogueKey);
    if(saved?.recipes?.length&&Date.now()-Date.parse(saved.observed_at)<86400000)return {complete:true,total:saved.recipes.length};
    const paused=await state(env,'blizzard_cooldown');
    if(paused>epoch())return {paused_until:paused};
    job=await state(env,jobKey);
    if(job?.retry_at>epoch())return {retry_at:job.retry_at};
    if(!job) {
      const index=await api(env,'/data/wow/profession/index','static');
      const professions=references(index.professions).filter(p=>!(/\[DNT\]|^Test Profession/i.test(p.name)));
      if(!professions.length)throw new APIError('Blizzard returned no profession catalogue');
      job={tasks:professions.map(profession=>({profession})),recipes:[],started_at:new Date().toISOString()};
    } else if(job.tasks.length) {
      const task=job.tasks[0],profession=task.profession;
      if(task.tier) {
        const tier=await api(env,`/data/wow/profession/${profession.id}/skill-tier/${task.tier.id}`,'static');
        if(tier.id!==task.tier.id||!Array.isArray(tier.categories))throw new APIError('Recipe skill tier identity or format did not match');
        const recipes=tier.categories.flatMap(category=>references(category.recipes))
          .map(recipe=>({...recipe,profession:profession.name,profession_id:profession.id}));
        job.recipes.push(...recipes);
      } else {
        const detail=await api(env,`/data/wow/profession/${profession.id}`,'static');
        if(detail.id!==profession.id)throw new APIError('Profession catalogue identity did not match');
        const tiers=references(detail.skill_tiers);
        if(!tiers.length)throw new APIError('Blizzard returned no profession skill tiers');
        job.tasks.push(...tiers.map(tier=>({profession,tier})));
      }
      job.tasks.shift();
    }
    if(job.recipes.length>20000||job.tasks.length>200)throw new APIError('Recipe catalogue exceeded the expected size');
    if(!job.tasks.length) {
      if(!job.recipes.length)throw new APIError('Blizzard returned no recipes');
      const recipes=[...new Map(job.recipes.map(recipe=>[recipe.id,recipe])).values()];
      await env.DB.batch([
        env.DB.prepare('INSERT OR REPLACE INTO state(key,value) VALUES(?,?)').bind(catalogueKey,JSON.stringify({recipes,observed_at:new Date().toISOString()})),
        env.DB.prepare('DELETE FROM state WHERE key=?').bind(jobKey)
      ]);
      return {complete:true,total:recipes.length};
    }
    delete job.retry_at;
    await save(jobKey,job);
    return {remaining:job.tasks.length,total:job.recipes.length};
  } catch(error) {
    if(job)await save(jobKey,{...job,retry_at:epoch()+Math.max(300,error.retryAfter||0)});
    return {unavailable:true};
  } finally {
    await env.DB.prepare(`DELETE FROM state WHERE key=? AND json_extract(value,'$.owner')=?`).bind(leaseKey,owner).run();
  }
}
