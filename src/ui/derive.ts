import { parseSimc, type SimcProfile } from '../core/simc';
import { equippedRating } from '../core/candidates';
import { decodeLoadout, statTalentRanks } from '../core/talents';
import { computePercents } from '../core/stats';
import type { BuffDef, SeasonData, SpecDef, StatVector } from '../core/types';
import type { Inputs } from './state';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Match a SimC class/spec name ("deathknight", "beast_mastery") to the data's spec. */
export function findSpecFor(data: SeasonData, profile: Pick<SimcProfile, 'className' | 'specName'>): SpecDef | undefined {
  return data.specs.find((s) => norm(s.className) === norm(profile.className) && norm(s.name) === norm(profile.specName));
}

export function findRaceFor(data: SeasonData, race: string) {
  return data.races.find((r) => norm(r.id) === norm(race) || norm(r.name) === norm(race));
}

export function tryParseSimc(text: string | null): SimcProfile | null {
  if (!text) return null;
  try { return parseSimc(text); } catch { return null; }
}

/** Stat-talent ranks for the loadout (the field, else the SimC profile's); {} when absent or undecodable. */
export function talentRanksFor(loadout: string | null, spec: SpecDef, data: SeasonData): Record<number, number> {
  const order = data.talentNodeOrder[spec.classId];
  if (!loadout || !order) return {};
  try { return statTalentRanks(decodeLoadout(loadout, order, data.talentMaxRanks).ranks, spec); } catch { return {}; }
}

export interface CurrentPct { pct: StatVector; ignored: string[]; }

/** Percentages of what the SimC profile wears, in the chosen column. Null without a usable profile/spec/race. */
export function currentPercents(inputs: Inputs, data: SeasonData): CurrentPct | null {
  const profile = tryParseSimc(inputs.simcText);
  if (!profile) return null;
  const spec = data.specs.find((s) => s.id === inputs.specId);
  const race = data.races.find((r) => r.id === inputs.raceId);
  if (!spec || !race) return null;
  const { rating, ignored } = equippedRating(profile, data);
  const ranks = talentRanksFor(inputs.loadout ?? profile.talents, spec, data);
  // Raid buffs always count; flask/food only when locked ("Auto" is the solver's pick, unknown here).
  const buffs: BuffDef[] = data.buffs.filter((b) => b.kind === 'raid' || b.id === inputs.lockedFlask || b.id === inputs.lockedFood);
  const all = computePercents(rating, { spec, race, talentRanks: ranks, buffs }, data);
  return { pct: all[inputs.column], ignored: ignored.map((i) => i.name) };
}
