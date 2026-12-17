import { STATS, zeroStats } from './types';
import type { ItemDef, SeasonData, Slot, SpecDef, Stat, StatVector } from './types';
import { itemRating } from './itemRating';
import type { SimcItem, SimcProfile } from './simc';
import { candidateGroups } from '../solver/model';
import type { Candidate } from '../solver/model';

export interface WishlistSettings { level: number; countVault: boolean; }

export type IgnoredReason = 'unknown_item' | 'not_usable' | 'unknown_ilvl' | 'unknown_stats';
export interface IgnoredItem { name: string; itemId: number; reason: IgnoredReason; }

/** Slots whose armour type does not have to match the spec. */
const ARMOR_EXEMPT: Slot[] = ['back', 'neck', 'finger', 'trinket'];
const VAULT_LABEL = 'Great Vault (M+ / Delves)';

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

function build(
  data: SeasonData, spec: SpecDef, item: ItemDef, baseId: string, ilvl: number, sourceLabel: string,
  sockets: number, pair: [Stat, Stat] | null,
): Candidate[] {
  const alloc: Partial<StatVector> = pair ? { [pair[0]]: item.alloc[pair[0]], [pair[1]]: item.alloc[pair[1]] } : item.alloc;
  const rating = itemRating(alloc, item.slot, ilvl, data.scaling);
  const c: Candidate = {
    id: baseId, baseId, itemId: item.id, name: item.name, slot: item.slot, ilvl, rating,
    catalyzed: false, isTier: item.tierSetId !== null, uniqueGroup: item.uniqueGroup, embellished: item.embellished,
    ...socketInfo(data, item.slot, sockets), sourceLabel, weaponType: item.weaponType, mainHandOnly: item.mainHandOnly,
    ...(pair ? { craftedStats: pair } : {}),
  };
  if (candidateGroups(c, spec).length === 0) return [];
  const out = [c];
  // Patch 12.1: the catalyst keeps the item's stats, sockets and effects, so the twin is the same item (same itemId,
  // name, label, rating) and only differs in catalyzed / isTier.
  const tier = data.catalyst.byClass[spec.classId]?.[item.slot];
  if (item.tierSetId === null && tier && [...data.catalyst.tierSlots, ...data.catalyst.offpieceSlots].includes(item.slot)) {
    out.push({ ...c, id: `${baseId}~cat`, catalyzed: true, isTier: true });
  }
  return out;
}

/** Item level and label from the sources: the source reaching the highest level wins, preferring one that needs no vault. */
function wishlistSource(item: ItemDef, s: WishlistSettings): { ilvl: number; label: string } | null {
  const cap = (src: ItemDef['sources'][number]) => (s.countVault && src.vaultIlvl !== undefined ? Math.max(src.vaultIlvl, src.maxIlvl) : src.maxIlvl);
  if (item.sources.length === 0) return null;
  const best = Math.max(...item.sources.map(cap));
  const ilvl = Math.min(s.level, best);
  const reach = item.sources.filter((x) => cap(x) >= ilvl);
  const plain = reach.find((x) => x.maxIlvl >= ilvl);
  if (plain) return { ilvl, label: plain.boss ? `${plain.name}: ${plain.boss}` : plain.name };
  return { ilvl, label: VAULT_LABEL };
}

export function wishlistCandidates(data: SeasonData, spec: SpecDef, s: WishlistSettings): { candidates: Candidate[]; skipped: number } {
  const candidates: Candidate[] = [];
  let skipped = 0;
  for (const item of data.items) {
    if (!usable(item, spec, false)) continue;
    const src = wishlistSource(item, s);
    if (!src || !hasScaling(data, src.ilvl)) { skipped++; continue; }
    const pairs: ([Stat, Stat] | null)[] = isRandomCrafted(item) ? pairsOf(item) : [null];
    for (const pair of pairs) {
      const baseId = `w:${item.id}${pair ? `:${pair.join('-')}` : ''}`;
      candidates.push(...build(data, spec, item, baseId, src.ilvl, src.label, item.sockets, pair));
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
    const item = byId.get(it.itemId);
    if (!item) return skip('unknown_item');
    // Trinkets are equippable by anyone; their specIds are loot-spec lists.
    if (!usable(item, spec, item.slot === 'trinket')) return skip('not_usable');
    if (it.ilvl <= 0 || !hasScaling(data, it.ilvl)) return skip('unknown_ilvl');
    // The pair a crafter chose comes from the line's crafted_stats; without it the stats are unknown.
    const pair = isRandomCrafted(item) ? (it.craftedStats ?? null) : null;
    if (isRandomCrafted(item) && !pair) return skip('unknown_stats');
    const made = build(data, spec, item, `b:${index}`, it.ilvl, 'Bags', Math.max(item.sockets, it.gemIds.length), pair);
    if (made.length === 0) return skip('not_usable');
    candidates.push(...made);
  });
  return { candidates, ignored };
}

export type RatingIgnoredReason = IgnoredReason | 'unknown_gem' | 'unknown_enchant';

/** Rating of what the character wears: items at their level, plus gems and enchants looked up by SimC id. */
export function equippedRating(profile: SimcProfile, data: SeasonData): { rating: StatVector; ignored: { name: string; itemId: number; reason: RatingIgnoredReason }[] } {
  const rating = zeroStats();
  const ignored: { name: string; itemId: number; reason: RatingIgnoredReason }[] = [];
  const add = (r: Partial<StatVector>) => { for (const s of STATS) rating[s] += r[s] ?? 0; };
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const gems = new Map(data.gems.map((g) => [g.id, g]));
  const enchants = new Map(data.enchants.map((e) => [e.id, e]));
  for (const it of profile.equipped) {
    const item = byId.get(it.itemId);
    if (!item) ignored.push({ name: it.name, itemId: it.itemId, reason: 'unknown_item' });
    else if (it.ilvl <= 0 || !hasScaling(data, it.ilvl)) ignored.push({ name: it.name, itemId: it.itemId, reason: 'unknown_ilvl' });
    else if (isRandomCrafted(item) && !it.craftedStats) ignored.push({ name: it.name, itemId: it.itemId, reason: 'unknown_stats' });
    else {
      const pair = isRandomCrafted(item) ? it.craftedStats! : null;
      add(itemRating(pair ? { [pair[0]]: item.alloc[pair[0]], [pair[1]]: item.alloc[pair[1]] } : item.alloc, item.slot, it.ilvl, data.scaling));
    }
    for (const gid of it.gemIds) {
      const g = gems.get(gid);
      if (g) add(g.rating); else ignored.push({ name: `gem ${gid}`, itemId: gid, reason: 'unknown_gem' });
    }
    if (it.enchantId !== null) {
      const e = enchants.get(it.enchantId);
      if (e) add(e.rating); else ignored.push({ name: `enchant ${it.enchantId}`, itemId: it.enchantId, reason: 'unknown_enchant' });
    }
  }
  return { rating, ignored };
}

/** Charges of this season's catalyst currency in the export; null when the export has none. */
export function catalystChargesFrom(profile: SimcProfile, data: SeasonData): number | null {
  return profile.catalystCurrencies[data.catalystCurrencyId] ?? null;
}
