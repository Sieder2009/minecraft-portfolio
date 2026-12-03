// One-off helper for the potion section: copies the brewing ingredients'
// icons, the brewing stand GUI and its sprites out of an unpacked Minecraft
// client jar into public/assets/mc/brewing/, and bakes one icon per potion
// colour. Kept apart from extract-armor-textures.mjs so running it never
// touches the armor and enchantment textures. From the repo root:
//   node scripts/extract-potion-textures.mjs <path-to-unzipped-jar>
// Potion bottles are tinted by the game: the greyscale potion_overlay.png is
// multiplied by the potion colour and the bottle (potion, splash_potion or
// lingering_potion.png) is drawn on top; tipped arrows likewise put
// tipped_arrow_base.png over a tinted tipped_arrow_head.png. Done here once,
// so the site just shows PNGs.
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs";
import { ITEMS, POTIONS, WATER_COLOR } from "../src/data/potions.js";

const SRC = path.join(process.argv[2] ?? "", "assets/minecraft/textures");
const DEST = "public/assets/mc/brewing";

// [tinted layer, layer on top] per form, as in the item models
const FORMS = {
  potion: ["item/potion_overlay", "item/potion"],
  splash: ["item/potion_overlay", "item/splash_potion"],
  lingering: ["item/potion_overlay", "item/lingering_potion"],
  arrow: ["item/tipped_arrow_head", "item/tipped_arrow_base"],
};

if (!fs.existsSync(SRC)) {
  console.error(`Not found: ${SRC}`);
  process.exit(1);
}
for (const dir of ["potion", "gui"]) fs.mkdirSync(path.join(DEST, dir), { recursive: true });

const tex = (name) => path.join(SRC, `${name}.png`);

for (const [id, item] of Object.entries(ITEMS)) {
  if (!item.icon) fs.copyFileSync(tex(item.tex ?? `item/${id}`), path.join(DEST, `${id}.png`));
}

async function bake(form, key, color) {
  const [tintLayer, topLayer] = FORMS[form];
  const { data, info } = await sharp(tex(tintLayer)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgb = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] * rgb[c]) / 255);
  }
  await sharp(data, { raw: info })
    .composite([{ input: tex(topLayer) }])
    .png()
    .toFile(path.join(DEST, "potion", `${form}-${key}.png`));
}

await bake("potion", "water", WATER_COLOR);
for (const potion of POTIONS) {
  for (const form of Object.keys(FORMS)) await bake(form, potion.id, potion.color);
}

// The brewing stand screen without the player inventory: its top 80 rows
// (fuel, ingredient and bottle slots) plus the panel's bottom edge.
const gui = tex("gui/container/brewing_stand");
const top = await sharp(gui).extract({ left: 0, top: 0, width: 176, height: 80 }).toBuffer();
const edge = await sharp(gui).extract({ left: 0, top: 162, width: 176, height: 4 }).toBuffer();
await sharp({ create: { width: 176, height: 84, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([
    { input: top, left: 0, top: 0 },
    { input: edge, left: 0, top: 80 },
  ])
  .png()
  .toFile(path.join(DEST, "gui/brewing_stand.png"));

for (const name of ["brew_progress", "bubbles", "fuel_length"]) {
  fs.copyFileSync(tex(`gui/sprites/container/brewing_stand/${name}`), path.join(DEST, "gui", `${name}.png`));
}
// the XP bar doubles as the shopping list's progress bar
for (const name of ["experience_bar_background", "experience_bar_progress"]) {
  fs.copyFileSync(tex(`gui/sprites/hud/${name}`), path.join(DEST, "gui", `${name}.png`));
}

console.log(`Copied brewing textures to ${DEST}`);
