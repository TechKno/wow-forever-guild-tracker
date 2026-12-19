import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {digest,ORIGIN,random} from '../src/auth.mjs';
import {craftPlanningRoute} from '../src/craft-planning.mjs';

async function fixture(){
  const db=new DatabaseSync(':memory:');
  const folder=new URL('../migrations/',import.meta.url);
  for(const file of readdirSync(folder).filter(n=>n.endsWith('.sql')).sort()){
    db.exec(readFileSync(new URL(file,folder),'utf8'));
  }
  db.exec("UPDATE sync SET published='ready' WHERE id=1");
  const DB={prepare(sql,args=[]){
    const statement=db.prepare(sql);
    return {
      bind(...values){return DB.prepare(sql,values);},
      async first(){return statement.get(...args);},
      async all(){return {results:statement.all(...args)};},
      async run(){return {meta:statement.run(...args)};}
    };
  }};
  const now=new Date().toISOString(),epoch=Math.floor(Date.now()/1000);
  async function login(id,name){
    const uid='id-'+id,token=random(),csrf=random();
    db.prepare('INSERT INTO membership VALUES(?,?,?,?)').run('ready',name,id,JSON.stringify({id,name}));
    db.prepare("INSERT INTO users VALUES(?,?,?,'verified',?,?,?)").run(uid,'sub-'+id,id,epoch,now,now);
    db.prepare('INSERT INTO character_links(character_id,user_id,verified_at) VALUES(?,?,?)').run(id,uid,now);
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(await digest(token),uid,csrf,epoch+120);
    return (body,headers={})=>craftPlanningRoute(new Request(ORIGIN+'/api/craft-planning',{
      method:body?'POST':'GET',headers:{Cookie:'__Host-wv_session='+token,Origin:ORIGIN,'Content-Type':'application/json','X-CSRF-Token':csrf,...headers},
      body:JSON.stringify(body)
    }),{DB});
  }
  const a=await login(11,'A'),b=await login(12,'B'),c=await login(13,'C');
  const materials=JSON.stringify({status:'verified',shopping_list:[{id:100,name:'Bar',quantity:6}]});
  db.prepare("INSERT INTO requests(id,kind,owner_id,character_id,item_name,quantity,created_at,updated_at,materials_json) VALUES('order','craft','id-11',11,'Widget',3,?,?,?)").run(now,now,materials);
  return {db,a,b,c};
}

const pledge={request_id:'order',item_id:100,character_id:12,quantity:4};
const status=code=>error=>error.status===code;

test('pledges are scoped to a verified sender with CSRF, current membership and an active verified list',async()=>{
  const {db,b}=await fixture();
  await assert.rejects(b(undefined,{Cookie:''}),status(401));
  await assert.rejects(b(pledge,{'X-CSRF-Token':'bad'}),status(403));
  await assert.rejects(b(pledge,{Origin:'https://example.org'}),status(403));
  await assert.rejects(b({...pledge,character_id:11}),status(403));
  for(const quantity of [-1,1.5,'5',null])await assert.rejects(b({...pledge,quantity}),status(400));
  await assert.rejects(b({...pledge,item_id:101}),status(409));
  db.exec("UPDATE requests SET kind='learn'");
  await assert.rejects(b(pledge),status(409));
  db.exec("UPDATE requests SET kind='craft', materials_json=json_set(materials_json,'$.status','member_provided')");
  await assert.rejects(b(pledge),status(409));
  db.exec("DELETE FROM membership WHERE character_id=12");
  await assert.rejects(b(),status(403));
});

test('request quantities are already totals, promises replace previous totals and only owners can withdraw',async()=>{
  const {db,a,b,c}=await fixture();
  db.exec("UPDATE requests SET status='claimed'");
  const own=await b(pledge);
  assert.equal(own.contributions[0].own_character_id,12);
  assert.equal((await b(pledge)).contributions.length,1);
  const other=(await a()).contributions[0];
  assert.equal(other.character_name,'B');
  assert.equal(other.own_character_id,null);
  assert.equal(other.user_id,undefined);
  await c({...pledge,quantity:0});
  assert.equal((await a()).contributions.length,1);
  await assert.rejects(c({...pledge,character_id:13,quantity:3}),status(409));
  await c({...pledge,character_id:13,quantity:2});
  await assert.rejects(b({...pledge,quantity:5}),status(409));
  await b({...pledge,quantity:0});
  const left=(await a()).contributions;
  assert.equal(left.length,1);
  assert.equal(left[0].character_name,'C');
  db.exec("UPDATE requests SET status='complete'");
  assert.equal(db.prepare('SELECT count(*) n FROM craft_contributions').get().n,0);
  await assert.rejects(b(pledge),status(409));
});

test('simultaneous pledges cannot overfill an order and a departure frees capacity',async()=>{
  const {db,a,b,c}=await fixture();
  const results=await Promise.allSettled([b(pledge),c({...pledge,character_id:13})]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(results.find(x=>x.status==='rejected').reason.status,409);
  const donor=db.prepare('SELECT character_id FROM craft_contributions').get().character_id;
  db.prepare('DELETE FROM membership WHERE character_id=?').run(donor);
  assert.equal((await a()).contributions.length,0);
  await a({...pledge,character_id:11,quantity:6});
  db.exec("UPDATE requests SET status='cancelled'");
  assert.equal((await a()).contributions.length,0);
});

test('relinking preserves current pledges and cannot revive ones replaced during a lapse',async()=>{
  const {db,a,b}=await fixture();
  await b(pledge);
  const remove=()=>db.exec("DELETE FROM character_links WHERE character_id=12");
  const relink=()=>db.exec("INSERT INTO character_links(character_id,user_id,verified_at) VALUES(12,'id-12','now')");
  remove();relink();
  assert.equal((await a()).contributions[0].quantity,4);
  remove();
  await a({...pledge,character_id:11,quantity:6});
  relink();
  assert.equal((await a()).contributions.length,1);
  db.exec("INSERT INTO membership_departures VALUES(11,'a','now')");
  assert.equal((await b()).contributions.length,0);
});

function browser(){
  const nodes=new Map();
  function node(id){
    if(!nodes.has(id))nodes.set(id,{
      id,value:'',dataset:{},open:false,addEventListener(type,listener){this[type]=listener;},
      after(){},prepend(){},querySelector:()=>node('test'),querySelectorAll:()=>[],replaceChildren(){this.innerHTML='';}
    });
    return nodes.get(id);
  }
  const window=node('window');
  const document={createElement:tag=>node(tag),getElementById:node};
  const recipes=[{id:20,name:'Leather',profession:'Leatherworking',crafters:[]},
    {id:21,name:'Bolt of Linen Cloth',profession:'Tailoring',crafters:[{name:'A',stale:true}]}];
  const ctx={document,window,recipes,catalogueRecipes:recipes,catalogueObservedAt:'today',members:[],
    recipeBindingData:new Map(),itemBindingWarning:()=>'',escapeHTML:String,date:String,recipeSearchText:s=>String(s).toLowerCase()};
  const script=readFileSync(new URL('../public/craft-planning.js',import.meta.url),'utf8');
  runInNewContext(script,ctx);
  window['guild-member']({detail:{verified:true,user_id:'one',characters:[]}});
  return {node,window,ctx};
}
test('missing directory separates catalogue gaps and stale-only evidence, with source links',()=>{
  const {node}=browser();
  node('cp-filter').value='missing';node('cp-directory').open=true;
  node('cp-directory').toggle();
  assert.match(node('cp-guides').innerHTML,/No known crafter/);
  assert.doesNotMatch(node('cp-guides').innerHTML,/Linen/);
  assert.match(node('cp-guides').innerHTML,/Learning source unconfirmed/);
  node('cp-filter').value='stale';
  node('cp-directory').toggle();
  assert.match(node('cp-guides').innerHTML,/Only older reports/);
  assert.match(node('cp-guides').innerHTML,/wow-professions.com\/forever\/tailoring/);
});
test('levelling plans from current skill to goal with one batch per craft and no assumed materials',()=>{
  const {node}=browser();
  node('cp-level').open=true;node('cp-level').toggle();
  node('div').input({target:{id:'cp-prof',value:'Tailoring',closest:()=>false}});
  node('cp-skill').valueAsNumber=27;node('cp-target').valueAsNumber=35;
  node('div').input({target:{id:'cp-skill',closest:()=>false}});
  const steps=node('cp-steps').innerHTML;
  assert.match(steps,/Bolt of Linen Cloth/);
  assert.match(steps,/value="3" required/);
  assert.match(steps,/Linen Belt/);
  assert.match(steps,/Recipe unavailable/);
  assert.doesNotMatch(steps,/Woolen/);
});

test('shopping list sums order snapshots by item ID, subtracts pledges and keeps manual notes separate',async()=>{
  const {node,window,ctx}=browser();
  const request={kind:'craft',status:'open',character_name:'A',item_name:'Boots',quantity:4,own:true,
    materials:{status:'verified',shopping_list:[{id:7,name:'Leather',quantity:4}]}};
  window.GuildAccess={check:()=>false};
  ctx.fetch=async()=>({ok:true,json:async()=>({contributions:[{request_id:'one',item_id:7,quantity:3}]})});
  window['guild-hall-data']({detail:{requests:[{...request,id:'one'},{...request,id:'two'},
    {...request,id:'closed',status:'complete'},
    {...request,id:'three',materials:{status:'member_provided',manual:'Bring some thread'}}]}});
  node('details').open=true;node('details').toggle();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(node('cp-list').innerHTML,/5 × Leather/);
  assert.match(node('cp-list').innerHTML,/8 required · 3 promised/);
  assert.match(node('cp-list').innerHTML,/Bring some thread/);
  assert.match(node('cp-donations').innerHTML,/data-cp-request="one"/);
  assert.doesNotMatch(node('cp-donations').innerHTML,/data-request=/);
  window['guild-access-reset']();
  assert.equal(node('cp-list').innerHTML,'');
});
