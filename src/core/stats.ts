import { STATS, zeroStats } from './types';
import type { BuffDef, DrBracket, RaceDef, SeasonData, SpecDef, Stat, StatVector, TimeOfDay } from './types';

/** Apply diminishing returns to a pre-DR percentage (brackets keyed on pre-DR %). */
function applyDr(pre: number, dr: DrBracket[]): number {
  if (pre <= 0) return 0;
  const b = [...dr].sort((x, y) => x.fromPct - y.fromPct);
  let out = 0;
  for (let i = 0; i < b.length; i++) {
    const from = b[i].fromPct;
    if (pre <= from) break;
    const to = i + 1 < b.length ? b[i + 1].fromPct : Infinity;
    out += (Math.min(pre, to) - from) * (1 - b[i].penalty);
  }
  return out;
}

/** The race with its time-of-day % (Night Elf Touch of Elune) for the chosen time added to `pct`; unchanged without one. */
export function raceAt(race: RaceDef, time: TimeOfDay): RaceDef {
  const extra = race.timeOfDay?.[time];
  if (!extra) return race;
  const pct = { ...race.pct };
  for (const [s, v] of Object.entries(extra) as [Stat, number][]) pct[s] = (pct[s] ?? 0) + v;
  return { ...race, pct };
}

/**
 * Above this mastery coefficient (% per mastery point) a mastery % is counted per point, not per %. Only Mistweaver
 * (31.185: the sheet shows 250–1000 %) is there; every other spec is 0.27–3 and counts per %, as before.
 */
export const MASTERY_PER_POINT_ABOVE = 5;

/** What 1 % of `stat` is worth next to 1 % of crit: in the search's miss and in "target hit" (Mistweaver mastery: 1 / 31.185). */
export function missWeight(stat: Stat, masteryCoef: number): number {
  return stat === 'mastery' && masteryCoef > MASTERY_PER_POINT_ABOVE ? 1 / masteryCoef : 1;
}

/** Highest target % a field accepts: 100, and for mastery 100 points' worth (Resto Shaman 300 %, Mistweaver 3119 %). */
export function targetMaxPct(stat: Stat, masteryCoef: number): number {
  return stat === 'mastery' ? Math.max(100, Math.ceil(100 * masteryCoef)) : 100;
}

/** Rating-derived %, DR applied; mastery (points) multiplied by masteryCoef. */
export function ratingToPct(stat: Stat, rating: number, data: Pick<SeasonData, 'ratingPerPct' | 'dr'>, masteryCoef: number): number {
  if (rating <= 0) return 0;
  const pct = applyDr(rating / data.ratingPerPct[stat], data.dr);
  return stat === 'mastery' ? pct * masteryCoef : pct;
}

export interface StatContext { spec: SpecDef; race: RaceDef; talentRanks: Record<number, number>; buffs: BuffDef[]; }

function compute(rating: StatVector, ctx: StatContext, data: SeasonData, withBuffs: boolean): StatVector {
  const { spec, race, talentRanks } = ctx;
  const buffs = withBuffs ? ctx.buffs : [];
  const out = zeroStats();
  for (const s of STATS) {
    // Rating: gear + buff rating, scaled by all multipliers (multiplicative), then race flat.
    let mult = (1 + (spec.passiveRatingMult[s] ?? 0)) * (1 + (race.ratingMult[s] ?? 0));
    // Flat percentage sources (mastery: points).
    const flat: number[] = [spec.basePct[s] ?? 0, spec.passivePct[s] ?? 0, race.pct[s] ?? 0];
    for (const t of spec.statTalents) {
      const rank = talentRanks[t.nodeId] ?? 0;
      if (!rank) continue;
      mult *= 1 + (t.perRankRatingMult?.[s] ?? 0) * rank;
      flat.push((t.perRankPct[s] ?? 0) * rank);
    }
    let r = rating[s];
    for (const b of buffs) {
      r += b.rating[s] ?? 0;
      flat.push(b.pct[s] ?? 0);
    }
    const fromRating = ratingToPct(s, r * mult + (race.ratingFlat[s] ?? 0), data, spec.masteryCoef);
    if (s === 'haste') {
      // haste sources multiply: (1+rating%)(1+a)(1+b)... - 1
      out[s] = (flat.reduce((p, x) => p * (1 + x / 100), 1 + fromRating / 100) - 1) * 100;
    } else if (s === 'mastery') {
      out[s] = flat.reduce((p, x) => p + x, 0) * spec.masteryCoef + fromRating;
    } else {
      out[s] = flat.reduce((p, x) => p + x, 0) + fromRating;
    }
  }
  return out;
}

/**
 * The gear rating (items, gems, enchants) one stat needs to reach `pct` in the chosen column: computePercents run
 * backwards. 0 when base, race and talents already reach it. Rounded to whole rating, as the game shows it.
 */
export function gearRatingFor(stat: Stat, pct: number, ctx: StatContext, data: SeasonData, column: 'noBuffs' | 'withBuffs'): number {
  const at = (r: number) => compute({ ...zeroStats(), [stat]: r }, ctx, data, column === 'withBuffs')[stat];
  if (at(0) >= pct) return 0;
  let lo = 0, hi = 1000;
  while (at(hi) < pct && hi < 1e7) hi *= 2;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (at(mid) < pct) lo = mid; else hi = mid; }
  return Math.round(hi);
}

export function computePercents(rating: StatVector, ctx: StatContext, data: SeasonData): { noBuffs: StatVector; withBuffs: StatVector } {
  return { noBuffs: compute(rating, ctx, data, false), withBuffs: compute(rating, ctx, data, true) };
}
