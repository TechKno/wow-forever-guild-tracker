import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {ORIGIN,random,digest} from '../src/auth.mjs';
import {mutateHall,hallView} from '../src/community.mjs';
import {signupStatement} from '../src/events.mjs';
import {advanceWaitlists,waitingMembers} from '../src/waitlist.mjs';
import {pollOneEventPost, eventAnnouncement} from '../src/event-posts.mjs';

async function fixture(limits={Tank:1,Healer:1,Damage:1}){
  const raw=new DatabaseSync(':memory:'),dir=new URL('../migrations/',import.meta.url);
  for(const name of readdirSync(dir).filter(name=>name.endsWith('.sql')).sort())raw.exec(readFileSync(new URL(name,dir),'utf8'));
  class Statement{
    constructor(sql,args=[]){this.sql=sql;this.args=args;}
    bind(...args){return new Statement(this.sql,args);}
    first(){return raw.prepare(this.sql).get(...this.args)||null;}
    all(){return {results:raw.prepare(this.sql).all(...this.args)};}
    run(){return raw.prepare(this.sql).run(...this.args);}
  }
  const DB={prepare:sql=>new Statement(sql),batch(statements){
    raw.exec('BEGIN');try{const results=statements.map(s=>s.run());raw.exec('COMMIT');return results;}catch(error){raw.exec('ROLLBACK');throw error;}
  }};
  const env={DB},eventId=crypto.randomUUID(),now=new Date().toISOString(),epoch=Math.floor(Date.now()/1000),accounts=[];
  raw.exec("UPDATE sync SET published='current' WHERE id=1");
  for(let n=1;n<=7;n++){
    const token=random(),csrf=random(),id='user-'+n;
    accounts[n]={id,csrf,token};
    raw.prepare("INSERT INTO users VALUES(?,?,?,'verified',?,?,?)").run(id,'sample-'+n,n,epoch,now,now);
    raw.prepare("INSERT INTO membership VALUES('current',?,?,?)").run('sample-'+n,n,JSON.stringify({id:n,slug:'sample-'+n,name:'Sample '+n,level:20,class:'Mage'}));
    raw.prepare('INSERT INTO character_links(character_id,user_id,verified_at) VALUES(?,?,?)').run(n,id,now);
    raw.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await digest(token),id,csrf,epoch+3600);
  }
  const capacity=limits?Object.values(limits).reduce((a,b)=>a+b,0):2;
  raw.prepare("INSERT INTO events(id,owner_id,character_id,title,kind,starts_at,capacity,created_at,role_limits_json) VALUES(?,'user-1',1,'Sample visit','Dungeon',?,?,?,?)").run(eventId,new Date(Date.now()+7200000).toISOString(),capacity,now,limits?JSON.stringify(limits):null);
  const event=raw.prepare('SELECT * FROM events').get();
  function request(n,body){
    return new Request(ORIGIN+'/api/hall'+(body?'/events/'+eventId:''),{
      method:body?'POST':'GET',headers:{Cookie:'__Host-wv_session='+accounts[n].token,Origin:ORIGIN,'Content-Type':'application/json','X-CSRF-Token':accounts[n].csrf},
      body:body?JSON.stringify(body):undefined
    });
  }
  const run=(n,action,role='Tank',character_id=n)=>mutateHall(request(n,{action,role,character_id}),env);
  const enrolled=()=>raw.prepare('SELECT character_id FROM event_signups ORDER BY character_id').all().map(row=>row.character_id);
  const waiting=()=>raw.prepare('SELECT character_id FROM event_waitlist ORDER BY id').all().map(row=>row.character_id);
  const view=async n=>(await hallView(request(n),env)).events[0];
  const choose=(n,action,roles,character_id=n)=>mutateHall(request(n,{action,roles,character_id}),env);
  return {env,raw,event,run,enrolled,waiting,view,choose};
}

test('only eligible full roles accept waiting requests and a role change promotes the next person',async()=>{
  const {run,enrolled,waiting,view}=await fixture({Tank:1,Healer:1,Damage:0});
  await assert.rejects(run(2,'waitlist'),/full role/);
  await run(1,'join');
  await assert.rejects(run(2,'waitlist','Tank',3),/verified guild characters/);
  await assert.rejects(run(1,'waitlist'),/full role/);
  await assert.rejects(run(2,'waitlist','Damage'),/full role/);
  await assert.rejects(run(2,'waitlist','Social'),/valid option/);
  await run(2,'waitlist');await run(3,'waitlist');
  await assert.rejects(run(2,'waitlist'),/full role/);
  assert.deepEqual((await view(3)).waitlist,[
    {character_id:2,character_name:'Sample 2',role:'Tank',roles:['Tank'],positions:{Tank:1},source:'web',position:1,own:false},
    {character_id:3,character_name:'Sample 3',role:'Tank',roles:['Tank'],positions:{Tank:2},source:'web',position:2,own:true}
  ]);
  await run(2,'unwaitlist');await run(2,'waitlist');
  assert.deepEqual(waiting(),[3,2]);
  await run(1,'join','Healer');
  assert.deepEqual(enrolled(),[1,3]);assert.deepEqual(waiting(),[2]);
  await run(3,'leave');
  assert.deepEqual(enrolled(),[1,2]);assert.deepEqual(waiting(),[]);
  await assert.rejects(run(2,'unwaitlist'),/confirmed/);
  assert.deepEqual(enrolled(),[1,2]);
});

test('a shared-capacity event queues across roles, preserving FIFO across simultaneous attempts',async()=>{
  const {run,enrolled,waiting,env,event,raw}=await fixture(null);
  await run(1,'join');await run(2,'join','Damage');
  await run(3,'waitlist','Healer');await run(4,'waitlist','Damage');await run(5,'waitlist','Tank');
  assert.deepEqual((await waitingMembers(env,'user-3')).get(event.id).map(q=>q.position),[1,2,3]);
  raw.exec('DELETE FROM event_signups');
  for(const source of ['web','discord'])assert.equal(signupStatement(env,event,'user-6',6,'Tank','',source).run().changes,0);
  await Promise.all([advanceWaitlists(env),advanceWaitlists(env)]);
  assert.deepEqual(enrolled(),[3,4]);assert.deepEqual(waiting(),[5]);
  await run(3,'join','Tank');
  assert.deepEqual(enrolled(),[3,4]);
});

test('a roster change drops former members and fills multiple matching roles without displacing others',async()=>{
  const {run,enrolled,waiting,env,raw}=await fixture();
  await run(1,'join');await run(2,'join','Damage');await run(3,'join','Healer');
  await run(4,'waitlist','Healer');await run(5,'waitlist');await run(6,'waitlist');await run(7,'waitlist','Damage');
  raw.exec('DELETE FROM event_signups WHERE character_id IN (1,2); DELETE FROM membership WHERE character_id IN (1,2,5)');
  await advanceWaitlists(env);
  assert.deepEqual(enrolled(),[3,6,7]);assert.deepEqual(waiting(),[4]);
  raw.exec("UPDATE character_links SET user_id='user-7' WHERE character_id=4");
  await run(3,'leave');assert.deepEqual(enrolled(),[6,7]);assert.deepEqual(waiting(),[]);
});

test('directly taking an open alternative role clears a queue entry and duplicate signups stay impossible',async()=>{
  const {run,enrolled,waiting}=await fixture();
  await run(1,'join');await run(2,'waitlist');await run(2,'join','Damage');
  assert.deepEqual(waiting(),[]);
  await run(1,'leave');assert.deepEqual(enrolled(),[2]);
});

test('closed and cancelled queues are cleared without promoting anyone',async()=>{
  for(const cancellation of [true,false]){
    const {run,env,raw,enrolled,waiting}=await fixture();
    await run(1,'join');await run(2,'waitlist');
    if(cancellation)await run(1,'cancel');
    else raw.exec("UPDATE events SET starts_at='2020-01-01T00:00:00Z'");
    raw.exec('DELETE FROM event_signups');
    await advanceWaitlists(env);
    assert.deepEqual(enrolled(),[]);assert.deepEqual(waiting(),[]);
    await assert.rejects(run(3,'waitlist'),/full|cancelled/);
  }
});

test('Discord and website share one queue, withdrawal and automatic promotion update both rosters',async t=>{
  const {run,raw,event,env,enrolled,waiting,view}=await fixture();
  const bot='111111111111111111',guild='222222222222222222',channel='333333333333333333',member='444444444444444444';
  Object.assign(env,{DISCORD_BOT_TOKEN:'fixture',DISCORD_CLIENT_ID:bot,DISCORD_GUILD_ID:guild,DISCORD_EVENTS_CHANNEL_ID:channel});
  raw.prepare("INSERT INTO discord_links(user_id,discord_id,linked_at) VALUES('user-2',?,?)").run(member,new Date().toISOString());
  raw.prepare("INSERT INTO discord_events(event_id,discord_id) VALUES(?,'555555555555555555')").run(event.id);
  raw.prepare("INSERT INTO discord_event_posts(event_id,channel_id,message_id,reactions_initialized) VALUES(?,?,'666666666666666666',1)").run(event.id,channel);
  let reacted=true,announcement='';
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(options.method==='PATCH'){announcement=JSON.parse(options.body).content;return Response.json({});}
    return Response.json(reacted&&decodeURIComponent(url).includes('🛡')?[{id:member,username:'Fixture'}]:[]);
  });
  async function poll(){
    raw.exec('UPDATE discord_event_posts SET next_poll_at=0');
    await pollOneEventPost(env);
    assert.equal(raw.prepare('SELECT last_error FROM discord_event_posts').get().last_error,null);
  }
  await run(1,'join');await poll();
  assert.deepEqual(waiting(),[2]);assert.match(announcement,/Waiting list:\*\* 1/);assert.match(announcement,/Sample 2 · Tank #1/);
  assert.equal((await view(2)).pending_reactions.length,0);
  reacted=false;await poll();assert.deepEqual(waiting(),[]);
  reacted=true;await poll();await run(3,'waitlist');await run(1,'leave');
  assert.deepEqual(enrolled(),[2]);assert.deepEqual(waiting(),[3]);
  assert.equal(raw.prepare('SELECT source FROM event_signups').get().source,'discord');
  assert.equal(raw.prepare('SELECT result FROM discord_event_reactions').get().result,'confirmed');
  reacted=false;await poll();assert.deepEqual(enrolled(),[3]);assert.deepEqual(waiting(),[]);
  assert.match(announcement,/Sample 3/);assert.match(announcement,/Waiting list:\*\* 0/);
  assert.ok(raw.prepare('SELECT signup_revision FROM discord_events').get().signup_revision>=6);
  assert.equal(raw.prepare("SELECT count(*) n FROM discord_outbox WHERE kind='event_post'").get().n>0,true);
  assert.ok(eventAnnouncement(event,[],[],null,'',1).length<=2000);
});

test('waiting controls support mobile role selection and escape member names',()=>{
  const window={},listeners={};
  vm.runInNewContext(readFileSync(new URL('../public/waitlist.js',import.meta.url),'utf8'),{
    window,document:{addEventListener:(name,listener)=>{listeners[name]=listener;}},
    escapeHTML:s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;')
  });
  const roles=['Tank','Damage','Healer'],event={id:'sample',title:'Sample',capacity:2,role_limits:{Tank:1,Damage:0,Healer:1},signups:[{role:'Tank'}],waitlist:[]};
  const {controls,render}=window.GuildWaitlist;
  const options=controls(event,roles);
  assert.match(options,/Tank \(1\/1\) · Waiting list/);assert.match(options,/Damage \(0\/0\) · Unavailable/);
  assert.equal((options.match(/type="checkbox"/g)||[]).length,3);
  assert.match(options,/data-role-primary/);assert.match(options,/value="Damage"[^>]*disabled/);
  event.waitlist.push({role:'Tank',character_name:'<test>',position:1,own:true});
  const panel=render(event,roles);
  assert.match(panel,/&lt;test&gt;/);assert.doesNotMatch(panel,/<test>/);assert.match(panel,/Leave waiting list/);
});

test('multiple event choices prefer the first free role and hold one place across edits',async()=>{
  const {view,choose,run,enrolled,waiting,raw}=await fixture();
  await run(1,'join','Tank');
  await choose(2,'join',['Tank','Healer','Damage']);
  let party=await view(2),own=party.signups.find(s=>s.own);
  assert.equal(own.role,'Healer');assert.deepEqual(own.roles,['Tank','Healer','Damage']);
  assert.equal(party.signups.length,2);assert.deepEqual(waiting(),[]);
  await choose(2,'join',['Damage','Tank']);
  assert.equal((await view(2)).signups.find(s=>s.own).role,'Damage');
  assert.deepEqual(enrolled(),[1,2]);
  await choose(2,'join',['Damage','Healer']);
  own=(await view(2)).signups.find(s=>s.own);
  assert.deepEqual(own.roles,['Damage','Healer']);
  await assert.rejects(choose(2,'join',['Tank']),/full/);
  assert.equal((await view(2)).signups.find(s=>s.own).role,'Damage');
  for(const roles of [[],['Damage','Damage'],['Tank','Social'],['Healer',23],null,'Tank']){
    await assert.rejects(choose(3,'join',roles));
  }
  await assert.rejects(choose(3,'join',['Healer'],2),/verified guild characters/);
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM event_signups WHERE user_id=?').get('user-2').n,1);
});

test('one flexible waiting entry has independent positions and accepts the earliest matching vacancy',async()=>{
  const {run,choose,waiting,view,raw,env,enrolled}=await fixture();
  await run(1,'join','Tank');await run(2,'join','Healer');
  await assert.rejects(choose(4,'waitlist',['Tank','Damage']),/full role/);
  await run(3,'waitlist','Tank');
  await choose(4,'waitlist',['Tank','Healer']);
  await run(5,'waitlist','Healer');
  const q=(await view(4)).waitlist.find(r=>r.own);
  assert.deepEqual(q.positions,{Tank:2,Healer:1});assert.deepEqual(waiting(),[3,4,5]);
  raw.exec('DELETE FROM event_signups');
  await Promise.all([advanceWaitlists(env),advanceWaitlists(env)]);
  assert.deepEqual(enrolled(),[3,4]);assert.deepEqual(waiting(),[5]);
  const saved=(await view(4)).signups.find(s=>s.own);
  assert.equal(saved.role,'Healer');assert.deepEqual(saved.roles,['Tank','Healer']);
  await run(3,'leave');assert.deepEqual(enrolled(),[4]);assert.deepEqual(waiting(),[5]);
  await run(4,'leave');assert.deepEqual(enrolled(),[5]);assert.deepEqual(waiting(),[]);
});

test('shared capacity ranks one flexible player only once and respects existing legacy choices',async()=>{
  const {run,choose,waiting,view,raw}=await fixture(null);
  await run(1,'join');await run(2,'join');
  raw.exec('UPDATE event_signups SET roles_json=NULL');
  assert.deepEqual((await view(1)).signups.find(s=>s.own).roles,['Tank']);
  await choose(3,'waitlist',['Damage','Tank','Healer']);await run(4,'waitlist');
  assert.deepEqual((await view(3)).waitlist.map(r=>r.position),[1,2]);
  await run(1,'leave');
  assert.deepEqual(waiting(),[4]);assert.equal((await view(3)).signups.find(s=>s.own).role,'Damage');
});
