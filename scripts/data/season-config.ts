/**
 * Hand-maintained season facts that are not in machine-readable game data.
 * Every value cites its source in docs/data-sources.md. Update this file each season.
 */
import type { ArmorType, AscensionDef, ItemSource, PrimaryStat, Slot, Track } from '../../src/core/types';

export const SEASON_ID = 'midnight-s2';
/** Midnight Season 2 launch (patch 12.1), week of 11 August 2026 (Icy Veins catalyst guide). */
export const SEASON_START = '2026-08-11';
export const SEASON_NAME = 'Midnight Season 2';
/** SimulationCraft branch whose generated data matches the live client. */
export const SIMC_BRANCH = 'midnight';

/** Upgrade tracks, ranks 1/6..6/6 (warcraft.wiki.gg/wiki/Midnight_Season_2, method.gg upgrade-track guide). */
export const TRACKS: Track[] = [
  { id: 'adventurer', name: 'Adventurer', ilvls: [266, 269, 272, 276, 279, 282] },
  { id: 'veteran', name: 'Veteran', ilvls: [279, 282, 285, 289, 292, 295] },
  { id: 'champion', name: 'Champion', ilvls: [292, 295, 298, 302, 305, 308] },
  { id: 'hero', name: 'Hero', ilvls: [305, 308, 311, 315, 318, 321] },
  { id: 'myth', name: 'Myth', ilvls: [318, 321, 324, 328, 331, 334] },
];

/** Item levels the scaling tables must cover (lowest crafted 259 .. Myth "9/6" drops 344). */
export const ILVL_RANGE = { min: 250, max: 350 };

/**
 * Season loot sources, keyed by Raidbots instance id (instances.json).
 * maxIlvl = highest item level an item from this source can reach by upgrading its normal drop.
 * vaultIlvl = the same through the Great Vault.
 */
export interface SourceRule {
  instanceId: number; kind: ItemSource['kind']; name?: string; maxIlvl: number; vaultIlvl?: number;
  /** Encounters whose drops exceed the track (Mythic "Myth 9/6" 344 drops). */
  encounterMaxIlvl?: Record<number, number>;
  /** Encounters to skip (e.g. trash drops with random stats). */
  skipEncounters?: number[];
  /** For Raidbots meta-instances (-1 = Mythic+), the encounter id is the dungeon's instance id. */
  encounterIsInstance?: boolean;
  /** Not a planning source: items that drop only here are kept with sources: [] (readable from an export). */
  exportOnly?: boolean;
}
export const SOURCES: SourceRule[] = [
  // Raid: Mythic drops on the Myth track (max 334); the last two bosses drop 344 ("Myth 9/6").
  { instanceId: 1320, kind: 'raid', maxIlvl: 334, vaultIlvl: 334, encounterMaxIlvl: { 2883: 344, 2895: 344 }, skipEncounters: [-97] },
  // Lair raids of Season 2 (Raidbots "Season 2 Raids").
  { instanceId: 1317, kind: 'raid', maxIlvl: 334, vaultIlvl: 334 },
  { instanceId: 1324, kind: 'raid', maxIlvl: 334, vaultIlvl: 334 },
  // Mythic+ rotation: end-of-dungeon loot is Hero track (max 321); the Great Vault gives Myth 1/6 (max 334).
  { instanceId: -1, kind: 'dungeon', maxIlvl: 321, vaultIlvl: 334, encounterIsInstance: true },
  // Heroic-only dungeons: last season's Mythic+ dungeons, at most 282 now. Not a planning source; their items are kept
  // only so an export that wears them can be read.
  { instanceId: -32, kind: 'dungeon', maxIlvl: 282, encounterIsInstance: true, exportOnly: true },
  // Season 1 (previous season): not a planning source, but players still wear it early in a season. Every drop is kept
  // with sources: [] so an export or Raider.IO import that wears it reads right ("now" stats, bag mode). Each new
  // season: replace this block with the season that just ended (docs/data-sources.md, "Export-only items").
  ...[-91, 1307, 1308, 1314, 1305, 1312].map((instanceId): SourceRule => ({ instanceId, kind: 'raid', maxIlvl: 0, exportOnly: true })),
  { instanceId: -87, kind: 'other', name: 'Catalyst Season 1', maxIlvl: 0, exportOnly: true },
  { instanceId: -92, kind: 'delve', name: 'Delves Season 1', maxIlvl: 0, exportOnly: true },
  { instanceId: -93, kind: 'other', name: 'Prey Season 1', maxIlvl: 0, exportOnly: true },
  ...[-84, -85, -86].map((instanceId): SourceRule => ({ instanceId, kind: 'pvp', maxIlvl: 0, exportOnly: true })),
  // Delves: bountiful tier 8 = Champion 2/6 (max 308); vault tier 8 = Hero 1/6 (max 321).
  { instanceId: -98, kind: 'delve', name: 'Delves', maxIlvl: 308, vaultIlvl: 321 },
  // Prey (Nightmare) = Champion 1/6 (max 308).
  { instanceId: -99, kind: 'other', name: 'Prey', maxIlvl: 308 },
  // Crafted epic gear: highest quality with Myth crests = 331.
  { instanceId: -88, kind: 'crafted', name: 'Crafting', maxIlvl: 331 },
];
/** Raidbots instance id of this season's catalyst. */
export const CATALYST_INSTANCE = -100;

/** Catalyst: tier slots. Off-pieces are left empty: since 12.1 the catalyst keeps the source item's stats. */
export const CATALYST_TIER_SLOTS: Slot[] = ['head', 'shoulder', 'chest', 'hands', 'legs'];
export const CATALYST_OFFPIECE_SLOTS: Slot[] = [];
/** Miasmic Jewelbinder (spell 1309820): "Can be used on Helms, Bracers, or Belts." */
/**
 * Currency id of the catalyst charge currency (Midnight S2: Venomblight Manaflux, 3465).
 * Source: simulationcraft/simc-addon issue #68 and warcraft.wiki.gg/wiki/Venomblight_Manaflux.
 * The previous season (Dawnlight Manaflux) was 3378. Update each season.
 */
export const CATALYST_CURRENCY_ID = 3465;

export const SOCKET_ADDABLE_SLOTS: Slot[] = ['head', 'wrist', 'waist'];
/**
 * Ascendant Venomstones (since 2026-10-20): 10 stones raise a fully upgraded weapon, off-hand, trinket or neck once.
 * Hero 321 → 328 and Myth 334 → 341 (Raidbots bonuses 12848, 12856), Myth-crest crafts 331 → 337.
 * "Myth 9/6" drops (344) cannot be raised.
 */
export const ASCENSION: AscensionDef = {
  slots: ['main_hand', 'two_hand', 'off_hand', 'trinket', 'neck'],
  ilvls: { 321: 328, 331: 337, 334: 341 },
};
/** ItemLimitCategory shared by all embellished items (Embellished, max 2). */
export const EMBELLISH_LIMIT_CATEGORY = 512;

/** Gem and enchant selection: Midnight secondary-stat gems and ring enchants (method.gg consumables list). */
export const GEM_NAME = /^(Flawless )?(Quick|Deadly|Masterful|Versatile) (Peridot|Amethyst|Garnet|Lapis)$/;
export const RING_ENCHANT_TOKENS = [
  'enchant_ring__amani_mastery', 'enchant_ring__zuljins_mastery', 'enchant_ring__natures_fury', 'enchant_ring__natures_wrath',
  'enchant_ring__silvermoons_alacrity', 'enchant_ring__thalassian_haste', 'enchant_ring__silvermoons_tenacity', 'enchant_ring__thalassian_versatility',
];
/**
 * This expansion's crafting-quality icon in SpellItemEnchantment names (Midnight: two ranks, "Quality-12-Tier1/2";
 * The War Within used "Quality-Tier1..3"). Marks current-expansion permanent enchants. Update each expansion.
 */
export const CURRENT_QUALITY_ICON = 'Professions-ChatIcon-Quality-12-Tier';
/** Secondary-stat flasks (item names). */
export const FLASK_NAMES = ['Flask of the Shattered Sun', 'Flask of the Blood Knights', 'Flask of the Magisters', 'Flask of Thalassian Resistance'];
/** Raid buffs with secondary stats (spell ids): Mark of the Wild (vers %), Skyfury (mastery). */
export const RAID_BUFF_SPELLS = [1126, 462854];
/**
 * Raid buffs whose stat aura spellStats does not read: Prescience (Augmentation Evoker), the buff on the ally
 * (spell 410089), effect #1 "increasing your critical strike chance by $w1%" (aura 540, base value = crit %).
 * Off by default in the site: few groups have an Augmentation Evoker.
 */
export const RAID_BUFF_PCT_EFFECTS = [{ spellId: 410089, effectIndex: 0, stat: 'crit' as const }];
/** Weapon oils with a flat secondary-stat enchantment (SpellItemEnchantment names, current expansion). */
export const WEAPON_OIL_NAMES = ['Thalassian Phoenix Oil'];

/** Class id → name and armour type (game rules). */
export const CLASSES: Record<number, { name: string; armor: ArmorType }> = {
  1: { name: 'Warrior', armor: 'plate' }, 2: { name: 'Paladin', armor: 'plate' }, 3: { name: 'Hunter', armor: 'mail' },
  4: { name: 'Rogue', armor: 'leather' }, 5: { name: 'Priest', armor: 'cloth' }, 6: { name: 'Death Knight', armor: 'plate' },
  7: { name: 'Shaman', armor: 'mail' }, 8: { name: 'Mage', armor: 'cloth' }, 9: { name: 'Warlock', armor: 'cloth' },
  10: { name: 'Monk', armor: 'leather' }, 11: { name: 'Druid', armor: 'leather' }, 12: { name: 'Demon Hunter', armor: 'leather' },
  13: { name: 'Evoker', armor: 'mail' },
};

// Weapon type tokens used in ItemDef.weaponType.
const AX1 = 'axe_1h', AX2 = 'axe_2h', MC1 = 'mace_1h', MC2 = 'mace_2h', SW1 = 'sword_1h', SW2 = 'sword_2h';
const DAG = 'dagger', FIST = 'fist', POLE = 'polearm', STAFF = 'staff', GLV = 'warglaive', WAND = 'wand';
const BOW = 'bow', GUN = 'gun', XBOW = 'crossbow', SHIELD = 'shield', HELD = 'held_in_off_hand';

export interface SpecRule {
  classId: number; name: string; primary: PrimaryStat;
  twoHand: boolean; dualWield: boolean; titansGrip: boolean; mainHandTypes: string[]; offHandTypes: string[];
}
/** Staff / 2H, or a one-hander plus a held-in-off-hand item. */
const caster1h = () => ({ twoHand: true, dualWield: false, titansGrip: false, offHandTypes: [HELD] });
/** Spec id → rules. Weapon lists are class proficiencies narrowed to what the spec can equip. */
export const SPECS: Record<number, SpecRule> = {
  71: { classId: 1, name: 'Arms', primary: 'str', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX2, MC2, SW2, POLE, STAFF], offHandTypes: [] },
  72: { classId: 1, name: 'Fury', primary: 'str', twoHand: false, dualWield: true, titansGrip: true, mainHandTypes: [AX1, MC1, SW1, FIST, DAG, AX2, MC2, SW2, POLE, STAFF], offHandTypes: [AX1, MC1, SW1, FIST, DAG, AX2, MC2, SW2, POLE, STAFF] },
  73: { classId: 1, name: 'Protection', primary: 'str', twoHand: false, dualWield: false, titansGrip: false, mainHandTypes: [AX1, MC1, SW1, FIST, DAG], offHandTypes: [SHIELD] },
  65: { classId: 2, name: 'Holy', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX1, MC1, SW1, AX2, MC2, SW2, POLE], offHandTypes: [SHIELD, HELD] },
  66: { classId: 2, name: 'Protection', primary: 'str', twoHand: false, dualWield: false, titansGrip: false, mainHandTypes: [AX1, MC1, SW1], offHandTypes: [SHIELD] },
  70: { classId: 2, name: 'Retribution', primary: 'str', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX2, MC2, SW2, POLE], offHandTypes: [] },
  253: { classId: 3, name: 'Beast Mastery', primary: 'agi', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [BOW, GUN, XBOW], offHandTypes: [] },
  254: { classId: 3, name: 'Marksmanship', primary: 'agi', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [BOW, GUN, XBOW], offHandTypes: [] },
  255: { classId: 3, name: 'Survival', primary: 'agi', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [POLE, STAFF, AX2, SW2], offHandTypes: [] },
  259: { classId: 4, name: 'Assassination', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [DAG, FIST, AX1, MC1, SW1], offHandTypes: [DAG, FIST, AX1, MC1, SW1] },
  260: { classId: 4, name: 'Outlaw', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [DAG, FIST, AX1, MC1, SW1], offHandTypes: [DAG, FIST, AX1, MC1, SW1] },
  261: { classId: 4, name: 'Subtlety', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [DAG, FIST, AX1, MC1, SW1], offHandTypes: [DAG, FIST, AX1, MC1, SW1] },
  256: { classId: 5, name: 'Discipline', primary: 'int', ...caster1h(), mainHandTypes: [DAG, MC1, WAND, STAFF] },
  257: { classId: 5, name: 'Holy', primary: 'int', ...caster1h(), mainHandTypes: [DAG, MC1, WAND, STAFF] },
  258: { classId: 5, name: 'Shadow', primary: 'int', ...caster1h(), mainHandTypes: [DAG, MC1, WAND, STAFF] },
  250: { classId: 6, name: 'Blood', primary: 'str', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX2, MC2, SW2, POLE], offHandTypes: [] },
  251: { classId: 6, name: 'Frost', primary: 'str', twoHand: true, dualWield: true, titansGrip: false, mainHandTypes: [AX1, MC1, SW1, AX2, MC2, SW2, POLE], offHandTypes: [AX1, MC1, SW1] },
  252: { classId: 6, name: 'Unholy', primary: 'str', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX2, MC2, SW2, POLE], offHandTypes: [] },
  262: { classId: 7, name: 'Elemental', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX1, MC1, DAG, FIST, STAFF, AX2, MC2], offHandTypes: [SHIELD, HELD] },
  263: { classId: 7, name: 'Enhancement', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [AX1, MC1, DAG, FIST], offHandTypes: [AX1, MC1, DAG, FIST] },
  264: { classId: 7, name: 'Restoration', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [AX1, MC1, DAG, FIST, STAFF, AX2, MC2], offHandTypes: [SHIELD, HELD] },
  62: { classId: 8, name: 'Arcane', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  63: { classId: 8, name: 'Fire', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  64: { classId: 8, name: 'Frost', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  265: { classId: 9, name: 'Affliction', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  266: { classId: 9, name: 'Demonology', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  267: { classId: 9, name: 'Destruction', primary: 'int', ...caster1h(), mainHandTypes: [DAG, SW1, WAND, STAFF] },
  268: { classId: 10, name: 'Brewmaster', primary: 'agi', twoHand: true, dualWield: true, titansGrip: false, mainHandTypes: [FIST, AX1, MC1, SW1, POLE, STAFF], offHandTypes: [FIST, AX1, MC1, SW1] },
  270: { classId: 10, name: 'Mistweaver', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [FIST, AX1, MC1, SW1, POLE, STAFF], offHandTypes: [HELD] },
  269: { classId: 10, name: 'Windwalker', primary: 'agi', twoHand: true, dualWield: true, titansGrip: false, mainHandTypes: [FIST, AX1, MC1, SW1, POLE, STAFF], offHandTypes: [FIST, AX1, MC1, SW1] },
  102: { classId: 11, name: 'Balance', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [DAG, FIST, MC1, MC2, POLE, STAFF], offHandTypes: [HELD] },
  103: { classId: 11, name: 'Feral', primary: 'agi', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [MC2, POLE, STAFF], offHandTypes: [] },
  104: { classId: 11, name: 'Guardian', primary: 'agi', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [MC2, POLE, STAFF], offHandTypes: [] },
  105: { classId: 11, name: 'Restoration', primary: 'int', twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: [DAG, FIST, MC1, MC2, POLE, STAFF], offHandTypes: [HELD] },
  577: { classId: 12, name: 'Havoc', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [GLV, FIST, AX1, SW1], offHandTypes: [GLV, FIST, AX1, SW1] },
  581: { classId: 12, name: 'Vengeance', primary: 'agi', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [GLV, FIST, AX1, SW1], offHandTypes: [GLV, FIST, AX1, SW1] },
  1480: { classId: 12, name: 'Devourer', primary: 'int', twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: [GLV, FIST, AX1, SW1], offHandTypes: [GLV, FIST, AX1, SW1] },
  1467: { classId: 13, name: 'Devastation', primary: 'int', ...caster1h(), mainHandTypes: [DAG, FIST, AX1, MC1, SW1, AX2, MC2, SW2, STAFF] },
  1468: { classId: 13, name: 'Preservation', primary: 'int', ...caster1h(), mainHandTypes: [DAG, FIST, AX1, MC1, SW1, AX2, MC2, SW2, STAFF] },
  1473: { classId: 13, name: 'Augmentation', primary: 'int', ...caster1h(), mainHandTypes: [DAG, FIST, AX1, MC1, SW1, AX2, MC2, SW2, STAFF] },
};

/** Item weapon subclass → weaponType token (ItemSubclassWeapon). */
export const WEAPON_SUBCLASS: Record<number, string> = {
  0: AX1, 1: AX2, 2: BOW, 3: GUN, 4: MC1, 5: MC2, 6: POLE, 7: SW1, 8: SW2, 9: GLV, 10: STAFF, 13: FIST, 15: DAG, 18: XBOW, 19: WAND,
};
export const SHIELD_TYPE = SHIELD;
export const HELD_TYPE = HELD;

/**
 * Racials that depend on the time of day; the user picks one. Night Elf "Touch of Elune" (racial spell 154748, a dummy):
 * 154797 "Touch of Elune - Night" (A_HASTE_ALL 1) and 154796 "Touch of Elune - Day" (A_MOD_ALL_CRIT_CHANCE 1).
 */
export const RACE_TIME_OF_DAY: Record<string, { night: number; day: number }> = { night_elf: { night: 154797, day: 154796 } };

/**
 * Playable races: SimC race token, display name, and race bit ids (util::race_id in simc engine/util/util.cpp;
 * racial_spells.inc masks use bit = id - 1). Faction variants share racials.
 */
export const RACES: { id: string; name: string; bits: number[] }[] = [
  { id: 'human', name: 'Human', bits: [1] }, { id: 'orc', name: 'Orc', bits: [2] }, { id: 'dwarf', name: 'Dwarf', bits: [3] },
  { id: 'night_elf', name: 'Night Elf', bits: [4] }, { id: 'undead', name: 'Undead', bits: [5] }, { id: 'tauren', name: 'Tauren', bits: [6] },
  { id: 'gnome', name: 'Gnome', bits: [7] }, { id: 'troll', name: 'Troll', bits: [8] }, { id: 'goblin', name: 'Goblin', bits: [9] },
  { id: 'blood_elf', name: 'Blood Elf', bits: [10] }, { id: 'draenei', name: 'Draenei', bits: [11] },
  { id: 'dark_iron_dwarf', name: 'Dark Iron Dwarf', bits: [12] }, { id: 'vulpera', name: 'Vulpera', bits: [13] },
  { id: 'maghar_orc', name: "Mag'har Orc", bits: [14] }, { id: 'mechagnome', name: 'Mechagnome', bits: [15] },
  { id: 'dracthyr', name: 'Dracthyr', bits: [16, 17] }, { id: 'earthen', name: 'Earthen', bits: [18, 19] },
  { id: 'haranir', name: 'Haranir', bits: [20, 21] }, { id: 'worgen', name: 'Worgen', bits: [22] },
  { id: 'pandaren', name: 'Pandaren', bits: [24, 25, 26] }, { id: 'nightborne', name: 'Nightborne', bits: [27] },
  { id: 'highmountain_tauren', name: 'Highmountain Tauren', bits: [28] }, { id: 'void_elf', name: 'Void Elf', bits: [29] },
  { id: 'lightforged_draenei', name: 'Lightforged Draenei', bits: [30] }, { id: 'zandalari_troll', name: 'Zandalari Troll', bits: [31] },
  { id: 'kul_tiran', name: 'Kul Tiran', bits: [32] },
];

/**
 * Stat talents whose tooltip shows a scaled effect value (spelltext_data.inc), spell id → multiplier.
 * Alacrity (193539): "Haste increased by ${$s1/10}.1%".
 */
export const STAT_EFFECT_SCALE: Record<number, number> = { 193539: 0.1 };

/**
 * Plausible range for a mastery coefficient (% per mastery point, effect #1 sp_coeff of the mastery spell).
 * All shipped specs but Mistweaver fall in 0.27–3. Values outside are not stat-sheet coefficients and fail the build
 * unless listed below.
 */
export const MASTERY_COEF_RANGE = { min: 0.2, max: 5 };

/**
 * Specs left out of season.json because their mastery coefficient cannot be sourced (spec id → reason). None now.
 */
export const SPECS_WITHOUT_MASTERY_COEF: Record<number, string> = {};

/**
 * Specs whose mastery coefficient is outside MASTERY_COEF_RANGE but confirmed as the character-sheet value (spec id → source).
 * Mistweaver: Gust of Mists (117907) effect #1 sp_coeff 31.185. The Armory of a Mistweaver (2026-12-23, build 12.1.7)
 * shows mastery 851.4861 % = base 249.48 (8 × 31.185) + bonus 602.0061 from 888 rating (888 / 46 × 31.185 = 602.01).
 */
export const MASTERY_COEF_CONFIRMED: Record<number, string> = {
  270: 'Armory: 888 mastery rating → 851.49 % = 31.185 × (8 + 888 / 46)',
};
