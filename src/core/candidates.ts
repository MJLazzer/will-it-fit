import { STATS, zeroStats } from './types';
import type { EnchantDef, GemDef, ItemDef, SeasonData, Slot, SpecDef, Stat, StatVector } from './types';
import { itemRating } from './itemRating';
import type { SimcItem, SimcProfile } from './simc';
import { candidateGroups } from '../solver/model';
import type { Candidate, SourceKind } from '../solver/model';

/** noRaid: leave out raid drops (gearing through M+ before raiding); crafting and the rest stay. */
export interface WishlistSettings { level: number; countVault: boolean; noRaid?: boolean; }

export type IgnoredReason = 'unknown_item' | 'not_usable' | 'unknown_ilvl' | 'unknown_stats';
export interface IgnoredItem { name: string; itemId: number; reason: IgnoredReason; }

/** Slots whose armour type does not have to match the spec. */
const ARMOR_EXEMPT: Slot[] = ['back', 'neck', 'finger', 'trinket'];
/** Bonus id every item crafted with an embellishment carries (Raidbots bonuses.json: item_limit_category 512, "Embellished", at most 2 worn). */
export const EMBELLISHED_BONUS = 8960;
export const VAULT_LABEL = 'Great Vault (M+ / Delves)';

const hasScaling = (data: SeasonData, ilvl: number) => !!data.scaling.budget[ilvl] && !!data.scaling.crMultiplier[ilvl];

/** The stats an item carries; a crafted item with all four has its pair chosen by the crafter. */
const statsOf = (item: ItemDef): Stat[] => STATS.filter((s) => item.alloc[s]);
const isRandomCrafted = (item: ItemDef) => item.crafted && statsOf(item).length === 4;
const pairsOf = (item: ItemDef): [Stat, Stat][] => {
  const st = statsOf(item);
  return st.flatMap((a, i) => st.slice(i + 1).map((b): [Stat, Stat] => [a, b]));
};

/** Armour type, primary stat, and spec restriction (the weapon rules are checked on the built candidate). */
function usable(item: ItemDef, spec: SpecDef, ignoreSpecIds: boolean): boolean {
  if (item.armorType !== null && !ARMOR_EXEMPT.includes(item.slot) && item.armorType !== spec.armorType) return false;
  if (item.primaryStats.length > 0 && !item.primaryStats.includes(spec.primaryStat)) return false;
  if (!ignoreSpecIds && item.specIds !== null && !item.specIds.includes(spec.id)) return false;
  return true;
}

/**
 * Sockets: an item holds at most one added socket, so `canAddSocket` needs a slot in socketAddableSlots
 * and no socket yet (own sockets, or gems already in it, count).
 */
const socketInfo = (data: SeasonData, slot: Slot, sockets: number) => ({
  sockets, canAddSocket: data.socketAddableSlots.includes(slot) && sockets < 1,
});

/**
 * The two stats in an item's random / crafted stat slots (ITEM_MOD 24, 25), as SimC resolves them: bonus ids of type
 * ITEM_BONUS_MOD_ITEM_STAT (25) fill the slots first, in bonus and entry order (`apply_item_bonus`, at item load); the
 * export's `crafted_stats` then fill only the slots still open (`item_t::init_stats`). Golden check: three crafted pieces
 * whose crafted_stats disagree with their bonus 8790 / 8792 / 8794 match the character sheet only with the bonus stats.
 */
function rolledStats(it: SimcItem, statBonuses: SeasonData['craftedStatBonuses']): [Stat, Stat] | null {
  const slots: (Stat | undefined)[] = [undefined, undefined];
  for (const b of it.bonusIds) for (const s of statBonuses[b] ?? []) {
    const free = slots.indexOf(undefined);
    if (free >= 0) slots[free] = s;
  }
  slots.forEach((s, i) => { if (s === undefined) slots[i] = it.craftedStats?.[i]; });
  return slots[0] && slots[1] ? [slots[0], slots[1]] : null;
}

/** The two rolled / crafted stats of a worn item, or null when it has none (see rolledStats). */
export const wornStatPair = (it: SimcItem, data: SeasonData): [Stat, Stat] | null => rolledStats(it, data.craftedStatBonuses);

/**
 * The quality the game shows: drops whose table quality is rare (dungeon loot) come out epic on the Champion track and
 * above, so from the Champion track's first item level up nothing below epic is shown.
 */
export function shownQuality(data: SeasonData, quality: number, ilvl: number): number {
  const champion = data.tracks?.find((t) => t.name === 'Champion');
  return champion && ilvl >= champion.ilvls[0] && quality < 4 ? 4 : quality;
}

interface Built {
  /** Identity: set membership, uniqueness, usability. */
  item: ItemDef; name: string; slot: Slot; alloc: Partial<StatVector>; pair: [Stat, Stat] | null; sockets: number; embellished: boolean;
}

function build(data: SeasonData, spec: SpecDef, b: Built, baseId: string, ilvl: number, sourceLabel: string, sourceKind: SourceKind): Candidate[] {
  const { item, pair } = b;
  const rating = itemRating(b.alloc, b.slot, ilvl, data.scaling);
  const c: Candidate = {
    id: baseId, baseId, itemId: item.id, name: b.name, icon: item.icon, quality: shownQuality(data, item.quality, ilvl), slot: b.slot, ilvl, rating,
    catalyzed: false, isTier: item.tierSetId !== null, uniqueGroup: item.uniqueGroup, embellished: b.embellished,
    ...socketInfo(data, b.slot, b.sockets), sourceLabel, sourceKind, weaponType: item.weaponType, mainHandOnly: item.mainHandOnly,
    ...(pair ? { craftedStats: pair } : {}),
    ...(item.pastSeason ? { pastSeason: true } : {}),
  };
  if (candidateGroups(c, spec).length === 0) return [];
  const out = [c];
  // Patch 12.1: the catalyst keeps the item's stats, sockets and effects, so the twin is the same item (same itemId,
  // name, label, rating) and only differs in catalyzed / isTier.
  const tier = data.catalyst.byClass[spec.classId]?.[b.slot];
  // Crafted gear has no upgrade track, so the catalyst does not take it.
  const crafted = item.sources.some((s) => s.kind === 'crafted');
  if (item.tierSetId === null && !crafted && tier && [...data.catalyst.tierSlots, ...data.catalyst.offpieceSlots].includes(b.slot)) {
    // Shown as the tier piece it becomes; without that item in the data, the icon is unknown.
    const tierDef = data.items.find((i) => i.id === tier.itemId);
    out.push({ ...c, id: `${baseId}~cat`, catalyzed: true, isTier: true, icon: tierDef?.icon ?? '', quality: tierDef?.quality ?? c.quality });
  }
  return out;
}

const pairAlloc = (item: ItemDef, pair: [Stat, Stat]): Partial<StatVector> =>
  ({ [pair[0]]: item.alloc[pair[0]], [pair[1]]: item.alloc[pair[1]] });

/**
 * What an exported item really carries. `statsFrom` (redirected_base_stats, patch 12.1 catalyst) replaces the stat
 * allocation only, as SimC does (`parsed_item_data_t::init`); identity (tier set, uniqueness, slot, weapon type) stays with
 * the worn item. A random-stat item takes its rolled stats from `crafted_stats` (first → ITEM_MOD 24, second → 25,
 * SimC `item_t::init_stats` order). Unknown redirect → 'unknown_stats': the worn item's own allocation would be wrong.
 */
function resolve(it: SimcItem, byId: Map<number, ItemDef>, statBonuses: SeasonData['craftedStatBonuses']): Built | IgnoredReason {
  const worn = byId.get(it.itemId);
  const base = it.statsFrom !== undefined ? byId.get(it.statsFrom) : worn;
  if (!worn && (!base || it.statsFrom === undefined)) return 'unknown_item';
  if (!base) return 'unknown_stats';
  const item = worn ?? base;
  let alloc: Partial<StatVector> = base.alloc;
  let pair: [Stat, Stat] | null = null;
  const slotAlloc = base.randomAlloc ?? (isRandomCrafted(base) ? [base.alloc.crit!, base.alloc.crit!] : null);
  if (slotAlloc) {
    const stats = rolledStats(it, statBonuses);
    if (!stats) return 'unknown_stats';
    pair = stats;
    alloc = base.randomAlloc ? { ...base.alloc } : {};
    pair.forEach((s, i) => { alloc[s] = (alloc[s] ?? 0) + slotAlloc[i]; });
  }
  return {
    item, name: it.name || item.name, slot: item.slot, alloc, pair,
    sockets: Math.max(item.sockets, base.sockets, it.gemIds.length), embellished: item.embellished || base.embellished || it.bonusIds.includes(EMBELLISHED_BONUS),
  };
}

/** Item level and label from the sources: the source reaching the highest level wins, preferring one that needs no vault. */
function wishlistSource(item: ItemDef, s: WishlistSettings, data: SeasonData): { ilvl: number; label: string; kind: SourceKind; ascended: boolean } | null {
  // The stones raise a fully upgraded item in one step, so the raise counts only when the whole of it fits the level.
  const raise = (l: number) => {
    const to = data.ascension?.slots.includes(item.slot) ? data.ascension.ilvls[l] : undefined;
    return to !== undefined && to <= s.level && hasScaling(data, to) ? to : l;
  };
  const full = (src: ItemDef['sources'][number]) => (s.countVault && src.vaultIlvl !== undefined ? Math.max(src.vaultIlvl, src.maxIlvl) : src.maxIlvl);
  const cap = (src: ItemDef['sources'][number]) => raise(full(src));
  if (item.sources.length === 0) return null;
  const best = Math.max(...item.sources.map(cap));
  const ilvl = Math.min(s.level, best);
  const reach = item.sources.filter((x) => cap(x) >= ilvl);
  const ascended = !reach.some((x) => full(x) >= ilvl);
  const plain = reach.find((x) => raise(x.maxIlvl) >= ilvl);
  if (plain) return { ilvl, label: plain.boss ? `${plain.name}: ${plain.boss}` : plain.name, kind: plain.kind, ascended };
  return { ilvl, label: VAULT_LABEL, kind: 'vault', ascended };
}

export function wishlistCandidates(data: SeasonData, spec: SpecDef, s: WishlistSettings): { candidates: Candidate[]; skipped: number } {
  const candidates: Candidate[] = [];
  let skipped = 0;
  for (const item of data.items) {
    // No plannable source (catalyst off-pieces, random-stat drops): only there to read exports.
    if (item.sources.length === 0 || !usable(item, spec, false)) continue;
    // Delves and Prey top out at 308: below anything M+ or raid gives, nobody plans endgame gear from them.
    const sources = item.sources.filter((x) => x.kind !== 'delve' && x.kind !== 'other' && !(s.noRaid && x.kind === 'raid'));
    if (sources.length === 0) continue;
    const src = wishlistSource({ ...item, sources }, s, data);
    if (!src || !hasScaling(data, src.ilvl)) { skipped++; continue; }
    const pairs: ([Stat, Stat] | null)[] = isRandomCrafted(item) ? pairsOf(item) : [null];
    for (const pair of pairs) {
      const baseId = `w:${item.id}${pair ? `:${pair.join('-')}` : ''}`;
      const b: Built = { item, name: item.name, slot: item.slot, alloc: pair ? pairAlloc(item, pair) : item.alloc, pair, sockets: item.sockets, embellished: item.embellished };
      const made = build(data, spec, b, baseId, src.ilvl, src.label, src.kind);
      candidates.push(...(src.ascended ? made.map((c) => ({ ...c, ascended: true })) : made));
    }
  }
  return { candidates, skipped };
}

export function bagCandidates(data: SeasonData, spec: SpecDef, profile: SimcProfile): { candidates: Candidate[]; ignored: IgnoredItem[] } {
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const candidates: Candidate[] = [];
  const ignored: IgnoredItem[] = [];
  [...profile.equipped, ...profile.bags].forEach((it: SimcItem, index) => {
    const skip = (reason: IgnoredReason) => ignored.push({ name: it.name, itemId: it.itemId, reason });
    const r = resolve(it, byId, data.craftedStatBonuses);
    if (typeof r === 'string') return skip(r);
    // Trinkets are equippable by anyone; their specIds are loot-spec lists.
    if (!usable(r.item, spec, r.item.slot === 'trinket')) return skip('not_usable');
    if (it.ilvl <= 0 || !hasScaling(data, it.ilvl)) return skip('unknown_ilvl');
    const made = build(data, spec, r, `b:${index}`, it.ilvl, 'Bags', 'bag');
    if (made.length === 0) return skip('not_usable');
    candidates.push(...made);
  });
  return { candidates, ignored };
}

export type RatingIgnoredReason = IgnoredReason | 'unknown_gem' | 'unknown_enchant';

export interface WornItemInfo { rating: StatVector | null; pair: [Stat, Stat] | null; gems: GemDef[]; enchant: EnchantDef | null; reason: RatingIgnoredReason | null; unknownGems: number[]; unknownEnchant: number | null; }

/** One worn item's own rating (null when it cannot be rated), its stat pair, and its known gems / enchant. */
export function wornItemInfo(it: SimcItem, data: SeasonData): WornItemInfo {
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const r = resolve(it, byId, data.craftedStatBonuses);
  let rating: StatVector | null = null;
  let reason: RatingIgnoredReason | null = null;
  if (typeof r === 'string') reason = r;
  else if (it.ilvl <= 0 || !hasScaling(data, it.ilvl)) reason = 'unknown_ilvl';
  else rating = itemRating(r.alloc, r.slot, it.ilvl, data.scaling);
  const gems: GemDef[] = [];
  const unknownGems: number[] = [];
  for (const gid of it.gemIds) { const g = data.gems.find((x) => x.id === gid); if (g) gems.push(g); else unknownGems.push(gid); }
  const enchant = it.enchantId === null ? null : data.enchants.find((e) => e.id === it.enchantId) ?? null;
  return { rating, pair: typeof r === 'string' ? null : r.pair, gems, enchant, reason, unknownGems,
    unknownEnchant: it.enchantId !== null && !enchant ? it.enchantId : null };
}

/** Rating of what the character wears: items at their level, plus gems and enchants looked up by SimC id. */
export function equippedRating(profile: SimcProfile, data: SeasonData): { rating: StatVector; ignored: { name: string; itemId: number; reason: RatingIgnoredReason }[] } {
  const rating = zeroStats();
  const ignored: { name: string; itemId: number; reason: RatingIgnoredReason }[] = [];
  const add = (r: Partial<StatVector>) => { for (const s of STATS) rating[s] += r[s] ?? 0; };
  for (const it of profile.equipped) {
    const w = wornItemInfo(it, data);
    if (w.rating) add(w.rating); else ignored.push({ name: it.name, itemId: it.itemId, reason: w.reason! });
    for (const g of w.gems) add(g.rating);
    for (const gid of w.unknownGems) ignored.push({ name: `gem ${gid}`, itemId: gid, reason: 'unknown_gem' });
    if (w.enchant) add(w.enchant.rating);
    if (w.unknownEnchant !== null) ignored.push({ name: `enchant ${w.unknownEnchant}`, itemId: w.unknownEnchant, reason: 'unknown_enchant' });
  }
  return { rating, ignored };
}


/** Charges of this season's catalyst currency in the export; null when the export has none. */
export function catalystChargesFrom(profile: SimcProfile, data: SeasonData): number | null {
  return profile.catalystCurrencies[data.catalystCurrencyId] ?? null;
}
