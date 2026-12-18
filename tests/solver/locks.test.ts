import { describe, it, expect } from 'vitest';
import { isItemLock, itemLockFor, lockItemKey, lockMatches } from '../../src/solver/locks';

describe('lock matching', () => {
  it('an item lock matches every variant of its item', () => {
    for (const id of ['w:12', 'w:12:crit-haste', 'w:12~cat', 'w:12:crit-haste~cat']) expect(lockMatches('w:12*', id), id).toBe(true);
    expect(lockMatches('w:12*', 'w:123')).toBe(false);
    expect(lockMatches('b:3*', 'b:3~cat')).toBe(true);
    expect(lockMatches('b:3*', 'b:30')).toBe(false);
  });
  it('an exact lock matches only its id', () => {
    expect(lockMatches('w:12', 'w:12')).toBe(true);
    expect(lockMatches('w:12', 'w:12~cat')).toBe(false);
  });
  it('item keys and item locks', () => {
    expect(isItemLock('w:12*')).toBe(true);
    expect(isItemLock('w:12')).toBe(false);
    expect(lockItemKey('w:12:crit-haste~cat')).toBe('w:12');
    expect(lockItemKey('b:3*')).toBe('b:3');
    expect(lockItemKey('w:12')).toBe('w:12');
    expect(itemLockFor('w:12:vers-crit~cat')).toBe('w:12*');
  });
});
