import { parseSimc, type SimcProfile } from '../core/simc';
import { equippedRating } from '../core/candidates';
import { decodeLoadout, statTalentRanks } from '../core/talents';
import { computePercents, gearRatingFor, raceAt, type StatContext } from '../core/stats';
import type { BuffDef, Position, SeasonData, SpecDef, StatVector } from '../core/types';
import type { Inputs } from './state';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Match a SimC class/spec name ("deathknight", "beast_mastery") to the data's spec. */
export function findSpecFor(data: SeasonData, profile: Pick<SimcProfile, 'className' | 'specName'>): SpecDef | undefined {
  return data.specs.find((s) => norm(s.className) === norm(profile.className) && norm(s.name) === norm(profile.specName));
}

export function findRaceFor(data: SeasonData, race: string) {
  return data.races.find((r) => norm(r.id) === norm(race) || norm(r.name) === norm(race));
}

/** Races that can play the class of `specId` in the game (all races when no spec is chosen or the data has no table). */
export function racesForSpec(data: SeasonData, specId: number | null): SeasonData['races'] {
  const classId = data.specs.find((s) => s.id === specId)?.classId;
  if (classId === undefined) return data.races;
  return data.races.filter((r) => !r.classIds || r.classIds.includes(classId));
}

/**
 * The race to keep after the spec changes: the chosen one if the new class allows it, the only race the class allows
 * (Evoker → Dracthyr), or none.
 */
export function raceAfterSpecChange(data: SeasonData, specId: number | null, raceId: string | null): string | null {
  const allowed = racesForSpec(data, specId);
  if (raceId !== null && allowed.some((r) => r.id === raceId)) return raceId;
  return allowed.length === 1 ? allowed[0].id : null;
}

export function tryParseSimc(text: string | null): SimcProfile | null {
  if (!text) return null;
  try { return parseSimc(text); } catch { return null; }
}

/**
 * The class of the spec in a loadout's header: 'same' when it is the chosen spec's class (the class tree is shared, so
 * any spec of the class decodes with its node order), 'other' when it is another class or a spec not in the data.
 * Null when the string is empty or has no readable header.
 */
export function loadoutClass(loadout: string | null, spec: SpecDef, data: SeasonData): 'same' | 'other' | null {
  if (!loadout) return null;
  let head: number;
  try { head = decodeLoadout(loadout, [], data.talentMaxRanks).specId; } catch { return null; }
  return data.specs.find((s) => s.id === head)?.classId === spec.classId ? 'same' : 'other';
}

/**
 * Stat-talent ranks for the loadout (the field, else the SimC profile's); {} when absent, undecodable, or for another
 * class (its bits would be read with the wrong node order).
 */
export function talentRanksFor(loadout: string | null, spec: SpecDef, data: SeasonData): Record<number, number> {
  const order = data.talentNodeOrder[spec.classId];
  if (!loadout || !order || loadoutClass(loadout, spec, data) !== 'same') return {};
  try {
    const d = decodeLoadout(loadout, order, data.talentMaxRanks);
    return statTalentRanks(d.ranks, spec, d.choices);
  } catch { return {}; }
}

/** What a bag lock id (`b:<export index>`) points at: the export's item list in order. */
const bagItemsKey = (p: SimcProfile | null) =>
  p ? JSON.stringify([...p.equipped, ...p.bags].map((i) => [i.itemId, i.ilvl, i.slot, i.craftedStats ?? null, i.gemIds])) : '';

/**
 * Locks after the SimC text changes from `before` to `after`: bag locks (`b:` = a position in the export) are dropped
 * unless both texts list the same items in the same order, since the same index would now name another item.
 */
export function locksAfterSimcChange(locked: Partial<Record<Position, string>>, before: string | null, after: string | null): Partial<Record<Position, string>> {
  if (bagItemsKey(tryParseSimc(before)) === bagItemsKey(tryParseSimc(after)) && tryParseSimc(after)) return locked;
  return Object.fromEntries(Object.entries(locked).filter(([, id]) => !id!.startsWith('b:')));
}

export interface AccuracyNotes {
  /** No usable talents (no loadout, none in the export, or one for another class): talent stat bonuses are missing. */
  noTalents: boolean;
}

/** Which accuracy warnings apply to these inputs; none before a spec is chosen. */
export function accuracyNotes(inputs: Inputs, data: SeasonData): AccuracyNotes {
  const spec = data.specs.find((s) => s.id === inputs.specId);
  if (!spec) return { noTalents: false };
  const loadout = inputs.loadout ?? tryParseSimc(inputs.simcText)?.talents ?? null;
  return {
    noTalents: !loadout || loadoutClass(loadout, spec, data) !== 'same',
  };
}

/** The current % leaves out a flask / food / oil set to Auto (the solver picks it), so it can differ from a result. */
export const currentMissesConsumables = (inputs: Inputs) =>
  inputs.column === 'withBuffs' && (inputs.lockedFlask === null || inputs.lockedFood === null || inputs.lockedOil === null);

export interface CurrentPct { pct: StatVector; rating: StatVector; ignored: string[]; }

/** Spec, race, talents and the buffs that count in the chosen column's current % (raid, locked flask / food). */
function statContext(inputs: Inputs, data: SeasonData, profile: SimcProfile | null): StatContext | null {
  const spec = data.specs.find((s) => s.id === inputs.specId);
  const found = data.races.find((r) => r.id === inputs.raceId);
  if (!spec || !found) return null;
  const race = raceAt(found, inputs.timeOfDay);
  const ranks = talentRanksFor(inputs.loadout ?? profile?.talents ?? null, spec, data);
  // The raid buffs the group has; flask / food / oil only when chosen ("Auto" is the solver's pick, unknown here).
  const chosen = [inputs.lockedFlask, inputs.lockedFood, inputs.lockedOil];
  const buffs: BuffDef[] = data.buffs.filter((b) => (b.kind === 'raid' ? inputs.raidBuffs.includes(b.id) : chosen.includes(b.id)));
  return { spec, race, talentRanks: ranks, buffs };
}

/** Gear rating each targeted stat needs, in the chosen column. Null before a spec and race are chosen. */
export function targetRatings(inputs: Inputs, data: SeasonData): Partial<StatVector> | null {
  const ctx = statContext(inputs, data, tryParseSimc(inputs.simcText));
  if (!ctx) return null;
  const out: Partial<StatVector> = {};
  for (const [s, pct] of Object.entries(inputs.targets) as [keyof StatVector, number][]) out[s] = gearRatingFor(s, pct, ctx, data, inputs.column);
  return out;
}

/** Percentages of what the SimC profile wears, in the chosen column. Null without a usable profile/spec/race. */
export function currentPercents(inputs: Inputs, data: SeasonData): CurrentPct | null {
  const profile = tryParseSimc(inputs.simcText);
  if (!profile) return null;
  const ctx = statContext(inputs, data, profile);
  if (!ctx) return null;
  const { rating, ignored } = equippedRating(profile, data);
  const all = computePercents(rating, ctx, data);
  return { pct: all[inputs.column], rating, ignored: ignored.map((i) => i.name) };
}
