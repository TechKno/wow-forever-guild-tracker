(()=>{
  'use strict';
  const esc=value=>escapeHTML(String(value));
  const icons={Tank:'🛡️',Healer:'💚',Damage:'⚔️',Roleplay:'🎭',Social:'🍻'};
  const drafts=new Map();
  const selected=row=>row?.roles?.length?row.roles:row?[row.role]:[];
  function controls(event,roles){
    const queue=event.waitlist||[],waiting=queue.find(q=>q.own);
    const signups=event.signups||[],mine=signups.find(s=>s.own),limits=event.role_limits;
    const choices=drafts.get(event.id)?.roles||selected(mine||waiting);
    const options=roles.map(role=>{
      const cap=limits?Number(limits[role]||0):event.capacity;
      const used=signups.filter(s=>s.role===role).length;
      const held=queue.some(q=>!limits||selected(q).includes(role));
      const full=mine?.role!==role&&(!mine||limits)&&(signups.length>=event.capacity||used>=cap||held);
      const status=cap===0?'Unavailable':full?'Waiting list':mine?.role===role?'Confirmed':'';
      return `<label><input type="checkbox" data-role-choice value="${esc(role)}" ${choices.includes(role)?'checked':''} ${!cap?'disabled':''} ${full?'data-waiting':''}>
        <span><span aria-hidden="true">${icons[role]}</span> ${esc(role)}${limits?' ('+used+'/'+cap+')':''}${status?' · '+status:''}</span></label>`;
    }).join('');
    return `<fieldset class="signup-roles" data-event-choices="${esc(event.id)}" data-state="${mine?'confirmed':waiting?'waiting':'new'}">
      <legend>Which roles can you play?</legend>${mine?.assigned_by_editor?'<p class="current-assignment">Assigned to '+esc(mine.role)+' for this event. Updating your sign-up will try your choices again.</p>':''}<div class="signup-role-options">${options}</div>
      <label class="signup-priority" hidden>Preferred role<select data-role-primary aria-label="Preferred role for ${esc(event.title)}"></select></label>
      <p class="subtle" aria-live="polite"></p>${roles.includes('Tank')?'<small class="role-save-tip">Confirmed combat roles are added to this character’s profile. You can edit them in Members &amp; alts.</small>':''}</fieldset>
      <button type="button" class="button primary" data-event="${esc(event.id)}" data-action="join" data-signup-default disabled>${mine?'Update sign-up':'Join event'}</button>`;
  }
  function render(event,roles){
    const queue=event.waitlist||[],waiting=queue.find(q=>q.own),signups=event.signups||[];
    const full=signups.length>=event.capacity||roles.some(role=>event.role_limits?.[role]>0&&signups.filter(s=>s.role===role).length>=event.role_limits[role]);
    if(!queue.length&&(!full||signups.some(s=>s.own)))return '';
    const places=queue.map(q=>{
      const position=event.role_limits?selected(q).map(role=>'#'+Number(q.positions?.[role]||q.position)+' '+esc(role)).join(' · '):
        '#'+Number(q.position)+' '+selected(q).map(esc).join(' / ');
      return `<li><span>${position}</span><strong>${esc(q.character_name||'Guild member')}${q.own?' · You':''}</strong></li>`;
    }).join('');
    const status=waiting?`<p class="waitlist-status">${waiting.source==='discord'?'Remove all your reactions or leave here to withdraw. ':''}Taking an open role releases your waiting place.</p>
      <button class="button" data-event="${esc(event.id)}" data-action="unwaitlist">Leave waiting list</button>`:'';
    return `<section class="event-waitlist" aria-label="Waiting list for ${esc(event.title)}">
      <h4>Waiting list${queue.length?' · '+queue.length:''}</h4>
      <p>One entry covers all your choices. Places are confirmed in order ${event.role_limits?'for each role':'across all roles'} as they open.</p>
      ${places?'<ul>'+places+'</ul>':''}${status}</section>`;
  }
  function update(box,preferred){
    const chosen=[...box.querySelectorAll('[data-role-choice]:checked:not(:disabled)')];
    const primary=box.querySelector('[data-role-primary]'),previous=preferred||primary.value;
    const group=box.closest('.event-signup'),button=group.querySelector('[data-signup-default]');
    primary.replaceChildren(...chosen.map(c=>new Option(c.value,c.value)));
    if(chosen.some(c=>c.value===previous))primary.value=previous;
    primary.parentElement.hidden=chosen.length<2;
    const ordered=chosen.sort((a,b)=>Number(b.value===primary.value)-Number(a.value===primary.value));
    const first=ordered.find(c=>!c.hasAttribute('data-waiting')),state=box.dataset.state;
    const queue=!first&&ordered.length&&state==='new';
    button.disabled=!first&&!queue;
    button.dataset.action=queue?'waitlist':'join';
    button.textContent=state==='confirmed'?'Update sign-up':queue?'Join waiting list':'Join event';
    box.querySelector('p[aria-live]').textContent=!ordered.length?'Tick all the roles you can cover. You take one place.':
      first?'Your spot would be '+first.value+'.'+(chosen.length>1?' Other choices show where you can cover.':''):
      state==='confirmed'?'Those roles are full. Keep your confirmed role ticked to offer cover.':
      state==='waiting'?'You’re already waiting. Leave the list before changing to other full roles.':
      'All selected roles are full. The first matching vacancy will confirm your place.';
    return ordered.map(c=>c.value);
  }
  function selection(button){
    const box=button.closest('.event-signup').querySelector('[data-event-choices]');
    return JSON.parse(box.dataset.choices);
  }
  function mount(root,events){
    for(const box of root.querySelectorAll('[data-event-choices]')){
      const id=box.dataset.eventChoices,event=events.find(e=>e.id===id);if(!event)continue;
      const mine=event.signups?.find(s=>s.own)||event.waitlist?.find(s=>s.own);
      const roles=drafts.get(id)?.roles||selected(mine);
      box.dataset.choices=JSON.stringify(update(box,roles[0]));
    }
  }
  document.addEventListener('change',event=>{
    const group=event.target.closest?.('.event-signup');
    const box=group?.querySelector('[data-event-choices]');if(!box)return;
    const roles=update(box);box.dataset.choices=JSON.stringify(roles);
    drafts.set(box.dataset.eventChoices,{roles,character:group.querySelector('[data-event-character]').value});
  });
  window.addEventListener?.('guild-access-reset',()=>drafts.clear());
  window.GuildWaitlist={render,controls,mount,selection,clear:id=>drafts.delete(id),character:id=>drafts.get(id)?.character};
})();
