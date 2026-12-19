import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fetchMeta, parseMythicstats, parseMurlok, trinketMetaFrom, weaponMetaFrom, type MetaRows } from '../../scripts/data/extract-meta';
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
    const rows: MetaRows = { mainHand: [{ id: 1, weight: 30 }, { id: 2, weight: 10 }, { id: 99, weight: 50 }], offHand: [{ id: 3, weight: 10 }, { id: 4, weight: 30 }], trinkets: [] };
    const m = weaponMetaFrom(rows, items, false, 'murlok', 'd')!;
    expect(m.mainHand).toEqual({ two_hand: 0.75, one_hand: 0.25 });
    expect(m.offHand.held).toBeCloseTo(0.0625, 9);
    expect(m.offHand.shield).toBeCloseTo(0.1875, 9);
  });
  it("Titan's Grip: a two-hander in the off-hand row is a weapon", () => {
    const items = [{ id: 1, slot: 'two_hand', weaponType: 'axe_2h' }, { id: 2, slot: 'two_hand', weaponType: 'sword_2h' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 1 }], offHand: [{ id: 2, weight: 1 }], trinkets: [] }, items, true, 'mythicstats', 'd')!;
    expect(m.mainHand).toEqual({ two_hand: 1 });
    expect(m.offHand).toEqual({ weapon: 1 });
  });
  it('a 1% off-hand row of a two-hander spec stays 1%, not 100%', () => {
    const items = [{ id: 1, slot: 'two_hand', weaponType: 'staff' }, { id: 2, slot: 'main_hand', weaponType: 'fist' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 0.99 }, { id: 2, weight: 0.01 }], offHand: [{ id: 2, weight: 1 }], trinkets: [] }, items, false, 'mythicstats', 'd')!;
    expect(m.offHand.weapon).toBeCloseTo(0.01, 6);
  });
  it('a one-hander in the off-hand row is a weapon (dual wield)', () => {
    const items = [{ id: 1, slot: 'main_hand', weaponType: 'dagger' }] as ItemDef[];
    const m = weaponMetaFrom({ mainHand: [{ id: 1, weight: 1 }], offHand: [{ id: 1, weight: 1 }], trinkets: [] }, items, false, 'mythicstats', 'd')!;
    expect(m.offHand).toEqual({ weapon: 1 });
  });
  it('null when no row matches a known item', () => {
    expect(weaponMetaFrom({ mainHand: [{ id: 99, weight: 1 }], offHand: [], trinkets: [] }, [], false, 'mythicstats', 'd')).toBeNull();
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

describe('trinket meta', () => {
  it('mythicstats: the trinket box gives each trinket its share of players', () => {
    const rows = parseMythicstats(fixture('mythicstats-holy-paladin-trinkets.html'))!;
    expect(rows.trinkets.slice(0, 3)).toEqual([{ id: 270171, weight: 0.924 }, { id: 270162, weight: 0.785 }, { id: 250255, weight: 0.22 }]);
    const m = trinketMetaFrom(rows, data.items, 'mythicstats', '2026-12-19')!;
    expect(m).toMatchObject({ source: 'mythicstats', date: '2026-12-19' });
    expect(m.shares[270171]).toBeCloseTo(0.924, 6);
    expect(m.shares[270162]).toBeCloseTo(0.785, 6);
  });

  it('murlok: player counts become shares of players (each wears two trinkets)', () => {
    const rows = parseMurlok(fixture('murlok-holy-paladin-trinkets.html'))!;
    expect(rows.trinkets[0]).toEqual({ id: 270162, weight: 47 });
    const players = rows.trinkets.reduce((s, r) => s + r.weight, 0) / 2;
    const m = trinketMetaFrom(rows, data.items, 'murlok', 'd')!;
    expect(m.shares[270162]).toBeCloseTo(47 / players, 6);
  });

  it('skips rows that are not trinkets of the season data; null when none is', () => {
    const items = [{ id: 1, slot: 'trinket' }, { id: 2, slot: 'neck' }] as ItemDef[];
    const m = trinketMetaFrom({ mainHand: [], offHand: [], trinkets: [{ id: 1, weight: 0.5 }, { id: 2, weight: 0.9 }, { id: 3, weight: 0.9 }] }, items, 'mythicstats', 'd')!;
    expect(m.shares).toEqual({ 1: 0.5 });
    expect(trinketMetaFrom({ mainHand: [], offHand: [], trinkets: [{ id: 3, weight: 1 }] }, items, 'mythicstats', 'd')).toBeNull();
  });

  it('fetchMeta reads weapons and trinkets from the same page, and falls back per part', async () => {
    const holy = data.specs.find((s) => s.id === 65)!;
    const page = fixture('mythicstats-holy-paladin.html') + fixture('mythicstats-holy-paladin-trinkets.html');
    const both = await fetchMeta(holy, data.items, async (u) => (u.includes('mythicstats') ? page : ''), 'd');
    expect(both.weapon?.source).toBe('mythicstats');
    expect(both.trinkets?.source).toBe('mythicstats');
    // mythicstats has weapons only: trinkets come from murlok.
    const mixed = await fetchMeta(holy, data.items, async (u) => (u.includes('mythicstats') ? fixture('mythicstats-holy-paladin.html') : fixture('murlok-holy-paladin-trinkets.html')), 'd');
    expect(mixed.weapon?.source).toBe('mythicstats');
    expect(mixed.trinkets?.source).toBe('murlok');
    const none = await fetchMeta(holy, data.items, async () => { throw new Error('down'); }, 'd');
    expect(none).toEqual({ weapon: null, trinkets: null });
  });
});
