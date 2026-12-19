# Guild planning and the weekly paper

All of these features require a verified guild character. The demo uses fictional records. It cannot send messages or change the database.

## Events & adventures

Open **Suggest a few dates** to offer two to eight distinct local start times, up to a year ahead. Select a dungeon or raid suggestion to reuse the organiser's role limits, duration and level guidance. Custom events use the standard defaults of 40 places for raids and five for other types.

Members tick every suitable time or choose **None work for me**. Each account gets one editable reply, even when it owns several characters. The guild can see the selected name, replies and most popular times. Dates are stored in UTC and shown in the reader's local time. Past options drop away.

Only the host can turn a poll into an event. Choose **Schedule or close**, select a time and confirm. Event creation uses the same quota and Discord settings as the regular organiser. People still choose their own character and role after scheduling. The host or an administrator can close the poll without creating an event. Daily maintenance clears old polls and replies about 30 days after closure, scheduling or expiry.

For a full party or role, choose **Join waiting list** or react to the connected Discord announcement. One account can hold a single place per event. Openings automatically go to the earliest eligible queued player for that role. Events without role limits use one shared queue. Moving to an open role releases the waiting place. Withdraw on the website or remove the reaction for a Discord entry. Discord updates use the normal background checks. The event announcement shows the waiting count. The website shows names and positions.

## Recipe book and crafting requests

- **Missing recipes & learning guides** searches the imported catalogue against observed recipes. No known crafter means nobody in the current data has been seen with the recipe. Incomplete or older profiles can leave gaps.
- **Profession levelling** offers suggested crafts and adjustable batches for eight crafting professions. One craft per point is a starting estimate. Actual skill gains vary. Materials require an exact catalogue match and verified recipe details. Source links are included with the guides.
- **Shopping list & material donations** combines selected orders and subtracts pledged supplies. Promises use the saved component choices on each order. Free-text materials stay separate. Set your promise to zero to withdraw. Promises clear when the order closes. The tracker cannot verify inventories, trade or delivery.

## Tools

Mining and Herbalism show gathering thresholds and estimated skill-up bands. The dungeon finder compares a character's level with the organiser's guides. Check keys, attunements and access separately. The gear calculator compares two manually entered sets of item stats and armour kits. Check both kit-scaling options for Bear Form because that interaction is unverified. The XP planner uses a reference table, current progress and a member-supplied hourly rate.

The dungeon quest checklist is shared by the guild. Add a quest by title or from returned quest observations. Each owner ticks progress for their own character. A missing tick means unreported. The author or an administrator can remove a shared entry. Route variants share the parent dungeon list.

## Weekly newspaper

The Guild Gazette opens from the noticeboard or the Weekly newspaper menu. Each Monday at 00:00 UTC starts a new edition. The current issue updates on opening and the preceding 12 weeks are available in the selector. Archive coverage depends on retained records. New arrivals, levels, recipes and skill gains use observation dates. A report can cover several changes. Orders count when recorded complete. The calendar shows scheduled dates and omits cancellations. The paper stays on the signed-in site and does not post automatically to Discord.

## Upgrade

Use the existing [Cloudflare](CLOUDFLARE.md) or [self-hosting](SELF-HOSTING.md) migration process. Apply migrations 0031–0034 before serving the updated Worker or running scheduled tasks. The numbering gap is intentional. No new secrets, bot permissions, external writers or scheduled jobs are required. Run the usual release checks and test sign-in, a poll, a full role and a contribution in a separate test guild before using real events.
