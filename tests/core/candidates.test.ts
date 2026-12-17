import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { wishlistCandidates, bagCandidates, equippedRating, catalystChargesFrom } from '../../src/core/candidates';
import { itemRating } from '../../src/core/itemRating';
import type { ItemDef, SeasonData, SpecDef } from '../../src/core/types';
import type { SimcItem, SimcProfile } from '../../src/core/simc';

const mini = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;

const LEVELS = [280, 290, 295, 300];
function mkData(): SeasonData {
  const d = structuredClone(mini);
  for (const l of LEVELS) {
    d.scaling.budget[l] = { ...d.scaling.budget[280] };
    d.scaling.crMultiplier[l] = { ...d.scaling.crMultiplier[280] };
  }
  const item = (o: Partial<ItemDef> & { id: number; name: string; slot: ItemDef['slot'] }): ItemDef => ({
    armorType: null, weaponType: null, primaryStats: [], alloc: {}, sockets: 0, uniqueGroup: null, embellished: false,
    tierSetId: null, sources: [{ kind: 'raid', name: 'R', maxIlvl: 300 }], crafted: false, specIds: null, mainHandOnly: false, ...o,
  });
  d.items.push(
    item({ id: 1004, name: 'Cloth Chest', slot: 'chest', armorType: 'cloth', primaryStats: ['int'], alloc: { crit: 6000, vers: 3000 } }),
    item({ id: 1005, name: 'Plate Chest', slot: 'chest', armorType: 'plate', primaryStats: ['str'], alloc: { crit: 6000 } }),
    item({ id: 1006, name: 'Trinket', slot: 'trinket', alloc: { haste: 5000 }, specIds: [999] }),
    item({ id: 1007, name: 'Cloth Dungeon Cloak', slot: 'back', armorType: 'cloth', alloc: { mastery: 4000 },
      sources: [{ kind: 'dungeon', name: 'D', maxIlvl: 290, vaultIlvl: 300 }] }),
    item({ id: 1009, name: 'Plain Sword', slot: 'main_hand', weaponType: 'sword_1h', primaryStats: ['str'], alloc: { crit: 3000, haste: 2000 }, mainHandOnly: true }),
    item({ id: 1008, name: 'Real Tier Chest', slot: 'chest', armorType: 'cloth', primaryStats: ['int'], alloc: { crit: 6000 }, tierSetId: 77 }),
  );
  d.specs.push({
    ...d.specs[0], id: 62, classId: 8, className: 'Mage', name: 'Arcane', armorType: 'cloth', primaryStat: 'int',
    weapons: { twoHand: false, dualWield: false, titansGrip: false, offHandTypes: ['held_in_off_hand'], mainHandTypes: ['staff', 'sword_1h'] },
  });
  d.catalyst.byClass[8] = {
    chest: { itemId: 5001, name: 'Mage Tier Chest', alloc: { crit: 1 }, isTier: true },
    head: { itemId: 5002, name: 'Mage Tier Helm', alloc: { crit: 1 }, isTier: true },
  };
  d.items.find((i) => i.id === 1001)!.armorType = 'cloth';
  d.items.find((i) => i.id === 1001)!.primaryStats = ['int'];
  return d;
}
const data = mkData();
const mage = data.specs.find((s) => s.id === 62)!;
const fury = data.specs.find((s) => s.id === 72)!;
const names = (cs: { name: string }[]) => cs.map((c) => c.name);

describe('wishlistCandidates', () => {
  it('excludes plate for a cloth spec and wrong primary stat', () => {
    const { candidates } = wishlistCandidates(data, mage, { level: 300, countVault: true });
    expect(names(candidates)).toContain('Cloth Chest');
    expect(names(candidates)).not.toContain('Plate Chest');
  });

  it('caps by maxIlvl without vault, vaultIlvl with vault, and labels the vault', () => {
    const a = wishlistCandidates(data, mage, { level: 300, countVault: false }).candidates.find((c) => c.itemId === 1007)!;
    expect(a.ilvl).toBe(290);
    expect(a.sourceLabel).not.toMatch(/Great Vault/);
    const b = wishlistCandidates(data, mage, { level: 300, countVault: true }).candidates.find((c) => c.itemId === 1007)!;
    expect(b.ilvl).toBe(300);
    expect(b.sourceLabel).toMatch(/Great Vault/);
    const c = wishlistCandidates(data, mage, { level: 295, countVault: true }).candidates.find((x) => x.itemId === 1007)!;
    expect(c.ilvl).toBe(295);
  });

  it('crafted item gives 6 candidates with distinct stat pairs', () => {
    const { candidates } = wishlistCandidates(data, fury, { level: 300, countVault: true });
    const sw = candidates.filter((c) => c.itemId === 1003);
    expect(sw).toHaveLength(6);
    expect(new Set(sw.map((c) => c.craftedStats!.join('-'))).size).toBe(6);
    expect(new Set(sw.map((c) => c.id)).size).toBe(6);
    expect(sw[0].ilvl).toBe(295);
    const nonZero = Object.values(sw[0].rating).filter((v) => v > 0);
    expect(nonZero).toHaveLength(2);
    expect(sw[0].mainHandOnly).toBe(true);
  });

  it('chest gets a catalysed tier twin with identical rating, ring gets none', () => {
    const { candidates } = wishlistCandidates(data, mage, { level: 300, countVault: true });
    const chest = candidates.filter((c) => c.name === 'Cloth Chest' && !c.catalyzed);
    const twins = candidates.filter((c) => c.catalyzed && c.slot === 'chest');
    expect(chest).toHaveLength(1);
    expect(twins).toHaveLength(1);
    expect(twins[0].rating).toEqual(chest[0].rating);
    expect(twins[0].isTier).toBe(true);
    expect(twins[0].itemId).toBe(chest[0].itemId);
    expect(twins[0].name).toBe(chest[0].name);
    expect(twins[0].sourceLabel).toBe(chest[0].sourceLabel);
    expect(twins[0].baseId).toBe(chest[0].baseId);
    expect(twins[0].id).not.toBe(chest[0].id);
    expect(chest[0].isTier).toBe(false);
    expect(candidates.some((c) => c.catalyzed && c.slot === 'finger')).toBe(false);
  });

  it('real tier items get no twin and isTier true', () => {
    const { candidates } = wishlistCandidates(data, mage, { level: 300, countVault: true });
    const t = candidates.filter((c) => c.itemId === 1008);
    expect(t).toHaveLength(1);
    expect(t[0].isTier).toBe(true);
    expect(t[0].catalyzed).toBe(false);
  });

  it('respects specIds (also for trinkets) and counts skipped unknown ilvls', () => {
    expect(wishlistCandidates(data, mage, { level: 300, countVault: true }).candidates.some((c) => c.itemId === 1006)).toBe(false);
    const r = wishlistCandidates(data, mage, { level: 123, countVault: true });
    expect(r.candidates).toHaveLength(0);
    expect(r.skipped).toBeGreaterThan(0);
  });

  it('sockets: own sockets and addable socket only without a socket', () => {
    const { candidates } = wishlistCandidates(data, mage, { level: 300, countVault: true });
    const ring = candidates.find((c) => c.itemId === 1002)!;
    expect(ring.sockets).toBe(1);
    expect(ring.canAddSocket).toBe(false);
    const helm = candidates.find((c) => c.itemId === 1001)!;
    expect(helm.sockets).toBe(0);
    expect(helm.canAddSocket).toBe(true);
  });

  it('candidate ids are unique and stable', () => {
    const a = wishlistCandidates(data, fury, { level: 300, countVault: true }).candidates.map((c) => c.id);
    const b = wishlistCandidates(data, fury, { level: 300, countVault: true }).candidates.map((c) => c.id);
    expect(new Set(a).size).toBe(a.length);
    expect(a).toEqual(b);
  });
});

const sItem = (o: Partial<SimcItem> & { itemId: number }): SimcItem => ({
  position: 'bag', slot: 'chest', ilvl: 290, name: 'x', bonusIds: [], gemIds: [], enchantId: null, ...o,
});
const profile = (o: Partial<SimcProfile> = {}): SimcProfile => ({
  className: 'mage', specName: 'arcane', race: 'human', level: 90, talents: null, equipped: [], bags: [], warnings: [],
  catalystCurrencies: {}, ...o,
});

describe('bagCandidates', () => {
  it('ignores unknown, unusable, unknown-ilvl items and keeps the rest', () => {
    const p = profile({
      equipped: [sItem({ itemId: 1004, slot: 'chest', position: 'chest', name: 'Cloth Chest' })],
      bags: [
        sItem({ itemId: 999999, name: 'Mystery' }),
        sItem({ itemId: 1005, name: 'Plate Chest' }),
        sItem({ itemId: 1001, slot: 'head', ilvl: 0, name: 'Test Helm' }),
        sItem({ itemId: 1001, slot: 'head', ilvl: 123, name: 'Test Helm' }),
      ],
    });
    const r = bagCandidates(data, mage, p);
    expect(r.ignored.map((i) => i.reason)).toEqual(['unknown_item', 'not_usable', 'unknown_ilvl', 'unknown_ilvl']);
    expect(r.candidates.filter((c) => !c.catalyzed).map((c) => c.itemId)).toEqual([1004]);
    expect(r.candidates[0].ilvl).toBe(290);
  });

  it('two copies of a unique item: distinct ids and baseIds, shared uniqueGroup', () => {
    const p = profile({ bags: [sItem({ itemId: 1002, slot: 'finger' }), sItem({ itemId: 1002, slot: 'finger' })] });
    const { candidates } = bagCandidates(data, mage, p);
    expect(candidates).toHaveLength(2);
    expect(candidates[0].id).not.toBe(candidates[1].id);
    expect(candidates[0].baseId).not.toBe(candidates[1].baseId);
    expect(candidates[0].uniqueGroup).toBe('item:1002');
    expect(candidates[1].uniqueGroup).toBe('item:1002');
  });

  it('catalyst twin in bags, same rating, same baseId', () => {
    const { candidates } = bagCandidates(data, mage, profile({ bags: [sItem({ itemId: 1004 })] }));
    expect(candidates).toHaveLength(2);
    const [orig, twin] = candidates;
    expect(twin.catalyzed).toBe(true);
    expect(twin.isTier).toBe(true);
    expect(twin.rating).toEqual(orig.rating);
    expect(twin.baseId).toBe(orig.baseId);
    expect(orig.rating).toEqual(itemRating({ crit: 6000, vers: 3000 }, 'chest', 290, data.scaling));
  });

  it('sockets use gem ids; trinkets ignore specIds; weapon slot from ItemDef', () => {
    const p = profile({ bags: [
      sItem({ itemId: 1001, slot: 'head', gemIds: [2001, 2001] }),
      sItem({ itemId: 1006, slot: 'trinket' }),
    ] });
    const { candidates, ignored } = bagCandidates(data, mage, p);
    expect(ignored).toEqual([]);
    expect(candidates.find((c) => c.itemId === 1001)!.sockets).toBe(2);
    expect(candidates.find((c) => c.itemId === 1001)!.canAddSocket).toBe(false);
    expect(candidates.some((c) => c.itemId === 1006)).toBe(true);
  });

  it('weapon dropped as main_hand position uses the ItemDef slot and weapon rules', () => {
    const p = profile({ bags: [sItem({ itemId: 1009, slot: 'off_hand', position: 'off_hand', ilvl: 295 })] });
    const r = bagCandidates(data, fury, p);
    expect(r.candidates[0].slot).toBe('main_hand');
    expect(r.candidates[0].mainHandOnly).toBe(true);
  });

  it('crafted bag item: ignored without crafted_stats, built from the pair with it', () => {
    const bare = bagCandidates(data, fury, profile({ bags: [sItem({ itemId: 1003, slot: 'main_hand', ilvl: 295 })] }));
    expect(bare.ignored.map((i) => i.reason)).toEqual(['unknown_stats']);
    const r = bagCandidates(data, fury, profile({ bags: [sItem({ itemId: 1003, slot: 'main_hand', ilvl: 295, craftedStats: ['haste', 'vers'] })] }));
    expect(r.ignored).toEqual([]);
    expect(r.candidates).toHaveLength(1);
    expect(r.candidates[0].craftedStats).toEqual(['haste', 'vers']);
    expect(r.candidates[0].rating).toEqual(itemRating({ haste: 3500, vers: 3500 }, 'main_hand', 295, data.scaling));
  });
});

describe('equippedRating', () => {
  it('counts a crafted item through its crafted_stats pair', () => {
    const r = equippedRating(profile({ equipped: [sItem({ itemId: 1003, position: 'main_hand', slot: 'main_hand', ilvl: 295, craftedStats: ['crit', 'mastery'] })] }), data);
    expect(r.rating).toEqual(itemRating({ crit: 3500, mastery: 3500 }, 'main_hand', 295, data.scaling));
    expect(r.ignored).toEqual([]);
  });

  it('sums items, gems and enchants and lists unknowns', () => {
    const p = profile({ equipped: [
      sItem({ itemId: 1004, position: 'chest', slot: 'chest', ilvl: 290, gemIds: [2001, 7777], enchantId: 3001 }),
      sItem({ itemId: 424242, position: 'head', slot: 'head' }),
      sItem({ itemId: 1002, position: 'finger1', slot: 'finger', ilvl: 0 }),
    ] });
    const r = equippedRating(p, data);
    const chest = itemRating({ crit: 6000, vers: 3000 }, 'chest', 290, data.scaling);
    expect(r.rating).toEqual({ crit: chest.crit + 20, haste: 30, mastery: 0, vers: chest.vers });
    expect(r.ignored.map((i) => i.reason).sort()).toEqual(['unknown_gem', 'unknown_ilvl', 'unknown_item']);
  });
});

describe('catalystChargesFrom', () => {
  it('reads the season currency or null', () => {
    expect(catalystChargesFrom(profile({ catalystCurrencies: { 3465: 4 } }), data)).toBe(4);
    expect(catalystChargesFrom(profile({ catalystCurrencies: { 1: 4 } }), data)).toBeNull();
  });
});

describe('real season data', () => {
  const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
  it('cloth mage wishlist covers every slot, no plate, tier twins exist', () => {
    const sp: SpecDef = real.specs.find((s) => s.className === 'Mage')!;
    expect(sp.armorType).toBe('cloth');
    const { candidates } = wishlistCandidates(real, sp, { level: 340, countVault: true });
    const slots = new Set(candidates.map((c) => c.slot));
    for (const s of ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger', 'trinket'] as const) {
      expect(slots.has(s), s).toBe(true);
    }
    const byId = new Map(real.items.map((i) => [i.id, i]));
    expect(candidates.filter((c) => !c.catalyzed && byId.get(c.itemId)!.armorType === 'plate')).toEqual([]);
    for (const s of real.catalyst.tierSlots) expect(candidates.some((c) => c.catalyzed && c.slot === s), s).toBe(true);
    expect(new Set(candidates.map((c) => c.id)).size).toBe(candidates.length);
  });
});

describe('candidate source kind', () => {
  it('wishlist: the source kind, or vault; bag: bag', () => {
    const d = structuredClone(data);
    d.items.find((x) => x.id === 1003)!.sources = [{ kind: 'crafted', name: 'Crafting', maxIlvl: 300 }];
    expect(wishlistCandidates(d, fury, { level: 300, countVault: true }).candidates.find((c) => c.itemId === 1003)!.sourceKind).toBe('crafted');
    expect(wishlistCandidates(d, mage, { level: 300, countVault: true }).candidates.find((c) => c.itemId === 1007)!.sourceKind).toBe('vault');
    expect(wishlistCandidates(d, mage, { level: 300, countVault: false }).candidates.find((c) => c.itemId === 1007)!.sourceKind).toBe('dungeon');
    const b = bagCandidates(d, fury, profile({ bags: [sItem({ itemId: 1003, slot: 'main_hand', ilvl: 295, craftedStats: ['haste', 'vers'] })] })).candidates;
    expect(b[0].sourceKind).toBe('bag');
  });
});
