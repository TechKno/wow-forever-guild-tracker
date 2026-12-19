import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function helpers(){
  const window={};
  vm.runInNewContext(readFileSync(new URL('../public/event-suggestions.js',import.meta.url),'utf8'),{
    window,document:{addEventListener(){}},escapeHTML:s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;')
  });
  return window.GuildEventSuggestions;
}
const char=(id,primary,...other)=>({id,name:'Adventurer '+id,level:22,preferred_roles:[primary,...other],primary_role:primary});
const player=(...characters)=>({characters,display_name:'<player>'});
const event=()=>({id:'one',kind:'Dungeon',can_edit:true,starts_at:'2027-05-12T11:00:00Z',duration_minutes:90,status:'open',template_guidance:{minimum_level:15},role_limits:{Tank:1,Healer:1,Damage:3},capacity:5,signups:[],waitlist:[]});

test('personal suggestions use available saved roles, including additional roles, without claiming a place',()=>{
  const {advice}=helpers(),e=event(),c=char(1,'Healer','Damage');
  assert.match(advice(e,c),/Use Healer/);
  e.signups.push({role:'Healer'});
  assert.match(advice(e,c),/Use Damage/);
  e.waitlist=[{roles:['Damage']}];assert.match(advice(e,c),/waiting list/);
  assert.equal(e.signups.length,1);
  e.signups[0].own=true;assert.equal(advice(e,c),'');
});
test('organiser matches are unique across alts, avoid occupied players and respect level guidance',()=>{
  const {picks,organiser}=helpers(),e=event();
  const hall={events:[e],people:[player(char(1,'Tank'),char(2,'Healer')),player(char(3,'Tank')),
    player(char(4,'Damage'),char(5,'Damage')),player(char(6,'Healer'),char(7,'Damage')),
    player({...char(8,'Damage'),level:9}),player(char(9,'Healer','Damage')),player(char(10,'Damage'))]};
  e.signups=[{character_id:4,role:'Damage'}];e.waitlist=[{character_id:6,role:'Damage'}];
  hall.events.push({...e,id:'other',signups:[{character_id:10,role:'Tank'}]});
  const first=picks(e,hall);assert.equal(first.slots.Damage,0);
  e.waitlist[0].role='Social';
  const {chosen}=picks(e,hall);
  assert.equal(new Set(chosen.map(c=>c.player)).size,chosen.length);
  assert.equal(chosen.length,3);
  assert.ok(chosen.some(c=>c.character.id===2&&c.role==='Healer'));
  assert.ok(chosen.some(c=>c.character.id===9&&c.role==='Damage'));
  assert.ok(chosen.every(c=>![4,5,6,7,8,10].includes(c.character.id)));
  assert.doesNotMatch(organiser(e,hall),/<player>/);
  assert.match(organiser(e,hall),/&lt;player&gt;/);
  e.can_edit=false;assert.equal(organiser(e,hall),'');
});
