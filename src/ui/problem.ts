import type { Candidate } from '../solver/model';
import { missWeight, raceAt } from '../core/stats';
import { bagCandidates, catalystChargesFrom, equippedRating, wishlistCandidates } from '../core/candidates';
import type { RatingIgnoredReason } from '../core/candidates';
import type { SimcProfile } from '../core/simc';
import { STATS } from '../core/types';
import { applyWeaponMeta } from '../core/weaponMeta';
import { applyTrinketMeta } from '../core/trinketMeta';
import type { BuffDef, Position, SeasonData, SpecDef } from '../core/types';
import { candidateGroups, groupOf, GROUPS, POSITIONS } from '../solver/model';
import type { SolveProblem } from '../solver/model';
import type { Key } from '../i18n';
import { talentRanksFor } from './derive';
import { isItemLock, lockMatches } from '../solver/locks';
import { dedupeLocks, NO_BUFF, type Inputs } from './state';

export interface IgnoredEntry { name: string; itemId: number; reason: RatingIgnoredReason; }
export interface BuiltProblem {
  problem: SolveProblem; ignored: IgnoredEntry[]; skipped: number;
  /** Locked positions whose item is not available in this run (other mode, level or export); left out of the problem. */
  droppedLocks: Position[];
  /** What no set can get past, said plainly when the solver finds none. */
  gaps: Gaps;
}

/** Positions no candidate can fill, and how many tier slots the candidates cover (a 4-piece set needs 4). */
export interface Gaps { slots: Position[]; tierSlots: number; }

/** Why no set may exist: slots with nothing to wear, too few tier slots. Rings and trinkets need two items. */
export function gapsOf(p: SolveProblem, spec: SpecDef): Gaps {
  const count = new Map<string, number>();
  for (const c of p.candidates) for (const g of candidateGroups(c, spec)) count.set(g, (count.get(g) ?? 0) + 1);
  const has = (g: string) => count.get(g) ?? 0;
  const twoHanderInMain = p.candidates.some((c) => c.slot === 'two_hand' && candidateGroups(c, spec).includes('main_hand'));
  const slots: Position[] = [];
  for (const g of GROUPS) {
    if (g.name === 'off_hand') { if (!has('off_hand') && !twoHanderInMain) slots.push('off_hand'); continue; }
    g.positions.slice(has(g.name)).forEach((pos) => slots.push(pos));
  }
  const tierSlots = new Set(p.candidates.filter((c) => c.isTier).map((c) => c.slot)).size;
  return { slots, tierSlots };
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

/** Spark of Tides gathered by `now`: one a week from the season start, the first week included (catch-up keeps you at the cap). */
export function sparksAvailable(seasonStart: string, now: Date): number {
  const days = Math.floor((now.getTime() - Date.parse(`${seasonStart}T00:00:00Z`)) / 86400000);
  return days < 0 ? 0 : Math.floor(days / 7) + 1;
}

/** Sparks the wishlist may spend: the user's number, else the count since the season start; null when unknown. */
export function sparksFor(inputs: Inputs, data: SeasonData): number | null {
  if (inputs.sparks !== null) return inputs.sparks;
  return data.meta.seasonStart ? sparksAvailable(data.meta.seasonStart, new Date()) : null;
}

/**
 * "Highest available": the top of the upgrade tracks, or higher where a source drops above them (the last two Mythic
 * raid bosses drop 344, "Myth 9/6"). Each item is still capped by its own source.
 */
export function maxTrackIlvl(data: SeasonData): number {
  // A source above the tracks counts only where the data can rate items at that level.
  const above = data.items.flatMap((i) => i.sources.map((s) => s.maxIlvl)).filter((l) => data.scaling.budget[l] !== undefined && data.scaling.crMultiplier[l] !== undefined);
  const all = [...data.tracks.flatMap((t) => t.ilvls), ...above];
  return all.length ? Math.max(...all) : Infinity;
}

/**
 * Average item level of what the profile wears; items with an unknown ilvl (0) are left out. Null when none.
 * A two-hander with nothing in the off hand counts for both hands, like the solver's avgIlvl (and the game).
 */
export function equippedAvgIlvl(profile: SimcProfile, data: SeasonData): number | null {
  const main = profile.equipped.find((i) => i.position === 'main_hand');
  const lone2h = main && !profile.equipped.some((i) => i.position === 'off_hand') && data.items.find((x) => x.id === main.itemId)?.slot === 'two_hand';
  const ilvls = [...profile.equipped, ...(lone2h ? [main] : [])].map((i) => i.ilvl).filter((l) => l > 0);
  return ilvls.length ? ilvls.reduce((a, b) => a + b, 0) / ilvls.length : null;
}

/**
 * Track item levels worth planning for. The first Adventurer steps are below anything raids, dungeons or crafting give
 * (the lowest raid drop is the Veteran track's first level), so a wishlist at them would show items that do not exist.
 */
export function plannableLevels(data: SeasonData): number[] {
  const lowest = data.tracks.find((t) => t.id === 'veteran')?.ilvls[0] ?? 0;
  return [...new Set(data.tracks.flatMap((t) => t.ilvls))].filter((l) => l >= lowest).sort((a, b) => a - b);
}

/**
 * The wishlist level as a track item level: the nearest one (ties go down), or null ("highest available") for null or
 * when the data has no tracks. Hash / storage input can hold any number; only track levels have scaling data.
 */
export function snapLevel(level: number | null, data: SeasonData): number | null {
  const all = plannableLevels(data);
  if (level === null || all.length === 0) return null;
  return all.reduce((best, x) => (Math.abs(x - level) < Math.abs(best - level) ? x : best), all[0]);
}

export function buildProblem(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): BuildResult {
  const err = problemError(inputs, data, profile);
  if (err) return { error: err };
  const spec = data.specs.find((s) => s.id === inputs.specId)!;
  const race = raceAt(data.races.find((r) => r.id === inputs.raceId)!, inputs.timeOfDay);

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
    const w = wishlistCandidates(data, spec, { level: snapLevel(inputs.level, data) ?? maxTrackIlvl(data), countVault: false, noRaid: inputs.sources === 'noRaid' });
    candidates = w.candidates;
    skipped = w.skipped;
  }

  // Locks from another mode, another export or older data would make the model infeasible: keep only ids that exist,
  // whose item can fill the locked position, and one lock per physical item (rings / trinkets are pooled).
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const fits: Partial<Record<Position, string>> = {};
  for (const pos of POSITIONS) {
    const id = inputs.locked[pos];
    if (id === undefined) continue;
    const g = groupOf(pos).name;
    const fitsHere = (c: Candidate) => candidateGroups(c, spec).includes(g);
    const ok = isItemLock(id) ? candidates.some((c) => lockMatches(id, c.id) && fitsHere(c)) : (byId.has(id) && fitsHere(byId.get(id)!));
    if (ok) fits[pos] = id;
  }
  // Item locks collapse with any lock of the same item; exact locks keep the candidate's baseId (crafted pairs differ).
  const locked = dedupeLocks(fits, (id) => (isItemLock(id) ? id.slice(0, -1).replace(/~cat$/, '') : byId.get(id)!.baseId));
  const droppedLocks = POSITIONS.filter((pos) => inputs.locked[pos] !== undefined && locked[pos] === undefined);

  // Weapons and trinkets outside what top players wear are left out; locked items always stay.
  const lockIds = Object.values(locked) as string[];
  const isLocked = (c: Candidate) => lockIds.some((id) => (isItemLock(id) ? lockMatches(id, c.id) : id === c.id));
  const owned = inputs.mode === 'bag';
  candidates = applyTrinketMeta(applyWeaponMeta(candidates, spec, isLocked, owned), spec, isLocked, owned);

  // "None" leaves the list empty, so the solver adds no buff of that kind.
  const offer = (kind: BuffDef['kind'], choice: number | null) => (choice === NO_BUFF ? [] : data.buffs.filter((b) => b.kind === kind));
  const flasks = offer('flask', inputs.lockedFlask);
  const foods = offer('food', inputs.lockedFood);
  const oils = offer('oil', inputs.lockedOil);
  const problem: SolveProblem = {
    candidates, gems: data.gems, enchants: data.enchants, flasks, foods, oils,
    raidBuffs: data.buffs.filter((b) => b.kind === 'raid' && inputs.raidBuffs.includes(b.id)),
    ctx: { spec, race, talentRanks: talentRanksFor(inputs.loadout ?? profile?.talents ?? null, spec, data) },
    // Every stat counts the same per %, except a mastery shown in hundreds of % (Mistweaver): it counts per point.
    data, targets: inputs.targets, weights: missWeight('mastery', spec.masteryCoef) === 1 ? {} : { mastery: missWeight('mastery', spec.masteryCoef) }, column: inputs.column, requireSet: inputs.requireSet,
    catalystCharges, locked, sparks: inputs.mode === 'wishlist' ? sparksFor(inputs, data) : null,
  };
  if (inputs.lockedFlask !== null && flasks.some((b) => b.id === inputs.lockedFlask)) problem.lockedFlask = inputs.lockedFlask;
  if (inputs.lockedFood !== null && foods.some((b) => b.id === inputs.lockedFood)) problem.lockedFood = inputs.lockedFood;
  if (inputs.lockedOil !== null && oils.some((b) => b.id === inputs.lockedOil)) problem.lockedOil = inputs.lockedOil;
  return { problem, ignored, skipped, droppedLocks, gaps: gapsOf(problem, spec) };
}

/** Display name of a locked candidate id (`w:<itemId>[:pair][~cat]`, `b:<export index>[~cat]`); the id itself if unknown. */
export function lockLabel(id: string, data: SeasonData, profile: SimcProfile | null): { name: string; catalyzed: boolean; icon: string; quality: number; anyVariant: boolean } {
  const catalyzed = id.endsWith('~cat');
  const m = /^([wb]):(\d+)/.exec(id);
  let name: string | undefined;
  let itemId: number | undefined;
  if (m && m[1] === 'w') { itemId = Number(m[2]); name = data.items.find((i) => i.id === itemId)?.name; }
  if (m && m[1] === 'b' && profile) { const it = [...profile.equipped, ...profile.bags][Number(m[2])]; name = it?.name; itemId = it?.itemId; }
  const def = itemId === undefined ? undefined : data.items.find((i) => i.id === itemId);
  return { name: name ?? id, catalyzed, icon: def?.icon ?? '', quality: def?.quality ?? 1, anyVariant: isItemLock(id) };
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
