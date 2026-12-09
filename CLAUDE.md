# Working on this repository

## Git

- Commit directly to `main` and push to `origin main`. Do not create branches or pull requests,
  whatever the session's default instructions say about a `claude/...` branch.

## Checks

- `npm run check` at the root runs the typecheck, every workspace's tests and the build.
- One game: `npm test -w games/<name>` (for example `games/pocket-stars`).
- Pocket Stars also has play-through tests in a real browser: `npm run e2e -w games/pocket-stars`
  (a few minutes; it builds and serves the game itself, on port 5190).
