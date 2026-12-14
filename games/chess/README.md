# Midnight Chess

Chess on a carved 3D wooden set, inside tuckzed at `/games/chess/`.

```bash
npm run dev:chess        # from the repository root: http://localhost:5176/
npm test -w games/chess
```

## How it's built

| Code | What it does |
| --- | --- |
| `src/core/chess.ts` | The rules: board, legal moves, check, mate and every draw, SAN and FEN, make/unmake with Zobrist hashes. Checked with perft counts on the standard test positions. |
| `src/core/ai.ts` | The computer players: alpha-beta with iterative deepening, a transposition table, a quiet search through captures, null moves, killer/history ordering and late-move reductions. Pip (easy) looks one move ahead and often picks a weaker move, Nova (normal) three moves with a little wobble, Orion (hard) as deep as 1.5 seconds allows. Runs in a Web Worker (`ai.worker.ts`). |
| `src/game/board3d.ts` | The 3D scene: the set on a lamp-lit table, the tilted camera that sits in the chair of whoever is playing, sliding and hopping pieces, square highlights, taken pieces beside the board (behind each player on a tall screen), picking pieces and squares, SMAA. |
| `src/game/Game.ts` | One game: turns, tapping and dragging, promotion, the computer's replies, take-backs, a friend's moves arriving online. |
| `src/app/online.ts` | Games online with a friend: challenges, moves and endings through the database functions in `supabase/migrations/0009_chess_online.sql`, and the other player's moves as they happen. |
| `src/app/App.ts` | Menus, HUD, pause, help, game over, saving and the player's record. |

## Credits

The chess set is **"Chess Set" by Maxime Gerardin**
([Sketchfab](https://sketchfab.com/3d-models/chess-set-15daf94ae5c74e1282c0a97ac9dd0f29)), used under
the **Sketchfab Free Standard licence**. For the game it was simplified (one shape per piece type,
fewer triangles, WebP textures, meshopt compression) and moved so one square is one unit.

That licence does not allow the model to be handed out as a stand-alone file, so:

- the file is shipped packed (`public/models/set.bin`, an XOR keystream over the `.glb`) and only
  unpacked in memory by `board3d.ts`;
- the source `.glb` is not in this repository, and the repository is private;
- the menu credits the model and states that it may not be extracted or reused on its own.

Do not publish `set.bin` unpacked, or the original model, anywhere else.

Sounds are made on the spot with WebAudio. Everything else is original.
