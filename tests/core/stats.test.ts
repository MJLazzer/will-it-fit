import { describe, it, expect } from 'vitest';
import { ratingToPct, computePercents, raceAt, missWeight, targetMaxPct } from '../../src/core/stats';
import { readFileSync } from 'node:fs';
import type { StatContext } from '../../src/core/stats';
import type { SeasonData, SpecDef, RaceDef, BuffDef } from '../../src/core/types';
import { zeroStats } from '../../src/core/types';

const dr = [
  { fromPct: 0, penalty: 0 }, { fromPct: 30, penalty: 0.1 }, { fromPct: 40, penalty: 0.2 },
  { fromPct: 50, penalty: 0.3 }, { fromPct: 60, penalty: 0.4 }, { fromPct: 80, penalty: 0.5 },
];
const rpp = { crit: 700, haste: 700, mastery: 700, vers: 700 };
const data = { ratingPerPct: rpp, dr } as unknown as SeasonData;

const spec = (o: Partial<SpecDef> = {}): SpecDef => ({
  id: 1, classId: 1, className: 'X', name: 'X', armorType: 'plate', primaryStat: 'str',
  basePct: { crit: 5, haste: 0, mastery: 0, vers: 0 }, masteryCoef: 1, passivePct: {}, passiveRatingMult: {},
  weapons: { twoHand: true, dualWield: false, titansGrip: false, offHandTypes: [], mainHandTypes: [] },
  statTalents: [], ...o,
});
const race = (o: Partial<RaceDef> = {}): RaceDef => ({ id: 'r', name: 'R', pct: {}, ratingFlat: {}, ratingMult: {}, ...o });
const ctx = (o: Partial<StatContext> = {}): StatContext => ({ spec: spec(), race: race(), talentRanks: {}, buffs: [], ...o });
const buff = (o: Partial<BuffDef>): BuffDef => ({ id: 1, kind: 'raid', name: 'b', rating: {}, pct: {}, ...o });
const rating = (o: Partial<Record<'crit' | 'haste' | 'mastery' | 'vers', number>>) => ({ ...zeroStats(), ...o });

describe('ratingToPct', () => {
  it('no DR below 30', () => expect(ratingToPct('crit', 700 * 30, data, 1)).toBeCloseTo(30, 10));
  it('applies bracket penalty on pre-DR pct (40 -> 39)', () => expect(ratingToPct('crit', 700 * 40, data, 1)).toBeCloseTo(39, 10));
  it('crosses several brackets (60 -> 30+9+8+... )', () => {
    // 30 + 10*.9 + 10*.8 + 10*.7 = 54
    expect(ratingToPct('crit', 700 * 60, data, 1)).toBeCloseTo(54, 10);
  });
  it('mastery multiplied by coef', () => expect(ratingToPct('mastery', 700 * 10, data, 2)).toBeCloseTo(20, 10));
  it('coef ignored for non-mastery', () => expect(ratingToPct('haste', 700 * 10, data, 2)).toBeCloseTo(10, 10));
  it('zero', () => expect(ratingToPct('vers', 0, data, 1)).toBe(0));
});

describe('computePercents', () => {
  it('spec example: base + race + rating, buff rating and buff pct', () => {
    const c = ctx({ race: race({ pct: { crit: 1 } }), buffs: [buff({ rating: { crit: 700 } }), buff({ pct: { vers: 3 } })] });
    const r = computePercents(rating({ crit: 7000 }), c, data);
    expect(r.noBuffs.crit).toBeCloseTo(16, 10);
    expect(r.withBuffs.crit).toBeCloseTo(17, 10);
    expect(r.noBuffs.vers).toBe(0);
    expect(r.withBuffs.vers).toBeCloseTo(3, 10);
  });

  it('R12: mastery pct sources are points times masteryCoef', () => {
    const c = ctx({
      spec: spec({ basePct: { crit: 5, haste: 0, mastery: 8, vers: 0 }, masteryCoef: 1.4, passivePct: { mastery: 2 } }),
      race: race({ pct: { mastery: 1 } }),
      talentRanks: { 7: 2 },
    });
    c.spec.statTalents = [{ nodeId: 7, perRankPct: { mastery: 1 } }];
    c.buffs = [buff({ pct: { mastery: 2 } })];
    const r = computePercents(rating({ mastery: 700 * 10 }), c, data);
    // (8+2+1+2 talent) = 13 pts * 1.4 = 18.2, + rating 10*1.4 = 14
    expect(r.noBuffs.mastery).toBeCloseTo(13 * 1.4 + 14, 10);
    expect(r.withBuffs.mastery).toBeCloseTo(15 * 1.4 + 14, 10);
  });

  it('R13: haste pct sources multiply with each other and with rating', () => {
    const c = ctx({
      spec: spec({ passivePct: { haste: 10 } }),
      race: race({ pct: { haste: 10 } }),
    });
    const r = computePercents(rating({ haste: 700 * 10 }), c, data);
    expect((1.1 * 1.1 * 1.1 - 1) * 100).toBeCloseTo(r.noBuffs.haste, 10);
    const w = computePercents(rating({ haste: 0 }), ctx({ ...c, buffs: [buff({ pct: { haste: 5 } })] }), data);
    expect(w.withBuffs.haste).toBeCloseTo((1.1 * 1.1 * 1.05 - 1) * 100, 10);
    expect(w.noBuffs.haste).toBeCloseTo((1.1 * 1.1 - 1) * 100, 10);
  });

  it('R17: rating multipliers (spec, talent, race) combine multiplicatively, then flat', () => {
    const c = ctx({
      spec: spec({ passiveRatingMult: { crit: 0.1 }, statTalents: [{ nodeId: 5, perRankPct: {}, perRankRatingMult: { crit: 0.05 } }] }),
      race: race({ ratingMult: { crit: 0.02 }, ratingFlat: { crit: 700 } }),
      talentRanks: { 5: 2 },
    });
    const r = computePercents(rating({ crit: 7000 }), c, data);
    const eff = 7000 * 1.1 * 1.1 * 1.02 + 700;
    expect(r.noBuffs.crit).toBeCloseTo(5 + eff / 700, 10);
  });

  it('human-style ratingMult applies', () => {
    const r = computePercents(rating({ crit: 7000 }), ctx({ race: race({ ratingMult: { crit: 0.02 } }) }), data);
    expect(r.noBuffs.crit).toBeCloseTo(5 + 10.2, 10);
  });
});

describe('raceAt: time-of-day racial (Night Elf Touch of Elune)', () => {
  const elf = race({ pct: { vers: 1 }, timeOfDay: { night: { haste: 1 }, day: { crit: 1 } } });
  it('adds the chosen time of day to the race pct', () => {
    expect(raceAt(elf, 'night').pct).toEqual({ vers: 1, haste: 1 });
    expect(raceAt(elf, 'day').pct).toEqual({ vers: 1, crit: 1 });
  });
  it('a race without a time-of-day bonus is unchanged', () => {
    const r = race({ pct: { crit: 1 } });
    expect(raceAt(r, 'night')).toBe(r);
  });
  it('night haste multiplies like other haste % (1.231364 × 1.01)', () => {
    const r = computePercents(rating({ haste: 700 * 23.1364 }), ctx({ race: raceAt(elf, 'night') }), data).noBuffs;
    expect(r.haste).toBeCloseTo((1.231364 * 1.01 - 1) * 100, 6);
  });
});

describe('Mistweaver mastery (Armory, build 12.1.7)', () => {
  const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
  const mw = real.specs.find((s) => s.id === 270)!;
  it('is in the data with the Gust of Mists coefficient', () => expect(mw.masteryCoef).toBeCloseTo(31.185, 3));
  it('888 mastery rating shows 851.49 %, as the Armory does (base 8 points, bonus 888 / 46 points)', () => {
    const c: StatContext = { spec: mw, race: real.races.find((r) => r.id === 'human')!, talentRanks: {}, buffs: [] };
    expect(computePercents(rating({ mastery: 888 }), { ...c, race: { ...c.race, ratingMult: {} } }, real).noBuffs.mastery).toBeCloseTo(851.4861, 1);
  });
  it('its mastery counts per point in the search and in "target hit"; every other spec per %', () => {
    expect(missWeight('mastery', mw.masteryCoef)).toBeCloseTo(1 / 31.185, 6);
    expect(missWeight('crit', mw.masteryCoef)).toBe(1);
    for (const s of real.specs.filter((x) => x.id !== 270)) expect(missWeight('mastery', s.masteryCoef), s.name).toBe(1);
  });
  it('target limit: 100 %, mastery 100 points\' worth', () => {
    expect(targetMaxPct('crit', mw.masteryCoef)).toBe(100);
    expect(targetMaxPct('mastery', mw.masteryCoef)).toBe(3119);
    expect(targetMaxPct('mastery', 0.9)).toBe(100);
    expect(targetMaxPct('mastery', 3)).toBe(300);
  });
});
