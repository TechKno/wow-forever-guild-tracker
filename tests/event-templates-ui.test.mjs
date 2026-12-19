import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/event-templates.js',import.meta.url),'utf8'),css=readFileSync(new URL('../public/event-templates.css',import.meta.url),'utf8'),hall=readFileSync(new URL('../public/hall.js',import.meta.url),'utf8');
const clean=value=>JSON.parse(JSON.stringify(value));
const template=(id='fictional-caverns',extra={})=>({id,name:'Fictional Caverns',kind:'Dungeon',capacity:5,role_limits:{Tank:1,Healer:1,Damage:3},minimum_level:null,recommended_level:{min:17,max:26},location:'Fictional Coast',duration_minutes:120,status:'available',capacity_status:'verified',minimum_level_status:'unverified',recommended_level_status:'guide',role_status:'suggested',notes:'A fictional planning fixture.',sources:[{title:'Fixture source',url:'https://example.com/guide'}],...extra});
const member=extra=>({verified:true,user_id:'template-owner',csrf:'template-csrf',...extra});
function fixture(){
  const calls=[],composes=[],listeners=new Map(),hostListeners=new Map(),optionListeners=new Map(),formListeners=new Map();
  const state={catalogue:{schema_version:1,checked_at:'2026-11-09T10:00:00Z',game:'World of Warcraft Forever',templates:[template(),template('fictional-raid',{name:'Fictional Citadel',kind:'Raid',capacity:20,role_limits:{Tank:2,Healer:4,Damage:14},recommended_level:{min:60,max:60},capacity_status:'unverified',status:'announced'})],note:'Planning defaults; recommended levels do not establish entry requirements.'},failure:false,delay:null,visible:false};
  const control=(name,value)=>({name,value,checked:false,disabled:false,focus(){this.focused=true;}}),form={elements:Object.fromEntries(Object.entries({title:'A custom draft',kind:'Dungeon',capacity:'5',character_id:'77',starts_at:'2026-11-10T21:00',duration_minutes:'90',location:'A meeting place',description:'Keep this description'}).map(([key,value])=>[key,control(key,value)])),addEventListener(type,fn){formListeners.set(type,fn);}};
  const searchNode={focus(){},setSelectionRange(){}},host={innerHTML:'',addEventListener(type,fn){hostListeners.set(type,fn);},querySelector(){return searchNode;}},summary={innerHTML:''},generated=new Set();
  let optionHTML='';const options={get innerHTML(){return optionHTML;},set innerHTML(value){optionHTML=value;for(const name of generated)delete form.elements[name];generated.clear();for(const tag of value.match(/<input\b[^>]*>/g)||[]){const name=tag.match(/\bname="([^"]+)"/)?.[1];if(!name)continue;const input=control(name,tag.match(/\bvalue="([^"]*)"/)?.[1]||'');input.checked=/\bchecked(?:\s|>)/.test(tag);input.disabled=/\bdisabled(?:\s|>)/.test(tag);form.elements[name]=input;generated.add(name);}},addEventListener(type,fn){optionListeners.set(type,fn);},querySelector(selector){return selector==='.event-plan-summary'?summary:null;}};
  const window={addEventListener(type,fn){listeners.set(type,fn);},GuildHall:{compose(value){composes.push(value);}},GuildAccess:{check(response,result){return response.status===401||result?.access_required===true;}}};
  const context=vm.createContext({window,URL,document:{getElementById(id){return id==='event-templates'?host:id==='event-template-options'?options:id==='event-form'?form:id==='hall-events'?{hidden:!state.visible}:null;}},async fetch(path,options){calls.push({path,options});if(state.delay)await state.delay;if(state.failure)throw Error('private-detail');return {ok:true,status:200,json:async()=>clean(state.catalogue)};}});
  vm.runInContext(source,context);const flush=()=>new Promise(resolve=>setImmediate(resolve));
  return {api:window.GuildEventTemplates,host,options,form,state,calls,composes,async emit(type,detail){listeners.get(type)?.({detail});await flush();},async choose(id){hostListeners.get('click')({target:{closest(selector){return selector==='[data-event-template]'?{dataset:{eventTemplate:id}}:null;}}});await flush();},async action(action){hostListeners.get('click')({target:{closest(selector){return selector==='[data-event-template-action]'?{dataset:{eventTemplateAction:action}}:null;}}});await flush();},async search(value){hostListeners.get('input')({target:{value,selectionStart:value.length,matches(selector){return selector==='[data-event-template-search]';}}});await flush();},async filter(value){hostListeners.get('change')({target:{value,matches(selector){return selector==='[data-event-template-kind]';}}});await flush();},change(name,value){const target=form.elements[name];if(typeof value==='boolean')target.checked=value;else target.value=value;formListeners.get('change')({target});},custom(){optionListeners.get('click')({target:{closest(){return {};}}});},flush};
}

test('adventure catalogue is member gated, read only and avoids repeated background requests',async()=>{
  const p=fixture();await p.api.load();assert.equal(p.calls.length,0);assert.match(p.host.innerHTML,/Sign in as a verified guild member/);await p.emit('guild-member',member());await p.api.load();assert.equal(p.calls.length,1);assert.equal(p.calls[0].path,'/api/event-templates');assert.equal(p.calls[0].options.cache,'no-store');assert.match(p.host.innerHTML,/Fictional Caverns/);assert.doesNotMatch(p.host.innerHTML,/template-owner|template-csrf/);await p.emit('guild-member',member());await p.api.load();assert.equal(p.calls.length,1);assert(p.calls.every(call=>!call.options.method));
});

test('cards distinguish unknown entry levels, guide ranges, estimated group sizes and future releases',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();assert.match(p.host.innerHTML,/Minimum entry level unverified/);assert.match(p.host.innerHTML,/Recommended levels 17–26 · guide/);assert.match(p.host.innerHTML,/Planning estimate · size unverified/);assert.match(p.host.innerHTML,/Coming later/);assert.match(p.host.innerHTML,/Suggested role balance/);assert.match(p.host.innerHTML,/Nothing is created until you submit/);assert.doesNotMatch(p.host.innerHTML,/Minimum entry level 17/);
});

test('search, type filter and load more work across the full catalogue without creating events',async()=>{
  const p=fixture();p.state.catalogue.templates=Array.from({length:9},(_,i)=>template('fictional-'+i,{name:'Cavern '+i,kind:i===8?'Raid':'Dungeon'}));await p.emit('guild-member',member());await p.api.load();assert.equal((p.host.innerHTML.match(/data-event-template="/g)||[]).length,3);await p.action('more');assert.equal((p.host.innerHTML.match(/data-event-template="/g)||[]).length,9);await p.search('Cavern 8');assert.equal((p.host.innerHTML.match(/data-event-template="/g)||[]).length,1);await p.search('');await p.filter('Raid');assert.match(p.host.innerHTML,/Cavern 8/);assert.doesNotMatch(p.host.innerHTML,/Cavern 0/);assert.equal(p.calls.length,1);
});

test('choosing a preset fills editable party settings while preserving the chosen host, date and description',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();await p.choose('fictional-raid');const f=p.form.elements;assert.equal(f.title.value,'Fictional Citadel');assert.equal(f.kind.value,'Raid');assert.equal(f.capacity.value,'20');assert.equal(f.character_id.value,'77');assert.equal(f.starts_at.value,'2026-11-10T21:00');assert.equal(f.description.value,'Keep this description');assert.equal(f.duration_minutes.value,'120');assert.equal(f.location.value,'Fictional Coast');assert.equal(f.template_role_limits.checked,true);assert.equal(f.template_tank.value,'2');assert.equal(f.template_healer.value,'4');assert.equal(f.template_damage.value,'14');assert.equal(f.minimum_level.value,'');assert.equal(f.template_level_min.value,'60');assert.equal(f.template_level_max.value,'60');assert.equal(f.starts_at.focused,true);assert.deepEqual(p.composes,['events']);assert.equal(p.calls.length,1);
  const data=p.api.read(p.form,{title:f.title.value,template_tank:'2',template_level_min:'60',character_id:'77'});assert.deepEqual(clean(data),{title:'Fictional Citadel',character_id:'77',template_id:'fictional-raid',role_limits:{Tank:2,Healer:4,Damage:14},minimum_level:null,recommended_level:{min:60,max:60}});
});

test('edited role counts must match event capacity and edited levels use complete ordered ranges',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();await p.choose('fictional-caverns');const f=p.form.elements;f.template_damage.value='4';assert.throws(()=>p.api.read(),/add up to the total/);f.capacity.value='6';assert.equal(p.api.read().role_limits.Damage,4);f.template_tank.value='1.5';assert.throws(()=>p.api.read(),/whole numbers/);f.template_tank.value='1';f.template_level_max.value='';assert.throws(()=>p.api.read(),/both ends/);f.template_level_max.value='16';assert.throws(()=>p.api.read(),/lower level first/);f.template_level_max.value='30';f.minimum_level.value='101';assert.throws(()=>p.api.read(),/levels from 1 to 100/);f.minimum_level.value='10';assert.equal(p.api.read().minimum_level,10);
});

test('custom plans and noncombat events omit custom role limits, with old five-person defaults explained',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();await p.choose('fictional-caverns');p.custom();assert.equal(p.api.read().template_id,null);assert.equal(p.form.elements.template_level_min.value,'17');p.change('kind','Roleplay');assert.equal(p.form.elements.template_role_limits.checked,false);assert.equal(p.form.elements.template_tank.disabled,true);assert(!Object.hasOwn(p.api.read(p.form,{role_limits:'bad'}),'role_limits'));assert.match(p.options.innerHTML,/Five-person dungeons use one tank, one healer and three damage/);p.api.afterReset();assert.equal(p.form.elements.template_id.value,'');assert.equal(p.form.elements.template_level_min.value,'');assert.equal(p.form.elements.template_role_limits.checked,false);
});

test('untrusted guide names and notes are escaped and source links require HTTPS without embedded credentials',async()=>{
  const p=fixture();p.state.catalogue.templates=[template('safe-id',{name:'<img src=x onerror=bad()>',notes:'<script>bad</script>',sources:[{title:'Unsafe',url:'javascript:alert(1)'},{title:'Credentials',url:'https://user:pass@example.com/'},{title:'<svg>',url:'https://example.com/source'}]})];await p.emit('guild-member',member());await p.api.load();assert.match(p.host.innerHTML,/&lt;img src=x onerror=bad\(\)&gt;/);assert.match(p.host.innerHTML,/&lt;script&gt;bad&lt;\/script&gt;/);assert.match(p.host.innerHTML,/&lt;svg&gt;/);assert.doesNotMatch(p.host.innerHTML,/<script>|<svg>|javascript:|user:pass/);
});

test('catalogue failures keep a previously loaded guide and never expose provider errors',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();p.state.failure=true;await p.api.load(true);assert.match(p.host.innerHTML,/Fictional Caverns/);assert.match(p.host.innerHTML,/latest guide could not be loaded/);assert.doesNotMatch(p.host.innerHTML,/private-detail/);
});

test('access loss and account changes clear cached guide selections and delayed responses cannot restore them',async()=>{
  const p=fixture();await p.emit('guild-member',member());await p.api.load();await p.choose('fictional-caverns');let release;p.state.delay=new Promise(resolve=>release=resolve);const loading=p.api.load(true);await p.emit('guild-access-reset');assert.doesNotMatch(p.host.innerHTML,/Fictional Caverns/);assert.equal(p.options.innerHTML,'');release();await loading;assert.doesNotMatch(p.host.innerHTML,/Fictional Caverns/);p.state.delay=null;await p.emit('guild-member',member({user_id:'second-owner',csrf:'second-csrf'}));assert.equal(p.form.elements.template_id.value,'');assert.equal(p.form.elements.template_level_min.value,'');
});

test('saved event guidance displays host changes and keeps legacy events free of invented requirements',()=>{
  const p=fixture();assert.equal(p.api.eventGuidance({title:'Legacy event'}),'');const html=p.api.eventGuidance({template_guidance:template('edited',{name:'<script>event</script>',minimum_level:10,minimum_level_status:'guide',minimum_level_source:'member',recommended_level_source:'catalogue',level_guide_source:'member',notes:'Bring the attunement item.'})});assert.match(html,/Minimum entry level 10 · host guidance/);assert.match(html,/Recommended levels 17–26 · guide/);assert.match(html,/Edited level values are host guidance/);assert.match(html,/do not block sign-ups/);assert.match(html,/&lt;script&gt;event&lt;\/script&gt;/);assert.match(html,/Bring the attunement item/);assert.match(html,/Notes &amp; sources/);assert.match(html,/https:\/\/example.com\/guide/);assert.doesNotMatch(html,/<script>/);
});

test('selected composer guidance retains attunement notes and safe sources without altering the member description',async()=>{
  const p=fixture();p.state.catalogue.templates[0].notes='Bring the attunement item.';await p.emit('guild-member',member());await p.api.load();await p.choose('fictional-caverns');assert.match(p.options.innerHTML,/event-plan-evidence/);assert.match(p.options.innerHTML,/Bring the attunement item/);assert.match(p.options.innerHTML,/https:\/\/example.com\/guide/);assert.equal(p.form.elements.description.value,'Keep this description');
});

test('event composer integration serializes editable plans, resets after success and offers combat-only raid roles',()=>{
  assert.match(hall,/if\(tab==='events'\)window\.GuildEventTemplates\?\.load\(\)/);assert.match(hall,/GuildEventTemplates\?\.read\(form,data\)/);assert.match(hall,/if\(kind==='events'\)window\.GuildEventTemplates\?\.afterReset\(\)/);assert.match(hall,/\['Dungeon','Raid'\]\.includes\(event.kind\)/);assert.match(hall,/GuildEventTemplates\?\.eventGuidance\(event\)/);assert.match(css,/@media\(max-width:480px\)/);assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);assert.match(css,/prefers-reduced-motion/);
});

test('signup advice distinguishes levels, unknown data and access without certifying an attunement',()=>{
  const {levelFit,readiness}=fixture().api;
  const plan=template('guided',{minimum_level:10,minimum_level_status:'guide',access:'Collect a key'});
  for(const [current,tone] of [[null,'unknown'],[9,'below'],[10,'caution'],[17,'ready'],[26,'ready'],[27,'above']])
    assert.equal(levelFit(plan,{level:current}).tone,tone);
  assert.equal(levelFit(null,{level:10}),null);
  assert.match(readiness(plan,{level:18,name:'<img>'}),/Keys and quest progress are not checked/);
  assert.doesNotMatch(readiness(plan,{level:18,name:'<img>'}),/<img>/);
  assert.match(readiness({...plan,minimum_level_source:'member'},{level:8}),/host minimum/);
  assert.match(readiness({...plan,minimum_level:null},{level:18}),/Entry minimum unverified/);
});
test('route and key search shows safe guide text and distinguishes a community minimum from the host',async()=>{
  const p=fixture();
  p.state.catalogue.templates=[template('blackrock-depths-key',{name:'Blackrock Depths · Shadowforge Key',route_of:'blackrock-depths',access:'Key run <unsafe>',entry_note:'Check before the trip',minimum_level:10,minimum_level_status:'guide'})];
  await p.emit('guild-member',member());await p.api.load();await p.search('BRD key');
  assert.match(p.host.innerHTML,/Shadowforge Key/);assert.match(p.host.innerHTML,/community guide/);
  assert.match(p.host.innerHTML,/&lt;unsafe&gt;/);assert.doesNotMatch(p.host.innerHTML,/<unsafe>/);
  await p.choose('blackrock-depths-key');assert.equal(p.form.elements.minimum_level.value,'10');
  assert.match(p.options.innerHTML,/Check before the trip/);
});
