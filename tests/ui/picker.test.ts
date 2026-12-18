import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { addLock, pickerCandidates, pickerOptions, variantControls, variantLock } from '../../src/ui/picker';
import { defaultInputs } from '../../src/ui/state';
import { cand, spec } from '../solver/fixtures';
import type { SeasonData, Stat } from '../../src/core/types';

const data = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const twin = (id: string, slot: Parameters<typeof cand>[1], o = {}) => cand(`${id}~cat`, slot, {}, { baseId: id, catalyzed: true, isTier: true, ...o });

describe('pickerOptions', () => {
  it('lists only items that fit slot and spec', () => {
    const cs = [cand('w:1', 'head', {}, { name: 'Helm' }), cand('w:2', 'chest', {}, { name: 'Chest' }),
      cand('w:3', 'two_hand', {}, { name: 'Greatsword' })];
    expect(pickerOptions(cs, spec(), 'head', '').map((o) => o.name)).toEqual(['Helm']);
    // The fixture spec cannot use two-handers.
    expect(pickerOptions(cs, spec(), 'main_hand', '')).toEqual([]);
    expect(pickerOptions(cs, spec({ weapons: { ...spec().weapons, twoHand: true, mainHandTypes: ['sword_2h'] } }), 'main_hand', '')
      .map((o) => [o.name, o.twoHand])).toEqual([['Greatsword', true]]);
  });
  it('one row per physical item', () => {
    const pairs = [['crit', 'haste'], ['crit', 'mastery'], ['crit', 'vers'], ['haste', 'mastery'], ['haste', 'vers'], ['mastery', 'vers']] as const;
    const cs = pairs.flatMap(([a, b]) => [
      cand(`w:4:${a}-${b}`, 'legs', {}, { name: 'Woven Legs', baseId: `w:4:${a}-${b}`, craftedStats: [a, b] }),
      twin(`w:4:${a}-${b}`, 'legs', { name: 'Woven Legs', craftedStats: [a, b] }),
    ]);
    const opts = pickerOptions(cs, spec(), 'legs', '');
    expect(opts).toHaveLength(1);
    expect(opts[0]).toMatchObject({ key: 'w:4', name: 'Woven Legs', canCatalyse: true });
    expect(opts[0].pairs).toHaveLength(6);
  });
  it('search filters by name, case-insensitive', () => {
    const cs = [cand('w:1', 'back', {}, { name: 'Cloth Dungeon Cloak' }), cand('w:2', 'back', {}, { name: 'Drape' })];
    expect(pickerOptions(cs, spec(), 'back', 'CLOAK').map((o) => o.name)).toEqual(['Cloth Dungeon Cloak']);
  });
  it('caps the list at 50 rows', () => {
    const cs = Array.from({ length: 70 }, (_, i) => cand(`w:${i + 1}`, 'neck', {}, { name: `Neck ${i}` }));
    expect(pickerOptions(cs, spec(), 'neck', '')).toHaveLength(50);
  });
});

describe('pickerCandidates', () => {
  it('no spec gives no candidates', () => {
    expect(pickerCandidates(defaultInputs(), data, null)).toEqual([]);
  });
  it('wishlist mode gives the season candidates for the spec', () => {
    const names = pickerCandidates({ ...defaultInputs(), specId: 72, level: 280 }, data, null).map((c) => c.name);
    expect(names).toContain('Test Helm');
  });
  it('bags mode without an export gives none', () => {
    expect(pickerCandidates({ ...defaultInputs(), specId: 72, mode: 'bag' }, data, null)).toEqual([]);
  });
});

describe('addLock', () => {
  it('puts a trinket into the first free position', () => {
    expect(addLock({}, 'trinket', 'w:7*', false).locked).toEqual({ trinket1: 'w:7*' });
    expect(addLock({ trinket1: 'w:5' }, 'trinket', 'w:7*', false).locked).toEqual({ trinket1: 'w:5', trinket2: 'w:7*' });
  });
  it('replaces trinket2 when both are taken', () => {
    expect(addLock({ trinket1: 'w:5', trinket2: 'w:6' }, 'trinket', 'w:7*', false).locked).toEqual({ trinket1: 'w:5', trinket2: 'w:7*' });
  });
  it('picking an item again replaces its earlier lock', () => {
    expect(addLock({ trinket1: 'w:7:crit-haste' }, 'trinket', 'w:7*', false).locked).toEqual({ trinket1: 'w:7*' });
  });
  it('other slots replace the lock in that position', () => {
    expect(addLock({ head: 'w:1' }, 'head', 'w:2*', false).locked).toEqual({ head: 'w:2*' });
  });
  it('two-hander clears the off-hand lock', () => {
    expect(addLock({ off_hand: 'w:9' }, 'main_hand', 'w:3*', true)).toEqual({ locked: { main_hand: 'w:3*' }, clearedOffHand: true });
    expect(addLock({ off_hand: 'w:9' }, 'main_hand', 'w:3*', false)).toEqual({ locked: { off_hand: 'w:9', main_hand: 'w:3*' }, clearedOffHand: false });
  });
});

describe('variantLock', () => {
  it('builds exact ids', () => {
    expect(variantLock('w:4', null, null)).toBe('w:4*');
    expect(variantLock('w:4', ['crit', 'haste'], true)).toBe('w:4:crit-haste~cat');
    expect(variantLock('w:4', ['crit', 'haste'], null)).toBe('w:4:crit-haste*');
    expect(variantLock('w:4', null, false)).toBe('w:4');
    expect(variantLock('b:2', null, true)).toBe('b:2~cat');
  });
});

describe('fixes from the branch review', () => {
  it('Titan\'s Grip keeps the off-hand lock when a two-hander goes in the main hand', () => {
    expect(addLock({ off_hand: 'w:9*' }, 'main_hand', 'w:3*', true, true)).toEqual({ locked: { off_hand: 'w:9*', main_hand: 'w:3*' }, clearedOffHand: false });
  });
  it('a crafted catalysable item offers the catalyst choice only once its stats are fixed', () => {
    const opt = { key: 'w:4', name: 'x', icon: '', quality: 4, ilvl: 1, source: '', twoHand: false,
      pairs: [['crit', 'haste'], ['crit', 'vers']] as [Stat, Stat][], canCatalyse: true };
    expect(variantControls(opt, 'wishlist', null)).toEqual({ stats: true, catalyst: false });
    expect(variantControls(opt, 'wishlist', ['crit', 'haste'])).toEqual({ stats: true, catalyst: true });
    expect(variantControls({ ...opt, pairs: [] }, 'wishlist', null)).toEqual({ stats: false, catalyst: true });
    expect(variantControls(opt, 'bag', null)).toEqual({ stats: false, catalyst: true });
  });
});
