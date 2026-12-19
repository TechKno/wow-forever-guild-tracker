import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {hydrateOneRecipe} from '../src/materials.mjs';
import {recipeCatalogue} from '../src/recipe-catalogue.mjs';
import {linkedCharacters} from '../src/auth.mjs';
import {rosterProgressStatements} from '../src/roster-progress.mjs';

function setup(beforeMigration=()=>{}){
  const raw=new DatabaseSync(':memory:'),directory=new URL('../migrations/',import.meta.url),queries=[];
  for(const name of readdirSync(directory).filter(name=>name.endsWith('.sql')).sort()){
    if(name.startsWith('0039_'))beforeMigration(raw);
    raw.exec(readFileSync(new URL(name,directory),'utf8'));
  }
  const DB={prepare(sql,params=[]){
    queries.push(sql);
    return {sql,params,bind:(...args)=>DB.prepare(sql,args),
      first:async()=>raw.prepare(sql).get(...params)||null,
      all:async()=>({results:raw.prepare(sql).all(...params)})};
  }};
  return {DB,raw,queries};
}
const expiry=Math.floor(Date.now()/1000)+86400;
const output={id:81,name:'Sample',binding:{status:'verified',type:'ON_PICKUP',extra:null}};
const detail=JSON.stringify({output});

test('migration backfills recipe buckets, with transactional replacement, binding loss and removal',async()=>{
  const env=setup(db=>{
    const put=db.prepare('INSERT INTO recipe_details VALUES(?,?,?)');
    for(let i=1;i<=640;i++)put.run(i,i===2?'{}':detail,expiry);
  });
  const {raw}=env;
  const read=column=>Object.assign({},...raw.prepare('SELECT '+column+' FROM recipe_cache_parts').all().map(row=>JSON.parse(row[column])));
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM recipe_cache_parts').get().n,16);
  assert.equal(Object.keys(read('expiries')).length,640);
  assert.deepEqual(read('outputs')[1],output);
  assert.equal(read('outputs')[2],null);
  raw.prepare('INSERT OR REPLACE INTO recipe_details VALUES(?,?,?)').run(1,'{}',123);
  assert.equal(read('expiries')[1],123);
  assert.equal(read('outputs')[1],null);
  assert.deepEqual(read('outputs')[17],output,'replacement must not erase another item in the same bucket');
  raw.prepare('UPDATE recipe_details SET id=643,data=?,expires=? WHERE id=1').run(detail,expiry);
  assert.equal(read('expiries')[1],undefined);
  assert.deepEqual(read('outputs')[643],output);
  raw.exec("BEGIN; UPDATE recipe_details SET data='{}' WHERE id=643; ROLLBACK;");
  assert.deepEqual(read('outputs')[643],output);
  raw.exec('DELETE FROM recipe_details WHERE id=643');
  assert.equal(read('outputs')[643],undefined);
  assert.equal(read('expiries')[643],undefined);
});

test('recipe hydration and catalogue use current projections without scanning recipe details',async()=>{
  const env=setup(),{raw,queries}=env;
  const recipe={id:1,name:'Fixture'};
  raw.prepare("INSERT INTO state VALUES('recipe_catalogue',?)").run(JSON.stringify({recipes:[recipe]}));
  raw.exec("UPDATE sync SET published='current'; INSERT INTO membership VALUES('current','test',1,'{}')");
  raw.prepare("INSERT INTO characters VALUES(1,?,'now')").run(JSON.stringify({professions:[{recipes:[recipe]}]}));
  raw.prepare('INSERT INTO recipe_details VALUES(1,?,?)').run(detail,expiry);
  assert.deepEqual((await recipeCatalogue(env)).recipes,[{...recipe,output}]);
  assert.deepEqual(await hydrateOneRecipe(env),{processed:null,remaining:0,total:1});
  raw.exec("UPDATE recipe_details SET data='{}' WHERE id=1");
  assert.deepEqual((await recipeCatalogue(env)).recipes,[recipe]);
  assert(!queries.some(sql=>/FROM recipe_details/i.test(sql)));
});

test('both roster comparisons seek indexed levels even with mixed history',()=>{
  const env=setup(),{raw}=env;
  raw.exec("UPDATE sync SET phase='stage',lease='test',generation='new',published='old'");
  raw.prepare("INSERT INTO membership VALUES('new','example',1,?)").run(JSON.stringify({name:'Example',level:12}));
  const record=raw.prepare('INSERT INTO snapshots VALUES(1,?,?)');
  for(const [i,level] of [11,10,0,-1,null,'20',19.5].entries())record.run('record'+i,JSON.stringify({level}));
  const statements=rosterProgressStatements(env,{generation:'new',previous:'old',owner:'test',observedAt:'now'});
  for(const {sql,params} of statements.slice(1)){
    const plan=raw.prepare('EXPLAIN QUERY PLAN '+sql).all(...params).map(x=>x.detail);
    assert(plan.some(x=>x.includes('snapshots_character_peak')),plan.join('\n'));
    raw.prepare(sql).run(...params);
  }
  assert.match(raw.prepare("SELECT detail FROM activity WHERE kind='level'").get().detail,/level 11\b/);
  assert.equal(raw.prepare("SELECT json_extract(data,'$.level') n FROM snapshots WHERE observed_at='now'").get().n,12);
});

test('linked characters use only the published generation and disappear immediately after departure',async()=>{
  const env=setup(),{raw}=env;
  raw.exec("UPDATE sync SET published='active'; INSERT INTO users VALUES('test','owner',1,'verified',unixepoch(),'now','now')");
  for(const [id,slug,generation] of [[1,'zed','active'],[2,'ace','active'],[3,'missing','old']]){
    raw.prepare('INSERT INTO membership VALUES(?,?,?,?)').run(generation,slug,id,JSON.stringify({id,slug,level:12}));
    raw.prepare("INSERT INTO character_links VALUES(?,'test','now',1)").run(id);
    raw.prepare("INSERT INTO characters VALUES(?,'{}','now')").run(id);
  }
  assert.deepEqual((await linkedCharacters(env,'test')).map(c=>c.id),[2,1]);
  raw.exec("UPDATE sync SET published='empty'");
  assert.deepEqual(await linkedCharacters(env,'test'),[]);
});
