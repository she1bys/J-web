# Avatars

The ten pictures players choose from on the launcher's **Me** page. Every game shows the one you
chose (the launcher's top bar, the Pocket Stars and Chess scoreboards, Gracia's menu).

| File | Character |
| --- | --- |
| `avatar-01` | Max |
| `avatar-02` | Ruby |
| `avatar-03` | Kai |
| `avatar-04` | Zara |
| `avatar-05` | Leo |
| `avatar-06` | Mia |
| `avatar-07` | Theo |
| `avatar-08` | Ivy |
| `avatar-09` | Sam |
| `avatar-10` | Juno |

The `.svg` files are placeholders. To use real pictures, add `avatar-01.png` … `avatar-10.png`
(or `.webp` / `.jpg`) here: a picture wins over the placeholder with the same number, with no code
to change. Square, at least 512 × 512, the face and shoulders centred. Big files make every page
slower, so keep each under about 150 KB (a 512 × 512 `.webp` is ideal). The names are in
`NAMES` in `src/avatar.ts`.
