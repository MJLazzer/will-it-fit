export type Stat = 'crit' | 'haste' | 'mastery' | 'vers';
export type StatVector = Record<Stat, number>;
export const STATS: Stat[] = ['crit', 'haste', 'mastery', 'vers'];
export const zeroStats = (): StatVector => ({ crit: 0, haste: 0, mastery: 0, vers: 0 });

export type Slot = 'head'|'neck'|'shoulder'|'back'|'chest'|'wrist'|'hands'|'waist'|'legs'|'feet'|'finger'|'trinket'|'main_hand'|'off_hand'|'two_hand';
export type Position = 'head'|'neck'|'shoulder'|'back'|'chest'|'wrist'|'hands'|'waist'|'legs'|'feet'|'finger1'|'finger2'|'trinket1'|'trinket2'|'main_hand'|'off_hand';
export type ArmorType = 'cloth'|'leather'|'mail'|'plate';
export type PrimaryStat = 'str'|'agi'|'int';

export interface ItemSource { kind: 'raid'|'dungeon'|'delve'|'crafted'|'pvp'|'other'; name: string; boss?: string; maxIlvl: number; vaultIlvl?: number; }
export interface ItemDef { id: number; name: string; /** Icon file name (Wowhead/Blizzard), "" when unknown. */ icon: string; /** Blizzard item quality 0–8. */ quality: number; slot: Slot; armorType: ArmorType | null; weaponType: string | null; primaryStats: PrimaryStat[]; alloc: Partial<StatVector>; sockets: number; uniqueGroup: string | null; embellished: boolean; tierSetId: number | null; sources: ItemSource[]; crafted: boolean; /** Specs that can use it; null = no spec restriction. */ specIds: number[] | null; /** One-hander that only fits the main hand. */ mainHandOnly: boolean; /** Random-stat drop (ITEM_MOD 24 / 25): allocation of the first and second rolled stat, in `crafted_stats=` order. Such items have no plannable source. */ randomAlloc?: [number, number]; /** From a past season (export-only): shown with a mark, it is worth replacing. */ pastSeason?: true; }
export interface Track { id: string; name: string; ilvls: number[]; }
export interface ScalingTables { budget: Record<number, Record<string, number>>; crMultiplier: Record<number, Record<'armor'|'jewelry'|'trinket'|'weapon', number>>; slotBudgetKey: Record<Slot, string>; }
export interface DrBracket { fromPct: number; penalty: number; }
/** Share of top players per weapon category, per hand (each hand adds up to 1). */
export interface WeaponMeta {
  source: 'mythicstats' | 'murlok';
  /** Day the pages were read, YYYY-MM-DD. */
  date: string;
  mainHand: Partial<Record<'one_hand' | 'two_hand', number>>;
  offHand: Partial<Record<'shield' | 'held' | 'weapon', number>>;
}
/** Share of top players wearing each trinket (item id → 0..1; a player wears two, so shares add up to about 2). */
export interface TrinketMeta {
  source: 'mythicstats' | 'murlok';
  /** Day the pages were read, YYYY-MM-DD. */
  date: string;
  shares: Record<number, number>;
}
export interface SpecDef { id: number; classId: number; className: string; name: string; armorType: ArmorType; primaryStat: PrimaryStat; basePct: StatVector; masteryCoef: number; passivePct: Partial<StatVector>; passiveRatingMult: Partial<StatVector>; weapons: { twoHand: boolean; dualWield: boolean; titansGrip: boolean; offHandTypes: string[]; mainHandTypes: string[]; }; statTalents: { nodeId: number; perRankPct: Partial<StatVector>; perRankRatingMult?: Partial<StatVector>; /** Choice node: counts only when this entry index (0-based, node entry order) was chosen. */ choiceIndex?: number; /** Tiered node: this entry gets min(max, node rank - offset) ranks. */ tier?: { offset: number; max: number }; }[]; /** What the season's top M+ players wield (data build); absent: the game rules only. */ weaponMeta?: WeaponMeta; /** Trinkets the season's top M+ players wear (data build); absent: any trinket. */ trinketMeta?: TrinketMeta; }
export type TimeOfDay = 'night' | 'day';
export interface RaceDef { id: string; name: string; pct: Partial<StatVector>; ratingFlat: Partial<StatVector>; /** Fraction added to rating from gear etc. (Human 0.02). */ ratingMult: Partial<StatVector>; /** Racial % that depends on the time of day (Night Elf "Touch of Elune"); the user picks one. */ timeOfDay?: Record<TimeOfDay, Partial<StatVector>>; /** Class ids this race can play (game CharBaseInfo). Absent = any class (older data). */ classIds?: number[]; }
export interface BuffDef { id: number; kind: 'flask'|'food'|'oil'|'raid'; name: string; rating: Partial<StatVector>; pct: Partial<StatVector>; }
export interface GemDef { id: number; name: string; rating: Partial<StatVector>; uniqueLimit: number | null; }
export interface EnchantDef { id: number; name: string; slot: Slot; rating: Partial<StatVector>; }
export interface CatalystDef { tierSlots: Slot[]; offpieceSlots: Slot[]; byClass: Record<number, Partial<Record<Slot, { itemId: number; name: string; alloc: Partial<StatVector>; isTier: boolean }>>>; }
/** One-time raise of a fully upgraded item (Ascendant Venomstones): the slots that take it, and full item level → raised level. */
export interface AscensionDef { slots: Slot[]; ilvls: Record<number, number>; }
export interface DataMeta { season: string; patch: string; generatedAt: string; maxLevel: number; /** Season launch date (YYYY-MM-DD), for the weekly Spark of Tides count. */ seasonStart?: string; }
export interface SeasonData { meta: DataMeta; items: ItemDef[]; tracks: Track[]; scaling: ScalingTables; ratingPerPct: StatVector; dr: DrBracket[]; specs: SpecDef[]; races: RaceDef[]; buffs: BuffDef[]; gems: GemDef[]; enchants: EnchantDef[]; catalyst: CatalystDef; socketAddableSlots: Slot[]; /** Absent: the season has none (or older data). */ ascension?: AscensionDef; /** Currency id of this season's catalyst charges, as it appears in the SimC addon export. */ catalystCurrencyId: number; talentNodeOrder: Record<number, number[]>; talentMaxRanks: Record<number, number>; /** Bonus id → the secondary stats its ITEM_BONUS_MOD_ITEM_STAT (type 25) entries give the random / crafted stat slots, in order. */ craftedStatBonuses: Record<number, Stat[]>; }
