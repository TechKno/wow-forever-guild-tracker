import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {ORIGIN,random,digest} from '../src/auth.mjs';
import {adventureToolsRoute} from '../src/adventure-tools.mjs';
import {eventTemplateCatalogue} from '../src/event-templates.mjs';

const {nodes,gather,gearValues,xpPlan,levelFit} = runInNewContext(
  readFileSync(new URL('../public/adventure-tools.js',import.meta.url),'utf8'));

test('gathering checks minimums and colour boundaries', () => {
  for (const list of Object.values(nodes)) {
    assert.ok(list.every(([number],i) => i === 0 || list[i-1][0] <= number));
    for (const [min] of list) {
      assert.match(gather(min-1,min),/^1 more/);
      assert.match(gather(min,min),/^Orange/);
      assert.match(gather(min+25,min),/^Yellow/);
      assert.match(gather(min+50,min),/^Green/);
      assert.match(gather(min+100,min),/^Grey/);
    }
  }
  assert.equal(nodes.Mining.find(([,name]) => name === 'Tin Vein')[0],65);
  assert.equal(nodes.Herbalism.find(([,name]) => name === 'Black Lotus')[0],300);
});

test('XP uses XP into this level once, handles the cap and rejects bad progress', () => {
  assert.equal(xpPlan(1,0,60,0).remaining,4084700);
  assert.equal(xpPlan(1,50,3,300).minutes,250);
  assert.equal(xpPlan(20,0,60,0).earned,167200);
  assert.equal(xpPlan(59,209799,60,1).next,1);
  assert.equal(xpPlan(60,0,60,0).next,0);
  for (const args of [[1,400,2,1],[3,0,2,0],[60,1,60,0],[0,0,60,10],[2,0,61,1],[1,0,2,-1]]) {
    assert.equal(xpPlan(...args),null);
  }
});

test('armour kits also add Stamina and scale separately from the base armour', () => {
  assert.deepEqual([...gearValues([100,5,3],3,1,false)],[124,8,3]);
  assert.deepEqual([...gearValues([100,5,3],3,2.8,false)],[304,8,3]);
  assert.equal(Math.round(gearValues([100,5],3,2.8,true)[0]*10),3472);
  assert.equal(Math.round(gearValues([100,5],5,4.6,false)[0]),500);
});

test('dungeon guide respects both boundaries, missing entry data, and unknown ranges', () => {
  const spire = eventTemplateCatalogue().templates.find(run => run.id==='upper-blackrock-spire');
  assert.equal(levelFit(spire,47),'Below listed minimum');
  assert.equal(levelFit(spire,59),'In range');
  assert.equal(levelFit(spire,60),'In range');
  assert.equal(levelFit({},25),'Range unknown');
  assert.equal(levelFit({recommended_level:{min:10,max:20}},25),'Above range');
});

async function fixture(t) {
  const raw = new DatabaseSync(':memory:');
  t.after(() => raw.close());
  for (const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(file=>file.endsWith('.sql')).sort()) {
    raw.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  }
  class Statement {
    constructor(sql, params=[]) { this.sql=sql; this.params=params; }
    bind(...params) { return new Statement(this.sql,params); }
    async first() { return raw.prepare(this.sql).get(...this.params) || null; }
    async run() { return {meta:raw.prepare(this.sql).run(...this.params)}; }
    async all() { return {results:raw.prepare(this.sql).all(...this.params)}; }
  }
  const env={DB:{prepare:sql=>new Statement(sql)}, ADMIN_USER_IDS:'admin'};
  const epoch=Math.floor(Date.now()/1000), at=new Date().toISOString();
  raw.exec("UPDATE sync SET published='current' WHERE id=1");
  const users=[];
  for (const [id,uid] of [[1,'author'],[2,'member'],[3,'admin']]) {
    const token=random(), csrf=random();
    raw.prepare('INSERT INTO membership VALUES(?,?,?,?)').run('current','test-'+id,id,JSON.stringify({id,name:'Fictional '+id,slug:'test-'+id,class:'Mage',level:20}));
    raw.prepare('INSERT INTO users VALUES(?,?,?,\'verified\',?,?,?)').run(uid,'test-subject-'+id,id,epoch,at,at);
    raw.prepare('INSERT INTO character_links(character_id,user_id,verified_at) VALUES(?,?,?)').run(id,uid,at);
    raw.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await digest(token),uid,csrf,epoch+3600);
    users.push((body, dungeon='deadmines', changes={}) => {
      const headers={Cookie:'__Host-wv_session='+token,Origin:ORIGIN,'Content-Type':'application/json','X-CSRF-Token':csrf,...changes};
      const request=new Request(ORIGIN+'/api/dungeon-checklist?dungeon='+dungeon,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
      return adventureToolsRoute(request,env);
    });
  }
  return {raw,users};
}

test('shared list, private write permissions, departure and administrator cleanup',async t => {
  const {raw,users:[author,member,admin]}=await fixture(t);
  const add={action:'add',title:'  Test  Quest ',quest_id:42};
  await assert.rejects(author(undefined,'deadmines',{Cookie:''}),{status:401});
  await assert.rejects(author(add,'deadmines',{'X-CSRF-Token':''}),{status:403});
  await assert.rejects(author(add,'bad-dungeon'),{status:400});
  await assert.rejects(author({...add,title:''}),{status:400});
  await assert.rejects(author({...add,quest_id:-1}),{status:400});
  const row=(await author(add)).quests[0];
  assert.deepEqual(row,{id:1,title:'Test Quest',quest_id:42,can_remove:true,completed:[]});
  await assert.rejects(member({...add,title:'test quest',quest_id:null}),{status:409});
  await assert.rejects(member({...add,title:'Other name'}),{status:409});
  assert.equal((await member()).quests[0].can_remove,false);
  const check={action:'check',id:row.id,character_id:2,done:true};
  await assert.rejects(author(check),{status:403});
  await assert.rejects(member(check,'maraudon'),{status:409});
  await assert.rejects(member({...check,done:'no'}),{status:400});
  await member(check);
  await member(check);
  assert.deepEqual((await author()).quests[0].completed,[2]);
  assert.deepEqual((await member({...check,done:false})).quests[0].completed,[]);
  await member(check);
  const remove={action:'remove',id:row.id};
  await assert.rejects(member(remove),{status:403});
  raw.exec("UPDATE character_links SET user_id='author' WHERE character_id=2");
  assert.deepEqual((await author()).quests[0].completed,[]);
  await author(check);
  raw.exec('DELETE FROM membership WHERE character_id=2');
  assert.deepEqual((await admin()).quests[0].completed,[]);
  await assert.rejects(author(check),{status:403});
  assert.deepEqual((await admin(remove)).quests,[]);
  assert.equal(raw.prepare('SELECT count(*) AS n FROM dungeon_quest_checks').get().n,0);
});

test('routes share the main dungeon list, other dungeons stay independent', async t => {
  const {users:[author]} = await fixture(t);
  await author({action:'add',title:'A dungeon task'},'maraudon-orange');
  assert.equal((await author(undefined,'maraudon-purple')).quests.length,1);
  assert.equal((await author(undefined,'maraudon')).quests.length,1);
  assert.equal((await author()).quests.length,0);
  await author({action:'remove',id:1},'maraudon');
  assert.equal((await author(undefined,'maraudon-orange')).quests.length,0);
});
