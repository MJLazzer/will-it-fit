import { describe, it, expect } from 'vitest';
import { buildModel, buildModelInfo, withoutWeaker } from '../../src/solver/model';
import { buff, cand, fillers, gem, problem, spec, race } from './fixtures';
import { solve } from '../../src/solver/solve';

function section(lp: string, name: string): string {
  const m = lp.match(new RegExp(`^${name}\\s*$([\\s\\S]*?)^(Bounds|Binary|General|End)\\s*$`, 'm'));
  return m ? m[1] : '';
}

const rich = () => problem({
  candidates: [
    ...fillers(),
    cand('item:123 #1/ü weird', 'head', { crit: 1234.5, haste: 1e-7 }, { sockets: 1, isTier: true, embellished: true, uniqueGroup: 'item:5' }),
    cand('H2', 'head', { mastery: 900 }, { canAddSocket: true, catalyzed: true, isTier: true, baseId: 'item:123 #1/ü weird' }),
    cand('T', 'two_hand', { vers: 2e6 }),
  ],
  gems: [gem({ id: 1, rating: { crit: 13 }, uniqueLimit: 1 }), gem({ id: 2, rating: { haste: 12 } })],
  enchants: [{ id: 3, name: 'e', slot: 'finger', rating: { mastery: 29 } }],
  flasks: [buff({ id: 4, rating: { crit: 165 } })], foods: [buff({ id: 5, kind: 'food', rating: { vers: 58 } })],
  raidBuffs: [buff({ id: 6, kind: 'raid', pct: { vers: 3, mastery: 2 } })],
  ctx: { spec: spec({ masteryCoef: 1.4, weapons: { twoHand: true, dualWield: false, titansGrip: false, mainHandTypes: ['sword_1h', 'sword_2h'], offHandTypes: ['shield'] } }), race: race(), talentRanks: {} },
  targets: { crit: 33.3333333333, haste: 1e-9, mastery: 70, vers: 10 }, weights: { vers: 0 }, column: 'withBuffs', requireSet: true, catalystCharges: 2,
});

describe('buildModel', () => {
  it('has the CPLEX LP sections and no NaN / Infinity', () => {
    const lp = buildModel(rich());
    expect(lp).toMatch(/^Minimize/m);
    expect(lp).toMatch(/^Subject To/m);
    expect(lp).toMatch(/^Binary/m);
    expect(lp).toMatch(/^End/m);
    expect(lp).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('prints numbers without exponent notation', () => {
    const lp = buildModel(rich());
    expect(lp).not.toMatch(/\d[eE][+-]?\d/);
  });

  it('does not put candidate ids into variable names', () => {
    const lp = buildModel(rich());
    expect(lp).not.toContain('weird');
    expect(lp).not.toContain('item:');
  });

  it('has no empty constraints', () => {
    const lp = buildModel(problem({ candidates: fillers(['neck']) }));
    expect(lp).not.toMatch(/:\s*(<=|>=|=)/);
  });

  it('declares every binary variable in the Binary section and every integer in General', () => {
    const lp = buildModel(rich());
    const body = section(lp, 'Subject To');
    const binaries = new Set(section(lp, 'Binary').split(/\s+/).filter(Boolean));
    const generals = new Set(section(lp, 'General').split(/\s+/).filter(Boolean));
    const used = new Set(body.match(/\b[a-z]+_[A-Za-z0-9_]+\b/g) ?? []);
    // Binaries: picks, DR order, added socket / enchant on single positions, flask, food.
    // Integers: gem counts, added sockets / enchants on the paired ring and trinket positions.
    const binaryPrefixes = ['x_', 'b_', 'as_', 'nc_', 'fl_', 'fd_'];
    const integerPrefixes = ['gem_', 'ap_', 'ncp_'];
    let checked = 0;
    for (const v of used) {
      if (binaryPrefixes.some((p) => v.startsWith(p))) { expect(binaries.has(v), v).toBe(true); checked++; }
      if (integerPrefixes.some((p) => v.startsWith(p))) { expect(generals.has(v), v).toBe(true); checked++; }
    }
    expect(checked).toBeGreaterThan(20);
    for (const v of binaries) expect(used.has(v), `${v} declared but unused`).toBe(true);
  });

  it('leaves out gems and enchants without secondary rating (they exist in data only to read exports)', () => {
    const p = rich();
    p.gems = [...p.gems, gem({ id: 7, rating: {} })];
    p.enchants = [...p.enchants, { id: 8, name: 'leech', slot: 'head', rating: {} }, { id: 9, name: 'stam', slot: 'finger', rating: {} }];
    const info = buildModelInfo(p);
    expect(info.gems.map((g) => g.gem.id)).toEqual([1, 2]);
    expect(info.enchants.map((e) => e.enchant.id)).toEqual([3]);
  });
});

describe('Spark of Tides row', () => {
  it('an odd spark buys nothing (every crafted item costs 2 or 4): 5 sparks build the same model as 4', () => {
    const cands = [...fillers(['head']), cand('CH', 'head', { crit: 5000 }, { sourceKind: 'crafted' })];
    expect(buildModel(problem({ candidates: cands, targets: { crit: 30 }, sparks: 5 }))).toBe(buildModel(problem({ candidates: cands, targets: { crit: 30 }, sparks: 4 })));
  });
});

describe('gems and enchants: only the best quality, nothing left empty', () => {
  const weak = gem({ id: 1, name: 'weak', rating: { crit: 11 } });
  const good = gem({ id: 2, name: 'good', rating: { crit: 17 } });
  const other = gem({ id: 3, name: 'other', rating: { haste: 17 } });

  it('withoutWeaker drops what another choice beats in every way, keeps equals and different stats', () => {
    expect(withoutWeaker([weak, good, other, { ...good, id: 4 }]).map((g) => g.id)).toEqual([2, 3, 4]);
  });
  it('a low target does not lead to a weak gem, an empty socket or a bare ring', async () => {
    const enchants = [{ id: 1, name: 'e1', slot: 'finger' as const, rating: { crit: 22 } }, { id: 2, name: 'e2', slot: 'finger' as const, rating: { crit: 29 } }];
    const candidates = [...fillers(['neck']), cand('N', 'neck', {}, { sockets: 1 })];
    const r = await solve(problem({ candidates, gems: [weak, good], enchants, targets: { crit: 0 } }));
    expect(r.picks.neck!.gems.map((g) => g.name)).toEqual(['good']);
    expect([r.picks.finger1!.enchant?.name, r.picks.finger2!.enchant?.name]).toEqual(['e2', 'e2']);
  });
  it('a weaker flask is only used when the player chose it', async () => {
    const flasks = [buff({ id: 1, name: 'T1', rating: { crit: 152 } }), buff({ id: 2, name: 'T2', rating: { crit: 165 } })];
    const p = { flasks, targets: { crit: 0 }, column: 'withBuffs' as const };
    expect((await solve(problem(p))).flask?.name).toBe('T2');
    expect((await solve(problem({ ...p, lockedFlask: 1 }))).flask?.name).toBe('T1');
  });
});
