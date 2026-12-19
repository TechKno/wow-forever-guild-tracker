import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {refreshRecipeCatalogue,recipeCatalogue} from '../src/recipe-catalogue.mjs';
import {knownRecipes,loadRecipe,recipeBindings} from '../src/materials.mjs';
import {normalizeItemBinding,itemBinding} from '../src/item-binding.mjs';
import {recipeCrafters} from '../src/crafters.mjs';

const tunic={id:55161,name:"Defender's Leather Tunic"};
function database(){
  const raw=new DatabaseSync(':memory:');
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())raw.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
  class Statement{
    constructor(sql,params=[]){this.sql=sql;this.params=params;}
    bind(...params){return new Statement(this.sql,params);}
    async first(){return raw.prepare(this.sql).get(...this.params)||null;}
    async all(){return {results:raw.prepare(this.sql).all(...this.params)};}
    async run(){return raw.prepare(this.sql).run(...this.params);}
  }
  return {raw,prepare:sql=>new Statement(sql),async batch(statements){
    raw.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());raw.exec('COMMIT');return results;}catch(error){raw.exec('ROLLBACK');throw error;}
  }};
}

test('the Blizzard catalogue supplies an unlearned recipe without inventing a guild crafter',async()=>{
  const env={DB:database(),BLIZZARD_CLIENT_ID:'catalogue-fixture',BLIZZARD_CLIENT_SECRET:'fixture'},original=globalThis.fetch;
  const previous={recipes:[{id:1,name:'Older Recipe'}],observed_at:'2026-01-01T00:00:00Z'};
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue',JSON.stringify(previous)).run();
  const calls=[];
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;calls.push(path);
    if(path==='/token')return Response.json({access_token:'fixture-token'});
    if(path==='/data/wow/profession/index')return Response.json({professions:[{id:165,name:'Leatherworking'},{id:999,name:'Test Profession [DNT]'}]});
    if(path==='/data/wow/profession/165')return Response.json({id:165,skill_tiers:[{id:1,name:'Leatherworking'}]});
    if(path==='/data/wow/profession/165/skill-tier/1')return Response.json({id:1,categories:[{name:'Chest',recipes:[tunic]}]});
    if(path==='/data/wow/recipe/'+tunic.id)return Response.json({...tunic,crafted_item:{id:252793,name:tunic.name},crafted_quantity:{value:1},reagents:[{reagent:{id:2319,name:'Medium Leather'},quantity:10}]});
    throw Error('Unexpected API request '+path);
  };
  try{
    assert.equal((await refreshRecipeCatalogue(env)).remaining,1);
    assert.deepEqual(await recipeCatalogue(env),previous,'A partial import must retain the published catalogue');
    assert.equal((await refreshRecipeCatalogue(env)).remaining,1);
    assert.equal((await refreshRecipeCatalogue(env)).complete,true);
    const catalogue=await recipeCatalogue(env);
    assert.deepEqual(catalogue.recipes,[{...tunic,profession:'Leatherworking',profession_id:165}]);
    assert.equal((await knownRecipes(env)).get(tunic.id),tunic.name);
    assert.equal((await knownRecipes(env,false)).has(tunic.id),false,'Background material prefetch remains restricted to guild observations');
    assert.deepEqual(await recipeCrafters(env,tunic.id),[]);
    assert.equal((await loadRecipe(env,tunic.id)).verified,true,'Catalogue recipes can load verified materials on demand');
    const count=calls.length;
    assert.equal((await refreshRecipeCatalogue(env)).complete,true);
    assert.equal(calls.length,count,'A fresh catalogue must use the daily cache');
    await assert.rejects(loadRecipe(env,99999),/not in the Blizzard catalogue/);
  }finally{globalThis.fetch=original;}
});

test('invalid recipe data and concurrent jobs retain the published catalogue',async()=>{
  const env={DB:database(),BLIZZARD_CLIENT_ID:'broken-catalogue-fixture',BLIZZARD_CLIENT_SECRET:'fixture'},original=globalThis.fetch;
  const previous={recipes:[tunic],observed_at:'2026-01-01T00:00:00Z'};
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue',JSON.stringify(previous)).run();
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue_refresh',JSON.stringify({tasks:[{profession:{id:165,name:'Leatherworking'},tier:{id:1,name:'Leatherworking'}}],recipes:[]})).run();
  globalThis.fetch=async url=>new URL(url).pathname==='/token'?Response.json({access_token:'fixture-token'}):Response.json({id:1,categories:[{name:'Broken category'}]});
  try{
    assert.equal((await refreshRecipeCatalogue(env)).unavailable,true);
    assert.deepEqual(await recipeCatalogue(env),previous);
    assert((await refreshRecipeCatalogue(env)).retry_at);
    await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue_lease',JSON.stringify({owner:'another-worker',until:Math.floor(Date.now()/1000)+60})).run();
    assert.equal((await refreshRecipeCatalogue(env)).busy,true);
    assert.deepEqual(await recipeCatalogue(env),previous);
  }finally{globalThis.fetch=original;}
});

test('a completed staged catalogue can publish after an interrupted final database write',async()=>{
  const env={DB:database()},old={recipes:[{id:1,name:'Previous Recipe'}],observed_at:'2026-01-01T00:00:00Z'};
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue',JSON.stringify(old)).run();
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue_refresh',JSON.stringify({tasks:[],recipes:[tunic]})).run();
  const batch=env.DB.batch;
  env.DB.batch=async()=>{throw Error('Interrupted database write');};
  assert.equal((await refreshRecipeCatalogue(env)).unavailable,true);
  assert.deepEqual(await recipeCatalogue(env),old);
  env.DB.batch=batch;
  await env.DB.prepare("UPDATE state SET value=json_remove(value,'$.retry_at') WHERE key='recipe_catalogue_refresh'").run();
  assert.equal((await refreshRecipeCatalogue(env)).complete,true);
  assert.deepEqual((await recipeCatalogue(env)).recipes,[tunic]);
});

test('old cached recipes acquire the crafted item binding and reuse it without another provider call',async()=>{
  const env={DB:database(),BLIZZARD_CLIENT_ID:'binding-fixture',BLIZZARD_CLIENT_SECRET:'fixture'},original=globalThis.fetch;
  const output={id:252793,name:tunic.name,value:1},recipe={...tunic,output,reagents:[],verified:true};
  await env.DB.prepare('INSERT INTO state VALUES(?,?)').bind('recipe_catalogue',JSON.stringify({recipes:[tunic]})).run();
  await env.DB.prepare('INSERT INTO recipe_details VALUES(?,?,?)').bind(tunic.id,JSON.stringify(recipe),Math.floor(Date.now()/1000)+1000).run();
  const calls=[];
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;calls.push(path);
    if(path==='/token')return Response.json({access_token:'fixture-token'});
    assert.equal(path,'/data/wow/item/'+output.id);
    return Response.json({id:output.id,preview_item:{item:{id:output.id},binding:{type:'ON_ACQUIRE',name:'Binds when picked up'}}});
  };
  try{
    assert.equal((await recipeBindings(env,String(tunic.id))).bindings[0].output.binding.type,'ON_ACQUIRE');
    assert.equal((await recipeCatalogue(env)).recipes[0].output.binding.type,'ON_ACQUIRE');
    assert.equal((await loadRecipe(env,tunic.id)).output.binding.status,'verified');
    assert.equal(calls.filter(path=>path.startsWith('/data/wow/item/')).length,1);
    await assert.rejects(recipeBindings(env,'1,2,3,4,5'),/four catalogue/);
    await assert.rejects(recipeBindings(env,'99999'),/from the catalogue/);
    await env.DB.prepare("UPDATE api_cache SET expires=0 WHERE key LIKE 'item-binding:%'").run();
    globalThis.fetch=async()=>Response.json({error:'unavailable'},{status:503});
    const stale=await itemBinding(env,output.id);
    assert.equal(stale.type,'ON_ACQUIRE');assert.equal(stale.status,'stale');
  }finally{globalThis.fetch=original;}
});

test('missing binding and mismatched item previews never establish bind-on-pickup',()=>{
  assert.equal(normalizeItemBinding({id:1,preview_item:{binding:{type:'ON_EQUIP'}}},1).type,'ON_EQUIP');
  assert.equal(normalizeItemBinding({id:1},1).status,'unreported');
  assert.throws(()=>normalizeItemBinding({id:1,preview_item:{item:{id:2},binding:{type:'ON_ACQUIRE'}}},1));
});

test('the recipe page and craft picker merge catalogue entries and match curly apostrophes',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',hidden:false,textContent:'',classList:{toggle(){},remove(){}},addEventListener(){},setAttribute(){}});
    return elements.get(id);
  };
  const fixture=vm.createContext({document:{getElementById:element,querySelector:()=>element('dialog-close'),querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},location:{hash:''},history:{replaceState(){}},fixture:tunic});
  vm.runInContext(app.slice(0,app.lastIndexOf('load();setInterval(')),fixture);
  vm.runInContext(`catalogueRecipes=[{...fixture,profession:'Leatherworking',output:{binding:{type:'ON_ACQUIRE'}}}];members=[];deriveRecipes();document.getElementById('recipe-search').value="Defender’s Leather Tunic";renderRecipes();`,fixture);
  assert.match(element('recipe-results').innerHTML,/Defender&#39;s Leather Tunic/);
  assert.match(element('recipe-results').innerHTML,/0 observed crafters/);
  assert.match(element('recipe-results').innerHTML,/Bind on pickup/);
  assert.equal(vm.runInContext("itemBindingWarning({type:'ON_EQUIP'})",fixture),'');
  assert.equal(vm.runInContext("itemBindingWarning({status:'unavailable'})",fixture),'');
  assert.equal(vm.runInContext('recipes.length',fixture),1);
  const hall=readFileSync(new URL('../public/hall.js',import.meta.url),'utf8');
  element('craft-form').elements={item_name:{value:'Defender’s Leather Tunic'}};
  vm.runInContext('const el=id=>document.getElementById(id);'+hall.slice(hall.indexOf('function recipeInput()'),hall.indexOf('async function loadCrafters(')),fixture);
  assert.equal(vm.runInContext('recipeInput().id',fixture),tunic.id);
});

function recipePage(responses){
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const elements=new Map(),timers=new Map(),requests=[];
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',hidden:false,textContent:'',classList:{toggle(){},remove(){}},addEventListener(){},setAttribute(){}});
    return elements.get(id);
  };
  let now=Date.now(),serial=0;
  const context=vm.createContext({
    document:{getElementById:element,querySelector:()=>element('close'),querySelectorAll:()=>[],addEventListener(){}},
    window:{addEventListener(){},dispatchEvent(){}},location:{hash:''},history:{replaceState(){}},CustomEvent:class {},
    Date:class extends Date{static now(){return now;}},
    setTimeout: (fn,delay)=>{timers.set(++serial,{fn,at:now+delay});return serial;},clearTimeout:id=>timers.delete(id),
    fetch:async path=>{
      requests.push(path);
      if(path==='/api/recipes')return Response.json({recipes:[{...tunic,profession:'Leatherworking'}],observed_at:new Date(now).toISOString()});
      if(!path.startsWith('/api/recipe-bindings?'))throw Error('Unexpected request '+path);
      return responses.shift()();
    }
  });
  const run=code=>vm.runInContext(code,context);
  run(source.slice(0,source.lastIndexOf('load();setInterval(')));
  run('status={sync:{}};members=[];deriveRecipes()');
  return {run,requests,html:()=>element('recipe-results').innerHTML,advance:async delay=>{
    now+=delay;
    for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn();}
    await new Promise(resolve=>setImmediate(resolve));
  }};
}
const verifiedTunic=()=>Response.json({bindings:[{id:tunic.id,output:{binding:{type:'ON_ACQUIRE',status:'verified'}}}]});
test('opening the book starts checks, retries a temporary failure and reuses the catalogue in crafting',async()=>{
  const p=recipePage([()=>Response.json({error:'Busy'},{status:503}),verifiedTunic]);
  await p.run('ensureCatalogue()');
  assert.deepEqual(p.requests,[]);
  p.run("activate('recipes')");await p.advance(0);
  assert.deepEqual(p.requests,['/api/recipes','/api/recipe-bindings?ids=55161']);
  assert.match(p.html(),/retry automatically/);
  await p.advance(4999);assert.equal(p.requests.length,2);
  await p.advance(1);assert.match(p.html(),/Bind on pickup/);
  p.run("activate('crafting');activate('wishlists');activate('recipes')");
  await p.advance(60000);assert.equal(p.requests.length,3);
});
test('rate limits survive navigation and a hidden recipe tab never polls',async()=>{
  const p=recipePage([()=>Response.json({error:'Busy'},{status:429,headers:{'Retry-After':'90'}}),verifiedTunic]);
  p.run("activate('recipes')");await p.advance(0);
  p.run("activate('roster');activate('recipes')");await p.advance(89999);
  assert.equal(p.requests.length,2);
  p.run("activate('roster')");await p.advance(2);
  assert.equal(p.requests.length,2);
  p.run("activate('recipes')");await p.advance(0);
  assert.match(p.html(),/Bind on pickup/);
});
test('a provider outage recovers without reloading while an unreported binding stays unknown',async()=>{
  const answer=status=>()=>Response.json({bindings:[{id:tunic.id,output:{binding:{type:null,status}}}]});
  const p=recipePage([answer('unavailable'),verifiedTunic]);
  p.run("activate('recipes')");await p.advance(0);await p.advance(900000);
  assert.match(p.html(),/Bind on pickup/);
  const unknown=recipePage([answer('unreported')]);
  unknown.run("activate('recipes')");await unknown.advance(0);await unknown.advance(900000);
  assert.match(unknown.html(),/not reported by Blizzard/);
  assert.equal(unknown.requests.length,2);
});
