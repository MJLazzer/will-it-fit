/** Rating budgets, combat-rating multipliers, rating per percent and DR brackets. */
import type { DrBracket, ScalingTables, Slot, StatVector } from '../../src/core/types';
import type { SimcData } from './sources/simc';

/** rand_prop_points column per slot (item_database::random_suffix_type). */
export const SLOT_BUDGET_KEY: Record<Slot, string> = {
  head: '0', chest: '0', legs: '0', two_hand: '0',
  shoulder: '1', waist: '1', feet: '1', hands: '1', trinket: '1',
  neck: '2', finger: '2', back: '2', wrist: '2',
  main_hand: '3', off_hand: '3',
};

/** Curve DIMINISHING_RETURN_SECONDARY_CR_CURVE (simc engine/sc_enums.hpp). */
export const DR_CURVE_ID = 21024;

export function extractScaling(simc: SimcData, min: number, max: number): ScalingTables {
  const rp = simc.randProp();
  const crm = simc.crMultipliers(); // armor, weapon, trinket, jewelry
  const budget: ScalingTables['budget'] = {};
  const crMultiplier: ScalingTables['crMultiplier'] = {};
  for (let il = min; il <= max; il++) {
    const r = rp.get(il);
    if (!r) throw new Error(`rand_prop_points missing ilvl ${il}`);
    // Budgets have been identical for all qualities for years (simc item_database::item_budget); use epic.
    budget[il] = Object.fromEntries(r.epic.map((v, i) => [String(i), v]));
    crMultiplier[il] = { armor: crm[0][il - 1], weapon: crm[1][il - 1], trinket: crm[2][il - 1], jewelry: crm[3][il - 1] };
  }
  return { budget, crMultiplier, slotBudgetKey: SLOT_BUDGET_KEY };
}

/** Rating per 1 % at `level` (dbc_t::combat_rating × 100 / 100). RATING_* indices from simc sc_enums.hpp. */
export function extractRatingPerPct(simc: SimcData, level: number): StatVector {
  const cr = simc.combatRatings();
  const at = (i: number) => cr[i][level - 1];
  if (at(6) !== at(8) || at(11) !== at(13)) throw new Error('melee and spell crit/haste rating differ');
  return { crit: at(8), haste: at(13), mastery: at(15), vers: at(17) };
}

/**
 * DR curve (x = % from rating before DR, y = after DR) → brackets with the slope penalty of each segment.
 * Brackets are keyed on the pre-DR percentage (for mastery: pre-DR mastery points).
 */
export function extractDr(simc: SimcData): DrBracket[] {
  const pts = simc.curve(DR_CURVE_ID);
  if (pts.length < 2 || pts[0][0] !== 0 || pts[0][1] !== 0) throw new Error(`unexpected DR curve: ${JSON.stringify(pts)}`);
  const out: DrBracket[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const penalty = Math.round((1 - (y1 - y0) / (x1 - x0)) * 1e6) / 1e6;
    if (out.length && out[out.length - 1].penalty === penalty) continue;
    out.push({ fromPct: x0, penalty });
  }
  return out;
}

/** Highest level in the combat rating table = max player level. */
export const maxLevelOf = (simc: SimcData) => simc.combatRatings()[0].length;
