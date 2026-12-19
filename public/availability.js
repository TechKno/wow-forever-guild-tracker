(()=>{
  const root=document.getElementById('availability-polls');
  if(!root)return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const when=t=>new Date(t).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  const path='/api/availability-polls',find=s=>root.querySelector(s);
  let me,version=0,last=0,loading=false,saving=false,templates=[],polls=[];
  const active=()=>!document.getElementById('hall-events').hidden&&!document.getElementById('hall').hidden;
  const names=who=>who.length?esc(who.join(' · ')):'No votes yet';
  const characters=id=>me.characters.map(c=>`<option value="${esc(c.id)}"${id===c.id?' selected':''}>${esc(c.name)}</option>`).join('');
  const field=()=>'<div class="ap-time"><input type="datetime-local" aria-label="Possible start time" required name="time"><button class="button" type="button" data-remove aria-label="Remove time">×</button></div>';
  function reset(){version++;me=null;polls=[];templates=[];last=0;loading=false;saving=false;root.replaceChildren();}
  function message(text,form){
    const spot=form?.querySelector('[role="status"]')||find('.ap-message');
    if(spot)spot.textContent=text;
  }
  async function api(url,body){
    const r=await fetch(url,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify(body)}:{})});
    const data=await r.json();
    if(window.GuildAccess?.check(r,data))throw new Error('Please sign in again.');
    if(!r.ok)throw new Error(data.error||'Could not update polls.');
    return data;
  }
  function setup(){
    root.innerHTML=`<div class="ap-heading"><div><h3>Availability polls</h3><p>Find a time together · ${esc(zone)}</p></div><button type="button" class="button" data-reload>Refresh polls</button></div>
      <details class="ap-create"><summary>Suggest a few dates</summary>
        <form data-action="create"><div class="ap-pair"><label>Host character<select name="character_id" required>${characters()}</select></label>
        <label>Event suggestion<select name="template_id"><option value="">Custom event</option></select></label></div>
        <div class="ap-pair"><label>Event name<input name="title" required minlength="3" maxlength="100" placeholder="A guild adventure"></label>
        <label>Type<select name="kind"><option>Dungeon</option><option>Raid</option><option>Roleplay</option><option>Other</option></select></label></div>
        <p>Choose 2–8 starts in your local time. Everyone sees their own time zone.</p>
        <div class="ap-times">${field()}${field()}</div><div class="ap-actions"><button type="button" class="button" data-add>Add time</button><button class="button primary">Open poll</button></div><p role="status"></p></form>
      </details><p class="ap-message" role="status"></p><div class="ap-list"></div>`;
    const create=find('.ap-create');
    create.addEventListener('toggle',async event=>{
      if(!event.target.open||templates.length)return;
      try{
        const data=await api('/api/event-templates');if(!root.contains(create))return;
        templates=data.templates;
        for(const t of templates)find('[name=template_id]').add(new Option(t.name+(t.status==='announced'?' · announced':''),t.id));
      }catch{if(root.contains(create))message('Suggestions unavailable. You can still create a custom event.',find('form'));}
    });
    adjust();
  }
  function adjust(){
    const count=root.querySelectorAll('.ap-time').length;
    find('[data-add]').disabled=count>=8;
    for(const button of root.querySelectorAll('[data-remove]'))button.disabled=count<=2;
  }
  function card(p){
    const top=Math.max(0,...p.slots.map(s=>s.names.length)),id=esc(p.id);
    return `<article class="ap-card"><h4>${esc(p.title)}</h4><p>${esc(p.kind)} · Hosted by ${esc(p.host)} · ${p.responses} ${p.responses===1?'reply':'replies'}</p>
      <form data-action="vote" data-id="${id}"><label>Vote as<select name="character_id">${characters(p.mine?.character_id)}</select></label>
      <fieldset><legend>Tick every time you can make</legend>${p.slots.map(s=>`<label class="ap-choice"><input type="checkbox" name="choice" value="${esc(s.time)}" ${p.mine?.choices.includes(s.time)?'checked':''}>
        <span><b>${esc(when(s.time))}</b><small>${names(s.names)}</small></span><strong>${top&&s.names.length===top?'★ ':''}${s.names.length}</strong></label>`).join('')}
      <label class="ap-choice"><input type="checkbox" name="none" ${p.mine&&!p.mine.choices.length?'checked':''}><span>None work for me${p.unavailable.length?`<small>${names(p.unavailable)}</small>`:''}</span><strong>${p.unavailable.length}</strong></label></fieldset>
      <p>★ Most votes · One reply per account, visible to the guild. Sign up separately once scheduled.</p><button class="button primary">${p.mine?'Update vote':'Save vote'}</button><p role="status"></p></form>
      ${p.can_close?`<details><summary>${p.own&&!p.retired?'Schedule or close':'Close poll'}</summary>
        ${p.retired?'<p>This event suggestion has been retired. Close the poll and plan a custom event.</p>':p.own?`<form data-action="schedule" data-id="${id}"><label>Confirm a start<select required name="starts_at"><option value="">Select a time…</option>${p.slots.map(s=>`<option value="${esc(s.time)}">${esc(when(s.time))} · ${s.names.length} votes</option>`).join('')}</select></label>
          <p>${p.capacity} places · ${p.duration} min · Uses the usual Discord announcements. Voters choose roles afterwards.</p><button class="button primary">Create event</button><p role="status"></p></form>`:''}
        <button class="button" type="button" data-close="${id}">Close without scheduling</button></details>`:''}</article>`;
  }
  function render(){
    const drafts=new Map([...root.querySelectorAll('.ap-card form[data-dirty]')].map(f=>[f.dataset.id+f.dataset.action,new FormData(f)]));
    find('.ap-list').innerHTML=polls.length?polls.map(card).join(''):'<p>No open polls. Suggest some dates or plan a confirmed event below.</p>';
    for(const f of root.querySelectorAll('.ap-card form')){
      const draft=drafts.get(f.dataset.id+f.dataset.action);if(!draft)continue;
      for(const field of f.elements){
        if(field.type==='checkbox')field.checked=draft.getAll(field.name).includes(field.value);
        else if(field.name&&draft.has(field.name))field.value=draft.get(field.name);
      }
      f.dataset.dirty='true';
      if(f.dataset.action==='schedule')f.closest('details').open=true;
    }
  }
  async function load(force=false){
    if(!active()||!me||loading||saving||!force&&(Date.now()-last<60000||find('.ap-card [data-dirty],.ap-card details[open]')))return;
    const v=version;loading=true;
    try{const data=await api(path);if(v!==version||saving||!force&&find('.ap-card [data-dirty],.ap-card details[open]'))return;
      polls=data.polls;last=Date.now();render();
    }catch(err){if(v===version)message(err.message);}
    finally{if(v===version)loading=false;}
  }
  async function save(data,form){
    if(saving)return;
    const v=++version;saving=true;loading=false;
    try{
      const result=await api(data.action==='schedule'?'/api/hall/events':path,data);
      if(v!==version)return;
      if(data.action==='create'){
        form.reset();form.elements.kind.disabled=false;find('.ap-times').innerHTML=field()+field();adjust();find('.ap-create').open=false;
      }
      if(form)delete form.dataset.dirty;
      message(result.message);
      if(data.action==='schedule')window.GuildHall?.load({queue:true});
      saving=false;await load(true);
    }catch(err){if(v===version)message(err.message,form);}
    finally{if(v===version)saving=false;}
  }
  root.addEventListener('change',e=>{
    const f=e.target.form;if(!f)return;
    f.dataset.dirty='true';
    if(e.target.name==='template_id'){
      const t=templates.find(t=>t.id===e.target.value);
      f.elements.kind.disabled=Boolean(t);
      if(t){f.elements.title.value=t.name;f.elements.kind.value=t.kind;}
    }
    if(e.target.name==='none'&&e.target.checked)for(const box of f.querySelectorAll('[name=choice]'))box.checked=false;
    if(e.target.name==='choice'&&e.target.checked)f.elements.none.checked=false;
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||saving)return;
    if(b.hasAttribute('data-add')){find('.ap-times').insertAdjacentHTML('beforeend',field());adjust();}
    if(b.hasAttribute('data-remove')){b.closest('.ap-time').remove();adjust();}
    if(b.hasAttribute('data-reload')){message('');load(true);}
    if(b.dataset.close&&confirm('Close this poll without scheduling an event?'))save({action:'close',poll_id:b.dataset.close});
  });
  root.addEventListener('submit',e=>{
    e.preventDefault();
    const f=e.target,form=new FormData(f),action=f.dataset.action,poll_id=f.dataset.id,character_id=Number(form.get('character_id'));
    if(action==='create'){
      const slots=[];
      for(const input of form.getAll('time')){
        const date=new Date(input);
        if(!Number.isFinite(+date)||new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16)!==input)return message('Check the date and local time, including daylight saving changes.',f);
        slots.push(date.toISOString());
      }
      return save({action,character_id,slots,title:form.get('title'),template_id:form.get('template_id'),kind:f.elements.kind.value},f);
    }
    if(action==='vote'){
      const choices=form.getAll('choice');
      if(!choices.length&&!form.has('none'))return message('Choose your times or tick “None work for me”.',f);
      return save({action,poll_id,character_id,choices},f);
    }
    const starts_at=form.get('starts_at'),poll=polls.find(p=>p.id===poll_id);
    if(action==='schedule'&&poll&&confirm(`Create “${poll.title}” for ${when(starts_at)} and close the poll?`))save({action,poll_id,starts_at},f);
  });
  window.addEventListener('guild-access-reset',reset);
  window.addEventListener('guild-member',({detail:d})=>{
    if(!d?.verified){reset();return;}
    if(me?.user_id!==d.user_id||me.csrf!==d.csrf||JSON.stringify(me.characters.map(c=>c.id))!==JSON.stringify(d.characters.map(c=>c.id))){reset();me=d;setup();}
    load();
  });
  window.addEventListener('guild-hall-pane',e=>{if(e.detail==='events')load();});
  window.addEventListener('guild-hall-data',()=>load());
})();
