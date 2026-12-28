import { describe, it, expect } from 'vitest';
import { applyWeaponMeta, META_MIN_SHARE } from '../../src/core/weaponMeta';
import { cand, spec } from '../solver/fixtures';
import type { WeaponMeta } from '../../src/core/types';

const meta = (mainHand: WeaponMeta['mainHand'], offHand: WeaponMeta['offHand']): WeaponMeta => ({ source: 'mythicstats', date: 'd', mainHand, offHand });
const holy = (m?: WeaponMeta) => spec({
  weapons: { twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: ['sword_1h', 'sword_2h'], offHandTypes: ['shield', 'held_in_off_hand'] },
  weaponMeta: m,
});
const pool = () => [
  cand('HEAD', 'head'), cand('S', 'main_hand'), cand('T', 'two_hand'),
  cand('SH', 'off_hand'), cand('H', 'off_hand', {}, { weaponType: 'held_in_off_hand' }),
];
const ids = (cs: { id: string }[]) => cs.map((c) => c.id).sort();
const none = () => false;

describe('applyWeaponMeta', () => {
  it('Holy meta: one-hander and shield stay, the two-hander and held item go', () => {
    expect(ids(applyWeaponMeta(pool(), holy(meta({ one_hand: 1 }, { shield: 1 })), none))).toEqual(['HEAD', 'S', 'SH']);
  });
  it('a category under 10% is out, at 10% it is in', () => {
    expect(META_MIN_SHARE).toBe(0.1);
    expect(ids(applyWeaponMeta(pool(), holy(meta({ one_hand: 0.91, two_hand: 0.09 }, { shield: 0.9, held: 0.1 })), none))).toEqual(['H', 'HEAD', 'S', 'SH']);
  });
  it('a locked item stays even outside the meta', () => {
    expect(ids(applyWeaponMeta(pool(), holy(meta({ one_hand: 1 }, { shield: 1 })), (c) => c.id === 'H'))).toEqual(['H', 'HEAD', 'S', 'SH']);
  });
  it('meta two-handers only but none in the pool: the main hand keeps the game rules', () => {
    const cs = pool().filter((c) => c.id !== 'T');
    expect(ids(applyWeaponMeta(cs, holy(meta({ two_hand: 1 }, {})), none))).toEqual(['H', 'HEAD', 'S', 'SH']);
  });
  it('meta two-handers only: off hands go, since the two-hander fills both hands', () => {
    expect(ids(applyWeaponMeta(pool(), holy(meta({ two_hand: 1 }, {})), none))).toEqual(['HEAD', 'T']);
  });
  it('meta shields only but the pool has a held item only: the off hand keeps the game rules', () => {
    const cs = pool().filter((c) => c.id !== 'SH' && c.id !== 'T');
    expect(ids(applyWeaponMeta(cs, holy(meta({ one_hand: 1 }, { shield: 1 })), none))).toEqual(['H', 'HEAD', 'S']);
  });
  it('dual wield meta keeps one-handers for both hands', () => {
    const dw = spec({ weapons: { twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: ['sword_1h'], offHandTypes: ['sword_1h'] },
      weaponMeta: meta({ one_hand: 1 }, { weapon: 1 }) });
    expect(ids(applyWeaponMeta([cand('A', 'main_hand'), cand('B', 'main_hand')], dw, none))).toEqual(['A', 'B']);
  });
  it("Titan's Grip meta keeps two-handers for both hands (an off-hand weapon may be any weapon)", () => {
    const tg = spec({ weapons: { twoHand: true, dualWield: true, titansGrip: true, mainHandTypes: ['sword_2h', 'sword_1h'], offHandTypes: ['sword_2h', 'sword_1h'] },
      weaponMeta: meta({ two_hand: 1 }, { weapon: 1 }) });
    expect(ids(applyWeaponMeta([cand('A', 'two_hand'), cand('B', 'two_hand'), cand('S', 'main_hand')], tg, none))).toEqual(['A', 'B', 'S']);
    expect(ids(applyWeaponMeta([cand('A', 'two_hand'), cand('S', 'main_hand')], { ...tg, weaponMeta: meta({ two_hand: 1 }, {}) }, none))).toEqual(['A']);
  });
  it('a spec without meta gets the pool back unchanged', () => {
    const cs = pool();
    expect(applyWeaponMeta(cs, holy(), none)).toBe(cs);
  });
});

describe('applyWeaponMeta: weapons the player owns (bag mode)', () => {
  const s = holy(meta({ one_hand: 1 }, { shield: 1 }));
  const bags = (one: number, shield: number, two: number) =>
    [cand('S', 'main_hand', {}, { ilvl: one }), cand('SH', 'off_hand', {}, { ilvl: shield }), cand('T', 'two_hand', {}, { ilvl: two })];
  it('a two-hander stays when the meta pair is weaker in either hand', () => {
    expect(ids(applyWeaponMeta(bags(266, 266, 341), s, none, true))).toEqual(['S', 'SH', 'T']);
    expect(ids(applyWeaponMeta(bags(341, 266, 341), s, none, true))).toEqual(['S', 'SH', 'T']);
  });
  it('and goes when both hands are as strong', () => {
    expect(ids(applyWeaponMeta(bags(341, 341, 341), s, none, true))).toEqual(['S', 'SH']);
  });
});
