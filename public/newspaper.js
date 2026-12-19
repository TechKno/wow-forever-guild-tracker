(()=>{
  const panel=document.getElementById('newspaper');if(!panel)return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=(t,year=false)=>new Date(t).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',...(year?{year:'numeric'}:{})});
  const local=t=>new Date(t).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  const tally=(n,single,many=single+'s')=>n+' '+(n===1?single:many);
  const editor=SITE_BRAND.botName;
  const list=names=>new Intl.ListFormat('en-GB',{type:'conjunction'}).format(names);
  const quips=[
    'I proofread the whole paper twice. Then someone pointed at the guild name.',
    'A small correction to last week’s paper. “One quick run” is not a unit of time.',
    'If you see a typo, it’s a family tradition. If you see two, I was healing.',
    'Please send corrections on the back of a spare bag. A large one, ideally.',
    'My favourite profession is still standing beside the mailbox waiting for someone else to finish theirs.',
    'We promise we play better than we spell. I have been asked to leave it at that.',
    'I had a beautifully written paragraph about stealth. I can’t find it.',
    'Please remember to feed your pets. The editorial staff will also accept snacks.',
    'The shortest route to a dungeon is to follow someone who knows where it is. I am rarely that person.',
    'An empty bag slot is a wonderful thing. I hope to see one again someday.',
    'The next person to say “just one more pull” gets to write next week’s paper.',
    'I checked every name in this issue. The one above the front door is a lost cause.',
    'I’ve put the kettle on. Whoever has the last biscuit is on summoning duty.'
  ];
  let serial=0,selected=0;
  function editionCopy(data){
    const {sections:s,crafts,week}=data;
    const levels=s.level.stories,arrivals=s.joined.stories.map(r=>r.name),skills=s.skill.stories,recipes=s.recipe.stories;
    const front=levels[0],first=recipes[0],artisan=skills[0],issue=Math.floor(Date.parse(data.start)/604800000);
    const pick=options=>options[issue%options.length];
    let heading,lead;
    if(front){
      const gain=front.from?front.to-front.from:0;
      heading=front.to===60?`Level 60 for ${front.name}!`:gain>=3?pick([`${front.name} climbs from ${front.from} to ${front.to}`,`Level ${front.to} already, ${front.name}?`,`${front.name} puts ${gain} levels on the board`]):`Three cheers for ${front.name}!`;
      const others=s.level.characters-1;
      const tail=others>0?` ${others===1?'One other character also levelled up':others+' other characters also gained levels'} this week.`:'';
      lead=front.to===60?'That’s a milestone worth stopping for. Raise a mug and give a level 60 guildmate a proper cheer!':
        gain>=3?pick([`I had to check the numbers twice. That’s ${gain} levels between entries in the ledger. ${front.name}, save a little rested XP for the rest of us!`,
        `The ledger had ${front.name} at level ${front.from}. By ${date(front.observed_at)}, we were writing down ${front.to}. At this rate I’ll need a bigger pot of ink.`,
        `The last time I set this line in type it said level ${front.from}. Now it’s ${front.to}. Someone buy ${front.name} a drink before I have to change it again.`]):
        `Word reached the tavern on ${date(front.observed_at)} that ${front.name} had made it to level ${front.to}. Give them a cheer next time you pass them in town.`;
      lead+=tail;
    }else if(arrivals.length){
      heading=arrivals.length===1?`Pull up a chair, ${arrivals[0]}`:'Make room at the long table';
      lead='The best part of opening the ledger is finding a new name. If you’re putting a group together, there’s a good place to start.';
    }else if(first){
      heading=`Fresh from ${first.name}’s workbench`;
      lead=`There’s something new in the ${first.profession} book${first.items[0]?' — '+first.items[0]:''}. I hope somebody remembered to bring the materials.`;
    }else if(artisan){
      heading=`${artisan.name} has been busy`;
      lead=`${artisan.profession} went from ${artisan.from} to ${artisan.to}. That’s ${artisan.to-artisan.from} points of practice worth a round of applause.`;
    }else if(crafts.total){
      heading='Special delivery!';
      lead=`The guild closed out ${tally(crafts.total,'crafting order')} this week. A tip of the hat to everyone who pitched in.`;
    }else{
      heading='A quiet week at the inn';
      lead=week?'No milestones made it into this edition. Some weeks the best stories stay in guild chat.':'There’s still room on the front page. Who’s up for organising a run?';
    }
    const welcome=arrivals.length?`A warm welcome to ${list(arrivals.slice(0,8))}${arrivals.length>8?' and '+(arrivals.length-8)+' more familiar faces in the making':''}. ${week?'Glad you found us!':'Give them a wave in guild chat and see if they need a hand with anything.'}`:'';
    const milestones=levels.slice(1,7).map(r=>`${r.name} (${r.to})`);
    const cheers=milestones.length?`A cheer, too, for ${list(milestones)}. A well-earned “grats” all round!`:'';
    const workshop=recipes.slice(0,4).map((r,i)=>{
      const examples=list(r.items.slice(0,2));
      if(!examples)return `${r.name} added to their ${r.profession} recipe book.`;
      return [`${r.name} added ${examples} to their ${r.profession} book.`,
        `Over in ${r.profession}, ${r.name} picked up ${examples}.`,
        `${examples} also turned up in ${r.name}’s ${r.profession} book.`,
        `And a tip of the hat to ${r.name} for learning ${examples}.`][i];
    });
    const practice=skills.slice(0,3).map((r,i)=>[
      `${r.name} took ${r.profession} from ${r.from} to ${r.to}, a gain of ${tally(r.to-r.from,'point')}.`,
      `${r.name} also reached ${r.to} in ${r.profession}, up from ${r.from}.`,
      `And ${r.name}’s ${r.profession} went from ${r.from} to ${r.to}.`][i]);
    const orders=crafts.total?`Our crafters filled ${tally(crafts.total,'order')} this week. ${crafts.items.length?'The order book included '+list(crafts.items.slice(0,3).map(o=>o.quantity+' × '+o.item_name))+'.':''} Thanks to everyone who helped gather the bits and pieces.`:'';
    return {heading,lead,welcome,cheers,workshop,practice,orders,quip:quips[(issue+6)%quips.length]};
  }
  function article(title,lines){
    const body=[lines].flat().filter(Boolean);
    return body.length?`<section><h3>${esc(title)}</h3>${body.map(text=>`<p>${esc(text)}</p>`).join('')}</section>`:'';
  }
  function render(data){
    const {week,start,end,diary}=data,copy=editionCopy(data);
    const guild=document.title.split(' · ')[0];
    const columns=[
      article('New faces at the inn',copy.welcome)+article('The roll of honour',copy.cheers),
      article('Who can make what?',copy.workshop)+article('Practice makes perfect',copy.practice),
      article('From the postbag',copy.orders)+`<section><h3>${week?'In the diary':'Fancy a run?'}</h3>${diary.map(e=>`<div class="ink-entry"><strong>${esc(e.title)}</strong><p>${esc(local(e.starts_at))} · ${esc(e.kind)}</p></div>`).join('')||(week?'<p>Nothing on the calendar that week.</p>':'<p>Nothing in the diary for the next seven days. Pick a dungeon, put a couple of dates to a vote and see who’s free.</p>')}
        <a href="#events" data-route="events">${week?'Visit the event board':diary.length?'Choose a role':'Suggest some dates'} →</a></section>`
    ].filter(Boolean);
    panel.innerHTML=`<div class="press-nav"><button type="button" class="button" data-week="${week+1}" ${week>=12?'disabled':''}>← Older</button>
      <label>Edition <select aria-label="Weekly edition">${Array.from({length:13},(_,i)=>`<option value="${i}" ${i===week?'selected':''}>${i===0?'This week':i===1?'Last week':date(+new Date(start)+(week-i)*604800000,true)}</option>`).join('')}</select></label>
      <button type="button" class="button" data-week="${week-1}" ${week===0?'disabled':''}>Newer →</button></div>
      <article class="press-paper">
      <header><div class="press-kicker">${esc(guild)} &nbsp; ✦ &nbsp; Members’ edition</div>
      <h2>The Guild Gazette</h2><div class="press-dateline"><span>${date(start)} – ${date(Date.parse(end)-1,true)} · UTC</span><span>${week?'From the archive':'This week so far'}</span></div></header>
      <div class="press-lead"><div><h3>${esc(copy.heading)}</h3><p>${esc(copy.lead)}</p></div>
        <aside class="press-editor"><div class="press-kicker">A note from the editor</div><blockquote>“${esc(copy.quip)}”</blockquote><b>— ${esc(editor)}</b></aside>
      </div>
      <div class="press-columns">${columns.map(col=>`<div>${col}</div>`).join('')}</div>
      <div class="press-end">✦ &nbsp; Picked from the <a href="#history" data-route="history">Guild chronicle</a>, <a href="#crafting" data-route="crafting">craft requests</a> and calendar. Each issue covers a week from Monday UTC. Dates reflect when the news reached us. Calendar times are local and plans can change.</div></article>`;
  }
  async function load(week=selected){
    if(panel.hidden)return;
    const id=++serial;selected=week;
    panel.innerHTML='<p role="status">Setting the type…</p>';
    try{
      const response=await fetch('/api/newspaper?week='+week,{cache:'no-store'}),data=await response.json();
      if(id!==serial||window.GuildAccess?.check(response,data))return;
      if(!response.ok)throw new Error();
      render(data);
    }catch{if(id===serial)panel.innerHTML='<p role="alert">This edition could not be loaded.</p><button class="button" data-week="0">Try this week</button>';}
  }
  panel.addEventListener('click',e=>{const b=e.target.closest('[data-week]');if(b&&!b.disabled)load(Number(b.dataset.week));});
  panel.addEventListener('change',e=>{if(e.target.matches('select'))load(Number(e.target.value));});
  window.addEventListener('guild-access-reset',()=>{serial++;selected=0;panel.replaceChildren();});
  window.GuildNewspaper={load:()=>load(0)};
  load();
})();
