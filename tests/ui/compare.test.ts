import { describe, it, expect } from 'vitest';
import { compareGear } from '../../src/ui/compare';
import type { SimcItem, SimcProfile } from '../../src/core/simc';
import type { Candidate, Pick, SolveResult } from '../../src/solver/model';
import type { ItemDef, Position, SeasonData, Slot } from '../../src/core/types';
import { cand } from '../solver/fixtures';

const def = (id: number, name: string, slot: Slot, o: Partial<ItemDef> = {}): ItemDef => ({
  id, name, slot, icon: `icon_${id}`, quality: 4, armorType: null, weaponType: null, primaryStats: [], alloc: {}, sockets: 0, uniqueGroup: null,
  embellished: false, tierSetId: null, sources: [], crafted: false, specIds: null, mainHandOnly: false, ...o,
});
const data = {
  items: [def(1, 'Helm', 'head'), def(2, 'Ring A', 'finger'), def(3, 'Ring B', 'finger'), def(4, 'Woven Legs', 'legs', { crafted: true }),
    def(5, 'Cloak', 'back'), def(6, 'Tier Cloak', 'back', { tierSetId: 7, icon: 'icon_tier' }), def(8, 'Sword', 'main_hand')],
  craftedStatBonuses: {},
  gems: [{ id: 50, name: 'Deadly Gem', rating: { crit: 40 }, uniqueLimit: null }],
  enchants: [{ id: 60, name: 'Head Enchant', slot: 'head', rating: { vers: 10 } }],
  scaling: { budget: {}, crMultiplier: {} },
} as unknown as SeasonData;

const worn = (position: Position, itemId: number, ilvl: number, o: Partial<SimcItem> = {}): SimcItem =>
  ({ position, slot: position.replace(/\d$/, '') as Slot, itemId, ilvl, name: '', bonusIds: [], gemIds: [], enchantId: null, ...o });
const profile = (equipped: SimcItem[]): SimcProfile =>
  ({ className: 'x', specName: 'y', race: 'r', level: 90, talents: null, equipped, bags: [], warnings: [], catalystCurrencies: {} });
const pk = (c: Candidate): Pick => ({ candidate: c, gems: [], addedSocket: false, enchant: null });
const result = (picks: Partial<Record<Position, Candidate>>): SolveResult => ({
  status: 'optimal', picks: Object.fromEntries(Object.entries(picks).map(([p, c]) => [p, pk(c!)])) as SolveResult['picks'],
  flask: null, food: null, percents: { noBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 }, withBuffs: { crit: 0, haste: 0, mastery: 0, vers: 0 } },
  deviation: {}, catalystUsed: 0, avgIlvl: 0,
});
const w = (id: string, itemId: number, slot: Slot, ilvl: number, o: Partial<Candidate> = {}) => cand(id, slot, {}, { itemId, ilvl, name: `#${itemId}`, ...o });
const at = (rows: ReturnType<typeof compareGear>, pos: Position) => rows.find((r) => r.pos === pos)!;

describe('compareGear', () => {
  it('same item same level is keep', () => {
    const r = compareGear(profile([worn('head', 1, 289)]), result({ head: w('w:1', 1, 'head', 289) }), data, 'wishlist');
    expect(at(r, 'head')).toMatchObject({ status: 'keep', ownHigher: null, now: { name: 'Helm', icon: 'icon_1', ilvl: 289 }, next: { ilvl: 289 } });
  });
  it('same item higher target level is upgrade', () => {
    const r = compareGear(profile([worn('head', 1, 276)]), result({ head: w('w:1', 1, 'head', 289) }), data, 'wishlist');
    expect(at(r, 'head').status).toBe('upgrade');
  });
  it('worn above target level is keep with ownHigher', () => {
    const r = compareGear(profile([worn('head', 1, 295)]), result({ head: w('w:1', 1, 'head', 289) }), data, 'wishlist');
    expect(at(r, 'head')).toMatchObject({ status: 'keep', ownHigher: 295 });
  });
  it('catalysed twin of worn plain item is catalyse', () => {
    const r = compareGear(profile([worn('back', 5, 289)]), result({ back: w('w:5~cat', 5, 'back', 289, { catalyzed: true, isTier: true }) }), data, 'wishlist');
    expect(at(r, 'back').status).toBe('catalyse');
  });
  it('already catalysed worn piece kept as twin is keep', () => {
    const r = compareGear(profile([worn('back', 6, 289, { statsFrom: 5 })]),
      result({ back: w('w:5~cat', 5, 'back', 289, { catalyzed: true, isTier: true }) }), data, 'wishlist');
    expect(at(r, 'back')).toMatchObject({ status: 'keep', now: { name: 'Tier Cloak', icon: 'icon_tier' } });
  });
  it('different crafted pair is replace, same pair (any order) is keep', () => {
    const p = profile([worn('legs', 4, 289, { craftedStats: ['haste', 'crit'] })]);
    expect(at(compareGear(p, result({ legs: w('w:4:crit-mastery', 4, 'legs', 289, { craftedStats: ['crit', 'mastery'] }) }), data, 'wishlist'), 'legs').status).toBe('replace');
    expect(at(compareGear(p, result({ legs: w('w:4:crit-haste', 4, 'legs', 289, { craftedStats: ['crit', 'haste'] }) }), data, 'wishlist'), 'legs').status).toBe('keep');
  });
  it('different item is replace', () => {
    const r = compareGear(profile([worn('head', 1, 289)]), result({ head: w('w:9', 9, 'head', 289) }), data, 'wishlist');
    expect(at(r, 'head').status).toBe('replace');
  });
  it('ring moved between slots is keep', () => {
    const r = compareGear(profile([worn('finger1', 2, 289), worn('finger2', 3, 289)]),
      result({ finger1: w('w:3', 3, 'finger', 289), finger2: w('w:2', 2, 'finger', 289) }), data, 'wishlist');
    expect(at(r, 'finger1')).toMatchObject({ status: 'keep', now: { name: 'Ring B' } });
    expect(at(r, 'finger2')).toMatchObject({ status: 'keep', now: { name: 'Ring A' } });
  });
  it('one ring kept, the other replaced', () => {
    const r = compareGear(profile([worn('finger1', 2, 289), worn('finger2', 3, 289)]),
      result({ finger1: w('w:9', 9, 'finger', 289), finger2: w('w:2', 2, 'finger', 289) }), data, 'wishlist');
    expect(at(r, 'finger2')).toMatchObject({ status: 'keep', now: { name: 'Ring A' } });
    expect(at(r, 'finger1')).toMatchObject({ status: 'replace', now: { name: 'Ring B' } });
  });
  it('empty or unknown worn slot is replace', () => {
    const r = compareGear(profile([worn('neck', 4242, 289, { name: 'Mystery Chain' })]),
      result({ head: w('w:1', 1, 'head', 289), neck: w('w:9', 9, 'neck', 289) }), data, 'wishlist');
    expect(at(r, 'head')).toMatchObject({ status: 'replace', now: null });
    expect(at(r, 'neck')).toMatchObject({ status: 'replace', now: { name: 'Mystery Chain', icon: '', quality: 1 } });
  });
  it('bags mode keeps an equipped item by index', () => {
    const p = profile([worn('head', 1, 289), worn('back', 5, 289)]);
    const r = compareGear(p, result({ head: w('b:0', 1, 'head', 289), back: w('b:1~cat', 5, 'back', 289, { catalyzed: true }) }), data, 'bag');
    expect(at(r, 'head').status).toBe('keep');
    expect(at(r, 'back').status).toBe('catalyse');
  });
  it('doll order, off hand omitted when neither side has one', () => {
    const r = compareGear(profile([worn('main_hand', 8, 289)]), result({ main_hand: w('w:8', 8, 'main_hand', 289) }), data, 'wishlist');
    expect(r.map((x) => x.pos)).toEqual(['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
      'finger1', 'finger2', 'trinket1', 'trinket2', 'main_hand']);
    const r2 = compareGear(profile([worn('off_hand', 8, 289)]), result({}), data, 'wishlist');
    expect(at(r2, 'off_hand')).toMatchObject({ status: 'replace', next: null });
  });
});

describe('compareGear: tooltip data', () => {
  it('cells carry ratings, gems and enchant', () => {
    const c = w('w:1', 1, 'head', 289, { rating: { crit: 100, haste: 0, mastery: 0, vers: 50 }, sourceLabel: 'Raid: Boss', isTier: true });
    const res = result({ head: c });
    res.picks.head = { ...res.picks.head!, gems: [{ id: 50, name: 'Deadly Gem', rating: { crit: 40 }, uniqueLimit: null }],
      enchant: { id: 60, name: 'Head Enchant', slot: 'head', rating: { vers: 10 } } };
    const r = at(compareGear(profile([worn('head', 1, 276, { gemIds: [50], enchantId: 60 })]), res, data, 'wishlist'), 'head');
    expect(r.next).toMatchObject({ gems: ['Deadly Gem'], enchant: 'Head Enchant', source: 'Raid: Boss', tier: true,
      rating: { crit: 100, vers: 50 }, total: { crit: 140, haste: 0, mastery: 0, vers: 60 } });
    // No scaling for 276 in this stub: the worn item cannot be rated, its gem and enchant are still named.
    expect(r.now).toMatchObject({ gems: ['Deadly Gem'], enchant: 'Head Enchant', rating: null, total: null, source: null });
  });
  it('unknown worn item has no stat lines', () => {
    const r = at(compareGear(profile([worn('neck', 4242, 289)]), result({}), data, 'wishlist'), 'neck');
    expect(r.now).toMatchObject({ rating: null, total: null });
  });
});

describe('worn item quality', () => {
  it('a rare-table dungeon item worn at Champion level or above shows as epic', () => {
    const d = { ...data, items: [...data.items, def(9, 'Dungeon Helm', 'head', { quality: 3 })], tracks: [{ name: 'Champion', ilvls: [292, 295] }] } as unknown as SeasonData;
    expect(at(compareGear(profile([worn('head', 9, 321)]), result({}), d, 'wishlist'), 'head').now!.quality).toBe(4);
    expect(at(compareGear(profile([worn('head', 9, 282)]), result({}), d, 'wishlist'), 'head').now!.quality).toBe(3);
  });
});

describe('past-season items on the dolls', () => {
  it('a worn past-season item and a picked one are marked', () => {
    const d = { ...data, items: [...data.items, def(9, 'Old Ring', 'finger', { pastSeason: true })] } as SeasonData;
    const rows = compareGear(profile([worn('finger1', 9, 266)]), result({ finger1: w('b:0', 9, 'finger', 266, { pastSeason: true }), finger2: w('w:2', 2, 'finger', 300) }), d, 'bag');
    expect(at(rows, 'finger1').now?.pastSeason).toBe(true);
    expect(at(rows, 'finger1').next?.pastSeason).toBe(true);
    expect(at(rows, 'finger2').next?.pastSeason).toBe(false);
  });
});
