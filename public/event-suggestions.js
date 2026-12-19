(()=>{
  'use strict';
  const combat=['Tank','Healer','Damage'];
  const esc=value=>escapeHTML(String(value??''));
  const roles=character=>combat.filter(r=>character?.preferred_roles?.includes(r));
  function vacancies(event){
    const taken=event.signups||[],queue=event.waitlist||[],limits=event.role_limits;
    const places=Math.max(0,event.capacity-taken.length);
    return Object.fromEntries(combat.map(role=>{
      const held=queue.some(q=>!limits||(q.roles||[q.role]).includes(role));
      const free=limits?Math.max(0,(limits[role]||0)-taken.filter(s=>s.role===role).length):places;
      return [role,held?0:Math.min(places,free)];
    }));
  }
  function overlap(a,b){
    const start=e=>Date.parse(e.starts_at),end=e=>start(e)+Number(e.duration_minutes||120)*60000;
    return b.status==='open'&&start(a)<end(b)&&start(b)<end(a);
  }
  function candidates(event,hall){
    const blocked=new Set();
    for(const other of [event,...(hall.events||[]).filter(e=>e.id!==event.id&&overlap(event,e))]){
      for(const signup of other.signups||[])blocked.add(Number(signup.character_id));
      if(other===event)for(const q of other.waitlist||[])blocked.add(Number(q.character_id));
    }
    const slots=vacancies(event),pool={Tank:[],Healer:[],Damage:[]},guide=event.template_guidance||{};
    for(const [player,person] of (hall.people||[]).entries()){
      const characters=person.characters||[];
      if(characters.some(c=>blocked.has(Number(c.id))))continue;
      const best={};
      for(const c of characters){
        const below=guide.minimum_level&&c.level&&c.level<guide.minimum_level;
        if(below)continue;
        const levelHint=!c.level?'Level unknown':guide.recommended_level?.min>c.level?'Below recommended':'';
        for(const role of roles(c)){
          if(!slots[role])continue;
          const primary=c.primary_role===role;
          const score=(levelHint?0:8)+(primary?4:0)+(c.is_main?1:0);
          if(!best[role]||best[role].score<score)best[role]={player,role,primary,score,levelHint,character:c,display:person.display_name};
        }
      }
      for(const choice of Object.values(best))pool[choice.role].push(choice);
    }
    for(const options of Object.values(pool))options.sort((a,b)=>b.score-a.score||a.character.name.localeCompare(b.character.name));
    return {slots,pool};
  }
  function picks(event,hall){
    const {slots,pool}=candidates(event,hall),chosen=[],assigned=new Map();
    const open=combat.filter(r=>slots[r]>0).sort((a,b)=>pool[a].length/slots[a]-pool[b].length/slots[b]);
    // Match scarce roles first. Reassign a suggestion only when an alternative
    // can fill its old place. A linked player never fills two slots with alts.
    function place(index,role,seen){
      const choices=pool[role];
      for(const used of [false,true])for(const c of choices){
        if(seen.has(c.player)||assigned.has(c.player)!==used)continue;
        const previous=assigned.get(c.player);
        seen.add(c.player);
        if(!used||place(previous,chosen[previous].role,seen)){
          chosen[index]=c;assigned.set(c.player,index);return true;
        }
      }
      return false;
    }
    for(const role of open)for(let n=0;n<slots[role];n++)if(!place(chosen.length,role,new Set()))break;
    return {slots,chosen};
  }
  function organiser(event,hall){
    if(!event.can_edit||!event.role_limits||!['Dungeon','Raid'].includes(event.kind))return '';
    const {slots,chosen}=picks(event,hall);
    const total=Object.values(slots).reduce((sum,n)=>sum+n,0);if(!total)return '';
    const groups=combat.filter(r=>slots[r]).map(r=>{
      const choices=chosen.filter(s=>s.role===r),missing=slots[r]-choices.length;
      return `<section><h5>${r} · ${slots[r]} open</h5>${choices.map(({character:c,display,primary,levelHint})=>
        `<p><strong>${esc(c.name)}</strong>${display&&display!==c.name?' · '+esc(display):''}<small>${c.level?'Lv '+esc(c.level)+' · ':''}${primary?'Primary role':'Additional role'}${levelHint?' · '+levelHint:''}</small></p>`).join('')}
        ${missing?`<small>${missing} without a match</small>`:''}</section>`;
    }).join('');
    return `<details class="event-picks"><summary>Suggested players · ${chosen.length} of ${total} openings</summary>
      <p>Based on saved roles and level guidance. Each player appears once. Confirm availability with them before planning around these suggestions.</p><div>${groups}</div></details>`;
  }
  function advice(event,c){
    if(!['Dungeon','Raid'].includes(event.kind)||!c||event.signups?.some(s=>s.own)||event.waitlist?.some(s=>s.own))return '';
    const slots=vacancies(event),allowed=roles(c).filter(r=>!event.role_limits||event.role_limits[r]);
    if(!roles(c).length)return '<p class="role-tip"><a href="#members" data-route="members">Set your character roles</a> for a suggestion, or pick a role below.</p>';
    if(!allowed.length)return '';
    const open=allowed.filter(r=>slots[r]>0);
    const list=open.length?open:allowed;
    const role=list.includes(c.primary_role)?c.primary_role:list[0];
    const reason=!open.length?'Your saved roles are full. Join the waiting list if you’re free.':
      role===c.primary_role?'Your primary role has an opening.':'Your additional role has an opening.';
    return `<div class="role-tip"><span><strong>${open.length?'Suggested':'Wait for'} · ${role}</strong> ${reason}</span><button class="button" type="button" data-use-role="${role}">Use ${role}</button></div>`;
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('[data-use-role]');if(!button)return;
    const group=button.closest('.event-signup'),role=button.dataset.useRole;
    const input=[...group.querySelectorAll('[data-role-choice]')].find(c=>c.value===role&&!c.disabled);
    if(!input)return;
    input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));
    const primary=group.querySelector('[data-role-primary]');primary.value=role;primary.dispatchEvent(new Event('change',{bubbles:true}));
    input.focus();
  });
  window.GuildEventSuggestions={organiser,advice,picks};
})();
