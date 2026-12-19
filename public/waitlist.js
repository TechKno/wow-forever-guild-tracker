(()=>{
  'use strict';
  const esc=value=>escapeHTML(String(value));
  function controls(event,roles){
    const queue=event.waitlist||[],waiting=queue.find(q=>q.own);
    const signups=event.signups||[],mine=signups.find(s=>s.own),limits=event.role_limits;
    let open=0,available=0;
    const options=roles.map(role=>{
      const cap=limits?Number(limits[role]||0):event.capacity;
      const used=signups.filter(s=>s.role===role).length;
      const held=queue.some(q=>!limits||q.role===role);
      const existing=mine?.role===role;
      const full=!existing&&(limits||!mine)&&(signups.length>=event.capacity||used>=cap||held);
      const joinQueue=full&&cap>0&&!mine&&!waiting;
      const disabled=!existing&&(cap===0||full&&!joinQueue);
      if(!disabled)available++;
      if(!full&&!disabled)open++;
      const label=cap===0?'Unavailable':joinQueue?'Waiting list':full?'Full':'';
      return `<option value="${esc(role)}" ${existing?'selected':''} ${disabled?'disabled':''} ${joinQueue?'data-waiting':''}>${esc(role)}${limits?' ('+used+'/'+cap+')':''}${label?' · '+label:''}</option>`;
    }).join('');
    if(!available)return '';
    const action=open?'join':'waitlist';
    const label=mine?'Update sign-up':open?'Join event':'Join waiting list';
    return `<select data-event-role="${esc(event.id)}" aria-label="Role for ${esc(event.title)}"><option value="">Choose your role</option>${options}</select>
      <button class="button" data-event="${esc(event.id)}" data-action="${action}" data-signup-default="${action}" ${mine?'':'disabled'}>${label}</button>`;
  }
  function render(event,roles){
    const queue=event.waitlist||[],waiting=queue.find(q=>q.own),signups=event.signups||[];
    const full=signups.length>=event.capacity||roles.some(role=>event.role_limits?.[role]>0&&signups.filter(s=>s.role===role).length>=event.role_limits[role]);
    if(!queue.length&&(!full||signups.some(s=>s.own)))return '';
    const scope=event.role_limits?'for each role':'across all roles';
    const places=queue.map(q=>`<li><span><b>#${Number(q.position)}</b> ${esc(q.role)}</span><strong>${esc(q.character_name||'Guild member')}${q.own?' · You':''}</strong></li>`).join('');
    const status=waiting?`<p class="waitlist-status">You're #${Number(waiting.position)}${event.role_limits?' for '+esc(waiting.role):' in line'}. ${waiting.source==='discord'?'Remove your reaction or leave here to withdraw. ':''}Joining another role removes your waiting place.</p>
      <button class="button" data-event="${esc(event.id)}" data-action="unwaitlist">Leave waiting list</button>`:'';
    return `<section class="event-waitlist" aria-label="Waiting list for ${esc(event.title)}">
      <h4>Waiting list${queue.length?' · '+queue.length:''}</h4>
      <p>${queue.length?'':'Choose a full role below to join. '}Places are confirmed automatically in order ${scope} when someone drops out.</p>
      ${places?'<ul>'+places+'</ul>':''}${status}</section>`;
  }
  document.addEventListener('change',event=>{
    const select=event.target.closest?.('[data-event-role]');
    if(!select)return;
    const button=select.closest('.event-signup')?.querySelector('[data-signup-default]');
    if(!button)return;
    const action=select.value?(select.selectedOptions[0].hasAttribute('data-waiting')?'waitlist':'join'):button.dataset.signupDefault;
    button.disabled=!select.value;
    if(action===button.dataset.action)return;
    button.dataset.action=action;
    button.textContent=action==='waitlist'?'Join waiting list':'Join event';
  });
  window.GuildWaitlist={render,controls};
})();
