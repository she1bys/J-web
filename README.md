# tuckzed

**Play together, right in your browser.** tuckzed is a small game platform: open the launcher,
make one free account, and play every game with it. Your name, your avatar, your saves and your play
time follow you from game to game and from device to device.

- Hosted on [Vercel](vercel.json), which builds `main` on every push and served at **tuckzed.com**
- Games so far:
  - **[Gracia](games/gracia/README.md)**, a pixel-art block world (survival, creative, online with friends)
  - **[Pocket Stars](games/pocket-stars/README.md)**, 8-ball pool against the computer or a friend
  - **[KICKOFF](games/kickoff/README.md)**, rocket-car football, made by [Patch](https://patch.gg/games/blendi/kickoff) and shared under the MIT licence
  - **[Midnight Chess](games/chess/README.md)**, chess on a carved 3D wooden set, against the computer or a friend, on one device or online

Everything (code, art, sounds, music) is original and made for this project.

## What's in the launcher

| Page | What's on it |
| --- | --- |
| **Home** | A dashboard of flat tiles on a light, airy backdrop, with the tabs along the top in big thin lowercase (home, games, social, me, settings). The chosen game fills the big tile in the middle (time played, players, controls; press it to play, or *details*). Your games sit in a row under it: point at one, tap it or move to it and it fills the big tile. Around them: you, the game you played last (*jump back in*, or *surprise me* before you've played), all games, settings and what's new. The arrow keys and a controller move between the tiles |
| **Quick search** | One box for everything, from any page: **Ctrl+K** (**⌘K** on a Mac), the search button in the top bar, or *Search* in the guide. It finds games (to open their page or to play straight away), your friends, the pages, settings (it takes you to the card and lights it up), quick switches (sounds, motion, the background) and every theme. Moving over a theme shows it behind the window at once, and Esc puts yours back. Before you type it offers to carry on with what you played last. The arrow keys, Enter and Esc work it, as does a controller (`components/quickSearch.ts`) |
| **Trophies** | Every game awards trophies, in bronze, silver and gold, and its platinum comes with the last of the others: 36 in Pocket Stars (its achievements, so ones already won count), 13 in Midnight Chess (beating Pip, Nova and Orion, beating a friend online, a draw, promoting a pawn, a quick mate, winning without take-backs…), 12 in Kickoff (first goal and win, hat trick, epic save, demolition, clean sheet, overtime, MVP, winning online, beating All-Star bots…) and 18 in Gracia (its achievements, from any world). Earning one pops up *Trophy unlocked* at the bottom of the screen with a chime, like a console (Pocket Stars and Gracia show it in their own notice). Each game's page lists all of its trophies, earned ones lit with the day and the rest with how to win them; the Me page and players' profiles show the collection. Kept on the device, and in your account with `0008_trophies.sql` (see [docs/SUPABASE.md](docs/SUPABASE.md)), so they follow you to every device and show on your profile to other players. Names, lines and metals are in `packages/shared/src/trophySets.ts`; the rest in `packages/shared/src/trophies.ts` |
| **Welcome back** | Coming back from a game, a card along the bottom says what you just did, like a console's notification: the game's cover, how long you played (*13 min in Pocket Stars*), what you were in the middle of (*Pocket Stars Cup · Semi-final*), the trophies you earned meanwhile, and **continue** (or **play again**) to go straight back in. It shows once, only when you were gone more than a moment, and stays while you point at it (`components/welcomeBack.ts`) |
| **Games** | The whole library: search (press `/`), genre filters, sorting (recently updated, recently played, most played, newest, A to Z; the choice is kept while you browse) |
| **Game page** | Cover, Play (and Share: the share sheet, or the link copied), friends playing it right now (each opens your chat), about, screenshots (click to enlarge), features, how to play for keyboard / touch / controller, updates (the latest three, then *show all*), your progress, details. On a phone, once you scroll past Play a strip docks above the tab bar with the game and its Play button |
| **Social** | Your friends and a chat with each of them, in the Xbox 360 friends list's style: a silver blade of friends with square gamerpics, a green light on those online and what they're playing (*Playing Pocket Stars*, *Last seen 2 hours ago*); friend requests to accept or decline, and the ones you sent. **Add friend** searches players by username. Until you choose one, *Friends now* fills the space beside the list, like the Xbox 360's friends channel: the games your friends are in, each with its cover, their faces and *Play too*, then who else is online with *Chat* and a party invite, or, when nobody is, who was on last. Choosing a friend opens your conversation beside the list (on a phone, on its own screen): your messages in glossy green, theirs in white, grouped by day, with *Seen* under yours once they've read it and a *new* line where the messages you hadn't read start. The ☺ button opens a tray of emoji, and the controller button invites them to a game: it arrives as a little game card with *Join in* on it. While a friend is in a game, *Play too* in the chat's title bar starts the same one. A *New messages* button appears if one comes in while you're reading further up. Every message has options: point at it and press *…* (or right-click it); on a touch screen, hold it. React with an emoji (or tap a message twice for a ❤️), *Reply* (the reply quotes it; press the quote to go back to it), *Copy text*, *Pin to the top* (a bar at the top of the chat goes to it), *Edit* and *Delete for everyone* for your own (both of you see *edited* or *Message deleted*, live), *Remove for me*, and when it was sent, seen and edited. The *…* in the chat's title bar searches the conversation, opens their profile, mutes their notifications (no pop-ups, banners or sound; a muted bell by their name), copies their username, clears the chat for you, or removes the friend. Mute, pins, cleared chats and messages removed for you are kept with your settings, so they follow you to every device (`packages/shared/src/chatPrefs.ts`); editing, deleting, replies and reactions need `0006_chat_options.sql` (see [docs/SUPABASE.md](docs/SUPABASE.md)). Only what changes moves: a new message pops in (yours rises from the box), a new friend or request slides in with a green flash, one you answer slides away, a friend coming online gets a ping on their light; the list comes in once when you arrive, and choosing another friend only changes the chat beside the list (the page doesn't turn). Everything is live: new messages arrive as they're sent; a friend's new avatar or name, coming online, starting a game or leaving shows as it happens (in the list and in an open chat); reading messages on one device clears them on the others; a number on the Social tab counts unread messages and requests, and a note pops up when a friend messages you while you're on another page. In a game, a friend's message slides in as a banner in the top corner (at the top on a phone), like a console notification: their picture, their name and what they wrote, with a bar that runs down for the few seconds it stays (it waits while you point at it). More from the same friend join their banner (*2 new*); pressing it opens the chat in a new tab, so the game carries on, and on a phone you can flick it away (`packages/shared/src/messageBanner.ts`, started by every game). Every player has a profile page (*Profile* in a chat's title bar, or press their picture; on friend requests and in *Add friend*, press their name): their gamercard with their avatar on its lit stage, name, when they joined, what they're doing if you're friends, their trophies, how many games they've played and for how long, and their games with play time; with *Message*, *Play too*, *Add friend*, *Accept* or *Remove*, as fits. Needs an account (see [Accounts and saves](#accounts-and-saves)) |
| **Party (voice chat)** | Talk to your friends while you play. *Party* in a chat's title bar starts a party and sends them an invite. It pops up along the bottom of their screen wherever they are on the site, in a game too, like a console notification: their friend's picture ringing, with *accept* (straight into the call) and *decline*; it waits 30 seconds (longer while you point at it). The invite is also a card in the chat, with *Join party* on it (`packages/shared/src/partyPopup.ts`). Up to 6 friends of someone in it. Voice goes straight between the players' browsers (WebRTC, free: no server carries the sound), with the site's Supabase passing the few messages that connect them. The party stays with you: in the launcher it's a small capsule in the bottom-left corner of the screen, with room kept for it at the foot of every page (on a phone, a *Party* tab along the bottom, or in an open chat's title bar), and in a game it sits in a corner the game isn't using, moving if the game puts something there. It shows a green headset, everyone's picture, lit up while they talk, with a red mark on anyone muted, and an arrow; the button beside it mutes your mic. Press the pictures and it opens into the party: who's in it and where (*In Pocket Stars*, *In the launcher*), *Mute*, *Sound off* (everyone's sound, and your mic), *Invite* (your friends, with a button each) and *Leave*. Opening a game or going back to the launcher joins the call again by itself (a second or two of silence); the browser asks once for the mic. Only one tab of yours talks at a time: another one offers *Talk here*. It's in the site's Xbox 360 style everywhere, games included: a silver bar and window under a grey title bar, glossy green buttons, square gamerpics (`packages/shared/src/party.ts`, `partyBar.ts`). Needs `0007_parties.sql` (see [docs/SUPABASE.md](docs/SUPABASE.md)) |
| **Me** | Your gamercard: your avatar on its lit stage, your name, @username and trophy badges, then a row of the rest: trophy score, level, play time, games played and (signed in) your friends, who's on, and a way to Social; and nothing else until you want to change something: *Change avatar* (or pressing your picture) opens the pictures under your name, *Edit name* a field for your display name. Choose your avatar from 480, in 30 packs drawn by illustrators (every DiceBear style), grouped into People, Faces, Robots & fun and Patterns (see [the avatars' credits](packages/shared/avatars/README.md)). It's the same in every game, even as a guest, and changes everywhere at once: your other tabs and devices, and any game you have open. Your trophies in the Xbox 360 dashboard's style: across the top your trophy score (platinum 300 points, gold 90, silver 30, bronze 15, like a gamerscore), the level it makes with a glossy bar to the next (every 250 points) and how many you have; then a silver tile for each of platinum, gold, silver and bronze, a light sweeping the orb's glass when you point at one, and pressing it slides open its card (the trophy big, what it's worth, how many you have, its share of your collection), which folds away again with its ✕, Esc, B on a controller or the same tile, while another tile swaps it in place; the trophy in a glossy black circle, and a grey caption bar with how many you have that turns green and glows on the tile you're on; under them the shelf of your latest trophies (each with its game and when; the shapes of locked ones until you have some), and each game's progress with a bar. See **Trophies**. Also your display name and play time per game, each with a bar against your most played |
| **tuckzed. for Windows and Mac** | The platform as an app on a Windows PC or a Mac: *get the app* on Home's foot bar or Settings → Playing opens a window that picks your computer by itself (Windows PC or Mac, with the other a click away; anywhere else it asks which) and gives its download and how to install it (the first time, Windows may say it protected your PC: *More info → Run anyway*; macOS that it can't check the app: *Open Anyway* in Privacy & Security). It's the site itself in a window of its own, so it's always up to date: every game, your account, friends, parties and the controller. The app updates itself when there's a new version (it closes, installs it and opens again). While it isn't in front, friends' messages and invites show as the computer's own notifications; Settings → Playing turns those off, opens the app with the computer if you like, and can uninstall it. It starts maximised and remembers where you left it, F11 (Control-Command-F on a Mac) makes it full screen, and links to other sites open in your browser. Inside it the site doesn't offer the download, opens games in the app's window and says so in Settings. GitHub builds the Mac app. See [desktop/README.md](desktop/README.md) |
| **tuckzed. for Android** | The platform as an app on an Android phone or tablet (Android 7 or later), at **https://tuckzed.com/download/tuckzed.apk**: *get the app* on an Android phone picks it for you, with how to install it (Android asks to let the browser install apps; Play Protect may say it doesn't know the app: *More details → Install anyway*). It's the site itself, so it's always up to date. The app updates itself: each time it opens it reads `download/android.json`, offers a newer version, downloads it (checking its SHA-256) and Android installs it over the old one. No browser bars, the phone's bars in the page's colour, Back through the pages, the microphone for voice parties, full screen for games, and a *No internet* page. Settings → Playing in the app shows its version and *Check for updates*. GitHub builds new versions, signed with the key in the repository's secrets. See [android/README.md](android/README.md) |
| **Settings** | Email, password, sign out, delete account; sounds on / off and their volume; motion (full or less); a theme for the scene behind every page (Ribbons, Meadow, Sky, Dusk, Orbs, Silver, Mint, Sunrise, Blossom, Ocean, Lavender or Aurora, whose ribbons sway like northern lights; picked from little pictures of each) and whether it moves; controller button icons (auto, Xbox or PlayStation), button hints on or off and a card of every shortcut; a controller test (every button lights up, the triggers fill, the sticks move, and it can rumble; hold B to close); open games in this tab or a new one; install as an app; System: whether offline play is ready, check for an update (and restart into it), and how much is kept on the device; clear history; reset the launcher settings |

The look is a light console dashboard, on every page: a pale grey room where soft lights
wander and broad white ribbons swell and flow behind everything (still if you ask for reduced
motion), the tabs along the top in big thin lowercase with a glowing green line under the one that's on,
and flat square tiles and white cards. Whatever you point at or move to grows a little and gets a
soft green glow that fades out around it (no hard frame); the main action (Play) is green. The games page's tiles are console tiles: the picture fills
the tile with the name low on it, and the one you're on sweeps with light and shows its line and Play. Headings are thin and lowercase. Your character stands on a pale,
spotlit floor on the Me page. Little sounds play on every move and press, calm and warm like an old console dashboard, made in
the browser (no audio files): soft felt-mallet notes in one key, a small "tup" as you move, two notes
up when you choose and down when you go back, a slow breath between pages, a warm chord that blooms
for the guide and for starting a game, all softened and in a dark, quiet room (`components/sound.ts`). Settings has a cog, which turns by one tooth when you're on its home tile. The type is Barlow and
Barlow Condensed (SIL Open Font Licence). The logo, **tuckzed.**, sits on its own in the top-left corner of the screen: its letters lift away one by one as you scroll down a page and drop back in as you scroll up or reach the top. It's in rounded black letters (Quicksand Bold, SIL Open Font Licence, drawn as shapes by `scripts/wordmark.mjs`, so no font is loaded for it). It's alive: the letters rise in one after another when the page opens and the full stop drops in with a bounce; every few seconds a soft wave runs through them, and pointing at it or choosing it with a controller sets the wave off (`logoWord()` in `components/icons.ts`, motion in `layout.css`; none of it with reduced motion). Opening the site (or the desktop app) starts with an intro while the launcher loads, in the colours of the theme you chose: a light blooms, ribbons of light sweep in along the bottom and specks drift up; streams of light fly in and build each letter of **tuckzed.** as it rises, each with a soft note, and the full stop drops in, lights up and sends out a ring of light as a warm chord blooms; a shine sweeps across and glints on the dot, a ribbon draws underneath, and it greets you: your picture and *good evening, Maya* when you're signed in, *play together* when not. Then the logo glides into its corner with a breath of air and gives a little wave as it lands, while the dashboard comes up beneath it, the tabs and tiles rising into place one after another from the top left. It's two seconds, once a visit (every time the app opens); should the launcher take longer, three dots say it's still coming. Any key, click, touch or controller button skips it; with reduced motion it's only a short fade, and with sounds off it's silent (browsers only let it play sound once you've been on the site before; the desktop app always can). It's written into the page itself so it shows from the very first frame (`vite/intro.ts`); `components/intro.ts` hands it over to the dashboard, `boot.ts` adds your picture and `introChime()` in `components/sound.ts` is its music. On a wide screen the time sits in the top bar's corner, beside your picture, as on the console. The tab and app icons are a black **t.** on white, made by the same script. A light grey bar along the foot of the home page has the
platform's tagline, *get the app* and a Discord button (see [Discord](#discord)). If the connection drops, a note says the games still
work, and another says when it's back. (`apps/launcher/src/styles/dash.css` for the frame and
the home page, `pages.css` for the other pages.)

It's built to feel quick. The page asks for all its code and styles at once, instead of one
after another (`preloadMain()` in `packages/shared/vite`, used by the launcher and every game).
Game pictures are WebP: tiles get a 640-wide copy, and only the big tile and the game page get
the full 1280 one (`scripts/store-images.py` makes both). The first page shows at once, with no
entrance animation. Turning between pages takes about a third of a second, and you can use the
new page straight away. Pressing Play brings up a loading card in the Xbox 360 dashboard's look
(the screen dims; a silver card with a green blade, the game's cover in a ring of green light going
round and a glossy bar filling) and the game opens 0.7 s later, at once if you chose less motion;
*cancel*, Esc or B stops it (`apps/launcher/src/components/launch.ts`). A game's page is
fetched ahead as soon as you point at it or move to it. The other games' big pictures load while
the page is idle, unless the browser says data is short, so moving along the row is instant.
Holding a direction on a controller repeats after 0.32 s, then every 0.095 s.

**On phones (iPhones first).** Tabs move to a bar along the bottom, clear of the home indicator;
the top bar (logo, your picture) is on the home page only, and the other pages start with
their own heading,
and pages keep clear of the notch when the phone is held sideways (where the top bar gets shorter).
Everything you can tap is at least 44 points tall, or has an invisible edge that big around it;
taps act at once, and holding a button doesn't select its words. Boxes you type in use 16 px text,
so the iPhone doesn't zoom in on them. Hover effects only happen with a mouse: on a touch screen
they'd stay lit after a tap (`hoverOnly()` in `packages/shared/vite` moves every `:hover` rule into
`@media (hover: hover)` when the CSS is built). The tabs along the bottom sit in a smooth silver bar; the tab that's on is lit by a glowing
green line along the top edge, like the Xbox 360's ring of light, its light fading down over the
tab; it glides to the next tab when
you change page, and its icon and label grow bigger (`styles/x360.css`). The moving room behind the pages is lighter on
phones: two ribbons drawn as soft shadows instead of three live blurs, moving more slowly. On a phone a conversation is a screen of its own,
like a messaging app: the tab bar and the page's heading step aside (the back arrow brings them back)
and the chat reaches down to the foot of the screen with its box clear of the home indicator; its
height is measured, so it fits any iPhone, in Safari or from the home screen. Pressing a button or a
tile makes it give a little under your finger, and the home page's row of games settles on a whole
tile when you swipe it. In a
chat, the box keeps the keyboard up when you tap Send, an emoji or a tool, and while you type the
chat fills the screen above the keyboard like a messaging app (sized from what you can see, since an
iPhone doesn't shrink the page for its keyboard); tap the messages to put the keyboard away. A
friend's banner in a game can be flicked up or sideways to dismiss it. A game you can't play by touch
(Kickoff) says on its page that it needs a controller or keyboard and where to connect one. Sounds
come back after a call or switching apps. Settings explains how to add tuckzed to the home screen on
an iPhone; from there it opens full screen, like an app. (`apps/launcher/src/styles/touch.css`)

The controls are the Xbox 360 dashboard's: silver gradient buttons, chips, choices and keyboard
keys that turn glossy green when you're on one, cards and dialogs in silver under a grey
gradient title bar, white fields with a thin grey edge, and dark grey notes and button bars
(`styles/x360.css`; the gradients are adapted from [360CSS](https://github.com/tarmo1/360css) by
Tarmo1, MIT licence).

**The guide**: the View button on a controller (the two squares; Share on a PlayStation pad), or `G` on the keyboard, opens a square panel
in the middle of the screen, like the console's guide: who's signed in, Home, Games, Social and Me, the
last three games you played, the sound switch and Settings (`components/guide.ts`).

**The guide inside a game**: every game carries the same system guide (`@joanagame/shared/guide`), the way a
console's guide sits over whatever's playing. Open it with `Home` on the keyboard, or View (Share) on a
controller, the same button as on the dashboard (never the Xbox button, which a PC keeps for its Game Bar). The game pauses under it and stops hearing the keys and the pad until it
closes. It has your name and picture and the time, Back to the game, tuckzed home, your friends online
(each opens a chat), unread messages and the party, other games you played lately, Trophies and Settings.
The launcher's pages open in a new tab, so the game carries on. A or `Enter` picks a row, B, `Esc` or
`Home` closes it.

**Changing page** slides like a dashboard: the pages sit side by side in a strip in the order of
the tabs (a game's page just after Games), so going to a tab further right slides the page you're
on off to the left as the new one comes in from the right, and going back slides the other way.
The new page's tiles arrive a beat behind it, column by column, and the line under the tabs glides
along to the new one (`components/pageTurn.ts`). `[` and `]` switch to the tab before or after,
like a controller's shoulder buttons.

The games' menus share their own kit (`@joanagame/shared/menu` and `ui.css`): a title, a coloured
header bar and a list of rows, worked with the mouse, touch, arrow keys or WASD, Enter and Esc.
Every game's menus wear the dashboard's look, so all of them feel like one place: a light silver
wash over the game, the game's name in big thin lowercase words, the screen's name in a grey bar
over a silver window, the option you're on a glossy green that glows, and the keys in a dark grey
bar at the bottom right. Pocket Stars and Midnight Chess build their menus from the kit; Kickoff
and Gracia keep their own menu code and take the same colours (the `--x-*` variables in `ui.css`).
The games' own in-play displays keep their looks.
Everything respects the system's *reduce motion* setting.

**Controllers**: the whole launcher works with a DualSense, DualShock, Xbox or any standard
controller, on every page. The d-pad or left stick moves, A / Cross presses, B / Circle (or Back)
goes back, LB RB / L1 R1 switch pages, Y / Triangle opens a game's details, X / Square plays the
chosen game in the list, Start / Options opens Settings, and the right stick or the triggers
scroll. Every page starts with something chosen, and going back returns to where you were. Down
scrolls on through text when there's nothing more to choose, so long pages can be read to the end.
A on a text box brings up an on-screen keyboard (X deletes, Y is a space, Start is done); A on the
sort order steps through it; left and right flip screenshots. A bar at the foot of each page shows
what the buttons do (`components/gamepad.ts`, `padKeyboard.ts`). The button hints
on the home screen show the symbols of the controller in use (or the keys, without one). Xbox
buttons are drawn in the Xbox 360 look: glossy round A, B, X and Y in green, red, blue and yellow,
dark curved bumpers and a silver Start. They're drawn in `components/buttonHint.ts`, not
Microsoft's artwork. If the controller in use is unplugged or switched off, in the launcher or
in any game, a card slides up at the bottom with a crossed-out controller and "Controller
disconnected", until it comes back or the keyboard, mouse or touch takes over
(`packages/shared/src/padNotice.ts`, picture in `packages/shared/assets`). The card sits above
everything, an open dialog included.

Signing in is optional. Guests can play everything; their progress stays on their device and moves
into their account the first time they sign in.

## Repository layout

```
.
├── apps/
│   └── launcher/            The main menu of the platform (served at the site root)
├── android/                 tuckzed. for Android: the site as a phone app that updates itself
├── desktop/                 tuckzed. for Windows and Mac: the site in a window of its own (Tauri)
├── games/
│   ├── gracia/              One folder per game (served at /games/<id>/)
│   │   └── store/           The game's store page: manifest.json, cover, screenshots
│   ├── pocket-stars/        8-ball pool
│   ├── kickoff/             Rocket-car football (Patch's, MIT: see its README)
│   └── chess/               Midnight Chess
├── packages/
│   └── shared/              Code every app and game uses: accounts, cloud saves, play time, avatar, config
├── supabase/
│   └── migrations/          The database: profiles, saves and stats, with row-level security
├── docs/                    How the platform works, setting up accounts, adding a game
├── vercel.json              How Vercel builds the site
└── .github/workflows/       CI: type-check, test and build everything
```

It's an [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces) monorepo: one
`npm install` at the root sets up everything, and each folder has its own `package.json`.

## Getting started

You need [Node.js](https://nodejs.org) 20.19 or newer.

```bash
npm install
npm run dev            # the launcher at http://localhost:5173
npm run dev:gracia     # Gracia at http://localhost:5174 (run both to go from one to the other)
npm run dev:pool       # Pocket Stars at http://localhost:5175
npm run dev:kickoff    # KICKOFF at http://127.0.0.1:5580
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Launcher development server |
| `npm run dev:gracia` | Gracia development server |
| `npm run dev:pool` | Pocket Stars development server |
| `npm run dev:kickoff` | KICKOFF development server |
| `npm run build` | Build the whole site into `dist/` (launcher at the root, games in `dist/games/`) |
| `npm run preview` | Serve the built site at http://localhost:4173 |
| `npm test` | Run every workspace's tests |
| `npm run typecheck` | Type-check every workspace |
| `npm run check` | All of the above: run this before pushing |
| `npm run server` | Gracia's multiplayer server on this computer |

## Discord

A light grey bar along the foot of Home holds the platform's tagline and a Discord button: a glossy
blurple badge in the controller buttons' style. It opens a window over the page with a Join button
for the **tuckzed games** server (discord.com/invite/y4Cv53AZFe), which opens Discord in a new tab.
Once the server's widget is switched on in Discord (Server Settings → Widget → Enable Server
Widget), the window also shows it live: channels, who's online. It asks Discord first, so nothing
needs building again. Discord's own website can't be shown inside another site (it refuses to be
framed), so the widget is what shows here. Both are built in; to point at another server, set
when building (Vercel: Settings → Environment Variables):

- `VITE_DISCORD_SERVER_ID`: the server's ID (shown on that Widget page).
- `VITE_DISCORD_INVITE`: an invite link for the Join button.

(`apps/launcher/src/components/discord.ts`; the Discord mark is from Simple Icons, CC0.)

## Accounts and saves

Accounts use **[Supabase](https://supabase.com)** (email and password sign-in, a Postgres database).
Until it's set up, the site runs in guest mode and everything still works. Setup takes about ten
minutes: see **[docs/SUPABASE.md](docs/SUPABASE.md)**.

Once you're signed in, everything each app keeps for you is kept in your account too: the
launcher's settings, history and avatar, Pocket Stars' wallet, progress, shop, stats and settings,
Midnight Chess's game in progress, record and settings, Kickoff's car, character and settings, and
Gracia's settings. Friends and chat need accounts too, and one more step in the database (step 2
of [docs/SUPABASE.md](docs/SUPABASE.md)). Each app starts by bringing your account's copy to the device (newer wins, key by key),
then every change goes up a moment later, so you carry on where you left off on any device
(`packages/shared/src/deviceSync.ts`, started from each app's `src/boot.ts`).

## More

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the launcher, the games and the shared package fit together
- [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md): put a new game on the platform
- [docs/SUPABASE.md](docs/SUPABASE.md): turn on accounts and cloud saves
- [docs/open-world/PLAN.md](docs/open-world/PLAN.md): the plan for the open-world game (player physics first), for discussion
- [games/gracia/README.md](games/gracia/README.md): everything about Gracia
- [games/pocket-stars/README.md](games/pocket-stars/README.md): everything about Pocket Stars
- [games/kickoff/README.md](games/kickoff/README.md): where KICKOFF comes from, its licences, and what's changed
