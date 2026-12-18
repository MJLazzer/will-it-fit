/**
 * Locks. An exact lock is a candidate id. An item lock is an item prefix plus `*` (`w:<itemId>*`, `b:<index>*`):
 * it matches every variant of that item — crafted stat pairs (`:<a>-<b>`) and the catalysed twin (`~cat`).
 */
export const isItemLock = (lock: string): boolean => lock.endsWith('*');

export function lockMatches(lock: string, candidateId: string): boolean {
  if (!isItemLock(lock)) return lock === candidateId;
  const prefix = lock.slice(0, -1);
  if (candidateId === prefix) return true;
  const next = candidateId.charAt(prefix.length);
  return candidateId.startsWith(prefix) && (next === ':' || next === '~');
}

/** Physical-item key: every variant of one item (and an item lock on it) shares it. */
export function lockItemKey(lock: string): string {
  if (isItemLock(lock)) return lock.slice(0, -1);
  return lock.replace(/~cat$/, '').replace(/:[a-z]+-[a-z]+$/, '');
}

export const itemLockFor = (candidateId: string): string => `${lockItemKey(candidateId)}*`;
