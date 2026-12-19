(() => {
  'use strict';
  // Community data, linked beside the results. Omit nodes without a published minimum.
  const nodes = {
    Mining: [
      [1,'Poor Copper Vein'],[1,'Copper Vein'],[65,'Tin Vein'],[65,'Incendicite Mineral Vein'],
      [75,'Silver Vein'],[75,'Ooze Covered Silver Vein'],[75,'Lesser Bloodstone Deposit'],
      [125,'Iron Deposit'],[150,'Indurium Mineral Vein'],[155,'Gold Vein'],[155,'Ooze Covered Gold Vein'],
      [175,'Mithril Deposit'],[175,'Ooze Covered Mithril Deposit'],[230,'Truesilver Deposit'],
      [230,'Ooze Covered Truesilver Deposit'],[230,'Dark Iron Deposit'],[245,'Small Thorium Vein'],
      [245,'Ooze Covered Thorium Vein'],[275,'Rich Thorium Vein'],[275,'Ooze Covered Rich Thorium Vein'],
      [275,'Hakkari Thorium Vein']
    ],
    Herbalism: [
      [1,'Peacebloom'],[1,'Silverleaf'],[15,'Earthroot'],[50,'Mageroyal'],[70,'Briarthorn'],
      [85,'Stranglekelp'],[100,'Bruiseweed'],[115,'Wild Steelbloom'],[120,'Grave Moss'],
      [125,'Kingsblood'],[150,'Liferoot'],[160,'Fadeleaf'],[170,'Goldthorn'],[185,"Khadgar's Whisker"],
      [195,'Wintersbite'],[205,'Firebloom'],[210,'Purple Lotus'],[220,"Arthas' Tears"],[230,'Sungrass'],
      [235,'Blindweed'],[245,'Ghost Mushroom'],[250,'Gromsblood'],[260,'Golden Sansam'],[270,'Dreamfoil'],
      [280,'Mountain Silversage'],[285,'Plaguebloom'],[290,'Icecap'],[300,'Black Lotus']
    ]
  };
  const xpByLevel = [0,400,900,1400,2100,2800,3600,4500,5400,6500,7600,8800,10100,11400,12900,
    14400,16000,17700,19400,21300,23200,25200,27300,29400,31700,34000,36400,38900,41400,44300,
    47400,50800,54500,58600,62800,67100,71600,76100,80800,85700,90700,95800,101000,106300,111800,
    117500,123200,129100,135100,141200,147500,153900,160400,167100,173900,180800,187900,195000,202300,209800];
  const kits = ['None','Light','Medium','Heavy','Thick','Rugged'];
  const kitIds = [0,2304,2313,4265,8173,15564];
  const gearStats = ['Armour','Stamina','Agility','Strength','Attack power','Intellect','Spirit'];
  const totalXp = level => xpByLevel.slice(1, level).reduce((total,xp) => total + xp, 0);

  function xpPlan(level, progress, target, rate) {
    if (![level,progress,target,rate].every(Number.isSafeInteger) || level < 1 || level > 60 ||
        target < level || target > 60 || rate < 0 || progress < 0 || progress >= (xpByLevel[level] ?? 1)) return null;
    const earned = totalXp(level) + progress;
    const remaining = Math.max(0, totalXp(target) - earned);
    return {earned, remaining, next: (xpByLevel[level] ?? 0) - progress, minutes: rate ? Math.ceil(60 * remaining / rate) : null};
  }
  function gather(skill, minimum) {
    const gap = skill - minimum;
    return gap < 0 ? `${-gap} more needed` : gap < 25 ? 'Orange · best' :
      gap < 50 ? 'Yellow · likely' : gap < 100 ? 'Green · possible' : 'Grey · no gain';
  }
  function gearValues(stats, kit, multiplier, scaleKit) {
    const result = [...stats];
    result[0] = (stats[0] * multiplier + 8 * kit * (scaleKit ? multiplier : 1));
    result[1] += kit;
    return result;
  }
  function levelFit(template, level) {
    const minimum = template.minimum_level, range = template.recommended_level;
    if (minimum && level < minimum) return 'Below listed minimum';
    if (!range) return 'Range unknown';
    if (level < range.min) return `${range.min-level} ${range.min-level === 1 ? 'level' : 'levels'} to range`;
    if (level > range.max) return 'Above range';
    return 'In range';
  }
  // Unit tests can evaluate the same pure calculations in a DOM-free context.
  if (typeof document === 'undefined') return {nodes, gather, gearValues, xpPlan, levelFit};
  const tools = document.getElementById('tools');
  const skinning = tools?.querySelector('.tool-card');
  if (!skinning) return;

  const esc = text => String(text ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const fmt = number => number.toLocaleString('en-GB', {maximumFractionDigits:1});
  const option = (value, title, selected = false) =>
    `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(title)}</option>`;
  const link = (href, title) => `<a target="_blank" rel="noreferrer noopener" href="${esc(href)}">${esc(title)}</a>`;
  const button = (action, title, id = '') =>
    `<button type="button" class="button" data-action="${action}" data-id="${esc(id)}">${esc(title)}</button>`;
  const field = (id, label, value, min, max, required = true) =>
    `<label>${esc(label)}<input id="at-${id}" type="number" min="${min}" max="${max}" step="1" inputmode="numeric" value="${esc(value)}"${required ? ' required' : ''}></label>`;
  const source = text => `<p class="at-source">${text}</p>`;
  const tabs = {skinning:'Skinning', Mining:'Mining', Herbalism:'Herbalism', dungeons:'Dungeon finder',
    gear:'Gear comparison', xp:'XP planner', quests:'Dungeon quests'};
  const menu = document.createElement('div'), panel = document.createElement('article');
  menu.className = 'at-menu';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label','Choose a guild tool');
  menu.innerHTML = Object.entries(tabs).map(([key,title]) =>
    `<button type="button" class="button" data-tool="${key}" aria-pressed="${key === 'skinning'}">${title}</button>`).join('');
  panel.className = 'panel tool-card at-panel';
  panel.hidden = true;
  skinning.before(menu);
  skinning.after(panel);
  const el = id => panel.querySelector('#at-' + id);
  const num = id => el(id).valueAsNumber;
  const result = html => { el('result').innerHTML = html; };
  const output = '<div id="at-result" aria-live="polite"></div>';
  const roster = () => typeof members !== 'undefined' ? members : [];
  let account = null, templates = null, currentTool = 'skinning', generation = 0;
  let selectedDungeon = '', checklist = [], busy = false, observations = null;
  const characters = () => (account?.characters || []).map(c => roster().find(member => member.id === c.id) || c);
  const currentChar = () => characters().find(c => c.id === Number(el('character')?.value));
  const defaultLevel = () => characters()[0]?.level || 1;
  function characterOptions(choices, profession) {
    return choices.map(c => {
      const skill = c.professions?.find(p => p.name === profession)?.skill;
      const detail = profession ? (Number.isInteger(skill) ? `skill ${skill}` : 'skill unknown') : `level ${c.level || '?'}`;
      return option(c.id, `${c.name} · ${detail}`);
    }).join('');
  }
  function characterField(profession) {
    const choices = characters();
    if (!choices.length) return '';
    return `<label>Guild character<select id="at-character">${characterOptions(choices, profession)}</select></label>`;
  }
  async function request(path, data) {
    const response = await fetch(path, {cache:'no-store', ...(data ? {method:'POST',
      headers:{'Content-Type':'application/json', 'X-CSRF-Token':account?.csrf || ''}, body:JSON.stringify(data)} : {})});
    const body = await response.json();
    if (window.GuildAccess?.check(response,body)) throw new Error('Sign in again to reopen the guild hall.');
    if (!response.ok) throw new Error(body.error || 'Unable to load this data. Please try again.');
    return body;
  }

  function gatheringForm(name) {
    const skill = characters()[0]?.professions?.find(p => p.name === name)?.skill;
    panel.innerHTML = `<h2>${name} calculator</h2><div class="at-grid">${characterField(name)}
      ${field('skill','Current skill including bonuses',skill ?? '',0,500,false)}
      <label>${name === 'Mining' ? 'Deposit' : 'Herb'}<select id="at-node">${nodes[name].map(([min,title],i) => option(i,`${title} · ${min}`,i === 1 && name === 'Mining')).join('')}</select></label>
      </div>${output}${source(`Skill colours estimate the chance of a skill point, assuming you have room before your training cap. Check bonuses in game. Unverified nodes are omitted. ${link('https://www.foreverartisan.app/guides/'+name.toLowerCase()+'/', 'ForeverArtisan guide')}`)}`;
  }
  function gatheringResults() {
    const rows = nodes[currentTool], skill = num('skill'), [needed,title] = rows[Number(el('node').value)];
    if (!el('skill').validity.valid) return result('Enter a whole number from 0 to 500.');
    const known = Number.isInteger(skill);
    const next = rows.find(([min]) => min > skill)?.[0];
    const nextNames = rows.filter(([min]) => min === next).map(row => row[1]).join(', ');
    const summary = known ? `${gather(skill,needed)} · ${rows.filter(([min])=>min<=skill).length} of ${rows.length} within skill range` : 'Enter your skill to check availability.';
    result(`<div class="at-summary"><strong>${esc(title)} needs ${needed} ${currentTool}</strong>
      <span>${summary}</span>${next ? `<span>Next at ${next} · ${esc(nextNames)}</span>` : ''}</div>
      <div class="at-rows">${rows.map(([minimum,label]) => `<div class="at-line" data-ready="${known && skill>=minimum && skill<minimum+100}">
        <b>${esc(label)}</b><span>${minimum}${known ? ' · ' + gather(skill,minimum) : ''}</span></div>`).join('')}</div>`);
  }

  function xpForm() {
    const level = defaultLevel();
    panel.innerHTML = `<h2>XP planner</h2><div class="at-grid">${characterField()}
      ${field('level','Current level',level,1,60)}${field('progress','XP earned this level',0,0,209799)}
      ${field('target','Target level',60,1,60)}${field('rate','XP per hour (optional)','',1,10000000,false)}
      </div>${output}${source(`Only your starting level comes from the roster. Enter the XP shown on your bar and a typical hourly rate. The time estimate assumes a steady pace. ${link('https://wowforeverleveling.com/guides/wow-forever-xp-table','Forever XP table')}`)}`;
  }
  function xpResults() {
    const level = num('level'), target = num('target');
    const plan = xpPlan(level, num('progress'), target, el('rate').value ? num('rate') : 0);
    const maximum = (xpByLevel[level] ?? 1)-1;
    el('progress').max = maximum;
    if (!Number.isInteger(level) || level < 1 || level > 60) return result('Enter a level from 1 to 60.');
    if (!Number.isInteger(target) || target < level || target > 60) return result(`Choose a target level from ${level} to 60.`);
    if (!el('rate').validity.valid) return result('Enter a positive whole number as the hourly rate, or leave it blank.');
    if (!plan) return result(`Enter between 0 and ${fmt(maximum)} XP earned this level.`);
    const time = plan.minutes ? `At this pace · ${fmt(Math.floor(plan.minutes/60))}h ${plan.minutes%60}m to target` : '';
    const percent = 100*plan.earned/totalXp(60);
    result(`<div class="at-summary"><strong>${plan.remaining ? fmt(plan.remaining)+' XP to level '+target : 'Target reached'}</strong>
      <span>${level === 60 ? 'At level cap' : fmt(plan.next)+' XP to level '+(level+1)+' · '+fmt(num('progress'))+' / '+fmt(xpByLevel[level])+' this level'}</span>
      ${time ? `<span>${time}</span>` : ''}</div>
      <label>${fmt(plan.earned)} of ${fmt(totalXp(60))} XP to level 60 · ${percent.toFixed(2)}%
      <progress max="${totalXp(60)}" value="${plan.earned}"></progress></label>`);
  }

  function gearForm() {
    function gearColumn(side,name) {
      return `<fieldset><legend>${name}</legend><label>Armour kit<select id="at-${side}-kit">
        ${kits.map((kit,i) => option(i,kit)).join('')}</select></label>
        <small id="at-${side}-bonus"></small>
        ${gearStats.map((label,i) => field(side+'-'+i,label,'',0,100000,false)).join('')}</fieldset>`;
    }
    panel.innerHTML = `<h2>Gear comparison</h2><p>Enter each item’s stats before the kit. Leave a field empty for zero.</p>
      <div class="at-grid"><label>Armour from items<select id="at-form">
        <option value="1">Normal · ×1</option><option value="2.8">Bear Form · ×2.8</option>
        <option value="4.6">Dire Bear Form · ×4.6</option></select></label>
        <label>Kit armour in Bear Form<select id="at-scale"><option value="flat">Flat bonus</option>
        <option value="scale">Apply form multiplier</option></select></label></div>
      <div class="at-pair">${gearColumn('old','Current item')}${gearColumn('new','Replacement')}</div>
      ${output}
      ${source(`${link('https://db.icy-veins.com/wow-forever/spells/5487','Bear Form')} and ${link('https://db.icy-veins.com/wow-forever/spells/9634','Dire Bear Form')} estimates only scale item armour. Kit scaling is unverified, so try both settings. Talents, stat conversions and buffs are excluded.`)}
      <details><summary>Kit restrictions and sources</summary>
        <p>Kits apply to chest, legs, hands or feet. Check restrictions before buying.</p>
        ${['','No minimum listed','Level 5','Level 20 · item level 15','Level 30 · item level 25','Level 40 · item level 35'].map((name,i) => i ? `<p>${link('https://db.icy-veins.com/wow-forever/items/'+kitIds[i],kits[i]+' kit')} · ${name}</p>` : '').join('')}
      </details>`;
  }
  function gearResults() {
    const multiplier = Number(el('form').value);
    el('scale').disabled = multiplier === 1;
    for (const side of ['old','new']) {
      const kit = Number(el(side+'-kit').value);
      el(side+'-bonus').textContent = `+${kit*8} armour · +${kit} stam`;
    }
    if (panel.querySelector('input:invalid')) return result('Use whole stats between 0 and 100,000.');
    const values = side => gearValues(gearStats.map((_,i) => num(side+'-'+i) || 0),
      Number(el(side+'-kit').value), multiplier, el('scale').value === 'scale');
    const old = values('old'), replacement = values('new');
    const changes = gearStats.map((label,i) => {
      const diff = Math.round((replacement[i]-old[i])*10)/10;
      if (!diff) return '';
      return `<div class="at-line" data-ready="${diff>0}"><b>${label}</b>
        <span>${fmt(old[i])} → ${fmt(replacement[i])} <strong>(${diff>0 ? '+' : ''}${fmt(diff)})</strong></span></div>`;
    }).join('');
    const formBonus = multiplier > 1 ? `<span>Extra armour from the form · ${fmt(replacement[0]-numOrZero('new-0')-8*Number(el('new-kit').value))} on the replacement</span>` : '';
    result(`<div class="at-summary"><strong>${changes ? 'Changes with the replacement' : 'No stat changes'}</strong>${formBonus}</div>${changes}`);
  }
  const numOrZero = id => num(id) || 0;

  function dungeonForm() {
    panel.innerHTML = `<h2>Dungeon finder</h2><div class="at-grid">${characterField()}
      ${field('level','Character level',defaultLevel(),1,60)}
      <label>Show<select id="at-filter"><option value="range">Recommended for me</option>
        <option value="minimum">Meet listed minimum</option><option value="all">All levels</option></select></label>
      <label>Group type<select id="at-kind"><option value="Dungeon">Dungeons</option>
        <option value="Raid">Raids</option><option value="">Both</option></select></label>
      </div>${source('Uses the current event guide. Level alone cannot confirm entry, keys, faction, attunement or availability. Role counts are suggestions.')}
      ${output}${button('events','Open event organiser')}`;
  }
  function dungeonResults() {
    const level = num('level'), filter = el('filter').value, kind = el('kind').value;
    if (!el('level').validity.valid) return result('Enter a level from 1 to 60.');
    const matches = templates.filter(run => !kind || run.kind === kind).filter(run =>
      filter === 'range' ? levelFit(run,level) === 'In range' :
      filter === 'minimum' ? run.minimum_level && run.minimum_level <= level : true)
      .sort((a,b) => (a.recommended_level?.min ?? 99)-(b.recommended_level?.min ?? 99));
    result(`<p><strong>${matches.length} ${matches.length===1?'match':'matches'} at level ${level}</strong>${matches.length?'':' · Try “All levels” to see upcoming runs.'}</p>
      <div class="at-cards">${matches.map(run => {
        const range = run.recommended_level, roles = run.role_limits;
        const minimum = run.minimum_level ? `${run.minimum_level} (${esc(run.minimum_level_status)})` : 'unverified';
        return `<section class="at-run"><h3>${esc(run.name)}</h3><b>${levelFit(run,level)}</b>
          <span>Recommended ${range ? `${range.min}–${range.max}` : 'unknown'} · Minimum ${minimum}</span>
          <span>${run.capacity} players${roles ? ` · ${roles.Tank} tank / ${roles.Healer} heal / ${roles.Damage} DPS` : ''}</span>
          <details><summary>Entry and location</summary><p>${[run.location,run.access,run.entry_note,run.notes].filter(Boolean).map(esc).join(' · ') || 'Check access in game.'}</p></details>
          ${run.kind==='Dungeon' ? button('quests','Quest list',run.route_of || run.id) : ''}</section>`;
      }).join('')}</div>`);
  }

  function questForm() {
    const dungeons = templates.filter(row => row.kind === 'Dungeon' && !row.route_of).sort((a,b) => a.name.localeCompare(b.name));
    panel.innerHTML = `<h2>Dungeon quests</h2>
      <p>Choose a dungeon and add its quests for the guild. Tick the ones you have finished on this character. Routes share their dungeon’s list.</p>
      <div class="at-grid"><label>Dungeon<select id="at-dungeon">${dungeons.map(row => option(row.id,row.name,row.id===selectedDungeon)).join('')}</select></label>
      ${characterField()}</div>
      <div id="at-work">
        <div class="at-line"><p id="at-count"></p>${button('refresh','Refresh list')}</div>
        <div id="at-list"></div>
        <form id="at-add"><label>Quest name<input id="at-title" maxlength="120" required autocomplete="off"></label>
        <button class="button" type="submit">Add to guild list</button></form>
        <details id="at-import"><summary>Find quests in Blizzard’s area list</summary>
          <p>Pick the relevant area and check the quest before adding it. Area data can lag or be incomplete. An absent quest may still be available.</p>
          <div id="at-areas">${button('areas','Load areas')}</div><div id="at-observed"></div>
        </details>
      </div>
      <p id="at-feedback" role="status"></p>`;
    selectedDungeon = el('dungeon').value;
    el('add').addEventListener('submit',event => {
      event.preventDefault();
      if (el('title').value.trim()) saveList({action:'add',title:el('title').value.trim()});
    });
    saveList();
  }
  function showChecklist() {
    const character = currentChar();
    const done = row => row.completed.includes(character?.id);
    const knownNames = new Map(roster().map(member => [member.id, member.name]));
    el('count').textContent = character ? `${character.name} · ${checklist.filter(done).length} of ${checklist.length} complete` : 'Choose a verified character to mark progress.';
    el('list').innerHTML = checklist.map(row => {
      const names = row.completed.map(id => knownNames.get(id)).filter(Boolean);
      return `<div class="at-line" data-ready="${done(row)}"><div>
        <label class="at-check"><input type="checkbox" data-id="${row.id}" ${done(row)?'checked':''} ${character?'':'disabled'}>${esc(row.title)}</label>
        ${row.quest_id ? `<small>Quest #${row.quest_id} · </small>` : ''}${names.length ?
          `<details><summary>${names.length} marked complete</summary><p>${esc(names.join(', '))}</p></details>` : ''}
        </div>${row.can_remove ? button('remove','Remove',row.id) : ''}</div>`;
    }).join('') || '<p class="at-source">No quests listed yet. Add a name below or find one in Blizzard’s area list.</p>';
  }
  function showObserved() {
    if (!observations) return;
    const states = {completed:'Completed', in_progress:'In progress', not_observed:'Absent from logs', unknown:'Unknown'};
    const observed = observations.characters?.[0]?.checked_at;
    el('observed').innerHTML = observations.quests.length ?
      `<p>Blizzard snapshot${observed ? ' · '+esc(new Date(observed).toLocaleString()) : ''}. Your ticks stay separate.</p>` +
      observations.quests.map(quest => {
        const linked = checklist.some(row => row.quest_id === quest.id || row.title.toLowerCase() === quest.name.toLowerCase());
        return `<div class="at-line"><div><b>${esc(quest.name)}</b><br>${states[quest.characters[0]?.state] || 'Unknown'} · #${quest.id}</div>
          ${linked ? 'Listed' : button('import','Add quest',quest.id)}</div>`;
      }).join('') : '<p>No quests returned. Try a different area or add a quest by hand.</p>';
  }
  async function withFeedback(operation) {
    if (busy) return;
    busy = true;
    const version = generation;
    el('feedback').textContent = 'Updating…';
    el('work').setAttribute('aria-busy','true');
    const controls = [...panel.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
    controls.forEach(control => { control.disabled = true; });
    try {
      const apply = await operation();
      if (version !== generation) return;
      el('feedback').textContent = '';
      apply();
    } catch (error) {
      if (version !== generation) return;
      el('feedback').textContent = error.message || 'Could not update the list.';
      showChecklist();
    } finally {
      if (version === generation) {
        busy = false;
        controls.forEach(control => { control.disabled = false; });
        el('work').removeAttribute('aria-busy');
      }
    }
  }
  function saveList(change) {
    const focusId = change?.action === 'check' ? change.id : null;
    return withFeedback(async () => {
      const data = await request('/api/dungeon-checklist?dungeon='+encodeURIComponent(selectedDungeon),change);
      return () => {
        checklist = data.quests;
        if (change?.action === 'add' && !change.quest_id) el('title').value = '';
        showChecklist();
        showObserved();
        if (focusId) el('list').querySelector(`input[data-id="${focusId}"]`)?.focus({preventScroll:true});
        if (change) el('feedback').textContent = 'Saved.';
      };
    });
  }
  function loadAreas() {
    return withFeedback(async () => {
      const data = await request('/api/quests/areas');
      if (!data.areas?.length) throw new Error('Blizzard’s area list is unavailable. You can still add quests by hand.');
      return () => {
        const dungeon = templates.find(row => row.id === selectedDungeon)?.name;
        const normal = name => String(name).toLowerCase().replace(/^the /,'');
        el('areas').innerHTML = `<label>Quest area<select id="at-area">${option('','Choose an area')}
          ${data.areas.sort((a,b) => a.name.localeCompare(b.name)).map(area =>
            option(area.id,area.name,normal(area.name)===normal(dungeon))).join('')}</select></label>${button('compare','Check this area')}`;
      };
    });
  }
  function compareArea() {
    const area = el('area').value, character = currentChar();
    if (!area || !character) { el('feedback').textContent = 'Choose an area and your character first.'; return; }
    return withFeedback(async () => {
      const data = await request(`/api/quests/compare?area=${encodeURIComponent(area)}&characters=${character.id}`);
      return () => { observations = data; showObserved(); };
    });
  }
  function resetObserved() {
    observations = null;
    el('observed').replaceChildren();
    el('feedback').textContent = '';
  }

  function calculate() {
    if (currentTool in nodes) gatheringResults();
    if (currentTool === 'gear') gearResults();
    if (currentTool === 'xp') xpResults();
    if (currentTool === 'dungeons' && templates) dungeonResults();
  }
  async function open(key) {
    const version = ++generation;
    currentTool = key;
    checklist = [];
    observations = null;
    busy = false;
    for (const button of menu.children) button.setAttribute('aria-pressed', String(button.dataset.tool === key));
    skinning.hidden = key !== 'skinning';
    panel.hidden = !skinning.hidden;
    panel.replaceChildren();
    if (panel.hidden) return;
    if ((key === 'dungeons' || key === 'quests') && !templates) {
      panel.innerHTML = '<p role="status">Loading the event guide…</p>';
      try {
        const data = await request('/api/event-templates');
        if (version !== generation) return;
        if (!data.templates?.length) throw new Error('Guide unavailable');
        templates = data.templates;
      } catch {
        if (version === generation) panel.innerHTML = `<p role="status">Could not load the event guide.</p>${button('retry','Try again')}`;
        return;
      }
    }
    if (key in nodes) gatheringForm(key);
    if (key === 'gear') gearForm();
    if (key === 'xp') xpForm();
    if (key === 'dungeons') dungeonForm();
    if (key === 'quests') questForm();
    calculate();
  }
  menu.addEventListener('click',event => {
    const key = event.target.closest('button')?.dataset.tool;
    if (key && key !== currentTool) open(key);
  });
  panel.addEventListener('input',event => { if (event.target.type === 'number') calculate(); });
  panel.addEventListener('change',event => {
    const control = event.target;
    if (currentTool === 'quests') {
      if (control.id === 'at-dungeon') { selectedDungeon = control.value; open('quests'); }
      if (control.id === 'at-character' || control.id === 'at-area') { resetObserved(); showChecklist(); }
      if (control.type === 'checkbox') saveList({action:'check', id:Number(control.dataset.id), character_id:currentChar()?.id, done:control.checked});
      return;
    }
    if (control.id === 'at-character') {
      const character = currentChar();
      if (el('level')) el('level').value = character?.level || '';
      if (el('progress')) el('progress').value = 0;
      if (el('skill')) el('skill').value = character?.professions?.find(p => p.name===currentTool)?.skill ?? '';
    }
    if (control.id === 'at-level' && el('progress')) el('progress').value = 0;
    calculate();
  });
  panel.addEventListener('click',event => {
    const target = event.target.closest('button[data-action]');
    if (!target) return;
    const {action,id} = target.dataset;
    if (action === 'retry') open(currentTool);
    if (action === 'events') window.GuildRoute?.open('hall','events');
    if (action === 'quests') { selectedDungeon = id; open('quests'); menu.scrollIntoView({block:'nearest'}); }
    if (action === 'refresh') saveList();
    if (action === 'areas') loadAreas();
    if (action === 'compare') compareArea();
    if (action === 'import') {
      const quest = observations?.quests.find(row => row.id === Number(id));
      if (quest) saveList({action:'add',title:quest.name,quest_id:quest.id});
    }
    if (action === 'remove' && window.confirm('Remove this quest and all its ticks from the guild list?')) saveList({action:'remove',id:Number(id)});
  });
  function clear() {
    account = null;
    templates = null;
    selectedDungeon = '';
    open('skinning');
  }
  window.addEventListener('guild-member',event => {
    if (!event.detail?.verified) { clear(); return; }
    if (account && account.user_id !== event.detail.user_id) clear();
    const oldIds = account?.characters?.map(c => c.id).join(',');
    account = event.detail;
    if (currentTool !== 'skinning' && currentTool !== 'gear' && oldIds !== characters().map(c=>c.id).join(',')) open(currentTool);
  });
  window.addEventListener('guild-data',() => {
    const select = el('character');
    if (!select) return;
    const previous = select.value;
    select.innerHTML = characterOptions(characters(),currentTool in nodes ? currentTool : null);
    select.value = previous;
    if (currentTool === 'quests' && !busy) showChecklist();
  });
  window.addEventListener('guild-access-reset', clear);
})();
