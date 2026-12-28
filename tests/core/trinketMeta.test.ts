import { describe, it, expect } from 'vitest';
import { applyTrinketMeta, TRINKET_MIN_SHARE } from '../../src/core/trinketMeta';
import { cand, spec } from '../solver/fixtures';
import type { TrinketMeta } from '../../src/core/types';

const meta = (shares: Record<number, number>): TrinketMeta => ({ source: 'mythicstats', date: 'd', shares });
const t = (id: string, itemId: number) => cand(id, 'trinket', {}, { itemId });
// Two ilvl variants of item 1, items 2 and 3 in the meta, 9 a stat stick nobody wears.
const pool = () => [cand('HEAD', 'head'), t('A', 1), t('A2', 1), t('B', 2), t('C', 3), t('X', 9)];
const ids = (cs: { id: string }[]) => cs.map((c) => c.id).sort();
const none = () => false;

describe('applyTrinketMeta', () => {
  it('keeps only trinkets at least 10% of top players wear, every variant of them, and all other slots', () => {
    expect(TRINKET_MIN_SHARE).toBe(0.1);
    const s = spec({ trinketMeta: meta({ 1: 0.92, 2: 0.78, 3: 0.06 }) });
    expect(ids(applyTrinketMeta(pool(), s, none))).toEqual(['A', 'A2', 'B', 'HEAD']);
  });

  it('a locked trinket stays even outside the meta', () => {
    const s = spec({ trinketMeta: meta({ 1: 0.92, 2: 0.78 }) });
    expect(ids(applyTrinketMeta(pool(), s, (c) => c.id === 'X'))).toEqual(['A', 'A2', 'B', 'HEAD', 'X']);
  });

  it('with fewer than two meta trinkets on offer (bags, source filter), every trinket comes back', () => {
    const s = spec({ trinketMeta: meta({ 1: 0.92, 2: 0.78 }) });
    const noB = pool().filter((c) => c.id !== 'B');
    expect(ids(applyTrinketMeta(noB, s, none))).toEqual(ids(noB));
  });

  it('two variants of one trinket count as one: one item cannot be worn twice', () => {
    const s = spec({ trinketMeta: meta({ 1: 0.92 }) });
    expect(ids(applyTrinketMeta(pool(), s, none))).toEqual(ids(pool()));
  });

  it('no trinket meta: nothing changes', () => {
    expect(ids(applyTrinketMeta(pool(), spec({}), none))).toEqual(ids(pool()));
  });
});

describe('applyTrinketMeta: trinkets the player owns (bag mode)', () => {
  const s = spec({ trinketMeta: meta({ 1: 0.92, 2: 0.78 }) });
  const own = (id: string, itemId: number, ilvl: number) => cand(id, 'trinket', {}, { itemId, ilvl });
  it('a much stronger trinket outside the meta stays beside old meta ones', () => {
    const bags = [own('A', 1, 266), own('B', 2, 266), own('X', 9, 341)];
    expect(ids(applyTrinketMeta(bags, s, none, true))).toEqual(['A', 'B', 'X']);
    expect(ids(applyTrinketMeta(bags, s, none))).toEqual(['A', 'B']);
  });
  it('one no stronger than two meta ones goes', () => {
    expect(ids(applyTrinketMeta([own('A', 1, 341), own('B', 2, 341), own('X', 9, 341)], s, none, true))).toEqual(['A', 'B']);
  });
});
