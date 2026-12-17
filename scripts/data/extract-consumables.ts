/** Gems, ring enchants, flasks and raid buffs. */
import type { BuffDef, EnchantDef, GemDef, StatVector } from '../../src/core/types';
import type { SimcData } from './sources/simc';
import { enchantAmount, isEmpty, ITEM_MOD_STAT, itemScaledAmount, spellStats, statsInRatingMask } from './spell-stats';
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

export function extractBuffs(simc: SimcData): { buffs: BuffDef[]; notes: string[] } {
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

  for (const id of RAID_BUFF_SPELLS) {
    const sp = spells.get(id);
    if (!sp) throw new Error(`raid buff spell ${id} missing`);
    const st = spellStats(sp);
    buffs.push({ id, kind: 'raid', name: sp.name, rating: st.ratingFlat, pct: st.pct });
  }
  return { buffs: buffs.sort((a, b) => a.kind.localeCompare(b.kind) || a.id - b.id), notes };
}
