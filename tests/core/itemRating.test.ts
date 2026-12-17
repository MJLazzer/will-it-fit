import { describe, it, expect } from 'vitest';
import { itemRating } from '../../src/core/itemRating';
import type { ScalingTables } from '../../src/core/types';

const scaling: ScalingTables = {
  budget: { 280: { a: 200, b: 150 } },
  crMultiplier: { 280: { armor: 1, jewelry: 1.3, trinket: 0.9, weapon: 1.1 } },
  slotBudgetKey: {
    head: 'a', neck: 'b', shoulder: 'a', back: 'a', chest: 'a', wrist: 'a', hands: 'a', waist: 'a', legs: 'a', feet: 'a',
    finger: 'b', trinket: 'b', main_hand: 'a', off_hand: 'a', two_hand: 'a',
  },
};

describe('itemRating', () => {
  it('armor slot', () => {
    // 5000*200*1e-4*1 = 100 ; 2000*200*1e-4 = 40
    expect(itemRating({ crit: 5000, haste: 2000 }, 'head', 280, scaling)).toEqual({ crit: 100, haste: 40, mastery: 0, vers: 0 });
  });
  it('jewelry multiplier for finger and neck', () => {
    // 10000*150*1e-4*1.3 = 195
    expect(itemRating({ mastery: 10000 }, 'finger', 280, scaling).mastery).toBe(195);
    expect(itemRating({ mastery: 10000 }, 'neck', 280, scaling).mastery).toBe(195);
  });
  it('trinket and weapon multipliers', () => {
    expect(itemRating({ crit: 10000 }, 'trinket', 280, scaling).crit).toBe(135);
    expect(itemRating({ crit: 10000 }, 'two_hand', 280, scaling).crit).toBe(220);
  });
  it('rounds half up', () => {
    // 25*200*1e-4 = 0.5 -> 1
    expect(itemRating({ crit: 25 }, 'head', 280, scaling).crit).toBe(1);
  });
  it('throws on unknown ilvl', () => {
    expect(() => itemRating({ crit: 1 }, 'head', 999, scaling)).toThrow();
  });
});
