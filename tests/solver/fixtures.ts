import type { Candidate, SolveProblem } from '../../src/solver/model';
import type { BuffDef, GemDef, RaceDef, SeasonData, Slot, SpecDef, StatVector } from '../../src/core/types';
import { zeroStats } from '../../src/core/types';

export const dr = [
  { fromPct: 0, penalty: 0 }, { fromPct: 30, penalty: 0.1 }, { fromPct: 40, penalty: 0.2 },
  { fromPct: 50, penalty: 0.3 }, { fromPct: 60, penalty: 0.4 }, { fromPct: 80, penalty: 0.5 },
];
export const data = { ratingPerPct: { crit: 700, haste: 700, mastery: 700, vers: 700 }, dr } as unknown as SeasonData;

export const spec = (o: Partial<SpecDef> = {}): SpecDef => ({
  id: 1, classId: 1, className: 'X', name: 'X', armorType: 'plate', primaryStat: 'str',
  basePct: { crit: 0, haste: 0, mastery: 0, vers: 0 }, masteryCoef: 1, passivePct: {}, passiveRatingMult: {},
  weapons: { twoHand: false, dualWield: false, titansGrip: false, offHandTypes: ['shield'], mainHandTypes: ['sword_1h'] },
  statTalents: [], ...o,
});
export const race = (o: Partial<RaceDef> = {}): RaceDef => ({ id: 'r', name: 'R', pct: {}, ratingFlat: {}, ratingMult: {}, ...o });
export const buff = (o: Partial<BuffDef>): BuffDef => ({ id: 1, kind: 'flask', name: 'b', rating: {}, pct: {}, ...o });
export const gem = (o: Partial<GemDef>): GemDef => ({ id: 1, name: 'g', rating: {}, uniqueLimit: null, ...o });

export function cand(id: string, slot: Slot, rating: Partial<StatVector> = {}, o: Partial<Candidate> = {}): Candidate {
  return {
    id, baseId: id, itemId: 1, name: id, icon: 'inv_misc_questionmark', quality: 4, slot, ilvl: 300, rating: { ...zeroStats(), ...rating }, catalyzed: false, isTier: false,
    uniqueGroup: null, embellished: false, sockets: 0, canAddSocket: false, sourceLabel: 'test',
    weaponType: slot === 'main_hand' ? 'sword_1h' : slot === 'off_hand' ? 'shield' : slot === 'two_hand' ? 'sword_2h' : null,
    mainHandOnly: false, ...o,
  };
}

const ARMOR: Slot[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet'];

/** Zero-rating fillers so every required position can be filled, except the listed slots. */
export function fillers(except: Slot[] = []): Candidate[] {
  const out: Candidate[] = [];
  for (const s of ARMOR) if (!except.includes(s)) out.push(cand(`fill_${s}`, s));
  if (!except.includes('finger')) out.push(cand('fill_finger_a', 'finger'), cand('fill_finger_b', 'finger'));
  if (!except.includes('trinket')) out.push(cand('fill_trinket_a', 'trinket'), cand('fill_trinket_b', 'trinket'));
  if (!except.includes('main_hand')) out.push(cand('fill_main_hand', 'main_hand'));
  if (!except.includes('off_hand')) out.push(cand('fill_off_hand', 'off_hand'));
  return out;
}

export function problem(o: Partial<SolveProblem> = {}): SolveProblem {
  return {
    candidates: fillers(), gems: [], enchants: [], flasks: [], foods: [], raidBuffs: [],
    ctx: { spec: spec(), race: race(), talentRanks: {} }, data, targets: {}, weights: {}, column: 'noBuffs',
    requireSet: false, catalystCharges: null, locked: {}, ...o,
  };
}
