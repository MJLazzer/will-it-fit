import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildProblem, plannableLevels, snapLevel, sparksAvailable, equippedAvgIlvl, lockLabel, problemError, sameInputs } from '../../src/ui/problem';
import { defaultInputs, type Inputs } from '../../src/ui/state';
import { parseSimc } from '../../src/core/simc';
import { talentRanksFor } from '../../src/ui/derive';
import { solve } from '../../src/solver/solve';
import type { SeasonData } from '../../src/core/types';

const mini = JSON.parse(readFileSync('tests/fixtures/season.min.json', 'utf8')) as SeasonData;
const real = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;
const normal = parseSimc(readFileSync('tests/fixtures/simc/normal.txt', 'utf8'));
/** The fixture export's ilvls (684) are from another scale than the season data; move them into its range. */
const normalAt302 = { ...normal, equipped: normal.equipped.map((i) => ({ ...i, ilvl: 302 })), bags: normal.bags.map((i) => ({ ...i, ilvl: 302 })) };

// 290: the fixture ring's own highest level (no Great Vault any more).
const at = <T,>(r: Record<number, T>) => ({ ...r, 283: r[280], 290: r[280], 296: r[280] });
const data: SeasonData = {
  ...mini,
  scaling: { ...mini.scaling, budget: at(mini.scaling.budget), crMultiplier: at(mini.scaling.crMultiplier) },
  buffs: [
    ...mini.buffs,
    { id: 10, kind: 'flask', name: 'Flask A', rating: { crit: 100 }, pct: {} },
    { id: 11, kind: 'food', name: 'Food B', rating: { vers: 50 }, pct: {} },
  ],
};
const inp = (o: Partial<Inputs> = {}): Inputs => ({ ...defaultInputs(), specId: 72, raceId: 'human', targets: { crit: 20 }, ...o });
const ok = (r: ReturnType<typeof buildProblem>) => {
  if ('error' in r) throw new Error(`unexpected error ${r.error}`);
  return r;
};

describe('problemError / buildProblem errors', () => {
  it('missing spec, race or targets', () => {
    expect(problemError(inp({ specId: null }), data, null)).toBe('solveNeedSpec');
    expect(problemError(inp({ specId: 999 }), data, null)).toBe('solveNeedSpec');
    expect(problemError(inp({ raceId: null }), data, null)).toBe('solveNeedRace');
    expect(problemError(inp({ targets: {} }), data, null)).toBe('solveNeedTargets');
    expect(buildProblem(inp({ specId: null }), data, null)).toEqual({ error: 'solveNeedSpec' });
    expect(buildProblem(inp({ targets: {} }), data, null)).toEqual({ error: 'solveNeedTargets' });
  });
  it('bag mode needs a SimC export', () => {
    expect(problemError(inp({ mode: 'bag' }), data, null)).toBe('solveNeedSimc');
  });
  it('no error when complete', () => {
    expect(problemError(inp(), data, null)).toBeNull();
  });
});

describe('buildProblem (wishlist)', () => {
  it('level null means the highest track ilvl', () => {
    const { problem } = ok(buildProblem(inp(), data, null));
    const helm = problem.candidates.find((c) => c.itemId === 1001)!;
    expect(helm.ilvl).toBe(296);
  });
  it('a chosen level caps the ilvl', () => {
    const { problem } = ok(buildProblem(inp({ level: 283 }), data, null));
    expect(problem.candidates.find((c) => c.itemId === 1001)!.ilvl).toBe(283);
  });
  it('Mistweaver: its mastery miss counts per point (1 / 31.185 per %), so mastery does not drown the other stats', () => {
    const { problem } = ok(buildProblem(inp({ specId: 270, raceId: 'pandaren', targets: { mastery: 800, haste: 20 } }), real, null));
    expect(problem.weights.mastery).toBeCloseTo(1 / 31.185, 6);
    expect(problem.weights.haste).toBeUndefined();
  });

  it('splits buffs, passes targets, equal weights, column, requireSet; unlimited catalyst', () => {
    const { problem, ignored } = ok(buildProblem(inp({ requireSet: false, catalystCharges: 3, column: 'withBuffs' }), data, null));
    expect(problem.flasks.map((b) => b.id)).toEqual([10]);
    expect(problem.foods.map((b) => b.id)).toEqual([11]);
    expect(problem.raidBuffs.map((b) => b.id)).toEqual([1126]);
    expect(problem.targets).toEqual({ crit: 20 });
    expect(problem.weights).toEqual({});
    expect(problem.column).toBe('withBuffs');
    expect(problem.requireSet).toBe(false);
    expect(problem.catalystCharges).toBeNull();
    expect(problem.ctx.spec.id).toBe(72);
    expect(problem.ctx.race.id).toBe('human');
    expect(problem.gems).toBe(data.gems);
    expect(problem.enchants).toBe(data.enchants);
    expect(ignored).toEqual([]);
  });
  it('keeps valid locks and drops stale ones', () => {
    const { problem } = ok(buildProblem(inp({ locked: { head: 'w:1001', neck: 'b:3', finger1: 'w:1002' } }), data, null));
    expect(problem.locked).toEqual({ head: 'w:1001', finger1: 'w:1002' });
    expect(ok(buildProblem(inp({ locked: { head: 'w:1001', neck: 'b:3', finger1: 'w:1002' } }), data, null)).droppedLocks).toEqual(['neck']);
    expect(ok(buildProblem(inp({ locked: { head: 'w:1001' } }), data, null)).droppedLocks).toEqual([]);
  });
  it('locked flask / food only when they exist', () => {
    const a = ok(buildProblem(inp({ lockedFlask: 10, lockedFood: 999 }), data, null)).problem;
    expect(a.lockedFlask).toBe(10);
    expect(a.lockedFood).toBeUndefined();
  });
  it('talent ranks: loadout field wins, else the profile', () => {
    const spec = real.specs.find((s) => s.id === 72)!;
    const fromProfile = ok(buildProblem(inp({ targets: { crit: 30 } }), real, normal)).problem;
    expect(fromProfile.ctx.talentRanks).toEqual(talentRanksFor(normal.talents, spec, real));
    const none = ok(buildProblem(inp({ loadout: 'garbage' }), real, normal)).problem;
    expect(none.ctx.talentRanks).toEqual({});
  });
});

describe('buildProblem (bag)', () => {
  it('uses bag candidates, reports ignored items, charges from inputs or the export', () => {
    const r = ok(buildProblem(inp({ mode: 'bag', catalystCharges: 2 }), real, normalAt302));
    expect(r.problem.candidates.length).toBeGreaterThan(0);
    expect(r.problem.candidates.every((c) => c.id.startsWith('b:'))).toBe(true);
    expect(r.problem.catalystCharges).toBe(2);
    expect(Array.isArray(r.ignored)).toBe(true);
    const fallback = ok(buildProblem(inp({ mode: 'bag', catalystCharges: null }), { ...real, catalystCurrencyId: 3465 }, normalAt302));
    expect(fallback.problem.catalystCharges).toBe(normal.catalystCurrencies[3465] ?? null);
  });
});

describe('equippedAvgIlvl', () => {
  it('averages equipped ilvls, ignoring 0', () => {
    const p = { ...normal, equipped: [{ ...normal.equipped[0], ilvl: 600 }, { ...normal.equipped[0], ilvl: 0 }, { ...normal.equipped[0], ilvl: 610 }] };
    expect(equippedAvgIlvl(p, real)).toBe(605);
    expect(equippedAvgIlvl({ ...normal, equipped: [] }, real)).toBeNull();
  });
  it('a lone two-hander counts for both hands, as in the solver result', () => {
    const twoH = real.items.find((i) => i.slot === 'two_hand')!;
    const oneH = real.items.find((i) => i.slot === 'main_hand')!;
    const head = { ...normal.equipped[0], position: 'head' as const, slot: 'head' as const, ilvl: 300 };
    const mh = (id: number) => ({ ...normal.equipped[0], position: 'main_hand' as const, slot: 'main_hand' as const, itemId: id, ilvl: 330 });
    expect(equippedAvgIlvl({ ...normal, equipped: [head, mh(twoH.id)] }, real)).toBe(320);
    expect(equippedAvgIlvl({ ...normal, equipped: [head, mh(oneH.id)] }, real)).toBe(315);
  });
});

describe('real data: buildProblem → solve', () => {
  it('wishlist, crit 30 / haste 25 returns a set', async () => {
    const spec = real.specs.find((s) => s.id === 72)!;
    const r = ok(buildProblem(inp({ specId: spec.id, raceId: 'human', targets: { crit: 30, haste: 25 }, column: 'withBuffs' }), real, null));
    const res = await solve(r.problem);
    expect(['optimal', 'time_limit']).toContain(res.status);
    expect(Object.keys(res.picks).length).toBeGreaterThan(10);
    expect(res.flask).not.toBeNull();
    expect(res.food).not.toBeNull();
  }, 30000);
});

describe('lockLabel', () => {
  it('lockLabel names an item lock', () => {
    expect(lockLabel('w:1001*', data, null)).toMatchObject({ name: 'Test Helm', catalyzed: false, anyVariant: true });
    expect(lockLabel('w:1001', data, null)).toMatchObject({ anyVariant: false });
  });
  it('names wishlist and bag lock ids', () => {
    expect(lockLabel('w:1001', data, null)).toMatchObject({ name: 'Test Helm', catalyzed: false });
    expect(lockLabel('w:1003:crit-haste~cat', data, null)).toMatchObject({ name: 'Test Sword', catalyzed: true });
    expect(lockLabel(`b:0`, real, normal)).toMatchObject({ name: normal.equipped[0].name, catalyzed: false });
    expect(lockLabel('b:999', real, normal)).toMatchObject({ name: 'b:999', catalyzed: false });
  });
});

describe('sameInputs', () => {
  it('ignores key order, sees value changes', () => {
    expect(sameInputs(inp({ locked: { head: 'a', neck: 'b' } }), inp({ locked: { neck: 'b', head: 'a' } }))).toBe(true);
    expect(sameInputs(inp(), inp({ targets: { crit: 21 } }))).toBe(false);
  });
});

describe('buildProblem: lock checks and level snap', () => {
  it('drops a lock whose item cannot fill the locked position', () => {
    // A helm locked on the neck, a ring in the main hand: the ids exist but the groups do not fit.
    const r = ok(buildProblem(inp({ locked: { head: 'w:1001', neck: 'w:1001', main_hand: 'w:1002' } }), data, null));
    expect(r.problem.locked).toEqual({ head: 'w:1001' });
    expect(r.droppedLocks.sort()).toEqual(['main_hand', 'neck']);
  });
  it('item lock kept when any variant fits', () => {
    const r = ok(buildProblem(inp({ locked: { head: 'w:1001*', finger1: 'w:1002*' } }), data, null));
    expect(r.problem.locked).toEqual({ head: 'w:1001*', finger1: 'w:1002*' });
    expect(r.droppedLocks).toEqual([]);
  });
  it('item lock dropped when no variant fits', () => {
    const r = ok(buildProblem(inp({ locked: { head: 'w:999999*', neck: 'w:1001*' } }), data, null));
    expect(r.problem.locked).toEqual({});
    expect(r.droppedLocks.sort()).toEqual(['head', 'neck']);
  });
  it('the same item locked on both ring positions keeps one lock', () => {
    const r = ok(buildProblem(inp({ locked: { finger1: 'w:1002', finger2: 'w:1002' } }), data, null));
    expect(r.problem.locked).toEqual({ finger1: 'w:1002' });
    expect(r.droppedLocks).toEqual(['finger2']);
  });
  it('a level that is not a track item level snaps to the nearest one', () => {
    const { problem } = ok(buildProblem(inp({ level: 284 }), data, null));
    expect(problem.candidates.find((c) => c.itemId === 1001)!.ilvl).toBe(283);
    const high = ok(buildProblem(inp({ level: 9999 }), data, null)).problem;
    expect(high.candidates.find((c) => c.itemId === 1001)!.ilvl).toBe(296);
  });
  it('bag mode: a lock on an export position that now holds an item for another slot is dropped', () => {
    const all = ok(buildProblem(inp({ mode: 'bag' }), real, normalAt302)).problem.candidates;
    const head = all.find((c) => c.slot === 'head')!;
    expect(head).toBeDefined();
    const r = ok(buildProblem(inp({ mode: 'bag', locked: { finger1: head.id } }), real, normalAt302));
    expect(r.problem.locked).toEqual({});
    expect(r.droppedLocks).toEqual(['finger1']);
  });
});

describe('talentRanksFor: loadout of another class', () => {
  const warrior = readFileSync('tests/fixtures/talents/fury-slayer-method.txt', 'utf8').trim();
  it('a Warrior string with a Mage spec selected gives no stat-talent ranks', () => {
    for (const id of [62, 63, 64]) expect(talentRanksFor(warrior, real.specs.find((s) => s.id === id)!, real)).toEqual({});
  });
  it('another spec of the same class still counts (shared class tree)', () => {
    expect(talentRanksFor(warrior, real.specs.find((s) => s.id === 71)!, real)).not.toEqual({});
  });
});

describe('Touch of Elune reaches the solver and the current %', () => {
  it('night adds 1% haste, day 1% crit to the Night Elf race in ctx', () => {
    const night = buildProblem({ ...defaultInputs(), specId: 72, raceId: 'night_elf', timeOfDay: 'night', targets: { haste: 20 } }, real, null);
    const day = buildProblem({ ...defaultInputs(), specId: 72, raceId: 'night_elf', timeOfDay: 'day', targets: { haste: 20 } }, real, null);
    if ('error' in night || 'error' in day) throw new Error('no problem');
    expect(night.problem.ctx.race.pct).toEqual({ haste: 1 });
    expect(day.problem.ctx.race.pct).toEqual({ crit: 1 });
  });
});

describe('wishlist never counts the Great Vault', () => {
  const holy = (o: Partial<Inputs> = {}) => ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, ...o }, real, null)).problem;
  it('a dungeon drop is offered at its own highest level, labelled by dungeon and boss', () => {
    const c = holy().candidates.filter((x) => x.name === "C'thraxxi Binders Pauldrons" && !x.catalyzed);
    expect(c.length).toBeGreaterThan(0);
    for (const x of c) {
      expect(x.ilvl).toBe(321);
      expect(x.sourceLabel).toBe('Temple of Sethraliss: Avatar of Sethraliss');
    }
  });
  it('no candidate comes from the vault, and only delve items say Delves', () => {
    const p = holy();
    expect(p.candidates.some((x) => x.sourceKind === 'vault')).toBe(false);
    const delveIds = new Set(real.items.filter((i) => i.sources.some((s) => s.kind === 'delve')).map((i) => i.id));
    for (const x of p.candidates) if (/Delve/i.test(x.sourceLabel)) expect(delveIds.has(x.itemId), x.name).toBe(true);
  });
});

describe('344 from the last two Mythic bosses', () => {
  const holy = (o: Partial<Inputs> = {}) => ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, ...o }, real, null)).problem;
  const fromTop = (p: ReturnType<typeof holy>) => p.candidates.filter((c) => /The Venomous Abyss: (The Coiled Altar|Ula'tek)$/.test(c.sourceLabel) && !c.catalyzed);
  it('"highest available" offers them at 344, other raid items stay at 334', () => {
    const p = holy();
    expect(fromTop(p).length).toBeGreaterThan(0);
    for (const c of fromTop(p)) expect(c.ilvl).toBe(344);
    expect(p.candidates.some((c) => c.sourceLabel === "The Venomous Abyss: Nek'zali the Soulcoiler" && c.ilvl === 334)).toBe(true);
    expect(Math.max(...p.candidates.map((c) => c.ilvl))).toBe(344);
  });
  it('a chosen level of 334 caps them at 334', () => {
    for (const c of fromTop(holy({ level: 334 }))) expect(c.ilvl).toBe(334);
  });
});

describe('where the gear comes from', () => {
  const holy = (o: Partial<Inputs> = {}) => ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, ...o }, real, null)).problem;
  it('M+ and raid (default) offers raid, dungeon and crafted gear', () => {
    const kinds = new Set(holy().candidates.map((c) => c.sourceKind));
    for (const k of ['raid', 'dungeon', 'crafted']) expect(kinds.has(k as never)).toBe(true);
  });
  it('M+ only drops raid gear, keeps dungeons, crafting and a full tier set through the catalyst', () => {
    const p = holy({ sources: 'noRaid' });
    const kinds = new Set(p.candidates.map((c) => c.sourceKind));
    expect(kinds.has('raid')).toBe(false);
    expect(kinds.has('dungeon')).toBe(true);
    expect(kinds.has('crafted')).toBe(true);
    const tierSlots = new Set(p.candidates.filter((c) => c.isTier).map((c) => c.slot));
    expect(tierSlots.size).toBeGreaterThanOrEqual(4);
  });
  it('M+ only solves with no raid item', async () => {
    const res = await solve(holy({ sources: 'noRaid', targets: { crit: 25, haste: 27, mastery: 39, vers: 13 } }));
    expect(res.status).toBe('optimal');
    for (const pk of Object.values(res.picks)) expect(pk!.candidate.sourceKind).not.toBe('raid');
  }, 30000);
});

describe('Spark of Tides on real data', () => {
  const holy = (o: Partial<Inputs> = {}) => ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, ...o }, real, null)).problem;
  it('one spark per week since the season started (11 Aug 2026), the first week included', () => {
    expect(sparksAvailable('2026-08-11', new Date('2026-08-11T12:00:00Z'))).toBe(1);
    expect(sparksAvailable('2026-08-11', new Date('2026-08-18T12:00:00Z'))).toBe(2);
    expect(sparksAvailable('2026-08-11', new Date('2026-12-18T12:00:00Z'))).toBe(19);
    expect(sparksAvailable('2026-08-11', new Date('2026-08-01T12:00:00Z'))).toBe(0);
  });
  it('the season data knows its start', () => {
    expect(real.meta.seasonStart).toBe('2026-08-11');
  });
  it('wishlist passes the sparks: auto from the date, or the number the user set', () => {
    expect(holy().sparks).toBe(sparksAvailable('2026-08-11', new Date()));
    expect(holy({ sparks: 6 }).sparks).toBe(6);
  });
  it('crafted gear has no Catalyst twin', () => {
    const p = holy();
    expect(p.candidates.some((c) => c.sourceKind === 'crafted' && c.catalyzed)).toBe(false);
    expect(p.candidates.some((c) => c.sourceKind === 'dungeon' && c.catalyzed)).toBe(true);
  });
  it('M+ only with the user\'s targets wears at most 9 crafted pieces on 19 sparks', async () => {
    const res = await solve(holy({ sources: 'noRaid', sparks: 19, targets: { crit: 25, haste: 27, mastery: 39, vers: 13 } }));
    const crafted = Object.values(res.picks).filter((pk) => pk!.candidate.sourceKind === 'crafted');
    expect(crafted.length).toBeLessThanOrEqual(9);
    expect(res.status).toBe('optimal');
  }, 30000);
});

describe('no 308 sources in the wishlist', () => {
  it('Delves and Prey (308 at best) are left out', () => {
    const p = ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, sources: 'noRaid' }, real, null)).problem;
    expect(p.candidates.some((c) => c.sourceKind === 'delve' || c.sourceKind === 'other')).toBe(false);
  });
});

describe('item quality as the game shows it', () => {
  it('dungeon drops (rare in the item table) show as epic at Champion level and above', () => {
    const p = ok(buildProblem({ ...defaultInputs(), specId: 65, raceId: 'blood_elf', targets: { crit: 25 }, sources: 'noRaid' }, real, null)).problem;
    const dungeon = p.candidates.filter((c) => c.sourceKind === 'dungeon');
    expect(dungeon.length).toBeGreaterThan(0);
    for (const c of dungeon) expect(c.quality).toBe(4);
  });
});

describe('weapon meta in buildProblem', () => {
  const holyMeta = { source: 'mythicstats' as const, date: 'd', mainHand: { one_hand: 1 }, offHand: { shield: 1 } };
  const withMeta: SeasonData = { ...real, specs: real.specs.map((s) => (s.id === 65 ? { ...s, weaponMeta: holyMeta } : s)) };
  const holy = (o: Partial<Inputs> = {}) => ({ ...defaultInputs(), specId: 65, raceId: 'human', targets: { crit: 20 }, ...o });
  const heldId = real.items.find((i) => i.weaponType === 'held_in_off_hand' && i.sources.some((s) => s.kind === 'dungeon'))!.id;
  it('Holy with a shields-only meta gets no held items and no two-handers', () => {
    const p = ok(buildProblem(holy(), withMeta, null)).problem;
    expect(p.candidates.some((c) => c.weaponType === 'held_in_off_hand')).toBe(false);
    expect(p.candidates.some((c) => c.slot === 'two_hand')).toBe(false);
    expect(p.candidates.some((c) => c.weaponType === 'shield')).toBe(true);
  });
  it('a locked held item stays and the lock is kept', () => {
    const r = ok(buildProblem(holy({ locked: { off_hand: `w:${heldId}*` } }), withMeta, null));
    expect(r.droppedLocks).toEqual([]);
    expect(r.problem.candidates.some((c) => c.itemId === heldId)).toBe(true);
  });
});

describe('buffs one by one', () => {
  const R = (o: Partial<Inputs> = {}) => ok(buildProblem(inp({ column: 'withBuffs', ...o }), real, null)).problem;
  it('raid buffs: only the ones the group has; Mark of the Wild and Skyfury by default, Prescience off', () => {
    expect(R().raidBuffs.map((b) => b.name).sort()).toEqual(['Mark of the Wild', 'Skyfury']);
    expect(R({ raidBuffs: [410089] }).raidBuffs.map((b) => b.name)).toEqual(['Prescience']);
    expect(R({ raidBuffs: [] }).raidBuffs).toEqual([]);
  });
  it('None leaves a kind out; Auto offers all; a chosen one is locked', () => {
    const none = R({ lockedFlask: 0, lockedFood: 0, lockedOil: 0 });
    expect([none.flasks, none.foods, none.oils]).toEqual([[], [], []]);
    expect(R().oils!.map((b) => b.name)).toEqual(['Thalassian Phoenix Oil (Tier 1)', 'Thalassian Phoenix Oil (Tier 2)']);
    expect(R({ lockedOil: 8052 }).lockedOil).toBe(8052);
  });
  it('the solver picks an oil and counts it, and counts Prescience crit', async () => {
    const base = { targets: { crit: 25, haste: 25 }, lockedFlask: 0, lockedFood: 0 } as Partial<Inputs>;
    const withOil = await solve(R({ ...base, lockedOil: 8052, raidBuffs: [] }));
    const noOil = await solve(R({ ...base, lockedOil: 0, raidBuffs: [] }));
    expect(withOil.oil?.name).toBe('Thalassian Phoenix Oil (Tier 2)');
    expect(noOil.oil).toBeNull();
    const presc = await solve(R({ ...base, lockedOil: 0, raidBuffs: [410089] }));
    // Same gear would read 3% more crit; the solver may move gear, so compare crit minus gear crit via the no-buff column.
    expect(presc.percents.withBuffs.crit - presc.percents.noBuffs.crit).toBeCloseTo(3, 5);
    expect(noOil.percents.withBuffs.crit - noOil.percents.noBuffs.crit).toBeCloseTo(0, 5);
  }, 60000);
});

describe('gaps: why no set may exist', () => {
  it('bag mode with only the worn gear: an unknown ring leaves Ring 2 empty', async () => {
    const { gapsOf } = await import('../../src/ui/problem');
    const spec = real.specs.find((s) => s.id === 72)!;
    const built = ok(buildProblem(inp({ targets: { crit: 30 } }), real, null));
    expect(built.gaps).toEqual(gapsOf(built.problem, spec));
    const rings = built.problem.candidates.filter((c) => c.slot === 'finger');
    const oneRing = { ...built.problem, candidates: [...built.problem.candidates.filter((c) => c.slot !== 'finger'), rings[0]] };
    expect(gapsOf(oneRing, spec).slots).toEqual(['finger2']);
    const noArmsAtAll = { ...built.problem, candidates: built.problem.candidates.filter((c) => !['main_hand', 'off_hand', 'two_hand', 'shoulder'].includes(c.slot)) };
    expect(gapsOf(noArmsAtAll, spec).slots).toEqual(['shoulder', 'main_hand', 'off_hand']);
    expect(gapsOf(built.problem, spec).slots).toEqual([]);
  });
});

describe('levels worth planning', () => {
  it('nothing drops below the Veteran track: a lower level becomes its first one', () => {
    expect(plannableLevels(real)[0]).toBe(279);
    expect(snapLevel(266, real)).toBe(279);
  });
});
