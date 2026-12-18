import { bagCandidates, wishlistCandidates } from '../core/candidates';
import type { SimcProfile } from '../core/simc';
import type { Position, SeasonData, SpecDef, Stat } from '../core/types';
import { lockItemKey } from '../solver/locks';
import { candidateGroups, groupOf, type Candidate } from '../solver/model';
import { maxTrackIlvl, snapLevel } from './problem';
import { dedupeLocks, type Inputs } from './state';

/** Picker slots: the model's group names (Ring / Trinket are one entry each). */
export type PickerSlot = 'head' | 'neck' | 'shoulder' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet'
  | 'finger' | 'trinket' | 'main_hand' | 'off_hand';
export const PICKER_SLOTS: PickerSlot[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'finger', 'trinket', 'main_hand', 'off_hand'];

export interface PickerOption {
  key: string; name: string; icon: string; quality: number; ilvl: number; source: string;
  twoHand: boolean; pairs: [Stat, Stat][]; canCatalyse: boolean;
}

const MAX_ROWS = 50;

/** The current mode's candidates, generated as buildProblem does; [] without a spec (or in bags mode without an export). */
export function pickerCandidates(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): Candidate[] {
  const spec = data.specs.find((s) => s.id === inputs.specId);
  if (!spec) return [];
  if (inputs.mode === 'bag') return profile ? bagCandidates(data, spec, profile).candidates : [];
  return wishlistCandidates(data, spec, { level: snapLevel(inputs.level, data) ?? maxTrackIlvl(data), countVault: false, noRaid: inputs.sources === 'noRaid' }).candidates;
}

/** One row per physical item that can fill `slot` for this spec, filtered by name, sorted by name, at most 50. */
export function pickerOptions(cands: Candidate[], spec: SpecDef, slot: PickerSlot, query: string): PickerOption[] {
  const q = query.trim().toLowerCase();
  const byKey = new Map<string, Candidate[]>();
  for (const c of cands) {
    if (!candidateGroups(c, spec).includes(slot)) continue;
    if (q && !c.name.toLowerCase().includes(q)) continue;
    const k = lockItemKey(c.id);
    byKey.set(k, [...(byKey.get(k) ?? []), c]);
  }
  const out: PickerOption[] = [];
  for (const [key, cs] of byKey) {
    const base = cs.find((c) => !c.catalyzed) ?? cs[0];
    const pairs: [Stat, Stat][] = [];
    for (const c of cs) if (c.craftedStats && !c.catalyzed) pairs.push(c.craftedStats);
    out.push({
      key, name: base.name, icon: base.icon, quality: base.quality, ilvl: base.ilvl, source: base.sourceLabel,
      twoHand: base.slot === 'two_hand', pairs, canCatalyse: cs.some((c) => c.catalyzed),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, MAX_ROWS);
}

/**
 * Add a picked item's lock. Ring / trinket: first free position of the pair, else the second. Any earlier lock on the
 * same item is replaced. A two-hander in the main hand removes an off-hand lock (reported), except with Titan's Grip.
 */
export function addLock(locked: Inputs['locked'], slot: PickerSlot, lock: string, twoHand: boolean, titansGrip = false): { locked: Inputs['locked']; clearedOffHand: boolean } {
  const key = lockItemKey(lock);
  const next: Inputs['locked'] = {};
  for (const [pos, id] of Object.entries(locked) as [Position, string][]) if (lockItemKey(id) !== key) next[pos] = id;
  const positions = groupOf(slot === 'finger' ? 'finger1' : slot === 'trinket' ? 'trinket1' : slot).positions;
  const pos = positions.find((p) => next[p] === undefined) ?? positions[positions.length - 1];
  next[pos] = lock;
  let clearedOffHand = false;
  if (twoHand && !titansGrip && slot === 'main_hand' && next.off_hand !== undefined) { delete next.off_hand; clearedOffHand = true; }
  return { locked: dedupeLocks(next), clearedOffHand };
}

/** Lock id for the picker's choices: null = the site chooses. */
export function variantLock(key: string, pair: [Stat, Stat] | null, catalyse: boolean | null): string {
  const base = pair ? `${key}:${pair[0]}-${pair[1]}` : key;
  if (catalyse === null) return `${base}*`;
  return catalyse ? `${base}~cat` : base;
}

/**
 * Which variant selects the picker shows. Stats: crafted items with a choice, wishlist only (in bags the export fixes the
 * pair). Catalyst: catalysable items; for a crafted item only once its stats are fixed, because "any pair, catalyst
 * fixed" has no lock id (every variant id carries its pair).
 */
export function variantControls(o: PickerOption, mode: Inputs['mode'], pair: [Stat, Stat] | null): { stats: boolean; catalyst: boolean } {
  const stats = mode !== 'bag' && o.pairs.length > 1;
  return { stats, catalyst: o.canCatalyse && (o.pairs.length === 0 || mode === 'bag' || pair !== null) };
}
