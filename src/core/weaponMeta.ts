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
 * `owned` (bag mode): a weapon the player has is left out only when the meta offers one at least as high for the same hands.
 */
export function applyWeaponMeta(candidates: Candidate[], spec: SpecDef, keep: (c: Candidate) => boolean, owned = false): Candidate[] {
  const meta = spec.weaponMeta;
  if (!meta) return candidates;
  const shares: Record<Hand, Partial<Record<string, number>>> = { main_hand: meta.mainHand, off_hand: meta.offHand };
  const hands = (c: Candidate) => candidateGroups(c, spec).filter((g): g is Hand => g === 'main_hand' || g === 'off_hand');
  const inMeta = (c: Candidate) => hands(c).some((h) => (shares[h][category(c, h)] ?? 0) >= META_MIN_SHARE - 1e-9);

  const better = (h: Hand, ilvl: number, except?: Candidate) => candidates.filter((m) => m !== except && m.ilvl >= ilvl && hands(m).includes(h)
    && (shares[h][category(m, h)] ?? 0) >= META_MIN_SHARE - 1e-9);
  // A two-hander stands for both hands: a one-hander replaces it only with an off-hand just as high beside it.
  const beaten = (c: Candidate) => hands(c).every((h) => better(h, c.ilvl).some((m) =>
    c.slot !== 'two_hand' || m.slot === 'two_hand' || spec.weapons.titansGrip || better('off_hand', c.ilvl, m).some((o) => o.baseId !== m.baseId)));

  let out = candidates.filter((c) => hands(c).length === 0 || keep(c) || inMeta(c) || (owned && !beaten(c)));
  const has = (list: Candidate[], h: Hand) => list.some((c) => hands(c).includes(h));
  if (!has(out, 'main_hand')) out = [...out, ...candidates.filter((c) => !out.includes(c) && hands(c).includes('main_hand'))];
  const twoHanderFills = !spec.weapons.titansGrip && out.some((c) => c.slot === 'two_hand' && hands(c).includes('main_hand'));
  if (!has(out, 'off_hand') && !twoHanderFills) out = [...out, ...candidates.filter((c) => !out.includes(c) && hands(c).includes('off_hand'))];
  return candidates.filter((c) => out.includes(c));
}
