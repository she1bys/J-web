# Open world (working name)

A third-person open world built around physical characters. The plan and the research behind it are
in [`docs/open-world/PLAN.md`](../../docs/open-world/PLAN.md) and
[`RESEARCH.md`](../../docs/open-world/RESEARCH.md).

## Milestone 1: the character template

One skeleton and two bodies (female and male). Every person is made from a seed: height
(1.55 to 1.95 m), build, muscle, shoulders, legs, arms, head size, skin tone and clothes. Mass
comes from height and build, ready for the physics in milestone 2.

The page is a plain area with a height ruler, a person in the middle you can edit with the panel,
and a crowd walking around. Click anyone to see and change them; "Line up by height" puts the
crowd in a row.

```bash
npm run dev:open-world
```

Then open <http://localhost:5181>. Tests: `npm test -w games/open-world`.

Assets and how to rebuild them: [`ASSETS.md`](ASSETS.md).
