/** Gems, ring enchants, flasks and raid buffs. */
import type { BuffDef, EnchantDef, GemDef, StatVector } from '../../src/core/types';
import type { SimcData } from './sources/simc';
import { enchantAmount, isEmpty, ITEM_MOD_STAT, itemScaledAmount, SCALE_COLUMN, spellStats, statsInRatingMask } from './spell-stats';
import { CURRENT_QUALITY_ICON, FLASK_NAMES, GEM_NAME, RAID_BUFF_PCT_EFFECTS, RAID_BUFF_SPELLS, RING_ENCHANT_TOKENS, WEAPON_OIL_NAMES } from './season-config';
import { slotOf } from './extract-items';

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

/**
 * Secondary-stat gems (GEM_NAME, the solver's choice) plus every other current-expansion gem, i.e. a gem item at the
 * same item levels as those (Midnight: 278 / 295, the two crafting qualities). The others usually have no secondary
 * rating (`rating: {}`, e.g. Indecipherable Eversong Diamond, a primary-stat gem); they are listed so an export that
 * socketed one is not reported as an unknown gem. The solver ignores gems without secondary rating.
 */
export function extractGems(simc: SimcData, level: number): GemDef[] {
  const props = simc.gemProperties();
  const all = [...simc.items().values()].filter((it) => it.itemClass === ITEM_CLASS_GEM);
  const stat = all.filter((it) => GEM_NAME.test(it.name));
  const levels = new Set(stat.map((g) => g.level));
  const gems = all.filter((it) => GEM_NAME.test(it.name) || (levels.has(it.level) && props.has(it.gemProps)));
  const names = tierNames(gems);
  return gems.map((g) => {
    const enchantId = props.get(g.gemProps);
    if (!enchantId) throw new Error(`gem ${g.id} has no gem properties`);
    return { id: g.id, name: names.get(g)!, rating: enchantRating(simc, enchantId, level), uniqueLimit: null };
  }).sort((a, b) => a.id - b.id);
}

/** Lowest INVTYPE bit of a permanent enchant's inventory-type mask → slot; weapon enchants (item class 2) → main hand. */
function enchantSlot(itemClass: number, invMask: number): EnchantDef['slot'] | null {
  if (itemClass === 2) return 'main_hand';
  for (let bit = 1; bit < 32; bit++) {
    if (invMask & (1 << bit)) return slotOf({ inventoryType: bit, itemClass, itemSubClass: 0 });
  }
  return null;
}

/**
 * Ring enchants (RING_ENCHANT_TOKENS, the solver's choice) plus every other current-expansion permanent enchant: one
 * whose SpellItemEnchantment name carries this expansion's crafting-quality icon (CURRENT_QUALITY_ICON). Those give no
 * secondary rating today (leech, primary stat, stamina, procs → `rating: {}`); they are listed so an export that uses
 * them is not reported as an unknown enchant. The solver ignores enchants without secondary rating.
 */
export function extractEnchants(simc: SimcData, level: number): EnchantDef[] {
  const ench = simc.enchantments();
  const out = new Map<number, EnchantDef>();
  for (const p of simc.permanentEnchants()) {
    const e = ench.get(p.enchantId);
    const ring = RING_ENCHANT_TOKENS.includes(p.token);
    if (out.has(p.enchantId) || !(ring || e?.name.includes(CURRENT_QUALITY_ICON))) continue;
    const slot = ring ? 'finger' as const : enchantSlot(p.itemClass, p.invMask);
    if (!slot) continue; // profession tools / gear (item class 19): not character equipment
    let base = (e?.name ?? p.token).replace(/\s*\|A:[^|]*\|a/g, '').trim();
    // Tooltip templates ("+$k1 Intellect & +$k2 Stamina", spellthreads) are no name: use the token ("Sunfire Silk Spellthread").
    if (base.includes('$')) base = p.token.split('_').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    out.set(p.enchantId, { id: p.enchantId, name: p.rank ? `${base} (Tier ${p.rank})` : base, slot, rating: enchantRating(simc, p.enchantId, level) });
  }
  return [...out.values()].sort((a, b) => a.id - b.id);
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
  for (const { spellId, effectIndex, stat } of RAID_BUFF_PCT_EFFECTS) {
    const sp = spells.get(spellId);
    const e = sp?.effects.find((x) => x.index === effectIndex);
    if (!sp || !e || !e.baseValue) throw new Error(`raid buff spell ${spellId} effect #${effectIndex + 1} missing`);
    buffs.push({ id: spellId, kind: 'raid', name: sp.name, rating: {}, pct: { [stat]: e.baseValue } });
  }

  // Weapon oils: a temporary weapon enchantment with flat rating; crafting quality is in the name's icon.
  for (const e of simc.enchantments().values()) {
    const base = typeof e.name !== 'string' ? undefined : WEAPON_OIL_NAMES.find((n) => e.name.startsWith(`${n} |A:${CURRENT_QUALITY_ICON}`));
    if (!base) continue;
    const tier = /Tier(\d)/.exec(e.name.slice(e.name.indexOf(CURRENT_QUALITY_ICON)))?.[1];
    const rating = enchantRating(simc, e.id, level);
    if (isEmpty(rating)) { notes.push(`weapon oil ${e.id} ${base}: no rating`); continue; }
    buffs.push({ id: e.id, kind: 'oil', name: tier ? `${base} (Tier ${tier})` : base, rating, pct: {} });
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
