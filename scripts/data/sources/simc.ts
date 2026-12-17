/**
 * SimulationCraft generated game data (no API key needed).
 * https://github.com/simulationcraft/simc/tree/<branch>/engine/dbc/generated
 * Field layouts follow the struct definitions in engine/dbc/*.hpp of the same branch.
 */
import { cachedText } from './cache';
import { hasIncArray, parseIncArray, type IncValue } from './incParser';

const FILES = [
  'client_data_version', 'sc_scale_data', 'rand_prop_points', 'item_scaling', 'sc_spell_data',
  'specialization_spells', 'mastery_spells', 'racial_spells', 'trait_data', 'gem_data',
  'spell_item_enchantment', 'permanent_enchant', 'item_data', 'item_effect', 'spelltext_data', 'item_bonus',
] as const;
type FileName = (typeof FILES)[number];

export interface Spell {
  id: number; name: string; maxScalingLevel: number; minScalingLevel: number; scaleFromIlevel: number;
  attributes: number[]; stanceMask: number; duration: number; maxStack: number; effects: Effect[];
}
export interface Effect {
  id: number; spellId: number; index: number; type: number; subtype: number; scalingType: number;
  mCoeff: number; spCoeff: number; baseValue: number; misc: number; misc2: number; trigger: number;
}
export interface Trait {
  tree: number; classId: number; nodeEntry: number; nodeId: number; maxRanks: number; spellId: number;
  name: string; specs: number[]; subTree: number; nodeType: number;
  /** Position of the entry within its node (trait row field 12, e.g. 0 / 100 / 200): choice index and tier fill order. */
  selectionIndex: number;
}
export interface Enchantment { id: number; scaling: number; maxScalingLevel: number; types: number[]; props: number[]; amounts: number[]; coeffs: number[]; name: string; }
export interface SimcItem { id: number; name: string; level: number; quality: number; invType: number; itemClass: number; subclass: number; gemProps: number; stats: { type: number; alloc: number; socketMul: number }[]; }

/** Spell attribute bit test (spell_data_t::flags). */
export const hasAttr = (s: Spell, attr: number) => ((s.attributes[Math.floor(attr / 32)] ?? 0) & (1 << (attr % 32))) !== 0;
export const SX_PASSIVE = 6;
export const SX_SCALE_ILEVEL = 354;

const num = (v: IncValue) => v as number;
const arrN = (v: IncValue) => (v as IncValue[]).map(num);

export class SimcData {
  private constructor(private files: Record<FileName, string>) {}

  static async load(branch: string): Promise<SimcData> {
    const files = {} as Record<FileName, string>;
    for (const f of FILES) {
      files[f] = await cachedText(`simc/${f}.inc`, `https://raw.githubusercontent.com/simulationcraft/simc/${branch}/engine/dbc/generated/${f}.inc`);
    }
    return new SimcData(files);
  }

  /** e.g. "12.1.7.71423" */
  get wowVersion(): string {
    const m = /CLIENT_DATA_WOW_VERSION "([^"]+)"/.exec(this.files.client_data_version);
    if (!m) throw new Error('client_data_version.inc: no version');
    return m[1];
  }

  private memo = new Map<string, unknown>();
  private once<T>(key: string, f: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, f());
    return this.memo.get(key) as T;
  }

  /** __combat_ratings[rating][level-1]; value × 100 = rating per 1% (dbc_t::combat_rating). */
  combatRatings(): number[][] {
    return this.once('cr', () => (parseIncArray(this.files.sc_scale_data, '__combat_ratings', false) as IncValue[][]).map(arrN));
  }
  /** __combat_ratings_mult_by_ilvl[type][ilvl-1], type order: armor, weapon, trinket, jewelry. */
  crMultipliers(): number[][] {
    return this.once('crm', () => (parseIncArray(this.files.sc_scale_data, '__combat_ratings_mult_by_ilvl', false) as IncValue[][]).map(arrN));
  }
  /** __spell_scaling[class column][level-1]. */
  spellScaling(): number[][] {
    return this.once('ss', () => (parseIncArray(this.files.sc_scale_data, '__spell_scaling', false) as IncValue[][]).map(arrN));
  }
  /** rand_prop_points by item level: p_epic/p_rare/p_uncommon[5]. */
  randProp(): Map<number, { epic: number[]; rare: number[]; uncommon: number[] }> {
    return this.once('rpp', () => new Map((parseIncArray(this.files.rand_prop_points, '__rand_prop_points_data', true) as IncValue[][])
      .map((r) => [num(r[0]), { epic: arrN(r[3]), rare: arrN(r[4]), uncommon: arrN(r[5]) }])));
  }
  /** Curve points of one curve id: [x (primary1), y (primary2)]. */
  curve(id: number): [number, number][] {
    const all = this.once('curves', () => parseIncArray(this.files.item_scaling, '__curve_point_data', true) as IncValue[][]);
    return all.filter((p) => p[0] === id).sort((a, b) => num(a[1]) - num(b[1])).map((p) => [num(p[2]), num(p[3])]);
  }

  spells(): Map<number, Spell> {
    return this.once('spells', () => {
      const t = this.files.sc_spell_data;
      const out = new Map<number, Spell>();
      for (const s of parseIncArray(t, '__spell_data', false) as IncValue[][]) {
        out.set(num(s[1]), {
          id: num(s[1]), name: s[0] as string, maxScalingLevel: num(s[8]), minScalingLevel: num(s[9]), scaleFromIlevel: num(s[10]),
          attributes: arrN(s[39]), stanceMask: num(s[44]), duration: num(s[28]), maxStack: num(s[29]), effects: [],
        });
      }
      for (const e of parseIncArray(t, '__spelleffect_data', false) as IncValue[][]) {
        const sp = out.get(num(e[1]));
        if (!sp) continue;
        sp.effects.push({
          id: num(e[0]), spellId: num(e[1]), index: num(e[2]), type: num(e[3]), subtype: num(e[4]), scalingType: num(e[5]),
          mCoeff: num(e[7]), spCoeff: num(e[10]), baseValue: num(e[15]), misc: num(e[16]), misc2: num(e[17]), trigger: num(e[19]),
        });
      }
      for (const s of out.values()) s.effects.sort((a, b) => a.index - b.index);
      return out;
    });
  }

  /** class_id, spec_id, spell_id, override, name */
  specSpells(): { classId: number; specId: number; spellId: number; name: string }[] {
    return this.once('specspells', () => (parseIncArray(this.files.specialization_spells, '__specialization_spell_data', true) as IncValue[][])
      .map((r) => ({ classId: num(r[0]), specId: num(r[1]), spellId: num(r[2]), name: r[4] as string })));
  }
  /** Spell description text (spelltext_data.inc), spell id → description. */
  spellText(): Map<number, string> {
    return this.once('spelltext', () => new Map((parseIncArray(this.files.spelltext_data, '__spelltext_data', true) as IncValue[][])
      .map((r) => [num(r[0]), String(r[1] ?? '')])));
  }
  masterySpells(): Map<number, number> {
    return this.once('mastery', () => new Map((parseIncArray(this.files.mastery_spells, '__mastery_spell_data', true) as IncValue[][])
      .map((r) => [num(r[0]), num(r[1])])));
  }
  /** Race mask (bit = race id - 1, see util::race_id), class mask, spell id, name. */
  racialSpells(): { raceMask: bigint; spellId: number; name: string }[] {
    return this.once('racials', () => (parseIncArray(this.files.racial_spells, '__racial_spell_data', true) as IncValue[][])
      .map((r) => ({ raceMask: BigInt(r[0] as string | number), spellId: num(r[2]), name: r[3] as string })));
  }
  traits(): Trait[] {
    return this.once('traits', () => (parseIncArray(this.files.trait_data, '__trait_data_data', true) as IncValue[][]).map((r) => ({
      tree: num(r[0]), classId: num(r[1]), nodeEntry: num(r[2]), nodeId: num(r[3]), maxRanks: num(r[4]), spellId: num(r[7]),
      name: r[13] as string, specs: arrN(r[14]).filter((x) => x !== 0), subTree: num(r[16]), nodeType: num(r[17]), selectionIndex: num(r[12]),
    })));
  }
  gemProperties(): Map<number, number> {
    return this.once('gems', () => new Map((parseIncArray(this.files.gem_data, '__gem_property_data', true) as IncValue[][])
      .map((r) => [num(r[0]), num(r[1])])));
  }
  enchantments(): Map<number, Enchantment> {
    return this.once('ench', () => new Map((parseIncArray(this.files.spell_item_enchantment, '__spell_item_ench_data', true) as IncValue[][])
      .map((r) => [num(r[0]), {
        id: num(r[0]), scaling: num(r[2]), maxScalingLevel: num(r[4]), types: arrN(r[9]), amounts: arrN(r[10]),
        props: arrN(r[11]), coeffs: arrN(r[12]), name: r[14] as string,
      }])));
  }
  /** enchant id, rank, item class, inventory type mask, subclass mask, tokenized name */
  permanentEnchants(): { enchantId: number; rank: number; itemClass: number; invMask: number; token: string }[] {
    return this.once('pench', () => (parseIncArray(this.files.permanent_enchant, '__permanent_enchant_data', true) as IncValue[][])
      .map((r) => ({ enchantId: num(r[0]), rank: num(r[1]), itemClass: num(r[2]), invMask: num(r[3]), token: r[5] as string })));
  }
  items(): Map<number, SimcItem> {
    return this.once('items', () => {
      const t = this.files.item_data;
      const stats = parseIncArray(t, '__item_stats_data', false) as IncValue[][];
      const out = new Map<number, SimcItem>();
      // Chunks __item_data_chunk0..N; parse errors propagate (a broken chunk must not silently drop the rest).
      if (!hasIncArray(t, '__item_data_chunk0')) throw new Error('item_data.inc: no __item_data_chunk0');
      for (let c = 0; hasIncArray(t, `__item_data_chunk${c}`); c++) {
        const chunk = parseIncArray(t, `__item_data_chunk${c}`, true) as IncValue[][];
        for (const r of chunk) {
          const ref = /\[(\d+)\]/.exec(String(r[17]));
          const count = num(r[18]);
          const st = ref ? stats.slice(Number(ref[1]), Number(ref[1]) + count).map((s) => ({ type: num(s[0]), alloc: num(s[1]), socketMul: num(s[2]) })) : [];
          out.set(num(r[1]), {
            id: num(r[1]), name: r[0] as string, level: num(r[5]), quality: num(r[9]), invType: num(r[10]),
            itemClass: num(r[11]), subclass: num(r[12]), gemProps: num(r[22]), stats: st,
          });
        }
      }
      return out;
    });
  }
  /** __item_bonus_data rows in file order: entry id, bonus id, type, value_1..value_4, index (item_bonus_entry_t). */
  itemBonuses(): { id: number; bonusId: number; type: number; value1: number; value2: number; index: number }[] {
    return this.once('bonus', () => (parseIncArray(this.files.item_bonus, '__item_bonus_data', true) as IncValue[][])
      .map((r) => ({ id: num(r[0]), bonusId: num(r[1]), type: num(r[2]), value1: num(r[3]), value2: num(r[4]), index: num(r[7]) })));
  }
  /** item id → spell ids of its on-use/equip effects. */
  itemEffects(): Map<number, number[]> {
    return this.once('itemeff', () => {
      const m = new Map<number, number[]>();
      for (const r of parseIncArray(this.files.item_effect, '__item_effect_data', true) as IncValue[][]) {
        const item = num(r[2]);
        (m.get(item) ?? m.set(item, []).get(item)!).push(num(r[1]));
      }
      return m;
    });
  }
}
