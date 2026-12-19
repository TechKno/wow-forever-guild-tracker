# Guild planning and the weekly paper

All of these features require a verified guild character. The demo uses fictional records. It cannot send messages or change the database.

## Events & adventures

Open **Suggest a few dates** to offer two to eight distinct local start times, up to a year ahead. Select a dungeon or raid suggestion to reuse the organiser's role limits, duration and level guidance. Custom events use the standard defaults of 40 places for raids and five for other types.

Members tick every suitable time or choose **None work for me**. Each account gets one editable reply, even when it owns several characters. The guild can see the selected name, replies and most popular times. Dates are stored in UTC and shown in the reader's local time. Past options drop away.

Only the host can turn a poll into an event. Choose **Schedule or close**, select a time and confirm. Event creation uses the same quota and Discord settings as the regular organiser. People still choose their own character and role after scheduling. The host or an administrator can close the poll without creating an event. Daily maintenance clears old polls and replies about 30 days after closure, scheduling or expiry.

Tick every role you would play for this event. With more than one selected, choose your preferred role. You take exactly one place. If your first choice is full, the organiser tries the other roles you selected. The confirmed roster shows your assigned role and any other roles you can cover. Use **Update sign-up** to change these choices. When a sign-up is confirmed, selected combat roles are added to the verified character’s profile. An existing primary stays primary. The first combat choice becomes primary if there was none. You can change or clear roles in **Members & alts**. Withdrawals leave your existing skills intact.

When all selected roles are full, choose **Join waiting list**. One entry covers all selected roles. The first suitable vacancy goes to the earliest eligible person. Where roles have separate limits, a member can be first for one role and second for another. Shared-capacity events use a single queue. Taking an open place removes all your waiting positions. To change a queued selection on the website while all choices remain full, leave and rejoin the queue.

In Discord, react on the bot's announcement for each role you can play. A matching Discord link or administrator mapping is required. A new signup uses the character's saved primary role when selected, then the available roles in the announcement's order. Adding a reaction keeps an existing confirmed role if still selected. If all roles are full the reaction joins the queue automatically. Remove every role reaction to withdraw a Discord entry. Changing a queued combination starts a new queue entry. Use the website to leave a website entry.

The Discord announcement and scheduled event show waiting names, roles and queue positions. Long lists show the first entries and the number remaining. Follow the event board link for the full list. Discord updates run on the regular background checks.

### Editing and recommendations

The organiser, site administrators and designated event editors can use **Edit event** on active cards. They can change the title, meeting place, details, date, time, duration, places, role limits and level guidance. The host and event type stay fixed, as does the start time of an event already underway. Cancellation remains with the organiser. Saved changes update the existing Discord records on the normal sync.

Under **Confirmed sign-ups**, use **Change role** to move a player into an open role. If that role is full, select another confirmed player to **Swap roles** with. Both updates are saved together. The editor flags roles the player didn’t offer. Check with the player first. Their original choices, character profile and sign-up source are preserved. The new assignment applies only to that event.

A move can open a place for the next eligible player on the waiting list. A swap keeps the same number of players in each role. Existing Discord reactions don’t undo the change. The player can still change their own sign-up or withdraw as usual.

To designate an editor without granting administrative access, an operator can insert the verified internal account key into `event_editors(user_id)` through their private database console. Confirm the account belongs to the intended member. Delete that row to revoke the extra permission. A Discord display name or guild rank grants no editing rights. Current membership is checked for every edit.

**Suggested players** uses saved roles and level guidance to match players to open places on dungeons and raids with role limits. It considers mains and alts together and skips matching players who are already confirmed, waiting or booked at the same time. The personal suggestion beside character selection uses the saved primary role first and then looks at alternatives. Choosing a suggestion only fills in the form. No message or automatic sign-up is sent.

Profile updates only apply to new confirmed sign-ups, changed role selections and waiting-list promotions for verified characters. Discord-only manual mappings cannot update a profile without matching Battle.net ownership. The tracker never infers a role from class.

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

Use the existing [Cloudflare](CLOUDFLARE.md) or [self-hosting](SELF-HOSTING.md) migration process. Apply migrations 0031–0038 before serving the updated Worker or running scheduled tasks. The numbering gap is intentional. No new secrets, bot permissions, external writers or scheduled jobs are required. Run the usual release checks and test sign-in, a poll, a full role and a contribution in a separate test guild before using real events.
