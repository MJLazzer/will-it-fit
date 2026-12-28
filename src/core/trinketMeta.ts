import type { Candidate } from '../solver/model';
import type { SpecDef } from './types';

/** A trinket is in the meta when at least this share of top players wear it. */
export const TRINKET_MIN_SHARE = 0.1;

/**
 * Leaves out trinkets top players of the spec do not wear (spec.trinketMeta). Most of those carry on-use or proc effects
 * and few or no secondary stats, so without this the solver fills both slots with stat sticks nobody wears.
 * Kept anyway: what `keep` says (locked items), and every trinket when fewer than two different meta trinkets are on offer
 * (bag mode, a source filter), so both slots can still be filled.
 * `owned` (bag mode): a trinket the player has is left out only when two meta ones are at least as high, so an old meta
 * trinket never pushes out a much stronger one.
 */
export function applyTrinketMeta(candidates: Candidate[], spec: SpecDef, keep: (c: Candidate) => boolean, owned = false): Candidate[] {
  const shares = spec.trinketMeta?.shares;
  if (!shares) return candidates;
  const inMeta = (c: Candidate) => (shares[c.itemId] ?? 0) >= TRINKET_MIN_SHARE - 1e-9;
  const metaItems = new Set(candidates.filter((c) => c.slot === 'trinket' && inMeta(c)).map((c) => c.itemId));
  if (metaItems.size < 2) return candidates;
  const metaAtLeast = (ilvl: number) => new Set(candidates.filter((m) => m.slot === 'trinket' && inMeta(m) && m.ilvl >= ilvl).map((m) => m.itemId)).size;
  return candidates.filter((c) => c.slot !== 'trinket' || inMeta(c) || keep(c) || (owned && metaAtLeast(c.ilvl) < 2));
}
