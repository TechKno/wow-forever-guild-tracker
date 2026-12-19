import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {eventTemplateCatalogue,eventTemplateSettings,eventTemplateGuidance,eventGuideLines,validateEventRoleLimits} from '../src/event-templates.mjs';
import {mutateHall,hallView} from '../src/community.mjs';
import {reactionRoles,eventAnnouncement} from '../src/event-posts.mjs';
import {signupStatement} from '../src/events.mjs';
import {ORIGIN,random,digest} from '../src/auth.mjs';

const template={id:'fixture-raid',name:'Synthetic Raid',kind:'Raid',capacity:20,role_limits:{Tank:2,Healer:5,Damage:13},minimum_level:null,recommended_level:{min:60,max:60},location:'A fictional meeting point',duration_minutes:180,status:'announced',capacity_status:'verified',minimum_level_status:'unverified',recommended_level_status:'verified',role_status:'suggested',notes:'Fixture guidance only.',sources:[{title:'Fixture source',url:'https://example.com/guide'}]};
const catalogue=()=>({schema_version:1,checked_at:'2026-11-09T00:00:00.000Z',game:'WoW Forever',templates:[structuredClone(template)]});
const epoch=()=>Math.floor(Date.now()/1000);
function database(){
  const raw=new DatabaseSync(':memory:');for(const file of readdirSync(new URL('../migrations/',import.meta.url)).filter(file=>file.endsWith('.sql')).sort())raw.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  class Statement{constructor(sql,params=[]){this.sql=sql;this.params=params;}bind(...params){return new Statement(this.sql,params);}async first(){return raw.prepare(this.sql).get(...this.params)||null;}async all(){return {results:raw.prepare(this.sql).all(...this.params)};}async run(){return raw.prepare(this.sql).run(...this.params);}}
  return {raw,prepare:sql=>new Statement(sql),async batch(statements){raw.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());raw.exec('COMMIT');return result;}catch(error){raw.exec('ROLLBACK');throw error;}}};
}
async function fixture(){
  const DB=database(),at=new Date().toISOString(),users=[];DB.raw.prepare("UPDATE sync SET published='current' WHERE id=1").run();
  for(let index=0;index<3;index++){
    const id=101+index,uid='fixture-user-'+index,token=random(),csrf=random();
    DB.raw.prepare('INSERT INTO membership VALUES(?,?,?,?)').run('current','fixture-'+['one','two','three'][index],id,JSON.stringify({id,name:'Fictional Character '+index,slug:'fixture-'+['one','two','three'][index],class:'Mage',level:20}));
    DB.raw.prepare('INSERT INTO users VALUES(?,?,?,\'verified\',?,?,?)').run(uid,'fixture-subject-'+index,id,epoch(),at,at);
    DB.raw.prepare('INSERT INTO character_links(character_id,user_id,verified_at) VALUES(?,?,?)').run(id,uid,at);
    DB.raw.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await digest(token),uid,csrf,epoch()+3600);
    users.push({id:uid,character:id,request(path='/api/hall/events',body){return new Request(ORIGIN+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'__Host-wv_session='+token,Origin:ORIGIN,'Content-Type':'application/json','X-CSRF-Token':csrf},...(body===undefined?{}:{body:JSON.stringify(body)})});}});
  }
  return {DB,env:{DB},users};
}
const body=(character_id,extra={})=>({character_id,title:'A fictional raid',kind:'Raid',starts_at:new Date(Date.now()+86400000).toISOString(),capacity:40,role_limits:{Tank:2,Healer:8,Damage:30},...extra});

test('catalogue retains source confidence and differentiates announced content from available runs',()=>{
  const published=eventTemplateCatalogue(catalogue());assert.equal(published.templates.length,1);assert.equal(published.templates[0].status,'announced');assert.equal(published.templates[0].minimum_level,null);assert.equal(published.templates[0].minimum_level_status,'unverified');assert.equal(published.templates[0].role_status,'suggested');
  const invalid=catalogue();invalid.templates.push(invalid.templates[0]);assert.throws(()=>eventTemplateCatalogue(invalid));
  const unsafe=catalogue();unsafe.templates[0].sources.push({title:'Bad source',url:'javascript:alert(1)'});assert.equal(eventTemplateCatalogue(unsafe).templates[0].sources.length,1);
  const dungeons=eventTemplateCatalogue().templates.filter(row=>row.kind==='Dungeon');
  assert.equal(dungeons.filter(row=>!row.route_of).length,35);
  assert.equal(dungeons.filter(row=>row.route_of).length,8);
  assert.equal(dungeons.filter(row=>row.capacity_status==='verified'&&row.capacity===5).length,9);
  assert.equal(dungeons.filter(row=>row.capacity_status==='group_finder'&&row.recommended_level_status==='group_finder'&&!row.route_of).length,26);
  const upper=eventTemplateSettings({template_id:'upper-blackrock-spire'});
  assert.equal(upper.capacity,10);
  assert.deepEqual(upper.role_limits,{Tank:2,Healer:2,Damage:6});
  assert.deepEqual(upper.template_guidance.recommended_level,{min:59,max:60});
  assert.equal(upper.template_guidance.minimum_level,48);
  assert.equal(upper.template_guidance.minimum_level_status,'guide');
  assert(eventGuideLines({template_guidance:upper.template_guidance}).some(line=>line.includes('59–60 · Forever Group Finder')));
  const lower=dungeons.find(row=>row.id==='lower-blackrock-spire');
  assert.equal(lower.capacity,5);
  assert.deepEqual(lower.recommended_level,{min:55,max:60});
});

test('role allocations accept zeroes and require whole appropriate roles adding up to total capacity',()=>{
  assert.deepEqual(validateEventRoleLimits({Tank:0,Healer:1,Damage:4},5,'Dungeon'),{Tank:0,Healer:1,Damage:4});
  for(const roles of [{Tank:1,Healer:1,Damage:2},{Tank:1.5,Healer:0.5,Damage:3},{Tank:-1,Healer:1,Damage:5},{Tank:1,Healer:1,Damage:3,Social:0},{Tank:true,Healer:1,Damage:3},null])assert.throws(()=>validateEventRoleLimits(roles,5,'Raid'));
});

test('selection trusts the server catalogue and preserves template defaults while allowing explicit balanced role edits',()=>{
  const selected=eventTemplateSettings({template_id:'fixture-raid',capacity:20,role_limits:{Tank:3,Healer:4,Damage:13},minimum_level:null,recommended_level:{min:60,max:60},minimum_level_status:'verified',status:'available'},catalogue());
  assert.equal(selected.kind,'Raid');assert.equal(selected.template_guidance.status,'announced');assert.equal(selected.template_guidance.minimum_level_status,'unverified');assert.equal(selected.template_guidance.recommended_level_status,'verified');assert.deepEqual(selected.role_limits,{Tank:3,Healer:4,Damage:13});assert.equal(selected.template_guidance.level_guide_source,'catalogue');
  for(const bad of [{template_id:'missing'},{template_id:'fixture-raid',kind:'Dungeon'},{template_id:'fixture-raid',capacity:40},{template_id:'fixture-raid',role_limits:null},{kind:'Raid',capacity:41}])assert.throws(()=>eventTemplateSettings(bad,catalogue()));
  const changed=eventTemplateSettings({template_id:'fixture-raid',capacity:10,role_limits:{Tank:2,Healer:2,Damage:6}},catalogue());assert.equal(changed.template_guidance.capacity,10);assert.deepEqual(changed.template_guidance.role_limits,{Tank:2,Healer:2,Damage:6});assert.equal(changed.template_guidance.capacity_status,'unverified');
});

test('host level overrides are explicitly guidance and never inherit a verified source claim',()=>{
  const settings=eventTemplateSettings({template_id:'fixture-raid',minimum_level:50,recommended_level:{min:55,max:60},minimum_level_status:'verified'},catalogue());
  assert.equal(settings.template_guidance.minimum_level_status,'guide');assert.equal(settings.template_guidance.recommended_level_status,'guide');assert.equal(settings.template_guidance.level_guide_source,'member');
  const custom=eventTemplateSettings({kind:'Raid',capacity:20,title:'Custom raid',minimum_level:40,recommended_level:{min:45,max:55}},catalogue());assert.equal(custom.template_id,null);assert.equal(custom.template_guidance.level_guide_source,'member');
  for(const guide of [{minimum_level:-1},{minimum_level:101},{recommended_level:{min:50,max:40}},{recommended_level:{min:50,max:null}}])assert.throws(()=>eventTemplateSettings({kind:'Raid',...guide},catalogue()));
  const classic=catalogue();classic.templates[0].recommended_level_status='guide';const onlyMinimum=eventTemplateSettings({template_id:'fixture-raid',minimum_level:50},classic).template_guidance;
  assert.equal(onlyMinimum.minimum_level_source,'member');assert.equal(onlyMinimum.recommended_level_source,'catalogue');assert(eventGuideLines({template_guidance:onlyMinimum}).some(line=>line.includes('recommended guide')));
});

test('legacy custom events retain their previous default party roles and no invented level guide',()=>{
  const dungeon=eventTemplateSettings({kind:'Dungeon',capacity:5},catalogue());assert.deepEqual(dungeon.role_limits,{Tank:1,Healer:1,Damage:3});assert.equal(dungeon.template_guidance,null);
  assert.equal(eventTemplateSettings({kind:'Dungeon',capacity:1},catalogue()).role_limits,null);assert.equal(eventTemplateGuidance({template_json:'bad-json'}),null);
});

test('raid creation stores balanced role quotas and a host guide without blocking a lower-level verified signup',async()=>{
  const f=await fixture(),host=f.users[0],guest=f.users[1];
  await mutateHall(host.request('/api/hall/events',body(host.character,{minimum_level:50,recommended_level:{min:55,max:60}})),f.env);
  const saved=await f.DB.prepare('SELECT * FROM events').first();assert.equal(saved.kind,'Raid');assert.equal(saved.capacity,40);assert.deepEqual(JSON.parse(saved.role_limits_json),{Tank:2,Healer:8,Damage:30});assert.equal(saved.template_id,null);assert.equal(JSON.parse(saved.template_json).minimum_level_status,'guide');
  await mutateHall(guest.request('/api/hall/events/'+saved.id,{action:'join',character_id:guest.character,role:'Damage'}),f.env);assert.equal((await f.DB.prepare('SELECT COUNT(*) n FROM event_signups').first()).n,1);
  const hall=await hallView(host.request('/api/hall'),f.env);assert.equal(hall.events[0].template_guidance.level_guide_source,'member');assert.equal(hall.events[0].template_guidance.minimum_level,50);assert(!Object.hasOwn(hall.events[0],'template_json'));
});

test('catalogue selections snapshot their level evidence and queue the normal raid Discord work only after explicit creation',async()=>{
  const selected=eventTemplateCatalogue().templates.find(template=>template.kind==='Raid');assert(selected,'The supported catalogue includes raid suggestions');
  const f=await fixture(),host=f.users[0];Object.assign(f.env,{DISCORD_CLIENT_ID:'111111111111111111',DISCORD_GUILD_ID:'222222222222222222',DISCORD_EVENTS_CHANNEL_ID:'333333333333333333',DISCORD_CLIENT_SECRET:'fixture-secret',DISCORD_BOT_TOKEN:'fixture-token'});
  assert.equal((await f.DB.prepare('SELECT COUNT(*) n FROM events').first()).n,0);
  await mutateHall(host.request('/api/hall/events',body(host.character,{template_id:selected.id,kind:selected.kind,capacity:selected.capacity,role_limits:selected.role_limits})),f.env);
  const saved=await f.DB.prepare('SELECT * FROM events').first();assert.equal(saved.template_id,selected.id);assert.deepEqual(eventTemplateGuidance(saved).recommended_level,selected.recommended_level);
  const kinds=(await f.DB.prepare('SELECT kind FROM discord_outbox ORDER BY kind').all()).results.map(row=>row.kind);assert.deepEqual(kinds,['event','event_post']);
});

test('raid role limits are enforced atomically for website and Discord signup statements',async()=>{
  const f=await fixture(),host=f.users[0];await mutateHall(host.request('/api/hall/events',body(host.character,{capacity:3,role_limits:{Tank:1,Healer:1,Damage:1}})),f.env);const saved=await f.DB.prepare('SELECT * FROM events').first();
  await signupStatement(f.env,saved,f.users[0].id,f.users[0].character,'Tank').run();
  const denied=await signupStatement(f.env,saved,f.users[1].id,f.users[1].character,'Tank','','discord').run();assert.equal(Number(denied.changes??denied.meta?.changes??0),0);
  await signupStatement(f.env,saved,f.users[1].id,f.users[1].character,'Healer').run();await signupStatement(f.env,saved,f.users[2].id,f.users[2].character,'Damage').run();assert.equal((await f.DB.prepare('SELECT COUNT(*) n FROM event_signups').first()).n,3);
});

test('raid announcements use combat reactions, exact role quotas and qualified level guidance',()=>{
  const settings=eventTemplateSettings({template_id:'fixture-raid'},catalogue()),event={id:'11111111-1111-4111-8111-111111111111',title:'Fixture raid',kind:'Raid',capacity:20,starts_at:new Date(Date.now()+3600000).toISOString(),status:'open',duration_minutes:180,role_limits_json:JSON.stringify(settings.role_limits),template_json:JSON.stringify(settings.template_guidance)};
  assert.deepEqual(reactionRoles(event).map(value=>value.role),['Tank','Healer','Damage']);
  const announcement=eventAnnouncement(event,[]);assert.match(announcement,/Tank\s+0\/2\s+2\s+—/);assert.match(announcement,/Healer\s+0\/5\s+5\s+—/);assert.match(announcement,/Damage\s+0\/13\s+13\s+—/);assert.match(announcement,/Minimum entry level has not been verified/);assert.match(announcement,/Recommended level 60/);assert.match(announcement,/Announced content/);assert(announcement.length<=2000);assert.equal(announcement.trimEnd().split('\n').at(-1),'Tracker event: '+event.id);
  assert.equal(eventGuideLines({}).length,0);
});

test('live raids and optional routes survive planning, saving and Discord formatting',()=>{
  const {templates}=eventTemplateCatalogue(),lookup=id=>templates.find(t=>t.id===id);
  const raids=templates.filter(t=>t.kind==='Raid');
  assert.deepEqual(raids.map(t=>[t.id,t.status,t.capacity]),[['barrow-deeps','available',10],['hyjal-summit','available',20],['onyxias-lair','available',40]]);
  assert.match(lookup('barrow-deeps').access,/Brooch of the Wardens/);
  assert.match(lookup('onyxias-lair').access,/Every raider.*Drakefire Amulet/);
  assert.equal(lookup('deadmines').minimum_level,10);
  assert.equal(lookup('deadmines').recommended_level.min,17);
  assert.equal(lookup('maraudon').minimum_level,null);
  assert.match(lookup('blackrock-depths').entry_note,/disagree/);
  assert.match(lookup('maraudon-princess').access,/Scepter/);
  assert.match(lookup('blackrock-depths-prison').access,/Prison Cell Key/);
  for(const t of templates){
    const saved=eventTemplateSettings({template_id:t.id,access:'arbitrary client note',minimum_level_status:'verified'});
    const guide=eventTemplateGuidance({template_json:JSON.stringify(saved.template_guidance)});
    assert.equal(guide.access,t.access);assert.equal(guide.minimum_level_status,t.minimum_level_status);
    assert.equal(guide.route_of,t.route_of);
    if(t.route_of){
      const parent=lookup(t.route_of);assert(parent);
      assert.deepEqual(t.role_limits,parent.role_limits);assert.deepEqual(t.recommended_level,parent.recommended_level);
      assert.equal(t.minimum_level,parent.minimum_level);assert.equal(t.capacity,parent.capacity);
    }
    const lines=eventGuideLines({template_guidance:guide}).join('\n');
    if(t.access)assert(lines.includes(t.access));
    assert.doesNotMatch(lines,/Announced content|not open as of/);
  }
});
test('pre-launch raid plans display current access while retaining custom settings',()=>{
  const prior={...template,id:'onyxias-lair',notes:'Announced to unlock on 9 December 2026',minimum_level:57,minimum_level_source:'member',minimum_level_status:'guide'};
  const event={template_json:JSON.stringify(prior)};
  const display=eventTemplateGuidance(event);
  assert.equal(display.status,'available');assert.equal(display.minimum_level,57);assert.equal(display.capacity,20);
  assert.equal(display.minimum_level_source,'member');assert.match(display.access,/Drakefire Amulet/);
  assert.doesNotMatch(eventGuideLines(event).join(' '),/Announced/);
  assert.equal(event.template_json,JSON.stringify(prior));
});

import {availabilityRoute,resolvePoll,pollEventStatement} from '../src/availability.mjs';
import {weeklyEdition,storyGroups} from '../src/newspaper.mjs';

const pollPath='/api/availability-polls';
const slots=()=>[3,4].map(n=>new Date(Math.floor(Date.now()/60000)*60000+n*86400000).toISOString());
async function pollFixture(){
  const f=await fixture(),[host,guest,other]=f.users;
  const vote=(u,data)=>availabilityRoute(u.request(pollPath,data),f.env);
  const create={action:'create',character_id:host.character,title:'A fictional poll',template_id:'deadmines',slots:slots()};
  const {id}=await vote(host,create);
  return {...f,host,guest,other,vote,create,id};
}
test('availability is one editable response per guild account and never a signup',async()=>{
  const {DB,host,guest,other,vote,create,id}=await pollFixture();
  const ballot={action:'vote',poll_id:id,character_id:guest.character,choices:create.slots};
  await vote(guest,ballot);
  const [result]=(await vote(host)).polls;
  assert.deepEqual(result.slots.map(s=>s.names.length),[1,1]);
  assert.equal(result.own,true);assert.equal(result.responses,1);
  assert.ok(!JSON.stringify(result).includes(guest.id));
  await vote(guest,{...ballot,choices:[]});
  const [updated]=(await vote(guest)).polls;
  assert.equal(updated.responses,1);assert.equal(updated.unavailable.length,1);assert.deepEqual(updated.mine.choices,[]);
  assert.equal(updated.can_close,false);
  await assert.rejects(vote(other,ballot),{status:403});
  await assert.rejects(vote(guest,{...ballot,choices:[new Date().toISOString()]}));
  await assert.rejects(vote(guest,{...ballot,choices:[create.slots[0],create.slots[0]]}));
  await assert.rejects(vote(guest,{action:'close',poll_id:id}),{status:403});
  DB.raw.prepare('DELETE FROM character_links WHERE user_id=?').run(guest.id);
  assert.equal((await vote(host)).polls[0].responses,0);
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM event_signups').get().n,0);
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM discord_outbox').get().n,0);
});
test('a host schedules exactly one future option, retaining trusted event type, capacity and host',async()=>{
  const {DB,env,host,guest,vote,create,id}=await pollFixture();
  const plan={poll_id:id,starts_at:create.slots[0],character_id:guest.character,capacity:30,kind:'Raid',title:'Bad override'};
  const schedule=(u,body)=>mutateHall(u.request('/api/hall/events',body),env);
  await assert.rejects(schedule(guest,plan),{status:403});
  await assert.rejects(schedule(host,{...plan,starts_at:new Date().toISOString()}));
  await schedule(host,plan);
  const saved=DB.raw.prepare('SELECT * FROM events').get();
  assert.equal(saved.title,create.title);assert.equal(saved.character_id,host.character);
  assert.equal(saved.template_id,'deadmines');assert.equal(saved.capacity,5);assert.equal(saved.kind,'Dungeon');
  assert.equal(saved.starts_at,plan.starts_at);
  assert.deepEqual((await vote(host)).polls,[]);
  await assert.rejects(schedule(host,plan),{status:409});
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM events').get().n,1);
});
test('poll writes enforce membership, CSRF, time bounds, quota and concurrent closure',async()=>{
  const {DB,env,host,guest,vote,create,id}=await pollFixture();
  const invalid=host.request(pollPath,create);invalid.headers.delete('X-CSRF-Token');
  await assert.rejects(availabilityRoute(invalid,env),{status:403});
  await assert.rejects(availabilityRoute(new Request(ORIGIN+pollPath),env),{status:401});
  for(const bad of [[create.slots[0]],Array(9).fill(create.slots[0]),[create.slots[0],create.slots[0]],[create.slots[0],new Date(0).toISOString()]]){
    await assert.rejects(vote(host,{...create,slots:bad}));
  }
  for(let n=0;n<4;n++)await vote(host,create);
  await assert.rejects(vote(host,create),{status:429});
  const plan=await resolvePoll(env,host,{poll_id:id,starts_at:create.slots[0]});
  await vote(host,{action:'close',poll_id:id});
  await assert.rejects(vote(guest,{action:'vote',poll_id:id,character_id:guest.character,choices:[]}),{status:409});
  const insert=DB.prepare("INSERT INTO events(id,owner_id,character_id,title,kind,starts_at,capacity,created_at) VALUES('fake',?,?,?,'Dungeon',?,5,?)").bind(host.id,host.character,plan.title,plan.starts_at,new Date().toISOString());
  await assert.rejects(DB.batch([insert,pollEventStatement(env,plan,'fake')]),/NOT NULL/);
  assert.equal(DB.raw.prepare('SELECT COUNT(*) n FROM events').get().n,0);
});
test('the newspaper uses Monday UTC, counts beyond the feed, isolates private fields and omits cancelled dates',async()=>{
  const {DB,env,users:[host]}=await fixture(),now=Date.parse('2026-12-19T08:00:00Z');
  const add=DB.raw.prepare("INSERT INTO activity VALUES(?,101,?,'Test Character reached level 22','Previously observed at level 21',?)");
  for(let n=0;n<125;n++)add.run(String(n),'level','2026-12-14T00:00:00.000Z');
  add.run('prior','joined','2026-12-13T23:59:59.999Z');add.run('later','skill','2026-12-19T08:00:01.000Z');
  for(const status of ['open','cancelled'])DB.raw.prepare("INSERT INTO events(id,owner_id,character_id,title,kind,starts_at,capacity,created_at,status) VALUES(?,?,101,?,'Dungeon','2026-12-20T13:00:00.000Z',5,'2026-12-15',?)").run(status,host.id,status,status);
  for(const status of ['open','complete'])DB.raw.prepare("INSERT INTO requests(id,kind,owner_id,character_id,item_name,quantity,notes,status,created_at,updated_at) VALUES(?,'craft',?,101,'Linen Bag',3,'private memo',?,'2026-12-14','2026-12-15T00:00:00.000Z')").run(status,host.id,status);
  const issue=await weeklyEdition(env,null,now);
  assert.equal(issue.start,'2026-12-14T00:00:00.000Z');assert.equal(issue.sections.level.total,125);
  assert.equal(issue.sections.level.stories.length,1);assert.equal(issue.sections.level.characters,1);assert.equal(issue.sections.joined.total,0);
  assert.equal(issue.sections.skill.total,0);assert.equal(issue.diary.length,1);
  assert.equal(issue.crafts.total,1);assert.equal(issue.crafts.items[0].quantity,3);
  assert.doesNotMatch(JSON.stringify(issue),/private memo|cancelled|fixture-user/);
  const old=await weeklyEdition(env,'1',now);assert.equal(old.sections.joined.total,1);assert.equal(old.sections.level.total,0);
  await assert.rejects(weeklyEdition(env,'13',now));await assert.rejects(weeklyEdition(env,'-1',now));
});

test('the weekly paper combines repeat observations and keeps each character and profession separate',()=>{
  const row=(kind,title,detail='',character_id=101)=>({character_id,kind,title,detail,observed_at:'2026-12-14T12:00:00Z',total:3});
  const s=storyGroups([
    row('level','Rowan reached level 24','Previously observed at level 23 · Blizzard guild roster'),
    row('level','Rowan reached level 23','Previously observed at level 19'),
    row('level','Sable reached level 12','Previously observed at level 11',102),
    row('joined','Sable was verified in the guild','',102),row('joined','Sable appeared in the guild roster','',102),
    row('recipe','2 new First Aid recipes observed for Rowan','Silk Bandage, Heavy Silk Bandage'),
    row('recipe','1 new First Aid recipe observed for Rowan','Silk Bandage'),
    row('skill','Rowan improved First Aid','21 → 31 / 75'),
    row('skill','Rowan improved First Aid','15 → 21 / 75'),
    row('skill','Rowan improved Cooking','15 → 24 / 75')
  ]);
  assert.equal(s.level.characters,2);assert.equal(s.level.stories[0].from,19);assert.equal(s.level.stories[0].to,24);
  assert.deepEqual(s.joined.stories.map(x=>x.name),['Sable']);
  assert.equal(s.skill.stories.length,2);assert.equal(s.skill.stories[0].from,15);
  assert.deepEqual(s.recipe.stories[0].items,['Silk Bandage','Heavy Silk Bandage']);
  assert.doesNotMatch(JSON.stringify(s),/character_id|Previously observed|verified in the guild/);
});
