/** Specs (base, mastery, passives, stat talents), races and talent tree layout. */
import type { RaceDef, SpecDef, StatVector } from '../../src/core/types';
import { hasAttr, SX_PASSIVE, type SimcData, type Spell, type Trait } from './sources/simc';
import { hasStats, isEmpty, spellStats } from './spell-stats';
import { CLASSES, MASTERY_COEF_CONFIRMED, MASTERY_COEF_RANGE, RACE_TIME_OF_DAY, RACES, SPECS, SPECS_WITHOUT_MASTERY_COEF, STAT_EFFECT_SCALE } from './season-config';

/** player_t::init_base_stats: base crit 5 % (dbc_t::all_crit_base), base mastery 8 points. */
const BASE: StatVector = { crit: 5, haste: 0, mastery: 8, vers: 0 };
const TREE_CLASS = 1, TREE_SPEC = 2, TREE_HERO = 3;
const NODE_TIERED = 1, NODE_CHOICE = 2;

export interface CharacterReport { unrepresentable: string[]; choiceNodeStatTalents: string[]; excludedSpecs: string[]; }

/** A passive, non-stacking, unlimited-duration spell that is not tied to a shapeshift form. */
const permanent = (sp: Spell | undefined): sp is Spell =>
  !!sp && hasAttr(sp, SX_PASSIVE) && sp.stanceMask === 0 && sp.duration === 0 && sp.maxStack <= 1;

const merge = (into: Partial<StatVector>, from: Partial<StatVector>) => {
  for (const [k, v] of Object.entries(from) as [keyof StatVector, number][]) into[k] = Math.round(((into[k] ?? 0) + v) * 1e6) / 1e6;
};

export function extractSpecs(simc: SimcData, report: CharacterReport): SpecDef[] {
  const spells = simc.spells();
  const mastery = simc.masterySpells();
  const traits = simc.traits();
  // Entries of each node in selection-index order (trait row field 12): the order of choice indexes and tier filling.
  // SimC's parse_traits_hash uses file order; the sort keeps both in step should a data drop list entries out of order.
  const nodeEntries = new Map<number, Trait[]>();
  for (const t of traits) (nodeEntries.get(t.nodeId) ?? nodeEntries.set(t.nodeId, []).get(t.nodeId)!).push(t);
  for (const list of nodeEntries.values()) list.sort((a, b) => a.selectionIndex - b.selectionIndex);
  const out: SpecDef[] = [];
  for (const [idStr, rule] of Object.entries(SPECS)) {
    const id = Number(idStr);
    const cls = CLASSES[rule.classId];
    const mSpell = spells.get(mastery.get(id) ?? -1);
    // player_t::mastery_coefficient(): effect #1 of the mastery spell, sp_coeff = % per mastery point.
    const coef = mSpell?.effects[0]?.spCoeff;
    if (!coef) throw new Error(`no mastery coefficient for spec ${id}`);
    if ((coef < MASTERY_COEF_RANGE.min || coef > MASTERY_COEF_RANGE.max) && !MASTERY_COEF_CONFIRMED[id]) {
      // Not a stat-sheet coefficient (e.g. a heal coefficient): never ship it. Known cases are listed with a reason.
      const why = SPECS_WITHOUT_MASTERY_COEF[id];
      if (!why) throw new Error(`spec ${id}: mastery coefficient ${coef} outside ${MASTERY_COEF_RANGE.min}–${MASTERY_COEF_RANGE.max}; confirm it in MASTERY_COEF_CONFIRMED or list it in SPECS_WITHOUT_MASTERY_COEF`);
      report.excludedSpecs.push(`spec ${id} ${rule.name}: not shipped, ${why}`);
      continue;
    }

    const passivePct: Partial<StatVector> = {}, passiveRatingMult: Partial<StatVector> = {};
    for (const ss of simc.specSpells()) {
      if (!(ss.specId === id || (ss.specId === 0 && ss.classId === rule.classId))) continue;
      const sp = spells.get(ss.spellId);
      if (!permanent(sp)) continue;
      const st = spellStats(sp);
      merge(passivePct, st.pct);
      merge(passiveRatingMult, st.ratingMult);
      if (!isEmpty(st.ratingFlat)) report.unrepresentable.push(`spec ${id} ${sp.name}: flat rating ${JSON.stringify(st.ratingFlat)}`);
    }

    const statTalents: SpecDef['statTalents'] = [];
    for (const t of traits) {
      if (t.classId !== rule.classId || !traitAppliesTo(t, id)) continue;
      const sp = spells.get(t.spellId);
      if (!permanent(sp)) continue;
      const st = spellStats(sp, STAT_EFFECT_SCALE[sp.id]);
      if (!hasStats(st)) continue;
      if (!isEmpty(st.ratingFlat)) report.unrepresentable.push(`spec ${id} talent ${t.name}: flat rating ${JSON.stringify(st.ratingFlat)}`);
      if (isEmpty(st.pct) && isEmpty(st.ratingMult)) continue;
      const entry: SpecDef['statTalents'][number] = { nodeId: t.nodeId, perRankPct: st.pct };
      if (!isEmpty(st.ratingMult)) entry.perRankRatingMult = st.ratingMult;
      // Choice node: the loadout's choice index picks one entry; tiered node: the rank fills entries in order.
      const siblings = nodeEntries.get(t.nodeId)!;
      const index = siblings.indexOf(t);
      if (t.nodeType === NODE_CHOICE) entry.choiceIndex = index;
      if (t.nodeType === NODE_TIERED) entry.tier = { offset: siblings.slice(0, index).reduce((a, x) => a + x.maxRanks, 0), max: t.maxRanks };
      if (t.nodeType === NODE_CHOICE || t.nodeType === NODE_TIERED) {
        report.choiceNodeStatTalents.push(`spec ${id} node ${t.nodeId} ${t.name} (${t.nodeType === NODE_CHOICE ? `choice index ${index}` : `tier offset ${entry.tier!.offset}, max ${t.maxRanks}`})`);
      }
      const dup = statTalents.find((x) => x.nodeId === t.nodeId);
      if (dup && JSON.stringify(dup) !== JSON.stringify(entry)) {
        throw new Error(`spec ${id} node ${t.nodeId}: two stat entries; talent ranks are keyed by node, extend statTalentRanks first`);
      }
      if (!dup) statTalents.push(entry);
    }

    out.push({
      id, classId: rule.classId, className: cls.name, name: rule.name, armorType: cls.armor, primaryStat: rule.primary,
      basePct: { ...BASE }, masteryCoef: coef, passivePct, passiveRatingMult,
      weapons: { twoHand: rule.twoHand, dualWield: rule.dualWield, titansGrip: rule.titansGrip, offHandTypes: rule.offHandTypes, mainHandTypes: rule.mainHandTypes },
      statTalents: statTalents.sort((a, b) => a.nodeId - b.nodeId),
    });
  }
  return out.sort((a, b) => a.classId - b.classId || a.id - b.id);
}

function traitAppliesTo(t: Trait, specId: number): boolean {
  if (t.tree === TREE_CLASS) return t.specs.length === 0 || t.specs.includes(specId);
  if (t.tree === TREE_SPEC || t.tree === TREE_HERO) return t.specs.includes(specId);
  return false;
}

/** `classesByBit`: playable-race bit (as in RACES[].bits) → class ids, from the game's CharBaseInfo table. */
export function extractRaces(simc: SimcData, classesByBit: Map<number, Set<number>>): RaceDef[] {
  const spells = simc.spells();
  return RACES.map((r) => {
    const classIds = [...new Set(r.bits.flatMap((b) => [...(classesByBit.get(b) ?? [])]))].sort((a, b) => a - b);
    const mask = r.bits.reduce((m, b) => m | (1n << BigInt(b - 1)), 0n);
    const pct: Partial<StatVector> = {}, ratingFlat: Partial<StatVector> = {}, ratingMult: Partial<StatVector> = {};
    const seen = new Set<number>();
    for (const rs of simc.racialSpells()) {
      if ((rs.raceMask & mask) === 0n || seen.has(rs.spellId)) continue;
      seen.add(rs.spellId);
      const sp = spells.get(rs.spellId);
      if (!permanent(sp)) continue;
      const st = spellStats(sp);
      merge(pct, st.pct);
      merge(ratingFlat, st.ratingFlat);
      merge(ratingMult, st.ratingMult);
    }
    const race: RaceDef = { id: r.id, name: r.name, pct, ratingFlat, ratingMult, classIds };
    const tod = RACE_TIME_OF_DAY[r.id];
    if (tod) {
      const of = (id: number) => {
        const sp = spells.get(id);
        if (!sp) throw new Error(`time-of-day racial spell ${id} missing`);
        const st = spellStats(sp);
        if (isEmpty(st.pct)) throw new Error(`time-of-day racial spell ${id} has no stat %`);
        return st.pct;
      };
      race.timeOfDay = { night: of(tod.night), day: of(tod.day) };
    }
    return race;
  });
}

/**
 * Loadout-string node order per class: every node of the class's trait tree (class, spec, hero and
 * hero-selection trees) sorted by node id ascending (simc player.cpp generate_tree_nodes, std::map order).
 * Max rank per node: tiered nodes sum their entries; others use the entry's max rank.
 */
export function extractTalentLayout(simc: SimcData) {
  const order: Record<number, number[]> = {};
  const maxRanks: Record<number, number> = {};
  const byNode = new Map<number, Trait[]>();
  for (const t of simc.traits()) {
    if (!CLASSES[t.classId]) continue;
    (byNode.get(t.nodeId) ?? byNode.set(t.nodeId, []).get(t.nodeId)!).push(t);
  }
  for (const [node, entries] of byNode) {
    const cls = entries[0].classId;
    (order[cls] ??= []).push(node);
    maxRanks[node] = entries[0].nodeType === NODE_TIERED
      ? entries.reduce((s, e) => s + e.maxRanks, 0)
      : Math.max(1, ...entries.map((e) => e.maxRanks));
  }
  for (const k of Object.keys(order)) order[Number(k)].sort((a, b) => a - b);
  return { talentNodeOrder: order, talentMaxRanks: maxRanks };
}
