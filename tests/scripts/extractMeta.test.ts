import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMythicstats, parseMurlok, weaponMetaFrom, type MetaRows } from '../../scripts/data/extract-meta';
import type { ItemDef, SeasonData } from '../../src/core/types';

const fixture = (name: string) => readFileSync(`tests/fixtures/meta/${name}`, 'utf8');
const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;

describe('parseMythicstats', () => {
  it('reads item ids and shares of the main-hand and off-hand boxes', () => {
    const rows = parseMythicstats(fixture('mythicstats-holy-paladin.html'))!;
    expect(rows.mainHand[0]).toEqual({ id: 268211, weight: 0.895 });
    expect(rows.offHand[0]).toEqual({ id: 268196, weight: 0.556 });
    expect(rows.mainHand).toHaveLength(4);
    expect(rows.offHand).toHaveLength(8);
  });
  it('null on a page without gear boxes', () => {
    expect(parseMythicstats('<html></html>')).toBeNull();
  });
});

describe('parseMurlok', () => {
  it('reads item ids and player counts of the Main Hand and Off Hand lists', () => {
    const rows = parseMurlok(fixture('murlok-holy-paladin.html'))!;
    expect(rows.mainHand.map((r) => r.weight)).toEqual([38, 10, 2]);
    expect(rows.mainHand[0].id).toBe(268211);
    expect(rows.offHand).toContainEqual({ id: 237831, weight: 3 });
  });
  it('null on a page without gear lists', () => {
    expect(parseMurlok('<html></html>')).toBeNull();
  });
});

describe('weaponMetaFrom', () => {
  it('Holy Paladin: one-handers and shields only', () => {
    const m = weaponMetaFrom(parseMythicstats(fixture('mythicstats-holy-paladin.html'))!, data.items, false, 'mythicstats', '2026-12-18')!;
    expect(m.source).toBe('mythicstats');
    expect(m.date).toBe('2026-12-18');
    expect(m.mainHand.one_hand).toBeCloseTo(1, 1);
    expect(m.mainHand.two_hand ?? 0).toBe(0);
    expect(m.offHand.shield).toBeCloseTo(1, 1);
    expect(m.offHand.held ?? 0).toBe(0);
  });
  it('off-hand shares are over all players: row share times one-hander share', () => {
    const items = [
      { id: 1, slot: 'two_hand', weaponType: 'sword_2h' }, { id: 2, slot: 'main_hand', weaponType: 'sword_1h' },
      { id: 3, slot: 'off_hand', weaponType: 'held_in_off_hand' }, { id: 4, slot: 'off_hand', weaponType: 'shield' },
    ] as ItemDef[];
    const rows: MetaRows = { mainHand: [{ id: 1, weight: 30 }, { id: 2, weight: 10 }, { id: 99, weight: 50 }], offHand: [{ id: 3, weight: 10 }, { id: 4, weight: 30 }] };
    const m = weaponMetaFrom(rows, items, false, 'murlok', 'd')!;
    expect(m.mainHand).toEqual({ two_hand: 0.75, one_hand: 0.25 });
    expect(m.offHand.held).toBeCloseTo(0.0625, 9);
    expect(m.offHand.shield).toBeCloseTo(0.1875, 9);
  });
  it("Titan's Grip: a two-hander in the off-hand row is a weapon", () => {
    const items = [{ id: 1, slot: 'two_hand', weaponType: 'axe_2h' }, { id: 2, slot: 'two_hand', weaponType: 'sword_2h' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 1 }], offHand: [{ id: 2, weight: 1 }] }, items, true, 'mythicstats', 'd')!;
    expect(m.mainHand).toEqual({ two_hand: 1 });
    expect(m.offHand).toEqual({ weapon: 1 });
  });
  it('a 1% off-hand row of a two-hander spec stays 1%, not 100%', () => {
    const items = [{ id: 1, slot: 'two_hand', weaponType: 'staff' }, { id: 2, slot: 'main_hand', weaponType: 'fist' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 0.99 }, { id: 2, weight: 0.01 }], offHand: [{ id: 2, weight: 1 }] }, items, false, 'mythicstats', 'd')!;
    expect(m.offHand.weapon).toBeCloseTo(0.01, 6);
  });
  it('a one-hander in the off-hand row is a weapon (dual wield)', () => {
    const items = [{ id: 1, slot: 'main_hand', weaponType: 'dagger' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 1 }], offHand: [{ id: 1, weight: 1 }] }, items, false, 'mythicstats', 'd')!;
    expect(m.offHand).toEqual({ weapon: 1 });
  });
  it('null when no row matches a known item', () => {
    expect(weaponMetaFrom({ mainHand: [{ id: 99, weight: 1 }], offHand: [] }, [], false, 'mythicstats', 'd')).toBeNull();
  });
});

describe('fetchWeaponMeta', () => {
  const holy = data.specs.find((s) => s.id === 65)!;
  const bm = data.specs.find((s) => s.name === 'Beast Mastery')!;
  it('page addresses from class and spec names', async () => {
    const { metaUrls } = await import('../../scripts/data/extract-meta');
    expect(metaUrls(holy)).toEqual({ mythicstats: 'https://mythicstats.com/spec/holy-paladin', murlok: 'https://murlok.io/paladin/holy/m+' });
    expect(metaUrls(bm).mythicstats).toBe('https://mythicstats.com/spec/beast-mastery-hunter');
    expect(metaUrls(bm).murlok).toBe('https://murlok.io/hunter/beast-mastery/m+');
  });
  it('mythicstats first; murlok when mythicstats fails; null when both fail', async () => {
    const { fetchWeaponMeta } = await import('../../scripts/data/extract-meta');
    const ms = fixture('mythicstats-holy-paladin.html'), mu = fixture('murlok-holy-paladin.html');
    const fail = async () => { throw new Error('HTTP 503'); };
    expect((await fetchWeaponMeta(holy, data.items, async (url) => (url.includes('mythicstats') ? ms : mu), 'd'))!.source).toBe('mythicstats');
    expect((await fetchWeaponMeta(holy, data.items, async (url) => (url.includes('mythicstats') ? fail() : mu), 'd'))!.source).toBe('murlok');
    expect((await fetchWeaponMeta(holy, data.items, async (url) => (url.includes('mythicstats') ? '<html></html>' : mu), 'd'))!.source).toBe('murlok');
    expect(await fetchWeaponMeta(holy, data.items, fail, 'd')).toBeNull();
  });
});
