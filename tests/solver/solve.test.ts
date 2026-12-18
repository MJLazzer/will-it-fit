import { describe, it, expect } from 'vitest';
import { solve, revertSurplusCatalyst } from '../../src/solver/solve';
import type { Candidate, Pick, SolveResult } from '../../src/solver/model';
import { computePercents } from '../../src/core/stats';
import { STATS, zeroStats } from '../../src/core/types';
import type { Position, Slot, StatVector } from '../../src/core/types';
import { buff, cand, data, fillers, gem, problem, race, spec } from './fixtures';

const picked = (r: SolveResult): Candidate[] => Object.values(r.picks).map((p) => p!.candidate);
const pickedIds = (r: SolveResult) => picked(r).map((c) => c.id);

describe('solve: objective', () => {
  it('prefers the higher item level when it misses by a hair', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('L', 'head', { crit: 21000 }, { ilvl: 289 }), cand('H', 'head', { crit: 21070 }, { ilvl: 302 })],
      targets: { crit: 30 },
    }));
    expect(r.picks.head!.candidate.id).toBe('H');
    expect(r.deviation.crit!).toBeLessThan(0.13);
  });
  it('item level comes first: a far higher item wins even when it misses by a lot', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('L', 'head', { crit: 21000 }, { ilvl: 308 }), cand('H', 'head', { crit: 22400 }, { ilvl: 344 })],
      targets: { crit: 30 },
    }));
    expect(r.picks.head!.candidate.id).toBe('H');
  });
  it('a small item level gap still gives way to the stats', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('L', 'head', { crit: 21000 }, { ilvl: 289 }), cand('H', 'head', { crit: 22400 }, { ilvl: 302 })],
      targets: { crit: 30 },
    }));
    expect(r.picks.head!.candidate.id).toBe('L');
  });

  it('picks the pair that hits crit 30 exactly over a pair giving 31', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head', 'chest']), cand('A', 'head', { crit: 10500 }), cand('B', 'head', { crit: 11200 }),
        cand('C', 'chest', { crit: 10500 }), cand('Z', 'chest')],
      targets: { crit: 30 },
    }));
    expect(r.status).toBe('optimal');
    expect(r.picks.head!.candidate.id).toBe('A');
    expect(r.picks.chest!.candidate.id).toBe('C');
    expect(r.percents.noBuffs.crit).toBeCloseTo(30, 6);
    expect(r.deviation.crit).toBeCloseTo(0, 6);
  });

  it('unreachable target (crit 90) gives the closest set with negative deviation', async () => {
    const r = await solve(problem({ candidates: [...fillers(), cand('H', 'head', { crit: 7000 })], targets: { crit: 90 } }));
    expect(r.status).toBe('optimal');
    expect(r.picks.head!.candidate.id).toBe('H');
    expect(r.deviation.crit!).toBeLessThan(0);
    expect(r.deviation.crit).toBeCloseTo(-80, 6);
  });

  it('target past the 30% DR threshold: picks by post-DR %, recomputed % matches', async () => {
    // 24500 -> pre 35.0 -> post 34.5; 24900 -> pre 35.571 -> post 35.014. Ignoring DR would pick 24500.
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('H1', 'head', { crit: 24500 }), cand('H2', 'head', { crit: 24900 })],
      targets: { crit: 35 },
    }));
    expect(r.picks.head!.candidate.id).toBe('H2');
    expect(Math.abs(r.percents.noBuffs.crit - (30 + (24900 / 700 - 30) * 0.9))).toBeLessThan(1e-9);
    expect(Math.abs(r.deviation.crit! - (r.percents.noBuffs.crit - 35))).toBeLessThan(1e-9);
  });

  it('matches brute force under masteryCoef, multiplicative haste, rating multipliers, race flat rating', async () => {
    const sp = spec({
      basePct: { crit: 5, haste: 0, mastery: 8, vers: 0 }, masteryCoef: 1.4, passiveRatingMult: { haste: 0.05 },
      passivePct: { haste: 3 },
      statTalents: [{ nodeId: 7, perRankPct: { haste: 1 }, perRankRatingMult: { crit: 0.03 } }],
    });
    const rc = race({ pct: { haste: 1 }, ratingMult: { crit: 0.02, haste: 0.02, mastery: 0.02, vers: 0.02 }, ratingFlat: { vers: 50 } });
    const head = [cand('h1', 'head', { crit: 9000, haste: 6000 }), cand('h2', 'head', { haste: 15000 }), cand('h3', 'head', { mastery: 12000, vers: 3000 })];
    const chest = [cand('c1', 'chest', { crit: 14000 }), cand('c2', 'chest', { haste: 9000, mastery: 7000 }), cand('c3', 'chest', { vers: 11000 })];
    const legs = [cand('l1', 'legs', { mastery: 20000 }), cand('l2', 'legs', { crit: 6000, haste: 6000 }), cand('l3', 'legs', { haste: 21000 })];
    const targets = { crit: 33, haste: 45, mastery: 60 };
    const weights = { crit: 1, haste: 2, mastery: 0.5 };
    const ctx = { spec: sp, race: rc, talentRanks: { 7: 2 } };
    const p = problem({ candidates: [...fillers(['head', 'chest', 'legs']), ...head, ...chest, ...legs], targets, weights, ctx });
    const r = await solve(p, { mipAbsGap: 0 });
    expect(r.status).toBe('optimal');

    let best = Infinity;
    for (const a of head) for (const b of chest) for (const c of legs) {
      const rating = zeroStats();
      for (const x of [a, b, c]) for (const s of STATS) rating[s] += x.rating[s];
      const pct = computePercents(rating, { ...ctx, buffs: [] }, data).noBuffs;
      const obj = (Object.keys(targets) as (keyof typeof targets)[]).reduce((t, s) => t + weights[s] * Math.abs(pct[s] - targets[s]), 0);
      best = Math.min(best, obj);
    }
    const got = (Object.keys(targets) as (keyof typeof targets)[]).reduce((t, s) => t + weights[s] * Math.abs(r.deviation[s]!), 0);
    expect(got).toBeCloseTo(best, 6);
  });

  it('only targeted stats appear in deviation; default weight is 1', async () => {
    const r = await solve(problem({ candidates: [...fillers(), cand('H', 'head', { crit: 700 })], targets: { crit: 0 } }));
    expect(Object.keys(r.deviation)).toEqual(['crit']);
    expect(r.picks.head!.candidate.id).toBe('fill_head');
  });
});

describe('solve: set rules', () => {
  const TIER: Slot[] = ['head', 'shoulder', 'chest', 'hands', 'legs'];
  const tier = () => TIER.map((s) => cand(`tier_${s}`, s, { crit: 700 }, { isTier: true }));

  it('requireSet forces 4 tier pieces even when non-tier ones are closer', async () => {
    const off = await solve(problem({ candidates: [...fillers(), ...tier()], targets: { crit: 0 } }));
    expect(picked(off).filter((c) => c.isTier)).toHaveLength(0);
    const on = await solve(problem({ candidates: [...fillers(), ...tier()], targets: { crit: 0 }, requireSet: true }));
    expect(on.status).toBe('optimal');
    expect(picked(on).filter((c) => c.isTier)).toHaveLength(4);
  });

  it('catalystCharges: 1 allows only one catalysed pick', async () => {
    const cands = [
      ...fillers(),
      cand('t_head', 'head', {}, { isTier: true }), cand('t_shoulder', 'shoulder', {}, { isTier: true }), cand('t_chest', 'chest', {}, { isTier: true }),
      cand('cat_hands', 'hands', {}, { baseId: 'fill_hands', catalyzed: true, isTier: true }),
      cand('cat_legs', 'legs', {}, { baseId: 'fill_legs', catalyzed: true, isTier: true }),
    ];
    const one = await solve(problem({ candidates: cands, requireSet: true, catalystCharges: 1 }));
    expect(one.status).toBe('optimal');
    expect(one.catalystUsed).toBe(1);
    expect(picked(one).filter((c) => c.catalyzed)).toHaveLength(1);
    expect(picked(one).filter((c) => c.isTier)).toHaveLength(4);
    const none = await solve(problem({ candidates: cands, requireSet: true, catalystCharges: 0 }));
    expect(none.status).toBe('infeasible');
  });

  it('a candidate and its catalysed twin (same baseId) are never both picked', async () => {
    const r = await solve(problem({
      candidates: [...fillers(), cand('R1', 'finger', { crit: 7000 }), cand('R1cat', 'finger', { crit: 7000 }, { baseId: 'R1', catalyzed: true, isTier: true })],
      targets: { crit: 20 },
    }));
    const ids = pickedIds(r);
    expect(ids.includes('R1') && ids.includes('R1cat')).toBe(false);
    expect(r.percents.noBuffs.crit).toBeCloseTo(10, 6);
  });

  it('two candidates in one uniqueGroup are never both picked (duplicate unique ring in bags)', async () => {
    const r = await solve(problem({
      candidates: [...fillers(), cand('R1', 'finger', { crit: 7000 }, { uniqueGroup: 'item:5' }), cand('R2', 'finger', { crit: 7000 }, { uniqueGroup: 'item:5' })],
      targets: { crit: 20 },
    }));
    const ids = pickedIds(r);
    expect(ids.includes('R1') && ids.includes('R2')).toBe(false);
    expect(r.percents.noBuffs.crit).toBeCloseTo(10, 6);
  });

  it('3 embellished candidates: at most 2 picked', async () => {
    const r = await solve(problem({
      candidates: [...fillers(), ...(['head', 'chest', 'legs'] as Slot[]).map((s) => cand(`emb_${s}`, s, { crit: 700 }, { embellished: true }))],
      targets: { crit: 3 },
    }));
    expect(picked(r).filter((c) => c.embellished)).toHaveLength(2);
    expect(r.percents.noBuffs.crit).toBeCloseTo(2, 6);
  });

  it('locked position is respected', async () => {
    const r = await solve(problem({
      candidates: [...fillers(), cand('A', 'head', { crit: 700 })], targets: { crit: 1 }, locked: { head: 'fill_head' },
    }));
    expect(r.picks.head!.candidate.id).toBe('fill_head');
  });

  it('a ring locked in finger2 is reported in finger2', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['finger']), cand('Ra', 'finger', { crit: 700 }), cand('Rb', 'finger'), cand('Rc', 'finger')],
      targets: { crit: 1 }, locked: { finger2: 'Rb' },
    }));
    expect(r.picks.finger2!.candidate.id).toBe('Rb');
    expect(r.picks.finger1!.candidate.id).toBe('Ra');
  });
});

describe('solve: weapons (Review Focus 4)', () => {
  const noHands = () => fillers(['main_hand', 'off_hand']);

  it('two-hand-only spec gets no off-hand', async () => {
    const sp = spec({ weapons: { twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: ['sword_2h'], offHandTypes: [] } });
    const r = await solve(problem({
      candidates: [...noHands(), cand('2H', 'two_hand', { crit: 700 }), cand('SH', 'off_hand', { crit: 7000 })],
      ctx: { spec: sp, race: race(), talentRanks: {} }, targets: { crit: 20 },
    }));
    expect(r.status).toBe('optimal');
    expect(r.picks.main_hand!.candidate.id).toBe('2H');
    expect(r.picks.off_hand).toBeUndefined();
  });

  it('a two-hander blocks the off hand for a non-Titan\'s-Grip spec', async () => {
    const sp = spec({ weapons: { twoHand: true, dualWield: true, titansGrip: false, mainHandTypes: ['sword_1h', 'sword_2h'], offHandTypes: ['sword_1h'] } });
    const r = await solve(problem({
      candidates: [...noHands(), cand('2H', 'two_hand', { crit: 14000 }), cand('S1', 'main_hand', { crit: 7000 }), cand('S2', 'main_hand', { crit: 3500 })],
      ctx: { spec: sp, race: race(), talentRanks: {} }, targets: { crit: 25 },
    }));
    expect(r.picks.main_hand!.candidate.id).toBe('2H');
    expect(r.picks.off_hand).toBeUndefined();
    expect(r.percents.noBuffs.crit).toBeCloseTo(20, 6);
  });

  it('a two-hander counts its item level for both hands: 1H 344 + shield 331 beat a 2H 332 that hits a hair closer', async () => {
    const sp = spec({ weapons: { twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: ['sword_1h', 'sword_2h'], offHandTypes: ['shield'] } });
    const r = await solve(problem({
      candidates: [...noHands(), cand('2H', 'two_hand', { crit: 14000 }, { ilvl: 332 }), cand('S1', 'main_hand', { crit: 7000 }, { ilvl: 344 }),
        cand('SH', 'off_hand', { crit: 6965 }, { ilvl: 331 })],
      ctx: { spec: sp, race: race(), talentRanks: {} }, targets: { crit: 20 },
    }));
    expect(r.picks.main_hand!.candidate.id).toBe('S1');
    expect(r.picks.off_hand!.candidate.id).toBe('SH');
  });

  it('Titan\'s Grip spec may pick two two-handers', async () => {
    const sp = spec({ weapons: { twoHand: false, dualWield: true, titansGrip: true, mainHandTypes: ['sword_1h', 'sword_2h'], offHandTypes: ['sword_1h', 'sword_2h'] } });
    const r = await solve(problem({
      candidates: [...noHands(), cand('T1', 'two_hand', { crit: 7000 }), cand('T2', 'two_hand', { crit: 7000 }), cand('S', 'main_hand')],
      ctx: { spec: sp, race: race(), talentRanks: {} }, targets: { crit: 20 },
    }));
    expect(r.status).toBe('optimal');
    expect(r.picks.main_hand!.candidate.slot).toBe('two_hand');
    expect(r.picks.off_hand!.candidate.slot).toBe('two_hand');
  });

  it('dual-wield spec fills both hands; mainHandOnly never goes in the off hand', async () => {
    const sp = spec({ weapons: { twoHand: false, dualWield: true, titansGrip: false, mainHandTypes: ['sword_1h'], offHandTypes: ['sword_1h'] } });
    const r = await solve(problem({
      candidates: [...noHands(), cand('M1', 'main_hand', { crit: 7000 }, { mainHandOnly: true }),
        cand('M2', 'main_hand', { crit: 7000 }, { mainHandOnly: true }), cand('W', 'main_hand')],
      ctx: { spec: sp, race: race(), talentRanks: {} }, targets: { crit: 20 },
    }));
    expect(r.status).toBe('optimal');
    expect(['M1', 'M2']).toContain(r.picks.main_hand!.candidate.id);
    expect(r.picks.off_hand!.candidate.id).toBe('W');
  });

  it('no valid weapon set (one-hand + shield spec, no off-hand candidate) -> infeasible', async () => {
    const r = await solve(problem({ candidates: fillers(['off_hand']) }));
    expect(r.status).toBe('infeasible');
    expect(r.picks).toEqual({});
  });
});

describe('solve: infeasible and time limit (Review Focus 1, 3)', () => {
  it('no candidate for a required position -> infeasible, no throw', async () => {
    const r = await solve(problem({ candidates: fillers(['neck']), targets: { crit: 10 } }));
    expect(r.status).toBe('infeasible');
    expect(r.picks).toEqual({});
    expect(r.percents.noBuffs.crit).toBe(0);
  });

  it('timeLimitSec 0.001 on 40 candidates per position -> time_limit, no throw', async () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const slots: Slot[] = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger', 'trinket', 'main_hand', 'off_hand'];
    const cands: Candidate[] = [];
    for (const s of slots) for (let i = 0; i < 40; i++) {
      const rating: Partial<StatVector> = {};
      for (const st of STATS) if (rnd() < 0.5) rating[st] = Math.floor(rnd() * 3000);
      cands.push(cand(`${s}_${i}`, s, rating, { isTier: rnd() < 0.2, embellished: rnd() < 0.1, sockets: rnd() < 0.1 ? 1 : 0, canAddSocket: rnd() < 0.3 }));
    }
    const r = await solve(problem({
      candidates: cands, requireSet: true, targets: { crit: 35, haste: 25, mastery: 40, vers: 15 },
      gems: [gem({ id: 1, rating: { crit: 700 } }), gem({ id: 2, rating: { haste: 700 } })],
    }), { timeLimitSec: 0.001 });
    expect(r.status).toBe('time_limit');
    if (Object.keys(r.picks).length > 0) expect(r.picks.head).toBeDefined();
  });
});

describe('solve: gems, sockets, enchants', () => {
  it('uses a crit gem in the only socket when it closes the gap', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('H', 'head', {}, { sockets: 1 }), cand('H0', 'head')],
      gems: [gem({ id: 9, rating: { crit: 700 } })], targets: { crit: 1 },
    }));
    expect(r.picks.head!.candidate.id).toBe('H');
    expect(r.picks.head!.gems.map((g) => g.id)).toEqual([9]);
    expect(r.picks.head!.addedSocket).toBe(false);
    expect(r.percents.noBuffs.crit).toBeCloseTo(1, 6);
  });

  it('adds a socket when that helps; no added socket when not needed', async () => {
    const cands = [...fillers(['head']), cand('H', 'head', {}, { canAddSocket: true })];
    const gems = [gem({ id: 9, rating: { crit: 700 } })];
    const r = await solve(problem({ candidates: cands, gems, targets: { crit: 1 } }));
    expect(r.picks.head!.addedSocket).toBe(true);
    expect(r.picks.head!.gems).toHaveLength(1);
    const r0 = await solve(problem({ candidates: cands, gems, targets: { crit: 0 } }));
    expect(r0.picks.head!.addedSocket).toBe(false);
    expect(r0.picks.head!.gems).toHaveLength(0);
  });

  it('respects gem uniqueLimit', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head', 'chest']), cand('H', 'head', {}, { sockets: 1 }), cand('C', 'chest', {}, { sockets: 1 })],
      gems: [gem({ id: 9, rating: { crit: 1400 }, uniqueLimit: 1 }), gem({ id: 8, rating: { crit: 700 } })], targets: { crit: 3 },
    }));
    const all = Object.values(r.picks).flatMap((p) => p!.gems.map((g) => g.id)).sort();
    expect(all).toEqual([8, 9]);
  });

  it('enchants only filled positions of their slot, at most one each', async () => {
    const r = await solve(problem({
      enchants: [{ id: 50, name: 'ring crit', slot: 'finger', rating: { crit: 700 } }], targets: { crit: 5 },
    }));
    expect(r.picks.finger1!.enchant?.id).toBe(50);
    expect(r.picks.finger2!.enchant?.id).toBe(50);
    expect(r.picks.head!.enchant).toBeNull();
    expect(r.percents.noBuffs.crit).toBeCloseTo(2, 6);
  });
});

describe('solve: buffs', () => {
  const flasks = [buff({ id: 10, kind: 'flask', rating: { crit: 700 } }), buff({ id: 11, kind: 'flask', rating: { haste: 700 } })];
  const foods = [buff({ id: 20, kind: 'food', rating: { crit: 700 } }), buff({ id: 21, kind: 'food', rating: { vers: 700 } })];
  const raidBuffs = [buff({ id: 30, kind: 'raid', pct: { vers: 3 } })];

  it('withBuffs: exactly one flask and one food, raid buffs applied', async () => {
    const r = await solve(problem({ flasks, foods, raidBuffs, column: 'withBuffs', targets: { crit: 2 } }));
    expect(r.flask!.id).toBe(10);
    expect(r.food!.id).toBe(20);
    expect(r.percents.withBuffs.crit).toBeCloseTo(2, 6);
    expect(r.percents.noBuffs.crit).toBeCloseTo(0, 6);
    expect(r.percents.withBuffs.vers).toBeCloseTo(3, 6);
  });

  it('the locked flask and food are respected', async () => {
    const r = await solve(problem({ flasks, foods, raidBuffs, column: 'withBuffs', targets: { crit: 2 }, lockedFlask: 11, lockedFood: 21 }));
    expect(r.flask!.id).toBe(11);
    expect(r.food!.id).toBe(21);
    expect(r.percents.withBuffs.crit).toBeCloseTo(0, 6);
  });

  it('noBuffs column picks no consumables', async () => {
    const r = await solve(problem({ flasks, foods, raidBuffs, column: 'noBuffs', targets: { crit: 2 } }));
    expect(r.flask).toBeNull();
    expect(r.food).toBeNull();
  });

  it('a consumable carrying haste pct is rejected with a clear error', async () => {
    await expect(solve(problem({ flasks: [buff({ id: 12, pct: { haste: 1 } })], foods, column: 'withBuffs', targets: { haste: 5 } })))
      .rejects.toThrow(/haste/i);
  });

  it('target applies to withBuffs column under multiplicative haste and a consumable mastery pct', async () => {
    const sp = spec({ masteryCoef: 2, passivePct: { haste: 5 } });
    const r = await solve(problem({
      candidates: [...fillers(), cand('H', 'head', { haste: 7000, mastery: 3500 })],
      flasks: [buff({ id: 10, rating: { haste: 1400 } }), buff({ id: 13, pct: { mastery: 1 } })], foods,
      raidBuffs: [buff({ id: 31, kind: 'raid', pct: { haste: 2 } })],
      ctx: { spec: sp, race: race(), talentRanks: {} }, column: 'withBuffs', targets: { haste: 19.5, mastery: 12 },
    }));
    expect(r.status).toBe('optimal');
    // H + flask 13: haste (1.10)(1.05)(1.02) - 1 = 17.81 %, mastery (5 + 1) * 2 = 12  -> deviation 1.69
    // H + flask 10: haste (1.12)(1.05)(1.02) - 1 = 19.95 %, mastery 10               -> deviation 2.45
    expect(r.picks.head!.candidate.id).toBe('H');
    expect(r.flask!.id).toBe(13);
    expect(r.percents.withBuffs.haste).toBeCloseTo((1.1 * 1.05 * 1.02 - 1) * 100, 6);
    expect(r.percents.withBuffs.mastery).toBeCloseTo(12, 6);
  });
});

describe('solve: result fields', () => {
  it('avgIlvl and catalystUsed', async () => {
    const r = await solve(problem());
    expect(r.avgIlvl).toBe(300);
    expect(r.catalystUsed).toBe(0);
    expect(Object.keys(r.picks).sort()).toEqual(([
      'head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
      'finger1', 'finger2', 'trinket1', 'trinket2', 'main_hand', 'off_hand',
    ] as Position[]).sort());
  });
});

describe('solve: surplus catalyst charges (twins have the same rating)', () => {
  const pk = (c: Candidate): Pick => ({ candidate: c, gems: [], addedSocket: false, enchant: null });
  const orig = (id: string, slot: Slot, o: Partial<Candidate> = {}) => cand(id, slot, { crit: 10 }, o);
  const twin = (c: Candidate) => ({ ...c, id: `${c.id}~cat`, catalyzed: true, isTier: true });

  it('reverts catalysed picks beyond what the 4-piece set needs', () => {
    const head = orig('head', 'head', { isTier: true }), sh = orig('sh', 'shoulder', { isTier: true }), ch = orig('ch', 'chest', { isTier: true });
    const hands = orig('hands', 'hands'), legs = orig('legs', 'legs', { craftedStats: ['crit', 'haste'] });
    const p = problem({ candidates: [head, sh, ch, hands, twin(hands), legs, twin(legs)], requireSet: true });
    const picks: Partial<Record<Position, Pick>> = { head: pk(head), shoulder: pk(sh), chest: pk(ch), hands: pk(twin(hands)), legs: pk(twin(legs)) };
    revertSurplusCatalyst(p, picks);
    // one charge is needed; the crafted item is the one reverted
    expect(picks.legs!.candidate.id).toBe('legs');
    expect(picks.hands!.candidate.id).toBe('hands~cat');
  });
  it('reverts all when the set is not required, but never a locked pick', () => {
    const hands = orig('hands', 'hands'), legs = orig('legs', 'legs');
    const p = problem({ candidates: [hands, twin(hands), legs, twin(legs)], requireSet: false, locked: { legs: 'legs~cat' } });
    const picks: Partial<Record<Position, Pick>> = { hands: pk(twin(hands)), legs: pk(twin(legs)) };
    revertSurplusCatalyst(p, picks);
    expect(picks.hands!.candidate.id).toBe('hands');
    expect(picks.legs!.candidate.id).toBe('legs~cat');
  });
  it('keeps a twin whose original differs (not a pure catalyst copy)', () => {
    const hands = orig('hands', 'hands');
    const odd = { ...twin(hands), rating: { ...hands.rating, crit: 99 } };
    const picks: Partial<Record<Position, Pick>> = { hands: pk(odd) };
    revertSurplusCatalyst(problem({ candidates: [hands, odd] }), picks);
    expect(picks.hands!.candidate.id).toBe('hands~cat');
  });
  it('solve: 4 native tier pieces → no catalyst charge used, same stats', async () => {
    const cands = [
      ...fillers(),
      cand('t_head', 'head', {}, { isTier: true }), cand('t_shoulder', 'shoulder', {}, { isTier: true }),
      cand('t_chest', 'chest', {}, { isTier: true }), cand('t_hands', 'hands', {}, { isTier: true }),
      cand('fill_legs~cat', 'legs', {}, { baseId: 'fill_legs', catalyzed: true, isTier: true }),
      cand('fill_feet~cat', 'feet', {}, { baseId: 'fill_feet', catalyzed: true, isTier: true }),
    ];
    const r = await solve(problem({ candidates: cands, requireSet: true, targets: { crit: 5 } }));
    expect(r.status).toBe('optimal');
    expect(r.catalystUsed).toBe(0);
  });
});

describe('solve: surplus catalyst revert order uses the source kind', () => {
  const pk = (c: Candidate): Pick => ({ candidate: c, gems: [], addedSocket: false, enchant: null });
  const twin = (c: Candidate) => ({ ...c, id: `${c.id}~cat`, catalyzed: true, isTier: true });
  it('a crafted or vault item is reverted before a plain drop, whatever its label', () => {
    for (const kind of ['crafted', 'vault'] as const) {
      const head = cand('head', 'head', { crit: 10 }, { isTier: true }), sh = cand('sh', 'shoulder', { crit: 10 }, { isTier: true }), ch = cand('ch', 'chest', { crit: 10 }, { isTier: true });
      const hands = cand('hands', 'hands', { crit: 10 });
      const legs = cand('legs', 'legs', { crit: 10 }, { sourceKind: kind, sourceLabel: 'Some Name' });
      const p = problem({ candidates: [head, sh, ch, hands, twin(hands), legs, twin(legs)], requireSet: true });
      const picks: Partial<Record<Position, Pick>> = { head: pk(head), shoulder: pk(sh), chest: pk(ch), hands: pk(twin(hands)), legs: pk(twin(legs)) };
      revertSurplusCatalyst(p, picks);
      expect(picks.legs!.candidate.id).toBe('legs');
      expect(picks.hands!.candidate.id).toBe('hands~cat');
    }
  });
});

describe('solve: item locks (any variant)', () => {
  const crafted = (pair: 'crit-haste' | 'mastery-vers', r: Partial<StatVector>) =>
    cand(`w:4:${pair}`, 'head', r, { baseId: `w:4:${pair}`, itemId: 4, craftedStats: pair === 'crit-haste' ? ['crit', 'haste'] : ['mastery', 'vers'] });
  it('item lock lets the solver choose the crafted pair', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), cand('X', 'head', { crit: 10500 }), crafted('mastery-vers', { mastery: 10500 }), crafted('crit-haste', { crit: 10500 })],
      targets: { crit: 15 }, locked: { head: 'w:4*' },
    }));
    expect(r.picks.head!.candidate.id).toBe('w:4:crit-haste');
  });
  it('exact lock still pins one variant', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head']), crafted('mastery-vers', { mastery: 10500 }), crafted('crit-haste', { crit: 10500 })],
      targets: { crit: 15 }, locked: { head: 'w:4:mastery-vers' },
    }));
    expect(r.picks.head!.candidate.id).toBe('w:4:mastery-vers');
  });
  it('item lock is satisfied by the catalysed twin when the set needs it', async () => {
    const tier = (s: Slot) => cand(`T_${s}`, s, {}, { isTier: true });
    const r = await solve(problem({
      candidates: [...fillers(['legs']), tier('head'), tier('shoulder'), tier('chest'),
        cand('w:9', 'legs', {}, { itemId: 9 }), cand('w:9~cat', 'legs', {}, { baseId: 'w:9', itemId: 9, catalyzed: true, isTier: true })],
      targets: { crit: 1 }, requireSet: true, locked: { legs: 'w:9*' },
    }));
    expect(r.status).toBe('optimal');
    expect(r.picks.legs!.candidate.id).toBe('w:9~cat');
  });
});

describe('solve: item lock on a pooled position', () => {
  it('an item-locked ring is reported in the position it was locked in', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['finger']), cand('w:7', 'finger', { crit: 700 }), cand('w:5', 'finger'), cand('w:6', 'finger')],
      targets: { crit: 1 }, locked: { finger1: 'w:5*' },
    }));
    expect(r.picks.finger1!.candidate.id).toBe('w:5');
    expect(r.picks.finger2!.candidate.id).toBe('w:7');
  });
});

describe('Spark of Tides: crafted gear', () => {
  const crafted = (id: string, slot: Parameters<typeof cand>[1], crit: number) => cand(id, slot, { crit }, { sourceKind: 'crafted' });
  it('each crafted item costs 2 sparks: 2 sparks allow one crafted piece', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head', 'chest']), crafted('CH', 'head', 5000), crafted('CC', 'chest', 5000), cand('DH', 'head', { crit: 2000 }), cand('DC', 'chest', { crit: 2000 })],
      targets: { crit: 30 }, sparks: 2,
    }));
    const ids = [r.picks.head!.candidate.id, r.picks.chest!.candidate.id];
    expect(ids.filter((i) => i.startsWith('C')).length).toBe(1);
  });
  it('a crafted two-hander costs 4 sparks', async () => {
    const twoH = spec({ weapons: { twoHand: true, dualWield: false, titansGrip: false, offHandTypes: [], mainHandTypes: ['sword_2h'] } });
    const base = fillers(['main_hand', 'off_hand']);
    const p = (sparks: number) => problem({ ctx: { spec: twoH, race: race(), talentRanks: {} },
      candidates: [...base, crafted('C2H', 'two_hand', 9000), cand('D2H', 'two_hand', { crit: 1000 })], targets: { crit: 30 }, sparks });
    expect((await solve(p(3))).picks.main_hand!.candidate.id).toBe('D2H');
    expect((await solve(p(4))).picks.main_hand!.candidate.id).toBe('C2H');
  });
  it('no spark limit when sparks is null', async () => {
    const r = await solve(problem({
      candidates: [...fillers(['head', 'chest']), crafted('CH', 'head', 5000), crafted('CC', 'chest', 5000)], targets: { crit: 30 }, sparks: null,
    }));
    expect(r.picks.head!.candidate.id).toBe('CH');
    expect(r.picks.chest!.candidate.id).toBe('CC');
  });
});

describe('where sparks go: weapons, off-hand, back, wrist, rings, neck, waist, feet → trinkets → tier slots', () => {
  // C* and D* of one slot share a unique group, so a ring or trinket pair cannot wear both.
  const C = (id: string, slot: Parameters<typeof cand>[1], crit: number, ilvl: number, crafted: boolean) =>
    cand(id, slot, { crit }, { ilvl, uniqueGroup: `u${id[1]}`, ...(crafted ? { sourceKind: 'crafted' as const } : {}) });
  const run = (a: Parameters<typeof cand>[1], b: Parameters<typeof cand>[1], o: { bCrit?: number } = {}) => solve(problem({
    candidates: [...fillers([a, b]),
      C('CA', a, 3000, 331, true), C('DA', a, 3000, 321, false),
      C('CB', b, o.bCrit ?? 3000, 331, true), C('DB', b, 3000, 321, false),
      ...(a === 'finger' || b === 'finger' ? [cand('fill_finger_x', 'finger')] : []),
      ...(a === 'trinket' || b === 'trinket' ? [cand('fill_trinket_x', 'trinket')] : [])],
    targets: { crit: 30 }, sparks: 2,
  }));
  const craftedIn = (r: Awaited<ReturnType<typeof solve>>) => Object.values(r.picks).filter((p) => p!.candidate.sourceKind === 'crafted').map((p) => p!.candidate.id);
  it('a ring before a chest piece', async () => {
    expect(craftedIn(await run('finger', 'chest'))).toEqual(['CA']);
    expect(craftedIn(await run('chest', 'finger'))).toEqual(['CB']);
  });
  it('feet before a trinket', async () => {
    expect(craftedIn(await run('feet', 'trinket'))).toEqual(['CA']);
    expect(craftedIn(await run('trinket', 'feet'))).toEqual(['CB']);
  });
  it('a trinket before a tier slot (legs)', async () => {
    expect(craftedIn(await run('trinket', 'legs'))).toEqual(['CA']);
    expect(craftedIn(await run('legs', 'trinket'))).toEqual(['CB']);
  });
  it('a tier slot still gets the craft when the stats need it', async () => {
    // Only the crafted legs bring enough crit: without them the miss grows by far more than 0.1%.
    expect(craftedIn(await run('finger', 'legs', { bCrit: 9000 }))).toEqual(['CB']);
  });
});
