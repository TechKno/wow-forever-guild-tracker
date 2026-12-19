// Curated planning data, not a Blizzard API response. Source status belongs to
// each field: a published level range does not establish an entry restriction.
const newDungeons={title:'Blizzard: Explore the New Dungeons of World of Warcraft: Forever (20 October 2026)',url:'https://news.blizzard.com/en-us/article/24301455/explore-the-new-dungeons-of-world-of-warcraft-forever'};
const raids={title:'Blizzard: Forever Raid Overview — Locations, Raid Sizes, and Attunement (October 2026)',url:'https://news.blizzard.com/en-us/article/24303009/world-of-warcraft-forever-raid-overviewlocations-raid-sizes-and-attunement'};
const groupFinder={title:'Endgame Tools: Forever Group Finder data (client build 1.60.1.71542)',url:'https://endgametools.com/en/wow-forever/dungeons'};
const spireFinder={title:'Endgame Tools: Lower and Upper Blackrock Spire Group Finder entries',url:'https://endgametools.com/en/wow-forever/dungeons/blackrock-spire#wings'};
const launch={title:'Blizzard: World of Warcraft: Forever Now Live! (4 November 2026)',url:'https://news.blizzard.com/en-us/article/24315820/world-of-warcraft-forever-now-live'};
const original=[
  ['ragefire-chasm','Ragefire Chasm',13,18,'Orgrimmar',60,'The Group Finder lists this dungeon for the Horde.'],
  ['deadmines','The Deadmines',17,26,'Moonbrook, Westfall',120],
  ['wailing-caverns','Wailing Caverns',15,24,'The Barrens',120],
  ['shadowfang-keep','Shadowfang Keep',20,30,'Silverpine Forest',120],
  ['blackfathom-deeps','Blackfathom Deeps',24,32,'Ashenvale',120],
  ['the-stockade','The Stockade',24,32,'Stormwind City',60,'Listed as Stormwind Stockade for the Alliance in the Group Finder.'],
  ['gnomeregan','Gnomeregan',29,38,'Dun Morogh',150],
  ['razorfen-kraul','Razorfen Kraul',29,38,'Southern Barrens',120],
  ['scarlet-monastery-graveyard','Scarlet Monastery: Graveyard',30,38,'Tirisfal Glades',90,'A wing of Scarlet Monastery, offered as a separate run rather than a separate dungeon complex.'],
  ['scarlet-monastery-library','Scarlet Monastery: Library',33,41,'Tirisfal Glades',90,'A wing of Scarlet Monastery, offered as a separate run rather than a separate dungeon complex.'],
  ['scarlet-monastery-armory','Scarlet Monastery: Armory',36,44,'Tirisfal Glades',90,'A wing of Scarlet Monastery, offered as a separate run rather than a separate dungeon complex.'],
  ['scarlet-monastery-cathedral','Scarlet Monastery: Cathedral',38,46,'Tirisfal Glades',90,'A wing of Scarlet Monastery, offered as a separate run rather than a separate dungeon complex.'],
  ['uldaman','Uldaman',41,51,'Badlands',150],
  ['razorfen-downs','Razorfen Downs',37,46,'Southern Barrens',120],
  ['zul-farrak',"Zul'Farrak",44,54,'Tanaris',120],
  ['maraudon','Maraudon',46,55,'Desolace',180,'Choose the intended route and bosses with the party before the run.'],
  ['sunken-temple',"The Temple of Atal'Hakkar",50,60,'Swamp of Sorrows',150,'Also called Sunken Temple.'],
  ['blackrock-depths','Blackrock Depths',52,60,'Blackrock Mountain',180,'This sprawling dungeon supports different run goals. State the intended route and bosses.'],
  ['lower-blackrock-spire','Lower Blackrock Spire',55,60,'Blackrock Mountain',150,'The Group Finder lists this wing separately from Upper Blackrock Spire.'],
  ['upper-blackrock-spire','Upper Blackrock Spire',59,60,'Blackrock Mountain',150,'Use the ten-player Upper listing. The five-player Lower wing shares its map.',{capacity:10,role_limits:{Tank:2,Healer:2,Damage:6}}],
  ['dire-maul-east','Dire Maul: East',54,60,'Feralas',120,'One of Dire Maul’s three wings, offered as a separate run.'],
  ['dire-maul-west','Dire Maul: West',56,60,'Feralas',150,'One of Dire Maul’s three wings, offered as a separate run.'],
  ['dire-maul-north','Dire Maul: North',56,60,'Feralas',120,'One of Dire Maul’s three wings. State whether the party plans a tribute run.'],
  ['stratholme-living','Stratholme: Living',58,60,'Eastern Plaguelands',150,'A route within Stratholme, offered as a separate run rather than another dungeon complex.'],
  ['stratholme-undead','Stratholme: Undead',58,60,'Eastern Plaguelands',150,'A route within Stratholme, offered as a separate run rather than another dungeon complex.'],
  ['scholomance','Scholomance',58,60,'Western Plaguelands',150]
];
const additions=[
  ['hall-of-thanes','Hall of Thanes',13,18,'Beneath Ironforge, Dun Morogh',120,'Horde groups must travel through Alliance territory.'],
  ['ruins-of-lordaeron','Ruins of Lordaeron',15,20,'Ruins above the Undercity, Tirisfal Glades',120,'Alliance groups must travel through Horde territory.'],
  ['excavation-site-wetlands','Excavation Site: Wetlands',24,29,'Above Whelgar’s Excavation, Wetlands',120,'Use the entrance above Whelgar’s Excavation.'],
  ['city-of-dalaran','City of Dalaran',28,33,'Dalaran, Alterac Mountains',150,'Requires the Dalaran attunement questline. Alliance begins with An Alarming Request in Southshore; Horde begins with Key to the City and Prison Break-In in Tarren Mill.'],
  ['the-drowned-city','The Drowned City',35,40,'Stranglethorn coast, west of Grom’gol',150,'The entrance is below the water.'],
  ['kroldok-stronghold',"Krol'dok Stronghold",40,45,'Riverglades',150,'Several paths pass through the stronghold.'],
  ['alcaz-prison','Alcaz Prison',48,53,'Alcaz Island, Dustwallow Marsh',150,'Arrange travel to the island with your party.'],
  ['blackmaw-hold','Blackmaw Hold',55,60,'Azshara',180,'A large dungeon with multiple routes.'],
  ['shapers-terrace',"Shaper's Terrace",58,60,'Northern hills of Un’Goro Crater',150,'Pick a meeting point in the northern hills of Un’Goro.']
];
const entryDB={title:'ForeverDB · entrance data from the Forever client',url:'https://foreverdb.net/dungeons/overview'};
const entryGuide={title:'Wowhead · Forever dungeon entry levels',url:'https://www.wowhead.com/forever/guide/dungeons-overview-locations-details'};
const entryTable={title:'Zockify · minimum levels and Group Finder ranges',url:'https://www.zockify.com/forever/dungeons/'};
const keys={title:'WoW Handbook · Forever keys and attunements',url:'https://wowhandbook.com/news/wow-forever-level-60-dungeon-keys-attunements/'};
const blackrock={title:'Icy Veins · Blackrock Depths routes and key',url:'https://www.icy-veins.com/wow-forever/blackrock-depths-guide'};
const prison={title:'Warcraft Tavern · Blackrock Depths and prison cells',url:'https://www.warcrafttavern.com/forever/guides/blackrock-depths/'};
const maraudon={title:'Icy Veins · Maraudon entrances and Scepter',url:'https://www.icy-veins.com/wow-forever/maraudon-guide'};
const tribute={title:'Icy Veins · Dire Maul North and tribute',url:'https://www.icy-veins.com/wow-forever/dire-maul-north-guide'};
const barrow={title:'Icy Veins · Barrow Deeps and the Brooch',url:'https://www.icy-veins.com/wow-forever/barrow-deeps-overview'};
const opening={title:'Blizzard · Forever raids opened on 9 December',url:'https://news.blizzard.com/en-us/article/24320506/world-of-warcraft-forever-raids-go-live-december-9'};

// Numeric dungeon guidance requires corroboration. Older versions of WoW,
// quest levels and the bottom of a recommended range are not entry evidence.
const entryGuides={
  'ragefire-chasm':10,'wailing-caverns':10,deadmines:10,'shadowfang-keep':14,
  'blackfathom-deeps':15,'the-stockade':15,gnomeregan:19,'razorfen-kraul':25,
  'scarlet-monastery':20,'razorfen-downs':35,uldaman:30,'zul-farrak':39,
  'sunken-temple':45,'lower-blackrock-spire':48,'upper-blackrock-spire':48
};
const disputed=new Set(['maraudon','blackrock-depths','dire-maul','scholomance','stratholme']);
const access={
  gnomeregan:'Optional shortcut · The Workshop Key from Electrocutioner 6000 opens the back entrance.',
  'scarlet-monastery-library':'Key run · Collect the Scarlet Key from Doan’s Strongbox after Arcanist Doan for Armory and Cathedral.',
  'scarlet-monastery-armory':'Group door · Bring a Scarlet Key from the Library or arrange a lock opener.',
  'scarlet-monastery-cathedral':'Group door · Bring a Scarlet Key from the Library or arrange a lock opener.',
  'city-of-dalaran':'Attunement · Plan the Dalaran quest chain. Arrange a Dalaran Sewer Key from Heart of Disruption for the sewer entrance.',
  'zul-farrak':'Optional boss · Bring the Mallet of Zul’Farrak to summon Gahz’rilla at the pool.',
  maraudon:'Optional shortcut · One Scepter of Celebras opens the portal to Earth Song Falls. The orange and purple routes bypass the need for it.',
  'blackrock-depths':'Inner doors · Arrange a Shadowforge Key for shortcuts and the upper city. The prison and arena can be reached without it.',
  'upper-blackrock-spire':'Group door · One member needs the Seal of Ascension to open the upper wing. Start the chain in Lower Blackrock Spire.',
  'lower-blackrock-spire':'Key run · The Unadorned Seal of Ascension and three gemstones are used to unlock the upper wing.',
  'dire-maul-east':'Key run · Chase Pusillin for the Crescent Key to the north and west entrances.',
  'dire-maul-north':'Group door · Bring the Crescent Key from Pusillin in Dire Maul East or arrange a lock opener.',
  'dire-maul-west':'Group door · Bring the Crescent Key from Pusillin in Dire Maul East or arrange a lock opener.',
  scholomance:'Group door · Bring a Skeleton Key or arrange a lock opener. The key chain starts at Chillwind Camp or the Bulwark.',
  'stratholme-living':'Key run · Enter through the main gate. Magistrate Barthilas drops the Key to the City for the service entrance.',
  'stratholme-undead':'Service gate · Bring the Key to the City from Magistrate Barthilas or arrange a lock opener.',
  'shapers-terrace':'Console supplies · Bring power crystals from Un’Goro for the consoles inside.',
  'onyxias-lair':'Personal attunement · Every raider must have the Drakefire Amulet in their bags. It need not be equipped.',
  'barrow-deeps':'Inside the raid · No entry attunement reported. The Brooch of the Wardens opens the prison for the final bosses.',
  'hyjal-summit':'No entry attunement reported. Agree which path to take after the opening guardian.'
};
const common={kind:'Dungeon',capacity:5,role_limits:{Tank:1,Healer:1,Damage:3},role_status:'suggested',status:'available'};
function dungeon([id,name,min,max,location,duration_minutes,extra='',group],published){
  const family=id.replace(/^(scarlet-monastery|dire-maul|stratholme)-.+$/,'$1');
  const minimum_level=entryGuides[family]??null;
  const basis=published?'verified':'group_finder';
  const sources=published?[newDungeons,launch]:[groupFinder,...(id.endsWith('-blackrock-spire')?[spireFinder]:[])];
  if(!published)sources.push(entryDB,entryGuide,entryTable);
  if(access[id]&&id!=='shapers-terrace')sources.push(keys);
  if(id==='maraudon')sources.push(maraudon);
  if(id==='blackrock-depths')sources.push(blackrock);
  let entry_note='';
  if(disputed.has(family))entry_note='Sources disagree on the entry level. Confirm in game before travelling.';
  else if(minimum_level===null)entry_note='Blizzard publishes a recommended range. A separate minimum has not been corroborated.';
  else if(!['ragefire-chasm','wailing-caverns','deadmines','blackfathom-deeps','the-stockade','uldaman'].includes(family))
    entry_note='Some lists differ. The suggested minimum agrees with at least two Forever references. Check in game if close to the limit.';
  return {...common,...group,id,name,location,duration_minutes,minimum_level,minimum_level_status:minimum_level===null?'unverified':'guide',
    recommended_level:{min,max},recommended_level_status:basis,capacity_status:basis,entry_note,
    access:access[id]||'',notes:extra,sources};
}
const dungeons=[...original.map(row=>dungeon(row,false)),...additions.map(row=>dungeon(row,true))];
// Routes inherit the instance's level evidence and party size. Their goals
// and durations are editable choices, not extra instance listings.
const routes=[
  ['blackrock-depths','prison','Prison & Windsor',75,'Detention Block','Clear the prison cells and coordinate Marshal Windsor quests.','Inside the prison · High Interrogator Gerstahn drops the Prison Cell Key. No Shadowforge Key needed for this route.',prison],
  ['blackrock-depths','arena','Arena & Angerforge',90,'Ring of Law','Start in the Ring of Law, then head for General Angerforge.','Shortcut · Arrange a Shadowforge Key for the route beyond the arena.',blackrock],
  ['blackrock-depths','key','Shadowforge Key',105,'Blackrock Mountain','Pick up Dark Iron Legacy from Franclorn Forgewright while a ghost. Defeat Fineous Darkvire, then take Ironfel to the shrine.','Key run · Use the arena path to earn the Shadowforge Key. You do not need one to start.',blackrock],
  ['blackrock-depths','emperor','Emperor run',120,'Shadowforge City','Push through the Lyceum, light both braziers and continue past Magmus to Emperor Dagran Thaurissan.','Inner doors · Arrange a Shadowforge Key for the upper city. Collect torches inside the Lyceum.',blackrock],
  ['maraudon','orange','Orange side',75,'Foulspore Cavern','Take the orange entrance for Noxxion and Razorlash. Meet the purple route near Celebras.','Walk in · No Scepter of Celebras needed for this entrance.',maraudon],
  ['maraudon','purple','Purple side',75,'Wicked Grotto','Take the purple entrance for Lord Vyletongue and continue towards Celebras.','Walk in · No Scepter of Celebras needed for this entrance.',maraudon],
  ['maraudon','princess','Princess run',75,'Earth Song Falls','Meet for the waterfall shortcut and finish at Princess Theradras.','Shortcut · Arrange a Scepter of Celebras for the portal. Without it, allow time to clear a side first.',maraudon],
  ['dire-maul-north','tribute','Tribute run',105,'Gordok Commons','Agree on guard skips, traps and disguises before pulling. Spare the guards and defeat King Gordok for tribute.',access['dire-maul-north'],tribute]
].map(([base,slug,goal,duration_minutes,meet,notes,access,source])=>{
  const parent=dungeons.find(item=>item.id===base);
  return {...parent,id:base+'-'+slug,route_of:base,name:parent.name+' · '+goal,location:parent.location+' · '+meet,duration_minutes,
    notes,access,sources:[...new Set([...parent.sources,source])]};
});
const raidTemplates=[
  ['barrow-deeps','The Barrow Deeps',10,{Tank:2,Healer:2,Damage:6},'Mount Hyjal · entrances via Winterspring or Blackmaw Hold',180,'Collect fragments from the first five bosses to assemble the Brooch. Arrange a holder for the prison doors.'],
  ['hyjal-summit','Hyjal Summit',20,{Tank:2,Healer:5,Damage:13},'Mount Hyjal summit near Nordrassil',240,'Thirteen bosses across multiple paths. Agree on the intended bosses before the run.'],
  ['onyxias-lair',"Onyxia's Lair",40,{Tank:2,Healer:8,Damage:30},'Dustwallow Marsh',120,'Complete the faction attunement chain in advance. Allow time for Upper Blackrock Spire and bring fire resistance gear.']
].map(([id,name,capacity,role_limits,location,duration_minutes,notes])=>({
  id,name,kind:'Raid',capacity,role_limits,minimum_level:60,minimum_level_status:'guide',
  recommended_level:{min:60,max:60},recommended_level_status:'verified',location,duration_minutes,status:'available',
  capacity_status:'verified',role_status:'suggested',entry_note:'Plan for level 60, the raid level published by Blizzard. The game makes the final entry check.',
  access:access[id],notes,sources:[raids,opening,keys,...(id==='barrow-deeps'?[barrow]:[])]
}));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
export const EVENT_CATALOGUE=freeze({
  schema_version:1,checked_at:'2026-12-19T00:00:00.000Z',game:'WoW Forever',
  templates:[...dungeons,...routes].sort((a,b)=>a.recommended_level.min-b.recommended_level.min||a.name.localeCompare(b.name)).concat(raidTemplates),
  note:'43 dungeon plans cover 28 dungeons, including wings and routes, plus three available raids. Suggested entry levels are planning guidance. Group Finder ranges, party sizes and editable role splits do not guarantee admission.'
});
