import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { solve } from '../../src/solver/solve';
import type { Candidate, SolveProblem } from '../../src/solver/model';
import { itemRating } from '../../src/core/itemRating';
import { STATS } from '../../src/core/types';
import type { ItemDef, SeasonData, Stat } from '../../src/core/types';

const data = JSON.parse(readFileSync('public/data/midnight-s2/season.json', 'utf8')) as SeasonData;

/** Wishlist-like candidates: each item at up to 3 item levels, crafted stat pairs, catalyst twins in tier slots. */
function buildCandidates(specId: number): Candidate[] {
  const sp = data.specs.find((s) => s.id === specId)!;
  const usable = (i: ItemDef) => (i.specIds === null || i.specIds.includes(specId))
    && (i.armorType === null || i.armorType === sp.armorType || ['neck', 'finger', 'trinket', 'back'].includes(i.slot))
    && (i.primaryStats.length === 0 || i.primaryStats.includes(sp.primaryStat));
  const out: Candidate[] = [];
  for (const item of data.items.filter(usable)) {
    const max = Math.max(...item.sources.map((s) => s.maxIlvl), 0);
    const ilvls = [max, max - 6, max - 13].filter((l) => data.scaling.budget[l] && data.scaling.crMultiplier[l]);
    const stats = STATS.filter((s) => item.alloc[s]);
    const pairs: ([Stat, Stat] | null)[] = item.crafted && stats.length === 4
      ? stats.flatMap((a, i) => stats.slice(i + 1).map((b) => [a, b] as [Stat, Stat])) : [null];
    for (const ilvl of ilvls) for (const pair of pairs) {
      const alloc = pair ? { [pair[0]]: item.alloc[pair[0]], [pair[1]]: item.alloc[pair[1]] } : item.alloc;
      const id = `${item.id}@${ilvl}${pair ? `:${pair.join('-')}` : ''}`;
      const c: Candidate = {
        id, baseId: id, itemId: item.id, name: item.name, icon: item.icon, quality: item.quality, slot: item.slot, ilvl, rating: itemRating(alloc, item.slot, ilvl, data.scaling),
        catalyzed: false, isTier: item.tierSetId !== null, uniqueGroup: item.uniqueGroup, embellished: item.embellished,
        sockets: item.sockets, canAddSocket: item.sockets === 0 && data.socketAddableSlots.includes(item.slot), sourceLabel: 'test',
        craftedStats: pair ?? undefined, weaponType: item.weaponType, mainHandOnly: item.mainHandOnly,
      };
      out.push(c);
      if (!c.isTier && data.catalyst.tierSlots.includes(item.slot)) out.push({ ...c, id: `${id}:cat`, catalyzed: true, isTier: true });
    }
  }
  return out;
}

describe('solve on real season data', () => {
  it('Fury (Titan\'s Grip) wishlist solves to optimal in reasonable time', async () => {
    const candidates = buildCandidates(72);
    const perSlot: Record<string, number> = {};
    for (const c of candidates) perSlot[c.slot] = (perSlot[c.slot] ?? 0) + 1;
    const p: SolveProblem = {
      candidates, gems: data.gems, enchants: data.enchants,
      flasks: data.buffs.filter((b) => b.kind === 'flask'), foods: data.buffs.filter((b) => b.kind === 'food'),
      raidBuffs: data.buffs.filter((b) => b.kind === 'raid'),
      ctx: { spec: data.specs.find((s) => s.id === 72)!, race: data.races.find((r) => r.id === 'human')!, talentRanks: { 90360: 1, 90381: 1 } },
      data, targets: { crit: 38, haste: 27, mastery: 42, vers: 9 }, weights: {}, column: 'withBuffs',
      requireSet: true, catalystCharges: 2, locked: {},
    };
    const t0 = performance.now();
    // GitHub's runners can be 2x slower than a desktop: give the search room there, the time bound below still catches a slowdown.
    const r = await solve(p, { timeLimitSec: 30 });
    const ms = performance.now() - t0;
    console.log(`real-data Fury: ${candidates.length} candidates`, JSON.stringify(perSlot), `status ${r.status} in ${ms.toFixed(0)} ms`,
      'percents', JSON.stringify(r.percents.withBuffs), 'deviation', JSON.stringify(r.deviation));
    expect(r.status).toBe('optimal');
    // About 5 s locally and 6-11 s on GitHub's runners: the bound catches a real slowdown, not runner noise.
    expect(ms).toBeLessThan(25000);
    expect(r.picks.main_hand).toBeDefined();
    expect(r.picks.off_hand).toBeDefined();
    expect(Object.values(r.picks).filter((x) => x!.candidate.isTier).length).toBeGreaterThanOrEqual(4);
  }, 60000);
});

describe('solve on real season data: hard with-buffs case (Holy, dwarf, talents)', () => {
  it('item level first: no item below 331 but the meta trinkets, within seconds', async () => {
    const { buildProblem } = await import('../../src/ui/problem');
    const { defaultInputs } = await import('../../src/ui/state');
    const r0 = buildProblem({ ...defaultInputs(), specId: 65, raceId: 'dwarf', column: 'withBuffs', targets: { crit: 24, haste: 27, mastery: 39, vers: 15 },
      loadout: 'CEEAzbn3egSOtoSwvPw1U1vTLAAAALAwMAADWGwMzyMzsMjZMsY2MziZaihxMzMGzWGAGA2AbsZmBABAMzsssYZmhN2YGsBMjBGAzMAMjxoB' }, data, null);
    if ('error' in r0) throw new Error(r0.error);
    const t0 = performance.now();
    const r = await solve(r0.problem);
    const ms = performance.now() - t0;
    expect(r.status).toBe('optimal');
    expect(ms).toBeLessThan(12000);
    // Trinkets follow what top players wear (spec.trinketMeta), and those come at lower item levels than stat sticks.
    const picks = Object.values(r.picks).map((p) => p!.candidate);
    expect(Math.min(...picks.filter((c) => c.slot !== 'trinket').map((c) => c.ilvl))).toBeGreaterThanOrEqual(331);
    const holy = data.specs.find((s) => s.id === 65)!;
    for (const c of picks.filter((x) => x.slot === 'trinket')) expect([c.name, (holy.trinketMeta!.shares[c.itemId] ?? 0) >= 0.1]).toEqual([c.name, true]);
    expect(r.avgIlvl).toBeGreaterThanOrEqual(337);
  }, 60000);
});
