import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {refreshRecipeCatalogue,recipeCatalogue} from '../src/recipe-catalogue.mjs';
import {knownRecipes,loadRecipe} from '../src/materials.mjs';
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

test('the recipe page and craft picker merge catalogue entries and match curly apostrophes',()=>{
  const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',hidden:false,textContent:'',classList:{toggle(){},remove(){}},addEventListener(){},setAttribute(){}});
    return elements.get(id);
  };
  const fixture=vm.createContext({document:{getElementById:element,querySelector:()=>element('dialog-close'),querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},location:{hash:''},history:{replaceState(){}},fixture:tunic});
  vm.runInContext(app.slice(0,app.lastIndexOf('load();setInterval(')),fixture);
  vm.runInContext(`catalogueRecipes=[{...fixture,profession:'Leatherworking'}];members=[];deriveRecipes();document.getElementById('recipe-search').value="Defender’s Leather Tunic";renderRecipes();`,fixture);
  assert.match(element('recipe-results').innerHTML,/Defender&#39;s Leather Tunic/);
  assert.match(element('recipe-results').innerHTML,/0 observed crafters/);
  assert.equal(vm.runInContext('recipes.length',fixture),1);
  const hall=readFileSync(new URL('../public/hall.js',import.meta.url),'utf8');
  element('craft-form').elements={item_name:{value:'Defender’s Leather Tunic'}};
  vm.runInContext('const el=id=>document.getElementById(id);'+hall.slice(hall.indexOf('function recipeInput()'),hall.indexOf('async function loadCrafters(')),fixture);
  assert.equal(vm.runInContext('recipeInput().id',fixture),tunic.id);
});
