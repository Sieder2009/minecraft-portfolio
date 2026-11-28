// ============================================================================
// VERZAUBERUNGEN — alle Verzauberungen aus Minecraft (Java Edition 1.21.11, gleich
// in 26.2) und die beste Kombination für jedes Item.
//
// Was auf welches Item passt, die höchste Stufe, was sich gegenseitig ausschließt
// und was es nur als Schatz gibt, stammt aus den Spieldateien selbst
// (data/minecraft/enchantment/*.json und die Verzauberungs-Tags), die Namen aus
// der deutschen Sprachdatei. Die Texte und Empfehlungen sind selbst geschrieben.
// ============================================================================

const ICONS = "assets/mc/items/";

// Wo es Schatz-Verzauberungen gibt (nie am Zaubertisch).
const FROM_LOOT = "Nicht am Zaubertisch – nur durch Handel mit Bibliothekaren, aus Truhen oder beim Angeln.";

export const ENCHANTMENTS = {
  // --- Rüstung
  protection: {
    name: "Schutz",
    max: 4,
    text: "Weniger Schaden durch fast alles: 4 % pro Stufe und Teil, zusammen höchstens 80 %.",
  },
  fire_protection: {
    name: "Feuerschutz",
    max: 4,
    text: "Deutlich weniger Feuer- und Lavaschaden, und du brennst kürzer.",
  },
  blast_protection: {
    name: "Explosionsschutz",
    max: 4,
    text: "Deutlich weniger Schaden und Rückstoß durch Explosionen.",
  },
  projectile_protection: {
    name: "Schussschutz",
    max: 4,
    text: "Deutlich weniger Schaden durch Pfeile, Dreizacke und andere Geschosse.",
  },
  thorns: {
    name: "Dornen",
    max: 3,
    text: "Angreifer verletzen sich selbst (15 % Chance pro Stufe), dafür nutzt sich das Teil schneller ab.",
  },
  respiration: {
    name: "Atmung",
    max: 3,
    text: "Länger unter Wasser bleiben: 15 Sekunden mehr Luft pro Stufe.",
  },
  aqua_affinity: {
    name: "Wasseraffinität",
    max: 1,
    text: "Unter Wasser genauso schnell abbauen wie an Land.",
  },
  swift_sneak: {
    name: "Huschen",
    max: 3,
    text: "Schneller schleichen: auf Stufe III mit 75 % des normalen Tempos.",
    treasure: "Nur aus Truhen in Antiken Stätten.",
  },
  feather_falling: {
    name: "Federfall",
    max: 4,
    text: "Weniger Fallschaden, auch beim Teleportieren mit Enderperlen.",
  },
  depth_strider: {
    name: "Wasserläufer",
    max: 3,
    text: "Unter Wasser fast so schnell laufen wie an Land.",
  },
  frost_walker: {
    name: "Eisläufer",
    max: 2,
    text: "Wasser unter deinen Füßen gefriert zu Eis, und Magmablöcke tun nicht mehr weh.",
    treasure: FROM_LOOT,
  },
  soul_speed: {
    name: "Seelenläufer",
    max: 3,
    text: "Viel schneller auf Seelensand und Seelenerde, kostet dort aber Haltbarkeit.",
    treasure: "Nur aus Bastionsruinen: aus Truhen oder im Tausch mit Piglins.",
  },

  // --- Nahkampf
  sharpness: {
    name: "Schärfe",
    max: 5,
    text: "Mehr Nahkampfschaden gegen alles: +3 auf Stufe V.",
  },
  smite: {
    name: "Bann",
    max: 5,
    text: "Viel mehr Schaden gegen Untote wie Zombies, Skelette und den Wither: +12,5 auf Stufe V.",
  },
  bane_of_arthropods: {
    name: "Nemesis der Gliederfüßer",
    max: 5,
    text: "Viel mehr Schaden gegen Spinnen, Silberfischchen, Endermiten und Bienen, und sie werden langsamer.",
  },
  knockback: {
    name: "Rückstoß",
    max: 2,
    text: "Stößt Gegner weiter zurück.",
  },
  fire_aspect: {
    name: "Verbrennung",
    max: 2,
    text: "Setzt Getroffene in Brand (4 Sekunden pro Stufe), und Tiere lassen gebratenes Fleisch fallen.",
  },
  looting: {
    name: "Plünderung",
    max: 3,
    text: "Mobs lassen mehr fallen und öfter auch seltene Beute.",
  },
  sweeping_edge: {
    name: "Schwungkraft",
    max: 3,
    text: "Der Schwungangriff trifft die Gegner daneben härter, auf Stufe III mit 75 % des Schadens.",
  },
  lunge: {
    name: "Ausfallschritt",
    max: 3,
    text: "Beim Stoß mit dem Speer machst du einen Satz nach vorne. Kostet Hunger und geht nicht im Wasser, beim Reiten oder beim Gleiten.",
  },
  density: {
    name: "Dichte",
    max: 5,
    text: "Mehr Schaden pro Block, den du vor dem Schlag mit dem Streitkolben gefallen bist.",
  },
  breach: {
    name: "Durchbruch",
    max: 4,
    text: "Der Streitkolben schlägt durch Rüstung: sie schützt 15 % weniger pro Stufe.",
  },
  wind_burst: {
    name: "Windstoß",
    max: 3,
    text: "Nach einem Sturzangriff schleudert dich ein Windstoß wieder hoch, für den nächsten Schlag.",
    treasure: "Nur aus unheilvollen Tresoren in Prüfungskammern.",
  },

  // --- Werkzeuge
  efficiency: {
    name: "Effizienz",
    max: 5,
    text: "Schneller abbauen.",
  },
  fortune: {
    name: "Glück",
    max: 3,
    text: "Mehr Drops aus Erzen, Pflanzen und Blättern. Diamanterz bringt auf Stufe III im Schnitt 2,2 Diamanten.",
  },
  silk_touch: {
    name: "Behutsamkeit",
    max: 1,
    text: "Blöcke lassen sich selbst fallen: Erze, Glas, Grasblöcke, Bücherregale.",
  },

  // --- Fernkampf
  power: {
    name: "Stärke",
    max: 5,
    text: "Mehr Pfeilschaden: auf Stufe V +150 %.",
  },
  punch: {
    name: "Schlag",
    max: 2,
    text: "Pfeile stoßen Gegner weiter zurück.",
  },
  flame: {
    name: "Flamme",
    max: 1,
    text: "Brennende Pfeile setzen Gegner in Brand und zünden TNT.",
  },
  infinity: {
    name: "Unendlichkeit",
    max: 1,
    text: "Ein einziger normaler Pfeil im Inventar reicht für unendlich viele Schüsse.",
  },
  quick_charge: {
    name: "Schnellladen",
    max: 3,
    text: "Die Armbrust lädt schneller: auf Stufe III in 0,5 statt 1,25 Sekunden.",
  },
  multishot: {
    name: "Mehrfachschuss",
    max: 1,
    text: "Drei Pfeile auf einmal, verbraucht wird nur einer.",
  },
  piercing: {
    name: "Durchschuss",
    max: 4,
    text: "Pfeile fliegen durch mehrere Gegner (einen mehr pro Stufe) und durch Schilde.",
  },

  // --- Dreizack
  loyalty: {
    name: "Treue",
    max: 3,
    text: "Der geworfene Dreizack fliegt zu dir zurück, je höher die Stufe, desto schneller.",
  },
  impaling: {
    name: "Harpune",
    max: 5,
    text: "Mehr Schaden gegen Meeresbewohner wie Wächter, Delfine und Tintenfische.",
  },
  riptide: {
    name: "Sog",
    max: 3,
    text: "Beim Werfen fliegst du selbst mit, aber nur im Wasser oder im Regen.",
  },
  channeling: {
    name: "Entladung",
    max: 1,
    text: "Bei Gewitter schlägt ein Blitz in das getroffene Ziel ein.",
  },

  // --- Angel
  luck_of_the_sea: {
    name: "Glück des Meeres",
    max: 3,
    text: "Beim Angeln mehr Schätze und weniger Müll.",
  },
  lure: {
    name: "Köder",
    max: 3,
    text: "Fische beißen schneller an.",
  },

  // --- für alles
  unbreaking: {
    name: "Haltbarkeit",
    max: 3,
    text: "Nutzt sich langsamer ab: Werkzeuge und Waffen halten auf Stufe III etwa viermal so lange.",
  },
  mending: {
    name: "Reparatur",
    max: 1,
    text: "Erfahrung, die du aufsammelst, repariert das Item, statt dir Level zu geben.",
    treasure: FROM_LOOT,
  },
  binding_curse: {
    name: "Fluch der Bindung",
    max: 1,
    text: "Einmal angezogen, lässt es sich nicht mehr ablegen, erst wenn es kaputtgeht oder du stirbst.",
    treasure: "Ein Fluch: kommt nur aus Truhen, vom Handeln oder Angeln.",
    curse: true,
  },
  vanishing_curse: {
    name: "Fluch des Verschwindens",
    max: 1,
    text: "Verschwindet, wenn du stirbst, statt liegen zu bleiben.",
    treasure: "Ein Fluch: kommt nur aus Truhen, vom Handeln oder Angeln.",
    curse: true,
  },
};

// Was sich gegenseitig ausschließt (die exclusive_set-Tags des Spiels). Sog schließt
// Treue und Entladung aus, die beiden vertragen sich aber miteinander.
const EXCLUSIVE = [
  ["protection", "fire_protection", "blast_protection", "projectile_protection"],
  ["sharpness", "smite", "bane_of_arthropods", "impaling", "density", "breach"],
  ["depth_strider", "frost_walker"],
  ["fortune", "silk_touch"],
  ["infinity", "mending"],
  ["multishot", "piercing"],
  ["riptide", "loyalty"],
  ["riptide", "channeling"],
];

export function conflictsWith(a, b) {
  return a !== b && EXCLUSIVE.some((set) => set.includes(a) && set.includes(b));
}

// Reihenfolge wie im Tooltip im Spiel (Tag tooltip_order).
export const TOOLTIP_ORDER = [
  "binding_curse", "vanishing_curse", "riptide", "channeling", "wind_burst", "frost_walker", "lunge",
  "sharpness", "smite", "bane_of_arthropods", "impaling", "power", "density", "breach", "piercing",
  "sweeping_edge", "multishot", "fire_aspect", "flame", "knockback", "punch", "protection",
  "blast_protection", "fire_protection", "projectile_protection", "feather_falling", "fortune", "looting",
  "silk_touch", "luck_of_the_sea", "efficiency", "quick_charge", "lure", "respiration", "aqua_affinity",
  "soul_speed", "swift_sneak", "depth_strider", "thorns", "loyalty", "unbreaking", "infinity", "mending",
];

const PROTECTIONS = ["protection", "fire_protection", "blast_protection", "projectile_protection"];
const DAMAGE = ["sharpness", "smite", "bane_of_arthropods"];
const DURABLE = ["unbreaking", "mending", "vanishing_curse"];
const ARMOR = [...PROTECTIONS, "thorns", ...DURABLE, "binding_curse"];
const TOOL = ["efficiency", "fortune", "silk_touch", ...DURABLE];

// Die Items. `gameName`: der Name im Spiel, für den Tooltip. `enchantments`: alles,
// was darauf passt. `best`: die beste Kombination, ein Eintrag pro Platz; ein Array ist eine Wahl ("das eine oder das andere", die
// erste Möglichkeit ist die Empfehlung), und eine Möglichkeit kann auch aus mehreren
// Verzauberungen bestehen. `optional`: passt dazu, ist aber Geschmackssache.
export const ENCHANT_ITEMS = [
  {
    id: "helmet",
    name: "Helm",
    gameName: "Netherithelm",
    icon: ICONS + "netherite_helmet.png",
    enchantments: [...ARMOR, "respiration", "aqua_affinity"],
    best: [PROTECTIONS, "respiration", "aqua_affinity", "unbreaking", "mending"],
    optional: ["thorns"],
    tip: "Schutz ist auf jedem Rüstungsteil die beste Wahl. Feuer- oder Explosionsschutz nur, wenn du gezielt etwas vorhast, z. B. Lava im Nether oder Creeper.",
  },
  {
    id: "chestplate",
    name: "Harnisch",
    gameName: "Netheritharnisch",
    icon: ICONS + "netherite_chestplate.png",
    enchantments: ARMOR,
    best: [PROTECTIONS, "unbreaking", "mending"],
    optional: ["thorns"],
    tip: "Dornen ist Geschmackssache: Angreifer verletzen sich, aber der Harnisch nutzt sich schneller ab.",
  },
  {
    id: "leggings",
    name: "Hose",
    gameName: "Netheritbeinschutz",
    icon: ICONS + "netherite_leggings.png",
    enchantments: [...ARMOR, "swift_sneak"],
    best: [PROTECTIONS, "swift_sneak", "unbreaking", "mending"],
    optional: ["thorns"],
    tip: "Huschen gibt es nur in Truhen der Antiken Stätten. Damit schleichst du fast so schnell, wie du gehst.",
  },
  {
    id: "boots",
    name: "Stiefel",
    gameName: "Netheritstiefel",
    icon: ICONS + "netherite_boots.png",
    enchantments: [...ARMOR, "feather_falling", "depth_strider", "frost_walker", "soul_speed"],
    best: [PROTECTIONS, "feather_falling", ["depth_strider", "frost_walker"], "soul_speed", "unbreaking", "mending"],
    optional: ["thorns"],
    tip: "Wasserläufer und Eisläufer schließen sich aus: Wasserläufer zum Tauchen im Ozean, Eisläufer, um übers Wasser zu laufen.",
  },
  {
    id: "elytra",
    name: "Elytren",
    gameName: "Elytren",
    icon: ICONS + "elytra.png",
    enchantments: ["unbreaking", "mending", "vanishing_curse", "binding_curse"],
    best: ["unbreaking", "mending"],
    tip: "Elytren lassen sich nur haltbarer machen. Mit Reparatur halten sie ewig, solange du Erfahrung sammelst.",
  },
  {
    id: "sword",
    name: "Schwert",
    gameName: "Netheritschwert",
    icon: ICONS + "netherite_sword.png",
    enchantments: [...DAMAGE, "knockback", "fire_aspect", "looting", "sweeping_edge", ...DURABLE],
    best: [DAMAGE, "looting", "sweeping_edge", "fire_aspect", "unbreaking", "mending"],
    optional: ["knockback"],
    tip: "Bann statt Schärfe lohnt sich an Zombie- und Skelettfarmen. Rückstoß ist optional, er schubst Gegner aus deiner Reichweite.",
  },
  {
    id: "spear",
    name: "Speer",
    gameName: "Netheritspeer",
    icon: ICONS + "netherite_spear.png",
    enchantments: [...DAMAGE, "knockback", "fire_aspect", "looting", "lunge", ...DURABLE],
    best: [DAMAGE, "looting", "fire_aspect", "lunge", "unbreaking", "mending"],
    optional: ["knockback"],
    tip: "Ausfallschritt gibt es nur für den Speer. Jeder Satz kostet Hunger, unter 3,5 Hungerkeulen klappt er nicht mehr.",
  },
  {
    id: "axe",
    name: "Axt",
    gameName: "Netheritaxt",
    icon: ICONS + "netherite_axe.png",
    enchantments: [...DAMAGE, ...TOOL],
    best: ["efficiency", DAMAGE, ["silk_touch", "fortune"], "unbreaking", "mending"],
    tip: "Behutsamkeit holt Bücherregale, Pilzblöcke und Lagerfeuer im Ganzen. Glück lohnt sich an der Axt eigentlich nur für Melonen.",
  },
  {
    id: "pickaxe",
    name: "Spitzhacke",
    gameName: "Netheritspitzhacke",
    icon: ICONS + "netherite_pickaxe.png",
    enchantments: TOOL,
    best: ["efficiency", ["fortune", "silk_touch"], "unbreaking", "mending"],
    tip: "Am besten zwei Spitzhacken: eine mit Glück für Erze, eine mit Behutsamkeit für Glas, Eis und Erzblöcke.",
  },
  {
    id: "shovel",
    name: "Schaufel",
    gameName: "Netheritschaufel",
    icon: ICONS + "netherite_shovel.png",
    enchantments: TOOL,
    best: ["efficiency", ["silk_touch", "fortune"], "unbreaking", "mending"],
    tip: "Behutsamkeit holt Grasblöcke, Myzel und Schnee. Mit Glück wird aus Kies öfter Feuerstein.",
  },
  {
    id: "hoe",
    name: "Hacke",
    gameName: "Netherithacke",
    icon: ICONS + "netherite_hoe.png",
    enchantments: TOOL,
    best: ["efficiency", ["fortune", "silk_touch"], "unbreaking", "mending"],
    tip: "Mit Glück bringen Ernten und Blätter mehr (Setzlinge, Äpfel). Behutsamkeit holt Sculk und Laub im Ganzen.",
  },
  {
    id: "mace",
    name: "Streitkolben",
    gameName: "Streitkolben",
    icon: ICONS + "mace.png",
    enchantments: ["density", "breach", "smite", "bane_of_arthropods", "wind_burst", "fire_aspect", ...DURABLE],
    best: [["density", "breach"], "wind_burst", "fire_aspect", "unbreaking", "mending"],
    tip: "Dichte für den größten Sturzschaden, Durchbruch gegen Gegner mit starker Rüstung. Windstoß gibt es nur in unheilvollen Tresoren.",
  },
  {
    id: "trident",
    name: "Dreizack",
    gameName: "Dreizack",
    icon: ICONS + "trident.png",
    enchantments: ["loyalty", "channeling", "riptide", "impaling", ...DURABLE],
    best: [[["loyalty", "channeling"], "riptide"], "impaling", "unbreaking", "mending"],
    tip: "Treue und Entladung zum Kämpfen, Sog zum Fliegen bei Regen. Beides zusammen geht nicht.",
  },
  {
    id: "bow",
    name: "Bogen",
    gameName: "Bogen",
    icon: ICONS + "bow.png",
    enchantments: ["power", "punch", "flame", "infinity", ...DURABLE],
    best: ["power", ["infinity", "mending"], "flame", "unbreaking"],
    optional: ["punch"],
    tip: "Unendlichkeit und Reparatur schließen sich aus: Unendlichkeit spart Pfeile, Reparatur hält den Bogen für immer.",
  },
  {
    id: "crossbow",
    name: "Armbrust",
    gameName: "Armbrust",
    icon: ICONS + "crossbow_standby.png",
    enchantments: ["quick_charge", "multishot", "piercing", ...DURABLE],
    best: ["quick_charge", ["multishot", "piercing"], "unbreaking", "mending"],
    tip: "Mehrfachschuss streut gegen Gruppen, Durchschuss geht durch Gegner und Schilde. Beides zusammen geht nicht.",
  },
  {
    id: "fishing_rod",
    name: "Angel",
    gameName: "Angel",
    icon: ICONS + "fishing_rod.png",
    enchantments: ["luck_of_the_sea", "lure", ...DURABLE],
    best: ["luck_of_the_sea", "lure", "unbreaking", "mending"],
    tip: "Mit Glück des Meeres III angelst du auch verzauberte Bücher, sogar mit Reparatur.",
  },
];

// A place in `best` as a list of its possibilities, each a list of enchantment ids.
export function bestOptions(slot) {
  return (Array.isArray(slot) ? slot : [slot]).map((option) => (Array.isArray(option) ? option : [option]));
}

// The recommended pick for an item: { id: level }, every enchantment at its top level.
export function bestSelection(item) {
  return Object.fromEntries(item.best.flatMap((slot) => bestOptions(slot)[0]).map((id) => [id, ENCHANTMENTS[id].max]));
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];
export const levelName = (level) => ROMAN[level] ?? String(level);

// "Schärfe V", or just the name where the game shows no level (max level 1).
export function enchantmentLabel(id, level) {
  const e = ENCHANTMENTS[id];
  return e.max > 1 ? `${e.name} ${levelName(level)}` : e.name;
}
