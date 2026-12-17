/** Helpers that turn SimC spell / item data into secondary-stat values. */
import type { Stat, StatVector } from '../../src/core/types';
import type { SimcData, Spell } from './sources/simc';

/** ITEM_MOD_* ids of the four secondary ratings. */
export const ITEM_MOD_STAT: Record<number, Stat> = { 32: 'crit', 36: 'haste', 49: 'mastery', 40: 'vers' };

/** RATING_MOD_* bit masks (simc engine/dbc/data_enums.hh). */
const RATING_MOD: Record<Stat, number> = { crit: 0x700, haste: 0xe0000, mastery: 0x2000000, vers: 0x70000000 };
export const statsInRatingMask = (mask: number): Stat[] =>
  (Object.keys(RATING_MOD) as Stat[]).filter((s) => (mask & RATING_MOD[s]) !== 0);

const add = (v: Partial<StatVector>, s: Stat, x: number) => { v[s] = round6((v[s] ?? 0) + x); };
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

export interface SpellStats {
  /** Percent points; mastery in mastery points (before the spec's mastery coefficient). */
  pct: Partial<StatVector>;
  /** Fraction, e.g. 0.02 = +2 % rating. */
  ratingMult: Partial<StatVector>;
  ratingFlat: Partial<StatVector>;
}

// Aura subtypes (simc data_enums.hh) that change secondary stats, as handled in player_t::register_passive_effect.
const A_MOD_SPELL_CRIT_CHANCE = 57, A_MOD_RATING = 189, A_HASTE_ALL = 193, A_MOD_ALL_CRIT_CHANCE = 290,
  A_MOD_MASTERY_PCT = 318, A_MOD_RATING_MULTIPLIER = 405, A_MOD_VERSATILITY_PCT = 471;
const E_APPLY_AURA = 6;

/** Fixed (non-scaling) secondary-stat effects of one spell. `scale` corrects spells whose tooltip divides the value. */
export function spellStats(sp: Spell, scale = 1): SpellStats {
  const out: SpellStats = { pct: {}, ratingMult: {}, ratingFlat: {} };
  // Spell crit (57) is a subset of all crit (290): if a spell has both, count only the all-crit effect.
  // (No spell in 12.1.7 has both; the only spell-crit talents are Fire mage ones, where all damage is spells.)
  const hasAllCrit = sp.effects.some((e) => e.type === E_APPLY_AURA && e.subtype === A_MOD_ALL_CRIT_CHANCE && e.baseValue !== 0);
  for (const e of sp.effects) {
    if (e.type !== E_APPLY_AURA || e.baseValue === 0) continue;
    const base = e.baseValue * scale;
    switch (e.subtype) {
      case A_MOD_ALL_CRIT_CHANCE: add(out.pct, 'crit', base); break;
      case A_MOD_SPELL_CRIT_CHANCE: if (!hasAllCrit) add(out.pct, 'crit', base); break;
      case A_HASTE_ALL: add(out.pct, 'haste', base); break;
      case A_MOD_MASTERY_PCT: add(out.pct, 'mastery', base); break;
      case A_MOD_VERSATILITY_PCT: add(out.pct, 'vers', base); break;
      case A_MOD_RATING_MULTIPLIER: for (const s of statsInRatingMask(e.misc)) add(out.ratingMult, s, base / 100); break;
      case A_MOD_RATING: for (const s of statsInRatingMask(e.misc)) add(out.ratingFlat, s, base); break;
    }
  }
  return out;
}
export const isEmpty = (v: Partial<StatVector>) => Object.keys(v).length === 0;
export const hasStats = (s: SpellStats) => !isEmpty(s.pct) || !isEmpty(s.ratingMult) || !isEmpty(s.ratingFlat);

/** util::class_id() for the negative "special scale" classes used by spell / enchant scaling. */
export const SCALE_COLUMN: Record<number, number> = { [-1]: 14, [-2]: 15, [-3]: 16, [-4]: 17, [-5]: 18, [-6]: 19, [-7]: 14, [-8]: 20, [-9]: 21, [-10]: 22 };

/**
 * Value of a scaled item enchantment / gem stat (item_database::item_enchantment_effect_stats):
 * round(spell_scaling[column][min(level, max_scaling_level)] × coeff), or the flat amount when unscaled.
 */
export function enchantAmount(simc: SimcData, scaling: number, maxScalingLevel: number, coeff: number, amount: number, level: number): number {
  if (scaling === 0) return amount;
  const col = SCALE_COLUMN[scaling] ?? scaling;
  const lvl = maxScalingLevel && level > maxScalingLevel ? maxScalingLevel : level;
  return Math.round(simc.spellScaling()[col][lvl - 1] * coeff);
}

/**
 * Item-level scaled effect value for an item of `quality` (spelleffect_data_t::average(item)).
 * Scaling class -7 also gets the combat rating multiplier; the trinket column is used, as in
 * spelleffect_data_t::average_no_item. Verified: Flask of the Shattered Sun 295 → 165, 278 → 152 (Wowhead).
 */
export function itemScaledAmount(simc: SimcData, mCoeff: number, scalingType: number, ilvl: number, quality: number): number {
  const rp = simc.randProp().get(ilvl);
  if (!rp) throw new Error(`no rand_prop_points for ilvl ${ilvl}`);
  let budget = quality >= 4 ? rp.epic[0] : quality === 3 ? rp.rare[0] : rp.uncommon[0];
  if (scalingType === -7) budget *= simc.crMultipliers()[2][ilvl - 1];
  return Math.round(mCoeff * budget);
}
