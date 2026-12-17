import { STATS, zeroStats } from './types';
import type { ScalingTables, Slot, StatVector } from './types';

type CrKind = 'armor' | 'jewelry' | 'trinket' | 'weapon';

function crKind(slot: Slot): CrKind {
  if (slot === 'neck' || slot === 'finger') return 'jewelry';
  if (slot === 'trinket') return 'trinket';
  if (slot === 'main_hand' || slot === 'off_hand' || slot === 'two_hand') return 'weapon';
  return 'armor';
}

/** Rating of an item at an item level: round-half-up(alloc * budget * 1e-4 * crMultiplier) (SimC scaled_stat). */
export function itemRating(alloc: Partial<StatVector>, slot: Slot, ilvl: number, scaling: ScalingTables): StatVector {
  const budgets = scaling.budget[ilvl];
  const mults = scaling.crMultiplier[ilvl];
  if (!budgets || !mults) throw new Error(`no scaling data for item level ${ilvl}`);
  const budget = budgets[scaling.slotBudgetKey[slot]];
  if (budget === undefined) throw new Error(`no budget for slot ${slot} at item level ${ilvl}`);
  const mult = mults[crKind(slot)];
  const out = zeroStats();
  for (const s of STATS) {
    const a = alloc[s];
    if (a) out[s] = Math.floor(a * budget * 1e-4 * mult + 0.5);
  }
  return out;
}
