import { describe, it, expect } from 'vitest';
import { STATS, zeroStats } from '../../src/core/types';

describe('types', () => {
  it('STATS lists the four secondary stats in order', () => {
    expect(STATS).toEqual(['crit', 'haste', 'mastery', 'vers']);
  });
  it('zeroStats returns zeroed vector, new object each call', () => {
    const a = zeroStats();
    expect(a).toEqual({ crit: 0, haste: 0, mastery: 0, vers: 0 });
    expect(zeroStats()).not.toBe(a);
  });
});
