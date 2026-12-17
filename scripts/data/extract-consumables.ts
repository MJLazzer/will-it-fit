/** Gems, ring enchants, flasks and raid buffs. */
import type { BuffDef, EnchantDef, GemDef, StatVector } from '../../src/core/types';
import type { SimcData } from './sources/simc';
import { enchantAmount, isEmpty, ITEM_MOD_STAT, itemScaledAmount, SCALE_COLUMN, spellStats, statsInRatingMask } from './spell-stats';
import { FLASK_NAMES, GEM_NAME, RAID_BUFF_SPELLS, RING_ENCHANT_TOKENS } from './season-config';

const ITEM_ENCHANTMENT_STAT = 5;
const ITEM_CLASS_GEM = 3;
const A_MOD_RATING = 189;

/** Same-named items of different crafting quality: lower item level = Tier 1. */
function tierNames<T extends { name: string; level: number }>(list: T[]): Map<T, string> {
  const out = new Map<T, string>();
  for (const it of list) {
    const same = list.filter((x) => x.name === it.name).map((x) => x.level).sort((a, b) => a - b);
    out.set(it, same.length > 1 ? `${it.name} (Tier ${same.indexOf(it.level) + 1})` : it.name);
  }
  return out;
}

function enchantRating(simc: SimcData, enchantId: number, level: number): Partial<StatVector> {
  const e = simc.enchantments().get(enchantId);
  if (!e) throw new Error(`enchantment ${enchantId} missing`);
  const r: Partial<StatVector> = {};
  e.types.forEach((type, i) => {
    const st = ITEM_MOD_STAT[e.props[i]];
    if (type !== ITEM_ENCHANTMENT_STAT || !st) return;
    r[st] = (r[st] ?? 0) + enchantAmount(simc, e.scaling, e.maxScalingLevel, e.coeffs[i], e.amounts[i], level);
  });
  return r;
}

export function extractGems(simc: SimcData, level: number): GemDef[] {
  const props = simc.gemProperties();
  const gems = [...simc.items().values()].filter((it) => it.itemClass === ITEM_CLASS_GEM && GEM_NAME.test(it.name));
  const names = tierNames(gems);
  return gems.map((g) => {
    const enchantId = props.get(g.gemProps);
    if (!enchantId) throw new Error(`gem ${g.id} has no gem properties`);
    return { id: g.id, name: names.get(g)!, rating: enchantRating(simc, enchantId, level), uniqueLimit: null };
  }).sort((a, b) => a.id - b.id);
}

export function extractEnchants(simc: SimcData, level: number): EnchantDef[] {
  const ench = simc.enchantments();
  return simc.permanentEnchants()
    .filter((p) => RING_ENCHANT_TOKENS.includes(p.token))
    .map((p) => {
      const base = (ench.get(p.enchantId)?.name ?? p.token).replace(/\s*\|A:[^|]*\|a/g, '').trim();
      return { id: p.enchantId, name: `${base} (Tier ${p.rank})`, slot: 'finger' as const, rating: enchantRating(simc, p.enchantId, level) };
    })
    .sort((a, b) => a.id - b.id);
}

export function extractBuffs(simc: SimcData, level: number): { buffs: BuffDef[]; notes: string[] } {
  const notes: string[] = [];
  const spells = simc.spells();
  const buffs: BuffDef[] = [];

  // Flasks: the item's use spell applies A_MOD_RATING scaled by the flask's item level.
  const flasks = [...simc.items().values()].filter((it) => FLASK_NAMES.includes(it.name));
  const names = tierNames(flasks);
  for (const f of flasks) {
    const rating: Partial<StatVector> = {};
    for (const spellId of simc.itemEffects().get(f.id) ?? []) {
      for (const e of spells.get(spellId)?.effects ?? []) {
        if (e.subtype !== A_MOD_RATING || !e.mCoeff) continue;
        const v = itemScaledAmount(simc, e.mCoeff, e.scalingType, f.level, f.quality);
        for (const s of statsInRatingMask(e.misc)) rating[s] = (rating[s] ?? 0) + v;
      }
    }
    if (isEmpty(rating)) { notes.push(`flask ${f.id} ${f.name}: no rating effect found`); continue; }
    buffs.push({ id: f.id, kind: 'flask', name: names.get(f)!, rating, pct: {} });
  }

  buffs.push(...extractFoods(simc, level, notes));

  for (const id of RAID_BUFF_SPELLS) {
    const sp = spells.get(id);
    if (!sp) throw new Error(`raid buff spell ${id} missing`);
    const st = spellStats(sp);
    buffs.push({ id, kind: 'raid', name: sp.name, rating: st.ratingFlat, pct: st.pct });
  }
  return { buffs: buffs.sort((a, b) => a.kind.localeCompare(b.kind) || a.id - b.id), notes };
}

const ITEM_CLASS_CONSUMABLE = 0, ITEM_SUBCLASS_FOOD = 5;
const STAT_NAME: Record<string, keyof StatVector> = { 'Critical Strike': 'crit', Haste: 'haste', Mastery: 'mastery', Versatility: 'vers' };
/** A stat term in a food tooltip: "${$1219179s4*.9} Critical Strike" or "$1219179s4 Haste". */
const FOOD_TERM = /(?:\$\{\$(\d+)s(\d+)(?:\*([\d.]+))?\}|\$(\d+)s(\d+)) (Critical Strike|Haste|Mastery|Versatility)\b/g;
/**
 * spelleffect_data_t::average(player, level) for the shared Well Fed value spell. Scaling class -7 gets a
 * combat rating multiplier; for player-scaled (not item-scaled) spells the game uses 1.5 (SimC comment in
 * spell_data.cpp; matches Wowhead: Tasty Smoked Tetra "64 * .9", Wise Tails "32 * .7"; the ilvl-90 table value 1.518 would give 65).
 */
function playerScaledValue(simc: SimcData, spellId: number, effectNo: number, level: number): number {
  const sp = simc.spells().get(spellId);
  const e = sp?.effects.find((x) => x.index === effectNo - 1);
  if (!sp || !e) throw new Error(`food value spell ${spellId} effect ${effectNo} missing`);
  if (!e.mCoeff || e.scalingType === 0) return e.baseValue;
  const lvl = sp.maxScalingLevel && level > sp.maxScalingLevel ? sp.maxScalingLevel : level;
  const col = SCALE_COLUMN[e.scalingType] ?? e.scalingType;
  return e.mCoeff * simc.spellScaling()[col][lvl - 1] * (e.scalingType === -7 ? 1.5 : 1);
}

/**
 * Secondary-stat foods of the current expansion: the Well Fed amounts live only in the food spell's tooltip
 * ("gain ${$1219179s4*.9} Haste"), so the tooltip formula is evaluated against spell 1219179's scaled effects.
 * "Hearty" copies (same stats) and foods that give "your highest secondary stat" are left out (see docs).
 */
function extractFoods(simc: SimcData, level: number, notes: string[]): BuffDef[] {
  const text = simc.spellText();
  const out: BuffDef[] = [];
  let highest = 0;
  for (const it of simc.items().values()) {
    if (it.itemClass !== ITEM_CLASS_CONSUMABLE || it.subclass !== ITEM_SUBCLASS_FOOD || it.level < level || it.name.startsWith('Hearty ')) continue;
    for (const spellId of simc.itemEffects().get(it.id) ?? []) {
      const t = text.get(spellId) ?? '';
      if (/highest secondary stat/.test(t)) { highest++; continue; }
      const rating: Partial<StatVector> = {};
      for (const m of t.matchAll(FOOD_TERM)) {
        // Current-expansion foods only: their value spell scales up to the max level (older foods stop earlier).
        if ((simc.spells().get(Number(m[1] ?? m[4]))?.maxScalingLevel ?? 0) < level) continue;
        const v = playerScaledValue(simc, Number(m[1] ?? m[4]), Number(m[2] ?? m[5]), level) * Number(m[3] ?? 1);
        const st = STAT_NAME[m[6]];
        rating[st] = (rating[st] ?? 0) + Math.round(v);
      }
      if (!isEmpty(rating)) out.push({ id: it.id, kind: 'food', name: it.name, rating, pct: {} });
    }
  }
  if (highest) notes.push(`${highest} "highest secondary stat" foods skipped (BuffDef cannot express them)`);
  return out.sort((a, b) => a.id - b.id);
}
