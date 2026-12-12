# Avatars

The thirty pictures players choose from on the launcher's **Me** page, in three packs of ten. Every
game shows the one you chose (the launcher's top bar, the Pocket Stars and Chess scoreboards,
Gracia's menu). A player's choice is kept as the picture's number, so numbers never change.

| Numbers | Pack | Drawn by | Licence |
| --- | --- | --- | --- |
| 1–10 | Toon | [Adventurer](https://www.dicebear.com/styles/adventurer/) by Lisa Wischofsky | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 11–20 | Ink | [Lorelei](https://www.dicebear.com/styles/lorelei/) by Lisa Wischofsky | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| 21–30 | Pop | [Avatar Illustration System](https://www.dicebear.com/styles/micah/) by Micah Lanier | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The characters are put together from those artworks with [DiceBear](https://www.dicebear.com) (MIT).
Changes: each is set on a coloured background with a soft light, and the Ink faces are given skin
tones.

`scripts/avatars.mjs` makes every `avatar-NN.svg` and `avatars.json` (names, packs, credits). Each
character is fixed there by a seed, so running it again gives the same pictures:

    node scripts/avatars.mjs

A `.png`, `.webp` or `.jpg` with the same number wins over the `.svg`, if you ever want a picture
made another way.
