// Everything the potion section shows, read out of the game files of
// Minecraft Java 26.3 rather than from memory:
// - recipes: data/minecraft/recipe/brewing/*.json in the client jar
// - durations: net/minecraft/world/item/alchemy/Potions (in ticks, 20 per second)
// - colours: net/minecraft/world/effect/MobEffects; Turtle Master mixes its two
//   effects weighted by level, the way PotionContents does
// - lingering potions and tipped arrows scale the duration by 0.25 and 0.125
//   (their potion_duration_scale component in Items)
// - names: the game's own German language file (de_de.json)
// Plain data without imports, so scripts/extract-potion-textures.mjs can load
// it in Node to bake one bottle icon per colour.

// Water, Awkward, Mundane and Thick potions have no effect and keep this colour.
export const WATER_COLOR = 0x385dc6;

export const DURATION_SCALE = { potion: 1, splash: 1, lingering: 0.25, arrow: 0.125 };

// Icons live in public/assets/mc/brewing/<id>.png. `tex` is the texture path
// in the jar when it is not item/<id> (these three show their block texture),
// `icon` points at a baked file instead.
export const ITEMS = {
  brewing_stand: {
    name: "Braustand",
    source: "Werkbank: 1 Lohenrute über 3 Bruchstein (oder Schwarzstein, Bruchtiefenschiefer). Steht auch beim Geistlichen im Dorf.",
  },
  blaze_powder: {
    name: "Lohenstaub",
    source: "1 Lohenrute ergibt 2 Lohenstaub; Lohen leben in Netherfestungen. Ein Staub heizt 20 Brauvorgänge.",
  },
  water_bottle: {
    name: "Wasserflasche",
    icon: "potion/potion-water",
    source: "3 Glas ergeben 3 Glasflaschen, dann an Wasser oder im Kessel füllen.",
  },
  nether_wart: {
    name: "Netherwarze",
    source: "Wächst auf Seelensand in Netherfestungen und liegt dort in Truhen. Auf Seelensand anbaubar.",
  },
  glistering_melon_slice: { name: "Glitzernde Melonenscheibe", source: "Werkbank: Melonenscheibe, umringt von 8 Goldklumpen." },
  ghast_tear: { name: "Ghast-Träne", source: "Drop von Ghasts im Nether." },
  sugar: { name: "Zucker", source: "Aus Zuckerrohr (oder einer Honigflasche)." },
  rabbit_foot: { name: "Hasenpfote", source: "Seltener Drop von Kaninchen." },
  magma_cream: { name: "Magmacreme", source: "Drop von Magmawürfeln, oder Schleimball + Lohenstaub." },
  pufferfish: { name: "Kugelfisch", source: "Angeln oder in warmen Ozeanen erlegen." },
  golden_carrot: { name: "Goldene Karotte", source: "Werkbank: Karotte, umringt von 8 Goldklumpen." },
  spider_eye: { name: "Spinnenauge", source: "Drop von Spinnen, Höhlenspinnen und Hexen." },
  phantom_membrane: { name: "Phantomhaut", source: "Drop von Phantomen; die kommen, wenn du drei Nächte nicht schläfst." },
  turtle_helmet: {
    name: "Schildkrötenpanzer",
    source: "Aus 5 Schildkröten-Hornschilden, die Babyschildkröten beim Großwerden fallen lassen.",
  },
  fermented_spider_eye: { name: "Fermentiertes Spinnenauge", source: "Spinnenauge + Brauner Pilz + Zucker." },
  breeze_rod: { name: "Böenrute", source: "Drop von Böen in Prüfungskammern." },
  cobweb: { name: "Spinnennetz", tex: "block/cobweb", source: "In Bergwerken und Prüfungskammern, mit der Schere abbauen." },
  slime_block: { name: "Schleimblock", tex: "block/slime_block", source: "Werkbank: 9 Schleimbälle (Drop von Schleimen)." },
  stone: { name: "Stein", tex: "block/stone", source: "Bruchstein im Ofen schmelzen." },
  redstone: { name: "Redstone-Staub", source: "Redstone-Erz tief unter der Erde, auch von Hexen." },
  glowstone_dust: { name: "Leuchtsteinstaub", source: "Leuchtstein im Nether abbauen, auch von Hexen." },
  gunpowder: { name: "Schwarzpulver", source: "Drop von Creepern, Ghasts und Hexen." },
  dragon_breath: { name: "Drachenatem", source: "Den Atem des Enderdrachen mit einer Glasflasche auffangen." },
  arrow: { name: "Pfeil", source: "Werkbank: Feuerstein, Stock und Feder; auch von Skeletten." },
};

// Everything needed to brew every potion, in the order you would collect it.
export const SHOPPING_LIST = [
  { id: "basis", title: "Grundausstattung", items: ["brewing_stand", "blaze_powder", "water_bottle", "nether_wart"] },
  {
    id: "wirkstoffe",
    title: "Wirkstoffe",
    items: [
      "glistering_melon_slice", "ghast_tear", "sugar", "rabbit_foot", "magma_cream", "pufferfish",
      "golden_carrot", "spider_eye", "phantom_membrane", "turtle_helmet", "fermented_spider_eye",
      "breeze_rod", "cobweb", "slime_block", "stone",
    ],
  },
  { id: "extras", title: "Verstärker und Formen", items: ["redstone", "glowstone_dust", "gunpowder", "dragon_breath", "arrow"] },
];

export const POTION_GROUPS = [
  { id: "trinken", title: "Zum Trinken" },
  { id: "werfen", title: "Zum Werfen" },
  { id: "neu", title: "Neu seit 1.21" },
];

// one effect line: name as the game shows it, duration in ticks (null = instant)
const fx = (name, ticks, level = 1, bad = false) => ({ name, ticks, level, bad });
const bad = (name, ticks, level = 1) => fx(name, ticks, level, true);

const AWKWARD = ["water", "nether_wart", "awkward"];

// `of` completes the game's names: "Trank der Stärke", "Wurftrank der Stärke", …
// `path` is [bottle, ingredient, result] per brewing step; Redstone (long),
// Glowstone (strong), gunpowder and dragon's breath follow from `effects`.
export const POTIONS = [
  {
    id: "healing", label: "Heilung", of: "der Heilung", group: "trinken", color: 0xf82423,
    effects: { base: [fx("Direktheilung", null)], strong: [fx("Direktheilung", null, 2)] },
    path: [AWKWARD, ["awkward", "glistering_melon_slice", "healing"]],
    info: "Heilt sofort 2 Herzen, Stufe II 4 Herzen. Untoten schadet er.",
  },
  {
    id: "regeneration", label: "Regene\u00adration", of: "der Regeneration", group: "trinken", color: 0xcd5cab,
    effects: { base: [fx("Regeneration", 900)], long: [fx("Regeneration", 1800)], strong: [fx("Regeneration", 450, 2)] },
    path: [AWKWARD, ["awkward", "ghast_tear", "regeneration"]],
    info: "Füllt nach und nach deine Herzen wieder auf.",
  },
  {
    id: "strength", label: "Stärke", of: "der Stärke", group: "trinken", color: 0xffc700,
    effects: { base: [fx("Stärke", 3600)], long: [fx("Stärke", 9600)], strong: [fx("Stärke", 1800, 2)] },
    path: [AWKWARD, ["awkward", "blaze_powder", "strength"]],
    info: "+3 Nahkampfschaden pro Stufe.",
    tip: "Lohenstaub ist hier Zutat und Brennstoff zugleich.",
  },
  {
    id: "swiftness", label: "Schnellig\u00adkeit", of: "der Schnelligkeit", group: "trinken", color: 0x33ebff,
    effects: { base: [fx("Schnelligkeit", 3600)], long: [fx("Schnelligkeit", 9600)], strong: [fx("Schnelligkeit", 1800, 2)] },
    path: [AWKWARD, ["awkward", "sugar", "swiftness"]],
    info: "+20 % Lauftempo pro Stufe.",
  },
  {
    id: "leaping", label: "Sprungkraft", of: "der Sprungkraft", group: "trinken", color: 0xfdff84,
    effects: { base: [fx("Sprungkraft", 3600)], long: [fx("Sprungkraft", 9600)], strong: [fx("Sprungkraft", 1800, 2)] },
    path: [AWKWARD, ["awkward", "rabbit_foot", "leaping"]],
    info: "Höher springen, weniger Fallschaden.",
  },
  {
    id: "fire_resistance", label: "Feuer\u00adresistenz", of: "der Feuerresistenz", group: "trinken", color: 0xff9900,
    effects: { base: [fx("Feuerresistenz", 3600)], long: [fx("Feuerresistenz", 9600)] },
    path: [AWKWARD, ["awkward", "magma_cream", "fire_resistance"]],
    info: "Feuer und Lava können dir nichts anhaben.",
  },
  {
    id: "water_breathing", label: "Unterwasser\u00adatmung", of: "der Unterwasseratmung", group: "trinken", color: 0x98dac0,
    effects: { base: [fx("Unterwasseratmung", 3600)], long: [fx("Unterwasseratmung", 9600)] },
    path: [AWKWARD, ["awkward", "pufferfish", "water_breathing"]],
    info: "Unter Wasser geht dir die Luft nicht aus.",
  },
  {
    id: "night_vision", label: "Nachtsicht", of: "der Nachtsicht", group: "trinken", color: 0xc2ff66,
    effects: { base: [fx("Nachtsicht", 3600)], long: [fx("Nachtsicht", 9600)] },
    path: [AWKWARD, ["awkward", "golden_carrot", "night_vision"]],
    info: "Alles taghell, auch unter Wasser.",
  },
  {
    id: "invisibility", label: "Unsichtbar\u00adkeit", of: "der Unsichtbarkeit", group: "trinken", color: 0xf6f6f6,
    effects: { base: [fx("Unsichtbarkeit", 3600)], long: [fx("Unsichtbarkeit", 9600)] },
    path: [AWKWARD, ["awkward", "golden_carrot", "night_vision"], ["night_vision", "fermented_spider_eye", "invisibility"]],
    info: "Unsichtbar, nur Rüstung und Items in der Hand sieht man noch.",
    tip: "Aus verlängerter Nachtsicht wird direkt verlängerte Unsichtbarkeit.",
  },
  {
    id: "slow_falling", label: "Sanfter Fall", of: "des sanften Falls", group: "trinken", color: 0xf3cfb9,
    effects: { base: [fx("Sanfter Fall", 1800)], long: [fx("Sanfter Fall", 4800)] },
    path: [AWKWARD, ["awkward", "phantom_membrane", "slow_falling"]],
    info: "Langsam sinken, kein Fallschaden.",
  },
  {
    id: "turtle_master", label: "Schildkröten\u00admeister", of: "des Schildkrötenmeisters", group: "trinken", color: 0x8d82e6,
    effects: {
      base: [bad("Langsamkeit", 400, 4), fx("Resistenz", 400, 3)],
      long: [bad("Langsamkeit", 800, 4), fx("Resistenz", 800, 3)],
      strong: [bad("Langsamkeit", 400, 6), fx("Resistenz", 400, 4)],
    },
    path: [AWKWARD, ["awkward", "turtle_helmet", "turtle_master"]],
    info: "Kaum noch Schaden, dafür schneckenlangsam.",
  },
  {
    id: "harming", label: "Schaden", of: "des Schadens", group: "werfen", color: 0xa9656a,
    effects: { base: [bad("Direktschaden", null)], strong: [bad("Direktschaden", null, 2)] },
    path: [AWKWARD, ["awkward", "glistering_melon_slice", "healing"], ["healing", "fermented_spider_eye", "harming"]],
    info: "Trifft sofort mit 3 Herzen, Stufe II mit 6. Untote heilt er.",
    tip: "Geht auch aus Vergiftung. Heilung II und Vergiftung II werden direkt zu Schaden II.",
  },
  {
    id: "poison", label: "Vergiftung", of: "der Vergiftung", group: "werfen", color: 0x87a363,
    effects: { base: [bad("Vergiftung", 900)], long: [bad("Vergiftung", 1800)], strong: [bad("Vergiftung", 432, 2)] },
    path: [AWKWARD, ["awkward", "spider_eye", "poison"]],
    info: "Zieht Herzen ab, tötet aber nicht: ein halbes Herz bleibt.",
  },
  {
    id: "weakness", label: "Schwäche", of: "der Schwäche", group: "werfen", color: 0x484d48,
    effects: { base: [bad("Schwäche", 1800)], long: [bad("Schwäche", 4800)] },
    path: [["water", "fermented_spider_eye", "weakness"]],
    info: "−4 Nahkampfschaden. Als Wurftrank, dann ein Goldener Apfel: so heilst du Zombiedorfbewohner.",
    tip: "Der einzige Trank ganz ohne Netherwarze.",
  },
  {
    id: "slowness", label: "Langsamkeit", of: "der Langsamkeit", group: "werfen", color: 0x8bafe0,
    effects: { base: [bad("Langsamkeit", 1800)], long: [bad("Langsamkeit", 4800)], strong: [bad("Langsamkeit", 400, 4)] },
    path: [AWKWARD, ["awkward", "sugar", "swiftness"], ["swiftness", "fermented_spider_eye", "slowness"]],
    info: "−15 % Lauftempo pro Stufe.",
    tip: "Geht auch aus Sprungkraft. Für Stufe IV erst Langsamkeit brauen, dann Leuchtsteinstaub: aus Schnelligkeit II wird nichts.",
  },
  {
    id: "wind_charged", label: "Windladung", of: "der Windladung", group: "neu", color: 0xbdc9ff,
    effects: { base: [bad("Windgeladen", 3600)] },
    path: [AWKWARD, ["awkward", "breeze_rod", "wind_charged"]],
    info: "Wer damit stirbt, platzt in einem Windstoß.",
  },
  {
    id: "weaving", label: "Weben", of: "des Webens", group: "neu", color: 0x78695a,
    effects: { base: [bad("Weben", 3600)] },
    path: [AWKWARD, ["awkward", "cobweb", "weaving"]],
    info: "Beim Tod spannen sich Spinnennetze. Durch Netze kommst du schneller.",
  },
  {
    id: "oozing", label: "Schleimen", of: "des Schleimens", group: "neu", color: 0x99ffa3,
    effects: { base: [bad("Schleimen", 3600)] },
    path: [AWKWARD, ["awkward", "slime_block", "oozing"]],
    info: "Beim Tod springen Schleime heraus.",
  },
  {
    id: "infested", label: "Befall", of: "des Befalls", group: "neu", color: 0x8c9b8c,
    effects: { base: [bad("Befallen", 3600)] },
    path: [AWKWARD, ["awkward", "stone", "infested"]],
    info: "Bei Treffern kriechen manchmal Silberfischchen heraus.",
  },
];
