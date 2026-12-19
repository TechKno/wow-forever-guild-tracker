# Dungeon and raid plans

The Events & adventures guide was checked on 19 December 2026. It includes 43 dungeon plans across 28 dungeons and three available raids. Choose a plan to fill the event form, then pick a character and start time. Hosts can edit capacity, roles, levels, location and duration. Selecting a plan creates no event or Discord message.

## Choosing a route

Search by dungeon, route, location or key. A name match comes before a mention in the notes. Try “BRD prison”, “Princess”, “UBRS” or “Crescent Key”.

- **Blackrock Depths** offers Prison & Windsor, Arena & Angerforge, Shadowforge Key and Emperor runs alongside the full dungeon. See the [prison guide](https://www.warcrafttavern.com/forever/guides/blackrock-depths/) and [Shadowforge and Lyceum guide](https://www.icy-veins.com/wow-forever/blackrock-depths-guide).
- **Maraudon** offers orange, purple and Princess runs alongside the full dungeon. The [Scepter of Celebras](https://www.icy-veins.com/wow-forever/maraudon-guide) opens the shortcut to Earth Song Falls.
- **Dire Maul North** also has a [tribute plan](https://www.icy-veins.com/wow-forever/dire-maul-north-guide). Scarlet Monastery, Blackrock Spire, Dire Maul and Stratholme retain their individual wing or gate listings.

Routes inherit the parent dungeon’s recommended range and group size. Their goals and durations are suggestions.

## Reading the level check

Selecting a host or signup character compares that character’s last recorded level with the plan. A character can meet the suggested minimum and still be below the recommended range. Missing levels stay unknown. Hosts can set their own guidance. These comparisons never prevent a signup. Membership checks and role limits still apply. The website cannot verify bags, quest progress or attunements.

- The nine new dungeons use [Blizzard’s published sizes and ranges](https://news.blizzard.com/en-us/article/24301455/explore-the-new-dungeons-of-world-of-warcraft-forever). Original dungeons use [Forever Group Finder data](https://endgametools.com/en/wow-forever/dungeons), including the [five-player Lower and ten-player Upper Blackrock Spire listings](https://endgametools.com/en/wow-forever/dungeons/blackrock-spire#wings).
- Dungeon entry suggestions are shown where at least two of [ForeverDB](https://foreverdb.net/dungeons/overview), [Wowhead](https://www.wowhead.com/forever/guide/dungeons-overview-locations-details) and [Zockify](https://www.zockify.com/forever/dungeons/) agree. These are community estimates. Some sources differ, especially near the entry threshold. A blank means the evidence is missing or disputed. The recommended range is never used to fill a missing dungeon minimum.
- [Blizzard opened the raids on 9 December](https://news.blizzard.com/en-us/article/24320506/world-of-warcraft-forever-raids-go-live-december-9). Barrow Deeps, Hyjal Summit and Onyxia’s Lair use [Blizzard’s 10-, 20- and 40-player sizes and level-60 guidance](https://news.blizzard.com/en-us/article/24303009/world-of-warcraft-forever-raid-overviewlocations-raid-sizes-and-attunement). Level 60 is a planning minimum. Each Onyxia raider needs a Drakefire Amulet in their bags. The [Brooch of the Wardens](https://www.icy-veins.com/wow-forever/barrow-deeps-overview) unlocks progression inside Barrow Deeps.
- Access notes distinguish [group keys, shortcut items and boss summons](https://wowhandbook.com/news/wow-forever-level-60-dungeon-keys-attunements/). Check the linked sources when planning the run.

## Hosting and customisation

Edit `src/event-catalogue.mjs` to change the sourced plans and `route_of` relationships. The member-only `GET /api/event-templates` endpoint returns the catalogue. Server validation resolves template IDs and rejects incorrect role totals. New events store guidance in the existing `0022_event_templates.sql` snapshot format. For pre-launch plans of the three released raids, the display updates obsolete availability and access text while retaining the saved party, date and host level choices. No database migration is required.

The public demo uses fictional characters. Test announcements use mocked Discord calls. In production, signed-up characters are shared as part of the event, but private per-character level comparisons stay in the browser.
