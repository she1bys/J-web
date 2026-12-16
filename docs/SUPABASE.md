# Accounts with Supabase

tuckzed accounts (sign up, sign in, profiles, cloud saves, play time) run on
[Supabase](https://supabase.com). The free plan is plenty to start with. Until it's set up, the site
runs in **guest mode**: everything works, and progress is saved on each device.

## 1. Create a project

1. Sign in at [supabase.com](https://supabase.com) and click **New project**.
2. Pick a name (e.g. `joanagame`), a strong database password (keep it somewhere safe) and the
   region closest to your players.

## 2. Create the tables

1. In the project, open **SQL Editor** → **New query**.
2. Paste the whole of [`supabase/migrations/0001_accounts_and_saves.sql`](../supabase/migrations/0001_accounts_and_saves.sql)
   and click **Run**. It's safe to run again.

This creates:

| Table | What it holds | Who can see it |
| --- | --- | --- |
| `profiles` | Username, display name, avatar, join date | Anyone (it's what other players see); only you can change yours |
| `game_saves` | Each game's saves (Gracia: one per world) | Only you |
| `game_stats` | Play time and sessions per game | Only you; only changed through `add_play_time` |

Every table has row-level security, so the public key below can only ever reach what the signed-in
player is allowed to. Usernames are unique (ignoring case) and can't be changed. Deleting an account
deletes all of its rows.

### Friends and chat

The **Social** page (friends, friend requests and chat) needs a second file. Open another
**New query**, paste the whole of
[`supabase/migrations/0002_social.sql`](../supabase/migrations/0002_social.sql) and click **Run**
(also safe to run again). Until it's run, the Social page says friends are coming soon.

| Table | What it holds | Who can see it |
| --- | --- | --- |
| `friendships` | Friend requests and friends (one row per pair) | The two players; only changed through `add_friend`, `accept_friend` and `remove_friend` |
| `messages` | Chat messages (up to 1,000 characters) | The sender and the recipient. Only friends can message each other, at most 20 messages a minute, and messages can't be edited |
| `presence` | When each player was last around, and the game they're in | Their friends; only changed through `heartbeat` |

It also turns on Supabase **Realtime** for `friendships` and `messages`, so new messages and
requests arrive straight away (Realtime still applies the rules above to each player). Removing a
friend stops messages both ways; deleting an account deletes its friendships, messages and presence.

### Live updates for everything

Then a third, in the same way:
[`supabase/migrations/0003_realtime.sql`](../supabase/migrations/0003_realtime.sql) (after 0002;
also safe to run again). It turns on **Realtime** for `profiles` and `presence` too, so:

- a new avatar or display name shows at once wherever people see it: friends' lists, an open chat
  (its title and every picture in it), and your own other tabs and devices (top bar, Me page, games);
- friends coming online, starting a game and leaving show as it happens;
- closing the site says you've gone (`sign_off`, a new `presence.online` column), so friends see you
  offline straight away instead of a couple of minutes later;
- reading messages on one device clears the unread count on the others.

### Player profiles

Then a fourth:
[`supabase/migrations/0004_player_profiles.sql`](../supabase/migrations/0004_player_profiles.sql)
(after 0003; also safe to run again). It adds `player_stats`, which lets a signed-in player see
another player's games and play time on their profile page (`/players/<username>`). Play time
itself stays private to its owner in `game_stats`; the function hands out only the per-game totals,
and only to someone signed in. Without it, profiles still open, with no games listed.

Without it everything still works, only slower: profiles are read again when you come back to a
page, and who's online every minute.

### Live settings

And a fifth:
[`supabase/migrations/0005_live_settings.sql`](../supabase/migrations/0005_live_settings.sql)
(safe to run again). It sends `game_saves` live, so a change on one device (a background scene,
sounds off, a game's settings) shows on your other open devices straight away. Supabase still
applies the table's rules: each player only hears about their own saves. Without it, other devices
pick a change up when they're next opened or come back to the front.

### Chat options

And a sixth:
[`supabase/migrations/0006_chat_options.sql`](../supabase/migrations/0006_chat_options.sql)
(after 0002 and 0003; safe to run again). It lets players edit and delete their own messages,
reply to a message (quoting it) and react to one with an emoji. It adds four columns to `messages`
(`edited_at`, `deleted_at`, `reply_to`, `reactions`) and three functions, `edit_message`,
`delete_message` and `react_message`, which check who's asking: only the sender can edit or delete a
message, and only the two people in a conversation can react to it. Nobody gets a plain `UPDATE` on
the table. A deleted message keeps its row, with its text wiped, so both chats show *Message deleted*
in its place. Changes reach the other person live (Realtime already sends message updates). Without
it, chat works as before, with Copy, Pin and Remove for me but without the rest.

### Voice parties

And a seventh:
[`supabase/migrations/0007_parties.sql`](../supabase/migrations/0007_parties.sql)
(after 0002 and 0003; safe to run again). It adds parties: `parties` and `party_members` (one party
at a time per player), and `create_party`, `join_party` and `leave_party`, which check who's asking.
Only a friend of someone in a party can join it, a party holds at most 6, and it ends when the last
one leaves. Players see the members of their own party and of their friends' parties, and nobody
writes to the tables directly. It also lets the members of a party (and only them) use its private
Realtime channel, `party:<id>`, which the players' browsers use to find each other. The voice
itself goes straight between the browsers (WebRTC), so it costs nothing on Supabase beyond a few
small messages a minute. Without it, the *Party* button doesn't show.

The browsers find each other through public STUN servers (Google's and Cloudflare's). On most
networks that's enough; on some (strict company or school networks, some mobile carriers) two
players can't reach each other directly, and need a relay (a TURN server, such as a free tier from
Metered or Cloudflare). To add one, set `VITE_ICE_SERVERS` to its details as JSON, for example
`[{"urls":"turn:relay.example.com:3478","username":"…","credential":"…"}]`, and redeploy. TURN
details end up in the site's code, like the anon key, so use a relay's short-lived or
restricted credentials.

### Trophies

And an eighth:
[`supabase/migrations/0008_trophies.sql`](../supabase/migrations/0008_trophies.sql)
(safe to run again). It adds `trophies`: one row for each trophy a player has earned in a game, with
its metal and when. The games send each trophy up as it's earned, and signing in on another device
brings them all there (and sends up any earned on that device first, as a guest too). Anyone signed
in can read anyone's, so they show on players' profiles; a player can only add their own, and
nobody can change or delete one. Without it, trophies are still earned and shown, but stay on the
device they were earned on, and other players' profiles show none.

### Online chess

And a ninth:
[`supabase/migrations/0009_chess_online.sql`](../supabase/migrations/0009_chess_online.sql)
(safe to run again). It adds `chess_games`, one row for each game of Midnight Chess played online
between two friends: who has white and black, the moves so far, and how it ended. Only the two
players can see a game, and nobody changes one directly: four functions do it, and each checks the
caller. `chess_challenge` (only to a friend; it takes back any earlier unanswered challenge to the
same friend), `chess_answer` (the friend accepts, or either declines), `chess_move` (only on your
turn, only the next move, in the form `e2e4` or `e7e8q`) and `chess_end` (resign, offer or accept a
draw, or record checkmate, stalemate or another draw). The table is on the live updates, so each
player sees the other's moves at once. The challenge is also sent as a chat message, which opens the
game. Without it, *Play a friend online* in the game says online games aren't set up yet.

Each player's game checks the moves are legal, not the database: a changed client could send an
illegal move or claim a checkmate. It's a game between friends, and the database still stops anyone
moving out of turn, in someone else's game, or after the end. There are no clocks: a game waits as
long as it takes.

### Forums

And a tenth:
[`supabase/migrations/0010_forums.sql`](../supabase/migrations/0010_forums.sql)
(safe to run again). It adds the **Forums** page: `forum_boards` (filled with a board for news,
general chat, help, each game, ideas and off-topic), `forum_threads`, `forum_posts`, likes,
reports, and `forum_marks` (which threads you follow and how far you've read). Anyone, signed in or
not, can read the boards, threads and posts. Nobody writes to the tables directly: functions do it,
and each checks the caller. You can start a thread (three every ten minutes), reply (eight every two
minutes, not in a locked thread), edit or delete your own posts, like other people's, follow a
thread, mark the reply that answered your question, and report a post (ten reports an hour). Only
moderators start threads in *Announcements*.

Moderators can pin, lock and move threads, delete any post, and see and close reports (the
**Moderation** link on the Forums page). To make someone a moderator, run this in the SQL editor
with their username in lower case:

```sql
insert into public.forum_mods (user_id)
select id from public.profiles where lower(username) = 'their_username'
on conflict do nothing;
```

To take it away: `delete from public.forum_mods where user_id = (select id from public.profiles where lower(username) = 'their_username');`

Without it, the Forums page says the forums aren't set up yet.

### Badges

And an eleventh, after the tenth:
[`supabase/migrations/0011_badges.sql`](../supabase/migrations/0011_badges.sql)
(safe to run again). It adds `player_badges`: badges that moderators give to players. There are
ranks in the style of the U.S. Army's insignia, from Private (one chevron) through the warrant
officers to General of the Army (five stars), and honors after the Army's badges and medals:
Founder, OG, Contributor, Legend, Champion, Pathfinder, Bug Hunter, Sharpshooter, Kind Heart and
Veteran. On a player's page a moderator picks **Give badges**, chooses one or several, adds a note
if they like (it goes with each), and gives them; a badge can be taken back from its details. A player can hold several: beside their
name show their senior rank and their highest honor. Everyone can see who holds what; only
moderators (those in `forum_mods`) can give or take them, through `give_badge` and `take_badge`. A
player who's given one sees a pop-up the next time they open the site (at once, if it's open).

Which badges there are is up to the site (`packages/shared/src/badges.ts`): the database takes any
well-formed id, so adding a badge needs no new SQL.

Without it, the badges simply don't show.

And a twelfth, after the eleventh:
[`supabase/migrations/0012_badge_order.sql`](../supabase/migrations/0012_badge_order.sql)
(safe to run again). It lets a player put their badges in their own order (**Arrange** on their
profile), and a moderator arrange anyone's, through `arrange_badges`. Badges given later go after the
arranged ones. Without it, badges show senior first, and **Arrange** says it isn't set up yet.

And a thirteenth, after the tenth:
[`supabase/migrations/0013_forum_mark_read.sql`](../supabase/migrations/0013_forum_mark_read.sql)
(safe to run again). It lets the notification centre's **mark all read** mark the threads you
follow as read (`forum_mark_read`) without opening them. Without it, they're only cleared from the
notification centre on that device; the forums still show them as new until opened.

And a fourteenth, after the eighth and the tenth:
[`supabase/migrations/0014_cards_rarity_reactions.sql`](../supabase/migrations/0014_cards_rarity_reactions.sql)
(safe to run again). It adds three things:
- a **motto**, **favourite game** and **card colour** on each profile (**Edit card** on Me; they
  show on your page and on the mini gamercard when someone points at your name);
- `trophy_rarity()`: how many of each game's players have each trophy ("12% of players", Rare,
  Ultra rare);
- `reactions` and `react()`: a friend's **nice!** on your trophy, badge or forum post from the
  activity feed, which you see in the notification centre. Only friends can give one.

Without it, **Edit card**, the rarity lines and the **nice** buttons simply don't show.

And a fifteenth, after the third, the sixth and the fourteenth:
[`supabase/migrations/0015_chat_groups_typing.sql`](../supabase/migrations/0015_chat_groups_typing.sql)
(safe to run again). It adds:
- **group chats**: `chat_groups`, `chat_group_members` and `group_messages`, and the functions the
  Social page calls (`create_group`, `invite_to_group`, `answer_group_invite`, `leave_group`,
  `remove_from_group`, `set_group_admin`, `rename_group`, `set_group_pic`, `send_group_message` and
  the edit, delete, react and read ones, `my_groups`, `group_members`). Only friends can be invited,
  an invite has to be accepted, a group holds up to 20 people, and you see a group's messages from
  the moment you joined. The owner and the admins they choose can rename it, change its picture,
  add people and remove members; when the owner leaves, the oldest admin (or member) takes over.
- a public **group-pics** storage bucket (512 KB pictures) that only a group's admins can upload to;
- the **typing** channels: policies on `realtime.messages` so each player hears on their own private
  `inbox:<id>` channel, friends can send to it ("is typing"), and a group's members share
  `group:<id>`.

Without it, the **New group** button and the groups list don't show, and the typing dots don't
appear. Typing also needs **Realtime** turned on (it is by default).

## 3. Set up sign-in

In **Authentication**:

1. **Sign In / Providers → Email**: make sure Email is enabled. Leave **Confirm email** on: new
   players get an email with a link before they can sign in.
2. **URL Configuration**:
   - **Site URL**: `https://tuckzed.com`
   - **Redirect URLs**: `https://tuckzed.com/**`, `https://www.tuckzed.com/**` and, for development,
     `http://localhost:5173/**`. (After signing up or resetting a password, players are sent back to
     the page they came from; `**` allows any page of the site.)
3. Supabase's built-in email sender only sends a few emails an hour, which is fine for trying
   things out. Before inviting lots of players, add your own email provider under
   **Project Settings → Authentication → SMTP**, and adjust the email texts under **Emails**.

## 4. Connect the site

In **Project Settings → API** (or **Data API** / **API Keys**), copy:

- the **Project URL**, like `https://abcdefgh.supabase.co`
- the **anon public** key (or the newer **publishable** key)

Both are meant to be public: they end up in the website's code either way. **Never** use the
`service_role` / secret key in the site.

**For the live site** (Vercel): in the Vercel project, open **Settings → Environment Variables**
and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the values below, then redeploy.

**For the checks on GitHub**: in the GitHub repository, open **Settings → Secrets and
variables → Actions → Variables** and add two repository variables:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL |
| `SUPABASE_ANON_KEY` | the anon / publishable key |

The build bakes them in.

**While developing**: copy `.env.example` to `.env.local` at the repository root and fill it in.
`.env.local` is ignored by git.

## How it fits together

- `packages/shared/src/account.ts`: the account (sign up, sign in, profile, password reset, delete).
  Supabase's library is only downloaded when it's needed.
- `packages/shared/src/saves.ts`: cloud saves any game can use (`putSave`, `getSave`, `listSaves`, `deleteSave`).
- `packages/shared/src/activity.ts`: play time (`addPlayTime`) and *Continue playing* (`recordActivity`).
- `packages/shared/src/deviceSync.ts`: **everything else a player keeps** goes to their account too.
  Each page starts from a small `src/boot.ts` that names its keys, and those localStorage keys are
  mirrored to one `game_saves` row per game (slot `device-data`):
  - the launcher: settings, *Continue playing* and the avatar
  - Pocket Stars: progress, wallet, shop, achievements, missions, stats, highlights and settings
  - Midnight Chess: settings, stats and the game in progress
  - KICKOFF: settings, controls, your car and the music choices (not the graphics level Auto picked
    for that device)
  - Gracia: settings (its worlds have their own rows, one per world)

  On start, a signed-in player's page waits a moment for the account's copy, and the newer of each
  key wins, either way; every change after that is sent a moment later. The first sign-in on a
  device sends what was played there as a guest up to a new account. Data another account left on
  a shared device is never sent into yours. Guests, and sites without Supabase, never wait.
  Songs added to Gracia stay on the device (they're audio files).
- `packages/shared/src/badges.ts`: the badges (insignia) players hold, and giving and taking them
  for moderators. The insignia are 3D renders in `apps/launcher/public/badges/`, made by
  `apps/launcher/scripts/badges/` (`npm run badges -w apps/launcher`) and shown by
  `apps/launcher/src/components/insignia.ts`. A new badge needs a design in `scripts/badges/designs.js`.
- `packages/shared/src/forums.ts`: the forums (boards, threads, posts, likes, follows, reports and
  moderation), and the small text format posts are written in (**bold**, *italic*, `code`,
  ||spoilers||, quotes, links and @mentions).
- `packages/shared/src/social.ts`: friends, requests, chat and who's online (`social`, `startPresence`).
  The launcher and every game call `startPresence` (with the game's id in a game), which tells the
  server "I'm here" once a minute while the page is in view, and "I've gone" when the last page of
  the site closes; friends count as online for two and a half minutes after the last "I'm here".
  Friends' profiles and presence arrive live (one Realtime channel for the people in your list,
  made again when they change); everything is read again every five minutes as a safety net, or
  every minute on a database without 0003.
- `packages/shared/src/account.ts` follows your own profile live, and `myAvatarImg()` (in
  `look.ts`) makes pictures of you that change by themselves when you choose another avatar,
  wherever you choose it.
- The launcher and the games are on the same website, so signing in once (in the launcher) signs you
  in everywhere: the session is kept in the browser and shared by every page.

## Checking it works

To check every migration is in place, run [`supabase/check.sql`](../supabase/check.sql) in the SQL
editor: it only reads, and lists each table, function and setting as OK or MISSING (missing ones
first, with the migration that adds them).

1. Open the launcher, click **Create account**, fill in the form.
2. Open the link in the email: you're sent back to the launcher, signed in.
3. In **Table Editor → profiles**, your row is there. Change your avatar on the **Profile** page and
   watch `avatar` change.
4. Play a world in Gracia, quit, and look at `game_saves` and `game_stats`.
5. Change a setting in the launcher, or win some coins in Pocket Stars: a moment later its
   `device-data` row in `game_saves` has it. Sign in on another device or browser and it's there.
6. With two accounts (two browsers), add one as a friend from **Social → Add friend**, accept in the
   other, and send a message: it appears in the other browser straight away.
