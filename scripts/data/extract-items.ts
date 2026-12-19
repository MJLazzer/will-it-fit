/** Season items (Raidbots sources + SimC stat allocations) and the catalyst table. */
import type { ArmorType, CatalystDef, ItemDef, ItemSource, PrimaryStat, Slot, Stat, StatVector } from '../../src/core/types';
import type { RbInstance, RbItem } from './sources/raidbots';
import type { SimcData } from './sources/simc';
import { ITEM_MOD_STAT } from './spell-stats';
import { PREVIOUS_SEASON_LEGACY_DUNGEON_ITEMS } from './legacy-dungeon-items';
import {
  CATALYST_INSTANCE, CATALYST_OFFPIECE_SLOTS, CATALYST_TIER_SLOTS, EMBELLISH_LIMIT_CATEGORY, HELD_TYPE, SHIELD_TYPE,
  SOURCES, SPECS, WEAPON_SUBCLASS, type SourceRule,
} from './season-config';

/** INVTYPE_* → slot. 26 (ranged right) is a wand → main hand, otherwise gun/crossbow → two hand. */
const INV_SLOT: Record<number, Slot> = {
  1: 'head', 2: 'neck', 3: 'shoulder', 5: 'chest', 20: 'chest', 6: 'waist', 7: 'legs', 8: 'feet', 9: 'wrist', 10: 'hands',
  11: 'finger', 12: 'trinket', 16: 'back', 13: 'main_hand', 21: 'main_hand', 22: 'off_hand', 14: 'off_hand', 23: 'off_hand',
  17: 'two_hand', 15: 'two_hand', 26: 'two_hand',
};
const ARMOR_SUBCLASS: Record<number, ArmorType> = { 1: 'cloth', 2: 'leather', 3: 'mail', 4: 'plate' };
const ARMOR_SLOTS: Slot[] = ['head', 'shoulder', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet'];
/** ITEM_MOD ids of primary stats and their combinations. */
const PRIMARY_MOD: Record<number, PrimaryStat[]> = {
  3: ['agi'], 4: ['str'], 5: ['int'], 71: ['str', 'agi', 'int'], 72: ['str', 'agi'], 73: ['agi', 'int'], 74: ['str', 'int'],
};
const RANDOM_STAT_1 = 24, RANDOM_STAT_2 = 25;
const WAND = 19;

export interface ItemReport {
  skipped: Record<string, string[]>; allocFromRaidbots: number; socketPenaltyItems: string[]; specRestricted: number; classRestricted: number;
  /** Items kept with `sources: []` (read from exports only): catalyst off-pieces and random-stat drops. */
  exportOnly: { catalystOffpiece: number; randomStats: number; skippedEncounter: number; lastSeasonDungeon: number };
}

const INVTYPE_WEAPONMAINHAND = 21;
const ALL_SPECS = Object.keys(SPECS).map(Number).sort((a, b) => a - b);

/**
 * Specs that may use the item: Raidbots `specs` (client ItemSpec / ItemSpecOverride) intersected with the specs of
 * `allowableClasses` (tier pieces). Unknown spec ids (e.g. starter specs) are dropped; null when every spec may use it.
 */
function allowedSpecs(it: RbItem): number[] | null {
  let ids = ALL_SPECS;
  if (it.specs?.length) ids = ids.filter((id) => it.specs!.includes(id));
  if (it.allowableClasses?.length) ids = ids.filter((id) => it.allowableClasses!.includes(SPECS[id].classId));
  return ids.length === ALL_SPECS.length ? null : ids;
}

export function slotOf(it: { inventoryType?: number; itemClass: number; itemSubClass: number }): Slot | null {
  if (it.inventoryType === 26 && it.itemClass === 2 && it.itemSubClass === WAND) return 'main_hand';
  return it.inventoryType !== undefined ? INV_SLOT[it.inventoryType] ?? null : null;
}

export function extractItems(simc: SimcData, rbItems: RbItem[], instances: RbInstance[]) {
  const report: ItemReport = {
    skipped: {}, allocFromRaidbots: 0, socketPenaltyItems: [], specRestricted: 0, classRestricted: 0,
    exportOnly: { catalystOffpiece: 0, randomStats: 0, skippedEncounter: 0, lastSeasonDungeon: 0 },
  };
  const skip = (why: string, it: RbItem) => (report.skipped[why] ??= []).push(`${it.id} ${it.name}`);
  const inst = new Map(instances.map((i) => [i.id, i]));
  const encName = new Map<number, string>();
  for (const i of instances) for (const e of i.encounters ?? []) if (e.id > 0) encName.set(e.id, e.name);
  const rules = new Map(SOURCES.map((r) => [r.instanceId, r]));
  const legacyDungeonItems = new Set(Object.values(PREVIOUS_SEASON_LEGACY_DUNGEON_ITEMS).flat());
  const simcItems = simc.items();

  // Tier pieces are catalyst items with an item set; tokens (no inventory type) drop them from raid bosses.
  const catalystItems = rbItems.filter((it) => it.sources?.some((s) => s.instanceId === CATALYST_INSTANCE));
  const tierSetIds = new Set(catalystItems.filter((it) => it.itemSetId).map((it) => it.itemSetId!));
  const tokenSources = new Map<number, ItemSource[]>(); // tier item id → raid sources of its tokens

  const sourceOf = (it: RbItem, s: { instanceId: number; encounterId: number }, rule: SourceRule): ItemSource => {
    let name: string, boss: string | undefined;
    if (rule.encounterIsInstance) {
      name = inst.get(s.encounterId)?.name ?? `instance ${s.encounterId}`;
      // Boss name comes from the item's own source entry for that dungeon, if any.
      const direct = it.sources?.find((d) => d.instanceId === s.encounterId);
      boss = direct ? encName.get(direct.encounterId) : undefined;
    } else {
      name = rule.name ?? inst.get(s.instanceId)?.name ?? `instance ${s.instanceId}`;
      boss = s.encounterId > 0 ? encName.get(s.encounterId) : undefined;
    }
    const src: ItemSource = { kind: rule.kind, name, maxIlvl: rule.encounterMaxIlvl?.[s.encounterId] ?? rule.maxIlvl };
    if (boss) src.boss = boss;
    if (rule.vaultIlvl !== undefined) src.vaultIlvl = rule.vaultIlvl;
    return src;
  };
  const seasonSources = (it: RbItem): ItemSource[] => {
    const out: ItemSource[] = [];
    for (const s of it.sources ?? []) {
      const rule = rules.get(s.instanceId);
      if (!rule || rule.exportOnly || rule.skipEncounters?.includes(s.encounterId)) continue;
      out.push(sourceOf(it, s, rule));
    }
    // A dungeon in the M+ rotation is also listed as a heroic dungeon: keep only the better entry.
    return out.filter((a) => !out.some((b) => b !== a && b.kind === a.kind && b.name === a.name && b.maxIlvl > a.maxIlvl));
  };

  for (const tok of rbItems) {
    if (tok.inventoryType !== undefined || !tok.contains) continue;
    const srcs = seasonSources(tok);
    if (!srcs.length) continue;
    for (const id of tok.contains) {
      const list = tokenSources.get(id) ?? [];
      for (const s of srcs) if (!list.some((x) => x.name === s.name && x.boss === s.boss)) list.push(s);
      tokenSources.set(id, list);
    }
  }

  const items: ItemDef[] = [];
  for (const it of rbItems) {
    const isTier = !!it.itemSetId && tierSetIds.has(it.itemSetId);
    let sources = isTier ? tokenSources.get(it.id) ?? [] : seasonSources(it);
    if (it.inventoryType === undefined) continue; // tokens
    let pastSeason = false;
    // Season items with no plannable source are still kept (sources: []) so a SimC export that wears them, or redirects
    // its stats to them (redirected_base_stats), can be read: catalyst off-pieces (catalyst instance, no item set) and
    // drops from skipped encounters (raid trash with random stats).
    if (!sources.length) {
      const offpiece = !isTier && !!it.sources?.some((s) => s.instanceId === CATALYST_INSTANCE);
      const skippedEnc = !!it.sources?.some((s) => rules.has(s.instanceId));
      const legacy = legacyDungeonItems.has(it.id);
      if (!offpiece && !skippedEnc && !legacy) continue;
      const lastSeason = legacy || !!it.sources?.some((s) => rules.get(s.instanceId)?.exportOnly);
      if (offpiece) report.exportOnly.catalystOffpiece++; else if (lastSeason) report.exportOnly.lastSeasonDungeon++; else report.exportOnly.skippedEncounter++;
      pastSeason = !offpiece && lastSeason;
    }
    if (it.cosmetic) { skip('cosmetic', it); continue; }
    const slot = slotOf(it);
    if (!slot) { skip('not an equipment slot', it); continue; }

    // Stat allocations: SimC item data (game client build) first, Raidbots as fallback.
    const sItem = simcItems.get(it.id);
    const stats = sItem ? sItem.stats.map((s) => ({ id: s.type, alloc: s.alloc, socketMul: s.socketMul }))
      : (report.allocFromRaidbots++, (it.stats ?? []).map((s) => ({ ...s, socketMul: 0 })));
    if (stats.some((s) => s.socketMul !== 0 && ITEM_MOD_STAT[s.id])) report.socketPenaltyItems.push(`${it.id} ${it.name}`);

    const crafted = sources.some((s) => s.kind === 'crafted');
    const alloc: Partial<StatVector> = {};
    let randomAlloc: [number, number] | undefined;
    const r1 = stats.find((s) => s.id === RANDOM_STAT_1), r2 = stats.find((s) => s.id === RANDOM_STAT_2);
    if (r1 || r2) {
      if (!r1 || !r2) { skip('only one random stat (unusual layout)', it); continue; }
      if (crafted) {
        // Crafted items: the crafter picks two different secondaries, each with the same allocation.
        if (r1.alloc !== r2.alloc) { skip('crafted with an unusual random-stat layout', it); continue; }
        for (const s of ['crit', 'haste', 'mastery', 'vers'] as const) alloc[s] = r1.alloc;
      } else {
        // Random-stat drop: not plannable (the roll is unknown), so no sources; an export names the roll in crafted_stats
        // (first → ITEM_MOD 24, second → 25: SimC item_t::init_stats).
        randomAlloc = [r1.alloc, r2.alloc];
        sources = [];
        report.exportOnly.randomStats++;
      }
    }
    for (const s of stats) {
      const st = ITEM_MOD_STAT[s.id];
      if (st) alloc[st] = (alloc[st] ?? 0) + s.alloc;
    }
    const primaryStats = [...new Set(stats.flatMap((s) => PRIMARY_MOD[s.id] ?? []))];

    let weaponType: string | null = null;
    if (it.itemClass === 2) {
      weaponType = WEAPON_SUBCLASS[it.itemSubClass] ?? null;
      if (!weaponType) { skip(`unknown weapon subclass ${it.itemSubClass}`, it); continue; }
    } else if (it.inventoryType === 14) weaponType = SHIELD_TYPE;
    else if (it.inventoryType === 23) weaponType = HELD_TYPE;

    const armorType = it.itemClass === 4 && ARMOR_SLOTS.includes(slot) ? ARMOR_SUBCLASS[it.itemSubClass] ?? null : null;
    if (it.specs?.length) report.specRestricted++;
    if (it.allowableClasses?.length && !isTier) report.classRestricted++;
    const specIds = allowedSpecs(it);

    items.push({
      id: it.id, name: it.name, icon: it.icon ?? '', quality: it.quality, slot, armorType, weaponType, primaryStats, alloc,
      sockets: it.socketInfo?.sockets.length ?? 0,
      uniqueGroup: it.uniqueEquipped ? `item:${it.id}` : null,
      embellished: it.itemLimit?.category === EMBELLISH_LIMIT_CATEGORY,
      tierSetId: isTier ? it.itemSetId! : null,
      sources, crafted, specIds,
      mainHandOnly: it.inventoryType === INVTYPE_WEAPONMAINHAND,
      ...(randomAlloc ? { randomAlloc } : {}),
      ...(pastSeason ? { pastSeason: true as const } : {}),
    });
  }
  items.sort((a, b) => a.id - b.id);

  // Catalyst: per class, the tier piece for each tier slot.
  const catalyst: CatalystDef = { tierSlots: CATALYST_TIER_SLOTS, offpieceSlots: CATALYST_OFFPIECE_SLOTS, byClass: {} };
  for (const it of catalystItems) {
    const slot = slotOf(it);
    const cls = it.allowableClasses?.[0];
    if (!slot || !cls || !it.itemSetId || !CATALYST_TIER_SLOTS.includes(slot)) continue;
    const def = items.find((x) => x.id === it.id);
    const alloc = def?.alloc ?? {};
    (catalyst.byClass[cls] ??= {})[slot] = { itemId: it.id, name: it.name, alloc, isTier: true };
  }
  return { items, catalyst, report };
}

const ITEM_BONUS_MOD_ITEM_STAT = 25;
/**
 * Bonus ids that set the stats of an item's random / crafted stat slots (ITEM_MOD 24, 25): item_bonus.inc entries of
 * type ITEM_BONUS_MOD_ITEM_STAT whose value_1 is a secondary stat, in file (entry id) order, as SimC applies them
 * (`item_database::apply_item_bonus`). Crafted gear carries them (e.g. 8790 crit + haste); they win over `crafted_stats=`.
 */
export function extractCraftedStatBonuses(simc: SimcData): Record<number, Stat[]> {
  const out: Record<number, Stat[]> = {};
  for (const b of simc.itemBonuses()) {
    const st = ITEM_MOD_STAT[b.value1];
    if (b.type === ITEM_BONUS_MOD_ITEM_STAT && st) (out[b.bonusId] ??= []).push(st);
  }
  return out;
}
