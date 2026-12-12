#!/usr/bin/env node
/**
 * Make the avatar pictures in packages/shared/avatars/ (avatar-01.svg … avatar-30.svg) and the list
 * the site reads (avatars.json: each picture's name, pack and background colours, and each pack's
 * credit).
 *
 * The characters are drawn by illustrators, through DiceBear (https://www.dicebear.com): three
 * packs of ten, one style each. Every character is fixed here (a seed, and for some a skin tone),
 * so running this again gives the same pictures. Each is put on a coloured gamerpic background.
 *
 *     node scripts/avatars.mjs
 *
 * To change a character, change its line below and run it again. To add one, add a line at the
 * end of a pack (numbers are kept for good: a player's choice is stored as the number).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAvatar } from "@dicebear/core";
import * as adventurer from "@dicebear/adventurer";
import * as lorelei from "@dicebear/lorelei";
import * as micah from "@dicebear/micah";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "packages", "shared", "avatars");

const v = (...n) => n.map(i => `variant${String(i).padStart(2, "0")}`);

/** Background colours, top-left to bottom-right: the nth character of every pack gets the nth. */
const BACKGROUNDS = [
  ["3d6fb6", "1f3f78"], ["3f8f5a", "1f5233"], ["d98a2b", "8a4d12"], ["c9a12e", "7c5c0c"], ["c8443f", "7a1f1c"],
  ["7b55c7", "3f2a7a"], ["9a5a3a", "5a2f1a"], ["d0608f", "7a2a4f"], ["6f7f8c", "36414a"], ["2aa3a3", "145a5a"],
];

const PACKS = [
  {
    name: "Toon",
    style: adventurer,
    credit: { work: "Adventurer", by: "Lisa Wischofsky", url: "https://www.dicebear.com/styles/adventurer/", license: "CC BY 4.0" },
    // Only friendly mouths and brows.
    options: {
      mouth: v(1, 2, 3, 5, 6, 8, 9, 20, 23, 26, 27, 28, 29, 30),
      eyebrows: v(3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15),
      hairColor: ["ac6511", "cb6820", "ab2a18", "e5d7a3", "b9a05f", "796a45", "6a4e35", "562306", "0e0e0e", "afafaf", "85c2c6", "dba3be"],
      features: ["blush", "freckles"], featuresProbability: 15, glassesProbability: 12, earringsProbability: 15,
    },
    people: [
      ["Max", "c36"], ["Ruby", "c27"], ["Kai", "c11"], ["Zara", "c15"], ["Leo", "c28"],
      ["Mia", "c43"], ["Theo", "c24"], ["Ivy", "c3"], ["Sam", "c46"], ["Juno", "c2"],
    ],
  },
  {
    name: "Ink",
    style: lorelei,
    credit: { work: "Lorelei", by: "Lisa Wischofsky", url: "https://www.dicebear.com/styles/lorelei/", license: "CC0 1.0" },
    options: {
      mouth: Array.from({ length: 18 }, (_, i) => `happy${String(i + 1).padStart(2, "0")}`),
      beardProbability: 8, glassesProbability: 12, frecklesProbability: 10, earringsProbability: 15, hairAccessoriesProbability: 6,
    },
    // The style is drawn in ink; each face gets a skin tone.
    people: [
      ["Ari", "c0", "f0c4a4"], ["Lena", "c4", "fbe0cf"], ["Jax", "c6", "7d4b2c"], ["Mei", "c11", "d9a07a"], ["Noor", "c15", "fbe0cf"],
      ["Omar", "c21", "b07650"], ["Rosa", "c29", "f0c4a4"], ["Dev", "c37", "7d4b2c"], ["Kira", "c41", "d9a07a"], ["Lola", "c42", "b07650"],
    ],
  },
  {
    name: "Pop",
    style: micah,
    credit: { work: "Avatar Illustration System", by: "Micah Lanier", url: "https://www.dicebear.com/styles/micah/", license: "CC BY 4.0" },
    options: {
      mouth: ["smile", "laughing", "smirk"],
      eyes: ["eyes", "round", "smiling", "eyesShadow", "smilingShadow"],
      baseColor: ["f9c9b6", "e8b090", "d08b5b", "ac6651", "77311d"],
      hairColor: ["000000", "3b2219", "77311d", "ac6651", "f4d150", "ffffff", "9287ff", "fc909f", "6bd9e9"],
      shirtColor: ["ffffff", "000000", "9287ff", "fc909f", "6bd9e9", "f4d150", "e0ddff", "d2eff3"],
      glassesProbability: 20, facialHairProbability: 12, earringsProbability: 20,
    },
    people: [
      ["Alma", "c0"], ["Marco", "c2"], ["Eli", "c7"], ["Pip", "c12"], ["Yuki", "c16"],
      ["Tess", "c17"], ["Nia", "c29"], ["Skye", "c34"], ["Dani", "c36"], ["Finn", "c46"],
    ],
  },
];

/** The character on its background: a diagonal gradient with a soft light behind the head. */
function gamerpic(name, inner, [from, to]) {
  const art = inner.replace(/^<svg /, '<svg x="0" y="0" width="256" height="256" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><title>${name}</title>`
    + `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#${from}"/><stop offset="1" stop-color="#${to}"/></linearGradient>`
    + `<radialGradient id="glow" cx="50%" cy="38%" r="55%"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="256" height="256" fill="url(#bg)"/><rect width="256" height="256" fill="url(#glow)"/>${art}</svg>\n`;
}

const list = { packs: [], avatars: [] };
let id = 0;
for (const pack of PACKS) {
  list.packs.push({ name: pack.name, credit: pack.credit });
  pack.people.forEach(([name, seed, skin], i) => {
    id++;
    const options = { seed, ...pack.options, ...(skin ? { skinColor: [skin] } : {}) };
    const svg = gamerpic(name, createAvatar(pack.style, options).toString(), BACKGROUNDS[i]);
    writeFileSync(join(OUT, `avatar-${String(id).padStart(2, "0")}.svg`), svg);
    list.avatars.push({ id, name, pack: pack.name, colors: BACKGROUNDS[i].map(c => `#${c}`) });
  });
}
writeFileSync(join(OUT, "avatars.json"), JSON.stringify(list, null, 2) + "\n");
console.log(`${id} avatars in ${PACKS.length} packs written to ${OUT}`);
