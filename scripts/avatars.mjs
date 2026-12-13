#!/usr/bin/env node
/**
 * Make the avatar pictures in packages/shared/avatars/ (avatar-01.svg, avatar-02.svg, …) and the list
 * the site reads (avatars.json: each picture's name, pack and background colours; each pack's group
 * and credit).
 *
 * The characters are drawn by illustrators, through DiceBear (https://www.dicebear.com): every
 * DiceBear style but Initials (letters, not a picture), one pack each. The first three packs
 * (Toon, Ink, Pop) came first, ten each, and keep numbers 1–30. Every character is fixed here (a seed, and for some a skin tone),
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
import * as styles from "@dicebear/collection";
const { adventurer, lorelei, micah } = styles;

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

// ——— more packs: every other DiceBear style, sixteen each, and six more in each of the first three.
// They come after the first thirty, in this order, so their numbers never change either: add new
// ones only at the end of MORE (or new packs after it).

const BACKGROUNDS_16 = [
  ...BACKGROUNDS,
  ["4a8fd6", "24548f"], ["5fa83a", "2f6418"], ["e0703a", "8f3a14"], ["8c6bd6", "4a3290"], ["c75a7a", "6e2440"], ["3f9a8c", "1d564d"],
];

/** Friendly faces only: no angry, sad or crying expressions where a style has them. */
const FRIENDLY = {
  adventurerNeutral: { mouth: PACKS[0].options.mouth, eyebrows: PACKS[0].options.eyebrows },
  avataaars: {
    mouth: ["default", "smile", "tongue", "twinkle"], eyes: ["default", "happy", "hearts", "side", "squint", "wink", "winkWacky"],
    eyebrows: ["default", "defaultNatural", "raisedExcited", "raisedExcitedNatural", "upDown", "upDownNatural", "flatNatural"],
  },
  bigSmile: { mouth: ["openedSmile", "gapSmile", "teethSmile", "awkwardSmile", "braces", "kawaii"], eyes: ["cheery", "normal", "starstruck", "winking", "sleepy"] },
  funEmoji: {
    mouth: ["plain", "lilSmile", "shy", "cute", "wideSmile", "smileTeeth", "smileLol", "tongueOut", "kissHeart"],
    eyes: ["cute", "wink", "wink2", "plain", "glasses", "closed", "love", "stars", "shades", "closed2"],
  },
  openPeeps: {
    face: ["awe", "calm", "cheeky", "cute", "driven", "eatingHappy", "explaining", "eyesClosed", "lovingGrin1", "lovingGrin2", "smile", "smileBig", "smileLOL", "smileTeethGap", "solemn", "old"],
  },
  personas: { mouth: ["smile", "bigSmile", "smirk", "lips", "surprise"] },
  toonHead: { mouth: ["laugh", "smile", "agape"], eyebrows: ["raised", "happy", "neutral"] },
  loreleiNeutral: { mouth: PACKS[1].options.mouth },
  pixelArt: { mouth: Array.from({ length: 13 }, (_, i) => `happy${String(i + 1).padStart(2, "0")}`) },
  pixelArtNeutral: { mouth: Array.from({ length: 13 }, (_, i) => `happy${String(i + 1).padStart(2, "0")}`) },
};
FRIENDLY.avataaarsNeutral = FRIENDLY.avataaars;
FRIENDLY.bigSmile.accessories = ["catEars", "glasses", "sailormoonCrown", "sunglasses", "mustache"];
const BIG_EARS_SMILES = ["0101", "0102", "0103", "0104", "0201", "0202", "0203", "0204", "0205", "0301", "0302", "0303", "0701", "0702", "0704", "0705", "0706", "0707"].map(v => `variant${v}`);
const BIG_EARS_EYES = Array.from({ length: 32 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`)
  .filter(v => !["variant01", "variant18", "variant25", "variant27"].includes(v)); // the cross-looking ones
FRIENDLY.bigEars = { mouth: BIG_EARS_SMILES, eyes: BIG_EARS_EYES };
FRIENDLY.bigEarsNeutral = { mouth: BIG_EARS_SMILES, eyes: BIG_EARS_EYES };
const CROODLES_SMILES = ["04", "05", "07", "09", "10", "11", "12", "15", "16", "17"].map(v => `variant${v}`);
FRIENDLY.croodles = { mouth: CROODLES_SMILES };
FRIENDLY.croodlesNeutral = { mouth: CROODLES_SMILES };
// line drawings on a soft tone, so they read on the gradient; Dylan on the gradient like the rest
const PAPER = ["fde8d7", "f9dcc4", "e8f1fb", "e3f4e1", "fbe3ec", "efe6fb", "fff3cf", "dff3f1"];
FRIENDLY.loreleiNeutral.backgroundColor = PAPER;
FRIENDLY.notionistsNeutral = { backgroundColor: PAPER };
FRIENDLY.dylan = { backgroundColor: ["transparent"], mood: ["happy", "superHappy", "hopeful"] };

/** Names for the new characters, used in order and never twice. */
const PEOPLE = `Abel Ada Aiko Ajay Alba Alex Amara Amir Ana Anouk Arlo Asha Aspen Aya Bea Ben Bianca Bo Bodhi Bruno
Cal Cami Cara Cass Cato Cleo Cody Cora Cruz Dara Darius Dax Del Demi Dina Dom Eden Edie Effie Elan Elif Ella Elsa
Emil Emre Enzo Esme Etta Eva Ezra Faye Felix Fern Fia Flo Gabe Gaia Gil Gina Gio Gus Hana Hari Hazel Hugo Ida Ilse
Imani Ines Ira Isla Ivan Jada Jade Jago Jai Jana Jin Joel Jojo Jude Jules Kaia Kalani Kamal Kat Kemi Kenji Kian Kit
Kofi Lana Lara Lars Leia Levi Lia Lior Liv Lou Luca Lucy Luis Luna Lyra Mae Mali Malik Mara Mateo Maya Milo Mina
Miro Moe Nadia Nala Nate Neo Nico Nika Nils Nina Noa Nora Odin Olga Olive Oona Orla Oscar Otto Paz Pia Quin Rafa
Rae Rami Ravi Remy Rhea Rio Ronan Rumi Ryo Sade Sage Sami Sana Sara Sasha Seb Selma Shay Sid Silas Sina Sol Suki
Taj Tala Tara Teo Thea Tia Tobi Tomas Uma Una Vada Vera Vic Vida Wren Xavi Yara Yaz Yosef Zain Zeke Zia Zoe Zuri
Adi Aki Ama Arjun Ayla Benji Cyra Dalia Dario Elio Emi Ezio Femi Gwen Hal Idris Iggy Indra Jaya Joss Kami Keon Lani
Leif Lumi Mako Manu Mira Nell Nemo Nuri Obi Ola Pax Pema Rafi Reza Rhys Rin Rosie Ruth Sven Tamsin Tariq Tove Ugo
Vali Wanda Wyn Yael Yuri Zola Abe Alix Bram Dee Dov Eitan Elke Evie Fynn Hiro Inka Jem Kai-Lin Kiki Lev Lexi Mika
Mo Ned Nyla Ode Pia-Rose Rey Sky Tali Tomi Val Wim Zev Anya Blaise Coco Dunya Esra Fifi Galen Hedda Iolo Juniper
Kaya Lile Mabel Nico-Ray Opal-Mae Pia-Lou Ragna Sunniva Tilde Ulla Vesna Wilma
Ari-Jo Beau Bryn Carmen Ciro Dalton Elena Eloise Fabio Frida Gemma Hamza Harlow Ilan Ines-May Isak Jalen Jovi Kiran
Lorenzo Lumen Maeve Marlo Nadim Nayeli Orson Paloma Pascal Priya Quincy Rania Rocco Saoirse Soren Talia Tomas-Li
Uriel Vivi Wes Yasmin Zadie Zeno`.split(/\s+/);
const ROBOTS = "Bolt Sprocket Gizmo Widget Rivet Servo Chip Byte Cog Gear Nano Volt Ohm Flux Zap Beep Boop Dyna Torque Axle Diode Relay Turbo Rotor Piston Clank Whirr Blip Quark Tinker Fuse Spark".split(" ");
const CUTE = "Sunny Giggles Bubbles Peanut Mochi Pudding Jellybean Sprout Biscuit Noodle Waffles Pickle Muffin Dumpling Pebble Button Marshmallow Cupcake Taffy Doodle Bean Sprinkles Toffee Gumdrop Nugget Popcorn Butterscotch Cookie Puddle Twinkle Zippy Bonbon".split(" ");
const THINGS = `Aurora Lagoon Ember Glacier Meadow Dune Coral Nebula Comet Prism Mosaic Lantern Harbour Canyon Summit Breeze
Tide Quartz Opal Lilac Amber Indigo Saffron Cobalt Crimson Velvet Orbit Halo Ripple Mirage Lotus Fjord Tundra Savanna
Monsoon Cinder Frost Blossom Kelp Pollen Marble Granite Basalt Pumice Obsidian Sapphire Topaz Garnet Peridot Onyx
Mica Agate Beryl Citrine Zircon Spinel Jasper Flint Slate Moss Fern-Leaf Willow Cedar Birch Maple Aspen-Leaf Juniper-Berry
Hazelnut Clover Thistle Heather Bramble Sorrel Yarrow Tansy Sage-Leaf Mint Basil Thyme Rosemary`.split(/\s+/);

const credit = (style, key) => ({ work: style.meta.title, by: style.meta.creator, url: `https://www.dicebear.com/styles/${slug(key)}/`, license: style.meta.license.name.replace(/\.$/, "") });
const slug = key => key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

/** Groups on the Me page, in order. */
const GROUPS = ["People", "Faces", "Robots & fun", "Patterns"];
// [style key, pack name, group, names]
const MORE = [
  ["avataaars", "Avataaars", "People", PEOPLE], ["bigEars", "Big Ears", "People", PEOPLE], ["bigSmile", "Big Smile", "People", PEOPLE],
  ["miniavs", "Miniavs", "People", PEOPLE], ["notionists", "Notionists", "People", PEOPLE], ["openPeeps", "Open Peeps", "People", PEOPLE],
  ["personas", "Personas", "People", PEOPLE], ["toonHead", "Toon Head", "People", PEOPLE], ["dylan", "Dylan", "People", PEOPLE],
  ["pixelArt", "Pixel Art", "People", PEOPLE],
  ["adventurerNeutral", "Toon Faces", "Faces", PEOPLE], ["avataaarsNeutral", "Avataaars Faces", "Faces", PEOPLE],
  ["bigEarsNeutral", "Big Ears Faces", "Faces", PEOPLE], ["loreleiNeutral", "Ink Faces", "Faces", PEOPLE],
  ["notionistsNeutral", "Notionists Faces", "Faces", PEOPLE], ["croodles", "Croodles", "Faces", PEOPLE],
  ["croodlesNeutral", "Croodles Faces", "Faces", PEOPLE], ["pixelArtNeutral", "Pixel Faces", "Faces", PEOPLE],
  ["bottts", "Bottts", "Robots & fun", ROBOTS], ["botttsNeutral", "Bottts Faces", "Robots & fun", ROBOTS],
  ["funEmoji", "Fun Emoji", "Robots & fun", CUTE], ["thumbs", "Thumbs", "Robots & fun", CUTE],
  ["glass", "Glass", "Patterns", THINGS], ["icons", "Icons", "Patterns", THINGS], ["identicon", "Identicon", "Patterns", THINGS],
  ["rings", "Rings", "Patterns", THINGS], ["shapes", "Shapes", "Patterns", THINGS],
];
const PER_PACK = 16;
const EXTRA_IN_FIRST = 6;

const list = { groups: GROUPS, packs: [], avatars: [] };
let id = 0;
const used = new Set();
const take = pool => { const n = pool.find(x => !used.has(x)); if (!n) throw new Error("ran out of names"); used.add(n); return n.replace(/-/g, " "); };
const write = (style, options, name, pack, bg) => {
  id++;
  const svg = gamerpic(name, createAvatar(style, options).toString(), bg);
  writeFileSync(join(OUT, `avatar-${String(id).padStart(2, "0")}.svg`), svg);
  list.avatars.push({ id, name, pack, colors: bg.map(c => `#${c}`) });
};

// the first thirty, as they always were
for (const pack of PACKS) {
  list.packs.push({ name: pack.name, group: "People", credit: pack.credit });
  pack.people.forEach(([name, seed, skin], i) => {
    used.add(name);
    write(pack.style, { seed, ...pack.options, ...(skin ? { skinColor: [skin] } : {}) }, name, pack.name, BACKGROUNDS[i]);
  });
}
// six more in each of them
const INK_SKINS = ["f0c4a4", "fbe0cf", "7d4b2c", "d9a07a", "b07650", "9a6440"];
for (const pack of PACKS) {
  for (let i = 0; i < EXTRA_IN_FIRST; i++) {
    const skin = pack.name === "Ink" ? INK_SKINS[i] : null;
    write(pack.style, { seed: `${pack.name.toLowerCase()}-more-${i}`, ...pack.options, ...(skin ? { skinColor: [skin] } : {}) }, take(PEOPLE), pack.name, BACKGROUNDS_16[10 + i]);
  }
}
// every other style
for (const [key, name, group, names] of MORE) {
  const style = styles[key];
  list.packs.push({ name, group, credit: credit(style, key) });
  for (let i = 0; i < PER_PACK; i++) write(style, { seed: `${key}-${i}`, ...(FRIENDLY[key] ?? {}) }, take(names), name, BACKGROUNDS_16[i]);
}
list.packs.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
writeFileSync(join(OUT, "avatars.json"), JSON.stringify(list) + "\n");
console.log(`${id} avatars in ${list.packs.length} packs written to ${OUT}`);
