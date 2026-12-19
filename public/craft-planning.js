'use strict';
(()=>{
  const byId=id=>document.getElementById(id);
  const book=byId('recipes'),workbench=byId('hall-craft');
  if(!book||!workbench)return;
  const esc=escapeHTML;
  const selection=(value,name,selected)=>`<option value="${esc(value)}" ${String(value)===String(selected)?'selected':''}>${esc(name)}</option>`;
  const link=(href,label)=>`<a href="${esc(href)}" rel="noreferrer noopener" target="_blank">${esc(label)} ↗</a>`;
  const normal=value=>recipeSearchText(value).replace(/[^a-z0-9]/g,'');
  const inStock=recipe=>recipe.crafters?.length>0;
  const binding=recipe=>itemBindingWarning(recipeBindingData.get(recipe?.id)?.binding||recipe?.output?.binding);
  let member=null,orders=[],contributions=[],version=0,planVersion=0,demo=false;
  let selected=null,orderId='',donorId=0,profession='',playerId=0,skill=1,target=25,limit=12;
  let loaded=false,saving=false;

  // Selected milestones from each linked WoW Forever guide. The start of a band
  // is a planning recommendation, not the recipe's minimum skill or a guaranteed gain.
  const routes={
    Alchemy:[[1,'Elixir of Minor Force'],[11,'Elixir of Minor Defense'],[56,'Minor Mana Potion'],[70,'Elixir of Minor Fortitude'],[90,'Elixir of Wisdom'],[120,'Lesser Mana Potion'],[130,'Fire Oil'],[150,'Elixir of Fire Power'],[166,'Mana Potion'],[195,'Nature Protection Potion'],[235,'Elixir of Greater Intellect'],[240,'Elixir of Greater Agility'],[250,'Stonescale Oil'],[260,'Elixir of Greater Agility'],[265,'Elixir of Greater Defense']],
    Blacksmithing:[[1,'Rough Sharpening Stone'],[25,'Rough Grinding Stone'],[75,'Coarse Grinding Stone'],[84,'Rough Bronze Leggings'],[95,'Patterned Bronze Bracers'],[100,'Heavy Grinding Stone'],[115,'Patterned Bronze Bracers'],[126,'Silvered Bronze Boots'],[136,'Silvered Bronze Gauntlets'],[140,'Green Iron Bracers'],[175,'Solid Grinding Stone'],[180,'Solid Sharpening Stone'],[185,'Golden Scale Bracers'],[195,'Mithril Plate Pants'],[210,'Heavy Mithril Axe'],[215,'Mithril Coif'],[225,'Dense Sharpening Stone'],[235,'Heavy Mithril Boots'],[240,'Imperial Plate Belt'],[245,'Imperial Plate Bracers'],[270,'Blessed Plate Belt']],
    Cooking:[[1,'Brilliant Smallfish'],[50,'Longjaw Mud Snapper'],[100,'Bristle Whisker Catfish'],[150,'Goblin Deviled Clams'],[175,'Roast Raptor'],[225,'Spotted Yellowtail'],[285,'Nightfin Soup']],
    Enchanting:[[1,'Runed Copper Rod'],[2,'Enchant Bracer - Inferior Stamina'],[21,'Enchant Chest - Inferior Stamina'],[85,'Enchant Bracer - Minor Stamina'],[100,'Enchant Cloak - Minor Protection'],[109,'Runed Silver Rod'],[110,'Greater Magic Wand'],[125,'Enchant Boots - Minor Stamina'],[150,'Runed Golden Rod'],[151,'Minor Mana Oil'],[165,'Enchant Boots - Lesser Agility'],[200,'Runed Truesilver Rod'],[201,'Lesser Wizard Oil'],[220,'Enchant Cloak - Greater Defense'],[225,'Enchant Gloves - Agility'],[250,'Lesser Mana Oil'],[270,'Enchant Shield - Greater Stamina'],[275,'Wizard Oil'],[295,'Enchant Shield - Greater Stamina'],[299,'Runed Arcanite Rod']],
    Engineering:[[1,'Rough Blasting Powder'],[35,'Handful of Copper Bolts'],[55,'Arclight Spanner'],[56,'Rough Copper Bomb'],[75,'Coarse Blasting Powder'],[93,'Coarse Dynamite'],[97,'Silver Contact'],[105,'Bronze Tube'],[125,'Heavy Blasting Powder'],[145,'Big Bronze Bomb'],[170,'Gyrochronatom'],[175,'Solid Blasting Powder'],[193,'Gyrochronatom'],[195,'Mithril Tube'],[200,'Unstable Trigger'],[215,'Mithril Casing'],[238,'Hi-Explosive Bomb'],[250,'Dense Blasting Powder'],[260,'Thorium Widget'],[285,'Thorium Tube']],
    'First Aid':[[1,'Linen Bandage'],[40,'Heavy Linen Bandage'],[80,'Wool Bandage'],[115,'Heavy Wool Bandage'],[150,'Silk Bandage'],[180,'Heavy Silk Bandage'],[210,'Mageweave Bandage'],[240,'Heavy Mageweave Bandage'],[260,'Runecloth Bandage'],[290,'Heavy Runecloth Bandage']],
    Leatherworking:[[1,'Light Leather'],[30,'Light Armor Kit'],[40,'Embossed Leather Gloves'],[70,'Embossed Leather Pants'],[80,'Cured Medium Hide'],[95,'Fine Leather Belt'],[105,'Dark Leather Belt'],[125,'Heavy Leather'],[130,'Cured Heavy Hide'],[143,"Hillman's Leather Gloves"],[150,'Barbaric Shoulders'],[165,'Guardian Gloves'],[175,'Thick Armor Kit'],[185,'Nightscape Headband'],[205,'Nightscape Pants'],[235,'Blue Suede Shoes'],[265,'Runic Leather Headband']],
    Tailoring:[[1,'Bolt of Linen Cloth'],[30,'Linen Belt'],[55,'Bolt of Woolen Cloth'],[80,'Woolen Cape'],[95,'Double-stitched Woolen Shoulders'],[100,'Bolt of Silk Cloth'],[120,'Azure Silk Hood'],[125,'Small Silk Pack'],[140,'Bolt of Mageweave'],[150,'Crimson Silk Vest'],[171,'Crimson Silk Pantaloons'],[185,'Black Mageweave Leggings'],[200,'Black Mageweave Shoulders'],[205,'Bolt of Runecloth'],[215,'Runecloth Belt'],[240,'Runecloth Gloves'],[250,'Runecloth Cuffs'],[280,'Runecloth Shoulders']]
  };
  const guideURL=p=>Object.hasOwn(routes,p)?'https://www.wow-professions.com/forever/'+p.toLowerCase().replaceAll(' ','-')+'-leveling-guide':null;
  const sources=new Map([
    ['Leatherworking',"Defender's Leather Tunic",'Find the pattern and learn it at 110 Leatherworking. The database lists a pattern but does not identify a verified seller here.','https://theforeverera.com/en/recipes/leatherworking/defenders-leather-tunic/'],
    ['Leatherworking','Runic Leather Headband','Buy the pattern from Jase Farlane at Light’s Hope Chapel in Eastern Plaguelands.'],
    ['Leatherworking','Blue Suede Shoes','Look for Pattern: Blue Suede Shoes at the Auction House.'],
    ['Tailoring','Runecloth Gloves','Qia sells this pattern in Winterspring. Buy it on your tailor because the pattern binds on pickup.'],
    ['Tailoring','Mooncloth','Buy the pattern from Qia in Winterspring.'],
    ['Tailoring','Runecloth Cuffs','Look for Pexmit in Mount Hyjal. Horde tailors can also do Threading a Solution in Elderwild.'],
    ['Tailoring','Runecloth Shoulders','Look for Pattern: Runecloth Shoulders at the Auction House.'],
    ...['Imperial Plate Belt','Imperial Plate Bracers'].map(name=>['Blacksmithing',name,'Visit Derotain Mudsipper in Tanaris at level 50. Bring 20 Thorium Bars for this pattern quest.']),
    ['Blacksmithing','Blessed Plate Belt','Look for plans dropped by plaguebats and plaguehounds in Eastern Plaguelands.'],
    ...['Nature Protection Potion',"Philosopher's Stone",'Transmute: Arcanite'].map(name=>['Alchemy',name,'Visit Alchemist Pestlezugg in Tanaris to buy the recipe.']),
    ['Alchemy','Elixir of Greater Defense','Look for Recipe: Elixir of Superior Defense from Kor’geld in Orgrimmar or Soolie Berryfizz in Ironforge. Check the taught spell before buying.'],
    ...['Thorium Widget','Thorium Grenade'].map(name=>['Engineering',name,'Buy the schematic from Sovik in Orgrimmar or Gearcutter Cogspinner in Ironforge.']),
    ['Engineering','Thorium Tube','Buy the schematic from Xizzer Fizzbolt in Winterspring or Kor’gar in the Riverglades.'],
    ['Engineering','Thorium Shells','This schematic is a world drop. Check the Auction House.'],
    ['Cooking','Brilliant Smallfish','Buy the recipe from Catherine Leland in Stormwind or Sewa Mistrunner in Thunder Bluff.'],
    ['Cooking','Goblin Deviled Clams','Learn this from a Cooking trainer.'],
    ...['Spotted Yellowtail','Nightfin Soup'].map(name=>['Cooking',name,'Buy this recipe from Gikkix at Steamwheedle Port in Tanaris.']),
    ['Enchanting','Wizard Oil','Buy the formula from Kania in Silithus.'],
    ['Enchanting','Enchant Shield - Greater Stamina','Visit Daniel Bartlett in Undercity or Mythrin’dir in Darnassus to buy the formula.'],
    ...['Minor Mana Oil','Lesser Wizard Oil'].map(name=>['Enchanting',name,'Check the Enchanting Supplies vendor near your trainer for this formula.']),
    ['First Aid','Silk Bandage','Learn this from a First Aid trainer.'],
    ...['Heavy Silk Bandage','Mageweave Bandage'].map(name=>['First Aid',name,'Learn from the manual for this bandage.']),
    ...['Heavy Mageweave Bandage','Runecloth Bandage','Heavy Runecloth Bandage'].map(name=>['First Aid',name,'Return to the doctor who teaches Artisan First Aid for this bandage.'])
  ].map(([p,n,note,url])=>[p+':'+normal(n),{note,url:url||guideURL(p)}]));
  function learn(p,name){
    const note=sources.get(p+':'+normal(name));
    const url=note?.url||guideURL(p);
    return `<p>${esc(note?.note||'Learning source unconfirmed. Check the spell and any required pattern, plans or formula before buying.')}</p>
      <div class="cp-row">${url?link(url,note?'Source guide':p+' guide'):''}
      ${link('https://www.wowhead.com/forever/search?q='+encodeURIComponent(name),'Find on Wowhead Forever')}</div>`;
  }

  async function call(url,data){
    const response=await fetch(url,{cache:'no-store',...(data?{method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json','X-CSRF-Token':member.csrf}}:{})});
    const result=await response.json();
    if(window.GuildAccess.check(response,result))throw new Error('Sign in again to continue.');
    if(!response.ok)throw new Error(result.error||'Unable to load data.');
    return result;
  }

  const shelf=document.createElement('div');
  shelf.className='cp cp-shelf';
  shelf.innerHTML=`
    <details class="panel cp-panel" id="cp-directory">
      <summary>Missing recipes &amp; learning guides <span id="cp-count"></span></summary>
      <div class="cp-body">
        <div class="cp-fields">
          <label>Show<select id="cp-filter"><option value="missing">No known crafter</option><option value="stale">Only older reports</option><option value="all">All learning guides</option></select></label>
          <label>Profession<select id="cp-prof-filter"><option value="">All professions</option></select></label>
          <label>Find a recipe<input type="search" id="cp-search" placeholder="Name or recipe number"></label>
        </div>
        <p id="cp-coverage" class="subtle"></p>
        <div id="cp-guides"></div>
      </div>
    </details>
    <details class="panel cp-panel" id="cp-level">
      <summary>Profession levelling planner <span>1 – 300</span></summary>
      <div class="cp-body">
        <div class="cp-fields">
          <label>Character<select id="cp-player"></select></label>
          <label>Profession<select id="cp-prof"></select></label>
          <label>Current skill<input id="cp-skill" type="number" min="1" max="300" required></label>
          <label>Target skill<input id="cp-target" type="number" min="2" max="300" required></label>
        </div>
        <p class="subtle" id="cp-observation"></p>
        <div id="cp-steps"></div>
      </div>
    </details>`;
  book.querySelector('.section-heading').after(shelf);

  function directory(){
    const missing=recipes.filter(r=>!inStock(r));
    byId('cp-count').textContent=catalogueRecipes.length?missing.length.toLocaleString()+' gaps':'';
    if(!byId('cp-directory').open)return;
    const picker=byId('cp-prof-filter'),p=picker.value;
    picker.innerHTML=selection('','All professions',p)+[...new Set(recipes.map(r=>r.profession))].sort().map(n=>selection(n,n,p)).join('');
    const mode=byId('cp-filter').value,search=recipeSearchText(byId('cp-search').value);
    const result=(mode==='missing'?missing:recipes).filter(r=>
      (mode!=='stale'||(inStock(r)&&r.crafters.every(c=>c.stale)))&&
      (!picker.value||r.profession===picker.value)&&
      (!search||recipeSearchText(r.name).includes(search)||String(r.id)===search.replace(/^#/,'')));
    const observedCount=members.filter(m=>observed(m)&&m.professions?.some(p=>p.recipe_status==='observed')).length;
    const coverage=catalogueRecipes.length?`Catalogue read ${date(catalogueObservedAt)}. ${observedCount} of ${members.length} characters have verified recipe reports. Missing reports can hide a crafter.`:'Full catalogue unavailable or loading. Only observed recipes can be shown.';
    byId('cp-coverage').textContent=coverage;
    const container=byId('cp-guides');
    const openIds=new Set([...container.querySelectorAll('details[open]')].map(el=>el.dataset.recipe));
    container.innerHTML=`<p role="status">${result.length.toLocaleString()} matching recipes</p>
      <div class="cp-grid">${result.slice(0,limit).map(r=>`<details class="cp-card" data-recipe="${esc(r.id)}" ${openIds.has(String(r.id))?'open':''}>
        <summary>${esc(r.name)}<small>${esc(r.profession)} · #${esc(r.id)} · ${inStock(r)?(r.crafters.every(c=>c.stale)?'Only older reports':r.crafters.length+' recorded'):'No known crafter'}</small></summary>
        ${binding(r)}${learn(r.profession,r.name)}
        ${inStock(r)?`<p>Recorded for ${r.crafters.map(c=>esc(c.name)+(c.stale?' (older report)':'')).join(', ')}</p>`:''}
      </details>`).join('')}</div>
      ${result.length>limit?'<button type="button" class="button secondary" id="cp-more">Show more guides</button>':''}`;
  }

  function character(){return members.find(c=>c.id===playerId);}
  function trade(){return character()?.professions?.find(p=>p.name===profession);}
  function selectSkill(){
    skill=trade()?.skill||1;
    target=Math.min(300,skill+25);
    byId('cp-skill').value=skill;
    byId('cp-target').value=target;
  }
  function players(){
    const chars=member?.characters||[];
    const initial=!profession;
    if(!chars.some(c=>c.id===playerId))playerId=initial&&chars.length?chars[0].id:0;
    byId('cp-player').innerHTML=selection(0,'Plan manually',playerId)+chars.map(c=>selection(c.id,c.name,playerId)).join('');
    if(initial)profession=character()?.professions?.find(p=>Object.hasOwn(routes,p.name))?.name||'Alchemy';
    byId('cp-prof').innerHTML=Object.keys(routes).map(p=>selection(p,p,profession)).join('');
    if(initial)selectSkill();
    steps();
  }
  function steps(){
    planVersion++;
    const chr=character(),prof=trade();
    const current=byId('cp-steps');
    byId('cp-observation').textContent=(prof?.skill!=null?
      `${observed(chr)?'Recorded':'Older report'} · ${prof.skill}${prof.max_skill?'/'+prof.max_skill:''} skill · ${date(chr.professions_at)}. ${prof.max_skill&&target>prof.max_skill?'Train your next rank before passing the recorded cap. ':''}`:
      'Enter your current skill and goal. ')+ 'Suggestions use community guides. Check your trainer and recipe colour in game.';
    if(skill===300){current.textContent='You have reached the end of this guide.';return;}
    if(!(Number.isInteger(skill)&&Number.isInteger(target)&&skill>=1&&target<=300&&target>skill)){
      current.textContent='Choose a target above your current skill, up to 300.';return;
    }
    const path=routes[profession],steps=path.map(([from,name],i)=>({
      name,from:Math.max(skill,from),to:Math.min(target,path[i+1]?.[0]||300)
    })).filter(s=>s.to>s.from);
    current.innerHTML=`<div class="cp-row cp-between"><strong>${steps.length>3?'Next 3 of '+steps.length:steps.length===1?'Next craft':'Next '+steps.length+' crafts'}</strong>${link(guideURL(profession),'WoW Forever guide')}</div>
      <p>Start with one craft per skill point. Skill gains can fail, so adjust the batch and recalculate as you go.</p>
      <div class="cp-grid">${steps.slice(0,3).map(({name,from,to})=>{
        const matches=recipes.filter(r=>r.profession===profession&&normal(r.name)===normal(name));
        const known=matches.filter(r=>prof?.recipes?.some(k=>k.id===r.id));
        const recipe=known.length===1?known[0]:matches.length===1?matches[0]:null;
        return `<div class="cp-card"><small>Skill ${from} → ${to}</small><h4>${esc(name)}</h4>
          ${prof?`<p>${known.length?(observed(chr)?'Recorded for this character':'Known in an older report'):'Check whether you know this recipe'}</p>`:''}
          ${binding(recipe)}
          <details><summary>How to learn</summary>${learn(profession,name)}</details>
          ${matches.length?`<form class="cp-batch">
            ${recipe?`<input type="hidden" name="recipe" value="${esc(recipe.id)}">`:`<label>Select recipe<select required name="recipe"><option value="">Choose a recipe number</option>${matches.map(r=>selection(r.id,'#'+r.id,null)).join('')}</select></label>`}
            <label>Crafts<input name="quantity" type="number" min="1" max="200" value="${to-from}" required></label>
            <button class="button secondary">Show materials</button>
            <div class="cp-materials" role="status"></div>
          </form>`:'<p>Recipe unavailable in the current catalogue. Check the guide for materials.</p>'}
        </div>`;
      }).join('')}</div>`;
  }
  async function batch(form){
    const generation=planVersion;
    const output=form.querySelector('.cp-materials'),button=form.querySelector('button');
    const id=Number(form.elements.recipe.value),qty=Number(form.elements.quantity.value);
    button.disabled=true;output.textContent='Checking materials…';
    try{
      const data=await call('/api/recipe/'+id+'?crafts='+qty+'&expand=1');
      if(generation!==planVersion||qty!==Number(form.elements.quantity.value)||id!==Number(form.elements.recipe.value))return;
      const list=items=>`<ul>${items.map(i=>`<li>${esc(i.quantity)} × ${esc(i.name)}</li>`).join('')}</ul>`;
      output.innerHTML=data.status==='verified'?`${itemBindingWarning(data.output?.binding)}
        <strong>For ${qty} ${qty===1?'craft':'crafts'}</strong>${data.shopping_list.length?list(data.shopping_list):'<p>No materials listed.</p>'}
        ${data.components?.length?`<details><summary>Direct ingredients</summary>${list(data.direct)}</details>`:''}
        ${(data.warnings||[]).map(w=>`<p>${esc(w)}</p>`).join('')}<small>Materials checked ${esc(date(data.observed_at))}</small>`:'Materials unconfirmed. Check the linked profession guide.';
    }catch(error){if(generation===planVersion)output.textContent=error.message;}
    finally{button.disabled=false;}
  }
  byId('cp-directory').addEventListener('toggle',directory);
  byId('cp-level').addEventListener('toggle',()=>{if(byId('cp-level').open)players();});
  byId('cp-guides').addEventListener('click',event=>{if(event.target.id==='cp-more'){limit+=12;directory();}});
  shelf.addEventListener('input',event=>{
    const el=event.target;
    if(['cp-filter','cp-prof-filter','cp-search'].includes(el.id)){limit=12;directory();}
    if(el.id==='cp-player'){playerId=Number(el.value);selectSkill();steps();}
    if(el.id==='cp-prof'){profession=el.value;selectSkill();steps();}
    if(el.id==='cp-skill'||el.id==='cp-target'){skill=byId('cp-skill').valueAsNumber;target=byId('cp-target').valueAsNumber;steps();}
    if(el.closest('.cp-batch'))el.form.querySelector('.cp-materials').textContent='';
  });
  shelf.addEventListener('submit',event=>{event.preventDefault();batch(event.target);});

  const shop=document.createElement('details');
  shop.className='cp cp-panel panel';
  shop.innerHTML=`<summary>Shopping list &amp; material donations <span id="cp-total"></span></summary>
    <div class="cp-body">
      <div class="cp-row cp-between"><p>Tick requests to combine their materials. Donate by promising items to a particular order, then arrange delivery in game.</p>
      <button id="cp-refresh" type="button" class="button secondary">Refresh</button></div>
      <p role="status" id="cp-info"></p>
      <div class="cp-work" id="cp-work" hidden>
        <div>
          <h3>Combine orders</h3>
          <div class="cp-row"><button type="button" class="text-button" data-orders="mine">Mine &amp; claimed</button>
            <button type="button" class="text-button" data-orders="all">All</button>
            <button type="button" class="text-button" data-orders="none">Clear</button></div>
          <div id="cp-orders"></div>
          <div id="cp-list"></div>
        </div>
        <div>
          <h3>Material donations</h3>
          <label>Contribute to<select id="cp-order"></select></label>
          <label>Sending character<select id="cp-donor"></select></label>
          <p class="subtle">Enter your total promise for each material. Saving again replaces it. Set it to zero to withdraw.</p>
          <div id="cp-donations"></div>
        </div>
      </div>
    </div>`;
  workbench.prepend(shop);
  const info=message=>{byId('cp-info').textContent=message;};
  const requestName=r=>`${r.quantity} × ${r.item_name} · ${r.character_name||'Former guild character'}`;
  const items=r=>r.materials?.status==='verified'&&Array.isArray(r.materials.shopping_list)?r.materials.shopping_list:null;
  const myOrders=()=>orders.filter(r=>r.own||r.claimed_by_me);
  const pledged=(r,i)=>contributions.filter(p=>p.request_id===r.id&&p.item_id===i.id);
  const sum=entries=>entries.reduce((a,p)=>a+p.quantity,0);
  const choose=rs=>{selected=new Set(rs.map(r=>r.id));};
  function combined(){
    const rows=new Map(),manual=[],warnings=new Set();
    const chosen=orders.filter(r=>selected.has(r.id));
    for(const r of chosen){
      const list=items(r);
      if(!list){manual.push(`${requestName(r)} — ${r.materials?.manual||'Confirm materials with the requester.'}`);continue;}
      for(const i of list){
        const row=rows.get(i.id)||{name:i.name,required:0,promised:0};
        row.required+=i.quantity;
        row.promised+=sum(pledged(r,i));
        rows.set(i.id,row);
      }
      for(const w of r.materials.warnings||[])warnings.add(w);
    }
    return {rows:[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name)),manual,warnings:[...warnings],count:chosen.length};
  }
  function list(){
    const {rows,manual,warnings,count}=combined();
    const lines=rows.map(r=>`${Math.max(0,r.required-r.promised)} × ${r.name} (${r.required} required, ${r.promised} promised)`);
    const copy=lines.concat(manual.length?['Check separately',...manual]:[],warnings).join('\n');
    byId('cp-list').innerHTML=`<div class="cp-row cp-between"><h4>Still needed · ${count} ${count===1?'order':'orders'}</h4>
      ${copy?'<button id="cp-copy" class="button secondary" type="button">Copy list</button>':''}</div>
      ${rows.length?`<ul class="cp-summary">${rows.map(r=>`<li><strong>${Math.max(0,r.required-r.promised)} × ${esc(r.name)}</strong>
        <small>${r.required} required · ${r.promised} promised</small></li>`).join('')}</ul>`:count?'<p>No automatic material totals for this selection.</p>':'<p>Select a request above.</p>'}
      ${manual.length?`<h4>Check separately</h4>${manual.map(s=>`<p class="cp-manual">${esc(s)}</p>`).join('')}`:''}
      ${warnings.map(w=>`<p class="subtle">${esc(w)}</p>`).join('')}
      <p class="subtle">Saved request totals include component choices. Promises reduce the list immediately. Delivery and inventory are not tracked.</p>
      <textarea id="cp-copy-text" aria-label="Shopping list to copy" readonly hidden>${esc(copy)}</textarea>`;
  }
  function donations(){
    const r=orders.find(o=>o.id===orderId),container=byId('cp-donations');
    if(!r){container.replaceChildren();return;}
    const rows=items(r);
    if(!rows?.length||!r.character_name){
      container.innerHTML=`<p>Donations need a current recipient and a verified material list. Arrange any manual materials directly.</p><p class="cp-manual">${esc(r.materials?.manual)}</p>`;
      return;
    }
    container.innerHTML=`<p>For <strong>${esc(r.character_name)}</strong> · materials checked ${esc(date(r.materials.observed_at))}</p>
      ${itemBindingWarning(r.materials.output?.binding)}
      ${rows.map(i=>{
        const promises=pledged(r,i),own=promises.find(p=>p.own_character_id),left=Math.max(0,i.quantity-sum(promises));
        return `<div class="cp-card"><div class="cp-row cp-between"><strong>${esc(i.name)}</strong><span>${left} of ${i.quantity} left</span></div>
          ${promises.length?`<p>${promises.map(p=>`${esc(p.character_name)}${p.own_character_id?' (you)':''} × ${p.quantity}`).join(' · ')}</p>`:''}
          ${(left||own)&&!demo?`<form class="cp-pledge" data-item="${esc(i.id)}" data-cp-request="${esc(r.id)}">
            <label>Your total<input type="number" min="${own?0:1}" max="${left+(own?.quantity||0)}" name="quantity" value="${own?.quantity||1}" required aria-label="Your promised ${esc(i.name)}"></label>
            <button class="button secondary">${own?'Update':'Promise'}</button>
          </form>`:''}</div>`;
      }).join('')}`;
  }
  function renderShop(){
    byId('cp-total').textContent=orders.length?orders.length+' active':'';
    byId('cp-work').hidden=!orders.length||!loaded;
    if(!loaded)return;
    if(!orders.length){info('No active crafting requests.');return;}
    if(!selected)choose(myOrders().length?myOrders():orders);
    if(!orders.some(r=>r.id===orderId))orderId=(orders.find(r=>items(r)?.length)||orders[0]).id;
    const chars=member?.characters||[];
    if(!chars.some(c=>c.id===donorId))donorId=chars[0]?.id;
    byId('cp-donor').innerHTML=chars.map(c=>selection(c.id,c.name,donorId)).join('');
    byId('cp-order').innerHTML=orders.map(r=>selection(r.id,requestName(r),orderId)).join('');
    byId('cp-orders').innerHTML=orders.map(r=>`<div class="cp-choice">
      <label><input type="checkbox" value="${esc(r.id)}" ${selected.has(r.id)?'checked':''}><span>${esc(requestName(r))}
      <small>${r.own?'Your request · ':r.claimed_by_me?'Claimed by you · ':''}${items(r)?items(r).length+' materials':'Manual list'} · ${esc(date(r.created_at))}</small></span></label>
      ${items(r)?.length&&r.character_name?`<button type="button" class="text-button" data-give="${esc(r.id)}">Donate</button>`:''}
      </div>`).join('');
    list();donations();
  }
  async function loadShop(data){
    if(!member?.verified||saving)return;
    const v=++version;
    saving=Boolean(data);
    info(saving?'Saving your promise…':'Checking donations…');
    byId('cp-refresh').disabled=true;
    for(const b of shop.querySelectorAll('.cp-pledge button'))b.disabled=true;
    try{
      const result=await call('/api/craft-planning',data);
      if(v!==version)return;
      contributions=result.contributions||[];loaded=true;demo=Boolean(result.demo);
      info(demo?'Preview only. Donations are disabled.':data?(data.quantity?'Promise saved. Arrange delivery in game.':'Promise withdrawn.'):'');
      renderShop();
    }catch(error){
      if(v!==version)return;
      loaded=false;byId('cp-work').hidden=true;
      info(error.message+' Refresh before relying on these quantities.');
    }finally{
      if(v===version){saving=false;byId('cp-refresh').disabled=false;}
    }
  }
  shop.addEventListener('toggle',()=>{if(shop.open)loadShop();});
  shop.addEventListener('change',event=>{
    const el=event.target;
    if(el.id==='cp-donor')donorId=Number(el.value);
    if(el.id==='cp-order'){orderId=el.value;donations();}
    if(el.type==='checkbox'){if(el.checked)selected.add(el.value);else selected.delete(el.value);list();}
  });
  shop.addEventListener('click',async event=>{
    const el=event.target;
    if(el.id==='cp-refresh'){await window.GuildHall?.load({queue:true});}
    if(el.dataset.orders){choose(el.dataset.orders==='mine'?myOrders():el.dataset.orders==='all'?orders:[]);renderShop();}
    if(el.dataset.give){orderId=el.dataset.give;byId('cp-order').value=orderId;donations();byId('cp-donor').focus();}
    if(el.id==='cp-copy'){
      const text=byId('cp-copy-text');
      try{await navigator.clipboard.writeText(text.value);el.textContent='Copied';}
      catch{if(text.isConnected){text.hidden=false;text.select();info('Select and copy the list below.');}}
    }
  });
  shop.addEventListener('submit',event=>{
    event.preventDefault();
    const form=event.target;
    if(!loaded||saving||demo)return;
    loadShop({request_id:form.dataset.cpRequest,item_id:Number(form.dataset.item),quantity:form.elements.quantity.valueAsNumber,character_id:donorId});
  });

  function reset(){
    member=null;orders=[];contributions=[];version++;planVersion++;
    selected=null;orderId='';donorId=playerId=0;profession='';loaded=saving=demo=false;
    shop.open=byId('cp-directory').open=byId('cp-level').open=false;
    byId('cp-work').hidden=true;byId('cp-refresh').disabled=false;
    for(const id of ['info','count','total','orders','list','order','donor','donations','player','prof','steps','observation','guides','coverage','prof-filter'])byId('cp-'+id).replaceChildren();
    for(const id of ['skill','target','search'])byId('cp-'+id).value='';
    byId('cp-filter').value='missing';limit=12;
  }
  function refreshBook(){
    if(!member?.verified)return;
    directory();
    if(byId('cp-level').open)players();
  }
  window.addEventListener('guild-access-reset',reset);
  window.addEventListener('guild-member',event=>{
    const user=event.detail;
    if(!user?.verified||member&&member.user_id!==user.user_id)reset();
    if(user?.verified){member=user;refreshBook();}
  });
  window.addEventListener('guild-hall-data',event=>{
    orders=(event.detail?.requests||[]).filter(r=>r.kind==='craft'&&['open','claimed'].includes(r.status));
    byId('cp-total').textContent=orders.length?orders.length+' active':'';
    if(shop.open)loadShop();
  });
  window.addEventListener('guild-catalogue',refreshBook);
  window.addEventListener('guild-data',refreshBook);
})();
