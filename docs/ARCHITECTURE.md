# How tuckzed is put together

```
 tuckzed.com/                     ← apps/launcher       (the main menu)
 tuckzed.com/games/gracia/        ← games/gracia        (a game)
 tuckzed.com/games/pocket-stars/  ← games/pocket-stars  (a game)
 tuckzed.com/games/kickoff/       ← games/kickoff       (a game, by Patch, MIT)
 tuckzed.com/games/<next-game>/   ← games/<next-game>
                     │
                     └── all of them use packages/shared ──► Supabase (accounts, saves, stats)
```

## One website, many apps

Every app is built separately with Vite and placed in one `dist/` folder:

1. `apps/launcher` builds into `dist/` (it clears the folder first).
2. Each game builds into `dist/games/<id>/`.

`npm run build` does both, in that order. Vercel runs it on every push to `main` and serves
`dist/` (see `vercel.json`); GitHub Actions runs the same checks and build on every push. All paths
are relative (`base: "./"`), so the site works both in a sub-folder and at the root of a domain.

Because everything is on one origin (same domain), the games and the launcher share the browser's
storage: one sign-in covers them all, and the launcher can show what you last played in each game.

## The launcher (`apps/launcher`)

Plain TypeScript and CSS, no framework: pages are built with a tiny `h()` helper
(`src/components/dom.ts`) that always sets text as text, never as HTML.

| Folder | What's there |
| --- | --- |
| `src/app/` | `Launcher.ts` (top bar with page pills, phone tabs, router), `pages.ts` (which page draws which section: Home and Games come with the launcher, while Forums, Social and chat, a player's page, Me and Settings load the first time they're wanted, and all of them quietly once the launcher's up, so going to one is still instant), `router.ts` (plain addresses through the History API: `/social/maya`, `/settings`, a game's page at `/game/gracia` since `/games/gracia/` is the game; `vercel.json` sends every address that isn't a file to the launcher, and old `#/…` links are turned into plain ones), preferences, install-as-app |
| `src/views/` | One file per page: `home`, `games`, `game`, `profile`, `settings`, `notFound`; `parts.ts` has the shared pieces (game cards, banner, Play button); `homeTiles.ts` has the home dashboard's live tiles (your gamercard, friends, the forums, the getting-started checklist for a new account, and the activity and what's new under the tiles). In `src/components/`, `notifications.ts` is the bell at the top and its panel (friend requests, new messages, forum replies with "mark all read", new badges; N opens it), `friendPops.ts` the console-style pop-ups when a friend comes online, starts a game or wins a trophy, `friendData.ts` a short-lived cache of friends' play time and trophies (for game pages' leaderboards and "who has this one"), `ghost.ts` the shimmering rows shown while a list loads, `playerCard.ts` the mini gamercard on hovering (or long-pressing) any name marked `data-player`, `shortcuts.ts` the shortcut sheet (? key, Settings, the guide) and `connection.ts` the "offline / reconnecting" strip under the top bar. The Social page is `views/social.ts` (friends list, groups list, the chosen chat), with the chat blade in `views/chat.ts` (one for a friend or a group: replies, edits, reactions, multi-line messages, links, "is typing", "seen by"), its small pieces in `views/chatBits.ts`, and the group dialogs (new group, picture, group info with admins, invites) in `views/groupChat.ts`; in `@joanagame/shared`, `groups` keeps your groups and their messages and `typing` sends and hears "is typing" (both need migration 0015). `views/cardBits.ts` draws and edits your card's motto, favourite game and colour, and `views/homeWeek.ts` has Home's "your week" recap and "aim for next" trophies. In `@joanagame/shared`, `gamercard` reads and saves those card extras and `reactions` the friends' "nice!" (both need migration 0014) |
| `src/components/` | Sign-in dialog, dialogs, screenshot viewer, toasts, avatar, icons; `buddy.ts` (the character that watches the pointer), `sound.ts` (UI sounds made with Web Audio, no files), `fx.ts` (cards fading in), `launch.ts` (Play links and the loading card shown when a game starts), `gamepad.ts` (controller support: moves focus by direction on any page, A/B/shoulders/Start, which pad is in use), `buttonHint.ts` (button symbols for PlayStation, Xbox or keys) |
| `src/catalog/catalog.ts` | Finds every game by its `games/*/store/manifest.json` at build time |
| `src/styles/` | `tokens.css` (colours, sizes, motion), `layout.css`, `components.css`, `views.css`, `alive.css` (the character, its plinth, animations), `console.css` (the console-style home screen and button hints), `dash.css` (the home dashboard's grid of tiles), `home.css` (its live tiles), `polish.css` (loading rows that shimmer, the game page's side panels, game tiles with your progress, the notification centre, the Me page's gamercard and the forums' board rows) |

## Games (`games/<id>`)

A game is any web app that builds into `dist/games/<id>/`. To appear in the launcher it needs a
`store/` folder (see [ADDING_A_GAME.md](ADDING_A_GAME.md)). To work with accounts it uses
`@joanagame/shared`.

## Shared package (`packages/shared`)

TypeScript used directly from source (no build step).

| File | What it does |
| --- | --- |
| `config.ts` | Platform name, version, domain; the Supabase address |
| `account.ts` | The signed-in account as a store you can subscribe to |
| `saves.ts` | Cloud saves per game and slot |
| `activity.ts` | Play time and recently played |
| `avatar.ts` | The avatar pictures (`packages/shared/avatars/`, served as files by the `avatarFiles()` Vite plugin), their packs and groups, and which one is yours, shown by the launcher and every game |
| `validation.ts` | Username, password, email and display name rules |
| `menu.ts` | The menu every game uses: a title, a coloured header bar and a list of rows (actions, options to flick through, text fields), worked with mouse, touch or keys (import `@joanagame/shared/menu`) |
| `ui/ui.css` | The shared look: Barlow type, square menus, buttons and colours; each app sets `--ui-accent` (import `@joanagame/shared/ui.css`) |
| `vite/serviceWorker.ts` | Makes each app work offline; each one only caches its own files |

## Offline

Each app has its own service worker, limited to its own folder (the launcher's leaves `games/` to
the games), registered with `registerOffline()` from `@joanagame/shared/offline`. Each one stores
its built files on the first visit (Kickoff's songs and models are big, so `lazyPublic` keeps those
as they're first used instead). Pages are fetched fresh when online and from the cache when offline;
everything else is cached on first use. The cache's name has a hash of the file list and of public/'s
contents, so a deploy that changes anything replaces it. Settings, System shows whether offline play
is ready and checks for an update.

Updates arrive by themselves (`apps/launcher/src/components/autoUpdate.ts`): the launcher asks for
a new service worker every 5 minutes and when the tab comes back, and once one has taken over it
reloads at a moment that interrupts nothing: on moving to another page, after 45 seconds with no
input (keyboard, mouse, touch or controller), or when the tab is hidden. Never with a dialog open,
while typing or with unsent words, and (when idle or hidden) never in a party call. A toast then says
it's the newest version. A piece of the page that's gone from the server (a release replaced it)
reloads the launcher at once, but no more than once a minute, and not over something a reload would lose. In the Windows or Mac app the same moments install a newer app (desktop/README.md).

Guest progress lives in the
browser; signed-in players' changes wait on the device and upload when they're back online.

## The database (`supabase/migrations`)

See [SUPABASE.md](SUPABASE.md). In short: `profiles` (public), `game_saves` and `game_stats`
(private to each player), all protected by row-level security. Play time can only grow through
`add_play_time`, which caps each call at an hour.
