(()=>{
  'use strict';
  const esc=value=>escapeHTML(String(value??''));
  const local=t=>{const date=new Date(t);return new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);};
  const number=(key,label,value,min,max,required=true)=>`<label>${label}<input type="number" name="${key}" min="${min}" max="${max}" step="1" value="${esc(value)}" ${required?'required':''}></label>`;
  let visible,identity;
  function reset(){visible?.close();visible=null;}
  window.addEventListener('guild-access-reset',reset);
  window.addEventListener('guild-member',({detail})=>{
    if(!detail?.verified||identity!==detail.user_id)reset();
    identity=detail?.user_id;
  });
  function open(event,save){
    if(!event.can_edit||visible?.open)return;
    const dialog=document.createElement('dialog'),guide=event.template_guidance,limits=event.role_limits;
    const started=Date.parse(event.starts_at)<=Date.now(),initial=local(event.starts_at);
    const roles=['Dungeon','Raid'].includes(event.kind)?['Tank','Healer','Damage']:event.kind==='Roleplay'?['Roleplay','Social']:['Tank','Healer','Damage','Roleplay','Social'];
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const confirmed=event.signups||[],waiting=event.waitlist||[];
    dialog.className='event-editor';
    dialog.setAttribute('aria-labelledby','edit-event-heading');
    dialog.innerHTML=`<form><header><div><span class="eyebrow gold">${esc(event.kind)} · ${esc(event.host_name||'Guild event')}</span>
      <h2 id="edit-event-heading">Edit event</h2></div><button type="button" data-dismiss aria-label="Close editor" class="button">×</button></header>
      <div class="edit-body">
        <label>Event name<input name="title" minlength="3" maxlength="100" value="${esc(event.title)}" required autofocus></label>
        <div class="edit-pair"><label>Start · ${esc(zone)}<input type="datetime-local" name="starts_at" value="${initial}" ${started?'disabled':'required'}></label>
        ${number('duration_minutes','Duration in minutes',event.duration_minutes,15,720)}</div>
        ${started?'<p>This event has started. You can still adjust the end time by changing its duration.</p>':''}
        <label>Meeting place<input name="location" maxlength="100" value="${esc(event.location)}"></label>
        <label>Details<textarea name="description" rows="3" maxlength="1000">${esc(event.description)}</textarea></label>
        <fieldset><legend>Party places</legend><p>${confirmed.length} confirmed · ${waiting.length} waiting. New places go to eligible players on the waiting list first.</p>
        <div class="edit-pair">${number('capacity','Total places',event.capacity,Math.max(1,confirmed.length),40)}
          <label class="edit-switch"><input type="checkbox" name="split" ${limits?'checked':''}> Set places by role</label></div>
        <div data-counts>${roles.map(role=>{
          const used=confirmed.filter(s=>s.role===role).length;
          const min=Math.max(used,waiting.some(q=>(q.roles||[q.role]).includes(role))?1:0);
          return number(role,role+' · '+used+' in',limits?.[role]??min,min,40);
        }).join('')}</div>
        <p data-summary aria-live="polite"></p></fieldset>
        <details><summary>Level guidance</summary><div class="edit-levels">
        ${number('minimum_level','Minimum',guide?.minimum_level,1,100,false)}
        ${number('low','Recommended from',guide?.recommended_level?.min,1,100,false)}
        ${number('high','Up to',guide?.recommended_level?.max,1,100,false)}</div>
        <p>Leave unknown levels blank. These are planning guides and do not block sign-ups.</p></details>
        <p>Existing sign-ups stay in place. Changes also update the linked Discord announcement and scheduled event.</p>
      </div>
      <div class="edit-footer"><p role="alert"></p><div><button type="button" class="button" data-dismiss>Discard</button>
        <button class="button primary" type="submit">Save changes</button></div></div>
    </form>`;
    visible=dialog;document.body.append(dialog);
    const form=dialog.querySelector('form'),fields=form.elements,info=form.querySelector('[data-summary]');
    const error=form.querySelector('[role=alert]'),submit=form.querySelector('[type=submit]');
    const counts=form.querySelector('[data-counts]');
    const value=name=>fields[name].value===''?null:Number(fields[name].value);
    function review(){
      const split=fields.split.checked;
      counts.hidden=!split;
      for(const role of roles)fields[role].disabled=!split;
      const total=roles.reduce((n,r)=>n+value(r),0);
      info.textContent=split?`${total} of ${value('capacity')??0} places allocated.${total!==value('capacity')?' Match the role counts to the total.':''}`:'All roles share the same pool of places.';
      return !split||total===value('capacity');
    }
    form.addEventListener('input',()=>{error.textContent='';review();});
    for(const close of form.querySelectorAll('[data-dismiss]'))close.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{if(visible===dialog)visible=null;dialog.remove();},{once:true});
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(submit.disabled)return;
      if(!review()){error.textContent='Role counts must add up to the total places.';return;}
      const low=value('low'),high=value('high');
      if((low===null)!==(high===null)||low!==null&&low>high){
        form.querySelector('details').open=true;error.textContent='Enter both recommended levels, lowest first, or clear both.';return;
      }
      const start=new Date(fields.starts_at.value);
      if(!Number.isFinite(+start)||local(start)!==fields.starts_at.value){error.textContent='Check the local date and time.';return;}
      const data={action:'edit',edit_version:event.edit_version,title:fields.title.value,location:fields.location.value,
        description:fields.description.value,duration_minutes:value('duration_minutes'),capacity:value('capacity'),
        role_limits:fields.split.checked?Object.fromEntries(roles.map(role=>[role,value(role)])):null,
        minimum_level:value('minimum_level'),recommended_level:low===null?null:{min:low,max:high}};
      if(fields.starts_at.value!==initial)data.starts_at=start.toISOString();
      submit.disabled=true;submit.textContent='Saving…';error.textContent='';
      try{
        await save(data);
        dialog.close();
      }catch(err){error.textContent=err.message||'Unable to save. Check the event and try again.';}
      finally{submit.disabled=false;submit.textContent='Save changes';}
    });
    review();dialog.showModal();
  }
  const offered=entry=>entry.roles?.length?entry.roles:[entry.role];
  const playerData=({character_id,role,updated_at})=>({character_id,role,updated_at});
  function changeRole(event,id,save){
    const player=event.signups?.find(s=>s.character_id===Number(id));
    if(!event.can_edit||!player?.character_name||visible?.open)return;
    const roles=['Dungeon','Raid'].includes(event.kind)?['Tank','Healer','Damage']:event.kind==='Roleplay'?['Roleplay','Social']:['Tank','Healer','Damage','Roleplay','Social'];
    const limits=event.role_limits;
    const queue=role=>event.waitlist?.some(q=>offered(q).includes(role));
    const inRole=role=>event.signups.filter(s=>s.role===role);
    const full=role=>Boolean(limits&&(inRole(role).length>=limits[role]||queue(role)));
    const options=roles.filter(r=>r!==player.role&&(!limits||limits[r]>0));
    const dialog=document.createElement('dialog');
    dialog.className='event-editor role-editor';dialog.setAttribute('aria-labelledby','assign-heading');
    dialog.innerHTML=`<form>
      <header><div><span class="eyebrow gold">${esc(event.title)}</span><h2 id="assign-heading">Change role</h2></div>
      <button type="button" data-dismiss class="button" aria-label="Close">×</button></header>
      <div class="edit-body">
        <div class="assigned-player"><strong>${esc(player.character_name)}</strong><span>Currently ${esc(player.role)}</span></div>
        <fieldset><legend>New role</legend><div class="assignment-options">
        ${options.map(r=>`<label><input name="role" type="radio" required value="${r}" ${full(r)&&!inRole(r).some(s=>s.character_name)?'disabled':''}>
          <span>${r}<small>${full(r)?'Swap required':'Available'}${offered(player).includes(r)?' · Offered':''}</small></span></label>`).join('')||
          '<p>There are no other enabled roles. Edit the event’s role limits first.</p>'}
        </div></fieldset>
        <label data-partner hidden>Swap with<select name="partner" disabled></select></label>
        <div aria-live="polite"><p data-preview></p><p class="assignment-warning" data-warning></p></div>
        <p>This changes this event only. Saved character roles and sign-up choices stay the same.</p>
      </div>
      <div class="edit-footer"><p role="alert"></p><div><button type="button" data-dismiss class="button">Cancel</button>
        <button class="button primary" type="submit" disabled>Save role</button></div></div></form>`;
    visible=dialog;document.body.append(dialog);
    const form=dialog.querySelector('form'),partner=form.elements.partner,submit=form.querySelector('[type=submit]');
    const error=form.querySelector('[role=alert]'),preview=form.querySelector('[data-preview]'),warning=form.querySelector('[data-warning]');
    let saving=false;
    function review(list=false){
      const role=form.elements.role?.value;if(!role)return;
      const swap=full(role);
      partner.disabled=!swap;partner.required=swap;partner.parentElement.hidden=!swap;
      if(list){
        const choices=inRole(role).filter(s=>s.character_name).sort((a,b)=>Number(offered(b).includes(player.role))-Number(offered(a).includes(player.role)));
        partner.replaceChildren(new Option('Choose a player…',''),...choices.map(s=>new Option(s.character_name,String(s.character_id))));
        partner.value='';
      }
      const other=swap&&inRole(role).find(s=>s.character_id===Number(partner.value));
      const cautions=[];
      if(!offered(player).includes(role))cautions.push(player.character_name+' didn’t offer '+role+'.');
      if(other&&!offered(other).includes(player.role))cautions.push(other.character_name+' didn’t offer '+player.role+'.');
      preview.textContent=swap?(other?`${player.character_name} → ${role} · ${other.character_name} → ${player.role}`:
        'Choose someone to take the other role. Both players keep their places.'):
        `${player.character_name} moves from ${player.role} to ${role}.`+(limits&&queue(player.role)?' The next eligible player on the waiting list can take the opening.':'');
      warning.textContent=cautions.length?cautions.join(' ')+' Check with them before saving.':'';
      submit.textContent=swap?'Swap roles':'Save role';submit.disabled=saving||Boolean(swap&&!other);
      return {action:'assign_role',edit_version:event.edit_version,player:playerData(player),role,swap:other?playerData(other):null};
    }
    form.addEventListener('change',e=>{error.textContent='';review(e.target.name==='role');});
    for(const close of form.querySelectorAll('[data-dismiss]'))close.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{if(visible===dialog)visible=null;dialog.remove();},{once:true});
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(saving||submit.disabled)return;
      const data=review();if(!data||submit.disabled)return;
      saving=true;submit.disabled=true;submit.textContent='Saving…';error.textContent='';
      try{await save(data);dialog.close();}
      catch(err){error.textContent=err.message||'Unable to change this role.';}
      finally{saving=false;review();}
    });
    dialog.showModal();
  }
  window.GuildEventEditor={open,changeRole};
})();
