import { bagCandidates, catalystChargesFrom, equippedRating, wishlistCandidates } from '../core/candidates';
import type { RatingIgnoredReason } from '../core/candidates';
import type { SimcProfile } from '../core/simc';
import { STATS } from '../core/types';
import type { Position, SeasonData } from '../core/types';
import type { SolveProblem } from '../solver/model';
import type { Key } from '../i18n';
import { talentRanksFor } from './derive';
import type { Inputs } from './state';

export interface IgnoredEntry { name: string; itemId: number; reason: RatingIgnoredReason; }
export interface BuiltProblem {
  problem: SolveProblem; ignored: IgnoredEntry[]; skipped: number;
  /** Locked positions whose item is not available in this run (other mode, level or export); left out of the problem. */
  droppedLocks: Position[];
}
/** `error` is an i18n key, translated where it is shown. */
export type BuildResult = BuiltProblem | { error: Key };

const hasTargets = (i: Inputs) => STATS.some((s) => typeof i.targets[s] === 'number' && Number.isFinite(i.targets[s]));

/** Why the inputs cannot be solved yet (i18n key), or null. Cheap: no candidate generation. */
export function problemError(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): Key | null {
  if (!data.specs.some((s) => s.id === inputs.specId)) return 'solveNeedSpec';
  if (!data.races.some((r) => r.id === inputs.raceId)) return 'solveNeedRace';
  if (!hasTargets(inputs)) return 'solveNeedTargets';
  if (inputs.mode === 'bag' && !profile) return 'solveNeedSimc';
  return null;
}

/** Highest item level over all upgrade tracks ("highest available"). */
export function maxTrackIlvl(data: SeasonData): number {
  const all = data.tracks.flatMap((t) => t.ilvls);
  return all.length ? Math.max(...all) : Infinity;
}

/** Average item level of what the profile wears; items with an unknown ilvl (0) are left out. Null when none. */
export function equippedAvgIlvl(profile: SimcProfile): number | null {
  const ilvls = profile.equipped.map((i) => i.ilvl).filter((l) => l > 0);
  return ilvls.length ? ilvls.reduce((a, b) => a + b, 0) / ilvls.length : null;
}

export function buildProblem(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): BuildResult {
  const err = problemError(inputs, data, profile);
  if (err) return { error: err };
  const spec = data.specs.find((s) => s.id === inputs.specId)!;
  const race = data.races.find((r) => r.id === inputs.raceId)!;

  let candidates: SolveProblem['candidates'];
  let ignored: IgnoredEntry[] = [];
  let skipped = 0;
  let catalystCharges: number | null = null;
  if (inputs.mode === 'bag') {
    const bag = bagCandidates(data, spec, profile!);
    candidates = bag.candidates;
    // Gems / enchants the data does not know are only reported (the solver picks gems and enchants itself).
    const extra = equippedRating(profile!, data).ignored.filter((i) => i.reason === 'unknown_gem' || i.reason === 'unknown_enchant');
    ignored = [...bag.ignored, ...extra];
    catalystCharges = inputs.catalystCharges ?? catalystChargesFrom(profile!, data);
  } else {
    const w = wishlistCandidates(data, spec, { level: inputs.level ?? maxTrackIlvl(data), countVault: inputs.countVault });
    candidates = w.candidates;
    skipped = w.skipped;
  }

  // Locks from another mode or older data would make the model infeasible: keep only ids that exist.
  const ids = new Set(candidates.map((c) => c.id));
  const locked: Partial<Record<Position, string>> = {};
  const droppedLocks: Position[] = [];
  for (const [pos, id] of Object.entries(inputs.locked) as [Position, string][]) {
    if (ids.has(id)) locked[pos] = id; else droppedLocks.push(pos);
  }

  const flasks = data.buffs.filter((b) => b.kind === 'flask');
  const foods = data.buffs.filter((b) => b.kind === 'food');
  const problem: SolveProblem = {
    candidates, gems: data.gems, enchants: data.enchants, flasks, foods, raidBuffs: data.buffs.filter((b) => b.kind === 'raid'),
    ctx: { spec, race, talentRanks: talentRanksFor(inputs.loadout ?? profile?.talents ?? null, spec, data) },
    data, targets: inputs.targets, weights: inputs.weights, column: inputs.column, requireSet: inputs.requireSet,
    catalystCharges, locked,
  };
  if (inputs.lockedFlask !== null && flasks.some((b) => b.id === inputs.lockedFlask)) problem.lockedFlask = inputs.lockedFlask;
  if (inputs.lockedFood !== null && foods.some((b) => b.id === inputs.lockedFood)) problem.lockedFood = inputs.lockedFood;
  return { problem, ignored, skipped, droppedLocks };
}

/** Display name of a locked candidate id (`w:<itemId>[:pair][~cat]`, `b:<export index>[~cat]`); the id itself if unknown. */
export function lockLabel(id: string, data: SeasonData, profile: SimcProfile | null): { name: string; catalyzed: boolean } {
  const catalyzed = id.endsWith('~cat');
  const m = /^([wb]):(\d+)/.exec(id);
  let name: string | undefined;
  if (m && m[1] === 'w') name = data.items.find((i) => i.id === Number(m[2]))?.name;
  if (m && m[1] === 'b' && profile) name = [...profile.equipped, ...profile.bags][Number(m[2])]?.name;
  return { name: name ?? id, catalyzed };
}

function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}
/** Same inputs, ignoring key order (locks and targets are edited by spreading). */
export function sameInputs(a: Inputs, b: Inputs): boolean {
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}
