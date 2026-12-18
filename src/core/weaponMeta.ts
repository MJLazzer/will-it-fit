import type { Candidate } from '../solver/model';
import { candidateGroups } from '../solver/model';
import type { SpecDef } from './types';

/** A weapon category is in the meta when at least this share of top players wear it. */
export const META_MIN_SHARE = 0.1;

type Hand = 'main_hand' | 'off_hand';

function category(c: Candidate, hand: Hand): string {
  if (hand === 'main_hand') return c.slot === 'two_hand' ? 'two_hand' : 'one_hand';
  if (c.slot === 'off_hand') return c.weaponType === 'shield' ? 'shield' : c.weaponType === 'held_in_off_hand' ? 'held' : 'weapon';
  return 'weapon';
}

/**
 * Leaves out weapons whose category top players do not wear (spec.weaponMeta), so sets look like what people play.
 * Kept anyway: what `keep` says (locked items), and a hand's game-legal weapons when the meta would leave that hand empty.
 */
export function applyWeaponMeta(candidates: Candidate[], spec: SpecDef, keep: (c: Candidate) => boolean): Candidate[] {
  const meta = spec.weaponMeta;
  if (!meta) return candidates;
  const shares: Record<Hand, Partial<Record<string, number>>> = { main_hand: meta.mainHand, off_hand: meta.offHand };
  const hands = (c: Candidate) => candidateGroups(c, spec).filter((g): g is Hand => g === 'main_hand' || g === 'off_hand');
  const inMeta = (c: Candidate) => hands(c).some((h) => (shares[h][category(c, h)] ?? 0) >= META_MIN_SHARE - 1e-9);

  let out = candidates.filter((c) => hands(c).length === 0 || keep(c) || inMeta(c));
  const has = (list: Candidate[], h: Hand) => list.some((c) => hands(c).includes(h));
  if (!has(out, 'main_hand')) out = [...out, ...candidates.filter((c) => !out.includes(c) && hands(c).includes('main_hand'))];
  const twoHanderFills = !spec.weapons.titansGrip && out.some((c) => c.slot === 'two_hand' && hands(c).includes('main_hand'));
  if (!has(out, 'off_hand') && !twoHanderFills) out = [...out, ...candidates.filter((c) => !out.includes(c) && hands(c).includes('off_hand'))];
  return candidates.filter((c) => out.includes(c));
}
