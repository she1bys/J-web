# Multiplayer

Play in the same world with friends: one person hosts a world, the others join with its
6-character code. Up to 8 players per world.

## How it works

- **The game stays on GitHub Pages.** Pages only serves files, so a small server passes messages
  between players: `server/`.
- **One room per code.** The host brings the world (map, seed, size and everything they'd built).
  The server keeps every block change from then on, relays movement and chat, and hands newcomers
  the world. Worlds are built from their seed on each player's device, so joining only downloads
  the changes, not the whole map.
- **The server checks every message:** positions and blocks must be inside the world, names and chat
  are cleaned up, and there are limits on how fast anyone can send edits or chat.
- The same room code is reused every time you host that world, so friends can keep it.

| File | What it is |
| --- | --- |
| `src/net/protocol.ts` | The messages, shared by the game and the server |
| `src/net/NetSession.ts` | The game's connection (join, send moves/edits/chat, receive) |
| `src/game/entities/RemotePlayers.ts` | Other players' characters and name tags |
| `server/room.ts` | One shared world: the rules, checks and storage (no platform code) |
| `server/worker.ts` + `wrangler.toml` | The server on Cloudflare (Workers + Durable Objects) |
| `server/dev.ts` | The same server on your own computer, for local play and testing |

## Set up the server (once, about 5 minutes)

Cloudflare's free plan is enough for groups of friends.

1. Make a free account at **dash.cloudflare.com** (no card needed).
2. On a computer with Node.js installed, in this repository:

   ```bash
   cd server
   npx wrangler login
   npx wrangler deploy
   ```

   The last line prints your server's address, like `https://gracia-server.<you>.workers.dev`.
3. Put that address (without `https://`) in `src/config/game.ts` as `multiplayerServer`, commit and
   push. The game then uses it for everyone. (Or type it in the *Server* box on the online screens.)

To update the server later, run `npx wrangler deploy` in `server/` again.

## Playing

- **Host:** Play → pick a world → **Play online** → *Start*. Share the code shown there (it's also
  in the pause menu).
- **Join:** Play → **Join a friend** → type the code → *Join*.
- **Chat:** press T (or CMD on a phone) and type. Text starting with `/` is still a command.
- Your name and server address are remembered.

## Playing on your own network (no account)

```bash
npm run server
```

Then use `ws://<that computer's IP>:8787` as the server (for example `ws://192.168.1.20:8787`).
Worlds on this server are kept in memory until it stops. Browsers only allow `ws://` from a page
that isn't https, so use this with `npm run dev` / `npm run preview` on the same network, not with
the GitHub Pages site.

## What's shared and what isn't (yet)

| Shared | Each player's own |
| --- | --- |
| Every block placed, broken or changed (including doors, water, crops and trees) | Inventory, health, hunger, position (saved on your device) |
| Players' positions, looks and names | Chest contents |
| Chat, join and leave messages | Creatures and weather |
| The world's mode and time of day (when you join) | `/time`, `/weather`, `/gamemode` |

Ideas for later: shared chests and creatures, a host who can kick players, and private worlds
with a password.
